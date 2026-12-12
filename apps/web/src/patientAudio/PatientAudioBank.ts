import {
  getBlobUrlForAudio,
  readCachedAudio,
  putIfMissing,
  revokeAllBlobUrls,
  revokeBlobUrl,
  toBlobUrl,
} from "./cache";
import type { PatientAudioLogger } from "./logger";

export type PatientAudioStatus =
  | "idle"
  | "generating"
  | "downloading"
  | "ready"
  | "playing"
  | "blocked"
  | "error";

export type PatientAudioEntry = {
  status: PatientAudioStatus;
  cacheKey?: string;
  audioUrl?: string;
  blobUrl?: string;
  retryAfterMs?: number;
  error?: string;
  inFlight?: Promise<void>;
  lastUpdatedAt?: number;
};

type PrefetchSingleResponse = {
  cache_key: string;
  status: "ready" | "generating";
  audio_url?: string;
  retry_after_ms?: number;
};

type PrefetchBatchResponse = {
  items: Array<{
    statement_id: string;
    cache_key: string;
    status: "ready" | "generating";
    audio_url?: string;
    retry_after_ms?: number;
  }>;
};

type PatientAudioBankOptions = {
  prefetchSingle: (
    input: { exerciseId: string; statementId: string },
    signal?: AbortSignal,
  ) => Promise<PrefetchSingleResponse>;
  prefetchBatch: (
    input: { exerciseId: string; statementIds: string[] },
    signal?: AbortSignal,
  ) => Promise<PrefetchBatchResponse>;
  logger?: PatientAudioLogger;
  maxAttempts?: number;
};

const DEFAULT_RETRY_MS = 500;
const DEFAULT_MAX_ATTEMPTS = 30;

const makeKey = (exerciseId: string, statementId: string) =>
  `${exerciseId}:${statementId}`;

export class PatientAudioBank {
  private entries = new Map<string, PatientAudioEntry>();
  private listeners = new Set<() => void>();
  private prefetchSingle: PatientAudioBankOptions["prefetchSingle"];
  private prefetchBatch: PatientAudioBankOptions["prefetchBatch"];
  private logger?: PatientAudioLogger;
  private maxAttempts: number;

