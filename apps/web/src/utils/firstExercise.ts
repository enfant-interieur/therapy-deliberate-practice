import type { Task } from "@deliberate/shared";

type Option = Pick<
  Task,
  "id" | "title" | "language" | "is_published" | "base_difficulty"
>;
const primary = (language: string) =>
  language.toLowerCase().split(/[-_]/, 1)[0];

export function firstExercise(tasks: Option[], language: string) {
  // Keep library ordering for ties, including the user's selected sort order.
  const desired = primary(language);
  let best: Option | undefined;
  for (const task of tasks) {
    if (
      !task.is_published ||
      !task.language ||
      primary(task.language) !== desired ||
      !task.title?.trim() ||
      !Number.isFinite(task.base_difficulty)
    )
      continue;
    if (!best || task.base_difficulty < best.base_difficulty) best = task;
  }
  return best;
}
