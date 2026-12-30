import { isCharacter, type Character } from "./cast";

export type StoryPart = "opening" | "followUp";

export function rehearsalFile(
  person: Character,
  language: "en" | "fr",
  part: StoryPart = "opening",
) {
  if (
    !isCharacter(person) ||
    (language !== "en" && language !== "fr") ||
    (part !== "opening" && part !== "followUp")
  )
    throw new Error("unknown_rehearsal");
  return person + "-" + language + (part === "opening" ? ".mp3" : "-2.mp3");
}
