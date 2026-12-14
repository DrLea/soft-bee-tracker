'use client';

import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@ui/button';
import { Checkbox } from '@ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@ui/popover';
import { formatText } from '@/lib/format/format-text';
import { cn } from '@/lib/utils';
import content from '../content.json';

export function MultiSelect<T extends string>({
  id,
  value,
  options,
  placeholder,
  placeholderMuted = false,
  treatAllAsEmpty = false,
  disabled = false,
  isInvalid,
  onChange
}: MultiSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<T[]>(value);

  const selectedSet = new Set(value);
  const selectedLabels = options.filter((option) => selectedSet.has(option.value)).map((option) => option.selectedLabel ?? option.label);
  const isShowingPlaceholder = selectedLabels.length === 0 || (treatAllAsEmpty && selectedLabels.length === options.length);
  const displayLabel = isShowingPlaceholder
    ? placeholder
    : selectedLabels.length === 1
      ? selectedLabels[0]
      : formatText(content.multiSelect.selectedCount, { first: selectedLabels[0], count: selectedLabels.length - 1 });
  const draftSet = new Set(draft);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraft(value);
    }

    setOpen(nextOpen);
  }

  function handleToggle(optionValue: T, checked: boolean) {
    setDraft((current) => {
      const nextSet = new Set(current);

      if (checked) {
        nextSet.add(optionValue);
      } else {
        nextSet.delete(optionValue);
      }

      return options.filter((option) => nextSet.has(option.value)).map((option) => option.value);
    });
  }

  function handleClearClick() {
    setDraft([]);
  }

  function handleApplyClick() {
    onChange(draft);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button
            id={id}
            type='button'
            disabled={disabled}
            data-invalid={isInvalid || undefined}
            className={cn(
              'border-input focus-visible:border-ring focus-visible:ring-ring/50 data-invalid:border-destructive data-invalid:ring-destructive/20 dark:bg-input/30 dark:hover:bg-input/50 dark:data-invalid:border-destructive/50 dark:data-invalid:ring-destructive/40 hover:border-foreground/25 flex h-12 w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border bg-transparent py-2 pr-2 pl-2.5 text-left text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-1 disabled:cursor-not-allowed disabled:opacity-50 data-invalid:ring-1',
              isShowingPlaceholder && placeholderMuted && 'text-muted-foreground/60'
            )}
          />
        }
      >
        <span className='min-w-0 flex-1 truncate'>{displayLabel}</span>
        <ChevronDownIcon className='text-muted-foreground pointer-events-none size-4 shrink-0' />
      </PopoverTrigger>

      <PopoverContent align='start' className='w-(--anchor-width) min-w-52 gap-2 p-2'>
        <div className='flex max-h-60 flex-col gap-0.5 overflow-y-auto'>
          {options.map((option) => (
            <MultiSelectOptionRow key={option.value} option={option} checked={draftSet.has(option.value)} onToggle={handleToggle} />
          ))}
        </div>

        <div className='flex items-center justify-between gap-2 border-t pt-2'>
          <Button type='button' variant='ghost' size='sm' disabled={draft.length === 0} onClick={handleClearClick}>
            {content.multiSelect.clear}
          </Button>
          <Button type='button' size='sm' onClick={handleApplyClick}>
            {content.multiSelect.apply}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function MultiSelectOptionRow<T extends string>({ option, checked, onToggle }: MultiSelectOptionRowProps<T>) {
  function handleCheckedChange(nextChecked: boolean) {
    onToggle(option.value, nextChecked);
  }

  return (
    <label className='hover:bg-accent focus-within:bg-accent flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm select-none'>
      <Checkbox checked={checked} onCheckedChange={handleCheckedChange} />
      <span className='min-w-0 flex-1 truncate' title={option.label}>
        {option.label}
      </span>
    </label>
  );
}

export interface MultiSelectOption<T extends string> {
  value: T;
  label: string;
  selectedLabel?: string;
}

export interface MultiSelectProps<T extends string> {
  id: string;
  value: T[];
  options: Array<MultiSelectOption<T>>;
  placeholder: string;
  placeholderMuted?: boolean;
  treatAllAsEmpty?: boolean;
  disabled?: boolean;
  isInvalid?: boolean;
  onChange: (value: T[]) => void;
}

interface MultiSelectOptionRowProps<T extends string> {
  option: MultiSelectOption<T>;
  checked: boolean;
  onToggle: (value: T, checked: boolean) => void;
}
