import type { SupabaseClient } from '@supabase/supabase-js';

import { isExtensionRequest } from '../messaging/messaging';
import { extensionMessages } from '../shared/messages';
import type { AuthState, AuthStateChangedMessage, ExtensionRequest, ExtensionResponse } from '../shared/types';
import { buildLoginUrl, getExtensionClient, readExtensionConfig, refreshSessionIfDue, toAuthState } from './services/supabase';

const REFRESH_ALARM = 'confyde-refresh-session';
const REFRESH_ALARM_MINUTES = 15;

const config = readExtensionConfig();

function misconfiguredState(): AuthState {
  return { status: 'misconfigured', email: null };
}

function signedOutState(): AuthState {
  return { status: 'signed-out', email: null };
}

async function readAuthState(supabase: SupabaseClient): Promise<AuthState> {
  const { data } = await supabase.auth.getSession();
  return toAuthState(data.session);
}

async function broadcast(state: AuthState): Promise<void> {
  const message: AuthStateChangedMessage = { type: 'AUTH_STATE_CHANGED', state };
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

async function storeSession(supabase: SupabaseClient, accessToken: string, refreshToken: string): Promise<ExtensionResponse> {
  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken
  });

  if (error || !data.session) {
    return { ok: false, message: extensionMessages.sessionRejected };
  }

  const state = toAuthState(data.session);
  await broadcast(state);
  return { ok: true, state };
}

async function clearSession(supabase: SupabaseClient): Promise<ExtensionResponse> {
  // local scope drops the extension copy only. The default scope would revoke the
  // refresh token and sign the website out as well.
  const { error } = await supabase.auth.signOut({ scope: 'local' });

  if (error) {
    return { ok: false, message: extensionMessages.logoutFailed };
  }

  const state = signedOutState();
  await broadcast(state);
  return { ok: true, state };
}

async function handleRequest(request: ExtensionRequest): Promise<ExtensionResponse> {
  if (!config) {
    if (request.type === 'GET_AUTH_STATE') {
      return { ok: true, state: misconfiguredState() };
    }

    return { ok: false, message: extensionMessages.misconfigured };
  }

  const supabase = getExtensionClient(config);

  switch (request.type) {
    case 'GET_AUTH_STATE':
      return { ok: true, state: await readAuthState(supabase) };
    case 'STORE_SESSION':
      return storeSession(supabase, request.accessToken, request.refreshToken);
    case 'CLEAR_SESSION':
      return clearSession(supabase);
    case 'OPEN_LOGIN':
      await chrome.tabs.create({ url: buildLoginUrl(config.appOrigin) });
      return { ok: true, state: await readAuthState(supabase) };
  }
}

function startAuthListener(): void {
  if (!config) {
    return;
  }

  getExtensionClient(config).auth.onAuthStateChange((_event, session) => {
    void broadcast(toAuthState(session));
  });
}

async function ensureAlarm(): Promise<void> {
  await chrome.alarms.create(REFRESH_ALARM, { periodInMinutes: REFRESH_ALARM_MINUTES });
}

async function refreshFromAlarm(): Promise<void> {
  if (!config) {
    return;
  }

  try {
    await refreshSessionIfDue(getExtensionClient(config));
  } catch {
    // The next alarm retries. Don't log the session.
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== REFRESH_ALARM) {
    return;
  }

  void refreshFromAlarm();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isExtensionRequest(message)) {
    return false;
  }

  void handleRequest(message)
    .then((response) => {
      sendResponse(response);
    })
    .catch(() => {
      sendResponse({ ok: false, message: extensionMessages.unavailable } satisfies ExtensionResponse);
    });

  return true;
});

void ensureAlarm();
startAuthListener();
