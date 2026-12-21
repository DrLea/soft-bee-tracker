import type { CreateTrackerInput, StartLiveTrackerInput, Tracker, TrackerProject } from './tracker';

export interface AuthState {
  status: 'signed-in' | 'signed-out' | 'misconfigured';
  email: string | null;
  // Full name when both profile name parts exist; otherwise the email. Null when signed out.
  displayName: string | null;
}

export interface GetAuthStateRequest {
  type: 'GET_AUTH_STATE';
  // when true, verify the access token (getClaims / getUser) instead of trusting local storage
  verify?: boolean;
}

export interface StoreSessionRequest {
  type: 'STORE_SESSION';
  tokenHash: string;
}

export interface ClearSessionRequest {
  type: 'CLEAR_SESSION';
}

export interface OpenLoginRequest {
  type: 'OPEN_LOGIN';
}

export interface GetActiveTrackerRequest {
  type: 'GET_ACTIVE_TRACKER';
}

export interface GetProjectsRequest {
  type: 'GET_PROJECTS';
}

export interface StartLiveTrackerRequest {
  type: 'START_LIVE_TRACKER';
  input: StartLiveTrackerInput;
}

export interface PauseLiveTrackerRequest {
  type: 'PAUSE_LIVE_TRACKER';
  trackerId: string;
}

export interface ResumeLiveTrackerRequest {
  type: 'RESUME_LIVE_TRACKER';
  trackerId: string;
}

export interface FinishLiveTrackerRequest {
  type: 'FINISH_LIVE_TRACKER';
  trackerId: string;
  entry: CreateTrackerInput;
}

export interface DiscardLiveTrackerRequest {
  type: 'DISCARD_LIVE_TRACKER';
  trackerId: string;
}

export type ExtensionRequest =
  | GetAuthStateRequest
  | StoreSessionRequest
  | ClearSessionRequest
  | OpenLoginRequest
  | GetActiveTrackerRequest
  | GetProjectsRequest
  | StartLiveTrackerRequest
  | PauseLiveTrackerRequest
  | ResumeLiveTrackerRequest
  | FinishLiveTrackerRequest
  | DiscardLiveTrackerRequest;

// Popup and content scripts share this channel. A sign-in hash is not one of them.
export type InternalExtensionRequest = Exclude<ExtensionRequest, StoreSessionRequest>;

export interface AuthStateChangedMessage {
  type: 'AUTH_STATE_CHANGED';
  state: AuthState;
  // Monotonic. A slower signed-in update must not overwrite a later logout.
  revision: number;
}

export interface TrackerStateChangedMessage {
  type: 'TRACKER_STATE_CHANGED';
  tracker: Tracker | null;
  revision: number;
}

export type ExtensionBroadcast = AuthStateChangedMessage | TrackerStateChangedMessage;

export interface AuthSuccessResponse {
  ok: true;
  kind: 'auth';
  state: AuthState;
  revision: number;
}

export interface TrackerSuccessResponse {
  ok: true;
  kind: 'tracker';
  tracker: Tracker | null;
  // Monotonic. An older refresh must not overwrite a later start, pause, or stop.
  revision: number;
}

export interface ProjectsSuccessResponse {
  ok: true;
  kind: 'projects';
  projects: TrackerProject[];
}

export interface ExtensionFailure {
  ok: false;
  message: string;
}

export type ExtensionResponse = AuthSuccessResponse | TrackerSuccessResponse | ProjectsSuccessResponse | ExtensionFailure;

export interface ExtensionConfig {
  url: string;
  anonKey: string;
  appOrigin: string;
}
