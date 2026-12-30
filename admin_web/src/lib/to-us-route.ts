/**
 * Guinea -> USA by air on the website (docs/GUINEA_TO_USA.md): the reverse
 * route's options, the customer's draft and its problems, the payload, the
 * words the screens build from data, and the console's reading of a stored
 * request.
 *
 * Pure: no Firebase, no React, no clock except what callers pass. The server
 * (functions/to_us_route.js) stays the authority.
 *
 * Copy: sentences built from data (names, cities, money) are produced here
 * in the page's language and rendered `data-no-translate`; static strings
 * live in the components and french-dom.ts.
 */

import { readNeededBy, type NeededBy } from "./arrive-by.ts";
import { composeAddressLine } from "./address-fields.ts";
import { neededByField, piecesFor, type BasketLine } from "./package-compare.ts";
import {
  INSIDE_ELECTRONICS,
  INSIDE_LABELS,
  INSIDE_LIMIT,
  cleanModel,
  modelGiven,
  paidText,
  readInsideWeight,
  readPaidIn,
  isCondition,
  CONDITION_WORDS,
  type InsideCondition,
  type Inside,
  type InsideElectronicId,
  type PaidCurrency,
} from "./package-inside.ts";
import {
  DEFAULT_TIME_ZONE,
  REQUEST_LIMITS,
  centsToInput,
  e164,
  moneyText,
  readDollars,
  weekFrom,
  weekHasHours,
  type Lang,
  type PhotoDraft,
  type PublicRoute,
  type RequestOption,
  type WeekHours,
} from "./package-requests.ts";
import type { NextDepartureResult } from "./package-price-list.ts";
import { US_STATE_NAMES } from "./us-locations.ts";

export const TO_US = "to_us" as const;
/** Every read that may return a to_us request says the website can show it. */
export const TO_US_DIRECTIONS = ["to_us"] as const;
/** Where every to_us request goes (country catalog id). */
export const US_COUNTRY_ID = "united-states";

type Row = Record<string, unknown>;

const asRow = (value: unknown): Row => (value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {});
const text = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);

// ---------------------------------------------------------------------------
// Start countries (the server's ORIGINS; only where a business flies from).
// ---------------------------------------------------------------------------

export type ToUsOrigin = { id: string; name: string; nameFr: string; city: string; code: string; callingCountry: string };

/** What the website knows of each start country: its flag and its phone code. Unknown ids still show by name. */
const ORIGIN_CODES: Record<string, string> = { guinea: "GN" };

function originFrom(raw: unknown): ToUsOrigin | null {
  const row = asRow(raw);
  const id = text(row.id, 60).toLowerCase();
  if (!id) return null;
  const code = ORIGIN_CODES[id] ?? "";
  return { id, name: text(row.name, 80) || id, nameFr: text(row.nameFr, 80) || text(row.name, 80) || id, city: text(row.city, 80), code, callingCountry: code || "GN" };
}

export function originName(origin: Pick<ToUsOrigin, "name" | "nameFr"> | null | undefined, lang: Lang): string {
  if (!origin) return "";
  return lang === "fr" ? origin.nameFr || origin.name : origin.name;
}

// ---------------------------------------------------------------------------
// The options (`listPackageRequestOptions {direction: "to_us"}`).
// ---------------------------------------------------------------------------

export type ToUsDropoff = { id: string; label: string; address: string; phoneE164: string; hours: WeekHours | null };

export type ToUsOption = {
  direction: typeof TO_US;
  businessId: string;
  businessName: string;
  /** "" for a guest (docs/BUSINESS_NUMBERS.md). */
  businessPhone: string;
  /** +E.164 for the WhatsApp button, or "". */
  businessPhoneE164: string;
  profileImageUrl: string;
  slug: string;
  origin: ToUsOrigin;
  country: { id: string; name: string };
  dropoff: ToUsDropoff;
  arrival: { city: string; state: string };
  air: PublicRoute;
  departure: NextDepartureResult;
  rating: number | null;
  reviewCount: number;
  coversLoss: boolean;
  timeZone: string;
  /** A guest does not see which company it is until it sends a price (docs/HIDE_BUSINESS_NAMES.md). */
  companyHidden: boolean;
};

export type ToUsAnswer = {
  business: { businessId: string; name: string; slug: string; acceptRequests: boolean } | null;
  origins: ToUsOrigin[];
  options: ToUsOption[];
  /** Calls through Laawol on for this signed-in viewer (docs/LAAWOL_CALLS.md); absent = off. */
  callsEnabled?: boolean;
};

const NO_DEPARTURE: NextDepartureResult = { dateKey: "", source: "none", approximate: false };

function dropoffFrom(raw: unknown): ToUsDropoff {
  const row = asRow(raw);
  const hours = row.hours ? weekFrom(row.hours) : null;
  return {
    id: text(row.id, 80),
    label: text(row.label, 80),
    address: text(row.address, 200),
    phoneE164: e164(row.phoneE164),
    hours: hours && weekHasHours(hours) ? hours : null,
  };
}

function optionFrom(raw: unknown): ToUsOption | null {
  const row = asRow(raw);
  // An older server ignores `direction` and answers with today's rows: never mistake one for the route.
  if (text(row.direction, 20) !== TO_US) return null;
  const origin = originFrom(row.origin);
  const businessId = text(row.businessId, 128);
  const arrival = asRow(row.arrival);
  const air = asRow(asRow(row.routes).air);
  if (!origin || !businessId || !text(arrival.city, 80)) return null;
  const route: PublicRoute = {
    items: Array.isArray(air.items) ? (air.items as PublicRoute["items"]) : [],
    perLbCents: asRow(air.perLbCents) as Record<string, number>,
    boxPricesCents: {},
    ...(air.unit === "kg" ? { unit: "kg" as const } : {}),
  };
  const departure = asRow(asRow(row.departures).air);
  const rating = typeof row.rating === "number" && Number(row.reviewCount) > 0 ? row.rating : null;
  return {
    direction: TO_US,
    businessId,
    businessName: text(row.businessName, 120) || (row.companyHidden === true ? "" : businessId),
    businessPhone: text(row.businessPhone, 40),
    businessPhoneE164: e164(row.businessPhoneE164),
    profileImageUrl: text(row.profileImageUrl, 1000),
    slug: text(row.slug, 40),
    origin,
    country: { id: US_COUNTRY_ID, name: text(asRow(row.country).name, 80) || "United States" },
    dropoff: dropoffFrom(row.dropoff),
    arrival: { city: text(arrival.city, 80), state: text(arrival.state, 2).toUpperCase() },
    air: route,
    departure: text(departure.dateKey, 10) ? { dateKey: text(departure.dateKey, 10), source: text(departure.source, 20) as NextDepartureResult["source"], approximate: departure.approximate === true } : NO_DEPARTURE,
    rating,
    reviewCount: Number(row.reviewCount) > 0 ? Number(row.reviewCount) : 0,
    coversLoss: row.coversLoss === true,
    timeZone: text(row.timeZone, 60) || DEFAULT_TIME_ZONE,
    companyHidden: row.companyHidden === true,
  };
}

/** The company's name, or "A company" while a guest may not know it yet. */
export function shownCompany(option: Pick<ToUsOption, "businessName" | "companyHidden">, lang: Lang): string {
  return option.companyHidden ? (lang === "fr" ? "Une entreprise" : "A company") : option.businessName;
}

/**
 * The callable's answer, read defensively. Only rows marked `direction: "to_us"` count: the server that predates
 * the route answers this call with today's USA -> Africa rows, which must never show as Guinea -> USA.
 */
export function readToUsAnswer(raw: unknown): ToUsAnswer {
  const row = asRow(raw);
  if (text(row.direction, 20) !== TO_US) return { business: null, origins: [], options: [] };
  const options = (Array.isArray(row.options) ? row.options : []).map(optionFrom).filter((o): o is ToUsOption => o !== null);
  const fromOptions = new Map(options.map((o) => [o.origin.id, o.origin]));
  const listed = (Array.isArray(row.origins) ? row.origins : []).map(originFrom).filter((o): o is ToUsOrigin => o !== null && fromOptions.has(o.id));
  const origins = listed.length ? listed : [...fromOptions.values()];
  const header = asRow(row.business);
  const business = text(header.businessId, 128)
    ? { businessId: text(header.businessId, 128), name: text(header.name, 120), slug: text(header.slug, 40), acceptRequests: header.acceptRequests === true }
    : null;
  return { business, origins, options, ...(row.callsEnabled === true ? { callsEnabled: true } : {}) };
}

