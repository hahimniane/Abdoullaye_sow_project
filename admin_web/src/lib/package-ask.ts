/**
 * The ask page (docs/ASK_BUSINESSES.md §5.3, §5.4, §8.4-8.6): the customer's
 * prices from several businesses, choosing one, changing, asking again.
 *
 * Pure: no Firebase, no React. The page reads the server's view through
 * `readAskView` (so a field a server leaves out never crashes the page), shows
 * time left from the server's `now`, and builds each action's payload here.
 * Sentences built from data (money, dates, time left, counts) are produced in
 * the page's language and rendered `data-no-translate`; fixed strings live in
 * the components and french-dom.ts.
 */

import { readArrival, readCanMeet, readNeededBy, type Arrival, type CanMeet, type NeededBy } from "./arrive-by.ts";
import { EXAMPLE_TENTHS, SECOND_EXAMPLE_TENTHS, perKgUnknownText, readPerKgView, totalAt, type PerKgView } from "./package-per-kg.ts";
import { clarityOf, withoutSavings, type Clarity } from "./estimate-display.ts";
import { readCarDetails, type CarDetails } from "./package-cars.ts";
import { pieceKindLabel } from "./piece-drafts.ts";
import { readBargainInfo, type BargainInfo } from "./package-bargain.ts";
import { readMessageSummary, type MessageSummary } from "./request-messages.ts";
import {
  PICKUP_HOURS,
  parseWindow,
  windowFits,
  whenText,
} from "./package-compare.ts";
import {
  REQUEST_ERROR_MESSAGES,
  REQUEST_LIMITS,
  dateKeyValid,
  dayIsOpen,
  moneyText,
  pickableDays,
  weekdayOfKey,
  type Lang,
  type RequestLocation,
  type WeekHours,
} from "./package-requests.ts";
import { readHandledView, type HandledView } from "./laawol-handles.ts";

export const ASK_POLL_MS = 30_000;
/** A customer's answer to a business's question (the server's limit). */
export const ANSWER_MAX = 500;

export type OfferState = "waiting" | "priced" | "declined" | "no_answer" | "chosen" | "not_chosen" | "closed";
const OFFER_STATES: readonly OfferState[] = ["waiting", "priced", "declined", "no_answer", "chosen", "not_chosen", "closed"];

/** The ready questions a business taps about one item (docs/REQUEST_FIXES.md §1). */
export const QUESTION_ASKS = ["what", "photo", "count", "size"] as const;
export type QuestionAsk = (typeof QUESTION_ASKS)[number];

export type AskQuestion = {
  id: string;
  text: string;
  /** The same question in French (the ready questions are written in both languages). */
  textFr: string;
  /** The item it is about, or "" for a question about the whole request. */
  pieceId: string;
  asks: QuestionAsk[];
  askedAt: string;
  answer: string;
  answeredAt: string;
  /** A photo came in for it. */
  photo: boolean;
  /** Answered with words or, when a photo was asked for, with the photo. */
  answered: boolean;
};

/** Why a price went up (the server's `RAISE_REASONS`). */
export const RAISE_REASONS = ["more_items", "bigger", "typo", "other"] as const;
export type RaiseReason = (typeof RAISE_REASONS)[number];
export type PriceRaise = { fromCents: number; toCents: number; reason: RaiseReason | ""; text: string; at: string };
export type DeclinedLine = { id: string; kind: string; description: string };

export type LeftOut = "cars" | "packages" | "";

export type AskWhen = { timeZone: string; locations: RequestLocation[] };

export type AskOffer = {
  requestId: string;
  businessId: string;
  businessName: string;
  /** Only for the ask's signed-in owner (docs/BUSINESS_NUMBERS.md): the number as saved, and "" or +E.164. */
  businessPhone: string;
  businessPhoneE164: string;
  profileImageUrl: string;
  rating: number | null;
  reviewCount: number;
  coversLoss: boolean;
  departureKey: string;
  slow: boolean;
  state: OfferState;
  auto: boolean;
  version: number;
  totalCents: number | null;
  itemsCents: number | null;
  pickupFeeCents: number | null;
  pieces: { id: string; cents: number }[];
  /** The items this business cannot take (docs/REQUEST_FIXES.md §3). */
  declined: DeclinedLine[];
  /** "Takes 1 of 2 items", or null before a price. */
  takes: { count: number; of: number } | null;
  /** Each time the price went up: old price, new price and why. */
  raises: PriceRaise[];
  /** Free lines, normal prices and the saving (docs/PRICE_CLARITY.md). */
  clarity: Clarity | null;
  note: string;
  /** A price per kg (docs/PRICE_PER_KG.md); without a weight, `totalCents` is for 10 kg. */
  perKg?: PerKgView | null;
  sentAt: string;
  /** "Arrives about 12/28 - 01/02" and the answer to "by my date" (docs/ARRIVE_BY.md); null on a price without a range. */
  arrival?: Arrival | null;
  canMeet?: CanMeet | null;
  /** The days the company said it takes (docs/ARRIVE_BY.md), for "Arrives in about". */
  transit?: { minDays: number; maxDays: number } | null;
  choosable: boolean;
  /** It only asked something: who it is stays unknown until it sends a price (docs/HIDE_BUSINESS_NAMES.md). */
  anonymous?: boolean;
  /** What this company was not asked to take: its price is for the rest only. "" when it was asked for everything. */
  leftOut?: LeftOut;
  questions: AskQuestion[];
  when: AskWhen;
  /** docs/ASK_DISCOUNT.md: may the customer ask this business for a better price, and what came of it. */
  bargain?: BargainInfo;
  /** docs/REQUEST_VOICE.md: the conversation with this business (summary, open, closed reason). */
  messages?: MessageSummary;
};

