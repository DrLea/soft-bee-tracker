import type { SupabaseClient } from '@supabase/supabase-js';

import type { TrackerProject } from '../../shared/tracker';

interface ProjectRow {
  id: string;
  name: string;
  status: 'active' | 'archived';
}

export async function getTrackerProjects(supabase: SupabaseClient): Promise<TrackerProject[]> {
  const { data, error } = await supabase.from('projects').select('id, name, status').order('name', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as ProjectRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status
  }));
}
