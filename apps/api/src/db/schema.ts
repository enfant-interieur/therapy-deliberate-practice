import {
  sqliteTable,
  sqliteView,
  primaryKey,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export {
  authUsers,
  authSessions,
  authAccounts,
  authVerifications,
  authRateLimits,
} from "../auth/schema";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  display_name: text("display_name").notNull(),
  bio: text("bio"),
  is_profile_public: integer("is_profile_public", { mode: "boolean" })
    .notNull()
    .default(false),
  created_at: integer("created_at").notNull(),
});

export const practiceActivity = sqliteTable(
  "practice_activity",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activity: text("activity").notNull(),
    day: integer("day").notNull(),
    dailyCount: integer("daily_count").notNull(),
    totalCount: integer("total_count").notNull(),
  },
  (table) => ({ pk: primaryKey({ columns: [table.userId, table.activity] }) }),
);

export const practicePlans = sqliteTable("practice_plans", {
  userId: text("user_id")
    .primaryKey()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  portrait: integer("portrait"),
  weeklyGoal: integer("weekly_goal"),
  saved: text("saved", { mode: "json" }).$type<string[]>().notNull(),
  queue: text("queue", { mode: "json" }).$type<string[]>().notNull(),
});

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    skill_domain: text("skill_domain").notNull(),
    base_difficulty: integer("base_difficulty").notNull(),
    general_objective: text("general_objective"),
    tags: text("tags", { mode: "json" }).notNull(),
    authors: text("authors", { mode: "json" }).notNull().default("[]"),
    language: text("language").notNull().default("en"),
    is_published: integer("is_published", { mode: "boolean" }).notNull(),
    parent_task_id: text("parent_task_id"),
    created_at: integer("created_at").notNull(),
    updated_at: integer("updated_at").notNull(),
  },
  (table) => ({
    skillDomainIdx: index("tasks_skill_domain_idx").on(table.skill_domain),
    isPublishedIdx: index("tasks_is_published_idx").on(table.is_published),
    parentTaskIdx: index("tasks_parent_task_id_idx").on(table.parent_task_id),
  }),
);

export const taskCriteria = sqliteTable(
  "task_criteria",
  {
    id: text("id").notNull(),
    task_id: text("task_id").notNull(),
    label: text("label").notNull(),
    description: text("description").notNull(),
    rubric: text("rubric", { mode: "json" }),
    sort_order: integer("sort_order").notNull().default(0),
  },
  (table) => ({
    pk: uniqueIndex("task_criteria_pk").on(table.task_id, table.id),
  }),
);

const exampleColumns = () => ({
  id: text("id").primaryKey(),
  task_id: text("task_id").notNull(),
  difficulty: integer("difficulty").notNull(),
  severity_label: text("severity_label"),
  patient_text: text("patient_text").notNull(),
  language: text("language").notNull().default("en"),
  meta: text("meta", { mode: "json" }),
  created_at: integer("created_at").notNull(),
  updated_at: integer("updated_at").notNull(),
});

export const spokenTaskExamples = sqliteView(
  "spoken_task_examples",
  exampleColumns(),
).existing();

export const taskExamples = sqliteTable(
  "task_examples",
  exampleColumns(),
  (table) => ({
    taskIdx: index("task_examples_task_id_idx").on(table.task_id),
    taskDifficultyIdx: index("task_examples_task_id_difficulty_idx").on(
      table.task_id,
      table.difficulty,
    ),
  }),
);

export const taskInteractionExamples = sqliteTable(
  "task_interaction_examples",
  {
    id: text("id").primaryKey(),
    task_id: text("task_id").notNull(),
    difficulty: integer("difficulty").notNull(),
    title: text("title"),
    patient_text: text("patient_text").notNull(),
    therapist_text: text("therapist_text").notNull(),
    language: text("language").notNull().default("en"),
    meta: text("meta", { mode: "json" }),
    created_at: integer("created_at").notNull(),
    updated_at: integer("updated_at").notNull(),
  },
  (table) => ({
    taskIdx: index("task_interaction_examples_task_id_idx").on(table.task_id),
    taskDifficultyIdx: index(
      "task_interaction_examples_task_id_difficulty_idx",
    ).on(table.task_id, table.difficulty),
  }),
);

