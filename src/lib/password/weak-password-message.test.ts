import { AuthApiError, AuthWeakPasswordError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { getWeakPasswordMessage } from './weak-password-message';

describe('getWeakPasswordMessage', () => {
  it('explains missing character classes', () => {
    const error = new AuthWeakPasswordError('Password should contain at least one character of each: abc…', 422, ['characters']);

    expect(getWeakPasswordMessage(error)).toBe('Use lowercase and uppercase letters, a number and a symbol.');
  });

  it('joins several reasons in reading order', () => {
    const error = new AuthWeakPasswordError('weak', 422, ['characters', 'length']);

    expect(getWeakPasswordMessage(error)).toBe(
      'Use a longer password: at least 8 characters. Use lowercase and uppercase letters, a number and a symbol.'
    );
  });

  it('falls back when the server gives no reason', () => {
    expect(getWeakPasswordMessage(new AuthWeakPasswordError('weak', 422, []))).toBe('This password is too weak. Choose a stronger one.');
  });

  it('ignores other errors', () => {
    expect(getWeakPasswordMessage(new AuthApiError('exists', 422, 'email_exists'))).toBeNull();
    expect(getWeakPasswordMessage(null)).toBeNull();
  });
});
