import { and, desc, eq, sql, isNotNull } from "drizzle-orm";
import type { ApiDatabase } from "../db/types";
import { attempts, practicePlans, tasks, users } from "../db/schema";

export type LeaderboardQuery = {
  tags: string[];
  skillDomain: string | null;
  language: string | null;
  limit: number;
};

export type LeaderboardEntry = {
  user_id: string;
  display_name: string;
  portrait: number | null;
  score: number;
  played: number;
  last_active_at: number | null;
};

export type UserProfileStats = {
  average_score: number;
  tasks_played: number;
  last_active_at: number | null;
};

const buildTaskFilters = (query: LeaderboardQuery) => {
  const filters = [eq(tasks.is_published, true)];
  if (query.skillDomain) {
    filters.push(eq(tasks.skill_domain, query.skillDomain));
  }
  if (query.language) {
    filters.push(eq(tasks.language, query.language));
  }
  if (query.tags.length > 0) {
    // Exact tags, including punctuation. Bind the whole selection once so
    // large filters and catalogues do not consume D1's query parameters.
    filters.push(sql`EXISTS (
      SELECT 1 FROM json_each(CASE WHEN json_valid(${tasks.tags}) THEN ${tasks.tags} ELSE '[]' END) AS tag
      WHERE tag.value COLLATE NOCASE IN (SELECT value FROM json_each(${JSON.stringify(query.tags)}))
    )`);
  }
  return filters;
};

// A public nickname must never be derived from account credentials.
const buildDisplayName = (name: string | null) => name?.trim() || "Anonymous";

export const fetchLeaderboardEntries = async (
  db: ApiDatabase,
  query: LeaderboardQuery,
): Promise<LeaderboardEntry[]> => {
  const attemptFilters = [
    ...buildTaskFilters(query),
    eq(attempts.score_trust, "cloud_trusted"),
    isNotNull(attempts.completed_at),
    isNotNull(attempts.overall_score),
  ];

  const latestAttemptSubquery = db
    .select({
      user_id: attempts.user_id,
      task_id: attempts.task_id,
      completed_at: sql<number>`max(${attempts.completed_at})`.as(
        "completed_at",
      ),
    })
    .from(attempts)
    .innerJoin(tasks, eq(tasks.id, attempts.task_id))
    .where(and(...attemptFilters))
    .groupBy(attempts.user_id, attempts.task_id)
    .as("latest_attempt");

  const latestAttemptCompletedAt = sql<number>`"latest_attempt"."completed_at"`;

  const latestAttempts = db
    .select({
      user_id: attempts.user_id,
      task_id: attempts.task_id,
      completed_at: latestAttemptCompletedAt.as("completed_at"),
      overall_score: sql<number>`max(${attempts.overall_score})`.as(
        "overall_score",
      ),
    })
    .from(attempts)
    .innerJoin(
      latestAttemptSubquery,
      and(
        eq(attempts.user_id, latestAttemptSubquery.user_id),
        eq(attempts.task_id, latestAttemptSubquery.task_id),
        eq(attempts.completed_at, latestAttemptCompletedAt),
      ),
    )
    .where(eq(attempts.score_trust, "cloud_trusted"))
    .groupBy(attempts.user_id, attempts.task_id, latestAttemptCompletedAt)
    .as("latest_attempts");

  const averageScore = sql<number>`avg(${latestAttempts.overall_score})`;
  const playedCount = sql<number>`count(distinct ${latestAttempts.task_id})`;
  const lastActive = sql<number>`max(${latestAttempts.completed_at})`;

  const rows = await db
    .select({
      user_id: latestAttempts.user_id,
      display_name: users.display_name,
      portrait: practicePlans.portrait,
      score: averageScore.as("score"),
      played: playedCount.as("played"),
      last_active_at: lastActive.as("last_active_at"),
    })
    .from(latestAttempts)
    .innerJoin(users, eq(users.id, latestAttempts.user_id))
    .leftJoin(practicePlans, eq(practicePlans.userId, users.id))
    .where(eq(users.is_profile_public, true))
    .groupBy(latestAttempts.user_id, users.display_name, practicePlans.portrait)
    .orderBy(desc(averageScore), desc(playedCount), desc(lastActive))
    .limit(query.limit);

  return rows.map((row) => ({
    user_id: row.user_id,
    display_name: buildDisplayName(row.display_name),
    portrait: row.portrait,
    score: Number(row.score ?? 0),
    played: Number(row.played ?? 0),
    last_active_at: row.last_active_at ?? null,
  }));
};

export const fetchUserProfileStats = async (
  db: ApiDatabase,
  userId: string,
): Promise<UserProfileStats> => {
  const attemptFilters = [
    eq(attempts.user_id, userId),
    eq(tasks.is_published, true),
    eq(attempts.score_trust, "cloud_trusted"),
    isNotNull(attempts.completed_at),
    isNotNull(attempts.overall_score),
  ];

  const latestAttemptSubquery = db
    .select({
      task_id: attempts.task_id,
      completed_at: sql<number>`max(${attempts.completed_at})`.as(
        "completed_at",
      ),
    })
    .from(attempts)
    .innerJoin(tasks, eq(tasks.id, attempts.task_id))
    .where(and(...attemptFilters))
    .groupBy(attempts.task_id)
    .as("latest_attempt");

  const latestAttemptCompletedAt = sql<number>`"latest_attempt"."completed_at"`;

  const latestAttempts = db
    .select({
      task_id: attempts.task_id,
      completed_at: latestAttemptCompletedAt.as("completed_at"),
      overall_score: sql<number>`max(${attempts.overall_score})`.as(
        "overall_score",
      ),
    })
    .from(attempts)
    .innerJoin(
      latestAttemptSubquery,
      and(
        eq(attempts.task_id, latestAttemptSubquery.task_id),
        eq(attempts.completed_at, latestAttemptCompletedAt),
      ),
    )
    .where(
      and(
        eq(attempts.user_id, userId),
        eq(attempts.score_trust, "cloud_trusted"),
      ),
    )
    .groupBy(attempts.task_id, latestAttemptCompletedAt)
    .as("latest_attempts");

  const [row] = await db
    .select({
      average_score: sql<number>`avg(${latestAttempts.overall_score})`.as(
        "average_score",
      ),
      tasks_played: sql<number>`count(distinct ${latestAttempts.task_id})`.as(
        "tasks_played",
      ),
      last_active_at: sql<number>`max(${latestAttempts.completed_at})`.as(
        "last_active_at",
      ),
    })
    .from(latestAttempts);

  return {
    average_score: Number(row?.average_score ?? 0),
    tasks_played: Number(row?.tasks_played ?? 0),
    last_active_at: row?.last_active_at ?? null,
  };
};
