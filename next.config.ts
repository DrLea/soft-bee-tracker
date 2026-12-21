import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  headers() {
    return [
      {
        // This page mints an extension grant on load. A third-party iframe must not be able to show it.
        source: '/extension/auth',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' }
        ]
      }
    ];
  }
};

export default nextConfig;
