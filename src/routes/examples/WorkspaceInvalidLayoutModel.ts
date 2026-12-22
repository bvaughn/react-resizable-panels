// <begin>

import type { WorkspaceModel } from "react-resizable-panels";

type TabData = { kind: "counter" | "notes" };

const invalidLayoutModel: WorkspaceModel<TabData> = {
  version: 1,
  root: {
    type: "split",
    id: "root",
    orientation: "horizontal",
    children: [
      {
        type: "tabset",
        id: "left",
        minWidth: "300px",
        tabs: [{ id: "counter", title: "Counter", data: { kind: "counter" } }]
      },
      {
        type: "tabset",
        id: "right",
        minWidth: "300px",
        tabs: [{ id: "notes", title: "Notes", data: { kind: "notes" } }]
      }
    ]
  }
};

// <end>

export { invalidLayoutModel, type TabData };
