import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveSessionProfile, from, rpc, insert, update, select, maybeSingle, createUser, getUserById, updateUserById, deleteUser } =
  vi.hoisted(() => ({
    resolveSessionProfile: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    select: vi.fn(),
    maybeSingle: vi.fn(),
    createUser: vi.fn(),
    getUserById: vi.fn(),
    updateUserById: vi.fn(),
    deleteUser: vi.fn()
  }));

vi.mock('@/lib/api/auth/server', () => ({ resolveSessionProfile }));

vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({ from, rpc, auth: { admin: { createUser, getUserById, updateUserById, deleteUser } } })
}));

vi.mock('next/navigation', () => ({ unstable_rethrow: () => undefined }));

import { createBot, getBotDraft, getBotLastSignIn, getMyBot, resetBotPassword, revokeBot } from '@/lib/api/bots/actions';
import { botFormSchema } from '@/lib/schemas/bot-form.schema';

const INPUT = { loginEmail: 'manager+bot@softbee.dev', password: 'Secret123!', currentPassword: 'Owner123!' };

const RESET_INPUT = { password: INPUT.password, currentPassword: INPUT.currentPassword };

const BOT = { bot_id: 'bot-1', login_email: INPUT.loginEmail, created_at: '2026-12-21T09:00:00Z' };

// what the auth server answers for an id it has no user for
const USER_NOT_FOUND = new AuthApiError('User not found', 404, 'user_not_found');

beforeEach(() => {
  vi.clearAllMocks();
  signInAs({ isBot: false });
  from.mockImplementation(buildQuery);
  takeEmails();
  insert.mockResolvedValue({ error: null });
  update.mockResolvedValue({ error: null });
  // the owner typed their current password
  rpc.mockResolvedValue({ data: 'valid', error: null });
  // the auth server keeps the id it is given
  createUser.mockImplementation(({ id }: { id: string }) => Promise.resolve({ data: { user: { id } }, error: null }));
  // every bot row has its auth user
  getUserById.mockImplementation((id: string) => Promise.resolve({ data: { user: { id } }, error: null }));
  updateUserById.mockResolvedValue({ error: null });
  deleteUser.mockResolvedValue({ error: null });
  // the guarded update after createUser finds the bot row still active
  select.mockResolvedValue({ data: [{ bot_id: 'bot-1' }], error: null });
});

describe('who may manage a bot', () => {
  const actions = [getBotDraft, () => createBot(INPUT), getBotLastSignIn, () => resetBotPassword(RESET_INPUT), revokeBot];

  it.each(actions)('%o refuses a bot, whose profile is its owner’s', async (action) => {
    signInAs({ isBot: true });

    await expect(action()).resolves.toMatchObject({ status: 'failed' });
    expect(from).not.toHaveBeenCalled();
  });

  it.each(actions)('%o refuses without a session', async (action) => {
    resolveSessionProfile.mockResolvedValue({ kind: 'none' });

    await expect(action()).resolves.toMatchObject({ status: 'failed' });
    expect(from).not.toHaveBeenCalled();
  });

  it('hands a session that must be reset back to the client', async () => {
    resolveSessionProfile.mockResolvedValue({ kind: 'reset', signOutPath: '/auth/sign-out' });

    await expect(getBotDraft()).resolves.toMatchObject({ status: 'signed-out', signOutPath: '/auth/sign-out' });
    expect(from).not.toHaveBeenCalled();
  });
});

describe('getMyBot', () => {
  it('returns the owner’s bot when its auth user exists', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });

    await expect(getMyBot()).resolves.toEqual({ status: 'success', data: BOT });
    expect(maybeSingle).toHaveBeenCalledWith({ table: 'bot_accounts', column: 'owner_id', value: 'owner-1' });
    expect(getUserById).toHaveBeenCalledWith('bot-1');
  });

  it('hides a row with no auth user, and leaves it for createBot', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });
    getUserById.mockResolvedValue({ data: { user: null }, error: USER_NOT_FOUND });

    await expect(getMyBot()).resolves.toEqual({ status: 'success', data: null });
    expect(update).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('returns null without a row', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(getMyBot()).resolves.toEqual({ status: 'success', data: null });
    expect(getUserById).not.toHaveBeenCalled();
  });

  it('returns null to a bot’s session, which owns nothing', async () => {
    signInAs({ isBot: true });

    await expect(getMyBot()).resolves.toEqual({ status: 'success', data: null });
    expect(from).not.toHaveBeenCalled();
  });

  it('fails, not null, when the auth server is down', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });
    getUserById.mockResolvedValue({ data: { user: null }, error: new AuthApiError('down', 500, 'unexpected_failure') });

    await expect(getMyBot()).resolves.toMatchObject({ status: 'failed' });
  });
});

