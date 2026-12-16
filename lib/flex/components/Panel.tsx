"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties
} from "react";
import { subscribeToMountedAxis } from "../../global/mutable-state/axes";
import { parseSizeAndUnit } from "../../global/styles/parseSizeAndUnit";
import type { RegisteredResizeItem } from "../../global/types";
import { useCustomMemo } from "../../shared/hooks/useCustomMemo";
import { useId } from "../../shared/hooks/useId";
import { useIsomorphicLayoutEffect } from "../../shared/hooks/useIsomorphicLayoutEffect";
import { useMergedRefs } from "../../shared/hooks/useMergedRefs";
import { useStableCallback } from "../../shared/hooks/useStableCallback";
import { useStableObject } from "../../shared/hooks/useStableObject";
import { getTestId } from "../../shared/utils/getTestId";
import { isExplicitId } from "../../shared/utils/isExplicitId";
import { useGroupContext } from "../hooks/useGroupContext";
import { ParentPanelContext } from "../contexts/ParentPanelContext";
import type { PanelProps, PanelSize, ParentPanel } from "../types";
import { usePanelImperativeHandle } from "../hooks/usePanelImperativeHandle";

function PanelComponent({
  children,
  className,
  collapsedSize = "0%",
  collapsedThreshold,
  collapsible = false,
  defaultSize,
  disabled,
  elementRef: elementRefProp,
  groupResizeBehavior = "preserve-relative-size",
  id: idProp,
  maxSize = "100%",
  minSize = "0%",
  onResize: onResizeUnstable,
  panelRef,
  snapSizes: snapSizesUnstable,
  style,
  ...rest
}: PanelProps) {
  const idIsStable = isExplicitId(idProp);

  // Snap sizes are expected to be defined inline, so compare them by value
  const snapSizes = useCustomMemo(
    () => snapSizesUnstable,
    [snapSizesUnstable],
    ([prev], [next]) => JSON.stringify(prev) === JSON.stringify(next)
  );

  const id = useId(idProp);

  const stableProps = useStableObject({
    disabled
  });

  const elementRef = useRef<HTMLDivElement | null>(null);

  const mergedRef = useMergedRefs(elementRef, elementRefProp);

  const {
    getPanelStyles,
    id: groupId,
    orientation,
    registerPanel,
    updatePanelProps
  } = useGroupContext();

  const hasOnResize = onResizeUnstable != null;
  const onResizeStable = useStableCallback(
    (
      panelSize: PanelSize,
      _: string | number | undefined,
      prevPanelSize: PanelSize | undefined
    ) => {
      onResizeUnstable?.(panelSize, idProp, prevPanelSize);
    }
  );

  // Register Panel with parent Group
  useIsomorphicLayoutEffect(() => {
    const element = elementRef.current;
    if (element !== null) {
      const registeredPanel: RegisteredResizeItem = {
        element,
        id,
        idIsStable,
        mutableValues: {
          prevSize: undefined
        },
        onResize: hasOnResize ? onResizeStable : undefined,
        constraintProps: {
          groupResizeBehavior,
          collapsedSize,
          collapsedThreshold,
          collapsible,
          defaultSize,
          disabled: stableProps.disabled,
          maxSize,
          minSize,
          snapSizes
        }
      };

      return registerPanel(registeredPanel);
    }
  }, [
    groupResizeBehavior,
    collapsedSize,
    collapsedThreshold,
    collapsible,
    defaultSize,
    hasOnResize,
    id,
    idIsStable,
    maxSize,
    minSize,
    onResizeStable,
    registerPanel,
    snapSizes,
    stableProps
  ]);

  // Not all props require re-registering the panel;
  useEffect(() => {
    updatePanelProps(id, { disabled });
  }, [disabled, id, updatePanelProps]);

  const imperativePanelRef = usePanelImperativeHandle(id, panelRef);

  // Methods are delegated (rather than copied) because the imperative handle is populated during a layout effect
  const parentPanel = useMemo<ParentPanel>(
    () => ({
      collapse: () => imperativePanelRef.current.collapse(),
      expand: () => imperativePanelRef.current.expand(),
      getSize: () => imperativePanelRef.current.getSize(),
      groupId,
      id,
      isCollapsed: () => imperativePanelRef.current.isCollapsed(),
      resize: (size) => imperativePanelRef.current.resize(size)
    }),
    [groupId, id, imperativePanelRef]
  );

  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeToMountedAxis(groupId, onStoreChange),
    [groupId]
  );

  // useSyncExternalStore does not support a custom equality check;
  // reading a primitive avoids re-rendering when the style value hasn't changed
  const read = () => getPanelStyles(groupId, id)?.flexGrow;

  const flexGrow = useSyncExternalStore(subscribe, read, read);

  let panelStyles: CSSProperties;
  if (flexGrow !== undefined) {
    panelStyles = { flexGrow };
  } else if (defaultSize !== undefined) {
    // CSS requires a unit, but sizes without one are percentages (e.g. "25" is 25%)
    const [size, unit] = parseSizeAndUnit(defaultSize);
    panelStyles = {
      flexGrow: undefined,
      flexShrink: undefined,
      flexBasis: `${size}${unit}`
    };
  } else {
    panelStyles = { flexGrow: 1 };
  }

  return (
    <div
      {...rest}
      data-disabled={disabled || undefined}
      data-panel
      data-testid={getTestId(rest, idProp)}
      id={id}
      ref={mergedRef}
      style={{
        ...PROHIBITED_CSS_PROPERTIES,

        display: "flex",
        flexBasis: 0,
        flexShrink: 1,
        overflow: "visible",

        ...panelStyles
      }}
    >
      <div
        className={className}
        style={{
          maxHeight: "100%",
          maxWidth: "100%",
          flexGrow: 1,
          overflow: "auto",

          ...style,

          // Inform the browser that the library is handling touch events for this element
          // but still allow users to scroll content within panels in the non-resizing direction
          // NOTE This is not an inherited style
          // See github.com/bvaughn/react-resizable-panels/issues/662
          touchAction: orientation === "horizontal" ? "pan-y" : "pan-x"
        }}
      >
        <ParentPanelContext.Provider value={parentPanel}>
          {children}
        </ParentPanelContext.Provider>
      </div>
    </div>
  );
}

