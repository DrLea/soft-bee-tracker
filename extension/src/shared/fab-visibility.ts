const STORAGE_KEY = 'soft-bee-fab-visible';

/** Missing storage means visible, so existing installs keep the button. */
export async function loadFabVisible(): Promise<boolean> {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    return stored[STORAGE_KEY] !== false;
  } catch {
    return true;
  }
}

export async function saveFabVisible(visible: boolean): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: visible });
}

/** Sync the preference when another tab, the popup, or this page updates chrome.storage.local. */
export function subscribeFabVisible(onChange: (visible: boolean) => void): () => void {
  function handleChange(changes: Record<string, chrome.storage.StorageChange>, areaName: string) {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) {
      return;
    }

    onChange(changes[STORAGE_KEY].newValue !== false);
  }

  chrome.storage.onChanged.addListener(handleChange);
  return () => chrome.storage.onChanged.removeListener(handleChange);
}
