'use server';

import { randomBytes, randomUUID } from 'node:crypto';

import { isAuthApiError, type User } from '@supabase/supabase-js';
import { unstable_rethrow } from 'next/navigation';

import { resolveSessionProfile } from '@/lib/api/auth/server';
import type { BotAccount, BotActionResult, BotCredentials, CreateBotInput, ResetBotInput } from '@/lib/api/bots/types';
import { buildDefaultBotEmail } from '@/lib/bots/bot-email';
import { formatText } from '@/lib/format/format-text';
import { getWeakPasswordMessage } from '@/lib/password/weak-password-message';
import { botFormSchema, resetBotFormSchema } from '@/lib/schemas/bot-form.schema';
import { createServiceClient } from '@/lib/supabase/server';
import content from './content.json';

// whose bot is changed always comes from the session: the service client writes past rls

// what the new bot dialog starts with. nothing is created or looked up here
export async function getBotDraft(): Promise<BotActionResult<BotCredentials>> {
  return runAsOwner((owner) =>
    Promise.resolve<BotActionResult<BotCredentials>>({
      status: 'success',
      data: { loginEmail: buildDefaultBotEmail(owner.email), password: generatePassword() }
    })
  );
}

// the owner's bot, or null. a bot's own session gets null too: it owns nothing
export async function getMyBot(): Promise<BotActionResult<BotAccount | null>> {
  return runAsOwner(
    async (owner) => {
      const found = await findActiveBot(createServiceClient(), owner.id);

      // a row with no auth user is not shown. only createBot clears it: a create in flight
      // looks the same until its auth user exists
      return { status: 'success', data: found?.user ? found.bot : null };
    },
    { status: 'success', data: null }
  );
}

export async function createBot(input: CreateBotInput): Promise<BotActionResult<null>> {
  return runAsOwner(async (owner) => {
    // the client chose both values: the dialog's rules again. any free address will do, as
    // the token hook lets a bot sign in by password only
    const parsed = botFormSchema.safeParse(input);

    if (!parsed.success) {
      return { status: 'failed', message: content.invalidInput };
    }

    const loginEmail = parsed.data.loginEmail.toLowerCase();
    const { password } = parsed.data;

    const supabase = createServiceClient();
    const passwordRefusal = await checkOwnerPassword(supabase, owner.id, parsed.data.currentPassword);

    if (passwordRefusal) {
      return passwordRefusal;
    }
    const emailTaken = { status: 'failed', message: formatText(content.emailTaken, { email: loginEmail }) } as const;

    // checked before the address, which that bot usually holds
    const existing = await findActiveBot(supabase, owner.id);

    if (existing?.user) {
      return { status: 'failed', message: content.alreadyExists };
    }

    // a row with no auth user: a create that failed and could not revoke it, or one still in
    // flight in another tab. it holds the owner's one active row and its address
    if (existing) {
      await clearOrphanedBot(supabase, existing.bot.bot_id);
    }

    if (await isEmailTaken(supabase, loginEmail)) {
      return emailTaken;
    }

    const botId = randomUUID();

    // the row goes first: the signup trigger sees it and gives the auth user no profile
    const { error: rowError } = await supabase.from('bot_accounts').insert({ bot_id: botId, owner_id: owner.id, login_email: loginEmail });

    if (rowError) {
      if (rowError.code === UNIQUE_VIOLATION_CODE) {
        return { status: 'failed', message: content.alreadyExists };
      }

      throw rowError;
    }

    let isCreated = false;

    // the row is revoked on every way out but success, a throw from createUser included.
    // a failed revoke throws past any refusal: an active row without an auth user would
    // look like a bot the owner can neither reset nor replace
    try {
      const { data, error } = await supabase.auth.admin.createUser({ id: botId, email: loginEmail, password, email_confirm: true });

      if (error || data.user.id !== botId) {
        // an auth user under another id would be an ordinary account: remove it
        if (data.user) {
          const { error: deleteError } = await supabase.auth.admin.deleteUser(data.user.id);

          if (deleteError) {
            throw deleteError;
          }
        }

        // an account without a profile holds the address
        if (isAuthApiError(error) && error.code === EMAIL_EXISTS_CODE) {
          return emailTaken;
        }

        // the auth server owns the password rules: say what to change
        const weakPasswordMessage = getWeakPasswordMessage(error);

        if (weakPasswordMessage) {
          return { status: 'failed', message: weakPasswordMessage };
        }

        if (isAuthApiError(error) && error.code === VALIDATION_FAILED_CODE) {
          return { status: 'failed', message: error.message };
        }

        throw error ?? new Error('the auth server did not keep the bot id');
      }

      // a password change or a block in the meantime revoked the row before this auth user
      // existed, so nothing deleted it. the guarded update waits for that revoke to commit
      if (!(await isBotRowActive(supabase, botId, loginEmail))) {
        const { error: deleteError } = await supabase.auth.admin.deleteUser(botId);

        if (deleteError) {
          throw deleteError;
        }

        return { status: 'failed', message: content.revokedWhileCreating };
      }

      isCreated = true;

      return { status: 'success', data: null };
    } finally {
      if (!isCreated) {
        await revokeBotRow(supabase, botId);
      }
    }
  });
}

