/**
 * Ringing for new package requests in the business console
 * (functions/request_ring.js). While the console is open, a request that
 * arrives plays a short normal notification "ding" (about 1 second) once
 * (docs/REQUEST_REMINDERS.md §1: never like a phone call) and shows the bar
 * for up to a minute; opening it anywhere (a phone, the app, this console)
 * stops it: the server writes `ringStoppedAt` on the request.
 *
 * Pure: no Firebase, no React.
 */

type Row = Record<string, unknown>;

const asRow = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 200): string => (typeof value === "string" ? value.trim().slice(0, max) : "");

function millis(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const row = asRow(value);
  if (typeof row.toMillis === "function") return Number((row.toMillis as () => number)()) || 0;
  if (typeof row.seconds === "number") return row.seconds * 1000;
  return 0;
}

/** Window event: the waiting-requests pop-up was answered, stop ringing. */
export const RING_SILENCE_EVENT = "laawol:ring-silence";

/**
 * The new-request sound: a short normal notification ding, played once
 * (docs/REQUEST_REMINDERS.md §1, owner 12/30/2026). The old 6.9 s chime
 * (/sounds/new_request.mp3) stays on the server for old cached pages.
 */
export const REQUEST_SOUND_URL = "/sounds/request_ding.mp3";

/**
 * The computer notification's tag: the same `request-<id>` as the phone
 * pushes, so a newer notification about the request replaces the last one.
 */
export function requestNotificationTag(requestId: string): string {
  return `request-${requestId}`;
}

/** How long the ringing bar stays up at most (the sound itself plays once). */
export const RING_LIMIT_MS = 60 * 1000;

/**
 * Whether the ringtone plays now: once each time a new request starts
 * ringing, never on a loop (owner 12/26/2026: the old minute-long loop was too
 * loud and too long).
 */
export function ringSoundShouldPlay(previousCount: number, count: number): boolean {
  return count > previousCount;
}
/** A request older than this when it first shows up does not ring (a reload, a late sync). */
export const RING_FRESH_MS = 3 * 60 * 1000;

/** Whether somebody already opened the request (server: stopPackageRequestRing). */
export function ringStopped(row: unknown): boolean {
  const value = asRow(row).ringStoppedAt;
  return value !== undefined && value !== null && value !== "";
}

/**
 * The requests that should start ringing now: ids not in the previous list,
 * created within the last few minutes, not stopped. The first list after the
 * console opens (previous = null) never rings: those requests are the
 * waiting-requests pop-up's job.
 */
export function newRingingIds(previous: ReadonlySet<string> | null, rows: readonly unknown[], nowMs: number): string[] {
  if (previous === null) return [];
  const out: string[] = [];
  for (const raw of rows) {
    const row = asRow(raw);
    const id = str(row.id, 120);
    if (!id || previous.has(id) || ringStopped(row)) continue;
    const created = millis(row.createdAtMs) || millis(row.createdAt);
    if (created && nowMs - created > RING_FRESH_MS) continue;
    out.push(id);
  }
  return out;
}

/** Whether a ringing request should go quiet: stopped, gone, or rung long enough. */
export function ringShouldStop(id: string, rows: readonly unknown[], startedMs: number, nowMs: number): boolean {
  if (nowMs - startedMs >= RING_LIMIT_MS) return true;
  const row = rows.map(asRow).find((r) => str(r.id, 120) === id);
  return !row || ringStopped(row);
}

/** The tab title while ringing: "(2) New request · Laawol". */
export function ringingTitle(base: string, count: number, lang: "en" | "fr"): string {
  if (count <= 0) return base;
  const word = lang === "fr" ? (count > 1 ? "Nouvelles demandes" : "Nouvelle demande") : count > 1 ? "New requests" : "New request";
  return `(${count}) ${word} · ${base}`;
}

/** "+1 more" / "+2 autres" after the first ringing request ("" for one). */
export function moreRingingText(count: number, lang: "en" | "fr"): string {
  if (count <= 1) return "";
  const more = count - 1;
  return lang === "fr" ? `+${more} ${more > 1 ? "autres" : "autre"}` : `+${more} more`;
}
