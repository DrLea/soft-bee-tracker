import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';

import { LOGO_MARK_PATH } from '../../../src/assets/icons/logo-mark';
import { formatDuration, formatStopwatch, formatText, formatTimerLabel, getLiveElapsedSeconds } from '../lib/live-tracker';
import { signedInLabel } from '../shared/display-name';
import { extensionMessages } from '../shared/messages';
import type { CreateTrackerInput, StartLiveTrackerInput, Tracker, TrackerProject } from '../shared/tracker';
import type { AuthState } from '../shared/types';
import content from '../ui/content.json';
import { useAuthController } from '../ui/use-auth-controller';
import { useFabVisible } from '../ui/use-fab-visibility';
import { useNow } from '../ui/use-now';
import { useTrackerController } from '../ui/use-tracker-controller';
import { ConfirmDialog } from '../content/confirm-dialog';
import { FinishTrackerDialog } from '../content/finish-tracker-dialog';
import { StartTrackerDialog } from '../content/start-tracker-dialog';

type PopupDialog = 'finish' | 'reset' | 'start';

export function Popup() {
  const { state, error: authError, login, logout } = useAuthController({ verify: true });
  const isSignedIn = state?.status === 'signed-in';
  const tracker = useTrackerController(Boolean(isSignedIn));
  const [dialog, setDialog] = useState<PopupDialog | null>(null);
  const [finishOpenedAt, setFinishOpenedAt] = useState(0);
  const error = authError ?? tracker.error;
  const activeTracker = tracker.tracker;

  if (dialog && !canKeepDialog(dialog, Boolean(isSignedIn), activeTracker)) {
    setDialog(null);
  }

  function handleLoginClick() {
    void login();
  }

  function handleLogoutClick() {
    void logout();
  }

  function handleDialogClose() {
    if (!tracker.isBusy) {
      setDialog(null);
    }
  }

  async function handleStartOpen() {
    tracker.clearError();
    const active = await tracker.refresh({ silent: true });

    if (active) {
      return;
    }

    setDialog('start');
  }

  function handleStartClick() {
    void handleStartOpen();
  }

  async function handleStart(input: StartLiveTrackerInput) {
    const active = await tracker.refresh({ silent: true });

    if (active) {
      setDialog(null);
      return false;
    }

    return tracker.start(input);
  }

  function handlePauseResumeClick() {
    void (async () => {
      const active = await tracker.refresh({ silent: true });

      if (!active) {
        return;
      }

      if (active.liveStatus === 'start') {
        await tracker.pause();
        return;
      }

      if (active.liveStatus === 'pause') {
        await tracker.resume();
      }
    })();
  }

  function handleStopClick() {
    void (async () => {
      tracker.clearError();
      const active = await tracker.refresh({ silent: true });

      if (!active) {
        return;
      }

      setFinishOpenedAt(Date.now());
      setDialog('finish');
    })();
  }

  function handleResetClick() {
    void (async () => {
      tracker.clearError();
      const active = await tracker.refresh({ silent: true });

      if (!active) {
        return;
      }

      setDialog('reset');
    })();
  }

  async function handleFinish(entry: CreateTrackerInput) {
    const active = await tracker.refresh({ silent: true });

    if (!active) {
      setDialog(null);
      return false;
    }

    return tracker.finish(entry);
  }

  function handleResetConfirm() {
    void (async () => {
      const active = await tracker.refresh({ silent: true });

      if (!active) {
        setDialog(null);
        return;
      }

      const didDiscard = await tracker.discard();

      if (didDiscard) {
        setDialog(null);
      }
    })();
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
      <PopupBody
        state={state}
        dialog={dialog}
        finishOpenedAt={finishOpenedAt}
        tracker={tracker.tracker}
        isLoadingTracker={tracker.isLoading}
        isBusy={tracker.isBusy}
        loadProjects={tracker.loadProjects}
        onLogin={handleLoginClick}
        onLogout={handleLogoutClick}
        onStart={handleStartClick}
        onPauseResume={handlePauseResumeClick}
        onStop={handleStopClick}
        onReset={handleResetClick}
        onDialogClose={handleDialogClose}
        onStartSubmit={handleStart}
        onFinish={handleFinish}
        onResetConfirm={handleResetConfirm}
      />
      {error ? <p className='error'>{error}</p> : null}
      <FabVisibilityToggle />
    </main>
  );
}

function LinkButton({ children, onClick }: LinkButtonProps) {
  return (
    <button className='link-button' type='button' onClick={onClick}>
      {children}
    </button>
  );
}

