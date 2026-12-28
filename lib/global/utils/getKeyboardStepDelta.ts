import type { MountedAxisState } from "../mutable-state/axes";
import type { SeparatorItems } from "../mutable-state/types";
import type { RegisteredResizeAxis } from "../types";
import { findNearestValue } from "./findNearestValue";
import { getSnapDeltas } from "./getSnapDeltas";
import { layoutNumbersEqual } from "./layoutNumbersEqual";

// Percentage an arrow key moves a separator by (unless the items on either side of it have snap sizes)
const KEYBOARD_STEP = 5;

/**
 * Delta (a percentage) for an arrow key press on a separator:
 * the nearest snap size in that direction (if the items on either side of the separator have snap sizes),
 * otherwise the default step.
 *
 * Returns undefined if the separator should not move (because there are no snap sizes in that direction).
 */
export function getKeyboardStepDelta({
  axis,
  axisState,
  direction,
  items
}: {
  axis: RegisteredResizeAxis;
  axisState: MountedAxisState;
  direction: -1 | 1;
  items: SeparatorItems;
}): number | undefined {
  const defaultDelta = direction * KEYBOARD_STEP;

  const snapDeltas = getSnapDeltas({
    initialLayout: axisState.layout,
    itemConstraints: axisState.derivedItemConstraints,
    pivotIndices: items.map((item) => axis.items.indexOf(item)),
    trigger: "keyboard"
  });
  if (snapDeltas.length === 0) {
    return defaultDelta;
  }

  const deltasAhead = snapDeltas.filter(
    (delta) => direction * delta > 0 && !layoutNumbersEqual(delta, 0)
  );
  return findNearestValue(deltasAhead, 0);
}
