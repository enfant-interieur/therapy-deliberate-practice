import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { UserSettings } from "./api";

type SettingsState = {
  aiMode: UserSettings["aiMode"];
  studioCreditsAvailable: boolean;
  localAiBaseUrl: string | null;
  localEndpoints: {
    stt: string | null;
    llm: string | null;
  };
  privacy: {
    storeAudio: boolean;
  };
  hasOpenAiKey: boolean;
};

const initialState: SettingsState = {
  aiMode: "local_prefer",
  studioCreditsAvailable: false,
  localAiBaseUrl: "http://127.0.0.1:8484",
  localEndpoints: {
    stt: null,
    llm: null,
  },
  privacy: {
    storeAudio: false,
  },
  hasOpenAiKey: false,
};

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {
    resetSettings: () => initialState,
    hydrateSettings(
      state,
      action: PayloadAction<{
        aiMode: SettingsState["aiMode"];
        studioCreditsAvailable?: boolean;
        localAiBaseUrl: string | null;
        localSttUrl: string | null;
        localLlmUrl: string | null;
        storeAudio: boolean;
        hasOpenAiKey: boolean;
      }>,
    ) {
      state.aiMode = action.payload.aiMode;
      state.studioCreditsAvailable = Boolean(
        action.payload.studioCreditsAvailable,
      );
      state.localAiBaseUrl = action.payload.localAiBaseUrl ?? null;
      state.localEndpoints.stt = action.payload.localSttUrl;
      state.localEndpoints.llm = action.payload.localLlmUrl;
      state.privacy.storeAudio = action.payload.storeAudio;
      state.hasOpenAiKey = action.payload.hasOpenAiKey;
    },
    setAiMode(state, action: PayloadAction<SettingsState["aiMode"]>) {
      state.aiMode = action.payload;
    },
    setLocalEndpoint(
      state,
      action: PayloadAction<{ kind: "stt" | "llm"; url: string | null }>,
    ) {
      state.localEndpoints[action.payload.kind] = action.payload.url;
    },
    setStoreAudio(state, action: PayloadAction<boolean>) {
      state.privacy.storeAudio = action.payload;
    },
    setHasOpenAiKey(state, action: PayloadAction<boolean>) {
      state.hasOpenAiKey = action.payload;
    },
  },
});

export const {
  resetSettings,
  hydrateSettings,
  setAiMode,
  setLocalEndpoint,
  setStoreAudio,
  setHasOpenAiKey,
} = settingsSlice.actions;
export const settingsReducer = settingsSlice.reducer;
