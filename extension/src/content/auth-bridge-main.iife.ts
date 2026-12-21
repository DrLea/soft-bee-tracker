import { EXTENSION_AUTH_PATH, EXTENSION_SESSION_CLEAR, EXTENSION_SESSION_PUBLISHER } from '../messaging/bridge';
import { installAuthBridge, type AuthBridgeRuntime } from './auth-bridge-page';

const RETRY_MS = 50;
const RETRY_LIMIT = 40;
const EXTENSION_ID_ATTRIBUTE = 'data-soft-bee-extension-id';

// The page blocks inline scripts, so this file runs in the page world itself
// and installs the publisher the site calls after sign-in.
bootAuthBridge();

function bootAuthBridge(): void {
  if (connect()) {
    return;
  }

  let attempts = 0;
  const timer = window.setInterval(() => {
    attempts += 1;

    if (connect() || attempts >= RETRY_LIMIT) {
      window.clearInterval(timer);
    }
  }, RETRY_MS);
}

function connect(): boolean {
  const runtime = readPageRuntime();

  if (!runtime) {
    return false;
  }

  return installAuthBridge(runtime, window, EXTENSION_AUTH_PATH, EXTENSION_SESSION_PUBLISHER, EXTENSION_SESSION_CLEAR);
}

function readPageRuntime(): AuthBridgeRuntime | null {
  const extensionId = document.documentElement?.getAttribute(EXTENSION_ID_ATTRIBUTE);

  if (!extensionId || typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
    return null;
  }

  const runtime = chrome.runtime;
  const sendMessage = runtime.sendMessage.bind(runtime);

  return {
    id: extensionId,
    get lastError() {
      return runtime.lastError;
    },
    sendMessage(extensionId, message, callback) {
      sendMessage(extensionId, message, callback);
    }
  };
}
