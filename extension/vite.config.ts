import { crx } from '@crxjs/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import manifest from './manifest.config';

// CRXJS builds content-script IIFEs in a nested Vite build that only inherits
// `define` from this config. Without an explicit NODE_ENV, React's development
// CJS build stays in the IIFE and throws `process is not defined` at runtime.
const nodeEnv = JSON.stringify(process.env.NODE_ENV ?? 'production');

export default defineConfig({
  define: {
    'process.env.NODE_ENV': nodeEnv
  },
  plugins: [react(), crx({ manifest })]
});
