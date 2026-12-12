// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PatientAudioBank } from "./PatientAudioBank";
import { getPatientBlob, getBlobUrlForAudio, revokeAllBlobUrls } from "./cache";

type PrefetchResult = {
  cache_key: string;
  status: "ready" | "generating";
  audio_url?: string;
  retry_after_ms?: number;
};

type PrefetchBatchResult = {
  items: Array<{
    statement_id: string;
    cache_key: string;
    status: "ready" | "generating";
    audio_url?: string;
    retry_after_ms?: number;
  }>;
};

const createResponse = (body = "audio") => new Response(body, { status: 200 });

const createDeferred = <T>() => {
  let resolve: (value: T) => void;
  let reject: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve: resolve!, reject: reject! };
};

const setupCacheStorage = () => {
  const store = new Map<string, Response>();
  const requestKey = (request: RequestInfo | URL) =>
    typeof request === "string" ? request : request.toString();
  const cache: Cache = {
    add: vi.fn(async () => undefined),
    addAll: vi.fn(async () => undefined),
    delete: vi.fn(async () => false),
    keys: vi.fn(async () => []),
    match: vi.fn(async (request: RequestInfo | URL) =>
      store.get(requestKey(request)),
    ),
    matchAll: vi.fn(async () => []),
    put: vi.fn(async (request: RequestInfo | URL, response: Response) => {
      store.set(requestKey(request), response);
    }),
  };
  const caches: CacheStorage = {
    open: vi.fn(async () => cache),
    delete: vi.fn(async () => false),
    has: vi.fn(async () => false),
    keys: vi.fn(async () => []),
    match: vi.fn(async () => undefined),
  };
  Object.assign(globalThis, { caches });
  return { store, cache };
};

beforeEach(() => {
  setupCacheStorage();
  globalThis.fetch = vi.fn(async () => createResponse()) as typeof fetch;
  globalThis.URL.createObjectURL = vi.fn(
    () => "blob:audio",
  ) as typeof URL.createObjectURL;
});

afterEach(() => {
  vi.restoreAllMocks();
  revokeAllBlobUrls();
});

