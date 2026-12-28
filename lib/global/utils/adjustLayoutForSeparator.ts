import {
  updateMountedAxis,
  type MountedAxisState
} from "../mutable-state/axes";
import type { SeparatorItems } from "../mutable-state/types";
import type { RegisteredResizeAxis } from "../types";
import { adjustLayoutByDelta } from "./adjustLayoutByDelta";
import { layoutsEqual } from "./layoutsEqual";
import { validateAxisLayout } from "./validateAxisLayout";

export function adjustLayoutForSeparator({
  axis,
  axisState,
  delta,
  items
}: {
  axis: RegisteredResizeAxis;
  axisState: MountedAxisState;
  delta: number;
  items: SeparatorItems;
}) {
  const pivotIndices = items.map((item) => axis.items.indexOf(item));

  const prevLayout = axisState.layout;

  const unsafeLayout = adjustLayoutByDelta({
    delta,
    initialLayout: prevLayout,
    itemConstraints: axisState.derivedItemConstraints,
    pivotIndices,
    prevLayout,
    trigger: "keyboard"
  });
  const nextLayout = validateAxisLayout({
    layout: unsafeLayout,
    itemConstraints: axisState.derivedItemConstraints
  });

  if (!layoutsEqual(prevLayout, nextLayout)) {
    updateMountedAxis(
      axis,
      {
        defaultLayoutDeferred: axisState.defaultLayoutDeferred,
        derivedItemConstraints: axisState.derivedItemConstraints,
        axisSize: axisState.axisSize,
        layout: nextLayout,
        requestedAxisSize: axisState.axisSize,
        requestedLayout: nextLayout,
        separatorToItems: axisState.separatorToItems
      },
      // Keyboard resizes (arrow keys, Home/End, Enter collapse/expand) originate
      // from a real DOM event on the separator, so they are user interactions
      // just like pointer drags. This function is only reached from
      // onDocumentKeyDown. See #716.
      { isUserInteraction: true }
    );
  }
}
