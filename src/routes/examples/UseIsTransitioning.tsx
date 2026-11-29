import { Panel } from "react-resizable-panels";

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
    const panel = ref.current?.closest<HTMLElement>("[data-panel]");
    if (!panel) {
      return;
    }

    let running = 0;
    const update = (event: TransitionEvent) => {
      if (event.target !== panel || event.propertyName !== "flex-grow") {
        return;
      }

      if (event.type === "transitionrun") {
        running++;
      } else if (running > 0) {
        running--;
      }
      setIsTransitioning(running > 0);
    };

    panel.addEventListener("transitionrun", update);
    panel.addEventListener("transitionend", update);
    panel.addEventListener("transitioncancel", update);

    return () => {
      panel.removeEventListener("transitionrun", update);
      panel.removeEventListener("transitionend", update);
      panel.removeEventListener("transitioncancel", update);
    };
  }, [ref]);

  return isTransitioning;
}

function ChartPanelContent() {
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
<Panel><ChartPanelContent /></Panel>

// <end>

// eslint-disable-next-line react-refresh/only-export-components
export { ChartPanelContent, useIsTransitioning };
