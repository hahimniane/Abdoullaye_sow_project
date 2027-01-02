/**
 * Customer package requests on the web (docs/PACKAGE_REQUESTS.md §8): the
 * customer's request form, the /e/<token> estimate page and the business
 * console's Requests view all read their rules from here.
 *
 * Pure: no Firebase, no React. The server (functions/package_requests.js)
 * is the authority; what is here mirrors it so a form can say what is wrong
 * before sending, and so every screen words a request the same way.
 *
 * Copy: static English strings are rendered as they are and translated by
 * french-dom.ts. Values built from data (dates, money, hours, counts) are
 * produced here in the page's language and rendered `data-no-translate`.
 */

import { destinationCountryOptionForRow } from "./destination-countries.ts";
import { centsToInput as ledgerCentsToInput, moneyText as ledgerMoneyText } from "./invoice-ledger.ts";
import { pickupFeeOf, pieceSizeOf, piecesLineFields } from "./line-pieces.ts";
import { payNowOn } from "./pay-now.ts";
import { bargainIsWaiting, bargainSettingProblems, bargainSettingsOf, bargainSettingsPayload, type BargainSettings } from "./package-bargain-settings.ts";
import { discountIsForAll, estimateSavings, listCentsOf, normalPriceOfRow, type Clarity } from "./estimate-display.ts";
import { readCarDetails, type CarDetails } from "./package-cars.ts";
import type { BoxSizeId, NextDepartureResult, PriceItem } from "./package-price-list.ts";
import {
  newPieceDraft as newPieceDraftOf,
  pieceDraftProblems,
  piecesDraftCount,
  piecesDraftTotalCents,
  piecesPayload,
  type PiecePricing,
  readPickupFeeInput,
  type PieceDraft as LinePieceDraft,
  type PiecePayload,
} from "./piece-drafts.ts";

export type Lang = "en" | "fr";
export type PieceKind = "barrel" | "box" | "other";
/** What a request's piece can be: the counter's kinds, plus a car (one door; cars are priced on request). */
export type RequestPieceKind = PieceKind | "car";
export type Handoff = "bring_in" | "collect";
export type PickupWindow = "morning" | "afternoon" | "evening";
export type WeekDay = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type DayHours = { open: boolean; from: string; to: string };
export type WeekHours = Record<WeekDay, DayHours>;

export type RequestStatus =
  | "new"
  | "estimate_sent"
  | "confirmed"
  | "received"
  | "declined"
  | "customer_declined"
  | "cancelled"
  | "expired";

