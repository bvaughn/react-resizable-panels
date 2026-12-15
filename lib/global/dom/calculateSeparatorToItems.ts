import { calculateHitRegions } from "./calculateHitRegions";
import type { SeparatorToItemsMap } from "../mutable-state/types";
import type { RegisteredResizeAxis } from "../types";

/**
 * Maps each separator to the items beside it (based on their current offsets).
 */
export function calculateSeparatorToItems(
  axis: RegisteredResizeAxis
): SeparatorToItemsMap {
  const separatorToItems: SeparatorToItemsMap = new Map();

  // Include disabled separators because enabling them later does not rebuild this map.
  // The keyboard handler checks disabled state before resizing.
  calculateHitRegions({ axis, includeDisabled: true }).forEach((hitRegion) => {
    if (hitRegion.separator) {
      separatorToItems.set(hitRegion.separator, hitRegion.items);
    }
  });

  return separatorToItems;
}
