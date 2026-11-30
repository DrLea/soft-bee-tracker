import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildExtensionSessionMessage,
  isExtensionBridgeAck,
  isExtensionBridgeRejected,
  publishSessionToExtension
} from './publish-session';

const createBrowserClient = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase/client', () => ({ createBrowserClient }));

describe('buildExtensionSessionMessage', () => {
  it('keeps both tokens', () => {
    expect(buildExtensionSessionMessage({ access_token: 'access-token', refresh_token: 'refresh-token' })).toEqual({
      source: 'confyde-extension-bridge',
      type: 'SESSION',
      access_token: 'access-token',
      refresh_token: 'refresh-token'
    });
  });

  it.each([null, { access_token: '', refresh_token: 'refresh-token' }, { access_token: 'access-token', refresh_token: '' }])(
    'drops an incomplete session %j',
    (session) => {
      expect(buildExtensionSessionMessage(session)).toBeNull();
    }
  );
});

describe('publishSessionToExtension', () => {
  let getSession: ReturnType<typeof vi.fn>;
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getSession = vi.fn();
    postMessage = vi.fn();
    createBrowserClient.mockReset();
    createBrowserClient.mockReturnValue({ auth: { getSession } });
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost:3000' },
      postMessage
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the session to the page origin', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'access-token', refresh_token: 'refresh-token' } },
      error: null
    });

    await expect(publishSessionToExtension()).resolves.toBe('posted');
    expect(postMessage).toHaveBeenCalledWith(
      {
        source: 'confyde-extension-bridge',
        type: 'SESSION',
        access_token: 'access-token',
        refresh_token: 'refresh-token'
      },
      'http://localhost:3000'
    );
  });

  it('does not post when there is no session', async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });

    await expect(publishSessionToExtension()).resolves.toBe('missing');
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('does not post when the session cannot be read', async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: { message: 'Auth session missing!' } });

    await expect(publishSessionToExtension()).resolves.toBe('missing');
    expect(postMessage).not.toHaveBeenCalled();
  });
});

describe('extension bridge results', () => {
  const ack = { source: 'confyde-extension-bridge', type: 'SESSION_ACK' };
  const rejected = { source: 'confyde-extension-bridge', type: 'SESSION_REJECTED' };

  it('accepts an ack from the extension', () => {
    expect(isExtensionBridgeAck(ack)).toBe(true);
    expect(isExtensionBridgeRejected(ack)).toBe(false);
  });

  it('accepts a rejection from the extension', () => {
    expect(isExtensionBridgeRejected(rejected)).toBe(true);
    expect(isExtensionBridgeAck(rejected)).toBe(false);
  });

  it.each([null, 'SESSION_ACK', { source: 'other', type: 'SESSION_ACK' }, { source: 'confyde-extension-bridge', type: 'SESSION' }])(
    'rejects %j',
    (value) => {
      expect(isExtensionBridgeAck(value)).toBe(false);
      expect(isExtensionBridgeRejected(value)).toBe(false);
    }
  );
});
