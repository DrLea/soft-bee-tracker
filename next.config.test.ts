import { describe, expect, it } from 'vitest';

import nextConfig from './next.config';

describe('extension auth framing', () => {
  it('refuses to frame the extension auth page', async () => {
    const routes = await nextConfig.headers?.();

    expect(routes).toEqual([
      {
        source: '/extension/auth',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' }
        ]
      }
    ]);
  });
});
