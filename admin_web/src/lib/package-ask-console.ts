/**
 * An ask as the business console shows it (docs/ASK_BUSINESSES.md §3, §5.5,
 * §8): a child request that is "Open to 4 businesses", the lock line, the
 * questions, the usual price, the closed outcomes and the counters.
 *
 * Pure: no Firebase, no React, no clock except what callers pass. Sentences
 * built from data (counts, money, dates, ranks) are produced here in the
 * page's language and rendered `data-no-translate`.
 */

import { moneyText, todayKeyIn, type Lang } from "./package-requests.ts";

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 300): string => String(value ?? "").trim().slice(0, max);
const int = (value: unknown): number | null => (Number.isInteger(value) ? (value as number) : null);

/** The server's limits (functions/package_asks.js ASK_TIMER). */
export const ASK_QUESTION_MAX = 300;
export const ASK_QUESTIONS_PER_BUSINESS = 6;
/** The Closed list: the last 14 days, at most 20. */
export const CLOSED_DAYS = 14;
export const CLOSED_LIMIT = 20;
export const CLOSED_STATES = ["lost", "no_choice", "no_answer"] as const;
export type ClosedState = (typeof CLOSED_STATES)[number];

export function askOf(request: unknown): Row {
  return row(row(request).ask);
}

/** A request Laawol collects prices for (docs/LAAWOL_HANDLES.md): the company is told no count and no rank. */
export function isHandledChild(request: unknown): boolean {
  const v = row(request);
  return v.handledBy === "laawol" || row(v.handling).by === "laawol";
}

/** A request that is a business's share of an ask. */
export function isAskChild(request: unknown): boolean {
  return Boolean(str(row(request).askId, 80)) && Object.keys(askOf(request)).length > 0;
}

export function askState(request: unknown): string {
  return str(askOf(request).state, 20);
}

/** An ask that is still open for this business: contact hidden, price held. */
export function isOpenAsk(request: unknown): boolean {
  return isAskChild(request) && askState(request) === "open";
}

/** The customer chose this business ("The customer chose you"). */
export function isChosenAsk(request: unknown): boolean {
  return isAskChild(request) && askState(request) === "chosen";
}

/** "Open to 4 businesses". */
export function openToText(request: unknown, lang: Lang): string {
  if (isHandledChild(request)) return lang === "fr" ? "Demande de prix" : "Price request";
  const count = int(askOf(request).count) ?? 0;
  if (count <= 0) return lang === "fr" ? "Ouvert à plusieurs entreprises" : "Open to several businesses";
  // One company alone (docs/HIDE_BUSINESS_NAMES.md): never "1 businesses", and not told that it is alone.
  if (count === 1) return lang === "fr" ? "Demande de prix" : "Price request";
  return lang === "fr" ? `Ouvert à ${count} entreprises` : `Open to ${count} businesses`;
}

/** "Open to 3" (the short form beside a price already sent). */
export function openToShortText(request: unknown, lang: Lang): string {
  const count = int(askOf(request).count) ?? 0;
  if (count === 1 || isHandledChild(request)) return openToText(request, lang);
  return lang === "fr" ? `Ouvert à ${count}` : `Open to ${count}`;
}

const NARROW_SPACES = /[  ]/g;

/** "Fri, Dec 4, 6:00 PM" / "ven. 4 déc., 18:00" in the business's zone. */
export function dateTimeText(ms: number, zone: string, lang: Lang): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  try {
    return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: lang !== "fr",
      timeZone: zone || undefined,
    })
      .format(new Date(ms))
      .replace(NARROW_SPACES, " ");
  } catch {
    return "";
  }
}

/** "Sat, Dec 5" in the business's zone. */
export function dayText(ms: number, zone: string, lang: Lang): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  try {
    return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: zone || undefined }).format(new Date(ms));
  } catch {
    return "";
  }
}

