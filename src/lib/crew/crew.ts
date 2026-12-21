import { subMonths } from 'date-fns';

import { ROUTES } from '@/constants';
import type { UserRole } from '@/lib/api/auth';
import { computeLeaveBalances, type LeaveBalance } from '@/lib/leave/leave-days';
import type { CrewLeaveRequest, CrewMember, CrewStatus, CrewViewer } from '@/lib/api/crew';
import type { LeaveAllowance, LeaveType } from '@/lib/api/leave';
import type { Tracker } from '@/lib/api/trackers';
import { isLiveTrackerActive } from '@/lib/tracker/live-tracker';
import { getPeriodRange, type DateKeyRange } from '@/lib/tracker/tracker-summary';

export function getCrewPermissions(role: UserRole, isReadOnly = false): CrewPermissions {
  const permissions = CREW_PERMISSIONS[role];

  // a bot sees what its owner sees but can act on nothing. canReviewTime stays: it shows
  // the time list, and canReviewTracker withholds the actions in it
  return isReadOnly ? { ...permissions, canInvite: false, canManageMembers: false, canReviewLeave: false } : permissions;
}

// managers and admins see everyone, the same scope rls gives them on profiles,
// time entries and leave; staff never reach the crew page
export function getVisibleMembers(members: CrewMember[], viewer: CrewViewer): CrewMember[] {
  if (viewer.role === 'admin' || viewer.role === 'manager') {
    return members;
  }

  return members.filter((member) => member.id === viewer.id);
}

export function filterMembers(members: CrewMember[], filters: CrewFilters): CrewMember[] {
  const query = filters.query.trim().toLowerCase();

  return members.filter((member) => {
    const matchesQuery = !query || `${member.firstName} ${member.lastName} ${member.email}`.toLowerCase().includes(query);
    const matchesRole = filters.roles.length === 0 || filters.roles.includes(member.role);
    const matchesPosition = filters.positions.length === 0 || (member.position !== null && filters.positions.includes(member.position));
    const matchesStatus = filters.statuses.length === 0 || filters.statuses.includes(member.status);

    return matchesQuery && matchesRole && matchesPosition && matchesStatus;
  });
}

export function parseCrewFilters(searchParams: Pick<URLSearchParams, 'get' | 'getAll'>): CrewFilters {
  const rawRole = searchParams.get(CREW_ROLE_PARAM);
  const rawPositions = searchParams.getAll(CREW_POSITION_PARAM).filter(Boolean);

  return {
    query: searchParams.get(CREW_QUERY_PARAM) ?? '',
    roles: rawRole ? [...new Set(rawRole.split(',').filter(isUserRole))] : [],
    positions: [...new Set(rawPositions)],
    statuses: parseCrewStatuses(searchParams.get(CREW_STATUS_PARAM))
  };
}

export function parseCrewTab(searchParams: Pick<URLSearchParams, 'get'>): CrewTab {
  return searchParams.get(CREW_TAB_PARAM) === 'leave' ? 'leave' : 'people';
}

export function buildCrewHref(filters: CrewFilters, tab: CrewTab = 'people'): string {
  const params = new URLSearchParams();

  if (tab === 'leave') {
    params.set(CREW_TAB_PARAM, tab);
  }

  if (filters.query.trim()) {
    params.set(CREW_QUERY_PARAM, filters.query);
  }

  if (filters.roles.length > 0) {
    params.set(CREW_ROLE_PARAM, filters.roles.join(','));
  }

  for (const position of filters.positions) {
    if (position) {
      params.append(CREW_POSITION_PARAM, position);
    }
  }

  if (filters.statuses.length === 0) {
    params.set(CREW_STATUS_PARAM, ALL_FILTER);
  } else if (!isDefaultCrewStatuses(filters.statuses)) {
    params.set(CREW_STATUS_PARAM, filters.statuses.join(','));
  }

  const search = params.toString();

  return search ? `${ROUTES.CREW}?${search}` : ROUTES.CREW;
}

function parseCrewStatuses(raw: string | null): CrewStatus[] {
  if (raw === null) {
    return DEFAULT_CREW_FILTERS.statuses;
  }

  if (raw === ALL_FILTER) {
    return [];
  }

  const statuses = [...new Set(raw.split(',').filter(isCrewStatus))];

  return statuses.length > 0 ? statuses : DEFAULT_CREW_FILTERS.statuses;
}

function isDefaultCrewStatuses(statuses: CrewStatus[]): boolean {
  return (
    statuses.length === DEFAULT_CREW_FILTERS.statuses.length &&
    statuses.every((value, index) => value === DEFAULT_CREW_FILTERS.statuses[index])
  );
}

function isUserRole(value: string | null): value is UserRole {
  return value === 'admin' || value === 'manager' || value === 'worker';
}

function isCrewStatus(value: string): value is CrewStatus {
  return value === 'active' || value === 'pending' || value === 'blocked';
}

export function getPositions(members: CrewMember[]): string[] {
  return [...new Set(members.flatMap((member) => (member.position ? [member.position] : [])))].sort((a, b) => a.localeCompare(b));
}

