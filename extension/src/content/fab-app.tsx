import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { LOGO_MARK_PATH } from '../../../src/assets/icons/logo-mark';
import { formatDuration, formatStopwatch, formatText, formatTimerLabel, getLiveElapsedSeconds } from '../lib/live-tracker';
import { HOST_ID } from '../messaging/bridge';
import { signedInLabel } from '../shared/display-name';
import { saveFabVisible } from '../shared/fab-visibility';
import type { CreateTrackerInput, StartLiveTrackerInput, Tracker, TrackerProject } from '../shared/tracker';
import type { AuthState } from '../shared/types';
import content from '../ui/content.json';
import { useAuthController } from '../ui/use-auth-controller';
import { useNow } from '../ui/use-now';
import { useTrackerController } from '../ui/use-tracker-controller';
import { ConfirmDialog } from './confirm-dialog';
import {
  applyFabPosition,
  clampFabPosition,
  defaultFabAnchor,
  defaultFabPosition,
  fromFabAnchor,
  loadFabAnchor,
  saveFabPosition,
  subscribeFabAnchor,
  toFabAnchor,
  type FabPosition,
  type FabPositionAnchor
} from './fab-position';
import { FinishTrackerDialog } from './finish-tracker-dialog';
import { StartTrackerDialog } from './start-tracker-dialog';

const STRIP_ID = 'soft-bee-tracker-strip';
const HIDE_NOTE_ID = 'soft-bee-tracker-hide-note';
const DRAG_THRESHOLD_PX = 6;

