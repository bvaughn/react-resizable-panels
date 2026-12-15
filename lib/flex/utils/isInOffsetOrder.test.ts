// @vitest-environment jsdom

import { describe, expect, test } from "vitest";
import { createSiblingElements } from "../../global/test/createSiblingElements";
import { setElementBounds } from "../../shared/utils/test/mockBoundingClientRect";
import { isInOffsetOrder } from "./isInOffsetOrder";

describe("isInOffsetOrder", () => {
  test("compares offsets along the axis", () => {
    const [a, b] = createSiblingElements("a", "b").map((element) => ({
      element
    }));
    setElementBounds(a.element, new DOMRect(50, 0, 50, 50));
    setElementBounds(b.element, new DOMRect(0, 50, 50, 50));

    expect(isInOffsetOrder("horizontal", [])).toBe(true);
    expect(isInOffsetOrder("horizontal", [b, a])).toBe(true);
    expect(isInOffsetOrder("horizontal", [a, b])).toBe(false);
    expect(isInOffsetOrder("vertical", [a, b])).toBe(true);
    expect(isInOffsetOrder("vertical", [b, a])).toBe(false);
  });

  test("falls back to DOM order for identical offsets", () => {
    const [a, b] = createSiblingElements("a", "b").map((element) => ({
      element
    }));

    expect(isInOffsetOrder("horizontal", [a, b])).toBe(true);
    expect(isInOffsetOrder("horizontal", [b, a])).toBe(false);
  });
});
