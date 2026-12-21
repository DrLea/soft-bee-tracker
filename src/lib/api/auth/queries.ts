'use client';

import { useQuery } from '@tanstack/react-query';

import { createBrowserClient } from '@/lib/supabase/client';
import { mapUserRowToProfile, readBotOwnerId, USER_COLUMNS } from '@/lib/api/auth/mappers';
import type { UserProfile } from '@/lib/api/auth/types';
import type { ApiError } from '@/types/api-error';
import content from './content.json';

export const authKeys = {
  all: ['auth'] as const,
  sessionProfile: () => [...authKeys.all, 'session-profile'] as const,
  pendingEmail: () => [...authKeys.all, 'pending-email'] as const
};

export async function fetchSessionProfile(): Promise<UserProfile | null> {
  const supabase = createBrowserClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    return null;
  }

  // a bot has no profile of its own: it shows its owner's
  const { data: sessionData } = await supabase.auth.getSession();
  const botOwnerId = readBotOwnerId(sessionData.session?.access_token);
  const { data, error } = await supabase
    .from('users')
    .select(USER_COLUMNS)
    .eq('id', botOwnerId ?? userData.user.id)
    .single();

  if (error) {
    // rls hides the owner from a revoked bot and from the bot of a blocked owner
    if (botOwnerId && error.code === NO_ROWS_ERROR_CODE) {
      throw {
        message: content.botUnavailable,
        statusCode: 403
      } satisfies ApiError;
    }

    throw {
      message: error.message,
      statusCode: 500
    } satisfies ApiError;
  }

  return { ...mapUserRowToProfile(data), isBot: botOwnerId !== null };
}

// the id whose rows count as the user's own: the owner's for a bot.
// reads the id from the local session instead of asking the Auth server like
// getUser() does: callers only narrow queries to the user's own rows, and RLS
// still authorizes every request from the JWT
export async function getSignedInUserId(): Promise<string | null> {
  const supabase = createBrowserClient();
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw {
      message: error.message,
      statusCode: error.status ?? 401
    } satisfies ApiError;
  }

  if (!data.session) {
    return null;
  }

  return readBotOwnerId(data.session.access_token) ?? data.session.user.id;
}

export function useSessionProfile() {
  return useQuery({
    queryKey: authKeys.sessionProfile(),
    queryFn: fetchSessionProfile
  });
}

// the address waiting for confirmation lives on the auth user, not on public.users
export async function getPendingEmailChange(): Promise<string | null> {
  const supabase = createBrowserClient();
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    throw {
      message: error.message,
      statusCode: error.status ?? 401
    } satisfies ApiError;
  }

  return data.user?.new_email ?? null;
}

export function usePendingEmailChange() {
  return useQuery<string | null, ApiError>({
    queryKey: authKeys.pendingEmail(),
    queryFn: getPendingEmailChange
  });
}

// postgREST code for .single() matching zero rows
const NO_ROWS_ERROR_CODE = 'PGRST116';
