import { useLocation } from "react-router-dom";
import { learningReturn } from "../practice/learningReturn";
import { useAppSelector } from "../store/hooks";
import { practiceTaskId } from "../utils/exerciseDestination";
import { creditReturn } from "./creditReturn";

export function useCreditReturn() {
  const { pathname, search, state } = useLocation();
  const task = practiceTaskId(pathname);
  const owner = useAppSelector((s) => s.auth.userId);
  const activeSession = useAppSelector(({ practice }) =>
    task && practice.sessionItems[practice.currentIndex]?.task_id === task
      ? practice.sessionId
      : undefined,
  );
  if (!owner || !task) return;
  const params = new URLSearchParams(search);
  return creditReturn(
    {
      practiceOwner: owner,
      practicePath: pathname,
      practiceSession: activeSession ?? params.get("session"),
      learningReturn: learningReturn(state, params)?.path,
    },
    owner,
  );
}
