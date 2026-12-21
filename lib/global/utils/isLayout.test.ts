import { describe, expect, test } from "vitest";
import { isLayout } from "./isLayout";

describe("isLayout", () => {
  test.each([
    [null],
    [undefined],
    [1],
    ["a"],
    [[]],
    [[50, 50]],
    [{}],
    [{ a: "50" }],
    [{ a: null }],
    [{ a: NaN }],
    [{ a: Infinity }],
    [{ a: 50, b: "50" }]
  ])("rejects %j", (value) => {
    expect(isLayout(value)).toBe(false);
  });

  test("accepts layouts with finite numeric values", () => {
    expect(isLayout({ a: 50, b: 50 })).toBe(true);
    expect(isLayout({ a: 100 })).toBe(true);
  });
});
