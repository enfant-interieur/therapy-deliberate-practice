import { z } from "zod";

export const PORTRAIT_COUNT = 32;
export const SAVED_LIMIT = 100;
export const QUEUE_LIMIT = 24;
export const GOAL_LIMIT = 35;
const list = (limit: number) =>
  z
    .array(z.string().regex(/^[A-Za-z0-9_-]{1,160}$/))
    .max(limit)
    .refine((ids) => ids.length === new Set(ids).size);

export const practicePlanSchema = z
  .object({
    revision: z.number().int().nonnegative().max(2147483647),
    portrait: z
      .number()
      .int()
      .min(0)
      .max(PORTRAIT_COUNT - 1)
      .nullable(),
    weeklyGoal: z.number().int().min(1).max(GOAL_LIMIT).nullable(),
    saved: list(SAVED_LIMIT),
    queue: list(QUEUE_LIMIT),
  })
  .strict();

export type PracticePlan = z.infer<typeof practicePlanSchema>;
