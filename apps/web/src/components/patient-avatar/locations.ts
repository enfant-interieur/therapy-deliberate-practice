export const environments = [
  "office",
  "grove",
  "ritual",
  "bench",
  "oak",
  "meadow",
] as const;
export type Environment = (typeof environments)[number];
export type SceneAsset = "room" | "seat" | "guide" | "still" | "small";

export function physicalSet(id: Environment) {
  return id === "ritual" ? "grove" : id;
}
export function sceneFile(id: Environment, kind: SceneAsset) {
  if (kind === "guide" && id !== "ritual") return "therapist.webp";
  const set = kind === "room" || kind === "seat" ? physicalSet(id) : id;
  return set + (kind === "room" ? "" : "-" + kind) + ".webp";
}