describe('getBotDraft', () => {
  it('suggests the owner’s +bot address and creates nothing', async () => {
    await expect(getBotDraft()).resolves.toMatchObject({ status: 'success', data: { loginEmail: INPUT.loginEmail } });
    expect(from).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it('suggests a password the dialog accepts', async () => {
    const result = await getBotDraft();

    expect(botFormSchema.safeParse(result.status === 'success' ? { ...result.data, currentPassword: 'x' } : null).success).toBe(true);
  });
});

describe('createBot', () => {
  it.each([
    ['invalid', 'Your current password is incorrect.'],
    ['throttled', 'Too many incorrect passwords. Try again in 15 minutes.']
  ])('creates nothing when the current password is %s', async (verdict, message) => {
    rpc.mockResolvedValue({ data: verdict, error: null });

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'failed', message });
    expect(rpc).toHaveBeenCalledWith('check_user_password', { target_user_id: 'owner-1', candidate: INPUT.currentPassword });
    expect(insert).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it('creates nothing without the current password', async () => {
    await expect(createBot({ ...INPUT, currentPassword: '' })).resolves.toMatchObject({ status: 'failed' });
    expect(rpc).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('writes the bot row before the auth user, with the chosen email and password', async () => {
    await expect(createBot(INPUT)).resolves.toEqual({ status: 'success', data: null });

    const [[row]] = insert.mock.calls as [[{ bot_id: string }]];
    expect(row).toMatchObject({ owner_id: 'owner-1', login_email: INPUT.loginEmail });
    expect(insert.mock.invocationCallOrder[0]).toBeLessThan(createUser.mock.invocationCallOrder[0]);
    expect(createUser).toHaveBeenCalledWith({ id: row.bot_id, email: INPUT.loginEmail, password: INPUT.password, email_confirm: true });
  });

  it.each(['helper@softbee.dev', 'manager+2@softbee.dev', 'Helper@Other.dev'])('takes any free address: %s', async (loginEmail) => {
    await expect(createBot({ ...INPUT, loginEmail })).resolves.toEqual({ status: 'success', data: null });
    expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ email: loginEmail.toLowerCase() }));
  });

  it.each(['', 'helper', 'helper@'])('refuses the email %o', async (loginEmail) => {
    await expect(createBot({ ...INPUT, loginEmail })).resolves.toMatchObject({ status: 'failed' });
    expect(from).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it.each(['', 'x'.repeat(73)])('refuses the password %o', async (password) => {
    await expect(createBot({ ...INPUT, password })).resolves.toMatchObject({ status: 'failed' });
    expect(createUser).not.toHaveBeenCalled();
  });

  it('leaves the password rules to the auth server', async () => {
    await expect(createBot({ ...INPUT, password: 'simple' })).resolves.toMatchObject({ status: 'success' });
    expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ password: 'simple' }));
  });

  it.each([
    [
      new AuthWeakPasswordError('Password should contain at least one character of each: …', 422, ['characters']),
      'Use lowercase and uppercase letters, a number and a symbol.'
    ],
    [
      new AuthApiError('Password cannot be longer than 72 characters', 422, 'validation_failed'),
      'Password cannot be longer than 72 characters'
    ]
  ])('says what to change when the auth server refuses the password: %s', async (error, message) => {
    createUser.mockResolvedValue({ data: { user: null }, error });

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'failed', message });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
  });

  it('refuses an address that is in use', async () => {
    takeEmails(INPUT.loginEmail);

    await expect(createBot(INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('says the owner has a bot already, before looking at the address', async () => {
    maybeSingle.mockResolvedValue({ data: { bot_id: 'bot-1', login_email: INPUT.loginEmail }, error: null });

    await expect(createBot(INPUT)).resolves.toMatchObject({
      status: 'failed',
      message: 'You already have a bot. Reset its password or revoke it first.'
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('does not create a second active bot when two requests race', async () => {
    insert.mockResolvedValue({ error: { code: '23505' } });

    await expect(createBot(INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(createUser).not.toHaveBeenCalled();
  });

  it('says the address is taken when only the auth server knows it', async () => {
    createUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError('exists', 422, 'email_exists') });

    await expect(createBot(INPUT)).resolves.toMatchObject({
      status: 'failed',
      message: `${INPUT.loginEmail} is already in use. Choose another address.`
    });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
  });

  it('revokes the row when the auth user cannot be created', async () => {
    createUser.mockResolvedValue({ data: { user: null }, error: new Error('down') });

    await expect(createBot(INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('clears a row with no auth user, then creates the bot', async () => {
    maybeSingle.mockImplementation(({ column }: { column: string }) =>
      Promise.resolve({ data: column === 'owner_id' ? BOT : null, error: null })
    );
    getUserById.mockResolvedValue({ data: { user: null }, error: USER_NOT_FOUND });
    deleteUser.mockResolvedValue({ data: { user: null }, error: USER_NOT_FOUND });

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'success', data: null });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(insert.mock.invocationCallOrder[0]);
    // a create in flight may have made the auth user since the lookup
    expect(deleteUser).toHaveBeenCalledWith('bot-1');
    expect(insert).toHaveBeenCalled();
  });

  it('creates nothing when the auth server cannot say whether the bot exists', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });
    getUserById.mockResolvedValue({ data: { user: null }, error: new AuthApiError('down', 500, 'unexpected_failure') });

    await expect(createBot(INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('removes an auth user created under another id', async () => {
    createUser.mockResolvedValue({ data: { user: { id: 'someone-else' } }, error: null });

    await expect(createBot(INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(deleteUser).toHaveBeenCalledWith('someone-else');
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
  });

  it('revokes the row when createUser throws', async () => {
    createUser.mockRejectedValue(new TypeError('fetch failed'));

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'failed', message: "We couldn't update your bot. Try again in a moment." });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
  });

  it('reports an unexpected error, not the refusal, when the row cannot be revoked', async () => {
    createUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError('exists', 422, 'email_exists') });
    update.mockResolvedValue({ error: { message: 'db down' } });

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'failed', message: "We couldn't update your bot. Try again in a moment." });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
  });

  it('does not revoke the row of a bot that was created', async () => {
    await expect(createBot(INPUT)).resolves.toEqual({ status: 'success', data: null });
    expect(update).not.toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('re-checks the row with a guarded update after the auth user is created', async () => {
    await expect(createBot(INPUT)).resolves.toEqual({ status: 'success', data: null });

    const [[row]] = insert.mock.calls as [[{ bot_id: string }]];
    expect(update).toHaveBeenCalledWith({ login_email: INPUT.loginEmail });
    expect(createUser.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]);
    expect(deleteUser).not.toHaveBeenCalledWith(row.bot_id);
  });

  it('deletes the auth user when the row was revoked while it was being created', async () => {
    // a password change or block revoked the row before the auth user existed
    select.mockResolvedValue({ data: [], error: null });

    await expect(createBot(INPUT)).resolves.toEqual({
      status: 'failed',
      message: 'Your bot was revoked while it was being created, because your password changed or your access was blocked. Create it again.'
    });

    const [[row]] = insert.mock.calls as [[{ bot_id: string }]];
    expect(deleteUser).toHaveBeenCalledWith(row.bot_id);
  });

  it('reports an unexpected error when the auth user of a revoked row cannot be deleted', async () => {
    select.mockResolvedValue({ data: [], error: null });
    deleteUser.mockResolvedValue({ error: { message: 'auth down' } });

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'failed', message: "We couldn't update your bot. Try again in a moment." });
  });

  it('reports an unexpected error when the re-check fails', async () => {
    select.mockResolvedValue({ data: null, error: { message: 'db down' } });

    await expect(createBot(INPUT)).resolves.toEqual({ status: 'failed', message: "We couldn't update your bot. Try again in a moment." });
    expect(update).toHaveBeenCalledWith({ revoked_at: expect.any(String) as string });
  });
});

describe('getBotLastSignIn', () => {
  beforeEach(() => {
    maybeSingle.mockResolvedValue({ data: { bot_id: 'bot-1', login_email: INPUT.loginEmail }, error: null });
  });

  it.each([
    [{ last_sign_in_at: '2026-12-21T12:35:00Z' }, '2026-12-21T12:35:00Z'],
    // never signed in: the auth server leaves the field out
    [{}, null]
  ])('reads %o from the owner’s bot', async (user, expected) => {
    getUserById.mockResolvedValue({ data: { user }, error: null });

    await expect(getBotLastSignIn()).resolves.toEqual({ status: 'success', data: expected });
    expect(maybeSingle).toHaveBeenCalledWith({ table: 'bot_accounts', column: 'owner_id', value: 'owner-1' });
    expect(getUserById).toHaveBeenCalledWith('bot-1');
  });

  it('refuses without an active bot', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(getBotLastSignIn()).resolves.toMatchObject({ status: 'failed' });
    expect(getUserById).not.toHaveBeenCalled();
  });

  it('refuses a row with no auth user', async () => {
    getUserById.mockResolvedValue({ data: { user: null }, error: USER_NOT_FOUND });

    await expect(getBotLastSignIn()).resolves.toEqual({ status: 'failed', message: "You don't have an active bot." });
  });
});

describe('resetBotPassword', () => {
  it('refuses a row with no auth user, before the password check', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });
    getUserById.mockResolvedValue({ data: { user: null }, error: USER_NOT_FOUND });

    await expect(resetBotPassword(RESET_INPUT)).resolves.toEqual({ status: 'failed', message: "You don't have an active bot." });
    expect(rpc).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('sets the chosen password and restores the login email', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });

    await expect(resetBotPassword(RESET_INPUT)).resolves.toEqual({ status: 'success', data: null });
    expect(maybeSingle).toHaveBeenCalledWith({ table: 'bot_accounts', column: 'owner_id', value: 'owner-1' });
    expect(rpc).toHaveBeenCalledWith('check_user_password', { target_user_id: 'owner-1', candidate: INPUT.currentPassword });
    expect(updateUserById).toHaveBeenCalledWith('bot-1', { email: INPUT.loginEmail, password: INPUT.password, email_confirm: true });
    expect(update).not.toHaveBeenCalled();
  });

  it.each(['', 'x'.repeat(73)])('refuses the new password %o without touching the bot', async (password) => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });

    await expect(resetBotPassword({ ...RESET_INPUT, password })).resolves.toMatchObject({ status: 'failed' });
    expect(rpc).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('says what to change when the auth server finds the password weak', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });
    updateUserById.mockResolvedValue({ error: new AuthWeakPasswordError('weak', 422, ['length']) });

    await expect(resetBotPassword({ ...RESET_INPUT, password: 'short' })).resolves.toMatchObject({ status: 'failed' });
  });

  it('refuses without an active bot', async () => {
    await expect(resetBotPassword(RESET_INPUT)).resolves.toMatchObject({ status: 'failed' });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid', 'Your current password is incorrect.'],
    ['throttled', 'Too many incorrect passwords. Try again in 15 minutes.']
  ])('refuses when the current password is %s', async (verdict, message) => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });
    rpc.mockResolvedValue({ data: verdict, error: null });

    await expect(resetBotPassword({ ...RESET_INPUT, currentPassword: 'guess' })).resolves.toEqual({ status: 'failed', message });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('refuses an empty current password without asking the database', async () => {
    maybeSingle.mockResolvedValue({ data: BOT, error: null });

    await expect(resetBotPassword({ ...RESET_INPUT, currentPassword: '' })).resolves.toMatchObject({ status: 'failed' });
    expect(rpc).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
});

