import { describe, expect, test } from "vitest";
import type { Layout, ResizeItemConstraints } from "../types";
import { validateAxisLayout } from "./validateAxisLayout";

function c(partials: Partial<ResizeItemConstraints>[]) {
  const constraints: ResizeItemConstraints[] = [];

  partials.forEach((current, index) => {
    constraints.push({
      collapsedSize: 0,
      collapsible: false,
      defaultSize: undefined,
      disabled: undefined,
      maxSize: 100,
      minSize: 0,
      ...current,
      itemId: "" + index
    });
  });

  return constraints;
}

function l(numbers: number[]) {
  const layout: Layout = {};

  numbers.forEach((current, index) => {
    layout[index] = current;
  });

  return layout;
}

describe("validateAxisLayout", () => {
  test("should accept requested layout if there are no constraints provided", () => {
    expect(
      validateAxisLayout({
        layout: l([10, 60, 30]),
        itemConstraints: c([{}, {}, {}])
      })
    ).toEqual(l([10, 60, 30]));
  });

  test("should normalize layouts that do not total 100%", () => {
    expect(
      validateAxisLayout({
        layout: l([10, 20, 20]),
        itemConstraints: c([{}, {}, {}])
      })
    ).toEqual(l([20, 40, 40]));

    expect(
      validateAxisLayout({
        layout: l([50, 100, 50]),
        itemConstraints: c([{}, {}, {}])
      })
    ).toEqual(l([25, 50, 25]));
  });

  test("should reject layouts that do not match the number of panels", () => {
    expect(() =>
      validateAxisLayout({
        layout: l([10, 20, 30]),
        itemConstraints: c([{}, {}])
      })
    ).toThrow("Invalid 2 panel layout");

    expect(() =>
      validateAxisLayout({
        layout: l([50, 50]),
        itemConstraints: c([{}, {}, {}])
      })
    ).toThrow("Invalid 3 panel layout");
  });

  describe("minimum size constraints", () => {
    test("should adjust the layout to account for minimum percentage sizes", () => {
      expect(
        validateAxisLayout({
          layout: l([25, 75]),
          itemConstraints: c([
            {
              minSize: 35
            },
            {}
          ])
        })
      ).toEqual(l([35, 65]));
    });

    test("should account for multiple panels with minimum size constraints", () => {
      expect(
        validateAxisLayout({
          layout: l([20, 60, 20]),
          itemConstraints: c([
            {
              minSize: 25
            },
            {},
            {
              minSize: 25
            }
          ])
        })
      ).toEqual(l([25, 50, 25]));
    });
  });

  describe("maximum size constraints", () => {
    test("should adjust the layout to account for maximum percentage sizes", () => {
      expect(
        validateAxisLayout({
          layout: l([25, 75]),
          itemConstraints: c([{}, { maxSize: 65 }])
        })
      ).toEqual(l([35, 65]));
    });

    test("should account for multiple panels with maximum size constraints", () => {
      expect(
        validateAxisLayout({
          layout: l([20, 60, 20]),
          itemConstraints: c([
            {
              maxSize: 15
            },
            { maxSize: 50 },
            {}
          ])
        })
      ).toEqual(l([15, 50, 35]));
    });
  });

  describe("collapsible panels", () => {
    test("should not collapse a panel that's at or above the minimum size", () => {
      expect(
        validateAxisLayout({
          layout: l([25, 75]),
          itemConstraints: c([{ collapsible: true, minSize: 25 }, {}])
        })
      ).toEqual(l([25, 75]));
    });

    test("should collapse a panel once it drops below the halfway point between collapsed and minimum percentage sizes", () => {
      expect(
        validateAxisLayout({
          layout: l([15, 85]),
          itemConstraints: c([
            {
              collapsible: true,
              collapsedSize: 10,
              minSize: 20
            },
            {}
          ])
        })
      ).toEqual(l([20, 80]));

      expect(
        validateAxisLayout({
          layout: l([14, 86]),
          itemConstraints: c([
            {
              collapsible: true,
              collapsedSize: 10,
              minSize: 20
            },
            {}
          ])
        })
      ).toEqual(l([10, 90]));
    });

    test("should total 100% when left over space expands a collapsed panel past what's left over", () => {
      // The first panel can only absorb 90%, so 10% is left over;
      // that's at least halfway to the second panel's min size (so it expands) but less than its min size
      expect(
        validateAxisLayout({
          layout: l([100, 0]),
          itemConstraints: c([
            { maxSize: 90 },
            { collapsible: true, minSize: 20 }
          ])
        })
      ).toEqual(l([80, 20]));

      // 15% is left over, which expands the second panel to its 20% min size; only the first panel can give back the 5% overshoot (the third is still collapsed)
      expect(
        validateAxisLayout({
          layout: l([100, 0, 0]),
          itemConstraints: c([
            { maxSize: 85 },
            { collapsible: true, minSize: 20 },
            { collapsible: true, minSize: 20 }
          ])
        })
      ).toEqual(l([80, 20, 0]));
    });

    test("should take back overshoot from panels after an expanded collapsed panel", () => {
      expect(
        validateAxisLayout({
          layout: l([50, 0, 50]),
          itemConstraints: c([
            { maxSize: 40 },
            { collapsible: true, minSize: 20 },
            { maxSize: 50 }
          ])
        })
      ).toEqual(l([40, 20, 40]));
    });

    test("should not shrink other panels below their min sizes to make up for expanding a collapsed panel", () => {
      // The first panel can only give up 5% before reaching its min size, so the second panel gives up the rest
      expect(
        validateAxisLayout({
          layout: l([50, 50, 0]),
          itemConstraints: c([
            { maxSize: 45, minSize: 40 },
            { maxSize: 45 },
            { collapsible: true, minSize: 20 }
          ])
        })
      ).toEqual(l([40, 40, 20]));
    });

    test("should expand a collapsed panel when it's the only panel that can take the left over space", () => {
      // The first panel can only absorb 90%, so 10% is left over;
      // that's less than halfway to the second panel's min size, but the second panel is the only one that can take it
      expect(
        validateAxisLayout({
          layout: l([100, 0]),
          itemConstraints: c([
            { maxSize: 90 },
            { collapsible: true, minSize: 30 }
          ])
        })
      ).toEqual(l([70, 30]));

      // Same with a collapsed size: the left over 10% doesn't reach the threshold between 5% and 40%
      expect(
        validateAxisLayout({
          layout: l([95, 5]),
          itemConstraints: c([
            { maxSize: 85 },
            { collapsible: true, collapsedSize: 5, minSize: 40 }
          ])
        })
      ).toEqual(l([60, 40]));

      // Only one of the collapsed panels has to expand
      expect(
        validateAxisLayout({
          layout: l([100, 0, 0]),
          itemConstraints: c([
            { maxSize: 90 },
            { collapsible: true, minSize: 30 },
            { collapsible: true, minSize: 30 }
          ])
        })
      ).toEqual(l([70, 30, 0]));
    });
  });
});
