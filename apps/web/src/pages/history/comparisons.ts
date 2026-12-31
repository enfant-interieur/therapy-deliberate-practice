import type { AttemptSummary } from "../../store/api";

export function chronological(left: AttemptSummary, right: AttemptSummary) {
  return (
    Date.parse(left.completed_at) - Date.parse(right.completed_at) ||
    left.id.localeCompare(right.id)
  );
}

export function comparisons(
  selected: AttemptSummary,
  attempts: AttemptSummary[],
) {
  return attempts
    .filter(
      (item) => item.id !== selected.id && item.task_id === selected.task_id,
    )
    .sort(
      (a, b) =>
        Number(compatible(selected, b)) - Number(compatible(selected, a)) ||
        Number(b.example_id === selected.example_id) -
          Number(a.example_id === selected.example_id) ||
        chronological(b, a),
    );
}

// Changes only make sense for the same published prompt, difficulty and scoring mode.
export function compatible(before: AttemptSummary, after: AttemptSummary) {
  return (
    before.task_id === after.task_id &&
    before.example_id === after.example_id &&
    before.example_difficulty === after.example_difficulty &&
    before.score_trust === after.score_trust
  );
}
