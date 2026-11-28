import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStableCallback } from "../../shared/hooks/useStableCallback";
import type { WorkspaceContextType } from "../contexts/WorkspaceContext";
import { getModelIndex } from "../models/getModelIndex";
import type {
  DragSource,
  KeyboardMoveAnnouncementArgs,
  TabDropTarget,
  WorkspaceModel,
  WorkspaceProps
} from "../types";
import type { DragStore } from "../utils/createDragStore";
import { getDefaultKeyboardMoveAnnouncement } from "../utils/getDefaultKeyboardMoveAnnouncement";
import { getKeyboardMoveTargets } from "../utils/getKeyboardMoveTargets";
import { isRightToLeft } from "../utils/isRightToLeft";
import { isTabsetCollapsed } from "../utils/isTabsetCollapsed";

type KeyboardMoveState = {
  tabId: string;
  // -1 until a target has been chosen
  targetIndex: number;
  targets: TabDropTarget[];
};

const KEYBOARD_MOVE_ANNOUNCEMENT_DURATION = 10_000;

/**
 * Moves tabs from the keyboard (move mode, started with Ctrl+M; see WorkspaceContextType.keyboardMove):
 * the targets are chosen when it starts (and it's canceled if the model changes),
 * and the tab is shown as the drag source and the chosen target as the drop target, so they're shown like a drag's (see DropIndicator).
 *
 * Returns the text to announce (with a live region) for each step, whether a tab is being moved (so the drop indicator is shown),
 * and the keyboardMove handlers (passed to WorkspaceContext).
 */
