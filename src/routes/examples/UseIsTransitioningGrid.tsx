import { Cell } from "react-resizable-panels";

function Chart() {
  return null;
}

function ChartPlaceholder() {
  return null;
}

// <begin>

import { useEffect, useRef, useState, type RefObject } from "react";
import { useIsResizing } from "react-resizable-panels";

function useIsTransitioning(ref: RefObject<HTMLElement | null>) {
  const [isTransitioning, setIsTransitioning] = useState(false);

  useEffect(() => {
    const grid = ref.current?.closest<HTMLElement>("[data-grid]");
    if (!grid) {
      return;
    }

    let running = 0;
    const update = (event: TransitionEvent) => {
      if (
        event.target !== grid ||
        !event.propertyName.startsWith("grid-template-")
      ) {
        return;
      }

      if (event.type === "transitionrun") {
        running++;
      } else if (running > 0) {
        running--;
      }
      setIsTransitioning(running > 0);
    };

    grid.addEventListener("transitionrun", update);
    grid.addEventListener("transitionend", update);
    grid.addEventListener("transitioncancel", update);

    return () => {
      grid.removeEventListener("transitionrun", update);
      grid.removeEventListener("transitionend", update);
      grid.removeEventListener("transitioncancel", update);
    };
  }, [ref]);

  return isTransitioning;
}

function ChartCellContent() {
  const ref = useRef<HTMLDivElement>(null);
  const isResizing = useIsResizing();
  const isTransitioning = useIsTransitioning(ref);

  return (
    <div ref={ref}>
      {isResizing || isTransitioning ? <ChartPlaceholder /> : <Chart />}
    </div>
  );
}

/* prettier-ignore */
<Cell column={0} row={0}><ChartCellContent /></Cell>

// <end>

// eslint-disable-next-line react-refresh/only-export-components
export { ChartCellContent, useIsTransitioning };
