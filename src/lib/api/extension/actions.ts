'use server';

import { unstable_rethrow } from 'next/navigation';

import { getRouteSession, resolveSessionProfile } from '@/lib/api/auth/server';
import { createServiceClient } from '@/lib/supabase/server';

/**
 * One-time sign-in hash for the signed-in user. The extension exchanges it for
 * its own session. Copying the website refresh token is unsafe: GoTrue rotates
 * that token, so the next refresh on either side revokes the other session.
 */
export async function createExtensionSessionGrant(): Promise<ExtensionSessionGrantResult> {
  try {
    const session = await getRouteSession();

    if (!session) {
      return { status: 'missing' };
    }

    const profileState = await resolveSessionProfile();

    if (profileState.kind !== 'active') {
      return { status: 'missing' };
    }

    const email = profileState.profile.email.trim();

    if (!email) {
      return { status: 'error' };
    }

    const supabase = createServiceClient();
    const { data, error } = await supabase.auth.admin.generateLink({
      type: 'magiclink',
      email
    });
    const tokenHash = data.properties?.hashed_token ?? '';

    // A mismatched id means the hash belongs to some other auth user. Do not return it.
    if (error || data.user?.id !== profileState.profile.id || !isGrantToken(tokenHash)) {
      return { status: 'error' };
    }

    return { status: 'granted', tokenHash };
  } catch (error) {
    unstable_rethrow(error);
    return { status: 'error' };
  }
}

function isGrantToken(value: string): boolean {
  // Same bounds as the extension's isSessionToken check.
  return value.length >= 12 && value.length <= 8192 && !/\s/.test(value);
}

export type ExtensionSessionGrantResult = { status: 'granted'; tokenHash: string } | { status: 'missing' } | { status: 'error' };
