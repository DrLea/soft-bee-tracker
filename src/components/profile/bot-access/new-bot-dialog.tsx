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
import type { BotCredentials, CreateBotInput } from '@/lib/api/bots';
import { botFormSchema } from '@/lib/schemas/bot-form.schema';
import content from '../content.json';

// shows the address and password first; the bot exists only after "Create bot"
export function NewBotDialog({ isCreating, onCreate, onClose }: NewBotDialogProps) {
  const draftQuery = useBotDraft();

  function handleOpenChange(open: boolean) {
    if (!open && !isCreating) {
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
          <DialogTitle>{content.bot.newBot.title}</DialogTitle>
          <DialogDescription>{content.bot.newBot.description}</DialogDescription>
        </DialogHeader>
        {draftQuery.isLoading ? <Skeleton className='h-40 w-full' /> : null}
        {draftQuery.error ? <ErrorState error={draftQuery.error} onRetry={handleRetry} className='py-6' /> : null}
        {draftQuery.data ? <NewBotForm draft={draftQuery.data} isCreating={isCreating} onCreate={onCreate} onCancel={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function NewBotForm({ draft, isCreating, onCreate, onCancel }: NewBotFormProps) {
  const {
    control,
    formState: { errors },
    handleSubmit,
    register
  } = useForm<CreateBotInput>({
    defaultValues: { ...draft, currentPassword: '' },
    resolver: zodResolver(botFormSchema)
  });
  const [loginEmail, password] = useWatch({ control, name: ['loginEmail', 'password'] });

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    void handleSubmit(onCreate)(event);
  }

  return (
    <form onSubmit={handleFormSubmit} noValidate className='flex flex-col gap-4'>
      <FieldGroup className='gap-4'>
        <FormField
          label={content.bot.credentials.emailLabel}
          htmlFor='newBotEmail'
          error={errors.loginEmail}
          description={content.bot.newBot.emailHint}
        >
          <div className='flex gap-2'>
            <Input
              id='newBotEmail'
              type='email'
              autoComplete='off'
              disabled={isCreating}
              aria-invalid={Boolean(errors.loginEmail)}
              {...register('loginEmail')}
            />
            <CopyButton label={content.bot.credentials.copyEmail} value={loginEmail} />
          </div>
        </FormField>
        <FormField label={content.bot.credentials.passwordLabel} htmlFor='newBotPassword' error={errors.password}>
          <div className='flex gap-2'>
            <Input
              id='newBotPassword'
              type='text'
              autoComplete='off'
              className='font-mono'
              disabled={isCreating}
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
            />
            <CopyButton label={content.bot.credentials.copyPassword} value={password} />
          </div>
        </FormField>
        <FormField
          label={content.bot.currentPasswordLabel}
          htmlFor='newBotCurrentPassword'
          error={errors.currentPassword}
          description={content.bot.currentPasswordHint}
        >
          <PasswordInput
            id='newBotCurrentPassword'
            isAutofillBlocked
            disabled={isCreating}
            aria-invalid={Boolean(errors.currentPassword)}
            {...register('currentPassword')}
          />
        </FormField>
      </FieldGroup>

      <DialogFooter>
        <Button type='button' variant='outline' disabled={isCreating} onClick={onCancel}>
          {content.bot.newBot.cancelButton}
        </Button>
        <Button type='submit' disabled={isCreating}>
          {isCreating ? content.bot.creatingButton : content.bot.createButton}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface NewBotDialogProps {
  isCreating: boolean;
  onCreate: (input: CreateBotInput) => void;
  onClose: () => void;
}

interface NewBotFormProps {
  draft: BotCredentials;
  isCreating: boolean;
  onCreate: (input: CreateBotInput) => void;
  onCancel: () => void;
}
