import { isCharacter, type Character } from "./cast";
import { sceneFile, type Environment, type SceneAsset } from "./locations";

export const asSceneUrl = (
  id: Environment,
  asset: SceneAsset,
  person?: Character,
) => "/avatars/scenes/" + sceneFile(id, asset, person);

export const characterPhoto = (id: Character) =>
  "/avatars/characters/" + id + ".webp";

export async function loadPatientModel(
  signal: AbortSignal,
  id: Character = "violet",
) {
  if (!isCharacter(id)) throw new Error("avatar_unknown_character");
  signal.throwIfAborted();
  const response = await fetch("/avatars/patient-" + id + ".glb", {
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