export function FabApp() {
  const { state, error: authError, login } = useAuthController({ verify: true });
  const isSignedIn = state?.status === 'signed-in';
  const tracker = useTrackerController(Boolean(isSignedIn));
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<FabPosition>(defaultFabPosition);
  const [isDragging, setIsDragging] = useState(false);
  const [isStartOpen, setIsStartOpen] = useState(false);
  const [isFinishOpen, setIsFinishOpen] = useState(false);
  const [finishOpenedAt, setFinishOpenedAt] = useState(0);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const dragRef = useRef<DragSession | null>(null);
  const positionRef = useRef(position);
  const anchorRef = useRef<FabPositionAnchor>(defaultFabAnchor());
  const isSignedOut = state?.status === 'signed-out';
  const dockSide = position.left < window.innerWidth / 2 ? 'start' : 'end';
  const stripError = authError ?? tracker.error;

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useEffect(() => {
    let isCurrent = true;

    function applyGlobalAnchor(anchor: FabPositionAnchor) {
      const host = document.getElementById(HOST_ID);
      const width = host?.offsetWidth || 52;
      const height = host?.offsetHeight || 52;
      anchorRef.current = anchor;
      const placed = fromFabAnchor(anchor, width, height);
      positionRef.current = placed;
      setPosition(placed);
      applyHostPosition(placed);
    }

    void loadFabAnchor().then((anchor) => {
      if (!isCurrent) {
        return;
      }

      applyGlobalAnchor(anchor);
    });

    const unsubscribe = subscribeFabAnchor((anchor) => {
      if (!isCurrent || dragRef.current) {
        return;
      }

      applyGlobalAnchor(anchor);
    });

    return () => {
      isCurrent = false;
      unsubscribe();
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
      // Same global edge anchor on every viewport — never rewrite storage here.
      const next = fromFabAnchor(anchorRef.current, width, height);
      positionRef.current = next;
      setPosition(next);
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!isOpen || isStartOpen || isFinishOpen || isDiscardOpen) {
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
  }, [isOpen, isStartOpen, isFinishOpen, isDiscardOpen]);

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
      const nextOpen = !isOpen;
      setIsOpen(nextOpen);

      if (nextOpen && isSignedIn) {
        void tracker.refresh({ silent: true });
      }

      return;
    }

    const host = document.getElementById(HOST_ID);
    const width = host?.offsetWidth || 52;
    const height = host?.offsetHeight || 52;
    anchorRef.current = toFabAnchor(positionRef.current, width, height);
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

  async function handleStartOpen() {
    tracker.clearError();
    const active = await tracker.refresh({ silent: true });

    if (active) {
      return;
    }

    setIsStartOpen(true);
  }

  function handleStartClose() {
    setIsStartOpen(false);
  }

  async function handleStart(input: StartLiveTrackerInput) {
    const active = await tracker.refresh({ silent: true });

    if (active) {
      setIsStartOpen(false);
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
      setIsFinishOpen(true);
    })();
  }

  function handleFinishClose() {
    setIsFinishOpen(false);
  }

  async function handleFinish(entry: CreateTrackerInput) {
    const active = await tracker.refresh({ silent: true });

    if (!active) {
      setIsFinishOpen(false);
      return false;
    }

    return tracker.finish(entry);
  }

  function handleDiscardClick() {
    void (async () => {
      const active = await tracker.refresh({ silent: true });

      if (!active) {
        return;
      }

      setIsDiscardOpen(true);
    })();
  }

  function handleDiscardClose() {
    setIsDiscardOpen(false);
  }

  function handleDiscardConfirm() {
    void (async () => {
      const active = await tracker.refresh({ silent: true });

      if (!active) {
        setIsDiscardOpen(false);
        return;
      }

      const didDiscard = await tracker.discard();

      if (didDiscard) {
        setIsDiscardOpen(false);
      }
    })();
  }

  function handleStartOpenClick() {
    void handleStartOpen();
  }

  function handleHideClick() {
    void saveFabVisible(false).catch(() => {
      // The button stays visible when extension storage rejects the write.
    });
  }

  return (
    <div className='dock' data-side={dockSide} data-dragging={isDragging ? 'true' : 'false'}>
      {isOpen ? (
        <TrackerStrip
          state={state}
          error={stripError}
          tracker={tracker.tracker}
          isLoadingTracker={tracker.isLoading}
          isBusy={tracker.isBusy}
          loadProjects={tracker.loadProjects}
          onLogin={handleLoginClick}
          onStart={handleStartOpenClick}
          onPauseResume={handlePauseResumeClick}
          onStop={handleStopClick}
          onDiscard={handleDiscardClick}
          onHide={handleHideClick}
        />
      ) : null}
      <button
        className='fab'
        type='button'
        aria-expanded={isOpen}
        aria-controls={isOpen ? STRIP_ID : undefined}
        aria-label={isOpen ? content.fab.close : content.fab.open}
        data-signed-out={isSignedOut ? 'true' : 'false'}
        data-dragging={isDragging ? 'true' : 'false'}
        data-tracking={tracker.tracker ? 'true' : 'false'}
        data-open={isOpen ? 'true' : 'false'}
        onPointerDown={handleFabPointerDown}
        onPointerMove={handleFabPointerMove}
        onPointerUp={handleFabPointerUp}
        onPointerCancel={handleFabPointerCancel}
      >
        <span className='fab-mark' aria-hidden='true'>
          <BrandMark />
        </span>
        <FabArrow />
      </button>

      {isStartOpen ? (
        <StartTrackerDialog isBusy={tracker.isBusy} loadProjects={tracker.loadProjects} onClose={handleStartClose} onStart={handleStart} />
      ) : null}

      {finishOpenedAt > 0 && tracker.tracker && isFinishOpen ? (
        <FinishTrackerDialog
          key={finishOpenedAt}
          tracker={tracker.tracker}
          isBusy={tracker.isBusy}
          loadProjects={tracker.loadProjects}
          onClose={handleFinishClose}
          onFinish={handleFinish}
        />
      ) : null}

      {isDiscardOpen && tracker.tracker ? (
        <DiscardConfirm
          tracker={tracker.tracker}
          loadProjects={tracker.loadProjects}
          isBusy={tracker.isBusy}
          onConfirm={handleDiscardConfirm}
          onClose={handleDiscardClose}
        />
      ) : null}
    </div>
  );
}

