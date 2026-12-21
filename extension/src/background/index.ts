import type { Session, SupabaseClient } from '@supabase/supabase-js';

import { forgetSharedWebsiteSession } from '../infrastructure/storage';
import { APP_ORIGINS } from '../messaging/bridge';
import { readExternalClearSession, readExternalStoreSession } from '../messaging/external-session';
import { readInternalRequest } from '../messaging/messaging';
import { extensionMessages } from '../shared/messages';
import type { Tracker } from '../shared/tracker';
import type {
  AuthState,
  AuthStateChangedMessage,
  AuthSuccessResponse,
  ExtensionBroadcast,
  InternalExtensionRequest,
  ExtensionResponse,
  TrackerStateChangedMessage,
  TrackerSuccessResponse
} from '../shared/types';
import { getTrackerProjects } from './services/projects';
import {
  buildLoginUrl,
  getExtensionClient,
  readExtensionConfig,
  refreshSessionIfDue,
  resolveAuthState,
  toAuthState,
  verifyAuthState
} from './services/supabase';
import {
  discardLiveTracker,
  finishLiveTracker,
  getActiveLiveTracker,
  pauseLiveTracker,
  resumeLiveTracker,
  startLiveTracker,
  TrackerStateError,
  trackerFingerprint
} from './services/trackers';

const extensionAuthReady = forgetSharedWebsiteSession().catch(() => {
  // Dropping a previously copied website refresh token is best-effort.
});

const REFRESH_ALARM = 'soft-bee-refresh-session';
const TRACKER_POLL_ALARM = 'soft-bee-poll-tracker';
const REFRESH_ALARM_MINUTES = 15;
const TRACKER_POLL_MINUTES = 1;

const config = readExtensionConfig();
let lastKnownTrackerFingerprint = 'null';
let lastKnownTracker: Tracker | null = null;
// Bumped before every auth broadcast. Older in-flight reads must not win.
let authRevision = 0;
// Bumped for every tracker broadcast. Separate from auth so a pause is never dropped or overwritten by a profile refresh.
let trackerEpoch = 0;

function misconfiguredState(): AuthState {
  return { status: 'misconfigured', email: null, displayName: null };
}

function signedOutState(): AuthState {
  return { status: 'signed-out', email: null, displayName: null };
}

async function readAuthState(supabase: SupabaseClient): Promise<AuthState> {
  const { data } = await supabase.auth.getSession();
  return resolveAuthState(supabase, data.session);
}

async function readVerifiedAuthState(supabase: SupabaseClient): Promise<AuthState> {
  const state = await verifyAuthState(supabase);

  if (state.status === 'signed-out') {
    rememberTracker(null);
  }

  return state;
}

async function broadcast(message: ExtensionBroadcast): Promise<void> {
  const tabs = await chrome.tabs.query({});

  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined) {
        return;
      }

      try {
        await chrome.tabs.sendMessage(tab.id, message);
      } catch {
        // The tab has no content script (chrome://, or the extension is still loading).
      }
    })
  );

  try {
    await chrome.runtime.sendMessage(message);
  } catch {
    // The popup is closed.
  }
}

function authSuccess(state: AuthState, revision = authRevision): AuthSuccessResponse {
  return { ok: true, kind: 'auth', state, revision };
}

async function currentAuth(supabase: SupabaseClient): Promise<AuthSuccessResponse> {
  const seen = authRevision;
  const state = await readAuthState(supabase);

  if (seen !== authRevision) {
    const { data } = await supabase.auth.getSession();
    return authSuccess(toAuthState(data.session));
  }

  return authSuccess(state);
}

async function broadcastAuth(state: AuthState, revision: number): Promise<void> {
  if (revision !== authRevision) {
    return;
  }

  const message: AuthStateChangedMessage = { type: 'AUTH_STATE_CHANGED', state, revision };
  await broadcast(message);
}

function trackerSuccess(tracker: Tracker | null): TrackerSuccessResponse {
  return { ok: true, kind: 'tracker', tracker, revision: trackerEpoch };
}

async function publishTracker(tracker: Tracker | null): Promise<void> {
  trackerEpoch += 1;
  rememberTracker(tracker);
  const message: TrackerStateChangedMessage = { type: 'TRACKER_STATE_CHANGED', tracker, revision: trackerEpoch };
  await broadcast(message);
}

function rememberTracker(tracker: Tracker | null): void {
  lastKnownTracker = tracker;
  lastKnownTrackerFingerprint = trackerFingerprint(tracker);
}

