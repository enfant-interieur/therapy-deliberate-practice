import {
  sceneFile,
  type Environment,
  type SceneAsset,
} from "../../../apps/web/src/components/patient-avatar/locations";

import {
  rehearsalFile,
  type StoryPart,
} from "../../../apps/web/src/components/patient-avatar/rehearsalFile";
import { rehearsalClip } from "../../../apps/web/src/components/patient-avatar/rehearsalClip";
import type { Character } from "../../../apps/web/src/components/patient-avatar/cast";
// This module replaces the network adapter only in the standalone preview.
const files: Record<string, string> = JSON.parse(
  document.getElementById("files")!.textContent!,
);
const urls = new Map<string, string>();
function bytes(name: string) {
  if (!Object.hasOwn(files, name)) throw new Error("Missing preview asset");
  const binary = atob(files[name]);
  const data = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
  return data;
}
export function asset(name: string, type: string) {
  const url = urls.get(name);
  if (url) return url;
  const result = URL.createObjectURL(new Blob([bytes(name)], { type }));
  urls.set(name, result);
  return result;
}
export const sample = (filename: string) =>
  new Blob([bytes(filename)], { type: "audio/wav" });
export function asSceneUrl(
  id: Environment,
  kind: SceneAsset,
  person?: Character,
) {
  return asset(sceneFile(id, kind, person), "image/webp");
}
export const characterPhoto = (id: Character) =>
  asset("characters/" + id + ".webp", "image/webp");
export async function loadPatientModel(
  signal: AbortSignal,
  id: Character = "violet",
) {
  signal.throwIfAborted();
  return bytes("patient-" + id + ".glb").buffer;
}

export async function loadRehearsalClip(
  signal: AbortSignal,
  id: Character,
  language: "en" | "fr",
  part: StoryPart = "opening",
) {
  signal.throwIfAborted();
  const name = rehearsalFile(id, language, part);
  return rehearsalClip(bytes(name).buffer);
}
