'use client';

import { EllipsisIcon, ShieldIcon, UserCheckIcon, UserXIcon } from 'lucide-react';
import Link from 'next/link';

import { MemberStatusBadge } from '@components/crew/member-status-badge';
import { Avatar, AvatarFallback, AvatarImage } from '@ui/avatar';
import { Button } from '@ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@ui/dropdown-menu';
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@ui/popover';
import { getFullName, getMemberProfileHref, getVisibleProjectSummary } from '@/lib/crew/crew';
import { formatText } from '@/lib/format/format-text';
import { cn, getUserAvatarFallback } from '@/lib/utils';
import type { CrewMember } from '@/lib/api/crew';
import content from '../content.json';

export function CrewMemberCard({ member, managerNames, backHref, canManage, hasActionsColumn = canManage, onAction }: CrewMemberCardProps) {
  const name = getFullName(member);
  const profileHref = getMemberProfileHref(member.id, backHref);

  return (
    <li
      className={cn(
        'bg-card hover:border-foreground/20 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-2xl border p-4 transition-colors sm:px-5',
        hasActionsColumn
          ? 'lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_auto_2.25rem] lg:items-center lg:gap-x-4'
          : 'lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_auto] lg:items-center lg:gap-x-4'
      )}
    >
      <Link
        href={profileHref}
        className='focus-visible:ring-ring/50 group/member col-start-1 row-start-1 -m-1 flex min-w-0 items-center gap-3 rounded-xl p-1 outline-none focus-visible:ring-3'
      >
        <Avatar className='size-10 shrink-0'>
          {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt='' /> : null}
          <AvatarFallback>{getUserAvatarFallback(member)}</AvatarFallback>
        </Avatar>
        <span className='flex min-w-0 flex-col gap-0.5'>
          <span className='font-semibold break-words underline-offset-4 group-hover/member:underline lg:truncate'>{name}</span>
          <span className='text-muted-foreground text-sm break-words lg:truncate'>
            {content.roles[member.role]} · {member.position ?? content.people.noPosition}
          </span>
        </span>
      </Link>

      <div className='col-span-2 row-start-2 flex min-w-0 flex-col gap-0.5 overflow-hidden border-t pt-3 text-sm lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:border-t-0 lg:pt-0'>
        <ActiveProjectsLine projects={member.projects} />
        <span
          className='text-muted-foreground truncate text-xs'
          title={managerNames.length > 0 ? managerNames.join(', ') : content.people.noManager}
        >
          {content.people.managerLabel}: {managerNames.length > 0 ? managerNames.join(', ') : content.people.noManager}
        </span>
      </div>

      <div className='col-span-2 row-start-3 flex shrink-0 items-center justify-between gap-2 lg:col-span-1 lg:col-start-3 lg:row-start-1'>
        <span className='flex lg:w-18 lg:justify-end'>
          <MemberStatusBadge status={member.status} />
        </span>
        <Button
          variant='outline'
          aria-label={formatText(content.people.openLabel, { name })}
          render={<Link href={profileHref} />}
          nativeButton={false}
        >
          {content.people.open}
        </Button>
      </div>

      {canManage ? (
        <div className='col-start-2 row-start-1 -mt-1 -mr-2 lg:col-start-4 lg:m-0'>
          <MemberActionsMenu member={member} name={name} onAction={onAction} />
        </div>
      ) : null}
    </li>
  );
}

function ActiveProjectsLine({ projects }: ActiveProjectsLineProps) {
  if (projects.length === 0) {
    return <span className='text-muted-foreground truncate'>{content.people.noProjects}</span>;
  }

  const { visible, hiddenCount } = getVisibleProjectSummary(projects);
  const visibleText = visible.join(', ');

  return (
    <div className='flex min-w-0 items-center gap-1.5'>
      <span className='min-w-0 truncate' title={visibleText}>
        {visibleText}
      </span>
      {hiddenCount > 0 ? (
        <Popover>
          <PopoverTrigger
            render={
              <button
                type='button'
                aria-label={formatText(content.people.moreProjectsLabel, { count: hiddenCount, total: projects.length })}
                className='bg-muted/70 text-foreground hover:bg-muted focus-visible:ring-ring/50 shrink-0 cursor-pointer rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-3'
              />
            }
          >
            {formatText(content.people.moreProjects, { count: hiddenCount })}
          </PopoverTrigger>
          <PopoverContent align='start' className='w-64 p-3'>
            <PopoverHeader>
              <PopoverTitle>{formatText(content.people.allProjectsTitle, { count: projects.length })}</PopoverTitle>
            </PopoverHeader>
            <ul className='flex max-h-56 flex-col gap-1 overflow-y-auto text-sm'>
              {projects.map((projectName) => (
                <li key={projectName} className='break-words'>
                  {projectName}
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

function MemberActionsMenu({ member, name, onAction }: MemberActionsMenuProps) {
  function handleChangeRoleClick() {
    onAction('role', member);
  }

  function handleAccessClick() {
    onAction(member.status === 'blocked' ? 'reactivate' : 'block', member);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant='ghost' size='icon' aria-label={formatText(content.actions.menuLabel, { name })} />}>
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='min-w-44'>
        <DropdownMenuItem onClick={handleChangeRoleClick}>
          <ShieldIcon />
          {content.actions.changeRole}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {member.status === 'blocked' ? (
          <DropdownMenuItem onClick={handleAccessClick}>
            <UserCheckIcon />
            {content.actions.reactivate}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant='destructive' onClick={handleAccessClick}>
            <UserXIcon />
            {content.actions.block}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type MemberActionType = 'role' | 'block' | 'reactivate';

export type MemberActionHandler = (type: MemberActionType, member: CrewMember) => void;

interface CrewMemberCardProps {
  member: CrewMember;
  managerNames: string[];
  backHref?: string;
  canManage: boolean;
  hasActionsColumn?: boolean;
  onAction: MemberActionHandler;
}

interface ActiveProjectsLineProps {
  projects: string[];
}

interface MemberActionsMenuProps {
  member: CrewMember;
  name: string;
  onAction: MemberActionHandler;
}