function applyHostPosition(position: FabPosition) {
  const host = document.getElementById(HOST_ID);

  if (host) {
    applyFabPosition(host, position);
  }
}

function TrackerStrip({
  state,
  error,
  tracker,
  isLoadingTracker,
  isBusy,
  loadProjects,
  onLogin,
  onStart,
  onPauseResume,
  onStop,
  onDiscard,
  onHide
}: TrackerStripProps) {
  const isLive = Boolean(tracker) && state?.status === 'signed-in' && !isLoadingTracker;

  return (
    <section id={STRIP_ID} className='strip' data-mode={isLive ? 'live' : 'idle'} aria-label={content.fab.region}>
      <div className='strip-main'>
        <StripBody
          state={state}
          tracker={tracker}
          isLoadingTracker={isLoadingTracker}
          isBusy={isBusy}
          loadProjects={loadProjects}
          onLogin={onLogin}
          onStart={onStart}
          onPauseResume={onPauseResume}
          onStop={onStop}
          onDiscard={onDiscard}
        />
        <button
          className='hide-fab'
          type='button'
          title={isLive ? undefined : content.fab.hideHint}
          aria-describedby={isLive ? HIDE_NOTE_ID : undefined}
          onClick={onHide}
        >
          {content.fab.hide}
        </button>
      </div>
      {error ? <p className='error'>{error}</p> : null}
    </section>
  );
}

function StripBody({
  state,
  tracker,
  isLoadingTracker,
  isBusy,
  loadProjects,
  onLogin,
  onStart,
  onPauseResume,
  onStop,
  onDiscard
}: StripBodyProps) {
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

  if (isLoadingTracker) {
    return <p className='status'>{content.fab.loadingTracker}</p>;
  }

  if (tracker) {
    return (
      <ActiveTrackerStrip
        tracker={tracker}
        isBusy={isBusy}
        loadProjects={loadProjects}
        onPauseResume={onPauseResume}
        onStop={onStop}
        onDiscard={onDiscard}
      />
    );
  }

  return (
    <>
      <div className='copy'>
        <p className='eyebrow'>{signedInLabel(state, content.popup.signedInAs)}</p>
        <p className='status'>{content.fab.notTracking}</p>
      </div>
      <div className='controls'>
        <button type='button' className='primary-action' disabled={isBusy} onClick={onStart}>
          {content.fab.start}
        </button>
      </div>
    </>
  );
}

function ActiveTrackerStrip({ tracker, isBusy, onPauseResume, onStop, onDiscard, loadProjects }: ActiveTrackerStripProps) {
  const isRunning = tracker.liveStatus === 'start';
  const now = useNow(isRunning);
  const elapsedSeconds = getLiveElapsedSeconds(tracker, now);
  const projectName = useProjectName(tracker.projectId, loadProjects);
  const title = tracker.description?.trim() || projectName;

  return (
    <div className='live-card' aria-label={content.liveWidget.label}>
      <button
        type='button'
        className='icon-button accent'
        aria-label={isRunning ? content.liveWidget.pause : content.liveWidget.resume}
        title={isRunning ? content.liveWidget.pause : content.liveWidget.resume}
        disabled={isBusy}
        onClick={onPauseResume}
      >
        {isRunning ? <PauseIcon /> : <PlayIcon />}
      </button>

      <div className='live-meta'>
        <span className='live-project'>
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
          type='button'
          className='icon-button accent'
          aria-label={content.liveWidget.stopAndSave}
          title={content.liveWidget.stopAndSave}
          disabled={isBusy}
          onClick={onStop}
        >
          <CheckIcon />
        </button>
        <button
          type='button'
          className='icon-button danger'
          aria-label={content.liveWidget.discardLabel}
          title={content.fab.discard}
          disabled={isBusy}
          onClick={onDiscard}
        >
          <CloseIcon />
        </button>
      </div>
    </div>
  );
}

