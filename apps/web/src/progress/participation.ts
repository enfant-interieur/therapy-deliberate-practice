import {
  type Activity,
  type PracticeProgress,
  activityNames,
  practiceActivities,
  dayNumber,
  emptyProgress,
  progressSchema,
} from "@deliberate/shared";
import { withLocalStorage } from "../utils/optionalStorage";

export const guestKey = "quoti.therapy.guest-xp.v1";

// A response refresh can finish after a more recent activity. Never roll a
// counter back. Only merge within a single identity (the query's cache key).
export function mergeProgress(a: PracticeProgress, b: PracticeProgress) {
  const result = emptyProgress(Math.max(a.day, b.day));
  result.exercises = Math.max(a.exercises, b.exercises);
  result.responses = Math.max(a.responses, b.responses);
  for (const key of activityNames) {
    const total = Math.max(a.total[key] ?? 0, b.total[key] ?? 0);
    const today = Math.max(
      a.day === result.day ? (a.today[key] ?? 0) : 0,
      b.day === result.day ? (b.today[key] ?? 0) : 0,
    );
    if (today) result.today[key] = today;
    if (total) result.total[key] = total;
  }
  return result;
}

export function nextMarker(snapshot: PracticeProgress, activity: Activity) {
  const slot = (snapshot.today[activity] ?? 0) + 1;
  return slot <= practiceActivities[activity].limit
    ? { activity, day: snapshot.day, slot }
    : null;
}

export function readGuest(day: number) {
  const saved = withLocalStorage((storage) => {
    const value = storage.getItem(guestKey);
    if (!value || value.length > 4096) return;
    return progressSchema.safeParse(JSON.parse(value)).data;
  });
  if (!saved || saved.day > day) return emptyProgress(day);
  // Guests never have server-confirmed exercises or responses.
  return {
    ...emptyProgress(day),
    total: saved.total,
    today: saved.day === day ? saved.today : {},
  };
}

export function recordGuest(previous: PracticeProgress, activity: Activity) {
  const day = dayNumber(new Date());
  const current = mergeProgress(previous, readGuest(day));
  const marker = nextMarker(current, activity);
  if (!marker) return current;
  current.today[activity] = marker.slot;
  current.total[activity] = (current.total[activity] ?? 0) + 1;
  withLocalStorage((storage) =>
    storage.setItem(guestKey, JSON.stringify(current)),
  );
  return current;
}
