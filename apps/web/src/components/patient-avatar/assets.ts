import { rehearsalClip } from "./rehearsalClip";
import { rehearsalFile, type StoryPart } from "./rehearsalFile";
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
  return readAsset("/avatars/patient-" + id + ".glb", signal, 2 * 1024 * 1024);
}

export async function loadRehearsalClip(
  signal: AbortSignal,
  id: Character,
  language: "en" | "fr",
  part: StoryPart = "opening",
) {
  const bytes = await readAsset(
    "/rehearsal/" + rehearsalFile(id, language, part),
    signal,
    160 * 1024,
    true,
  );
  return rehearsalClip(bytes);
}

async function readAsset(
  path: string,
  signal: AbortSignal,
  limit: number,
  recording = false,
) {
  signal.throwIfAborted();
  const response = await fetch(path, {
    signal,
    redirect: "error",
    mode: "same-origin",
    ...(recording ? { credentials: "omit" as const } : {}),
  });
  if (
    !response.ok ||
    !response.body ||
    (recording &&
      !/^audio\/(?:mpeg|mp3)\b/i.test(
        response.headers.get("Content-Type") ?? "",
      )) ||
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