export function useKeyboardMove<TabData = unknown, TabsetData = unknown>({
  collapseOverrides,
  dragStore,
  getKeyboardMoveAnnouncement,
  getModel,
  isDropDisabled,
  model: renderedModel,
  onDrop,
  requestFocus,
  rootElement
}: {
  collapseOverrides: { [tabsetId: string]: boolean };
  dragStore: DragStore;
  getKeyboardMoveAnnouncement: WorkspaceProps<
    TabData,
    TabsetData
  >["getKeyboardMoveAnnouncement"];
  getModel: () => WorkspaceModel;
  isDropDisabled: (
    source: DragSource,
    target: TabDropTarget,
    isCopy: boolean
  ) => boolean;
  /** Move mode is canceled when this changes */
  model: WorkspaceModel;
  /** Returns whether the tab was moved */
  onDrop: (
    source: DragSource,
    target: TabDropTarget,
    isCopy: boolean,
    canMove: boolean
  ) => boolean;
  /** Asks for a tab to be focused after it re-renders */
  requestFocus: (tabId: string) => void;
  rootElement: HTMLElement | null;
}): {
  announcement: string;
  isKeyboardMoving: boolean;
  keyboardMove: WorkspaceContextType["keyboardMove"];
} {
  const keyboardMoveRef = useRef<KeyboardMoveState | undefined>(undefined);
  const [isKeyboardMoving, setIsKeyboardMoving] = useState(false);
  const [keyboardMoveAnnouncement, setKeyboardMoveAnnouncement] = useState("");
  const keyboardMoveAnnouncementTimeoutRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined);
  useEffect(
    () => () => clearTimeout(keyboardMoveAnnouncementTimeoutRef.current),
    []
  );

  // Described with the model the targets were chosen from (e.g. a tabset that a drop splits, as it was before the drop)
  const announceKeyboardMove = useStableCallback(
    (
      type: KeyboardMoveAnnouncementArgs["type"],
      { tabId, targetIndex, targets }: KeyboardMoveState,
      announcedModel: WorkspaceModel
    ) => {
      const { tabsById, tabsetsById } = getModelIndex(announcedModel);
      const tab = tabsById.get(tabId);
      if (!tab) {
        return;
      }

      const target = targets[targetIndex];
      const args = {
        model: announcedModel,
        tab,
        target,
        targetCount: targets.length,
        targetIndex,
        targetTabset:
          target && "tabsetId" in target
            ? tabsetsById.get(target.tabsetId)
            : undefined,
        type
      };
      const defaultAnnouncement = getDefaultKeyboardMoveAnnouncement(args);

      const announcement = getKeyboardMoveAnnouncement
        ? getKeyboardMoveAnnouncement({
            ...args,
            defaultAnnouncement
          } as KeyboardMoveAnnouncementArgs<TabData, TabsetData>)
        : defaultAnnouncement;

      // Screen readers only speak changes to a live region, so a repeated announcement gets an invisible trailing character to change it;
      // the text is cleared after a while, so it doesn't linger
      setKeyboardMoveAnnouncement((prev) =>
        prev === announcement ? announcement + "\u00A0" : announcement
      );
      clearTimeout(keyboardMoveAnnouncementTimeoutRef.current);
      keyboardMoveAnnouncementTimeoutRef.current = setTimeout(
        () => setKeyboardMoveAnnouncement(""),
        KEYBOARD_MOVE_ANNOUNCEMENT_DURATION
      );
    }
  );

  const endKeyboardMove = useStableCallback(() => {
    keyboardMoveRef.current = undefined;
    dragStore.setDragSource(undefined);
    dragStore.setDropTarget(undefined);
    setIsKeyboardMoving(false);
  });

  const cancelKeyboardMove = useStableCallback((tabId: string) => {
    const state = keyboardMoveRef.current;
    if (state?.tabId === tabId) {
      endKeyboardMove();
      announceKeyboardMove("cancel", state, getModel());
    }
  });

  // Targets are checked by disableDrop (like a drag's) when move mode starts, so the arrow keys only choose targets that accept the tab
  const startKeyboardMove = useStableCallback((tabId: string) => {
    const current = keyboardMoveRef.current;
    if (current) {
      cancelKeyboardMove(current.tabId);
    } else if (dragStore.getState().dragSource !== undefined) {
      // A drag is in progress
      return;
    }

    const currentModel = getModel();
    const source: DragSource = { tabId, type: "tab" };
    const targets = getKeyboardMoveTargets({
      isCollapsed: (tabset) => isTabsetCollapsed(tabset, collapseOverrides),
      isRightToLeft: isRightToLeft(rootElement),
      model: currentModel,
      tabId
    }).filter((target) => !isDropDisabled(source, target, false));

    const state: KeyboardMoveState = { tabId, targetIndex: -1, targets };
    if (targets.length > 0) {
      keyboardMoveRef.current = state;
      dragStore.setDragSource(source);
      setIsKeyboardMoving(true);
    }

    announceKeyboardMove("start", state, currentModel);
  });

  // Moves the tab like dropping it at the chosen target would; it keeps focus (in its new place)
  const dropKeyboardMove = useStableCallback((state: KeyboardMoveState) => {
    const target = state.targets[state.targetIndex];
    const currentModel = getModel();
    endKeyboardMove();

    if (
      target &&
      onDrop({ tabId: state.tabId, type: "tab" }, target, false, true)
    ) {
      requestFocus(state.tabId);
      announceKeyboardMove("drop", state, currentModel);
    } else {
      announceKeyboardMove("cancel", state, currentModel);
    }
  });

  // The arrow keys cycle through the targets (wrapping at the ends), and Home and End choose the first and last ones
  const handleKeyboardMoveKey = useStableCallback(
    (tabId: string, key: string) => {
      const state = keyboardMoveRef.current;
      if (state?.tabId !== tabId) {
        return false;
      }

      const { targetIndex, targets } = state;
      let nextIndex: number;
      switch (key) {
        case "ArrowDown":
        case "ArrowRight": {
          nextIndex = (targetIndex + 1) % targets.length;
          break;
        }
        case "ArrowLeft":
        case "ArrowUp": {
          nextIndex = targetIndex <= 0 ? targets.length - 1 : targetIndex - 1;
          break;
        }
        case "End": {
          nextIndex = targets.length - 1;
          break;
        }
        case "Enter": {
          dropKeyboardMove(state);
          return true;
        }
        case "Escape": {
          cancelKeyboardMove(tabId);
          return true;
        }
        case "Home": {
          nextIndex = 0;
          break;
        }
        default: {
          return false;
        }
      }

      const next = { ...state, targetIndex: nextIndex };
      keyboardMoveRef.current = next;
      dragStore.setDropTarget(targets[nextIndex]);
      announceKeyboardMove("target", next, getModel());

      return true;
    }
  );

  const isKeyboardMovingTab = useCallback(
    (tabId: string) => keyboardMoveRef.current?.tabId === tabId,
    []
  );

  const keyboardMove = useMemo(
    () => ({
      cancel: cancelKeyboardMove,
      handleKey: handleKeyboardMoveKey,
      isMoving: isKeyboardMovingTab,
      start: startKeyboardMove
    }),
    [
      cancelKeyboardMove,
      handleKeyboardMoveKey,
      isKeyboardMovingTab,
      startKeyboardMove
    ]
  );

  // The targets were chosen for the model as it was when move mode started
  useEffect(() => {
    const state = keyboardMoveRef.current;
    if (state) {
      cancelKeyboardMove(state.tabId);
    }
  }, [cancelKeyboardMove, renderedModel]);

  // Pressing a pointer (e.g. to start dragging) ends move mode
  useEffect(() => {
    if (!rootElement) {
      return;
    }

    const cancel = () => {
      const state = keyboardMoveRef.current;
      if (state) {
        cancelKeyboardMove(state.tabId);
      }
    };
    rootElement.addEventListener("pointerdown", cancel, true);

    // A drag entering the page (from outside, or another workspace) may set its own drop target, which would no longer match the chosen one
    const ownerDocument = rootElement.ownerDocument;
    ownerDocument.addEventListener("dragenter", cancel, true);

    return () => {
      rootElement.removeEventListener("pointerdown", cancel, true);
      ownerDocument.removeEventListener("dragenter", cancel, true);
    };
  }, [cancelKeyboardMove, rootElement]);

  // Escape is handled during the capture phase while moving, before other listeners (e.g. one that closes a dialog the workspace is in), like canceling a drag
  useEffect(() => {
    if (!isKeyboardMoving || !rootElement) {
      return;
    }

    // The window's capture phase comes before any listener on the document (including ones added earlier), and may be a popout's
    const target: EventTarget =
      rootElement.ownerDocument.defaultView ?? rootElement.ownerDocument;
    const onKeyDown = (event: KeyboardEvent) => {
      const state = keyboardMoveRef.current;
      if (
        state &&
        event.key === "Escape" &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        event.preventDefault();
        event.stopPropagation();
        cancelKeyboardMove(state.tabId);
      }
    };
    target.addEventListener("keydown", onKeyDown as EventListener, true);

    return () => {
      target.removeEventListener("keydown", onKeyDown as EventListener, true);
    };
  }, [cancelKeyboardMove, isKeyboardMoving, rootElement]);

  return {
    announcement: keyboardMoveAnnouncement,
    isKeyboardMoving,
    keyboardMove
  };
}