export type AskChosen = {
  requestId: string;
  businessId: string;
  businessName: string;
  businessPhone: string;
  /** "" when the saved number has no country code: then Call only, no WhatsApp. */
  businessPhoneE164: string;
  token: string;
  code: string;
  status: string;
  totalCents: number | null;
  perKg?: PerKgView | null;
  plannedDate: string;
  plannedWindow: { from: string; to: string } | null;
  pickup: { date: string; window: string } | null;
  location: { label: string; address: string } | null;
};

export type AskView = {
  id: string;
  token: string;
  status: "open" | "chosen" | "ended" | "cancelled";
  endReason: string;
  language: Lang;
  shipMode: "sea" | "air";
  handoff: "bring_in" | "collect";
  destination: { id: string; name: string };
  sender: { name: string };
  receiver: { name: string };
  pickupAddress: string;
  pieces: { id: string; kind: string; description: string; photoCount: number; car: CarDetails | null; said: string }[];
  /** The customer never learns who was asked or how many: `count` and `answeredCount` are 0 (docs/HIDE_BUSINESS_NAMES.md). */
  namesHidden?: boolean;
  count: number;
  answeredCount: number;
  pricedCount: number;
  lowestCents: number | null;
  createdAt: string;
  answerBy: string;
  endsAt: string;
  now: string;
  offers: AskOffer[];
  /** "When do you need it?" the customer gave (docs/ARRIVE_BY.md), or null. */
  neededBy?: NeededBy | null;
  chosen: AskChosen | null;
  /** The customer asked to add the photo later and it is still wanted: the page offers the upload. */
  photoAskOpen: boolean;
  canChoose: boolean;
  canSwitch: boolean;
  canAskAgain: boolean;
  canCancel: boolean;
  nextAskToken: string;
  /** The viewer is the ask's signed-in owner: the offers carry each company's phone (docs/BUSINESS_NUMBERS.md). */
  phonesForAccount: boolean;
  /**
   * Calls through Laawol (docs/LAAWOL_CALLS.md): the switch is on AND the viewer is signed in. Then the cards
   * lead with "Call free"; otherwise they keep today's phone line.
   */
  callsEnabled: boolean;
  /** The switch alone (optional on the server): a guest's sign-in line then reads "Sign in to call". */
  callsOn: boolean;
  /** "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.3); absent on an ordinary ask. */
  handling?: HandledView | null;
};

