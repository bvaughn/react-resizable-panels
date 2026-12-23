// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type Mock
} from "vitest";
import type { PanelImperativeHandle } from "../../flex/types";
import {
  mockGetComputedStyle,
  setDefaultElementStyle
} from "../../shared/utils/test/mockGetComputedStyle";
import { setElementBounds } from "../../shared/utils/test/mockBoundingClientRect";
import {
  disableResizeObserverForCurrentTest,
  enableResizeObserverForCurrentTest
} from "../../shared/utils/test/mockResizeObserver";
import { mountAxis } from "../mountAxis";
import { subscribeToMountedAxis } from "../mutable-state/axes";
import { mockGroup } from "../test/mockGroup";
import type { ResizeItemConstraints } from "../types";
import { getImperativeItemMethods } from "./getImperativeItemMethods";

describe("getImperativeItemMethods", () => {
  test.each([
    ["collapse"],
    ["expand"],
    ["getSize"],
    ["isCollapsed"],
    ["resize"]
  ])("method %o: throws if group or panel not mounted", (name) => {
    const key = name as keyof PanelImperativeHandle;

    const group = mockGroup(new DOMRect(), {
      id: "group",
      orientation: "horizontal"
    });

    const api = getImperativeItemMethods({
      axisId: "group",
      itemId: "B"
    });

    expect(() => (key === "resize" ? api[key](1) : api[key]())).toThrow(
      "Group group not found"
    );

    const unmountGroup = mountAxis(group);

    expect(() => (key === "resize" ? api[key](1) : api[key]())).toThrow(
      /not found for Panel B/
    );

    unmountGroup();
  });

  describe("mounted", () => {
    let onLayoutChange: Mock;
    let removeChangeListener: (() => void) | undefined = undefined;
    let unmountGroup: (() => void) | undefined = undefined;

    function init(panelConstraints: Partial<ResizeItemConstraints>[]) {
      const bounds = new DOMRect(0, 0, 1000, 50);
      const group = mockGroup(bounds, {
        id: "group",
        orientation: "horizontal"
      });

      panelConstraints.forEach(
        ({
          collapsedSize,
          collapsedThreshold,
          collapsible,
          defaultSize,
          disabled,
          maxSize,
          minSize
        }) => {
          group.addPanel(
            new DOMRect(
              0,
              0,
              defaultSize !== undefined
                ? defaultSize * 10
                : 1000 / panelConstraints.length,
              50
            ),
            undefined,
            {
              collapsedSize:
                collapsedSize !== undefined ? `${collapsedSize}%` : 0,
              collapsedThreshold:
                collapsedThreshold !== undefined
                  ? `${collapsedThreshold}%`
                  : undefined,
              collapsible,
              defaultSize:
                defaultSize !== undefined ? `${defaultSize}%` : undefined,
              disabled,
              maxSize: maxSize !== undefined ? `${maxSize}%` : undefined,
              minSize: minSize !== undefined ? `${minSize}%` : 0
            }
          );
        }
      );

      unmountGroup = mountAxis(group);

      removeChangeListener = subscribeToMountedAxis("group", ({ next }) => {
        onLayoutChange(Object.values(next.layout));
      });

      return {
        group,
        panelApis: panelConstraints.map((_, index) =>
          getImperativeItemMethods({
            axisId: group.id,
            itemId: group.items[index].id
          })
        )
      };
    }

    beforeEach(() => {
      onLayoutChange = vi.fn();
    });

    afterEach(() => {
      if (removeChangeListener) {
        removeChangeListener();
      }

      if (unmountGroup) {
        unmountGroup();
      }
    });

    describe("collapse", () => {
      test.each([20, 30])(
        "collapses and restores a panel with threshold %s",
        (collapsedThreshold) => {
          const { panelApis } = init([
            {
              collapsedSize: 5,
              collapsedThreshold,
              collapsible: true,
              defaultSize: 25,
              minSize: 25
            },
            {}
          ]);

          panelApis[0].collapse();

          expect(panelApis[0].isCollapsed()).toBe(true);
          expect(onLayoutChange).toHaveBeenLastCalledWith([5, 95]);

          panelApis[0].expand();

          expect(panelApis[0].isCollapsed()).toBe(false);
          expect(onLayoutChange).toHaveBeenLastCalledWith([25, 75]);
        }
      );

      test("does nothing if panel is not collapsible", () => {
        const { panelApis } = init([{}, {}]);
        panelApis[0].collapse();

        expect(onLayoutChange).not.toHaveBeenCalled();
      });

      test("gives space to panels before it rather than expanding a collapsed panel after it", () => {
        const { panelApis } = init([
          { collapsedSize: 5, collapsible: true, defaultSize: 50, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 40, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 }
        ]);

        panelApis[1].collapse();
        expect(panelApis[2].isCollapsed()).toBe(true);
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([85, 5, 5, 5]);
      });

      test("gives space to the nearest panel that isn't collapsed", () => {
        const { panelApis } = init([
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 60, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 30, minSize: 20 }
        ]);

        panelApis[1].collapse();
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([5, 5, 5, 85]);
      });

      test("does nothing if panel is already collapsed", () => {
        const { panelApis } = init([
          {
            defaultSize: 0,
            collapsible: true
          },
          {}
        ]);
        panelApis[0].collapse();

        expect(onLayoutChange).not.toHaveBeenCalled();
      });

      test("resizes panel to collapsed size", () => {
        const { panelApis } = init([
          {
            defaultSize: 50,
            collapsible: true
          },
          {}
        ]);
        panelApis[0].collapse();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([0, 100]);
      });

      test("allows disabled panel to be collapsed", () => {
        const { panelApis } = init([
          {
            collapsible: true,
            defaultSize: 50,
            disabled: true
          },
          {}
        ]);
        panelApis[0].collapse();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([0, 100]);
      });
    });

    describe("expand", () => {
      test("does nothing if panel is not collapsible", () => {
        const { panelApis } = init([{ defaultSize: 0 }, {}]);
        panelApis[0].expand();

        expect(onLayoutChange).not.toHaveBeenCalled();
      });

      test("does nothing if panel is not collapsed", () => {
        const { panelApis } = init([
          { collapsible: true, defaultSize: 50 },
          {}
        ]);
        panelApis[0].expand();

        expect(onLayoutChange).not.toHaveBeenCalled();
      });

      test("expands the panel to the previous pre-collapse size", () => {
        const { panelApis } = init([
          { collapsible: true, defaultSize: 50, minSize: 25 },
          {}
        ]);

        panelApis[0].resize("35");
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenLastCalledWith([35, 65]);

        panelApis[0].collapse();
        expect(onLayoutChange).toHaveBeenCalledTimes(2);
        expect(onLayoutChange).toHaveBeenLastCalledWith([0, 100]);

        panelApis[0].expand();
        expect(onLayoutChange).toHaveBeenCalledTimes(3);
        expect(onLayoutChange).toHaveBeenLastCalledWith([35, 65]);
      });

      test("expands panel to the minimum size as a fallback", () => {
        const { panelApis } = init([
          { collapsible: true, defaultSize: 0, minSize: 25 },
          {}
        ]);
        panelApis[0].expand();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([25, 75]);
      });

      // See github.com/bvaughn/react-resizable-panels/issues/561
      test("edge case: expands panel to a non-zero size if minSize is 0", () => {
        const { panelApis } = init([
          { collapsible: true, defaultSize: 0, minSize: 0 },
          {}
        ]);
        panelApis[0].expand();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([1, 99]);
      });

      test("allows disabled panel to be expanded", () => {
        const { panelApis } = init([
          { defaultSize: 0, collapsible: true, disabled: true, minSize: 10 },
          {}
        ]);

        panelApis[0].expand();
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([10, 90]);
      });

      test("takes space from panels before it rather than collapsing a panel after it", () => {
        const { panelApis } = init([
          { defaultSize: 40, minSize: 20 },
          { defaultSize: 35, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 20, minSize: 20 }
        ]);

        panelApis[2].expand();
        expect(panelApis[3].isCollapsed()).toBe(false);
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([40, 20, 20, 20]);
      });

      test("restores the previous size by shrinking several panels to their min size, rather than collapsing one", () => {
        const { panelApis } = init([
          { defaultSize: 20, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 40, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 20, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 20, minSize: 20 }
        ]);

        panelApis[1].collapse();
        expect(onLayoutChange).toHaveBeenLastCalledWith([20, 5, 55, 20]);

        panelApis[3].resize("35%");
        expect(onLayoutChange).toHaveBeenLastCalledWith([20, 5, 40, 35]);

        panelApis[1].expand();
        expect(panelApis[2].isCollapsed()).toBe(false);
        expect(panelApis[3].isCollapsed()).toBe(false);
        expect(onLayoutChange).toHaveBeenLastCalledWith([20, 40, 20, 20]);
      });

      test("expands to the largest size that fits if restoring the previous size would collapse another panel", () => {
        const { panelApis } = init([
          { defaultSize: 10, minSize: 10 },
          { collapsedSize: 5, collapsible: true, defaultSize: 60, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 25, minSize: 20 }
        ]);

        panelApis[1].collapse();
        expect(onLayoutChange).toHaveBeenLastCalledWith([10, 5, 5, 80]);

        panelApis[2].expand();
        expect(onLayoutChange).toHaveBeenLastCalledWith([10, 5, 20, 65]);

        // Restoring the previous size (60%) would require collapsing another panel; 50% is the most that fits
        panelApis[1].expand();
        expect(panelApis[2].isCollapsed()).toBe(false);
        expect(panelApis[3].isCollapsed()).toBe(false);
        expect(onLayoutChange).toHaveBeenLastCalledWith([10, 50, 20, 20]);
      });

      test("takes space from the nearest panel that can give it, rather than collapsing a panel at its min size", () => {
        const { panelApis } = init([
          { collapsedSize: 5, collapsible: true, defaultSize: 20, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 40, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 20, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 20, minSize: 20 }
        ]);

        panelApis[1].collapse();
        expect(onLayoutChange).toHaveBeenLastCalledWith([20, 5, 55, 20]);

        panelApis[3].resize("55%");
        expect(onLayoutChange).toHaveBeenLastCalledWith([20, 5, 20, 55]);

        // The next panel is at its min size, so space comes from the one after it
        panelApis[1].expand();
        expect(panelApis[2].isCollapsed()).toBe(false);
        expect(onLayoutChange).toHaveBeenLastCalledWith([20, 40, 20, 20]);
      });

      test("takes space from panels before it if the panels after it are collapsed", () => {
        const { panelApis } = init([
          { defaultSize: 45 },
          { defaultSize: 45 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 },
          { collapsedSize: 5, collapsible: true, defaultSize: 5, minSize: 20 }
        ]);

        panelApis[2].expand();
        expect(panelApis[2].isCollapsed()).toBe(false);
        expect(panelApis[3].isCollapsed()).toBe(true);
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([45, 30, 20, 5]);
      });
    });

    describe("getSize", () => {
      test("returns the current panel size", () => {
        const { panelApis } = init([{ defaultSize: 25 }, { defaultSize: 75 }]);

        expect(panelApis[0].getSize()).toMatchInlineSnapshot(`
          {
            "asPercentage": 25,
            "inPixels": 250,
          }
        `);
        expect(panelApis[1].getSize()).toMatchInlineSnapshot(`
          {
            "asPercentage": 75,
            "inPixels": 750,
          }
        `);
      });
    });

    describe("isCollapsed", () => {
      test("returns true if collapsible and collapsed", () => {
        const { panelApis } = init([
          { collapsible: true, collapsedSize: 10, defaultSize: 10 },
          {}
        ]);

        expect(panelApis[0].isCollapsed()).toBe(true);
      });

      test("returns false if collapsible and expanded", () => {
        const { panelApis } = init([
          { collapsible: true, collapsedSize: 10, defaultSize: 25 },
          {}
        ]);

        expect(panelApis[0].isCollapsed()).toBe(false);
      });

      test("returns false if not collapsible", () => {
        const { panelApis } = init([{ defaultSize: 0 }, {}]);

        expect(panelApis[0].isCollapsed()).toBe(false);
      });
    });

    describe("resize", () => {
      describe("units", () => {
        test("accepts percentage units", () => {
          const { panelApis } = init([{}, {}]);
          panelApis[0].resize("35%");

          expect(onLayoutChange).toHaveBeenCalledTimes(1);
          expect(onLayoutChange).toHaveBeenCalledWith([35, 65]);
        });

        test("accepts pixel units", () => {
          // Computed group size is 1,000
          const { panelApis } = init([{}, {}]);
          panelApis[0].resize(400);

          expect(onLayoutChange).toHaveBeenCalledTimes(1);
          expect(onLayoutChange).toHaveBeenCalledWith([40, 60]);
        });

        test("accepts rem units", () => {
          setDefaultElementStyle({
            fontSize: 16,
            writingMode: ""
          } as unknown as CSSStyleDeclaration);
          mockGetComputedStyle();

          const { panelApis } = init([{}, {}]);
          panelApis[0].resize("10rem");

          expect(onLayoutChange).toHaveBeenCalledTimes(1);
          expect(onLayoutChange).toHaveBeenCalledWith([16, 84]);
        });

        test("accepts viewport units", () => {
          window.innerHeight = 2000;
          window.innerWidth = 2000;

          const { panelApis } = init([{}, {}]);
          panelApis[0].resize("15vw");

          expect(onLayoutChange).toHaveBeenCalledTimes(1);
          expect(onLayoutChange).toHaveBeenCalledWith([30, 70]);
        });
      });

      test("ignores a no-op size update", () => {
        const { panelApis } = init([{ defaultSize: 10 }, {}]);
        panelApis[0].resize("10%");

        expect(onLayoutChange).not.toHaveBeenCalled();
      });

      test("ignores an invalid size update", () => {
        const { panelApis } = init([{ defaultSize: 10, minSize: 10 }, {}]);
        panelApis[0].resize("0%");

        expect(onLayoutChange).not.toHaveBeenCalled();
      });

      test("validates and updates the panel size", () => {
        const { panelApis } = init([{ defaultSize: 25, minSize: 10 }, {}]);
        panelApis[0].resize("0%");

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([10, 90]);
      });

      test("takes space from panels before it if the panels after it can't shrink", () => {
        const { panelApis } = init([
          { defaultSize: 40 },
          { defaultSize: 40 },
          { defaultSize: 10 },
          { defaultSize: 10, minSize: 10 }
        ]);

        panelApis[2].resize("30%");
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([40, 20, 30, 10]);
      });

      test("takes the remaining space from panels before it if the panels after it can only partially shrink", () => {
        const { panelApis } = init([
          { defaultSize: 40 },
          { defaultSize: 40 },
          { defaultSize: 10 },
          { defaultSize: 10, minSize: 5 }
        ]);

        panelApis[2].resize("30%");
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([40, 25, 30, 5]);
      });

      test("gives space to panels before it if the panels after it can't grow", () => {
        const { panelApis } = init([
          { defaultSize: 40 },
          { defaultSize: 40 },
          { defaultSize: 10 },
          { defaultSize: 10, maxSize: 10 }
        ]);

        panelApis[2].resize("5%");
        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([40, 45, 5, 10]);
      });

      test("allows disabled panel to be resized", () => {
        const { panelApis } = init([
          { defaultSize: 25, disabled: true, minSize: 10 },
          {}
        ]);

        panelApis[0].resize("0%");

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenCalledWith([10, 90]);
      });

      describe("edge cases", () => {
        test("does not throw when resizing the only panel in the group", () => {
          const { panelApis } = init([{ defaultSize: 100 }]);

          expect(() => panelApis[0].resize("50%")).not.toThrow();
          expect(onLayoutChange).not.toHaveBeenCalled();
        });

        test("last panel keeps the remainder when all preceding panels are collapsed and it is resized smaller", () => {
          const { panelApis } = init([
            { collapsible: true, defaultSize: 0, minSize: 20 },
            { collapsible: true, defaultSize: 0, minSize: 20 },
            { defaultSize: 100 }
          ]);

          panelApis[2].resize("50%");

          // The last panel should remain at 100% (the remainder) rather than
          // cascading the freed space to the first panel.
          expect(onLayoutChange).not.toHaveBeenCalled();
        });

        test("last panel can still be resized normally when preceding panels are not all collapsed", () => {
          const { panelApis } = init([
            { defaultSize: 30 },
            { defaultSize: 30 },
            { defaultSize: 40 }
          ]);

          panelApis[2].resize("20%");

          expect(onLayoutChange).toHaveBeenCalledTimes(1);
          expect(onLayoutChange).toHaveBeenCalledWith([30, 50, 20]);
        });
      });
    });

    describe("group resized before its ResizeObserver ran (#770)", () => {
      function initWithStaleSize() {
        const group = mockGroup(new DOMRect(0, 0, 1000, 50), {
          id: "group",
          orientation: "horizontal"
        });
        group.addPanel(new DOMRect(0, 0, 500, 50), "left", {
          collapsedSize: "50px",
          collapsible: true,
          minSize: "200px"
        });
        group.addPanel(new DOMRect(500, 0, 500, 50), "right");

        unmountGroup = mountAxis(group);
        removeChangeListener = subscribeToMountedAxis("group", ({ next }) => {
          onLayoutChange(Object.values(next.layout));
        });

        // Grow the group without notifying its ResizeObserver
        disableResizeObserverForCurrentTest();
        const [left, right] = group.items;
        setElementBounds(left.element, new DOMRect(0, 0, 1000, 50));
        setElementBounds(right.element, new DOMRect(1000, 0, 1000, 50));

        return {
          flushResizeObserver: () => {
            enableResizeObserverForCurrentTest();
            setElementBounds(group.element, new DOMRect(0, 0, 2000, 50));
          },
          panelApi: getImperativeItemMethods({
            axisId: "group",
            itemId: "group-left"
          })
        };
      }

      test("resize validates against the current group size", () => {
        const { flushResizeObserver, panelApi } = initWithStaleSize();

        // 200px is 10% of 2000px, which would be below the 200px minimum at 1000px (20%)
        panelApi.resize("200px");
        flushResizeObserver();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenLastCalledWith([10, 90]);
      });

      test("collapse uses the collapsed size for the current group size", () => {
        const { flushResizeObserver, panelApi } = initWithStaleSize();

        panelApi.collapse();
        flushResizeObserver();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenLastCalledWith([2.5, 97.5]);
      });

      test("expand uses the collapsed size for the current group size", () => {
        const { flushResizeObserver, panelApi } = initWithStaleSize();

        panelApi.collapse();
        onLayoutChange.mockClear();

        panelApi.expand();
        flushResizeObserver();

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenLastCalledWith([50, 50]);
      });

      test("resize starts from the layout for the current group size", () => {
        const group = mockGroup(new DOMRect(0, 0, 1000, 50), {
          id: "group",
          orientation: "horizontal"
        });
        group.addPanel(new DOMRect(0, 0, 300, 50), "left", {
          defaultSize: "300px",
          groupResizeBehavior: "preserve-pixel-size"
        });
        group.addPanel(new DOMRect(300, 0, 400, 50), "center", {
          defaultSize: "400px"
        });
        group.addPanel(new DOMRect(700, 0, 300, 50), "right", {
          defaultSize: "300px"
        });

        unmountGroup = mountAxis(group);
        removeChangeListener = subscribeToMountedAxis("group", ({ next }) => {
          onLayoutChange(Object.values(next.layout));
        });

        // Grow the group without notifying its ResizeObserver
        disableResizeObserverForCurrentTest();
        const [left, center, right] = group.items;
        setElementBounds(left.element, new DOMRect(0, 0, 300, 50));
        setElementBounds(center.element, new DOMRect(300, 0, 970, 50));
        setElementBounds(right.element, new DOMRect(1270, 0, 730, 50));

        // The left panel should keep its pixel size (300px of 2000px)
        getImperativeItemMethods({
          axisId: "group",
          itemId: "group-center"
        }).resize("1000px");

        enableResizeObserverForCurrentTest();
        setElementBounds(group.element, new DOMRect(0, 0, 2000, 50));

        expect(onLayoutChange).toHaveBeenCalledTimes(1);
        expect(onLayoutChange).toHaveBeenLastCalledWith([15, 50, 35]);
      });
    });

    describe("constrained resize (#875)", () => {
      test("does not overwrite the requested layout when the resize has no effect", () => {
        const group = mockGroup(new DOMRect(0, 0, 1000, 50), {
          id: "group",
          orientation: "horizontal"
        });
        group.addPanel(new DOMRect(0, 0, 500, 50), "left", {
          defaultSize: "50%",
          maxSize: "500px"
        });
        group.addPanel(new DOMRect(500, 0, 500, 50), "right");

        unmountGroup = mountAxis(group);
        removeChangeListener = subscribeToMountedAxis("group", ({ next }) => {
          onLayoutChange(Object.values(next.layout));
        });

        // Grow the group without notifying its ResizeObserver.
        // The left panel's 500px max size now clamps it to 25%.
        disableResizeObserverForCurrentTest();
        const [left, right] = group.items;
        setElementBounds(left.element, new DOMRect(0, 0, 500, 50));
        setElementBounds(right.element, new DOMRect(500, 0, 1500, 50));

        // Requesting 50% is constrained to the same 25% layout, so it has no effect;
        // the original 50/50 requested layout should still be restored once the group shrinks.
        getImperativeItemMethods({
          axisId: "group",
          itemId: "group-left"
        }).resize("50%");

        enableResizeObserverForCurrentTest();
        setElementBounds(left.element, new DOMRect(0, 0, 500, 50));
        setElementBounds(right.element, new DOMRect(500, 0, 500, 50));
        setElementBounds(group.element, new DOMRect(0, 0, 1000, 50));

        expect(onLayoutChange).toHaveBeenLastCalledWith([50, 50]);
      });
    });
  });
});
