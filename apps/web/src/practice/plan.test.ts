import { describe, it, expect } from "vitest";
import type { Task } from "@deliberate/shared";
import { practicePlanSchema } from "@deliberate/shared";
import {
  dailyExercise,
  dayNumber,
  mondayOf,
  reviewSchedule,
  weekProgress,
} from "./schedule";
import { inLanguage, practicePaths } from "./catalogue";
import {
  learningReturn,
  retryTarget,
  signInDestination,
} from "./learningReturn";
import {
  chronological,
  compatible,
  comparisons,
} from "../pages/history/comparisons";
import type { AttemptSummary } from "../store/api";

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  slug: id,
  language: "en",
  title: "Exercise " + id,
  description: "Fictional scenario",
  skill_domain: "Common Factors",
  tags: [],
  authors: [],
  created_at: 1,
  updated_at: 1,
  base_difficulty: 3,
  is_published: true,
  ...extra,
});
const exercises = [
  task("a"),
  task("b"),
  task("c", { language: "fr" }),
  task("d", { is_published: false }),
];
const attempt = (
  id: string,
  extra: Partial<AttemptSummary> = {},
): AttemptSummary => ({
  id,
  task_id: "a",
  task_title: "Test",
  example_id: "x",
  example_difficulty: 3,
  overall_score: 2,
  overall_pass: true,
  score_trust: "cloud_trusted",
  completed_at: "2026-12-" + id + "T18:00:00Z",
  session_id: "trial",
  ...extra,
});
const day = (date: string) => dayNumber(new Date(date));

describe("Quoti practice rhythm", () => {
  it("keeps the choice stable through sorting, languages and draft tasks", () => {
    expect(dailyExercise(exercises, "en-US", 14)?.id).toBe("a");
    expect(dailyExercise([...exercises].reverse(), "EN", 15)?.id).toBe("b");
    expect(dailyExercise(exercises, "fr_CH", 10)?.id).toBe("c");
    expect(dailyExercise(exercises, "de", 10)).toBeUndefined();
    expect(inLanguage(exercises, "en")).toHaveLength(2);
  });
  it("follows Zurich days through both DST transitions", () => {
    for (const date of ["2026-03-29", "2026-10-25"]) {
      const current = day(date + "T12:00Z");
      expect(day(date + "T01:30Z")).toBe(current);
      expect(day(date + "T21:59Z")).toBe(current);
    }
    expect(day("2026-03-29T22:00Z")).toBe(day("2026-03-29T21:59Z") + 1);
    expect(day("2026-10-25T22:59Z")).toBe(day("2026-10-25T23:00Z") - 1);
  });
  it("separates Mondays, counts repeat responses, ignores malformed dates and future days", () => {
    const now = day("2026-12-31");
    expect(mondayOf(now)).toBe(day("2026-12-28"));
    const week = weekProgress(
      [
        attempt("27"),
        attempt("28"),
        attempt("29"),
        attempt("28"),
        attempt("31", { completed_at: "2026-12-31T23:01Z" }),
        attempt("invalid"),
      ],
      now,
    );
    expect(week.count).toBe(3);
    expect(week.activeDays.size).toBe(2);
  });
  it("makes a miss due tomorrow and spaces passes over distinct days", () => {
    const today = day("2026-12-31");
    const schedule = (...ids: string[]) =>
      reviewSchedule(
        exercises,
        ids.map((id) => attempt(id)),
        today,
      )[0];
    expect(schedule("24").interval).toBe(3);
    expect(schedule("24", "24").interval).toBe(3);
    expect(schedule("24", "28").interval).toBe(7);
    expect(schedule("29", "23", "22").interval).toBe(14);
    expect(schedule("29", "23", "22", "30").interval).toBe(14);
    const [first, second] = reviewSchedule(
      exercises,
      [
        attempt("25"),
        attempt("26"),
        attempt("28", { overall_pass: false }),
        attempt("31", { task_id: "b" }),
        attempt("25", { task_id: "d" }),
      ],
      today,
    );
    expect(first.due).toBe(day("2026-12-29"));
    expect(second.task.id).toBe("b");
  });
  it("curates steps across localized domain names and keeps published translations separate", () => {
    const paths = practicePaths(
      [
        task("de-escalation"),
        task("alliance-framing"),
        task("x", { skill_domain: "Schema Therapy", language: "fr" }),
        task("old", { is_published: false }),
      ],
      "en",
    );
    expect(paths.map((item) => item.key)).toEqual(["alliance"]);
    expect(paths[0].tasks.map((item) => item.id)).toEqual([
      "alliance-framing",
      "de-escalation",
    ]);
    expect(
      practicePaths(
        [task("a", { skill_domain: "Thérapie systémique", language: "fr" })],
        "fr",
      )[0].key,
    ).toBe("systemic");
  });
  it("accepts bounded unique identifiers and portrait zero only in a complete plan", () => {
    const plan = {
      revision: 1,
      saved: ["a"],
      queue: ["b", "a"],
      weeklyGoal: 35,
      portrait: 0,
    };
    expect(practicePlanSchema.parse(plan)).toEqual(plan);
    for (const extra of [
      { userId: "a" },
      { saved: ["a", "a"] },
      { weeklyGoal: 0 },
      { queue: ["https://example.com"] },
      { portrait: 32 },
    ])
      expect(practicePlanSchema.safeParse({ ...plan, ...extra }).success).toBe(
        false,
      );
  });
});