/** The device cache key for the route's answer (the from-USA answer has its own; `_` is never in a business slug). */
export function toUsCacheKey(slug: string): string {
  return `to_us.${text(slug, 40).toLowerCase() || "all"}`;
}

/**
 * The option as the shared basket code reads it (the server's `validationOption`): one drop-off at the office in
 * the start country, no day or time (the business contacts them), by air, to the USA, priced by the route.
 */
export function asRequestOption(option: ToUsOption): RequestOption {
  return {
    businessId: option.businessId,
    businessName: option.businessName,
    businessPhone: option.businessPhone,
    businessPhoneE164: option.businessPhoneE164,
    profileImageUrl: option.profileImageUrl,
    slug: option.slug,
    country: option.country,
    barrelPriceCents: null,
    cardBarrelBooking: false,
    bringIn: {
      available: true,
      locations: [{ id: option.dropoff.id, label: option.dropoff.label, address: option.dropoff.address, hours: option.dropoff.hours }],
      mainLocation: { id: option.dropoff.id, label: option.dropoff.label, address: option.dropoff.address },
    },
    collect: { available: false, areas: "" },
    timeZone: option.timeZone,
    takesCars: false,
    carsOnly: false,
    handoffToArrange: true,
    routes: { sea: null, air: option.air },
    departures: { sea: NO_DEPARTURE, air: option.departure },
    shipsByAir: true,
    shipsBySea: false,
    rating: option.rating,
    reviewCount: option.reviewCount,
    coversLoss: option.coversLoss,
  };
}

