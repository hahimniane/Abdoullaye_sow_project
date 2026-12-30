/**
 * Waiting requests (docs/WAITING_REQUESTS.md, owner 2026-12-06): what the
 * business console's pop-up and red bar say about requests still waiting for
 * the business's price. Requests waiting on the customer never count: a price
 * already sent, or a photo the business asked for that has not come.
 *
 * Pure: no Firebase, no React.
 */
import { bargainAskedAtMs, bargainIsWaiting } from "./package-bargain-settings.ts";
import { requestSummaryText } from "./package-box.ts";
import { hasUnreadForBusiness, readMessageSummary } from "./request-messages.ts";
import { askedPhotoCameMs, businessWaitsForPhoto } from "./package-photo-ask.ts";
import type { PackageShipMode } from "./package-proof.ts";
import { requestTravelMode } from "./ship-mode-label.ts";

type Lang = "en" | "fr";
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

export type WaitingItem = {
  id: string;
  code: string;
  who: string;
  what: string;
  /** When the business's wait began: the request's arrival, or the arrival of the photo it asked for. */
  sinceMs: number;
  /** A price comparison's end (0 for an ordinary request). */
  answerByMs: number;
  isAsk: boolean;
  /** The customer wrote or spoke (docs/REQUEST_VOICE.md): "New message from the customer". */
  hasMessage: boolean;
  businessId: string;
  businessName: string;
  /** How it travels: the big SEA / AIR label on the pop-up row (docs/REQUEST_REMINDERS.md §3). */
  shipMode: PackageShipMode;
};

const CLOSED_STATUSES = new Set(["cancelled", "declined", "expired", "delivered", "closed"]);

/**
 * A request still waiting for the business: status "new" (no price sent yet) and not waiting for a photo the
 * business asked for (Nensona, 12/16/2026: asked at 1:45 PM, still told "1 customer is waiting for your price").
 */
export function isWaitingForBusiness(row: unknown): boolean {
  // A customer message the business has not opened waits for the business, whatever the status.
  if (hasUnreadForBusiness(row) && !CLOSED_STATUSES.has(str(asRow(row).status, 40))) return true;
  if (str(asRow(row).status, 40) === "estimate_sent") return bargainIsWaiting(row);
  return str(asRow(row).status, 40) === "new" && !businessWaitsForPhoto(row);
}

/** The waiting requests, oldest first (the one to answer first). */
export function waitingItems(rows: readonly unknown[], lang: Lang): WaitingItem[] {
  return rows
    .filter(isWaitingForBusiness)
    .map((raw) => {
      const row = asRow(raw);
      const ask = asRow(row.ask);
      const isAsk = str(ask.state, 20) === "open";
      return {
        id: str(row.id, 120),
        code: str(row.code, 20),
        who: str(asRow(row.sender).name, 60),
        what: requestSummaryText(row.pieces, lang),
        // A customer asking for a better price: the wait began when they asked.
        sinceMs: hasUnreadForBusiness(row) && str(row.status, 40) !== "new"
          ? readMessageSummary(row).lastAtMs || millis(row.createdAtMs)
          : bargainIsWaiting(row) ? bargainAskedAtMs(row) : Math.max(millis(row.createdAtMs) || millis(row.createdAt), askedPhotoCameMs(row)),
        answerByMs: isAsk ? millis(ask.answerByMs) : 0,
        isAsk,
        hasMessage: hasUnreadForBusiness(row),
        businessId: str(row.businessId, 120),
        businessName: str(row.businessName, 120),
        shipMode: requestTravelMode(row),
      };
    })
    .filter((item) => item.id)
    .sort((a, b) => a.sinceMs - b.sinceMs || a.id.localeCompare(b.id));
}

/** "5 min", "3 h", "2 days" / "5 min", "3 h", "2 jours". */
export function durationText(ms: number, lang: Lang): string {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return lang === "fr" ? `${days} jours` : `${days} days`;
}

/** "Waiting 3 h" / "En attente depuis 3 h". */
export function waitingForText(item: Pick<WaitingItem, "sinceMs">, nowMs: number, lang: Lang): string {
  if (!item.sinceMs) return "";
  const span = durationText(nowMs - item.sinceMs, lang);
  return lang === "fr" ? `En attente depuis ${span}` : `Waiting ${span}`;
}

/** "18 h left" / "Plus que 18 h"; "" for an ordinary request or once ended. */
export function timeLeftText(item: Pick<WaitingItem, "answerByMs">, nowMs: number, lang: Lang): string {
  if (!item.answerByMs || item.answerByMs <= nowMs) return "";
  const span = durationText(item.answerByMs - nowMs, lang);
  return lang === "fr" ? `Plus que ${span}` : `${span} left`;
}

/** The pop-up's heading: "2 customers are waiting for your price". */
export function waitingTitle(count: number, lang: Lang): string {
  if (lang === "fr") {
    return count === 1 ? "1 client attend votre prix" : `${count} clients attendent votre prix`;
  }
  return count === 1 ? "1 customer is waiting for your price" : `${count} customers are waiting for your price`;
}

