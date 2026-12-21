import { extensionMessages } from '../shared/messages';
import { isRecord, isSessionToken, readString } from '../shared/record';
import type { Tracker, TrackerProject } from '../shared/tracker';
import type {
  AuthState,
  AuthStateChangedMessage,
  ExtensionBroadcast,
  ExtensionRequest,
  ExtensionResponse,
  InternalExtensionRequest,
  TrackerStateChangedMessage
} from '../shared/types';

export async function sendExtensionRequest(request: InternalExtensionRequest): Promise<ExtensionResponse> {
  try {
    const response: unknown = await chrome.runtime.sendMessage(request);

    if (!isExtensionResponse(response)) {
      return { ok: false, message: extensionMessages.unavailable };
    }

    return response;
  } catch {
    return { ok: false, message: extensionMessages.unavailable };
  }
}

/**
 * Extension pages and content scripts may send tracker and auth commands.
 * A sign-in hash is refused here. Only readExternalStoreSession accepts one,
 * and only from /extension/auth on a known origin.
 */
export function readInternalRequest(value: unknown): InternalExtensionRequest | null {
  if (!isExtensionRequest(value) || value.type === 'STORE_SESSION') {
    return null;
  }

  return value;
}

export function isExtensionRequest(value: unknown): value is ExtensionRequest {
  if (!isRecord(value)) {
    return false;
  }

  const type = readString(value, 'type');

  if (type === 'CLEAR_SESSION' || type === 'OPEN_LOGIN' || type === 'GET_ACTIVE_TRACKER' || type === 'GET_PROJECTS') {
    return true;
  }

  if (type === 'GET_AUTH_STATE') {
    return value.verify === undefined || typeof value.verify === 'boolean';
  }

  if (type === 'STORE_SESSION') {
    return isSessionToken(value.tokenHash);
  }

  if (type === 'START_LIVE_TRACKER') {
    return isStartInput(value.input);
  }

  if (type === 'PAUSE_LIVE_TRACKER' || type === 'RESUME_LIVE_TRACKER' || type === 'DISCARD_LIVE_TRACKER') {
    return typeof value.trackerId === 'string' && value.trackerId.length > 0;
  }

  if (type === 'FINISH_LIVE_TRACKER') {
    return typeof value.trackerId === 'string' && value.trackerId.length > 0 && isCreateTrackerInput(value.entry);
  }

  return false;
}

export function isAuthStateChanged(value: unknown): value is AuthStateChangedMessage {
  if (!isRecord(value) || value.type !== 'AUTH_STATE_CHANGED') {
    return false;
  }

  return isAuthState(value.state) && isRevision(value.revision);
}

export function isTrackerStateChanged(value: unknown): value is TrackerStateChangedMessage {
  if (!isRecord(value) || value.type !== 'TRACKER_STATE_CHANGED') {
    return false;
  }

  return (value.tracker === null || isTracker(value.tracker)) && isRevision(value.revision);
}

export function isExtensionBroadcast(value: unknown): value is ExtensionBroadcast {
  return isAuthStateChanged(value) || isTrackerStateChanged(value);
}

export function isExtensionResponse(value: unknown): value is ExtensionResponse {
  if (!isRecord(value) || typeof value.ok !== 'boolean') {
    return false;
  }

  if (!value.ok) {
    return typeof value.message === 'string';
  }

  if (value.kind === 'auth') {
    return isAuthState(value.state) && isRevision(value.revision);
  }

  if (value.kind === 'tracker') {
    return (value.tracker === null || isTracker(value.tracker)) && isRevision(value.revision);
  }

  if (value.kind === 'projects') {
    return Array.isArray(value.projects) && value.projects.every(isTrackerProject);
  }

  return false;
}

export function isAuthState(value: unknown): value is AuthState {
  if (!isRecord(value)) {
    return false;
  }

  const status = readString(value, 'status');
  const email = value.email;
  const displayName = value.displayName;

  if (status !== 'signed-in' && status !== 'signed-out' && status !== 'misconfigured') {
    return false;
  }

  return (email === null || typeof email === 'string') && (displayName === null || typeof displayName === 'string');
}

function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isStartInput(value: unknown): boolean {
  if (!isRecord(value) || typeof value.projectId !== 'string' || value.projectId.length === 0) {
    return false;
  }

  return value.description === null || typeof value.description === 'string';
}

function isCreateTrackerInput(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.projectId === 'string' &&
    value.projectId.length > 0 &&
    typeof value.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    typeof value.durationMinutes === 'number' &&
    Number.isInteger(value.durationMinutes) &&
    value.durationMinutes > 0 &&
    (value.description === null || typeof value.description === 'string')
  );
}

function isTrackerProject(value: unknown): value is TrackerProject {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.status === 'active' || value.status === 'archived')
  );
}

function isTracker(value: unknown): value is Tracker {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    typeof value.date === 'string' &&
    (value.description === null || typeof value.description === 'string') &&
    typeof value.durationMinutes === 'number' &&
    (value.invoiceId === null || typeof value.invoiceId === 'string') &&
    typeof value.isLive === 'boolean' &&
    typeof value.liveDurationMinutes === 'number' &&
    (value.liveStatus === null || value.liveStatus === 'start' || value.liveStatus === 'pause' || value.liveStatus === 'finish') &&
    (value.status === 'approved' || value.status === 'new' || value.status === 'rejected') &&
    (value.startLiveDate === null || typeof value.startLiveDate === 'string') &&
    typeof value.projectId === 'string' &&
    typeof value.userId === 'string' &&
    (value.transactionId === null || typeof value.transactionId === 'string') &&
    (value.reviewedBy === null || typeof value.reviewedBy === 'string') &&
    (value.reviewedAt === null || typeof value.reviewedAt === 'string') &&
    (value.reviewNote === null || typeof value.reviewNote === 'string')
  );
}
