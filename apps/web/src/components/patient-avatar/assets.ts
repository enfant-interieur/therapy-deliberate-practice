import type { Environment } from "./environments";

export const asSceneUrl = (
  id: Environment,
  asset: "small" | "room" | "seat" | "still",
) => "/avatars/scenes/" + id + (asset === "room" ? "" : "-" + asset) + ".webp";

export async function loadPatientModel(signal: AbortSignal) {
  const response = await fetch("/avatars/patient-violet.glb", {
    signal,
    redirect: "error",
    mode: "same-origin",
  });
  const limit = 2 * 1024 * 1024;
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("Content-Length")) > limit
  ) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("avatar_asset_unavailable");
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.byteLength > limit) {
        await reader.cancel().catch(() => undefined);
        throw new Error("avatar_asset_too_large");
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (!length) throw new Error("avatar_asset_invalid");
  return bytes.buffer.slice(0, length);
}
