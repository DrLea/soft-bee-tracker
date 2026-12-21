'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createBot, resetBotPassword, revokeBot } from '@/lib/api/bots/actions';
import { botKeys } from '@/lib/api/bots/queries';
import type { CreateBotInput, ResetBotInput } from '@/lib/api/bots/types';

// the actions are wrapped so the query context, which can't be sent to a server action,
// never reaches them

export function useCreateBot() {
  return useBotMutation((input: CreateBotInput) => createBot(input));
}

export function useResetBotPassword() {
  return useBotMutation((input: ResetBotInput) => resetBotPassword(input));
}

export function useRevokeBot() {
  return useBotMutation(() => revokeBot());
}

function useBotMutation<Result, Variables = void>(action: (variables: Variables) => Promise<Result>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: Variables) => action(variables),
    // variables and results hold passwords, so they are not kept in the mutation cache
    gcTime: 0,
    onSettled: () => queryClient.invalidateQueries({ queryKey: botKeys.mine() })
  });
}
