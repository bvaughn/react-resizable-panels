import { ChevronDownIcon } from "@heroicons/react/16/solid";
import {
  type KeyboardEvent,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import {
  type TabDropTarget,
  type TabsetNode,
  useParentWorkspace,
  type WorkspaceDropEdge,
  type WorkspaceModel,
  type WorkspaceNode
} from "react-resizable-panels";

// <begin>

function MoveToMenu({ tabset }: { tabset: TabsetNode }) {
  const workspace = useParentWorkspace();
  const buttonRef = useRef<HTMLButtonElement>(null);

  const tab = tabset.tabs.find(({ id }) => id === tabset.selectedId);

  // The imperative API isn't restricted by disableDrag, so the menu checks it
  if (!workspace || !tab || tab.disableDrag) {
    return null;
  }

  // The model is read when the menu opens, so it lists the current tabsets
  const getItems = () =>
    getTargets(workspace.getModel(), tabset).map(({ label, target }) => ({
      label,
      onSelect: () => {
        const workspaceElement = buttonRef.current?.closest("[data-workspace]");

        workspace.moveTab(tab.id, target);

        // Keep focus on the tab in its new place, once it's rendered there
        requestAnimationFrame(() => {
          workspaceElement
            ?.querySelector<HTMLElement>(
              `[data-tab-id="${CSS.escape(tab.id)}"]`
            )
            ?.focus();
        });
      }
    }));

  return (
    <Menu
      buttonRef={buttonRef}
      getItems={getItems}
      label={`Move ${tab.title ?? tab.id} to…`}
    />
  );
}

const EDGES: { [edge in WorkspaceDropEdge]: string } = {
  left: "Left edge of the workspace",
  right: "Right edge of the workspace",
  top: "Top edge of the workspace",
  bottom: "Bottom edge of the workspace"
};

function getTargets(model: WorkspaceModel, tabset: TabsetNode) {
  const floating = model.floating ?? [];
  const isFloating = floating.some(({ id }) => id === tabset.id);
  const isMaximized = model.maximizedTabsetId !== undefined;

  const targets: { label: string; target: TabDropTarget }[] = [];

  // While a tabset is maximized, the rest of the layout is hidden behind it (floating tabsets are shown above it)
  const tabsets = isMaximized
    ? floating
    : [...getTabsets(model.root), ...floating];
  for (const other of tabsets) {
    if (other.id !== tabset.id) {
      targets.push({
        label: `Into ${describeTabset(other)}`,
        target: { region: "center", tabsetId: other.id }
      });
    }
  }

  // Floating tabsets can't be split, and splitting a tabset with its only tab wouldn't change anything
  if (!isFloating && tabset.tabs.length > 1) {
    targets.push(
      {
        label: "Into a new tabset on the right",
        target: { region: "right", tabsetId: tabset.id }
      },
      {
        label: "Into a new tabset below",
        target: { region: "bottom", tabsetId: tabset.id }
      }
    );
  }

  // (Moving a tabset's only tab to an edge that its tabset already fills leaves the layout as it is)
  if (!isMaximized) {
    for (const [edge, label] of Object.entries(EDGES)) {
      targets.push({ label, target: { edge: edge as WorkspaceDropEdge } });
    }
  }

  return targets;
}

function getTabsets(node: WorkspaceNode): TabsetNode[] {
  return node.type === "tabset" ? [node] : node.children.flatMap(getTabsets);
}

// Tabsets don't have titles, so they're named after their selected tabs
function describeTabset(tabset: TabsetNode) {
  const tab =
    tabset.tabs.find(({ id }) => id === tabset.selectedId) ?? tabset.tabs[0];

  return tab ? `the tabset with ${tab.title ?? tab.id}` : "an empty tabset";
}

// <end>

type MenuItem = { label: string; onSelect: () => void };

// A popover is shown above the page, so it isn't clipped by the tabset;
// clicking outside of it closes it, and so does Escape, which also returns focus to the button
function Menu({
  buttonRef,
  getItems,
  label
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  getItems: () => MenuItem[];
  label: string;
}) {
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<MenuItem[]>([]);

  // Focus the first item once the menu is shown
  useLayoutEffect(() => {
    if (isOpen) {
      menuRef.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
    }
  }, [isOpen]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const elements = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>("[role='menuitem']")
    );
    const index = elements.indexOf(document.activeElement as HTMLElement);

    let nextIndex: number;
    switch (event.key) {
      case "ArrowDown": {
        nextIndex = (index + 1) % elements.length;
        break;
      }
      case "ArrowUp": {
        nextIndex = (index - 1 + elements.length) % elements.length;
        break;
      }
      case "Home": {
        nextIndex = 0;
        break;
      }
      case "End": {
        nextIndex = elements.length - 1;
        break;
      }
      case "Tab": {
        // Focus returns to the button, and moves on from there
        menuRef.current?.hidePopover();
        return;
      }
      default: {
        return;
      }
    }

    event.preventDefault();
    elements[nextIndex]?.focus();
  };

  return (
    <>
      <button
        aria-haspopup="menu"
        className="flex items-center gap-0.5 shrink-0 px-1.5 py-0.5 mx-0.5 rounded text-xs text-ink/60 hover:text-ink hover:bg-ink/10 cursor-pointer focus-visible:outline-2! focus-visible:outline-sky-400!"
        popoverTarget={menuId}
        ref={buttonRef}
        title={label}
      >
        Move to…
        <ChevronDownIcon className="w-3 h-3" />
      </button>
      <div
        aria-label={label}
        className="fixed left-auto bottom-auto m-0 p-1 rounded-md bg-slate-800 text-white text-sm shadow-lg"
        id={menuId}
        onBeforeToggle={(event) => {
          const button = buttonRef.current;
          if (event.newState === "open" && button) {
            const rect = button.getBoundingClientRect();
            event.currentTarget.style.top = `${rect.bottom + 4}px`;
            event.currentTarget.style.right = `${window.innerWidth - rect.right}px`;

            setItems(getItems());
          }
        }}
        onKeyDown={onKeyDown}
        onToggle={(event) => setIsOpen(event.newState === "open")}
        popover="auto"
        ref={menuRef}
        role="menu"
      >
        {items.map((item, index) => (
          <button
            className="flex w-full items-center px-2 py-1 rounded hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none cursor-pointer whitespace-nowrap"
            key={index}
            onClick={() => {
              menuRef.current?.hidePopover();
              item.onSelect();
            }}
            role="menuitem"
            tabIndex={-1}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

export { MoveToMenu };
