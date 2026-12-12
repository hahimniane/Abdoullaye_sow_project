/**
 * Waiting requests (docs/WAITING_REQUESTS.md, owner 2026-12-06): what the
 * business console's pop-up and red bar say about requests still waiting for
 * the business's price. Requests waiting on the customer never count.
 *
 * Pure: no Firebase, no React.
 */
import { pieceSummaryText } from "./line-pieces.ts";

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
  createdMs: number;
  /** A price comparison's end (0 for an ordinary request). */
  answerByMs: number;
  isAsk: boolean;
  businessId: string;
  businessName: string;
};

/** A request still waiting for the business: status "new" (no price sent yet). */
export function isWaitingForBusiness(row: unknown): boolean {
  return str(asRow(row).status, 40) === "new";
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
        what: pieceSummaryText(row.pieces, lang),
        createdMs: millis(row.createdAtMs) || millis(row.createdAt),
        answerByMs: isAsk ? millis(ask.answerByMs) : 0,
        isAsk,
        businessId: str(row.businessId, 120),
        businessName: str(row.businessName, 120),
      };
    })
    .filter((item) => item.id)
    .sort((a, b) => a.createdMs - b.createdMs || a.id.localeCompare(b.id));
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
export function waitingForText(item: Pick<WaitingItem, "createdMs">, nowMs: number, lang: Lang): string {
  if (!item.createdMs) return "";
  const span = durationText(nowMs - item.createdMs, lang);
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
  if (!oldest?.createdMs) return "";
  const span = durationText(nowMs - oldest.createdMs, lang);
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
  return waitingItems(rows, lang).filter((item) => item.createdMs > 0 && nowMs - item.createdMs >= TOO_LONG_MS);
}