export const practiceSessions = sqliteTable(
  "practice_sessions",
  {
    id: text("id").primaryKey(),
    user_id: text("user_id").notNull(),
    mode: text("mode").notNull(),
    source_task_id: text("source_task_id"),
    random_seed: text("random_seed"),
    created_at: integer("created_at").notNull(),
    ended_at: integer("ended_at"),
  },
  (table) => ({
    userCreatedIdx: index("practice_sessions_user_id_created_at_idx").on(
      table.user_id,
      table.created_at,
    ),
  }),
);

export const practiceSessionItems = sqliteTable(
  "practice_session_items",
  {
    id: text("id").primaryKey(),
    session_id: text("session_id").notNull(),
    position: integer("position").notNull(),
    task_id: text("task_id").notNull(),
    example_id: text("example_id").notNull(),
    target_difficulty: integer("target_difficulty").notNull(),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    sessionPositionIdx: uniqueIndex(
      "practice_session_items_session_position_idx",
    ).on(table.session_id, table.position),
    sessionIdx: index("practice_session_items_session_id_idx").on(
      table.session_id,
    ),
    taskIdx: index("practice_session_items_task_id_idx").on(table.task_id),
    exampleIdx: index("practice_session_items_example_id_idx").on(
      table.example_id,
    ),
  }),
);

export const attempts = sqliteTable(
  "attempts",
  {
    id: text("id").primaryKey(),
    user_id: text("user_id").notNull(),
    session_id: text("session_id"),
    session_item_id: text("session_item_id"),
    task_id: text("task_id").notNull(),
    example_id: text("example_id").notNull(),
    started_at: integer("started_at").notNull(),
    completed_at: integer("completed_at"),
    audio_ref: text("audio_ref"),
    transcript: text("transcript").notNull(),
    evaluation: text("evaluation", { mode: "json" }).notNull(),
    overall_pass: integer("overall_pass", { mode: "boolean" }).notNull(),
    overall_score: real("overall_score").notNull(),
    score_trust: text("score_trust").notNull().default("local_unverified"),
    model_info: text("model_info", { mode: "json" }),
  },
  (table) => ({
    userStartedIdx: index("attempts_user_id_started_at_idx").on(
      table.user_id,
      table.started_at,
    ),
    taskStartedIdx: index("attempts_task_id_started_at_idx").on(
      table.task_id,
      table.started_at,
    ),
    exampleStartedIdx: index("attempts_example_id_started_at_idx").on(
      table.example_id,
      table.started_at,
    ),
    sessionStartedIdx: index("attempts_session_id_started_at_idx").on(
      table.session_id,
      table.started_at,
    ),
    scoreTrustCompletedIdx: index("attempts_score_trust_completed_at_idx").on(
      table.score_trust,
      table.completed_at,
    ),
  }),
);

export const userTaskProgress = sqliteTable(
  "user_task_progress",
  {
    user_id: text("user_id").notNull(),
    task_id: text("task_id").notNull(),
    current_difficulty: integer("current_difficulty").notNull().default(2),
    last_overall_score: real("last_overall_score"),
    last_pass: integer("last_pass", { mode: "boolean" }),
    streak: integer("streak").notNull().default(0),
    attempt_count: integer("attempt_count").notNull().default(0),
    updated_at: integer("updated_at").notNull(),
  },
  (table) => ({
    pk: uniqueIndex("user_task_progress_pk").on(table.user_id, table.task_id),
    userUpdatedIdx: index("user_task_progress_user_id_updated_at_idx").on(
      table.user_id,
      table.updated_at,
    ),
  }),
);

