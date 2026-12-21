import { describe, expect, it } from 'vitest';

import { readInternalRequest } from './messaging';

const TOKEN_HASH = 'extension-grant-token-hash';

describe('readInternalRequest', () => {
  it('refuses a sign-in hash from an extension context', () => {
    expect(readInternalRequest({ type: 'STORE_SESSION', tokenHash: TOKEN_HASH })).toBeNull();
  });

  it('keeps popup and content-script commands', () => {
    expect(readInternalRequest({ type: 'CLEAR_SESSION' })).toEqual({ type: 'CLEAR_SESSION' });
    expect(readInternalRequest({ type: 'GET_AUTH_STATE', verify: true })).toEqual({ type: 'GET_AUTH_STATE', verify: true });
    expect(readInternalRequest({ type: 'PAUSE_LIVE_TRACKER', trackerId: 'tracker-1' })).toEqual({
      type: 'PAUSE_LIVE_TRACKER',
      trackerId: 'tracker-1'
    });
  });

  it('refuses a hash that is not a session grant', () => {
    expect(readInternalRequest({ type: 'STORE_SESSION', tokenHash: 'short' })).toBeNull();
    expect(readInternalRequest(null)).toBeNull();
  });
});
