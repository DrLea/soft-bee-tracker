import { useCallback, useEffect, useRef, useState } from 'react';

import { isTrackerStateChanged, sendExtensionRequest } from '../messaging/messaging';
import type { CreateTrackerInput, StartLiveTrackerInput, Tracker, TrackerProject } from '../shared/tracker';
import type { InternalExtensionRequest } from '../shared/types';

interface TrackerController {
  tracker: Tracker | null;
  isLoading: boolean;
  isBusy: boolean;
  error: string | null;
  refresh: (options?: RefreshOptions) => Promise<Tracker | null>;
  loadProjects: () => Promise<TrackerProject[]>;
  start: (input: StartLiveTrackerInput) => Promise<boolean>;
  pause: () => Promise<boolean>;
  resume: () => Promise<boolean>;
  finish: (entry: CreateTrackerInput) => Promise<boolean>;
  discard: () => Promise<boolean>;
  clearError: () => void;
}

interface RefreshOptions {
  silent?: boolean;
}

export function useTrackerController(isSignedIn: boolean): TrackerController {
  const [tracker, setTracker] = useState<Tracker | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trackerRef = useRef<Tracker | null>(null);
  const refreshInFlight = useRef<Promise<Tracker | null> | null>(null);
  const isSignedInRef = useRef(isSignedIn);
  const trackerRevisionRef = useRef(0);

  function applyTracker(next: Tracker | null) {
    trackerRef.current = next;
    setTracker(next);
  }

  function applyTrackerRevision(next: Tracker | null, revision: number) {
    if (revision < trackerRevisionRef.current) {
      return;
    }

    trackerRevisionRef.current = revision;

    if (!isSignedInRef.current) {
      applyTracker(null);
      return;
    }

    applyTracker(next);
  }

  const refresh = useCallback(
    async (options?: RefreshOptions) => {
      if (!isSignedIn) {
        applyTracker(null);
        return null;
      }

      if (refreshInFlight.current) {
        return refreshInFlight.current;
      }

      const silent = Boolean(options?.silent);

      const task = (async () => {
        if (!silent) {
          setIsLoading(true);
        }

        const response = await sendExtensionRequest({ type: 'GET_ACTIVE_TRACKER' });

        if (!silent) {
          setIsLoading(false);
        }

        if (!response.ok) {
          setError(response.message);
          return trackerRef.current;
        }

        if (response.kind !== 'tracker') {
          setError('Unexpected extension response.');
          return trackerRef.current;
        }

        applyTrackerRevision(response.tracker, response.revision);
        return trackerRef.current;
      })();

      refreshInFlight.current = task;

      try {
        return await task;
      } finally {
        refreshInFlight.current = null;
      }
    },
    [isSignedIn]
  );

  useEffect(() => {
    let isCurrent = true;
    isSignedInRef.current = isSignedIn;

    function handleMessage(message: unknown) {
      if (!isTrackerStateChanged(message) || !isCurrent) {
        return;
      }

      applyTrackerRevision(message.tracker, message.revision);
      setIsLoading(false);
    }

    chrome.runtime.onMessage.addListener(handleMessage);

    if (!isSignedIn) {
      applyTracker(null);
      setIsLoading(false);
      setError(null);

      return () => {
        isCurrent = false;
        chrome.runtime.onMessage.removeListener(handleMessage);
      };
    }

    setIsLoading(true);

    void sendExtensionRequest({ type: 'GET_ACTIVE_TRACKER' }).then((response) => {
      if (!isCurrent) {
        return;
      }

      setIsLoading(false);

      if (!response.ok) {
        setError(response.message);
        return;
      }

      if (response.kind !== 'tracker') {
        setError('Unexpected extension response.');
        return;
      }

      applyTrackerRevision(response.tracker, response.revision);
    });

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void refresh({ silent: true });
      }
    }

    function handleWindowFocus() {
      void refresh({ silent: true });
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      isCurrent = false;
      chrome.runtime.onMessage.removeListener(handleMessage);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [isSignedIn, refresh]);

  const loadProjects = useCallback(async () => {
    const response = await sendExtensionRequest({ type: 'GET_PROJECTS' });

    if (!response.ok) {
      throw new Error(response.message);
    }

    if (response.kind !== 'projects') {
      throw new Error('Unexpected extension response.');
    }

    return response.projects;
  }, []);

  const runMutation = useCallback(async (request: InternalExtensionRequest) => {
    setIsBusy(true);
    setError(null);

    const response = await sendExtensionRequest(request);
    setIsBusy(false);

    if (!response.ok) {
      setError(response.message);
      return false;
    }

    if (response.kind === 'tracker') {
      applyTrackerRevision(response.tracker, response.revision);
    }

    return true;
  }, []);

  const start = useCallback(
    (input: StartLiveTrackerInput) => runMutation({ type: 'START_LIVE_TRACKER', input }),
    [runMutation]
  );

  const pause = useCallback(async () => {
    const current = trackerRef.current;

    if (!current) {
      return false;
    }

    return runMutation({ type: 'PAUSE_LIVE_TRACKER', trackerId: current.id });
  }, [runMutation]);

  const resume = useCallback(async () => {
    const current = trackerRef.current;

    if (!current) {
      return false;
    }

    return runMutation({ type: 'RESUME_LIVE_TRACKER', trackerId: current.id });
  }, [runMutation]);

  const finish = useCallback(
    async (entry: CreateTrackerInput) => {
      const current = trackerRef.current;

      if (!current) {
        return false;
      }

      return runMutation({ type: 'FINISH_LIVE_TRACKER', trackerId: current.id, entry });
    },
    [runMutation]
  );

  const discard = useCallback(async () => {
    const current = trackerRef.current;

    if (!current) {
      return false;
    }

    return runMutation({ type: 'DISCARD_LIVE_TRACKER', trackerId: current.id });
  }, [runMutation]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    tracker,
    isLoading,
    isBusy,
    error,
    refresh,
    loadProjects,
    start,
    pause,
    resume,
    finish,
    discard,
    clearError
  };
}