export const WEEK_DAYS: readonly WeekDay[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const PIECE_KINDS: readonly PieceKind[] = ["barrel", "box", "other"];
export const PICKUP_WINDOWS: readonly PickupWindow[] = ["morning", "afternoon", "evening"];
export const OPEN_REQUEST_STATUSES: readonly RequestStatus[] = ["new", "estimate_sent", "confirmed"];

export const REQUEST_LIMITS = {
  pieces: 20,
  photosPerPiece: 5,
  name: 80,
  description: 120,
  address: 200,
  note: 300,
  areas: 300,
  reason: 300,
  plannedDaysAhead: 60,
  // The rule refuses 2 MB; the form aims well under it.
  photoTargetBytes: 1.5 * 1024 * 1024,
  photoMaxSide: 1600,
} as const;

export const LOCK_MS = 15 * 60 * 1000;
export const LOCK_HEARTBEAT_MS = 5 * 60 * 1000;
export const REQUEST_LINK_BASE = "https://laawoldigital.com/r/";
export const DEFAULT_TIME_ZONE = "America/New_York";

/**
 * Sent when listing the businesses and when submitting to one: this page can offer a barrel without its price, so
 * the server may hide it (docs/HIDE_BARREL_PRICES.md). The server decides.
 */
export const HIDES_BARREL_PRICE = { hidesBarrelPrice: true } as const;

/**
 * Sent when listing the businesses: this page can ask without knowing any company, so the server may answer with
 * what can be sent and no names, prices or count (docs/HIDE_BUSINESS_NAMES.md). The server decides.
 */
export const HIDES_BUSINESS_NAMES = { hidesBusinessNames: true } as const;

/** Whether a business takes barrels, its price shown or not. */
export function optionTakesBarrels(option: Pick<RequestOption, "takesBarrels" | "barrelPriceCents">): boolean {
  return option.takesBarrels ?? Number(option.barrelPriceCents) > 0;
}

/** It takes barrels but the price is hidden: the customer sees it after Send, and accepts it. */
export function barrelPriceHidden(option: Pick<RequestOption, "takesBarrels" | "barrelPriceCents">): boolean {
  return option.takesBarrels === true && !(Number(option.barrelPriceCents) > 0);
}

export type RequestLocation = { id: string; label: string; address: string; hours: WeekHours | null };

export type RequestOption = {
  businessId: string;
  businessName: string;
  /** "" for a guest: company phones go to signed-in accounts only (docs/BUSINESS_NUMBERS.md). */
  businessPhone: string;
  /** +E.164 for the WhatsApp button, "" when the number has no country code; missing on an older server. */
  businessPhoneE164?: string;
  profileImageUrl: string;
  slug: string;
  country: { id: string; name: string };
  /** Null when there is none, or when Laawol hides barrel prices (docs/HIDE_BARREL_PRICES.md). */
  barrelPriceCents: number | null;
  /** This business takes barrels, its price shown or not; missing on an older server (then the price says so). */
  takesBarrels?: boolean;
  cardBarrelBooking: boolean;
  /** Where the business is (city and 2-letter state, never a street); missing on an older server. */
  area?: { city: string; state: string };
  bringIn: { available: boolean; locations: RequestLocation[]; mainLocation?: { id: string; label: string; address: string } | null };
  collect: { available: boolean; areas: string };
  timeZone: string;
  /** This business ships cars (one door); missing on an older server reads as false. */
  takesCars?: boolean;
  /** Ships cars only (never turned on "Send a package"): takes the car of a basket, nothing else. Missing reads as false. */
  carsOnly?: boolean;
  /** No opening hours of its own: the request has no day or time, the business contacts the customer. */
  handoffToArrange?: boolean;
  // The comparison fields (docs/PACKAGE_PRICE_LIST.md §4). Optional so an
  // option from a server that predates price lists still reads: no prices,
  // no ratings, "ask me" for every piece.
  routes?: { sea: PublicRoute | null; air: PublicRoute | null };
  departures?: { sea: NextDepartureResult; air: NextDepartureResult };
  shipsByAir?: boolean;
  /** False only for an air-only business; missing (an older server) reads as true. */
  shipsBySea?: boolean;
  rating?: number | null;
  reviewCount?: number;
  coversLoss?: boolean;
  pickupPricing?: PickupPricing | null;
  /** How this business answers asks (docs/ASK_BUSINESSES.md §5.1); missing on an older server. */
  ask?: { answerRate: number | null; slow: boolean };
};

/** What a business prices on one destination by one mode (public part of a route). */
/** A route as customers see it: rates and included weights are per kilo / in kilos when `unit` is "kg" (no `unit` key: pounds). */
export type PublicRoute = {
  items: PriceItem[];
  perLbCents: Record<string, number>;
  boxPricesCents?: Partial<Record<BoxSizeId, number>>;
  unit?: "kg";
  /** Company names hidden (docs/HIDE_BUSINESS_NAMES.md): what some company prices by weight, with no price. */
  weightCategories?: string[];
};

export type PickupPricing = {
  mode: string;
  flatFeeCents: number;
  baseFeeCents: number;
  perMileCents: number;
  minimumFeeCents: number;
  maxPickupMiles: number;
  boroughPricesCents: Record<string, number>;
};

export type RequestBusinessHeader = {
  businessId: string;
  name: string;
  phone: string;
  profileImageUrl: string;
  slug: string;
  acceptRequests: boolean;
};

export type PublicRequest = {
  id: string;
  code: string;
  status: RequestStatus;
  handoff: Handoff;
  language: Lang;
  business: { id: string; name: string; phone: string };
  destination: { id: string; name: string };
  location: RequestLocation | null;
  plannedDate: string;
  plannedWindow: { from: string; to: string } | null;
  /** A request with no day or time: the business contacts the customer to arrange the hand-over. */
  handoffToArrange?: boolean;
  shipMode: "sea" | "air";
  pickup: { address: string; date: string; window: string; note: string; feeCents: number | null } | null;
  sender: { name: string };
  receiver: { name: string };
  pieces: {
    id: string;
    kind: RequestPieceKind;
    description: string;
    /** A car piece's details (year, make, model, runs, VIN, transport) when the server sends them. */
    car?: CarDetails | null;
    sizeIn: unknown;
    /** A sized box (Sea): its size id and the inches the customer typed, if any. */
    boxSize?: string;
    dimsIn?: { l: number; w: number; h: number } | null;
    photoCount: number;
    /** How the price list priced it; null when the piece waits for a staff estimate. */
    price: PublicPiecePrice | null;
  }[];
  estimate: {
    version: number;
    totalCents: number;
    pieces: { id: string; cents: number }[];
    /** docs/REQUEST_FIXES.md: the items the business cannot take, and each time the price went up with its reason. */
    declined?: unknown;
    raises?: unknown;
    /** docs/PRICE_CLARITY.md: Free / quoted lines, normal price, saving (older servers: absent). */
    clarity?: unknown;
    /** docs/DISCOUNT_FOR_EVERYTHING.md: what "I will send less" may keep (absent or null: not offered). */
    sendLess?: unknown;
    /** The customer already took items off: the discount that went with them. */
    listChange?: { savedCents: number; fromTotalCents: number } | null;
    pickupFeeCents: number;
    pickupSchedule: { date: string; window: string } | null;
    /** docs/PRICE_PER_KG.md (raw; read with readPerKgView). */
    perKg?: unknown;
    note: string;
    sentAt: string;
    /** docs/ARRIVE_BY.md (raw; read with readArrival / readCanMeet): "Arrives about" and the answer to the customer's date. */
    arrival?: unknown;
    canMeet?: unknown;
  } | null;
  /** "When do you need it?" (raw; read with readNeededBy): null or absent is No rush. */
  neededBy?: unknown;
  /** What the scale said once received (raw; read with readWeighed). */
  weighed?: unknown;
  confirmedVersion: number | null;
  confirmedAt: string;
  confirmedVia: string;
  /** The optional card link: null until the price is final and the business turned Pay now on. */
  payNow?: { status: string; amountCents: number; linkUrl: string; paidCents: number; refundedCents: number } | null;
  priceDropped: boolean;
  /** docs/ASK_DISCOUNT.md: the bargain view fields (raw; read with readBargainInfo). */
  bargain?: unknown;
  bargainOpen?: boolean;
  bargainClosedReason?: string;
  declineReason: string;
  expiresAt: string;
  payment: { timing: string; paidCents: number };
  trackingCode: string;
  /** The photo the business asked for (absent on an older server, null when nothing was asked). */
  photoAsk?: { note: string; pieceIds: string[]; done: boolean; askedAt: string; source?: "customer" | "business" } | null;
  /** Each line Received made (a package and every car), with its own tracking code. Missing on an older server. */
  lines?: { trackingCode: string; kind: "package" | "car"; label: string }[];
  receivedAt: string;
  timeZone: string;
};

export type PublicPiecePrice = {
  source: "item" | "per_lb" | "barrel" | "box_size" | "";
  boxSize?: string;
  label: string;
  quantity: number;
  unitCents: number | null;
  /** In the price's unit (`unit`): kilos when "kg", else pounds. */
  includedLb: number;
  perLbCents: number | null;
  weightLb: number | null;
  /** Only "kg" is ever sent; a pounds price has no `unit` key. */
  unit?: "kg";
};

type Row = Record<string, unknown>;

function asRow(value: unknown): Row {
  return value && typeof value === "object" ? (value as Row) : {};
}

function text(value: unknown, max = 200): string {
  return String(value ?? "").trim().slice(0, max);
}

const E164 = /^\+[1-9]\d{7,14}$/;

/** A phone as the server stores it (formatting dropped), or "" when it is not E.164. */
export function e164(value: unknown): string {
  const compact = text(value, 40).replace(/[\s().-]/g, "");
  return E164.test(compact) ? compact : "";
}

// ---------------------------------------------------------------------------
// Links.
// ---------------------------------------------------------------------------

const SLUG_PATH = /^\/r\/([a-z0-9-]{3,40})\/?$/i;
const TOKEN_PATH = /^\/e\/([A-Za-z0-9_-]{43})\/?$/;
const ASK_PATH = /^\/a\/([A-Za-z0-9_-]{43})\/?$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** The slug of `/r/<slug>` (or `?r=`), lower-cased, or "". */
export function requestSlugFromLocation(pathname: string, search: string): string {
  const match = SLUG_PATH.exec(String(pathname ?? ""));
  if (match) return match[1].toLowerCase();
  const param = new URLSearchParams(search).get("r") ?? "";
  return /^[a-z0-9-]{3,40}$/i.test(param) ? param.toLowerCase() : "";
}

/** The token of `/e/<token>` (or `?t=`), or "". */
export function estimateTokenFromLocation(pathname: string, search: string): string {
  const match = TOKEN_PATH.exec(String(pathname ?? ""));
  if (match) return match[1];
  const param = new URLSearchParams(search).get("t") ?? "";
  return TOKEN.test(param) ? param : "";
}

/** The token of `/a/<token>` (or `?a=`), or "": an ask to several businesses. */
export function askTokenFromLocation(pathname: string, search: string): string {
  const match = ASK_PATH.exec(String(pathname ?? ""));
  if (match) return match[1];
  const param = new URLSearchParams(search).get("a") ?? "";
  return TOKEN.test(param) ? param : "";
}

/**
 * `/r/<slug>`, `/e/<token>` and `/a/<token>` in their query form, for a host that serves
 * the not-found page on unknown paths; "" for any other path.
 */
export function requestPathRedirect(pathname: string): string {
  const slug = SLUG_PATH.exec(String(pathname ?? ""));
  if (slug) return `/?service=package-request&r=${slug[1].toLowerCase()}`;
  const token = TOKEN_PATH.exec(String(pathname ?? ""));
  if (token) return `/?service=package-estimate&t=${token[1]}`;
  const ask = ASK_PATH.exec(String(pathname ?? ""));
  if (ask) return `/?service=package-ask&a=${ask[1]}`;
  return "";
}

export function requestLink(slug: string): string {
  return `${REQUEST_LINK_BASE}${text(slug, 40)}`;
}

// ---------------------------------------------------------------------------
// Dates, in the business's zone; shown US month-first in English.
// ---------------------------------------------------------------------------

/** Today's date in a zone, "YYYY-MM-DD". */
export function todayKeyIn(zone: string, nowMs = Date.now()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zone || DEFAULT_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

export function dateKeyValid(key: unknown): key is string {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOfKey(key: string): WeekDay {
  const [y, m, d] = key.split("-").map(Number);
  return WEEK_DAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
}

/** "Sat, Oct 24" / "sam. 24 oct." - a planned day as people read it. */
export function plannedDayText(key: string, lang: Lang): string {
  if (!dateKeyValid(key)) return "";
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** The days a customer may plan or ask for: today .. +60 in the business's zone. */
export function pickableDays(zone: string, nowMs = Date.now()): { min: string; max: string } {
  const min = todayKeyIn(zone, nowMs);
  return { min, max: addDaysToKey(min, REQUEST_LIMITS.plannedDaysAhead) };
}

// ---------------------------------------------------------------------------
// Opening hours.
// ---------------------------------------------------------------------------

export function emptyWeek(): WeekHours {
  return Object.fromEntries(WEEK_DAYS.map((day) => [day, { open: false, from: "09:00", to: "18:00" }])) as WeekHours;
}

/** A stored week read defensively (every day present). */
export function weekFrom(raw: unknown): WeekHours {
  const row = asRow(raw);
  const week = emptyWeek();
  for (const day of WEEK_DAYS) {
    const value = asRow(row[day]);
    week[day] = {
      open: value.open === true,
      from: /^\d{2}:\d{2}$/.test(text(value.from, 5)) ? text(value.from, 5) : "09:00",
      to: /^\d{2}:\d{2}$/.test(text(value.to, 5)) ? text(value.to, 5) : "18:00",
    };
  }
  return week;
}

export function weekHasHours(week: WeekHours | null | undefined): boolean {
  return Boolean(week) && WEEK_DAYS.some((day) => week?.[day]?.open === true);
}

/** The first problem of a week, as the server's code, or "". */
export function weekProblem(week: WeekHours): string {
  for (const day of WEEK_DAYS) {
    const value = week[day];
    if (!value.open) continue;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.to) || value.from >= value.to) {
      return "hours_invalid";
    }
  }
  return "";
}

const DAY_WORDS: Record<Lang, Record<WeekDay, string>> = {
  en: { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" },
  fr: { mon: "lun.", tue: "mar.", wed: "mer.", thu: "jeu.", fri: "ven.", sat: "sam.", sun: "dim." },
};

/** "2:30 PM" / "14 h 30". */
export function clockText(hhmm: string, lang: Lang): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  if (lang === "fr") return `${h} h ${String(m).padStart(2, "0")}`;
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** One line per run of days with the same hours: ["Mon–Fri 9:00 AM–6:00 PM", "Sat 10:00 AM–2:00 PM"]. */
export function hoursLines(week: WeekHours | null | undefined, lang: Lang): string[] {
  if (!week || !weekHasHours(week)) return [];
  const groups: { days: WeekDay[]; from: string; to: string }[] = [];
  WEEK_DAYS.forEach((day, index) => {
    const value = week[day];
    if (!value?.open) return;
    const last = groups[groups.length - 1];
    if (last && last.from === value.from && last.to === value.to && last.days[last.days.length - 1] === WEEK_DAYS[index - 1]) {
      last.days.push(day);
    } else {
      groups.push({ days: [day], from: value.from, to: value.to });
    }
  });
  return groups.map((group) => {
    const first = DAY_WORDS[lang][group.days[0]];
    const last = DAY_WORDS[lang][group.days[group.days.length - 1]];
    const days = group.days.length === 1 ? first : `${first}–${last}`;
    return `${days} ${clockText(group.from, lang)}–${clockText(group.to, lang)}`;
  });
}

export function dayIsOpen(week: WeekHours | null | undefined, key: string): boolean {
  if (!week || !dateKeyValid(key)) return false;
  return week[weekdayOfKey(key)]?.open === true;
}

// ---------------------------------------------------------------------------
// Money and pieces.
// ---------------------------------------------------------------------------

/** "$1,250.00" / "1 250,00 $" (as the WhatsApp message writes it). */
export function moneyText(cents: number | null | undefined, lang: Lang): string {
  // One French money form on the web (invoice-ledger.ts moneyText).
  return ledgerMoneyText(Math.max(0, Number(cents) || 0), lang);
}

/**
 * Typed dollars to cents: "45", "45.5", "45,50" (French comma), "1,250.00".
 * Anything else (letters, two separators read two ways) is null - never guessed.
 */
export function readDollars(typed: string): number | null {
  const raw = text(typed, 20).replace(/\s|\$/g, "");
  if (!raw) return null;
  let normalized = raw;
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) normalized = raw.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(raw)) normalized = raw.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isFinite(cents) && cents >= 0 && cents <= 10_000_000 ? cents : null;
}

export function centsToInput(cents: number | null | undefined, lang: Lang): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return "";
  const value = (cents / 100).toFixed(2);
  return lang === "fr" ? value.replace(".", ",") : value;
}

// What a piece is, and what a list of pieces adds up to, are phase 1's
// (`piece-drafts.ts` `pieceKindLabel`, `line-pieces.ts` `pieceSummaryText`):
// a request reads the same as the line it becomes. Render both
// data-no-translate.
export { pieceKindLabel } from "./piece-drafts.ts";
export { pieceSummaryText } from "./line-pieces.ts";
export const PICKUP_WINDOW_LABELS: Record<PickupWindow, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

// ---------------------------------------------------------------------------
// The customer's form.
// ---------------------------------------------------------------------------

export type PhotoDraft = {
  key: string;
  path: string;
  previewUrl: string;
  status: "uploading" | "ready" | "error";
};