async function syncActiveTracker(supabase: SupabaseClient, options?: { forceBroadcast?: boolean }): Promise<Tracker | null> {
  const epoch = trackerEpoch;
  const tracker = await getActiveLiveTracker(supabase);

  if (epoch !== trackerEpoch) {
    return lastKnownTracker;
  }

  const { data } = await supabase.auth.getSession();

  if (epoch !== trackerEpoch) {
    return lastKnownTracker;
  }

  if (!data.session) {
    if (lastKnownTracker !== null) {
      await publishTracker(null);
    }

    return null;
  }

  const didChange = trackerFingerprint(tracker) !== lastKnownTrackerFingerprint;

  if (epoch !== trackerEpoch) {
    return lastKnownTracker;
  }

  if (!options?.forceBroadcast && !didChange) {
    rememberTracker(tracker);
    return tracker;
  }

  await publishTracker(tracker);
  return tracker;
}

async function storeSession(supabase: SupabaseClient, tokenHash: string): Promise<ExtensionResponse> {
  await extensionAuthReady;

  const { data: existing } = await supabase.auth.getSession();

  if (existing.session) {
    // Re-connecting replaces this extension session. local scope revokes only
    // that session, so the website stays signed in.
    await supabase.auth.signOut({ scope: 'local' });
  }

  // The hash is single-use. verifyOtp mints a refresh token that belongs to the
  // extension, so later refreshes do not rotate the website session.
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'magiclink'
  });

  if (error || !data.session) {
    return { ok: false, message: extensionMessages.sessionRejected };
  }

  const seen = authRevision;
  const state = await resolveAuthState(supabase, data.session);

  if (seen !== authRevision) {
    return currentAuth(supabase);
  }

  await broadcastAuth(state, seen);

  try {
    await syncActiveTracker(supabase, { forceBroadcast: true });
  } catch {
    // Auth succeeded; tracker sync can retry on the next poll / open.
  }

  return authSuccess(state, seen);
}

async function clearSession(supabase: SupabaseClient): Promise<ExtensionResponse> {
  // Bump before the network call so an in-flight profile read cannot sign the user back in.
  authRevision += 1;

  // local scope revokes this extension session only. The default global scope
  // would sign the website out as well.
  const { error } = await supabase.auth.signOut({ scope: 'local' });

  if (error) {
    return { ok: false, message: extensionMessages.logoutFailed };
  }

  const settled = authRevision;
  const state = signedOutState();
  await broadcastAuth(state, settled);
  await publishTracker(null);
  return authSuccess(state, settled);
}

async function withTrackerMutation(
  supabase: SupabaseClient,
  mutate: () => Promise<Tracker>,
  nextTracker: (tracker: Tracker) => Tracker | null = () => null
): Promise<ExtensionResponse> {
  try {
    const tracker = await mutate();
    const { data } = await supabase.auth.getSession();

    if (!data.session) {
      return { ok: false, message: extensionMessages.signedInRequired };
    }

    const active = nextTracker(tracker);
    await publishTracker(active);
    return trackerSuccess(active);
  } catch (error) {
    if (error instanceof TrackerStateError) {
      const { data } = await supabase.auth.getSession();

      if (data.session) {
        await publishTracker(error.tracker);
      }

      return { ok: false, message: error.message };
    }

    return { ok: false, message: error instanceof Error ? error.message : extensionMessages.unavailable };
  }
}

async function handleRequest(request: InternalExtensionRequest): Promise<ExtensionResponse> {
  await extensionAuthReady;

  if (!config) {
    if (request.type === 'GET_AUTH_STATE') {
      return authSuccess(misconfiguredState());
    }

    return { ok: false, message: extensionMessages.misconfigured };
  }

  const supabase = getExtensionClient(config);

  switch (request.type) {
    case 'GET_AUTH_STATE': {
      if (!request.verify) {
        return currentAuth(supabase);
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const before = toAuthState(sessionData.session);
      const state = await readVerifiedAuthState(supabase);

      // Only push updates when verification invalidates a previously trusted local session.
      if (before.status === 'signed-in' && state.status === 'signed-out') {
        await broadcastAuth(state, authRevision);
        await publishTracker(null);
      }

      return authSuccess(state);
    }
    case 'CLEAR_SESSION':
      return clearSession(supabase);
    case 'OPEN_LOGIN':
      await chrome.tabs.create({ url: buildLoginUrl(config.appOrigin) });
      return currentAuth(supabase);
    case 'GET_ACTIVE_TRACKER': {
      try {
        const tracker = await syncActiveTracker(supabase);
        return trackerSuccess(tracker);
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : extensionMessages.unavailable };
      }
    }
    case 'GET_PROJECTS': {
      try {
        const projects = await getTrackerProjects(supabase);
        return { ok: true, kind: 'projects', projects };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : extensionMessages.unavailable };
      }
    }
    case 'START_LIVE_TRACKER':
      return withTrackerMutation(
        supabase,
        () => startLiveTracker(supabase, request.input),
        (tracker) => tracker
      );
    case 'PAUSE_LIVE_TRACKER':
      return withTrackerMutation(
        supabase,
        () => pauseLiveTracker(supabase, request.trackerId),
        (tracker) => tracker
      );
    case 'RESUME_LIVE_TRACKER':
      return withTrackerMutation(
        supabase,
        () => resumeLiveTracker(supabase, request.trackerId),
        (tracker) => tracker
      );
    case 'FINISH_LIVE_TRACKER':
      return withTrackerMutation(supabase, () => finishLiveTracker(supabase, request.trackerId, request.entry));
    case 'DISCARD_LIVE_TRACKER':
      return withTrackerMutation(supabase, () => discardLiveTracker(supabase, request.trackerId));
  }
}

