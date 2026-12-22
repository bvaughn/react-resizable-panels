"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useSyncExternalStore
} from "react";
import { calculateGridHitRegions } from "../utils/calculateGridHitRegions";
import { measureGridAxis } from "../utils/measureGridAxis";
import { mountAxis } from "../../global/mountAxis";
import {
  getMountedAxisState,
  getRegisteredAxis,
  subscribeToMountedAxis
} from "../../global/mutable-state/axes";
import { getInteractionState } from "../../global/mutable-state/interactions";
import type {
  Layout,
  RegisteredResizeAxis,
  RegisteredResizeItem,
  RegisteredSeparator
} from "../../global/types";
import { getClientScale } from "../../global/dom/getClientScale";
import { getImperativeAxisMethods } from "../../global/utils/getImperativeAxisMethods";
import { getImperativeItemMethods } from "../../global/utils/getImperativeItemMethods";
import { recordAxisLayoutChange } from "../../global/utils/recordAxisLayoutChange";
import { useCustomMemo } from "../../shared/hooks/useCustomMemo";
import { useForceUpdate } from "../../shared/hooks/useForceUpdate";
import { useId } from "../../shared/hooks/useId";
import { useIsomorphicLayoutEffect } from "../../shared/hooks/useIsomorphicLayoutEffect";
import { useMergedRefs } from "../../shared/hooks/useMergedRefs";
import { useMemoizedLayoutCallbacks } from "../../shared/hooks/useMemoizedLayoutCallbacks";
import { useStableCallback } from "../../shared/hooks/useStableCallback";
import { notifyLayoutChange } from "../../shared/utils/notifyLayoutChange";
import { useStableObject } from "../../shared/hooks/useStableObject";
import { assert } from "../../shared/utils/assert";
import { getTestId } from "../../shared/utils/getTestId";
import { GroupContext } from "../../flex/contexts/GroupContext";
import { AXES } from "../constants";
import { GridContext } from "../contexts/GridContext";
import { ParentGridContext } from "../contexts/ParentGridContext";
import { getGridResizeAxisId } from "../utils/getGridResizeAxisId";
import { ResizeAxesContext } from "../../shared/contexts/ResizeAxesContext";
import { useIsAxisResizing } from "../../shared/hooks/useIsAxisResizing";
import { useIsLayoutPending } from "../../shared/hooks/useIsLayoutPending";
import { getAxisLayoutKey } from "../utils/getAxisLayoutKey";
import { getCellRange } from "../utils/getCellRange";
import { getGridSlots } from "../utils/getGridSlots";
import { isValidGridlineIndex } from "../utils/gridPlacement";
import type {
  GridAxis,
  GridContextType,
  GridImperativeHandle,
  GridLayout,
  GridProps,
  GridSeparatorPlacement,
  GridSlots,
  GridTrackImperativeHandle,
  GridTrackProps,
  ParentGrid,
  RegisteredCell
} from "../types";
import { findSeparatorsInChildren } from "../utils/findSeparatorsInChildren";
import { getInitialTrackSizes } from "../utils/getInitialTrackSizes";
import { getPlacementErrors } from "../utils/getPlacementErrors";
import { gridLayoutsEqual } from "../utils/gridLayoutsEqual";

type NormalizedTrack = GridTrackProps & { id: string };

type AxisValues = {
  expandedItemSizes: RegisteredResizeAxis["mutableState"]["expandedItemSizes"];
  layouts: RegisteredResizeAxis["mutableState"]["layouts"];
};

const EMPTY_GRID_LAYOUT: GridLayout = { columns: {}, rows: {} };