// when the bot last signed in, or null if it never has. only the auth server records this,
// and the client can't read its users
export async function getBotLastSignIn(): Promise<BotActionResult<string | null>> {
  return runAsOwner(async (owner) => {
    const found = await findActiveBot(createServiceClient(), owner.id);

    if (!found?.user) {
      return { status: 'failed', message: content.notFound };
    }

    return { status: 'success', data: found.user.last_sign_in_at ?? null };
  });
}

// the current password proves the caller is the owner now, not someone who held the
// session before. the new password is the one the owner saw and copied in the dialog
export async function resetBotPassword(input: ResetBotInput): Promise<BotActionResult<null>> {
  return runAsOwner(async (owner) => {
    // the client chose the password: the dialog's rules again
    const parsed = resetBotFormSchema.safeParse(input);

    if (!parsed.success) {
      return { status: 'failed', message: content.invalidPassword };
    }

    const supabase = createServiceClient();
    // read before the password check: the lock it holds is the one that check answers for
    const found = await findActiveBot(supabase, owner.id);

    if (!found?.user) {
      return { status: 'failed', message: content.notFound };
    }

    const passwordRefusal = await checkOwnerPassword(supabase, owner.id, parsed.data.currentPassword);

    if (passwordRefusal) {
      return passwordRefusal;
    }

    return setBotPassword(supabase, found.bot, parsed.data.password);
  });
}

export async function revokeBot(): Promise<BotActionResult<null>> {
  return runAsOwner(async (owner) => {
    const supabase = createServiceClient();
    const { data: revoked, error } = await supabase
      .from('bot_accounts')
      .update({ revoked_at: new Date().toISOString() })
      .eq('owner_id', owner.id)
      .is('revoked_at', null)
      .select('bot_id');

    if (error) {
      throw error;
    }

    if (revoked.length === 0) {
      return { status: 'failed', message: content.notFound };
    }

    // the database already refuses the bot from here on; deleting the auth user ends its
    // sessions too. a failure leaves an account that can sign in but reach nothing
    await Promise.all(revoked.map((bot) => supabase.auth.admin.deleteUser(bot.bot_id)));

    return { status: 'success', data: null };
  });
}

// resolveSessionProfile asks the auth server and catches blocked users. botResult is what a
// bot's session gets in place of the refusal
async function runAsOwner<Data>(
  run: (owner: BotOwner) => Promise<BotActionResult<Data>>,
  botResult: BotActionResult<Data> = { status: 'failed', message: content.notAllowed }
): Promise<BotActionResult<Data>> {
  try {
    const state = await resolveSessionProfile();

    if (state.kind === 'reset') {
      return { status: 'signed-out', message: content.sessionEnded, signOutPath: state.signOutPath };
    }

    if (state.kind === 'none') {
      return { status: 'failed', message: content.signInRequired };
    }

    // checked before profile.id is used: a bot's session profile is its owner's
    if (state.profile.isBot) {
      return botResult;
    }

    return await run({ id: state.profile.id, email: state.profile.email });
  } catch (error) {
    unstable_rethrow(error);

    return { status: 'failed', message: content.unexpectedError };
  }
}

// the owner's unrevoked row and the auth user behind it. user is null when the auth server
// says there is none; any other auth error throws, so an outage never reads as no bot
async function findActiveBot(supabase: ServiceClient, ownerId: string): Promise<ActiveBot | null> {
  const { data: bot, error } = await supabase
    .from('bot_accounts')
    .select('bot_id, login_email, created_at')
    .eq('owner_id', ownerId)
    .is('revoked_at', null)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!bot) {
    return null;
  }

  const { data, error: userError } = await supabase.auth.admin.getUserById(bot.bot_id);

  if (userError && !isUserNotFoundError(userError)) {
    throw userError;
  }

  return { bot, user: userError ? null : data.user };
}

