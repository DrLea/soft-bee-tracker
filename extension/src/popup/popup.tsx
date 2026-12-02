import { LOGO_MARK_PATH } from '../../../src/assets/icons/logo-mark';
import { extensionMessages } from '../shared/messages';
import type { AuthState } from '../shared/types';
import content from '../ui/content.json';
import { useAuthController } from '../ui/use-auth-controller';

export function Popup() {
  const { state, error, login, logout } = useAuthController();

  function handleLoginClick() {
    void login();
  }

  function handleLogoutClick() {
    void logout();
  }

  return (
    <main className='popup'>
      <header className='brand'>
        <span className='mark' aria-hidden='true'>
          <svg viewBox='0 0 25 29' fill='none' xmlns='http://www.w3.org/2000/svg'>
            <path d={LOGO_MARK_PATH} fill='currentColor' />
          </svg>
        </span>
        <h1>{content.popup.title}</h1>
      </header>
      <PopupBody state={state} onLogin={handleLoginClick} onLogout={handleLogoutClick} />
      {error ? <p className='error'>{error}</p> : null}
    </main>
  );
}

function PopupBody({ state, onLogin, onLogout }: PopupBodyProps) {
  if (state === null) {
    return <p className='body'>{content.popup.checking}</p>;
  }

  if (state.status === 'misconfigured') {
    return <p className='body'>{extensionMessages.misconfigured}</p>;
  }

  if (state.status === 'signed-out') {
    return (
      <>
        <p className='body'>{content.popup.signedOut}</p>
        <button className='primary' type='button' onClick={onLogin}>
          {content.popup.login}
        </button>
      </>
    );
  }

  return (
    <>
      <p className='eyebrow'>{content.popup.signedInAs}</p>
      <p className='email'>{state.email ?? content.popup.unknownEmail}</p>
      <button className='ghost' type='button' onClick={onLogout}>
        {content.popup.logout}
      </button>
    </>
  );
}

interface PopupBodyProps {
  state: AuthState | null;
  onLogin: () => void;
  onLogout: () => void;
}
