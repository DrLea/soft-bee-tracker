import { describe, expect, it } from 'vitest';

import { sharedWebsiteSessionKeys } from '../../../extension/src/infrastructure/session-keys';

describe('sharedWebsiteSessionKeys', () => {
  it('selects copied website auth keys and leaves extension state alone', () => {
    expect(
      sharedWebsiteSessionKeys([
        'sb-localhost-auth-token',
        'sb-127-auth-token',
        'sb-rrldpryctmbukzetxtjm-auth-token',
        'sb-localhost-auth-token-code-verifier',
        'sb-localhost-auth-token-user',
        'soft-bee-extension-auth',
        'soft-bee-fab-position',
        'soft-bee-fab-visible'
      ])
    ).toEqual([
      'sb-localhost-auth-token',
      'sb-127-auth-token',
      'sb-rrldpryctmbukzetxtjm-auth-token',
      'sb-localhost-auth-token-code-verifier',
      'sb-localhost-auth-token-user'
    ]);
  });
});
