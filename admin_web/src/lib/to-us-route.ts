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

import { piecesFor, type BasketLine } from "./package-compare.ts";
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
  businessPhone: string;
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
};

export type ToUsAnswer = {
  business: { businessId: string; name: string; slug: string; acceptRequests: boolean } | null;
  origins: ToUsOrigin[];
  options: ToUsOption[];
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
    businessName: text(row.businessName, 120) || businessId,
    businessPhone: text(row.businessPhone, 40),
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
  };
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
  return { business, origins, options };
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

export type Side = "sender" | "receiver";
export type ToUsStep = "who" | "guinea" | "usa" | "pays" | "items" | "business" | "review";

/** One fixed path: "Step N of 7" never changes; a screen skipped (one business) keeps its number. */
export const TO_US_STEPS: readonly ToUsStep[] = ["who", "guinea", "usa", "pays", "items", "business", "review"];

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
  receiverZip: string;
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
    receiverZip: "",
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

export function usaProblems(draft: Pick<ToUsDraft, "receiverName" | "receiverPhone" | "receiverState" | "receiverCity" | "receiverStreet" | "receiverZip">): string[] {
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
  if (draft.receiverName.trim().length > REQUEST_LIMITS.name || draft.receiverCity.trim().length > 80 || draft.receiverStreet.trim().length > 200) add("text_too_long");
  return errors;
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
  payer_invalid: "pays",
  to_us_route_unavailable: "business",
  business_unavailable: "business",
  pieces_required: "items",
  too_many_pieces: "items",
  inside_invalid: "items",
  inside_empty: "items",
  inside_quantity_invalid: "items",
  inside_paid_required: "items",
  inside_paid_invalid: "items",
  inside_other_required: "items",
  weight_invalid: "items",
  weight_kg_invalid: "items",
  unit_invalid: "items",
  quantity_invalid: "items",
  category_invalid: "items",
  too_many_photos: "items",
  photo_invalid: "items",
};

/** The `submitPackageRequest` payload (docs/GUINEA_TO_USA.md §4.2): no handoff, place, day or mode (the server sets them). */
export function toUsPayload(
  draft: ToUsDraft,
  option: ToUsOption,
  extra: { lang: Lang; idempotencyKey: string; viaBusiness: boolean; photoLater?: boolean },
) {
  const zip = draft.receiverZip.trim();
  const street = draft.receiverStreet.trim();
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
      address: { city: draft.receiverCity.trim(), state: stateCode(draft.receiverState), ...(street ? { street } : {}), ...(zip ? { zip } : {}) },
    },
    pieces: piecesFor(draft.lines, asRequestOption(option), "air"),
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
  receiverCity: string;
  receiverState: string;
  arrival: { city: string; state: string };
  dropoff: { label: string; address: string; phoneE164: string };
  outsideArrivalState: boolean;
  handover: ToUsHandover;
  dropoffStatus: string;
};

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
  return {
    originId: text(r.originCountryId, 60),
    originName: text(r.originCountryName, 80),
    startedBy: sideOf(r.startedBy),
    payer: sideOf(r.payer),
    receiverCity: text(address.city, 80),
    receiverState: text(address.state, 2).toUpperCase(),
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

export function handoverDraftOf(handover: Pick<ToUsHandover, "mode" | "mailCents">, lang: Lang): HandoverDraft {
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
export function routeSettingsProblems(draft: RouteSettingsDraft, airPriced: boolean): string[] {
  const errors: string[] = [];
  if (draft.phone.trim() && !e164(draft.phone)) errors.push("dropoff_phone_invalid");
  if (draft.arrivalState && !stateCode(draft.arrivalState)) errors.push("arrival_state_invalid");
  if (!draft.on) return errors;
  if (!draft.address.trim()) errors.push("dropoff_address_required");
  if (!draft.arrivalCity.trim()) errors.push("arrival_city_required");
  if (!stateCode(draft.arrivalState) && !errors.includes("arrival_state_invalid")) errors.push("arrival_state_invalid");
  if (!airPriced) errors.push("air_prices_required");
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
  air_prices_required: "Add at least one air price for this route.",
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
    storage.setItem(KEEP_KEY, JSON.stringify({ atMs: nowMs, step, draft: { ...draft, lines } }));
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
      receiverZip: text(kept.receiverZip, 10),
    };
    return { draft, step };
  } catch {
    return null;
  }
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
