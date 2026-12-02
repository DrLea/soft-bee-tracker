import { createRoot, type Root } from 'react-dom/client';

import regularFont from '../../../src/assets/fonts/fixel/fixel-regular.woff2';
import semiboldFont from '../../../src/assets/fonts/fixel/fixel-semibold.woff2';
import { HOST_ID } from '../messaging/bridge';
import styles from './fab.css?inline';
import { FabApp } from './fab-app';
import { applyFabPosition, defaultFabPosition } from './fab-position';

let reactRoot: Root | null = null;
let ensureTimer: number | null = null;
let removalObserver: MutationObserver | null = null;

try {
  ensureFab();
  watchForRemoval();
} catch (error) {
  console.error('[soft-bee-tracker] FAB failed to mount', error);
}

function ensureFab() {
  if (document.getElementById(HOST_ID)) {
    return;
  }

  const parent = document.documentElement ?? document.body;

  if (!parent) {
    document.addEventListener('DOMContentLoaded', ensureFab, { once: true });
    return;
  }

  reactRoot?.unmount();
  reactRoot = null;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('data-soft-bee-tracker', 'fab');
  pinHost(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `${fontFaces()}\n${styles}`;
  const mount = document.createElement('div');
  mount.className = 'mount';
  shadow.append(style, mount);
  parent.append(host);
  reactRoot = createRoot(mount);
  reactRoot.render(<FabApp />);
}

function watchForRemoval() {
  if (removalObserver) {
    return;
  }

  removalObserver = new MutationObserver(scheduleEnsureFab);
  removalObserver.observe(document.documentElement, { childList: true, subtree: true });

  window.setInterval(scheduleEnsureFab, 2000);
}

function scheduleEnsureFab() {
  if (ensureTimer !== null) {
    return;
  }

  ensureTimer = window.setTimeout(() => {
    ensureTimer = null;

    try {
      ensureFab();
    } catch (error) {
      console.error('[soft-bee-tracker] FAB failed to remount', error);
    }
  }, 150);
}

function fontFaces(): string {
  const regular = extensionAsset(regularFont);
  const semibold = extensionAsset(semiboldFont);

  return `@font-face{font-family:Fixel;src:url('${regular}') format('woff2');font-weight:400;font-style:normal;font-display:swap}@font-face{font-family:Fixel;src:url('${semibold}') format('woff2');font-weight:600;font-style:normal;font-display:swap}`;
}

function extensionAsset(assetPath: string): string {
  if (assetPath.startsWith('chrome-extension://')) {
    return assetPath;
  }

  return chrome.runtime.getURL(assetPath.replace(/^\//, ''));
}

function pinHost(host: HTMLElement) {
  const pinned: Record<string, string> = {
    position: 'fixed',
    'z-index': '2147483647',
    width: 'max-content',
    height: 'max-content',
    margin: '0',
    padding: '0',
    border: '0',
    background: 'transparent',
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    'pointer-events': 'auto',
    transform: 'none',
    'clip-path': 'none'
  };

  for (const [property, value] of Object.entries(pinned)) {
    host.style.setProperty(property, value, 'important');
  }

  applyFabPosition(host, defaultFabPosition());
}
