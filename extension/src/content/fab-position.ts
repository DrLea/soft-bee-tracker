export interface FabPosition {
  left: number;
  top: number;
}

const STORAGE_KEY = 'soft-bee-fab-position';
const FAB_SIZE = 52;
const EDGE_GAP = 16;
const DEFAULT_BOTTOM_OFFSET = 88;

export function defaultFabPosition(): FabPosition {
  return clampFabPosition(
    {
      left: window.innerWidth - EDGE_GAP - FAB_SIZE,
      top: window.innerHeight - DEFAULT_BOTTOM_OFFSET - FAB_SIZE
    },
    FAB_SIZE,
    FAB_SIZE
  );
}

/**
 * Keep the FAB on the page perimeter only: left/right/top/bottom rails
 * that are one FAB-size wide (plus EDGE_GAP inset from the viewport).
 */
export function clampFabPosition(position: FabPosition, width: number, height: number): FabPosition {
  const minLeft = EDGE_GAP;
  const minTop = EDGE_GAP;
  const maxLeft = Math.max(EDGE_GAP, window.innerWidth - width - EDGE_GAP);
  const maxTop = Math.max(EDGE_GAP, window.innerHeight - height - EDGE_GAP);

  const left = Math.min(Math.max(minLeft, position.left), maxLeft);
  const top = Math.min(Math.max(minTop, position.top), maxTop);

  const distLeft = left - minLeft;
  const distRight = maxLeft - left;
  const distTop = top - minTop;
  const distBottom = maxTop - top;
  const nearest = Math.min(distLeft, distRight, distTop, distBottom);

  if (nearest === distLeft) {
    return { left: minLeft, top };
  }

  if (nearest === distRight) {
    return { left: maxLeft, top };
  }

  if (nearest === distTop) {
    return { left, top: minTop };
  }

  return { left, top: maxTop };
}

export async function loadFabPosition(): Promise<FabPosition> {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const value = stored[STORAGE_KEY];

    if (!isFabPosition(value)) {
      return defaultFabPosition();
    }

    return clampFabPosition(value, FAB_SIZE, FAB_SIZE);
  } catch {
    return defaultFabPosition();
  }
}

export async function saveFabPosition(position: FabPosition): Promise<void> {
  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: position });
  } catch {
    // Persistence is best-effort; dragging still works for the session.
  }
}

export function applyFabPosition(host: HTMLElement, position: FabPosition): void {
  host.style.setProperty('left', `${Math.round(position.left)}px`, 'important');
  host.style.setProperty('top', `${Math.round(position.top)}px`, 'important');
  host.style.setProperty('right', 'auto', 'important');
  host.style.setProperty('bottom', 'auto', 'important');
}

function isFabPosition(value: unknown): value is FabPosition {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return typeof record.left === 'number' && Number.isFinite(record.left) && typeof record.top === 'number' && Number.isFinite(record.top);
}
