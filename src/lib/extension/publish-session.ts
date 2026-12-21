import { createExtensionSessionGrant, type ExtensionSessionGrantResult } from '@/lib/api/extension/actions';

// keep in sync with extension/src/messaging/bridge.ts
export const EXTENSION_SESSION_PUBLISHER = 'softBeeExtensionPublishSession';
export const EXTENSION_SESSION_CLEAR = 'softBeeExtensionClearSession';

export interface ExtensionStoreSessionMessage {
  type: 'STORE_SESSION';
  tokenHash: string;
}

export interface ExtensionStoreSessionResult {
  ok: boolean;
  unavailable?: boolean;
}

export type ExtensionPublishResult = 'connected' | 'missing' | 'rejected' | 'unavailable';

// The page-world bridge is installed by the extension and is untyped at this boundary.
interface ExtensionSessionPublisher {
  (message: ExtensionStoreSessionMessage): Promise<unknown>;
}

interface ExtensionSessionClearer {
  (): Promise<unknown>;
}

export function buildExtensionSessionMessage(tokenHash: string): ExtensionStoreSessionMessage | null {
  if (!isGrantToken(tokenHash)) {
    return null;
  }

  return {
    type: 'STORE_SESSION',
    tokenHash
  };
}

/**
 * Asks the server for a one-time sign-in hash and hands that to the extension.
 * The website refresh token stays in the site cookies. window.postMessage would
 * deliver the hash to every same-origin listener.
 */
const PUBLISHER_WAIT_MS = 2000;

/**
 * Drops the extension session after the site signs out.
 * The extension keeps its own tokens, so a site logout would otherwise leave the timer on screen.
 * Missing extension is not a failed logout.
 */
export async function clearExtensionSession(): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }

  const clear = readSessionClearer();

  if (!clear) {
    return;
  }

  try {
    await clear();
  } catch {
    // The site logout still finishes when the extension does not answer.
  }
}

export async function publishSessionToExtension(): Promise<ExtensionPublishResult> {
  // An iframe of this page is still signed in. Only a top-level visit may mint a grant.
  if (!isTopLevelDocument()) {
    return 'rejected';
  }

  const publish = await waitForSessionPublisher();

  if (!publish) {
    return 'unavailable';
  }

  let grant: ExtensionSessionGrantResult;

  try {
    grant = await createExtensionSessionGrant();
  } catch {
    return 'rejected';
  }

  if (grant.status === 'missing') {
    return 'missing';
  }

  if (grant.status !== 'granted') {
    return 'rejected';
  }

  const message = buildExtensionSessionMessage(grant.tokenHash);

  if (!message) {
    return 'rejected';
  }

  try {
    const result: unknown = await publish(message);

    if (!isStoreResult(result) || result.unavailable) {
      return 'unavailable';
    }

    return result.ok ? 'connected' : 'rejected';
  } catch {
    return 'unavailable';
  }
}

async function waitForSessionPublisher(): Promise<ExtensionSessionPublisher | null> {
  const existing = readSessionPublisher();

  if (existing) {
    return existing;
  }

  const started = Date.now();

  while (Date.now() - started < PUBLISHER_WAIT_MS) {
    await delay(50);
    const publish = readSessionPublisher();

    if (publish) {
      return publish;
    }
  }

  return null;
}

function isTopLevelDocument(): boolean {
  try {
    return window.top === window.self;
  } catch {
    return false;
  }
}

function readSessionPublisher(): ExtensionSessionPublisher | null {
  return readPageFunction<ExtensionSessionPublisher>(EXTENSION_SESSION_PUBLISHER);
}

function readSessionClearer(): ExtensionSessionClearer | null {
  return readPageFunction<ExtensionSessionClearer>(EXTENSION_SESSION_CLEAR);
}

// The extension installs these on window. The property is untyped at that boundary.
function readPageFunction<T>(key: string): T | null {
  const page = window as Window & Record<string, unknown>;
  const fn = page[key];

  if (typeof fn !== 'function') {
    return null;
  }

  return fn as T;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isStoreResult(value: unknown): value is ExtensionStoreSessionResult {
  if (!isRecord(value) || typeof value.ok !== 'boolean') {
    return false;
  }

  return value.unavailable === undefined || typeof value.unavailable === 'boolean';
}

function isGrantToken(value: string): boolean {
  // Same bounds as extension/src/shared/record.ts isSessionToken.
  return value.length >= 12 && value.length <= 8192 && !/\s/.test(value);
}

// The page bridge return value is untyped at the boundary.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
