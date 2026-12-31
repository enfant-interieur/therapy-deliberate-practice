import { and, eq, sql } from "drizzle-orm";
import type { PracticePlan } from "@deliberate/shared";
import { practicePlans, tasks } from "../db/schema";
import type { ApiDatabase } from "../db/types";

async function publishedIds(db: ApiDatabase, plan: PracticePlan) {
  const ids = [...new Set([...plan.saved, ...plan.queue])];
  if (!ids.length) return new Set<string>();
  // One bound parameter, including at the maximum list sizes on D1.
  const rows = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.is_published, true),
        sql`${tasks.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
      ),
    );
  return new Set(rows.map((row) => row.id));
}

export async function readPracticePlan(
  db: ApiDatabase,
  userId: string,
): Promise<PracticePlan> {
  const [row] = await db
    .select()
    .from(practicePlans)
    .where(eq(practicePlans.userId, userId))
    .limit(1);
  if (!row)
    return {
      revision: 0,
      portrait: null,
      weeklyGoal: null,
      saved: [],
      queue: [],
    };
  const eligible = await publishedIds(db, row);
  return {
    revision: row.revision,
    portrait: row.portrait,
    weeklyGoal: row.weeklyGoal,
    saved: row.saved.filter((id) => eligible.has(id)),
    queue: row.queue.filter((id) => eligible.has(id)),
  };
}

export async function savePracticePlan(
  db: ApiDatabase,
  userId: string,
  plan: PracticePlan,
) {
  const eligible = await publishedIds(db, plan);
  if ([...plan.saved, ...plan.queue].some((id) => !eligible.has(id)))
    return "unavailable" as const;
  const next = { ...plan, revision: plan.revision + 1 };
  // Compare and write in one statement. Concurrent tabs cannot clobber each other's changes.
  const fields = { revision: practicePlans.revision };
  const changed =
    plan.revision === 0
      ? await db
          .insert(practicePlans)
          .values({ ...next, userId })
          .onConflictDoNothing()
          .returning(fields)
      : await db
          .update(practicePlans)
          .set(next)
          .where(
            and(
              eq(practicePlans.userId, userId),
              eq(practicePlans.revision, plan.revision),
            ),
          )
          .returning(fields);
  return changed.length ? next : ("conflict" as const);
}
