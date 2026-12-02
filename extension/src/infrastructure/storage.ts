const storageArea = chrome.storage.local;

export const extensionAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const items = await storageArea.get(key);
    const value = items[key];
    return typeof value === 'string' ? value : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    await storageArea.set({ [key]: value });
  },
  async removeItem(key: string): Promise<void> {
    await storageArea.remove(key);
  }
};
