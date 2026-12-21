import { describe, expect, it } from 'vitest';

import { formatFullName, signedInLabel } from './display-name';

describe('formatFullName', () => {
  it('joins both trimmed name parts', () => {
    expect(formatFullName(' Ada ', ' Lovelace ', 'ada@softbee.dev')).toBe('Ada Lovelace');
  });

  it('falls back to the email when either name part is blank', () => {
    expect(formatFullName(' Ada ', '', 'ada@softbee.dev')).toBe('ada@softbee.dev');
    expect(formatFullName('', ' Adminson ', 'ada@softbee.dev')).toBe('ada@softbee.dev');
    expect(formatFullName(' ', ' ', 'ada@softbee.dev')).toBe('ada@softbee.dev');
  });

  it('keeps a remaining name part when the email is missing', () => {
    expect(formatFullName('Ada', '', null)).toBe('Ada');
    expect(formatFullName('', 'Adminson', null)).toBe('Adminson');
  });
});

describe('signedInLabel', () => {
  it('prefers the full name over the email', () => {
    expect(signedInLabel({ displayName: 'Ada Lovelace', email: 'ada@softbee.dev' }, 'Signed in')).toBe('Ada Lovelace');
  });

  it('uses the email when the profile has no full name', () => {
    expect(signedInLabel({ displayName: null, email: 'ada@softbee.dev' }, 'Signed in')).toBe('ada@softbee.dev');
    expect(signedInLabel({ displayName: '  ', email: 'ada@softbee.dev' }, 'Signed in')).toBe('ada@softbee.dev');
  });

  it('uses the fallback when neither name nor email is available', () => {
    expect(signedInLabel({ displayName: null, email: null }, 'Signed in')).toBe('Signed in');
  });
});
