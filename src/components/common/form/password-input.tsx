'use client';

import { EyeIcon, EyeOffIcon, LockIcon } from 'lucide-react';
import { useState, type ComponentProps, type FocusEvent } from 'react';

import { Button } from '@ui/button';
import { Input } from '@ui/input';
import { cn } from '@/lib/utils';
import content from '../content.json';

export function PasswordInput({ className, isAutofillBlocked = false, onFocus, ...props }: PasswordInputProps) {
  const [isVisible, setIsVisible] = useState(false);
  // browsers do not fill a read-only field, so it opens empty and becomes editable on focus
  const [isAwaitingFocus, setIsAwaitingFocus] = useState(isAutofillBlocked);

  function handleVisibilityToggle() {
    setIsVisible((current) => !current);
  }

  function handleFocus(event: FocusEvent<HTMLInputElement>) {
    setIsAwaitingFocus(false);
    onFocus?.(event);
  }

  return (
    <div className='relative'>
      <LockIcon aria-hidden className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2' />
      <Input
        type={isVisible ? 'text' : 'password'}
        className={cn('px-9', className)}
        {...(isAutofillBlocked ? AUTOFILL_BLOCKED_PROPS : null)}
        {...props}
        readOnly={isAwaitingFocus || props.readOnly}
        onFocus={handleFocus}
      />
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        className='text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2'
        aria-label={isVisible ? content.passwordInput.hide : content.passwordInput.show}
        onClick={handleVisibilityToggle}
      >
        {isVisible ? <EyeOffIcon /> : <EyeIcon />}
      </Button>
    </div>
  );
}

// autocomplete off for browsers; the data attributes for 1Password, LastPass and Bitwarden
const AUTOFILL_BLOCKED_PROPS = {
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': true
} as const;

interface PasswordInputProps extends ComponentProps<'input'> {
  // for a password typed each time as proof of identity: never filled by the browser or a
  // password manager
  isAutofillBlocked?: boolean;
}
