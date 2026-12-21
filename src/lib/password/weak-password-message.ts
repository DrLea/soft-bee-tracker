import { isAuthWeakPasswordError, type WeakPasswordReasons } from '@supabase/supabase-js';

import content from './content.json';

// the auth server's weak-password message lists raw character sets; this says what to change.
// null when the error is not a weak-password refusal
export function getWeakPasswordMessage(error: Error | null): string | null {
  if (!isAuthWeakPasswordError(error)) {
    return null;
  }

  const hints = WEAK_PASSWORD_REASONS.filter((reason) => error.reasons.includes(reason)).map((reason) => content.weakPassword[reason]);

  return hints.length > 0 ? hints.join(' ') : content.weakPassword.fallback;
}

// in the order the hints read best
const WEAK_PASSWORD_REASONS: WeakPasswordReasons[] = ['length', 'characters', 'pwned'];
