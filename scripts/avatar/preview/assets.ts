import type { Environment } from "../../../apps/web/src/components/patient-avatar/environments";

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
export const sample = () =>
  new Blob([bytes("narration.wav")], { type: "audio/wav" });
export function asSceneUrl(
  id: Environment,
  kind: "small" | "room" | "seat" | "still",
) {
  return asset(
    id + (kind === "room" ? "" : "-" + kind) + ".webp",
    "image/webp",
  );
}
export async function loadPatientModel(signal: AbortSignal) {
  signal.throwIfAborted();
  return bytes("patient-violet.glb").buffer;
}
