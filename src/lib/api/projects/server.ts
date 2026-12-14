import 'server-only';

import { mapProjectRecordRows, PROJECT_RECORD_COLUMNS } from '@/lib/api/projects/mappers';
import type { ProjectRecord } from '@/lib/api/projects/types';
import { createServerClient } from '@/lib/supabase/server';
import type { ApiError } from '@/types/api-error';

export async function getProjectRecordsServer(): Promise<ProjectRecord[]> {
  const supabase = await createServerClient();
  const { data, error, status } = await supabase.from('projects').select(PROJECT_RECORD_COLUMNS);

  if (error) {
    throw {
      message: error.message,
      statusCode: status
    } satisfies ApiError;
  }

  return mapProjectRecordRows(data ?? []);
}
