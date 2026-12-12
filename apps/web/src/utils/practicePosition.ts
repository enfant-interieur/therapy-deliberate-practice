import type { PracticeSessionSummary } from "../store/api";

export function initialPosition(
  session: PracticeSessionSummary,
  saved: string | null,
) {
  const {
    items,
    completed_count: count,
    first_unfinished_item_id: next,
  } = session;
  // Number(null) is zero, which is also a legitimate saved position.
  if (
    saved !== null &&
    /^(0|[1-9]\d*)$/.test(saved) &&
    Number(saved) < items.length
  )
    return Number(saved);
  const index = next
    ? items.findIndex((item) => item.session_item_id === next)
    : -1;
  if (index >= 0) return index;
  // Older servers only return a count. A finished session opens its last item.
  const last = Math.max(0, items.length - 1);
  return Number.isSafeInteger(count) ? Math.max(0, Math.min(count, last)) : 0;
}
