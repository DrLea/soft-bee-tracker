import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getSignedInUserId } from './queries';

const createBrowserClient = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase/client', () => ({ createBrowserClient }));

describe('getSignedInUserId', () => {
  let getClaims: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getClaims = vi.fn();
    createBrowserClient.mockReset();
    createBrowserClient.mockReturnValue({ auth: { getClaims } });
  });

  it('returns the user id from the verified claims', async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: 'user-1' } }, error: null });

    await expect(getSignedInUserId()).resolves.toBe('user-1');
  });

  it('returns the owner id for a bot session', async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: 'bot-1', bot_owner_id: 'user-1' } }, error: null });

    await expect(getSignedInUserId()).resolves.toBe('user-1');
  });

  it('returns null when there is no session', async () => {
    getClaims.mockResolvedValue({ data: null, error: null });

    await expect(getSignedInUserId()).resolves.toBeNull();
  });

  it('throws an ApiError with the auth error status', async () => {
    getClaims.mockResolvedValue({ data: null, error: { message: 'Invalid JWT', status: 403 } });

    await expect(getSignedInUserId()).rejects.toEqual({ message: 'Invalid JWT', statusCode: 403 });
  });

  it('falls back to 401 when the auth error has no status', async () => {
    getClaims.mockResolvedValue({ data: null, error: { message: 'Auth session missing!' } });

    await expect(getSignedInUserId()).rejects.toEqual({ message: 'Auth session missing!', statusCode: 401 });
  });
});