export const userSettings = sqliteTable("user_settings", {
  user_id: text("user_id").primaryKey(),
  ai_mode: text("ai_mode").notNull().default("local_prefer"),
  local_base_url: text("local_base_url"),
  local_stt_url: text("local_stt_url"),
  local_llm_url: text("local_llm_url"),
  store_audio: integer("store_audio", { mode: "boolean" })
    .notNull()
    .default(false),
  openai_key_ciphertext: text("openai_key_ciphertext"),
  openai_key_iv: text("openai_key_iv"),
  openai_key_kid: text("openai_key_kid"),
  updated_at: integer("updated_at").notNull(),
  created_at: integer("created_at").notNull(),
});

export const adminBatchParseJobs = sqliteTable(
  "admin_batch_parse_jobs",
  {
    id: text("id").primaryKey(),
    status: text("status").notNull(),
    step: text("step").notNull(),
    parse_mode: text("parse_mode").notNull().default("original"),
    total_segments: integer("total_segments"),
    completed_segments: integer("completed_segments").notNull().default(0),
    created_task_ids: text("created_task_ids", { mode: "json" })
      .notNull()
      .default("[]"),
    error: text("error"),
    source_hash: text("source_hash"),
    created_at: integer("created_at").notNull(),
    updated_at: integer("updated_at").notNull(),
  },
  (table) => ({
    statusIdx: index("admin_batch_parse_jobs_status_idx").on(
      table.status,
      table.updated_at,
    ),
  }),
);

export const adminBatchParseJobEvents = sqliteTable(
  "admin_batch_parse_job_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    job_id: text("job_id").notNull(),
    ts: integer("ts").notNull(),
    level: text("level").notNull(),
    step: text("step").notNull(),
    message: text("message").notNull(),
    meta: text("meta", { mode: "json" }),
  },
  (table) => ({
    jobIdx: index("admin_batch_parse_job_events_job_idx").on(
      table.job_id,
      table.id,
    ),
  }),
);

export const adminBatchParseJobPayloads = sqliteTable(
  "admin_batch_parse_job_payloads",
  {
    job_id: text("job_id")
      .primaryKey()
      .references(() => adminBatchParseJobs.id, { onDelete: "cascade" }),
    source_text: text("source_text").notNull(),
    created_at: integer("created_at").notNull(),
    updated_at: integer("updated_at").notNull(),
  },
);

export const minigameSessions = sqliteTable(
  "minigame_sessions",
  {
    id: text("id").primaryKey(),
    user_id: text("user_id").notNull(),
    game_type: text("game_type").notNull(),
    visibility_mode: text("visibility_mode").notNull(),
    task_selection: text("task_selection", { mode: "json" }).notNull(),
    settings: text("settings", { mode: "json" }).notNull(),
    created_at: integer("created_at").notNull(),
    ended_at: integer("ended_at"),
    last_active_at: integer("last_active_at"),
    current_round_id: text("current_round_id"),
    current_player_id: text("current_player_id"),
    deleted_at: integer("deleted_at"),
  },
  (table) => ({
    userCreatedIdx: index("minigame_sessions_user_id_created_at_idx").on(
      table.user_id,
      table.created_at,
    ),
    userStatusIdx: index(
      "minigame_sessions_user_id_deleted_at_ended_at_last_active_at_idx",
    ).on(table.user_id, table.deleted_at, table.ended_at, table.last_active_at),
  }),
);

export const minigameTeams = sqliteTable(
  "minigame_teams",
  {
    id: text("id").primaryKey(),
    session_id: text("session_id").notNull(),
    name: text("name").notNull(),
    color: text("color").notNull(),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    sessionIdx: index("minigame_teams_session_id_idx").on(table.session_id),
  }),
);

export const minigamePlayers = sqliteTable(
  "minigame_players",
  {
    id: text("id").primaryKey(),
    session_id: text("session_id").notNull(),
    name: text("name").notNull(),
    avatar: text("avatar").notNull(),
    team_id: text("team_id"),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    sessionIdx: index("minigame_players_session_id_idx").on(table.session_id),
  }),
);