function GridComponent({
  children,
  className,
  columns,
  defaultLayout,
  disableCursor,
  disabled,
  elementRef: elementRefProp,
  gridRef,
  id: idProp,
  onLayoutChange: onLayoutChangeUnstable,
  onLayoutChanged: onLayoutChangedUnstable,
  resizeTargetMinimumSize = {
    coarse: 20,
    fine: 10
  },
  rows,
  snapBehavior = "on-drag",
  style,
  ...rest
}: GridProps) {
  const id = useId(idProp);

  const getResizeAxisId = useCallback(
    (axis: GridAxis) => getGridResizeAxisId(id, axis),
    [id]
  );
  const resizeAxisIds = useMemo(
    () => [getGridResizeAxisId(id, "column"), getGridResizeAxisId(id, "row")],
    [id]
  );
  const isResizing = useIsAxisResizing(resizeAxisIds);
  const isLayoutPending = useIsLayoutPending(resizeAxisIds);

  const columnTracks = useNormalizedTracks(columns, "columns");
  const rowTracks = useNormalizedTracks(rows, "rows");
  const getTracks = (axis: GridAxis) =>
    axis === "column" ? columnTracks : rowTracks;

  const { onLayoutChangeStable, onLayoutChangedStable } =
    useMemoizedLayoutCallbacks<GridLayout>({
      initialLayout: EMPTY_GRID_LAYOUT,
      layoutsEqual: gridLayoutsEqual,
      onLayoutChange: onLayoutChangeUnstable,
      onLayoutChanged: onLayoutChangedUnstable
    });

  const elementRef = useRef<HTMLDivElement | null>(null);
  const mergedRef = useMergedRefs(elementRef, elementRefProp);

  const [cellOrSeparatorChangeSigil, forceUpdate] = useForceUpdate();

  const inMemoryValuesRef = useRef<{
    cells: RegisteredCell[];
    column: AxisValues;
    loggedErrors: Set<string>;
    row: AxisValues;
    separators: Map<RegisteredSeparator, GridSeparatorPlacement>;
  }>({
    cells: [],
    column: { expandedItemSizes: {}, layouts: {} },
    loggedErrors: new Set(),
    row: { expandedItemSizes: {}, layouts: {} },
    separators: new Map()
  });

  // Separators are rendered within "gutter" tracks, interleaved between the content tracks.
  // Gutters are only added to an axis that contains separators.
  // Separators are detected while rendering (to avoid layout shift when server rendering)
  // as well as once mounted (in case they are rendered by a nested component)
  const gutters = { column: false, row: false };
  for (const placement of inMemoryValuesRef.current.separators.values()) {
    gutters[placement.axis] = true;
  }
  findSeparatorsInChildren(children, gutters);

  const stableProps = useStableObject({
    defaultLayout,
    disableCursor,
    resizeTargetMinimumSize,
    snapBehavior
  });

  const getDisableCursor = useStableCallback(() => !!stableProps.disableCursor);

  const registerCell = useCallback(
    (cell: RegisteredCell) => {
      const inMemoryValues = inMemoryValuesRef.current;
      inMemoryValues.cells = [...inMemoryValues.cells, cell];

      // Cells are only used to calculate hit regions (which is done lazily)
      // but the Grid should still be re-registered when they change (like a Group is when its Panels change).
      // Child effects run before parent effects, so a Grid may be registered before its element is in its final document
      // (e.g. when portaled into a popup window that is attached to the document in a parent effect)
      forceUpdate();

      return () => {
        inMemoryValues.cells = inMemoryValues.cells.filter(
          (current) => current !== cell
        );

        forceUpdate();
      };
    },
    [forceUpdate]
  );

  const registerSeparator = useCallback(
    (placement: GridSeparatorPlacement, separator: RegisteredSeparator) => {
      const inMemoryValues = inMemoryValuesRef.current;
      inMemoryValues.separators = new Map(inMemoryValues.separators);
      inMemoryValues.separators.set(separator, placement);

      forceUpdate();

      return () => {
        inMemoryValues.separators = new Map(inMemoryValues.separators);
        inMemoryValues.separators.delete(separator);

        forceUpdate();
      };
    },
    [forceUpdate]
  );

  const updateSeparatorProps = useCallback(
    (
      separatorId: string,
      {
        disabled,
        disableDoubleClick
      }: {
        disabled: boolean | undefined;
        disableDoubleClick: boolean | undefined;
      }
    ) => {
      for (const separator of inMemoryValuesRef.current.separators.keys()) {
        if (separator.id === separatorId) {
          separator.disabled = disabled;
          separator.disableDoubleClick = disableDoubleClick;
        }
      }
    },
    []
  );

  const separatorPlacements = inMemoryValuesRef.current.separators;

  const context = useMemo<GridContextType>(
    () => ({
      getDisableCursor,
      getResizeAxisId,
      gutters: {
        column: gutters.column,
        row: gutters.row
      },
      registerCell,
      registerSeparator,
      separatorPlacements,
      trackCounts: {
        column: columnTracks.length,
        row: rowTracks.length
      },
      updateSeparatorProps
    }),
    [
      columnTracks.length,
      getDisableCursor,
      getResizeAxisId,
      gutters.column,
      gutters.row,
      registerCell,
      registerSeparator,
      rowTracks.length,
      separatorPlacements,
      updateSeparatorProps
    ]
  );

  const registeredAxesRef = useRef<RegisteredResizeAxis[]>([]);

  // Register each axis of the Grid with global state (as if it were a Group)
  // Listen to global state for layout changes related to this Grid
  useIsomorphicLayoutEffect(() => {
    const element = elementRef.current;
    if (element === null) {
      return;
    }

    const inMemoryValues = inMemoryValuesRef.current;

    // Cells and gridlines register themselves (in layout effects) before this effect runs,
    // so this is the earliest point at which their placements can be validated (against the Grid and each other)
    // Invalid placements are logged (rather than thrown) because they are easy to create temporarily
    // (e.g. when the number of tracks, cells, and gridlines are conditionally rendered based on different state);
    // each problem is only logged once (until it's been resolved)
    // Only in development builds; the check is inline (rather than in a helper) so that bundlers can remove it from production builds
    if (process.env.NODE_ENV !== "production") {
      const errors = getPlacementErrors({
        cells: inMemoryValues.cells,
        separatorPlacements: inMemoryValues.separators,
        trackCounts: { column: columnTracks.length, row: rowTracks.length }
      });
      errors.forEach((error) => {
        if (!inMemoryValues.loggedErrors.has(error)) {
          console.error(error);
        }
      });
      inMemoryValues.loggedErrors = new Set(errors);
    }

    const getSeparators = (axis: GridAxis) =>
      Array.from(inMemoryValues.separators.entries())
        .filter(([, placement]) => placement.axis === axis)
        .sort(([, a], [, b]) => a.index - b.index)
        .map(([separator]) => separator);

    const createResizeAxis = (axis: GridAxis): RegisteredResizeAxis => {
      const [tracks, crossTracks] =
        axis === "column"
          ? [columnTracks, rowTracks]
          : [rowTracks, columnTracks];
      const trackIds = tracks.map((track) => track.id);
      const axisId = getResizeAxisId(axis);
      const separators = getSeparators(axis);
      const hasGutters = separators.length > 0;

      const items = tracks.map<RegisteredResizeItem>(
        ({ id: _, ...itemConstraints }, index) => ({
          // Tracks don't have DOM elements of their own;
          // the Grid element is used to resolve relative size constraints (e.g. "em")
          element,
          id: trackIds[index],
          idIsStable: true,
          mutableValues: {
            prevSize: undefined
          },
          onResize: undefined,
          constraintProps: itemConstraints
        })
      );

      // Gutter sizes are only needed when the track sizes can't be read from the computed style (e.g. jsdom)
      const getGutterSizes = () => {
        const gutterSizes: number[] = [];
        if (hasGutters) {
          for (const [separator, placement] of inMemoryValues.separators) {
            if (
              placement.axis === axis &&
              isValidGridlineIndex(placement.index, tracks.length)
            ) {
              const rect = separator.element.getBoundingClientRect();
              gutterSizes[placement.index] = Math.max(
                gutterSizes[placement.index] ?? 0,
                axis === "column" ? rect.width : rect.height
              );
            }
          }
        }
        return gutterSizes.filter((size) => size !== undefined);
      };

      const measure = () =>
        measureGridAxis({
          axis,
          element,
          getGutterSizes,
          hasGutters,
          layout: getMountedAxisState(axisId)?.layout,
          trackIds
        });

      // Derived from the registered cells; cached until they change
      // (the Grid is re-registered when they do, but these may be read before that happens)
      let cellsCache:
        | {
            ariaControls: Map<string, string | undefined> | undefined;
            cells: RegisteredCell[];
            slots: GridSlots | undefined;
          }
        | undefined = undefined;
      const getCellsCache = () => {
        const { cells } = inMemoryValues;
        if (cellsCache?.cells !== cells) {
          cellsCache = { ariaControls: undefined, cells, slots: undefined };
        }
        return cellsCache;
      };

      const getAriaControls = () => {
        const cache = getCellsCache();
        if (!cache.ariaControls) {
          const ids: string[][] = trackIds.map(() => []);
          for (const cell of cache.cells) {
            const [start, span] = getCellRange(cell, axis);
            if (cell.element.id) {
              for (
                let index = Math.max(0, start);
                index < Math.min(trackIds.length, start + span);
                index++
              ) {
                ids[index].push(cell.element.id);
              }
            }
          }
          cache.ariaControls = new Map(
            trackIds.map((trackId, index) => [
              trackId,
              ids[index].join(" ") || undefined
            ])
          );
        }
        return cache.ariaControls;
      };

      const getSlots = () => {
        const cache = getCellsCache();
        cache.slots ??= getGridSlots({
          axis,
          cells: cache.cells,
          crossTrackCount: crossTracks.length,
          trackCount: tracks.length
        });
        return cache.slots;
      };

      // Guard against unexpected layout attribute ordering by pre-sorting track ids; see issues/656
      let preSortedDefaultLayout: Layout | undefined = undefined;
      const defaultAxisLayout =
        stableProps.defaultLayout?.[getAxisLayoutKey(axis)];
      if (
        defaultAxisLayout !== undefined &&
        Object.keys(defaultAxisLayout).length === trackIds.length
      ) {
        preSortedDefaultLayout = {};
        for (const trackId of trackIds) {
          const size = defaultAxisLayout[trackId];
          if (size !== undefined) {
            preSortedDefaultLayout[trackId] = size;
          }
        }
      }

      return {
        disabled: !!disabled,
        element,
        id: axisId,
        layoutStrategy: {
          getItemAriaControls: (trackId) => getAriaControls().get(trackId),
          calculateAvailableSize: () => measure().availableSize,
          calculateHitRegions: ({
            expandHitTargets,
            axis: resizeAxis,
            includeDisabled
          }) =>
            calculateGridHitRegions({
              axis,
              cells: inMemoryValues.cells,
              crossTrackCount: crossTracks.length,
              expandHitTargets,
              getAxisSize: () =>
                measure().availableSize *
                getClientScale(resizeAxis.element, resizeAxis.orientation),
              getSlots,
              includeDisabled,
              resizeAxis,
              separatorPlacements: inMemoryValues.separators
            }),
          getItemSizeInPixels: (trackId: string) =>
            measure().trackSizes[trackIds.indexOf(trackId)] ?? 0
        },
        mutableState: {
          defaultLayout: preSortedDefaultLayout,
          disableCursor: !!stableProps.disableCursor,
          expandedItemSizes: inMemoryValues[axis].expandedItemSizes,
          layouts: inMemoryValues[axis].layouts
        },
        orientation: axis === "column" ? "horizontal" : "vertical",
        items,
        resizePreviewMode: "panel",
        get resizeTargetMinimumSize() {
          return stableProps.resizeTargetMinimumSize;
        },
        separators,
        get snapBehavior() {
          return stableProps.snapBehavior;
        },
        warningPrefix: `Grid "${id}" (${getAxisLayoutKey(axis)})`
      };
    };

    const resizeAxes = AXES.map(createResizeAxis);

    registeredAxesRef.current = resizeAxes;

    const unmountAxes = resizeAxes.map((axis) => mountAxis(axis));

    const getGridLayouts = ():
      | { layout: GridLayout; requestedLayout: GridLayout }
      | undefined => {
      const [columnState, rowState] = resizeAxes.map((axis) =>
        getMountedAxisState(axis.id)
      );
      if (
        !columnState ||
        !rowState ||
        columnState.defaultLayoutDeferred ||
        rowState.defaultLayoutDeferred
      ) {
        // This indicates that the Grid has not finished mounting yet
        // Likely because it has been rendered inside of a hidden DOM subtree
        // Ignore layouts in this case because they will not have been validated
        return undefined;
      }

      return {
        layout: { columns: columnState.layout, rows: rowState.layout },
        requestedLayout: {
          columns: columnState.requestedLayout,
          rows: rowState.requestedLayout
        }
      };
    };

    {
      const layouts = getGridLayouts();
      if (layouts) {
        try {
          notifyLayoutChange({
            isCompleted: true,
            // Initial mount is not a user interaction (#716).
            isUserInteraction: false,
            layout: layouts.layout,
            onLayoutChange: onLayoutChangeStable,
            onLayoutChanged: onLayoutChangedStable,
            requestedLayout: layouts.requestedLayout
          });
        } catch (error) {
          // An effect that throws can't return a cleanup function, so unmount the axes before re-throwing
          registeredAxesRef.current = [];
          unmountAxes.forEach((unmount) => unmount());

          throw error;
        }
      }
    }

    const removeChangeEventListeners = resizeAxes.map((axis) =>
      subscribeToMountedAxis(axis.id, (event) => {
        const {
          defaultLayoutDeferred,
          derivedItemConstraints,
          layout,
          requestedAxisSize,
          requestedLayout
        } = event.next;

        if (defaultLayoutDeferred || derivedItemConstraints.length === 0) {
          return;
        }

        // A deferred previous state has not been validated (and has no axis size) so nothing should be recorded from it
        const prev = event.prev?.defaultLayoutDeferred ? undefined : event.prev;

        recordAxisLayoutChange({
          derivedItemConstraints,
          axis,
          layout,
          prevAxisSize: prev?.axisSize,
          prevItemConstraints: prev?.derivedItemConstraints,
          prevLayout: prev?.layout,
          requestedAxisSize,
          requestedLayout
        });

        const gridLayouts = getGridLayouts();
        if (gridLayouts) {
          const interactionState = getInteractionState();
          const isCompleted =
            interactionState.state !== "active" ||
            !interactionState.hitRegions.some((region) =>
              resizeAxes.includes(region.axis)
            );

          notifyLayoutChange({
            isCompleted,
            isUserInteraction: event.isUserInteraction,
            layout: gridLayouts.layout,
            onLayoutChange: onLayoutChangeStable,
            onLayoutChanged: onLayoutChangedStable,
            requestedLayout: gridLayouts.requestedLayout
          });
        }
      })
    );

    return () => {
      registeredAxesRef.current = [];

      unmountAxes.forEach((unmount) => unmount());
      removeChangeEventListeners.forEach((remove) => remove());
    };
  }, [
    columnTracks,
    disabled,
    getResizeAxisId,
    id,
    onLayoutChangedStable,
    onLayoutChangeStable,
    rowTracks,
    cellOrSeparatorChangeSigil,
    stableProps
  ]);

  // Not all props require re-registering the grid;
  // Some can be updated after the grid has been registered
  useEffect(() => {
    registeredAxesRef.current.forEach((resizeAxis) => {
      resizeAxis.mutableState.defaultLayout =
        defaultLayout?.[
          resizeAxis.orientation === "horizontal" ? "columns" : "rows"
        ];
      resizeAxis.mutableState.disableCursor = !!disableCursor;
    });
  });

  const imperativeHandle = useMemo((): GridImperativeHandle => {
    const getLayout = (): GridLayout => {
      const [columnAxisId, rowAxisId] = AXES.map(getResizeAxisId);
      if (!getRegisteredAxis(columnAxisId) || !getRegisteredAxis(rowAxisId)) {
        return { columns: {}, rows: {} };
      }

      return {
        columns: getImperativeAxisMethods({
          axisId: columnAxisId
        }).getLayout(),
        rows: getImperativeAxisMethods({ axisId: rowAxisId }).getLayout()
      };
    };

    const formatIds = (ids: string[]) =>
      ids.map((trackId) => `"${trackId}"`).join(", ");

    // Returns a track handle whose methods verify that the track (still) exists before delegating to the Panel methods;
    // this provides clearer errors than the (Panel-specific) messages would
    const createTrackHandle = (
      axis: GridAxis,
      trackId: string
    ): GridTrackImperativeHandle => {
      const axisId = getResizeAxisId(axis);
      const getMethods = () => {
        const resizeAxis = getRegisteredAxis(axisId);
        assert(resizeAxis, `Grid "${id}" has not been mounted`);
        assert(
          resizeAxis.items.some((item) => item.id === trackId),
          `Grid "${id}" no longer contains a ${axis} with id "${trackId}"; ${axis} ids are ${formatIds(resizeAxis.items.map((item) => item.id))}`
        );

        return getImperativeItemMethods({ axisId, itemId: trackId });
      };

      return {
        collapse: () => getMethods().collapse(),
        expand: () => getMethods().expand(),
        getSize: () => getMethods().getSize(),
        isCollapsed: () => getMethods().isCollapsed(),
        resize: (size: number | string) => getMethods().resize(size)
      };
    };

    return {
      getLayout,
      getTrackById: (axis: GridAxis, trackId: string | number) => {
        const tracks = axis === "column" ? columnTracks : rowTracks;
        const normalizedId = `${trackId}`;
        assert(
          tracks.some((track) => track.id === normalizedId),
          `Grid "${id}" does not contain a ${axis} with id "${normalizedId}"; ${axis} ids are ${formatIds(tracks.map((track) => track.id))}`
        );

        return createTrackHandle(axis, normalizedId);
      },
      getTrackByIndex: (axis: GridAxis, index: number) => {
        const tracks = axis === "column" ? columnTracks : rowTracks;
        const track = Number.isInteger(index) ? tracks[index] : undefined;
        assert(
          track,
          `Grid "${id}" does not contain a ${axis} at index ${index}; it has ${tracks.length} ${axis}s`
        );

        return createTrackHandle(axis, track.id);
      },
      setLayout: (layout: Parameters<GridImperativeHandle["setLayout"]>[0]) => {
        AXES.forEach((axis) => {
          const axisLayout = layout[getAxisLayoutKey(axis)];
          const axisId = getResizeAxisId(axis);
          if (axisLayout && getRegisteredAxis(axisId)) {
            getImperativeAxisMethods({ axisId }).setLayout(axisLayout);
          }
        });

        return getLayout();
      }
    };
  }, [columnTracks, getResizeAxisId, id, rowTracks]);

  useImperativeHandle(gridRef, () => imperativeHandle, [imperativeHandle]);

  // Methods are delegated (rather than copied) so the context value doesn't change when the tracks do
  const imperativeHandleRef = useRef(imperativeHandle);
  useIsomorphicLayoutEffect(() => {
    imperativeHandleRef.current = imperativeHandle;
  });
  const parentGrid = useMemo<ParentGrid>(
    () => ({
      getLayout: () => imperativeHandleRef.current.getLayout(),
      getTrackById: (axis, trackId) =>
        imperativeHandleRef.current.getTrackById(axis, trackId),
      getTrackByIndex: (axis, index) =>
        imperativeHandleRef.current.getTrackByIndex(axis, index),
      id,
      setLayout: (layout) => imperativeHandleRef.current.setLayout(layout)
    }),
    [id]
  );

  // The grid template is the only thing that needs to be re-rendered when the layout changes
  const readTemplate = () =>
    AXES.map((axis) => {
      const state = getMountedAxisState(getResizeAxisId(axis));
      const tracks = getTracks(axis);

      const sizes =
        state && !state.defaultLayoutDeferred
          ? tracks.map((track) => `minmax(0, ${state.layout[track.id] ?? 1}fr)`)
          : getInitialTrackSizes(
              tracks,
              defaultLayout?.[getAxisLayoutKey(axis)]
            );

      return sizes.join(gutters[axis] ? " auto " : " ");
    }).join("|");

  const subscribeToLayout = useCallback(
    (callback: () => void) => {
      const unsubscribes = AXES.map((axis) =>
        subscribeToMountedAxis(getResizeAxisId(axis), callback)
      );
      return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
    },
    [getResizeAxisId]
  );

  const template = useSyncExternalStore(
    subscribeToLayout,
    readTemplate,
    readTemplate
  );
  const [gridTemplateColumns, gridTemplateRows] = template.split("|");

  return (
    <GridContext.Provider value={context}>
      <div
        {...rest}
        className={className}
        data-grid
        data-resizing={isResizing || isLayoutPending || undefined}
        data-testid={getTestId(rest, idProp)}
        id={id}
        ref={mergedRef}
        style={{
          height: "100%",
          width: "100%",
          overflow: "hidden",

          ...style,

          display: "grid",
          gridTemplateColumns,
          gridTemplateRows,

          // Inform the browser that the library is handling touch events for this element
          // NOTE This is not an inherited style
          touchAction: "none"
        }}
      >
        {/* Cells should not inherit context from a parent Group (if this Grid is nested within one) */}
        <GroupContext.Provider value={null}>
          <ParentGridContext.Provider value={parentGrid}>
            <ResizeAxesContext.Provider value={resizeAxisIds}>
              {children}
            </ResizeAxesContext.Provider>
          </ParentGridContext.Provider>
        </GroupContext.Provider>
      </div>
    </GridContext.Provider>
  );
}

