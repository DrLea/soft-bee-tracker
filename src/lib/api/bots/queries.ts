'use client';

import { useQuery } from '@tanstack/react-query';

import { getBotDraft, getBotLastSignIn, getMyBot } from '@/lib/api/bots/actions';
import type { BotAccount, BotActionResult, BotCredentials } from '@/lib/api/bots/types';
import type { ApiError } from '@/types/api-error';

export const botKeys = {
  all: ['bots'] as const,
  mine: () => [...botKeys.all, 'mine'] as const,
  draft: () => [...botKeys.all, 'draft'] as const,
  // keyed by bot, so a new bot never shows the previous one's sign-in
  lastSignIn: (botId: string) => [...botKeys.all, 'last-sign-in', botId] as const
};

// a server action: only the server can see whether the bot's auth user exists
export async function fetchMyBot(): Promise<BotAccount | null> {
  return unwrapBotResult(await getMyBot());
}

export function useMyBot() {
  return useQuery<BotAccount | null, ApiError>({
    queryKey: botKeys.mine(),
    queryFn: fetchMyBot
  });
}

// the address and password the new bot dialog starts with; nothing is created
export async function fetchBotDraft(): Promise<BotCredentials> {
  return unwrapBotResult(await getBotDraft());
}

export function useBotDraft() {
  return useQuery<BotCredentials, ApiError>({
    queryKey: botKeys.draft(),
    queryFn: fetchBotDraft,
    // one suggestion per opening of the dialog, dropped when it closes
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnReconnect: false
  });
}

export async function fetchBotLastSignIn(): Promise<string | null> {
  return unwrapBotResult(await getBotLastSignIn());
}

export function useBotLastSignIn(botId: string) {
  return useQuery<string | null, ApiError>({
    queryKey: botKeys.lastSignIn(botId),
    queryFn: fetchBotLastSignIn,
    // the bot signs in somewhere else, so check again when the owner comes back to the tab
    refetchOnWindowFocus: 'always'
  });
}

// a query holds data or an error, so a failed action result becomes the error
function unwrapBotResult<Data>(result: BotActionResult<Data>): Data {
  if (result.status === 'signed-out') {
    window.location.assign(result.signOutPath);
  }

  if (result.status !== 'success') {
    throw {
      message: result.message
    } satisfies ApiError;
  }

  return result.data;
}