function FabVisibilityToggle() {
  const { visible, setFabVisible } = useFabVisible();

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setFabVisible(event.currentTarget.checked);
  }

  return (
    <label className='toggle'>
      <span>{content.popup.showButton}</span>
      <input className='checkbox' type='checkbox' checked={visible === true} disabled={visible === null} onChange={handleChange} />
    </label>
  );
}

function PopupBody({
  state,
  dialog,
  finishOpenedAt,
  tracker,
  isLoadingTracker,
  isBusy,
  loadProjects,
  onLogin,
  onLogout,
  onStart,
  onPauseResume,
  onStop,
  onReset,
  onDialogClose,
  onStartSubmit,
  onFinish,
  onResetConfirm
}: PopupBodyProps) {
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
        <LinkButton onClick={onLogin}>{content.popup.login}</LinkButton>
      </>
    );
  }

  return (
    <>
      <div className='session'>
        <div className='session-copy'>
          <p className='eyebrow'>{content.popup.signedInAs}</p>
          <p className='email'>{signedInLabel(state, content.popup.unknownEmail)}</p>
        </div>
        <LinkButton onClick={onLogout}>{content.popup.logout}</LinkButton>
      </div>
      {dialog ? (
        <PopupDialogs
          dialog={dialog}
          finishOpenedAt={finishOpenedAt}
          tracker={tracker}
          isBusy={isBusy}
          loadProjects={loadProjects}
          onClose={onDialogClose}
          onStart={onStartSubmit}
          onFinish={onFinish}
          onResetConfirm={onResetConfirm}
        />
      ) : (
        <TrackerActions
          tracker={tracker}
          isLoading={isLoadingTracker}
          isBusy={isBusy}
          loadProjects={loadProjects}
          onStart={onStart}
          onPauseResume={onPauseResume}
          onStop={onStop}
          onReset={onReset}
        />
      )}
    </>
  );
}

function TrackerActions({ tracker, isLoading, isBusy, loadProjects, onStart, onPauseResume, onStop, onReset }: TrackerActionsProps) {
  if (isLoading && !tracker) {
    return <p className='body'>{content.popup.loadingTracker}</p>;
  }

  if (!tracker) {
    return (
      <section className='tracker-card' data-mode='idle' aria-label={content.fab.region}>
        <p className='status'>{content.popup.notTracking}</p>
        <button className='primary-action' type='button' disabled={isBusy} onClick={onStart}>
          {content.popup.start}
        </button>
      </section>
    );
  }

  return (
    <LiveCard
      tracker={tracker}
      isBusy={isBusy}
      loadProjects={loadProjects}
      onPauseResume={onPauseResume}
      onStop={onStop}
      onReset={onReset}
    />
  );
}

