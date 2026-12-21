import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getRouteSession, resolveSessionProfile, generateLink } = vi.hoisted(() => ({
  getRouteSession: vi.fn(),
  resolveSessionProfile: vi.fn(),
  generateLink: vi.fn()
}));

vi.mock('@/lib/api/auth/server', () => ({ getRouteSession, resolveSessionProfile }));

vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({
    auth: { admin: { generateLink } }
  })
}));

vi.mock('next/navigation', () => ({
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message.startsWith('NEXT_REDIRECT')) {
      throw error;
    }
  }
}));

import { createExtensionSessionGrant } from './actions';

const TOKEN_HASH = 'a'.repeat(56);

describe('createExtensionSessionGrant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRouteSession.mockResolvedValue({ role: 'worker' });
    resolveSessionProfile.mockResolvedValue({
      kind: 'active',
      profile: { id: 'user-1', email: 'ada@softbee.dev' }
    });
    generateLink.mockResolvedValue({
      data: {
        user: { id: 'user-1' },
        properties: {
          hashed_token: TOKEN_HASH,
          email_otp: '123456',
          action_link: 'https://example.test/verify?token=secret'
        }
      },
      error: null
    });
  });

  it('returns only the one-time hash for the signed-in user', async () => {
    await expect(createExtensionSessionGrant()).resolves.toEqual({ status: 'granted', tokenHash: TOKEN_HASH });
    expect(generateLink).toHaveBeenCalledWith({ type: 'magiclink', email: 'ada@softbee.dev' });
  });

  it('does not mint a hash without a session', async () => {
    getRouteSession.mockResolvedValue(null);

    await expect(createExtensionSessionGrant()).resolves.toEqual({ status: 'missing' });
    expect(generateLink).not.toHaveBeenCalled();
  });

  it.each(['none', 'reset'] as const)('does not mint a hash for a %s profile', async (kind) => {
    resolveSessionProfile.mockResolvedValue(kind === 'reset' ? { kind, signOutPath: '/auth/sign-out?reason=blocked' } : { kind });

    await expect(createExtensionSessionGrant()).resolves.toEqual({ status: 'missing' });
    expect(generateLink).not.toHaveBeenCalled();
  });

  it('hides a hash that belongs to a different user', async () => {
    generateLink.mockResolvedValue({
      data: { user: { id: 'someone-else' }, properties: { hashed_token: TOKEN_HASH } },
      error: null
    });

    await expect(createExtensionSessionGrant()).resolves.toEqual({ status: 'error' });
  });

  it('hides an auth failure', async () => {
    generateLink.mockResolvedValue({ data: { user: null, properties: null }, error: { message: 'nope' } });

    await expect(createExtensionSessionGrant()).resolves.toEqual({ status: 'error' });
  });

  it('hides an unexpected failure', async () => {
    getRouteSession.mockRejectedValue(new Error('boom'));

    await expect(createExtensionSessionGrant()).resolves.toEqual({ status: 'error' });
    expect(generateLink).not.toHaveBeenCalled();
  });

  it('lets a Next redirect escape', async () => {
    getRouteSession.mockRejectedValue(new Error('NEXT_REDIRECT'));

    await expect(createExtensionSessionGrant()).rejects.toThrow('NEXT_REDIRECT');
  });
});
