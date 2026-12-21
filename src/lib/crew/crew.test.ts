import { describe, expect, it } from 'vitest';

import type { CrewLeaveRequest, CrewMember } from '@/lib/api/crew';
import {
  buildCrewHref,
  canReviewTracker,
  getTrackerReviewRange,
  computeMemberLeaveBalances,
  countPendingLeave,
  DEFAULT_CREW_FILTERS,
  filterMembers,
  getCrewPermissions,
  getFullName,
  getMemberProfileHref,
  getPositions,
  getSafeCrewBackHref,
  getVisibleLeaveRequests,
  getVisibleMembers,
  getVisibleProjectSummary,
  parseCrewFilters,
  parseCrewTab,
  summarizeTeamTime,
  toSafeExternalUrl
} from '@/lib/crew/crew';

function member(overrides: Partial<CrewMember>): CrewMember {
  return {
    id: 'm1',
    firstName: 'Iryna',
    lastName: 'Shevchenko',
    username: 'iryna',
    email: 'iryna@softbee.dev',
    avatarUrl: null,
    role: 'worker',
    position: 'Frontend engineer',
    status: 'active',
    phone: null,
    linkedin: null,
    upwork: null,
    employmentDate: null,
    managerIds: ['boss'],
    projects: [],
    weekMinutesByProject: {},
    monthMinutes: 0,
    ...overrides
  };
}

function leave(overrides: Partial<CrewLeaveRequest>): CrewLeaveRequest {
  return {
    id: 'l1',
    memberId: 'm1',
    leaveType: 'vacation',
    startDate: '2026-11-23',
    endDate: '2026-11-24',
    note: null,
    status: 'pending',
    ...overrides
  };
}

const CREW = [
  member({ id: 'm1' }),
  member({ id: 'm2', firstName: 'Taras', email: 'taras@softbee.dev', position: 'Backend engineer', status: 'blocked' }),
  member({ id: 'm3', managerIds: ['other'], role: 'manager', position: 'Project manager', status: 'pending' })
];

describe('getFullName', () => {
  it('shows the full name without abbreviating it', () => {
    expect(getFullName({ firstName: ' Andrii ', lastName: 'Melnyk', email: 'andrii@softbee.dev' })).toBe('Andrii Melnyk');
  });

  it('falls back to the email when either name is missing', () => {
    expect(getFullName({ firstName: 'Andrii', lastName: ' ', email: 'andrii@softbee.dev' })).toBe('andrii@softbee.dev');
    expect(getFullName({ firstName: '', lastName: 'Melnyk', email: 'andrii@softbee.dev' })).toBe('andrii@softbee.dev');
  });

  it('shows whatever name there is when the email was not sent', () => {
    expect(getFullName({ firstName: 'Andrii', lastName: 'Melnyk', email: null })).toBe('Andrii Melnyk');
    expect(getFullName({ firstName: 'Andrii', lastName: '', email: null })).toBe('Andrii');
  });
});

describe('getVisibleMembers', () => {
  it('shows everyone to an admin', () => {
    expect(getVisibleMembers(CREW, { id: 'x', role: 'admin' })).toHaveLength(3);
  });

  it('shows everyone to a manager', () => {
    expect(getVisibleMembers(CREW, { id: 'boss', role: 'manager' }).map((item) => item.id)).toEqual(['m1', 'm2', 'm3']);
  });

  it('limits staff to themselves', () => {
    expect(getVisibleMembers(CREW, { id: 'm2', role: 'worker' }).map((item) => item.id)).toEqual(['m2']);
  });
});

describe('getCrewPermissions', () => {
  it('lets only admins invite and manage members', () => {
    expect(getCrewPermissions('admin')).toMatchObject({ canInvite: true, canManageMembers: true });
    expect(getCrewPermissions('manager')).toMatchObject({ canInvite: false, canManageMembers: false, canReviewLeave: true });
    expect(getCrewPermissions('worker').canViewCrew).toBe(false);
  });

  it('lets managers and admins review time, never staff', () => {
    expect(getCrewPermissions('admin').canReviewTime).toBe(true);
    expect(getCrewPermissions('manager').canReviewTime).toBe(true);
    expect(getCrewPermissions('worker').canReviewTime).toBe(false);
  });
});

