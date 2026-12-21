import { sharedWebsiteSessionKeys } from './session-keys';

function authStorage(): typeof chrome.storage.local {
  return chrome.storage.local;
}

export const extensionAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const items = await authStorage().get(key);
    const value = items[key];
    return typeof value === 'string' ? value : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    await authStorage().set({ [key]: value });
  },
  async removeItem(key: string): Promise<void> {
    await authStorage().remove(key);
  }
};

/** Deletes a previously copied website refresh token without sending it to Auth. */
export async function forgetSharedWebsiteSession(): Promise<void> {
  const stored = await authStorage().get(null);
  const keys = sharedWebsiteSessionKeys(Object.keys(stored));

  if (keys.length === 0) {
    return;
  }

  await authStorage().remove(keys);
}
