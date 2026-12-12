import { isHTMLElement } from "../../shared/utils/isHTMLElement";
import { compare } from "../../vendor/stacking-order";
import { doRectsIntersect } from "./doRectsIntersect";
import { isModal } from "./isModal";
import { isOpenPopover } from "./isOpenPopover";

// This library adds pointer event handlers to the Window for two reasons:
// 1. It allows detecting when the pointer is "near" to a panel border or separator element,
//    (which can be particularly helpful on touch devices)
// 2. It allows detecting pointer interactions that apply to multiple, nearby panels/separators
//    (in the event of e.g. nested groups)
//
// Because events are handled at the Window, it's important to detect when another element is "above" a separator (e.g. a modal)
// as this should prevent the separator element from being clicked.
// This function does that determination.
export function isViableHitTarget({
  axisElement,
  hitRegion,
  pointerEventTarget
}: {
  axisElement: HTMLElement;
  hitRegion: DOMRect;
  pointerEventTarget: EventTarget | null;
}) {
  if (isHTMLElement(pointerEventTarget)) {
    // A modal dialog is rendered in the top layer and makes everything outside of it inert,
    // regardless of where the dialog is in the DOM (e.g. even if it's a descendant of the group).
    // Stacking order comparison can't detect this, so check for it explicitly.
    const dialog = pointerEventTarget.closest("dialog");
    if (dialog && !dialog.contains(axisElement) && isModal(dialog)) {
      return false;
    }

    // An open popover is also rendered in the top layer (above everything else, regardless of its DOM position or z-index);
    // unlike a modal dialog it doesn't make other elements inert, but any pointer event targeting it is not meant for the separator
    const popover = pointerEventTarget.closest("[popover]");
    if (popover && !popover.contains(axisElement) && isOpenPopover(popover)) {
      return false;
    }
  }

  if (
    !isHTMLElement(pointerEventTarget) ||
    pointerEventTarget.contains(axisElement) ||
    axisElement.contains(pointerEventTarget)
  ) {
    // Calculating stacking order has a cost;
    // If either group or element contain the other, the click is safe and we can skip calculating the indices
    return true;
  }

  if (!pointerEventTarget.isConnected) {
    // The target may have been removed from the DOM while the event was being dispatched;
    // a detached element can't be above the separator (and stacking order can't be compared without a common ancestor);
    // detached axes are skipped earlier, by findMatchingHitRegions
    return true;
  }

  if (compare(pointerEventTarget, axisElement) > 0) {
    // If the pointer target is above the separator, check for overlap
    // If they are near each other, but not overlapping, then the separator is still a viable target
    //
    // Note that it's not sufficient to compare only the target
    // The target might be a small element inside of a larger container
    // (For example, a SPAN or a DIV inside of a larger modal dialog)
    let currentElement: HTMLElement | SVGElement | null = pointerEventTarget;
    while (currentElement) {
      if (currentElement.contains(axisElement)) {
        return true;
      } else if (
        doRectsIntersect(currentElement.getBoundingClientRect(), hitRegion)
      ) {
        return false;
      }

      currentElement = currentElement.parentElement;
    }
  }

  return true;
}
