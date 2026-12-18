/**
 * "Ask for a better price" (docs/ASK_DISCOUNT.md): the customer types the price
 * they want, once per business; the business says yes, a different price, or
 * "this is my best price".
 *
 * Pure: no Firebase, no React. The server judges every rule again; this file
 * only keeps the screens honest (floor math, money typed, the words).
 * Sentences built from money are produced in the page's language and rendered
 * data-no-translate; fixed strings live in the components and french-dom.ts
 * (BARGAIN_STRINGS lists them, and the test checks each has French).
 */

import { moneyText, readDollars, type Lang } from "./package-requests.ts";

// ---------------------------------------------------------------------------
// What the server sends.
// ---------------------------------------------------------------------------

export const BARGAIN_STATES = ["waiting", "yes", "counter", "best"] as const;
export type BargainState = (typeof BARGAIN_STATES)[number];

export const BARGAIN_CLOSED_REASONS = ["late", "off", "used", "agreed", "tries"] as const;
export type BargainClosedReason = (typeof BARGAIN_CLOSED_REASONS)[number] | "";

export type Bargain = {
  askedCents: number;
  fromCents: number;
  floorCents: number;
  askedAtMs: number;
  state: BargainState;
  answeredCents: number | null;
  answeredAtMs: number | null;
};

/** What a customer screen knows about bargaining on one price. */
export type BargainInfo = {
  bargain: Bargain | null;
  open: boolean;
  closedReason: BargainClosedReason;
};

export const NO_BARGAIN: BargainInfo = { bargain: null, open: false, closedReason: "" };

