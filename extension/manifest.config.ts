import { defineManifest } from '@crxjs/vite-plugin';

export default defineManifest({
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
  host_permissions: [
    'http://*/*',
    'https://*/*',
    'http://localhost:3000/*',
    'http://127.0.0.1:3000/*',
    'http://localhost:54321/*',
    'http://127.0.0.1:54321/*'
  ],
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/fab.iife.tsx'],
      run_at: 'document_idle',
      all_frames: false
    },
    {
      matches: ['http://localhost:3000/*', 'http://127.0.0.1:3000/*'],
      js: ['src/content/auth-bridge.iife.ts'],
      run_at: 'document_start',
      all_frames: false
    }
  ]
});
