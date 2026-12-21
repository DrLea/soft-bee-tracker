'use server';

import { isAuthApiError } from '@supabase/supabase-js';
import { unstable_rethrow } from 'next/navigation';

import { resolveSessionProfile } from '@/lib/api/auth/server';
import type { ChangePasswordRequest, ChangePasswordResult } from '@/lib/api/auth/types';
import { getWeakPasswordMessage } from '@/lib/password/weak-password-message';
import { changePasswordRequestSchema } from '@/lib/schemas/change-password-form.schema';
import { createServerClient } from '@/lib/supabase/server';
import content from './content.json';

// the current password proves the caller is the account holder now, not someone who
// picked up a signed-in session. whose password is checked always comes from the session
export async function changePassword(input: ChangePasswordRequest): Promise<ChangePasswordResult> {
  try {
    const state = await resolveSessionProfile();

    if (state.kind === 'reset') {
      return { status: 'signed-out', message: content.sessionExpired, signOutPath: state.signOutPath };
    }

    if (state.kind === 'none') {
      return { status: 'failed', message: content.sessionExpired };
    }

    // a bot's session profile is its owner's, so the check below would ask for the owner's password
    if (state.profile.isBot) {
      return { status: 'failed', message: content.botPasswordChange };
    }

    const parsed = changePasswordRequestSchema.safeParse(input);

    if (!parsed.success) {
      return { status: 'failed', message: content.invalidPasswordInput };
    }

    // the auth server checks the current password itself (update password requires current
    // password is on), so a stolen session can't skip this by calling it directly. it applies
    // its password rules and ends the user's other sessions; the database revokes their bot
    const supabase = await createServerClient();
    const { error } = await supabase.auth.updateUser({
      current_password: parsed.data.currentPassword,
      password: parsed.data.password
    });

    if (isAuthApiError(error) && CURRENT_PASSWORD_ERROR_CODES.has(error.code ?? '')) {
      return { status: 'failed', message: content.wrongCurrentPassword, code: 'wrong-password' };
    }

    if (isAuthApiError(error) && error.status === TOO_MANY_REQUESTS_STATUS) {
      return { status: 'failed', message: content.currentPasswordThrottled, code: 'throttled' };
    }

    if (error) {
      return { status: 'failed', message: getWeakPasswordMessage(error) ?? error.message };
    }

    return { status: 'success' };
  } catch (error) {
    unstable_rethrow(error);

    return { status: 'failed', message: content.passwordChangeFailed };
  }
}

// missing or wrong: the form only sends a non-empty one, so both mean the password is wrong
const CURRENT_PASSWORD_ERROR_CODES = new Set(['current_password_invalid', 'current_password_required']);

const TOO_MANY_REQUESTS_STATUS = 429;
