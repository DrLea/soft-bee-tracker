import { createRoot } from 'react-dom/client';

import regularFont from '../../../src/assets/fonts/fixel/fixel-regular.woff2';
import semiboldFont from '../../../src/assets/fonts/fixel/fixel-semibold.woff2';
import { HOST_ID } from '../shared/bridge';
import styles from './fab.css?inline';
import { FabApp } from './fab-app';

mountFab();

function mountFab() {
  if (document.getElementById(HOST_ID) || !document.documentElement) {
    return;
  }

  const host = document.createElement('div');
  host.id = HOST_ID;
  pinHost(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `${fontFaces()}\n${styles}`;
  const mount = document.createElement('div');
  mount.className = 'mount';
  shadow.append(style, mount);
  document.documentElement.append(host);
  createRoot(mount).render(<FabApp />);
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
    bottom: '16px',
    right: '16px',
    left: 'auto',
    top: 'auto',
    width: 'max-content',
    height: 'max-content',
    margin: '0',
    padding: '0',
    border: '0',
    background: 'transparent'
  };

  for (const [property, value] of Object.entries(pinned)) {
    host.style.setProperty(property, value, 'important');
  }
}