describe("PatientAudioBank", () => {
  it("dedupes in-flight work by exerciseId + statementId", async () => {
    const deferred = createDeferred<PrefetchResult>();
    const prefetchSingle = vi.fn(() => deferred.promise);
    const prefetchBatch = vi.fn(
      async () => ({ items: [] }) as PrefetchBatchResult,
    );
    const bank = new PatientAudioBank({ prefetchSingle, prefetchBatch });

    const first = bank.ensureReady("exercise", "statement");
    const second = bank.ensureReady("exercise", "statement");

    expect(prefetchSingle).toHaveBeenCalledTimes(1);

    deferred.resolve({
      cache_key: "cache-key",
      status: "ready",
      audio_url: "/api/v1/tts/cache-key",
    });

    await Promise.all([first, second]);
  });

  it("uses CacheStorage hits to skip byte downloads and reuse blob URLs", async () => {
    const { store } = setupCacheStorage();
    const audioUrl = "/api/v1/tts/cache-hit";
    store.set(audioUrl, createResponse());

    const prefetchSingle = vi.fn().mockResolvedValue({
      cache_key: "cache-hit",
      status: "ready",
      audio_url: audioUrl,
    });
    const prefetchBatch = vi.fn(
      async () => ({ items: [] }) as PrefetchBatchResult,
    );
    const bank = new PatientAudioBank({ prefetchSingle, prefetchBatch });

    await bank.ensureReady("exercise", "statement");
    await bank.ensureReady("exercise", "statement-two");

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(globalThis.URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("respects retry_after_ms and caps attempts", async () => {
    vi.useFakeTimers();
    const prefetchSingle = vi.fn(async (): Promise<PrefetchResult> => ({
      cache_key: "cache-wait",
      status: "generating",
      retry_after_ms: 200,
    }));
    const prefetchBatch = vi.fn(
      async () => ({ items: [] }) as PrefetchBatchResult,
    );
    const bank = new PatientAudioBank({
      prefetchSingle,
      prefetchBatch,
      maxAttempts: 2,
    });

    const promise = bank.ensureReady("exercise", "statement");

    await vi.runAllTimersAsync();
    await promise;

    const entry = bank.getEntry("exercise", "statement");
    expect(prefetchSingle).toHaveBeenCalledTimes(2);
    expect(entry?.status).toBe("error");

    vi.useRealTimers();
  });

  it("aborts polling and avoids late state updates", async () => {
    vi.useFakeTimers();
    const prefetchSingle = vi.fn(async (): Promise<PrefetchResult> => ({
      cache_key: "cache-abort",
      status: "generating",
      retry_after_ms: 200,
    }));
    const prefetchBatch = vi.fn(
      async () => ({ items: [] }) as PrefetchBatchResult,
    );
    const bank = new PatientAudioBank({ prefetchSingle, prefetchBatch });
    const controller = new AbortController();

    const promise = bank.ensureReady(
      "exercise",
      "statement",
      controller.signal,
    );
    controller.abort();

    await vi.runAllTimersAsync();
    await promise;

    const entry = bank.getEntry("exercise", "statement");
    expect(prefetchSingle).toHaveBeenCalledTimes(1);
    expect(entry?.status).not.toBe("error");

    vi.useRealTimers();
  });

  it("transitions through generating and downloading statuses", async () => {
    const prefetchSingle = vi.fn(async (): Promise<PrefetchResult> => ({
      cache_key: "cache-ready",
      status: "ready",
      audio_url: "/api/v1/tts/cache-ready",
    }));
    const prefetchBatch = vi.fn(
      async () => ({ items: [] }) as PrefetchBatchResult,
    );
    const bank = new PatientAudioBank({ prefetchSingle, prefetchBatch });
    const statuses: string[] = [];

    bank.subscribe(() => {
      const entry = bank.getEntry("exercise", "statement");
      if (entry?.status) {
        statuses.push(entry.status);
      }
    });

    await bank.ensureReady("exercise", "statement");

    expect(statuses).toContain("generating");
    expect(statuses).toContain("downloading");
    expect(statuses.at(-1)).toBe("ready");
  });
});

describe("playable patient audio is independent of persistent storage", () => {
  const clip = {
    cache_key: "clip",
    status: "ready" as const,
    audio_url: "/api/v1/tts/clip",
  };
  const makeBank = () =>
    new PatientAudioBank({
      prefetchSingle: async () => clip,
      prefetchBatch: async () => ({
        items: [{ ...clip, statement_id: "line" }],
      }),
    });

  it("uses one playable copy while the write is pending, even if it later fails", async () => {
    const { cache } = setupCacheStorage();
    const write = createDeferred<void>();
    vi.mocked(cache.put).mockReturnValue(write.promise);
    const bank = makeBank();
    await bank.ensureReady("task", "line");
    const entry = bank.getEntry("task", "line")!;
    expect(entry.status).toBe("ready");
    expect(getPatientBlob(entry.blobUrl!)?.size).toBe(5);
    await vi.waitFor(() => expect(cache.put).toHaveBeenCalledOnce());
    bank.setStatus("task", "line", "playing");
    write.reject(new DOMException("Full", "QuotaExceededError"));
    await Promise.resolve();
    expect(bank.getEntry("task", "line")?.status).toBe("playing");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("falls through after a 350 ms storage stall and ignores a late hit", async () => {
    vi.useFakeTimers();
    try {
      const { cache } = setupCacheStorage();
      const hit = createDeferred<Response>();
      vi.mocked(cache.match).mockReturnValue(hit.promise);
      const bank = makeBank();
      const pending = bank.ensureReady("task", "line");
      await vi.advanceTimersByTimeAsync(349);
      expect(fetch).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(fetch).toHaveBeenCalledOnce();
      await pending;
      hit.resolve(createResponse("late data"));
      await vi.advanceTimersByTimeAsync(1);
      expect(bank.getEntry("task", "line")?.status).toBe("ready");
      expect(URL.createObjectURL).toHaveBeenCalledOnce();
      expect(getPatientBlob("blob:audio")?.size).toBe(5);
      expect(cache.put).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["single", "batch"])(
    "a revoked %s body cannot displace a new request with the same key",
    async (kind) => {
      const bank = makeBank();
      const first = createDeferred<Blob>();
      const second = createDeferred<Blob>();
      const reading = [first, second].map(() => createDeferred<void>());
      for (const [i, pending] of [first, second].entries()) {
        const response = createResponse();
        const copy = response.clone();
        vi.spyOn(response, "clone").mockReturnValue(copy);
        vi.spyOn(copy, "blob").mockImplementation(() => {
          reading[i].resolve();
          return pending.promise;
        });
        vi.mocked(fetch).mockResolvedValueOnce(response);
      }
      const old =
        kind === "single"
          ? bank.ensureReady("task", "line")
          : bank.warmupBatch("task", ["line"]);
      await reading[0].promise;
      if (kind === "single") bank.revoke("task", "line");
      else bank.revokeAll();
      const fresh = bank.ensureReady("task", "line");
      await reading[1].promise;
      const identity = bank.getEntry("task", "line")?.inFlight;
      expect(identity).toBeDefined();
      first.resolve(new Blob(["old"]));
      await old;
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(getBlobUrlForAudio(clip.audio_url)).toBeUndefined();
      expect(bank.getEntry("task", "line")?.inFlight).toBe(identity);
      expect(bank.getEntry("task", "line")?.status).toBe("downloading");
      second.resolve(new Blob(["current"]));
      await fresh;
      expect(URL.createObjectURL).toHaveBeenCalledOnce();
      expect(getPatientBlob("blob:audio")?.size).toBe(7);
      expect(bank.getEntry("task", "line")?.status).toBe("ready");
    },
  );

  it("reopens the same prompt immediately after cancelling a pending cache read", async () => {
    const { cache } = setupCacheStorage();
    const bank = makeBank();
    const oldHit = createDeferred<Response>();
    const newHit = createDeferred<Response>();
    const read = [createDeferred<void>(), createDeferred<void>()];
    const first = new AbortController();
    const second = new AbortController();
    vi.mocked(cache.match)
      .mockImplementationOnce(() => {
        read[0].resolve();
        return oldHit.promise;
      })
      .mockImplementationOnce(() => {
        read[1].resolve();
        return newHit.promise;
      });
    const old = bank.ensureReady("task", "line", first.signal);
    await read[0].promise;
    first.abort();
    expect(bank.getEntry("task", "line")?.inFlight).toBeUndefined();
    const fresh = bank.ensureReady("task", "line", second.signal);
    await read[1].promise;
    const next = bank.getEntry("task", "line")?.inFlight;
    expect(next).toBeDefined();
    oldHit.resolve(createResponse("old"));
    await old;
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(bank.getEntry("task", "line")?.inFlight).toBe(next);
    newHit.resolve(createResponse("current"));
    await fresh;
    expect(getPatientBlob("blob:audio")?.size).toBe(7);
    expect(bank.getEntry("task", "line")?.status).toBe("ready");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not publish stale warm-up results after the session is cleared", async () => {
    const result = createDeferred<PrefetchBatchResult>();
    const bank = new PatientAudioBank({
      prefetchSingle: async () => clip,
      prefetchBatch: () => result.promise,
    });
    const pending = bank.warmupBatch("task", ["line"]);
    bank.revokeAll();
    result.resolve({ items: [{ ...clip, statement_id: "line" }] });
    await pending;
    expect(fetch).not.toHaveBeenCalled();
    expect(bank.getEntries()).toEqual([]);
  });
});