/** The countries the eligible businesses ship to, by name in the page's language. */
export function requestCountries(options: readonly RequestOption[], lang: Lang): { id: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const option of options) {
    if (!seen.has(option.country.id)) seen.set(option.country.id, countryName(option.country, lang));
  }
  return [...seen.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
}

let frenchRegions: Intl.DisplayNames | null = null;

/**
 * Where a business is, for its row and summary: "Bronx, NY"; "Atlanta" when
 * only the city is known; "" when nothing is (render nothing). Never a street.
 * Typed data: render it `data-no-translate`.
 */
export function areaText(option: { area?: { city?: unknown; state?: unknown } | null } | null | undefined): string {
  const city = typeof option?.area?.city === "string" ? option.area.city.trim() : "";
  const rawState = typeof option?.area?.state === "string" ? option.area.state.trim() : "";
  const state = /^[A-Za-z]{2}$/.test(rawState) ? rawState.toUpperCase() : "";
  if (!city) return "";
  return state ? `${city}, ${state}` : city;
}

/** A destination's name in the page's language ("Guinée" in French), else its stored name. */
export function countryName(country: { id: string; name: string }, lang: Lang): string {
  const known = destinationCountryOptionForRow({ id: country.id, name: country.name });
  const english = country.name || known.name;
  if (lang !== "fr") return english;
  if (known.nameFr) return known.nameFr;
  if (!known.code) return english;
  try {
    frenchRegions = frenchRegions ?? new Intl.DisplayNames(["fr"], { type: "region" });
    const french = frenchRegions.of(known.code.toUpperCase());
    return french && french !== known.code.toUpperCase() ? french : english;
  } catch {
    return english;
  }
}

/**
 * The destination a homepage link asks for (`?to=GN`, an ISO country code):
 * the id of the option country with that code, else "". The homepage's
 * "Compare available providers" uses it to open Send a package on that
 * country.
 */
export function linkedCountryId(search: string, options: readonly RequestOption[]): string {
  const params = new URLSearchParams(search);
  const want = String(params.get("country") ?? params.get("to") ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(want)) return "";
  const hit = options.find((option) =>
    String(destinationCountryOptionForRow({ id: option.country.id, name: option.country.name }).code ?? "")
      .toUpperCase() === want);
  return hit ? hit.country.id : "";
}

export function optionsForCountry(options: readonly RequestOption[], countryId: string): RequestOption[] {
  return options
    .filter((option) => option.country.id === countryId)
    .sort((a, b) => a.businessName.localeCompare(b.businessName));
}

export function selectedLocation(option: RequestOption | null, draft: { locationId: string }): RequestLocation | null {
  const spots = option?.bringIn.locations ?? [];
  return spots.find((spot) => spot.id === draft.locationId) ?? (spots.length === 1 ? spots[0] : null);
}

/** The steps a refusal's field lives on (components/package-request-form.tsx), for taking a person back to it. */
export type RequestFieldStep = "where" | "items" | "handoff" | "when" | "people";

export const REQUEST_ERROR_STEP: Record<string, RequestFieldStep> = {
  ship_mode_invalid: "where",
  air_unavailable: "where",
  destination_unavailable: "where",
  pieces_required: "items",
  too_many_pieces: "items",
  piece_kind_invalid: "items",
  piece_description_required: "items",
  inside_invalid: "items",
  inside_empty: "items",
  inside_quantity_invalid: "items",
  inside_paid_required: "items",
  inside_paid_invalid: "items",
  inside_condition_required: "items",
  inside_model_required: "items",
  inside_condition_invalid: "items",
  inside_other_required: "items",
  car_invalid: "items",
  car_vin_invalid: "items",
  car_photo_required: "items",
  car_not_offered: "items",
  packages_not_offered: "items",
  too_many_cars: "items",
  too_many_photos: "items",
  photo_invalid: "items",
  size_invalid: "items",
  quantity_invalid: "items",
  box_size_invalid: "items",
  dims_invalid: "items",
  weight_invalid: "items",
  weight_kg_invalid: "items",
  unit_invalid: "items",
  category_invalid: "items",
  handoff_invalid: "handoff",
  ask_nobody: "where",
  pickup_address_required: "handoff",
  pickup_out_of_area: "handoff",
  pickup_out_of_range: "handoff",
  pickup_origin_missing: "handoff",
  location_invalid: "when",
  planned_date_invalid: "when",
  planned_day_closed: "when",
  window_invalid: "when",
  pickup_date_invalid: "when",
  pickup_window_invalid: "when",
  sender_name_required: "people",
  sender_phone_invalid: "people",
  receiver_name_required: "people",
  receiver_phone_invalid: "people",
};

/** A fresh idempotency key for one sending of the form. */
export function newIdempotencyKey(random: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "web-";
  for (let i = 0; i < 24; i++) out += alphabet[Math.floor(random() * alphabet.length)];
  return out;
}

/** Where a photo is uploaded: the caller's own folder for that business (§8.4). */
export function photoUploadPath(businessId: string, uid: string, fileId: string): string {
  return `packageRequestPhotos/${businessId}/${uid}/${fileId}.jpg`;
}

/**
 * The size an image is drawn at before compressing: the longest side at most
 * 1600 px, never enlarged.
 */
export function compressedSize(width: number, height: number, maxSide: number = REQUEST_LIMITS.photoMaxSide): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const scale = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** JPEG qualities to try, best first, until a file fits the target. */
export const COMPRESSION_QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42] as const;

// ---------------------------------------------------------------------------
// What a refusal says. English here; french-dom.ts carries the French.
// ---------------------------------------------------------------------------