type Row = Record<string, unknown>;
const row = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});
/** A +E.164 number from the server, or "". */
const e164Of = (value: unknown): string => (/^\+[1-9]\d{7,14}$/.test(String(value ?? "").trim()) ? String(value).trim() : "");
const str = (value: unknown, max = 600): string => String(value ?? "").trim().slice(0, max);
const int = (value: unknown): number | null => (Number.isInteger(value) ? (value as number) : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function readHours(value: unknown): WeekHours | null {
  return value && typeof value === "object" ? (value as WeekHours) : null;
}

function readWindowObject(value: unknown): { from: string; to: string } | null {
  const v = row(value);
  return typeof v.from === "string" && typeof v.to === "string" && v.from && v.to ? { from: v.from, to: v.to } : null;
}

export function readRaises(value: unknown): PriceRaise[] {
  return list(value)
    .map((r) => ({
      fromCents: int(row(r).fromCents) ?? 0,
      toCents: int(row(r).toCents) ?? 0,
      reason: (RAISE_REASONS.includes(row(r).reason as RaiseReason) ? row(r).reason : "") as RaiseReason | "",
      text: str(row(r).text, 120),
      at: str(row(r).at, 40),
    }))
    .filter((r) => r.fromCents > 0 && r.toCents > r.fromCents);
}

export function readDeclined(value: unknown): DeclinedLine[] {
  return list(value)
    .map((d) => ({ id: str(row(d).id, 10), kind: str(row(d).kind, 20), description: str(row(d).description, 120) }))
    .filter((d) => d.id);
}

function readOffer(value: unknown): AskOffer {
  const v = row(value);
  const when = row(v.when);
  const state = OFFER_STATES.includes(v.state as OfferState) ? (v.state as OfferState) : "closed";
  return {
    requestId: str(v.requestId, 80),
    businessId: str(v.businessId, 80),
    businessName: str(v.businessName, 120),
    businessPhone: str(v.businessPhone, 40),
    businessPhoneE164: e164Of(v.businessPhoneE164),
    profileImageUrl: str(v.profileImageUrl, 600),
    rating: typeof v.rating === "number" && Number(v.reviewCount) > 0 ? v.rating : null,
    reviewCount: Number(v.reviewCount) > 0 ? Number(v.reviewCount) : 0,
    coversLoss: v.coversLoss === true,
    departureKey: str(v.departureKey, 20),
    slow: v.slow === true,
    state,
    auto: v.auto === true,
    version: int(v.version) ?? 0,
    totalCents: int(v.totalCents),
    itemsCents: int(v.itemsCents),
    pickupFeeCents: int(v.pickupFeeCents),
    pieces: list(v.pieces).map((p) => ({ id: str(row(p).id, 80), cents: int(row(p).cents) ?? 0 })),
    declined: readDeclined(v.declined),
    takes: int(row(v.takes).of) !== null && (int(row(v.takes).of) as number) > 0 ? { count: int(row(v.takes).count) ?? 0, of: int(row(v.takes).of) as number } : null,
    raises: readRaises(v.raises),
    clarity: clarityOf(v.clarity),
    note: str(v.note, 600),
    perKg: readPerKgView(v.perKg),
    sentAt: str(v.sentAt, 40),
    arrival: readArrival(v.arrival),
    canMeet: readCanMeet(v.canMeet),
    transit: int(row(v.transit).minDays) !== null && int(row(v.transit).maxDays) !== null ? { minDays: row(v.transit).minDays as number, maxDays: row(v.transit).maxDays as number } : null,
    choosable: v.choosable === true,
    anonymous: v.anonymous === true,
    leftOut: v.leftOut === "cars" || v.leftOut === "packages" ? v.leftOut : "",
    bargain: readBargainInfo(v),
    messages: readMessageSummary(v),
    questions: list(v.questions).map((q) => ({
      id: str(row(q).id, 80),
      text: str(row(q).text, 600),
      textFr: str(row(q).textFr, 600) || str(row(q).text, 600),
      pieceId: str(row(q).pieceId, 10),
      asks: list(row(q).asks).filter((a): a is QuestionAsk => QUESTION_ASKS.includes(a as QuestionAsk)),
      askedAt: str(row(q).askedAt, 40),
      answer: str(row(q).answer, 600),
      answeredAt: str(row(q).answeredAt, 40),
      photo: row(q).photo === true,
      // An older server sends no flag: answered when it has words.
      answered: row(q).answered === true || Boolean(str(row(q).answer, 600)),
    })),
    when: {
      timeZone: str(when.timeZone, 60) || "America/New_York",
      locations: list(when.locations).map((l) => ({
        id: str(row(l).id, 80),
        label: str(row(l).label, 120),
        address: str(row(l).address, 300),
        hours: readHours(row(l).hours),
      })),
    },
  };
}

function readChosen(value: unknown): AskChosen | null {
  const v = row(value);
  if (!str(v.requestId, 80)) return null;
  const pickup = row(v.pickup);
  const location = row(v.location);
  return {
    requestId: str(v.requestId, 80),
    businessId: str(v.businessId, 80),
    businessName: str(v.businessName, 120),
    businessPhone: str(v.businessPhone, 40),
    businessPhoneE164: e164Of(v.businessPhoneE164),
    token: str(v.token, 60),
    code: str(v.code, 20),
    status: str(v.status, 30),
    totalCents: int(v.totalCents),
    perKg: readPerKgView(v.perKg),
    plannedDate: str(v.plannedDate, 12),
    plannedWindow: readWindowObject(v.plannedWindow),
    pickup: str(pickup.date, 12) ? { date: str(pickup.date, 12), window: str(pickup.window, 20) } : null,
    location: str(location.label, 120) || str(location.address, 300) ? { label: str(location.label, 120), address: str(location.address, 300) } : null,
  };
}

/** Reads `{ask: view}` from `getPackageRequestByToken {askToken}`; null when it is not a view. */
export function readAskView(value: unknown): AskView | null {
  const v = row(value);
  const status = v.status as AskView["status"];
  if (!str(v.token, 60) || !["open", "chosen", "ended", "cancelled"].includes(status)) return null;
  const destination = row(v.destination);
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md): each company's final price only, and the Laawol code.
  const handling = readHandledView(v.handling);
  const offers = list(v.offers).map(readOffer).filter((offer) => offer.requestId);
  const chosen = readChosen(v.chosen);
  return {
    id: str(v.id, 80),
    token: str(v.token, 60),
    status,
    endReason: str(v.endReason, 30),
    language: v.language === "fr" ? "fr" : "en",
    shipMode: v.shipMode === "air" ? "air" : "sea",
    handoff: v.handoff === "collect" ? "collect" : "bring_in",
    destination: { id: str(destination.id, 60), name: str(destination.name, 120) },
    sender: { name: str(row(v.sender).name, 120) },
    receiver: { name: str(row(v.receiver).name, 120) },
    pickupAddress: str(v.pickupAddress, 300),
    pieces: list(v.pieces).map((p) => ({
      id: str(row(p).id, 80),
      kind: str(row(p).kind, 20),
      description: str(row(p).description, 200),
      photoCount: int(row(p).photoCount) ?? 0,
      car: str(row(p).kind, 20) === "car" ? readCarDetails(p) : null,
      said: str(row(p).said, 500),
    })),
    namesHidden: v.namesHidden === true,
    count: int(v.count) ?? 0,
    answeredCount: int(v.answeredCount) ?? 0,
    pricedCount: int(v.pricedCount) ?? 0,
    lowestCents: int(v.lowestCents),
    createdAt: str(v.createdAt, 40),
    answerBy: str(v.answerBy, 40),
    endsAt: str(v.endsAt, 40),
    now: str(v.now, 40),
    offers: handling ? offers.map((offer) => ({ ...offer, clarity: withoutSavings(offer.clarity) })) : offers,
    neededBy: readNeededBy(v.neededBy),
    chosen: chosen && handling?.code ? { ...chosen, code: handling.code } : chosen,
    photoAskOpen: v.photoAskOpen === true,
    canChoose: v.canChoose === true,
    canSwitch: v.canSwitch === true,
    canAskAgain: v.canAskAgain === true,
    canCancel: v.canCancel === true,
    nextAskToken: str(v.nextAskToken, 60),
    phonesForAccount: v.phonesForAccount === true,
    callsEnabled: v.callsEnabled === true,
    callsOn: v.callsOn === true || v.callsEnabled === true,
    handling,
  };
}

// ---------------------------------------------------------------------------
// Links.
// ---------------------------------------------------------------------------

/** The page's link as WhatsApp writes it. */
export function askLink(token: string): string {
  return `/a/${token}`;
}

