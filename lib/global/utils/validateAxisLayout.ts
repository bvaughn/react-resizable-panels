import { assert } from "../../shared/utils/assert";
import type { Layout, ResizeItemConstraints } from "../types";
import { compareLayoutNumbers } from "./compareLayoutNumbers";
import { formatLayoutNumber } from "./formatLayoutNumber";
import { layoutNumbersEqual } from "./layoutNumbersEqual";
import { validateItemSize } from "./validateItemSize";

// All units must be in percentages; pixel values should be pre-converted
export function validateAxisLayout({
  layout,
  itemConstraints
}: {
  layout: Layout;
  itemConstraints: ResizeItemConstraints[];
}): Layout {
  const prevLayout = itemConstraints.map(({ itemId }) => layout[itemId]);
  const nextLayout = [...prevLayout];

  const nextLayoutTotalSize = nextLayout.reduce(
    (accumulated, current) => accumulated + current,
    0
  );

  // Validate layout expectations
  if (Object.keys(layout).length !== itemConstraints.length) {
    throw Error(
      `Invalid ${itemConstraints.length} panel layout: ${Object.values(layout)
        .map((size) => `${size}%`)
        .join(", ")}`
    );
  } else if (
    !layoutNumbersEqual(nextLayoutTotalSize, 100) &&
    nextLayout.length > 0
  ) {
    for (let index = 0; index < itemConstraints.length; index++) {
      const unsafeSize = nextLayout[index];
      assert(unsafeSize != null, `No layout data found for index ${index}`);
      const safeSize = (100 / nextLayoutTotalSize) * unsafeSize;
      nextLayout[index] = safeSize;
    }
  }

  let remainingSize = 0;

  // First pass: Validate the proposed layout given each panel's constraints
  for (let index = 0; index < itemConstraints.length; index++) {
    const prevSize = prevLayout[index];
    assert(prevSize != null, `No layout data found for index ${index}`);

    const unsafeSize = nextLayout[index];
    assert(unsafeSize != null, `No layout data found for index ${index}`);

    const safeSize = validateItemSize({
      overrideDisabledItems: true,
      itemConstraints: itemConstraints[index],
      prevSize,
      size: unsafeSize
    });

    if (unsafeSize != safeSize) {
      remainingSize += unsafeSize - safeSize;

      nextLayout[index] = safeSize;
    }
  }

  // If there is additional, left over space, assign it to any panel(s) that permits it
  // (It's not worth taking multiple additional passes to evenly distribute)
  if (!layoutNumbersEqual(remainingSize, 0)) {
    for (let index = 0; index < itemConstraints.length; index++) {
      const prevSize = nextLayout[index];
      assert(prevSize != null, `No layout data found for index ${index}`);
      const unsafeSize = prevSize + remainingSize;
      const safeSize = validateItemSize({
        overrideDisabledItems: true,
        itemConstraints: itemConstraints[index],
        prevSize,
        size: unsafeSize
      });

      if (prevSize !== safeSize) {
        remainingSize -= safeSize - prevSize;
        nextLayout[index] = safeSize;

        // Once we've used up the remainder, bail
        if (layoutNumbersEqual(remainingSize, 0)) {
          break;
        }
      }
    }
  }

  // If space is still left over, the panels that could take it are at their max sizes and the rest are collapsed panels that it doesn't take past their collapse threshold
  // A collapsed panel is the only one that can take it then, so expand the first one to (at least) its min size; the next pass takes back any overshoot
  if (remainingSize > 0 && !layoutNumbersEqual(remainingSize, 0)) {
    for (let index = 0; index < itemConstraints.length; index++) {
      const { collapsedSize, collapsible, maxSize, minSize } =
        itemConstraints[index];
      const prevSize = nextLayout[index];
      if (!collapsible || !layoutNumbersEqual(prevSize, collapsedSize)) {
        continue;
      }

      const safeSize = Math.min(
        Math.max(prevSize + remainingSize, minSize),
        maxSize
      );
      remainingSize -= safeSize - prevSize;
      nextLayout[index] = formatLayoutNumber(safeSize);
      break;
    }
  }

  // A collapsed panel can only be collapsed or at least its min size, so giving it left over space can overshoot
  // (e.g. when the other panels are at their max sizes and the left over space is at least half its min size)
  // The previous pass only takes the excess back from panels after it; take whatever remains from any panel that can spare it
  // (never below its min size, never from a collapsed panel)
  if (remainingSize < 0 && !layoutNumbersEqual(remainingSize, 0)) {
    for (let index = 0; index < itemConstraints.length; index++) {
      const { collapsedSize, collapsible, minSize } = itemConstraints[index];
      const prevSize = nextLayout[index];
      if (collapsible && layoutNumbersEqual(prevSize, collapsedSize)) {
        continue;
      }

      const safeSize = Math.max(prevSize + remainingSize, minSize);
      if (compareLayoutNumbers(safeSize, prevSize) < 0) {
        remainingSize += prevSize - safeSize;
        nextLayout[index] = formatLayoutNumber(safeSize);

        if (layoutNumbersEqual(remainingSize, 0)) {
          break;
        }
      }
    }
  }

  return nextLayout.reduce<Layout>((accumulated, current, index) => {
    accumulated[itemConstraints[index].itemId] = current;
    return accumulated;
  }, {});
}