export function summarizeTeamTime(members: CrewMember[]): TeamTimeSummary {
  const minutesByProject = new Map<string, number>();

  for (const member of members) {
    for (const [project, minutes] of Object.entries(member.weekMinutesByProject)) {
      minutesByProject.set(project, (minutesByProject.get(project) ?? 0) + minutes);
    }
  }

  const projects = [...minutesByProject.entries()]
    .filter(([, minutes]) => minutes > 0)
    .map(([project, minutes]) => ({ project, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.project.localeCompare(b.project));

  return { projects, totalMinutes: projects.reduce((sum, item) => sum + item.minutes, 0) };
}

export function getVisibleLeaveRequests(requests: CrewLeaveRequest[], visibleMembers: CrewMember[]): CrewLeaveRequest[] {
  const memberIds = new Set(visibleMembers.map((member) => member.id));

  return requests.filter((request) => memberIds.has(request.memberId)).sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function countPendingLeave(requests: CrewLeaveRequest[]): number {
  return requests.filter((request) => request.status === 'pending').length;
}

// names are never abbreviated; without both of them the email identifies the person
export function getFullName(member: DisplayNameSource): string {
  const firstName = member.firstName.trim();
  const lastName = member.lastName.trim();

  return firstName && lastName ? `${firstName} ${lastName}` : (member.email ?? `${firstName} ${lastName}`.trim());
}

// managers of the person's active projects, by name, for the "Manager" line
export function getManagerNames(member: Pick<CrewMember, 'managerIds'>, membersById: Map<string, CrewMember>): string[] {
  return member.managerIds.flatMap((id) => {
    const manager = membersById.get(id);

    return manager ? [getFullName(manager)] : [];
  });
}

export function getVisibleProjectSummary(projects: string[], maxVisible = MAX_VISIBLE_MEMBER_PROJECTS): VisibleProjectSummary {
  const visible = projects.slice(0, maxVisible);
  const hiddenCount = Math.max(0, projects.length - visible.length);

  return { visible, hiddenCount };
}

// managers can't decide on their own leave (the database refuses it); admins can
export function canReviewLeaveRequest(request: Pick<CrewLeaveRequest, 'memberId' | 'status'>, viewer: CrewViewer): boolean {
  return request.status === 'pending' && (viewer.role === 'admin' || (viewer.role === 'manager' && request.memberId !== viewer.id));
}

// mirrors private.guard_tracker_review so the ui only offers what the database accepts.
// which projects a manager may review is left to rls: they only receive those entries.
// an unknown owner role fails closed for managers, like the trigger does
export function canReviewTracker({ tracker, ownerRole, viewer }: CanReviewTrackerInput): boolean {
  if (viewer.isReadOnly || isLiveTrackerActive(tracker)) {
    return false;
  }

  if (viewer.role === 'admin') {
    return true;
  }

  return viewer.role === 'manager' && tracker.userId !== viewer.id && ownerRole !== null && ownerRole !== 'admin';
}

// last month and this month: last month stays open to staff until the 5th, so both can still
// hold entries waiting for review. managers may review older months too, but rarely need to
export function getTrackerReviewRange(now: Date): DateKeyRange {
  return { start: getPeriodRange(subMonths(now, 1), 'month').start, end: getPeriodRange(now, 'month').end };
}

export function getMemberProfileHref(memberId: string, backHref?: string): string {
  const base = `${ROUTES.PROFILE}/${encodeURIComponent(memberId)}`;

  if (!backHref || backHref === ROUTES.CREW) {
    return base;
  }

  const params = new URLSearchParams({ [CREW_FROM_PARAM]: backHref });

  return `${base}?${params.toString()}`;
}

export function getSafeCrewBackHref(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;

  if (!value || !value.startsWith(`${ROUTES.CREW}?`)) {
    return ROUTES.CREW;
  }

  return value;
}

// Profile links come from user input, so only plain web URLs are rendered as links
export function toSafeExternalUrl(value: string | null): string | null {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value.trim());

    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function computeMemberLeaveBalances(
  requests: CrewLeaveRequest[],
  allowances: LeaveAllowance[],
  year: number
): Record<LeaveType, LeaveBalance> {
  return computeLeaveBalances(allowances, requests, year);
}

const CREW_QUERY_PARAM = 'q';
const CREW_ROLE_PARAM = 'role';
const CREW_POSITION_PARAM = 'position';
const CREW_STATUS_PARAM = 'status';
const CREW_TAB_PARAM = 'tab';
const CREW_FROM_PARAM = 'from';

export type CrewTab = 'people' | 'leave';

export const MAX_VISIBLE_MEMBER_PROJECTS = 2;

export const ALL_FILTER = 'all';

export const DEFAULT_CREW_FILTERS: CrewFilters = { query: '', roles: [], positions: [], statuses: ['active'] };

const CREW_PERMISSIONS: Record<UserRole, CrewPermissions> = {
  admin: { canViewCrew: true, canInvite: true, canManageMembers: true, canReviewLeave: true, canReviewTime: true },
  manager: { canViewCrew: true, canInvite: false, canManageMembers: false, canReviewLeave: true, canReviewTime: true },
  worker: { canViewCrew: false, canInvite: false, canManageMembers: false, canReviewLeave: false, canReviewTime: false }
};

export interface CanReviewTrackerInput {
  tracker: Pick<Tracker, 'userId' | 'isLive' | 'liveStatus'>;
  ownerRole: UserRole | null;
  viewer: CrewViewer;
}

export interface CrewPermissions {
  canViewCrew: boolean;
  canInvite: boolean;
  canManageMembers: boolean;
  canReviewLeave: boolean;
  canReviewTime: boolean;
}

export interface CrewFilters {
  query: string;
  roles: UserRole[];
  positions: string[];
  statuses: CrewStatus[];
}

export interface TeamTimeSummary {
  projects: Array<{ project: string; minutes: number }>;
  totalMinutes: number;
}

export interface VisibleProjectSummary {
  visible: string[];
  hiddenCount: number;
}

interface DisplayNameSource {
  firstName: string;
  lastName: string;
  // null when the caller isn't sent the email (get_project_people sends it whenever a name is missing)
  email: string | null;
}
