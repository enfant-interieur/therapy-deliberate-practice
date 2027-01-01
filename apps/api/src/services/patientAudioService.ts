import type { EffectiveAiConfig } from "../providers/config";
import { selectTtsProvider } from "../providers";
import type { RuntimeEnv } from "../env";
import type { LogFn } from "../utils/logger";

// Use the published line's language, independently of the learner's UI locale.
// A model or voice change also selects a new content-addressed audio asset.
export function patientSpeechProfile(
  env: Pick<
    RuntimeEnv,
    | "openaiTtsModel"
    | "openaiTtsVoice"
    | "openaiTtsFormat"
    | "openaiTtsInstructions"
  >,
  language: string,
) {
  const model = env.openaiTtsModel;
  let voice = env.openaiTtsVoice;
  if (model.startsWith("gpt-live-")) {
    if (/^fr(?:[-_]|$)/i.test(language))
      voice = voice === "brise" ? "brise" : "sillage";
    else if (["marin", "brise", "sillage"].includes(voice)) voice = "gleam";
  }
  return {
    model,
    voice,
    format: env.openaiTtsFormat,
    instructions: env.openaiTtsInstructions,
  };
}

export const selectPatientTtsProvider = async ({
  env,
  config,
  language,
  logEvent,
}: {
  env: RuntimeEnv;
  config: EffectiveAiConfig;
  language: string;
  logEvent: LogFn;
}) => {
  const ttsConfig: EffectiveAiConfig = {
    ...config,
    mode: "openai_only",
    local: { ...config.local, baseUrl: null },
  };
  logEvent("info", "tts.select.start", { mode: ttsConfig.mode });
  const ttsSelection = await selectTtsProvider(
    ttsConfig,
    {
      openai: patientSpeechProfile(env, language),
      local: {
        voice: env.localTtsVoice,
        format: env.localTtsFormat,
      },
    },
    logEvent,
  );
  logEvent("info", "tts.select.ok", {
    selected: {
      kind: ttsSelection.provider.kind,
      model: ttsSelection.provider.model,
    },
    health: ttsSelection.health,
  });
  return ttsSelection.provider;
};
