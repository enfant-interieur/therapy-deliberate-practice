import { describe, it, expect } from "vitest";
import { firstExercise } from "./firstExercise";
import { practiceTaskId, verificationDestination } from "./exerciseDestination";
import { initialPosition } from "./practicePosition";
import { safeInternalReturnTo } from "./safeReturnTo";

describe("getting to practice", () => {
  it("selects by language and lowest published difficulty, keeping ties stable", () => {
    const fr = {
      id: "fr",
      language: "fr",
      title: "Écouter",
      base_difficulty: 1,
      is_published: true,
    };
    const en = {
      ...fr,
      id: "en",
      language: "en",
      title: "Listening",
      base_difficulty: 3,
    };
    const tasks = [
      fr,
      { ...en, is_published: false, base_difficulty: 1 },
      { ...en, base_difficulty: 4 },
      en,
      { ...en, id: "other" },
    ];
    expect(firstExercise(tasks, "en-GB")).toBe(en);
    expect(firstExercise(tasks, "fr-CH")).toBe(fr);
    expect(firstExercise(tasks, "it")).toBeUndefined();
    expect(firstExercise([], "fr")).toBeUndefined();
  });
  it("only puts the exercise path into practice verification links", () => {
    const address = "/practice/q_13-A/?session=private&draft=unsent#review";
    expect(verificationDestination(address)).toBe("/practice/q_13-A");
    expect(practiceTaskId(address)).toBe("q_13-A");
    expect(verificationDestination("/practice/bad%2Fpath?session=hidden")).toBe(
      "/",
    );
    expect(verificationDestination("/history?view=recent")).toBe(
      "/history?view=recent",
    );
    expect(
      safeInternalReturnTo(
        "//example.org/practice/foreign",
        "https://example.net",
      ),
    ).toBeNull();
  });
  const session = {
    id: "abc",
    mode: "single_task",
    source_task_id: "exercise",
    created_at: 1,
    ended_at: null,
    item_count: 3,
    completed_count: 2,
    first_unfinished_item_id: "two",
    items: ["one", "two", "three"].map((id) => ({
      session_item_id: id,
      patient_text: id,
      task_id: "exercise",
      example_id: id,
      target_difficulty: 1,
    })),
  };
  it.each([null, "", " ", "-1", "0.5", "3", "NaN", "0x1"])(
    "falls back to the actual first incomplete prompt for saved value %s",
    (value) => {
      expect(initialPosition(session, value)).toBe(1);
    },
  );
  it("respects a saved first prompt and keeps old or finished sessions in bounds", () => {
    expect(initialPosition(session, "0")).toBe(0);
    expect(initialPosition(session, "2")).toBe(2);
    expect(
      initialPosition(
        { ...session, first_unfinished_item_id: undefined },
        null,
      ),
    ).toBe(2);
    expect(
      initialPosition(
        { ...session, completed_count: 3, first_unfinished_item_id: null },
        null,
      ),
    ).toBe(2);
    expect(initialPosition({ ...session, items: [] }, null)).toBe(0);
  });
});
