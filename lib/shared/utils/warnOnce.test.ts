import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resetWarnOnceForTest, warnOnce } from "./warnOnce";

describe("warnOnce", () => {
  let spy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetWarnOnceForTest();
    spy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    spy.mockRestore();
  });

  test("should log each distinct message once", () => {
    warnOnce("a");
    warnOnce("a");
    warnOnce("b");

    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenNthCalledWith(1, "react-resizable-panels: a");
    expect(spy).toHaveBeenNthCalledWith(2, "react-resizable-panels: b");
  });
});
