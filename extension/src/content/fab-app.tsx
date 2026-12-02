import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { LOGO_MARK_PATH } from '../../../src/assets/icons/logo-mark';
import { HOST_ID } from '../messaging/bridge';
import type { AuthState } from '../shared/types';
import content from '../ui/content.json';
import { useAuthController } from '../ui/use-auth-controller';
import {
  applyFabPosition,
  clampFabPosition,
  defaultFabPosition,
  loadFabPosition,
  saveFabPosition,
  type FabPosition
} from './fab-position';

const STRIP_ID = 'confyde-tracker-strip';
const DRAG_THRESHOLD_PX = 6;

export function FabApp() {
  const { state, error, login } = useAuthController();
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<FabPosition>(defaultFabPosition);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<DragSession | null>(null);
  const positionRef = useRef(position);
  const isSignedOut = state?.status === 'signed-out';
  const dockSide = position.left < window.innerWidth / 2 ? 'start' : 'end';

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useEffect(() => {
    let isCurrent = true;

    void loadFabPosition().then((next) => {
      if (!isCurrent) {
        return;
      }

      setPosition(next);
      applyHostPosition(next);
    });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    applyHostPosition(position);
  }, [position]);

  useEffect(() => {
    function handleResize() {
      const host = document.getElementById(HOST_ID);
      const width = host?.offsetWidth || 52;
      const height = host?.offsetHeight || 52;
      const next = clampFabPosition(position, width, height);
      setPosition(next);
      void saveFabPosition(next);
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [position]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const host = document.getElementById(HOST_ID);

      if (host && event.target instanceof Node && host.contains(event.target)) {
        return;
      }

      setIsOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  function handleFabPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) {
      return;
    }

    const host = document.getElementById(HOST_ID);

    if (!host) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: positionRef.current.left,
      originTop: positionRef.current.top,
      moved: false
    };
  }

  function handleFabPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;

    if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD_PX) {
      return;
    }

    drag.moved = true;
    setIsDragging(true);

    const host = document.getElementById(HOST_ID);
    const width = host?.offsetWidth || 52;
    const height = host?.offsetHeight || 52;
    const next = clampFabPosition(
      {
        left: drag.originLeft + deltaX,
        top: drag.originTop + deltaY
      },
      width,
      height
    );

    positionRef.current = next;
    setPosition(next);
  }

  function handleFabPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    dragRef.current = null;
    setIsDragging(false);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!drag.moved) {
      setIsOpen((open) => !open);
      return;
    }

    void saveFabPosition(positionRef.current);
  }

  function handleFabPointerCancel(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    dragRef.current = null;
    setIsDragging(false);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleLoginClick() {
    void login();
  }

  return (
    <div className='dock' data-side={dockSide} data-dragging={isDragging ? 'true' : 'false'}>
      {isOpen ? <TrackerStrip state={state} error={error} onLogin={handleLoginClick} /> : null}
      <button
        className='fab'
        type='button'
        aria-expanded={isOpen}
        aria-controls={isOpen ? STRIP_ID : undefined}
        aria-label={isOpen ? content.fab.close : content.fab.open}
        data-signed-out={isSignedOut ? 'true' : 'false'}
        data-dragging={isDragging ? 'true' : 'false'}
        onPointerDown={handleFabPointerDown}
        onPointerMove={handleFabPointerMove}
        onPointerUp={handleFabPointerUp}
        onPointerCancel={handleFabPointerCancel}
      >
        <BrandMark />
      </button>
    </div>
  );
}

function applyHostPosition(position: FabPosition) {
  const host = document.getElementById(HOST_ID);

  if (host) {
    applyFabPosition(host, position);
  }
}

function TrackerStrip({ state, error, onLogin }: TrackerStripProps) {
  return (
    <section id={STRIP_ID} className='strip' aria-label={content.fab.region}>
      <StripBody state={state} onLogin={onLogin} />
      {error ? <p className='error'>{error}</p> : null}
    </section>
  );
}

function StripBody({ state, onLogin }: StripBodyProps) {
  if (state === null) {
    return <p className='status'>{content.fab.checking}</p>;
  }

  if (state.status === 'misconfigured') {
    return <p className='status'>{content.fab.misconfigured}</p>;
  }

  if (state.status === 'signed-out') {
    return (
      <>
        <p className='status'>{content.fab.loginHint}</p>
        <button className='login' type='button' onClick={onLogin}>
          {content.fab.login}
        </button>
      </>
    );
  }

  return (
    <>
      <div className='copy'>
        <p className='eyebrow'>{state.email ?? content.popup.signedInAs}</p>
        <p className='status'>{content.fab.notTracking}</p>
      </div>
      <div className='controls'>
        <button type='button' disabled title={content.fab.notTracking}>
          {content.fab.start}
        </button>
        <button type='button' disabled title={content.fab.notTracking}>
          {content.fab.stop}
        </button>
        <button type='button' disabled title={content.fab.notTracking}>
          {content.fab.continue}
        </button>
      </div>
    </>
  );
}

function BrandMark() {
  return (
    <svg width='18' height='21' viewBox='0 0 25 29' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'>
      <path d={LOGO_MARK_PATH} fill='currentColor' />
    </svg>
  );
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  originLeft: number;
  originTop: number;
  moved: boolean;
}

interface TrackerStripProps {
  state: AuthState | null;
  error: string | null;
  onLogin: () => void;
}

interface StripBodyProps {
  state: AuthState | null;
  onLogin: () => void;
}
