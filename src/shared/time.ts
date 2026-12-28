import type { DaySchedule, OpeningHoursMap } from './types.ts';

/**
 * Computes the UTC offset in minutes for an IANA timezone at a given UTC Date.
 * Works identically on Node.js and modern browsers with zero external deps.
 */
export function getTimeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const hourNum = Number(map['hour']) === 24 ? 0 : Number(map['hour']);
  const asUtc = Date.UTC(
    Number(map['year']),
    Number(map['month']) - 1,
    Number(map['day']),
    hourNum,
    Number(map['minute']),
    Number(map['second']),
  );
  return Math.round((asUtc - date.getTime()) / 60000);
}

/**
 * Converts a local wall-clock date ("YYYY-MM-DD") and time ("HH:mm") in a specific IANA timezone to a UTC Date.
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string,
): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const naiveUtc = new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0));
  const offset1 = getTimeZoneOffsetMinutes(naiveUtc, timeZone);
  const adjusted1 = new Date(naiveUtc.getTime() - offset1 * 60000);
  // Second pass handles DST boundaries cleanly
  const offset2 = getTimeZoneOffsetMinutes(adjusted1, timeZone);
  return new Date(naiveUtc.getTime() - offset2 * 60000);
}

/**
 * Formats a Date into "YYYY-MM-DD" in the salon's timezone.
 */
export function formatDateKeyInTz(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Formats a Date into "HH:mm" (24h) in the salon's timezone.
 */
export function formatTimeInTz(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const text = formatter.format(date);
  return text === '24:00' ? '00:00' : text;
}

/**
 * Formats a Date into 12-hour readable time like "10:30 a. m." or "4:00 p. m."
 */
export function formatTimeDisplay(isoOrDate: string | Date, timeZone: string): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('es-MX', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/**
 * Formats "HH:mm" (24h) into readable 12h string e.g. "19:00" -> "7:00 p. m."
 */
export function formatClockLabel(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Returns weekday index 0 (Sunday) .. 6 (Saturday) for a "YYYY-MM-DD" date key.
 */
export function getWeekdayIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

/**
 * Adds N calendar days to a "YYYY-MM-DD" string safely without timezone drift.
 */
export function addDaysToDateKey(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Parses "HH:mm" to minutes since midnight.
 */
export function clockToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Formats minutes since midnight back to "HH:mm".
 */
export function minutesToClock(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Computes human-readable Spanish open/closed status string for the salon header.
 */
export function getTodayOpenStatus(
  openingHours: OpeningHoursMap,
  timeZone: string,
  now: Date = new Date(),
): { isOpen: boolean; label: string } {
  const todayKey = formatDateKeyInTz(now, timeZone);
  const weekday = String(getWeekdayIndex(todayKey));
  const schedule: DaySchedule | undefined = openingHours[weekday];

  if (!schedule || schedule.closed) {
    return { isOpen: false, label: 'Cerrado hoy' };
  }

  const nowClock = formatTimeInTz(now, timeZone);
  const nowMin = clockToMinutes(nowClock);
  const openMin = clockToMinutes(schedule.open);
  const closeMin = clockToMinutes(schedule.close);

  if (nowMin >= openMin && nowMin < closeMin) {
    return {
      isOpen: true,
      label: `Abierto hoy hasta las ${formatClockLabel(schedule.close)}`,
    };
  }
  if (nowMin < openMin) {
    return {
      isOpen: false,
      label: `Abre hoy a las ${formatClockLabel(schedule.open)} · Cierra ${formatClockLabel(schedule.close)}`,
    };
  }
  return {
    isOpen: false,
    label: `Cerrado por hoy · Abrió hasta las ${formatClockLabel(schedule.close)}`,
  };
}

/**
 * Formats "YYYY-MM-DD" into a pleasant Spanish long date label e.g. "lunes, 28 de diciembre".
 */
export function formatDateLongEs(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(dt);
}

/**
 * Formats "YYYY-MM-DD" into compact Spanish date e.g. "28 dic".
 */
export function formatDateShortEs(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

/**
 * Checks whether two half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap.
 */
export function intervalsOverlap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
): boolean {
  return aStartMs < bEndMs && aEndMs > bStartMs;
}
