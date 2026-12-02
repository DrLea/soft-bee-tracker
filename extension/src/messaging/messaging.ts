import { extensionMessages } from '../shared/messages';
import { isRecord, isSessionToken, readString } from '../shared/record';
import type { AuthState, AuthStateChangedMessage, ExtensionRequest, ExtensionResponse } from '../shared/types';

export async function sendExtensionRequest(request: ExtensionRequest): Promise<ExtensionResponse> {
  try {
    const response: unknown = await chrome.runtime.sendMessage(request);

    if (!isExtensionResponse(response)) {
      return { ok: false, message: extensionMessages.unavailable };
    }

    return response;
  } catch {
    return { ok: false, message: extensionMessages.unavailable };
  }
}

export function isExtensionRequest(value: unknown): value is ExtensionRequest {
  if (!isRecord(value)) {
    return false;
  }

  const type = readString(value, 'type');

  if (type === 'GET_AUTH_STATE' || type === 'CLEAR_SESSION' || type === 'OPEN_LOGIN') {
    return true;
  }

  if (type !== 'STORE_SESSION') {
    return false;
  }

  return isSessionToken(value.accessToken) && isSessionToken(value.refreshToken);
}

export function isAuthStateChanged(value: unknown): value is AuthStateChangedMessage {
  if (!isRecord(value) || value.type !== 'AUTH_STATE_CHANGED') {
    return false;
  }

  return isAuthState(value.state);
}

export function isExtensionResponse(value: unknown): value is ExtensionResponse {
  if (!isRecord(value) || typeof value.ok !== 'boolean') {
    return false;
  }

  if (!value.ok) {
    return typeof value.message === 'string';
  }

  return isAuthState(value.state);
}

export function isAuthState(value: unknown): value is AuthState {
  if (!isRecord(value)) {
    return false;
  }

  const status = readString(value, 'status');
  const email = value.email;

  if (status !== 'signed-in' && status !== 'signed-out' && status !== 'misconfigured') {
    return false;
  }

  return email === null || typeof email === 'string';
}
