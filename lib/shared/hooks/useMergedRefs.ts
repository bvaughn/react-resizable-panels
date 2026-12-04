import { useRef, type Ref } from "react";
import { runCleanups } from "../utils/runCleanups";
import { useStableCallback } from "./useStableCallback";

type PossibleRef<Type> = Ref<Type> | undefined;

export function useMergedRefs<Type>(...refs: PossibleRef<Type>[]) {
  const cleanupCallbacksRef = useRef<(() => void)[] | undefined>(undefined);

  // This callback intentionally returns undefined: React 18 and 19 both detach it by calling it with null,
  // and the stored cleanup functions are run from that call.
  return useStableCallback((value: Type | null) => {
    const storedCleanups = cleanupCallbacksRef.current;
    cleanupCallbacksRef.current = undefined;

    // Run the cleanups from the previous attach.
    // Normally this is React's null detach call; a non-null value while attached is defensive only, since React always detaches first.
    if (storedCleanups) {
      runCleanups(storedCleanups);
    }

    if (value === null) {
      if (!storedCleanups) {
        refs.forEach((ref) => {
          if (typeof ref === "function") {
            ref(null);
          } else if (ref) {
            ref.current = null;
          }
        });
      }
      return;
    }

    const cleanupCallbacks: (() => void)[] = [];
    refs.forEach((ref) => {
      if (ref) {
        switch (typeof ref) {
          case "function": {
            const cleanup = ref(value);
            cleanupCallbacks.push(
              typeof cleanup === "function" ? cleanup : () => ref(null)
            );
            break;
          }
          case "object": {
            ref.current = value;
            cleanupCallbacks.push(() => {
              ref.current = null;
            });
            break;
          }
        }
      }
    });
    cleanupCallbacksRef.current = cleanupCallbacks;
  });
}
