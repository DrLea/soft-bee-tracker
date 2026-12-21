import type { SupabaseClient } from '@supabase/supabase-js';

import { extensionMessages } from '../../shared/messages';
import {
  mapTrackerRowToTracker,
  TRACKER_COLUMNS,
  type CreateTrackerInput,
  type StartLiveTrackerInput,
  type Tracker,
  type TrackerRow
} from '../../shared/tracker';

export class TrackerStateError extends Error {
  readonly tracker: Tracker | null;

  constructor(message: string, tracker: Tracker | null) {
    super(message);
    this.name = 'TrackerStateError';
    this.tracker = tracker;
  }
}

const LIVE_HINT_MESSAGES: Record<string, string> = {
  'tracker_live.already_active': extensionMessages.stopRunningFirst,
  'tracker_live.not_active': extensionMessages.trackerNotActive,
  'tracker_live.not_running': extensionMessages.cannotPause,
  'tracker_live.not_paused': extensionMessages.cannotResume,
  'tracker_live.description_too_long': extensionMessages.descriptionTooLong,
  'tracker_live.invalid_duration': extensionMessages.invalidDuration,
  'tracker_live.duration_exceeds_elapsed': extensionMessages.durationExceedsElapsed,
  'tracker_live.auth_required': extensionMessages.signedInRequired,
  'tracker_live.direct_write': extensionMessages.directWrite
};

export async function getActiveLiveTracker(supabase: SupabaseClient): Promise<Tracker | null> {
  const userId = await getSignedInUserId(supabase);

  if (!userId) {
    return null;
  }

  const { data, error } = await supabase
    .from('trackers')
    .select(TRACKER_COLUMNS)
    .eq('user_id', userId)
    .eq('is_live', true)
    .in('live_status', ['start', 'pause'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? mapTrackerRowToTracker(data as TrackerRow) : null;
}

export async function startLiveTracker(supabase: SupabaseClient, input: StartLiveTrackerInput): Promise<Tracker> {
  if (!input.projectId.trim()) {
    throw new Error(extensionMessages.projectRequired);
  }

  if ((input.description?.length ?? 0) > 500) {
    throw new Error(extensionMessages.descriptionTooLong);
  }

  return callLiveTrackerRpc(supabase, 'start_live_tracker', {
    target_project_id: input.projectId,
    target_description: input.description
  });
}

export function pauseLiveTracker(supabase: SupabaseClient, trackerId: string): Promise<Tracker> {
  return callLiveTrackerRpc(supabase, 'pause_live_tracker', { target_tracker_id: trackerId });
}

export function resumeLiveTracker(supabase: SupabaseClient, trackerId: string): Promise<Tracker> {
  return callLiveTrackerRpc(supabase, 'resume_live_tracker', { target_tracker_id: trackerId });
}

export async function finishLiveTracker(supabase: SupabaseClient, trackerId: string, entry: CreateTrackerInput): Promise<Tracker> {
  validateFinishEntry(entry);

  return callLiveTrackerRpc(supabase, 'finish_live_tracker', {
    target_tracker_id: trackerId,
    target_project_id: entry.projectId,
    target_date: entry.date,
    target_description: entry.description,
    target_duration_minutes: entry.durationMinutes
  });
}

export function discardLiveTracker(supabase: SupabaseClient, trackerId: string): Promise<Tracker> {
  return callLiveTrackerRpc(supabase, 'discard_live_tracker', { target_tracker_id: trackerId });
}

export function trackerFingerprint(tracker: Tracker | null): string {
  if (!tracker) {
    return 'null';
  }

  return [
    tracker.id,
    tracker.liveStatus ?? '',
    tracker.startLiveDate ?? '',
    String(tracker.liveDurationMinutes),
    String(tracker.durationMinutes),
    tracker.updatedAt,
    tracker.projectId,
    tracker.description ?? ''
  ].join('|');
}

async function callLiveTrackerRpc(
  supabase: SupabaseClient,
  fn: string,
  args: Record<string, string | number | null>
): Promise<Tracker> {
  const { data, error } = await supabase.rpc(fn, args);

  if (error) {
    const active = await getActiveLiveTracker(supabase).catch(() => null);
    const hint = typeof error.hint === 'string' ? error.hint : null;
    const message = (hint ? LIVE_HINT_MESSAGES[hint] : undefined) ?? error.message;
    throw new TrackerStateError(message, active);
  }

  if (!data) {
    const active = await getActiveLiveTracker(supabase).catch(() => null);
    throw new TrackerStateError(extensionMessages.trackerNotActive, active);
  }

  return mapTrackerRowToTracker(data as TrackerRow);
}

async function getSignedInUserId(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw new Error(error.message);
  }

  return data.session?.user.id ?? null;
}

function validateFinishEntry(entry: CreateTrackerInput): void {
  if (!entry.projectId.trim()) {
    throw new Error(extensionMessages.projectRequired);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
    throw new Error(extensionMessages.invalidDate);
  }

  if (!Number.isInteger(entry.durationMinutes) || entry.durationMinutes <= 0 || entry.durationMinutes > 24 * 60) {
    throw new Error(extensionMessages.invalidDuration);
  }

  if ((entry.description?.length ?? 0) > 500) {
    throw new Error(extensionMessages.descriptionTooLong);
  }
}
