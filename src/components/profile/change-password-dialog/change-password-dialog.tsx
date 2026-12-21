'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRoundIcon, TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { FormField } from '@components/common/form/form-field';
import { PasswordInput } from '@components/common/form/password-input';
import { Alert, AlertDescription } from '@ui/alert';
import { Button } from '@ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@ui/dialog';
import { FieldGroup } from '@ui/field';
import { useChangePassword } from '@/lib/api/auth';
import { useMyBot } from '@/lib/api/bots';
import { changePasswordFormSchema, type ChangePasswordFormValues } from '@/lib/schemas/change-password-form.schema';
import type { ApiError } from '@/types/api-error';
import content from '../content.json';

export function ChangePasswordDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const {
    formState: { errors },
    handleSubmit,
    register,
    reset,
    setError
  } = useForm<ChangePasswordFormValues>({
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
    resolver: zodResolver(changePasswordFormSchema)
  });
  const changePassword = useChangePassword({ successMessage: content.password.saved, onSuccess: handlePasswordChanged });
  const botQuery = useMyBot();

  const isBusy = changePassword.isPending;

  function handlePasswordChanged() {
    reset();
    setIsOpen(false);
  }

  function handlePasswordSubmit(values: ChangePasswordFormValues) {
    changePassword.mutate({ currentPassword: values.currentPassword, password: values.password }, { onError: handlePasswordChangeFailed });
  }

  function handlePasswordChangeFailed(error: ApiError) {
    if (error.code === 'wrong-password' || error.code === 'throttled') {
      setError('currentPassword', { message: error.message }, { shouldFocus: true });
      return;
    }

    toast.error(error.message);
  }

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    void handleSubmit(handlePasswordSubmit)(event);
  }

  function handleOpenChange(open: boolean) {
    setIsOpen(open);

    if (!open) {
      reset();
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button type='button' variant='outline' className='w-full' />}>
        <KeyRoundIcon data-icon='inline-start' />
        {content.password.title}
      </DialogTrigger>
      <DialogContent className='sm:max-w-md'>
        <form onSubmit={handleFormSubmit} noValidate className='flex flex-col gap-4'>
          <DialogHeader>
            <DialogTitle>{content.password.title}</DialogTitle>
            <DialogDescription>{content.password.description}</DialogDescription>
          </DialogHeader>

          {botQuery.data ? (
            <Alert>
              <TriangleAlertIcon />
              <AlertDescription>{content.password.botWarning}</AlertDescription>
            </Alert>
          ) : null}

          <FieldGroup className='gap-4'>
            <FormField label={content.password.currentLabel} htmlFor='currentPassword' error={errors.currentPassword}>
              <PasswordInput
                id='currentPassword'
                autoComplete='current-password'
                placeholder={content.password.placeholder}
                disabled={isBusy}
                aria-invalid={Boolean(errors.currentPassword)}
                {...register('currentPassword')}
              />
            </FormField>
            <FormField label={content.password.newLabel} htmlFor='newPassword' error={errors.password}>
              <PasswordInput
                id='newPassword'
                autoComplete='new-password'
                placeholder={content.password.placeholder}
                disabled={isBusy}
                aria-invalid={Boolean(errors.password)}
                {...register('password')}
              />
            </FormField>
            <FormField label={content.password.confirmLabel} htmlFor='confirmNewPassword' error={errors.confirmPassword}>
              <PasswordInput
                id='confirmNewPassword'
                autoComplete='new-password'
                placeholder={content.password.placeholder}
                disabled={isBusy}
                aria-invalid={Boolean(errors.confirmPassword)}
                {...register('confirmPassword')}
              />
            </FormField>
          </FieldGroup>

          <DialogFooter>
            <DialogClose render={<Button type='button' variant='outline' disabled={isBusy} />}>{content.password.cancelButton}</DialogClose>
            <Button type='submit' disabled={isBusy}>
              {isBusy ? content.password.savingButton : content.password.saveButton}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
