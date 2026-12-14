'use client';

import { PlusIcon } from 'lucide-react';
import { useState } from 'react';

import { ConfirmDialog } from '@components/common/confirm-dialog/confirm-dialog';
import { MultiSelect } from '@components/common/form/multi-select';
import { DetailsCard } from '@components/projects/details-card';
import { Button } from '@ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@ui/field';
import { getFullName } from '@/lib/crew/crew';
import { formatText } from '@/lib/format/format-text';
import { getOrderedMembers } from '@/lib/projects/projects';
import type { ProjectRecord } from '@/lib/api/projects';
import type { ProjectPerson } from '@/lib/api/users';
import content from '../content.json';

export function ProjectMembers({ project, peopleById, canManage, addableMembers, onAdd, onRemove }: ProjectMembersProps) {
  const [pendingRemoval, setPendingRemoval] = useState<ProjectPerson | null>(null);
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false);
  const members = getOrderedMembers(project, peopleById);

  function handleRemoveRequest(member: ProjectPerson) {
    setPendingRemoval(member);
    setIsRemoveDialogOpen(true);
  }

  function handleRemoveConfirm() {
    if (pendingRemoval) {
      onRemove(project, pendingRemoval);
    }

    setIsRemoveDialogOpen(false);
  }

  function handleAdd(selectedMembers: ProjectPerson[]) {
    onAdd(project, selectedMembers);
  }

  return (
    <DetailsCard
      title={content.details.members.title}
      titleId='project-members-title'
      action={canManage ? <AddMemberDialog projectName={project.name} candidates={addableMembers} onAdd={handleAdd} /> : null}
    >
      {members.length > 0 ? (
        <ul className='flex flex-col divide-y'>
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isResponsible={member.id === project.managerId}
              canRemove={canManage}
              onRemove={handleRemoveRequest}
            />
          ))}
        </ul>
      ) : (
        <p className='text-muted-foreground text-sm'>{content.details.members.empty}</p>
      )}

      {pendingRemoval ? (
        <ConfirmDialog
          open={isRemoveDialogOpen}
          onOpenChange={setIsRemoveDialogOpen}
          title={formatText(content.details.members.removeDialog.title, { name: getFullName(pendingRemoval), project: project.name })}
          description={content.details.members.removeDialog.description}
          confirmLabel={content.details.members.removeDialog.confirmButton}
          isDestructive
          onConfirm={handleRemoveConfirm}
        />
      ) : null}
    </DetailsCard>
  );
}

function MemberRow({ member, isResponsible, canRemove, onRemove }: MemberRowProps) {
  function handleRemoveClick() {
    onRemove(member);
  }

  return (
    <li className='grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_8rem_7rem]'>
      <span className='truncate' title={getFullName(member)}>
        {getFullName(member)}
      </span>
      <span className='text-muted-foreground sm:text-foreground col-start-1 row-start-2 text-sm sm:col-start-2 sm:row-start-1 sm:text-base'>
        {content.roles[member.role]}
      </span>
      <div className='col-start-2 row-span-2 row-start-1 flex justify-end sm:col-start-3 sm:row-span-1'>
        {isResponsible ? (
          <span className='text-muted-foreground text-xs'>{content.details.members.responsible}</span>
        ) : canRemove ? (
          <Button
            variant='outline'
            size='sm'
            aria-label={formatText(content.details.members.removeLabel, { name: getFullName(member) })}
            onClick={handleRemoveClick}
          >
            {content.details.members.remove}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function AddMemberDialog({ projectName, candidates, onAdd }: AddMemberDialogProps) {
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const options = candidates.map((member) => {
    const fullName = getFullName(member);

    return {
      value: member.id,
      label: member.position ? `${fullName} · ${member.position}` : fullName,
      selectedLabel: fullName
    };
  });
  const selectedIdSet = new Set(selectedIds);
  const selectedMembers = candidates.filter((member) => selectedIdSet.has(member.id));

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    setSelectedIds([]);
  }

  function handleCancelClick() {
    handleOpenChange(false);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (selectedMembers.length > 0) {
      onAdd(selectedMembers);
      handleOpenChange(false);
    }
  }

  const submitLabel =
    selectedMembers.length > 1 ? formatText(content.addMember.submitMany, { count: selectedMembers.length }) : content.addMember.submit;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant='outline' />}>
        <PlusIcon data-icon='inline-start' />
        {content.details.members.add}
      </DialogTrigger>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{formatText(content.addMember.title, { project: projectName })}</DialogTitle>
          <DialogDescription>{content.addMember.description}</DialogDescription>
        </DialogHeader>

        <form className='grid gap-6' onSubmit={handleSubmit}>
          <Field>
            <FieldLabel htmlFor='addProjectMember'>{content.addMember.personLabel}</FieldLabel>
            <MultiSelect
              id='addProjectMember'
              value={selectedIds}
              options={options}
              placeholder={content.addMember.personPlaceholder}
              placeholderMuted
              disabled={options.length === 0}
              onChange={setSelectedIds}
            />
            <FieldDescription>{options.length === 0 ? content.addMember.nobodyLeft : content.addMember.scope}</FieldDescription>
          </Field>

          <DialogFooter>
            <Button type='button' variant='outline' onClick={handleCancelClick}>
              {content.addMember.cancel}
            </Button>
            <Button type='submit' disabled={selectedMembers.length === 0}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ProjectMembersProps {
  project: ProjectRecord;
  peopleById: Map<string, ProjectPerson>;
  canManage: boolean;
  addableMembers: ProjectPerson[];
  onAdd: (project: ProjectRecord, members: ProjectPerson[]) => void;
  onRemove: (project: ProjectRecord, member: ProjectPerson) => void;
}

interface MemberRowProps {
  member: ProjectPerson;
  isResponsible: boolean;
  canRemove: boolean;
  onRemove: (member: ProjectPerson) => void;
}

interface AddMemberDialogProps {
  projectName: string;
  candidates: ProjectPerson[];
  onAdd: (members: ProjectPerson[]) => void;
}