/** "Oldest: 3 h ago" / "Le plus ancien : il y a 3 h". */
export function oldestText(items: readonly WaitingItem[], nowMs: number, lang: Lang): string {
  const oldest = items[0];
  if (!oldest?.sinceMs) return "";
  const span = durationText(nowMs - oldest.sinceMs, lang);
  return lang === "fr" ? `Le plus ancien : il y a ${span}` : `Oldest: ${span} ago`;
}

/** One line of the list: "Awa · 2 barrels · R-4V63K". */
export function itemLabel(item: WaitingItem, lang: Lang): string {
  const who = item.who || (lang === "fr" ? "Un client" : "A customer");
  return [who, item.what, item.code].filter(Boolean).join(" · ");
}

/** "Remind me in 10 min" (owner 2026-12-12): how long the pop-up stays away. */
export const SNOOZE_MS = 10 * 60 * 1000;

/** What "Remind me" (or the X, or Answer now) remembered. */
export type Snooze = { ids: readonly string[]; untilMs: number };

/**
 * The pop-up shows unless snoozed: it comes back once the 10 minutes are
 * up, or at once when a request arrives that was not there when snoozed.
 * The red bar stays the whole time.
 */
export function popupShouldShow(ids: readonly string[], snooze: Snooze | null, nowMs: number): boolean {
  if (ids.length === 0) return false;
  if (!snooze) return true;
  if (nowMs >= snooze.untilMs) return true;
  const known = new Set(snooze.ids);
  return ids.some((id) => !known.has(id));
}

/** A snooze read back from storage; anything malformed is no snooze. */
export function parseSnooze(raw: string | null): Snooze | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { ids?: unknown; untilMs?: unknown };
    if (!Array.isArray(value.ids) || typeof value.untilMs !== "number") return null;
    return { ids: value.ids.filter((id): id is string => typeof id === "string"), untilMs: value.untilMs };
  } catch {
    return null;
  }
}

/** Laawol's admin list: waiting longer than this (4 hours). */
export const TOO_LONG_MS = 4 * 60 * 60 * 1000;

/** The requests waiting more than 4 hours, across businesses, oldest first. */
export function waitingTooLong(rows: readonly unknown[], nowMs: number, lang: Lang): WaitingItem[] {
  return waitingItems(rows, lang).filter((item) => item.sinceMs > 0 && nowMs - item.sinceMs >= TOO_LONG_MS);
}

/** A request sent to every company at once (names hidden) with no price after this long is Laawol's to chase. */
export const NOBODY_ANSWERED_MS = 60 * 60 * 1000;

export type UnansweredAsk = {
  askId: string;
  /** The code the push to Laawol says too: the first of its requests' codes. */
  code: string;
  country: { id: string; name: string };
  air: boolean;
  what: string;
  sinceMs: number;
  /** The companies still silent, for Laawol to call (an admin screen only: the customer never learns them). */
  businesses: { id: string; name: string }[];
};

/**
 * Requests nobody answered after an hour (docs/HIDE_BUSINESS_NAMES.md rule 7), oldest first, one line per request
 * and not one per company. `rows` are the ones still without a price; the screen checks the others of the same
 * request for a price before it shows a line.
 */
export function unansweredAsks(rows: readonly unknown[], nowMs: number, lang: Lang): UnansweredAsk[] {
  const byAsk = new Map<string, UnansweredAsk>();
  for (const raw of rows) {
    const row = asRow(raw);
    const ask = asRow(row.ask);
    const askId = str(row.askId, 120);
    if (!askId || ask.namesHidden !== true || ask.state !== "open" || str(row.status, 40) !== "new") continue;
    const sinceMs = millis(row.createdAtMs) || millis(row.createdAt);
    if (!sinceMs || nowMs - sinceMs < NOBODY_ANSWERED_MS) continue;
    const code = str(row.code, 20);
    const business = { id: str(row.businessId, 120), name: str(row.businessName, 120) };
    const known = byAsk.get(askId);
    if (known) {
      if (code && (!known.code || code < known.code)) known.code = code;
      if (business.name) known.businesses.push(business);
      known.sinceMs = Math.min(known.sinceMs, sinceMs);
      continue;
    }
    byAsk.set(askId, {
      askId,
      code,
      country: { id: str(row.destinationCountryId, 60), name: str(row.destinationCountryName, 120) },
      air: row.shipMode === "air",
      what: requestSummaryText(row.pieces, lang),
      sinceMs,
      businesses: business.name ? [business] : [],
    });
  }
  return [...byAsk.values()]
    .map((ask) => ({ ...ask, businesses: ask.businesses.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => a.sinceMs - b.sinceMs || a.askId.localeCompare(b.askId));
}

/** Whether one company of a request already sent a price. */
export function someoneAnswered(rows: readonly unknown[]): boolean {
  return rows.some((row) => Number.isInteger(asRow(asRow(row).estimate).totalCents));
}
