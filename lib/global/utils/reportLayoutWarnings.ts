import type { MountedAxes } from "../mutable-state/axes";
import type { RegisteredResizeAxis } from "../types";
import { getLayoutWarning } from "./getLayoutWarning";
import { updateLayoutWarningAttribute } from "./updateLayoutWarningAttribute";
import { warnAboutUnfillableLayout } from "./warnAboutUnfillableLayout";

/**
 * Warns about an axis whose constraints keep its layout from filling it, and updates its element's data-layout-warning attribute.
 * Call this whenever the axis' state changes (or the axis is removed), in development builds only.
 */
export function reportLayoutWarnings(
  axis: RegisteredResizeAxis,
  mountedAxes: MountedAxes
) {
  const state = mountedAxes.get(axis);
  const warning = state ? getLayoutWarning(state) : undefined;
  if (state) {
    warnAboutUnfillableLayout(axis, warning);
  }

  updateLayoutWarningAttribute(axis.element, mountedAxes, { axis, warning });
}
