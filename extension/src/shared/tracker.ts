export type TrackerLiveStatus = 'finish' | 'pause' | 'start';

export type TrackerStatus = 'approved' | 'new' | 'rejected';

export interface Tracker {
  id: string;
  createdAt: string;
  updatedAt: string;
  date: string;
  description: string | null;
  durationMinutes: number;
  invoiceId: string | null;
  isLive: boolean;
  liveDurationMinutes: number;
  liveStatus: TrackerLiveStatus | null;
  status: TrackerStatus;
  startLiveDate: string | null;
  projectId: string;
  userId: string;
  transactionId: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface TrackerProject {
  id: string;
  name: string;
  status: 'active' | 'archived';
}

export interface StartLiveTrackerInput {
  projectId: string;
  description: string | null;
}

export interface CreateTrackerInput {
  projectId: string;
  date: string;
  description: string | null;
  durationMinutes: number;
}

export interface FinishLiveTrackerInput {
  trackerId: string;
  entry: CreateTrackerInput;
}

export const TRACKER_COLUMNS =
  'id, created_at, updated_at, date, description, duration_minutes, invoice_id, is_live, live_duration_minutes, live_status, status, start_live_date, project_id, user_id, transaction_id, reviewed_by, reviewed_at, review_note';

export interface TrackerRow {
  id: string;
  created_at: string;
  updated_at: string;
  date: string;
  description: string | null;
  duration_minutes: number;
  invoice_id: string | null;
  is_live: boolean;
  live_duration_minutes: number;
  live_status: TrackerLiveStatus | null;
  status: TrackerStatus;
  start_live_date: string | null;
  project_id: string;
  user_id: string;
  transaction_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

export interface TrackerUpdateRow {
  live_status?: TrackerLiveStatus | null;
  live_duration_minutes?: number;
  start_live_date?: string | null;
  project_id?: string;
  date?: string;
  description?: string | null;
  duration_minutes?: number;
  is_live?: boolean;
}

export function mapTrackerRowToTracker(row: TrackerRow): Tracker {
  return {
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    date: row.date,
    description: row.description,
    durationMinutes: row.duration_minutes,
    invoiceId: row.invoice_id,
    isLive: row.is_live,
    liveDurationMinutes: row.live_duration_minutes,
    liveStatus: row.live_status,
    status: row.status,
    startLiveDate: row.start_live_date,
    projectId: row.project_id,
    userId: row.user_id,
    transactionId: row.transaction_id,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note
  };
}

export function mapStartLiveTrackerInputToRow(input: StartLiveTrackerInput, startedAt: Date, date: string): Record<string, string | number | boolean | null> {
  return {
    date,
    description: input.description,
    duration_minutes: 0,
    project_id: input.projectId,
    is_live: true,
    live_status: 'start',
    live_duration_minutes: 0,
    start_live_date: startedAt.toISOString()
  };
}
