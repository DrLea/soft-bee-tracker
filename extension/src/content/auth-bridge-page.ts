// Page-world bridge. The one-time sign-in hash goes through the captured
// chrome.runtime.sendMessage. The website refresh token is never forwarded.

export function installAuthBridge(
  runtime: AuthBridgeRuntime,
  page: AuthBridgePage,
  authPath: string,
  publisherKey: string,
  clearerKey: string
): boolean {
  // A third-party page can iframe the auth URL. Do not expose the channel there.
  if (!isTopLevelPage(page)) {
    return false;
  }

  if (!runtime.id || typeof runtime.sendMessage !== 'function') {
    return false;
  }

  // Capture the channel now. A later page script can replace sendMessage; the
  // bound function still delivers only to this extension.
  const deliver = runtime.sendMessage.bind(runtime);

  function publishSession(message: unknown): Promise<AuthBridgeResult> {
    if (page.location.pathname !== authPath || !isStoreSession(message)) {
      return Promise.resolve({ ok: false, unavailable: true });
    }

    return deliverMessage(deliver, runtime, { type: 'STORE_SESSION', tokenHash: message.tokenHash });
  }

  function clearSession(): Promise<AuthBridgeResult> {
    return deliverMessage(deliver, runtime, { type: 'CLEAR_SESSION' });
  }

  const publisherReady = installLocked(page, publisherKey, publishSession);
  const clearerReady = installLocked(page, clearerKey, clearSession);

  return publisherReady && clearerReady;
}

function isTopLevelPage(page: AuthBridgePage): boolean {
  try {
    return page.top === page;
  } catch {
    return false;
  }
}

function installLocked(page: AuthBridgePage, key: string, value: BridgeHandler): boolean {
  const existing = Object.getOwnPropertyDescriptor(page, key);

  if (existing && existing.configurable === false) {
    return typeof existing.value === 'function';
  }

  Object.defineProperty(page, key, {
    value,
    writable: false,
    configurable: false,
    enumerable: false
  });

  return true;
}

function deliverMessage(
  deliver: AuthBridgeRuntime['sendMessage'],
  runtime: AuthBridgeRuntime,
  message: BridgeMessage
): Promise<AuthBridgeResult> {
  return new Promise((resolve) => {
    try {
      deliver(runtime.id, message, (response) => {
        if (runtime.lastError) {
          resolve({ ok: false, unavailable: true });
          return;
        }

        resolve({ ok: isAccepted(response) });
      });
    } catch {
      resolve({ ok: false, unavailable: true });
    }
  });
}

// The site passes the publisher an untyped value.
function isStoreSession(message: unknown): message is StoreSessionMessage {
  if (typeof message !== 'object' || message === null || !('type' in message) || !('tokenHash' in message)) {
    return false;
  }

  return message.type === 'STORE_SESSION' && typeof message.tokenHash === 'string';
}

function isAccepted(response: unknown): boolean {
  return typeof response === 'object' && response !== null && 'ok' in response && response.ok === true;
}

export interface AuthBridgeRuntime {
  id: string;
  readonly lastError?: { message?: string } | undefined;
  sendMessage: (extensionId: string, message: BridgeMessage, callback: (response: unknown) => void) => void;
}

export interface AuthBridgePage {
  location: { pathname: string };
  // window.top. It is this page only when the document is the top window.
  readonly top: object | null;
}

export interface AuthBridgeResult {
  ok: boolean;
  unavailable?: boolean;
}

interface StoreSessionMessage {
  type: 'STORE_SESSION';
  tokenHash: string;
}

interface ClearSessionMessage {
  type: 'CLEAR_SESSION';
}

type BridgeMessage = StoreSessionMessage | ClearSessionMessage;

type BridgeHandler = (message?: unknown) => Promise<AuthBridgeResult>;
