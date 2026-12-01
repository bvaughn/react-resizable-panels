// @vitest-environment jsdom

import { render, renderHook } from "@testing-library/react";
import { createRef, StrictMode } from "react";
import { describe, expect, test, vi } from "vitest";
import { useMergedRefs } from "./useMergedRefs";

describe("useMergedRefs", () => {
  test("should support ref objects and callback refs", () => {
    const callbackRef = vi.fn();
    const refObject = createRef<HTMLDivElement | null>();

    const { result } = renderHook(() => useMergedRefs(callbackRef, refObject));

    expect(callbackRef).not.toHaveBeenCalled();
    expect(refObject.current).toBe(null);

    const div = document.createElement("div");
    result.current(div);

    expect(callbackRef).toHaveBeenCalledTimes(1);
    expect(callbackRef).toHaveBeenCalledWith(div);
    expect(refObject.current).toBe(div);

    result.current(null);

    expect(callbackRef).toHaveBeenCalledTimes(2);
    expect(callbackRef).toHaveBeenCalledWith(null);
    expect(refObject.current).toBe(null);
  });

  test("should run callback cleanup functions when merged refs detach", () => {
    const cleanup = vi.fn();
    const callbackRef = vi.fn(() => cleanup);
    const legacyRef = vi.fn();
    const refObject = createRef<HTMLDivElement>();
    const { result } = renderHook(() =>
      useMergedRefs(callbackRef, legacyRef, refObject)
    );
    const div = document.createElement("div");

    // Keep the merged callback compatible with React 18, which expects no return value.
    expect(result.current(div)).toBeUndefined();
    expect(refObject.current).toBe(div);
    expect(cleanup).not.toHaveBeenCalled();

    result.current(null);

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(callbackRef).toHaveBeenCalledExactlyOnceWith(div);
    expect(legacyRef).toHaveBeenLastCalledWith(null);
    expect(refObject.current).toBeNull();
  });

  test("should clean up each StrictMode ref attachment", () => {
    const cleanup = vi.fn();
    const callbackRef = vi.fn(() => cleanup);
    function Component() {
      const ref = useMergedRefs(callbackRef);
      return <div ref={ref} />;
    }
    const { unmount } = render(
      <StrictMode>
        <Component />
      </StrictMode>
    );

    expect(callbackRef).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledTimes(1);

    unmount();

    expect(callbackRef).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  test("should gracefully ignore undefined refs", () => {
    const { result } = renderHook(() => useMergedRefs(undefined));

    const div = document.createElement("div");
    result.current(div);
  });
});
