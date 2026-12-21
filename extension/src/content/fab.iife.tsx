import { createRoot, type Root } from 'react-dom/client';

import regularFont from '../../../src/assets/fonts/fixel/fixel-regular.woff2';
import semiboldFont from '../../../src/assets/fonts/fixel/fixel-semibold.woff2';
import { HOST_ID, SITE_FAB_SELECTOR } from '../messaging/bridge';
import { loadFabVisible, subscribeFabVisible } from '../shared/fab-visibility';
import styles from './fab.css?inline';
import { FabApp } from './fab-app';
import { applyFabPosition, defaultFabPosition } from './fab-position';

let reactRoot: Root | null = null;
let syncTimer: number | null = null;
let removalObserver: MutationObserver | null = null;
let domWatchIntervalId: number | null = null;
let siteFabObserver: IntersectionObserver | null = null;
let observedSiteFab: Element | null = null;
let fabEnabled = false;
let visibilitySettled = false;

void boot();

async function boot() {
  try {
    subscribeFabVisible(applyFabVisibility);
    const visible = await loadFabVisible();

    if (!visibilitySettled) {
      applyFabVisibility(visible);
    }

    window.addEventListener('resize', scheduleSyncFab, { passive: true });
    window.addEventListener('scroll', scheduleSyncFab, { passive: true, capture: true });
  } catch (error) {
    console.error('[soft-bee-tracker] FAB failed to mount', error);
  }
}

function applyFabVisibility(visible: boolean) {
  visibilitySettled = true;
  fabEnabled = visible;

  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
    syncTimer = null;
  }

  try {
    syncDomWatch();
    syncFabWithSite();
  } catch (error) {
    console.error('[soft-bee-tracker] FAB failed to sync', error);
  }
}

function syncFabWithSite() {
  if (!fabEnabled) {
    disconnectSiteFabObserver();
    removeFab();
    return;
  }

  if (isSiteFabOnScreen()) {
    observeSiteFab();
    removeFab();
    return;
  }

  disconnectSiteFabObserver();
  ensureFab();
}

function isSiteFabOnScreen(): boolean {
  const siteFab = document.querySelector(SITE_FAB_SELECTOR);

  if (!(siteFab instanceof HTMLElement)) {
    return false;
  }

  const style = window.getComputedStyle(siteFab);

  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }

  const rect = siteFab.getBoundingClientRect();

  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }

  return rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
}

function observeSiteFab() {
  const siteFab = document.querySelector(SITE_FAB_SELECTOR);

  if (!(siteFab instanceof Element)) {
    disconnectSiteFabObserver();
    return;
  }

  if (siteFab === observedSiteFab && siteFabObserver) {
    return;
  }

  disconnectSiteFabObserver();
  observedSiteFab = siteFab;
  siteFabObserver = new IntersectionObserver(
    () => {
      scheduleSyncFab();
    },
    { threshold: [0, 0.01, 1] }
  );
  siteFabObserver.observe(siteFab);
}

function disconnectSiteFabObserver() {
  siteFabObserver?.disconnect();
  siteFabObserver = null;
  observedSiteFab = null;
}

function removeFab() {
  reactRoot?.unmount();
  reactRoot = null;
  document.getElementById(HOST_ID)?.remove();
}

function ensureFab() {
  if (!fabEnabled || isSiteFabOnScreen()) {
    removeFab();
    return;
  }

  if (document.getElementById(HOST_ID)) {
    return;
  }

  const parent = document.documentElement ?? document.body;

  if (!parent) {
    document.addEventListener('DOMContentLoaded', scheduleSyncFab, { once: true });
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

function syncDomWatch() {
  if (!fabEnabled) {
    stopDomWatch();
    return;
  }

  watchForDomChanges();
}

function stopDomWatch() {
  removalObserver?.disconnect();
  removalObserver = null;

  if (domWatchIntervalId !== null) {
    window.clearInterval(domWatchIntervalId);
    domWatchIntervalId = null;
  }
}

function watchForDomChanges() {
  if (removalObserver || !document.documentElement) {
    return;
  }

  removalObserver = new MutationObserver(scheduleSyncFab);
  removalObserver.observe(document.documentElement, { childList: true, subtree: true });
  domWatchIntervalId = window.setInterval(scheduleSyncFab, 2000);
}

function scheduleSyncFab() {
  if (!fabEnabled || syncTimer !== null) {
    return;
  }

  syncTimer = window.setTimeout(() => {
    syncTimer = null;

    if (!fabEnabled) {
      return;
    }

    try {
      syncFabWithSite();
    } catch (error) {
      console.error('[soft-bee-tracker] FAB failed to sync', error);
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
