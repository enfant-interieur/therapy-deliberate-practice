import { withLocalStorage } from "../utils/optionalStorage";
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { publicCreditPacksSchema, studioCreditWalletSchema } from "@deliberate/shared";
import type {
  PracticePlan,
  PracticeRunInput,
  PracticeRunResponse,
  DeliberatePracticeTaskV2,
  ParseMode,
  Task,
  TaskCriterion,
  TaskExample,
  TaskInteractionExample,
  EvaluationResult,
  CreditCheckoutRequest,
  StudioCreditWallet,
} from "@deliberate/shared";

export type AdminWhoami = {
  isAuthenticated: boolean;
  isAdmin: boolean;
  email: string | null;
};

export type UserProfile = {
  portrait?: number | null;
  id: string;
  email: string | null;
  display_name: string;
  bio: string | null;
  is_profile_public: boolean;
  created_at: string | null;
  hasOpenAiKey: boolean;
  hasPersonalOpenAiKey?: boolean;
  hasServerOpenAiKey?: boolean;
};

export type UserSettings = {
  aiMode: "local_prefer" | "openai_only" | "local_only" | "studio_credits";
  studioCreditsAvailable?: boolean;
  studioCreditPurchasesAvailable?: boolean;
  localAiBaseUrl: string | null;
  localSttUrl: string | null;
  localLlmUrl: string | null;
  storeAudio: boolean;
  hasOpenAiKey: boolean;
  hasPersonalOpenAiKey?: boolean;
  hasServerOpenAiKey?: boolean;
};

export type { StudioCreditWallet };

export type UserSettingsInput = {
  aiMode: UserSettings["aiMode"];
  openAiKeySource?: "studio" | "personal";
  localAiBaseUrl?: string | null;
  localSttUrl?: string | null;
  localLlmUrl?: string | null;
  storeAudio?: boolean;
};

export type UserProfileInput = {
  owner: string;
  expected: {
    displayName: string;
    bio: string | null;
    isPublicProfile: boolean;
  };
  displayName: string;
  bio?: string | null;
  isPublicProfile?: boolean;
};

export type LocalPracticePreparation = {
  requestId: string;
  attemptId: string;
  score_trust: "local_unverified";
  task: Task;
  example: TaskExample;
};

export type PublicProfile = {
  portrait?: number | null;
  id: string;
  display_name: string;
  bio: string | null;
  created_at: string;
  stats: {
    average_score: number;
    tasks_played: number;
    last_active_at: string | null;
  };
  insights: ProfileInsights;
};

export type ScoreTrendPoint = {
  period_start: number;
  period_end: number;
  average_score: number;
  attempts: number;
};

export type BreakdownEntry = {
  label: string;
  average_score: number;
  attempts: number;
};

export type DifficultyMixEntry = {
  difficulty: number;
  average_score: number;
  attempts: number;
};

export type PracticeSummary = {
  total_attempts: number;
  total_minutes: number;
  sessions: number;
  average_session_minutes: number;
  average_attempt_score: number;
  current_streak_days: number;
  best_streak_days: number;
};

export type MinigameSummary = {
  sessions_hosted: number;
  rounds_logged: number;
  completed_rounds: number;
  players_hosted: number;
  average_rounds_per_session: number;
  recent_sessions: Array<{
    session_id: string;
    started_at: number;
    ended_at: number | null;
    duration_minutes: number;
    rounds: number;
    players: number;
  }>;
};

export type ProfileInsights = {
  score_trend: ScoreTrendPoint[];
  skill_domain_breakdown: BreakdownEntry[];
  tag_breakdown: BreakdownEntry[];
  difficulty_mix: DifficultyMixEntry[];
  practice_summary: PracticeSummary;
  minigame_summary: MinigameSummary;
};

export type PublicProfileResponse = {
  profile: PublicProfile;
};

export type PracticeSessionItem = {
  session_item_id: string;
  task_id: string;
  example_id: string;
  target_difficulty: number;
  patient_text: string;
};