export const REQUEST_ERROR_MESSAGES: Record<string, string> = {
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §6).
  handling_off: "This is not available right now. Compare the prices yourself.",
  handling_invalid: "Choose how you want your price.",
  handled_not_ready: "Your price is not ready yet.",
  bargain_laawol: "Laawol already asked for the best price.",
  best_price_not_asked: "There is no best-price question on this request.",
  best_price_answered: "You already sent your best price.",
  best_price_closed: "This request is closed.",
  best_price_not_lower: "Enter a lower price, or tap This is my best price.",
  best_price_too_low: "That is below your lowest price.",
  handled_price_final: "Your price is final for this request.",
  handled_not_found: "This request was not found.",
  handled_already_sent: "The price was already sent to the customer.",
  handled_settings_invalid: "Check the settings.",
  per_kg_unavailable: "A price per kg works only for things sent by plane that go on the scale.",
  per_kg_invalid: "Enter your price per kg: numbers only, up to $1,000.",
  per_kg_lower_invalid: "Enter from how many kilos, and the lower price per kg.",
  per_kg_lower_not_lower: "The price for more kilos must be lower than your price per kg.",
  per_kg_devices_required: "Enter the price for the phone or device.",
  scale_required: "Type what the scale says.",
  business_unavailable: "This business is not taking requests right now.",
  business_not_found: "We could not find that business.",
  requests_off: "This business is not taking requests right now.",
  destination_unavailable: "This business does not ship there any more.",
  bring_in_unavailable: "This business has no drop-off hours yet.",
  collect_unavailable: "This business does not pick up.",
  handoff_invalid: "Choose how the goods reach the business.",
  location_invalid: "Choose where you will drop it off.",
  planned_date_invalid: "Choose a day in the next 60 days.",
  planned_day_closed: "The business is closed that day.",
  pickup_address_required: "Enter the pickup address.",
  pickup_date_invalid: "Choose a pickup day in the next 60 days.",
  pickup_window_invalid: "Choose a time of day for the pickup.",
  sender_name_required: "Enter your name.",
  sender_phone_invalid: "Enter your WhatsApp number with its country code.",
  receiver_name_required: "Enter the receiver's name.",
  receiver_phone_invalid: "Enter the receiver's phone number with its country code.",
  pieces_required: "Add at least one piece.",
  too_many_pieces: "A request can hold at most 20 pieces.",
  piece_kind_invalid: "Choose what each piece is.",
  piece_description_required: "Say what each box or item is.",
  inside_invalid: "Tap what is inside again.",
  inside_empty: "Tap what is inside each package.",
  inside_quantity_invalid: "Say how many, from 1 to 50.",
  inside_paid_required: "Write the price you paid for each phone or electronic item.",
  inside_paid_invalid: "Write the price you paid, in dollars.",
  inside_condition_required: "Say if each phone or electronic item is new or second hand.",
  inside_model_required: "Write the brand and model of each phone, tablet or laptop.",
  inside_condition_invalid: "Say if each phone or electronic item is new or second hand.",
  inside_other_required: "Say what the other thing is.",
  car_invalid: "Choose the make, model and year of each car.",
  car_vin_invalid: "A VIN has 17 letters and numbers (no I, O or Q).",
  car_photo_required: "Add a photo of each car.",
  car_not_offered: "This business does not ship cars. Remove the car or choose another business.",
  packages_not_offered: "This business ships cars only. Remove the other items or choose another business.",
  vin_required: "Enter the VIN of each car.",
  vin_duplicate: "Two of the cars have the same VIN.",
  vin_already_loaded: "This VIN is already waiting or on a container. Check the VIN, or leave the car out if it did not come.",
  request_changed: "The request changed while you were receiving it. Open it again.",
  too_many_cars: "A request can hold at most 3 cars.",
  text_too_long: "One of the answers is too long.",
  size_invalid: "Sizes are inches, all three or none.",
  too_many_photos: "Up to 5 photos per piece.",
  photo_invalid: "One of the photos could not be used. Add it again.",
  language_invalid: "Choose a language.",
  idempotency_key_invalid: "Refresh the page and send again.",
  rate_limited: "Too many requests. Please wait and try again.",
  request_not_found: "We could not find that request.",
  request_closed: "This request is closed.",
  estimate_changed: "This estimate changed. See the new one.",
  // docs/ASK_DISCOUNT.md: asking for a better price.
  bargain_price_required: "Type the price you want.",
  bargain_not_lower: "Type a price lower than the price now.",
  bargain_too_low: "That is too low. Try a higher price.",
  bargain_no_tries: "That is too low. You can still choose their price.",
  bargain_used: "You already asked this business for a better price.",
  bargain_off: "This business does not bargain.",
  bargain_late: "Too late to bargain. You can still choose this price.",
  bargain_no_price: "This business has not sent a price yet.",
  bargain_agreed: "You already chose this price.",
  bargain_answered: "This was already answered.",
  bargain_counter_invalid: "Your price must be lower than the price now and higher than what the customer asked.",
  bargain_none: "The customer did not ask for a better price.",
  bargain_setting_invalid: "Choose a percent from 5 to 50.",
  send_less_unavailable: "This list cannot be changed here. Message the business.",
  nothing_changed: "Nothing was taken off the list.",
  price_changed: "The price changed. Look at the new price first.",
  contact_hidden: "Only the customer can accept this price. Their number appears when they do.",
  estimate_missing: "There is no estimate to confirm yet.",
  estimate_locked: "Someone else is writing the estimate.",
  estimate_stale: "Someone sent a newer estimate. Reload it first.",
  estimate_piece_missing: "Every piece needs a price.",
  piece_price_required: "Every line needs a price. Tick Free for a line you give for free.",
  normal_price_below: "The normal price cannot be lower than your price.",
  total_required: "Enter the price for everything.",
  estimate_piece_unknown: "That piece is not on the request.",
  amount_invalid: "Enter a valid amount.",
  pickup_fee_invalid: "Enter a valid pickup fee.",
  pickup_schedule_invalid: "Choose a valid pickup day and time.",
  card_order: "This request was paid by card. Refund the barrel order instead.",
  reason_required: "Give a reason.",
  slug_invalid: "Use 3 to 40 lowercase letters, digits or dashes.",
  slug_taken: "That link is already taken.",
  slug_locked: "The request link can only be changed once.",
  slug_missing: "Save the request settings first.",
  hours_invalid: "Opening hours need a start before the end.",
  proof_settings_invalid: "Check the proof settings: each switch is on or off.",
  // The counter's request lookup by code (receivePackageRequest action lookup_code).
  not_found: "No request with that code for this business.",
  pay_not_paid: "This request was not paid online.",
  refund_too_much: "That is more than is left to refund.",
  refund_invalid: "Enter an amount to refund.",
  not_allowed: "Only the owner, an admin or staff who can void may do this.",
  location_unknown: "That location is not one of yours.",
  pickup_areas_required: "Say which areas you pick up from.",
  price_required: "Enter a price for every piece.",
  package_price_required: "Enter the package's price: more than $0.",
  price_invalid: "Enter a valid price.",
  amount_required: "Enter the amount received.",
  amount_too_large: "That amount is too large.",
  payment_exceeds_balance: "That is more than the price.",
  payment_method_invalid: "Choose how the money arrived.",
  received_by_required: "Choose who took the money.",
  received_by_invalid: "Choose someone from your team.",
  // Price lists, Sea / Air and drop-off windows (docs/PACKAGE_PRICE_LIST.md §4).
  ship_mode_invalid: "Choose Sea or Air.",
  air_unavailable: "This business does not fly packages there.",
  window_invalid: "Choose a time window of up to 2 hours in opening hours.",
  quantity_invalid: "Enter how many (1 to 50).",
  weight_invalid: "Enter the weight in pounds (0.1 to 2,000).",
  weight_kg_invalid: "Enter the weight in kilos (0.1 to 900).",
  weight_required: "Say how heavy it is, or tap I don’t know.",
  unit_invalid: "Choose pounds or kilos.",
  category_invalid: "Choose what kind of goods it is.",
  box_size_invalid: "Choose a box size.",
  dims_invalid: "Box inches must be 1 to 120 in each direction.",
  channel_invalid: "Refresh the page and send again.",
  pickup_out_of_area: "This business does not pick up at that address.",
  pickup_out_of_range: "That address is too far for this business.",
  pickup_origin_missing: "This business has not set where pickups start.",
  // Asking several businesses (docs/ASK_BUSINESSES.md §9).
  ask_unavailable: "Asking several businesses is not available right now. Choose one business.",
  ask_too_few: "Fewer than two of these businesses can take this request. Choose one business.",
  ask_too_many: "Too many businesses are selected. Select fewer and try again.",
  ask_nobody: "We are working on it. No company can take this yet. Try another way to send it, or another country.",
  ask_open: "You already asked businesses for a price to this country. Your prices and the link to choose come on WhatsApp.",
  ask_not_found: "We could not find that request for prices.",
  ask_closed: "This request for prices is closed.",
  ask_offer_unavailable: "That price is not available any more. Choose another business.",
  ask_switch_closed: "It is too late to change: your package was picked up or dropped off, or the prices have ended.",
  ask_paid: "You already paid this business by card. Contact it to change.",
  ask_answer_late: "The time to answer this request is over.",
  ask_no_contact: "Do not write a phone number, link or email. Laawol passes messages on.",
  ask_question_limit: "You already asked this customer six questions.",
  ask_question_open: "You already asked about this item. Wait for the answer.",
  question_piece_unknown: "That item is not on the request any more. Close this and open it again.",
  question_required: "Choose a question or write one.",
  answer_required: "Write your answer.",
  estimate_all_declined: "You cannot take any item. Use Not for us instead.",
  decline_after_agreed: "The customer already agreed. Take the item off when you receive the package, or cancel the request.",
  raise_reason_required: "The price is higher than the one you sent. Choose why.",
  raise_reason_invalid: "Say why the price is higher, in a few words.",
  ask_not_chosen: "The customer has not chosen you yet.",
  photo_ask_not_new: "A photo can only be asked for while the request waits for your price.",
  photo_ask_too_soon: "You asked a moment ago. You can ask again in a little while.",
  photo_ask_nothing_missing: "Every piece already has a photo.",
  photo_ask_note_too_long: "Keep the note to 200 characters.",
  photo_ask_piece_unknown: "That piece is not on the request.",
  photo_not_asked: "The business did not ask for a photo of that piece.",
  photo_piece_unknown: "That piece is not on the request.",
  photo_bytes_invalid: "Use a JPEG, PNG or WebP photo.",
  // Guinea -> USA by air (docs/GUINEA_TO_USA.md §9.2).
  started_by_invalid: "Say who you are.",
  payer_invalid: "Say who pays.",
  receiver_city_required: "Enter the city.",
  receiver_state_invalid: "Choose the state.",
  receiver_zip_invalid: "Enter 5 numbers.",
  handover_wish_invalid: "Choose how it reaches the receiver.",
  to_us_route_unavailable: "This business does not fly from Guinea now.",
  to_us_ask_unavailable: "Choose one business.",
  origin_invalid: "Refresh the page and send again.",
  direction_invalid: "Refresh the page and send again.",
  update_required: "Update the app to see this.",
};

export const REQUEST_GENERIC_ERROR = "Something went wrong. Try again.";
export const REQUEST_NETWORK_ERROR = "We could not reach Laawol. Check your connection and try again.";

export type CallableFailure = { reason: string; reasons: string[]; message: string; details: Row };

/** A callable error as the screens use it: the reason codes and English copy. */
export function requestFailure(error: unknown): CallableFailure {
  const record = asRow(error);
  const details = asRow(record.details);
  const reasons = Array.isArray(details.reasons) ? details.reasons.map((r) => text(r, 60)).filter(Boolean) : [];
  const reason = text(details.reason, 60) || reasons[0] || "";
  const code = text(record.code, 60);
  const message = REQUEST_ERROR_MESSAGES[reason] ??
    (code === "functions/unavailable" || code === "functions/deadline-exceeded" ? REQUEST_NETWORK_ERROR :
      code === "functions/resource-exhausted" ? REQUEST_ERROR_MESSAGES.rate_limited : REQUEST_GENERIC_ERROR);
  return { reason, reasons: reasons.length ? reasons : reason ? [reason] : [], message, details };
}

// ---------------------------------------------------------------------------
// Statuses and the business's lists.
// ---------------------------------------------------------------------------

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  new: "Needs estimate",
  estimate_sent: "Waiting for customer",
  confirmed: "Expected",
  received: "Package received",
  declined: "Declined",
  customer_declined: "Customer said no",
  cancelled: "Cancelled",
  expired: "Expired",
};

export function requestStatus(row: unknown): RequestStatus {
  const status = text(asRow(row).status, 40) as RequestStatus;
  return status in REQUEST_STATUS_LABELS ? status : "new";
}

export type RequestFilter = "needs_estimate" | "waiting_customer";

/** Requests filter chips: "Needs estimate · N" (new) and "Waiting for customer · N" (estimate_sent). */
export function requestFilterCounts(rows: readonly unknown[]): Record<RequestFilter, number> {
  let needs = 0;
  let waiting = 0;
  for (const row of rows) {
    const status = requestStatus(row);
    // A customer asking for a better price needs this business's answer: it counts as needing it.
    if (status === "new" || (status === "estimate_sent" && bargainIsWaiting(row))) needs += 1;
    else if (status === "estimate_sent") waiting += 1;
  }
  return { needs_estimate: needs, waiting_customer: waiting };
}

export function filterRequests(rows: readonly Row[], filter: RequestFilter): Row[] {
  const status: RequestStatus = filter === "needs_estimate" ? "new" : "estimate_sent";
  return rows.filter((row) => {
    const s = requestStatus(row);
    if (s === "estimate_sent" && bargainIsWaiting(row)) return filter === "needs_estimate";
    return s === status;
  });
}

/** The confirmed ones: Expected in the Waiting list. */
export function expectedRequests(rows: readonly Row[]): Row[] {
  return rows
    .filter((row) => requestStatus(row) === "confirmed")
    .sort((a, b) => expectedSortKey(a).localeCompare(expectedSortKey(b)));
}

function expectedSortKey(row: Row): string {
  const pickup = asRow(row.pickup);
  return text(row.plannedDate, 10) || text(pickup.date, 10) || "9999";
}

export type LockView = { lockedByOther: boolean; name: string; mine: boolean };