describe('filterMembers', () => {
  it('shows only active members by default', () => {
    expect(filterMembers(CREW, DEFAULT_CREW_FILTERS).map((item) => item.id)).toEqual(['m1']);
  });

  it('shows all statuses when no status is selected', () => {
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: [] }).map((item) => item.id)).toEqual(['m1', 'm2', 'm3']);
  });

  it('matches users with any of the selected statuses', () => {
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: ['active', 'pending'] }).map((item) => item.id)).toEqual(['m1', 'm3']);
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: ['pending', 'blocked'] }).map((item) => item.id)).toEqual(['m2', 'm3']);
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: ['active', 'pending', 'blocked'] }).map((item) => item.id)).toEqual([
      'm1',
      'm2',
      'm3'
    ]);
  });

  it('matches name or email case-insensitively', () => {
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: [], query: ' TARAS ' }).map((item) => item.id)).toEqual(['m2']);
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: [], query: 'iryna@' }).map((item) => item.id)).toEqual(['m1', 'm3']);
  });

  it('combines role, position and status filters', () => {
    expect(filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, roles: ['worker'], statuses: ['blocked'] }).map((item) => item.id)).toEqual([
      'm2'
    ]);
    expect(
      filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, roles: ['worker', 'manager'], statuses: ['active', 'pending'] }).map((item) => item.id)
    ).toEqual(['m1', 'm3']);
    expect(
      filterMembers(CREW, { ...DEFAULT_CREW_FILTERS, statuses: [], positions: ['Project manager', 'Backend engineer'] }).map(
        (item) => item.id
      )
    ).toEqual(['m2', 'm3']);
  });
});

describe('crew filter URL params', () => {
  it('omits default filters from the URL', () => {
    expect(buildCrewHref(DEFAULT_CREW_FILTERS)).toBe('/crew');
    expect(buildCrewHref({ ...DEFAULT_CREW_FILTERS, query: '   ' })).toBe('/crew');
  });

  it('serializes active filters and restores them from query parameters', () => {
    const filters = {
      query: 'iryna',
      roles: ['manager', 'worker'] as Array<'admin' | 'manager' | 'worker'>,
      positions: ['Frontend engineer', 'Backend engineer'],
      statuses: ['active', 'pending'] as Array<'active' | 'pending' | 'blocked'>
    };
    const href = buildCrewHref(filters);

    expect(href).toBe('/crew?q=iryna&role=manager%2Cworker&position=Frontend+engineer&position=Backend+engineer&status=active%2Cpending');
    expect(parseCrewFilters(new URLSearchParams(href.split('?')[1]))).toEqual(filters);
  });

  it('persists all-statuses selection and removes cleared filters from the URL', () => {
    const allStatusesHref = buildCrewHref({ ...DEFAULT_CREW_FILTERS, statuses: [] });

    expect(allStatusesHref).toBe('/crew?status=all');
    expect(parseCrewFilters(new URLSearchParams(allStatusesHref.split('?')[1]))).toEqual({
      ...DEFAULT_CREW_FILTERS,
      statuses: []
    });
  });

  it('falls back to defaults for missing or invalid params', () => {
    expect(parseCrewFilters(new URLSearchParams(''))).toEqual(DEFAULT_CREW_FILTERS);
    expect(parseCrewFilters(new URLSearchParams('role=unknown&status=invalid'))).toEqual(DEFAULT_CREW_FILTERS);
    expect(parseCrewFilters(new URLSearchParams('status=pending,invalid,pending'))).toEqual({
      ...DEFAULT_CREW_FILTERS,
      statuses: ['pending']
    });
  });

  it('persists the leave tab and preserves crew filter back links safely', () => {
    expect(buildCrewHref(DEFAULT_CREW_FILTERS, 'people')).toBe('/crew');
    expect(buildCrewHref(DEFAULT_CREW_FILTERS, 'leave')).toBe('/crew?tab=leave');
    expect(parseCrewTab(new URLSearchParams('tab=leave'))).toBe('leave');
    expect(parseCrewTab(new URLSearchParams('tab=other'))).toBe('people');

    expect(getMemberProfileHref('u3', '/crew')).toBe('/profile/u3');
    expect(getMemberProfileHref('u3', '/crew?role=manager')).toBe('/profile/u3?from=%2Fcrew%3Frole%3Dmanager');
    expect(getSafeCrewBackHref('/crew?role=manager')).toBe('/crew?role=manager');
    expect(getSafeCrewBackHref('https://evil.example/crew?role=manager')).toBe('/crew');
    expect(getSafeCrewBackHref(undefined)).toBe('/crew');
  });
});

