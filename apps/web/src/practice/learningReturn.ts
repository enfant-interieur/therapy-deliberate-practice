import { pathNames } from "./catalogue";
import { practiceTaskId } from "../utils/exerciseDestination";

// These public origins can survive a password or OAuth round-trip. Never
// forward learner state, private destinations or retry metadata into sign-in.
const publicOrigins = new Set([
  "/today",
  "/paths",
  ...pathNames.map((key) => "/paths/" + key),
]);

const destinations = new Set([
  ...publicOrigins,
  "/history",
  "/plan",
  "/plan#saved",
  "/plan#review",
  "/plan#queue",
]);

export function signInDestination({
  pathname,
  search,
  state,
}: {
  pathname: string;
  search: string;
  state: unknown;
}) {
  const path = learningReturn(state)?.path;
  if (!path || !publicOrigins.has(path) || !practiceTaskId(pathname) || search)
    return pathname + search;
  return pathname + "?" + new URLSearchParams({ from: path.slice(1) });
}

export function learningReturn(state: unknown, query?: URLSearchParams) {
  const values = query?.getAll("from") ?? [];
  const source = values.length === 1 ? "/" + values[0] : "";
  const path =
    (state as { learningReturn?: unknown } | null)?.learningReturn ??
    (publicOrigins.has(source) ? source : undefined);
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
