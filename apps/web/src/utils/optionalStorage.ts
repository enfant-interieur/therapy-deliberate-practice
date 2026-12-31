// Optional browser state only. Never mask failed credential writes or transactions.
export function withLocalStorage<T>(
  action: (storage: Storage) => T,
): T | undefined {
  try {
    return action(window.localStorage);
  } catch {
    // Reading the property itself can fail, as can any subsequent operation.
    return undefined;
  }
}