describe('getPositions', () => {
  it('returns unique positions sorted alphabetically', () => {
    expect(getPositions([...CREW, member({ id: 'm4' })])).toEqual(['Backend engineer', 'Frontend engineer', 'Project manager']);
  });

  it('skips people without a position', () => {
    expect(getPositions([member({ id: 'm5', position: null })])).toEqual([]);
  });
});

describe('getVisibleProjectSummary', () => {
  it('shows up to two project names with no overflow count when two or fewer exist', () => {
    expect(getVisibleProjectSummary([])).toEqual({ visible: [], hiddenCount: 0 });
    expect(getVisibleProjectSummary(['Atlas'])).toEqual({ visible: ['Atlas'], hiddenCount: 0 });
    expect(getVisibleProjectSummary(['Atlas', 'Helios'])).toEqual({ visible: ['Atlas', 'Helios'], hiddenCount: 0 });
  });

  it('caps visible project names at two and reports the remaining count', () => {
    expect(getVisibleProjectSummary(['Atlas', 'Helios', 'Nova', 'Orion'])).toEqual({
      visible: ['Atlas', 'Helios'],
      hiddenCount: 2
    });
  });
});

describe('summarizeTeamTime', () => {
  it('sums minutes per project and drops empty ones', () => {
    const summary = summarizeTeamTime([
      member({ weekMinutesByProject: { Atlas: 600, Nova: 0 } }),
      member({ id: 'm2', weekMinutesByProject: { Atlas: 360, Helios: 480 } })
    ]);

    expect(summary).toEqual({
      projects: [
        { project: 'Atlas', minutes: 960 },
        { project: 'Helios', minutes: 480 }
      ],
      totalMinutes: 1440
    });
  });

  it('returns zero for an empty team', () => {
    expect(summarizeTeamTime([])).toEqual({ projects: [], totalMinutes: 0 });
  });
});

describe('leave requests', () => {
  it('keeps only requests of visible members, earliest first, and counts pending', () => {
    const requests = getVisibleLeaveRequests(
      [
        leave({ id: 'l1', startDate: '2026-12-01' }),
        leave({ id: 'l2', memberId: 'hidden' }),
        leave({ id: 'l3', startDate: '2026-11-20', status: 'approved' })
      ],
      [member({})]
    );

    expect(requests.map((item) => item.id)).toEqual(['l3', 'l1']);
    expect(countPendingLeave(requests)).toBe(1);
  });
});

describe('getMemberProfileHref', () => {
  it('builds the member profile route', () => {
    expect(getMemberProfileHref('u3')).toBe('/profile/u3');
  });
});

describe('toSafeExternalUrl', () => {
  it('keeps http and https links', () => {
    expect(toSafeExternalUrl(' https://www.linkedin.com/in/iryna ')).toBe('https://www.linkedin.com/in/iryna');
  });

  it('drops empty, malformed and script links', () => {
    expect(toSafeExternalUrl(null)).toBeNull();
    expect(toSafeExternalUrl('linkedin.com/in/iryna')).toBeNull();
    expect(toSafeExternalUrl('javascript:alert(1)')).toBeNull();
  });
});

