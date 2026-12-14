import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  experimental: {
    // Reuse recently visited dynamic route segments on client navigation (e.g., returning to
    // filtered list pages) instead of flashing loading.tsx while re-running the server guard.
    staleTimes: {
      dynamic: 30
    }
  }
};

export default nextConfig;
