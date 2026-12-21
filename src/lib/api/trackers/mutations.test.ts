import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import content from './content.json';
import {
  approveTracker,
  createTracker,
  deleteTracker,
  discardLiveTracker,
  finishLiveTracker,
  pauseLiveTracker,
  rejectTracker,
  restartLiveTracker,
  resumeLiveTracker,
  startLiveTracker,
  undoTrackerReview,
  updateTracker
} from './mutations';
import type { Tracker, TrackerStatus } from './types';

const createBrowserClient = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase/client', () => ({ createBrowserClient }));

const trackerRow = {
  id: 'tracker-1',
  created_at: '2026-11-05T11:00:00.000Z',
  updated_at: '2026-11-05T11:00:00.000Z',
  date: '2026-11-05',
  description: 'Work',
  duration_minutes: 0,
  is_live: true,
  live_duration_minutes: 0,
  live_status: 'start' as const,
  status: 'new' as TrackerStatus,
  start_live_date: '2026-11-05T11:00:00.000Z',
  project_id: 'project-1',
  user_id: 'user-1',
  invoice_id: null,
  transaction_id: null,
  reviewed_by: null,
  reviewed_at: null,
  review_note: null
};

const runningTracker: Tracker = {
  id: 'tracker-1',
  createdAt: '2026-11-05T11:00:00.000Z',
  updatedAt: '2026-11-05T11:00:00.000Z',
  date: '2026-11-05',
  description: 'Work',
  durationMinutes: 0,
  isLive: true,
  liveDurationMinutes: 10,
  liveStatus: 'start',
  status: 'new',
  startLiveDate: '2026-11-05T11:58:30.000Z',
  projectId: 'project-1',
  userId: 'user-1',
  invoiceId: null,
  transactionId: null,
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null
};

interface QueryResult {
  data: typeof trackerRow | null;
  error: { message: string; code?: string; hint?: string } | null;
  status: number;
}