describe('computeMemberLeaveBalances', () => {
  it('counts approved working days against the allowance', () => {
    const balances = computeMemberLeaveBalances(
      [leave({ status: 'approved' }), leave({ id: 'l2', leaveType: 'sick_leave', startDate: '2026-11-12', endDate: '2026-11-12' })],
      [
        { id: 'a1', year: 2026, leaveType: 'vacation', days: 25 },
        { id: 'a2', year: 2026, leaveType: 'sick_leave', days: 5 }
      ],
      2026
    );

    expect(balances.vacation).toMatchObject({ allowanceDays: 25, usedDays: 2 });
    expect(balances.sick_leave).toMatchObject({ allowanceDays: 5, usedDays: 0, pendingDays: 1 });
  });
});

describe('canReviewTracker', () => {
  const entry = { userId: 'worker-1', isLive: false, liveStatus: null };
  const manager = { id: 'manager-1', role: 'manager' as const };
  const admin = { id: 'admin-1', role: 'admin' as const };

  it('lets a manager review a staff entry', () => {
    expect(canReviewTracker({ tracker: entry, ownerRole: 'worker', viewer: manager })).toBe(true);
  });

  it('lets a manager review another manager entry', () => {
    expect(canReviewTracker({ tracker: { ...entry, userId: 'manager-2' }, ownerRole: 'manager', viewer: manager })).toBe(true);
  });

  it('never lets a manager review their own entry', () => {
    expect(canReviewTracker({ tracker: { ...entry, userId: 'manager-1' }, ownerRole: 'manager', viewer: manager })).toBe(false);
  });

  it('never lets a manager review an admin entry', () => {
    expect(canReviewTracker({ tracker: { ...entry, userId: 'admin-1' }, ownerRole: 'admin', viewer: manager })).toBe(false);
  });

  it('fails closed for a manager when the owner role is unknown', () => {
    expect(canReviewTracker({ tracker: entry, ownerRole: null, viewer: manager })).toBe(false);
  });

  it('lets an admin review any entry, their own included', () => {
    expect(canReviewTracker({ tracker: { ...entry, userId: 'admin-1' }, ownerRole: 'admin', viewer: admin })).toBe(true);
    expect(canReviewTracker({ tracker: entry, ownerRole: null, viewer: admin })).toBe(true);
  });

  it('never lets staff review', () => {
    expect(canReviewTracker({ tracker: entry, ownerRole: 'worker', viewer: { id: 'worker-2', role: 'worker' } })).toBe(false);
  });

  it('blocks a running or paused timer for everyone', () => {
    expect(canReviewTracker({ tracker: { ...entry, isLive: true, liveStatus: 'start' }, ownerRole: 'worker', viewer: admin })).toBe(false);
    expect(canReviewTracker({ tracker: { ...entry, isLive: true, liveStatus: 'pause' }, ownerRole: 'worker', viewer: manager })).toBe(
      false
    );
  });

  it('allows a finished live entry', () => {
    expect(canReviewTracker({ tracker: { ...entry, isLive: true, liveStatus: 'finish' }, ownerRole: 'worker', viewer: manager })).toBe(
      true
    );
  });
});

describe('getTrackerReviewRange', () => {
  it('covers last month and this month', () => {
    expect(getTrackerReviewRange(new Date(2026, 10, 18))).toEqual({ start: '2026-10-01', end: '2026-11-30' });
  });

  it('crosses the year boundary in january', () => {
    expect(getTrackerReviewRange(new Date(2027, 0, 3))).toEqual({ start: '2026-12-01', end: '2027-01-31' });
  });
});

describe('read-only crew viewer', () => {
  it('keeps what an admin sees and drops what an admin can do', () => {
    expect(getCrewPermissions('admin', true)).toEqual({
      canViewCrew: true,
      canInvite: false,
      canManageMembers: false,
      canReviewLeave: false,
      // the time list stays visible; canReviewTracker withholds its actions
      canReviewTime: true
    });
  });

  it('cannot review a time entry, whatever the role', () => {
    const tracker = { userId: 'member', isLive: false, liveStatus: null };

    expect(canReviewTracker({ tracker, ownerRole: 'worker', viewer: { id: 'admin', role: 'admin', isReadOnly: true } })).toBe(false);
  });
});
