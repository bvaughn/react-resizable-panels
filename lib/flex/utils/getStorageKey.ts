export function getStorageKey(id: string, panelIds: string[]): string {
  // Match the key order of Layout objects, which list integer-like ids first (e.g. "2" before "10")
  const orderedPanelIds = Object.keys(
    Object.fromEntries(panelIds.map((panelId) => [panelId, true]))
  );

  return `react-resizable-panels:${[id, ...orderedPanelIds].join(":")}`;
}