  constructor(options: PatientAudioBankOptions) {
    this.prefetchSingle = options.prefetchSingle;
    this.prefetchBatch = options.prefetchBatch;
    this.logger = options.logger;
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getEntry(exerciseId: string, statementId: string) {
    return this.entries.get(makeKey(exerciseId, statementId));
  }

  getEntries() {
    return Array.from(this.entries.values());
  }

  updateEntry(
    exerciseId: string,
    statementId: string,
    update: Partial<PatientAudioEntry>,
  ) {
    const key = makeKey(exerciseId, statementId);
    const existing = this.entries.get(key) ?? { status: "idle" };
    const next: PatientAudioEntry = {
      ...existing,
      ...update,
      inFlight: "inFlight" in update ? update.inFlight : existing.inFlight,
      lastUpdatedAt: Date.now(),
    };
    if (existing.status === "generating" && next.status === "downloading") {
      this.log("status.downloading", { exerciseId, statementId });
    }
    this.entries.set(key, next);
    this.emit();
  }

  setStatus(
    exerciseId: string,
    statementId: string,
    status: PatientAudioStatus,
    update?: Pick<PatientAudioEntry, "error">,
  ) {
    this.updateEntry(exerciseId, statementId, { status, ...update });
  }

  // A revoked cue may be requested again under the same key while the
  // previous response is still being read. Guard both publication and cleanup.
  private readonly lifetimes = new Map<string, symbol>();

  private currentCue(
    exerciseId: string,
    statementId: string,
    signal?: AbortSignal,
  ) {
    const key = makeKey(exerciseId, statementId);
    const lifetime = this.lifetimes.get(key) ?? Symbol();
    this.lifetimes.set(key, lifetime);
    return () => !signal?.aborted && this.lifetimes.get(key) === lifetime;
  }

  private async track(
    exerciseId: string,
    statementId: string,
    task: Promise<void>,
    signal?: AbortSignal,
  ) {
    // Reading a cached body cannot be aborted. Release the slot immediately
    // so returning to the same prompt need not wait on a cancelled owner.
    const release = () => {
      if (this.getEntry(exerciseId, statementId)?.inFlight === task) {
        this.updateEntry(exerciseId, statementId, { inFlight: undefined });
      }
    };
    this.updateEntry(exerciseId, statementId, { inFlight: task });
    if (signal?.aborted) release();
    else signal?.addEventListener("abort", release, { once: true });
    try {
      await task;
    } finally {
      signal?.removeEventListener("abort", release);
      release();
    }
  }

  async ensureReady(
    exerciseId: string,
    statementId: string,
    signal?: AbortSignal,
  ) {
    const key = makeKey(exerciseId, statementId);
    const existing = this.entries.get(key);
    if (existing?.status === "ready" && existing.blobUrl) return;
    if (existing?.inFlight) {
      await existing.inFlight;
      return;
    }

    if (signal?.aborted) return;
    return this.track(
      exerciseId,
      statementId,
      this.runEnsureReady(exerciseId, statementId, signal),
      signal,
    );
  }

  async warmupBatch(
    exerciseId: string,
    statementIds: string[],
    signal?: AbortSignal,
  ) {
    const candidates = statementIds.filter((statementId) => {
      const entry = this.getEntry(exerciseId, statementId);
      return !(entry?.status === "ready" && entry.blobUrl) && !entry?.inFlight;
    });

    if (candidates.length === 0) return;
    this.log("warmup.start", { exerciseId, count: candidates.length });
    const checks = new Map(
      candidates.map((id) => [id, this.currentCue(exerciseId, id, signal)]),
    );
    let remaining = new Set(candidates);
    let attempts = 0;

    while (
      !signal?.aborted &&
      remaining.size > 0 &&
      attempts < this.maxAttempts
    ) {
      attempts += 1;
      const response = await this.prefetchBatch(
        { exerciseId, statementIds: Array.from(remaining) },
        signal,
      );
      if (signal?.aborted) return;

      const nextRemaining = new Set<string>();
      const downloadTasks: Promise<void>[] = [];

      response.items.forEach((item) => {
        const statementId = item.statement_id;
        const current = checks.get(statementId);
        if (!current?.() || !remaining.has(statementId)) return;
        const entry = this.getEntry(exerciseId, statementId);
        if (entry?.blobUrl || entry?.inFlight) return;
        if (item.status === "ready" && item.audio_url) {
          const downloadTask = this.runDownload(
            exerciseId,
            statementId,
            item.audio_url,
            item.cache_key,
            current,
            signal,
          );
          downloadTasks.push(
            this.track(exerciseId, statementId, downloadTask, signal),
          );
        } else {
          this.updateEntry(exerciseId, statementId, {
            status: "generating",
            cacheKey: item.cache_key,
            retryAfterMs: item.retry_after_ms,
            error: undefined,
          });
          nextRemaining.add(statementId);
        }
      });

      if (downloadTasks.length > 0) {
        await Promise.all(downloadTasks);
      }

      remaining = new Set(
        [...nextRemaining].filter((id) => checks.get(id)?.()),
      );
      if (remaining.size === 0) break;
      const retryAfter = Math.min(
        ...response.items
          .filter((item) => item.status !== "ready")
          .map((item) => item.retry_after_ms ?? DEFAULT_RETRY_MS),
      );
      await this.waitWithAbort(retryAfter, signal);
    }

    if (!signal?.aborted && remaining.size > 0) {
      remaining.forEach((statementId) => {
        const entry = this.getEntry(exerciseId, statementId);
        if (!checks.get(statementId)?.() || entry?.blobUrl || entry?.inFlight)
          return;
        this.updateEntry(exerciseId, statementId, {
          status: "error",
          error: "Patient audio is taking longer than usual.",
        });
      });
    }

    if (!signal?.aborted) {
      this.log("warmup.end", { exerciseId });
    }
  }

  revoke(exerciseId: string, statementId: string) {
    const entry = this.getEntry(exerciseId, statementId);
    if (entry?.audioUrl) {
      revokeBlobUrl(entry.audioUrl);
    }
    this.lifetimes.delete(makeKey(exerciseId, statementId));
    this.entries.delete(makeKey(exerciseId, statementId));
    this.emit();
  }

  revokeAll() {
    revokeAllBlobUrls();
    this.lifetimes.clear();
    this.entries.clear();
    this.emit();
  }

  private async runEnsureReady(
    exerciseId: string,
    statementId: string,
    signal?: AbortSignal,
  ) {
    const current = this.currentCue(exerciseId, statementId, signal);
    this.updateEntry(exerciseId, statementId, {
      status: "generating",
      error: undefined,
    });
    let attempts = 0;

    while (current() && attempts < this.maxAttempts) {
      attempts += 1;
      try {
        const result = await this.prefetchSingle(
          { exerciseId, statementId },
          signal,
        );
        if (!current()) return;

        this.updateEntry(exerciseId, statementId, {
          cacheKey: result.cache_key,
          status: result.status,
          audioUrl: result.audio_url,
          retryAfterMs: result.retry_after_ms,
          error: undefined,
        });

        if (result.status === "ready" && result.audio_url) {
          await this.runDownload(
            exerciseId,
            statementId,
            result.audio_url,
            result.cache_key,
            current,
            signal,
          );
          return;
        }

        await this.waitWithAbort(
          result.retry_after_ms ?? DEFAULT_RETRY_MS,
          signal,
        );
      } catch {
        if (!current()) return;
        this.updateEntry(exerciseId, statementId, {
          status: "error",
          error: "Unable to prepare patient audio.",
        });
        return;
      }
    }

    if (current()) {
      this.updateEntry(exerciseId, statementId, {
        status: "error",
        error: "Patient audio is taking longer than usual.",
      });
    }
  }

  private async runDownload(
    exerciseId: string,
    statementId: string,
    audioUrl: string,
    cacheKey: string,
    current: () => boolean,
    signal?: AbortSignal,
  ) {
    try {
      if (!current()) return;
      const cachedBlobUrl = getBlobUrlForAudio(audioUrl);
      if (cachedBlobUrl) {
        this.updateEntry(exerciseId, statementId, {
          status: "ready",
          cacheKey,
          audioUrl,
          blobUrl: cachedBlobUrl,
          error: undefined,
        });
        return;
      }

      this.updateEntry(exerciseId, statementId, {
        status: "downloading",
        cacheKey,
        audioUrl,
        error: undefined,
      });

      let blob = await readCachedAudio(audioUrl);
      if (!current()) return;
      let download: Response | undefined;
      if (blob?.size) {
        this.log("cache.hit");
      } else {
        this.log("cache.miss");
        download = await fetch(audioUrl, { signal });
        if (!current()) return;
        if (!download.ok) throw new Error("patient_audio_fetch");
        blob = await download.clone().blob();
        if (!current()) return;
        if (!blob.size) throw new Error("patient_audio_empty");
      }
      const blobUrl = toBlobUrl(audioUrl, blob);
      this.updateEntry(exerciseId, statementId, {
        status: "ready",
        cacheKey,
        audioUrl,
        blobUrl,
        error: undefined,
      });
      if (download) void putIfMissing(audioUrl, download, current);
    } catch {
      if (!current()) return;
      this.updateEntry(exerciseId, statementId, {
        status: "error",
        error: "Unable to cache patient audio.",
      });
    }
  }

  private async waitWithAbort(ms: number, signal?: AbortSignal) {
    if (!signal) {
      await new Promise((resolve) => window.setTimeout(resolve, ms));
      return;
    }
    if (signal.aborted) return;
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  private emit() {
    this.listeners.forEach((listener) => listener());
  }

  private log(event: string, payload?: Record<string, unknown>) {
    this.logger?.(event, payload);
  }
}
