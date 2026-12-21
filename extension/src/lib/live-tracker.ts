import type { Tracker } from '../shared/tracker';

const MAX_DURATION_MINUTES = 24 * 60;

export function getLiveElapsedSeconds(tracker: Pick<Tracker, 'liveDurationMinutes' | 'liveStatus' | 'startLiveDate'>, now: Date): number {
  const bankedSeconds = tracker.liveDurationMinutes * 60;

  if (tracker.liveStatus !== 'start' || !tracker.startLiveDate) {
    return bankedSeconds;
  }

  const runSeconds = Math.floor((now.getTime() - new Date(tracker.startLiveDate).getTime()) / 1000);

  return bankedSeconds + Math.max(0, runSeconds);
}

export function getLiveElapsedMinutes(tracker: Pick<Tracker, 'liveDurationMinutes' | 'liveStatus' | 'startLiveDate'>, now: Date): number {
  return Math.round(getLiveElapsedSeconds(tracker, now) / 60);
}

export function getLiveWholeMinutes(tracker: Pick<Tracker, 'liveDurationMinutes' | 'liveStatus' | 'startLiveDate'>, now: Date): number {
  return Math.floor(getLiveElapsedSeconds(tracker, now) / 60);
}

export function formatStopwatch(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export function formatTimerLabel(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
}

export function clampFinishedMinutes(minutes: number): number {
  return Math.min(MAX_DURATION_MINUTES, Math.max(1, minutes));
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (remainingMinutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${remainingMinutes}m`;
}

export function formatHoursMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return `${String(hours).padStart(2, '0')}:${String(remainingMinutes).padStart(2, '0')}`;
}

export function parseHoursMinutes(value: string): number {
  const match = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(value.trim());

  if (!match) {
    return Number.NaN;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const total = hours * 60 + minutes;

  if (minutes >= 60 || total <= 0 || total > MAX_DURATION_MINUTES) {
    return Number.NaN;
  }

  return total;
}

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function formatText(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) => (key in values ? String(values[key]) : placeholder));
}

// Time for a month can be added or changed until 23:59 (UTC+2) on the 5th of the next month.
export function isEntryDateOpen(dateKey: string, now: Date): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);

  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const companyOffsetMinutes = 2 * 60;
  const lastMinuteUtc = Date.UTC(nextYear, nextMonth - 1, 5, 23, 59, 59, 999);
  const deadline = new Date(lastMinuteUtc - companyOffsetMinutes * 60 * 1000);

  return now.getTime() <= deadline.getTime();
}