/** The arrival cities the businesses fly to, once each ("New York"). */
export function arrivalCities(options: readonly Pick<ToUsOption, "arrival">[]): { city: string; state: string }[] {
  const seen = new Map<string, { city: string; state: string }>();
  for (const option of options) {
    const key = `${option.arrival.city.toLowerCase()}|${option.arrival.state}`;
    if (!seen.has(key)) seen.set(key, option.arrival);
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------------------
// The customer's draft.
// ---------------------------------------------------------------------------

/**
 * Did the customer already start the USA -> Africa form (so "which way?" is not asked)? A country they chose, a later
 * step or a kept form says yes. The one country a business's own link fills in by itself (`filledCountry`) does not:
 * Keetah Wayz's link hid the Guinea -> USA choice that way (12/20/2026).
 */
export function fromUsStarted(form: { countryId: string; filledCountry: string; step: string; resuming: boolean }): boolean {
  return (form.countryId !== "" && form.countryId !== form.filledCountry) || form.step !== "where" || form.resuming;
}

/** A link that already says "from Guinea" (`?from=GN`, the homepage's "From" box): the form opens on this route. */
export function linkedToUs(search: string): boolean {
  return String(new URLSearchParams(search).get("from") ?? "").trim().toUpperCase() === "GN";
}

export type Side = "sender" | "receiver";
export type ToUsStep = "who" | "guinea" | "usa" | "pays" | "items" | "prices" | "business" | "review";

/** The screens in order (the direction choice comes before them). */
export const TO_US_STEPS: readonly ToUsStep[] = ["who", "guinea", "usa", "pays", "items", "prices", "business", "review"];

/**
 * "Step N of 7" (owner 2026-12-19): the direction choice is 1, the last look is always 7. The price-paid screen and
 * "Pick a business" (only with several businesses) are part of step 6, so the total never changes.
 */
export const TO_US_STEP_TOTAL = 7;
const STEP_NUMBER: Record<ToUsStep | "direction", number> = { direction: 1, who: 2, guinea: 3, usa: 4, pays: 5, items: 6, prices: 6, business: 6, review: 7 };

export function toUsStepNumber(step: ToUsStep | "direction"): number {
  return STEP_NUMBER[step] ?? 1;
}

/** The progress the step row shows: "Step 3 of 7" and how many segments are filled. */
export function toUsProgress(step: ToUsStep | "direction"): { index: number; total: number; fraction: number } {
  const index = toUsStepNumber(step);
  return { index, total: TO_US_STEP_TOTAL, fraction: index / TO_US_STEP_TOTAL };
}

// ---------------------------------------------------------------------------
// "What's inside?" as rows with a stepper (owner 2026-12-19, from the ChatGPT design + his changes): the boxes and
// bags are the pieces; the rest says what is in them. Electronics keep the ids of "What is inside"
// (package-inside.ts) and ask the price paid on their own screen.
// ---------------------------------------------------------------------------

export const CONTENT_ROWS = ["box", "bag", "clothes", "food", "documents", "phone", "laptop", "tablet", "electronics", "other"] as const;
export type ContentId = (typeof CONTENT_ROWS)[number];
/** The rows that are pieces of their own (each one is a piece the business receives). */
export const CONTAINER_ROWS: readonly ContentId[] = ["box", "bag"];

export const CONTENT_LABELS: Record<ContentId, { en: string; fr: string }> = {
  box: { en: "Box", fr: "Carton" },
  bag: { en: "Bag", fr: "Sac" },
  clothes: INSIDE_LABELS.clothes,
  food: { en: "Food", fr: "Aliments" },
  documents: { en: "Documents", fr: "Documents" },
  phone: INSIDE_LABELS.phone,
  laptop: INSIDE_LABELS.laptop,
  tablet: INSIDE_LABELS.tablet,
  electronics: INSIDE_LABELS.electronics,
  other: INSIDE_LABELS.other,
};

export type ToUsContents = {
  counts: Partial<Record<ContentId, number>>;
  /** The price paid for one, as typed, per electronic row. */
  paid: Partial<Record<InsideElectronicId, string>>;
  currency: Partial<Record<InsideElectronicId, PaidCurrency>>;
  /** "iPhone 13", optional. */
  model: Partial<Record<InsideElectronicId, string>>;
  /** New or second hand, as tapped (required, like the USA -> Africa form). */
  condition: Partial<Record<InsideElectronicId, InsideCondition>>;
  /** What "Other" is (required when Other > 0). */
  otherText: string;
  /** "How heavy is it all together?", in kilos, as typed or tapped (required once something is weighed). */
  weightKg: string;
  /** "I don't know" was tapped: the business is told, and weighs it. */
  weightUnknown?: boolean;
};

export function emptyContents(): ToUsContents {
  return { counts: {}, paid: {}, currency: {}, model: {}, condition: {}, otherText: "", weightKg: "" };
}

export function contentCount(contents: ToUsContents, id: ContentId): number {
  const n = Number(contents.counts[id]);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** A stepper tap: 0 to 50 of a thing (boxes and bags together stay within the request's 20 pieces). */
export function setContentCount(contents: ToUsContents, id: ContentId, value: number): ToUsContents {
  const most = CONTAINER_ROWS.includes(id) ? REQUEST_LIMITS.pieces : INSIDE_LIMIT.quantity;
  const n = Math.max(0, Math.min(most, Math.floor(Number(value) || 0)));
  return { ...contents, counts: { ...contents.counts, [id]: n } };
}

/** The electronic rows with at least one: each asks the price paid. */
export function electronicsIn(contents: ToUsContents): InsideElectronicId[] {
  return INSIDE_ELECTRONICS.filter((id) => contentCount(contents, id) > 0);
}

/** How many boxes and bags (the pieces of the package). */
export function containerCount(contents: ToUsContents): number {
  return CONTAINER_ROWS.reduce((sum, id) => sum + contentCount(contents, id), 0);
}

function hasInside(contents: ToUsContents): boolean {
  return CONTENT_ROWS.some((id) => !CONTAINER_ROWS.includes(id) && contentCount(contents, id) > 0);
}

/** A box or a bag was picked, and nothing that is in it yet. */
export function wantsInside(contents: ToUsContents): boolean {
  return containerCount(contents) > 0 && !hasInside(contents);
}

/** Whether anything here is priced by its weight: all but the electronics, which are priced on what they cost. */
export function asksWeight(contents: ToUsContents): boolean {
  return CONTENT_ROWS.some((id) => !(INSIDE_ELECTRONICS as readonly string[]).includes(id) && contentCount(contents, id) > 0);
}

/** A weight tapped or typed takes "I don't know" back; an empty one asks again. */
export function setContentWeight(contents: ToUsContents, weightKg: string): ToUsContents {
  return { ...contents, weightKg, weightUnknown: false };
}

/** "I don't know" clears what was typed; a second tap takes it back. */
export function toggleWeightUnknown(contents: ToUsContents): ToUsContents {
  return { ...contents, weightKg: "", weightUnknown: contents.weightUnknown !== true };
}

/** The weight the request carries: none for electronics alone, none when the customer does not know. */
function sentWeight(contents: ToUsContents): number | null {
  return asksWeight(contents) && !contents.weightUnknown ? readInsideWeight(contents.weightKg, "kg") : null;
}

/** Whether anything at all was put on the contents screen (rows or the weight). */
export function hasContents(contents: ToUsContents): boolean {
  return containerCount(contents) > 0 || hasInside(contents);
}

/** The pieces the contents make: one per box and bag, at least one when anything is inside. */
export function contentPieceCount(contents: ToUsContents): number {
  if (!hasContents(contents)) return 0;
  return Math.max(1, containerCount(contents));
}

/** What is wrong on the contents screen (the server's codes). Priced list items alone are enough. */
export function contentsProblems(contents: ToUsContents, itemLines: readonly BasketLine[] = []): string[] {
  const errors: string[] = [];
  const add = (code: string) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const items = itemLines.filter((line) => line.type === "item").length;
  if (!hasContents(contents) && items === 0) add("pieces_required");
  if (wantsInside(contents)) add("inside_empty");
  if (contentCount(contents, "other") > 0 && !contents.otherText.trim()) add("inside_other_required");
  if (contents.otherText.trim().length > OTHER_TEXT_MAX) add("text_too_long");
  if (asksWeight(contents) && !contents.weightUnknown) {
    if (!contents.weightKg.trim()) add("weight_required");
    else if (readInsideWeight(contents.weightKg, "kg") === null) add("weight_kg_invalid");
  }
  if (contentPieceCount(contents) + items > REQUEST_LIMITS.pieces) add("too_many_pieces");
  return errors;
}

/** What is wrong on the price-paid screen: every electronic row needs its price, in GNF or USD. */
export function pricesProblems(contents: ToUsContents): string[] {
  const errors: string[] = [];
  const add = (code: string) => {
    if (!errors.includes(code)) errors.push(code);
  };
  for (const id of electronicsIn(contents)) {
    const typed = String(contents.paid[id] ?? "").trim();
    if (!typed) add("inside_paid_required");
    else if (readPaidIn(typed, contents.currency[id]) === null) add("inside_paid_invalid");
    if (!isCondition(contents.condition[id])) add("inside_condition_required");
    if (!modelGiven(id, contents.model[id], readPaidIn(typed, contents.currency[id]))) add("inside_model_required");
    if (cleanModel(contents.model[id]).length > INSIDE_LIMIT.model) add("text_too_long");
  }
  return errors;
}

/** "Documents" rides in "Other"'s words (the server's goods have no documents). Room is left for it. */
const OTHER_TEXT_MAX = INSIDE_LIMIT.otherText - "Documents, ".length;

function otherWords(contents: ToUsContents, lang: Lang): string {
  const parts = [
    contentCount(contents, "documents") > 0 ? CONTENT_LABELS.documents[lang === "fr" ? "fr" : "en"] : "",
    contentCount(contents, "other") > 0 ? contents.otherText.replace(/\s+/g, " ").trim() : "",
  ].filter(Boolean);
  return parts.join(", ").slice(0, INSIDE_LIMIT.otherText);
}

/** The `inside` of the first piece: every electronic with its price, the goods, Other's words, the weight. */
export function contentsInside(contents: ToUsContents, lang: Lang): Inside {
  const electronics = electronicsIn(contents).map((id) => {
    const model = cleanModel(contents.model[id]).slice(0, INSIDE_LIMIT.model);
    return {
      id,
      quantity: contentCount(contents, id),
      paidCents: readPaidIn(String(contents.paid[id] ?? ""), contents.currency[id]) ?? 0,
      ...(contents.currency[id] === "GNF" ? { currency: "GNF" as const } : {}),
      ...(model ? { model } : {}),
      ...(isCondition(contents.condition[id]) ? { condition: contents.condition[id] } : {}),
    };
  });
  const other = otherWords(contents, lang);
  const goods = [
    ...(contentCount(contents, "clothes") > 0 ? (["clothes"] as const) : []),
    ...(contentCount(contents, "food") > 0 ? (["food"] as const) : []),
    ...(other ? (["other"] as const) : []),
  ];
  const weight = sentWeight(contents);
  return {
    electronics,
    goods: [...goods],
    ...(other ? { otherText: other } : {}),
    ...(weight !== null ? { weight: { value: weight, unit: "kg" as const } } : {}),
  };
}

/**
 * One short line per row picked, in the page's language: "2 × Box", "1 × Phone (iPhone 13) · 8,000,000 GNF". The last
 * look and the piece's words.
 */
export function contentsLines(contents: ToUsContents, lang: Lang): string[] {
  const l = lang === "fr" ? "fr" : "en";
  return CONTENT_ROWS.filter((id) => contentCount(contents, id) > 0).map((id) => {
    const n = contentCount(contents, id);
    const label = id === "other" && contents.otherText.trim() ? contents.otherText.replace(/\s+/g, " ").trim() : CONTENT_LABELS[id][l];
    const elec = (INSIDE_ELECTRONICS as readonly string[]).includes(id) ? (id as InsideElectronicId) : null;
    if (!elec) return `${n} × ${label}`;
    const model = cleanModel(contents.model[elec]);
    const cents = readPaidIn(String(contents.paid[elec] ?? ""), contents.currency[elec]);
    const price = cents !== null ? paidText({ paidCents: cents, currency: contents.currency[elec] }, l) : "";
    const state = contents.condition[elec];
    return [`${n} × ${model ? `${label} (${model})` : label}`, isCondition(state) ? CONDITION_WORDS[state][l] : "", price].filter(Boolean).join(" · ");
  });
}

/** "About 20 kg" / "Environ 20 kg" for the last look, or "Weight not known" ("" when nothing is weighed). */
export function weightLine(contents: ToUsContents, lang: Lang): string {
  const weight = sentWeight(contents);
  if (weight === null) return asksWeight(contents) && contents.weightUnknown ? (lang === "fr" ? "Poids inconnu" : "Weight not known") : "";
  return lang === "fr" ? `Environ ${String(weight).replace(".", ",")} kg` : `About ${weight} kg`;
}

/** The words of the first piece (the counts the server's picks do not keep), within the server's 120. */
export function contentsDescription(contents: ToUsContents, lang: Lang): string {
  const weight = sentWeight(contents);
  const parts = [...contentsLines(contents, lang).filter((line) => !/^\d+ × (Box|Bag|Carton|Sac)$/.test(line))];
  // First, so that a long list never cuts it off.
  if (asksWeight(contents) && contents.weightUnknown) parts.unshift(weightLine(contents, lang));
  if (weight !== null) parts.push(lang === "fr" ? `environ ${String(weight).replace(".", ",")} kg` : `about ${weight} kg`);
  const text = parts.join(" · ");
  return text.length > REQUEST_LIMITS.description ? `${text.slice(0, REQUEST_LIMITS.description - 1)}…` : text;
}

export type ToUsDraft = {
  originId: string;
  startedBy: Side | "";
  payer: Side | "";
  businessId: string;
  lines: BasketLine[];
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  receiverState: string;
  receiverCity: string;
  receiverStreet: string;
  /** "Apt, suite, floor (optional)". */
  receiverApartment: string;
  receiverZip: string;
  /** What the person in the USA asked for: pick it up in the arrival city, or mail it on. */
  handoverWish: "" | "pickup" | "mail";
  contents: ToUsContents;
  /** Photos of the package (optional); they go with the first piece. */
  photos: PhotoDraft[];
  /** "When do you need it?" (docs/ARRIVE_BY.md): absent or null is "No rush". Guinea to USA is always air. */
  neededBy?: NeededBy | null;
};

export function emptyToUsDraft(originId = ""): ToUsDraft {
  return {
    originId,
    startedBy: "",
    payer: "",
    businessId: "",
    lines: [],
    senderName: "",
    senderPhone: "",
    receiverName: "",
    receiverPhone: "",
    receiverState: "",
    receiverCity: "",
    receiverStreet: "",
    receiverApartment: "",
    receiverZip: "",
    handoverWish: "",
    contents: emptyContents(),
    photos: [],
    neededBy: null,
  };
}

/**
 * "Who are you?": the side the person filling the form is on. A signed-in customer's own name and number go on
 * their side, unless that side was already typed; the other side is left as it is.
 */
export function chooseStarter(draft: ToUsDraft, side: Side, me: { name?: string; phone?: string } = {}): ToUsDraft {
  const name = text(me.name, REQUEST_LIMITS.name);
  const phone = text(me.phone, 40);
  const next = { ...draft, startedBy: side };
  if (side === "sender" && !draft.senderName.trim() && !draft.senderPhone.trim()) return { ...next, senderName: name, senderPhone: phone };
  if (side === "receiver" && !draft.receiverName.trim() && !draft.receiverPhone.trim()) return { ...next, receiverName: name, receiverPhone: phone };
  return next;
}

/** "Who pays?": "I pay" is the starter's own side, "The other person pays" the other one. */
export function payerFor(startedBy: Side | "", choice: "me" | "other"): Side | "" {
  if (!startedBy) return "";
  if (choice === "me") return startedBy;
  return startedBy === "sender" ? "receiver" : "sender";
}

/** The "Who pays?" button that is on for this draft (none before an answer). */
export function payChoiceOf(draft: Pick<ToUsDraft, "startedBy" | "payer">): "me" | "other" | "" {
  if (!draft.startedBy || !draft.payer) return "";
  return draft.payer === draft.startedBy ? "me" : "other";
}

const ZIP = /^\d{5}(-\d{4})?$/;

/** The US state code a picker holds ("" when not a US state). */
export function stateCode(value: string): string {
  const raw = text(value, 40).toUpperCase();
  return raw in US_STATE_NAMES ? raw : "";
}

export function guineaProblems(draft: Pick<ToUsDraft, "senderName" | "senderPhone">): string[] {
  const errors: string[] = [];
  if (!draft.senderName.trim()) errors.push("sender_name_required");
  else if (draft.senderName.trim().length > REQUEST_LIMITS.name) errors.push("text_too_long");
  if (!e164(draft.senderPhone)) errors.push("sender_phone_invalid");
  return errors;
}

export function usaProblems(
  draft: Pick<ToUsDraft, "receiverName" | "receiverPhone" | "receiverState" | "receiverCity" | "receiverStreet" | "receiverZip"> & Partial<Pick<ToUsDraft, "receiverApartment" | "handoverWish">>,
  arrival: { state: string } | null = null,
): string[] {
  const errors: string[] = [];
  const add = (code: string) => {
    if (!errors.includes(code)) errors.push(code);
  };
  if (!draft.receiverName.trim()) add("receiver_name_required");
  if (!e164(draft.receiverPhone)) add("receiver_phone_invalid");
  if (!stateCode(draft.receiverState)) add("receiver_state_invalid");
  if (!draft.receiverCity.trim()) add("receiver_city_required");
  const zip = draft.receiverZip.trim();
  if (zip && !ZIP.test(zip)) add("receiver_zip_invalid");
  if (draft.receiverName.trim().length > REQUEST_LIMITS.name || draft.receiverCity.trim().length > 80 || draft.receiverStreet.trim().length > 200 || (draft.receiverApartment ?? "").trim().length > APARTMENT_MAX) add("text_too_long");
  // Far from the arrival city the form asks how it reaches them; it must be answered.
  if (arrival && livesFar(draft.receiverState, arrival) && draft.handoverWish !== "pickup" && draft.handoverWish !== "mail") add("handover_wish_invalid");
  return errors;
}

/** The server's longest apartment ("Apt, suite, floor"). */
export const APARTMENT_MAX = 60;

/**
 * The wish once the state is known: near the arrival city only pickup is offered (already chosen); far, the
 * receiver's own answer is kept, or none yet.
 */
export function wishForState(wish: ToUsDraft["handoverWish"], receiverState: string, arrival: { state: string } | null): ToUsDraft["handoverWish"] {
  if (!arrival || !stateCode(receiverState)) return wish;
  if (!livesFar(receiverState, arrival)) return "pickup";
  return wish;
}

/** The receiver's address in one line, the apartment right after the street (address-fields.ts). */
export function receiverAddressLine(draft: Pick<ToUsDraft, "receiverStreet" | "receiverApartment" | "receiverCity" | "receiverState" | "receiverZip">): string {
  return composeAddressLine({
    streetLine: draft.receiverStreet,
    apartment: draft.receiverApartment,
    city: draft.receiverCity,
    state: stateCode(draft.receiverState),
    postalCode: draft.receiverZip,
  });
}

/** Digits and one dash only, as a US ZIP is typed ("10001" or "10001-1234"). */
export function typeZip(typed: string): string {
  return String(typed ?? "").replace(/[^\d-]/g, "").slice(0, 10);
}

/** The step each refusal sends the customer back to (the server's codes). */
export const TO_US_ERROR_STEP: Record<string, ToUsStep> = {
  started_by_invalid: "who",
  origin_invalid: "who",
  sender_name_required: "guinea",
  sender_phone_invalid: "guinea",
  receiver_name_required: "usa",
  receiver_phone_invalid: "usa",
  receiver_city_required: "usa",
  receiver_state_invalid: "usa",
  receiver_zip_invalid: "usa",
  handover_wish_invalid: "usa",
  payer_invalid: "pays",
  to_us_route_unavailable: "business",
  business_unavailable: "business",
  pieces_required: "items",
  too_many_pieces: "items",
  inside_invalid: "items",
  inside_empty: "items",
  inside_quantity_invalid: "items",
  inside_paid_required: "prices",
  inside_condition_required: "prices",
  inside_model_required: "prices",
  inside_condition_invalid: "prices",
  inside_paid_invalid: "prices",
  inside_other_required: "items",
  weight_invalid: "items",
  weight_kg_invalid: "items",
  weight_required: "items",
  unit_invalid: "items",
  quantity_invalid: "items",
  category_invalid: "items",
  too_many_photos: "items",
  photo_invalid: "items",
};

/**
 * The pieces: the business's priced list items as they are, then one piece per box and bag. The first carries
 * what is inside (and the photos); the others say only what they are ("Box", "Bag"), so a price paid is never
 * counted twice.
 */
export function toUsPieces(draft: Pick<ToUsDraft, "lines" | "contents" | "photos">, option: ToUsOption, lang: Lang) {
  const items = piecesFor(draft.lines.filter((line) => line.type === "item"), asRequestOption(option), "air");
  const count = contentPieceCount(draft.contents);
  if (count === 0) return items;
  const l = lang === "fr" ? "fr" : "en";
  const kinds: ("box" | "bag")[] = [
    ...Array.from({ length: contentCount(draft.contents, "box") }, () => "box" as const),
    ...Array.from({ length: contentCount(draft.contents, "bag") }, () => "bag" as const),
  ];
  const photoPaths = draft.photos.filter((photo) => photo.status === "ready" && photo.path).map((photo) => photo.path);
  const pieces = Array.from({ length: count }, (_, index) => {
    const what = kinds[index] ?? "box";
    const kind = what === "bag" ? ("other" as const) : ("box" as const);
    if (index === 0) {
      return {
        kind,
        description: contentsDescription(draft.contents, lang),
        photoPaths,
        inside: contentsInside(draft.contents, lang),
      };
    }
    return { kind, description: CONTENT_LABELS[what][l], photoPaths: [] as string[] };
  });
  return [...items, ...pieces];
}

/** The `submitPackageRequest` payload (docs/GUINEA_TO_USA.md §4.2): no handoff, place, day or mode (the server sets them). */
export function toUsPayload(
  draft: ToUsDraft,
  option: ToUsOption,
  extra: { lang: Lang; idempotencyKey: string; viaBusiness: boolean; photoLater?: boolean },
) {
  const zip = draft.receiverZip.trim();
  const street = draft.receiverStreet.trim();
  const apartment = draft.receiverApartment.replace(/\s+/g, " ").trim();
  return {
    direction: TO_US,
    businessId: option.businessId,
    originCountryId: option.origin.id,
    startedBy: draft.startedBy,
    payer: draft.payer,
    sender: { name: draft.senderName.trim(), phoneE164: e164(draft.senderPhone) },
    receiver: {
      name: draft.receiverName.trim(),
      phoneE164: e164(draft.receiverPhone),
      address: {
        city: draft.receiverCity.trim(),
        state: stateCode(draft.receiverState),
        ...(street ? { street } : {}),
        ...(apartment ? { apartment } : {}),
        ...(zip ? { zip } : {}),
      },
    },
    ...(draft.handoverWish ? { handoverWish: draft.handoverWish } : {}),
    ...neededByField(draft.neededBy),
    pieces: toUsPieces(draft, option, extra.lang),
    ...(extra.photoLater ? { photoLater: true as const } : {}),
    channel: "web" as const,
    foundVia: extra.viaBusiness ? ("business" as const) : ("laawol" as const),
    language: extra.lang,
    idempotencyKey: extra.idempotencyKey,
  };
}

// ---------------------------------------------------------------------------
// Words (the page's language; rendered data-no-translate).
// ---------------------------------------------------------------------------

/** "Guinea → USA" / "Guinée → USA". */
export function routeText(originId: string, lang: Lang, originNameEn = ""): string {
  const known: Record<string, { en: string; fr: string }> = { guinea: { en: "Guinea", fr: "Guinée" } };
  const origin = known[text(originId, 60).toLowerCase()];
  const from = origin ? origin[lang === "fr" ? "fr" : "en"] : text(originNameEn, 80) || "?";
  return `${from} → USA`;
}

/** "New York, NY" (the city alone when the state is unknown). */
export function placeText(city: string, state: string): string {
  return [text(city, 80), text(state, 2).toUpperCase()].filter(Boolean).join(", ");
}

/** "Arrives in New York" / "Arrive à New York". */
export function arrivesInText(city: string, lang: Lang): string {
  return lang === "fr" ? `Arrive à ${city}` : `Arrives in ${city}`;
}

/** "Arrives in: New York" / "Arrive à : New York" (the last look). */
export function arrivesInLine(city: string, lang: Lang): string {
  return lang === "fr" ? `Arrive à : ${city}` : `Arrives in: ${city}`;
}

/** "Drop off: Conakry office, Conakry" / "Dépôt : Conakry office, Conakry". */
export function dropOffLine(office: string, originCity: string, lang: Lang): string {
  const place = [text(office, 80), text(originCity, 80)].filter((part, i, all) => part && all.indexOf(part) === i).join(", ");
  return lang === "fr" ? `Dépôt : ${place}` : `Drop off: ${place}`;
}

/** Whether the receiver lives in another state than the business's arrival city (a hint: it may be mailed on). */
export function livesFar(receiverState: string, arrival: { state: string } | null | undefined): boolean {
  const state = stateCode(receiverState);
  return Boolean(state && arrival?.state && state !== arrival.state.toUpperCase());
}

/**
 * The plain line under a far receiver's address: it arrives in the city; it can be mailed; the receiver pays the
 * mailing. Said to the receiver (the contract's §9.2 words) or, when the person in Guinea fills the form, about them.
 */
export function farNote(city: string, lang: Lang, reader: Side | "" = "receiver"): string {
  if (reader === "sender") {
    return lang === "fr"
      ? `Loin de ${city} ? L’entreprise peut l’envoyer par la poste. Le destinataire paie l’envoi.`
      : `Far from ${city}? The business can mail it. The receiver pays the mailing.`;
  }
  return lang === "fr"
    ? `Si vous habitez loin de ${city}, l’entreprise peut vous l’envoyer par la poste. Vous payez l’envoi.`
    : `If you live far from ${city}, the business can mail it to you. You pay the mailing.`;
}

/** "Tell Mamadou to bring the package to Conakry office, Conakry." (the receiver started it). */
export function tellSenderText(sender: string, office: string, originCity: string, lang: Lang): string {
  const place = [text(office, 80), text(originCity, 80)].filter((part, i, all) => part && all.indexOf(part) === i).join(", ");
  return lang === "fr" ? `Dites à ${sender} d’apporter le colis à ${place}.` : `Tell ${sender} to bring the package to ${place}.`;
}

/** The office card's title on the request page. */
export function whereToBringText(lang: Lang): string {
  return lang === "fr" ? "Où apporter le colis" : "Where to bring the package";
}

/** "Bring the package to Conakry office, Conakry. They will call you." (the sender started it). */
export function bringItText(office: string, originCity: string, lang: Lang): string {
  const place = [text(office, 80), text(originCity, 80)].filter((part, i, all) => part && all.indexOf(part) === i).join(", ");
  return lang === "fr" ? `Apportez le colis à ${place}. Ils vont vous appeler.` : `Bring the package to ${place}. They will call you.`;
}

/**
 * The words the share button puts in the person's own WhatsApp: both languages, the page's first (the person in
 * Guinea may read either). Free: nothing is sent by Laawol.
 */
export function dropoffShareText(input: { office: string; address: string; originCity: string; code: string }, lang: Lang): string {
  const office = text(input.office, 80);
  const address = text(input.address, 200);
  const city = text(input.originCity, 80);
  // The city is said once: an office or address that already names it ("…, Kaloum, Conakry") does not get it again.
  const named = (part: string) => part.toLowerCase().split(/,\s*/).includes(city.toLowerCase());
  const parts = [office, address, city && !named(office) && !named(address) ? city : ""].filter((part, i, all) => part && all.indexOf(part) === i);
  const place = parts.join(", ");
  const code = text(input.code, 20);
  const en = `Bring the package to ${place}.${code ? ` Request ${code}.` : ""}`;
  const fr = `Apportez le colis à ${place}.${code ? ` Demande ${code}.` : ""}`;
  return lang === "fr" ? `${fr}\n${en}` : `${en}\n${fr}`;
}

/** A wa.me link: to that number when it is known, else WhatsApp asks who to send it to. */
export function whatsAppShareLink(phone: string, message: string): string {
  const digits = e164(phone).replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Who pays, on the customer page: "Pays: the person in Guinea" / "Paie : la personne en Guinée". */
export function customerPayerText(payer: Side, originId: string, lang: Lang): string {
  const fr = lang === "fr";
  if (payer === "receiver") return fr ? "Paie : la personne aux USA" : "Pays: the person in the USA";
  const origin = routeText(originId, lang).split(" → ")[0];
  return fr ? `Paie : la personne en ${origin}` : `Pays: the person in ${origin}`;
}

// ---------------------------------------------------------------------------
// A stored request (console) and the customer view (/e/).
// ---------------------------------------------------------------------------

export type HandoverMode = "undecided" | "pickup" | "mail";
export type ToUsHandover = { mode: HandoverMode; mailCents: number | null; note: string; byName: string; atMs: number };

export type ToUsRequestView = {
  originId: string;
  originName: string;
  startedBy: Side;
  payer: Side;
  senderName: string;
  receiverName: string;
  receiverCity: string;
  receiverState: string;
  /** Street, apartment, city, state and ZIP in one line (staff only). */
  receiverAddress: string;
  /** What the receiver asked for on the form ("" when not asked). */
  handoverWish: "" | "pickup" | "mail";
  arrival: { city: string; state: string };
  dropoff: { label: string; address: string; phoneE164: string };
  outsideArrivalState: boolean;
  handover: ToUsHandover;
  dropoffStatus: string;
};

function wishOf(value: unknown): "" | "pickup" | "mail" {
  return value === "pickup" || value === "mail" ? value : "";
}

function sideOf(value: unknown): Side {
  return text(value, 20) === "receiver" ? "receiver" : "sender";
}

function handoverFrom(raw: unknown): ToUsHandover {
  const row = asRow(raw);
  const mode = text(row.mode, 20);
  return {
    mode: mode === "pickup" || mode === "mail" ? mode : "undecided",
    mailCents: Number.isInteger(row.mailCents) ? (row.mailCents as number) : null,
    note: text(row.note, 300),
    byName: text(row.byName, 80),
    atMs: Number(row.atMs) || 0,
  };
}

/** A packageRequests row as the console reads its route; null for any other request. */
export function toUsRequestOf(row: unknown): ToUsRequestView | null {
  const r = asRow(row);
  if (text(r.direction, 20) !== TO_US) return null;
  const toUs = asRow(r.toUs);
  const receiver = asRow(r.receiver);
  const address = asRow(receiver.address);
  const arrival = asRow(toUs.arrival);
  const dropoff = asRow(toUs.dropoff);
  const sender = asRow(r.sender);
  return {
    originId: text(r.originCountryId, 60),
    originName: text(r.originCountryName, 80),
    startedBy: sideOf(r.startedBy),
    payer: sideOf(r.payer),
    senderName: text(sender.name, 80),
    receiverName: text(receiver.name, 80),
    receiverCity: text(address.city, 80),
    receiverState: text(address.state, 2).toUpperCase(),
    receiverAddress: composeAddressLine({
      streetLine: text(address.street, 200),
      apartment: text(address.apartment, APARTMENT_MAX),
      city: text(address.city, 80),
      state: text(address.state, 2).toUpperCase(),
      postalCode: text(address.zip, 10),
    }),
    handoverWish: wishOf(toUs.handoverWish),
    arrival: { city: text(arrival.city, 80), state: text(arrival.state, 2).toUpperCase() },
    dropoff: { label: text(dropoff.label, 80), address: text(dropoff.address, 200), phoneE164: e164(dropoff.phoneE164) },
    outsideArrivalState: toUs.receiverOutsideArrivalState === true,
    handover: handoverFrom(toUs.handover),
    dropoffStatus: text(asRow(toUs.dropoffMessage).status, 30),
  };
}

export type ToUsPublicView = {
  originId: string;
  originName: string;
  startedBy: Side;
  payer: Side;
  receiverCity: string;
  receiverState: string;
  dropoff: { label: string; address: string; phoneE164: string };
  arrival: { city: string; state: string };
  handover: { mode: HandoverMode; mailCents: number | null };
  /** What the receiver asked for on the form. */
  handoverWish: "" | "pickup" | "mail";
  dropoffMessageSent: boolean;
};

/** `getPackageRequestByToken`'s to_us fields (docs/GUINEA_TO_USA.md §4.3); null for any other request. */
export function toUsPublicOf(request: unknown): ToUsPublicView | null {
  const r = asRow(request);
  if (text(r.direction, 20) !== TO_US) return null;
  const toUs = asRow(r.toUs);
  const origin = asRow(r.origin);
  const dropoff = asRow(toUs.dropoff);
  const arrival = asRow(toUs.arrival);
  const handover = handoverFrom(toUs.handover);
  return {
    originId: text(origin.id, 60),
    originName: text(origin.name, 80),
    startedBy: sideOf(r.startedBy),
    payer: sideOf(r.payer),
    receiverCity: text(r.receiverCity, 80),
    receiverState: text(r.receiverState, 2).toUpperCase(),
    dropoff: { label: text(dropoff.label, 80), address: text(dropoff.address, 200), phoneE164: e164(dropoff.phoneE164) },
    arrival: { city: text(arrival.city, 80), state: text(arrival.state, 2).toUpperCase() },
    handover: { mode: handover.mode, mailCents: handover.mailCents },
    handoverWish: wishOf(toUs.handoverWish),
    dropoffMessageSent: toUs.dropoffMessageSent === true,
  };
}

/** The hand-over once the business decided: "Pick up in New York" / "Mailed to Phoenix, AZ"; "" while undecided. */
export function handoverLine(view: Pick<ToUsPublicView, "handover" | "arrival" | "receiverCity" | "receiverState">, lang: Lang): string {
  const fr = lang === "fr";
  if (view.handover.mode === "pickup") return fr ? `Retrait à ${view.arrival.city}` : `Pick up in ${view.arrival.city}`;
  if (view.handover.mode === "mail") {
    const place = placeText(view.receiverCity, view.receiverState);
    return fr ? `Envoyé à ${place}` : `Mailed to ${place}`;
  }
  return "";
}

/** Console: "Started by: sender" / "Demandé par : l'expéditeur". */
export function startedByText(side: Side, lang: Lang): string {
  if (lang === "fr") return side === "receiver" ? "Demandé par : le destinataire" : "Demandé par : l’expéditeur";
  return side === "receiver" ? "Started by: receiver" : "Started by: sender";
}

/** Console: "Pays: sender" / "Paie : l'expéditeur". */
export function paysText(side: Side, lang: Lang): string {
  if (lang === "fr") return side === "receiver" ? "Paie : le destinataire" : "Paie : l’expéditeur";
  return side === "receiver" ? "Pays: receiver" : "Pays: sender";
}

/** Console: "Lives in Phoenix, AZ" / "Habite à Phoenix, AZ". */
export function livesInText(city: string, state: string, lang: Lang): string {
  const place = placeText(city, state);
  return lang === "fr" ? `Habite à ${place}` : `Lives in ${place}`;
}

/** Console: "Lives far from New York" / "Habite loin de New York". */
export function livesFarText(arrivalCity: string, lang: Lang): string {
  return lang === "fr" ? `Habite loin de ${arrivalCity}` : `Lives far from ${arrivalCity}`;
}

/** Console: "Pick up in New York" / "Retrait à New York" (the hand-over choice). */
export function pickupInText(arrivalCity: string, lang: Lang): string {
  return lang === "fr" ? `Retrait à ${arrivalCity}` : `Pick up in ${arrivalCity}`;
}

/** Console: "Tell Mamadou where to bring it" / "Dites à Mamadou où l'apporter". */
export function tellWhereText(sender: string, lang: Lang): string {
  return lang === "fr" ? `Dites à ${sender} où l’apporter` : `Tell ${sender} where to bring it`;
}

/** Console: the saved hand-over in one line ("Mail it on · $25.00"), "" while undecided. */
export function handoverSavedText(handover: Pick<ToUsHandover, "mode" | "mailCents">, arrivalCity: string, lang: Lang): string {
  if (handover.mode === "pickup") return pickupInText(arrivalCity, lang);
  if (handover.mode === "mail") {
    const words = lang === "fr" ? "Envoyer par la poste" : "Mail it on";
    return handover.mailCents !== null ? `${words} · ${moneyText(handover.mailCents, lang)}` : words;
  }
  return "";
}

export type HandoverDraft = { mode: HandoverMode; mailPrice: string };

/**
 * The editor's starting point: the business's saved choice, or, while undecided, what the receiver asked for on
 * the form (owner 2026-12-19: staff start from it and may change it).
 */
export function handoverDraftOf(handover: Pick<ToUsHandover, "mode" | "mailCents">, lang: Lang, wish: "" | "pickup" | "mail" = ""): HandoverDraft {
  if (handover.mode === "undecided" && wish) return { mode: wish, mailPrice: "" };
  return { mode: handover.mode, mailPrice: handover.mode === "mail" && handover.mailCents !== null ? centsToInput(handover.mailCents, lang) : "" };
}

/** The `to_us_handover` payload, or the refusal code: the mailing price is optional, and only with "Mail it on". */
export function handoverPayload(businessId: string, requestId: string, draft: HandoverDraft): { payload: Row | null; error: string } {
  if (draft.mode !== "pickup" && draft.mode !== "mail" && draft.mode !== "undecided") return { payload: null, error: "handover_invalid" };
  const base = { action: "to_us_handover", businessId, requestId, mode: draft.mode };
  if (draft.mode !== "mail" || !draft.mailPrice.trim()) return { payload: base, error: "" };
  const cents = readDollars(draft.mailPrice);
  if (cents === null || cents < 0 || cents > 1_000_000) return { payload: null, error: "mail_price_invalid" };
  return { payload: { ...base, mailCents: cents }, error: "" };
}

// ---------------------------------------------------------------------------
// The business's route settings (docs/GUINEA_TO_USA.md §4.4).
// ---------------------------------------------------------------------------

export type RouteSettingsDraft = {
  on: boolean;
  label: string;
  address: string;
  phone: string;
  arrivalCity: string;
  arrivalState: string;
};

export type StoredToUsRoute = RouteSettingsDraft & { air: unknown; weightUnit: "lb" | "kg"; hours: WeekHours | null; updatedByLaawol: boolean; updatedByName: string; updatedAtMs: number };

/** `businesses/{id}.toUsRoutes[originId]` as the settings card holds it (empty when there is none). */
export function storedToUsRoute(business: unknown, originId = "guinea"): StoredToUsRoute {
  const route = asRow(asRow(asRow(business).toUsRoutes)[originId]);
  const dropoff = asRow(route.dropoff);
  const arrival = asRow(route.arrival);
  const hours = dropoff.hours ? weekFrom(dropoff.hours) : null;
  return {
    on: route.on === true,
    label: text(dropoff.label, 80),
    address: text(dropoff.address, 200),
    phone: text(dropoff.phoneE164, 40),
    arrivalCity: text(arrival.city, 80),
    arrivalState: text(arrival.state, 2).toUpperCase(),
    air: route.air ?? null,
    weightUnit: route.weightUnit === "kg" || asRow(route.air).unit === "kg" ? "kg" : "lb",
    hours: hours && weekHasHours(hours) ? hours : null,
    updatedByLaawol: route.updatedByLaawol === true,
    updatedByName: text(route.updatedByName, 80),
    updatedAtMs: Number(route.updatedAtMs) || 0,
  };
}

/** What is missing before the route can be switched on (the server's codes, checked first here). */
export function routeSettingsProblems(draft: RouteSettingsDraft): string[] {
  const errors: string[] = [];
  if (draft.phone.trim() && !e164(draft.phone)) errors.push("dropoff_phone_invalid");
  if (draft.arrivalState && !stateCode(draft.arrivalState)) errors.push("arrival_state_invalid");
  if (!draft.on) return errors;
  if (!draft.address.trim()) errors.push("dropoff_address_required");
  if (!draft.arrivalCity.trim()) errors.push("arrival_city_required");
  if (!stateCode(draft.arrivalState) && !errors.includes("arrival_state_invalid")) errors.push("arrival_state_invalid");
  return errors;
}

/** The `to_us_route` save payload. `air` is the shared price editor's route payload (routePayload "air"). */
export function routeSettingsPayload(
  businessId: string,
  originId: string,
  draft: RouteSettingsDraft,
  air: Row | null,
  weightUnit: "lb" | "kg",
  hours: WeekHours | null,
) {
  return {
    action: "to_us_route",
    businessId,
    originCountryId: originId,
    on: draft.on,
    dropoff: { label: draft.label.trim(), address: draft.address.trim(), phoneE164: e164(draft.phone), ...(hours ? { hours } : {}) },
    arrival: { city: draft.arrivalCity.trim(), state: stateCode(draft.arrivalState) },
    weightUnit,
    air: air ?? { items: [], perLbCents: {} },
  };
}

/** English refusals for the route (french-dom.ts carries the French); the customer form's live in REQUEST_ERROR_MESSAGES. */
export const TO_US_SETTINGS_MESSAGES: Record<string, string> = {
  dropoff_address_required: "Enter your office address in Conakry.",
  dropoff_phone_invalid: "Enter the office phone with its country code.",
  arrival_city_required: "Enter the US city where packages arrive.",
  arrival_state_invalid: "Choose the US state where packages arrive.",
  handover_invalid: "Choose pickup or mail it on.",
  mail_price_invalid: "Enter a mailing price between $0 and $10,000.",
  not_to_us: "This request is not a Guinea to USA request.",
};

// ---------------------------------------------------------------------------
// The first screen's words, and the draft kept across a language switch.
// ---------------------------------------------------------------------------

/** "From Guinea to the USA" / "De la Guinée vers les USA". */
export function fromOriginText(origin: Pick<ToUsOrigin, "id" | "name" | "nameFr"> | null | undefined, lang: Lang): string {
  const id = text(origin?.id, 60).toLowerCase();
  if (lang === "fr") {
    if (id === "guinea") return "De la Guinée vers les USA";
    return `De ${originName(origin, "fr") || "l’Afrique"} vers les USA`;
  }
  return `From ${originName(origin, "en") || "Africa"} to the USA`;
}

/** "Drop off in Conakry" / "Dépôt à Conakry" (on each business card). */
export function dropOffInText(city: string, lang: Lang): string {
  return lang === "fr" ? `Dépôt à ${city}` : `Drop off in ${city}`;
}

/** "I am in Guinea. I send." / "Je suis en Guinée. J'envoie." */
export function iAmInOriginText(originId: string, lang: Lang): string {
  const origin = routeText(originId, lang).split(" → ")[0];
  return lang === "fr" ? `Je suis en ${origin}. J’envoie.` : `I am in ${origin}. I send.`;
}

/** "Sender in Guinea" / "Expéditeur en Guinée" (the step's title). */
export function senderInText(originId: string, lang: Lang): string {
  const origin = routeText(originId, lang).split(" → ")[0];
  return lang === "fr" ? `Expéditeur en ${origin}` : `Sender in ${origin}`;
}

/** "Name of the person in Guinea" / "Nom de la personne en Guinée". */
export function senderNameLabel(originId: string, lang: Lang): string {
  const origin = routeText(originId, lang).split(" → ")[0];
  return lang === "fr" ? `Nom de la personne en ${origin}` : `Name of the person in ${origin}`;
}

const KEEP_KEY = "laawol.pkrToUs.v1";
const KEEP_MAX_MS = 30 * 60 * 1000;

type KeepStorage = Pick<globalThis.Storage, "getItem" | "setItem"> & { removeItem?: (key: string) => void };

/** Keeps the form while the language button reloads the page (photos are not kept: they live on the device only). */
export function keepToUsDraft(storage: KeepStorage | null | undefined, draft: ToUsDraft, step: ToUsStep, nowMs: number): boolean {
  if (!storage) return false;
  try {
    const lines = draft.lines.map((line) => (line.type === "other" ? { ...line, photos: [] } : line));
    storage.setItem(KEEP_KEY, JSON.stringify({ atMs: nowMs, step, draft: { ...draft, lines, photos: [] } }));
    return true;
  } catch {
    return false;
  }
}

/** The kept form, once (it is removed as it is read); null when there is none, it is old, or unreadable. */
export function takeToUsDraft(storage: KeepStorage | null | undefined, nowMs: number): { draft: ToUsDraft; step: ToUsStep } | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEEP_KEY);
    if (!raw) return null;
    if (storage.removeItem) storage.removeItem(KEEP_KEY);
    else storage.setItem(KEEP_KEY, "");
    const parsed = asRow(JSON.parse(raw));
    const atMs = Number(parsed.atMs);
    if (!Number.isFinite(atMs) || nowMs - atMs > KEEP_MAX_MS || atMs > nowMs + 60_000) return null;
    const step = text(parsed.step, 20) as ToUsStep;
    if (!TO_US_STEPS.includes(step)) return null;
    const kept = asRow(parsed.draft);
    const base = emptyToUsDraft(text(kept.originId, 60));
    const side = (value: unknown): Side | "" => (value === "sender" || value === "receiver" ? value : "");
    const draft: ToUsDraft = {
      ...base,
      startedBy: side(kept.startedBy),
      payer: side(kept.payer),
      businessId: text(kept.businessId, 128),
      lines: Array.isArray(kept.lines) ? (kept.lines as BasketLine[]) : [],
      senderName: text(kept.senderName, 80),
      senderPhone: text(kept.senderPhone, 40),
      receiverName: text(kept.receiverName, 80),
      receiverPhone: text(kept.receiverPhone, 40),
      receiverState: text(kept.receiverState, 2),
      receiverCity: text(kept.receiverCity, 80),
      receiverStreet: text(kept.receiverStreet, 200),
      receiverApartment: text(kept.receiverApartment, APARTMENT_MAX),
      receiverZip: text(kept.receiverZip, 10),
      handoverWish: kept.handoverWish === "pickup" || kept.handoverWish === "mail" ? kept.handoverWish : "",
      contents: contentsFrom(kept.contents),
      photos: [],
      // "When do you need it?" survives the language button (12/22/2026: it fell back to "No rush").
      neededBy: readNeededBy(kept.neededBy),
    };
    return { draft, step };
  } catch {
    return null;
  }
}

function contentsFrom(raw: unknown): ToUsContents {
  const row = asRow(raw);
  const out = emptyContents();
  const counts = asRow(row.counts);
  for (const id of CONTENT_ROWS) {
    const n = Number(counts[id]);
    if (Number.isInteger(n) && n > 0) out.counts[id] = Math.min(n, INSIDE_LIMIT.quantity);
  }
  const paid = asRow(row.paid);
  const currency = asRow(row.currency);
  const model = asRow(row.model);
  const condition = asRow(row.condition);
  for (const id of INSIDE_ELECTRONICS) {
    if (paid[id]) out.paid[id] = text(paid[id], 20);
    if (currency[id] === "GNF" || currency[id] === "USD") out.currency[id] = currency[id] as PaidCurrency;
    if (isCondition(condition[id])) out.condition[id] = condition[id];
    if (model[id]) out.model[id] = text(model[id], INSIDE_LIMIT.model);
  }
  out.otherText = text(row.otherText, INSIDE_LIMIT.otherText);
  out.weightKg = text(row.weightKg, 10);
  if (row.weightUnknown === true) out.weightUnknown = true;
  return out;
}

/** Forgets a kept form (after Send). */
export function forgetToUsDraft(storage: KeepStorage | null | undefined) {
  try {
    if (storage?.removeItem) storage.removeItem(KEEP_KEY);
    else storage?.setItem(KEEP_KEY, "");
  } catch {
    // Blocked storage: nothing was kept.
  }
}

// ---------------------------------------------------------------------------
// The redesign's words (owner 2026-12-19), in the page's language.
// ---------------------------------------------------------------------------

/** "It arrives in New York." / "Le colis arrive à New York." */
export function arrivesSentence(city: string, lang: Lang): string {
  return lang === "fr" ? `Le colis arrive à ${city}.` : `It arrives in ${city}.`;
}

/** The two answers far from the arrival city, said to whoever fills the form. */
export function wishCardText(wish: "pickup" | "mail", city: string, reader: Side | "", lang: Lang): { title: string; line: string } {
  const fr = lang === "fr";
  const me = reader !== "sender";
  if (wish === "pickup") {
    return me
      ? { title: fr ? `Je le récupère à ${city}` : `I pick it up in ${city}`, line: fr ? "Au bureau de l’entreprise" : "At the business’s office" }
      : { title: fr ? `Récupéré à ${city}` : `Picked up in ${city}`, line: fr ? "Au bureau de l’entreprise" : "At the business’s office" };
  }
  return me
    ? { title: fr ? "Envoyez-le-moi par la poste" : "Mail it to me", line: fr ? "Vous payez l’envoi" : "You pay the mailing" }
    : { title: fr ? "Envoyé chez lui par la poste" : "Mailed to their home", line: fr ? "Le destinataire paie l’envoi" : "The receiver pays the mailing" };
}

/** "You live far from New York." (the receiver) / "They live far from New York." (the person in Guinea). */
export function farQuestionText(city: string, reader: Side | "", lang: Lang): string {
  const fr = lang === "fr";
  if (reader === "sender") return fr ? `Le destinataire habite loin de ${city}. Comment le reçoit-il ?` : `They live far from ${city}. How do they get it?`;
  return fr ? `Vous habitez loin de ${city}. Comment le recevez-vous ?` : `You live far from ${city}. How do you get it?`;
}

/** "The receiver pays the mailing." / "Le destinataire paie l'envoi." (who pays, when it is mailed on). */
export function mailingPayerText(lang: Lang): string {
  return lang === "fr" ? "Le destinataire paie l’envoi." : "The receiver pays the mailing.";
}

/** The receiver's wish in one line: "Picked up in New York" / "Mailed to Phoenix, AZ". */
export function wishLine(wish: "" | "pickup" | "mail", arrivalCity: string, receiverCity: string, receiverState: string, lang: Lang): string {
  const fr = lang === "fr";
  if (wish === "pickup") return fr ? `Retrait à ${arrivalCity}` : `Pick up in ${arrivalCity}`;
  if (wish === "mail") {
    const place = placeText(receiverCity, receiverState);
    return fr ? `Envoyé par la poste à ${place}` : `Mailed to ${place}`;
  }
  return "";
}

/** A map search for the office (low-literacy users cannot copy an address). */
export function mapsLink(address: string, city = ""): string {
  const where = [text(address, 200), text(city, 80)].filter((part, i, all) => part && !(i > 0 && all[0].toLowerCase().includes(part.toLowerCase()))).join(", ");
  return where ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}` : "";
}

/** A tel: link for a known E.164 number ("" otherwise). */
export function telLink(phone: string): string {
  const number = e164(phone);
  return number ? `tel:${number}` : "";
}

/** The tracking stage of the package once received ("" before; see guest-tracking.ts stages). */
export type ToUsStage = "" | "waiting_container" | "booked" | "in_transit" | "arrived" | "delivered";

export type TimelineStep = { id: "sent" | "office" | "plane" | "arrived" | "final"; label: string; sub: string; done: boolean; current: boolean };

/**
 * The /e/ timeline: Request sent -> Brought to the office in Conakry -> On the plane -> Arrived in New York ->
 * Picked up in New York, or "Mailed to you" + the city when the business mails it on (or, still undecided, when the
 * receiver asked for it).
 */
export function toUsTimeline(
  view: Pick<ToUsPublicView, "arrival" | "handover" | "handoverWish" | "receiverCity" | "receiverState" | "startedBy">,
  state: { received: boolean; stage: ToUsStage; originCity: string },
  lang: Lang,
): TimelineStep[] {
  const fr = lang === "fr";
  const city = view.arrival.city || "New York";
  const mail = view.handover.mode === "mail" || (view.handover.mode === "undecided" && view.handoverWish === "mail");
  const stage = state.stage;
  const received = state.received || stage !== "";
  const flying = stage === "in_transit" || stage === "arrived" || stage === "delivered";
  const landed = stage === "arrived" || stage === "delivered";
  const done = stage === "delivered";
  const origin = state.originCity || "Conakry";
  const steps: Omit<TimelineStep, "current">[] = [
    { id: "sent", label: fr ? "Demande envoyée" : "Request sent", sub: "", done: true },
    { id: "office", label: fr ? `Déposé au bureau à ${origin}` : `Brought to the office in ${origin}`, sub: "", done: received },
    { id: "plane", label: fr ? "Dans l’avion" : "On the plane", sub: "", done: flying },
    { id: "arrived", label: fr ? `Arrivé à ${city}` : `Arrived in ${city}`, sub: "", done: landed },
    mail
      ? { id: "final", label: view.startedBy === "receiver" ? (fr ? "Envoyé chez vous par la poste" : "Mailed to you") : (fr ? "Envoyé au destinataire par la poste" : "Mailed to the receiver"), sub: placeText(view.receiverCity, view.receiverState), done }
      : { id: "final", label: fr ? `Retiré à ${city}` : `Picked up in ${city}`, sub: "", done },
  ];
  const lastDone = steps.reduce((at, step, index) => (step.done ? index : at), 0);
  return steps.map((step, index) => ({ ...step, current: index === lastDone }));
}

/** The tracking stage a guest lookup answered, kept only when it is one of the line's ("" otherwise). */
export function stageOf(value: unknown): ToUsStage {
  const stage = text(value, 30);
  return stage === "waiting_container" || stage === "booked" || stage === "in_transit" || stage === "arrived" || stage === "delivered" ? stage : "";
}