describe('revokeBot', () => {
  it('revokes the owner’s bot and deletes its auth user', async () => {
    select.mockResolvedValue({ data: [{ bot_id: 'bot-1' }], error: null });

    await expect(revokeBot()).resolves.toEqual({ status: 'success', data: null });
    expect(deleteUser).toHaveBeenCalledWith('bot-1');
  });

  it('refuses without an active bot', async () => {
    select.mockResolvedValue({ data: [], error: null });

    await expect(revokeBot()).resolves.toMatchObject({ status: 'failed' });
    expect(deleteUser).not.toHaveBeenCalled();
  });
});

function signInAs({ isBot }: { isBot: boolean }) {
  resolveSessionProfile.mockResolvedValue({ kind: 'active', profile: { id: 'owner-1', email: 'manager@softbee.dev', isBot } });
}

// lookups by email find these; every other lookup finds nothing
function takeEmails(...emails: string[]) {
  maybeSingle.mockImplementation(({ value }: { value: string }) =>
    Promise.resolve({ data: emails.includes(value) ? { id: 'taken' } : null, error: null })
  );
}

// the chain the actions use: insert, select…maybeSingle and update…select. maybeSingle
// is told what was filtered on first
function buildQuery(table: string) {
  let filter = { table, column: '', value: '' };
  // what awaiting the chain itself gives: an update's outcome, which update's mock decides
  let outcome: Promise<object> = Promise.resolve({ error: null });
  const filtered = {
    eq: (column: string, value: string) => {
      filter = { table, column, value };
      return filtered;
    },
    is: () => filtered,
    maybeSingle: () => maybeSingle(filter) as Promise<object>,
    select,
    then: (resolve: (value: object) => unknown, reject: (reason: unknown) => unknown) => outcome.then(resolve, reject)
  };

  return {
    insert,
    select: () => filtered,
    update: (values: object) => {
      outcome = (update(values) as Promise<object> | undefined) ?? outcome;
      return filtered;
    }
  };
}
