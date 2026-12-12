const CACHE_NAME = "patient-audio-v1";
const READ_BUDGET_MS = 350;

const blobUrlByAudioUrl = new Map<string, string>();

// Share only the bank's patient prompt. Its lifetime follows the object URL.
const patientBlobs = new Map<string, Blob>();
export const getPatientBlob = (url: string) => patientBlobs.get(url);

// Storage may be disabled, full or busy. Bound the entire read, including
// the body. A late result has no side effects and cannot replace a playing cue.
export async function readCachedAudio(audioUrl: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lookup = async () => {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(audioUrl);
    if (hit?.ok) return hit.blob();
  };
  try {
    return await Promise.race([
      lookup(),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), READ_BUDGET_MS);
      }),
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// Save the original response in the background. Playback already has the
// bytes and must never start a second transfer because a disk write failed.
export async function putIfMissing(
  audioUrl: string,
  response: Response,
  current: () => boolean,
) {
  try {
    if (!current() || typeof caches === "undefined") return;
    const cache = await caches.open(CACHE_NAME);
    if (!current()) return;
    const existing = await cache.match(audioUrl);
    if (existing || !current()) return;
    await cache.put(audioUrl, response);
  } catch {
    // An in-memory prompt is sufficient, including for offline lip analysis.
  }
}

export const getBlobUrlForAudio = (audioUrl: string) =>
  blobUrlByAudioUrl.get(audioUrl);

export const toBlobUrl = (audioUrl: string, blob: Blob) => {
  const existing = blobUrlByAudioUrl.get(audioUrl);
  if (existing) return existing;
  const blobUrl = URL.createObjectURL(blob);
  blobUrlByAudioUrl.set(audioUrl, blobUrl);
  patientBlobs.set(blobUrl, blob);
  return blobUrl;
};

export const revokeBlobUrl = (audioUrl: string) => {
  const blobUrl = blobUrlByAudioUrl.get(audioUrl);
  if (!blobUrl) return;
  URL.revokeObjectURL(blobUrl);
  patientBlobs.delete(blobUrl);
  blobUrlByAudioUrl.delete(audioUrl);
};

export const revokeAllBlobUrls = () => {
  blobUrlByAudioUrl.forEach((blobUrl) => URL.revokeObjectURL(blobUrl));
  blobUrlByAudioUrl.clear();
  patientBlobs.clear();
};