export const minigameRounds = sqliteTable(
  "minigame_rounds",
  {
    id: text("id").primaryKey(),
    session_id: text("session_id").notNull(),
    position: integer("position").notNull(),
    task_id: text("task_id").notNull(),
    example_id: text("example_id").notNull(),
    player_a_id: text("player_a_id").notNull(),
    player_b_id: text("player_b_id"),
    team_a_id: text("team_a_id"),
    team_b_id: text("team_b_id"),
    status: text("status").notNull(),
    started_at: integer("started_at"),
    completed_at: integer("completed_at"),
  },
  (table) => ({
    sessionPositionIdx: index("minigame_rounds_session_id_position_idx").on(
      table.session_id,
      table.position,
    ),
  }),
);

export const minigameRoundResults = sqliteTable(
  "minigame_round_results",
  {
    id: text("id").primaryKey(),
    round_id: text("round_id").notNull(),
    player_id: text("player_id").notNull(),
    attempt_id: text("attempt_id").notNull(),
    overall_score: real("overall_score").notNull(),
    overall_pass: integer("overall_pass", { mode: "boolean" }).notNull(),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    roundIdx: index("minigame_round_results_round_id_idx").on(table.round_id),
    roundPlayerUniqueIdx: uniqueIndex(
      "minigame_round_results_round_player_unique_idx",
    ).on(table.round_id, table.player_id),
    attemptUniqueIdx: uniqueIndex(
      "minigame_round_results_attempt_unique_idx",
    ).on(table.attempt_id),
  }),
);

export const minigamePlayerPromptHistory = sqliteTable(
  "minigame_player_prompt_history",
  {
    session_id: text("session_id").notNull(),
    player_id: text("player_id").notNull(),
    patient_statement_id: text("patient_statement_id").notNull(),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    sessionPromptIdx: uniqueIndex(
      "minigame_player_prompt_history_session_player_statement_idx",
    ).on(table.session_id, table.player_id, table.patient_statement_id),
    sessionIdx: index("minigame_player_prompt_history_session_id_idx").on(
      table.session_id,
    ),
  }),
);

export const minigameRedrawClaims = sqliteTable(
  "minigame_redraw_claims",
  {
    replaced_round_id: text("replaced_round_id").primaryKey(),
    replacement_round_id: text("replacement_round_id").notNull(),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    replacementUniqueIdx: uniqueIndex(
      "minigame_redraw_claims_replacement_round_id_idx",
    ).on(table.replacement_round_id),
  }),
);

export const minigameRoundStartClaims = sqliteTable(
  "minigame_round_start_claims",
  {
    round_id: text("round_id").primaryKey(),
    session_id: text("session_id").notNull(),
    created_at: integer("created_at").notNull(),
  },
);

export const minigameSubmissionClaims = sqliteTable(
  "minigame_submission_claims",
  {
    round_id: text("round_id").notNull(),
    player_id: text("player_id").notNull(),
    attempt_id: text("attempt_id").notNull(),
    created_at: integer("created_at").notNull(),
  },
  (table) => ({
    roundPlayerUniqueIdx: uniqueIndex(
      "minigame_submission_claims_round_player_idx",
    ).on(table.round_id, table.player_id),
    attemptUniqueIdx: uniqueIndex(
      "minigame_submission_claims_attempt_id_idx",
    ).on(table.attempt_id),
  }),
);

export const ttsAssets = sqliteTable(
  "tts_assets",
  {
    id: text("id").primaryKey(),
    cache_key: text("cache_key").notNull(),
    text: text("text").notNull(),
    voice: text("voice").notNull(),
    model: text("model").notNull(),
    format: text("format").notNull(),
    r2_key: text("r2_key").notNull(),
    bytes: integer("bytes"),
    content_type: text("content_type").notNull(),
    etag: text("etag"),
    status: text("status").notNull(),
    error: text("error"),
    created_at: integer("created_at").notNull(),
    updated_at: integer("updated_at").notNull(),
  },
  (table) => ({
    cacheKeyIdx: uniqueIndex("tts_assets_cache_key_idx").on(table.cache_key),
  }),
);