/** "Mariama is writing the estimate": the lock as another person sees it. */
export function lockView(row: unknown, uid: string, nowMs = Date.now()): LockView {
  const lock = asRow(asRow(row).lock);
  const until = Number(lock.untilMs || 0);
  const live = until > nowMs && Boolean(text(lock.uid, 128));
  return {
    lockedByOther: live && text(lock.uid, 128) !== uid,
    mine: live && text(lock.uid, 128) === uid,
    name: text(lock.name, 120),
  };
}

export function requestPieces(row: unknown): { id: string; kind: RequestPieceKind; description: string; car: CarDetails | null; photoPaths: string[]; estimateCents: number | null; said: string }[] {
  const list = Array.isArray(asRow(row).pieces) ? (asRow(row).pieces as unknown[]) : [];
  return list.map((raw) => {
    const piece = asRow(raw);
    const kind = text(piece.kind, 20) as RequestPieceKind;
    return {
      id: text(piece.id, 10),
      kind: kind === "car" ? "car" : PIECE_KINDS.includes(kind as PieceKind) ? kind : "other",
      car: kind === "car" ? readCarDetails(piece) : null,
      description: text(piece.description, REQUEST_LIMITS.description),
      photoPaths: Array.isArray(piece.photoPaths) ? piece.photoPaths.map((p) => text(p, 300)).filter(Boolean) : [],
      estimateCents: Number.isInteger(piece.estimateCents) ? Number(piece.estimateCents) : null,
      // The customer's own words about this item, from a question (docs/REQUEST_FIXES.md §1).
      said: text(piece.said, 500),
    };
  });
}

export type PickupSchedule = { date: string; window: PickupWindow };

/** An estimate's `pickupSchedule` read defensively: a valid day and window, or null. */
export function pickupScheduleOf(raw: unknown): PickupSchedule | null {
  const value = asRow(raw);
  const date = text(value.date, 10);
  const window = text(value.window, 20) as PickupWindow;
  return dateKeyValid(date) && PICKUP_WINDOWS.includes(window) ? { date, window } : null;
}

export function requestEstimate(row: unknown): { version: number; totalCents: number; pieces: Map<string, number>; declined: Set<string>; pickupFeeCents: number; pickupSchedule: PickupSchedule | null; note: string } | null {
  const estimate = asRow(asRow(row).estimate);
  const version = Number(estimate.version || 0);
  if (!Number.isInteger(version) || version <= 0) return null;
  const pieces = new Map<string, number>();
  const declined = new Set<string>();
  for (const raw of Array.isArray(estimate.pieces) ? estimate.pieces : []) {
    const piece = asRow(raw);
    if (Number.isInteger(piece.cents)) pieces.set(text(piece.id, 10), Number(piece.cents));
    // "We cannot take this" (docs/REQUEST_FIXES.md §3).
    if (piece.declined === true) declined.add(text(piece.id, 10));
  }
  return {
    version,
    totalCents: Number(estimate.totalCents) || 0,
    pieces,
    declined,
    pickupFeeCents: Number(estimate.pickupFeeCents) || 0,
    pickupSchedule: pickupScheduleOf(estimate.pickupSchedule),
    note: text(estimate.note, REQUEST_LIMITS.note),
  };
}

/**
 * When a collect request is picked up: the business's own day and window
 * from its estimate (`scheduled`), else what the customer asked for. The
 * customer's pickup note rides along - staff must see it on every card
 * (it is user text: render it data-no-translate).
 */
export function pickupWhen(row: unknown): { date: string; window: PickupWindow | ""; scheduled: boolean; address: string; note: string } | null {
  const r = asRow(row);
  if (text(r.handoff, 20) !== "collect") return null;
  const pickup = asRow(r.pickup);
  const scheduled = pickupScheduleOf(asRow(r.estimate).pickupSchedule);
  const askedWindow = text(pickup.window, 20) as PickupWindow;
  return {
    date: scheduled?.date ?? (dateKeyValid(text(pickup.date, 10)) ? text(pickup.date, 10) : ""),
    window: scheduled?.window ?? (PICKUP_WINDOWS.includes(askedWindow) ? askedWindow : ""),
    scheduled: scheduled !== null,
    address: text(pickup.address, REQUEST_LIMITS.address),
    note: text(pickup.note, REQUEST_LIMITS.note),
  };
}

/**
 * The /e/ page's "confirmed" banner: a collect request is not "expected"
 * anywhere - the business comes to the customer.
 */
export function confirmedBannerText(request: { handoff?: unknown; confirmedVia?: unknown; payment?: { timing?: unknown } | null }): string {
  const collect = text(request.handoff, 20) === "collect";
  if (text(request.payment?.timing, 20) === "card") {
    return collect ? "Paid online. The business will come to collect it." : "Paid online. The business is expecting you.";
  }
  // Priced in full in the form: the customer agreed there, nothing to confirm.
  if (text(request.confirmedVia, 20) === "form") {
    return collect ? "You are all set. The business will come to collect it." : "You are all set. The business is expecting you.";
  }
  return collect ? "You confirmed this estimate. The business will come to collect it." : "You confirmed this estimate. The business is expecting you.";
}

/**
 * The estimate editor's pickup day and window: the last estimate's, else
 * the customer's preferred day and window (as the app's estimate screen).
 */
export function estimateScheduleDraft(row: unknown): { date: string; window: string } {
  const when = pickupWhen(row);
  return when ? { date: when.date, window: when.window } : { date: "", window: "" };
}

/**
 * The server's `pickup_schedule_invalid` rule (functions/package_requests.js
 * cleanEstimateInput), checked before sending: an empty day sends no
 * schedule; a day must be today .. +60 in the business's zone, with a window.
 */
export function estimateScheduleProblem(schedule: { date: string; window: string }, zone: string, nowMs = Date.now()): "" | "pickup_schedule_invalid" {
  const date = schedule.date.trim();
  if (!date) return "";
  const { min, max } = pickableDays(zone, nowMs);
  if (!dateKeyValid(date) || date < min || date > max) return "pickup_schedule_invalid";
  if (!PICKUP_WINDOWS.includes(schedule.window as PickupWindow)) return "pickup_schedule_invalid";
  return "";
}

/** The per-piece prices an editor opens with: the latest estimate, else the barrel prefill. */
export function estimateDraftPrices(row: unknown, lang: Lang): Record<string, string> {
  const estimate = requestEstimate(row);
  const out: Record<string, string> = {};
  for (const piece of requestPieces(row)) {
    const cents = estimate?.pieces.get(piece.id) ?? piece.estimateCents;
    out[piece.id] = centsToInput(cents, lang);
  }
  return out;
}

/**
 * How the price editor is filled in beyond the per-line prices
 * (docs/PRICE_CLARITY.md): one price for everything, lines given for free,
 * and the normal price of quoted lines.
 */
export type EstimateDraftExtras = {
  oneTotal: boolean;
  totalText: string;
  free: Record<string, boolean>;
  normals: Record<string, string>;
  /** "Only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md): on unless the last discount was sent without it. */
  forAll?: boolean;
  /** "We cannot take this" (docs/REQUEST_FIXES.md §3): the line is left out of the price. */
  declined?: Record<string, boolean>;
};

/** Why a price goes up (the server's `RAISE_REASONS`), in the order the list shows them. */
export const RAISE_REASONS = ["more_items", "bigger", "typo", "other"] as const;
export type RaiseReason = (typeof RAISE_REASONS)[number];
export const RAISE_REASON_LABELS: Record<RaiseReason, string> = {
  more_items: "More items than I counted",
  bigger: "Bigger or heavier than I thought",
  typo: "I typed the wrong number",
  other: "Another reason",
};
export const RAISE_TEXT_MAX = 120;
export type RaiseDraft = { reason: RaiseReason | ""; text: string };

/**
 * Whether the price typed now is a raise that must say why (the server's
 * `raiseDecision`): above the last total sent, unless it now takes a line
 * that was refused before.
 */
export function isPriceRaise(row: unknown, newTotalCents: number | null, declined: Record<string, boolean> = {}): boolean {
  const last = requestEstimate(row);
  // One price after a price per kg is another kind of price (docs/PRICE_PER_KG.md).
  if (asRow(asRow(row).estimate).perKg) return false;
  if (!last || !(last.totalCents > 0) || newTotalCents === null || newTotalCents <= last.totalCents) return false;
  for (const id of last.declined) if (!declined[id]) return false;
  return true;
}

/** The first problem with a raise's reason (a server code), or "". */
export function raiseProblem(raise: RaiseDraft): "raise_reason_required" | "raise_reason_invalid" | "" {
  if (!raise.reason) return "raise_reason_required";
  const words = raise.text.trim();
  if (words.length > RAISE_TEXT_MAX || (raise.reason === "other" && !words)) return "raise_reason_invalid";
  return "";
}

/** Each piece's list price (null for a line the business quotes). */
export function requestListPrices(row: unknown): Map<string, number | null> {
  const r = asRow(row);
  const raw = Array.isArray(r.pieces) ? (r.pieces as unknown[]) : [];
  return new Map(raw.map((piece) => [text(asRow(piece).id, 10), listCentsOf(r, asRow(piece))]));
}

/** What the editor opens with: the last estimate's choices, else the business's Package price setting. */
export function estimateDraftExtras(row: unknown, oneTotalByDefault: boolean, lang: Lang): EstimateDraftExtras {
  const estimate = asRow(asRow(row).estimate);
  const sent = Number(estimate.version || 0) > 0 && estimate.auto !== true;
  const rows = (Array.isArray(estimate.pieces) ? estimate.pieces : []) as unknown[];
  const free: Record<string, boolean> = {};
  const normals: Record<string, string> = {};
  const declined: Record<string, boolean> = {};
  for (const raw of sent ? rows : []) {
    const line = asRow(raw);
    const id = text(line.id, 10);
    if (line.declined === true) declined[id] = true;
    if (line.free === true) free[id] = true;
    if (Number.isInteger(line.normalCents)) normals[id] = centsToInput(Number(line.normalCents), lang);
  }
  const oneTotal = sent ? estimate.oneTotal === true : oneTotalByDefault;
  const items = rows.reduce<number>((sum, raw) => sum + (Number.isInteger(asRow(raw).cents) ? Number(asRow(raw).cents) : 0), 0);
  // The tick starts on. It stays off only when the last price was a discount sent without it.
  const forAll = !(sent && estimate.forAll !== true && estimateSavings(estimate).savedCents > 0);
  return { oneTotal, totalText: sent && estimate.oneTotal === true ? centsToInput(items, lang) : "", free, normals, forAll, declined };
}

