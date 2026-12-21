import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { LayoutChangedMeta, LayoutStorage } from "../../flex/types";
import type { Layout } from "../../global/types";
import type { GridLayout } from "../types";
import { subscribeToNothing } from "../../shared/utils/subscribeToNothing";

function isAxisLayout(value: unknown): value is Layout {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const sizes = Object.values(value);
  return sizes.length > 0 && sizes.every(Number.isFinite);
}

/**
 * Saves and restores Grid layouts between page loads.
 * It can be configured to store values using `localStorage`, `sessionStorage`, cookies, or any other persistence layer that makes sense for your application.
 */
export function useDefaultGridLayout({
  id,
  onlySaveAfterUserInteractions,
  storage = localStorage
}: {
  /**
   * Uniquely identifies a specific grid/layout.
   */
  id: string;

  /**
   * Only auto-save layouts that were directly caused by user input (e.g. keyboard or mouse events).
   * Ignore layout changes resulting from imperative API calls or window resize events.
   */
  onlySaveAfterUserInteractions?: boolean;

  /**
   * Storage implementation; supports localStorage, sessionStorage, and custom implementations
   * Refer to documentation site for example integrations.
   */
  storage?: LayoutStorage;
}) {
  const storageKey = `react-resizable-panels:grid:${id}`;

  // In the event that a client-only storage API is provided,
  // useSyncExternalStore prevents server/client hydration mismatch warning
  const defaultLayoutString = useSyncExternalStore(
    subscribeToNothing,
    () => storage.getItem(storageKey),
    () => storage.getItem(storageKey)
  );

  const defaultLayout = useMemo<Partial<GridLayout> | undefined>(() => {
    if (defaultLayoutString) {
      try {
        const parsed = JSON.parse(defaultLayoutString);
        const layout: Partial<GridLayout> = {};
        if (isAxisLayout(parsed?.columns)) {
          layout.columns = parsed.columns;
        }
        if (isAxisLayout(parsed?.rows)) {
          layout.rows = parsed.rows;
        }
        if (layout.columns || layout.rows) {
          return layout;
        }
      } catch {
        // Ignore invalid layouts
      }
    }
  }, [defaultLayoutString]);

  const onLayoutChanged = useCallback(
    (layout: GridLayout, meta: LayoutChangedMeta<GridLayout>) => {
      if (onlySaveAfterUserInteractions && !meta.isUserInteraction) {
        return;
      }

      try {
        // Save the requested layout so size-dependent constraints aren't persisted (see #720)
        storage.setItem(
          storageKey,
          JSON.stringify(meta.requestedLayout ?? layout)
        );
      } catch (error) {
        console.error(error);
      }
    },
    [onlySaveAfterUserInteractions, storage, storageKey]
  );

  return {
    /**
     * Pass this value to `Grid` as the `defaultLayout` prop.
     */
    defaultLayout,

    /**
     * Attach this callback on the `Grid` as the `onLayoutChanged` prop.
     */
    onLayoutChanged
  };
}