/** The same page in its query form (works on a host that has no `/a/` rewrite). */
export function askQueryLink(token: string): string {
  return `/?service=package-ask&a=${encodeURIComponent(token)}`;
}

/** The request page of the chosen business (`/e/<token>`). */
export function requestLink(token: string): string {
  return `/e/${token}`;
}

// ---------------------------------------------------------------------------
// Time, in the page's language (US month-first and 12-hour in English).
// ---------------------------------------------------------------------------

const NARROW_SPACES = /[  ]/g;

/** "Fri, Dec 4, 6:00 PM" / "ven. 4 déc., 18:00" in a zone (the device's when `zone` is empty). */
export function askDeadlineText(ms: number, zone: string, lang: Lang): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  try {
    return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
      // French says the whole day ("avant le jeudi 31 déc."), never "avant le jeu." (12/30 tester).
      weekday: lang === "fr" ? "long" : "short",
      month: "short",
      day: "numeric",
      // French shows 24-hour time: "02:08", never a bare "2:08" that reads as afternoon or night.
      hour: lang === "fr" ? "2-digit" : "numeric",
      minute: "2-digit",
      hour12: lang !== "fr",
      ...(zone ? { timeZone: zone } : {}),
    })
      .format(new Date(ms))
      .replace(NARROW_SPACES, " ");
  } catch {
    return "";
  }
}