/** The sendPackageEstimate payload, or the first problem. */
export function sendEstimatePayload(
  businessId: string,
  row: Row,
  prices: Record<string, string>,
  extra: { pickupFee: string; note: string; schedule?: { date: string; window: string }; nowMs?: number; draft?: EstimateDraftExtras; raise?: RaiseDraft; /** The rest of the request is priced per kg: `row` holds only the other pieces. */ perKg?: Record<string, unknown>; /** "Arrives in about" (docs/ARRIVE_BY.md). */ transit?: { minDays: number; maxDays: number } | null; /** "Can it arrive by ...?" answer; sent only with a transit. */ canMeet?: "yes" | "maybe" | "no" | "" },
): { payload: Record<string, unknown> | null; error: string } {
  const draft = extra.draft;
  const lists = requestListPrices(row);
  const pieces: { id: string; cents?: number; free?: true; normalCents?: number; declined?: true }[] = [];
  // Every line refused is "Not for us", not a price.
  const all = requestPieces(row);
  if (!extra.perKg && all.length > 0 && all.every((piece) => draft?.declined?.[piece.id])) return { payload: null, error: "estimate_all_declined" };
  let itemsCents: number | undefined;
  if (draft?.oneTotal) {
    const total = readDollars(draft.totalText);
    if (total === null || total <= 0) return { payload: null, error: draft.totalText.trim() && total === null ? "amount_invalid" : "total_required" };
    itemsCents = total;
  }
  for (const piece of all) {
    if (draft?.declined?.[piece.id]) {
      pieces.push({ id: piece.id, declined: true });
      continue;
    }
    const line: { id: string; cents?: number; free?: true; normalCents?: number } = { id: piece.id };
    const normalText = lists.get(piece.id) == null ? (draft?.normals[piece.id] ?? "").trim() : "";
    if (normalText) {
      const normal = readDollars(normalText);
      if (normal === null || normal <= 0) return { payload: null, error: "amount_invalid" };
      line.normalCents = normal;
    }
    if (!draft?.oneTotal) {
      if (draft?.free[piece.id]) {
        line.cents = 0;
        line.free = true;
      } else {
        const cents = readDollars(prices[piece.id] ?? "");
        if (cents === null) return { payload: null, error: prices[piece.id]?.trim() ? "amount_invalid" : draft ? "piece_price_required" : "estimate_piece_missing" };
        if (cents === 0 && draft) return { payload: null, error: "piece_price_required" };
        if (line.normalCents !== undefined && line.normalCents < cents) return { payload: null, error: "normal_price_below" };
        line.cents = cents;
      }
    }
    pieces.push(line);
  }
  let pickupFeeCents: number | undefined;
  if (text(row.handoff, 20) === "collect" && extra.pickupFee.trim()) {
    const fee = readDollars(extra.pickupFee);
    if (fee === null) return { payload: null, error: "pickup_fee_invalid" };
    pickupFeeCents = fee;
  }
  // The real pickup day and window (spec §2: the business sets the real
  // time in its estimate) - the same contract as the app's estimate screen.
  let pickupSchedule: { date: string; window: string } | undefined;
  if (text(row.handoff, 20) === "collect" && extra.schedule && extra.schedule.date.trim()) {
    const problem = estimateScheduleProblem(extra.schedule, text(row.timeZone, 60) || DEFAULT_TIME_ZONE, extra.nowMs);
    if (problem) return { payload: null, error: problem };
    pickupSchedule = { date: extra.schedule.date.trim(), window: extra.schedule.window };
  }
  if (extra.note.trim().length > REQUEST_LIMITS.note) return { payload: null, error: "text_too_long" };
  // A higher price says why (docs/REQUEST_FIXES.md §2).
  let raise: { reason: RaiseReason; text: string } | undefined;
  if (extra.raise) {
    const problem = raiseProblem(extra.raise);
    if (problem) return { payload: null, error: problem };
    raise = { reason: extra.raise.reason as RaiseReason, text: extra.raise.text.trim() };
  }
  return {
    error: "",
    payload: {
      businessId,
      requestId: text(row.id, 128),
      baseVersion: requestEstimate(row)?.version ?? 0,
      pieces,
      ...(itemsCents !== undefined ? { oneTotal: true, itemsCents } : {}),
      // The server keeps it only when the customer is shown a saving.
      ...(draft?.forAll === true ? { forAll: true } : {}),
      ...(pickupFeeCents !== undefined ? { pickupFeeCents } : {}),
      ...(pickupSchedule ? { pickupSchedule } : {}),
      ...(raise ? { raise } : {}),
      ...(extra.perKg ? { perKg: extra.perKg } : {}),
      ...(extra.transit ? { transit: { minDays: extra.transit.minDays, maxDays: extra.transit.maxDays }, ...(extra.canMeet ? { canMeet: extra.canMeet } : {}) } : {}),
      note: extra.note.trim(),
    },
  };
}

/**
 * The saving the customer will see for what is typed now (the same rule the
 * server applies): null while a price is missing.
 */
export function draftSavings(row: Row, prices: Record<string, string>, draft: EstimateDraftExtras): Clarity | null {
  const lists = requestListPrices(row);
  // A refused line is no part of the price, so no part of the saving.
  const ids = requestPieces(row).map((p) => p.id).filter((id) => !draft.declined?.[id]);
  const items = draft.oneTotal ? readDollars(draft.totalText) : null;
  if (draft.oneTotal && items === null) return null;
  const rows: Row[] = [];
  for (const [index, id] of ids.entries()) {
    const free = !draft.oneTotal && draft.free[id] === true;
    const cents = draft.oneTotal ? (index === 0 ? (items as number) : 0) : free ? 0 : readDollars(prices[id] ?? "");
    if (cents === null) return null;
    const list = lists.get(id) ?? null;
    const normal = list === null ? readDollars(draft.normals[id] ?? "") : null;
    rows.push({ id, cents, ...(free ? { free: true } : {}), ...(list !== null ? { listCents: list } : normal !== null && normal > 0 ? { normalCents: normal } : {}) });
  }
  return estimateSavings({ pieces: rows, ...(draft.oneTotal ? { oneTotal: true } : {}) });
}

