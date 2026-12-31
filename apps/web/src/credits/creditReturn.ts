import { learningReturn } from "../practice/learningReturn";
import { practiceTaskId } from "../utils/exerciseDestination";

export type CreditReturn = {
  practiceOwner: string;
  practicePath: string;
  practiceSession?: string;
  learningReturn?: string;
};

// Keep only the public exercise, the current tab's session reference and
// the allowlisted learning destination. Never persist arbitrary router state.
export function creditReturn(
  value: unknown,
  owner: string | null,
): CreditReturn | undefined {
  const state = value as Partial<CreditReturn> | null;
  if (
    !owner ||
    state?.practiceOwner !== owner ||
    typeof state.practicePath !== "string"
  )
    return;
  const task = practiceTaskId(state.practicePath);
  if (!task) return;
  const session = state.practiceSession;
  return {
    practiceOwner: owner,
    practicePath: "/practice/" + task,
    practiceSession:
      typeof session === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(session)
        ? session
        : undefined,
    learningReturn: learningReturn(state)?.path,
  };
}

const keyFor = (order: string) => "quoti.creditReturn." + order;

// Only the order ID and outcome go in the return URL. The destination stays in this tab,
// separate from the existing account-scoped practice draft.
export function rememberCreditReturn(order: string, value?: CreditReturn) {
  if (!value) return;
  const destination = creditReturn(value, value.practiceOwner);
  if (!destination) return;
  try {
    window.sessionStorage.setItem(keyFor(order), JSON.stringify(destination));
  } catch {
    // Storage is optional. Never interrupt an approved checkout.
  }
}

export function restoreCreditReturn(order: string, owner: string) {
  try {
    const saved = window.sessionStorage.getItem(keyFor(order));
    return saved ? creditReturn(JSON.parse(saved), owner) : undefined;
  } catch {
    return undefined;
  }
}
