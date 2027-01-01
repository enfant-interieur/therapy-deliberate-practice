import {
  type Activity,
  type PracticeMarker,
  type PracticeProgress,
  practiceActivities,
} from "@deliberate/shared";
import { nextMarker } from "./participation";

type Pending = { activity: Activity; marker?: PracticeMarker; before?: number };
type Sync = {
  current: () => boolean;
  load: () => Promise<PracticeProgress>;
  send: (marker: PracticeMarker) => Promise<PracticeProgress>;
  failed: (failed: boolean) => void;
};

// Keep writes in memory for this session only. If a response is lost, retry
// its exact slot even when a background refresh already sees the new total.
export function activityQueue(sync: Sync) {
  const pending: Pending[] = [];
  let busy = false;
  let paused = false;

  async function drain() {
    if (busy || paused || !sync.current()) return;
    busy = true;
    try {
      while (pending.length && sync.current()) {
        const item = pending[0];
        if (!item.marker) {
          const data = await sync.load();
          if (!sync.current()) return;
          const marker = nextMarker(data, item.activity);
          if (!marker) {
            pending.shift();
            continue;
          }
          item.marker = marker;
          item.before = data.total[item.activity] ?? 0;
        }
        const result = await sync.send(item.marker);
        if (!sync.current()) return;
        if (
          result.day !== item.marker.day &&
          (result.total[item.activity] ?? 0) === item.before
        ) {
          // The server rejected a stale day. Rebase only an uncredited action.
          const fresh = nextMarker(result, item.activity);
          if (fresh) {
            item.marker = fresh;
            await sync.send(fresh);
          }
        }
        pending.shift();
      }
      if (sync.current()) sync.failed(false);
    } catch {
      paused = true;
      if (sync.current()) sync.failed(true);
    } finally {
      busy = false;
    }
  }
  return {
    earn(activity: Activity) {
      if (!sync.current()) return;
      if (
        pending.filter((item) => item.activity === activity).length >=
        practiceActivities[activity].limit
      )
        return;
      pending.push({ activity });
      void drain();
    },
    retry() {
      if (pending.length === 0) return false;
      paused = false;
      void drain();
      return true;
    },
  };
}
