'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import { ErrorState } from '@components/common/error-state/error-state';
import { FormField } from '@components/common/form/form-field';
import { PasswordInput } from '@components/common/form/password-input';
import { CopyButton } from '@components/profile/bot-access/copy-button';
import { Button } from '@ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@ui/dialog';
import { FieldGroup } from '@ui/field';
import { Input } from '@ui/input';
import { Skeleton } from '@ui/skeleton';
import { useBotDraft } from '@/lib/api/bots';
import type { ResetBotInput } from '@/lib/api/bots';
import { resetBotFormSchema } from '@/lib/schemas/bot-form.schema';
import content from '../content.json';

// shows the new password first; the bot's password changes only after "Apply new password".
// a refused reset leaves it open for another try
export function ResetBotDialog({ loginEmail, isResetting, onReset, onClose }: ResetBotDialogProps) {
  const draftQuery = useBotDraft();

  function handleOpenChange(open: boolean) {
    if (!open && !isResetting) {
      onClose();
    }
  }

  function handleRetry() {
    void draftQuery.refetch();
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{content.bot.resetDialog.title}</DialogTitle>
          <DialogDescription>{content.bot.resetDialog.description}</DialogDescription>
        </DialogHeader>
        {draftQuery.isLoading ? <Skeleton className='h-40 w-full' /> : null}
        {draftQuery.error ? <ErrorState error={draftQuery.error} onRetry={handleRetry} className='py-6' /> : null}
        {draftQuery.data ? (
          <ResetBotForm
            loginEmail={loginEmail}
            suggestedPassword={draftQuery.data.password}
            isResetting={isResetting}
            onReset={onReset}
            onCancel={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ResetBotForm({ loginEmail, suggestedPassword, isResetting, onReset, onCancel }: ResetBotFormProps) {
  const {
    control,
    formState: { errors },
    handleSubmit,
    register
  } = useForm<ResetBotInput>({
    defaultValues: { password: suggestedPassword, currentPassword: '' },
    resolver: zodResolver(resetBotFormSchema)
  });
  const password = useWatch({ control, name: 'password' });

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    void handleSubmit(onReset)(event);
  }

  return (
    <form onSubmit={handleFormSubmit} noValidate className='flex flex-col gap-4'>
      <FieldGroup className='gap-4'>
        <FormField label={content.bot.credentials.emailLabel} htmlFor='resetBotEmail'>
          <div className='flex gap-2'>
            <Input id='resetBotEmail' value={loginEmail} readOnly />
            <CopyButton label={content.bot.credentials.copyEmail} value={loginEmail} />
          </div>
        </FormField>
        <FormField label={content.bot.resetDialog.newPasswordLabel} htmlFor='resetBotPassword' error={errors.password}>
          <div className='flex gap-2'>
            <Input
              id='resetBotPassword'
              type='text'
              autoComplete='off'
              className='font-mono'
              disabled={isResetting}
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
            />
            <CopyButton label={content.bot.credentials.copyPassword} value={password} />
          </div>
        </FormField>
        <FormField
          label={content.bot.currentPasswordLabel}
          htmlFor='resetBotCurrentPassword'
          error={errors.currentPassword}
          description={content.bot.currentPasswordHint}
        >
          <PasswordInput
            id='resetBotCurrentPassword'
            isAutofillBlocked
            disabled={isResetting}
            aria-invalid={Boolean(errors.currentPassword)}
            {...register('currentPassword')}
          />
        </FormField>
      </FieldGroup>

      <DialogFooter>
        <Button type='button' variant='outline' disabled={isResetting} onClick={onCancel}>
          {content.bot.resetDialog.cancelButton}
        </Button>
        <Button type='submit' disabled={isResetting}>
          {isResetting ? content.bot.resetDialog.resettingButton : content.bot.resetDialog.confirmButton}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface ResetBotDialogProps {
  loginEmail: string;
  isResetting: boolean;
  onReset: (input: ResetBotInput) => void;
  onClose: () => void;
}

interface ResetBotFormProps {
  loginEmail: string;
  suggestedPassword: string;
  isResetting: boolean;
  onReset: (input: ResetBotInput) => void;
  onCancel: () => void;
}