function DiscardConfirm({ tracker, loadProjects, isBusy, onConfirm, onClose }: DiscardConfirmProps) {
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
      confirmLabel={content.liveWidget.discardDialog.confirmButton}
      cancelLabel={content.liveWidget.discardDialog.cancelButton}
      isBusy={isBusy}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

function BrandMark() {
  return (
    <svg className='fab-logo' width='18' height='21' viewBox='0 0 25 29' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'>
      <path d={LOGO_MARK_PATH} fill='currentColor' />
    </svg>
  );
}

function FabArrow() {
  return (
    <svg className='fab-arrow' width='24' height='24' viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'>
      <circle cx='12' cy='12' r='10' fill='#c3ff00' />
      <circle className='fab-arrow-ring' cx='12' cy='12' r='11' fill='none' stroke='currentColor' strokeWidth='2' />
      {/* 80° spark: 24° white head + long white→black tail */}
      <g className='fab-arrow-spark'>
        <circle
          cx='12'
          cy='12'
          r='11'
          fill='none'
          stroke='#1b1c23'
          strokeWidth='2'
          strokeLinecap='butt'
          pathLength='360'
          strokeDasharray='80 280'
        />
        <circle
          cx='12'
          cy='12'
          r='11'
          fill='none'
          stroke='#4a4b52'
          strokeWidth='2'
          strokeLinecap='butt'
          pathLength='360'
          strokeDasharray='64 296'
          strokeDashoffset='-8'
        />
        <circle
          cx='12'
          cy='12'
          r='11'
          fill='none'
          stroke='#6e6f76'
          strokeWidth='2'
          strokeLinecap='butt'
          pathLength='360'
          strokeDasharray='52 308'
          strokeDashoffset='-16'
        />
        <circle
          cx='12'
          cy='12'
          r='11'
          fill='none'
          stroke='#9a9ba1'
          strokeWidth='2'
          strokeLinecap='butt'
          pathLength='360'
          strokeDasharray='40 320'
          strokeDashoffset='-28'
        />
        <circle
          cx='12'
          cy='12'
          r='11'
          fill='none'
          stroke='#d0d1d5'
          strokeWidth='2'
          strokeLinecap='butt'
          pathLength='360'
          strokeDasharray='32 328'
          strokeDashoffset='-40'
        />
        <circle
          cx='12'
          cy='12'
          r='11'
          fill='none'
          stroke='#ffffff'
          strokeWidth='2'
          strokeLinecap='round'
          pathLength='360'
          strokeDasharray='24 336'
          strokeDashoffset='-56'
        />
      </g>
      <path d='M9.4 7.4c0-.65.72-1.05 1.24-.7l5.7 3.85c.5.33.5 1.06 0 1.4l-5.7 3.85c-.52.35-1.24-.05-1.24-.7V7.4Z' fill='#1b1c23' />
    </svg>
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
        if (!isCurrent) {
          return;
        }

        setProjectName(content.fallbackProjectName);
      });

    return () => {
      isCurrent = false;
    };
  }, [loadProjects, projectId]);

  return projectName;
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
  tracker: Tracker | null;
  isLoadingTracker: boolean;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onLogin: () => void;
  onStart: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  onDiscard: () => void;
  onHide: () => void;
}

interface StripBodyProps {
  state: AuthState | null;
  tracker: Tracker | null;
  isLoadingTracker: boolean;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onLogin: () => void;
  onStart: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  onDiscard: () => void;
}

interface ActiveTrackerStripProps {
  tracker: Tracker;
  isBusy: boolean;
  loadProjects: () => Promise<TrackerProject[]>;
  onPauseResume: () => void;
  onStop: () => void;
  onDiscard: () => void;
}

interface DiscardConfirmProps {
  tracker: Tracker;
  loadProjects: () => Promise<TrackerProject[]>;
  isBusy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}
