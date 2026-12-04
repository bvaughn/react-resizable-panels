export function runCleanups(cleanups: (() => void)[]) {
  let error: unknown;
  let hasError = false;
  cleanups.forEach((cleanup) => {
    try {
      cleanup();
    } catch (e) {
      if (!hasError) {
        error = e;
        hasError = true;
      }
    }
  });
  if (hasError) {
    throw error;
  }
}
