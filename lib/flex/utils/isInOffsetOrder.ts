import type { Orientation } from "../types";
import { sortByElementOffset } from "./sortByElementOffset";

/**
 * Checks whether panels (or separators) are (still) sorted by their position along the axis.
 */
export function isInOffsetOrder<Type extends { element: HTMLElement }>(
  orientation: Orientation,
  items: Type[]
): boolean {
  const sorted = sortByElementOffset<Type, Type[]>(orientation, items);

  return sorted.every((item, index) => item === items[index]);
}
