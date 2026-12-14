import 'server-only';

import { mapProjectPersonRows } from '@/lib/api/users/mappers';
import type { ProjectPerson } from '@/lib/api/users/types';
import { createServerClient } from '@/lib/supabase/server';
import type { ApiError } from '@/types/api-error';

export async function getProjectPeopleServer(): Promise<ProjectPerson[]> {
  const supabase = await createServerClient();
  const { data, error, status } = await supabase.rpc('get_project_people');

  if (error) {
    throw {
      message: error.message,
      statusCode: status
    } satisfies ApiError;
  }

  return mapProjectPersonRows(data);
}
