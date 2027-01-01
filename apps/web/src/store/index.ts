import { configureStore, isAnyOf, type Middleware } from "@reduxjs/toolkit";
import { progressApi } from "../progress/progressApi";
import { setupListeners } from "@reduxjs/toolkit/query";
import { api } from "./api";
import { authReducer } from "./authSlice";
import { taskReducer } from "./taskSlice";
import { practiceReducer } from "./practiceSlice";
import { settingsReducer } from "./settingsSlice";
import { minigamesReducer } from "./minigamesSlice";
import {
  requestIdMiddleware,
  errorNormalizationMiddleware,
} from "./middleware";

const completed = isAnyOf(
  api.endpoints.runPractice.matchFulfilled,
  api.endpoints.commitLocalPractice.matchFulfilled,
  api.endpoints.submitMinigameRound.matchFulfilled,
  api.endpoints.commitLocalMinigameRound.matchFulfilled,
);

// Only the server's completion counters determine response XP, including
// feedback that finishes after a provider timeout.
const refreshAfterPractice: Middleware =
  ({ dispatch }) =>
  (next) =>
  (action) => {
    const result = next(action);
    if (
      completed(action) ||
      (api.endpoints.checkStudioCreditFeedback.matchFulfilled(action) &&
        action.payload.status === "saved")
    ) {
      dispatch(progressApi.util.invalidateTags(["Participation"]));
    }
    return result;
  };

export const store = configureStore({
  reducer: {
    [api.reducerPath]: api.reducer,
    [progressApi.reducerPath]: progressApi.reducer,
    auth: authReducer,
    task: taskReducer,
    practice: practiceReducer,
    minigames: minigamesReducer,
    settings: settingsReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(
      api.middleware,
      progressApi.middleware,
      refreshAfterPractice,
      requestIdMiddleware,
      errorNormalizationMiddleware,
    ),
});

// Only subscriptions that opt into refetchOnFocus or refetchOnReconnect refresh.
setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