/** "Answer by Fri, Dec 4, 6:00 PM": only while no price is sent and the time is not over. */
export function answerByText(request: unknown, zone: string, lang: Lang, nowMs = Date.now()): string {
  if (!isOpenAsk(request) || str(row(request).status, 20) !== "new") return "";
  const by = int(askOf(request).answerByMs) ?? 0;
  if (by <= nowMs) return "";
  const when = dateTimeText(by, zone, lang);
  return lang === "fr" ? `Répondre avant le ${when}` : `Answer by ${when}`;
}

/** The last price sent: "You sent $96.00 · held until Fri, Dec 4". */
export function sentHeldText(request: unknown, zone: string, lang: Lang): string {
  const total = int(row(row(request).estimate).totalCents);
  if (total === null) return "";
  const held = dayText(int(askOf(request).endsAtMs) ?? 0, zone, lang);
  const sent = lang === "fr" ? `Vous avez envoyé ${moneyText(total, lang)}` : `You sent ${moneyText(total, lang)}`;
  return held ? `${sent} · ${lang === "fr" ? "valable jusqu’au" : "held until"} ${held}` : sent;
}

/** The business's list price was sent for it (`listPriceAuto`) and the customer has not chosen. */
export function isAutoPriced(request: unknown): boolean {
  return isOpenAsk(request) && askOf(request).listPriceAuto === true && str(row(request).status, 20) === "estimate_sent";
}

/** The ready questions about one item (the server's `QUESTION_ASKS`), in the order the sheet shows them. */
export const QUESTION_ASKS = ["what", "photo", "count", "size"] as const;
export type QuestionAsk = (typeof QUESTION_ASKS)[number];
export const QUESTION_ASK_LABELS: Record<QuestionAsk, string> = {
  what: "What is it?",
  photo: "Send a photo",
  count: "How many?",
  size: "What size?",
};

export type AskQuestionRow = {
  id: string;
  text: string;
  /** The business's own words, without the ready questions. */
  words: string;
  /** The item it is about, or "". */
  pieceId: string;
  asks: QuestionAsk[];
  byName: string;
  askedAtMs: number;
  answer: string;
  answeredAtMs: number;
  /** When the photo it asked for came in (0 = not yet). */
  photoAtMs: number;
};

export function questionsOf(request: unknown): AskQuestionRow[] {
  const list = askOf(request).questions;
  return (Array.isArray(list) ? list : []).map((q) => ({
    id: str(row(q).id, 80),
    text: str(row(q).text, 600),
    words: str(row(q).words, 600),
    pieceId: str(row(q).pieceId, 10),
    asks: (Array.isArray(row(q).asks) ? (row(q).asks as unknown[]) : []).filter((a): a is QuestionAsk => QUESTION_ASKS.includes(a as QuestionAsk)),
    byName: str(row(q).byName, 120),
    askedAtMs: int(row(q).askedAtMs) ?? 0,
    answer: str(row(q).answer, 600),
    answeredAtMs: int(row(q).answeredAtMs) ?? 0,
    photoAtMs: int(row(q).photoAtMs) ?? 0,
  }));
}

/** Answered: the customer wrote back, or sent the photo it asked for (the server's `questionAnswered`). */
export function questionIsAnswered(q: Pick<AskQuestionRow, "answer" | "asks" | "photoAtMs">): boolean {
  return Boolean(q.answer) || (q.asks.includes("photo") && q.photoAtMs > 0);
}

/** The questions about one item, oldest first. */
export function questionsAbout(request: unknown, pieceId: string): AskQuestionRow[] {
  return questionsOf(request).filter((q) => q.pieceId === pieceId);
}

/**
 * Whether "Ask about this item" is offered on a line: the request is still
 * open to several businesses, the business has questions left and no question
 * about this item is waiting for its answer (the server refuses a second).
 */
export function mayAskAbout(request: unknown, pieceId: string): boolean {
  return mayAskQuestion(request) && !questionsAbout(request, pieceId).some((q) => !questionIsAnswered(q));
}

