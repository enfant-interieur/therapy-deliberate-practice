import { describe, expect, it } from "vitest";
import { formatCredits } from "./creditPresentation";

describe("credit display", () => {
  it("rounds the upper bound up in integer micros without rounding exact amounts twice", () => {
    for (let cents = 0; cents < 5000; cents += 1) {
      expect(formatCredits(cents * 100, "en", true)).toBe(String(cents / 100));
    }
    expect(formatCredits(203840, "en", true)).toBe("20.39");
    expect(formatCredits(14875, "fr")).toBe("1,4875");
    expect(formatCredits(1, "en")).toBe("0.0001");
  });
});