export type AttemptSummary = {
  id: string;
  task_id: string;
  task_title: string;
  example_id: string;
  example_difficulty: number;
  overall_score: number;
  overall_pass: boolean;
  score_trust: "cloud_trusted" | "local_unverified";
  completed_at: string;
  session_id: string | null;
};
export type AttemptFeedback = {
  id: string;
  taskId: string;
  exampleId: string;
  criteria: Array<{
    id: string;
    label: string;
    score: number;
    rationale: string;
  }>;
};

export type PracticeSessionSummary = {
  id: string;
  mode: string;
  source_task_id: string | null;
  created_at: number;
  ended_at: number | null;
  item_count: number;
  completed_count: number;
  first_unfinished_item_id?: string | null;
  items: PracticeSessionItem[];
};

export type PracticeSessionAttempt = {
  scoring_provider?: { kind: "local" | "openai"; model: string } | null;
  id: string;
  session_item_id: string;
  completed_at: number | null;
  transcript: string;
  evaluation: EvaluationResult | null;
  overall_score: number;
  overall_pass: boolean;
  score_trust: "cloud_trusted" | "local_unverified";
};

export type BatchParseJob = {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "canceled";
  step:
    | "created_job"
    | "planning_segments"
    | "parsing_segment"
    | "persisting_task"
    | "done";
  totalSegments: number | null;
  completedSegments: number;
  createdTaskIds: string[];
  error: string | null;
  createdAt: number;
  updatedAt: number;
};

export type BatchParseEvent = {
  id: number;
  ts: number;
  level: "info" | "warn" | "error";
  step: BatchParseJob["step"];
  message: string;
  meta: unknown | null;
};

export type BatchParseStatusResponse = {
  job: BatchParseJob;
  events: BatchParseEvent[];
  nextAfterEventId: number;
};

export type MinigameSession = {
  id: string;
  user_id: string;
  game_type: "ffa" | "tdm";
  visibility_mode: "normal" | "hard" | "extreme";
  task_selection: Record<string, unknown>;
  settings: Record<string, unknown>;
  created_at: number;
  ended_at: number | null;
  last_active_at: number | null;
  current_round_id: string | null;
  current_player_id: string | null;
  deleted_at?: number | null;
};

export type MinigameSessionSummary = {
  id: string;
  game_type: MinigameSession["game_type"];
  created_at: number;
  ended_at: number | null;
  last_active_at: number | null;
  current_round_id: string | null;
  current_player_id: string | null;
  progress: { completed: number; total: number };
  players_count: number;
  teams_count: number;
  winner?: {
    label: string;
    score: number;
    player_id?: string;
    team_id?: string;
  } | null;
};

export type MinigameTeam = {
  id: string;
  session_id: string;
  name: string;
  color: string;
  created_at: number;
};

export type MinigamePlayer = {
  id: string;
  session_id: string;
  name: string;
  avatar: string;
  team_id: string | null;
  created_at: number;
};

export type MinigameRound = {
  id: string;
  session_id: string;
  position: number;
  task_id: string;
  example_id: string;
  player_a_id: string;
  player_b_id: string | null;
  team_a_id: string | null;
  team_b_id: string | null;
  status: "pending" | "active" | "completed";
  started_at: number | null;
  completed_at: number | null;
  patient_text?: string | null;
};

export type MinigameRoundResult = {
  id: string;
  round_id: string;
  player_id: string;
  attempt_id: string;
  overall_score: number;
  overall_pass: boolean;
  created_at: number;
  transcript?: string | null;
  evaluation?: EvaluationResult | null;
  client_penalty?: number | null;
  score_trust: "cloud_trusted" | "local_unverified";
};

export type LeaderboardEntry = {
  user_id: string;
  portrait?: number | null;
  display_name: string;
  score: number;
  played: number;
  last_active_at: number | null;
};

export type LeaderboardResponse = {
  query: {
    tags: string[];
    skill_domain: string | null;
    language: string | null;
    limit: number;
  };
  entries: LeaderboardEntry[];
  generated_at: number;
};

