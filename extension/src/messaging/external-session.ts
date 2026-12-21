import { isExtensionRequest } from './messaging';

// keep in sync with EXTENSION_AUTH_PATH in ./bridge.ts
const EXTENSION_AUTH_PATH = '/extension/auth';

export interface ExternalMessageSender {
  url?: string;
  origin?: string;
  // 0 is the top window. Chrome omits this when the sender is not a tab.
  frameId?: number;
}

export interface ExternalStoreSession {
  tokenHash: string;
}

/**
 * Web pages may only hand a session in from the top-level auth page.
 * externally_connectable matches the whole app origin because login client-navigates here.
 * A child frame is rejected so framing the auth page cannot link the extension.
 * `message` is the untyped chrome external payload.
 */
export function readExternalStoreSession(
  message: unknown,
  sender: ExternalMessageSender,
  allowedOrigins: readonly string[]
): ExternalStoreSession | null {
  if (sender.frameId !== 0) {
    return null;
  }

  const pageOrigin = readAuthPageOrigin(sender.url, allowedOrigins);

  if (!pageOrigin) {
    return null;
  }

  if (sender.origin !== undefined && sender.origin !== pageOrigin) {
    return null;
  }

  if (!isExtensionRequest(message) || message.type !== 'STORE_SESSION') {
    return null;
  }

  return {
    tokenHash: message.tokenHash
  };
}

/**
 * The signed-in site may tell the extension to drop its own session.
 * Any app-origin page can send this; it carries no tokens.
 */
export function readExternalClearSession(message: unknown, sender: ExternalMessageSender, allowedOrigins: readonly string[]): boolean {
  const pageOrigin = readAllowedOrigin(sender.url, allowedOrigins);

  if (!pageOrigin) {
    return false;
  }

  if (sender.origin !== undefined && sender.origin !== pageOrigin) {
    return false;
  }

  return isExtensionRequest(message) && message.type === 'CLEAR_SESSION';
}

function readAuthPageOrigin(value: string | undefined, allowedOrigins: readonly string[]): string | null {
  const url = readPageUrl(value, allowedOrigins);

  if (!url || url.pathname !== EXTENSION_AUTH_PATH) {
    return null;
  }

  return url.origin;
}

function readAllowedOrigin(value: string | undefined, allowedOrigins: readonly string[]): string | null {
  return readPageUrl(value, allowedOrigins)?.origin ?? null;
}

function readPageUrl(value: string | undefined, allowedOrigins: readonly string[]): URL | null {
  if (!value) {
    return null;
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (!allowedOrigins.includes(url.origin)) {
    return null;
  }

  return url;
}
