import 'server-only';

import { mapTrackersRowsToTrackers, TRACKER_COLUMNS } from '@/lib/api/trackers/mappers';
import type { Tracker } from '@/lib/api/trackers/types';
import { createServerClient } from '@/lib/supabase/server';
import type { ApiError } from '@/types/api-error';

export async function getTrackersServer(userId: string): Promise<Tracker[]> {
  const supabase = await createServerClient();
  const { data, error, status } = await supabase
    .from('trackers')
    .select(TRACKER_COLUMNS)
    .eq('user_id', userId)
    .order('date', { ascending: false })
    .order('created_at', { ascending: true });

  if (error) {
    throw {
      message: error.message,
      statusCode: status
    } satisfies ApiError;
  }

  return mapTrackersRowsToTrackers(data);
}