/** The total an editor shows as prices are typed (null while a price is missing). */
export function draftTotalCents(row: Row, prices: Record<string, string>, pickupFee: string, draft?: EstimateDraftExtras): number | null {
  let total = 0;
  if (draft?.oneTotal) {
    const items = readDollars(draft.totalText);
    if (items === null) return null;
    total = items;
  } else {
    for (const piece of requestPieces(row)) {
      if (draft?.free[piece.id] || draft?.declined?.[piece.id]) continue;
      const cents = readDollars(prices[piece.id] ?? "");
      if (cents === null) return null;
      total += cents;
    }
  }
  if (text(row.handoff, 20) === "collect" && pickupFee.trim()) {
    const fee = readDollars(pickupFee);
    if (fee === null) return null;
    total += fee;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Received: the load as it arrived, in phase 1's pieces editor
// (components/business/pieces-editor.tsx). The server builds the line with
// the counter's own writer (functions/request_receive.js), so a received
// request and a counter registration are the same line.
// ---------------------------------------------------------------------------

/**
 * What each request piece is priced at when Received opens: the estimate's
 * price, else the piece's `estimateCents`. The pickup fee is NOT in here: it
 * is the line's own amount beside the pieces (receivePrefillPickupFeeCents;
 * owner decision 2026-10-18), so the bill reads "Barrel $90 · Box $40 ·
 * Pickup fee $20 · Total $150". Mirrors `receivePrefillCents` in
 * functions/request_receive.js.
 */
export function receivePrefillCents(row: unknown, options: { partial?: boolean } = {}): Map<string, number | null> {
  const estimate = requestEstimate(row);
  const stored = asRow(asRow(row).estimate);
  // A discount "only if they send everything": with pieces missing, what came is back at the normal price.
  const normal = options.partial === true && discountIsForAll(stored);
  const normals = new Map<string, number>();
  if (normal) {
    for (const raw of (Array.isArray(stored.pieces) ? stored.pieces : []) as unknown[]) {
      normals.set(text(asRow(raw).id, 10), normalPriceOfRow(asRow(raw), stored.oneTotal === true));
    }
  }
  const prices = new Map<string, number | null>();
  for (const piece of requestPieces(row)) {
    prices.set(piece.id, normals.get(piece.id) ?? estimate?.pieces.get(piece.id) ?? piece.estimateCents);
  }
  return prices;
}

/** Whether the request's price is "only if they send everything". */
export function requestDiscountForAll(row: unknown): boolean {
  return discountIsForAll(asRow(asRow(row).estimate));
}

/** What the discount "for everything" is worth, in cents (0 when none). */
export function requestForAllSavedCents(row: unknown): number {
  const estimate = asRow(asRow(row).estimate);
  return discountIsForAll(estimate) ? estimateSavings(estimate).savedCents : 0;
}

/**
 * The customer took items off a list whose discount was for everything
 * (`estimate.listChange`): what the business is shown until it sends a new
 * price. Null when the current price is not that automatic one.
 */
/**
 * A request the customer found on Laawol keeps the customer's and the
 * receiver's numbers off the request until the customer accepts the price
 * (docs/REQUEST_CONTACT.md): the server stores them aside and sets this.
 */
export function requestContactSealed(row: unknown): boolean {
  return Boolean(row && typeof row === "object" && (row as Record<string, unknown>).contactSealed === true);
}

export function requestListChange(row: unknown): { savedCents: number; fromTotalCents: number; totalCents: number } | null {
  const estimate = asRow(asRow(row).estimate);
  const change = estimate.listChange;
  if (!change || typeof change !== "object") return null;
  return { savedCents: Number(asRow(change).savedCents) || 0, fromTotalCents: Number(asRow(change).fromTotalCents) || 0, totalCents: Number(estimate.totalCents) || 0 };
}

/** Whether Received offers a pickup fee: only for a collected request. */
export function receiveTakesPickupFee(row: unknown): boolean {
  return text(asRow(row).handoff, 20) === "collect";
}

/**
 * The pickup fee Received opens on: the estimate's, for a collected request;
 * a request brought in has none. Mirrors `receivePrefillPickupFeeCents` in
 * functions/request_receive.js.
 */
export function receivePrefillPickupFeeCents(row: unknown): number {
  return receiveTakesPickupFee(row) ? pickupFeeOf(asRow(asRow(row).estimate).pickupFeeCents) : 0;
}

/**
 * The Received editor opens on the request's pieces, ids kept, priced by
 * receivePrefillCents. A car is not here: it becomes its own car line, with
 * its own VIN and price (`receiveCarDraftsFrom`).
 */
export function receiveDraftsFrom(row: unknown): LinePieceDraft[] {
  const prices = receivePrefillCents(row);
  const raw = Array.isArray(asRow(row).pieces) ? (asRow(row).pieces as unknown[]) : [];
  const drafts: LinePieceDraft[] = [];
  requestPieces(row).forEach((piece, i) => {
    if (piece.kind === "car") return;
    const size = pieceSizeOf(asRow(raw[i]).sizeIn);
    const cents = prices.get(piece.id) ?? null;
    drafts.push({
      ...newPieceDraftOf(piece.kind),
      id: piece.id,
      description: piece.description,
      lengthIn: size ? String(size.l) : "",
      widthIn: size ? String(size.w) : "",
      heightIn: size ? String(size.h) : "",
      price: cents === null ? "" : ledgerCentsToInput(cents),
    });
  });
  return drafts;
}

/** One car of the request at Received: it becomes its own car line (VIN and price typed by staff). */
export type ReceiveCarDraft = { id: string; name: string; vin: string; price: string };

/** The request's cars, as Received opens on them: the customer's VIN (blank when none) and the car's estimate. */
export function receiveCarDraftsFrom(row: unknown): ReceiveCarDraft[] {
  const prices = receivePrefillCents(row);
  return requestPieces(row)
    .filter((piece) => piece.kind === "car")
    .map((piece) => {
      const car = piece.car;
      const cents = prices.get(piece.id) ?? null;
      return {
        id: piece.id,
        name: car ? [car.year || "", car.make, car.model].filter(Boolean).join(" ") || piece.description : piece.description,
        vin: car?.vin ?? "",
        price: cents === null ? "" : ledgerCentsToInput(cents),
      };
    });
}

/** Each car needs a VIN of 6 to 17 characters (the server's `vin_required`) and a price over $0 (`price_required`). */
export function receiveCarProblems(cars: readonly ReceiveCarDraft[]): string[] {
  const codes: string[] = [];
  const add = (code: string) => {
    if (!codes.includes(code)) codes.push(code);
  };
  const seen = new Set<string>();
  for (const car of cars) {
    const vin = car.vin.trim().toUpperCase();
    if (vin.length < 6 || vin.length > 17) add("vin_required");
    else if (seen.has(vin)) add("vin_duplicate");
    seen.add(vin);
    const cents = readDollars(car.price);
    if (cents === null || cents <= 0) add("price_required");
  }
  return codes;
}

/**
 * The receivePackageRequest pieces (§8.6) from the editor: the request's
 * pieces by id (with what they turned out to be), new ones without an id,
 * every piece priced and the package over $0 (a request is always a
 * customer's: docs/PACKAGE_PRICE_REQUIRED.md); and, for a collected request,
 * the pickup fee as typed (`pickupFee`; blank is no fee). Or the first problem
 * (a phase 1 piece code, `too_many_pieces`, `price_required` (a piece has no
 * price), `package_price_required` (all $0), or `pickup_fee_invalid`).
 */
export function receivePayload(
  drafts: readonly LinePieceDraft[],
  pickupFee: string | null = null,
  pricing?: PiecePricing,
  cars: readonly ReceiveCarDraft[] = [],
): { pieces: PiecePayload[]; pickupFeeCents?: number; error: string } {
  const carProblem = receiveCarProblems(cars)[0] ?? "";
  if (carProblem) return { pieces: [], error: carProblem };
  // Cars only: nothing but the cars (each is a line of its own).
  const carPieces = cars.map((car) => ({ id: car.id, kind: "car", vin: car.vin.trim().toUpperCase(), priceCents: readDollars(car.price) as number }));
  if (drafts.length === 0 && cars.length > 0) {
    if (pickupFee === null) return { pieces: carPieces as unknown as PiecePayload[], error: "" };
    const only = readPickupFeeInput(pickupFee);
    if (only.error) return { pieces: [], error: only.error };
    return { pieces: carPieces as unknown as PiecePayload[], pickupFeeCents: only.cents, error: "" };
  }
  const problems = pieceDraftProblems(drafts, { priceRequired: true, pricing });
  if (problems.codes.length > 0) {
    // The server names a piece with no price `price_required` on a receive.
    const first = problems.codes[0];
    return { pieces: [], error: first === "piece_price_required" ? "price_required" : first };
  }
  if (piecesDraftCount(drafts) + cars.length > REQUEST_LIMITS.pieces) return { pieces: [], error: "too_many_pieces" };
  const pieces = [...piecesPayload(drafts, pricing), ...(carPieces as unknown as PiecePayload[])];
  if (pickupFee === null) return { pieces, error: "" };
  const fee = readPickupFeeInput(pickupFee);
  if (fee.error) return { pieces: [], error: fee.error };
  return { pieces, pickupFeeCents: fee.cents, error: "" };
}

/**
 * The line Received just made, as the labels dialog reads it until the
 * waiting list has the real one: its id and code, waiting, and the pieces
 * as they arrived (so the dialog names them and counts their labels - the
 * request's original pieces may have changed at the counter).
 */
export function receivedLineStub(
  result: { lineId: string; trackingCode: string },
  pieces: readonly PiecePayload[],
  pickupFeeCents: number | null = null,
): Record<string, unknown> {
  return {
    id: result.lineId,
    trackingCode: result.trackingCode,
    containerId: "",
    containerStatus: "waiting",
    ...piecesLineFields(pieces, pickupFeeCents),
  };
}

/**
 * The lines Received made, as the labels dialog reads them: the package line
 * (the pieces as they arrived) and one stub per car. An older server answers
 * one line only (`lines` missing): the single stub as before.
 */
export function receivedLineStubs(
  result: { lineId: string; trackingCode: string; lines?: { lineId: string; trackingCode: string; kind: string; label: string; pieceIds?: string[] }[] },
  pieces: readonly PiecePayload[],
  pickupFeeCents: number | null = null,
): Record<string, unknown>[] {
  const lines = Array.isArray(result.lines) ? result.lines : [];
  if (lines.length <= 1 && !lines.some((line) => line.kind === "car")) return [receivedLineStub(result, pieces, pickupFeeCents)];
  return lines.map((line) => {
    if (line.kind === "car") {
      return {
        id: line.lineId,
        trackingCode: line.trackingCode,
        containerId: "",
        containerStatus: "waiting",
        kind: "car",
        carMake: "",
        carModel: line.label,
        carYear: "",
        pieceCount: 1,
      };
    }
    const own = pieces.filter((piece) => !line.pieceIds || line.pieceIds.includes(String((piece as { id?: string }).id ?? "")) || !(piece as { id?: string }).id);
    return receivedLineStub({ lineId: line.lineId, trackingCode: line.trackingCode }, own.filter((piece) => (piece as { kind?: string }).kind !== "car"), pickupFeeCents);
  });
}

/** The Received total: the pieces plus the pickup fee (cents, 0 for none), as the line will hold it. */
export function receiveTotalCents(drafts: readonly LinePieceDraft[], pickupFeeCents = 0, pricing?: PiecePricing): number | null {
  return piecesDraftTotalCents(drafts, pickupFeeCents, pricing);
}

/**
 * The one price Received opens on for a business that prices a package as a
 * whole (docs/PACKAGE_ONE_PRICE.md): the sum of the pieces' estimates, the
 * pickup fee left out, when every piece has one; else blank.
 */
export function receivePrefillOnePrice(row: unknown): string {
  // A car has its own price (its own line): the one price is for the rest.
  const cars = new Set(requestPieces(row).filter((piece) => piece.kind === "car").map((piece) => piece.id));
  const prices = [...receivePrefillCents(row).entries()].filter(([id]) => !cars.has(id)).map(([, cents]) => cents);
  if (prices.length === 0 || prices.some((cents) => cents === null)) return "";
  return ledgerCentsToInput((prices as number[]).reduce((sum, cents) => sum + cents, 0));
}

// ---------------------------------------------------------------------------
// History, as staff read it. Structured rows, worded here (English; the
// French comes from french-dom.ts), the names and amounts kept apart.
// ---------------------------------------------------------------------------

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  submitted: "Request sent by the customer",
  estimate_sent: "Estimate sent",
  confirmed_link: "Customer confirmed the estimate",
  confirmed_phone: "Customer agreed by phone",
  confirmed_card: "Paid online by card",
  customer_declined: "Customer said no thanks",
  // An ask: the customer picked this business among those asked.
  chosen: "The customer chose you",
  declined: "Request declined",
  cancelled: "Request cancelled",
  expired: "Request expired",
  received: "Received at the counter",
  lock_taken_over: "Took over the estimate",
  pieces_changed: "Pieces changed at Received",
  customer_sent_less: "The customer took items off the list",
  estimate_normal_price: "Price back to normal (the discount was for everything)",
  reminder_sent: "Reminder sent",
  photo_asked: "Asked the customer for a photo",
  photo_added_by_customer: "Customer added a photo",
  photo_later: "Sent without a photo, the customer will add it",
  photo_reminder: "Reminded the customer to add a photo",
};

export type HistoryRow = { atMs: number; label: string; byName: string; version: number | null; totalCents: number | null; reason: string; change: string };

export function requestHistory(row: unknown): HistoryRow[] {
  const list = Array.isArray(asRow(row).history) ? (asRow(row).history as unknown[]) : [];
  return list
    .map((raw) => {
      const entry = asRow(raw);
      const action = text(entry.action, 40);
      return {
        atMs: Number(entry.atMs) || 0,
        label: HISTORY_ACTION_LABELS[action] ?? action,
        byName: text(entry.byName, 120),
        version: Number.isInteger(entry.version) ? Number(entry.version) : null,
        totalCents: Number.isInteger(entry.totalCents) ? Number(entry.totalCents) : null,
        reason: action === "reminder_sent" || action === "lock_taken_over" || action === "photo_asked" || action === "photo_added_by_customer" || action === "photo_later" || action === "photo_reminder" ? "" : text(entry.reason, REQUEST_LIMITS.reason),
        // "+1 / −1": pieces added and left out at Received.
        change: action === "pieces_changed" ? `+${Number(entry.piecesAdded) || 0} / −${Number(entry.piecesRemoved) || 0}` : "",
      };
    })
    .reverse();
}

// ---------------------------------------------------------------------------
// The /e/ page: which state it shows.
// ---------------------------------------------------------------------------

export type EstimatePageState =
  | "waiting_estimate"
  | "confirm"
  | "confirmed"
  | "price_dropped"
  | "received"
  | "declined"
  | "customer_declined"
  | "cancelled"
  | "expired";

export function estimatePageState(request: Pick<PublicRequest, "status" | "priceDropped" | "estimate">): EstimatePageState {
  switch (request.status) {
    case "new":
      return "waiting_estimate";
    case "estimate_sent":
      return request.estimate ? "confirm" : "waiting_estimate";
    case "confirmed":
      return request.priceDropped ? "price_dropped" : "confirmed";
    case "received":
      return "received";
    case "declined":
      return "declined";
    case "customer_declined":
      return "customer_declined";
    case "cancelled":
      return "cancelled";
    default:
      return "expired";
  }
}

/** The /e/ page's piece rows: what it is and its price. */
export function estimateRows(request: Pick<PublicRequest, "pieces" | "estimate">): { id: string; kind: RequestPieceKind; description: string; cents: number | null }[] {
  const prices = new Map((request.estimate?.pieces ?? []).map((row) => [row.id, row.cents]));
  return request.pieces.map((piece) => ({
    id: piece.id,
    kind: piece.kind,
    description: piece.description,
    cents: prices.has(piece.id) ? (prices.get(piece.id) as number) : null,
  }));
}

// ---------------------------------------------------------------------------
// The business's request settings (§8.6 setPackageRequestSettings).
// ---------------------------------------------------------------------------

export type SettingsLocation = { id: string; label: string; address: string };

/**
 * The drop-off spots hours are set for: the active office locations, or the
 * headquarters as `default` when the business has none (as the server does).
 */
export function requestLocationsFor(officeRows: readonly unknown[], business: unknown): SettingsLocation[] {
  const active = officeRows
    .map(asRow)
    .filter((row) => row.isActive === true)
    .map((row) => ({ id: text(row.id, 120), label: text(row.label, 120), address: text(row.address, 300) }))
    .filter((row) => row.id)
    .sort((a, b) => a.label.localeCompare(b.label));
  if (active.length > 0) return active;
  const biz = asRow(business);
  const street = text(biz.addressLine1, 200);
  if (!street) return [];
  const address = [street, text(biz.city, 80), text(biz.state, 40), text(biz.postalCode, 20)].filter(Boolean).join(", ");
  return [{ id: "default", label: text(biz.name, 120) || "Main office", address }];
}

/**
 * The business's proof switches (docs/AIR_PACKAGES.md §1 decision 3, §2
 * `packageProofSettings`): all off by default, saved with the request
 * settings as `proof`, read back from the business document.
 */
export type ProofSettings = { photosRequired: boolean; senderConfirm: boolean; pickupCode: boolean };

export const PROOF_SETTING_KEYS: readonly (keyof ProofSettings)[] = ["photosRequired", "senderConfirm", "pickupCode"];

/** The switch labels and their one-line explanations (the contract's decisions). */
export const PROOF_SETTING_COPY: Record<keyof ProofSettings, { label: string; hint: string }> = {
  photosRequired: {
    label: "Photos required at drop-off",
    hint: "A package taken at the counter needs at least one photo before it is saved. A received request keeps the customer's photos.",
  },
  senderConfirm: {
    label: "Ask the sender to confirm by WhatsApp",
    hint: "Right after drop-off the sender gets the first photo and the item list with OK / Something's wrong. No answer ships the package as Not confirmed.",
  },
  pickupCode: {
    label: "Pickup code at delivery",
    hint: "Each package gets a 4-digit code, sent to the receiver when it is ready for pickup. Without it the agent must name who collected and take a photo.",
  },
};

/** The business's switches as stored (`packageProofSettings`); anything missing is off (the server's proofSettingsOf). */
export function proofSettingsOf(business: unknown): ProofSettings {
  const raw = asRow(asRow(business).packageProofSettings);
  return { photosRequired: raw.photosRequired === true, senderConfirm: raw.senderConfirm === true, pickupCode: raw.pickupCode === true };
}

export type RequestSettingsDraft = {
  acceptRequests: boolean;
  slug: string;
  hours: Record<string, WeekHours>;
  pickupEnabled: boolean;
  pickupAreas: string;
  /** Pay now: the one card switch (it was "card payment for barrels"), now for every priced item. */
  payNow: boolean;
  proof: ProofSettings;
  /** docs/ASK_DISCOUNT.md: may customers ask for a better price, and how much off. */
  bargain: BargainSettings;
};

export function requestSettingsDraft(business: unknown, locations: readonly SettingsLocation[]): RequestSettingsDraft {
  const biz = asRow(business);
  const settings = asRow(biz.packageRequestSettings);
  const stored = asRow(settings.openingHours);
  const pickup = asRow(settings.pickup);
  const hours: Record<string, WeekHours> = {};
  for (const location of locations) hours[location.id] = weekFrom(stored[location.id]);
  return {
    acceptRequests: settings.acceptRequests === true,
    slug: text(biz.requestSlug, 40),
    hours,
    pickupEnabled: pickup.enabled === true,
    pickupAreas: text(pickup.areas, REQUEST_LIMITS.areas),
    payNow: payNowOn(settings),
    proof: proofSettingsOf(business),
    bargain: bargainSettingsOf(settings),
  };
}

/**
 * "R-XXXXX" from what was typed or scanned at the counter - upper case,
 * spaces and dashes dropped, with or without the R - or "" when it is not
 * five code characters (the server's package_requests.normalizeRequestCode).
 */
export function normalizeRequestCode(raw: unknown): string {
  // "R" is also a code letter: drop the prefix only when six characters were typed.
  const typed = String(raw ?? "").toUpperCase().replace(/[\s-]+/g, "");
  const body = typed.length === 6 && typed.startsWith("R") ? typed.slice(1) : typed;
  return /^[A-Z0-9]{5}$/.test(body) ? `R-${body}` : "";
}

/** The request lookup by code (docs/AIR_PACKAGES.md §4.10): the callable's body. */
export function lookupRequestCodePayload(businessId: string, code: string) {
  return { businessId, action: "lookup_code" as const, code: normalizeRequestCode(code) };
}

/** Whether the owner may still change the link (once, after it was assigned). */
export function slugEditable(business: unknown): boolean {
  const biz = asRow(business);
  return !text(biz.requestSlug, 40) || Number(biz.requestSlugEdits || 0) < 1;
}

export function requestSettingsProblems(draft: RequestSettingsDraft): string[] {
  const errors: string[] = [];
  for (const week of Object.values(draft.hours)) {
    if (weekProblem(week)) {
      errors.push("hours_invalid");
      break;
    }
  }
  if (draft.pickupEnabled && !draft.pickupAreas.trim()) errors.push("pickup_areas_required");
  if (draft.pickupAreas.trim().length > REQUEST_LIMITS.areas) errors.push("text_too_long");
  const slug = draft.slug.trim().toLowerCase();
  if (slug && (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) || slug.includes("--"))) errors.push("slug_invalid");
  if (PROOF_SETTING_KEYS.some((key) => typeof asRow(draft.proof)[key] !== "boolean")) errors.push("proof_settings_invalid");
  errors.push(...bargainSettingProblems(draft.bargain));
  return errors;
}

