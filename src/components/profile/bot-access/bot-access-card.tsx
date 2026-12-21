'use client';

import { format, parseISO } from 'date-fns';
import { BotIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@components/common/confirm-dialog/confirm-dialog';
import { ErrorState } from '@components/common/error-state/error-state';
import { NewBotDialog } from '@components/profile/bot-access/new-bot-dialog';
import { ResetBotDialog } from '@components/profile/bot-access/reset-bot-dialog';
import { Button } from '@ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ui/card';
import { Skeleton } from '@ui/skeleton';
import { useBotLastSignIn, useCreateBot, useMyBot, useResetBotPassword, useRevokeBot } from '@/lib/api/bots';
import type { BotAccount, BotActionResult, CreateBotInput, ResetBotInput } from '@/lib/api/bots';
import { formatText } from '@/lib/format/format-text';
import content from '../content.json';

export function BotAccessCard() {
  const botQuery = useMyBot();
  const createBot = useCreateBot();
  const resetPassword = useResetBotPassword();
  const revokeBot = useRevokeBot();
  const [isRevokeOpen, setIsRevokeOpen] = useState(false);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isNewBotOpen, setIsNewBotOpen] = useState(false);
  const isBusy = createBot.isPending || resetPassword.isPending || revokeBot.isPending;

  // true when the action went through; otherwise the failure has been dealt with here
  function isSuccess<Data>(result: BotActionResult<Data>): result is Extract<BotActionResult<Data>, { status: 'success' }> {
    // a full page load: the sign-out route handler clears the session cookies
    if (result.status === 'signed-out') {
      window.location.assign(result.signOutPath);
      return false;
    }

    if (result.status === 'failed') {
      toast.error(result.message);
      return false;
    }

    return true;
  }

  // a refused create leaves the dialog open, so the address or password can be changed
  function handleCreated(result: BotActionResult<null>) {
    if (isSuccess(result)) {
      setIsNewBotOpen(false);
      toast.success(content.bot.created);
    }
  }

  // a refused reset (a wrong password) leaves the dialog open for another try
  function handlePasswordReset(result: BotActionResult<null>) {
    if (isSuccess(result)) {
      setIsResetOpen(false);
      toast.success(content.bot.passwordReset);
    }
  }

  function handleRevoked(result: BotActionResult<null>) {
    setIsRevokeOpen(false);

    if (isSuccess(result)) {
      toast.success(content.bot.revoked);
    }
  }

  function handleRequestFailed() {
    toast.error(content.bot.requestFailed);
  }

  function handleCreateClick() {
    setIsNewBotOpen(true);
  }

  function handleNewBotClose() {
    setIsNewBotOpen(false);
  }

  function handleCreate(values: CreateBotInput) {
    createBot.mutate(values, { onSuccess: handleCreated, onError: handleRequestFailed });
  }

  function handleResetClick() {
    setIsResetOpen(true);
  }

  function handleResetClose() {
    setIsResetOpen(false);
  }

  function handleReset(input: ResetBotInput) {
    resetPassword.mutate(input, { onSuccess: handlePasswordReset, onError: handleRequestFailed });
  }

  function handleRevokeClick() {
    setIsRevokeOpen(true);
  }

  function handleRevokeConfirm() {
    revokeBot.mutate(undefined, { onSuccess: handleRevoked, onError: handleRequestFailed });
  }

  function handleRevokeOpenChange(open: boolean) {
    if (!open) {
      setIsRevokeOpen(false);
    }
  }

  function handleRetry() {
    void botQuery.refetch();
  }

  return (
    <Card>
      <CardHeader className='border-b'>
        <CardTitle>{content.bot.title}</CardTitle>
        <CardDescription>{content.bot.description}</CardDescription>
      </CardHeader>

      <CardContent>
        {botQuery.isLoading ? <Skeleton className='h-9 w-full' /> : null}
        {botQuery.error ? <ErrorState error={botQuery.error} onRetry={handleRetry} className='py-6' /> : null}
        {botQuery.data ? <BotDetails bot={botQuery.data} isBusy={isBusy} onReset={handleResetClick} onRevoke={handleRevokeClick} /> : null}
        {botQuery.data === null ? (
          <Button disabled={isBusy} onClick={handleCreateClick}>
            <BotIcon data-icon='inline-start' />
            {content.bot.createButton}
          </Button>
        ) : null}
      </CardContent>

      {isRevokeOpen ? (
        <ConfirmDialog
          open
          onOpenChange={handleRevokeOpenChange}
          title={content.bot.revokeDialog.title}
          description={content.bot.revokeDialog.description}
          confirmLabel={content.bot.revokeDialog.confirmButton}
          isDestructive
          isBusy={isBusy}
          onConfirm={handleRevokeConfirm}
        />
      ) : null}

      {isResetOpen && botQuery.data ? (
        <ResetBotDialog
          loginEmail={botQuery.data.login_email}
          isResetting={resetPassword.isPending}
          onReset={handleReset}
          onClose={handleResetClose}
        />
      ) : null}

      {isNewBotOpen ? <NewBotDialog isCreating={createBot.isPending} onCreate={handleCreate} onClose={handleNewBotClose} /> : null}
    </Card>
  );
}

function BotDetails({ bot, isBusy, onReset, onRevoke }: BotDetailsProps) {
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
        <dl className='flex min-w-0 flex-col gap-0.5'>
          <dt className='text-muted-foreground text-xs'>{content.bot.loginLabel}</dt>
          <dd className='text-sm font-medium break-all'>{bot.login_email}</dd>
          <dd className='text-muted-foreground text-xs'>
            {formatText(content.bot.createdOn, { date: format(parseISO(bot.created_at), 'd MMMM yyyy') })}
          </dd>
          <dd className='text-muted-foreground text-xs'>
            <LastSignIn botId={bot.bot_id} />
          </dd>
        </dl>
        <div className='flex shrink-0 gap-2'>
          <Button variant='outline' disabled={isBusy} onClick={onReset}>
            {content.bot.resetButton}
          </Button>
          <Button variant='destructive' disabled={isBusy} onClick={onRevoke}>
            {content.bot.revokeButton}
          </Button>
        </div>
      </div>
    </div>
  );
}

function LastSignIn({ botId }: LastSignInProps) {
  const { data: lastSignInAt, isLoading, error } = useBotLastSignIn(botId);

  if (isLoading) {
    return <Skeleton className='h-4 w-44' />;
  }

  if (error) {
    return content.bot.lastSignInUnavailable;
  }

  return lastSignInAt
    ? formatText(content.bot.lastSignIn, { date: format(parseISO(lastSignInAt), 'd MMMM yyyy, HH:mm') })
    : content.bot.neverSignedIn;
}

interface BotDetailsProps {
  bot: BotAccount;
  isBusy: boolean;
  onReset: () => void;
  onRevoke: () => void;
}

interface LastSignInProps {
  botId: string;
}
