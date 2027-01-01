import { useActivity } from "../progress/activity";
import { useState } from "react";
import {
  type PracticePlan,
  QUEUE_LIMIT,
  SAVED_LIMIT,
} from "@deliberate/shared";
import {
  useGetPracticePlanQuery,
  useSavePracticePlanMutation,
} from "../store/api";
import { useAppSelector } from "../store/hooks";

export type PlanList = "saved" | "queue";
type PlanChanges = Partial<Omit<PracticePlan, "revision">>;
export type PlanControls = ReturnType<typeof usePlan>;

export function usePlan() {
  const earn = useActivity();
  const { userId, isAuthenticated, authChecked } = useAppSelector(
    (state) => state.auth,
  );
  const owner = authChecked && isAuthenticated ? userId : null;
  const query = useGetPracticePlanQuery(owner ?? "", {
    skip: !owner,
    refetchOnMountOrArgChange: true,
  });
  const [save, state] = useSavePracticePlanMutation();
  const [limit, setLimit] = useState<PlanList>();
  const plan = owner && !query.isError ? query.currentData : undefined;
  const pending = query.isFetching || state.isLoading;
  const error =
    state.error && "status" in state.error ? state.error.status : undefined;
  const problem = !owner
    ? null
    : query.isError
      ? "plan.loadFailed"
      : limit
        ? "plan.limit." + limit
        : state.isError
          ? error === 409
            ? "plan.conflict"
            : error === 422
              ? "plan.unavailable"
              : error === 403
                ? "plan.switched"
                : "plan.failed"
          : null;
  async function change(patch: PlanChanges) {
    if (!owner || !plan || pending) return false;
    setLimit(undefined);
    const result = await save({
      owner,
      plan: { ...plan, ...patch },
      portraitChanged: patch.portrait !== undefined,
    });
    if (!result.data) return false;
    if (patch.saved && patch.saved.length > plan.saved.length) earn("save");
    if (patch.queue && patch.queue.length >= plan.queue.length) earn("queue");
    if (patch.weeklyGoal && patch.weeklyGoal !== plan.weeklyGoal) earn("goal");
    if (patch.portrait != null && patch.portrait !== plan.portrait) earn("portrait");
    return true;
  }
  function toggle(key: PlanList, id: string) {
    if (!plan) return;
    const selected = plan[key].includes(id);
    if (
      !selected &&
      plan[key].length >= (key === "saved" ? SAVED_LIMIT : QUEUE_LIMIT)
    ) {
      setLimit(key);
      return;
    }
    const values = selected
      ? plan[key].filter((keyId) => keyId !== id)
      : [...plan[key], id];
    return change({ [key]: values });
  }
  function move(id: string, offset: 1 | -1) {
    if (!plan) return;
    const queue = plan.queue.slice();
    const start = queue.indexOf(id),
      next = start + offset;
    if (start < 0 || next < 0 || next >= queue.length) return;
    [queue[start], queue[next]] = [queue[next], queue[start]];
    return change({ queue });
  }
  function refresh() {
    setLimit(undefined);
    state.reset();
    if (owner) void query.refetch();
  }
  return {
    owner,
    authChecked,
    plan,
    pending,
    problem,
    toggle,
    move,
    change,
    refresh,
  };
}