/**
 * A Panel wraps resizable content and can be configured with min/max size constraints and collapsible behavior.
 *
 * Panel size props can be in the following formats:
 * - Percentage of the parent Group (0..100)
 * - Pixels
 * - Relative font units (em, rem)
 * - Viewport relative units (vh, vw)
 *
 * ℹ️ Numeric values are assumed to be pixels.
 * Strings without explicit units are assumed to be percentages (0%..100%).
 * Percentages may also be specified as strings ending with "%" (e.g. "33%")
 * Pixels may also be specified as strings ending with the unit "px".
 * Other units should be specified as strings ending with their CSS property units (e.g. 1rem, 50vh)
 *
 * Panel elements always include the following attributes:
 *
 * ```html
 * <div data-panel data-testid="panel-id-prop" id="panel-id-prop">
 * ```
 *
 * ℹ️ [Test id](https://testing-library.com/docs/queries/bytestid/) can be used to narrow selection when unit testing.
 *
 * ⚠️ Panel elements must be direct DOM children of their parent Group elements.
 */
export const Panel = /* @__PURE__ */ Object.assign(PanelComponent, {
  displayName: "Panel"
});

const PROHIBITED_CSS_PROPERTIES: CSSProperties = {
  minHeight: 0,
  maxHeight: "100%",
  height: "auto",

  minWidth: 0,
  maxWidth: "100%",
  width: "auto",

  border: "none",
  borderWidth: 0,
  padding: 0,
  margin: 0
};