export function requestSettingsPayload(businessId: string, draft: RequestSettingsDraft, currentSlug: string) {
  const slug = draft.slug.trim().toLowerCase();
  const openingHours: Record<string, WeekHours> = {};
  for (const [id, week] of Object.entries(draft.hours)) {
    if (weekHasHours(week)) openingHours[id] = week;
  }
  return {
    businessId,
    acceptRequests: draft.acceptRequests,
    openingHours,
    pickup: { enabled: draft.pickupEnabled, areas: draft.pickupEnabled ? draft.pickupAreas.trim() : "" },
    // One switch: the server writes both names to the same value.
    payNow: draft.payNow,
    cardBarrelBooking: draft.payNow,
    // Always sent: a save without `proof` keeps the stored switches, and the
    // dialog always shows them, so what is shown is what is saved.
    proof: {
      photosRequired: draft.proof.photosRequired === true,
      senderConfirm: draft.proof.senderConfirm === true,
      pickupCode: draft.proof.pickupCode === true,
    },
    // Always sent, like `proof`: what the dialog shows is what is saved.
    bargain: bargainSettingsPayload(draft.bargain),
    ...(slug && slug !== currentSlug ? { requestSlug: slug } : {}),
  };
}

/** The flash after "Received", in the page's language (it carries the code). */
export function receivedFlash(trackingCode: string, already: boolean, lang: Lang, codes: readonly string[] = []): string {
  const all = codes.map((c) => text(c, 40)).filter(Boolean);
  if (all.length > 1) {
    const list = all.join(", ");
    if (lang === "fr") return already ? `Déjà reçu : ${list}` : `Reçu : ${list}. Les colis sont dans la liste d’attente.`;
    return already ? `Already received: ${list}` : `Received: ${list}. They are in the Waiting list.`;
  }
  const code = text(trackingCode, 40);
  if (lang === "fr") {
    return already ? `Déjà reçu : ${code}` : `Reçu : ${code}. Le colis est dans la liste d’attente.`;
  }
  return already ? `Already received: ${code}` : `Received: ${code}. It is in the Waiting list.`;
}
