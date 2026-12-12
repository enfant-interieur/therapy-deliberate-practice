import {
  and,
  desc,
  eq,
  exists,
  isNotNull,
  isNull,
  notExists,
  sql,
} from "drizzle-orm";
import type { ApiDatabase } from "../db/types";
import {
  attempts,
  practiceSessionItems as items,
  practiceSessions as sessions,
  taskExamples,
  tasks,
} from "../db/schema";
import { publishedTasksCondition } from "./taskPublication";

// The library needs a single destination. Let the database stop at the first
// eligible session, without transferring the user's history or patient text.
export async function latestUnfinishedPractice(db: ApiDatabase, owner: string) {
  const completed = db
    .select({ one: sql<number>`1` })
    .from(attempts)
    .where(
      and(
        eq(attempts.session_id, items.session_id),
        eq(attempts.session_item_id, items.id),
        eq(attempts.user_id, owner),
        isNotNull(attempts.completed_at),
      ),
    );
  const unfinished = db
    .select({ one: sql<number>`1` })
    .from(items)
    .innerJoin(
      taskExamples,
      and(
        eq(taskExamples.id, items.example_id),
        eq(taskExamples.task_id, items.task_id),
      ),
    )
    .where(
      and(
        eq(items.session_id, sessions.id),
        eq(items.task_id, sessions.source_task_id),
        notExists(completed),
      ),
    );
  const [destination] = await db
    .select({
      session_id: sessions.id,
      task_id: tasks.id,
      title: tasks.title,
    })
    .from(sessions)
    .innerJoin(
      tasks,
      and(eq(tasks.id, sessions.source_task_id), publishedTasksCondition()),
    )
    .where(
      and(
        eq(sessions.user_id, owner),
        eq(sessions.mode, "single_task"),
        isNull(sessions.ended_at),
        exists(unfinished),
      ),
    )
    .orderBy(desc(sessions.created_at))
    .limit(1);
  return destination ?? null;
}
