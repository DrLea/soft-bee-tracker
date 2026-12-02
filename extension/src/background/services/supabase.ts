import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

import { extensionAuthStorage } from '../../infrastructure/storage';
import { EXTENSION_AUTH_PATH } from '../../messaging/bridge';
import type { AuthState, ExtensionConfig } from '../../shared/types';

let client: SupabaseClient | null = null;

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
    return { status: 'signed-out', email: null };
  }

  return { status: 'signed-in', email: session.user.email ?? null };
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

function readEnv(value: string | undefined): string {
  return value?.trim() ?? '';
}

function withoutAuthLock<R>(name: string, acquireTimeout: number, fn: () => Promise<R>): Promise<R> {
  void name;
  void acquireTimeout;
  return fn();
}

const REFRESH_BEFORE_EXPIRY_MS = 20 * 60 * 1000;
