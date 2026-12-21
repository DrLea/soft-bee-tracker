import { describe, expect, it } from 'vitest';

import { buildDefaultBotEmail } from '@/lib/bots/bot-email';

describe('buildDefaultBotEmail', () => {
  it.each([
    ['manager@softbee.dev', 'manager+bot@softbee.dev'],
    ['Jane.Doe@Softbee.dev', 'jane.doe+bot@softbee.dev'],
    ['john+work@softbee.dev', 'john+work+bot@softbee.dev']
  ])('adds the suffix to the first part of %s', (owner, expected) => {
    expect(buildDefaultBotEmail(owner)).toBe(expected);
  });
});
