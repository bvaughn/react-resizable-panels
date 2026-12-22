import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetWarnOnceForTest } from "../../shared/utils/warnOnce";
import type { MountedAxisState } from "../mutable-state/axes";
import type { Layout, RegisteredResizeAxis } from "../types";
import { getLayoutWarning } from "./getLayoutWarning";
import { warnAboutUnfillableLayout } from "./warnAboutUnfillableLayout";

function warn(
  layout: Layout,
  state: Partial<MountedAxisState> = {},
  id = "group"
) {
  warnAboutUnfillableLayout(
    { warningPrefix: `Group "${id}"` } as RegisteredResizeAxis,
    getLayoutWarning({
      axisSize: 1000,
      defaultLayoutDeferred: false,
      layout,
      ...state
    } as MountedAxisState)
  );
}

describe("warnAboutUnfillableLayout", () => {
  let spy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetWarnOnceForTest();
    spy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    spy.mockRestore();
  });

  test("should not warn about layouts that total 100%", () => {
    warn({ a: 50, b: 50 });
    warn({ a: 33.333, b: 33.333, c: 33.333 });
    warn({ a: 33.334, b: 33.333, c: 33.334 });
    expect(spy).not.toHaveBeenCalled();
  });

  test("should not warn while the layout can't be measured", () => {
    warn({ a: 50 }, { defaultLayoutDeferred: true });
    warn({ a: 50 }, { axisSize: 0 });
    warn({});
    expect(spy).not.toHaveBeenCalled();
  });

  test("should warn once per layout about layouts that don't fill their container", () => {
    warn({ a: 90, b: 0 });
    warn({ a: 80, b: 0 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining(`Group "group" can't fill its container`)
    );

    warn({ a: 90, b: 0 }, {}, "other");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  test("should warn once per layout about layouts that don't fit in their container", () => {
    warn({ a: 60, b: 60 });
    warn({ a: 70, b: 60 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining(`Group "group" can't fit in its container`)
    );
  });
});