function startAuthListener(): void {
  if (!config) {
    return;
  }

  const supabase = getExtensionClient(config);

  supabase.auth.onAuthStateChange((_event, session) => {
    const revision = ++authRevision;
    void publishAuthChange(supabase, session, revision);
  });
}

async function publishAuthChange(supabase: SupabaseClient, session: Session | null, revision: number): Promise<void> {
  const state = await resolveAuthState(supabase, session);

  if (revision !== authRevision) {
    return;
  }

  if (session) {
    const { data } = await supabase.auth.getSession();

    if (revision !== authRevision || !data.session) {
      return;
    }
  }

  await broadcastAuth(state, revision);

  if (revision !== authRevision) {
    return;
  }

  if (!session) {
    await publishTracker(null);
    return;
  }

  try {
    await syncActiveTracker(supabase);
  } catch {
    // The next poll retries.
  }
}

async function ensureAlarms(): Promise<void> {
  await chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: REFRESH_ALARM_MINUTES });
  await chrome.alarms.create(TRACKER_POLL_ALARM, { periodInMinutes: TRACKER_POLL_MINUTES });
}

async function refreshFromAlarm(): Promise<void> {
  await extensionAuthReady;

  if (!config) {
    return;
  }

  try {
    await refreshSessionIfDue(getExtensionClient(config));
  } catch {
    // The next alarm retries. Don't log the session.
  }
}

async function pollTrackerFromAlarm(): Promise<void> {
  await extensionAuthReady;

  if (!config) {
    return;
  }

  try {
    const supabase = getExtensionClient(config);
    const { data } = await supabase.auth.getSession();
    const state = toAuthState(data.session);

    if (state.status !== 'signed-in') {
      if (lastKnownTracker !== null) {
        await publishTracker(null);
      }
      return;
    }

    await syncActiveTracker(supabase);
  } catch {
    // The next poll retries.
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarms();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureAlarms();
  void pollTrackerFromAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) {
    void refreshFromAlarm();
    return;
  }

  if (alarm.name === TRACKER_POLL_ALARM) {
    void pollTrackerFromAlarm();
  }
});

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  const senderInfo = { url: sender.url, origin: sender.origin, frameId: sender.frameId };

  if (readExternalClearSession(message, senderInfo, APP_ORIGINS)) {
    if (!config) {
      sendResponse({ ok: false, message: extensionMessages.misconfigured } satisfies ExtensionResponse);
      return false;
    }

    void clearSession(getExtensionClient(config))
      .then((response) => {
        sendResponse(response);
      })
      .catch(() => {
        sendResponse({ ok: false, message: extensionMessages.unavailable } satisfies ExtensionResponse);
      });

    return true;
  }

  const tokens = readExternalStoreSession(message, senderInfo, APP_ORIGINS);

  if (!tokens) {
    // Answer the page. Closing the port without a response looks like the extension is missing.
    sendResponse({ ok: false, message: extensionMessages.sessionRejected } satisfies ExtensionResponse);
    return false;
  }

  if (!config) {
    sendResponse({ ok: false, message: extensionMessages.misconfigured } satisfies ExtensionResponse);
    return false;
  }

  void storeSession(getExtensionClient(config), tokens.tokenHash)
    .then((response) => {
      sendResponse(response);
    })
    .catch(() => {
      sendResponse({ ok: false, message: extensionMessages.unavailable } satisfies ExtensionResponse);
    });

  return true;
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // Every extension context can reach this listener. A captured hash must not
  // be redeemed here; the external listener is the only path that checks the auth page.
  const request = readInternalRequest(message);

  if (!request) {
    return false;
  }

  void handleRequest(request)
    .then((response) => {
      sendResponse(response);
    })
    .catch(() => {
      sendResponse({ ok: false, message: extensionMessages.unavailable } satisfies ExtensionResponse);
    });

  return true;
});

void extensionAuthReady.then(() => {
  startAuthListener();
  void ensureAlarms();
  void pollTrackerFromAlarm();
});
