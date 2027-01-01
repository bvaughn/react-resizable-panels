// @vitest-environment jsdom

import { act, fireEvent, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createRef,
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  type PropsWithChildren,
  type RefObject
} from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  getMountedAxisState,
  subscribeToMountedAxis
} from "../../global/mutable-state/axes";
import { moveSeparator } from "../../global/test/moveSeparator";
import { assert } from "../../shared/utils/assert";
import { resetWarnOnceForTest } from "../../shared/utils/warnOnce";
import {
  setDefaultElementBounds,
  setElementBounds,
  setElementBoundsFunction,
  setOffsetSizeTransform
} from "../../shared/utils/test/mockBoundingClientRect";
import { Panel } from "./Panel";
import type {
  GroupImperativeHandle,
  Layout,
  PanelImperativeHandle
} from "../types";
import { Separator } from "./Separator";
import { Group } from "./Group";
import { useGroupRef } from "../hooks/useGroupRef";

describe("Group", () => {
  test("should run elementRef cleanup callbacks when the group unmounts", () => {
    setDefaultElementBounds(new DOMRect(0, 0, 100, 100));
    const groupCleanup = vi.fn();
    const panelCleanup = vi.fn();
    const separatorCleanup = vi.fn();
    const { unmount } = render(
      <Group elementRef={() => groupCleanup}>
        <Panel elementRef={() => panelCleanup} />
        <Separator elementRef={() => separatorCleanup} />
        <Panel />
      </Group>
    );

    expect(groupCleanup).not.toHaveBeenCalled();
    expect(panelCleanup).not.toHaveBeenCalled();
    expect(separatorCleanup).not.toHaveBeenCalled();

    unmount();

    expect(groupCleanup).toHaveBeenCalledTimes(1);
    expect(panelCleanup).toHaveBeenCalledTimes(1);
    expect(separatorCleanup).toHaveBeenCalledTimes(1);
  });

  test.each([undefined, false, true])(
    "mount notifications do not grow with the number of panels when disabled is %s",
    (disabled) => {
      setDefaultElementBounds(new DOMRect(0, 0, 100, 100));

      function countMountNotifications(panelCount: number) {
        const onChange = vi.fn();
        const removeListener = subscribeToMountedAxis("group", onChange);
        const { unmount } = render(
          <Group id="group">
            {Array.from({ length: panelCount }, (_, index) => (
              <Fragment key={index}>
                {index > 0 && <Separator />}
                <Panel disabled={disabled} id={`panel-${index}`} />
              </Fragment>
            ))}
          </Group>
        );
        const count = onChange.mock.calls.length;
        removeListener();
        unmount();
        return count;
      }

      const smallGroup = countMountNotifications(2);
      const largeGroup = countMountNotifications(100);
      expect(smallGroup).toBeGreaterThan(0);
      expect(largeGroup).toBe(smallGroup);
    }
  );

  test.each(["keyboard", "pointer", "imperative"])(
    "resizes panels with numeric IDs in physical order using %s",
    async (trigger) => {
      setElementBoundsFunction(
        (element) =>
          new DOMRect(
            element.id === "1" || element.id === "separator" ? 50 : 0,
            0,
            element.id === "separator" ? 0 : 50,
            50
          )
      );
      const groupRef = createRef<GroupImperativeHandle>();
      const panelRef = createRef<PanelImperativeHandle>();
      const { getByTestId } = render(
        <Group groupRef={groupRef}>
          <Panel id="2" panelRef={panelRef} />
          <Separator id="separator" />
          <Panel id="1" />
        </Group>
      );

      if (trigger === "keyboard") {
        act(() => getByTestId("separator").focus());
        await userEvent.keyboard("{ArrowRight}");
      } else if (trigger === "pointer") {
        await moveSeparator(5);
      } else {
        act(() => panelRef.current!.resize("55%"));
      }
      expect(groupRef.current!.getLayout()).toEqual({ "2": 55, "1": 45 });
    }
  );

  test.each([0, 30])(
    "revealing a hidden group validates its default layout with minSize %s",
    (minSize) => {
      const groupRef = createRef<GroupImperativeHandle>();
      render(
        <Group groupRef={groupRef} defaultLayout={{ a: 20, b: 80 }}>
          <Panel id="a" minSize={minSize} />
          <Panel id="b" />
        </Group>
      );
      expect(groupRef.current!.getLayout()).toEqual({});

      act(() => setDefaultElementBounds(new DOMRect(0, 0, 50, 50)));
      const a = Math.max(20, minSize);
      expect(groupRef.current!.getLayout()).toEqual({ a, b: 100 - a });
    }
  );

  // e.g. a group that re-registers while its panels are animating from nothing
  test("applies a deferred layout once its panels have a size, even if the group wasn't resized", () => {
    setElementBoundsFunction((element) =>
      element.hasAttribute("data-group")
        ? new DOMRect(0, 0, 100, 50)
        : new DOMRect(0, 0, 0, 0)
    );

    const groupRef = createRef<GroupImperativeHandle>();
    const { container } = render(
      <Group groupRef={groupRef} defaultLayout={{ a: 20, b: 80 }}>
        <Panel id="a" />
        <Panel id="b" />
      </Group>
    );
    expect(groupRef.current!.getLayout()).toEqual({});

    const [a, b] = container.querySelectorAll<HTMLElement>("[data-panel]");
    act(() => {
      setElementBounds(a, new DOMRect(0, 0, 20, 50));
      setElementBounds(b, new DOMRect(20, 0, 80, 50));
    });
    expect(groupRef.current!.getLayout()).toEqual({ a: 20, b: 80 });
  });

  test("ordinary pointer presses do not suppress layout commit callbacks", async () => {
    setDefaultElementBounds(new DOMRect(0, 0, 50, 50));
    const groupRef = createRef<GroupImperativeHandle>();
    const onLayoutChanged = vi.fn();
    const { getByRole } = render(
      <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
        <Panel id="a">
          <button>Resize</button>
        </Panel>
        <Panel id="b" />
      </Group>
    );
    onLayoutChanged.mockClear();
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: getByRole("button"),
      coords: { clientX: 10, clientY: 25 }
    });
    act(() => {
      groupRef.current!.setLayout({ a: 25, b: 75 });
    });
    await userEvent.pointer({ keys: "[/MouseLeft]" });

    expect(onLayoutChanged).toHaveBeenCalledExactlyOnceWith(
      { a: 25, b: 75 },
      expect.objectContaining({ isUserInteraction: false })
    );
  });

  test("updates resizeTargetMinimumSize without resetting the layout", async () => {
    setElementBoundsFunction(
      (element) =>
        new DOMRect(
          element.id === "a" ? 0 : 50,
          0,
          element.id === "separator" ? 0 : 50,
          50
        )
    );
    const groupRef = createRef<GroupImperativeHandle>();
    const ui = (size: number) => (
      <Group
        groupRef={groupRef}
        resizeTargetMinimumSize={{ fine: size, coarse: size }}
      >
        <Panel id="a" />
        <Separator id="separator" />
        <Panel id="b" />
      </Group>
    );
    const { rerender, getByTestId } = render(ui(10));
    act(() => {
      groupRef.current!.setLayout({ a: 40, b: 60 });
    });
    rerender(ui(40));
    expect(groupRef.current!.getLayout()).toEqual({ a: 40, b: 60 });

    await userEvent.pointer([
      {
        keys: "[MouseLeft>]",
        target: getByTestId("a"),
        coords: { clientX: 35, clientY: 25 }
      },
      { coords: { clientX: 40, clientY: 25 } },
      { keys: "[/MouseLeft]" }
    ]);
    expect(groupRef.current!.getLayout()).toEqual({ a: 45, b: 55 });
  });

  test("resizing another group does not suppress layout commit callbacks", async () => {
    setElementBoundsFunction(
      (element) =>
        new DOMRect(
          element.id === "left" ? 0 : 50,
          element.id === "a" || element.id === "b" ? 100 : 0,
          element.id === "separator" ? 0 : 50,
          50
        )
    );
    const groupRef = createRef<GroupImperativeHandle>();
    const onLayoutChanged = vi.fn();
    const { getByTestId } = render(
      <>
        <Group>
          <Panel id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      </>
    );
    onLayoutChanged.mockClear();
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: getByTestId("separator"),
      coords: { clientX: 50, clientY: 25 }
    });
    act(() => {
      groupRef.current!.setLayout({ a: 25, b: 75 });
    });
    await userEvent.pointer({ keys: "[/MouseLeft]" });

    expect(onLayoutChanged).toHaveBeenCalledExactlyOnceWith(
      { a: 25, b: 75 },
      expect.objectContaining({ isUserInteraction: false })
    );
  });

  test("changes to defaultProps or disableCursor should not cause Group to remount", () => {
    const onChange = vi.fn();
    const removeListener = subscribeToMountedAxis("group", onChange);

    const { rerender } = render(
      <Group
        defaultLayout={{
          a: 50,
          b: 50
        }}
        disableCursor={false}
        id="group"
      >
        <Panel id="a" />
        <Panel id="b" />
      </Group>
    );
    expect(onChange).toHaveBeenCalled();

    onChange.mockReset();

    rerender(
      <Group
        defaultLayout={{
          a: 35,
          b: 65
        }}
        disableCursor={true}
        id="group"
      >
        <Panel id="a" />
        <Panel id="b" />
      </Group>
    );
    expect(onChange).not.toHaveBeenCalled();

    removeListener();
  });

  test("should support updates to either Group or Panel ids", () => {
    const { rerender } = render(
      <Group id="a">
        <Panel id="a-a" />
        <Panel id="a-b" />
      </Group>
    );

    rerender(
      <Group id="a">
        <Panel id="b-a" />
        <Panel id="b-b" />
      </Group>
    );

    rerender(
      <Group id="b">
        <Panel id="b-a" />
        <Panel id="b-b" />
      </Group>
    );

    rerender(
      <Group id="c">
        <Panel id="c-a" />
        <Panel id="c-b" />
      </Group>
    );
  });

  test("should support reordering keyed Panels (and remounted Separators)", () => {
    // Lay Panels out in DOM order, so that a reorder is reflected by element offsets
    setElementBoundsFunction((element) => {
      const parent = element.parentElement;
      if (parent?.hasAttribute("data-group")) {
        let left = 0;
        for (const child of Array.from(parent.children)) {
          if (child === element) {
            break;
          } else if (child.hasAttribute("data-panel")) {
            left += 50;
          }
        }

        return new DOMRect(
          left,
          0,
          element.hasAttribute("data-panel") ? 50 : 0,
          50
        );
      }
    });

    const groupRef = createRef<GroupImperativeHandle>();

    function Layout({ ids }: { ids: string[] }) {
      return (
        <Group groupRef={groupRef}>
          {ids.map((id, position) => (
            <Fragment key={id}>
              {position === 0 ? null : <Separator id={`separator-${id}`} />}
              <Panel defaultSize={id === "a" ? "30%" : undefined} id={id} />
            </Fragment>
          ))}
        </Group>
      );
    }

    const { container, rerender } = render(<Layout ids={["a", "b"]} />);

    expect(groupRef.current?.getLayout()).toEqual({ a: 30, b: 70 });

    rerender(<Layout ids={["b", "a"]} />);

    const separator = container.querySelector("[data-separator]");
    expect(separator?.getAttribute("aria-controls")).toBe("b");
    expect(separator?.getAttribute("aria-valuenow")).toBe("70");
    expect(Object.keys(groupRef.current!.getLayout())).toEqual(["b", "a"]);
  });

  test("should support reordering keyed Panels between stable Separators", async () => {
    // Lay Panels out in DOM order, so that a reorder is reflected by element offsets
    setElementBoundsFunction((element) => {
      const parent = element.parentElement;
      if (parent?.hasAttribute("data-group")) {
        let left = 0;
        for (const child of Array.from(parent.children)) {
          if (child === element) {
            break;
          } else if (child.hasAttribute("data-panel")) {
            left += 50;
          }
        }

        return new DOMRect(
          left,
          0,
          element.hasAttribute("data-panel") ? 50 : 0,
          50
        );
      }
    });

    const groupRef = createRef<GroupImperativeHandle>();

    // Separators are keyed by position, so they stay mounted (and don't re-register) when Panels move
    function Layout({ ids }: { ids: string[] }) {
      return (
        <Group groupRef={groupRef}>
          {ids.flatMap((id, position) => [
            position === 0 ? null : (
              <Separator id={`separator-${position}`} key={position} />
            ),
            <Panel
              defaultSize={id === "a" ? "30%" : undefined}
              id={id}
              key={id}
            />
          ])}
        </Group>
      );
    }

    const { container, rerender } = render(<Layout ids={["a", "b"]} />);

    expect(groupRef.current?.getLayout()).toEqual({ a: 30, b: 70 });

    rerender(<Layout ids={["b", "a"]} />);

    const separator = container.querySelector<HTMLElement>("[data-separator]");
    assert(separator, "Separator not found");
    expect(separator.getAttribute("aria-controls")).toBe("b");
    expect(separator.getAttribute("aria-valuenow")).toBe("70");
    expect(Object.keys(groupRef.current!.getLayout())).toEqual(["b", "a"]);

    // The Panel before the Separator ("b") should grow
    act(() => separator.focus());
    await userEvent.keyboard("{ArrowRight}");

    expect(groupRef.current?.getLayout()).toEqual({ a: 25, b: 75 });
  });

  test("should not remount when visual order differs from DOM order", () => {
    // Lay Panels out in reverse DOM order (e.g. "flex-direction: row-reverse")
    setElementBoundsFunction((element) => {
      switch (element.id) {
        case "a":
          return new DOMRect(50, 0, 50, 50);
        case "b":
          return new DOMRect(0, 0, 50, 50);
        case "separator":
          return new DOMRect(50, 0, 0, 50);
      }
    });

    const onLayoutChange = vi.fn();

    function Layout() {
      return (
        <Group onLayoutChange={onLayoutChange}>
          <Panel id="a" />
          <Separator id="separator" />
          <Panel id="b" />
        </Group>
      );
    }

    const { rerender } = render(<Layout />);

    // onLayoutChange is called each time the Group (re)mounts
    const callCount = onLayoutChange.mock.calls.length;
    expect(callCount).toBeGreaterThan(0);

    rerender(<Layout />);
    rerender(<Layout />);

    expect(onLayoutChange).toHaveBeenCalledTimes(callCount);
  });

  describe("in-memory layout cache", () => {
    async function runTest(
      callback: (args: {
        container: HTMLElement;
        groupRef: RefObject<GroupImperativeHandle | null>;
        panelRef: RefObject<PanelImperativeHandle | null>;
      }) => Promise<void>,
      expectedLayout: Layout,
      // `true` when the callback simulates a direct separator manipulation —
      // a pointer drag or a keyboard resize (see #716); `false` for imperative
      // API / mount which fall under the "library-driven" bucket of the flag.
      expectedIsUserInteraction: boolean
    ) {
      setElementBoundsFunction((element) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 100, 50);
          }
          case "left": {
            return new DOMRect(0, 0, 50, 50);
          }
          case "right": {
            return new DOMRect(50, 0, 50, 50);
          }
          case "separator": {
            return new DOMRect(50, 0, 0, 50);
          }
        }
      });

      const onLayoutChanged = vi.fn();

      const groupRef = createRef<GroupImperativeHandle>();
      const panelRef = createRef<PanelImperativeHandle>();

      const { container, rerender } = render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel id="left" panelRef={panelRef} />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        {
          left: 50,
          right: 50
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      await callback({ container, groupRef, panelRef });

      expect(onLayoutChanged).toHaveBeenCalledTimes(2);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        expectedLayout,
        expect.objectContaining({
          isUserInteraction: expectedIsUserInteraction
        })
      );

      rerender(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChanged).toHaveBeenCalledTimes(3);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        { right: 100 },
        expect.objectContaining({ isUserInteraction: false })
      );

      rerender(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel id="left" panelRef={panelRef} />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChanged).toHaveBeenCalledTimes(4);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        expectedLayout,
        expect.objectContaining({
          isUserInteraction: false
        })
      );
    }

    test("should update when resized via pointer", async () => {
      await runTest(
        async () => {
          await moveSeparator(10, "separator");
        },
        {
          left: 60,
          right: 40
        },
        true
      );
    });

    // See github.com/bvaughn/react-resizable-panels/issues/723
    test("should not break if right click occurs while left click is active", async () => {
      await runTest(
        async () => {
          const separatorElement = document.querySelector("[data-separator]");
          assert(separatorElement instanceof HTMLElement);

          const clientX = separatorElement.offsetLeft;
          const clientY = separatorElement.offsetHeight / 2;

          expect(separatorElement.getAttribute("data-separator")).toBe(
            "inactive"
          );

          await userEvent.pointer([
            {
              keys: "[MouseLeft>]",
              coords: {
                clientX,
                clientY
              }
            },
            {
              coords: {
                clientX: clientX + 10,
                clientY
              }
            }
          ]);

          expect(separatorElement.getAttribute("data-separator")).toBe(
            "active"
          );

          await userEvent.pointer([
            {
              keys: "[MouseRight>]",
              coords: {
                clientX,
                clientY
              }
            },
            {
              keys: "[/MouseRight]",
              coords: {
                clientX,
                clientY
              }
            }
          ]);

          expect(separatorElement.getAttribute("data-separator")).toBe(
            "inactive"
          );

          // No-op
          await userEvent.pointer([
            {
              coords: {
                clientX,
                clientY
              }
            },
            {
              keys: "[/MouseLeft]",
              coords: {
                clientX: clientX + 10,
                clientY
              }
            }
          ]);

          // TODO Verify drag state no longer active
        },
        {
          left: 60,
          right: 40
        },
        true
      );
    });

    test("should update when resized via keyboard", async () => {
      await runTest(
        async ({ container }) => {
          const separator = container.querySelector("#separator")!;
          await userEvent.type(separator, " {ArrowRight}");
        },
        {
          left: 55,
          right: 45
        },
        true
      );
    });

    test("should update when resized via Group imperative API", async () => {
      await runTest(
        async ({ groupRef }) => {
          groupRef.current?.setLayout({
            left: 75,
            right: 25
          });
        },
        {
          left: 75,
          right: 25
        },
        false
      );
    });

    test("should update when resized via Panel imperative API", async () => {
      await runTest(
        async ({ panelRef }) => {
          panelRef.current?.resize(35);
        },
        {
          left: 35,
          right: 65
        },
        false
      );
    });
  });

  function mockMainAndSidebarBounds(groupSize: number) {
    setElementBoundsFunction((element: HTMLElement) => {
      switch (element.id) {
        case "group": {
          return new DOMRect(0, 0, groupSize, 50);
        }
        case "main": {
          return new DOMRect(0, 0, groupSize, 50);
        }
        case "sidebar": {
          return new DOMRect(groupSize, 0, 0, 50);
        }
      }
    });
  }

  // A collapsed panel can't be smaller than its min size unless it stays collapsed,
  // so the space that a max-size panel can't use must not push the layout past 100%
  test("should keep the layout at 100% when the group grows past a max size beside a collapsed panel", async () => {
    mockMainAndSidebarBounds(1000);

    const groupRef = createRef<GroupImperativeHandle | null>();

    render(
      <Group
        defaultLayout={{ main: 100, sidebar: 0 }}
        groupRef={groupRef}
        id="group"
      >
        <Panel id="main" maxSize="1000px" />
        <Panel collapsible id="sidebar" minSize="200px" />
      </Group>
    );

    expect(groupRef.current?.getLayout()).toEqual({ main: 100, sidebar: 0 });

    await act(async () => {
      mockMainAndSidebarBounds(1100);
    });

    // The main panel can only be 1000px wide, which leaves 100px;
    // that's enough to expand the sidebar to its min size (200px) as long as the main panel gives up the difference
    expect(groupRef.current?.getLayout()).toEqual({
      main: 81.818,
      sidebar: 18.182
    });
  });

  test("should warn once and mark the group when max sizes leave part of it empty", async () => {
    resetWarnOnceForTest();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    mockMainAndSidebarBounds(1000);

    const groupRef = createRef<GroupImperativeHandle | null>();

    const { container } = render(
      <Group
        defaultLayout={{ main: 100, sidebar: 0 }}
        groupRef={groupRef}
        id="group"
      >
        <Panel id="main" maxSize="1000px" />
        <Panel collapsible id="sidebar" minSize="300px" />
      </Group>
    );
    const group = container.querySelector("[data-group]");

    expect(warn).not.toHaveBeenCalled();
    expect(group).not.toHaveAttribute("data-layout-warning");

    await act(async () => {
      mockMainAndSidebarBounds(1100);
    });

    // The 100px the main panel can't use isn't enough to expand the sidebar
    expect(groupRef.current?.getLayout()).toEqual({ main: 90.909, sidebar: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(`Group "group" can't fill its container`)
    );
    expect(group).toHaveAttribute("data-layout-warning", "underfilled");

    await act(async () => {
      mockMainAndSidebarBounds(1120);
    });

    expect(warn).toHaveBeenCalledTimes(1);

    await act(async () => {
      mockMainAndSidebarBounds(1000);
    });

    expect(group).not.toHaveAttribute("data-layout-warning");

    warn.mockRestore();
  });

  test("should clear the warning when the group is re-registered with a valid layout", () => {
    resetWarnOnceForTest();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    setElementBoundsFunction(() => new DOMRect(0, 0, 1000, 50));

    const { container, rerender } = render(
      <Group id="group">
        <Panel id="left" maxSize="30%" />
        <Panel id="right" maxSize="30%" />
      </Group>
    );
    const group = container.querySelector("[data-group]");

    expect(group).toHaveAttribute("data-layout-warning", "underfilled");
    expect(warn).toHaveBeenCalledTimes(1);

    rerender(
      <Group id="group">
        <Panel id="left" maxSize="30%" />
        <Panel id="right" />
      </Group>
    );
    expect(group).not.toHaveAttribute("data-layout-warning");

    rerender(
      <Group id="group">
        <Panel id="left" maxSize="30%" />
        <Panel id="middle" maxSize="30%" />
        <Panel id="right" maxSize="30%" />
      </Group>
    );
    expect(group).toHaveAttribute("data-layout-warning", "underfilled");

    rerender(
      <Group id="group">
        <Panel id="left" maxSize="30%" />
        <Panel id="middle" maxSize="30%" />
        <Panel id="right" />
      </Group>
    );
    expect(group).not.toHaveAttribute("data-layout-warning");

    warn.mockRestore();
  });

  describe("groupResizeBehavior", () => {
    function mockElementBounds({
      groupSize,
      leftPanelSize,
      rightPanelSize
    }: {
      groupSize: number;
      leftPanelSize: number;
      rightPanelSize: number;
    }) {
      setElementBoundsFunction((element: HTMLElement) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, groupSize, 50);
          }
          case "left": {
            return new DOMRect(0, 0, leftPanelSize, 50);
          }
          case "right": {
            return new DOMRect(leftPanelSize, 0, rightPanelSize, 50);
          }
        }
      });
    }

    test("preserve-relative-size preserves relative (percentage based) size Group size changes", async () => {
      mockElementBounds({
        groupSize: 1,
        leftPanelSize: 1,
        rightPanelSize: 1
      });

      const groupRef = createRef<GroupImperativeHandle | null>();
      const onLayoutChanged = vi.fn();

      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel
            defaultSize="25%"
            groupResizeBehavior="preserve-relative-size"
            id="left"
          />
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChanged).toBeCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        {
          left: 25,
          right: 75
        },
        expect.objectContaining({ isUserInteraction: false })
      );
      expect(groupRef.current?.getLayout()).toEqual({
        left: 25,
        right: 75
      });

      await act(async () => {
        mockElementBounds({
          groupSize: 2,
          leftPanelSize: 1,
          rightPanelSize: 1
        });
      });

      expect(groupRef.current?.getLayout()).toEqual({
        left: 25,
        right: 75
      });
      expect(onLayoutChanged).toBeCalledTimes(1);
    });

    test("preserve-pixel-size preserves pixel size Group size changes", async () => {
      mockElementBounds({
        groupSize: 800,
        leftPanelSize: 200,
        rightPanelSize: 600
      });

      const groupRef = createRef<GroupImperativeHandle | null>();
      const onLayoutChanged = vi.fn();

      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel
            defaultSize="25%"
            groupResizeBehavior="preserve-pixel-size"
            id="left"
          />
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChanged).toBeCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        {
          left: 25,
          right: 75
        },
        expect.objectContaining({ isUserInteraction: false })
      );
      expect(groupRef.current?.getLayout()).toEqual({
        left: 25,
        right: 75
      });

      await act(async () => {
        mockElementBounds({
          groupSize: 1000,
          leftPanelSize: 200,
          rightPanelSize: 800
        });
      });

      expect(onLayoutChanged).toBeCalledTimes(2);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        {
          left: 20,
          right: 80
        },
        expect.objectContaining({ isUserInteraction: false })
      );
      expect(groupRef.current?.getLayout()).toEqual({
        left: 20,
        right: 80
      });
    });
  });

  // See github.com/bvaughn/react-resizable-panels/issues/720
  describe("constraints applied because of Group size changes", () => {
    function mockElementBounds({
      groupSize,
      leftPanelSize,
      rightPanelSize
    }: {
      groupSize: number;
      leftPanelSize: number;
      rightPanelSize: number;
    }) {
      setElementBoundsFunction((element: HTMLElement) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, groupSize, 50);
          }
          case "left": {
            return new DOMRect(0, 0, leftPanelSize, 50);
          }
          case "separator": {
            return new DOMRect(leftPanelSize, 0, 0, 50);
          }
          case "right": {
            return new DOMRect(leftPanelSize, 0, rightPanelSize, 50);
          }
        }
      });
    }

    function resizeGroup(groupSize: number) {
      // Panel sizes only matter in that they add up to the size of the Group
      mockElementBounds({
        groupSize,
        leftPanelSize: groupSize / 2,
        rightPanelSize: groupSize / 2
      });
    }

    test.each([false, true])(
      "preserves pixel sizes when minSize changes after a resize (collapsed: %s)",
      async (collapsed) => {
        resizeGroup(212.6);

        const groupRef = createRef<GroupImperativeHandle>();
        const onLayoutChanged = vi.fn();
        const size = collapsed ? 64 : 120;
        const ui = (minSize: string) => (
          <Group
            groupRef={groupRef}
            id="group"
            onLayoutChanged={onLayoutChanged}
          >
            <Panel
              collapsedSize="64px"
              collapsible
              defaultSize={size}
              groupResizeBehavior="preserve-pixel-size"
              id="left"
              minSize={minSize}
            />
            <Panel id="right" />
          </Group>
        );
        const { rerender } = render(ui(collapsed ? "100%" : "80px"));
        expect((groupRef.current!.getLayout().left / 100) * 212.6).toBeCloseTo(
          size,
          1
        );

        await act(async () => resizeGroup(600));
        expect((groupRef.current!.getLayout().left / 100) * 600).toBeCloseTo(
          size,
          1
        );
        onLayoutChanged.mockClear();

        rerender(ui(collapsed ? "220px" : "100px"));
        expect((groupRef.current!.getLayout().left / 100) * 600).toBeCloseTo(
          size,
          1
        );
        expect(onLayoutChanged).not.toHaveBeenCalled();
      }
    );

    test.each(["preserve-pixel-size", "preserve-relative-size"] as const)(
      "restores a requested %s layout after re-registering while constrained",
      async (groupResizeBehavior) => {
        resizeGroup(1000);

        const groupRef = createRef<GroupImperativeHandle>();
        const ui = (minSize: number) => (
          <Group groupRef={groupRef} id="group">
            <Panel
              defaultSize={400}
              groupResizeBehavior={groupResizeBehavior}
              id="left"
              minSize={minSize}
            />
            <Panel id="right" />
          </Group>
        );
        const { rerender } = render(ui(220));
        expect(groupRef.current!.getLayout()).toEqual({ left: 40, right: 60 });

        await act(async () => resizeGroup(250));
        rerender(ui(200));

        await act(async () => resizeGroup(1000));
        expect(groupRef.current!.getLayout()).toEqual({ left: 40, right: 60 });
      }
    );

    test("restores pixel sizes when a re-registered hidden group becomes visible", async () => {
      resizeGroup(1000);

      const groupRef = createRef<GroupImperativeHandle>();
      const ui = (minSize: number) => (
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
            minSize={minSize}
          />
          <Panel id="right" />
        </Group>
      );
      const { rerender } = render(ui(100));
      await act(async () => resizeGroup(600));

      await act(async () => resizeGroup(0));
      rerender(ui(200));

      await act(async () => resizeGroup(800));
      expect(groupRef.current!.getLayout()).toEqual({ left: 50, right: 50 });
    });

    test("changing from relative to pixel resize behavior keeps the current size", async () => {
      resizeGroup(400);

      const groupRef = createRef<GroupImperativeHandle>();
      const ui = (
        groupResizeBehavior: "preserve-pixel-size" | "preserve-relative-size"
      ) => (
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize="50%"
            groupResizeBehavior={groupResizeBehavior}
            id="left"
          />
          <Panel id="right" />
        </Group>
      );
      const { rerender } = render(ui("preserve-relative-size"));
      await act(async () => resizeGroup(600));
      expect(groupRef.current!.getLayout()).toEqual({ left: 50, right: 50 });

      rerender(ui("preserve-pixel-size"));
      expect(groupRef.current!.getLayout()).toEqual({ left: 50, right: 50 });

      await act(async () => resizeGroup(1000));
      expect(groupRef.current!.getLayout()).toEqual({ left: 30, right: 70 });
    });

    test("changing from pixel to relative resize behavior keeps the current size", async () => {
      resizeGroup(400);

      const groupRef = createRef<GroupImperativeHandle>();
      const ui = (
        groupResizeBehavior: "preserve-pixel-size" | "preserve-relative-size"
      ) => (
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize={100}
            groupResizeBehavior={groupResizeBehavior}
            id="left"
          />
          <Panel id="right" />
        </Group>
      );
      const { rerender } = render(ui("preserve-pixel-size"));
      await act(async () => resizeGroup(800));
      expect(groupRef.current!.getLayout()).toEqual({
        left: 12.5,
        right: 87.5
      });

      rerender(ui("preserve-relative-size"));
      expect(groupRef.current!.getLayout()).toEqual({
        left: 12.5,
        right: 87.5
      });

      await act(async () => resizeGroup(1600));
      expect(groupRef.current!.getLayout()).toEqual({
        left: 12.5,
        right: 87.5
      });
    });

    test.each([
      ["preserve-pixel-size", 12.5],
      ["preserve-relative-size", 25]
    ] as const)(
      "keyboard expand restores a %s panel collapsed before the group was resized",
      async (groupResizeBehavior, expandedSize) => {
        resizeGroup(400);

        const groupRef = createRef<GroupImperativeHandle>();
        const separatorRef = createRef<HTMLDivElement>();
        render(
          <Group groupRef={groupRef} id="group">
            <Panel
              collapsedSize={0}
              collapsible
              defaultSize={100}
              groupResizeBehavior={groupResizeBehavior}
              id="left"
              minSize={50}
            />
            <Separator elementRef={separatorRef} id="separator" />
            <Panel id="right" />
          </Group>
        );
        expect(groupRef.current!.getLayout()).toEqual({ left: 25, right: 75 });

        act(() => {
          fireEvent.keyDown(separatorRef.current!, { key: "Enter" });
        });
        expect(groupRef.current!.getLayout()).toEqual({ left: 0, right: 100 });

        await act(async () => resizeGroup(800));

        act(() => {
          fireEvent.keyDown(separatorRef.current!, { key: "Enter" });
        });
        expect(groupRef.current!.getLayout().left).toBeCloseTo(expandedSize, 1);
      }
    );

    test.each([
      ["preserve-pixel-size", 12.5],
      ["preserve-relative-size", 25]
    ] as const)(
      "imperative expand restores a %s panel collapsed before the group was resized",
      async (groupResizeBehavior, expandedSize) => {
        resizeGroup(400);

        const panelRef = createRef<PanelImperativeHandle>();
        const groupRef = createRef<GroupImperativeHandle>();
        render(
          <Group groupRef={groupRef} id="group">
            <Panel
              collapsedSize={0}
              collapsible
              defaultSize={100}
              groupResizeBehavior={groupResizeBehavior}
              id="left"
              minSize={50}
              panelRef={panelRef}
            />
            <Panel id="right" />
          </Group>
        );
        expect(groupRef.current!.getLayout()).toEqual({ left: 25, right: 75 });

        act(() => panelRef.current!.collapse());
        expect(groupRef.current!.getLayout()).toEqual({ left: 0, right: 100 });

        await act(async () => resizeGroup(800));

        act(() => panelRef.current!.expand());
        expect(groupRef.current!.getLayout().left).toBeCloseTo(expandedSize, 1);
      }
    );

    // A pixel collapsedSize is a different percentage after the group is resized,
    // which should not be mistaken for the panel having just been collapsed
    test.each([
      ["keyboard", "preserve-pixel-size", 800, 25],
      ["keyboard", "preserve-relative-size", 800, 50],
      ["keyboard", "preserve-pixel-size", 300, 66.667],
      ["keyboard", "preserve-relative-size", 300, 50],
      ["imperative", "preserve-pixel-size", 800, 25],
      ["imperative", "preserve-relative-size", 800, 50],
      ["imperative", "preserve-pixel-size", 300, 66.667],
      ["imperative", "preserve-relative-size", 300, 50]
    ] as const)(
      "%s expand restores a %s panel with a pixel collapsedSize after the group was resized to %ipx",
      async (trigger, groupResizeBehavior, groupSize, expandedSize) => {
        resizeGroup(400);

        const groupRef = createRef<GroupImperativeHandle>();
        const panelRef = createRef<PanelImperativeHandle>();
        const separatorRef = createRef<HTMLDivElement>();
        render(
          <Group groupRef={groupRef} id="group">
            <Panel
              collapsedSize="20px"
              collapsible
              defaultSize={200}
              groupResizeBehavior={groupResizeBehavior}
              id="left"
              minSize={100}
              panelRef={panelRef}
            />
            <Separator elementRef={separatorRef} id="separator" />
            <Panel id="right" />
          </Group>
        );
        expect(groupRef.current!.getLayout()).toEqual({ left: 50, right: 50 });

        const toggle = () => {
          if (trigger === "keyboard") {
            fireEvent.keyDown(separatorRef.current!, { key: "Enter" });
          } else if (panelRef.current!.isCollapsed()) {
            panelRef.current!.expand();
          } else {
            panelRef.current!.collapse();
          }
        };

        act(toggle);
        expect(groupRef.current!.getLayout()).toEqual({ left: 5, right: 95 });

        await act(async () => resizeGroup(groupSize));
        expect(panelRef.current!.isCollapsed()).toBe(true);

        act(toggle);
        expect(groupRef.current!.getLayout().left).toBeCloseTo(expandedSize, 1);
      }
    );

    test("keyboard expand restores the pre-collapse size when the group has not been resized", () => {
      resizeGroup(400);

      const groupRef = createRef<GroupImperativeHandle>();
      const separatorRef = createRef<HTMLDivElement>();
      render(
        <Group groupRef={groupRef} id="group">
          <Panel
            collapsedSize={0}
            collapsible
            defaultSize={100}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
            minSize={50}
          />
          <Separator elementRef={separatorRef} id="separator" />
          <Panel id="right" />
        </Group>
      );

      act(() => {
        fireEvent.keyDown(separatorRef.current!, { key: "Enter" });
      });
      act(() => {
        fireEvent.keyDown(separatorRef.current!, { key: "Enter" });
      });
      expect(groupRef.current!.getLayout()).toEqual({ left: 25, right: 75 });
    });

    test("should round the requested layout the same way as the validated layout", () => {
      resizeGroup(1000);

      const groupRef = createRef<GroupImperativeHandle | null>();
      const onLayoutChanged = vi.fn();

      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel id="left" />
          <Panel id="center" />
          <Panel id="right" />
        </Group>
      );

      const layout = groupRef.current?.getLayout();
      // Which panel absorbs the rounding error depends on panel order (not mocked here)
      expect(Object.values(layout!).sort((a, b) => a - b)).toEqual([
        33.333, 33.333, 33.334
      ]);
      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(layout, {
        isUserInteraction: false,
        requestedLayout: layout
      });
    });

    test("should restore the requested layout once a pixel-based minSize no longer applies", async () => {
      resizeGroup(1000);

      const groupRef = createRef<GroupImperativeHandle | null>();
      const onLayoutChanged = vi.fn();

      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel defaultSize="10%" id="left" minSize={100} />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 10, right: 90 });

      await act(async () => resizeGroup(400));

      expect(groupRef.current?.getLayout()).toEqual({ left: 25, right: 75 });
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        { left: 25, right: 75 },
        {
          isUserInteraction: false,
          requestedLayout: { left: 10, right: 90 }
        }
      );

      await act(async () => resizeGroup(1000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 10, right: 90 });
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        { left: 10, right: 90 },
        {
          isUserInteraction: false,
          requestedLayout: { left: 10, right: 90 }
        }
      );
    });

    test("should restore the requested layout once a pixel-based maxSize no longer applies", async () => {
      resizeGroup(400);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel defaultSize="50%" id="left" maxSize={500} />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 50, right: 50 });

      await act(async () => resizeGroup(2000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 25, right: 75 });

      await act(async () => resizeGroup(400));

      expect(groupRef.current?.getLayout()).toEqual({ left: 50, right: 50 });
    });

    test("should restore a panel that was collapsed because of a pixel-based minSize", async () => {
      resizeGroup(1000);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel collapsible defaultSize="15%" id="left" minSize={100} />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 15, right: 85 });

      await act(async () => resizeGroup(250));

      expect(groupRef.current?.getLayout()).toEqual({ left: 0, right: 100 });

      await act(async () => resizeGroup(1000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 15, right: 85 });
    });

    test("should treat a layout the user resized to while constrained as the new requested layout", async () => {
      resizeGroup(1000);

      const groupRef = createRef<GroupImperativeHandle | null>();
      const onLayoutChanged = vi.fn();

      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel defaultSize="10%" id="left" minSize={100} />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );

      await act(async () =>
        mockElementBounds({
          groupSize: 400,
          leftPanelSize: 100,
          rightPanelSize: 300
        })
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 25, right: 75 });

      await moveSeparator(40);

      expect(groupRef.current?.getLayout()).toEqual({ left: 35, right: 65 });
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        { left: 35, right: 65 },
        {
          isUserInteraction: true,
          requestedLayout: { left: 35, right: 65 }
        }
      );

      await act(async () => resizeGroup(1000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 35, right: 65 });
    });

    test("should treat a layout set imperatively while constrained as the new requested layout", async () => {
      resizeGroup(400);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel id="left" minSize={100} />
          <Panel id="right" />
        </Group>
      );

      act(() => {
        groupRef.current?.setLayout({ left: 15, right: 85 });
      });

      expect(groupRef.current?.getLayout()).toEqual({ left: 25, right: 75 });

      // Like pointer and keyboard resizes, imperative layouts are validated before being recorded
      await act(async () => resizeGroup(1000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 25, right: 75 });
    });

    test("should restore a default layout that was constrained during mount", async () => {
      resizeGroup(400);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group
          defaultLayout={{ left: 10, right: 90 }}
          groupRef={groupRef}
          id="group"
        >
          <Panel id="left" minSize={100} />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 25, right: 75 });

      await act(async () => resizeGroup(1000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 10, right: 90 });
    });

    // Browsers round offset sizes, so the sum of panels' offset sizes can differ from the space they share (see #804)
    test("should not resize preserve-pixel-size panels when their (rounded) offset sizes don't add up to the Group's size", async () => {
      setOffsetSizeTransform(Math.round);
      mockElementBounds({
        groupSize: 1000,
        leftPanelSize: 400,
        rightPanelSize: 600
      });

      const groupRef = createRef<GroupImperativeHandle | null>();
      const onLayoutChanged = vi.fn();

      render(
        <Group groupRef={groupRef} id="group" onLayoutChanged={onLayoutChanged}>
          <Panel
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
          />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 40, right: 60 });
      expect(onLayoutChanged).toBeCalledTimes(1);

      // The panels' shares move (e.g. while another panel mounts), so their sizes are fractional: 401 + 600 = 1001 rounded, but 1000 exactly
      await act(async () =>
        mockElementBounds({
          groupSize: 1000,
          leftPanelSize: 400.5,
          rightPanelSize: 599.5
        })
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 40, right: 60 });
      expect(onLayoutChanged).toBeCalledTimes(1);
    });

    test("should measure panels in layout pixels when an ancestor is scaled", async () => {
      // Elements are shown at twice their layout size (e.g. by an ancestor's CSS zoom or scale transform)
      setOffsetSizeTransform((size) => Math.round(size / 2));
      mockElementBounds({
        groupSize: 2000,
        leftPanelSize: 800,
        rightPanelSize: 1200
      });

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
          />
          <Panel id="right" />
        </Group>
      );

      // 400 layout pixels of the Group's 1000
      expect(groupRef.current?.getLayout()).toEqual({ left: 40, right: 60 });

      await act(async () =>
        mockElementBounds({
          groupSize: 2000,
          leftPanelSize: 801,
          rightPanelSize: 1199
        })
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 40, right: 60 });
    });

    test("should measure small panels in layout pixels when an ancestor is scaled", async () => {
      setOffsetSizeTransform((size) => Math.round(size / 2));
      const mockWidths = (middle: number) =>
        setElementBoundsFunction((element: HTMLElement) => {
          switch (element.id) {
            case "group": {
              return new DOMRect(0, 0, 2000, 50);
            }
            case "left": {
              return new DOMRect(0, 0, 800, 50);
            }
            case "middle": {
              return new DOMRect(800, 0, middle, 50);
            }
            case "right": {
              return new DOMRect(800 + middle, 0, 1200 - middle, 50);
            }
          }
        });
      mockWidths(2.5);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
          />
          <Panel id="middle" />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout().left).toBe(40);

      // The middle panel is small enough to look unscaled (its offset size is within a pixel of its client size)
      await act(async () => mockWidths(1.5));

      expect(groupRef.current?.getLayout().left).toBe(40);
    });

    test("should measure panels in layout pixels when an ancestor is scaled (vertical)", async () => {
      setOffsetSizeTransform((size) => Math.round(size / 2));
      const mockHeights = (top: number, bottom: number) =>
        setElementBoundsFunction((element: HTMLElement) => {
          switch (element.id) {
            case "group": {
              return new DOMRect(0, 0, 50, top + bottom);
            }
            case "top": {
              return new DOMRect(0, 0, 50, top);
            }
            case "bottom": {
              return new DOMRect(0, top, 50, bottom);
            }
          }
        });
      mockHeights(800, 1200);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group" orientation="vertical">
          <Panel
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
            id="top"
          />
          <Panel id="bottom" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ top: 40, bottom: 60 });

      await act(async () => mockHeights(801, 1199));

      expect(groupRef.current?.getLayout()).toEqual({ top: 40, bottom: 60 });
    });

    // Bounding rects aren't layout sizes when an ancestor is rotated; offset sizes (which ignore transforms) are
    test("should fall back to offset sizes when bounding rects don't match them (e.g. an ancestor is rotated)", () => {
      // Rotated by 90deg, the group's (1000px wide) bounding rect is as wide as it is tall (300px), and so are its panels'
      const offsetSizes = new Map([
        [300, 1000],
        [299, 400],
        [301, 600]
      ]);
      setOffsetSizeTransform((size) => offsetSizes.get(size) ?? size);
      setElementBoundsFunction((element: HTMLElement) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 300, 1000);
          }
          case "left": {
            return new DOMRect(0, 0, 299, 400);
          }
          case "right": {
            return new DOMRect(0, 400, 301, 600);
          }
        }
      });

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
          />
          <Panel id="right" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 40, right: 60 });
    });

    test("should restore the pixel size of preserve-pixel-size panels", async () => {
      resizeGroup(1000);

      const groupRef = createRef<GroupImperativeHandle | null>();

      render(
        <Group groupRef={groupRef} id="group">
          <Panel
            defaultSize={300}
            groupResizeBehavior="preserve-pixel-size"
            id="left"
          />
          <Panel id="right" minSize={500} />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toEqual({ left: 30, right: 70 });

      await act(async () => resizeGroup(600));

      // The right panel's minSize takes precedence over the left panel's pixel size
      expect(groupRef.current?.getLayout()).toEqual({
        left: 16.667,
        right: 83.333
      });

      await act(async () => resizeGroup(1000));

      expect(groupRef.current?.getLayout()).toEqual({ left: 30, right: 70 });
    });
  });

  // See github.com/bvaughn/react-resizable-panels/issues/524
  describe("imperative expand", () => {
    beforeEach(() => {
      setElementBoundsFunction((element: HTMLElement) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 400, 50);
          }
          case "left": {
            return new DOMRect(0, 0, 200, 50);
          }
          case "separator": {
            return new DOMRect(200, 0, 0, 50);
          }
          case "right": {
            return new DOMRect(200, 0, 200, 50);
          }
        }
      });
    });

    function renderGroup() {
      const groupRef = createRef<GroupImperativeHandle>();
      const panelRef = createRef<PanelImperativeHandle>();
      const separatorRef = createRef<HTMLDivElement>();
      const ui = (maxSize?: string) => (
        <Group groupRef={groupRef} id="group">
          <Panel
            collapsible
            defaultSize="50%"
            id="left"
            maxSize={maxSize}
            minSize="10%"
            panelRef={panelRef}
          />
          <Separator elementRef={separatorRef} id="separator" />
          <Panel id="right" />
        </Group>
      );
      const { rerender } = render(ui());

      return {
        groupRef: groupRef as RefObject<GroupImperativeHandle>,
        panelRef: panelRef as RefObject<PanelImperativeHandle>,
        rerender: (maxSize: string) => rerender(ui(maxSize)),
        separatorRef: separatorRef as RefObject<HTMLDivElement>
      };
    }

    test.each(["keyboard", "pointer", "setLayout"] as const)(
      "restores the pre-collapse size of a panel collapsed by %s",
      async (trigger) => {
        const { groupRef, panelRef, separatorRef } = renderGroup();
        expect(groupRef.current.getLayout()).toEqual({ left: 50, right: 50 });

        switch (trigger) {
          case "keyboard": {
            act(() => {
              fireEvent.keyDown(separatorRef.current, { key: "Enter" });
            });
            break;
          }
          case "pointer": {
            await moveSeparator(-190);
            break;
          }
          case "setLayout": {
            act(() => groupRef.current.setLayout({ left: 0, right: 100 }));
            break;
          }
        }
        expect(groupRef.current.getLayout()).toEqual({ left: 0, right: 100 });

        act(() => panelRef.current.expand());
        expect(groupRef.current.getLayout()).toEqual({ left: 50, right: 50 });
      }
    );

    test("restores the most recent pre-collapse size", () => {
      const { groupRef, panelRef, separatorRef } = renderGroup();

      act(() => panelRef.current.collapse());
      act(() => panelRef.current.expand());
      expect(groupRef.current.getLayout()).toEqual({ left: 50, right: 50 });

      act(() => panelRef.current.resize("30%"));
      act(() => {
        fireEvent.keyDown(separatorRef.current, { key: "Enter" });
      });
      expect(groupRef.current.getLayout()).toEqual({ left: 0, right: 100 });

      act(() => panelRef.current.expand());
      expect(groupRef.current.getLayout()).toEqual({ left: 30, right: 70 });
    });

    // Each pointer move updates the layout, so the size before the move that collapsed the panel is restored
    // (not the size it had when the drag started)
    test("restores the size from just before a drag collapsed the panel", async () => {
      const { groupRef, panelRef, separatorRef } = renderGroup();

      const clientX = separatorRef.current.offsetLeft;
      const clientY = separatorRef.current.offsetHeight / 2;
      await userEvent.pointer([
        { keys: "[MouseLeft>]", coords: { clientX, clientY } },
        { coords: { clientX: clientX - 150, clientY } },
        { coords: { clientX: clientX - 190, clientY } },
        { keys: "[/MouseLeft]", coords: { clientX: clientX - 190, clientY } }
      ]);
      expect(groupRef.current.getLayout()).toEqual({ left: 0, right: 100 });

      act(() => panelRef.current.expand());
      expect(groupRef.current.getLayout()).toEqual({ left: 12.5, right: 87.5 });
    });

    test("restores the pre-collapse size after the panel's props change", () => {
      const { groupRef, panelRef, rerender } = renderGroup();

      act(() => panelRef.current.collapse());
      rerender("80%");

      act(() => panelRef.current.expand());
      expect(groupRef.current.getLayout()).toEqual({ left: 50, right: 50 });
    });
  });

  describe("data-resizing", () => {
    beforeEach(() => {
      setElementBoundsFunction((element) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 100, 50);
          }
          case "other-group": {
            return new DOMRect(0, 100, 100, 50);
          }
          case "separator": {
            return new DOMRect(50, 0, 0, 50);
          }
          default: {
            return new DOMRect(
              element.id.endsWith("right") ? 50 : 0,
              element.id.startsWith("other") ? 100 : 0,
              50,
              50
            );
          }
        }
      });
    });

    // The attribute is also set until the initial layout has been applied (see below)
    async function waitForLayout(...groups: HTMLElement[]) {
      await waitFor(() => {
        for (const group of groups) {
          expect(group.hasAttribute("data-resizing")).toBe(false);
        }
      });
    }

    async function renderGroup() {
      const result = render(
        <Group id="group">
          <Panel id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );
      await waitForLayout(result.getByTestId("group"));

      return result;
    }

    test("is set until the initial layout has been applied", async () => {
      const { getByTestId } = render(
        <Group id="group">
          <Panel defaultSize="25%" id="left" />
          <Separator id="separator" />
          <Panel id="right" />
        </Group>
      );
      expect(getByTestId("group").hasAttribute("data-resizing")).toBe(true);

      await waitForLayout(getByTestId("group"));
    });

    test("stays set while the layout is deferred (e.g. the group is hidden)", async () => {
      setElementBoundsFunction(() => new DOMRect(0, 0, 0, 0));

      const { getByTestId } = render(
        <Group id="group">
          <Panel id="left" />
          <Panel id="right" />
        </Group>
      );

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(getByTestId("group").hasAttribute("data-resizing")).toBe(true);
    });

    test("is set while a separator is dragged by a pointer", async () => {
      const { getByTestId } = await renderGroup();
      const group = getByTestId("group");
      expect(group.hasAttribute("data-resizing")).toBe(false);

      const user = userEvent.setup();
      await user.pointer({
        keys: "[MouseLeft>]",
        target: getByTestId("separator"),
        coords: { clientX: 50, clientY: 25 }
      });
      await user.pointer({ coords: { clientX: 60, clientY: 25 } });
      expect(group.hasAttribute("data-resizing")).toBe(true);

      await user.pointer({ keys: "[/MouseLeft]" });
      expect(group.hasAttribute("data-resizing")).toBe(false);
    });

    test("is not set for keyboard resizes", async () => {
      const { getByTestId } = await renderGroup();

      act(() => getByTestId("separator").focus());
      await userEvent.keyboard("{ArrowRight}");

      expect(getByTestId("group").hasAttribute("data-resizing")).toBe(false);
    });

    test("is not set on a group whose separators aren't being dragged", async () => {
      const { getByTestId } = render(
        <>
          <Group id="group">
            <Panel id="left" />
            <Separator id="separator" />
            <Panel id="right" />
          </Group>
          <Group id="other-group">
            <Panel id="other-left" />
            <Panel id="other-right" />
          </Group>
        </>
      );
      await waitForLayout(getByTestId("group"), getByTestId("other-group"));

      const user = userEvent.setup();
      await user.pointer({
        keys: "[MouseLeft>]",
        target: getByTestId("separator"),
        coords: { clientX: 50, clientY: 25 }
      });
      await user.pointer({ coords: { clientX: 60, clientY: 25 } });

      expect(getByTestId("group").hasAttribute("data-resizing")).toBe(true);
      expect(getByTestId("other-group").hasAttribute("data-resizing")).toBe(
        false
      );
    });
  });

  describe("defaultLayout", () => {
    test("should be ignored if it does not match Panel ids", () => {
      const onLayoutChange = vi.fn();

      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      render(
        <Group
          defaultLayout={{
            top: 40,
            bottom: 60
          }}
          onLayoutChange={onLayoutChange}
        >
          <Panel id="left" />
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        left: 50,
        right: 50
      });
    });

    test("should be ignored if it does not match Panel ids (mounted within hidden subtree)", () => {
      const onLayoutChange = vi.fn();

      render(
        <Group
          defaultLayout={{
            top: 40,
            bottom: 60
          }}
          onLayoutChange={onLayoutChange}
        >
          <Panel id="left" />
          <Panel id="right" />
        </Group>
      );

      expect(onLayoutChange).not.toHaveBeenCalled();

      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        left: 50,
        right: 50
      });
    });

    describe("should not break the layout if layout Panel ids are in an unexpected order", () => {
      test("two panel horizontal group", async () => {
        const onLayoutChanged = vi.fn();

        setElementBoundsFunction((element) => {
          switch (element.id) {
            case "group": {
              return new DOMRect(0, 0, 100, 50);
            }
            case "left": {
              return new DOMRect(0, 0, 50, 50);
            }
            case "right": {
              return new DOMRect(50, 0, 50, 50);
            }
            case "separator": {
              return new DOMRect(50, 0, 0, 50);
            }
          }
        });

        render(
          <Group
            defaultLayout={{
              right: 40,
              left: 60
            }}
            id="group"
            onLayoutChanged={onLayoutChanged}
          >
            <Panel id="left" />
            <Separator id="separator" />
            <Panel id="right" />
          </Group>
        );

        expect(onLayoutChanged).toHaveBeenCalledTimes(1);
        expect(onLayoutChanged).toHaveBeenCalledWith(
          {
            left: 60,
            right: 40
          },
          expect.objectContaining({ isUserInteraction: false })
        );

        // Simulate a drag from the draggable element to the target area
        await moveSeparator(10);

        expect(onLayoutChanged).toHaveBeenCalledTimes(2);
        expect(onLayoutChanged).toHaveBeenCalledWith(
          {
            left: 70,
            right: 30
          },
          expect.objectContaining({ isUserInteraction: true })
        );
      });

      test("three panel vertical group", async () => {
        const onLayoutChanged = vi.fn();

        setElementBoundsFunction((element) => {
          switch (element.id) {
            case "group": {
              return new DOMRect(0, 0, 50, 150);
            }
            case "top": {
              return new DOMRect(0, 0, 50, 50);
            }
            case "top-separator": {
              return new DOMRect(0, 50, 0, 50);
            }
            case "middle": {
              return new DOMRect(0, 50, 50, 50);
            }
            case "bottom": {
              return new DOMRect(0, 100, 50, 50);
            }
            case "bottom-separator": {
              return new DOMRect(0, 100, 0, 50);
            }
          }
        });

        render(
          <Group
            defaultLayout={{
              bottom: 50,
              middle: 30,
              top: 20
            }}
            id="group"
            onLayoutChanged={onLayoutChanged}
            orientation="vertical"
          >
            <Panel id="top" defaultSize="30%" />
            <Separator id="top-separator" />
            <Panel id="middle" />
            <Separator id="bottom-separator" />
            <Panel id="bottom" defaultSize="30%" />
          </Group>
        );

        expect(onLayoutChanged).toHaveBeenCalledTimes(1);
        expect(onLayoutChanged).toHaveBeenCalledWith(
          {
            bottom: 50,
            middle: 30,
            top: 20
          },
          expect.objectContaining({ isUserInteraction: false })
        );

        // Simulate a drag from the draggable element to the target area
        await moveSeparator(15, "top-separator");

        expect(onLayoutChanged).toHaveBeenCalledTimes(2);
        expect(onLayoutChanged).toHaveBeenCalledWith(
          {
            bottom: 50,
            middle: 20,
            top: 30
          },
          expect.objectContaining({ isUserInteraction: true })
        );
      });
    });

    test("should not require multiple render passes", () => {
      setElementBoundsFunction((element) => {
        if (element.hasAttribute("data-panel")) {
          return new DOMRect(0, 0, 50, 50);
        } else {
          return new DOMRect(0, 0, 100, 50);
        }
      });

      const onLayoutChange = vi.fn();

      function DomChecker({ children }: PropsWithChildren) {
        const ref = useRef<HTMLDivElement>(null);

        // Easiest way to confirm the Group didn't render temporarily invalid values during mount
        useLayoutEffect(() => {
          const element = ref.current;
          assert(element);

          const fooPanel = element.querySelector('[data-testid="foo"]');
          expect((fooPanel as HTMLDivElement).style.flexGrow).toEqual("0.4004");

          const barPanel = element.querySelector('[data-testid="bar"]');
          expect((barPanel as HTMLDivElement).style.flexGrow).toEqual("0.6006");
        });

        return <div ref={ref}>{children}</div>;
      }

      const groupRef = createRef<GroupImperativeHandle>();
      const panelRef = createRef<PanelImperativeHandle>();

      render(
        <DomChecker>
          <Group
            defaultLayout={{
              foo: 40,
              bar: 60
            }}
            groupRef={groupRef}
            onLayoutChange={onLayoutChange}
          >
            <Panel defaultSize="50%" id="foo" panelRef={panelRef} />
            <Panel id="bar" />
          </Group>
        </DomChecker>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({ foo: 40, bar: 60 });
    });

    test("should size panels before mount (e.g. when server rendering), including panels with a size of 0", async () => {
      const { renderToString } = await import("react-dom/server");

      const container = document.createElement("div");
      container.innerHTML = renderToString(
        <Group defaultLayout={{ left: 0, right: 100 }}>
          <Panel collapsible defaultSize="25%" id="left" />
          <Separator />
          <Panel id="right" />
        </Group>
      );

      const left = container.querySelector("#left") as HTMLDivElement;
      expect(left.style.flexGrow).toBe("0");
      expect(left.style.flexBasis).toBe("0px");

      const right = container.querySelector("#right") as HTMLDivElement;
      expect(right.style.flexGrow).toBe("1.001");
    });
  });

  // Panels are sized with fractional flex-grow values (see toFlexGrow), so values that add up to less than 1 leave a gap
  describe("panel flex-grow styles", () => {
    function getFlexGrows(container: HTMLElement) {
      return Array.from(
        container.querySelectorAll<HTMLElement>("[data-panel]"),
        (panel) => parseFloat(panel.style.flexGrow)
      );
    }

    function sum(values: number[]) {
      return values.reduce((total, value) => total + value, 0);
    }

    test("add up to 1 when panels are added or removed", () => {
      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      const ui = (showRight: boolean) => (
        <Group>
          <Panel id="left" />
          <Panel id="center" />
          {showRight && <Panel id="right" />}
        </Group>
      );

      const { container, rerender } = render(ui(true));
      expect(getFlexGrows(container)).toHaveLength(3);
      expect(sum(getFlexGrows(container))).toBeGreaterThanOrEqual(1);

      rerender(ui(false));
      expect(getFlexGrows(container)).toHaveLength(2);
      expect(sum(getFlexGrows(container))).toBeGreaterThanOrEqual(1);

      rerender(ui(true));
      expect(getFlexGrows(container)).toHaveLength(3);
      expect(sum(getFlexGrows(container))).toBeGreaterThanOrEqual(1);
    });
  });

  describe("groupRef", () => {
    test("should work with an empty Group", () => {
      const onLayoutChange = vi.fn();
      const groupRef = createRef<GroupImperativeHandle>();

      render(<Group groupRef={groupRef} onLayoutChange={onLayoutChange} />);

      const group = groupRef.current;

      assert(group !== null);
      expect(group.getLayout()).toEqual({});
      expect(onLayoutChange).not.toHaveBeenCalled();

      // This is meaningless but technically valid
      group.setLayout({});

      // This is still invalid
      expect(() =>
        group.setLayout({
          foo: 50,
          bar: 50
        })
      ).toThrow("Invalid 0 panel layout: 50%, 50%");
    });

    test("should work within a hidden subtree", () => {
      // Note this test mimics the hidden subtree scenario by using a groupSize of 0
      setElementBoundsFunction(() => new DOMRect(0, 0, 0, 0));

      const onLayoutChange = vi.fn();
      const groupRef = createRef<GroupImperativeHandle>();

      render(
        <Group groupRef={groupRef} onLayoutChange={onLayoutChange}>
          <Panel defaultSize="35%" id="left" maxSize="45%">
            left
          </Panel>
          <Panel id="right">right</Panel>
        </Group>
      );

      const group = groupRef.current;

      assert(group !== null);
      expect(onLayoutChange).not.toHaveBeenCalled();

      // Size constraints can't really be validated while the Group is hidden
      expect(group.getLayout()).toEqual({});

      // This is essentially a no-op as well
      // Any values set at this point can't be validated and so they'll be overridden when the Group becomes visible
      group.setLayout({
        left: 45,
        right: 55
      });

      // Simulate the Group becoming visible; this should trigger default layout calculation
      setElementBoundsFunction((element) => {
        if (element.hasAttribute("data-panel")) {
          return new DOMRect(0, 0, 50, 50);
        } else {
          return new DOMRect(0, 0, 100, 50);
        }
      });
      expect(group.getLayout()).toEqual({
        left: 35,
        right: 65
      });
      expect(onLayoutChange).toHaveBeenCalledWith({
        left: 35,
        right: 65
      });
    });

    // See github.com/bvaughn/react-resizable-panels/issues/576
    test("should allow layout to be read or written on mount", () => {
      setElementBoundsFunction((element) => {
        if (element.hasAttribute("data-panel")) {
          return new DOMRect(0, 0, 50, 50);
        } else {
          return new DOMRect(0, 0, 100, 50);
        }
      });

      function Repro() {
        const groupRef = useGroupRef();

        useEffect(() => {
          const group = groupRef.current;
          assert(group);

          expect(group.getLayout()).toEqual({
            left: 25,
            right: 75
          });

          // Should not throw
          group.setLayout({ left: 50, right: 50 });
        }, [groupRef]);

        return (
          <Group groupRef={groupRef}>
            <Panel defaultSize="25" id="left">
              Left
            </Panel>
            <Panel id="right">Right</Panel>
          </Group>
        );
      }

      render(<Repro />);
    });
  });

  describe("onLayoutChange and onLayoutChanged", () => {
    beforeEach(() => {
      setElementBoundsFunction((element) => {
        if (element.hasAttribute("data-group")) {
          return new DOMRect(0, 0, 100, 50);
        } else if (element.hasAttribute("data-panel")) {
          return new DOMRect(0, 0, 50, 50);
        }
      });
    });

    test("should not be called before layout has been initialized", () => {
      const onLayoutChange = vi.fn();
      const onLayoutChanged = vi.fn();

      const { rerender } = render(
        <Group
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 50,
        b: 50
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 50,
          b: 50
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      rerender(
        <Group
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
    });

    test("should be called with default layout", () => {
      const onLayoutChange = vi.fn();
      const onLayoutChanged = vi.fn();

      const { rerender } = render(
        <Group
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" defaultSize={40} />
          <Panel id="b" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 40,
        b: 60
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 40,
          b: 60
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      rerender(
        <Group
          className="something"
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" defaultSize={40} />
          <Panel id="b" defaultSize={60} />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
    });

    test("should be called when panels change", () => {
      const onLayoutChange = vi.fn();
      const onLayoutChanged = vi.fn();

      const { rerender } = render(
        <Group
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 50,
        b: 50
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 50,
          b: 50
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      rerender(
        <Group
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" />
          <Panel id="b" />
          <Panel id="c" />
          <Panel id="d" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(2);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 25,
        b: 25,
        c: 25,
        d: 25
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(2);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 25,
          b: 25,
          c: 25,
          d: 25
        },
        expect.objectContaining({ isUserInteraction: false })
      );
    });

    test("should be called once per layout change", async () => {
      setElementBoundsFunction((element) => {
        switch (element.id) {
          case "group": {
            return new DOMRect(0, 0, 110, 50);
          }
          case "a": {
            return new DOMRect(0, 0, 50, 50);
          }
          case "b": {
            return new DOMRect(50, 0, 10, 50);
          }
          case "c": {
            return new DOMRect(60, 0, 50, 50);
          }
        }
      });

      const onLayoutChange = vi.fn();
      const onLayoutChanged = vi.fn();

      render(
        <Group
          id="group"
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" defaultSize={50} />
          <Separator id="b" />
          <Panel id="c" defaultSize={50} />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 50,
        c: 50
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 50,
          c: 50
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      onLayoutChange.mockReset();
      onLayoutChanged.mockReset();

      // Simulate a drag from the draggable element to the target area
      await moveSeparator(25);

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 75,
        c: 25
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 75,
          c: 25
        },
        expect.objectContaining({ isUserInteraction: true })
      );

      onLayoutChange.mockReset();
      onLayoutChanged.mockReset();

      // Move the pointer a bit, but not enough to impact the layout
      await moveSeparator(0.0001);

      expect(onLayoutChange).not.toHaveBeenCalled();
      expect(onLayoutChanged).not.toHaveBeenCalled();
    });

    // See github.com/bvaughn/react-resizable-panels/issues/851
    test("should report a double-click reset as a user interaction", () => {
      setElementBoundsFunction((element) => {
        switch (element.id) {
          case "a": {
            return new DOMRect(0, 0, 50, 50);
          }
          case "separator": {
            return new DOMRect(50, 0, 0, 50);
          }
          case "b": {
            return new DOMRect(50, 0, 50, 50);
          }
        }
        if (element.hasAttribute("data-group")) {
          return new DOMRect(0, 0, 100, 50);
        }
      });

      const onLayoutChanged = vi.fn();

      const { container } = render(
        <Group
          defaultLayout={{ a: 50, b: 50 }}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel defaultSize="30%" id="a" />
          <Separator id="separator" />
          <Panel id="b" />
        </Group>
      );

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 50,
          b: 50
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      const separator = container.querySelector("#separator")!;
      fireEvent.dblClick(separator, { clientX: 50, clientY: 25 });

      expect(onLayoutChanged).toHaveBeenCalledTimes(2);
      expect(onLayoutChanged).toHaveBeenLastCalledWith(
        {
          a: 30,
          b: 70
        },
        expect.objectContaining({ isUserInteraction: true })
      );
    });

    test("should be called in response to imperative API", async () => {
      const onLayoutChange = vi.fn();
      const onLayoutChanged = vi.fn();

      const groupRef = createRef<GroupImperativeHandle>();

      const { rerender } = render(
        <Group
          groupRef={groupRef}
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      );

      onLayoutChange.mockReset();
      onLayoutChanged.mockReset();

      groupRef.current?.setLayout({ a: 25, b: 75 });

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChange).toHaveBeenCalledWith({
        a: 25,
        b: 75
      });

      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledWith(
        {
          a: 25,
          b: 75
        },
        expect.objectContaining({ isUserInteraction: false })
      );

      rerender(
        <Group
          onLayoutChange={onLayoutChange}
          onLayoutChanged={onLayoutChanged}
        >
          <Panel id="a" />
          <Panel id="b" />
        </Group>
      );

      expect(onLayoutChange).toHaveBeenCalledTimes(1);
      expect(onLayoutChanged).toHaveBeenCalledTimes(1);
    });
  });

  describe("invariants", () => {
    test("duplicate panel ids", () => {
      // This is allowed
      render(
        <Group>
          <Panel id="foo" />
          <Separator id="foo" />
          <Panel id="bar" />
        </Group>
      );

      // This is not allowed
      expect(() =>
        render(
          <Group>
            <Panel id="foo" />
            <Panel id="foo" />
          </Group>
        )
      ).toThrow('Panel ids must be unique; id "foo" was used more than once');
    });

    test("duplicate separator ids", () => {
      expect(() =>
        render(
          <Group>
            <Panel id="left" />
            <Separator id="foo" />
            <Panel id="center" />
            <Separator id="foo" />
            <Panel id="right" />
          </Group>
        )
      ).toThrow(
        'Separator ids must be unique; id "foo" was used more than once'
      );
    });
  });

  describe("HTML attributes", () => {
    test("should expose explicit id and testid", () => {
      const { container } = render(<Group id="group" />);

      const group = container.querySelector("[data-group]");
      assert(group);

      expect(group.getAttribute("data-testid")).toBe("group");
      expect(group.getAttribute("id")).toBe("group");
    });

    test("should not expose a generated id as testid", () => {
      const { container } = render(<Group />);

      const group = container.querySelector("[data-group]");
      assert(group);

      expect(group.hasAttribute("data-testid")).toBe(false);
      expect(group.hasAttribute("id")).toBe(true);
    });

    test("should prefer an explicit testid over the id", () => {
      const { container, rerender } = render(
        <Group data-testid="testid" id="group" />
      );

      const group = container.querySelector("[data-group]");
      assert(group);

      expect(group.getAttribute("data-testid")).toBe("testid");
      expect(group.getAttribute("id")).toBe("group");

      rerender(<Group data-testid="testid" />);

      expect(group.getAttribute("data-testid")).toBe("testid");
    });

    test("should pass through ...rest attributes", () => {
      const { container } = render(<Group data-foo="abc" data-bar="123" />);

      const group = container.querySelector("[data-group]");
      assert(group);

      expect(group.getAttribute("data-foo")).toBe("abc");
      expect(group.getAttribute("data-bar")).toBe("123");
    });

    test("problematic styles should be suppressed", () => {
      const { container } = render(
        <Group
          style={{
            display: "block",
            flexDirection: "column",
            flexWrap: "wrap"
          }}
        />
      );

      const group = container.querySelector("[data-group]") as HTMLElement;

      expect(group.style.display).toBe("flex");
      expect(group.style.flexDirection).toBe("row");
      expect(group.style.flexWrap).toBe("nowrap");
    });
  });

  describe("fractional flex-grow", () => {
    function mockFlexGrowSizes(groupSize: number) {
      setElementBoundsFunction((element: HTMLElement) => {
        if (element.id === "group") {
          return new DOMRect(0, 0, groupSize, 50);
        } else if (element.hasAttribute("data-panel")) {
          // Like flex items: a basis (if any), plus a share of the space left over by flex-grow
          // (which is only the fraction of it that the flex-grow values add up to, if they add up to less than 1)
          const panels = Array.from(
            element.parentElement!.querySelectorAll<HTMLElement>(
              ":scope > [data-panel]"
            )
          );
          const basis = (panel: HTMLElement) =>
            parseFloat(panel.style.flexBasis) || 0;
          const grow = (panel: HTMLElement) =>
            parseFloat(panel.style.flexGrow) || 0;
          const free =
            groupSize - panels.reduce((sum, panel) => sum + basis(panel), 0);
          const total = Math.max(
            1,
            panels.reduce((sum, panel) => sum + grow(panel), 0)
          );
          const size = basis(element) + (grow(element) / total) * free;
          return new DOMRect(0, 0, size, 50);
        }
      });
    }

    test("measures the group's size after a panel is removed (while the others still fill a fraction of it)", () => {
      mockFlexGrowSizes(600);

      const groupRef = createRef<GroupImperativeHandle>();
      const ui = (panelIds: string[]) => (
        <Group groupRef={groupRef} id="group">
          {panelIds.map((id) => (
            <Panel id={id} key={id} maxSize={id === "a" ? 220 : undefined} />
          ))}
        </Group>
      );

      const { rerender } = render(ui(["a", "b", "c"]));
      expect(groupRef.current!.getLayout()).toEqual({
        a: 33.333,
        b: 33.334,
        c: 33.333
      });

      rerender(ui(["a", "b"]));
      expect(groupRef.current!.getLayout()).toEqual({ a: 36.667, b: 63.333 });
    });

    test("doesn't scale a pixel sized panel's size when the default layout doesn't match the panels", () => {
      mockFlexGrowSizes(1000);

      // jsdom has no default for flex-grow (which is 0 in browsers)
      const getComputedStyle = window.getComputedStyle.bind(window);
      const spy = vi
        .spyOn(window, "getComputedStyle")
        .mockImplementation((element, pseudo) => {
          const style = getComputedStyle(element, pseudo);
          return new Proxy(style, {
            get: (target, property) =>
              property === "flexGrow"
                ? target.flexGrow || "0"
                : Reflect.get(target, property)
          });
        });

      const groupRef = createRef<GroupImperativeHandle>();
      const axisSizes: number[] = [];
      const unsubscribe = subscribeToMountedAxis("group", () => {
        axisSizes.push(getMountedAxisState("group")!.axisSize);
      });

      try {
        render(
          <Group
            defaultLayout={{ a: 30, b: 20, x: 50 }}
            groupRef={groupRef}
            id="group"
          >
            <Panel id="a" />
            <Panel id="b" />
            <Panel defaultSize={200} id="c" />
          </Group>
        );
      } finally {
        unsubscribe();
        spy.mockRestore();
      }

      // The first measurement is of the panels' sizes (the basis of c, and the fraction of the rest that a and b fill)
      expect(axisSizes[0]).toBeCloseTo(600.4, 1);
    });
  });
});
