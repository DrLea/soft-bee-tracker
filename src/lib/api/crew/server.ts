import 'server-only';

import {
  buildCrew,
  CREW_LEAVE_ALLOWANCE_COLUMNS,
  CREW_LEAVE_REQUEST_COLUMNS,
  CREW_PROJECT_COLUMNS,
  CREW_PROJECT_MEMBER_COLUMNS,
  CREW_USER_COLUMNS,
  getCrewTrackerStartDate
} from '@/lib/api/crew/mappers';
import type { Crew } from '@/lib/api/crew/types';
import { mapTrackersRowsToTrackers, TRACKER_COLUMNS } from '@/lib/api/trackers/mappers';
import { createServerClient } from '@/lib/supabase/server';
import type { ApiError } from '@/types/api-error';

export async function getCrewServer(): Promise<Crew> {
  const supabase = await createServerClient();
  const now = new Date();
  const [users, projects, projectMembers, trackers, leaveRequests, allowances] = await Promise.all([
    supabase.from('users').select(CREW_USER_COLUMNS),
    supabase.from('projects').select(CREW_PROJECT_COLUMNS),
    supabase.from('project_members').select(CREW_PROJECT_MEMBER_COLUMNS),
    supabase.from('trackers').select(TRACKER_COLUMNS).gte('date', getCrewTrackerStartDate(now)),
    supabase.from('leave_requests').select(CREW_LEAVE_REQUEST_COLUMNS).order('start_date', { ascending: true }),
    supabase.from('leave_allowances').select(CREW_LEAVE_ALLOWANCE_COLUMNS)
  ]);

  for (const result of [users, projects, projectMembers, trackers, leaveRequests, allowances]) {
    if (result.error) {
      throw {
        message: result.error.message,
        statusCode: result.status
      } satisfies ApiError;
    }
  }

  return buildCrew(
    {
      users: users.data ?? [],
      projects: projects.data ?? [],
      projectMembers: projectMembers.data ?? [],
      trackers: mapTrackersRowsToTrackers(trackers.data ?? []),
      leaveRequests: leaveRequests.data ?? [],
      allowances: allowances.data ?? []
    },
    now
  );
}

// server check for the member profile route: rls returns the row only when the
// signed-in user may see that person, so false means "not found" for this viewer
export async function canViewCrewMember(memberId: string): Promise<boolean> {
  const supabase = await createServerClient();
  const { data, error, status } = await supabase.from('users').select('id').eq('id', memberId).maybeSingle();

  if (error) {
    // an id that isn't a uuid can never match a profile
    if (error.code === '22P02') {
      return false;
    }

    throw {
      message: error.message,
      statusCode: status
    } satisfies ApiError;
  }

  return data !== null;
}
