import 'server-only';

import { mapProjectRecordRows, PROJECT_RECORD_COLUMNS } from '@/lib/api/projects/mappers';
import type { ReportRangeInput, ReportSource, ReportTimeEntry } from '@/lib/api/reports/types';
import { mapProjectPersonRows } from '@/lib/api/users/mappers';
import { createServerClient } from '@/lib/supabase/server';
import type { ApiError } from '@/types/api-error';

// imported via '@/lib/api/reports/server' (not the barrel) so client bundles never pull in next/headers.
// RLS scopes every read to the viewer: projects they see, people they may name, time and leave they may read.
export async function getReportSource({ from, to }: ReportRangeInput): Promise<ReportSource> {
  const supabase = await createServerClient();
  const [entries, leave, projects, people] = await Promise.all([
    fetchReportTimeEntries(supabase, { from, to }),
    // approved leave that overlaps the range; working days inside it are counted in buildReport
    supabase.from('leave_requests').select(REPORT_LEAVE_COLUMNS).eq('status', 'approved').lte('start_date', to).gte('end_date', from),
    supabase.from('projects').select(PROJECT_RECORD_COLUMNS),
    supabase.rpc('get_project_people')
  ]);
  const failed = [leave, projects, people].find((result) => result.error);

  if (failed?.error) {
    throw {
      message: failed.error.message,
      statusCode: failed.status
    } satisfies ApiError;
  }

  return {
    entries,
    absences: (leave.data ?? []).map((row) => ({
      id: row.id,
      memberId: row.user_id,
      leaveType: row.leave_type,
      startDate: row.start_date,
      endDate: row.end_date
    })),
    people: mapProjectPersonRows(people.data ?? []),
    projects: mapProjectRecordRows(projects.data ?? [])
  };
}

// reads trackers in pages so large date ranges are never truncated at PostgREST's 1000-row limit,
// applying the same exclusions as get_report_time (no rejected or running/paused live entries)
async function fetchReportTimeEntries(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  { from, to }: ReportRangeInput
): Promise<ReportTimeEntry[]> {
  const totalsByKey = new Map<string, ReportTimeEntry>();
  let offset = 0;

  while (true) {
    const { data, error, status } = await supabase
      .from('trackers')
      .select(REPORT_TRACKER_COLUMNS)
      .gte('date', from)
      .lte('date', to)
      .neq('status', 'rejected')
      .order('date', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + TRACKER_PAGE_SIZE - 1);

    if (error) {
      throw {
        message: error.message,
        statusCode: status
      } satisfies ApiError;
    }

    const rows = data ?? [];

    for (const row of rows) {
      const isRunningOrPausedLive = row.is_live && (row.live_status === 'start' || row.live_status === 'pause');

      if (isRunningOrPausedLive || row.duration_minutes <= 0) {
        continue;
      }

      const key = `${row.date}:${row.user_id}:${row.project_id}`;
      const existing = totalsByKey.get(key);

      totalsByKey.set(key, {
        memberId: row.user_id,
        projectId: row.project_id,
        date: row.date,
        minutes: (existing?.minutes ?? 0) + row.duration_minutes
      });
    }

    if (rows.length < TRACKER_PAGE_SIZE) {
      break;
    }

    offset += TRACKER_PAGE_SIZE;
  }

  return [...totalsByKey.values()];
}

const REPORT_TRACKER_COLUMNS = 'id, user_id, project_id, date, duration_minutes, is_live, live_status';
const REPORT_LEAVE_COLUMNS = 'id, user_id, leave_type, start_date, end_date';
const TRACKER_PAGE_SIZE = 1000;
