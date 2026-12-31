import { describe, expect, it } from "vitest";
import { creditReturn } from "./creditReturn";

describe("returning from credits", () => {
  const origin = {
    practiceOwner: "owner",
    practicePath: "/practice/a",
    practiceSession: "s-1",
    learningReturn: "/plan#review",
  };
  it("keeps the selected exercise and learning destination for this account alone", () => {
    expect(creditReturn(origin, "owner")).toEqual(origin);
    expect(creditReturn(origin, "another")).toBeUndefined();
    expect(creditReturn(origin, null)).toBeUndefined();
  });
  it("discards private text and ignores unknown destinations or query fields", () => {
    const invalid = {
      ...origin,
      practicePath: "/practice/a?session=other#prompt",
      practiceSession: "s?secret",
      learningReturn: "/admin",
      reply: "draft",
    };
    expect(creditReturn(invalid, "owner")).toEqual({
      practiceOwner: "owner",
      practicePath: "/practice/a",
    });
    for (const path of [
      "//external.invalid",
      "https://external.invalid",
      "/practice/../../settings",
      "/practice/a%2fb",
      "/admin",
    ]) {
      expect(
        creditReturn({ ...origin, practicePath: path }, "owner"),
      ).toBeUndefined();
    }
  });
});
