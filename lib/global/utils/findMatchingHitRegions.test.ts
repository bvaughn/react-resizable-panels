// @vitest-environment jsdom

import { describe, expect, onTestFinished, test, vi } from "vitest";
import { mountAxis } from "../mountAxis";
import { getMountedAxes, type MountedAxes } from "../mutable-state/axes";
import { mockGroup, type MockGroup } from "../test/mockGroup";
import { mockPointerEvent } from "../test/mockPointerEvent";
import { findMatchingHitRegions } from "./findMatchingHitRegions";

describe("findMatchingHitRegions", () => {
  function mountGroup(group: MockGroup) {
    document.body.appendChild(group.element);
    const unmount = mountAxis(group);
    onTestFinished(() => {
      unmount();
      group.element.remove();
    });
  }

  function serialize(
    event: PointerEvent,
    mountedGroups: MountedAxes,
    ownerDocument: Document = document
  ) {
    const hitRegions = findMatchingHitRegions(
      event,
      mountedGroups,
      ownerDocument
    );

    return JSON.stringify(
      hitRegions.map((region) => ({
        panels: region.items.map((panel) => panel.id),
        rect: `${region.rect.x},${region.rect.y} ${region.rect.width} x ${region.rect.height}`,
        separator: region.separator?.id
      })),
      null,
      2
    );
  }

  test("empty groups", () => {
    mountGroup(mockGroup(new DOMRect(0, 0, 10, 50)));

    expect(
      serialize(mockPointerEvent(), getMountedAxes())
    ).toMatchInlineSnapshot(`"[]"`);
  });

  test("group with no separator", () => {
    const group = mockGroup(new DOMRect(0, 0, 100, 50));
    group.addPanel(new DOMRect(0, 0, 50, 50), "left");
    group.addPanel(new DOMRect(50, 0, 50, 50), "right");
    mountGroup(group);

    expect(serialize(mockPointerEvent({ clientX: 50 }), getMountedAxes()))
      .toMatchInlineSnapshot(`
        "[
          {
            "panels": [
              "group-1-left",
              "group-1-right"
            ],
            "rect": "45,0 10 x 50"
          }
        ]"
      `);
  });

  test("group with separator", () => {
    const group = mockGroup(new DOMRect(0, 0, 1200, 50));
    group.addPanel(new DOMRect(0, 0, 50, 50), "left");
    group.addSeparator(new DOMRect(50, 0, 20, 50), "separator");
    group.addPanel(new DOMRect(70, 0, 50, 50), "right");
    mountGroup(group);

    expect(serialize(mockPointerEvent({ clientX: 60 }), getMountedAxes()))
      .toMatchInlineSnapshot(`
        "[
          {
            "panels": [
              "group-1-left",
              "group-1-right"
            ],
            "rect": "50,0 20 x 50",
            "separator": "group-1-separator"
          }
        ]"
      `);
  });

  test("nested groups", () => {
    const outerGroup = mockGroup(new DOMRect(0, 0, 100, 50));
    outerGroup.addPanel(new DOMRect(0, 0, 50, 50), "left");
    outerGroup.addPanel(new DOMRect(50, 0, 50, 50), "right");
    mountGroup(outerGroup);

    const innerGroup = mockGroup(new DOMRect(0, 0, 50, 50), {
      orientation: "vertical"
    });
    innerGroup.addPanel(new DOMRect(0, 0, 50, 25), "top");
    innerGroup.addPanel(new DOMRect(0, 25, 50, 25), "bottom");
    mountGroup(innerGroup);

    expect(
      serialize(
        mockPointerEvent({ clientX: 50, clientY: 25 }),
        getMountedAxes()
      )
    ).toMatchInlineSnapshot(`
      "[
        {
          "panels": [
            "group-1-left",
            "group-1-right"
          ],
          "rect": "45,0 10 x 50"
        },
        {
          "panels": [
            "group-2-top",
            "group-2-bottom"
          ],
          "rect": "0,20 50 x 10"
        }
      ]"
    `);
  });

  test("should skip groups in a different document (e.g. a popup window)", () => {
    const group = mockGroup(new DOMRect(0, 0, 100, 50));
    group.addPanel(new DOMRect(0, 0, 50, 50), "left");
    group.addPanel(new DOMRect(50, 0, 50, 50), "right");
    mountGroup(group);

    const otherDocument = document.implementation.createHTMLDocument();

    expect(
      serialize(
        mockPointerEvent({ clientX: 50 }),
        getMountedAxes(),
        otherDocument
      )
    ).toMatchInlineSnapshot(`"[]"`);
  });

  test("skips detached groups until they are reattached", () => {
    const group = mockGroup(new DOMRect(0, 0, 100, 50));
    group.addPanel(new DOMRect(0, 0, 50, 50), "left");
    group.addPanel(new DOMRect(50, 0, 50, 50), "right");
    mountGroup(group);

    const event = mockPointerEvent({ clientX: 50 });
    const measure = vi.spyOn(group.element, "getBoundingClientRect");
    group.element.remove();
    expect(findMatchingHitRegions(event, getMountedAxes(), document)).toEqual(
      []
    );
    expect(measure).not.toHaveBeenCalled();

    document.body.appendChild(group.element);
    expect(
      findMatchingHitRegions(event, getMountedAxes(), document)
    ).toHaveLength(1);
  });

  test("should skip disabled groups", () => {
    const group = mockGroup(new DOMRect(0, 0, 100, 50), { disabled: true });
    group.addPanel(new DOMRect(0, 0, 50, 50), "left");
    group.addPanel(new DOMRect(50, 0, 50, 50), "right");
    mountGroup(group);

    expect(serialize(mockPointerEvent({ clientX: 50 }), getMountedAxes()))
      .toMatchInlineSnapshot(`
      "[]"
    `);
  });

  test("should not measure items or separators of groups the pointer is not near", () => {
    const group = mockGroup(new DOMRect(0, 0, 100, 50));
    group.addPanel(new DOMRect(0, 0, 50, 50), "left");
    group.addSeparator(new DOMRect(50, 0, 0, 50), "separator");
    group.addPanel(new DOMRect(50, 0, 50, 50), "right");
    mountGroup(group);

    const spies = [
      ...group.items.map(({ element }) =>
        vi.spyOn(element, "getBoundingClientRect")
      ),
      ...group.separators.map(({ element }) =>
        vi.spyOn(element, "getBoundingClientRect")
      )
    ];

    expect(
      serialize(
        mockPointerEvent({ clientX: 50, clientY: 100 }),
        getMountedAxes()
      )
    ).toMatchInlineSnapshot(`"[]"`);

    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }

    // Sanity check: the same boundary should match when the pointer is near the group
    expect(
      JSON.parse(
        serialize(
          mockPointerEvent({ clientX: 50, clientY: 25 }),
          getMountedAxes()
        )
      )
    ).toHaveLength(1);
  });

  test("should match expanded hit regions that extend past the edge of the group", () => {
    // A narrow vertical group; the boundary between its panels is expanded to the minimum hit target size,
    // which extends past the left/right edges of the group
    const group = mockGroup(new DOMRect(0, 0, 4, 100), {
      orientation: "vertical"
    });
    group.addPanel(new DOMRect(0, 0, 4, 50), "top");
    group.addPanel(new DOMRect(0, 50, 4, 50), "bottom");
    mountGroup(group);

    expect(
      serialize(
        mockPointerEvent({ clientX: -2, clientY: 50 }),
        getMountedAxes()
      )
    ).toMatchInlineSnapshot(`
      "[
        {
          "panels": [
            "group-1-top",
            "group-1-bottom"
          ],
          "rect": "-3,45 10 x 10"
        }
      ]"
    `);
  });
});
