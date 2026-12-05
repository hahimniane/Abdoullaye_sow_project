/**
 * Shipping a container (docs/CONTAINER_SHIP_DAY.md): the day it really
 * sailed, and the mattresses packed around the cars. Mirrors
 * `my_flutter_app/functions/container_ship.js`; both read the shared cases
 * in functions/test/fixtures/container-ship-cases.json.
 */

export const MATTRESS_SIZES = ["king", "queen"] as const;
export type MattressSize = (typeof MATTRESS_SIZES)[number];
export type Mattresses = Record<MattressSize, number>;

export const MAX_MATTRESSES = 999;
export const MAX_DAYS_BACK = 366;

export type ShipRefusal =
  | "ship_day_invalid"
  | "ship_day_future"
  | "ship_day_too_early"
  | "ship_day_not_shipped"
  | "mattress_count_invalid";

/** English; french-dom.ts carries the French. Same words as the server. */
export const SHIP_MESSAGES: Record<ShipRefusal, string> = {
  ship_day_invalid: "Pick the day it was shipped.",
  ship_day_future: "The shipped date cannot be after today.",
  ship_day_too_early: "The shipped date cannot be more than a year ago.",
  ship_day_not_shipped: "Mark it shipped first; the shipped date can be changed after that.",
  mattress_count_invalid: "Enter the king and queen mattresses as whole numbers from 0 to 999.",
};

/** The words for each size on the console's screens and forms. */
export const MATTRESS_LABELS: Record<MattressSize, string> = {
  king: "King mattresses",
  queen: "Queen mattresses",
};

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A day key's UTC day number, or null when it is not a real calendar day. */
export function dayNumberOf(value: unknown): number | null {
  const match = DAY_KEY.exec(String(value ?? "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const ms = Date.UTC(year, month, day);
  const date = new Date(ms);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return Math.floor(ms / DAY_MS);
}

function dayKeyOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** A whole count 0..999, 0 when blank, null when it is not one. */
export function mattressCount(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return 0;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_MATTRESSES) return null;
  return n;
}

/** The stored mattresses with every size present; invalid counts are 0. */
export function normalizeMattresses(raw: unknown): Mattresses {
  const m = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { king: mattressCount(m.king) ?? 0, queen: mattressCount(m.queen) ?? 0 };
}

export function mattressTotal(raw: unknown): number {
  const m = normalizeMattresses(raw);
  return m.king + m.queen;
}

export type ShipRequest =
  | { ok: true; dayKey: string; isToday: boolean; mattresses: Mattresses }
  | { ok: false; reason: ShipRefusal };

/** The same check the server makes on "mark shipped". */
export function shipRequest(
  raw: { shippedOn?: unknown; mattresses?: unknown } | null | undefined,
  ctx: { todayKey: string; air?: boolean },
): ShipRequest {
  const r = raw && typeof raw === "object" ? raw : {};
  const today = dayNumberOf(ctx.todayKey);
  if (today === null) return { ok: false, reason: "ship_day_invalid" };
  const asked = String(r.shippedOn ?? "").trim();
  const day = asked ? dayNumberOf(asked) : today;
  if (day === null) return { ok: false, reason: "ship_day_invalid" };
  if (day > today) return { ok: false, reason: "ship_day_future" };
  if (today - day > MAX_DAYS_BACK) return { ok: false, reason: "ship_day_too_early" };
  const sent = r.mattresses && typeof r.mattresses === "object" ? (r.mattresses as Record<string, unknown>) : {};
  const mattresses: Mattresses = { king: 0, queen: 0 };
  for (const size of MATTRESS_SIZES) {
    const n = ctx.air ? 0 : mattressCount(sent[size]);
    if (n === null) return { ok: false, reason: "mattress_count_invalid" };
    mattresses[size] = n;
  }
  return { ok: true, dayKey: dayKeyOf(day), isToday: day === today, mattresses };
}

/** Cars first, then everything else, each in the order it came in. */
export function shipListOrder<T>(lines: readonly T[]): T[] {
  const isCar = (line: T) => String((line as { kind?: unknown } | null)?.kind ?? "").trim() === "car";
  return [...lines.filter(isCar), ...lines.filter((line) => !isCar(line))];
}

/** Today in New York (the server's "today" for a sailing day). */
export function shipTodayKey(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** The earliest day the date picker offers. */
export function shipEarliestKey(todayKey: string): string {
  const today = dayNumberOf(todayKey);
  return today === null ? "" : dayKeyOf(today - MAX_DAYS_BACK);
}

/**
 * The day a container sailed, as a day key: the stored one, else the day
 * its sailedAt falls on in New York, else "".
 */
export function sailedDayKeyOf(container: unknown): string {
  const c = container && typeof container === "object" ? (container as Record<string, unknown>) : {};
  const stored = String(c.sailedOnDayKey ?? "").trim();
  if (dayNumberOf(stored) !== null) return stored;
  const at = c.sailedAt as { toDate?: () => Date; seconds?: number } | null | undefined;
  const date = at && typeof at.toDate === "function" ? at.toDate() : typeof at?.seconds === "number" ? new Date(at.seconds * 1000) : null;
  return date && !Number.isNaN(date.getTime()) ? shipTodayKey(date) : "";
}

/** "10 king · 15 queen", or "" when there are none. King and queen are
 * the sizes' names in French too, so one form serves both languages. */
export function mattressSummaryText(raw: unknown): string {
  const m = normalizeMattresses(raw);
  return [m.king > 0 ? `${m.king} king` : "", m.queen > 0 ? `${m.queen} queen` : ""]
    .filter(Boolean)
    .join(" · ");
}
