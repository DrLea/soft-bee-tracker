import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

import { extensionAuthStorage } from '../../infrastructure/storage';
import { EXTENSION_AUTH_PATH } from '../../messaging/bridge';
import { formatFullName } from '../../shared/display-name';
import { isRecord } from '../../shared/record';
import type { AuthState, ExtensionConfig } from '../../shared/types';

let client: SupabaseClient | null = null;

const EXTENSION_AUTH_STORAGE_KEY = 'soft-bee-extension-auth';

export function readExtensionConfig(): ExtensionConfig | null {
  const url = readEnv(import.meta.env.VITE_SUPABASE_URL);
  const anonKey = readEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);
  const appOrigin = readEnv(import.meta.env.VITE_APP_ORIGIN).replace(/\/$/, '');

  if (!url || !anonKey || !appOrigin) {
    return null;
  }

  return { url, anonKey, appOrigin };
}

export function getExtensionClient(config: ExtensionConfig): SupabaseClient {
  if (!client) {
    client = createClient(config.url, config.anonKey, {
      auth: {
        storage: extensionAuthStorage,
        // Not the website's `sb-*-auth-token` key. This session is minted by verifyOtp
        // and refreshed on its own, so a refresh here does not rotate the site token.
        storageKey: EXTENSION_AUTH_STORAGE_KEY,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        // MV3 can kill the worker while navigator.locks is held, which stalls later auth calls.
        lock: withoutAuthLock
      }
    });
  }

  return client;
}

export function toAuthState(session: Session | null): AuthState {
  if (!session) {
    return { status: 'signed-out', email: null, displayName: null };
  }

  const email = session.user.email ?? null;

  return { status: 'signed-in', email, displayName: email };
}

/**
 * Replaces the email label with the profile full name when both name parts exist.
 * A failed profile read keeps the email so sign-in still shows who is connected.
 */
export async function resolveAuthState(supabase: SupabaseClient, session: Session | null): Promise<AuthState> {
  const state = toAuthState(session);

  if (state.status !== 'signed-in' || !session) {
    return state;
  }

  return attachDisplayName(supabase, session.user.id, state.email);
}

/**
 * Verifies the stored access token instead of trusting chrome.storage alone.
 * Prefers getClaims() (JWT signature / expiry). Falls back to getUser() against
 * the Auth server when claims cannot be verified locally.
 */
export async function verifyAuthState(supabase: SupabaseClient): Promise<AuthState> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    return { status: 'signed-out', email: null, displayName: null };
  }

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

  if (!claimsError && claimsData?.claims) {
    const email = claimsData.claims.email ?? sessionData.session.user.email ?? null;
    return attachDisplayName(supabase, sessionData.session.user.id, email);
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    await supabase.auth.signOut({ scope: 'local' });
    return { status: 'signed-out', email: null, displayName: null };
  }

  return attachDisplayName(supabase, userData.user.id, userData.user.email ?? null);
}

export function buildLoginUrl(appOrigin: string): string {
  return `${appOrigin}/login?next=${encodeURIComponent(EXTENSION_AUTH_PATH)}`;
}

export async function refreshSessionIfDue(supabase: SupabaseClient): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const expiresAt = data.session?.expires_at;

  if (!expiresAt) {
    return;
  }

  if (Date.now() < expiresAt * 1000 - REFRESH_BEFORE_EXPIRY_MS) {
    return;
  }

  await supabase.auth.refreshSession();
}

async function attachDisplayName(supabase: SupabaseClient, userId: string, email: string | null): Promise<AuthState> {
  try {
    const displayName = await readDisplayName(supabase, userId, email);

    return { status: 'signed-in', email, displayName };
  } catch {
    return { status: 'signed-in', email, displayName: email };
  }
}

async function readDisplayName(supabase: SupabaseClient, userId: string, email: string | null): Promise<string | null> {
  const { data, error } = await supabase.from('users').select('first_name, last_name, email').eq('id', userId).maybeSingle();

  if (error || !isUserNameRow(data)) {
    return email;
  }

  const name = formatFullName(data.first_name, data.last_name, data.email || email);

  return name || email;
}

// The extension client has no generated Database type, so the profile row is untyped here.
function isUserNameRow(value: unknown): value is UserNameRow {
  if (!isRecord(value)) {
    return false;
  }

  return typeof value.first_name === 'string' && typeof value.last_name === 'string' && typeof value.email === 'string';
}

function readEnv(value: string | undefined): string {
  return value?.trim() ?? '';
}

function withoutAuthLock<R>(name: string, acquireTimeout: number, fn: () => Promise<R>): Promise<R> {
  void name;
  void acquireTimeout;
  return fn();
}

const REFRESH_BEFORE_EXPIRY_MS = 20 * 60 * 1000;

interface UserNameRow {
  first_name: string;
  last_name: string;
  email: string;
}
