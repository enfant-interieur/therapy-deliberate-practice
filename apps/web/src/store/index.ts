import { configureStore } from "@reduxjs/toolkit";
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

export const store = configureStore({
  reducer: {
    [api.reducerPath]: api.reducer,
    auth: authReducer,
    task: taskReducer,
    practice: practiceReducer,
    minigames: minigamesReducer,
    settings: settingsReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(
      api.middleware,
      requestIdMiddleware,
      errorNormalizationMiddleware,
    ),
});

// Only subscriptions that opt into refetchOnFocus or refetchOnReconnect refresh.
setupListeners(store.dispatch);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
