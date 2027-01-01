import {
  createContext,
  useContext,
  useLayoutEffect,
  type Dispatch,
  type SetStateAction,
} from "react";

// The controls that end capture must stay reachable, including during a
// permission prompt. Balance concurrent recorders and route unmounts.
export const CaptureContext = createContext<Dispatch<
  SetStateAction<number>
> | null>(null);

export function useCaptureGuard(active: boolean) {
  const update = useContext(CaptureContext);
  useLayoutEffect(() => {
    if (!active || !update) return;
    update((n) => n + 1);
    return () => update((n) => n - 1);
  }, [active, update]);
}
