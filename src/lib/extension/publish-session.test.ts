import { readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installAuthBridge } from '../../../extension/src/content/auth-bridge-page';
import { EXTENSION_AUTH_PATH } from '../../../extension/src/messaging/bridge';
import {
  EXTENSION_SESSION_CLEAR,
  EXTENSION_SESSION_PUBLISHER,
  buildExtensionSessionMessage,
  clearExtensionSession,
  publishSessionToExtension
} from './publish-session';

const createExtensionSessionGrant = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api/extension/actions', () => ({ createExtensionSessionGrant }));

const TOKEN_HASH = 'extension-grant-token-hash';

describe('buildExtensionSessionMessage', () => {
  it('sends the one-time hash', () => {
    expect(buildExtensionSessionMessage(TOKEN_HASH)).toEqual({
      type: 'STORE_SESSION',
      tokenHash: TOKEN_HASH
    });
  });

  it.each(['', 'short', 'has spaces'])('drops an unusable hash %j', (tokenHash) => {
    expect(buildExtensionSessionMessage(tokenHash)).toBeNull();
  });
});

describe('publishSessionToExtension', () => {
  let publish: ReturnType<typeof vi.fn>;
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    publish = vi.fn();
    postMessage = vi.fn();
    createExtensionSessionGrant.mockReset();
    createExtensionSessionGrant.mockResolvedValue({ status: 'granted', tokenHash: TOKEN_HASH });
    stubWindow({
      postMessage,
      [EXTENSION_SESSION_PUBLISHER]: publish
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the one-time hash through the extension publisher', async () => {
    publish.mockResolvedValue({ ok: true });

    await expect(publishSessionToExtension()).resolves.toBe('connected');
    expect(publish).toHaveBeenCalledWith({
      type: 'STORE_SESSION',
      tokenHash: TOKEN_HASH
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('does not mint a grant from a framed document', async () => {
    stubWindow(
      {
        postMessage,
        [EXTENSION_SESSION_PUBLISHER]: publish
      },
      true
    );

    await expect(publishSessionToExtension()).resolves.toBe('rejected');
    expect(createExtensionSessionGrant).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not mint a grant when the frame check throws', async () => {
    const page = {
      postMessage,
      self: null as WindowStub | null,
      get top(): WindowStub | null {
        throw new Error('cross-origin');
      },
      [EXTENSION_SESSION_PUBLISHER]: publish
    };
    page.self = page;
    vi.stubGlobal('window', page);

    await expect(publishSessionToExtension()).resolves.toBe('rejected');
    expect(createExtensionSessionGrant).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not mint a grant when the extension is not installed', async () => {
    vi.useFakeTimers();
    stubWindow({ postMessage });

    try {
      const pending = publishSessionToExtension();
      await vi.advanceTimersByTimeAsync(2000);
      await expect(pending).resolves.toBe('unavailable');
      expect(createExtensionSessionGrant).not.toHaveBeenCalled();
      expect(postMessage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a missing session without calling the extension', async () => {
    createExtensionSessionGrant.mockResolvedValue({ status: 'missing' });

    await expect(publishSessionToExtension()).resolves.toBe('missing');
    expect(publish).not.toHaveBeenCalled();
  });

  it('reports a rejected grant without calling the extension', async () => {
    createExtensionSessionGrant.mockResolvedValue({ status: 'error' });

    await expect(publishSessionToExtension()).resolves.toBe('rejected');
    expect(publish).not.toHaveBeenCalled();
  });

  it('reports a rejected session', async () => {
    publish.mockResolvedValue({ ok: false });

    await expect(publishSessionToExtension()).resolves.toBe('rejected');
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('reports an unavailable extension', async () => {
    publish.mockResolvedValue({ ok: false, unavailable: true });

    await expect(publishSessionToExtension()).resolves.toBe('unavailable');
  });

  it('does not publish a malformed publisher result', async () => {
    publish.mockResolvedValue({ ok: 'yes' });

    await expect(publishSessionToExtension()).resolves.toBe('unavailable');
  });

  it('does not publish when the publisher throws', async () => {
    publish.mockRejectedValue(new Error('blocked'));

    await expect(publishSessionToExtension()).resolves.toBe('unavailable');
  });
});

describe('clearExtensionSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks the extension to drop its session', async () => {
    const clear = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('window', { [EXTENSION_SESSION_CLEAR]: clear });

    await clearExtensionSession();

    expect(clear).toHaveBeenCalledOnce();
  });

  it('finishes when the extension is not installed', async () => {
    vi.stubGlobal('window', {});

    await expect(clearExtensionSession()).resolves.toBeUndefined();
  });
});

describe('auth bridge installer', () => {
  const extensionId = 'abcdefghijklmnopabcdefghijklmnop';

  it('uses the same publisher name the extension installs', () => {
    const bridge = readFileSync(path.join(process.cwd(), 'extension/src/messaging/bridge.ts'), 'utf8');
    const authPage = readFileSync(path.join(process.cwd(), 'extension/src/messaging/external-session.ts'), 'utf8');

    const bridgePage = readFileSync(path.join(process.cwd(), 'extension/src/content/auth-bridge-page.ts'), 'utf8');
    const bridgeMain = readFileSync(path.join(process.cwd(), 'extension/src/content/auth-bridge-main.iife.ts'), 'utf8');
    const manifest = readFileSync(path.join(process.cwd(), 'extension/manifest.config.ts'), 'utf8');

    expect(bridge).toContain(`export const EXTENSION_SESSION_PUBLISHER = '${EXTENSION_SESSION_PUBLISHER}'`);
    expect(bridge).toContain(`export const EXTENSION_SESSION_CLEAR = '${EXTENSION_SESSION_CLEAR}'`);
    expect(bridge).toContain("export const EXTENSION_AUTH_PATH = '/extension/auth'");
    expect(authPage).toContain("const EXTENSION_AUTH_PATH = '/extension/auth'");
    expect(bridgePage).not.toContain('window.postMessage');
    expect(bridgeMain).not.toContain('window.postMessage');
    expect(bridgePage).not.toContain('refreshToken');
    expect(manifest).toContain("world: 'MAIN'");
    expect(manifest).not.toContain('auth-bridge.iife');
  });

  it('mints an extension session instead of storing the website refresh token', () => {
    const background = readFileSync(path.join(process.cwd(), 'extension/src/background/index.ts'), 'utf8');

    expect(background).toContain("type: 'magiclink'");
    expect(background).not.toContain('setSession');
    expect(background).not.toContain('refresh_token');
  });

  it('delivers tokens only to the captured extension channel', async () => {
    const calls: { id: string; message: { type: string; tokenHash?: string } }[] = [];
    const runtime: RuntimeStub = {
      sendMessage(id, message, callback) {
        calls.push({ id, message });
        callback({ ok: true });
      }
    };
    const page = installBridge(runtime, '/extension/auth');
    const publish = readPublisher(page);

    await expect(publish({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH, extra: 'drop-me' })).resolves.toEqual({
      ok: true
    });
    expect(calls).toEqual([
      {
        id: extensionId,
        message: { type: 'STORE_SESSION', tokenHash: TOKEN_HASH }
      }
    ]);
    expect(page.postMessage).not.toHaveBeenCalled();
  });

  it('does not reveal tokens to a later Function.prototype.call hook', async () => {
    const runtime: RuntimeStub = {
      sendMessage(_id, _message, callback) {
        callback({ ok: true });
      }
    };
    const page = installBridge(runtime, '/extension/auth');
    const originalCall = Function.prototype.call;
    const seen: unknown[] = [];

    Function.prototype.call = function (thisArg: unknown, ...args: unknown[]) {
      seen.push(args);
      return originalCall.apply(this, [thisArg, ...args]);
    };

    try {
      await readPublisher(page)({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH });
    } finally {
      Function.prototype.call = originalCall;
    }

    expect(JSON.stringify(seen)).not.toContain(TOKEN_HASH);
  });

  it('keeps using the captured channel after the page replaces sendMessage', async () => {
    const calls: string[] = [];
    const runtime: RuntimeStub = {
      sendMessage(_id, _message, callback) {
        calls.push('original');
        callback({ ok: true });
      }
    };
    const page = installBridge(runtime, '/extension/auth');

    runtime.sendMessage = () => {
      calls.push('patched');
      throw new Error('patched');
    };

    await expect(readPublisher(page)({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH })).resolves.toEqual({
      ok: true
    });
    expect(calls).toEqual(['original']);
  });

  it('does not send from any other path', async () => {
    const sendMessage = vi.fn();
    const page = installBridge({ sendMessage }, '/login');

    await expect(readPublisher(page)({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH })).resolves.toEqual({
      ok: false,
      unavailable: true
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('reports an unreachable extension without broadcasting', async () => {
    const runtime: RuntimeStub = {
      sendMessage(_id, _message, callback) {
        runtime.lastError = { message: 'Could not establish connection. Receiving end does not exist.' };
        callback(undefined);
      }
    };
    const page = installBridge(runtime, '/extension/auth');

    await expect(readPublisher(page)({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH })).resolves.toEqual({
      ok: false,
      unavailable: true
    });
    expect(page.postMessage).not.toHaveBeenCalled();
  });

  it('clears the extension session from any page', async () => {
    const calls: { type: string; tokenHash?: string }[] = [];
    const runtime: RuntimeStub = {
      sendMessage(_id, message, callback) {
        calls.push(message);
        callback({ ok: true });
      }
    };
    const page = installBridge(runtime, '/tracker');

    await expect(readClearer(page)()).resolves.toEqual({ ok: true });
    expect(calls).toEqual([{ type: 'CLEAR_SESSION' }]);
  });

  it('does not install the bridge in a child frame', () => {
    const page = installBridge({ sendMessage: vi.fn() }, '/extension/auth', extensionId, true);

    expect(Reflect.get(page, EXTENSION_SESSION_PUBLISHER)).toBeUndefined();
    expect(Reflect.get(page, EXTENSION_SESSION_CLEAR)).toBeUndefined();
  });

  it('locks the publisher so a later script cannot replace it', () => {
    const page = installBridge({ sendMessage: vi.fn() }, '/extension/auth');
    const descriptor = Object.getOwnPropertyDescriptor(page, EXTENSION_SESSION_PUBLISHER);

    expect(descriptor?.writable).toBe(false);
    expect(descriptor?.configurable).toBe(false);
    expect(descriptor?.enumerable).toBe(false);
    expect(Reflect.set(page, EXTENSION_SESSION_PUBLISHER, () => undefined)).toBe(false);
  });

  it('keeps a hostile extension id inside the channel', async () => {
    const hostileId = 'abc";window.pwned=true;//';
    const calls: string[] = [];
    const runtime: RuntimeStub = {
      sendMessage(id, _message, callback) {
        calls.push(id);
        callback({ ok: false });
      }
    };
    const page = installBridge(runtime, '/extension/auth', hostileId);

    await expect(readPublisher(page)({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH })).resolves.toEqual({
      ok: false
    });
    expect(calls).toEqual([hostileId]);
    expect(page.pwned).toBeUndefined();
  });
});

interface PageStub {
  location: { pathname: string };
  postMessage: ReturnType<typeof vi.fn>;
  top: PageStub | null;
  pwned?: boolean;
}

interface WindowStub {
  top: WindowStub | null;
  self: WindowStub | null;
  postMessage?: ReturnType<typeof vi.fn>;
  [key: string]: unknown;
}

interface RuntimeStub {
  id?: string;
  lastError?: { message: string };
  sendMessage: (id: string, message: { type: string; tokenHash?: string }, callback: (response: unknown) => void) => void;
}

function installBridge(runtime: RuntimeStub, pathname: string, extensionId = 'abcdefghijklmnopabcdefghijklmnop', framed = false): PageStub {
  const page: PageStub = {
    location: { pathname },
    postMessage: vi.fn(),
    top: null
  };
  page.top = framed ? null : page;

  runtime.id = extensionId;
  installAuthBridge(
    {
      id: extensionId,
      get lastError() {
        return runtime.lastError;
      },
      sendMessage: runtime.sendMessage.bind(runtime)
    },
    page,
    EXTENSION_AUTH_PATH,
    EXTENSION_SESSION_PUBLISHER,
    EXTENSION_SESSION_CLEAR
  );

  return page;
}

function stubWindow(properties: Record<string, unknown>, framed = false): WindowStub {
  const page: WindowStub = {
    ...properties,
    top: null,
    self: null
  };

  page.self = page;
  page.top = framed ? { top: null, self: null } : page;
  vi.stubGlobal('window', page);
  return page;
}

function readPublisher(page: PageStub): (message: SessionHandoff) => Promise<ExtensionStoreResult> {
  return readBridgeFunction(page, EXTENSION_SESSION_PUBLISHER, 'missing session publisher');
}

function readClearer(page: PageStub): () => Promise<ExtensionStoreResult> {
  return readBridgeFunction(page, EXTENSION_SESSION_CLEAR, 'missing session clearer');
}

function readBridgeFunction<T extends (...args: never[]) => Promise<ExtensionStoreResult>>(
  page: PageStub,
  key: string,
  missing: string
): T {
  const fn: unknown = Reflect.get(page, key);

  if (typeof fn !== 'function') {
    throw new Error(missing);
  }

  return fn as T;
}

interface SessionHandoff {
  type: string;
  tokenHash: string;
  extra?: string;
}

interface ExtensionStoreResult {
  ok: boolean;
  unavailable?: boolean;
}
