'use client';

import { FolderKanbanIcon, SearchIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { EmptyState } from '@components/common/empty-state/empty-state';
import { IconInput } from '@components/common/form/icon-input';
import { MultiSelect, type MultiSelectOption } from '@components/common/form/multi-select';
import { PageHeader } from '@components/common/page-header/page-header';
import { ProjectStatusBadge } from '@components/projects/project-status-badge';
import { Button } from '@ui/button';
import { Field, FieldLabel } from '@ui/field';
import type { UserRole } from '@/lib/api/auth';
import type { ProjectRecord, ProjectStatus } from '@/lib/api/projects';
import type { ProjectPerson } from '@/lib/api/users';
import { formatText } from '@/lib/format/format-text';
import { getFullName } from '@/lib/crew/crew';
import { buildProjectHref, filterProjects, getDescriptionSummary, getManagerOptions, type ProjectFilters } from '@/lib/projects/projects';
import { cn } from '@/lib/utils';
import content from '../content.json';

export function ProjectList({ projects, filters, role, peopleById, createAction, onFiltersChange }: ProjectListProps) {
  const filteredProjects = filterProjects(projects, filters);
  const managerOptions = getManagerOptions(projects, peopleById);

  function handleQueryChange(event: React.ChangeEvent<HTMLInputElement>) {
    onFiltersChange({ ...filters, query: event.target.value });
  }

  function handleStatusesChange(statuses: ProjectStatus[]) {
    onFiltersChange({ ...filters, statuses });
  }

  function handleManagersChange(managerIds: string[]) {
    onFiltersChange({ ...filters, managerIds });
  }

  return (
    <>
      <PageHeader title={content.title} actions={createAction} />

      <div className='flex flex-col gap-6'>
        <div className='grid gap-3 sm:grid-cols-2 lg:max-w-4xl lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]'>
          <Field className='sm:col-span-2 lg:col-span-1'>
            <FieldLabel htmlFor='projectSearch'>{content.list.searchLabel}</FieldLabel>
            <IconInput
              id='projectSearch'
              type='search'
              icon={SearchIcon}
              placeholder={content.list.searchPlaceholder}
              value={filters.query}
              onChange={handleQueryChange}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor='projectStatus'>{content.list.statusLabel}</FieldLabel>
            <MultiSelect
              id='projectStatus'
              value={filters.statuses}
              options={STATUS_OPTIONS}
              placeholder={content.list.statusAll}
              treatAllAsEmpty
              onChange={handleStatusesChange}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor='projectManager'>{content.list.managerFilterLabel}</FieldLabel>
            <MultiSelect
              id='projectManager'
              value={filters.managerIds}
              options={managerOptions}
              placeholder={content.list.managerAll}
              disabled={managerOptions.length === 0}
              onChange={handleManagersChange}
            />
          </Field>
        </div>

        {filteredProjects.length > 0 ? (
          <ul className='flex flex-col gap-3'>
            {filteredProjects.map((project) => (
              <ProjectListCard
                key={project.id}
                project={project}
                manager={project.managerId ? peopleById.get(project.managerId) : undefined}
                href={buildProjectHref(project.id, undefined, filters)}
              />
            ))}
          </ul>
        ) : (
          <ProjectListEmpty hasAnyProjects={projects.length > 0} role={role} />
        )}
      </div>
    </>
  );
}

function ProjectListCard({ project, manager, href }: ProjectListCardProps) {
  const summary = getDescriptionSummary(project.description);
  const memberCount = project.memberIds.length;

  return (
    <li
      className={cn(
        'bg-card hover:border-foreground/20 grid gap-3 rounded-2xl border p-4 transition-colors sm:px-6 sm:py-5',
        'lg:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto] lg:items-center lg:gap-x-6'
      )}
    >
      <div className='flex min-w-0 flex-col gap-1'>
        <h2 className='text-lg font-semibold break-words'>{project.name}</h2>
        <p className={cn('truncate text-sm', !summary && 'text-muted-foreground')}>{summary || content.list.noDescription}</p>
      </div>

      <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 text-sm lg:flex-col'>
        <span className='truncate'>{formatText(content.list.managerLabel, { name: manager ? getFullName(manager) : '—' })}</span>
        <span>{memberCount === 1 ? content.list.oneMember : formatText(content.list.members, { count: memberCount })}</span>
      </div>

      <div className='flex items-center justify-between gap-4 border-t pt-3 lg:border-t-0 lg:pt-0'>
        <ProjectStatusBadge status={project.status} />
        <Button
          variant='outline'
          aria-label={formatText(content.list.openLabel, { name: project.name })}
          render={<Link href={href} />}
          nativeButton={false}
        >
          {content.list.open}
        </Button>
      </div>
    </li>
  );
}

function ProjectListEmpty({ hasAnyProjects, role }: ProjectListEmptyProps) {
  const copy = hasAnyProjects ? content.list.empty.filtered : content.list.empty[role];

  return <EmptyState icon={FolderKanbanIcon} title={copy.title} description={copy.description} />;
}

const STATUS_OPTIONS: Array<MultiSelectOption<ProjectStatus>> = [
  { value: 'active', label: content.status.active },
  { value: 'archived', label: content.status.archived }
];

interface ProjectListProps {
  projects: ProjectRecord[];
  filters: ProjectFilters;
  role: UserRole;
  peopleById: Map<string, ProjectPerson>;
  createAction: ReactNode;
  onFiltersChange: (filters: ProjectFilters) => void;
}

interface ProjectListCardProps {
  project: ProjectRecord;
  manager: ProjectPerson | undefined;
  href: string;
}

interface ProjectListEmptyProps {
  hasAnyProjects: boolean;
  role: UserRole;
}
