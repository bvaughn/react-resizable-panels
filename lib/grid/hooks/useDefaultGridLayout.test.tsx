// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, test } from "vitest";
import { setDefaultElementBounds } from "../../shared/utils/test/mockBoundingClientRect";
import type { LayoutStorage } from "../../flex/types";
import { Cell } from "../components/Cell";
import { Grid } from "../components/Grid";
import type { GridImperativeHandle } from "../types";
import { useDefaultGridLayout } from "./useDefaultGridLayout";

function createStorage(values: { [key: string]: string } = {}) {
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => {
      values[key] = value;
    },
    values
  } satisfies LayoutStorage & { values: { [key: string]: string } };
}

function TestGrid({
  gridRef,
  storage
}: {
  gridRef: { current: GridImperativeHandle | null };
  storage: LayoutStorage;
}) {
  const { defaultLayout, onLayoutChanged } = useDefaultGridLayout({
    id: "test",
    storage
  });

  return (
    <Grid
      columns={2}
      defaultLayout={defaultLayout}
      gridRef={gridRef}
      onLayoutChanged={onLayoutChanged}
      rows={2}
    >
      <Cell row={0} column={0} />
    </Grid>
  );
}

describe("useDefaultGridLayout", () => {
  const equal = { "0": 50, "1": 50 };
  const columns = { "0": 25, "1": 75 };
  const rows = { "0": 40, "1": 60 };

  test.each([
    [{ columns: null }, { columns: equal, rows: equal }],
    [{ rows: null }, { columns: equal, rows: equal }],
    [
      { columns: null, rows },
      { columns: equal, rows }
    ],
    [
      { columns, rows: null },
      { columns, rows: equal }
    ],
    [
      { columns: { "0": "25", "1": 75 }, rows },
      { columns: equal, rows }
    ],
    [
      { columns, rows: [40, 60] },
      { columns, rows: equal }
    ],
    [
      { columns: {}, rows },
      { columns: equal, rows }
    ],
    [
      { columns: null, rows: null },
      { columns: equal, rows: equal }
    ],
    [null, { columns: equal, rows: equal }],
    [[], { columns: equal, rows: equal }],
    [{ columns }, { columns, rows: equal }],
    [{ rows }, { columns: equal, rows }]
  ])("restores only valid axes from %j", (saved, expected) => {
    setDefaultElementBounds(new DOMRect(0, 0, 100, 100));

    const storage = createStorage({
      "react-resizable-panels:grid:test": JSON.stringify(saved)
    });
    const gridRef = createRef<GridImperativeHandle>();

    render(<TestGrid gridRef={gridRef} storage={storage} />);
    expect(gridRef.current!.getLayout()).toEqual(expected);
  });

  test("saves and restores layouts", () => {
    setDefaultElementBounds(new DOMRect(0, 0, 100, 100));

    const storage = createStorage();
    const gridRef = createRef<GridImperativeHandle>();

    const { unmount } = render(
      <TestGrid gridRef={gridRef} storage={storage} />
    );
    act(() => {
      gridRef.current!.setLayout({
        columns: { "0": 25, "1": 75 },
        rows: { "0": 40, "1": 60 }
      });
    });

    expect(
      JSON.parse(storage.values["react-resizable-panels:grid:test"])
    ).toEqual({
      columns: { "0": 25, "1": 75 },
      rows: { "0": 40, "1": 60 }
    });

    unmount();

    render(<TestGrid gridRef={gridRef} storage={storage} />);
    expect(gridRef.current!.getLayout()).toEqual({
      columns: { "0": 25, "1": 75 },
      rows: { "0": 40, "1": 60 }
    });
  });
});
