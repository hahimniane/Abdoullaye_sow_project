/**
 * "Laawol gets my best price" (docs/LAAWOL_HANDLES.md), the customer's and the company's side, as pure rules:
 * the gate, the payload, the server's views, the countdown and every word in both languages.
 *
 * Words built here are rendered under data-no-translate (short ones such as "Both" or "Ready" must never run
 * through the French dictionary). Refusal sentences shown by the existing error paths are in
 * REQUEST_ERROR_MESSAGES / french-dom.ts.
 *
 * Pure: no React, no Firebase, no clock of its own.
 */

import { pausedKindBetween, windowDeadline, ZONE, type PausedKind } from "./business-clock.ts";
import { askAllPayload, type AskAllPayload } from "./package-ask-form.ts";
import { itemKey, type SendDraft, type ShipMode } from "./package-compare.ts";
import { moneyText, type Lang, type RequestOption } from "./package-requests.ts";
import { LAAWOL_WHATSAPP_DIGITS } from "./package-photo-ask.ts";

export type Priority = "both" | "price" | "fast";
export const PRIORITIES: readonly Priority[] = ["both", "price", "fast"];
export type HandledTag = "price" | "fast" | "both";

/** The customer's answers to the three questions. `how` "" = not answered yet ("Laawol" shows pre-selected). */
export type HandledChoice = { how: "" | "laawol" | "self"; priority: Priority; ready: boolean };
export const NO_CHOICE: HandledChoice = { how: "", priority: "both", ready: true };

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
const str = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);
const int = (value: unknown): number | null => (Number.isInteger(value) ? (value as number) : null);
const e164Of = (value: unknown): string => (/^\+[1-9]\d{7,14}$/.test(str(value, 30)) ? str(value, 30) : "");
const pausedOf = (value: unknown): PausedKind => (value === "weekend" || value === "holiday" ? value : "");
const priorityOf = (value: unknown): Priority => PRIORITIES.find((p) => p === value) ?? "both";

// ---------------------------------------------------------------------------
// The gate (listPackageRequestOptions.laawolHandles).
// ---------------------------------------------------------------------------

export type HandlesGate = {
  enabled: boolean;
  windowHours: number;
  fastWindowHours: number;
  closedDays: string[];
  callPhoneE164: string;
  whatsappE164: string;
};

export const NO_GATE: HandlesGate = { enabled: false, windowHours: 24, fastWindowHours: 6, closedDays: [], callPhoneE164: "", whatsappE164: "" };

export function readHandlesGate(answer: unknown): HandlesGate {
  const v = row(row(answer).laawolHandles);
  if (v.enabled !== true) return NO_GATE;
  const hours = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 && n <= 72 ? n : fallback;
  };
  return {
    enabled: true,
    windowHours: hours(v.windowHours, 24),
    fastWindowHours: hours(v.fastWindowHours, 6),
    closedDays: Array.isArray(v.closedDays) ? v.closedDays.map((d) => str(d, 10)).slice(0, 62) : [],
    callPhoneE164: e164Of(v.callPhoneE164),
    whatsappE164: e164Of(v.whatsappE164),
  };
}

/** The choice is offered: both gates on, and not on a company's own link. */
export function offersHandling(input: { gate: HandlesGate; askEnabled: boolean; viaBusiness: boolean }): boolean {
  return input.gate.enabled && input.askEnabled && !input.viaBusiness;
}

// ---------------------------------------------------------------------------
// What is sent.
// ---------------------------------------------------------------------------

/**
 * The rows with every item known by its merged key (the server's itemKey), whoever lists it. A guest's rows
 * already are; a signed-in customer's carry each company's own item ids.
 */
export function mergedKeyOptions(options: readonly RequestOption[]): RequestOption[] {
  return options.map((option) => {
    const merge = (route: NonNullable<RequestOption["routes"]>["sea"]) =>
      route ? { ...route, items: route.items.map((item) => ({ ...item, id: itemKey(item.categoryId, item.label) })) } : route;
    if (!option.routes) return option;
    return { ...option, routes: { sea: merge(option.routes.sea), air: merge(option.routes.air) } };
  });
}

