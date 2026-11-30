import { STUDIO_CREDITS_MODE } from "@deliberate/shared";
import {
  loadLocalRuntimePairingKey,
  resolveLocalRuntimeGatewayOrigin,
} from "../localRuntime/client";
import type { UserSettings } from "../store/api";

const DISMISSAL_KEY = "aiSetupDismissed";

export const resolveSetupGateway = (settings: UserSettings) =>
  resolveLocalRuntimeGatewayOrigin({
    baseUrl: settings.localAiBaseUrl,
    sttUrl: settings.localSttUrl,
    llmUrl: settings.localLlmUrl,
  });

export const hasInferenceSetup = (settings: UserSettings) => {
  if (settings.aiMode === STUDIO_CREDITS_MODE)
    return Boolean(settings.studioCreditsAvailable);
  if (settings.aiMode === "openai_only") return settings.hasOpenAiKey;
  if (settings.aiMode === "local_prefer" && settings.hasPersonalOpenAiKey) {
    return true;
  }
  try {
    return Boolean(loadLocalRuntimePairingKey(resolveSetupGateway(settings)));
  } catch {
    return false;
  }
};

export const wasSetupDismissed = (sessionId: string) => {
  try {
    return window.sessionStorage.getItem(DISMISSAL_KEY) === sessionId;
  } catch {
    return false;
  }
};

export const rememberSetupDismissal = (sessionId: string) => {
  try {
    window.sessionStorage.setItem(DISMISSAL_KEY, sessionId);
  } catch {
    // The shell also retains the dismissal for the current tab while mounted.
  }
};
