"use client";

import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from "react";
import { calculateItemConstraints } from "../../global/dom/calculateItemConstraints";
import { mountAxis } from "../../global/mountAxis";
import {
  getMountedAxisState,
  getRegisteredAxis,
  subscribeToMountedAxis,
  updateMountedAxis
} from "../../global/mutable-state/axes";
import { getInteractionState } from "../../global/mutable-state/interactions";
import type {
  RegisteredResizeAxis,
  RegisteredResizeItem,
  RegisteredSeparator
} from "../../global/types";
import { calculateSeparatorToItems } from "../../global/dom/calculateSeparatorToItems";
import { layoutsEqual } from "../../global/utils/layoutsEqual";
import { recordAxisLayoutChange } from "../../global/utils/recordAxisLayoutChange";
import { useForceUpdate } from "../../shared/hooks/useForceUpdate";
import { useId } from "../../shared/hooks/useId";
import { useIsAxisResizing } from "../../shared/hooks/useIsAxisResizing";
import { useIsLayoutPending } from "../../shared/hooks/useIsLayoutPending";
import { useIsomorphicLayoutEffect } from "../../shared/hooks/useIsomorphicLayoutEffect";
import { GroupWarningPrefixContext } from "../../shared/contexts/GroupWarningPrefixContext";
import { ResizeAxesContext } from "../../shared/contexts/ResizeAxesContext";
import { useMergedRefs } from "../../shared/hooks/useMergedRefs";
import { useMemoizedLayoutCallbacks } from "../../shared/hooks/useMemoizedLayoutCallbacks";
import { useStableCallback } from "../../shared/hooks/useStableCallback";
import { notifyLayoutChange } from "../../shared/utils/notifyLayoutChange";
import { useStableObject } from "../../shared/hooks/useStableObject";
import { getTestId } from "../../shared/utils/getTestId";
import type {
  GroupProps,
  Layout,
  ParentGroup,
  SeparatorOverlayProps
} from "../types";
import { GroupContext } from "../contexts/GroupContext";
import { isInDocumentOrder } from "../utils/isInDocumentOrder";
import { isInOffsetOrder } from "../utils/isInOffsetOrder";
import { toFlexGrow } from "../utils/toFlexGrow";
import { ResizePreview } from "./ResizePreview";
import { sortByDocumentPosition } from "../utils/sortByDocumentPosition";
import { sortByElementOffset } from "../utils/sortByElementOffset";
import { ParentGroupContext } from "../contexts/ParentGroupContext";
import { useGroupImperativeHandle } from "../hooks/useGroupImperativeHandle";
import { useResizePreviews } from "../hooks/useResizePreviews";

