import { useEffect, useMemo, useState } from "react";
import { type Recorder, ignore } from "./activity";
import { useStore } from "react-redux";
import { type PracticeProgress, dayNumber } from "@deliberate/shared";
import type { store } from "../store";
import { useAppSelector } from "../store/hooks";
import { progressApi as api, useGetPracticeProgressQuery } from "./progressApi";
import {
  guestKey,
  mergeProgress,
  readGuest,
  recordGuest,
} from "./participation";
import { activityQueue } from "./activityQueue";

const useAppStore = useStore.withTypes<typeof store>();
const today = () => dayNumber(new Date());

function memberRecorder(
  app: typeof store,
  owner: string,
  sessionId: string,
  unsynced: (problem: boolean) => void,
) {
  const current = () => {
    const { auth } = app.getState();
    return (
      auth.userId === owner &&
      auth.sessionId === sessionId &&
      auth.isAuthenticated
    );
  };
  const select = api.endpoints.getPracticeProgress.select(owner);
  return activityQueue({
    current,
    failed: unsynced,
    async load() {
      const cached = select(app.getState());
      if (!cached.isError && cached.data && cached.data.day >= today())
        return cached.data;
      return app
        .dispatch(
          api.endpoints.getPracticeProgress.initiate(owner, {
            subscribe: false,
            forceRefetch: true,
          }),
        )
        .unwrap();
    },
    async send(marker) {
      const result = await app
        .dispatch(
          api.endpoints.recordPracticeActivity.initiate(
            { owner, marker },
            { track: false },
          ),
        )
        .unwrap();
      if (current())
        app.dispatch(
          api.util.updateQueryData("getPracticeProgress", owner, (cache) =>
            mergeProgress(cache, result),
          ),
        );
      return result;
    },
  });
}

export function useProgress() {
  const app = useAppStore();
  const { authChecked, userId, sessionId, isAuthenticated } = useAppSelector(
    (s) => s.auth,
  );
  const member =
    authChecked && isAuthenticated && userId && sessionId ? userId : null;
  const visitor = authChecked && !isAuthenticated;
  const account = useGetPracticeProgressQuery(member ?? "", {
    skip: !member,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    refetchOnMountOrArgChange: true,
  });
  const [guest, setGuest] = useState<PracticeProgress>();
  const [problem, setProblem] = useState(false);
  const queue = useMemo(
    () =>
      member && sessionId
        ? memberRecorder(app, member, sessionId, setProblem)
        : null,
    [app, member, sessionId],
  );
  const local = useMemo(() => {
    if (!visitor) return;
    let snapshot = readGuest(today());
    const refresh = (e?: StorageEvent) => {
      if (e && e.key !== guestKey && e.key !== null) return;
      const saved = readGuest(today());
      snapshot = e ? saved : mergeProgress(snapshot, saved);
      setGuest(snapshot);
    };
    const earn: Recorder = (activity) => {
      if (app.getState().auth.isAuthenticated) return;
      snapshot = recordGuest(snapshot, activity);
      setGuest(snapshot);
    };
    return { refresh, earn };
  }, [app, visitor]);
  useEffect(() => {
    setProblem(false);
    if (local) {
      local.refresh();
      window.addEventListener("storage", local.refresh);
      return () => window.removeEventListener("storage", local.refresh);
    }
    setGuest(undefined);
  }, [queue, local]);

  const data =
    member && !account.isError
      ? account.currentData
      : visitor
        ? guest
        : undefined;
  const refresh = account.refetch;
  useEffect(() => {
    if (!member && !local) return;
    const refreshDay = () => {
      if (
        document.visibilityState !== "visible" ||
        !data ||
        data.day >= today()
      )
        return;
      if (local) local.refresh();
      else void refresh();
    };
    const retry = () => queue?.retry();
    const timer = window.setInterval(refreshDay, 60_000);
    document.addEventListener("visibilitychange", refreshDay);
    window.addEventListener("online", retry);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshDay);
      window.removeEventListener("online", retry);
    };
  }, [member, data, refresh, queue, local]);
  return {
    earn: queue?.earn ?? local?.earn ?? ignore,
    data,
    visitor,
    failed: Boolean(member && (account.isError || problem)),
    reload: () => {
      if (member) {
        if (account.isError || !queue?.retry())
          void refresh().then(() => queue?.retry());
      }
    },
  };
}

export type ProgressState = ReturnType<typeof useProgress>;
