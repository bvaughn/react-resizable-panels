import { assert } from "../../shared/utils/assert";
import { getMountedAxisState } from "../mutable-state/axes";
import { adjustLayoutForSeparator } from "../utils/adjustLayoutForSeparator";
import { findSeparatorAxis } from "../utils/findSeparatorAxis";
import { getEnabledSeparators } from "../utils/getEnabledSeparators";
import { getExpandedItemSize } from "../utils/getExpandedItemSize";
import { getMinimumExpandedSize } from "../utils/getMinimumExpandedSize";
import { getKeyboardEdgeDelta } from "../utils/getKeyboardEdgeDelta";
import { getKeyboardStepDelta } from "../utils/getKeyboardStepDelta";

export function onDocumentKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented) {
    return;
  }

  const separatorElement = event.currentTarget as HTMLElement;

  const axis = findSeparatorAxis(separatorElement);
  if (axis.disabled) {
    return;
  }

  // findSeparatorAxis guarantees that a matching separator exists
  const separator = axis.separators.find(
    (current) => current.element === separatorElement
  );
  assert(separator, "Matching separator not found");
  if (separator.disabled) {
    return;
  }

  // Resizing is ignored (as it is for a drag) while the layout is deferred (e.g. the axis had no size when it mounted),
  // or if the separator doesn't have an item on each side of it (e.g. it's the first or last child of its group)
  const getResizeTarget = () => {
    const axisState = getMountedAxisState(axis.id, true);
    if (axisState.defaultLayoutDeferred) {
      return;
    }

    const items = axisState.separatorToItems.get(separator);
    if (!items) {
      return;
    }

    return { axisState, items };
  };

  // Arrow keys move the separator to the next snap size (if there is one)
  const step = (direction: -1 | 1) => {
    const target = getResizeTarget();
    if (!target) {
      return;
    }

    const delta = getKeyboardStepDelta({ axis, direction, ...target });
    if (delta !== undefined) {
      adjustLayoutForSeparator({ axis, delta, ...target });
    }
  };

  // Home/End move the separator to the furthest snap size (if there is one)
  const edge = (direction: -1 | 1) => {
    const target = getResizeTarget();
    if (!target) {
      return;
    }

    const delta = getKeyboardEdgeDelta({ axis, direction, ...target });
    if (delta !== undefined) {
      adjustLayoutForSeparator({ axis, delta, ...target });
    }
  };

  switch (event.key) {
    case "ArrowDown": {
      event.preventDefault();

      if (axis.orientation === "vertical") {
        step(1);
      }
      break;
    }
    case "ArrowLeft": {
      event.preventDefault();

      if (axis.orientation === "horizontal") {
        step(-1);
      }
      break;
    }
    case "ArrowRight": {
      event.preventDefault();

      if (axis.orientation === "horizontal") {
        step(1);
      }
      break;
    }
    case "ArrowUp": {
      event.preventDefault();

      if (axis.orientation === "vertical") {
        step(-1);
      }
      break;
    }
    case "End": {
      event.preventDefault();

      // Moves splitter to the position that gives the primary pane its largest allowed size.
      // This may completely collapse the secondary pane.

      edge(1);
      break;
    }
    case "Enter": {
      event.preventDefault();

      // If the primary pane is not collapsed, collapses the pane.
      // If the pane is collapsed, restores the splitter to its previous position.

      const target = getResizeTarget();
      if (!target) {
        break;
      }

      const { axisState, items } = target;
      const { derivedItemConstraints, layout } = axisState;

      const primaryItem = items[0];
      const constraints = derivedItemConstraints.find(
        (current) => current.itemId === primaryItem.id
      );
      assert(constraints, "Panel metadata not found");

      if (constraints.collapsible) {
        const prevSize = layout[primaryItem.id];
        const expanded = axis.mutableState.expandedItemSizes[primaryItem.id];

        const nextSize =
          constraints.collapsedSize === prevSize
            ? expanded
              ? getExpandedItemSize({
                  axisSize: axisState.axisSize,
                  expanded,
                  groupResizeBehavior:
                    primaryItem.constraintProps.groupResizeBehavior
                })
              : getMinimumExpandedSize(constraints)
            : constraints.collapsedSize;

        adjustLayoutForSeparator({
          axis,
          axisState,
          delta: nextSize - prevSize,
          items
        });
      }
      break;
    }
    case "F6": {
      event.preventDefault();

      // Cycle through window panes.

      const separatorElements = getEnabledSeparators(axis).map(
        (separator) => separator.element
      );

      const index = separatorElements.findIndex(
        (current) => current === event.currentTarget
      );
      assert(index !== -1, "Index not found");

      const nextIndex = event.shiftKey
        ? index > 0
          ? index - 1
          : separatorElements.length - 1
        : index + 1 < separatorElements.length
          ? index + 1
          : 0;

      const nextSeparatorElement = separatorElements[nextIndex] as HTMLElement;
      nextSeparatorElement.focus({
        preventScroll: true
      });
      break;
    }
    case "Home": {
      event.preventDefault();

      // Moves splitter to the position that gives the primary pane its smallest allowed size.
      // This may completely collapse the primary pane.

      edge(-1);
      break;
    }
  }
}