function GroupComponent({
  children,
  className,
  defaultLayout,
  disableCursor,
  disabled,
  elementRef: elementRefProp,
  groupRef,
  id: idProp,
  onLayoutChange: onLayoutChangeUnstable,
  onLayoutChanged: onLayoutChangedUnstable,
  orientation = "horizontal",
  resizePreviewMode = "panel",
  resizeTargetMinimumSize = {
    coarse: 20,
    fine: 10
  },
  snapBehavior = "on-drag",
  style,
  ...rest
}: GroupProps) {
  const { onLayoutChangeStable, onLayoutChangedStable } =
    useMemoizedLayoutCallbacks<Layout>({
      initialLayout: {},
      layoutsEqual,
      onLayoutChange: onLayoutChangeUnstable,
      onLayoutChanged: onLayoutChangedUnstable
    });

  const id = useId(idProp);
  const warningPrefix =
    useContext(GroupWarningPrefixContext) ?? `Group "${id}"`;

  const [overlay, setOverlay] = useState<SeparatorOverlayProps>();

  const previews = useResizePreviews({
    groupId: id,
    resizePreviewMode
  });

  const resizeAxisIds = useMemo(() => [id], [id]);
  const isResizing = useIsAxisResizing(resizeAxisIds);
  const isLayoutPending = useIsLayoutPending(resizeAxisIds);

  const elementRef = useRef<HTMLDivElement | null>(null);

  const [panelOrSeparatorChangeSigil, forceUpdate] = useForceUpdate();

  // DOM order of registered Panels/Separators, as of the last time the Group was (re)mounted;
  // used to detect children that have been moved without re-registering (see below)
  const domOrderRef = useRef<HTMLElement[]>([]);

  const inMemoryValuesRef = useRef<{
    lastExpandedPanelSizes: RegisteredResizeAxis["mutableState"]["expandedItemSizes"];
    layouts: RegisteredResizeAxis["mutableState"]["layouts"];
    panels: RegisteredResizeItem[];
    separators: RegisteredSeparator[];
  }>({
    lastExpandedPanelSizes: {},
    layouts: {},
    panels: [],
    separators: []
  });

  const mergedRef = useMergedRefs(elementRef, elementRefProp);

  const imperativeGroupRef = useGroupImperativeHandle(id, groupRef);

  // Methods are delegated (rather than copied) because the imperative handle is populated during a layout effect
  const parentGroup = useMemo<ParentGroup>(
    () => ({
      getLayout: () => imperativeGroupRef.current.getLayout(),
      id,
      orientation,
      setLayout: (layout) => imperativeGroupRef.current.setLayout(layout)
    }),
    [id, imperativeGroupRef, orientation]
  );

  // TRICKY Don't read for state; it will always lag behind by one tick
  const getPanelStyles = useStableCallback(
    (groupId: string, panelId: string) => {
      const groupState = getMountedAxisState(groupId);
      if (groupState) {
        const size = groupState.layout[panelId];
        if (size !== undefined) {
          return { flexGrow: toFlexGrow(size) } satisfies CSSProperties;
        }

        // A panel that was just added isn't part of the layout yet; it starts out empty and grows once the layout is updated
        // (unless none of the panels have been laid out yet, in which case they share the group equally)
        const isLaidOut = Object.keys(groupState.layout).length > 0;
        return { flexGrow: isLaidOut ? 0 : 1 } satisfies CSSProperties;
      }

      // This is unexpected except for the initial mount (before the group has registered with the global store)
      const defaultSize = defaultLayout?.[panelId];
      if (defaultSize !== undefined) {
        return { flexGrow: toFlexGrow(defaultSize) } satisfies CSSProperties;
      }
    }
  );

  const stableProps = useStableObject({
    defaultLayout,
    disableCursor,
    resizeTargetMinimumSize,
    snapBehavior
  });

  const context = useMemo(
    () => ({
      get disableCursor() {
        return !!stableProps.disableCursor;
      },
      getPanelStyles,
      id,
      orientation,
      registerPanel: (panel: RegisteredResizeItem) => {
        const inMemoryValues = inMemoryValuesRef.current;
        inMemoryValues.panels = sortByElementOffset(orientation, [
          ...inMemoryValues.panels,
          panel
        ]);

        forceUpdate();

        return () => {
          inMemoryValues.panels = inMemoryValues.panels.filter(
            (current) => current !== panel
          );

          forceUpdate();
        };
      },
      registerOverlay: (props: SeparatorOverlayProps) => {
        setOverlay(props);

        return () => {
          setOverlay(undefined);
        };
      },
      registerSeparator: (separator: RegisteredSeparator) => {
        const inMemoryValues = inMemoryValuesRef.current;
        inMemoryValues.separators = sortByElementOffset(orientation, [
          ...inMemoryValues.separators,
          separator
        ]);

        forceUpdate();

        return () => {
          inMemoryValues.separators = inMemoryValues.separators.filter(
            (current) => current !== separator
          );

          forceUpdate();
        };
      },
      updatePanelProps: (
        panelId: string,
        { disabled }: { disabled: boolean | undefined }
      ) => {
        const inMemoryValues = inMemoryValuesRef.current;
        const panel = inMemoryValues.panels.find(
          (current) => current.id === panelId
        );
        if (!panel || panel.constraintProps.disabled === disabled) {
          return;
        }
        panel.constraintProps.disabled = disabled;

        const group = getRegisteredAxis(id);
        const groupState = getMountedAxisState(id);
        if (group && groupState) {
          updateMountedAxis(group, {
            ...groupState,
            derivedItemConstraints: calculateItemConstraints(
              group,
              groupState.axisSize
            )
          });
        }
      },
      updateSeparatorProps: (
        separatorId: string,
        {
          disabled,
          disableDoubleClick
        }: {
          disabled: boolean | undefined;
          disableDoubleClick: boolean | undefined;
        }
      ) => {
        const inMemoryValues = inMemoryValuesRef.current;
        const separator = inMemoryValues.separators.find(
          (current) => current.id === separatorId
        );
        if (separator) {
          separator.disabled = disabled;
          separator.disableDoubleClick = disableDoubleClick;
        }
      }
    }),
    [getPanelStyles, id, forceUpdate, orientation, stableProps]
  );

  const registeredGroupRef = useRef<RegisteredResizeAxis | null>(null);

  // Register Group and child Panels/Separators with global state
  // Listen to global state for drag state related to this Group
  useIsomorphicLayoutEffect(() => {
    const element = elementRef.current;
    if (element === null) {
      return;
    }

    const inMemoryValues = inMemoryValuesRef.current;

    // Keyed Panels/Separators can be moved without re-registering (e.g. reordered children),
    // so registration order may be stale; re-sort before deriving constraints from it.
    inMemoryValues.panels = sortByElementOffset(
      orientation,
      inMemoryValues.panels
    );
    inMemoryValues.separators = sortByElementOffset(
      orientation,
      inMemoryValues.separators
    );
    domOrderRef.current = sortByDocumentPosition([
      ...inMemoryValues.panels.map(({ element }) => element),
      ...inMemoryValues.separators.map(({ element }) => element)
    ]);

    // Guard against unexpected layout attribute ordering by pre-sorting panel ids/keys; see issues/656
    let preSortedDefaultLayout: Layout | undefined = undefined;
    if (stableProps.defaultLayout !== undefined) {
      if (
        Object.keys(stableProps.defaultLayout).length ===
        inMemoryValues.panels.length
      ) {
        preSortedDefaultLayout = {};
        for (const panel of inMemoryValues.panels) {
          const size = stableProps.defaultLayout[panel.id];
          if (size !== undefined) {
            preSortedDefaultLayout[panel.id] = size;
          }
        }
      }
    }

    const group: RegisteredResizeAxis = {
      disabled: !!disabled,
      element,
      id,
      mutableState: {
        defaultLayout: preSortedDefaultLayout,
        disableCursor: !!stableProps.disableCursor,
        expandedItemSizes: inMemoryValuesRef.current.lastExpandedPanelSizes,
        layouts: inMemoryValuesRef.current.layouts
      },
      orientation,
      items: inMemoryValues.panels,
      resizePreviewMode,
      get resizeTargetMinimumSize() {
        return stableProps.resizeTargetMinimumSize;
      },
      separators: inMemoryValues.separators,
      get snapBehavior() {
        return stableProps.snapBehavior;
      },
      warningPrefix
    };

    registeredGroupRef.current = group;

    const unmountGroup = mountAxis(group);

    const {
      defaultLayoutDeferred,
      derivedItemConstraints: derivedPanelConstraints,
      layout,
      requestedLayout
    } = getMountedAxisState(group.id, true);

    if (!defaultLayoutDeferred && derivedPanelConstraints.length > 0) {
      try {
        notifyLayoutChange({
          isCompleted: true,
          // Initial mount is not a user interaction (#716).
          isUserInteraction: false,
          layout,
          onLayoutChange: onLayoutChangeStable,
          onLayoutChanged: onLayoutChangedStable,
          requestedLayout
        });
      } catch (error) {
        // An effect that throws can't return a cleanup function, so unmount the group before re-throwing
        registeredGroupRef.current = null;
        unmountGroup();

        throw error;
      }
    }

    // Panels/Separators are sorted by their offsets, which may be stale if they swap places on screen without re-registering,
    // e.g. if the Group was mounted in a hidden DOM subtree (where every element has the same offset) and then shown within dir="rtl",
    // or if the direction changed after the Group was mounted.
    // Re-sort them (in place, since the registered Group shares these arrays) and refresh the state derived from their order,
    // since keyboard resizing (and the separator's ARIA values) depends on the order of the panels beside each separator.
    const resortIfOffsetOrderIsStale = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        // Elements in a hidden DOM subtree have no offsets to compare
        return;
      }

      const state = getMountedAxisState(id);
      if (
        !state ||
        (isInOffsetOrder(orientation, inMemoryValues.panels) &&
          isInOffsetOrder(orientation, inMemoryValues.separators))
      ) {
        return;
      }

      const { panels, separators } = inMemoryValues;
      panels.splice(
        0,
        panels.length,
        ...sortByElementOffset(orientation, panels)
      );
      separators.splice(
        0,
        separators.length,
        ...sortByElementOffset(orientation, separators)
      );

      updateMountedAxis(group, {
        ...state,
        derivedItemConstraints: calculateItemConstraints(group, state.axisSize),
        separatorToItems: calculateSeparatorToItems(group)
      });
    };

    // Check before keyboard resizing (which requires a focused separator) since a change in direction may not resize anything
    const onFocusIn = (event: FocusEvent) => {
      if (
        inMemoryValues.separators.some(
          (separator) => separator.element === event.target
        )
      ) {
        resortIfOffsetOrderIsStale();
      }
    };
    element.addEventListener("focusin", onFocusIn);

    const removeChangeEventListener = subscribeToMountedAxis(id, (event) => {
      const {
        defaultLayoutDeferred,
        derivedItemConstraints: derivedPanelConstraints,
        layout,
        requestedAxisSize,
        requestedLayout
      } = event.next;

      if (defaultLayoutDeferred || derivedPanelConstraints.length === 0) {
        // This indicates that the Group has not finished mounting yet
        // Likely because it has been rendered inside of a hidden DOM subtree
        // Ignore layouts in this case because they will not have been validated
        return;
      }

      // A deferred previous state has not been validated (and has no axis size) so nothing should be recorded from it
      const prev = event.prev?.defaultLayoutDeferred ? undefined : event.prev;

      recordAxisLayoutChange({
        derivedItemConstraints: derivedPanelConstraints,
        axis: group,
        layout,
        prevAxisSize: prev?.axisSize,
        prevItemConstraints: prev?.derivedItemConstraints,
        prevLayout: prev?.layout,
        requestedAxisSize,
        requestedLayout
      });

      if (event.prev?.defaultLayoutDeferred) {
        // The Group has just been shown (e.g. it was mounted in a hidden DOM subtree)
        resortIfOffsetOrderIsStale();
      }

      // Lastly notify layout-change(d) handlers of the update
      const interactionState = getInteractionState();
      const isCompleted =
        interactionState.state !== "active" ||
        !interactionState.hitRegions.some((region) => region.axis === group);
      notifyLayoutChange({
        isCompleted,
        isUserInteraction: event.isUserInteraction,
        layout,
        onLayoutChange: onLayoutChangeStable,
        onLayoutChanged: onLayoutChangedStable,
        requestedLayout
      });
    });

    return () => {
      registeredGroupRef.current = null;

      element.removeEventListener("focusin", onFocusIn);
      unmountGroup();
      removeChangeEventListener();
    };
  }, [
    disabled,
    id,
    onLayoutChangedStable,
    onLayoutChangeStable,
    orientation,
    panelOrSeparatorChangeSigil,
    resizePreviewMode,
    stableProps,
    warningPrefix
  ]);

  // Keyed Panels/Separators can be moved (e.g. reordered) without re-registering;
  // when that happens, remount the Group so their cached order is re-sorted.
  // This compares DOM order (rather than element offsets) because DOM order and visual order may differ,
  // e.g. "flex-direction: row-reverse" or CSS "order"; comparing against the offset-sorted order would never settle.
  // Additions and removals are handled by registration, so this only needs to check order.
  useIsomorphicLayoutEffect(() => {
    if (!isInDocumentOrder(domOrderRef.current)) {
      forceUpdate();
    }
  });

  // Not all props require re-registering the group;
  // Some can be updated after the group has been registered
  useEffect(() => {
    const registeredGroup = registeredGroupRef.current;
    if (registeredGroup) {
      registeredGroup.mutableState.defaultLayout = defaultLayout;
      registeredGroup.mutableState.disableCursor = !!disableCursor;
    }
  });

  return (
    <ParentGroupContext.Provider value={parentGroup}>
      <ResizeAxesContext.Provider value={resizeAxisIds}>
        <GroupContext.Provider value={context}>
          <div
            {...rest}
            className={className}
            data-group
            data-resizing={isResizing || isLayoutPending || undefined}
            data-testid={getTestId(rest, idProp)}
            id={id}
            ref={mergedRef}
            style={{
              height: "100%",
              width: "100%",
              overflow: "hidden",
              position:
                resizePreviewMode === "separator" ? "relative" : undefined,

              ...style,

              display: "flex",
              flexDirection: orientation === "horizontal" ? "row" : "column",
              flexWrap: "nowrap",

              // Inform the browser that the library is handling touch events for this element
              // but still allow users to scroll content within panels in the non-resizing direction
              // NOTE This is not an inherited style
              // See github.com/bvaughn/react-resizable-panels/issues/662
              touchAction: orientation === "horizontal" ? "pan-y" : "pan-x"
            }}
          >
            {children}
            {previews.map((preview) => (
              <ResizePreview
                key={preview.key}
                overlay={overlay}
                preview={preview}
              />
            ))}
          </div>
        </GroupContext.Provider>
      </ResizeAxesContext.Provider>
    </ParentGroupContext.Provider>
  );
}

