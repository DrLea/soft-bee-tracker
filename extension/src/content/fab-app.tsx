import { useEffect, useState } from 'react';

import { HOST_ID } from '../shared/bridge';
import content from '../shared/content.json';
import { useAuthController } from '../shared/use-auth-controller';
import type { AuthState } from '../shared/types';

const STRIP_ID = 'confyde-tracker-strip';

export function FabApp() {
  const { state, error, login } = useAuthController();
  const [isOpen, setIsOpen] = useState(false);
  const isSignedOut = state?.status === 'signed-out';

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

  function handleToggle() {
    setIsOpen((open) => !open);
  }

  function handleLoginClick() {
    void login();
  }

  return (
    <div className='dock'>
      {isOpen ? <TrackerStrip state={state} error={error} onLogin={handleLoginClick} /> : null}
      <button
        className='fab'
        type='button'
        aria-expanded={isOpen}
        aria-controls={isOpen ? STRIP_ID : undefined}
        aria-label={isOpen ? content.fab.close : content.fab.open}
        data-signed-out={isSignedOut ? 'true' : 'false'}
        onClick={handleToggle}
      >
        <PlayMark />
      </button>
    </div>
  );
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

function PlayMark() {
  return (
    <svg width='18' height='18' viewBox='0 0 18 18' aria-hidden='true'>
      <path d='M5 3.5v11l9-5.5-9-5.5z' fill='currentColor' />
    </svg>
  );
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