function mockTrackersTable(result: QueryResult = { data: trackerRow, error: null, status: 200 }) {
  const builder = {
    insert: vi.fn(() => builder),
    update: vi.fn(() => builder),
    delete: vi.fn(() => builder),
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    single: vi.fn(() => Promise.resolve(result)),
    then: (resolve: (value: QueryResult) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
  };
  const from = vi.fn(() => builder);
  const rpc = vi.fn(() => Promise.resolve(result));
  createBrowserClient.mockReturnValue({ from, rpc });

  return { builder, from, rpc };
}

function mockLiveRpc(result: QueryResult = { data: trackerRow, error: null, status: 200 }) {
  const rpc = vi.fn(() => Promise.resolve(result));
  createBrowserClient.mockReturnValue({ from: vi.fn(), rpc });
  return { rpc };
}

describe('live tracker mutations', () => {
  beforeEach(() => {
    createBrowserClient.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts a live tracker through the locked rpc', async () => {
    const { rpc } = mockLiveRpc();

    const tracker = await startLiveTracker({ projectId: 'project-1', description: 'Work' });

    expect(rpc).toHaveBeenCalledWith('start_live_tracker', {
      target_project_id: 'project-1',
      target_description: 'Work'
    });
    expect(tracker.id).toBe('tracker-1');
  });

  it('pauses through the locked rpc', async () => {
    const { rpc } = mockLiveRpc();

    await pauseLiveTracker(runningTracker);

    expect(rpc).toHaveBeenCalledWith('pause_live_tracker', { target_tracker_id: 'tracker-1' });
  });

  it('resumes through the locked rpc', async () => {
    const { rpc } = mockLiveRpc();

    await resumeLiveTracker({ ...runningTracker, liveStatus: 'pause', startLiveDate: null });

    expect(rpc).toHaveBeenCalledWith('resume_live_tracker', { target_tracker_id: 'tracker-1' });
  });

  it('maps a billed duration longer than the elapsed timer', async () => {
    mockLiveRpc({
      data: null,
      error: {
        message: 'duration cannot be longer than the elapsed timer',
        code: '23514',
        hint: 'tracker_live.duration_exceeds_elapsed'
      },
      status: 400
    });

    await expect(
      finishLiveTracker({
        tracker: runningTracker,
        entry: { projectId: 'project-1', date: '2026-11-05', description: null, durationMinutes: 1440 }
      })
    ).rejects.toEqual({
      message: content.liveErrors.durationExceedsElapsed,
      statusCode: 400
    });
  });

  it('finishes with the entry the user confirmed', async () => {
    const { rpc } = mockLiveRpc();

    await finishLiveTracker({
      tracker: runningTracker,
      entry: { projectId: 'project-2', date: '2026-11-04', description: null, durationMinutes: 45 }
    });

    expect(rpc).toHaveBeenCalledWith('finish_live_tracker', {
      target_tracker_id: 'tracker-1',
      target_project_id: 'project-2',
      target_date: '2026-11-04',
      target_description: '',
      target_duration_minutes: 45
    });
  });

  it('discards through the locked rpc', async () => {
    const { rpc } = mockLiveRpc();

    const result = await discardLiveTracker(runningTracker);

    expect(rpc).toHaveBeenCalledWith('discard_live_tracker', { target_tracker_id: 'tracker-1' });
    expect(result.id).toBe('tracker-1');
  });

  it('continues a saved entry through the locked rpc', async () => {
    const { rpc } = mockLiveRpc();

    await restartLiveTracker({ ...runningTracker, isLive: false, liveStatus: null, durationMinutes: 40, startLiveDate: null });

    expect(rpc).toHaveBeenCalledWith('restart_live_tracker', { target_tracker_id: 'tracker-1' });
  });

  it('maps a not-finished restart hint', async () => {
    mockLiveRpc({
      data: null,
      error: { message: 'only a finished entry can be continued', code: '23514', hint: 'tracker_live.not_finished' },
      status: 400
    });

    await expect(restartLiveTracker(runningTracker)).rejects.toEqual({
      message: content.liveErrors.notFinished,
      statusCode: 400
    });
  });

  it('maps already-active rpc hints', async () => {
    mockLiveRpc({
      data: null,
      error: { message: 'stop the running timer first', code: '23505', hint: 'tracker_live.already_active' },
      status: 409
    });

    await expect(startLiveTracker({ projectId: 'project-1', description: null })).rejects.toEqual({
      message: content.liveErrors.alreadyActive,
      statusCode: 409
    });
  });

  it('normalizes a failed pause to an ApiError with the response status', async () => {
    mockLiveRpc({ data: null, error: { message: 'Permission denied' }, status: 403 });

    await expect(pauseLiveTracker(runningTracker)).rejects.toEqual({ message: 'Permission denied', statusCode: 403 });
  });

  it('normalizes a failed discard to an ApiError with the response status', async () => {
    mockLiveRpc({ data: null, error: { message: 'Permission denied' }, status: 403 });

    await expect(discardLiveTracker(runningTracker)).rejects.toEqual({ message: 'Permission denied', statusCode: 403 });
  });
});

describe('tracker review mutations', () => {
  beforeEach(() => {
    createBrowserClient.mockReset();
  });

  it('approves only while the entry is still unreviewed', async () => {
    const { builder, from } = mockTrackersTable({ data: { ...trackerRow, status: 'approved' }, error: null, status: 200 });

    const tracker = await approveTracker('tracker-1');

    expect(from).toHaveBeenCalledWith('trackers');
    expect(builder.update).toHaveBeenCalledWith({ status: 'approved' });
    expect(builder.eq).toHaveBeenCalledWith('id', 'tracker-1');
    expect(builder.in).toHaveBeenCalledWith('status', ['new']);
    expect(tracker.status).toBe('approved');
  });

  it('rejects only while the entry is still unreviewed', async () => {
    const { builder } = mockTrackersTable();

    await rejectTracker({ trackerId: 'tracker-1', note: '  Wrong project  ' });

    expect(builder.update).toHaveBeenCalledWith({ status: 'rejected', review_note: 'Wrong project' });
    expect(builder.in).toHaveBeenCalledWith('status', ['new']);
  });

  it('undoes a review only while the entry is still reviewed', async () => {
    const { builder } = mockTrackersTable();

    await undoTrackerReview({ trackerId: 'tracker-1', note: '  Approved the wrong day ' });

    expect(builder.update).toHaveBeenCalledWith({ status: 'new', review_note: 'Approved the wrong day' });
    expect(builder.in).toHaveBeenCalledWith('status', ['approved', 'rejected']);
  });

  it.each([
    ['tracker_review.not_reviewer', 403, "You can't review this entry. It may be on a project you don't manage."],
    ['tracker_review.own_entry', 403, "You can't review your own time entries."],
    ['tracker_review.admin_entry', 403, 'Only an admin can review this entry.'],
    ['tracker_review.reason_required', 400, 'Add a reason to reject this entry.'],
    ['tracker_review.undo_reason_required', 400, 'Add a reason to undo this review.'],
    ['tracker_review.reason_too_long', 400, 'The reason can be at most 500 characters.'],
    ['tracker_review.timer_running', 400, "This timer is still running and can't be reviewed yet."],
    ['tracker_review.invalid_transition', 400, 'This entry was already reviewed. Refresh to see the latest decision.'],
    [
      'tracker_review.reviewed_locked',
      400,
      'This entry was already reviewed. Ask a manager to undo the review before changing or deleting it.'
    ],
    ['invoice.entry_locked', 400, content.reviewErrors.invoicedLocked]
  ])('maps the %s key to its message', async (hint, status, message) => {
    // the message text is deliberately unrelated: only the hint key may drive the mapping
    mockTrackersTable({
      data: null,
      error: { code: status === 403 ? '42501' : '23514', message: 'reworded in the database', hint },
      status
    });

    await expect(approveTracker('tracker-1')).rejects.toEqual({ message, statusCode: status });
  });

  it('reports a concurrent status change when no row matches the expected status', async () => {
    mockTrackersTable({
      data: null,
      error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
      status: 406
    });

    await expect(approveTracker('tracker-1')).rejects.toEqual({
      message: "Your action wasn't completed. Refresh to see the reason.",
      statusCode: 406,
      code: 'tracker_review.status_changed'
    });
  });

  it('does not leak raw database messages for unknown errors', async () => {
    mockTrackersTable({ data: null, error: { code: 'XX000', message: 'internal detail' }, status: 500 });

    await expect(approveTracker('tracker-1')).rejects.toEqual({ message: "Couldn't update the review. Try again.", statusCode: 500 });
  });
});

describe('tracker write errors', () => {
  const entry = { projectId: 'project-1', date: '2026-11-05', description: null, durationMinutes: 30 };
  const lockedError = { code: '23514', message: 'Undo the review before changing this entry.', hint: 'tracker_review.reviewed_locked' };
  const lockedMessage = 'This entry was already reviewed. Ask a manager to undo the review before changing or deleting it.';

  beforeEach(() => {
    createBrowserClient.mockReset();
  });

  it('explains a locked entry when editing it', async () => {
    mockTrackersTable({ data: null, error: lockedError, status: 400 });

    await expect(updateTracker({ trackerId: 'tracker-1', entry })).rejects.toEqual({ message: lockedMessage, statusCode: 400 });
  });

  it('explains an invoiced entry when editing it', async () => {
    mockTrackersTable({
      data: null,
      error: { code: '23514', message: 'an invoiced time entry cannot be changed', hint: 'invoice.entry_locked' },
      status: 400
    });

    await expect(updateTracker({ trackerId: 'tracker-1', entry })).rejects.toEqual({
      message: content.reviewErrors.invoicedLocked,
      statusCode: 400
    });
  });

  it('explains a locked entry when deleting it', async () => {
    mockTrackersTable({ data: null, error: lockedError, status: 400 });

    await expect(deleteTracker({ ...runningTracker, status: 'approved' })).rejects.toEqual({ message: lockedMessage, statusCode: 400 });
  });

  it('explains an invoiced entry when deleting it', async () => {
    mockTrackersTable({
      data: null,
      error: { code: '23514', message: 'an invoiced time entry cannot be changed', hint: 'invoice.entry_locked' },
      status: 400
    });

    await expect(deleteTracker({ ...runningTracker, status: 'approved' })).rejects.toEqual({
      message: content.reviewErrors.invoicedLocked,
      statusCode: 400
    });
  });

  it('cancels delete when the status no longer matches what the ui showed', async () => {
    const { builder } = mockTrackersTable({ data: null, error: null, status: 200 });

    await expect(deleteTracker(runningTracker)).rejects.toEqual({
      message: "Your action wasn't completed. Refresh to see the reason.",
      statusCode: 200,
      code: 'tracker_review.status_changed'
    });

    expect(builder.eq).toHaveBeenCalledWith('id', runningTracker.id);
    expect(builder.eq).toHaveBeenCalledWith('status', 'new');
    expect(builder.select).toHaveBeenCalledWith('id');
  });

  it('explains a direct live-column write', async () => {
    mockTrackersTable({
      data: null,
      error: {
        code: '23514',
        message: 'live timer changes go through the live tracker functions',
        hint: 'tracker_live.direct_write'
      },
      status: 400
    });

    await expect(createTracker(entry)).rejects.toEqual({
      message: content.liveErrors.directWrite,
      statusCode: 400
    });
  });

  it('explains an entry logged as already reviewed', async () => {
    mockTrackersTable({
      data: null,
      error: { code: '23514', message: 'New time entries must start unreviewed.', hint: 'tracker_review.insert_reviewed' },
      status: 400
    });

    await expect(createTracker(entry)).rejects.toEqual({
      message: 'New time entries are saved unreviewed. Save it first, then approve it.',
      statusCode: 400
    });
  });

  it('keeps database messages that have no review key, such as a closed month', async () => {
    mockTrackersTable({
      data: null,
      error: { code: '42501', message: 'Time for this month is closed and can no longer be changed.' },
      status: 403
    });

    await expect(updateTracker({ trackerId: 'tracker-1', entry })).rejects.toEqual({
      message: 'Time for this month is closed and can no longer be changed.',
      statusCode: 403
    });
  });
});
