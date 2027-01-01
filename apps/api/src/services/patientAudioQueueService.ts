import { and, eq } from "drizzle-orm";
import type { RuntimeEnv } from "../env";
import type { ApiDatabase } from "../db/types";
import { spokenTaskExamples, userSettings } from "../db/schema";
import { resolveEffectiveAiConfig } from "../providers/config";
import {
  getErrorRequestId,
  isProviderConfigError,
} from "../providers/providerErrors";
import { decryptOpenAiKey } from "../utils/crypto";
import { log, safeError, type LogFn } from "../utils/logger";
import { getOrCreateTtsAsset, type TtsStorage } from "./ttsService";
import { selectPatientTtsProvider } from "./patientAudioService";

export type PatientAudioQueueMessage = {
  userId: string;
  exerciseId: string;
  statementId: string;
  language?: string;
  text: string;
  requestId?: string | null;
};

export type PatientAudioQueueProducer = {
  send: (message: PatientAudioQueueMessage) => Promise<void>;
};

export const handlePatientAudioQueueMessage = async (
  db: ApiDatabase,
  env: RuntimeEnv,
  storage: TtsStorage,
  message: PatientAudioQueueMessage,
) => {
  const baseFields = {
    queue: "patient_audio",
    requestId: message.requestId ?? null,
    userId: message.userId,
    exerciseId: message.exerciseId,
    statementId: message.statementId,
  };
  const logEvent: LogFn = (
    level,
    event: string,
    fields: Record<string, unknown> = {},
  ) => {
    log(level, event, { ...baseFields, ...fields });
  };

  const [settings] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.user_id, message.userId))
    .limit(1);

  if (!settings) {
    logEvent("warn", "tts.queue.settings_missing");
    return;
  }

  let config;
  try {
    config = await resolveEffectiveAiConfig({
      env,
      settings,
      decryptOpenAiKey,
    });
  } catch (error) {
    if (isProviderConfigError(error)) {
      logEvent("warn", "tts.queue.config_error", { code: error.code });
      return;
    }
    logEvent("error", "tts.queue.config_error", { error: safeError(error) });
    throw error;
  }

  // Messages queued before the language field was added can still be delivered.
  const language =
    message.language ??
    (
      await db
        .select({ language: spokenTaskExamples.language })
        .from(spokenTaskExamples)
        .where(
          and(
            eq(spokenTaskExamples.id, message.statementId),
            eq(spokenTaskExamples.task_id, message.exerciseId),
            eq(spokenTaskExamples.patient_text, message.text),
          ),
        )
        .limit(1)
    )[0]?.language;
  if (!language) {
    logEvent("warn", "tts.queue.statement_missing");
    return;
  }

  let ttsProvider;
  try {
    ttsProvider = await selectPatientTtsProvider({
      env,
      config,
      language,
      logEvent,
    });
  } catch (error) {
    logEvent("error", "tts.queue.select_error", { error: safeError(error) });
    throw error;
  }

  try {
    await getOrCreateTtsAsset(
      db,
      env,
      storage,
      ttsProvider,
      {
        text: message.text,
        voice: ttsProvider.voice,
        model: ttsProvider.model,
        format: ttsProvider.format,
      },
      logEvent,
      { forceGenerate: true },
    );
  } catch (error) {
    logEvent("error", "tts.queue.generate_error", {
      error: safeError(error),
      error_request_id: getErrorRequestId(error),
    });
    throw error;
  }
};