function row(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function cents(value: unknown): number | null {
  const n = Number(value);
  return typeof value !== "boolean" && value !== null && value !== "" && Number.isFinite(n) && n >= 0 && n <= 100_000_000 ? Math.round(n) : null;
}

/** The `bargain` object, or null when there is none or it is not one. */
export function readBargain(value: unknown): Bargain | null {
  const v = row(value);
  const state = v.state as BargainState;
  const asked = cents(v.askedCents);
  const from = cents(v.fromCents);
  if (!BARGAIN_STATES.includes(state) || asked === null || from === null) return null;
  return {
    askedCents: asked,
    fromCents: from,
    floorCents: cents(v.floorCents) ?? 0,
    askedAtMs: cents(v.askedAtMs) ?? 0,
    state,
    answeredCents: cents(v.answeredCents),
    answeredAtMs: cents(v.answeredAtMs),
  };
}

/** The view fields (`bargain`, `bargainOpen`, ...) off a customer view or an offer. An older server sends none: no bargaining. */
export function readBargainInfo(value: unknown): BargainInfo {
  const v = row(value);
  const reason = BARGAIN_CLOSED_REASONS.includes(v.bargainClosedReason as never) ? (v.bargainClosedReason as BargainClosedReason) : "";
  const open = v.bargainOpen === true;
  return { bargain: readBargain(v.bargain), open, closedReason: reason };
}

// ---------------------------------------------------------------------------
// What was typed. The business's limit is never sent to or shown to the
// customer; the server refuses a price that is too low (`bargain_too_low`).
// ---------------------------------------------------------------------------

export type Reading = { cents: number | null; problem: string };

/** The customer's typed price: money, above $0, lower than the price now. */
export function askReading(typed: string, totalCents: number): Reading {
  const value = readDollars(typed);
  if (value === null || value <= 0) return { cents: null, problem: "bargain_price_required" };
  if (value >= totalCents) return { cents: null, problem: "bargain_not_lower" };
  return { cents: value, problem: "" };
}

/** The business's own price: strictly between what the customer asked and the price now. */
export function counterReading(typed: string, askedCents: number, totalCents: number): Reading {
  const value = readDollars(typed);
  if (value === null || value <= 0) return { cents: null, problem: "bargain_price_required" };
  if (value <= askedCents || value >= totalCents) return { cents: null, problem: "bargain_counter_invalid" };
  return { cents: value, problem: "" };
}

// ---------------------------------------------------------------------------
// Payloads (docs/ASK_DISCOUNT.md section 3).
// ---------------------------------------------------------------------------

/**
 * `askBetterPrice`. A single request sends its own token and id; a business of
 * an ask sends the ask's token with `askId` and the business's request id.
 */
export function askPayload(input: { requestId: string; cents: number; token: string; askId?: string }) {
  return {
    requestId: input.requestId,
    cents: input.cents,
    token: input.token,
    ...(input.askId ? { askId: input.askId } : {}),
  };
}

export type BargainAnswer = "yes" | "counter" | "best";

/** `answerBetterPrice`: `cents` only goes with `counter`. */
export function answerPayload(businessId: string, requestId: string, answer: BargainAnswer, cents?: number) {
  return { businessId, requestId, answer, ...(answer === "counter" && cents !== undefined ? { cents } : {}) };
}

// ---------------------------------------------------------------------------
// What the customer sees.
// ---------------------------------------------------------------------------

export type CustomerBargainView = "ask" | "waiting" | "answered" | "late" | "tries" | "none";

/** One state for a price: the business's answer wins over the button. */
export function customerBargainView(info: BargainInfo): CustomerBargainView {
  if (info.bargain) return info.bargain.state === "waiting" ? "waiting" : "answered";
  if (info.open) return "ask";
  return info.closedReason === "late" ? "late" : info.closedReason === "tries" ? "tries" : "none";
}

export const LATE_TEXT = "Too late to bargain. You can still choose this price.";
export const BEST_TEXT_EN = "This is their best price.";

export function theirPriceText(totalCents: number, lang: Lang): string {
  return lang === "fr" ? `Leur prix : ${moneyText(totalCents, lang)}` : `Their price: ${moneyText(totalCents, lang)}`;
}

export function askOnceText(business: string, lang: Lang): string {
  return lang === "fr"
    ? `Vous pouvez demander à ${business} une seule fois. S’il ne répond pas, son prix reste et vous pouvez toujours le choisir.`
    : `You can ask ${business} once. If they do not answer, their price stays and you can still choose it.`;
}

/** A refusal of the ask: the reason code, the words, and (too low) how many tries are left. */
export type AskFailure = { reason: string; message: string; triesLeft: number | null };

/** `details.triesLeft` of a `bargain_too_low` refusal, or null when absent. */
export function triesLeftOf(details: unknown): number | null {
  const n = row(details).triesLeft;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 99 ? n : null;
}

/** Turn a callable failure into what the block needs. */
export function askFailureOf(failure: { reason: string; message: string; details: unknown }): AskFailure {
  return { reason: failure.reason, message: failure.message, triesLeft: failure.reason === "bargain_too_low" ? triesLeftOf(failure.details) : null };
}

/** "That is too low for Dala. Try a higher price." */
export function tooLowText(business: string, lang: Lang): string {
  return lang === "fr" ? `C’est trop bas pour ${business}. Essayez un prix plus haut.` : `That is too low for ${business}. Try a higher price.`;
}

/** "That is too low for Dala. You can still choose their price of $1,000.00." */
export function noTriesText(business: string, totalCents: number, lang: Lang): string {
  return lang === "fr"
    ? `C’est trop bas pour ${business}. Vous pouvez toujours choisir leur prix de ${moneyText(totalCents, lang)}.`
    : `That is too low for ${business}. You can still choose their price of ${moneyText(totalCents, lang)}.`;
}

/** "2 tries left" / "1 try left". */
export function triesLeftText(n: number, lang: Lang): string {
  return lang === "fr" ? `Encore ${n} ${n === 1 ? "essai" : "essais"}` : `${n} ${n === 1 ? "try" : "tries"} left`;
}

export function youAskedText(askedCents: number, lang: Lang): string {
  return lang === "fr"
    ? `Vous avez demandé ${moneyText(askedCents, lang)}. En attente de l’entreprise.`
    : `You asked for ${moneyText(askedCents, lang)}. Waiting for the business.`;
}

/** "Was $1,000, now $900" or "This is their best price." */
export function answerText(bargain: Bargain, lang: Lang): string {
  if (bargain.state === "best") return lang === "fr" ? "C’est leur meilleur prix." : BEST_TEXT_EN;
  const now = bargain.answeredCents ?? bargain.askedCents;
  return lang === "fr"
    ? `Était ${moneyText(bargain.fromCents, lang)}, maintenant ${moneyText(now, lang)}`
    : `Was ${moneyText(bargain.fromCents, lang)}, now ${moneyText(now, lang)}`;
}

// ---------------------------------------------------------------------------
// What the business sees.
// ---------------------------------------------------------------------------

/** The waiting ask on a request doc (`bargain.state === "waiting"`), or null. */
export function waitingBargainOf(requestRow: unknown): Bargain | null {
  const bargain = readBargain(row(requestRow).bargain);
  return bargain && bargain.state === "waiting" ? bargain : null;
}

export function bargainCardTitle(bargain: Bargain, lang: Lang): string {
  return lang === "fr"
    ? `Le client demande ${moneyText(bargain.askedCents, lang)} (votre prix ${moneyText(bargain.fromCents, lang)})`
    : `The customer asks for ${moneyText(bargain.askedCents, lang)} (your price ${moneyText(bargain.fromCents, lang)})`;
}

export function yesButtonText(askedCents: number, lang: Lang): string {
  return lang === "fr" ? `Oui, ${moneyText(askedCents, lang)}` : `Yes, ${moneyText(askedCents, lang)}`;
}

/** After an answer, on the request: what this business said. */
export function answeredLineText(bargain: Bargain, lang: Lang): string {
  if (bargain.state === "waiting") return "";
  if (bargain.state === "best") return lang === "fr" ? "Vous avez dit : c’est votre meilleur prix." : "You said: this is your best price.";
  const now = bargain.answeredCents ?? bargain.askedCents;
  return lang === "fr" ? `Vous avez accepté ${moneyText(now, lang)}.` : `You agreed to ${moneyText(now, lang)}.`;
}

export * from "./package-bargain-settings.ts";

// ---------------------------------------------------------------------------
// Fixed strings (each needs a French entry in french-dom.ts).
// ---------------------------------------------------------------------------

export const BARGAIN_STRINGS: readonly string[] = [
  "Ask for a better price",
  "What price would work for you?",
  "Send",
  "Sending...",
  "Not now",
  LATE_TEXT,
  BEST_TEXT_EN,
  "The customer asks for a better price",
  "I can do...",
  "Your price",
  "This is my best price",
  "Send my price",
  "Sending your answer...",
  "Between what the customer asks and your price.",
  "Bargaining",
  "Let customers ask for a better price",
  "Customers may ask for up to this much off",
  "Open settings",
  "Dismiss",
  "Type the price you want.",
  "Type a price lower than the price now.",
  "That is too low. Try a higher price.",
  "That is too low. You can still choose their price.",
  "You already asked this business for a better price.",
  "This business does not bargain.",
  "This business has not sent a price yet.",
  "You already chose this price.",
  "This was already answered.",
  "Your price must be lower than the price now and higher than what the customer asked.",
  "The customer did not ask for a better price.",
  "Answer sent.",
  "Choose a percent from 5 to 50.",
];
