import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveSessionProfile, updateUser } = vi.hoisted(() => ({
  resolveSessionProfile: vi.fn(),
  updateUser: vi.fn()
}));

vi.mock('@/lib/api/auth/server', () => ({ resolveSessionProfile }));

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: () => Promise.resolve({ auth: { updateUser } })
}));

vi.mock('next/navigation', () => ({ unstable_rethrow: () => undefined }));

import { changePassword } from '@/lib/api/auth/actions';

const INPUT = { currentPassword: 'Owner123!', password: 'NewSecret123' };

beforeEach(() => {
  vi.clearAllMocks();
  signInAs({ isBot: false });
  updateUser.mockResolvedValue({ data: {}, error: null });
});

describe('changePassword', () => {
  it('sends the current password with the new one, as the session user', async () => {
    await expect(changePassword(INPUT)).resolves.toEqual({ status: 'success' });

    expect(updateUser).toHaveBeenCalledWith({ current_password: INPUT.currentPassword, password: INPUT.password });
  });

  it.each([
    ['current_password_invalid', 400, 'wrong-password'],
    ['current_password_required', 400, 'wrong-password'],
    ['over_request_rate_limit', 429, 'throttled']
  ])('maps the auth server refusal %s to %s', async (errorCode, status, code) => {
    updateUser.mockResolvedValue({ data: {}, error: new AuthApiError('refused', status, errorCode) });

    await expect(changePassword(INPUT)).resolves.toMatchObject({ status: 'failed', code });
  });

  it('refuses an empty current password or a weak new one before checking', async () => {
    await expect(changePassword({ ...INPUT, currentPassword: '' })).resolves.toMatchObject({ status: 'failed' });
    await expect(changePassword({ ...INPUT, password: 'short' })).resolves.toMatchObject({ status: 'failed' });

    expect(updateUser).not.toHaveBeenCalled();
  });

  it('refuses a bot session', async () => {
    signInAs({ isBot: true });

    await expect(changePassword(INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('refuses without a session, and signs out a session that must be reset', async () => {
    resolveSessionProfile.mockResolvedValue({ kind: 'none' });
    await expect(changePassword(INPUT)).resolves.toMatchObject({ status: 'failed' });

    resolveSessionProfile.mockResolvedValue({ kind: 'reset', signOutPath: '/sign-out' });
    await expect(changePassword(INPUT)).resolves.toMatchObject({ status: 'signed-out', signOutPath: '/sign-out' });

    expect(updateUser).not.toHaveBeenCalled();
  });

  it("passes on the auth server's weak-password refusal", async () => {
    updateUser.mockResolvedValue({ data: {}, error: new AuthWeakPasswordError('weak', 422, ['pwned']) });

    const result = await changePassword(INPUT);

    expect(result.status).toBe('failed');
  });

  it('fails softly when the auth server cannot be reached', async () => {
    updateUser.mockRejectedValue(new Error('network down'));

    await expect(changePassword(INPUT)).resolves.toMatchObject({ status: 'failed' });
  });
});

function signInAs({ isBot }: { isBot: boolean }) {
  resolveSessionProfile.mockResolvedValue({ kind: 'active', profile: { id: 'user-1', email: 'user@softbee.dev', isBot } });
}