/** `sendPackageEstimate {action: "question", pieceId, asks}` (docs/REQUEST_FIXES.md §1). */
export function itemQuestionPayload(businessId: string, requestId: string, pieceId: string, asks: readonly QuestionAsk[], value: string) {
  const text = String(value ?? "").trim().slice(0, ASK_QUESTION_MAX);
  return { action: "question" as const, businessId, requestId, pieceId, asks: QUESTION_ASKS.filter((a) => asks.includes(a)), ...(text ? { text } : {}) };
}

/** The first problem with a question about one item (a server code), or "". */
export function itemQuestionProblem(asks: readonly QuestionAsk[], value: string): "question_required" | "text_too_long" | "ask_no_contact" | "" {
  const text = String(value ?? "").trim();
  if (!text && asks.length === 0) return "question_required";
  if (text.length > ASK_QUESTION_MAX) return "text_too_long";
  if (hasContactDetails(text)) return "ask_no_contact";
  return "";
}

/** Whether the card still offers "Ask the customer a question" (the server allows six per business). */
export function mayAskQuestion(request: unknown): boolean {
  return isOpenAsk(request) && questionsOf(request).length < ASK_QUESTIONS_PER_BUSINESS;
}

/** What the server refuses in a question (contact details), checked before sending: a phone number, a link, an email. */
export function hasContactDetails(value: string): boolean {
  const text = String(value ?? "");
  if (/@/.test(text)) return true;
  if (/https?:\/\/|www\./i.test(text)) return true;
  if (/\b[a-z0-9-]+\.(com|net|org|co|io|app|me|ly|gn|sn|ml|ci)\b/i.test(text)) return true;
  // A run of 7 or more digits, with the separators people put in a number.
  return /(?:\+?\d[\s().-]*){7,}/.test(text);
}

/** The first problem with a question's text (a server code), or "". */
export function questionProblem(value: string): "question_required" | "text_too_long" | "ask_no_contact" | "" {
  const text = String(value ?? "").trim();
  if (!text) return "question_required";
  if (text.length > ASK_QUESTION_MAX) return "text_too_long";
  if (hasContactDetails(text)) return "ask_no_contact";
  return "";
}

/** The note on a price: the same contact rule applies (`ask_no_contact`). */
export function priceNoteProblem(value: string): "ask_no_contact" | "" {
  return hasContactDetails(value) ? "ask_no_contact" : "";
}

/** `sendPackageEstimate {action: "question"}` (contract §5.5). */
export function questionPayload(businessId: string, requestId: string, value: string) {
  return { action: "question" as const, businessId, requestId, text: String(value ?? "").trim().slice(0, ASK_QUESTION_MAX) };
}

/** `declinePackageRequest` for "Not for us": the reason is optional. */
export function notForUsPayload(businessId: string, requestId: string, reason: string) {
  const text = String(reason ?? "").trim().slice(0, 300);
  return { businessId, requestId, ...(text ? { reason: text } : {}) };
}

/** The `usualRange` of `startPackageEstimate` (contract §5.5), or null. */
export function readUsualRange(value: unknown): { lowCents: number; highCents: number } | null {
  const v = row(value);
  const low = int(v.lowCents);
  const high = int(v.highCents);
  return low !== null && high !== null && low > 0 && high >= low ? { lowCents: low, highCents: high } : null;
}

function wholeDollars(cents: number, lang: Lang): string {
  const dollars = Math.round(cents / 100);
  return lang === "fr" ? `${dollars} $` : `$${dollars.toLocaleString("en-US")}`;
}

/** "Similar packages to Guinea go for $170 to $220". */
export function usualRangeText(range: { lowCents: number; highCents: number }, destination: string, lang: Lang): string {
  const low = wholeDollars(range.lowCents, lang);
  const high = wholeDollars(range.highCents, lang);
  if (lang === "fr") return `Les colis comparables vers ${destination} coûtent de ${low} à ${high}`;
  return `Similar packages to ${destination} go for ${low} to ${high}`;
}

// ---------------------------------------------------------------------------
// Closed asks (Outcome.dc.html).
// ---------------------------------------------------------------------------

