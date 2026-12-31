import { pathNames } from "./catalogue";

const destinations = new Set([
  "/history",
  "/today",
  "/plan",
  "/plan#saved",
  "/plan#review",
  "/plan#queue",
  "/paths",
  ...pathNames.map((key) => "/paths/" + key),
]);
export function learningReturn(state: unknown) {
  const path = (state as { learningReturn?: unknown } | null)?.learningReturn;
  if (typeof path !== "string" || !destinations.has(path)) return undefined;
  const label =
    path === "/history"
      ? "appShell.nav.history"
      : path === "/today"
        ? "quoti.today"
        : path.startsWith("/plan")
          ? "quoti.plan"
          : "quoti.paths";
  return { path, label };
}

export function retryTarget(
  state: unknown,
  session: string | null | undefined,
  requested: string | null,
  criteria?: { id: string }[],
) {
  const target = (
    state as { retry?: { session?: unknown; criterion?: unknown } } | null
  )?.retry;
  if (!session || session !== requested || target?.session !== session)
    return undefined;
  return criteria?.find((item) => item.id === target.criterion)?.id;
}
