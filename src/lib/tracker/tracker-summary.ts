import { endOfMonth, endOfWeek, isValid, parseISO, startOfMonth, startOfWeek } from 'date-fns';

import { ROUTES } from '@/constants';
import type { Tracker } from '@/lib/api/trackers/types';
import { getTrackerMinutes, toDateKey } from '@/lib/tracker/tracker-days';

export function getPeriodRange(date: Date, period: SummaryPeriod): DateKeyRange {
  if (period === 'day') {
    const key = toDateKey(date);

    return { start: key, end: key };
  }

  if (period === 'week') {
    return { start: toDateKey(startOfWeek(date, { weekStartsOn: 1 })), end: toDateKey(endOfWeek(date, { weekStartsOn: 1 })) };
  }

  return { start: toDateKey(startOfMonth(date)), end: toDateKey(endOfMonth(date)) };
}

export function isDateKeyInRange(dateKey: string, range: DateKeyRange): boolean {
  return dateKey >= range.start && dateKey <= range.end;
}

export function summarizeTrackersByProject(trackers: Tracker[], range: DateKeyRange, now: Date): ProjectSummary {
  const minutesByProject = new Map<string, number>();

  for (const tracker of trackers) {
    if (tracker.status === 'rejected' || !isDateKeyInRange(tracker.date, range)) {
      continue;
    }

    minutesByProject.set(tracker.projectId, (minutesByProject.get(tracker.projectId) ?? 0) + getTrackerMinutes(tracker, now));
  }

  const projects = [...minutesByProject.entries()]
    .map(([projectId, minutes]) => ({ projectId, minutes }))
    .filter((item) => item.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes);

  return {
    projects,
    totalMinutes: projects.reduce((sum, item) => sum + item.minutes, 0)
  };
}

export function parseTrackerParams(searchParams: Pick<URLSearchParams, 'get'>, today: Date): TrackerViewParams {
  const rawDate = searchParams.get(TRACKER_DATE_PARAM);
  const rawPeriod = searchParams.get(TRACKER_PERIOD_PARAM);

  return {
    date: parseDateParam(rawDate) ?? today,
    period: isSummaryPeriod(rawPeriod) ? rawPeriod : DEFAULT_SUMMARY_PERIOD
  };
}

export function buildTrackerHref({ date, period }: TrackerViewParams, today: Date): string {
  const params = new URLSearchParams();
  const dateKey = toDateKey(date);

  if (dateKey !== toDateKey(today)) {
    params.set(TRACKER_DATE_PARAM, dateKey);
  }

  if (period !== DEFAULT_SUMMARY_PERIOD) {
    params.set(TRACKER_PERIOD_PARAM, period);
  }

  const search = params.toString();

  return search ? `${ROUTES.TRACKER}?${search}` : ROUTES.TRACKER;
}

function parseDateParam(raw: string | null): Date | null {
  if (!raw || !DATE_KEY_PATTERN.test(raw)) {
    return null;
  }

  const parsed = parseISO(raw);

  return isValid(parsed) && toDateKey(parsed) === raw ? parsed : null;
}

function isSummaryPeriod(value: string | null): value is SummaryPeriod {
  return value === 'day' || value === 'week' || value === 'month';
}

const TRACKER_DATE_PARAM = 'date';
const TRACKER_PERIOD_PARAM = 'period';
const DEFAULT_SUMMARY_PERIOD: SummaryPeriod = 'day';
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type SummaryPeriod = 'day' | 'week' | 'month';

export interface TrackerViewParams {
  date: Date;
  period: SummaryPeriod;
}

export interface DateKeyRange {
  start: string;
  end: string;
}

export interface ProjectSummary {
  projects: Array<{ projectId: string; minutes: number }>;
  totalMinutes: number;
}