export const api = createApi({
  reducerPath: "api",
  baseQuery: fetchBaseQuery({
    baseUrl: "/api/v1",
    credentials: "same-origin",
    prepareHeaders: (headers) => {
      if (import.meta.env.DEV) {
        const devAdminToken = withLocalStorage((storage) =>
          storage.getItem("devAdminToken"),
        );
        if (devAdminToken) headers.set("x-dev-admin-token", devAdminToken);
      }
      return headers;
    },
  }),
  tagTypes: [
    "Task",
    "Attempt",
    "MinigameSession",
    "UserSettings",
    "StudioCredits",
    "Profile",
    "PracticePlan",
  ],
  endpoints: (builder) => ({
    getAdminWhoami: builder.query<AdminWhoami, void>({
      query: () => ({ url: "/admin/whoami", redirect: "manual" }),
    }),
    getPracticePlan: builder.query<PracticePlan, string>({
      query: (owner) => ({
        url: "/me/practice-plan",
        headers: { "X-Practice-Owner": owner },
        cache: "no-store",
      }),
      providesTags: (_r, _e, owner) => [{ type: "PracticePlan", id: owner }],
      keepUnusedDataFor: 0,
    }),
    savePracticePlan: builder.mutation<
      PracticePlan,
      { owner: string; plan: PracticePlan; portraitChanged: boolean }
    >({
      query: ({ owner, plan }) => ({
        url: "/me/practice-plan",
        method: "PUT",
        headers: { "X-Practice-Owner": owner },
        body: plan,
      }),
      invalidatesTags: (result, error, { owner, portraitChanged }) => {
        if (error) return [{ type: "PracticePlan", id: owner }];
        return result && portraitChanged ? ["Profile"] : [];
      },
      async onQueryStarted({ owner }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            api.util.updateQueryData("getPracticePlan", owner, (current) =>
              current.revision < data.revision ? data : undefined,
            ),
          );
        } catch {
          // Refetch the server's revision on conflicts or ambiguous network failures.
        }
      },
    }),
    getMe: builder.query<UserProfile, string>({
      query: (owner) => ({
        url: "/me",
        headers: { "X-Practice-Owner": owner },
        cache: "no-store",
      }),
      providesTags: ["Profile"],
      keepUnusedDataFor: 0,
    }),
    updateMeProfile: builder.mutation<
      {
        ok: boolean;
        display_name: string;
        bio: string | null;
        is_profile_public: boolean;
      },
      UserProfileInput
    >({
      query: ({ owner, ...body }) => ({
        url: "/me/profile",
        method: "PUT",
        headers: { "X-Practice-Owner": owner },
        body,
      }),
      invalidatesTags: (result) => (result?.ok ? ["Profile"] : []),
    }),
    getPublicProfile: builder.query<PublicProfileResponse, string>({
      query: (profileId) => "/profiles/" + encodeURIComponent(profileId),
      providesTags: ["Profile"],
      keepUnusedDataFor: 0,
    }),
    getPersonalProfile: builder.query<PublicProfileResponse, string>({
      query: (id) => ({
        url: "/profiles/" + encodeURIComponent(id),
        params: { view: "personal" },
      }),
      providesTags: ["Profile", "Attempt"],
      keepUnusedDataFor: 0,
    }),
    getCreditPacks: builder.query<StudioCreditWallet["packs"], void>({
      query: () => "/credits/packs",
      transformResponse: (data: unknown) => publicCreditPacksSchema.parse(data),
      keepUnusedDataFor: 0,
    }),
    activateStudioCredits: builder.mutation<UserSettings, string>({
      query: (owner) => ({
        url: "/me/settings",
        method: "PUT",
        headers: { "X-Practice-Owner": owner },
        body: { aiMode: "studio_credits" },
      }),
      invalidatesTags: ["UserSettings"],
    }),
    getStudioCredits: builder.query<
      StudioCreditWallet,
      { owner: string; order?: string }
    >({
      queryFn: async (options, _api, _options, request) => {
        const result = await request({
          url: "/me/credits",
          headers: { "X-Practice-Owner": options.owner },
          params: options.order ? { order: options.order } : undefined,
        });
        if (result.error) return { error: result.error };
        const wallet = studioCreditWalletSchema.safeParse(result.data);
        if (!wallet.success)
          return { error: { status: "CUSTOM_ERROR", error: "Invalid credit summary" } };
        return { data: wallet.data };
      },
      providesTags: ["StudioCredits"],
      keepUnusedDataFor: 0,
    }),
    createStudioCreditCheckout: builder.mutation<
      { checkoutUrl: string; orderId: string },
      { owner: string; body: CreditCheckoutRequest }
    >({
      query: ({ owner, body }) => ({
        url: "/me/credits/checkout",
        method: "POST",
        headers: { "X-Practice-Owner": owner },
        body,
      }),
    }),
    getMeSettings: builder.query<UserSettings, void>({
      query: () => "/me/settings",
      providesTags: ["UserSettings"],
    }),
    updateMeSettings: builder.mutation<UserSettings, UserSettingsInput>({
      query: (body) => ({ url: "/me/settings", method: "PUT", body }),
      invalidatesTags: ["UserSettings"],
    }),
    updateOpenAiKey: builder.mutation<
      { ok: boolean; hasOpenAiKey: boolean },
      { openaiApiKey: string }
    >({
      query: (body) => ({ url: "/me/openai-key", method: "PUT", body }),
      invalidatesTags: ["UserSettings"],
    }),
    deleteOpenAiKey: builder.mutation<
      { ok: boolean; hasOpenAiKey: boolean },
      void
    >({
      query: () => ({ url: "/me/openai-key", method: "DELETE" }),
      invalidatesTags: ["UserSettings"],
    }),
    validateOpenAiKey: builder.mutation<
      { ok: boolean; error?: string },
      { openaiApiKey?: string }
    >({
      query: (body) => ({
        url: "/me/openai-key/validate",
        method: "POST",
        body,
      }),
    }),
    getTasks: builder.query<
      Task[],
      {
        q?: string;
        language?: string;
        skill_domain?: string;
        tags?: string[];
        difficulty_min?: number;
        difficulty_max?: number;
        sort?: string;
        published?: 0 | 1;
        limit?: number;
        offset?: number;
        allPages?: boolean;
      }
    >({
      queryFn: async (
        { tags, allPages, ...params },
        _api,
        _options,
        request,
      ) => {
        const normalizedParams: Record<string, string | number> = {};
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== "") {
            normalizedParams[key] = value as string | number;
          }
        });
        if (tags && tags.length > 0) {
          const normalizedTags = [...tags]
            .map((tag) => tag.trim())
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b));
          if (normalizedTags.length > 0) {
            normalizedParams.tags = normalizedTags.join(",");
          }
        }
        // The API defaults to 50 rows. Reuse the first request for small catalogues.
        const rows = new Map<string, Task>();
        let offset = params.offset ?? 0;
        let pageSize = params.limit ?? 50;
        for (;;) {
          const page = await request({
            url: "/tasks",
            params: normalizedParams,
          });
          if (page.error) return { error: page.error };
          const batch = page.data as Task[];
          const previous = rows.size;
          for (const task of batch) rows.set(task.id, task);
          if (!allPages || batch.length < pageSize || rows.size === previous)
            break;
          offset += batch.length;
          normalizedParams.offset = offset;
          pageSize = 200;
          normalizedParams.limit = pageSize;
        }
        return { data: Array.from(rows.values()) };
      },
      providesTags: ["Task"],
    }),
    getTaskLanguages: builder.query<{ languages: string[] }, void>({
      query: () => "/tasks/languages",
    }),
    getTaskTags: builder.query<{ tags: string[] }, void>({
      query: () => "/tasks/tags",
    }),
    getTaskSkillDomains: builder.query<{ skill_domains: string[] }, void>({
      query: () => "/tasks/skill-domains",
    }),
    getTask: builder.query<
      Task & {
        criteria: TaskCriterion[];
        example_counts?: Record<number, number>;
        interaction_examples?: TaskInteractionExample[];
      },
      { id: string; includeInteractions?: boolean }
    >({
      query: ({ id, includeInteractions }) => ({
        url: `/tasks/${id}`,
        params: includeInteractions ? { include_interactions: 1 } : undefined,
      }),
      providesTags: (_result, _err, { id }) => [{ type: "Task", id }],
    }),
    getTaskExamples: builder.query<
      TaskExample[],
      {
        taskId: string;
        difficulty?: number;
        limit?: number;
        exclude?: string[];
      }
    >({
      query: ({ taskId, exclude, ...params }) => ({
        url: `/tasks/${taskId}/examples`,
        params: { ...params, exclude: exclude?.join(",") },
      }),
    }),
    getLeaderboard: builder.query<
      LeaderboardResponse,
      {
        tags?: string[];
        skill_domain?: string | null;
        language?: string | null;
        limit?: number;
      }
    >({
      query: ({ tags, skill_domain, language, limit }) => {
        const params: Record<string, string | number> = {};
        if (skill_domain) {
          params.skill_domain = skill_domain;
        }
        if (language) {
          params.language = language;
        }
        if (limit) {
          params.limit = limit;
        }
        if (tags && tags.length > 0) {
          params.tags = tags.join(",");
        }
        return { url: "/leaderboard", params };
      },
      providesTags: ["Profile", "Attempt"],
      keepUnusedDataFor: 0,
    }),
    startSession: builder.mutation<
      { session_id: string; items: PracticeSessionItem[] },
      {
        mode: "single_task" | "mixed_set";
        task_id?: string;
        item_count: number;
        difficulty?: number;
        retry_attempt_id?: string;
      }
    >({
      query: (body) => ({ url: "/sessions/start", method: "POST", body }),
    }),
    // Use the signed-in user solely as a cache key. The server determines ownership.
    getPracticeResume: builder.query<
      { session_id: string; task_id: string; title: string } | null,
      string
    >({
      query: () => ({ url: "/me/practice-resume", cache: "no-store" }),
      keepUnusedDataFor: 0,
    }),
    getPracticeSessions: builder.query<
      PracticeSessionSummary[],
      { task_id?: string }
    >({
      query: (params) => ({ url: "/sessions", params }),
      keepUnusedDataFor: 0,
    }),
    deletePracticeSession: builder.mutation<
      { ok: boolean },
      { sessionId: string }
    >({
      query: ({ sessionId }) => ({
        url: `/sessions/${sessionId}`,
        method: "DELETE",
      }),
    }),
    getPracticeSessionAttempts: builder.query<PracticeSessionAttempt[], string>(
      {
        query: (sessionId) => `/sessions/${sessionId}/attempts`,
        providesTags: ["Attempt"],
      },
    ),
    getAdminTasks: builder.query<Task[], void>({
      query: () => "/admin/tasks",
      providesTags: ["Task"],
    }),
    getAdminTask: builder.query<
      Task & {
        criteria: TaskCriterion[];
        examples: TaskExample[];
        interaction_examples?: TaskInteractionExample[];
      },
      string
    >({
      query: (id) => `/admin/tasks/${id}`,
      providesTags: (_result, _err, id) => [{ type: "Task", id }],
    }),
    updateTask: builder.mutation<
      { status: string },
      {
        id: string;
        task: Task & {
          criteria?: TaskCriterion[];
          examples?: TaskExample[];
          interaction_examples?: TaskInteractionExample[];
        };
      }
    >({
      query: ({ id, task }) => ({
        url: `/admin/tasks/${id}`,
        method: "PUT",
        body: task,
      }),
      invalidatesTags: (_result, _err, { id }) => [
        { type: "Task", id },
        "Task",
      ],
    }),
    createTask: builder.mutation<
      { id: string; slug: string },
      Partial<Task> & {
        criteria?: TaskCriterion[];
        examples?: TaskExample[];
        interaction_examples?: TaskInteractionExample[];
      }
    >({
      query: (body) => ({ url: "/admin/tasks", method: "POST", body }),
      invalidatesTags: ["Task"],
    }),
    deleteTask: builder.mutation<{ status: string }, { id: string }>({
      query: ({ id }) => ({ url: `/admin/tasks/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _err, { id }) => [
        { type: "Task", id },
        "Task",
      ],
    }),
    duplicateTask: builder.mutation<
      { id: string; slug: string },
      { id: string }
    >({
      query: ({ id }) => ({
        url: `/admin/tasks/${id}/duplicate`,
        method: "POST",
      }),
      invalidatesTags: ["Task"],
    }),
    translateTask: builder.mutation<
      { id: string; slug: string },
      { id: string; targetLanguage: string }
    >({
      query: ({ id, targetLanguage }) => ({
        url: `/admin/tasks/${id}/translate`,
        method: "POST",
        body: { target_language: targetLanguage },
      }),
      invalidatesTags: ["Task"],
    }),
    startBatchParse: builder.mutation<
      { jobId: string },
      { sourceText: string; parseMode?: ParseMode }
    >({
      query: (body) => ({ url: "/admin/parse/batch", method: "POST", body }),
    }),
    getBatchParseStatus: builder.query<
      BatchParseStatusResponse,
      { jobId: string; afterEventId: number }
    >({
      query: ({ jobId, afterEventId }) => ({
        url: `/admin/parse/batch/${jobId}`,
        params: { afterEventId },
      }),
    }),
    parseTask: builder.mutation<
      DeliberatePracticeTaskV2,
      { free_text?: string; source_url?: string | null; parse_mode?: ParseMode }
    >({
      query: (body) => ({ url: "/admin/parse-task", method: "POST", body }),
    }),
    importTask: builder.mutation<
      { id: string; slug: string },
      {
        task_v2: DeliberatePracticeTaskV2;
        task_overrides?: Record<string, unknown>;
      }
    >({
      query: (body) => ({ url: "/admin/import-task", method: "POST", body }),
      invalidatesTags: ["Task"],
    }),
    runPractice: builder.mutation<PracticeRunResponse, PracticeRunInput>({
      query: (body) => ({ url: "/practice/run", method: "POST", body }),
      invalidatesTags: (_result, _error, input) =>
        input.credit_consent ? ["Attempt", "StudioCredits"] : ["Attempt"],
    }),
    checkStudioCreditFeedback: builder.mutation<
      {
        status: "pending" | "retry" | "saved";
        response?: PracticeRunResponse | null;
      },
      { id: string; sessionItemId: string }
    >({
      query: ({ id, sessionItemId }) => ({
        url: "/practice/credits/" + encodeURIComponent(id) + "/check",
        method: "POST",
        body: { sessionItemId },
      }),
      invalidatesTags: (result) =>
        result?.status === "saved"
          ? ["Attempt", "StudioCredits"]
          : ["StudioCredits"],
    }),
    prepareLocalPractice: builder.mutation<
      LocalPracticePreparation,
      {
        session_item_id?: string;
        task_id?: string;
        example_id?: string;
        input_mode?: "audio" | "typed";
        transcript?:
          | { text: string; model: string; duration_ms: number }
          | { text: string };
        minigame?: { session_id: string; round_id: string; player_id: string };
      }
    >({
      query: (body) => ({
        url: "/practice/local/prepare",
        method: "POST",
        body,
      }),
    }),
    commitLocalPractice: builder.mutation<
      PracticeRunResponse,
      {
        attempt_id: string;
        input_mode?: "audio" | "typed";
        transcript:
          | { text: string; model: string; duration_ms: number }
          | { text: string };
        evaluation: EvaluationResult;
        llm: { model: string; duration_ms: number };
        practice_mode?: "standard" | "real_time";
        turn_context?: PracticeRunInput["turn_context"];
      }
    >({
      query: (body) => ({
        url: "/practice/local/commit",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Attempt"],
    }),
    listMinigameSessions: builder.query<
      { sessions: MinigameSessionSummary[] },
      {
        status?: "active" | "ended" | "all";
        sort?: "newest" | "oldest" | "recently_active";
      }
    >({
      query: (params) => ({ url: "/minigames/sessions", params }),
      providesTags: ["MinigameSession"],
    }),
    createMinigameSession: builder.mutation<
      { session_id: string },
      {
        game_type: "ffa" | "tdm";
        visibility_mode: "normal" | "hard" | "extreme";
        task_selection: Record<string, unknown>;
        settings: Record<string, unknown>;
      }
    >({
      query: (body) => ({ url: "/minigames/sessions", method: "POST", body }),
    }),
    getMinigameSessionDetail: builder.query<
      {
        session: MinigameSession;
        teams: MinigameTeam[];
        players: MinigamePlayer[];
        rounds: MinigameRound[];
        results: MinigameRoundResult[];
      },
      string
    >({
      query: (sessionId) => `/minigames/sessions/${sessionId}`,
      providesTags: (_result, _err, sessionId) => [
        { type: "MinigameSession", id: sessionId },
      ],
    }),
    patchMinigameResume: builder.mutation<
      { ok: boolean },
      {
        sessionId: string;
        current_round_id?: string | null;
        current_player_id?: string | null;
      }
    >({
      query: ({ sessionId, ...body }) => ({
        url: `/minigames/sessions/${sessionId}/resume`,
        method: "PATCH",
        body,
      }),
    }),
    endMinigameSession: builder.mutation<
      { ok: boolean },
      { sessionId: string }
    >({
      query: ({ sessionId }) => ({
        url: `/minigames/sessions/${sessionId}/end`,
        method: "POST",
      }),
    }),
    deleteMinigameSession: builder.mutation<
      { ok: boolean },
      { sessionId: string }
    >({
      query: ({ sessionId }) => ({
        url: `/minigames/sessions/${sessionId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["MinigameSession"],
    }),
    addMinigameTeams: builder.mutation<
      { teams: MinigameTeam[] },
      { sessionId: string; teams: Array<{ name: string; color: string }> }
    >({
      query: ({ sessionId, teams }) => ({
        url: `/minigames/sessions/${sessionId}/teams`,
        method: "POST",
        body: { teams },
      }),
    }),
    addMinigamePlayers: builder.mutation<
      { players: MinigamePlayer[] },
      {
        sessionId: string;
        players: Array<{
          name: string;
          avatar: string;
          team_id?: string | null;
        }>;
      }
    >({
      query: ({ sessionId, players }) => ({
        url: `/minigames/sessions/${sessionId}/players`,
        method: "POST",
        body: { players },
      }),
    }),
    generateMinigameRounds: builder.mutation<
      { round_count: number },
      { sessionId: string; count?: number }
    >({
      query: ({ sessionId, count }) => ({
        url: `/minigames/sessions/${sessionId}/rounds/generate`,
        method: "POST",
        body: count ? { count } : {},
      }),
    }),
    redrawMinigameRound: builder.mutation<
      { round_count: number },
      { sessionId: string }
    >({
      query: ({ sessionId }) => ({
        url: `/minigames/sessions/${sessionId}/redraw`,
        method: "POST",
      }),
    }),
    getMinigameState: builder.query<
      {
        session: MinigameSession;
        teams: MinigameTeam[];
        players: MinigamePlayer[];
        rounds: MinigameRound[];
        results: MinigameRoundResult[];
      },
      string
    >({
      query: (sessionId) => `/minigames/sessions/${sessionId}/state`,
    }),
    startMinigameRound: builder.mutation<
      { ok: boolean },
      { sessionId: string; roundId: string }
    >({
      query: ({ sessionId, roundId }) => ({
        url: `/minigames/sessions/${sessionId}/rounds/${roundId}/start`,
        method: "POST",
      }),
    }),
    submitMinigameRound: builder.mutation<
      PracticeRunResponse,
      {
        sessionId: string;
        roundId: string;
        player_id: string;
        audio_base64?: string;
      } & Pick<
        PracticeRunInput,
        | "audio"
        | "audio_mime"
        | "transcript_text"
        | "attempt_id"
        | "skip_scoring"
        | "mode"
        | "practice_mode"
        | "turn_context"
      >
    >({
      query: ({ sessionId, roundId, ...body }) => ({
        url: `/minigames/sessions/${sessionId}/rounds/${roundId}/submit`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Attempt"],
    }),
    commitLocalMinigameRound: builder.mutation<
      PracticeRunResponse,
      {
        sessionId: string;
        roundId: string;
        player_id: string;
        attempt_id: string;
        turn_context?: {
          patient_cache_key?: string;
          patient_statement_id?: string;
          timing?: {
            response_delay_ms?: number | null;
            response_duration_ms?: number | null;
            response_timer_seconds?: number;
            max_response_duration_seconds?: number;
          };
        };
      }
    >({
      query: ({ sessionId, roundId, ...body }) => ({
        url: `/minigames/sessions/${sessionId}/rounds/${roundId}/commit-local`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Attempt"],
    }),
    prefetchPatientAudio: builder.mutation<
      {
        cache_key: string;
        status: "ready" | "generating";
        audio_url?: string;
        retry_after_ms?: number;
      },
      { exercise_id: string; practice_mode: "real_time"; statement_id?: string }
    >({
      query: (body) => ({
        url: "/practice/patient-audio/prefetch",
        method: "POST",
        body,
      }),
    }),
    prefetchPatientAudioBatch: builder.mutation<
      {
        items: Array<{
          statement_id: string;
          cache_key: string;
          status: "ready" | "generating";
          audio_url?: string;
          retry_after_ms?: number;
        }>;
        ready_count: number;
        total_count: number;
      },
      {
        exercise_id: string;
        practice_mode: "real_time";
        statement_ids: string[];
      }
    >({
      query: (body) => ({
        url: "/practice/patient-audio/prefetch-batch",
        method: "POST",
        body,
      }),
    }),
    getAttemptFeedback: builder.query<
      AttemptFeedback,
      { owner: string; id: string }
    >({
      query: ({ owner, id }) => ({
        url: "/me/attempts/" + encodeURIComponent(id) + "/feedback",
        headers: { "X-Practice-Owner": owner },
        cache: "no-store",
      }),
      keepUnusedDataFor: 0,
      providesTags: ["Attempt"],
    }),
    getAttempts: builder.query<AttemptSummary[], { task_id?: string }>({
      query: (params) => ({ url: "/attempts", params }),
      providesTags: ["Attempt"],
    }),
  }),
});

export const {
  useGetAdminWhoamiQuery,
  useGetMeQuery,
  useGetPracticePlanQuery,
  useSavePracticePlanMutation,
  useGetCreditPacksQuery,
  useActivateStudioCreditsMutation,
  useGetMeSettingsQuery,
  useUpdateMeProfileMutation,
  useUpdateMeSettingsMutation,
  useGetPublicProfileQuery,
  useGetPersonalProfileQuery,
  useUpdateOpenAiKeyMutation,
  useDeleteOpenAiKeyMutation,
  useValidateOpenAiKeyMutation,
  useGetTasksQuery,
  useGetTaskLanguagesQuery,
  useGetTaskTagsQuery,
  useGetTaskSkillDomainsQuery,
  useGetTaskQuery,
  usePrepareLocalPracticeMutation,
  useCommitLocalPracticeMutation,
  useGetTaskExamplesQuery,
  useGetLeaderboardQuery,
  useStartSessionMutation,
  useGetPracticeResumeQuery,
  useGetPracticeSessionsQuery,
  useDeletePracticeSessionMutation,
  useGetPracticeSessionAttemptsQuery,
  useGetAdminTasksQuery,
  useGetAdminTaskQuery,
  useUpdateTaskMutation,
  useCreateTaskMutation,
  useDeleteTaskMutation,
  useDuplicateTaskMutation,
  useTranslateTaskMutation,
  useStartBatchParseMutation,
  useGetBatchParseStatusQuery,
  useParseTaskMutation,
  useImportTaskMutation,
  useRunPracticeMutation,
  useCheckStudioCreditFeedbackMutation,
  useGetStudioCreditsQuery,
  useCreateStudioCreditCheckoutMutation,
  useListMinigameSessionsQuery,
  useCreateMinigameSessionMutation,
  useGetMinigameSessionDetailQuery,
  usePatchMinigameResumeMutation,
  useEndMinigameSessionMutation,
  useDeleteMinigameSessionMutation,
  useAddMinigameTeamsMutation,
  useAddMinigamePlayersMutation,
  useGenerateMinigameRoundsMutation,
  useRedrawMinigameRoundMutation,
  useGetMinigameStateQuery,
  useLazyGetMinigameStateQuery,
  useStartMinigameRoundMutation,
  useSubmitMinigameRoundMutation,
  useCommitLocalMinigameRoundMutation,
  usePrefetchPatientAudioMutation,
  usePrefetchPatientAudioBatchMutation,
  useGetAttemptsQuery,
  useGetAttemptFeedbackQuery,
} = api;
