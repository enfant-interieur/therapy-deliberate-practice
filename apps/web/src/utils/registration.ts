import type { Task } from "@deliberate/shared";
import { practiceTaskId } from "./exerciseDestination";

export type Starter = Pick<Task, "id" | "title" | "base_difficulty">;
export type RegistrationLanguage = "en" | "fr";

// Only a public exercise ID can become a destination. Never pass a title,
// an entire task, or a URL supplied by catalogue data into the email link.
export function registrationChoices(
  data: Task[] | undefined,
  language: RegistrationLanguage,
): Starter[] {
  const choices: Starter[] = [];
  if (!Array.isArray(data)) return choices;
  for (const task of data) {
    if (
      !task ||
      task.is_published !== true ||
      task.language !== language ||
      typeof task.id !== "string" ||
      practiceTaskId("/practice/" + task.id) !== task.id ||
      typeof task.title !== "string" ||
      !task.title.trim() ||
      !Number.isInteger(task.base_difficulty) ||
      task.base_difficulty < 1 ||
      task.base_difficulty > 5 ||
      choices.some((choice) => choice.id === task.id)
    )
      continue;
    choices.push({
      id: task.id,
      title: task.title.trim(),
      base_difficulty: task.base_difficulty,
    });
  }
  return choices
    .sort((a, b) => a.base_difficulty - b.base_difficulty)
    .slice(0, 3);
}

function publicDestination(target: string | null) {
  if (target === "/") return true;
  const id = target && practiceTaskId(target);
  return !!id && target === "/practice/" + id;
}

// Only the language travels in local navigation state. Reuse it for a
// resend from the plain sign-in link, never to choose a destination.
export function registrationResendLanguage(
  url: URL,
  hint: unknown,
): RegistrationLanguage | undefined {
  if (url.pathname !== "/login" || url.hash || (hint !== "en" && hint !== "fr"))
    return;
  if (!url.search) return hint;
  const params = url.searchParams;
  if (params.size === 1 && publicDestination(params.get("returnTo")))
    return hint;
}

// A display preference for a fresh browser, never proof of verification.
// Read only the narrow form of the callback our direct signup sends.
export function registrationLanguage(
  url: URL,
): RegistrationLanguage | undefined {
  if (url.pathname !== "/login" || url.hash) return;
  const params = url.searchParams;
  const lang = params.get("lang");
  const target = params.get("returnTo");
  if (
    params.size !== 3 ||
    params.get("verified") !== "1" ||
    (lang !== "en" && lang !== "fr") ||
    !publicDestination(target)
  )
    return;
  return lang;
}
