export const characters = [
  "violet",
  "malik",
  "elise",
  "kenji",
  "nadia",
  "rafael",
] as const;
export type Character = (typeof characters)[number];
export const characterName: Record<Character, string> = {
  violet: "Violet",
  malik: "Malik",
  elise: "Élise",
  kenji: "Kenji",
  nadia: "Nadia",
  rafael: "Rafael",
};
export const isCharacter = (value: unknown): value is Character =>
  characters.some((id) => id === value);

const key = "studio.patient.character.v1";
export function savedCharacter(): Character {
  try {
    const value = localStorage.getItem(key);
    if (isCharacter(value)) return value;
  } catch {
    /* A blocked preference store is fine. */
  }
  return "violet";
}

export function rememberCharacter(id: Character) {
  try {
    localStorage.setItem(key, id);
  } catch {
    /* Changes remain available for this view. */
  }
}
