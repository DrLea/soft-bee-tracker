'use client';

import { startOfMonth } from 'date-fns';
import { useSearchParams } from 'next/navigation';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

import { DayEntries } from '@components/tracker/day-entries/day-entries';
import { LeavePanel } from '@components/tracker/leave-panel/leave-panel';
import { TrackerCalendar } from '@components/tracker/tracker-calendar/tracker-calendar';
import { TrackerSummary } from '@components/tracker/tracker-summary/tracker-summary';
import { TRACKER_GRID_CLASS, TrackerWorkspaceSkeleton } from '@components/tracker/tracker-workspace/tracker-workspace-skeleton';
import { useLiveMinuteNow } from '@/hooks/use-live-minute-now';
import { useMyLeaveAllowances, useMyLeaveRequests } from '@/lib/api/leave';
import { useTrackers } from '@/lib/api/trackers';
import { getApprovedLeaveByDate } from '@/lib/leave/leave-days';
import { isLiveTrackerActive } from '@/lib/tracker/live-tracker';
import { sumMinutesByDate, toDateKey } from '@/lib/tracker/tracker-days';
import { buildTrackerHref, parseTrackerParams, type SummaryPeriod } from '@/lib/tracker/tracker-summary';

export function TrackerWorkspace({ header, isReadOnly }: TrackerWorkspaceProps) {
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);

  if (!isClient) {
    return <TrackerWorkspaceSkeleton header={header} />;
  }

  return <TrackerWorkspaceContent header={header} isReadOnly={isReadOnly} />;
}

function TrackerWorkspaceContent({ header, isReadOnly }: TrackerWorkspaceProps) {
  const searchParams = useSearchParams();
  const [today] = useState(() => new Date());
  const { date: selectedDate, period } = parseTrackerParams(searchParams, today);
  const [visibleMonth, setVisibleMonth] = useState(() => startOfMonth(selectedDate));
  const { data: trackers = [], isLoading, error, refetch } = useTrackers();
  const runningStartDate =
    trackers.find((tracker) => isLiveTrackerActive(tracker) && tracker.liveStatus === 'start')?.startLiveDate ?? null;
  const now = useLiveMinuteNow(runningStartDate);
  const minutesByDate = sumMinutesByDate(trackers, now);
  const leaveRequestsQuery = useMyLeaveRequests();
  const leaveAllowancesQuery = useMyLeaveAllowances();
  const leaveRequests = leaveRequestsQuery.data ?? [];
  const leaveByDate = getApprovedLeaveByDate(leaveRequests);

  function handleSelectDate(date: Date) {
    setVisibleMonth(startOfMonth(date));
    window.history.replaceState(null, '', buildTrackerHref({ date, period }, now));
  }

  function handlePeriodChange(nextPeriod: SummaryPeriod) {
    window.history.replaceState(null, '', buildTrackerHref({ date: selectedDate, period: nextPeriod }, now));
  }

  function handleRetry() {
    void refetch();
  }

  function handleLeaveRetry() {
    void leaveRequestsQuery.refetch();
    void leaveAllowancesQuery.refetch();
  }

  return (
    <div className={TRACKER_GRID_CLASS}>
      <div className='flex min-w-0 flex-col gap-6 lg:self-stretch'>
        {header}
        {/* Sticky on desktop; scrolls inside when the day has more entries than fit on screen */}
        <div className='lg:sticky lg:top-20 lg:-mx-1 lg:max-h-[calc(100svh-6.5rem)] lg:overflow-y-auto lg:px-1'>
          <DayEntries
            selectedDate={selectedDate}
            onSelectDate={handleSelectDate}
            trackers={trackers}
            minutesByDate={minutesByDate}
            leaveByDate={leaveByDate}
            now={now}
            isLoading={isLoading}
            error={error}
            onRetry={handleRetry}
            isReadOnly={isReadOnly}
          />
        </div>
      </div>

      <aside className='grid items-start gap-6 sm:grid-cols-2 lg:flex lg:flex-col lg:items-stretch'>
        <div className='sm:col-span-2'>
          <LeavePanel
            requests={leaveRequests}
            allowances={leaveAllowancesQuery.data ?? []}
            today={now}
            isLoading={leaveRequestsQuery.isLoading || leaveAllowancesQuery.isLoading}
            error={leaveRequestsQuery.error ?? leaveAllowancesQuery.error}
            onRetry={handleLeaveRetry}
            isReadOnly={isReadOnly}
          />
        </div>
        <TrackerSummary
          period={period}
          onPeriodChange={handlePeriodChange}
          trackers={trackers}
          leaveByDate={leaveByDate}
          now={now}
          isLoading={isLoading}
          error={error}
        />
        <TrackerCalendar
          visibleMonth={visibleMonth}
          onVisibleMonthChange={setVisibleMonth}
          selectedDate={toDateKey(selectedDate)}
          onSelectDate={handleSelectDate}
          minutesByDate={minutesByDate}
          isLoading={isLoading}
          hasError={Boolean(error)}
        />
      </aside>
    </div>
  );
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function getClientSnapshot(): boolean {
  return true;
}

function getServerSnapshot(): boolean {
  return false;
}

interface TrackerWorkspaceProps {
  header: ReactNode;
  isReadOnly: boolean;
}
