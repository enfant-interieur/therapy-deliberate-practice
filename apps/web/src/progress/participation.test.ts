import { describe, expect, it, vi } from "vitest";
import {
  activityNames,
  companionLevels,
  dayNumber,
  emptyProgress,
  levelThreshold,
  practiceActivities,
  practiceLevel,
  practicePoints,
  type PracticeMarker,
} from "@deliberate/shared";
import { activityQueue } from "./activityQueue";
import {
  mergeProgress,
  nextMarker,
  readGuest,
  recordGuest,
} from "./participation";
import { trophies } from "./trophies";

describe("participation", () => {
  it("counts prior responses, gives each tier its full span and keeps progress after the last look", () => {
    const progress = {
      ...emptyProgress(0),
      exercises: 3,
      responses: 7,
      total: { save: 2, listen: 3 },
    };
    expect(practicePoints(progress)).toBe(7 * 35 + 3 * 15 + 2 * 5 + 3 * 6);
    expect(
      trophies(progress)
        .filter((p) => p.unlocked)
        .map((p) => p.id),
    ).toEqual(["key", "chair", "listening"]);
    for (const level of [1, 2, 3, 4, 7, 12, 20, 21, 103, 1000]) {
      const start = levelThreshold(level);
      const now = practiceLevel(start);
      expect(now).toMatchObject({
        level,
        current: 0,
        stage: companionLevels.filter((n) => n <= level).length,
      });
      expect(now.left).toBe(now.span);
      expect(practiceLevel(start + now.span - 1)).toMatchObject({
        level,
        left: 1,
      });
      expect(practiceLevel(start + now.span).level).toBe(level + 1);
    }
  });
  it("rolls over every daily allowance at Zurich midnight and keeps all lifetime counts", () => {
    const friday = dayNumber(new Date("2027-01-01T22:59:59Z"));
    const saturday = dayNumber(new Date("2027-01-01T23:00:00Z"));
    expect(saturday).toBe(friday + 1);
    for (const activity of activityNames) {
      const limit = practiceActivities[activity].limit;
      const capped = {
        ...emptyProgress(friday),
        total: { [activity]: limit + 3 },
        today: { [activity]: limit },
      };
      expect(nextMarker(capped, activity)).toBeNull();
      const fresh = mergeProgress(emptyProgress(saturday), capped);
      expect(nextMarker(fresh, activity)).toEqual({
        day: saturday,
        slot: 1,
        activity,
      });
      expect(practicePoints(fresh)).toBe(practicePoints(capped));
      expect(mergeProgress(capped, fresh)).toEqual(fresh);
    }
  });
  it("keeps guest awards in memory if storage is blocked and never imports response totals", () => {
    const day = dayNumber(new Date());
    try {
      vi.stubGlobal("window", {
        localStorage: {
          getItem: () =>
            JSON.stringify({
              ...emptyProgress(day),
              responses: 1000,
              exercises: 500,
            }),
        },
      });
      const guest = readGuest(day);
      expect(practicePoints(guest)).toBe(0);
      vi.stubGlobal("window", {
        get localStorage() {
          throw Error("blocked");
        },
      });
      const visit = recordGuest(guest, "rehearsal");
      expect(visit.today.rehearsal).toBe(1);
      const second = recordGuest(visit, "reply");
      expect(second.total).toEqual({ rehearsal: 1, reply: 1 });
      expect(visit.total.reply).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("preserves rapid actions and retries a lost response with the identical marker even after a refresh", async () => {
    const data = emptyProgress(15);
    const calls: PracticeMarker[] = [];
    const failed = vi.fn();
    const queue = activityQueue({
      current: () => true,
      failed,
      load: async () => data,
      send: async (marker) => {
        calls.push(marker);
        if (marker.slot === (data.today.save ?? 0) + 1)
          data.total.save = data.today.save = marker.slot;
        if (calls.length === 1) throw Error("network");
        return data;
      },
    });
    queue.earn("save");
    queue.earn("save");
    await vi.waitFor(() => expect(failed).toHaveBeenCalledWith(true));
    expect(queue.retry()).toBe(true);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledWith(false));
    expect(calls.map((m) => m.slot)).toEqual([1, 1, 2]);
    expect(data.total.save).toBe(2);
  });
  it("uses the server day across a stale clock and drops work on session change", async () => {
    let active = true;
    const failed = vi.fn();
    const calls: PracticeMarker[] = [];
    const queue = activityQueue({
      current: () => active,
      failed,
      load: async () => emptyProgress(80),
      send: async (marker) => {
        calls.push(marker);
        return emptyProgress(81);
      },
    });
    queue.earn("listen");
    await vi.waitFor(() => expect(failed).toHaveBeenCalledWith(false));
    expect(calls.map((m) => m.day)).toEqual([80, 81]);
    queue.earn("listen");
    active = false;
    await Promise.resolve();
    queue.retry();
    expect(calls).toHaveLength(2);
  });
});
