import type { MountedAxes } from "../mutable-state/axes";
import type { RegisteredResizeAxis } from "../types";
import { getLayoutWarning, type LayoutWarning } from "./getLayoutWarning";

export const LAYOUT_WARNING_ATTRIBUTE = "data-layout-warning";

const LAYOUT_WARNINGS: LayoutWarning[] = ["overfilled", "underfilled"];

// Reflects the layout warnings of every axis that shares the element (a Grid has two) so that they can be styled;
// e.g. [data-layout-warning~="underfilled"]
export function updateLayoutWarningAttribute(
  element: HTMLElement,
  mountedAxes: MountedAxes,
  known?: { axis: RegisteredResizeAxis; warning: LayoutWarning | undefined }
) {
  const warnings = new Set<LayoutWarning>();
  mountedAxes.forEach((state, axis) => {
    if (axis.element === element) {
      const warning =
        known?.axis === axis ? known.warning : getLayoutWarning(state);
      if (warning) {
        warnings.add(warning);
      }
    }
  });

  if (warnings.size > 0) {
    const value = LAYOUT_WARNINGS.filter((warning) =>
      warnings.has(warning)
    ).join(" ");
    if (element.getAttribute(LAYOUT_WARNING_ATTRIBUTE) !== value) {
      element.setAttribute(LAYOUT_WARNING_ATTRIBUTE, value);
    }
  } else {
    element.removeAttribute(LAYOUT_WARNING_ATTRIBUTE);
  }
}
