'use client';

import { MultiSelect } from '@components/common/form/multi-select';
import type { ProjectPerson } from '@/lib/api/users';
import { getFullName } from '@/lib/crew/crew';
import content from './content.json';

export function ProjectManagersSelect({ id, value, candidates, isInvalid, onChange }: ProjectManagersSelectProps) {
  const options = candidates.map((person) => ({ value: person.id, label: getFullName(person) }));

  return (
    <MultiSelect
      id={id}
      value={value}
      options={options}
      placeholder={content.create.managersPlaceholder}
      placeholderMuted
      disabled={candidates.length === 0}
      isInvalid={isInvalid}
      onChange={onChange}
    />
  );
}

interface ProjectManagersSelectProps {
  id: string;
  value: string[];
  candidates: ProjectPerson[];
  isInvalid?: boolean;
  onChange: (value: string[]) => void;
}