export const OUTCOME_LABELS: Record<ClosedState, string> = {
  lost: "Customer chose another business",
  no_choice: "Customer did not choose",
  no_answer: "You did not answer in time",
};

/** The time an ask closed for this business: the request's own `closedAtMs`, else the ask's. */
export function closedAtMs(request: unknown): number {
  return int(row(request).closedAtMs) ?? int(askOf(request).closedAtMs) ?? 0;
}

export function isClosedAsk(request: unknown): boolean {
  return isAskChild(request) && (CLOSED_STATES as readonly string[]).includes(askState(request));
}

/** The closed asks of the last 14 days, newest first, at most 20. */
export function closedAsks<R>(rows: readonly R[], nowMs: number): R[] {
  const since = nowMs - CLOSED_DAYS * 86_400_000;
  return rows
    .filter((request) => isClosedAsk(request) && closedAtMs(request) >= since)
    .sort((a, b) => closedAtMs(b) - closedAtMs(a))
    .slice(0, CLOSED_LIMIT);
}

function ordinal(n: number, lang: Lang): string {
  if (lang === "fr") return n === 1 ? "1er" : `${n}e`;
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** "Your price was the lowest of 3." / "Your price was 2nd lowest of 3."; "" without a rank or with one price. */
export function rankText(request: unknown, lang: Lang): string {
  if (isHandledChild(request)) return "";
  const rank = row(askOf(request).rank);
  const position = int(rank.position);
  const of = int(rank.of);
  if (position === null || of === null || of < 2 || position < 1 || position > of) return "";
  if (lang === "fr") return position === 1 ? `Votre prix était le plus bas sur ${of}.` : `Votre prix était le ${ordinal(position, "fr")} plus bas sur ${of}.`;
  return position === 1 ? `Your price was the lowest of ${of}.` : `Your price was ${ordinal(position, "en")} lowest of ${of}.`;
}

/** "Your price was $96.00." / "" when the business sent none. */
export function priceWasText(request: unknown, lang: Lang): string {
  const total = int(row(row(request).estimate).totalCents);
  if (total === null) return "";
  return lang === "fr" ? `Votre prix était ${moneyText(total, lang)}.` : `Your price was ${moneyText(total, lang)}.`;
}

// ---------------------------------------------------------------------------
// Counters (`packageAskStats/{businessId}`, contract §3).
// ---------------------------------------------------------------------------

/** The current "YYYY-MM" in the business's zone. */
export function monthKeyIn(zone: string, nowMs = Date.now()): string {
  return todayKeyIn(zone, nowMs).slice(0, 7);
}

function monthBack(monthKey: string, back: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const index = y * 12 + (m - 1) - back;
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
}

/** The server's rule: under 3 closed asks there is no rate. */
export const RATE_MIN_CLOSED = 3;

export type AskCounters = { sent: number; chosen: number; answerRate: number | null };

/** Prices sent and chosen this month, and the answer rate over this and the two months before. */
export function askCounters(stats: unknown, monthKey: string): AskCounters {
  const months = row(row(stats).months);
  const month = row(months[monthKey]);
  let answered = 0;
  let missed = 0;
  for (let back = 0; back < 3; back += 1) {
    const m = row(months[monthBack(monthKey, back)]);
    answered += (int(m.priced) ?? 0) + (int(m.declined) ?? 0);
    missed += int(m.missed) ?? 0;
  }
  const total = answered + missed;
  return {
    sent: Math.max(0, int(month.priced) ?? 0),
    chosen: Math.max(0, int(month.won) ?? 0),
    answerRate: total >= RATE_MIN_CLOSED ? Math.round((answered / total) * 100) / 100 : null,
  };
}

/** "92%". */
export function rateText(rate: number): string {
  return `${Math.round(Math.max(0, Math.min(1, rate)) * 100)}%`;
}

/** Whether the counters row has anything to say (an unused feature shows nothing). */
export function showCounters(counters: AskCounters, hasAsks: boolean): boolean {
  return hasAsks || counters.sent > 0 || counters.chosen > 0 || counters.answerRate !== null;
}
