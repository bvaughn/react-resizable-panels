// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { createRef, Profiler } from "react";
import { describe, expect, test, vi } from "vitest";
import { calculateItemConstraints } from "../../global/dom/calculateItemConstraints";
import { getRegisteredAxis } from "../../global/mutable-state/axes";
import { moveSeparator } from "../../global/test/moveSeparator";
import { assert } from "../../shared/utils/assert";
import {
  setDefaultElementBounds,
  setElementBoundsFunction,
  setOffsetSizeTransform
} from "../../shared/utils/test/mockBoundingClientRect";
import { Group } from "./Group";
import type { GroupImperativeHandle } from "../types";
import { Separator } from "./Separator";
import { Panel } from "./Panel";

describe("Panel", () => {
  test.each(["5%", "5", "10px", 10])(
    "collapsedThreshold %s is converted and updated",
    (collapsedThreshold) => {
      setDefaultElementBounds(new DOMRect(0, 0, 100, 100));

      const { rerender } = render(
        <Group id="group">
          <Panel collapsedThreshold={collapsedThreshold} collapsible id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(
        calculateItemConstraints(getRegisteredAxis("group", true)).find(
          ({ itemId: panelId }) => panelId === "a"
        )?.collapsedThreshold
      ).toBe(5);
      expect(document.getElementById("a")).not.toHaveAttribute(
        "collapsedThreshold"
      );

      rerender(
        <Group id="group">
          <Panel collapsedThreshold="3%" collapsible id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(
        calculateItemConstraints(getRegisteredAxis("group", true)).find(
          ({ itemId: panelId }) => panelId === "a"
        )?.collapsedThreshold
      ).toBe(3);
    }
  );

  test.each([
    ["25", "25%"],
    ["25%", "25%"],
    ["100px", "100px"],
    [100, "100px"],
    ["15rem", "15rem"],
    ["20PX", "20px"],
    ["25 ", "25%"],
    ["33.3", "33.3%"]
  ])(
    "defaultSize %s sizes the panel before mount (e.g. when server rendering)",
    async (defaultSize, expectedFlexBasis) => {
      const { renderToString } = await import("react-dom/server");

      const container = document.createElement("div");
      container.innerHTML = renderToString(
        <Group>
          <Panel id="left" />
          <Panel defaultSize={defaultSize} id="right" />
        </Group>
      );

      const right = container.querySelector("#right") as HTMLDivElement;
      expect(right.style.flexBasis).toBe(expectedFlexBasis);
    }
  );

  describe("onResize prop", () => {
    test("should only register an onResize callback (and be observed) if the prop is provided", () => {
      const { rerender } = render(
        <Group id="group">
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(
        getRegisteredAxis("group", true).items.map((item) => item.onResize)
      ).toEqual([undefined, undefined]);

      const onResize = vi.fn();

      rerender(
        <Group id="group">
          <Panel id="a" onResize={onResize} />
          <Panel id="b" />
        </Group>
      );

      const items = getRegisteredAxis("group", true).items;
      expect(items.find((item) => item.id === "a")?.onResize).toBeTypeOf(
        "function"
      );
      expect(items.find((item) => item.id === "b")?.onResize).toBeUndefined();
    });

    test("should report an exact percentage (and rounded pixels) for fractional sizes", () => {
      setOffsetSizeTransform(Math.round);
      setElementBoundsFunction((element) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 1000, 50);
          }
          case "a": {
            return new DOMRect(0, 0, 400.4, 50);
          }
          case "b": {
            return new DOMRect(400.4, 0, 599.6, 50);
          }
        }
      });

      const onResize = vi.fn();

      render(
        <Group id="group">
          <Panel id="a" onResize={onResize} />
          <Panel id="b" />
        </Group>
      );

      expect(onResize).toHaveBeenCalledWith(
        { asPercentage: 40.04, inPixels: 400 },
        "a",
        undefined
      );
    });
  });

  describe("disabled prop", () => {
    test("changes to disabled prop should not cause the Panel to remount", () => {
      const { rerender } = render(
        <Group id="group">
          <Panel disabled id="a" />
          <Panel id="b" />
        </Group>
      );

      const { items: panelsMounted } = getRegisteredAxis("group", true);

      rerender(
        <Group id="group">
          <Panel id="a" />
          <Panel disabled id="b" />
        </Group>
      );

      const { items: panelsUpdated } = getRegisteredAxis("group", true);

      expect(panelsMounted).toBe(panelsUpdated);
    });

    test("changes to this prop should update Panel behavior", async () => {
      setElementBoundsFunction((element) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 110, 50);
          }
          case "left": {
            return new DOMRect(0, 0, 50, 50);
          }
          case "separator": {
            return new DOMRect(50, 0, 10, 50);
          }
          case "right": {
            return new DOMRect(60, 0, 50, 50);
          }
        }
      });

      const onLayoutChange = vi.fn();
      const onLayoutChanged = vi.fn();

      const { rerender } = render(
        <Group
          id="group"
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );

      onLayoutChange.mockReset();
      onLayoutChanged.mockReset();

      rerender(
        <Group
          id="group"
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel disabled id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );

      // Resize attempts should be ignored because the Panel is disabled
      await moveSeparator(25);
      expect(onLayoutChange).not.toHaveBeenCalled();
      expect(onLayoutChanged).not.toHaveBeenCalled();
      onLayoutChange.mockReset();
      onLayoutChanged.mockReset();

      rerender(
        <Group
          id="group"
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );

      // Resize attempts should work now that the Panel has been re-enabled
      await moveSeparator(25);
      expect(onLayoutChange).toHaveBeenCalled();
      expect(onLayoutChanged).toHaveBeenCalled();
    });
  });

  test("should throw if rendered outside of a Group", () => {
    expect(() => render(<Panel />)).toThrow(
      "Group Context not found; did you render a Panel or Separator outside of a Group?"
    );
  });

  describe("memoization", () => {
    test("Panels contents should not re-render on Group layout change", () => {
      const onGroupRender = vi.fn();
      const onPanelRender = vi.fn();
      const onPanelChildrenRender = vi.fn();

      const groupRef = createRef<GroupImperativeHandle>();

      function Child() {
        return <div />;
      }

      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      render(
        <Profiler id="group" onRender={onGroupRender}>
          <Group groupRef={groupRef}>
            <Profiler id="panel" onRender={onPanelRender}>
              <Panel id="left" />
            </Profiler>
            <Panel id="right">
              <Profiler id="panel-children" onRender={onPanelChildrenRender}>
                <Child />
              </Profiler>
            </Panel>
          </Group>
        </Profiler>
      );

      expect(onGroupRender).toBeCalled();
      expect(onPanelRender).toBeCalled();
      expect(onPanelChildrenRender).toBeCalled();

      onGroupRender.mockReset();
      onPanelRender.mockReset();
      onPanelChildrenRender.mockReset();

      const api = groupRef.current;
      assert(api);

      act(() => {
        api.setLayout({
          left: 25,
          right: 75
        });
      });

      expect(onGroupRender).toBeCalledTimes(1);
      expect(onPanelRender).toBeCalled();
      expect(onPanelChildrenRender).not.toBeCalled();
    });
  });

  describe("HTML attributes", () => {
    test("should expose id as testid", () => {
      const { container } = render(
        <Group>
          <Panel id="panel" />
        </Group>
      );

      const panel = container.querySelector("[data-panel]") as HTMLElement;

      expect(panel.getAttribute("data-testid")).toBe("panel");
    });

    test("should pass through ...rest attributes", () => {
      const { container } = render(
        <Group>
          <Panel data-foo="abc" data-bar="123" />
        </Group>
      );

      const panel = container.querySelector("[data-panel]") as HTMLElement;

      expect(panel.getAttribute("data-foo")).toBe("abc");
      expect(panel.getAttribute("data-bar")).toBe("123");
    });

    test("problematic styles should be suppressed", () => {
      const { container } = render(
        <Group>
          <Panel
            style={{
              minHeight: 100,
              maxHeight: 100,
              height: 100,

              minWidth: 100,
              maxWidth: 100,
              width: 100,

              border: "100px solid black",
              borderWidth: 100,
              padding: 100,
              margin: 100
            }}
          />
        </Group>
      );

      const panel = container.querySelector("[data-panel]") as HTMLElement;

      expect(panel.style.minHeight).toBe("0");
      expect(panel.style.maxHeight).toBe("100%");
      expect(panel.style.height).toBe("auto");

      expect(panel.style.minWidth).toBe("0");
      expect(panel.style.maxWidth).toBe("100%");
      expect(panel.style.width).toBe("auto");

      expect(panel.style.border).toBe("0px");
      expect(panel.style.borderWidth).toBe("0px");
      expect(panel.style.padding).toBe("0px");
      expect(panel.style.margin).toBe("0px");
    });

    describe("ARIA attributes", () => {
      test("should pass through explicit id prop", () => {
        const { container } = render(
          <Group>
            <Panel id="panel" />
          </Group>
        );

        const panel = container.querySelector("[data-panel]") as HTMLElement;

        expect(panel.getAttribute("data-testid")).toBe("panel");
        expect(panel.getAttribute("id")).toBe("panel");
      });

      test("should assign an id prop to support the ARIA separator", () => {
        const { container } = render(
          <Group>
            <Panel />
          </Group>
        );

        const panel = container.querySelector("[data-panel]") as HTMLElement;

        expect(panel.hasAttribute("data-testid")).toBe(false);
        expect(panel.hasAttribute("id")).toBe(true);
      });

      test("should prefer an explicit testid over the id", () => {
        const { container, rerender } = render(
          <Group>
            <Panel data-testid="testid" id="panel" />
          </Group>
        );

        const panel = container.querySelector("[data-panel]") as HTMLElement;

        expect(panel.getAttribute("data-testid")).toBe("testid");
        expect(panel.getAttribute("id")).toBe("panel");

        rerender(
          <Group>
            <Panel data-testid="testid" />
          </Group>
        );

        expect(panel.getAttribute("data-testid")).toBe("testid");
      });
    });
  });
});
