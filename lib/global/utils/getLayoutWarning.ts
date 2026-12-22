import type { MountedAxisState } from "../mutable-state/axes";
import { layoutNumbersEqual } from "./layoutNumbersEqual";

export type LayoutWarning = "overfilled" | "underfilled";

// Item constraints can conflict with the axis' size (e.g. the max sizes of the expanded items add up to less than it);
// the layout then can't total 100% without breaking them, which usually means the axis is misconfigured
export function getLayoutWarning({
  axisSize,
  defaultLayoutDeferred,
  layout
}: MountedAxisState): LayoutWarning | undefined {
  const sizes = Object.values(layout);
  if (defaultLayoutDeferred || axisSize === 0 || sizes.length === 0) {
    return undefined;
  }

  // Each (rounded) size can be off by up to 0.0005%, and layoutNumbersEqual rounds too, so allow twice that per size
  const totalSize = sizes.reduce((accumulated, size) => accumulated + size, 0);
  if (layoutNumbersEqual(totalSize, 100, sizes.length * 0.001)) {
    return undefined;
  }

  return totalSize < 100 ? "underfilled" : "overfilled";
}
