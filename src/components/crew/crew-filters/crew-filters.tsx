'use client';

import { SearchIcon } from 'lucide-react';

import { IconInput } from '@components/common/form/icon-input';
import { MultiSelect, type MultiSelectOption } from '@components/common/form/multi-select';
import { ROLE_OPTIONS } from '@components/crew/role-badge';
import { Field, FieldLabel } from '@ui/field';
import type { UserRole } from '@/lib/api/auth';
import type { CrewStatus } from '@/lib/api/crew';
import type { CrewFilters as CrewFiltersValue } from '@/lib/crew/crew';
import content from '../content.json';

export function CrewFilters({ filters, positions, onChange }: CrewFiltersProps) {
  const positionOptions = positions.map(toOption);

  function handleQueryChange(event: React.ChangeEvent<HTMLInputElement>) {
    onChange({ ...filters, query: event.target.value });
  }

  function handleRolesChange(roles: UserRole[]) {
    onChange({ ...filters, roles });
  }

  function handlePositionsChange(positionsValue: string[]) {
    onChange({ ...filters, positions: positionsValue });
  }

  function handleStatusesChange(statuses: CrewStatus[]) {
    onChange({ ...filters, statuses });
  }

  return (
    <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]'>
      <Field className='sm:col-span-2 xl:col-span-1'>
        <FieldLabel htmlFor='crewSearch'>{content.filters.searchLabel}</FieldLabel>
        <IconInput
          id='crewSearch'
          type='search'
          icon={SearchIcon}
          placeholder={content.filters.searchPlaceholder}
          value={filters.query}
          onChange={handleQueryChange}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor='crewRole'>{content.filters.roleLabel}</FieldLabel>
        <MultiSelect
          id='crewRole'
          value={filters.roles}
          options={ROLE_OPTIONS}
          placeholder={content.filters.allRoles}
          treatAllAsEmpty
          onChange={handleRolesChange}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor='crewPosition'>{content.filters.positionLabel}</FieldLabel>
        <MultiSelect
          id='crewPosition'
          value={filters.positions}
          options={positionOptions}
          placeholder={content.filters.allPositions}
          disabled={positionOptions.length === 0}
          onChange={handlePositionsChange}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor='crewStatus'>{content.filters.statusLabel}</FieldLabel>
        <MultiSelect
          id='crewStatus'
          value={filters.statuses}
          options={STATUS_FILTER_OPTIONS}
          placeholder={content.filters.allStatuses}
          treatAllAsEmpty
          onChange={handleStatusesChange}
        />
      </Field>
    </div>
  );
}

function toOption(value: string): MultiSelectOption<string> {
  return { value, label: value };
}

const STATUS_FILTER_OPTIONS: Array<MultiSelectOption<CrewStatus>> = [
  { value: 'active', label: content.status.active },
  { value: 'pending', label: content.status.pending },
  { value: 'blocked', label: content.status.blocked }
];

interface CrewFiltersProps {
  filters: CrewFiltersValue;
  positions: string[];
  onChange: (filters: CrewFiltersValue) => void;
}