describe("comparison context", () => {
  it("chooses comparable prompts before other examples and filters other tasks", () => {
    const old = attempt("20"),
      same = attempt("25"),
      other = attempt("26", { example_id: "y" }),
      current = attempt("31");
    const options = comparisons(current, [
      old,
      same,
      other,
      current,
      attempt("12", { task_id: "b" }),
    ]);
    expect(options).toEqual([same, old, other]);
    const newerLocal = attempt("29", { score_trust: "local_unverified" });
    expect(comparisons(current, [newerLocal, same, other])).toEqual([
      same,
      newerLocal,
      other,
    ]);
    expect([current, old].sort(chronological)).toEqual([old, current]);
    expect(compatible(same, current)).toBe(true);
    for (const different of [
      other,
      attempt("21", { score_trust: "local_unverified" }),
      attempt("22", { example_difficulty: 4 }),
    ])
      expect(compatible(different, current)).toBe(false);
  });
  it("allows a focus only in the requested session and with a matching criterion", () => {
    const state = { retry: { session: "second", criterion: "listen" } };
    expect(retryTarget(state, "second", "second", [{ id: "listen" }])).toBe(
      "listen",
    );
    expect(
      retryTarget(state, "first", "second", [{ id: "listen" }]),
    ).toBeUndefined();
    expect(
      retryTarget(state, "second", null, [{ id: "listen" }]),
    ).toBeUndefined();
    expect(
      retryTarget(state, "second", "second", [{ id: "other" }]),
    ).toBeUndefined();
  });
  it("keeps public practice origins through sign-in without including private state", () => {
    const pathname = "/practice/published";
    const destination = (learningReturn: string) =>
      signInDestination({
        pathname,
        search: "",
        state: {
          learningReturn,
          retry: { session: "private", criterion: "focus" },
        },
      });
    for (const path of ["/today", "/paths", "/paths/schema"]) {
      const url = new URL(destination(path), "https://example.com");
      expect(url.searchParams.size).toBe(1);
      expect(learningReturn(null, url.searchParams)?.path).toBe(path);
    }
    for (const path of [
      "/history",
      "/plan#queue",
      "//example.com",
      "/paths/../login",
      "/today?token=x",
    ]) {
      expect(destination(path)).toBe(pathname);
      expect(
        learningReturn(null, new URLSearchParams({ from: path.slice(1) })),
      ).toBeUndefined();
    }
    expect(
      learningReturn(null, new URLSearchParams("from=today&from=paths")),
    ).toBeUndefined();
  });
  it("only links back to known plan, path or history locations", () => {
    for (const value of [
      null,
      {},
      { learningReturn: "//outside" },
      { learningReturn: "/plan?key=bad" },
      { learningReturn: "/paths/.." },
    ])
      expect(learningReturn(value)).toBeUndefined();
    expect(learningReturn({ learningReturn: "/plan#queue" })?.path).toBe(
      "/plan#queue",
    );
    expect(learningReturn({ learningReturn: "/paths/schema" })?.label).toBe(
      "quoti.paths",
    );
  });
});
