'use client';

import { CopyIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@ui/button';
import content from '../content.json';

export function CopyButton({ label, value }: CopyButtonProps) {
  async function copyValue() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(content.bot.credentials.copied);
    } catch {
      toast.error(content.bot.credentials.copyFailed);
    }
  }

  function handleClick() {
    void copyValue();
  }

  return (
    <Button type='button' variant='outline' size='icon' aria-label={label} title={label} onClick={handleClick}>
      <CopyIcon />
    </Button>
  );
}

interface CopyButtonProps {
  label: string;
  value: string;
}
