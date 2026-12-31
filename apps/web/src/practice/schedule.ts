import type { Task } from "@deliberate/shared";
import { inLanguage } from "./catalogue";

// Calculate a civil-day ordinal. A Zurich day can be 23 or 25 hours long.
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const dayMs = 86_400_000;
export function dayNumber(date: Date) {
  const parts = calendar.formatToParts(date);
  const value = (name: string) =>
    Number(parts.find((part) => part.type === name)?.value);
  return Date.UTC(value("year"), value("month") - 1, value("day")) / dayMs;
}
export const mondayOf = (day: number) => day - ((day + 3) % 7);
export function dailyExercise(
  tasks: Task[],
  language: string,
  day: number,
): Task | undefined {
  const eligible = inLanguage(tasks, language).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  return eligible.length ? eligible[day % eligible.length] : undefined;
}

export type PracticeResult = {
  task_id: string;
  completed_at: string;
  overall_pass: boolean;
};
function completedDays(attempts: PracticeResult[], today: number) {
  return attempts.flatMap((attempt) => {
    const date = new Date(attempt.completed_at);
    if (!Number.isFinite(date.valueOf())) return [];
    const day = dayNumber(date);
    return day <= today ? [{ attempt, day, time: date.valueOf() }] : [];
  });
}

export function weekProgress(attempts: PracticeResult[], today: number) {
  const start = mondayOf(today);
  const days = completedDays(attempts, today).filter(({ day }) => day >= start);
  return {
    count: days.length,
    activeDays: new Set(days.map(({ day }) => day)),
  };
}

export function reviewSchedule(
  tasks: Task[],
  attempts: PracticeResult[],
  today: number,
) {
  const entries = new Map<string, { last: number; passes: number }>();
  const ordered = completedDays(attempts, today).sort(
    (a, b) => a.time - b.time,
  );
  for (const { attempt, day } of ordered) {
    const previous = entries.get(attempt.task_id);
    // Same-day retries can repair a miss but cannot advance several intervals.
    const passes = attempt.overall_pass
      ? previous?.last === day
        ? Math.max(1, previous.passes)
        : (previous?.passes ?? 0) + 1
      : 0;
    entries.set(attempt.task_id, { last: day, passes });
  }
  return tasks
    .flatMap((task) => {
      const result = entries.get(task.id);
      if (!task.is_published || !result) return [];
      const interval = [1, 3, 7, 14][Math.min(result.passes, 3)];
      return [
        { task, interval, last: result.last, due: result.last + interval },
      ];
    })
    .sort((a, b) => a.due - b.due || a.task.id.localeCompare(b.task.id));
}
