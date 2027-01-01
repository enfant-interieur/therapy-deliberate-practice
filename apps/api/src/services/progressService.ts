import { and, eq, gt, lt, sql } from "drizzle-orm";
import {
  activityNames,
  emptyProgress,
  type PracticeMarker,
} from "@deliberate/shared";
import {
  practiceActivity as marks,
  userTaskProgress as tasks,
} from "../db/schema";
import type { ApiDatabase } from "../db/types";

export async function readProgress(
  db: ApiDatabase,
  userId: string,
  day: number,
) {
  // The existing completion triggers already credit retries and finalized
  // multiplayer submissions exactly once. Never read a transcript, provider,
  // score, session history, or the credit wallet to calculate participation.
  const [entries, [practice]] = await Promise.all([
    db.select().from(marks).where(eq(marks.userId, userId)),
    db
      .select({
        exercises: sql<number>`count(*)`,
        responses: sql<number>`coalesce(sum(${tasks.attempt_count}),0)`,
      })
      .from(tasks)
      .where(and(eq(tasks.user_id, userId), gt(tasks.attempt_count, 0))),
  ]);
  const progress = emptyProgress(day);
  progress.responses = practice.responses;
  progress.exercises = practice.exercises;
  for (const key of activityNames) {
    const row = entries.find((entry) => entry.activity === key);
    if (!row) continue;
    progress.total[key] = row.totalCount;
    if (row.day === day) progress.today[key] = row.dailyCount;
  }
  return progress;
}

// Compare and increment in one statement. A retry, duplicate click sent by
// another tab or an out-of-order claim cannot assign or skip multiple awards.
export async function recordProgress(
  db: ApiDatabase,
  userId: string,
  marker: PracticeMarker,
  day: number,
) {
  const { activity, slot } = marker;
  if (marker.day !== day) return;
  const next = sql`${marks.totalCount} + 1`;
  if (slot === 1) {
    await db
      .insert(marks)
      .values({ userId, activity, day, totalCount: 1, dailyCount: 1 })
      .onConflictDoUpdate({
        target: [marks.userId, marks.activity],
        set: { day, dailyCount: 1, totalCount: next },
        setWhere: lt(marks.day, day),
      });
  } else {
    await db
      .update(marks)
      .set({ dailyCount: slot, totalCount: next })
      .where(
        and(
          eq(marks.userId, userId),
          eq(marks.activity, activity),
          eq(marks.day, day),
          eq(marks.dailyCount, slot - 1),
        ),
      );
  }
}
