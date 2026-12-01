import { useRef, type Ref } from "react";
import { useStableCallback } from "./useStableCallback";

type PossibleRef<Type> = Ref<Type> | undefined;

export function useMergedRefs<Type>(...refs: PossibleRef<Type>[]) {
  const cleanupCallbacksRef = useRef<(() => void)[] | undefined>(undefined);

  return useStableCallback((value: Type | null) => {
    if (value === null && cleanupCallbacksRef.current) {
      const cleanupCallbacks = cleanupCallbacksRef.current;
      cleanupCallbacksRef.current = undefined;
      cleanupCallbacks.forEach((cleanup) => cleanup());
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

    // Detach through the null callback to remain compatible with React 18.
    cleanupCallbacksRef.current = value === null ? undefined : cleanupCallbacks;
  });
}