function LiveCard({ tracker, isBusy, loadProjects, onPauseResume, onStop, onReset }: LiveCardProps) {
  const isRunning = tracker.liveStatus === 'start';
  const now = useNow(isRunning);
  const elapsedSeconds = getLiveElapsedSeconds(tracker, now);
  const projectName = useProjectName(tracker.projectId, loadProjects);
  const title = tracker.description?.trim() || projectName;

  return (
    <section className='tracker-card' data-mode='live' aria-label={content.liveWidget.label}>
      <button
        className='icon-button accent'
        type='button'
        aria-label={isRunning ? content.liveWidget.pause : content.liveWidget.resume}
        title={isRunning ? content.liveWidget.pause : content.liveWidget.resume}
        disabled={isBusy}
        onClick={onPauseResume}
      >
        {isRunning ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className='live-meta'>
        <span className='live-name'>
          <span className='pulse' data-running={isRunning ? 'true' : 'false'} aria-hidden='true' />
          <span className='project' title={title}>
            {projectName}
          </span>
        </span>
        <span
          className='timer'
          role='timer'
          aria-label={isRunning ? content.liveWidget.elapsed : content.liveWidget.pausedAt}
          title={formatStopwatch(elapsedSeconds)}
          data-running={isRunning ? 'true' : 'false'}
        >
          {formatTimerLabel(elapsedSeconds)}
        </span>
      </div>
      <div className='live-actions'>
        <button
          className='icon-button accent'
          type='button'
          aria-label={content.liveWidget.stopAndSave}
          title={content.liveWidget.stopAndSave}
          disabled={isBusy}
          onClick={onStop}
        >
          <CheckIcon />
        </button>
        <button
          className='icon-button danger'
          type='button'
          aria-label={content.liveWidget.discardLabel}
          title={content.popup.reset}
          disabled={isBusy}
          onClick={onReset}
        >
          <CloseIcon />
        </button>
      </div>
    </section>
  );
}

function PopupDialogs({
  dialog,
  finishOpenedAt,
  tracker,
  isBusy,
  loadProjects,
  onClose,
  onStart,
  onFinish,
  onResetConfirm
}: PopupDialogsProps) {
  if (dialog === 'start') {
    return <StartTrackerDialog isBusy={isBusy} loadProjects={loadProjects} onClose={onClose} onStart={onStart} />;
  }

  if (dialog === 'finish' && tracker) {
    return (
      <FinishTrackerDialog
        key={finishOpenedAt}
        tracker={tracker}
        isBusy={isBusy}
        loadProjects={loadProjects}
        onClose={onClose}
        onFinish={onFinish}
      />
    );
  }

  if (dialog === 'reset' && tracker) {
    return <ResetConfirm tracker={tracker} loadProjects={loadProjects} isBusy={isBusy} onConfirm={onResetConfirm} onClose={onClose} />;
  }

  return null;
}

function ResetConfirm({ tracker, loadProjects, isBusy, onConfirm, onClose }: ResetConfirmProps) {
  const isRunning = tracker.liveStatus === 'start';
  const now = useNow(isRunning);
  const elapsedSeconds = getLiveElapsedSeconds(tracker, now);
  const projectName = useProjectName(tracker.projectId, loadProjects);
  const description =
    tracker.durationMinutes > 0
      ? formatText(content.liveWidget.discardDialog.resumedDescription, { duration: formatDuration(tracker.durationMinutes) })
      : formatText(content.liveWidget.discardDialog.newDescription, {
          duration: formatTimerLabel(elapsedSeconds),
          project: projectName
        });

  return (
    <ConfirmDialog
      title={content.liveWidget.discardDialog.title}
      description={description}
      confirmLabel={content.popup.reset}
      cancelLabel={content.liveWidget.discardDialog.cancelButton}
      isBusy={isBusy}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

function PauseIcon() {
  return (
    <svg width='20' height='20' viewBox='0 0 24 24' fill='currentColor' aria-hidden='true'>
      <rect x='6' y='5' width='4' height='14' rx='1' />
      <rect x='14' y='5' width='4' height='14' rx='1' />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width='20' height='20' viewBox='0 0 24 24' fill='currentColor' aria-hidden='true'>
      <path d='M8.5 5.8c0-.9 1-1.4 1.7-.9l9 5.7c.7.4.7 1.4 0 1.8l-9 5.7c-.7.5-1.7 0-1.7-.9V5.8Z' />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width='20'
      height='20'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      <path d='M20 6 9 17l-5-5' />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width='20'
      height='20'
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='2'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      <path d='M18 6 6 18' />
      <path d='m6 6 12 12' />
    </svg>
  );
}

function canKeepDialog(dialog: PopupDialog, isSignedIn: boolean, activeTracker: Tracker | null): boolean {
  if (!isSignedIn) {
    return false;
  }

  if (dialog === 'start') {
    return !activeTracker;
  }

  return Boolean(activeTracker);
}

function useProjectName(projectId: string, loadProjects: () => Promise<TrackerProject[]>): string {
  const [projectName, setProjectName] = useState(content.fallbackProjectName);

  useEffect(() => {
    let isCurrent = true;

    void loadProjects()
      .then((projects) => {
        if (!isCurrent) {
          return;
        }

        const project = projects.find((item) => item.id === projectId);
        setProjectName(project?.name ?? content.fallbackProjectName);
      })
      .catch(() => {
        if (isCurrent) {
          setProjectName(content.fallbackProjectName);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [loadProjects, projectId]);

  return projectName;
}

interface LinkButtonProps {
  children: ReactNode;
  onClick: () => void;
}

interface PopupBodyProps {
  state: AuthState | null;
  dialog: PopupDialog | null;
  finishOpenedAt: number;
  tracker: Tracker | null;
  isLoadingTracker: boolean;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onLogin: () => void;
  onLogout: () => void;
  onStart: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  onReset: () => void;
  onDialogClose: () => void;
  onStartSubmit: (input: StartLiveTrackerInput) => Promise<boolean>;
  onFinish: (entry: CreateTrackerInput) => Promise<boolean>;
  onResetConfirm: () => void;
}

interface TrackerActionsProps {
  tracker: Tracker | null;
  isLoading: boolean;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onStart: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  onReset: () => void;
}

interface LiveCardProps {
  tracker: Tracker;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onPauseResume: () => void;
  onStop: () => void;
  onReset: () => void;
}

interface PopupDialogsProps {
  dialog: PopupDialog;
  finishOpenedAt: number;
  tracker: Tracker | null;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onClose: () => void;
  onStart: (input: StartLiveTrackerInput) => Promise<boolean>;
  onFinish: (entry: CreateTrackerInput) => Promise<boolean>;
  onResetConfirm: () => void;
}

interface ResetConfirmProps {
  tracker: Tracker;
  loadProjects: () => Promise<TrackerProject[]>;
  isBusy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}
