import { z } from "zod";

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

// These are private participation markers. A client can never assign points,
// create a completed answer or nominate someone else's account.
export const practiceActivities = {
  filter: { xp: 3, limit: 3 },
  exercise: { xp: 5, limit: 10 },
  path: { xp: 6, limit: 4 },
  today: { xp: 8, limit: 1 },
  guide: { xp: 4, limit: 4 },
  rehearsal: { xp: 5, limit: 1 },
  scene: { xp: 3, limit: 5 },
  speaker: { xp: 4, limit: 5 },
  listen: { xp: 6, limit: 12 },
  followUp: { xp: 6, limit: 6 },
  reply: { xp: 12, limit: 12 },
  rewrite: { xp: 16, limit: 12 },
  save: { xp: 5, limit: 8 },
  queue: { xp: 5, limit: 8 },
  goal: { xp: 10, limit: 1 },
  portrait: { xp: 5, limit: 1 },
  start: { xp: 5, limit: 8 },
  resume: { xp: 5, limit: 4 },
  feedback: { xp: 8, limit: 12 },
  retry: { xp: 6, limit: 8 },
  history: { xp: 4, limit: 3 },
  compare: { xp: 10, limit: 6 },
  group: { xp: 10, limit: 3 },
  round: { xp: 5, limit: 8 },
  profile: { xp: 5, limit: 1 },
  settings: { xp: 4, limit: 1 },
  sound: { xp: 4, limit: 1 },
} as const;

export type Activity = keyof typeof practiceActivities;
export const activityNames = Object.keys(practiceActivities) as Activity[];
const activity = z.enum(activityNames);
const count = z.number().int().min(0).max(2_147_483_647);
export const practiceMarker = z
  .object({
    activity,
    day: count,
    slot: z.number().int().min(1),
  })
  .strict()
  .refine((m) => m.slot <= practiceActivities[m.activity].limit);
export type PracticeMarker = z.infer<typeof practiceMarker>;
const counts = z.partialRecord(activity, count);
export const progressSchema = z
  .object({
    day: count,
    total: counts,
    today: counts,
    responses: count,
    exercises: count,
  })
  .strict();
export type PracticeProgress = z.infer<typeof progressSchema>;
export function emptyProgress(day: number): PracticeProgress {
  return { day, total: {}, today: {}, responses: 0, exercises: 0 };
}

export const responseXp = 35;
export const newExerciseXp = 15;

export function practicePoints(progress: PracticeProgress) {
  return activityNames.reduce(
    (sum, key) => sum + (progress.total[key] ?? 0) * practiceActivities[key].xp,
    progress.responses * responseXp + progress.exercises * newExerciseXp,
  );
}

export const companionLevels = [1, 2, 4, 7, 12, 20] as const;
export function levelThreshold(level: number) {
  const n = level - 1;
  return n * (45 + 5 * n);
}

export function practiceLevel(xp: number) {
  const level = 1 + Math.floor((Math.sqrt(45 * 45 + 20 * xp) - 45) / 10);
  const from = levelThreshold(level);
  const to = levelThreshold(level + 1);
  const stage = companionLevels.filter((min) => min <= level).length;
  return {
    level,
    stage,
    xp,
    current: xp - from,
    span: to - from,
    left: to - xp,
  };
}
