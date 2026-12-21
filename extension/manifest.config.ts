import { defineManifest } from '@crxjs/vite-plugin';
import { loadEnv } from 'vite';

export default defineManifest(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const appOrigin = (env.VITE_APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '');
  const supabaseOrigin = (() => {
    try {
      return new URL(env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321').origin;
    } catch {
      return 'http://127.0.0.1:54321';
    }
  })();

  const authBridgeMatches =
    appOrigin === 'http://localhost:3000' || appOrigin === 'http://127.0.0.1:3000'
      ? ['http://localhost:3000/*', 'http://127.0.0.1:3000/*']
      : [`${appOrigin}/*`];

  return {
    manifest_version: 3,
    name: 'Soft Bee Tracker',
    description: 'Track time from any page.',
    version: '0.1.0',
    action: {
      default_popup: 'src/popup/index.html',
      default_title: 'Soft Bee Tracker',
      default_icon: {
        '16': 'icons/icon-16.png',
        '32': 'icons/icon-32.png'
      }
    },
    icons: {
      '16': 'icons/icon-16.png',
      '32': 'icons/icon-32.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png'
    },
    background: {
      service_worker: 'src/background/index.ts',
      type: 'module'
    },
    permissions: ['storage', 'tabs', 'alarms'],
    host_permissions: ['http://*/*', 'https://*/*', `${appOrigin}/*`, `${supabaseOrigin}/*`],
    // The auth page sends the session with chrome.runtime.sendMessage. Path is checked
    // in the worker: login client-navigates to /extension/auth, so the match stays origin-wide.
    externally_connectable: {
      matches: authBridgeMatches
    },
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['src/content/fab.iife.tsx'],
        run_at: 'document_idle',
        all_frames: false
      },
      // all_frames stays false. This page mints a grant on load, so an iframe of it must not get the bridge.
      {
        matches: authBridgeMatches,
        js: ['src/content/auth-bridge-id.iife.ts'],
        run_at: 'document_start',
        all_frames: false
      },
      {
        matches: authBridgeMatches,
        js: ['src/content/auth-bridge-main.iife.ts'],
        run_at: 'document_start',
        world: 'MAIN',
        all_frames: false
      }
    ]
  };
});