/**
 * A Group wraps a set of resizable Panel components.
 * Group content can be resized _horizontally_ or _vertically_.
 *
 * Group elements always include the following attributes:
 *
 * ```html
 * <div data-group data-testid="group-id-prop" id="group-id-prop">
 * ```
 *
 * ℹ️ [Test id](https://testing-library.com/docs/queries/bytestid/) can be used to narrow selection when unit testing.
 *
 * While one of its separators (or panel edges) is being dragged, a Group also includes a `data-resizing` attribute
 * (as it does until its initial layout has been applied, e.g. while panels are sized by their default sizes).
 * This can be used to animate other layout changes (e.g. snapping on release, the keyboard, or the imperative API)
 * without making panels lag behind the pointer during a drag, or grow from nothing when the page loads:
 *
 * ```css
 * [data-group]:not([data-resizing]) > [data-panel] {
 *   transition: flex-grow 200ms ease-out;
 * }
 * ```
 *
 * In development builds, a Group whose panels can't fill it at its current size without breaking their size constraints
 * also includes a `data-layout-warning` attribute: `"underfilled"` if their max sizes can't fill it (part of it is left empty),
 * or `"overfilled"` if their min sizes don't fit (panels are shrunk below them).
 * This can be used to make misconfigured layouts easy to spot:
 *
 * ```css
 * [data-layout-warning] {
 *   outline: 1px dashed red;
 * }
 * ```
 *
 * ℹ️ A warning is also logged to the console.
 */
export const Group = /* @__PURE__ */ Object.assign(GroupComponent, {
  displayName: "Group"
});