// revokes the row, then deletes an auth user a create in flight may have made since the
// lookup: the same order as revokeBot, so it can never be left a working bot
async function clearOrphanedBot(supabase: ServiceClient, botId: string): Promise<void> {
  await revokeBotRow(supabase, botId);

  const { error } = await supabase.auth.admin.deleteUser(botId);

  if (error && !isUserNotFoundError(error)) {
    throw error;
  }
}

// gotrue answers 404 for an unknown id; older versions leave the code out
function isUserNotFoundError(error: Error): boolean {
  return isAuthApiError(error) && (error.code === USER_NOT_FOUND_CODE || error.status === 404);
}

// revoked, not deleted: a bot id never becomes anything else
async function revokeBotRow(supabase: ServiceClient, botId: string): Promise<void> {
  // a row revoked already keeps the time it was revoked
  const { error } = await supabase
    .from('bot_accounts')
    .update({ revoked_at: new Date().toISOString() })
    .eq('bot_id', botId)
    .is('revoked_at', null);

  if (error) {
    throw error;
  }
}

// a no-op update, not a read: it takes the row lock, so a revoke that has already locked
// the row is waited for and seen. a revoke that comes after it deletes the auth user itself
async function isBotRowActive(supabase: ServiceClient, botId: string, loginEmail: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('bot_accounts')
    .update({ login_email: loginEmail })
    .eq('bot_id', botId)
    .is('revoked_at', null)
    .select('bot_id');

  if (error) {
    throw error;
  }

  return data.length > 0;
}

// null when the password is right, otherwise the refusal to return. the database counts
// failures and stops checking after 5 in 15 minutes
async function checkOwnerPassword(
  supabase: ServiceClient,
  ownerId: string,
  candidate: string
): Promise<Extract<BotActionResult<never>, { status: 'failed' }> | null> {
  if (!candidate) {
    return { status: 'failed', message: content.wrongPassword };
  }

  const { data, error } = await supabase.rpc('check_user_password', { target_user_id: ownerId, candidate });

  if (error) {
    throw error;
  }

  if (data === 'valid') {
    return null;
  }

  return { status: 'failed', message: data === 'throttled' ? content.passwordThrottled : content.wrongPassword };
}

// a new password ends the bot's sessions. the email is restored too, in case the holder of
// the old password changed it. a password the auth server refuses comes back as a failure
async function setBotPassword(supabase: ServiceClient, bot: BotAccount, password: string): Promise<BotActionResult<null>> {
  const { error } = await supabase.auth.admin.updateUserById(bot.bot_id, {
    email: bot.login_email,
    password,
    email_confirm: true
  });

  if (!error) {
    return { status: 'success', data: null };
  }

  const weakPasswordMessage = getWeakPasswordMessage(error);

  if (weakPasswordMessage) {
    return { status: 'failed', message: weakPasswordMessage };
  }

  if (isAuthApiError(error) && error.code === VALIDATION_FAILED_CODE) {
    return { status: 'failed', message: error.message };
  }

  throw error;
}

// public.users covers people, bot_accounts the bots. a revoked bot's address is free again
async function isEmailTaken(supabase: ServiceClient, email: string): Promise<boolean> {
  const [bot, user] = await Promise.all([
    supabase.from('bot_accounts').select('bot_id').eq('login_email', email).is('revoked_at', null).maybeSingle(),
    supabase.from('users').select('id').eq('email', email).maybeSingle()
  ]);
  const error = bot.error ?? user.error;

  if (error) {
    throw error;
  }

  return bot.data !== null || user.data !== null;
}

// the random part, plus one of each class, so the auth server's rules accept it
function generatePassword(): string {
  return `${randomBytes(24).toString('base64url')}Aa1!`;
}

const UNIQUE_VIOLATION_CODE = '23505';

const VALIDATION_FAILED_CODE = 'validation_failed';

const EMAIL_EXISTS_CODE = 'email_exists';

const USER_NOT_FOUND_CODE = 'user_not_found';

type ServiceClient = ReturnType<typeof createServiceClient>;

interface ActiveBot {
  bot: BotAccount;
  user: User | null;
}

interface BotOwner {
  id: string;
  email: string;
}
