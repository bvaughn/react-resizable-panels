// @vitest-environment jsdom

import { act, render, renderHook } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, test, vi } from "vitest";
import { setDefaultElementBounds } from "../../shared/utils/test/mockBoundingClientRect";
import { Panel } from "../components/Panel";
import { getStorageKey } from "../utils/getStorageKey";
import { Group } from "../components/Group";
import type { LegacyLayout } from "../utils/readLegacyLayout";
import {
  type GroupImperativeHandle,
  type Layout,
  type LayoutStorage
} from "../types";
import { useDefaultLayout } from "./useDefaultLayout";

describe("useDefaultLayout", () => {
  describe("modern onLayoutChanged prop", () => {
    test("should read/write from the provided Storage API", () => {
      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          id: "test-group-id",
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.getItem).toHaveBeenCalled();
      expect(storage.getItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id"
      );
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChanged(
        {
          bar: 35,
          baz: 65
        },
        { isUserInteraction: false }
      );
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id",
        JSON.stringify({
          bar: 35,
          baz: 65
        })
      );
    });

    test("should ignore debounce param when using onLayoutChanged", () => {
      vi.useFakeTimers();

      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          debounceSaveMs: 150,
          id: "test-group-id",
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChanged(
        {
          bar: 35,
          baz: 65
        },
        { isUserInteraction: false }
      );

      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id",
        JSON.stringify({
          bar: 35,
          baz: 65
        })
      );
    });

    // See github.com/bvaughn/react-resizable-panels/pull/540
    describe("should ignore temporarily invalid layouts", () => {
      test("on mount (ids mismatch)", () => {
        const groupRef = createRef<GroupImperativeHandle>();

        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        render(
          <Group
            defaultLayout={{
              left: 20,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="before" />
            <Panel id="after" />
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "after": 50,
        "before": 50,
      }
    `);
      });

      test("on mount (num panels mismatch)", () => {
        const groupRef = createRef<GroupImperativeHandle>();

        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        render(
          <Group
            defaultLayout={{
              left: 20,
              middle: 30,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="left" />
            <Panel id="right" />
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "left": 50,
        "right": 50,
      }
    `);
      });

      test("after update (num panels mismatch)", () => {
        const groupRef = createRef<GroupImperativeHandle>();

        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        const { rerender } = render(
          <Group
            defaultLayout={{
              left: 20,
              middle: 30,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="left" />
            <Panel id="middle" />
            <Panel id="right" />
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "left": 20,
        "middle": 30,
        "right": 50,
      }
    `);

        rerender(
          <Group
            defaultLayout={{
              left: 20,
              middle: 30,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="left">left</Panel>
            <Panel id="right">right</Panel>
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "left": 50,
        "right": 50,
      }
    `);
      });
    });

    test("should save separate layouts per panel group when panelIds param is present", () => {
      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          id: "test-group-id",
          panelIds: ["foo", "bar"],
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.getItem).toHaveBeenCalled();
      expect(storage.getItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id:foo:bar"
      );
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChanged(
        {
          foo: 35,
          bar: 65
        },
        { isUserInteraction: false }
      );
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id:foo:bar",
        JSON.stringify({
          foo: 35,
          bar: 65
        })
      );

      // This test verifies two things:
      // 1. Panel layout is saved separately
      // 2. Panel ids in the Layout are prioritized over those in the prop
      result.current.onLayoutChanged(
        {
          foo: 25,
          bar: 55,
          baz: 20
        },
        { isUserInteraction: false }
      );
      expect(storage.setItem).toHaveBeenCalledTimes(2);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id:foo:bar:baz",
        JSON.stringify({
          foo: 25,
          bar: 55,
          baz: 20
        })
      );
    });

    test.each([[["10", "2"]], [["sidebar", "2"]]])(
      "should restore saved layouts when panel ids include integer-like strings (%j)",
      ([firstId, secondId]) => {
        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        const map = new Map<string, string>();
        const storage: LayoutStorage = {
          getItem: (key) => map.get(key) ?? null,
          setItem: (key, value) => map.set(key, value)
        };

        function Example() {
          const { defaultLayout, onLayoutChanged } = useDefaultLayout({
            id: "test-group-id",
            panelIds: [firstId, secondId],
            storage
          });

          return (
            <Group
              defaultLayout={defaultLayout}
              groupRef={groupRef}
              onLayoutChanged={onLayoutChanged}
            >
              <Panel id={firstId} />
              <Panel id={secondId} />
            </Group>
          );
        }

        const groupRef = createRef<GroupImperativeHandle>();

        const { unmount } = render(<Example />);

        act(() => {
          groupRef.current?.setLayout({ [firstId]: 30, [secondId]: 70 });
        });

        unmount();

        render(<Example />);

        expect(groupRef.current?.getLayout()).toEqual({
          [firstId]: 30,
          [secondId]: 70
        });
      }
    );

    test("should ignore invalid layouts (panel ids mismatch)", () => {
      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      const groupRef = createRef<GroupImperativeHandle>();

      render(
        <Group
          defaultLayout={{
            foo: 40,
            bar: 60
          }}
          groupRef={groupRef}
        >
          <Panel id="bar" defaultSize="30%" />
          <Panel id="baz" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "bar": 30,
        "baz": 70,
      }
    `);
    });

    // See https://github.com/bvaughn/react-resizable-panels/issues/656
    test("should support out-of-order panel ids", () => {
      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      const groupRef = createRef<GroupImperativeHandle>();

      render(
        <Group
          defaultLayout={{
            bottom: 50,
            middle: 30,
            top: 20
          }}
          groupRef={groupRef}
        >
          <Panel id="top" defaultSize="30%" />
          <Panel id="middle" />
          <Panel id="bottom" defaultSize="30%" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "bottom": 50,
        "middle": 30,
        "top": 20,
      }
    `);
    });

    // See github.com/bvaughn/react-resizable-panels/pull/716
    test("should ignore non-user interactions", () => {
      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          id: "test-group-id",
          onlySaveAfterUserInteractions: true,
          storage
        })
      );

      result.current.onLayoutChanged(
        {
          bar: 35,
          baz: 65
        },
        { isUserInteraction: false }
      );
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChanged(
        {
          bar: 35,
          baz: 65
        },
        { isUserInteraction: true }
      );
      expect(storage.setItem).toHaveBeenCalledTimes(1);
    });

    // See github.com/bvaughn/react-resizable-panels/issues/720
    test("should save the requested layout rather than the validated layout", () => {
      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          id: "test-group-id",
          storage
        })
      );

      result.current.onLayoutChanged(
        {
          bar: 25,
          baz: 75
        },
        {
          isUserInteraction: false,
          requestedLayout: {
            bar: 10,
            baz: 90
          }
        }
      );
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id",
        JSON.stringify({
          bar: 10,
          baz: 90
        })
      );
    });
  });

  describe("legacy onLayoutChange prop", () => {
    test("should read/write from the provided Storage API", () => {
      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          debounceSaveMs: 0,
          id: "test-group-id",
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.getItem).toHaveBeenCalled();
      expect(storage.getItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id"
      );
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChange({
        bar: 35,
        baz: 65
      });
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id",
        JSON.stringify({
          bar: 35,
          baz: 65
        })
      );
    });

    test("should support debounced write", () => {
      vi.useFakeTimers();

      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          debounceSaveMs: 150,
          id: "test-group-id",
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChange({
        bar: 35,
        baz: 65
      });
      expect(storage.setItem).not.toHaveBeenCalled();

      vi.advanceTimersByTime(149);
      expect(storage.setItem).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id",
        JSON.stringify({
          bar: 35,
          baz: 65
        })
      );
    });

    test("should override pending debounce with newer value", () => {
      vi.useFakeTimers();

      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          debounceSaveMs: 150,
          id: "test-group-id",
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChange({
        bar: 35,
        baz: 65
      });
      expect(storage.setItem).not.toHaveBeenCalled();

      vi.advanceTimersByTime(149);
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChange({
        bar: 25,
        baz: 75
      });

      vi.advanceTimersByTime(149);
      expect(storage.setItem).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id",
        JSON.stringify({
          bar: 25,
          baz: 75
        })
      );
    });

    test("should cancel pending debounced write on unmount", () => {
      vi.useFakeTimers();

      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result, unmount } = renderHook(() =>
        useDefaultLayout({
          debounceSaveMs: 150,
          id: "test-group-id",
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChange({
        bar: 35,
        baz: 65
      });
      expect(storage.setItem).not.toHaveBeenCalled();

      vi.advanceTimersByTime(149);
      expect(storage.setItem).not.toHaveBeenCalled();

      unmount();

      vi.advanceTimersByTime(100);
      expect(storage.setItem).not.toHaveBeenCalled();
    });

    // See github.com/bvaughn/react-resizable-panels/pull/540
    describe("should ignore temporarily invalid layouts", () => {
      test("on mount (ids mismatch)", () => {
        const groupRef = createRef<GroupImperativeHandle>();

        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        render(
          <Group
            defaultLayout={{
              left: 20,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="before" />
            <Panel id="after" />
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "after": 50,
        "before": 50,
      }
    `);
      });

      test("on mount (num panels mismatch)", () => {
        const groupRef = createRef<GroupImperativeHandle>();

        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        render(
          <Group
            defaultLayout={{
              left: 20,
              middle: 30,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="left" />
            <Panel id="right" />
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "left": 50,
        "right": 50,
      }
    `);
      });

      test("after update (num panels mismatch)", () => {
        const groupRef = createRef<GroupImperativeHandle>();

        setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

        const { rerender } = render(
          <Group
            defaultLayout={{
              left: 20,
              middle: 30,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="left" />
            <Panel id="middle" />
            <Panel id="right" />
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "left": 20,
        "middle": 30,
        "right": 50,
      }
    `);

        rerender(
          <Group
            defaultLayout={{
              left: 20,
              middle: 30,
              right: 50
            }}
            groupRef={groupRef}
          >
            <Panel id="left">left</Panel>
            <Panel id="right">right</Panel>
          </Group>
        );

        expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "left": 50,
        "right": 50,
      }
    `);
      });
    });

    test("should save separate layouts per panel group when panelIds param is present", () => {
      const storage: LayoutStorage = {
        getItem: vi.fn(() => null),
        setItem: vi.fn()
      };

      const { result } = renderHook(() =>
        useDefaultLayout({
          debounceSaveMs: 0,
          id: "test-group-id",
          panelIds: ["foo", "bar"],
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
      expect(storage.getItem).toHaveBeenCalled();
      expect(storage.getItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id:foo:bar"
      );
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChange({
        foo: 35,
        bar: 65
      });
      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id:foo:bar",
        JSON.stringify({
          foo: 35,
          bar: 65
        })
      );

      // This test verifies two things:
      // 1. Panel layout is saved separately
      // 2. Panel ids in the Layout are prioritized over those in the prop
      result.current.onLayoutChange({
        foo: 25,
        bar: 55,
        baz: 20
      });
      expect(storage.setItem).toHaveBeenCalledTimes(2);
      expect(storage.setItem).toHaveBeenCalledWith(
        "react-resizable-panels:test-group-id:foo:bar:baz",
        JSON.stringify({
          foo: 25,
          bar: 55,
          baz: 20
        })
      );
    });

    test("should ignore invalid layouts (panel ids mismatch)", () => {
      setDefaultElementBounds(new DOMRect(0, 0, 100, 50));

      const groupRef = createRef<GroupImperativeHandle>();

      render(
        <Group
          defaultLayout={{
            foo: 40,
            bar: 60
          }}
          groupRef={groupRef}
        >
          <Panel id="bar" defaultSize="30%" />
          <Panel id="baz" />
        </Group>
      );

      expect(groupRef.current?.getLayout()).toMatchInlineSnapshot(`
      {
        "bar": 30,
        "baz": 70,
      }
    `);
    });
  });

  // Test edge case where users spread the result of this method
  test("should only write once if both onLayoutChange and onLayoutChanged props are used", () => {
    vi.useFakeTimers();

    const storage: LayoutStorage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn()
    };

    const { result } = renderHook(() =>
      useDefaultLayout({
        debounceSaveMs: 150,
        id: "test-group-id",
        storage
      })
    );

    expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
    expect(storage.setItem).not.toHaveBeenCalled();

    result.current.onLayoutChange({
      bar: 35,
      baz: 65
    });
    result.current.onLayoutChanged(
      {
        bar: 35,
        baz: 65
      },
      { isUserInteraction: false }
    );

    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.setItem).toHaveBeenCalledWith(
      "react-resizable-panels:test-group-id",
      JSON.stringify({
        bar: 35,
        baz: 65
      })
    );

    vi.advanceTimersByTime(150);

    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["invalid JSON", "{not json"],
    ["null", "null"],
    ["a number", "5"],
    ["an array", "[25,75]"],
    ["an object with non-numeric sizes", '{"left":"25","right":75}'],
    ["an empty object", "{}"],
    ["an object with non-finite sizes", '{"left":1e999,"right":75}']
  ])("should ignore a stored value that is %s", (_, value) => {
    const storage: LayoutStorage = {
      getItem: vi.fn(() => value),
      setItem: vi.fn()
    };

    const { result } = renderHook(() =>
      useDefaultLayout({
        id: "test-group-id",
        storage
      })
    );

    expect(result.current.defaultLayout).toBeUndefined();
  });

  describe("legacy layout fallback", () => {
    function mockLayoutStorage({
      groupId,
      legacyLayout = {
        "left,right": {
          expandToSizes: {},
          layout: [50, 50]
        },
        "center,left,right": {
          expandToSizes: {},
          layout: [33, 33, 34]
        }
      },
      matchV3,
      matchV4,
      modernLayout = {
        left: 25,
        center: 35,
        right: 40
      },
      panelIds
    }: {
      groupId: string;
      legacyLayout?: LegacyLayout;
      matchV3?: boolean;
      matchV4?: boolean;
      modernLayout?: Layout;
      panelIds?: string[] | undefined;
    }) {
      const keyV3 = getStorageKey(groupId, []);
      const keyV4 = getStorageKey(groupId, panelIds ?? []);

      const storage: LayoutStorage = {
        getItem: vi.fn((key) => {
          if (matchV4 && key === keyV4) {
            return JSON.stringify(modernLayout);
          } else if (matchV3 && key === keyV3) {
            return JSON.stringify(legacyLayout);
          } else {
            return null;
          }
        }),
        setItem: vi.fn()
      };

      return {
        keyV3,
        keyV4,
        storage
      };
    }

    describe("with panel ids prop", () => {
      test("skips mismatched legacy layout", () => {
        const { keyV3, keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          matchV3: true,
          panelIds: ["left", "center"]
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            panelIds: ["left", "center"],
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.getItem).toHaveBeenCalledWith(keyV3);
        expect(storage.setItem).not.toHaveBeenCalled();
      });

      test("returns matching legacy layout", () => {
        const { keyV3, keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          matchV3: true,
          panelIds: ["left", "right"]
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            panelIds: ["left", "right"],
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`
          {
            "left": 50,
            "right": 50,
          }
        `);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.getItem).toHaveBeenCalledWith(keyV3);
        expect(storage.setItem).not.toHaveBeenCalled();
      });

      test("returns matching legacy layout when panel ids are not in alphabetical order", () => {
        // Version 3 keyed layouts by sorted panel ids, but saved sizes in panel order
        const { keyV3, keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          legacyLayout: {
            "center,left,right": {
              expandToSizes: {},
              layout: [20, 50, 30]
            }
          },
          matchV3: true,
          panelIds: ["left", "center", "right"]
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            panelIds: ["left", "center", "right"],
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`
          {
            "center": 50,
            "left": 20,
            "right": 30,
          }
        `);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.getItem).toHaveBeenCalledWith(keyV3);
        expect(storage.setItem).not.toHaveBeenCalled();
      });

      test("returns matching legacy layout when panel ids differ in case", () => {
        // Version 3 sorted with localeCompare ("main,Sidebar"), not by code unit ("Sidebar,main")
        const { storage } = mockLayoutStorage({
          groupId: "test-group-id",
          legacyLayout: {
            "main,Sidebar": {
              expandToSizes: {},
              layout: [30, 70]
            }
          },
          matchV3: true,
          panelIds: ["Sidebar", "main"]
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            panelIds: ["Sidebar", "main"],
            storage
          })
        );

        expect(result.current.defaultLayout).toEqual({
          Sidebar: 30,
          main: 70
        });
      });

      test("prefers matching modern layouts if both are present", () => {
        const { keyV3, keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          matchV3: true,
          matchV4: true,
          panelIds: ["left", "center", "right"]
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            panelIds: ["left", "center", "right"],
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`
          {
            "center": 35,
            "left": 25,
            "right": 40,
          }
        `);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.getItem).not.toHaveBeenCalledWith(keyV3);
        expect(storage.setItem).not.toHaveBeenCalled();
      });
    });

    describe("without panel ids prop", () => {
      test("skips mismatched legacy layout", () => {
        const { keyV3, keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          matchV3: true
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`undefined`);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.getItem).toHaveBeenCalledWith(keyV3);
        expect(storage.setItem).not.toHaveBeenCalled();
      });

      test("returns matching legacy layout", () => {
        const { keyV3, keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          legacyLayout: {
            "center,right": {
              expandToSizes: {},
              layout: [50, 50]
            }
          },
          matchV3: true
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`
          {
            "center": 50,
            "right": 50,
          }
        `);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.getItem).toHaveBeenCalledWith(keyV3);
        expect(storage.setItem).not.toHaveBeenCalled();
      });

      test("prefers matching modern layouts if both are present", () => {
        const { keyV4, storage } = mockLayoutStorage({
          groupId: "test-group-id",
          matchV3: true,
          matchV4: true
        });

        const { result } = renderHook(() =>
          useDefaultLayout({
            id: "test-group-id",
            storage
          })
        );

        expect(result.current.defaultLayout).toMatchInlineSnapshot(`
          {
            "center": 35,
            "left": 25,
            "right": 40,
          }
        `);
        expect(storage.getItem).toHaveBeenCalledWith(keyV4);
        expect(storage.setItem).not.toHaveBeenCalled();
      });
    });

    test("updates persisted modern layout", () => {
      const { keyV3, keyV4, storage } = mockLayoutStorage({
        groupId: "test-group-id",
        matchV3: true,
        panelIds: ["left", "right"]
      });

      const { result } = renderHook(() =>
        useDefaultLayout({
          id: "test-group-id",
          panelIds: ["left", "right"],
          storage
        })
      );

      expect(result.current.defaultLayout).toMatchInlineSnapshot(`
        {
          "left": 50,
          "right": 50,
        }
      `);
      expect(storage.getItem).toHaveBeenCalledWith(keyV4);
      expect(storage.getItem).toHaveBeenCalledWith(keyV3);
      expect(storage.setItem).not.toHaveBeenCalled();

      result.current.onLayoutChanged(
        {
          left: 35,
          right: 65
        },
        { isUserInteraction: false }
      );

      expect(storage.setItem).toHaveBeenCalledTimes(1);
      expect(storage.setItem).toHaveBeenCalledWith(
        keyV4,
        JSON.stringify({
          left: 35,
          right: 65
        })
      );
    });
  });
});
