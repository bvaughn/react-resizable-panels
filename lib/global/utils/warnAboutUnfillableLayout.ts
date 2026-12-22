import { warnOnce } from "../../shared/utils/warnOnce";
import type { RegisteredResizeAxis } from "../types";
import type { LayoutWarning } from "./getLayoutWarning";

// Each axis only warns once per kind of warning, since it would otherwise warn on every resize
export function warnAboutUnfillableLayout(
  axis: RegisteredResizeAxis,
  warning: LayoutWarning | undefined
) {
  switch (warning) {
    case "overfilled": {
      warnOnce(
        `${axis.warningPrefix} can't fit in its container without breaking its minimum size constraints; ` +
          "lower a minimum size or give the container a minimum size with CSS"
      );
      break;
    }
    case "underfilled": {
      warnOnce(
        `${axis.warningPrefix} can't fill its container without breaking its maximum size constraints; ` +
          "remove a maximum size or limit the container's size with CSS"
      );
      break;
    }
  }
}