/** "Sat, Dec 5" / "samedi 5 déc.". */
export function askDayText(ms: number, zone: string, lang: Lang): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  try {
    return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
      weekday: lang === "fr" ? "long" : "short",
      month: "short",
      day: "numeric",
      ...(zone ? { timeZone: zone } : {}),
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

export function isoMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * The server's clock now: its `now` at the time of the answer plus what has
 * passed on this device since (a difference, so a wrong device clock does not
 * matter).
 */
export function serverNowMs(view: Pick<AskView, "now">, fetchedAtDeviceMs: number, deviceNowMs: number): number {
  const base = isoMs(view.now);
  return base > 0 ? base + Math.max(0, deviceNowMs - fetchedAtDeviceMs) : deviceNowMs;
}

/** "1 day 4 h left" / "5 h 12 min left" / "42 min left" / "Less than a minute left" / "" once over. */
export function timeLeftText(endMs: number, nowMs: number, lang: Lang): string {
  const fr = lang === "fr";
  const left = endMs - nowMs;
  if (!Number.isFinite(left) || endMs <= 0 || left <= 0) return "";
  const minutes = Math.floor(left / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  let span: string;
  if (days > 0) span = fr ? `${days} j ${hours} h` : `${days} ${days === 1 ? "day" : "days"} ${hours} h`;
  else if (hours > 0) span = `${hours} h ${mins} min`;
  else if (minutes > 0) span = `${minutes} min`;
  else return fr ? "Moins d’une minute restante" : "Less than a minute left";
  return fr ? `Il reste ${span}` : `${span} left`;
}

// ---------------------------------------------------------------------------
// Words for the page.
// ---------------------------------------------------------------------------

/** "We are asking for your prices...": nobody sent a price yet. Never a time, never how many companies. */
export function askingText(lang: Lang): string {
  return lang === "fr"
    ? "Nous demandons vos prix. Vous recevrez un message WhatsApp dès qu’un prix arrive."
    : "We are asking for your prices. You will get a WhatsApp message as soon as one arrives.";
}

/** The company asking, when who it is stays unknown until its price. */
export function offerName(offer: Pick<AskOffer, "businessName" | "anonymous">, lang: Lang): string {
  return offer.anonymous ? (lang === "fr" ? "Une entreprise" : "A company") : offer.businessName;
}

/** "This price is for the packages only, not the car.", "" when the company was asked for everything. */
export function leftOutText(offer: Pick<AskOffer, "leftOut">, lang: Lang): string {
  if (offer.leftOut === "cars") return lang === "fr" ? "Ce prix est pour les colis seulement, pas pour la voiture." : "This price is for the packages only, not the car.";
  if (offer.leftOut === "packages") return lang === "fr" ? "Ce prix est pour la voiture seulement, pas pour les colis." : "This price is for the car only, not the packages.";
  return "";
}

/**
 * "3 have answered" / "No answer yet": only how many answered, never out of how many (nobody learns how many
 * businesses there are). With names hidden: no number at all.
 */
export function answeredText(view: Pick<AskView, "answeredCount" | "namesHidden"> & Partial<Pick<AskView, "pricedCount">>, lang: Lang): string {
  if (view.namesHidden) {
    if (!((view.pricedCount ?? 0) > 0)) return askingText(lang);
    return lang === "fr" ? "Choisissez le prix que vous voulez." : "Choose the price you want.";
  }
  const n = view.answeredCount;
  if (lang === "fr") return n <= 0 ? "Aucune réponse pour l’instant" : n === 1 ? "1 entreprise a répondu" : `${n} entreprises ont répondu`;
  return n <= 0 ? "No answer yet" : n === 1 ? "1 business has answered" : `${n} businesses have answered`;
}

/** "Pickup included" / "With $20.00 pickup" / "" for a drop-off. */
export function offerPickupText(offer: Pick<AskOffer, "pickupFeeCents">, handoff: AskView["handoff"], lang: Lang): string {
  if (handoff !== "collect") return "";
  const fee = offer.pickupFeeCents ?? 0;
  if (fee > 0) return lang === "fr" ? `dont ${moneyText(fee, lang)} de collecte` : `With ${moneyText(fee, lang)} pickup`;
  return lang === "fr" ? "Collecte comprise" : "Pickup included";
}

/** The price line: "$175.00", "" without one. */
export function offerPriceText(offer: Pick<AskOffer, "totalCents" | "perKg">, lang: Lang): string {
  return offer.totalCents === null ? "" : perKgUnknownText(offer.perKg, lang) || moneyText(offer.totalCents, lang);
}

export type OfferLabel = "waiting" | "declined" | "no_answer" | "no_price";

/** Why a card has no price to show ("" when it has one). */
export function offerLabel(offer: Pick<AskOffer, "state" | "totalCents">): OfferLabel | "" {
  if (offer.state === "waiting") return "waiting";
  if (offer.state === "declined") return "declined";
  if (offer.state === "no_answer") return "no_answer";
  // Closed by the customer's choice, a cancel or the end before it answered:
  // "Not chosen" would blame a business that was never in the running.
  if ((offer.state === "not_chosen" || offer.state === "closed") && offer.totalCents === null) return "no_price";
  return "";
}

/** A card the customer can no longer act on is drawn quieter; their choice and the prices they can take are not. */
export function offerIsQuiet(offer: Pick<AskOffer, "state">, canChoose: boolean): boolean {
  return !canChoose && offer.state !== "chosen" && offer.state !== "priced";
}

export const OFFER_LABEL_TEXT: Record<OfferLabel, string> = {
  waiting: "Waiting for their price",
  declined: "Not for them",
  no_answer: "Did not answer",
  no_price: "No price sent",
};

export type OfferSort = "price" | "soonest" | "rating";
export const OFFER_SORTS: readonly OfferSort[] = ["price", "soonest", "rating"];
export const OFFER_SORT_LABELS: Record<OfferSort, string> = {
  price: "Lowest price",
  soonest: "Leaves first",
  rating: "Best rated",
};

/** Its price covers the whole request: nothing refused, nothing it was not asked for. */
const forEverything = (offer: AskOffer) => offer.declined.length === 0 && !offer.leftOut;

const hasPrice = (offer: AskOffer) => offer.totalCents !== null && (offer.state === "priced" || offer.state === "chosen" || offer.state === "not_chosen" || offer.state === "closed");

/**
 * Offers with a price first, in the order asked for; then the businesses still
 * waiting; then the rest (not for them, no answer), each in the server's order.
 */
export function sortOffers(offers: readonly AskOffer[], sort: OfferSort): AskOffer[] {
  const MAX = Number.MAX_SAFE_INTEGER;
  const total = (o: AskOffer) => o.totalCents ?? MAX;
  const rating = (o: AskOffer) => o.rating ?? -1;
  const departure = (o: AskOffer) => o.departureKey || "9999-99-99";
  const name = (a: AskOffer, b: AskOffer) => a.businessName.localeCompare(b.businessName) || a.businessId.localeCompare(b.businessId);
  // A price for everything comes before a price for some of it: a lower
  // total for fewer items is not the lower price (docs/REQUEST_FIXES.md §3).
  const partial = (o: AskOffer) => (forEverything(o) ? 0 : 1);
  const order: Record<OfferSort, (a: AskOffer, b: AskOffer) => number> = {
    price: (a, b) => partial(a) - partial(b) || total(a) - total(b) || name(a, b),
    soonest: (a, b) => departure(a).localeCompare(departure(b)) || total(a) - total(b) || name(a, b),
    rating: (a, b) => rating(b) - rating(a) || b.reviewCount - a.reviewCount || total(a) - total(b) || name(a, b),
  };
  const priced = offers.filter(hasPrice).sort(order[sort]);
  const waiting = offers.filter((o) => !hasPrice(o) && o.state === "waiting");
  const rest = offers.filter((o) => !hasPrice(o) && o.state !== "waiting");
  return [...priced, ...waiting, ...rest];
}

export type OfferBadge = "lowest" | "covers_loss" | "leaves_first" | "";
export const OFFER_BADGE_TEXT: Record<Exclude<OfferBadge, "">, string> = {
  lowest: "Lowest price",
  covers_loss: "Pays back if lost",
  leaves_first: "Leaves first",
};

/** One short note per priced card: the lowest price, else the earliest departure, else a refund promise. */
export function offerBadges(offers: readonly AskOffer[]): Record<string, OfferBadge> {
  const priced = offers.filter((o) => o.state === "priced" && o.totalCents !== null);
  const out: Record<string, OfferBadge> = {};
  if (priced.length === 0) return out;
  // "Lowest price" goes to a price for everything when there is one.
  const whole = priced.filter(forEverything);
  const lowest = Math.min(...(whole.length > 0 ? whole : priced).map((o) => o.totalCents as number));
  // Prices per kg with no weight: the lowest must be so for a light bag AND
  // a heavy one, and against prices per kg only (docs/PRICE_PER_KG.md).
  const runners = whole.length > 0 ? whole : priced;
  const sure = !priced.some((o) => o.perKg && o.perKg.tenths === null) || (runners.every((o) => o.perKg) &&
    runners.some((o) => [EXAMPLE_TENTHS, SECOND_EXAMPLE_TENTHS].every((tenths) =>
      runners.every((other) => totalAt(o.perKg as PerKgView, tenths) <= totalAt(other.perKg as PerKgView, tenths)) && o.totalCents === lowest)));
  const dated = priced.filter((o) => o.departureKey).map((o) => o.departureKey).sort();
  const first = dated[0] ?? "";
  for (const offer of priced) {
    out[offer.requestId] =
      sure && priced.length > 1 && offer.totalCents === lowest && (whole.length === 0 || forEverything(offer)) ? "lowest"
        : first && offer.departureKey === first && priced.length > 1 ? "leaves_first"
          : offer.coversLoss ? "covers_loss" : "";
  }
  return out;
}

/** "4.9 (31) · leaves Tue, Dec 15" built from the departure key "2026-12-15". */
export function offerMetaText(offer: Pick<AskOffer, "rating" | "reviewCount" | "departureKey">, lang: Lang, dayText: (key: string, lang: Lang) => string): string {
  const parts: string[] = [];
  if (offer.rating !== null) parts.push(`★ ${offer.rating.toFixed(1)} (${offer.reviewCount})`);
  const day = offer.departureKey && dateKeyValid(offer.departureKey) ? dayText(offer.departureKey, lang) : "";
  if (day) parts.push(lang === "fr" ? `part le ${day}` : `leaves ${day}`);
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------
// Which screen.
// ---------------------------------------------------------------------------

export type AskScreen = "prices" | "chosen" | "ended" | "cancelled";

/** The screen a view opens on (contract §8.4-8.6). */
export function askScreen(view: Pick<AskView, "status" | "chosen">): AskScreen {
  if (view.status === "chosen" && view.chosen) return "chosen";
  if (view.status === "ended") return "ended";
  if (view.status === "cancelled") return "cancelled";
  return "prices";
}

/** Whether to keep asking the server for news: only an open ask changes by itself. */
export function shouldPoll(view: Pick<AskView, "status"> | null, hidden: boolean): boolean {
  return view !== null && view.status === "open" && !hidden;
}

/** Whether the page offers "Choose" on a card (the server's own flag, and a price to choose). */
export function mayChoose(view: Pick<AskView, "canChoose" | "canSwitch" | "chosen">, offer: Pick<AskOffer, "choosable" | "requestId">): boolean {
  if (!offer.choosable) return false;
  if (view.chosen) return view.canSwitch && view.chosen.requestId !== offer.requestId;
  return view.canChoose;
}

// ---------------------------------------------------------------------------
// Day and time after choosing.
// ---------------------------------------------------------------------------

export type ChooseWhen = {
  locationId: string;
  plannedDate: string;
  plannedWindow: string;
  pickupDate: string;
  pickupWindow: string;
  pickupNote: string;
};

export const EMPTY_WHEN: ChooseWhen = { locationId: "", plannedDate: "", plannedWindow: "", pickupDate: "", pickupWindow: "", pickupNote: "" };

/** The location a drop-off uses: the chosen one, or the only one. */
export function chosenLocation(when: AskWhen, state: Pick<ChooseWhen, "locationId">): RequestLocation | null {
  return when.locations.find((l) => l.id === state.locationId) ?? (when.locations.length === 1 ? when.locations[0] : null);
}

/** The problems with the day and time before choosing (the server's `cleanWhen` codes). */
export function chooseWhenProblems(handoff: AskView["handoff"], when: AskWhen, state: ChooseWhen, nowMs = Date.now()): string[] {
  const errors: string[] = [];
  const { min, max } = pickableDays(when.timeZone, nowMs);
  const inRange = (key: string) => dateKeyValid(key) && key >= min && key <= max;
  if (handoff === "bring_in") {
    const location = chosenLocation(when, state);
    if (!location) errors.push("location_invalid");
    if (!inRange(state.plannedDate)) errors.push("planned_date_invalid");
    else if (location && !dayIsOpen(location.hours, state.plannedDate)) errors.push("planned_day_closed");
    else if (location && !windowFits(state.plannedWindow, location.hours?.[weekdayOfKey(state.plannedDate)])) errors.push("window_invalid");
  } else {
    if (!inRange(state.pickupDate)) errors.push("pickup_date_invalid");
    if (!windowFits(state.pickupWindow, PICKUP_HOURS)) errors.push("pickup_window_invalid");
    if (state.pickupNote.trim().length > REQUEST_LIMITS.note) errors.push("text_too_long");
  }
  return errors;
}

export type ChooseWhenPayload =
  | { locationId: string; plannedDate: string; plannedWindow: { from: string; to: string } }
  | { pickup: { date: string; window: string; note: string } };

/** The `when` of a `choose` (contract §5.4). */
export function chooseWhenPayload(handoff: AskView["handoff"], when: AskWhen, state: ChooseWhen): ChooseWhenPayload {
  if (handoff === "collect") {
    return { pickup: { date: state.pickupDate, window: state.pickupWindow, note: state.pickupNote.trim() } };
  }
  const location = chosenLocation(when, state);
  return {
    locationId: location?.id ?? state.locationId,
    plannedDate: state.plannedDate,
    plannedWindow: parseWindow(state.plannedWindow) ?? { from: "", to: "" },
  };
}

// ---------------------------------------------------------------------------
// What is sent.
// ---------------------------------------------------------------------------

export function choosePayload(askToken: string, offer: Pick<AskOffer, "requestId" | "version">, when: ChooseWhenPayload) {
  return { askToken, action: "choose" as const, requestId: offer.requestId, version: offer.version, when };
}

export function askAgainPayload(askToken: string) {
  return { askToken, action: "ask_again" as const };
}

export function cancelPayload(askToken: string) {
  return { askToken, action: "cancel" as const };
}

export function answerPayload(askToken: string, requestId: string, questionId: string, text: string) {
  return { askToken, action: "answer" as const, requestId, questionId, text: text.trim().slice(0, ANSWER_MAX) };
}

/** `partialAware`: this page shows refused items itself, so the server keeps them out of the note. */
export function loadPayload(askToken: string) {
  return { askToken, partialAware: true as const, perKgAware: true as const };
}

/** The upload for a question about one item: `addPackageRequestPhotoByToken`. */
export function questionPhotoPayload(askToken: string, requestId: string, pieceId: string, imageBase64: string) {
  return { askToken, requestId, pieceId, imageBase64 };
}

/** What the page does about a refusal: keep the message, and reload when the picture changed. */
export function askRefusal(reason: string): { message: string; reload: boolean; changed: boolean } {
  const reload = ["estimate_changed", "ask_offer_unavailable", "ask_closed", "ask_switch_closed", "ask_paid"].includes(reason);
  return {
    message: REQUEST_ERROR_MESSAGES[reason] ?? "",
    reload,
    changed: reason === "estimate_changed",
  };
}

// ---------------------------------------------------------------------------
// The chosen screen.
// ---------------------------------------------------------------------------

/**
 * "They pick it up Sat, Dec 5, 10 AM–12 PM at 1500 Grand Concourse" or
 * "Bring it to Main store, 12 Rue … on Sat, Dec 5, 10 AM–12 PM".
 */
export function chosenPlanText(
  chosen: AskChosen,
  view: Pick<AskView, "handoff" | "pickupAddress">,
  lang: Lang,
): string {
  const fr = lang === "fr";
  if (view.handoff === "collect") {
    const when = chosen.pickup ? whenText(chosen.pickup.date, chosen.pickup.window, lang) : "";
    if (!when) return "";
    const at = view.pickupAddress ? (fr ? ` à ${view.pickupAddress}` : ` at ${view.pickupAddress}`) : "";
    return fr ? `${chosen.businessName} vient le chercher ${when}${at}` : `${chosen.businessName} picks it up ${when}${at}`;
  }
  const when = chosen.plannedDate ? whenText(chosen.plannedDate, chosen.plannedWindow, lang) : "";
  if (!when) return "";
  const place = chosen.location ? [chosen.location.label, chosen.location.address].filter(Boolean).join(", ") : "";
  const to = place ? (fr ? ` à ${place}` : ` to ${place}`) : "";
  return fr ? `Vous l’apportez ${when}${to}` : `You bring it ${when}${to}`;
}

/** "The other businesses are told for you" (never "The other 3"). */
export function othersToldText(lang: Lang): string {
  return lang === "fr" ? "Les autres entreprises sont prévenues à votre place" : "The other businesses are told for you";
}

/** "You chose Company C". */
export function youChoseText(name: string, lang: Lang): string {
  return lang === "fr" ? `Vous avez choisi ${name}` : `You chose ${name}`;
}

/** "Company C is told right away." line of the switch note. */
export function switchNoteText(name: string, lang: Lang): string {
  return lang === "fr"
    ? `Vous pouvez changer tant que l’entreprise n’a pas votre colis. ${name} est prévenue tout de suite.`
    : `You can switch until the business has your package. ${name} is told right away.`;
}

/** "Ended Sat, Dec 5, 6:00 PM". */
export function endedText(endsAtMs: number, lang: Lang): string {
  const when = askDeadlineText(endsAtMs, "", lang);
  return lang === "fr" ? `Terminé ${when}` : `Ended ${when}`;
}

// ---------------------------------------------------------------------------
// Sentences with a business's name in them (so the page can render them as typed).
// ---------------------------------------------------------------------------

/** "held until Sat, Dec 5" (the day the prices end). */
export function heldUntilText(endsAtMs: number, lang: Lang): string {
  const day = askDayText(endsAtMs, "", lang);
  if (!day) return "";
  return lang === "fr" ? `valable jusqu’au ${day}` : `held until ${day}`;
}

/** The choose button: "Choose Company C" or, when another business is already chosen, "Switch to Company C". */
export function chooseButtonText(name: string, switching: boolean, lang: Lang): string {
  if (lang === "fr") return switching ? `Passer à ${name}` : `Choisir ${name}`;
  return switching ? `Switch to ${name}` : `Choose ${name}`;
}

/** The day-and-time heading after choosing. */
export function whenHeadingText(handoff: AskView["handoff"], name: string, lang: Lang): string {
  if (lang === "fr") return handoff === "collect" ? `Quand ${name} doit-elle venir ?` : `Quand l’apporterez-vous à ${name} ?`;
  return handoff === "collect" ? `When should ${name} come?` : `When will you bring it to ${name}?`;
}

/** "Company C asks:" above a business's question. */
export function questionFromText(name: string, lang: Lang): string {
  return lang === "fr" ? `${name} demande :` : `${name} asks:`;
}

/** A question in the reader's language. */
export function questionText(q: Pick<AskQuestion, "text" | "textFr">, lang: Lang): string {
  return lang === "fr" ? q.textFr || q.text : q.text;
}

/** A question waits for a photo: it asked for one and none came. */
export function questionWantsPhoto(q: Pick<AskQuestion, "asks" | "photo">): boolean {
  return q.asks.includes("photo") && !q.photo;
}

/** A question still waits for words: only a photo was asked, or it has words already. */
export function questionWantsWords(q: Pick<AskQuestion, "asks" | "answer" | "pieceId">): boolean {
  if (q.answer) return false;
  return !(q.pieceId && q.asks.length === 1 && q.asks[0] === "photo");
}

const RAISE_REASON_TEXT: Record<RaiseReason, { en: string; fr: string }> = {
  more_items: { en: "More items than first counted", fr: "Plus d’articles que compté au départ" },
  bigger: { en: "Bigger or heavier than first thought", fr: "Plus grand ou plus lourd que prévu" },
  typo: { en: "The first price was typed wrong", fr: "Le premier prix était mal saisi" },
  other: { en: "", fr: "" },
};

/** "More items than first counted. 50 boxes, not 1" - the reason a business gave, in the reader's language. */
export function raiseReasonText(raise: Pick<PriceRaise, "reason" | "text">, lang: Lang): string {
  const ready = raise.reason ? RAISE_REASON_TEXT[raise.reason][lang] : "";
  return [ready, raise.text].filter(Boolean).join(ready && raise.text ? (/[.!?]$/.test(ready) ? " " : ". ") : "");
}

/**
 * The raise the customer is shown beside a price: the latest one the price
 * still stands above (a price lowered back under it is no longer "corrected").
 */
export function currentRaise(raises: readonly PriceRaise[], totalCents: number | null): PriceRaise | null {
  if (totalCents === null) return null;
  for (let i = raises.length - 1; i >= 0; i -= 1) {
    if (raises[i].fromCents < totalCents) return raises[i];
  }
  return null;
}

/** "Price corrected: was $75.00, now $1,015.00." */
export function raiseLineText(fromCents: number, totalCents: number, lang: Lang, forKg = ""): string {
  // Per kg with no weight, both amounts are for the same example weight.
  const example = forKg ? (lang === "fr" ? ` pour ${forKg}` : ` for ${forKg}`) : "";
  return lang === "fr"
    ? `Prix corrigé : c’était ${moneyText(fromCents, lang)}, maintenant ${moneyText(totalCents, lang)}${example}.`
    : `Price corrected: was ${moneyText(fromCents, lang)}, now ${moneyText(totalCents, lang)}${example}.`;
}

/** The name of a refused item: its words, else its kind. */
export function declinedName(line: DeclinedLine, lang: Lang): string {
  return line.description || pieceKindLabel(line.kind as "barrel" | "box" | "other" | "car", lang);
}

/** "Takes 1 of 2 items. Not: Glove." - "" when the business takes everything. */
export function takesText(offer: Pick<AskOffer, "declined" | "takes">, lang: Lang): string {
  if (offer.declined.length === 0 || !offer.takes) return "";
  const names = offer.declined.map((d) => declinedName(d, lang)).join(", ");
  return lang === "fr"
    ? `Prend ${offer.takes.count} article${offer.takes.count > 1 ? "s" : ""} sur ${offer.takes.of}. Ne prend pas : ${names}.`
    : `Takes ${offer.takes.count} of ${offer.takes.of} items. Not: ${names}.`;
}

/** On a request to one business: "The business cannot take: Glove. This price is for the rest only." */
export function notTakenText(declined: readonly DeclinedLine[], lang: Lang): string {
  if (declined.length === 0) return "";
  const names = declined.map((d) => declinedName(d, lang)).join(", ");
  return lang === "fr"
    ? `L’entreprise ne peut pas prendre : ${names}. Ce prix est pour le reste seulement.`
    : `The business cannot take: ${names}. This price is for the rest only.`;
}

/** The warning before the customer confirms a business that leaves items out. */
export function leavesOutText(offer: Pick<AskOffer, "declined" | "businessName">, lang: Lang): string {
  if (offer.declined.length === 0) return "";
  const names = offer.declined.map((d) => declinedName(d, lang)).join(", ");
  return lang === "fr"
    ? `${offer.businessName} ne prend pas : ${names}. Ce prix est pour le reste seulement.`
    : `${offer.businessName} does not take: ${names}. This price is for the rest only.`;
}

/** "<name> gets your details" / "Only they see your name, number and address." (the "what happens next" list). */
export function chosenSteps(name: string, lang: Lang): { title: string; text: string }[] {
  const fr = lang === "fr";
  return [
    {
      title: fr ? `${name} reçoit vos coordonnées` : `${name} gets your details`,
      text: fr ? "Seule cette entreprise voit votre nom, votre numéro et votre adresse." : "Only they see your name, number and address.",
    },
    {
      title: othersToldText(lang),
      text: fr ? "Vous n’avez rien à appeler ni à annuler." : "You don't have to call or cancel anything.",
    },
    {
      title: fr ? "Vous recevez un code de suivi" : "You get a tracking code",
      text: fr ? `Dès que ${name} a vos marchandises.` : `Once ${name} has your goods.`,
    },
  ];
}

/** "Businesses answer by Thu, Dec 17, 12:47 AM." / "Les entreprises répondent avant le jeudi 17 déc., 00:47." */
export function answerByText(answerByMs: number, lang: Lang): string {
  const when = askDeadlineText(answerByMs, "", lang);
  if (!when) return "";
  return lang === "fr" ? `Les entreprises répondent avant le ${when}.` : `Businesses answer by ${when}.`;
}

/** "You can choose until Fri, Dec 18." / "Vous pouvez choisir jusqu’au vendredi 18 déc." */
export function chooseUntilText(endsAtMs: number, lang: Lang): string {
  const day = askDayText(endsAtMs, "", lang);
  if (!day) return "";
  return lang === "fr" ? `Vous pouvez choisir jusqu’au ${day.replace(/\.$/, "")}.` : `You can choose until ${day}.`;
}

/**
 * The two deadlines of an ask. With the company names hidden nothing promises
 * when an answer comes (docs/HIDE_BUSINESS_NAMES.md): only how long the
 * customer has to choose, once there is a price to choose.
 */
export function deadlinesText(ask: { namesHidden?: boolean; pricedCount: number }, answerByMs: number, endsAtMs: number, lang: Lang): string {
  if (ask.namesHidden === true) return ask.pricedCount > 0 ? chooseUntilText(endsAtMs, lang) : "";
  return [answerByText(answerByMs, lang), chooseUntilText(endsAtMs, lang)].filter(Boolean).join(" ");
}