/**
 * A Grid arranges resizable Cells in two dimensions.
 * Columns can be resized horizontally and rows can be resized vertically;
 * dragging the point where a column boundary and a row boundary intersect resizes both.
 *
 * Size constraints (e.g. min/max size, collapsible) are specified per track (column or row),
 * using the same format as Panel props.
 *
 * Cells can span multiple columns and/or rows.
 * Track boundaries cannot be resized alongside of a cell that spans across them.
 *
 * Grid elements always include the following attributes:
 *
 * ```html
 * <div data-grid data-testid="grid-id-prop" id="grid-id-prop">
 * ```
 *
 * ℹ️ [Test id](https://testing-library.com/docs/queries/bytestid/) can be used to narrow selection when unit testing.
 *
 * While one of its track boundaries is being dragged, a Grid also includes a `data-resizing` attribute
 * (as it does until its initial layout has been applied).
 * This can be used to animate other layout changes (e.g. snapping on release, the keyboard, or the imperative API)
 * without making tracks lag behind the pointer during a drag, or change size when the page loads:
 *
 * ```css
 * [data-grid]:not([data-resizing]) {
 *   transition: grid-template-columns 200ms ease-out, grid-template-rows 200ms ease-out;
 * }
 * ```
 *
 * In development builds, a Grid whose tracks can't fill it at its current size without breaking their size constraints
 * also includes a `data-layout-warning` attribute: `"underfilled"` if their max sizes can't fill it (tracks are stretched past them),
 * or `"overfilled"` if their min sizes don't fit (tracks are shrunk below them);
 * or both, separated by a space, if its columns and rows differ.
 * This can be used to make misconfigured layouts easy to spot, since a Grid's tracks always fill it:
 *
 * ```css
 * [data-layout-warning] {
 *   outline: 1px dashed red;
 * }
 * ```
 *
 * ℹ️ A warning is also logged to the console.
 */
export const Grid = /* @__PURE__ */ Object.assign(GridComponent, {
  displayName: "Grid"
});

function useNormalizedTracks(
  tracks: number | GridTrackProps[],
  propName: string
): NormalizedTrack[] {
  // Track props are expected to be defined inline, so compare them by value
  return useCustomMemo(
    () => {
      const normalized: NormalizedTrack[] =
        typeof tracks === "number"
          ? Array.from({ length: tracks }, (_, index) => ({ id: `${index}` }))
          : tracks.map((track, index) => ({
              ...track,
              id: `${track.id ?? index}`
            }));

      assert(
        normalized.length > 0,
        `Grid must have at least one track; "${propName}" is ${JSON.stringify(tracks)}`
      );

      return normalized;
    },
    [tracks, propName],
    (prev, next) => JSON.stringify(prev) === JSON.stringify(next)
  );
}
