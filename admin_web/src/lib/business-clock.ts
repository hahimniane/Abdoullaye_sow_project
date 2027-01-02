/**
 * The business clock of "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §2, §5): New York time, whole days
 * closed. Which days are closed (weekends and US federal holidays) comes from the server
 * (`listPackageRequestOptions.laawolHandles.closedDays`); this twin only adds hours across them.
 *
 * Pure: no React, no Firebase, no clock of its own.
 */

export const ZONE = "America/New_York";
const HOUR_MS = 60 * 60 * 1000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const wall = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function wallParts(ms: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of wall.formatToParts(new Date(ms))) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out;
}

/** The New York day of an instant: "2027-01-02". */
export function nyDayKey(ms: number): string {
  const p = wallParts(ms);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function nextDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** The instant the New York day `key` begins. */
export function nyMidnight(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  let guess = target;
  // Two passes settle the offset, also on the days the clocks change (never at midnight).
  for (let pass = 0; pass < 2; pass += 1) {
    const p = wallParts(guess);
    guess += target - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return guess;
}

function closedSet(closedDays: readonly string[]): Set<string> {
  return new Set(closedDays.filter((day) => DAY_KEY.test(day)));
}

/** `startMs` plus `hours` of open time: closed days do not count. */
export function addBusinessHours(startMs: number, hours: number, closedDays: readonly string[]): number {
  const closed = closedSet(closedDays);
  let remaining = Math.max(0, hours) * HOUR_MS;
  let t = startMs;
  // The server sends 30 days of closed days; 60 turns is far past any window.
  for (let guard = 0; guard < 60; guard += 1) {
    const key = nyDayKey(t);
    const next = nyMidnight(nextDayKey(key));
    if (!closed.has(key)) {
      const span = next - t;
      if (remaining <= span) return t + remaining;
      remaining -= span;
    }
    t = next;
  }
  return t + remaining;
}

/**
 * The deadline of a window that starts at `startMs` (docs/LAAWOL_HANDLES.md §5, owner 2027-01-02): started on an
 * open day, `hours` of open time; started on a closed day, the next open day at 6:00 PM New York time (12:00 PM for
 * Fastest), plus whatever the window is longer than its usual 24 h (6 h).
 */
export function windowDeadline(startMs: number, hours: number, fast: boolean, closedDays: readonly string[]): number {
  const closed = closedSet(closedDays);
  let key = nyDayKey(startMs);
  if (!closed.has(key)) return addBusinessHours(startMs, hours, closedDays);
  for (let guard = 0; guard < 60 && closed.has(key); guard += 1) key = nextDayKey(key);
  const anchor = nyMidnight(key) + (fast ? 12 : 18) * HOUR_MS;
  const extra = hours - (fast ? 6 : 24);
  return extra > 0 ? addBusinessHours(anchor, extra, closedDays) : anchor;
}

export type PausedKind = "" | "weekend" | "holiday";

function isWeekend(key: string): boolean {
  const [y, m, d] = key.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

/** What closed time the window crosses; "holiday" only when no weekend day is crossed. */
export function pausedKindBetween(startMs: number, endMs: number, closedDays: readonly string[]): PausedKind {
  if (!(endMs > startMs)) return "";
  const closed = closedSet(closedDays);
  let key = nyDayKey(startMs);
  const last = nyDayKey(endMs - 1);
  let holiday = false;
  for (let guard = 0; guard < 60; guard += 1) {
    if (closed.has(key)) {
      if (isWeekend(key)) return "weekend";
      holiday = true;
    }
    if (key >= last) break;
    key = nextDayKey(key);
  }
  return holiday ? "holiday" : "";
}