export type HandlingPayload = AskAllPayload & { handling: { priority: Priority; ready: boolean } };

/** `submitPackageRequest {ask: true, askAll: true, handling}` (§4.2). */
export function handlingPayload(
  draft: SendDraft,
  options: readonly RequestOption[],
  choice: Pick<HandledChoice, "priority" | "ready">,
  extra: { lang: Lang; idempotencyKey: string; photoLater?: boolean },
): HandlingPayload {
  return { ...askAllPayload(draft, mergedKeyOptions(options), extra), handling: { priority: choice.priority, ready: choice.ready } };
}

// The choice is kept beside the form's draft, so a language switch or a return brings it back.
export const CHOICE_KEY = "laawol:handled-choice";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function saveChoice(storage: Store | null | undefined, choice: HandledChoice): void {
  try {
    if (choice.how === "") storage?.removeItem(CHOICE_KEY);
    else storage?.setItem(CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Storage blocked: the customer answers again.
  }
}

export function loadChoice(storage: Store | null | undefined): HandledChoice {
  try {
    const v = row(JSON.parse(storage?.getItem(CHOICE_KEY) ?? "null"));
    if (v.how !== "laawol" && v.how !== "self") return NO_CHOICE;
    return { how: v.how, priority: priorityOf(v.priority), ready: v.ready !== false };
  } catch {
    return NO_CHOICE;
  }
}

// ---------------------------------------------------------------------------
// What the server answers.
// ---------------------------------------------------------------------------

export type HandlingSent = { code: string; priority: Priority; ready: boolean; deadlineMs: number; pausedKind: PausedKind };

export function readHandlingSent(answer: unknown): HandlingSent | null {
  const v = row(row(answer).handling);
  const deadlineMs = Date.parse(str(v.deadline, 40));
  if (!Number.isFinite(deadlineMs)) return null;
  return { code: str(v.code, 20), priority: priorityOf(v.priority), ready: v.ready !== false, deadlineMs, pausedKind: pausedOf(v.pausedKind) };
}

export type HandledView = {
  priority: Priority;
  ready: boolean;
  code: string;
  phase: "waiting" | "result" | "closed";
  deadlineMs: number;
  extended: boolean;
  pausedKind: PausedKind;
  callPhoneE164: string;
  whatsappE164: string;
  result: { requestId: string; tag: HandledTag; otherCount: number } | null;
};

/** `ask.handling` of `getPackageRequestByToken` (§4.3); null on an ordinary ask. */
export function readHandledView(value: unknown): HandledView | null {
  const v = row(value);
  if (v.phase !== "waiting" && v.phase !== "result" && v.phase !== "closed") return null;
  const result = row(v.result);
  const requestId = str(result.requestId, 80);
  const deadlineMs = Date.parse(str(v.deadline, 40));
  return {
    priority: priorityOf(v.priority),
    ready: v.ready !== false,
    code: str(v.code, 20),
    phase: v.phase,
    deadlineMs: Number.isFinite(deadlineMs) ? deadlineMs : 0,
    extended: v.extended === true,
    pausedKind: pausedOf(v.pausedKind),
    callPhoneE164: e164Of(v.callPhoneE164),
    whatsappE164: e164Of(v.whatsappE164),
    result: requestId
      ? { requestId, tag: result.tag === "price" || result.tag === "fast" ? result.tag : "both", otherCount: Math.max(0, int(result.otherCount) ?? 0) }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Time.
// ---------------------------------------------------------------------------

export type Countdown = { hours: string; minutes: string; seconds: string; done: boolean };

/** "h : min : s" to the deadline; the hours may pass 24. */
export function countdownParts(deadlineMs: number, nowMs: number): Countdown {
  const total = Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return {
    hours: two(Math.floor(total / 3600)),
    minutes: two(Math.floor(total / 60) % 60),
    seconds: two(total % 60),
    done: total === 0,
  };
}

function formatted(ms: number, lang: Lang, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", { timeZone: ZONE, hourCycle: lang === "fr" ? "h23" : "h12", ...options }).format(new Date(ms));
}

/** "Wed, Jan 6, 10:00 AM" / "mer. 6 janv., 10:00". */
export function dateTimeText(ms: number, lang: Lang): string {
  return formatted(ms, lang, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ");
}

/** "Monday 6:00 PM" / "lundi 18:00". */
export function weekdayTimeText(ms: number, lang: Lang): string {
  const day = formatted(ms, lang, { weekday: "long" });
  const time = formatted(ms, lang, { hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ");
  return `${day} ${time}`;
}

/** "Jan 15" / "15 janv." from a "2027-01-15" date. */
export function dayText(key: string, lang: Lang): string {
  const ms = Date.parse(`${key}T12:00:00Z`);
  return Number.isFinite(ms) ? formatted(ms, lang, { month: "short", day: "numeric" }) : "";
}

/** "Weekend: your price by Monday 6:00 PM.", or "". */
export function pausedLine(kind: PausedKind, deadlineMs: number, lang: Lang): string {
  if (!kind || !deadlineMs) return "";
  const time = weekdayTimeText(deadlineMs, lang);
  if (lang === "fr") return `${kind === "weekend" ? "Week-end" : "Jour férié"} : votre prix d'ici ${time}.`;
  return `${kind === "weekend" ? "Weekend" : "Holiday"}: your price by ${time}.`;
}

/** The line above Send: computed from the window the customer is about to start, "" when it crosses no closed day. */
export function lastScreenLine(gate: HandlesGate, priority: Priority, nowMs: number, lang: Lang): string {
  const hours = priority === "fast" ? gate.fastWindowHours : gate.windowHours;
  const deadline = windowDeadline(nowMs, hours, priority === "fast", gate.closedDays);
  return pausedLine(pausedKindBetween(nowMs, deadline, gate.closedDays), deadline, lang);
}

// ---------------------------------------------------------------------------
// Words (§6 tables).
// ---------------------------------------------------------------------------

const EN = {
  howTitle: "How do you want your price?",
  laawol: "Laawol gets my best price",
  laawolLine: "One price. We do the work.",
  compare: "I compare myself",
  compareLine: "See every price and pick.",
  priorityTitle: "What matters most?",
  both: "Both",
  bothLine: "Good price, on time",
  price: "Lowest price",
  priceLine: "Cheapest",
  fast: "Fastest",
  fastLine: "Arrives soonest",
  readyTitle: "Are your things ready to send?",
  readyYes: "Yes, ready",
  readyYesLine: "I can bring them now",
  readyNo: "Just the price",
  readyNoLine: "Not ready yet",
  getPrice: "Get your price",
  waitingTitle: "Laawol is getting your price",
  timeLeft: "Time left",
  hours: "hours",
  minutes: "min",
  seconds: "sec",
  coming: "Your price is coming.",
  callLaawol: "Call Laawol",
  whatsappLaawol: "WhatsApp Laawol",
  code: "Request code",
  yourPrice: "Your price",
  tagPrice: "Lowest price",
  tagFast: "Fastest",
  tagBoth: "Best of both",
  accept: "Accept",
  seeOther: "See the other price",
  hideOthers: "Hide the other prices",
  priceReady: "Your price is ready",
  link: "See your request",
  readyToSend: "Ready to send now",
  needsFast: "Customer needs it fast",
  bestTitle: "Send your best price",
  bestLine: "Laawol is collecting prices from several companies.",
  bestSend: "Send this price",
  bestKeep: "This is my best price",
  notLower: "Enter a lower price, or tap This is my best price.",
  bestFinal: "Your price is final for this request.",
  answerBy: "Answer by",
  close: "Close",
  failed: "That did not work. Try again.",
};

export type Words = typeof EN;

const FR: Words = {
  howTitle: "Comment voulez-vous votre prix ?",
  laawol: "Laawol trouve mon meilleur prix",
  laawolLine: "Un seul prix. On s'occupe de tout.",
  compare: "Je compare moi-même",
  compareLine: "Voyez tous les prix et choisissez.",
  priorityTitle: "Qu'est-ce qui compte le plus ?",
  both: "Les deux",
  bothLine: "Bon prix, à temps",
  price: "Prix le plus bas",
  priceLine: "Le moins cher",
  fast: "Le plus rapide",
  fastLine: "Arrive le plus tôt",
  readyTitle: "Vos affaires sont-elles prêtes à partir ?",
  readyYes: "Oui, prêtes",
  readyYesLine: "Je peux les apporter maintenant",
  readyNo: "Juste le prix",
  readyNoLine: "Pas encore prêtes",
  getPrice: "Recevez votre prix",
  waitingTitle: "Laawol cherche votre prix",
  timeLeft: "Temps restant",
  hours: "heures",
  minutes: "min",
  seconds: "s",
  coming: "Votre prix arrive.",
  callLaawol: "Appeler Laawol",
  whatsappLaawol: "WhatsApp Laawol",
  code: "Code de la demande",
  yourPrice: "Votre prix",
  tagPrice: "Prix le plus bas",
  tagFast: "Le plus rapide",
  tagBoth: "Le meilleur des deux",
  accept: "Accepter",
  seeOther: "Voir l'autre prix",
  hideOthers: "Masquer les autres prix",
  priceReady: "Votre prix est prêt",
  link: "Voir votre demande",
  readyToSend: "Prêt à partir maintenant",
  needsFast: "Le client est pressé",
  bestTitle: "Envoyez votre meilleur prix",
  bestLine: "Laawol réunit les prix de plusieurs entreprises.",
  bestSend: "Envoyer ce prix",
  bestKeep: "C'est mon meilleur prix",
  notLower: "Entrez un prix plus bas, ou touchez C'est mon meilleur prix.",
  bestFinal: "Votre prix est définitif pour cette demande.",
  answerBy: "Répondez avant",
  close: "Fermer",
  failed: "Cela n'a pas marché. Réessayez.",
};

export function words(lang: Lang): Words {
  return lang === "fr" ? FR : EN;
}

export function tagText(tag: HandledTag, lang: Lang): string {
  const w = words(lang);
  return tag === "price" ? w.tagPrice : tag === "fast" ? w.tagFast : w.tagBoth;
}

export function byText(ms: number, lang: Lang): string {
  return lang === "fr" ? `D'ici ${dateTimeText(ms, lang)}` : `By ${dateTimeText(ms, lang)}`;
}

export function laterText(ms: number, lang: Lang): string {
  return lang === "fr" ? `Votre prix arrivera d'ici ${dateTimeText(ms, lang)}` : `Your price will come by ${dateTimeText(ms, lang)}`;
}

/**
 * The one line under the countdown: the weekend / holiday line and "By <time>" name the same moment, so only one
 * shows. Extended: "Your price will come by <time>"; else the weekend / holiday line; else "By <time>".
 */
export function deadlineLine(kind: PausedKind, deadlineMs: number, extended: boolean, lang: Lang): string {
  if (!deadlineMs) return "";
  if (extended) return laterText(deadlineMs, lang);
  return pausedLine(kind, deadlineMs, lang) || byText(deadlineMs, lang);
}

/** "Your price: $140.00" / "Votre prix : 140,00 $": French puts a space before the colon. */
export function labelled(label: string, value: string, lang: Lang): string {
  return `${label}${lang === "fr" ? " : " : ": "}${value}`;
}

/** "Arrives in about 14 to 21 days", "" without a range. */
export function arrivesAbout(transit: { minDays: number; maxDays: number } | null | undefined, lang: Lang): string {
  if (!transit) return "";
  return lang === "fr"
    ? `Arrive dans environ ${transit.minDays} à ${transit.maxDays} jours`
    : `Arrives in about ${transit.minDays} to ${transit.maxDays} days`;
}

export function arrivesBy(date: string, lang: Lang): string {
  const day = dayText(date, lang);
  if (!day) return "";
  return lang === "fr" ? `Arrive d'ici le ${day}` : `Arrives by ${day}`;
}

export function seeOthersText(count: number, lang: Lang): string {
  if (count <= 0) return "";
  if (count === 1) return words(lang).seeOther;
  return lang === "fr" ? `Voir les ${count} autres prix` : `See the other ${count} prices`;
}

/** "Laawol is getting your price · By Wed, Jan 6, 10:00 AM" for "My activity". */
export function activityLine(deadlineMs: number, lang: Lang): string {
  const title = words(lang).waitingTitle;
  return deadlineMs ? `${title} · ${byText(deadlineMs, lang)}` : title;
}

export function laawolWhatsAppUrl(whatsappE164: string): string {
  const digits = whatsappE164.replace(/\D/g, "") || LAAWOL_WHATSAPP_DIGITS;
  return `https://wa.me/${digits}`;
}

// ---------------------------------------------------------------------------
// Refusals (§6 "Refusals"). The screens that show them are data-no-translate, so the French is here, not in
// the DOM dictionary.
// ---------------------------------------------------------------------------

const REFUSALS: Record<string, { en: string; fr: string }> = {
  handling_off: { en: "This is not available right now. Compare the prices yourself.", fr: "Ce n'est pas disponible pour le moment. Comparez les prix vous-même." },
  handling_invalid: { en: "Choose how you want your price.", fr: "Choisissez comment vous voulez votre prix." },
  handled_not_ready: { en: "Your price is not ready yet.", fr: "Votre prix n'est pas encore prêt." },
  bargain_laawol: { en: "Laawol already asked for the best price.", fr: "Laawol a déjà demandé le meilleur prix." },
  best_price_not_asked: { en: "There is no best-price question on this request.", fr: "Il n'y a pas de demande de meilleur prix sur cette demande." },
  best_price_answered: { en: "You already sent your best price.", fr: "Vous avez déjà envoyé votre meilleur prix." },
  best_price_closed: { en: "This request is closed.", fr: "Cette demande est fermée." },
  best_price_not_lower: { en: "Enter a lower price, or tap This is my best price.", fr: "Entrez un prix plus bas, ou touchez C'est mon meilleur prix." },
  handled_price_final: { en: "Your price is final for this request.", fr: "Votre prix est définitif pour cette demande." },
  handled_not_found: { en: "This request was not found.", fr: "Cette demande est introuvable." },
  handled_already_sent: { en: "The price was already sent to the customer.", fr: "Le prix a déjà été envoyé au client." },
  handled_settings_invalid: { en: "Check the settings.", fr: "Vérifiez les réglages." },
  // Existing code, also refused on "Send this price" (§4.7).
  estimate_locked: { en: "Someone else is writing the estimate.", fr: "Quelqu’un d’autre rédige l’estimation." },
};

/** The sentence for one of this feature's refusal codes in `lang`; "" for any other code. */
export function handledRefusalText(reason: string, lang: Lang, details: Record<string, unknown> = {}): string {
  if (reason === "best_price_too_low") {
    const floor = Number(details.floorCents);
    return Number.isInteger(floor) && floor > 0 ? tooLowText(floor, lang) : lang === "fr" ? "C'est sous votre prix le plus bas." : "That is below your lowest price.";
  }
  const words = REFUSALS[reason];
  return words ? words[lang === "fr" ? "fr" : "en"] : "";
}

// ---------------------------------------------------------------------------
// The company's side (§4.7).
// ---------------------------------------------------------------------------

export type BestPriceAsk = {
  fromCents: number;
  floorCents: number;
  answer: "" | "lowered" | "best";
  priceCents: number | null;
};

export function readBestPriceAsk(value: unknown): BestPriceAsk | null {
  const v = row(value);
  const fromCents = int(v.fromCents);
  if (fromCents === null || fromCents <= 0) return null;
  return {
    fromCents,
    floorCents: Math.max(0, int(v.floorCents) ?? 0),
    answer: v.answer === "lowered" || v.answer === "best" ? v.answer : "",
    priceCents: int(v.priceCents),
  };
}

export type ChildHandling = { ready: boolean; fast: boolean; final: boolean; bestPriceAsk: BestPriceAsk | null };

/** A company's request under "Laawol gets my best price", or null. */
export function childHandlingOf(request: unknown): ChildHandling | null {
  const v = row(row(request).handling);
  if (v.by !== "laawol") return null;
  return { ready: v.ready === true, fast: v.fast === true, final: v.final === true, bestPriceAsk: readBestPriceAsk(v.bestPriceAsk) };
}

/** The best-price question is open: asked, not answered, not final. */
export function bestPriceOpen(handling: ChildHandling | null): boolean {
  return Boolean(handling && !handling.final && handling.bestPriceAsk && handling.bestPriceAsk.answer === "");
}

/** Dollars typed by the company to cents; null when it is not an amount. */
export function typedCents(value: string, lang: Lang): number | null {
  let text = value.trim().replace(/[$\s\u00a0\u202f]/g, "");
  if (lang === "fr" || /^\d+,\d{1,2}$/.test(text)) text = text.replace(",", ".");
  else text = text.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents > 0 ? cents : null;
}

export function tooLowText(floorCents: number, lang: Lang): string {
  const price = moneyText(floorCents, lang);
  return lang === "fr" ? `C'est sous votre prix le plus bas (${price}).` : `That is below your lowest price (${price}).`;
}

export function bestSentText(cents: number, lang: Lang): string {
  const price = moneyText(cents, lang);
  return lang === "fr" ? `Meilleur prix envoyé : ${price}` : `Best price sent: ${price}`;
}

/** What "Send this price" does with the typed amount, before the server is asked. */
export function bestPriceCheck(typed: string, ask: BestPriceAsk, lang: Lang): { cents: number } | { error: string } {
  const cents = typedCents(typed, lang);
  if (cents === null || cents > ask.fromCents) return { error: words(lang).notLower };
  if (cents < ask.floorCents) return { error: tooLowText(ask.floorCents, lang) };
  return { cents };
}

/** `answerBetterPrice {action: "best_price"}`. An amount equal to the price now is "best" on the server. */
export function bestPricePayload(businessId: string, requestId: string, answer: "lower" | "best", cents?: number) {
  return { action: "best_price" as const, businessId, requestId, answer, ...(answer === "lower" ? { cents } : {}) };
}

export function answerByLine(ms: number, lang: Lang): string {
  return ms > 0 ? `${words(lang).answerBy} ${dateTimeText(ms, lang)}.` : "";
}

// ---------------------------------------------------------------------------
// "My activity": the customer's own handled asks (`packageAsks` read by `sender.uid`; the document holds no price).
// ---------------------------------------------------------------------------

export type HandledAskRow = { id: string; token: string; destination: string; code: string; sent: boolean; deadlineMs: number; createdAtMs: number };

export function handledAskRows(docs: readonly { id: string; data: unknown }[]): HandledAskRow[] {
  const out: HandledAskRow[] = [];
  for (const doc of docs) {
    const v = row(doc.data);
    const handling = row(v.handling);
    if (v.handledBy !== "laawol" || v.status !== "open" || !str(v.token, 60)) continue;
    out.push({
      id: doc.id,
      token: str(v.token, 60),
      destination: str(v.destinationCountryName, 120),
      code: str(handling.code, 20),
      sent: handling.state === "sent",
      deadlineMs: Number(handling.deadlineMs) || 0,
      createdAtMs: Number(v.createdAtMs) || 0,
    });
  }
  return out.sort((a, b) => b.createdAtMs - a.createdAtMs);
}
