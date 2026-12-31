import { and, asc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { attempts, tasks, taskCriteria, taskExamples } from "../db/schema";
import type { ApiDatabase } from "../db/types";

// Project only the scored rubric rows used by the private comparison. Legacy records
// may have an overall score but no compatible rubric, and can still be retried.
const scoreRows = z.object({
  criterion_scores: z.array(
    z.object({
      criterion_id: z.string(),
      score: z.number().min(0).max(4),
      rationale_short: z.string().max(800),
    }),
  ),
});

export async function attemptFeedback(
  db: ApiDatabase,
  userId: string,
  id: string,
) {
  const [row] = await db
    .select({
      id: attempts.id,
      taskId: attempts.task_id,
      exampleId: attempts.example_id,
      evaluation: attempts.evaluation,
    })
    .from(attempts)
    .innerJoin(
      tasks,
      and(eq(tasks.id, attempts.task_id), eq(tasks.is_published, true)),
    )
    .innerJoin(
      taskExamples,
      and(
        eq(taskExamples.id, attempts.example_id),
        eq(taskExamples.task_id, attempts.task_id),
      ),
    )
    .where(
      and(
        eq(attempts.user_id, userId),
        eq(attempts.id, id),
        isNotNull(attempts.completed_at),
      ),
    )
    .limit(1);
  if (!row) return null;
  const stored = scoreRows.safeParse(row.evaluation);
  const scores = new Map(
    stored.data?.criterion_scores.map((score) => [score.criterion_id, score]),
  );
  const labels = await db
    .select({ id: taskCriteria.id, label: taskCriteria.label })
    .from(taskCriteria)
    .where(eq(taskCriteria.task_id, row.taskId))
    .orderBy(asc(taskCriteria.sort_order));
  return {
    id: row.id,
    taskId: row.taskId,
    exampleId: row.exampleId,
    criteria: labels.flatMap((criterion) => {
      const score = scores.get(criterion.id);
      return score
        ? [
            {
              ...criterion,
              score: score.score,
              rationale: score.rationale_short,
            },
          ]
        : [];
    }),
  };
}
