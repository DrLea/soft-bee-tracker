/** Sessions copied from the website before the extension minted its own. */
const SHARED_WEBSITE_SESSION_KEY = /^sb-[a-z0-9]+-auth-token/;

export function sharedWebsiteSessionKeys(keys: readonly string[]): string[] {
  return keys.filter((key) => SHARED_WEBSITE_SESSION_KEY.test(key));
}
