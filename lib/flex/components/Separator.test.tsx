// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import type { GroupImperativeHandle } from "../types";
import { describe, expect, test, vi } from "vitest";
import { subscribeToMountedAxis } from "../../global/mutable-state/axes";
import { moveSeparator } from "../../global/test/moveSeparator";
import { setElementBoundsFunction } from "../../shared/utils/test/mockBoundingClientRect";
import { Group } from "./Group";
import { Panel } from "./Panel";
import { Separator } from "./Separator";

describe("Separator", () => {
  describe("F6 navigation", () => {
    const ui = (middleDisabled: boolean) => (
      <>
        <Group>
          <Panel />
          <Separator id="first" />
          <Panel />
          <Separator id="middle" disabled={middleDisabled} />
          <Panel />
          <Separator id="last" />
          <Panel />
        </Group>
        <Group>
          <Panel />
          <Separator id="other-group" />
          <Panel />
        </Group>
      </>
    );

    test.each([false, true])(
      "skips disabled separators and wraps (reverse: %s)",
      (shiftKey) => {
        render(ui(true));
        const first = screen.getByTestId("first");
        const last = screen.getByTestId("last");
        const start = shiftKey ? last : first;
        const next = shiftKey ? first : last;
        act(() => start.focus());
        fireEvent.keyDown(start, { key: "F6", shiftKey });
        expect(next).toHaveFocus();
        fireEvent.keyDown(next, { key: "F6", shiftKey });
        expect(start).toHaveFocus();
      }
    );

    test("keeps focus on the sole enabled separator", () => {
      render(
        <Group>
          <Panel />
          <Separator id="enabled" />
          <Panel />
          <Separator disabled />
          <Panel />
        </Group>
      );
      const enabled = screen.getByTestId("enabled");
      act(() => enabled.focus());
      fireEvent.keyDown(enabled, { key: "F6" });
      expect(enabled).toHaveFocus();
      fireEvent.keyDown(enabled, { key: "F6", shiftKey: true });
      expect(enabled).toHaveFocus();
    });

    test("follows changes to the disabled prop", () => {
      const { rerender } = render(ui(false));
      const first = screen.getByTestId("first");
      act(() => first.focus());
      fireEvent.keyDown(first, { key: "F6" });
      expect(screen.getByTestId("middle")).toHaveFocus();
      rerender(ui(true));
      const middle = screen.getByTestId("middle");
      expect(middle).toHaveFocus();
      const event = new KeyboardEvent("keydown", {
        key: "F6",
        shiftKey: true,
        bubbles: true,
        cancelable: true
      });
      fireEvent(middle, event);
      expect(event.defaultPrevented).toBe(false);
      expect(middle).toHaveFocus();
      act(() => first.focus());
      fireEvent.keyDown(first, { key: "F6" });
      expect(screen.getByTestId("last")).toHaveFocus();
    });
  });

  describe.each(["horizontal", "vertical"] as const)(
    "zero-sized %s group",
    (orientation) => {
      test.each([false, true])(
        "supports prepending a panel (disabled: %s)",
        (disabled) => {
          setElementBoundsFunction(() => new DOMRect(0, 0, 0, 0));

          const ui = (showRail: boolean) => (
            <Group orientation={orientation}>
              {showRail && <Panel id="rail" disabled={disabled} />}
              {showRail && <Separator id="separator" />}
              <Panel id="main" />
            </Group>
          );

          const { rerender } = render(ui(false));
          rerender(ui(true));

          expect(screen.getByRole("separator")).toHaveAttribute(
            "aria-controls",
            "rail"
          );
          expect(screen.getByRole("separator")).toHaveAttribute(
            "aria-valuenow",
            "50"
          );
        }
      );

      test.each([false, true])(
        "supports remounting a middle panel (disabled: %s)",
        (disabled) => {
          setElementBoundsFunction(() => new DOMRect(0, 0, 0, 0));

          const ui = (showMiddle: boolean) => (
            <Group orientation={orientation}>
              <Panel id="a" />
              <Separator id="first" />
              {showMiddle && <Panel id="b" disabled={disabled} />}
              {showMiddle && <Separator id="second" />}
              <Panel id="c" disabled={disabled} />
            </Group>
          );

          const { rerender } = render(ui(true));
          rerender(ui(false));
          rerender(ui(true));

          expect(screen.getByTestId("first")).toHaveAttribute(
            "aria-controls",
            "a"
          );
          expect(screen.getByTestId("second")).toHaveAttribute(
            "aria-controls",
            "b"
          );
        }
      );
    }
  );

  describe("panels that swap places on screen", () => {
    // Left to right: [left][right]; right to left (e.g. within dir="rtl"): [right][left]
    const setBounds = (direction: "hidden" | "ltr" | "rtl") =>
      setElementBoundsFunction((element) => {
        if (direction === "hidden") {
          return new DOMRect(0, 0, 0, 0);
        }

        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 100, 50);
          }
          case "left": {
            return new DOMRect(direction === "ltr" ? 0 : 50, 0, 50, 50);
          }
          case "separator": {
            return new DOMRect(50, 0, 0, 50);
          }
          case "right": {
            return new DOMRect(direction === "ltr" ? 50 : 0, 0, 50, 50);
          }
        }
      });

    const groupRef = createRef<GroupImperativeHandle>();
    const ui = (
      <Group groupRef={groupRef} id="group">
        <Panel collapsible id="left" />
        <Separator id="separator" />
        <Panel collapsible id="right" />
      </Group>
    );

    test.each(["ltr", "rtl"] as const)(
      "arrow keys move the separator in the direction of the arrow when mounted %s",
      async (direction) => {
        setBounds(direction);
        render(ui);
        act(() => screen.getByRole("separator").focus());

        await userEvent.keyboard("{ArrowLeft}");
        expect(groupRef.current!.getLayout()).toEqual(
          direction === "ltr"
            ? { left: 45, right: 55 }
            : { left: 55, right: 45 }
        );
      }
    );

    test("arrow keys move the separator in the direction of the arrow after a change to right to left", async () => {
      setBounds("ltr");
      render(ui);
      setBounds("rtl");
      act(() => screen.getByRole("separator").focus());

      await userEvent.keyboard("{ArrowLeft}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 55, right: 45 });

      await userEvent.keyboard("{ArrowRight}{ArrowRight}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 45, right: 55 });
    });

    test("a resized layout survives a change to right to left", () => {
      const onLayoutChanged = vi.fn();
      setBounds("ltr");
      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel collapsible id="left" />
          <Separator id="separator" />
          <Panel collapsible id="right" />
        </Group>
      );
      act(() => groupRef.current!.setLayout({ left: 30, right: 70 }));
      onLayoutChanged.mockClear();

      setBounds("rtl");
      act(() => screen.getByRole("separator").focus());

      expect(groupRef.current!.getLayout()).toEqual({ left: 30, right: 70 });
      expect(onLayoutChanged).not.toHaveBeenCalled();
    });

    test("a preserve-pixel-size panel keeps its pixel size when the Group is resized and changes to right to left", () => {
      const setSizedBounds = (groupSize: number, rtl: boolean) =>
        setElementBoundsFunction((element) => {
          const half = groupSize / 2;
          switch (element.id) {
            case "group": {
              return new DOMRect(0, 0, groupSize, 50);
            }
            case "left": {
              return new DOMRect(rtl ? half : 0, 0, half, 50);
            }
            case "separator": {
              return new DOMRect(half, 0, 0, 50);
            }
            case "right": {
              return new DOMRect(rtl ? 0 : half, 0, half, 50);
            }
          }
        });

      setSizedBounds(100, false);
      render(
        <Group groupRef={groupRef} id="group">
          <Panel groupResizeBehavior="preserve-pixel-size" id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );
      act(() => groupRef.current!.setLayout({ left: 30, right: 70 }));

      setSizedBounds(200, true);
      act(() => screen.getByRole("separator").focus());

      // The left panel keeps its 30px
      expect(groupRef.current!.getLayout()).toEqual({ left: 15, right: 85 });
    });

    test("a drag that focuses the separator after a change to right to left is not cancelled", async () => {
      const setWideBounds = (rtl: boolean) =>
        setElementBoundsFunction((element) => {
          switch (element.id) {
            case "group": {
              return new DOMRect(0, 0, 110, 50);
            }
            case "left": {
              return new DOMRect(rtl ? 60 : 0, 0, 50, 50);
            }
            case "separator": {
              return new DOMRect(50, 0, 10, 50);
            }
            case "right": {
              return new DOMRect(rtl ? 0 : 60, 0, 50, 50);
            }
          }
        });

      setWideBounds(false);
      render(ui);
      setWideBounds(true);

      await moveSeparator(25);

      // The left panel is on the right, so moving the separator right shrinks it
      expect(groupRef.current!.getLayout().left).toBeLessThan(50);
    });

    test("the primary panel is the same as if mounted right to left when mounted hidden and then shown right to left", async () => {
      setBounds("hidden");
      render(ui);
      act(() => {
        setBounds("rtl");
      });

      const separator = screen.getByRole("separator");
      expect(separator.getAttribute("aria-controls")).toBe("right");

      act(() => separator.focus());

      await userEvent.keyboard("{ArrowLeft}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 55, right: 45 });
      expect(separator.getAttribute("aria-valuenow")).toBe("45");

      // Enter collapses the primary panel
      await userEvent.keyboard("{Enter}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 100, right: 0 });
    });
  });

  // https://github.com/bvaughn/react-resizable-panels/issues/877
  describe("keyboard resizing without a panel on each side", () => {
    test.each(["first", "last"] as const)(
      "ignores resize keys for a separator that is the %s child of its group",
      async (position) => {
        setElementBoundsFunction((element) => {
          switch (element.id) {
            case "a": {
              return new DOMRect(0, 0, 50, 50);
            }
            case "b": {
              return new DOMRect(50, 0, 50, 50);
            }
            case "separator": {
              return new DOMRect(position === "first" ? 0 : 100, 0, 0, 50);
            }
            default: {
              return new DOMRect(0, 0, 100, 50);
            }
          }
        });

        const groupRef = createRef<GroupImperativeHandle>();
        render(
          <Group groupRef={groupRef}>
            {position === "first" && <Separator id="separator" />}
            <Panel collapsible id="a" />
            <Panel collapsible id="b" />
            {position === "last" && <Separator id="separator" />}
          </Group>
        );
        act(() => screen.getByRole("separator").focus());

        await userEvent.keyboard("{ArrowLeft}{ArrowRight}{Home}{End}{Enter}");
        expect(groupRef.current!.getLayout()).toEqual({ a: 50, b: 50 });
      }
    );

    test("ignores resize keys while the group has no size, then resizes once it does", async () => {
      setElementBoundsFunction(() => new DOMRect(0, 0, 0, 0));

      const groupRef = createRef<GroupImperativeHandle>();
      render(
        <Group groupRef={groupRef} orientation="vertical">
          <Panel collapsible id="top" />
          <Separator id="separator" />
          <Panel id="bottom" />
        </Group>
      );
      act(() => screen.getByRole("separator").focus());

      await userEvent.keyboard("{ArrowUp}{ArrowDown}{Home}{End}{Enter}");
      expect(groupRef.current!.getLayout()).toEqual({});

      act(() =>
        setElementBoundsFunction((element) => {
          switch (element.id) {
            case "top": {
              return new DOMRect(0, 0, 50, 50);
            }
            case "separator": {
              return new DOMRect(0, 50, 50, 0);
            }
            case "bottom": {
              return new DOMRect(0, 50, 50, 50);
            }
            default: {
              return new DOMRect(0, 0, 50, 100);
            }
          }
        })
      );
      expect(groupRef.current!.getLayout()).toEqual({ top: 50, bottom: 50 });

      await userEvent.keyboard("{ArrowDown}");
      expect(groupRef.current!.getLayout()).toEqual({ top: 55, bottom: 45 });

      await userEvent.keyboard("{Enter}");
      expect(groupRef.current!.getLayout()).toEqual({ top: 0, bottom: 100 });
    });
  });

  describe("disabled prop", () => {
    test("keyboard resizing follows changes to disabled state", async () => {
      setElementBoundsFunction(
        (element) =>
          new DOMRect(
            element.id === "left" ? 0 : 50,
            0,
            element.id === "separator" ? 0 : 50,
            50
          )
      );
      const groupRef = createRef<GroupImperativeHandle>();
      const ui = (disabled: boolean) => (
        <Group groupRef={groupRef}>
          <Panel id="left" />
          <Separator disabled={disabled} id="separator" />
          <Panel id="right" />
        </Group>
      );
      const { rerender } = render(ui(true));
      rerender(ui(false));
      act(() => screen.getByRole("separator").focus());

      await userEvent.keyboard("{ArrowRight}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 55, right: 45 });

      rerender(ui(true));
      expect(screen.getByRole("separator")).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}{Home}{End}{Enter}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 55, right: 45 });

      rerender(ui(false));
      await userEvent.keyboard("{ArrowLeft}");
      expect(groupRef.current!.getLayout()).toEqual({ left: 50, right: 50 });
    });

    test("changes to disabled prop should not cause the Separator to remount", () => {
      const onChange = vi.fn();
      const removeListener = subscribeToMountedAxis("group", onChange);

      const { rerender } = render(
        <Group id="group">
          <Panel />
          <Separator disabled id="left" />
          <Panel />
          <Separator id="right" />
          <Panel />
        </Group>
      );
      expect(onChange).toHaveBeenCalled();

      onChange.mockReset();

      rerender(
        <Group id="group">
          <Panel />
          <Separator id="left" />
          <Panel />
          <Separator disabled id="right" />
          <Panel />
        </Group>
      );
      expect(onChange).not.toHaveBeenCalled();

      removeListener();
    });

    test("changes to this prop should update Separator behavior", async () => {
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
          <Panel id="left" />
          <Separator disabled id="separator" />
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

  describe("HTML attributes", () => {
    test("should expose id and data-testid", () => {
      render(
        <Group>
          <Panel />
          <Separator id="separator" />
          <Panel />
        </Group>
      );

      expect(screen.getByRole("separator")).toHaveAttribute(
        "data-testid",
        "separator"
      );
      expect(screen.getByRole("separator")).toHaveAttribute("id", "separator");
    });

    test("should not expose a generated id as testid", () => {
      render(
        <Group>
          <Panel />
          <Separator />
          <Panel />
        </Group>
      );

      expect(screen.getByRole("separator")).not.toHaveAttribute("data-testid");
      expect(screen.getByRole("separator")).toHaveAttribute("id");
    });

    test("should prefer an explicit testid over the id", () => {
      const { rerender } = render(
        <Group>
          <Panel />
          <Separator data-testid="testid" id="separator" />
          <Panel />
        </Group>
      );

      expect(screen.getByRole("separator")).toHaveAttribute(
        "data-testid",
        "testid"
      );
      expect(screen.getByRole("separator")).toHaveAttribute("id", "separator");

      rerender(
        <Group>
          <Panel />
          <Separator data-testid="testid" />
          <Panel />
        </Group>
      );

      expect(screen.getByRole("separator")).toHaveAttribute(
        "data-testid",
        "testid"
      );
    });

    test("should not let ...rest attributes override managed attributes", () => {
      render(
        <Group>
          <Panel id="left" />
          <Separator
            aria-controls="foo"
            aria-orientation="horizontal"
            aria-valuenow={1}
            data-separator="foo"
          />
          <Panel />
        </Group>
      );

      const separator = screen.getByRole("separator");
      expect(separator).toHaveAttribute("aria-controls", "left");
      expect(separator).toHaveAttribute("aria-orientation", "vertical");
      expect(separator).toHaveAttribute("aria-valuenow", "50");
      expect(separator).toHaveAttribute("data-separator", "inactive");
    });

    test("should call onFocus and onBlur", async () => {
      const onBlur = vi.fn();
      const onFocus = vi.fn();

      render(
        <Group>
          <Panel />
          <Separator onBlur={onBlur} onFocus={onFocus} />
          <Panel />
        </Group>
      );

      const separator = screen.getByRole("separator");

      await userEvent.tab();
      expect(separator).toHaveFocus();
      expect(separator).toHaveAttribute("data-separator", "focus");
      expect(onFocus).toHaveBeenCalledTimes(1);
      expect(onBlur).not.toHaveBeenCalled();

      await userEvent.tab();
      expect(separator).not.toHaveFocus();
      expect(separator).toHaveAttribute("data-separator", "inactive");
      expect(onFocus).toHaveBeenCalledTimes(1);
      expect(onBlur).toHaveBeenCalledTimes(1);
    });

    test("should pass through ...rest attributes", () => {
      render(
        <Group>
          <Panel />
          <Separator data-foo="abc" data-bar="123" />
          <Panel />
        </Group>
      );

      expect(screen.getByRole("separator")).toHaveAttribute("data-foo", "abc");
      expect(screen.getByRole("separator")).toHaveAttribute("data-bar", "123");
    });

    describe("ARIA attributes", () => {
      function printSeparators() {
        return screen
          .getAllByRole("separator")
          .map(
            (separator) => `${separator.id}
  controls: ${separator.getAttribute("aria-controls")}
  value: ${separator.getAttribute("aria-valuenow")}% (${separator.getAttribute("aria-valuemin")}% - ${separator.getAttribute("aria-valuemax")}%)
`
          )
          .join("\n");
      }

      test("should identify its primary panel if and only if it has an explicit id", () => {
        render(
          <Group>
            <Panel id="left-panel" />
            <Separator id="left-separator" />
            <Panel />
            <Separator id="right-separator" />
            <Panel />
          </Group>
        );

        expect(screen.getByTestId("left-separator")).toHaveAttribute(
          "aria-controls",
          "left-panel"
        );
        expect(screen.getByTestId("right-separator")).toHaveAttribute(
          "aria-controls"
        );
      });

      test("should compute values relative to the Group (not the Separator's own panel pair)", () => {
        render(
          <Group>
            <Panel id="left-panel" />
            <Separator id="left-separator" />
            <Panel id="middle-panel" />
            <Separator id="right-separator" />
            <Panel id="right-panel" />
          </Group>
        );

        expect(printSeparators()).toMatchInlineSnapshot(`
          "left-separator
            controls: left-panel
            value: 33.334% (0% - 100%)

          right-separator
            controls: middle-panel
            value: 33.333% (0% - 66.666%)
          "
        `);
      });

      test("should blah", () => {
        render(
          <Group>
            <Panel id="left-panel" />
            <Panel id="middle-panel" />
            <Separator id="only-separator" />
            <Panel id="right-panel" />
          </Group>
        );

        expect(printSeparators()).toMatchInlineSnapshot(`
          "only-separator
            controls: middle-panel
            value: 33.333% (0% - 66.666%)
          "
        `);
      });
    });
  });
});
