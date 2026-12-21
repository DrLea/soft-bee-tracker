import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { readExternalClearSession, readExternalStoreSession } from '../../../extension/src/messaging/external-session';

const ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'] as const;
const TOKEN_HASH = 'extension-grant-token-hash';
const SESSION = { type: 'STORE_SESSION', tokenHash: TOKEN_HASH };

describe('readExternalStoreSession', () => {
  it('accepts a grant from the auth page', () => {
    expect(
      readExternalStoreSession(
        SESSION,
        { url: 'http://localhost:3000/extension/auth', origin: 'http://localhost:3000', frameId: 0 },
        ORIGINS
      )
    ).toEqual({
      tokenHash: TOKEN_HASH
    });
  });

  it('accepts a query or hash on the auth page', () => {
    expect(
      readExternalStoreSession(
        SESSION,
        { url: 'http://127.0.0.1:3000/extension/auth?next=1#done', origin: 'http://127.0.0.1:3000', frameId: 0 },
        ORIGINS
      )
    ).toEqual({
      tokenHash: TOKEN_HASH
    });
  });

  it.each([
    ['another path', { url: 'http://localhost:3000/dashboard', origin: 'http://localhost:3000', frameId: 0 }],
    ['a nested path', { url: 'http://localhost:3000/extension/auth/extra', origin: 'http://localhost:3000', frameId: 0 }],
    ['a trailing slash', { url: 'http://localhost:3000/extension/auth/', origin: 'http://localhost:3000', frameId: 0 }],
    ['another origin', { url: 'https://evil.example/extension/auth', origin: 'https://evil.example', frameId: 0 }],
    ['a mismatched origin', { url: 'http://localhost:3000/extension/auth', origin: 'http://127.0.0.1:3000', frameId: 0 }],
    ['a child frame', { url: 'http://localhost:3000/extension/auth', origin: 'http://localhost:3000', frameId: 2 }],
    ['a missing frame', { url: 'http://localhost:3000/extension/auth', origin: 'http://localhost:3000' }],
    ['a missing url', { origin: 'http://localhost:3000', frameId: 0 }],
    ['a non-url', { url: 'not a url', origin: 'http://localhost:3000', frameId: 0 }]
  ])('rejects %s', (_label, sender) => {
    expect(readExternalStoreSession(SESSION, sender, ORIGINS)).toBeNull();
  });

  it.each([
    ['the tracker page', { url: 'http://localhost:3000/tracker', origin: 'http://localhost:3000' }],
    ['the login page', { url: 'http://127.0.0.1:3000/login', origin: 'http://127.0.0.1:3000' }]
  ])('accepts a clear from %s', (_label, sender) => {
    expect(readExternalClearSession({ type: 'CLEAR_SESSION' }, sender, ORIGINS)).toBe(true);
  });

  it.each([
    ['another origin', { url: 'https://evil.example/tracker', origin: 'https://evil.example' }],
    ['a mismatched origin', { url: 'http://localhost:3000/tracker', origin: 'http://127.0.0.1:3000' }],
    ['a store message', { url: 'http://localhost:3000/tracker', origin: 'http://localhost:3000' }]
  ])('rejects a clear from %s', (label, sender) => {
    const message = label === 'a store message' ? SESSION : { type: 'CLEAR_SESSION' };

    expect(readExternalClearSession(message, sender, ORIGINS)).toBe(false);
  });

  it('passes the sender frame into the grant check', () => {
    const background = readFileSync(path.join(process.cwd(), 'extension/src/background/index.ts'), 'utf8');

    expect(background).toContain('frameId: sender.frameId');
  });

  it.each([
    ['clear session', { type: 'CLEAR_SESSION' }],
    ['auth state', { type: 'GET_AUTH_STATE' }],
    ['the website refresh token', { type: 'STORE_SESSION', accessToken: 'access-token-value', refreshToken: 'refresh-token-value' }],
    ['a short hash', { type: 'STORE_SESSION', tokenHash: 'short' }],
    ['a spaced hash', { type: 'STORE_SESSION', tokenHash: 'grant token value' }]
  ])('rejects %s', (_label, message) => {
    expect(
      readExternalStoreSession(
        message,
        { url: 'http://localhost:3000/extension/auth', origin: 'http://localhost:3000', frameId: 0 },
        ORIGINS
      )
    ).toBeNull();
  });
});
