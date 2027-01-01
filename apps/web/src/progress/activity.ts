import { createContext, useContext, useEffect, useRef } from "react";
import type { Activity } from "@deliberate/shared";

export type Recorder = (activity: Activity) => void;
export const ignore: Recorder = () => {};
export const ActivityContext = createContext<Recorder>(ignore);
export const useActivity = () => useContext(ActivityContext);

// Award each real visit once even under StrictMode, locale updates and data revalidation.
export function useVisit(activity: Activity, view: string | undefined) {
  const earn = useActivity();
  const previous = useRef<{ earn: Recorder; view: string } | null>(null);
  useEffect(() => {
    if (
      !view ||
      (previous.current?.view === view && previous.current.earn === earn)
    )
      return;
    previous.current = { earn, view };
    earn(activity);
  }, [activity, view, earn]);
}
