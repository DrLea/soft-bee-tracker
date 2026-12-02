import { APP_ORIGINS, EXTENSION_AUTH_PATH, EXTENSION_BRIDGE_SOURCE } from '../messaging/bridge';
import { sendExtensionRequest } from '../messaging/messaging';
import { isRecord, isSessionToken } from '../shared/record';

window.addEventListener('message', (event) => {
  if (!isAllowedOrigin(event.origin) || event.source !== window) {
    return;
  }

  if (window.location.pathname !== EXTENSION_AUTH_PATH) {
    return;
  }

  const tokens = readSessionMessage(event.data);

  if (!tokens) {
    return;
  }

  void forwardSession(tokens.accessToken, tokens.refreshToken);
});

function isAllowedOrigin(origin: string): boolean {
  return APP_ORIGINS.some((allowed) => allowed === origin);
}

function readSessionMessage(value: unknown): { accessToken: string; refreshToken: string } | null {
  if (!isRecord(value)) {
    return null;
  }

  if (value.source !== EXTENSION_BRIDGE_SOURCE || value.type !== 'SESSION') {
    return null;
  }

  if (!isSessionToken(value.access_token) || !isSessionToken(value.refresh_token)) {
    return null;
  }

  return { accessToken: value.access_token, refreshToken: value.refresh_token };
}

async function forwardSession(accessToken: string, refreshToken: string): Promise<void> {
  const response = await sendExtensionRequest({
    type: 'STORE_SESSION',
    accessToken,
    refreshToken
  });

  window.postMessage(
    {
      source: EXTENSION_BRIDGE_SOURCE,
      type: response.ok ? 'SESSION_ACK' : 'SESSION_REJECTED'
    },
    window.location.origin
  );
}
