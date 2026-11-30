import { createBrowserClient } from '@/lib/supabase/client';

// keep in sync with extension/src/shared/bridge.ts
export const EXTENSION_BRIDGE_SOURCE = 'confyde-extension-bridge';

export interface ExtensionBridgeSessionMessage {
  source: typeof EXTENSION_BRIDGE_SOURCE;
  type: 'SESSION';
  access_token: string;
  refresh_token: string;
}

interface ExtensionBridgeResultMessage {
  source: typeof EXTENSION_BRIDGE_SOURCE;
  type: 'SESSION_ACK' | 'SESSION_REJECTED';
}

interface SessionTokens {
  access_token: string;
  refresh_token: string;
}

export function buildExtensionSessionMessage(session: SessionTokens | null): ExtensionBridgeSessionMessage | null {
  if (!session?.access_token || !session.refresh_token) {
    return null;
  }

  return {
    source: EXTENSION_BRIDGE_SOURCE,
    type: 'SESSION',
    access_token: session.access_token,
    refresh_token: session.refresh_token
  };
}

export async function publishSessionToExtension(): Promise<'posted' | 'missing'> {
  const supabase = createBrowserClient();
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    return 'missing';
  }

  const message = buildExtensionSessionMessage(data.session);

  if (!message) {
    return 'missing';
  }

  window.postMessage(message, window.location.origin);
  return 'posted';
}

export function isExtensionBridgeAck(value: unknown): value is ExtensionBridgeResultMessage {
  return isBridgeResult(value, 'SESSION_ACK');
}

export function isExtensionBridgeRejected(value: unknown): value is ExtensionBridgeResultMessage {
  return isBridgeResult(value, 'SESSION_REJECTED');
}

function isBridgeResult(value: unknown, type: ExtensionBridgeResultMessage['type']): value is ExtensionBridgeResultMessage {
  if (!isRecord(value)) {
    return false;
  }

  return value.source === EXTENSION_BRIDGE_SOURCE && value.type === type;
}

// window.postMessage payloads are untyped at the boundary.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
