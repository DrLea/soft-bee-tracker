import { useEffect, useState } from 'react';

import { isAuthStateChanged, sendExtensionRequest } from '../messaging/messaging';
import type { AuthState } from '../shared/types';

interface AuthController {
  state: AuthState | null;
  error: string | null;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

export function useAuthController(): AuthController {
  const [state, setState] = useState<AuthState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;

    function apply(next: AuthState) {
      if (!isCurrent) {
        return;
      }

      setState(next);
    }

    function handleMessage(message: unknown) {
      if (!isAuthStateChanged(message)) {
        return;
      }

      apply(message.state);
    }

    chrome.runtime.onMessage.addListener(handleMessage);

    void sendExtensionRequest({ type: 'GET_AUTH_STATE' }).then((response) => {
      if (!isCurrent) {
        return;
      }

      if (!response.ok) {
        setError(response.message);
        return;
      }

      apply(response.state);
    });

    return () => {
      isCurrent = false;
      chrome.runtime.onMessage.removeListener(handleMessage);
    };
  }, []);

  async function login(): Promise<void> {
    setError(null);
    const response = await sendExtensionRequest({ type: 'OPEN_LOGIN' });

    if (!response.ok) {
      setError(response.message);
    }
  }

  async function logout(): Promise<void> {
    setError(null);
    const response = await sendExtensionRequest({ type: 'CLEAR_SESSION' });

    if (!response.ok) {
      setError(response.message);
      return;
    }

    setState(response.state);
  }

  return { state, error, login, logout };
}
