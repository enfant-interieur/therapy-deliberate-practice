import { useSyncExternalStore } from "react";

export const environments = [
  "office",
  "grove",
  "bench",
  "oak",
  "meadow",
] as const;
export type Environment = (typeof environments)[number];
export type Backdrop = {
  id: Environment;
  image: HTMLImageElement;
  seat: HTMLImageElement;
};
export const asSceneUrl = (
  id: Environment,
  asset: "small" | "room" | "seat" | "still",
) => "/avatars/scenes/" + id + (asset === "room" ? "" : "-" + asset) + ".webp";

const key = "studio.patient.scene.v1";
type Preference = { id: Environment; match: boolean };
export function readPreference(): Preference | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (environments.includes(saved?.id) && typeof saved.match === "boolean")
      return { id: saved.id, match: saved.match };
  } catch {
    // Private browsing or a corrupt preference must never block practice.
  }
  return null;
}

let preference: Preference | null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function current() {
  if (preference === undefined) preference = readPreference();
  return preference;
}
export const useEnvironment = () => useSyncExternalStore(subscribe, current);

export function rememberEnvironment(id: Environment, match: boolean) {
  if (current()?.id === id && current()?.match === match) return;
  preference = { id, match };
  try {
    localStorage.setItem(key, JSON.stringify(preference));
  } catch {
    // Retain the choice for this tab even if persistence is unavailable.
  }
  listeners.forEach((listener) => listener());
}
