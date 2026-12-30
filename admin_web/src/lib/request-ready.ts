/**
 * "Can a company price this?" - the check before every Send, photos too
 * (docs/AI_REQUEST_CHECK.md §10, owner 2026-12-30). Only when
 * listPackageRequestOptions answers `aiReady: true`; otherwise the form keeps
 * the check of §1-§9 (lib/request-check.ts) exactly as it is.
 *
 * This file is the website's own copy of the three rule questions (§10.4: they
 * still work when the call fails), the reading of the server's answer (never
 * trusted as sent), the rounds (nobody is trapped: 3 at most), the photo sizes
 * the browser shrinks to, and what a tapped answer does.
 *
 * Pure: no Firebase, no React, no canvas.
 */

import { CALLING_CODE_BY_COUNTRY, callingCodeOptionForPhone } from "./calling-code-catalog.ts";
import { phoneCountryForDestination } from "./container-manifest.ts";
import { COUNTRY_CATALOG } from "./country-catalog.ts";
import { newBoxLine } from "./package-box.ts";
import { addCarLine } from "./package-cars.ts";
import { barrelQuantity, hasPhotos, newLineKey, setBarrelQuantity, type BasketLine, type SendDraft, type ShipMode } from "./package-compare.ts";
import { INSIDE_ELECTRONICS, type InsideId } from "./package-inside.ts";
import {
  AIR_TARGETS,
  BANNED,
  PRICED_KINDS,
  SEA_TARGETS,
  FIELDS,
  SET_KINDS,
  applyCheckAction,
  focusFields,
  setKindTargets,
  type CheckField,
  type CheckFocus,
  type CheckInput,
  type CheckItem,
} from "./request-check.ts";

export const MAX_QUESTIONS_READY = 3;
/** The longest a tap on Send waits for the check (from the tap), with "Checking your request...". */
export const READY_WAIT_MS = 12_000;
/** Round 1 is the first check of a form; after round 3 the form sends without checking. */
export const MAX_ROUNDS = 3;
/** A device bought for less than this is asked about (rule 2). */
export const PAID_TOO_LOW_CENTS = 2000;

/** The photos the check sends (§10.2): shrunk in the browser first. */
export const PHOTO_MAX_SIDE = 768;
export const PHOTO_QUALITY = 0.7;
export const PHOTO_MAX_BYTES = 250_000;
export const MAX_CHECK_PHOTOS = 4;

export const READY_FIELDS = [...FIELDS, "photo", "contents", "size", "receiverPhone"] as const;
export type ReadyField = (typeof READY_FIELDS)[number];

export type ReadyAction =
  | { type: "set_kind"; kind: string }
  | { type: "focus_field"; field: ReadyField }
  | { type: "set_country"; country: string }
  | { type: "keep" };
export type ReadyChoice = { label: string; action: ReadyAction };
export type ReadyQuestion = {
  id: string;
  itemId: string | null;
  text: string;
  choices: ReadyChoice[];
  blocking: boolean;
  /** Index into the photos the check was sent: that photo shows small next to the question. */
  photoIndex?: number;
  /** One of this device's own rule questions (§10.4). */
  rule?: "receiver" | "paid" | "nothing";
  /** Rule 2: the device whose price opens. */
  insideId?: string;
  /** Rule 1: the calling code and country it was asked for (a "No" is not asked again for them). */
  receiverKey?: string;
};

export type ReadyPhoto = { itemId: string | null; data: string };
export type ReadyReceiver = { dial: string; digits: number };
/** `countries`: the destination ids the form offers (a `set_country` answers one of them). */
export type ReadyInput = CheckInput & { round: number; photos: ReadyPhoto[]; receiver?: ReadyReceiver; countries?: string[] };
/** A destination the form offers, with its calling code (no "+"). */
export type Destination = { id: string; name: string; dial: string; code: string };
export type ReadyContext = { destinations: readonly Destination[]; countryId: string };

/** The check of §10 applies only with the server's `aiReady: true`; anything else keeps today's form. */
export function readyApplies(answer: unknown): boolean {
  return Boolean(answer && typeof answer === "object" && (answer as { aiReady?: unknown }).aiReady === true);
}

// ---------------------------------------------------------------------------
// Photos: the size the browser shrinks to, which ones go, how big they are.
// ---------------------------------------------------------------------------

/** The longest side at most `max` px, the shape kept, never made bigger; null for a broken image. */
export function shrunkSize(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } | null {
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return null;
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The decoded size of a base64 string, in bytes. */
export function base64Bytes(data: string): number {
  const clean = data.replace(/\s+/g, "");
  if (!clean) return 0;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

/** A shrunk photo still over 250 KB is not sent (the server would drop it). */
export function photoFits(data: string): boolean {
  const bytes = base64Bytes(data);
  return bytes > 0 && bytes <= PHOTO_MAX_BYTES;
}

/** Which photos go with the check: at most 4, one from each line first (in line order), then the next ones. */
export function photoPicks(lines: readonly BasketLine[], max = MAX_CHECK_PHOTOS): { itemId: string; key: string }[] {
  const perLine = lines.filter(hasPhotos).map((line) => line.photos.filter((photo) => photo.status === "ready").map((photo) => ({ itemId: line.key, key: photo.key })));
  const out: { itemId: string; key: string }[] = [];
  for (let depth = 0; out.length < max && perLine.some((list) => list.length > depth); depth += 1) {
    for (const list of perLine) {
      if (out.length >= max) break;
      if (list[depth]) out.push(list[depth]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The receiver's number, as the check may see it: its calling code and how many digits follow. Never the number.
// ---------------------------------------------------------------------------

export function receiverFacts(phone: string, fallbackCountry = "US"): ReadyReceiver | undefined {
  const normalized = String(phone ?? "").trim().replace(/[\s().-]/g, "");
  if (!normalized.startsWith("+")) return undefined;
  const digits = normalized.slice(1).replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return undefined;
  const option = callingCodeOptionForPhone(normalized, fallbackCountry);
  if (!option || !digits.startsWith(option.callingCode)) return undefined;
  const national = digits.length - option.callingCode.length;
  return national >= 4 ? { dial: option.callingCode, digits: national } : undefined;
}

/** A destination's ISO code from its id ("guinea", "gn") or, failing that, its name (in either language). */
export function destinationCode(id: string, name: string): string {
  const clean = String(id ?? "").trim();
  const byId = COUNTRY_CATALOG.find((entry) => entry.id === clean.toLowerCase());
  if (byId) return byId.code;
  if (/^[a-z]{2}$/i.test(clean) && CALLING_CODE_BY_COUNTRY[clean.toUpperCase()]) return clean.toUpperCase();
  return phoneCountryForDestination({ destinationCountryId: clean, destinationCountryName: name }, "");
}

/** The destinations the form offers, each with its calling code (one it has none for is left out). */
export function destinationDials(served: readonly { id: string; name: string }[]): Destination[] {
  const out: Destination[] = [];
  for (const country of served) {
    const code = destinationCode(country.id, country.name);
    const dial = code ? CALLING_CODE_BY_COUNTRY[code] : undefined;
    if (dial) out.push({ id: country.id, name: country.name, dial, code });
  }
  return out;
}

function sameId(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// The three rule questions (§10.4): no AI, every round, always blocking.
// ---------------------------------------------------------------------------

// The server's own words (functions/request_ai_check.js), so both answer the same.
const RULE_WORDS = {
  en: { changePrice: "Change the price", writePrice: "Write the price", addIt: "Add it", package: "What is in this package?", other: "What is it? Please write it.", box: "What size is this box?" },
  fr: { changePrice: "Changer le prix", writePrice: "Écrire le prix", addIt: "Ajouter", package: "Qu'y a-t-il dans ce colis ?", other: "Qu'est-ce que c'est ? Écrivez-le.", box: "Quelle est la taille de cette boîte ?" },
} as const;
const DEVICE: Record<string, { en: string; fr: string }> = {
  phone: { en: "this phone", fr: "ce téléphone" },
  laptop: { en: "this laptop", fr: "cet ordinateur" },
  tablet: { en: "this tablet", fr: "cette tablette" },
  electronics: { en: "this device", fr: "cet appareil" },
};

/** "$1", "$12.50" - what the customer typed, shown back to them (as the server writes it, in both languages). */
export function paidText(cents: number): string {
  const c = Math.max(0, Math.round(cents));
  return c % 100 === 0 ? `$${c / 100}` : `$${(c / 100).toFixed(2)}`;
}

/** French "du Sénégal" / "au Sénégal": f feminine, m masculine, p plural, c a city-like name ("à Djibouti"). */
const FRENCH_GENDER: Record<string, "f" | "m" | "p" | "c"> = {
  DZ: "f", AO: "m", BJ: "m", BW: "m", BF: "m", BI: "m", CV: "m", CM: "m", CF: "f", TD: "m", KM: "p", CG: "m", CD: "f", CI: "f", DJ: "c",
  EG: "f", GQ: "f", ER: "f", SZ: "m", ET: "f", GA: "m", GM: "f", GH: "m", GN: "f", GW: "f", KE: "m", LS: "m", LR: "m", LY: "f", MG: "c",
  MW: "m", ML: "m", MR: "f", MU: "c", MA: "m", MZ: "m", NA: "f", NE: "m", NG: "m", RW: "m", ST: "c", SN: "m", SC: "p", SL: "f", SO: "f",
  ZA: "f", SS: "m", SD: "m", TZ: "f", TG: "m", TN: "f", UG: "m", ZM: "f", ZW: "m",
};

export function frenchPlace(code: string, name: string): { from: string; to: string } {
  const gender = FRENCH_GENDER[code] ?? "c";
  const vowel = /^[aeiouyéèêâîôûœh]/i.test(name);
  if (gender === "p") return { from: `des ${name}`, to: `aux ${name}` };
  if (gender === "c") return { from: vowel ? `d'${name}` : `de ${name}`, to: `à ${name}` };
  if (vowel) return { from: `d'${name}`, to: `en ${name}` };
  return gender === "m" ? { from: `du ${name}`, to: `au ${name}` } : { from: `de ${name}`, to: `en ${name}` };
}

function letterCount(text: string): number {
  return (String(text ?? "").match(/\p{L}/gu) ?? []).length;
}

/** Rule 1: the receiver's calling code is another destination the form offers. */
function receiverQuestion(input: CheckInput & { receiver?: ReadyReceiver }, context: ReadyContext): ReadyQuestion | null {
  const receiver = input.receiver;
  if (!receiver || input.direction === "to_usa" || receiver.digits < 6) return null;
  const current = context.destinations.find((d) => sameId(d.id, context.countryId));
  if (!current || current.dial === receiver.dial) return null;
  const other = context.destinations.find((d) => d.dial === receiver.dial && !sameId(d.id, current.id));
  if (!other) return null;
  const fr = input.lang === "fr";
  const place = frenchPlace(other.code, other.name);
  return {
    id: "rule-receiver",
    itemId: null,
    rule: "receiver",
    receiverKey: `${receiver.dial}|${current.id.toLowerCase()}`,
    blocking: true,
    text: fr ? `Le numéro du destinataire est ${place.from}. Le colis va ${place.to} ?` : `The receiver's number is from ${other.name}. Is it going to ${other.name}?`,
    choices: [
      { label: `${fr ? "Oui" : "Yes"}, ${other.name}`, action: { type: "set_country", country: other.id } },
      { label: `${fr ? "Non" : "No"}, ${current.name}`, action: { type: "focus_field", field: "receiverPhone" } },
    ],
  };
}

/** Rule 2: a phone / laptop / tablet / electronics bought for less than $20 (or with no price). */
function paidQuestion(item: CheckItem, lang: "en" | "fr"): ReadyQuestion | null {
  if (item.kind !== "package" || !item.inside) return null;
  const low = item.inside.electronics.find((row) => row.paidCents < PAID_TOO_LOW_CENTS);
  if (!low) return null;
  const words = RULE_WORDS[lang];
  const device = (DEVICE[low.id] ?? DEVICE.electronics)[lang];
  const typed = low.paidCents > 0;
  const text = typed
    ? lang === "fr" ? `Avez-vous vraiment payé ${paidText(low.paidCents)} pour ${device} ?` : `Did you really pay ${paidText(low.paidCents)} for ${device}?`
    : lang === "fr" ? `Quel prix avez-vous payé pour ${device} ?` : `What price did you pay for ${device}?`;
  return {
    id: `rule-paid-${item.id}`,
    itemId: item.id,
    rule: "paid",
    insideId: low.id,
    blocking: true,
    text,
    choices: [{ label: typed ? words.changePrice : words.writePrice, action: { type: "focus_field", field: "paid" } }],
  };
}

/** Rule 3: nothing a company can price - an air package with no picture and no words, an "other" under 3 letters, a box with no size. */
function nothingQuestion(item: CheckItem, lang: "en" | "fr"): ReadyQuestion | null {
  const words = RULE_WORDS[lang];
  let text = "";
  let field: ReadyField = "contents";
  if (item.kind === "package") {
    const goods = (item.inside?.picks ?? []).filter((id) => id !== "other");
    if (goods.length === 0 && letterCount(`${item.inside?.otherText ?? ""}${item.description}`) === 0) text = words.package;
  } else if (item.kind === "other") {
    if (letterCount(item.description) < 3) text = words.other;
  } else if (item.kind === "box") {
    if (!item.box || (!item.box.size && !item.box.dimsIn)) {
      text = words.box;
      field = "size";
    }
  }
  if (!text) return null;
  return { id: `rule-${field}-${item.id}`, itemId: item.id, rule: "nothing", blocking: true, text, choices: [{ label: words.addIt, action: { type: "focus_field", field } }] };
}

/** This device's own copy of the rule questions (§10.4), at most 3: the receiver's country first, then each line. */
export function readyRuleQuestions(input: CheckInput & { receiver?: ReadyReceiver }, context: ReadyContext, options: { receiverAnswered?: string } = {}): ReadyQuestion[] {
  const out: ReadyQuestion[] = [];
  const receiver = receiverQuestion(input, context);
  // "No, Guinea" was answered for this number and country: the customer knows best, it is not asked again.
  if (receiver && receiver.receiverKey !== options.receiverAnswered) out.push(receiver);
  for (const item of input.items) {
    if (out.length >= MAX_QUESTIONS_READY) break;
    const question = paidQuestion(item, input.lang) ?? nothingQuestion(item, input.lang);
    if (question) out.push(question);
  }
  return out.slice(0, MAX_QUESTIONS_READY);
}

// ---------------------------------------------------------------------------
// The server's answer (§10.3), checked again here: anything that does not fit is dropped, never repaired.
// ---------------------------------------------------------------------------

const LIMIT = { TEXT: 140, LABEL: 40, CHOICES: 3 } as const;

function cleanReadyAction(raw: unknown): ReadyAction | null {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!row) return null;
  if (row.type === "set_kind") return typeof row.kind === "string" && SET_KINDS.includes(row.kind) ? { type: "set_kind", kind: row.kind } : null;
  if (row.type === "focus_field") return typeof row.field === "string" && (READY_FIELDS as readonly string[]).includes(row.field) ? { type: "focus_field", field: row.field as ReadyField } : null;
  if (row.type === "set_country") return typeof row.country === "string" && row.country.trim() ? { type: "set_country", country: row.country.trim() } : null;
  if (row.type === "keep") return { type: "keep" };
  return null;
}

/** Actions that need no item: Sea or Air, the receiver's number, another country. */
function itemless(action: ReadyAction): boolean {
  return action.type === "set_country" || (action.type === "focus_field" && (action.field === "mode" || action.field === "receiverPhone"));
}

function readyActionFits(input: ReadyInput, item: CheckItem | null, action: ReadyAction, context: ReadyContext): ReadyAction | null {
  switch (action.type) {
    case "keep":
      return action;
    case "set_kind":
      return item && setKindTargets(input, item).includes(action.kind) ? action : null;
    case "set_country": {
      const to = context.destinations.find((d) => sameId(d.id, action.country));
      return to && !sameId(to.id, context.countryId) ? { type: "set_country", country: to.id } : null;
    }
    default: {
      const field = action.field;
      if (field === "receiverPhone") return action;
      if (field === "photo" || field === "contents") return item ? action : null;
      if (field === "size") return item && (item.kind === "box" || item.kind === "weight" || item.kind === "package") ? action : null;
      return focusFields(input, item).includes(field as CheckField) ? action : null;
    }
  }
}

/** A question about a photo: it names one, or asks to change one. Only those may keep "This photo is right" while blocking. */
export function isPhotoQuestion(question: Pick<ReadyQuestion, "photoIndex" | "choices">): boolean {
  return question.photoIndex !== undefined || question.choices.some((c) => c.action.type === "focus_field" && c.action.field === "photo");
}

/**
 * The server's questions for this check, or null when the answer cannot be used (an old or broken answer: then only
 * the rule questions show). From round 2 a model question never blocks (§10.1): the rules are this device's own.
 */
export function readReadyAnswer(raw: unknown, input: ReadyInput, context: ReadyContext): { questions: ReadyQuestion[]; checked: boolean } | null {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { questions?: unknown }).questions)) return null;
  const list = (raw as { questions: unknown[] }).questions;
  const out: ReadyQuestion[] = [];
  const asked = new Set<string>();
  for (const entry of list.slice(0, 8)) {
    if (out.length >= MAX_QUESTIONS_READY) break;
    if (!entry || typeof entry !== "object") continue;
    const q = entry as Record<string, unknown>;
    const itemId = typeof q.itemId === "string" && q.itemId.trim() ? q.itemId.trim() : null;
    const item = itemId ? (input.items.find((row) => row.id === itemId) ?? null) : null;
    if (itemId && !item) continue;
    const text = typeof q.text === "string" ? q.text.replace(/\s+/g, " ").trim() : "";
    if (text.length < 3 || text.length > LIMIT.TEXT || BANNED.test(text)) continue;
    const photoIndex = Number.isInteger(q.photoIndex) && (q.photoIndex as number) >= 0 && (q.photoIndex as number) < input.photos.length ? (q.photoIndex as number) : undefined;
    const choices: ReadyChoice[] = [];
    const labels = new Set<string>();
    for (const c of Array.isArray(q.choices) ? q.choices.slice(0, 6) : []) {
      if (choices.length >= LIMIT.CHOICES) break;
      const choice = c && typeof c === "object" ? (c as Record<string, unknown>) : {};
      const label = typeof choice.label === "string" ? choice.label.replace(/\s+/g, " ").trim() : "";
      const cleaned = cleanReadyAction(choice.action);
      const action = cleaned ? readyActionFits(input, item, cleaned, context) : null;
      if (!label || label.length > LIMIT.LABEL || BANNED.test(label) || !action || labels.has(label.toLowerCase())) continue;
      labels.add(label.toLowerCase());
      choices.push({ label, action });
    }
    const fixes = choices.filter((c) => c.action.type !== "keep");
    if (fixes.length === 0) continue;
    if (!item && !fixes.every((c) => itemless(c.action))) continue;
    const key = itemId ?? (fixes.some((c) => c.action.type === "focus_field" && c.action.field === "mode") ? "#mode" : "#receiver");
    if (asked.has(key)) continue;
    const question: ReadyQuestion = { id: `rq-${out.length + 1}`, itemId, text, choices, blocking: q.blocking === true && (input.round <= 1 || photoIndex !== undefined), ...(photoIndex !== undefined ? { photoIndex } : {}) };
    // "Send as it is" is allowed in a blocking question only about a photo (the model can be wrong about one).
    if (question.blocking && choices.some((c) => c.action.type === "keep") && !isPhotoQuestion(question)) continue;
    asked.add(key);
    out.push(question);
  }
  return { questions: out, checked: (raw as { checked?: unknown }).checked === true };
}

/** The key a receiver-country answer is remembered by: the calling code and the request's country. */
export function receiverKeyFor(receiver: ReadyReceiver | undefined, countryId: string): string {
  return receiver ? `${receiver.dial}|${String(countryId ?? "").trim().toLowerCase()}` : "";
}

/**
 * The questions on screen: this device's rule questions first, then the server's about anything else; 3 at most.
 * `receiverAnswered`: the customer already said No for this number and country - the server's copy is dropped too.
 */
export function mergeReadyQuestions(rules: readonly ReadyQuestion[], server: readonly ReadyQuestion[], options: { receiverAnswered?: boolean } = {}): ReadyQuestion[] {
  const items = new Set(rules.map((q) => q.itemId).filter((id): id is string => id !== null));
  const countryAsked = options.receiverAnswered === true || rules.some((q) => q.rule === "receiver");
  const out = [...rules];
  for (const q of server) {
    if (out.length >= MAX_QUESTIONS_READY) break;
    if (q.itemId !== null && items.has(q.itemId)) continue;
    if (q.itemId === null && countryAsked && q.choices.some((c) => c.action.type === "set_country" || (c.action.type === "focus_field" && c.action.field === "receiverPhone"))) continue;
    out.push(q);
  }
  return out.slice(0, MAX_QUESTIONS_READY);
}

/** While any blocking question is unanswered: no "Send anyway", and Send is off. */
export function readyBlocked(questions: readonly ReadyQuestion[]): boolean {
  return questions.some((q) => q.blocking);
}

// ---------------------------------------------------------------------------
// Rounds (§10.1): the first check, then one more each time the customer changed something - 3 at most.
// ---------------------------------------------------------------------------

export type ReadyRounds = { round: number; due: boolean; sig: string };
export const NO_ROUNDS: ReadyRounds = { round: 0, due: false, sig: "" };

/**
 * What to do now: `run` a new round (its number), reuse the last one, or `skip` - after round 3 a changed request
 * sends without any check.
 */
export function nextRound(state: ReadyRounds, sig: string): { action: "run"; round: number } | { action: "reuse" } | { action: "skip" } {
  if (state.round === 0) return { action: "run", round: 1 };
  if (!state.due && state.sig === sig) return { action: "reuse" };
  if (state.round >= MAX_ROUNDS) return { action: "skip" };
  return { action: "run", round: state.round + 1 };
}

/** The same request asks the same check: the items, Sea / Air, the country and the photos that go. */
export function readySignature(checkSig: string, photoKeys: readonly string[]): string {
  return `${checkSig}|${photoKeys.join(",")}`;
}

// ---------------------------------------------------------------------------
// What a tapped answer does.
// ---------------------------------------------------------------------------

export type ReadyOutcome = {
  lines: BasketLine[];
  step: "items" | "where" | null;
  focus: CheckFocus | null;
  /** Open this line's photos on the items step. */
  photoLine?: string;
  /** Focus the receiver's number on the last look. */
  receiver?: true;
  /** Move the request to this destination. */
  country?: string;
};

export function applyReadyAction(lines: readonly BasketLine[], question: Pick<ReadyQuestion, "itemId" | "insideId">, action: ReadyAction, mode: ShipMode): ReadyOutcome {
  const same: ReadyOutcome = { lines: [...lines], step: null, focus: null };
  if (action.type === "keep") return same;
  if (action.type === "set_country") return { ...same, country: action.country };
  if (action.type === "set_kind") return applyCheckAction(lines, question.itemId, action, mode);
  const field = action.field;
  if (field === "receiverPhone") return { ...same, receiver: true };
  if (field === "mode") return { ...same, step: "where" };
  const line = question.itemId ? lines.find((row) => row.key === question.itemId) : undefined;
  if (!line) return same;
  if (field === "photo") return { ...same, step: "items", photoLine: line.key };
  if (field === "contents") return { ...same, step: "items", focus: { lineKey: line.key, field: "description" } };
  if (field === "size") return { ...same, step: "items", focus: { lineKey: line.key, field: "box" } };
  if (field === "paid" && question.insideId) return { ...same, step: "items", focus: { lineKey: line.key, field: "paid", insideId: question.insideId } };
  return applyCheckAction(lines, line.key, { type: "focus_field", field: field as CheckField }, mode);
}

/**
 * The request moved to another destination ("Yes, Sierra Leone"): the basket, the people and Sea / Air stay; the
 * business, its place and day are chosen again there.
 */
export function moveRequestCountry(draft: SendDraft, countryId: string, options: { onlyBusinessId?: string; keepBusiness?: boolean } = {}): SendDraft {
  // On a business's own link the business, its place and the day stay: only the country changes.
  if (options.keepBusiness) return { ...draft, countryId };
  return { ...draft, countryId, businessId: options.onlyBusinessId ?? "", locationId: "", plannedDate: "", plannedWindow: "", pickupDate: "", pickupWindow: "" };
}

/** The submit payload's extra field when the customer said a photo is right (§10.3). */
export function photoCheckedField(keptPhotos: number): { photoChecked?: "customer_kept" } {
  return keptPhotos > 0 ? { photoChecked: "customer_kept" } : {};
}

// ---------------------------------------------------------------------------
// Wrong category: the check moves the line itself (§10.8), with Undo.
// ---------------------------------------------------------------------------

export const MAX_FIXES = 5;
export type ReadyFix = { itemId: string; kind: string; text: string };
/** A move made for the customer: enough to show it, undo it, and tell the business (`autoFixed`). */
export type FixRecord = {
  id: string;
  itemId: string;
  from: string;
  to: string;
  text: string;
  /** The line as it was; null when nothing was taken out (a barrel less). */
  oldLine: BasketLine | null;
  oldIndex: number;
  /** The line the move made or changed; null when it only added a barrel. */
  newKey: string | null;
  /** Barrels the move added (or took away, below 0). */
  barrels: number;
};

/** A move to a phone / laptop / tablet / electronics for a line whose device question the customer answered. */
export function fixDeclined(fix: Pick<ReadyFix, "itemId" | "kind">, declinedDevices: ReadonlySet<string>): boolean {
  return declinedDevices.has(fix.itemId) && PRICED_KINDS.includes(fix.kind);
}

/** One fix per line and kind: an undone one is never offered again for this form. */
export function fixId(itemId: string, kind: string): string {
  return `${itemId}>${kind}`;
}

const KIND_NAMES: Record<string, { en: string; fr: string }> = {
  phone: { en: "Phones", fr: "Téléphones" },
  laptop: { en: "Laptops", fr: "Ordinateurs" },
  tablet: { en: "Tablets", fr: "Tablettes" },
  electronics: { en: "Electronics", fr: "Électronique" },
  clothes: { en: "Clothes", fr: "Vêtements" },
  shoes: { en: "Shoes", fr: "Chaussures" },
  food: { en: "Food", fr: "Nourriture" },
  beauty: { en: "Beauty", fr: "Beauté" },
  medicine: { en: "Medicine", fr: "Médicaments" },
  barrel: { en: "Barrels", fr: "Barils" },
  box: { en: "Boxes", fr: "Boîtes" },
  car: { en: "Cars", fr: "Voitures" },
};

/** This device's own line when the server sent none: "We moved it to Phones." */
export function movedText(kind: string, lang: "en" | "fr"): string {
  const name = KIND_NAMES[kind]?.[lang] ?? kind;
  return lang === "fr" ? `Nous l’avons mis dans : ${name}.` : `We moved it to ${name}.`;
}

/**
 * The server's `fixes`, checked again: a line of this check, a kind this form offers, short words, not undone before,
 * and never a device for a line whose "Is this a phone?" the customer already answered (`declinedDevices`: line ids).
 */
export function readReadyFixes(raw: unknown, input: ReadyInput, undone: ReadonlySet<string> = new Set(), declinedDevices: ReadonlySet<string> = new Set()): ReadyFix[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { fixes?: unknown }).fixes) ? (raw as { fixes: unknown[] }).fixes : [];
  const out: ReadyFix[] = [];
  const seen = new Set<string>();
  for (const entry of list.slice(0, 10)) {
    if (out.length >= MAX_FIXES) break;
    const row = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const action = row.action && typeof row.action === "object" ? (row.action as Record<string, unknown>) : {};
    const itemId = typeof row.itemId === "string" ? row.itemId.trim() : "";
    const kind = action.type === "set_kind" && typeof action.kind === "string" ? action.kind : "";
    if (!itemId || !kind || !SET_KINDS.includes(kind) || seen.has(itemId)) continue;
    if (!input.items.some((item) => item.id === itemId)) continue;
    if (input.kinds !== null && !input.kinds.includes(kind)) continue;
    if (undone.has(fixId(itemId, kind)) || fixDeclined({ itemId, kind }, declinedDevices)) continue;
    const said = typeof row.text === "string" ? row.text.replace(/\s+/g, " ").trim() : "";
    const text = said.length >= 3 && said.length <= 100 && !BANNED.test(said) ? said : movedText(kind, input.lang);
    seen.add(itemId);
    out.push({ itemId, kind, text });
  }
  return out;
}

const ELECTRONIC_IDS: readonly string[] = INSIDE_ELECTRONICS;

/**
 * Moves one line to the right picture, keeping its words, count and photos. `step`/`focus` when the new picture needs
 * more (a phone's price paid and model): that field opens at once and Send waits for it. Null when the fix does not
 * fit the basket (then nothing changes).
 */
export function applyReadyFix(lines: readonly BasketLine[], fix: Pick<ReadyFix, "itemId" | "kind" | "text">, mode: ShipMode): { lines: BasketLine[]; record: FixRecord; step: "items" | null; focus: CheckFocus | null } | null {
  const oldIndex = lines.findIndex((row) => row.key === fix.itemId);
  if (oldIndex < 0) return null;
  const line = lines[oldIndex];
  const kind = fix.kind;
  const base = { id: fixId(fix.itemId, kind), itemId: fix.itemId, to: kind, text: fix.text, oldLine: line, oldIndex };
  if (mode === "air") {
    if (line.type !== "other" || !line.inside || !(AIR_TARGETS as readonly string[]).includes(kind) || line.inside.picks.includes(kind as InsideId)) return null;
    if (line.inside.picks.includes("other")) {
      const out = applyCheckAction(lines, line.key, { type: "set_kind", kind }, "air");
      if (out.lines[oldIndex] === line) return null;
      return { lines: out.lines, step: out.step === "items" ? "items" : null, focus: out.focus, record: { ...base, from: "other", newKey: line.key, barrels: 0 } };
    }
    // The wrong picture ticked: the only one is replaced; with several ticked the right one is added.
    const picks = line.inside.picks;
    const from = picks.length === 1 ? picks[0] : "package";
    const moved: BasketLine = { ...line, inside: { ...line.inside, picks: picks.length === 1 ? [kind as InsideId] : [...picks, kind as InsideId] } };
    const next = lines.map((row, i) => (i === oldIndex ? moved : row));
    const needs = ELECTRONIC_IDS.includes(kind);
    return { lines: next, step: needs ? "items" : null, focus: needs ? { lineKey: line.key, field: "paid", insideId: kind } : null, record: { ...base, from, newKey: line.key, barrels: 0 } };
  }
  if (!(SEA_TARGETS as readonly string[]).includes(kind)) return null;
  if (line.type === "other") {
    const out = applyCheckAction(lines, line.key, { type: "set_kind", kind }, "sea");
    if (out.lines.length === lines.length && out.lines.every((row, i) => row === lines[i])) return null;
    const newKey = kind === "barrel" ? null : (out.lines[oldIndex]?.key ?? null);
    return { lines: out.lines, step: out.step === "items" ? "items" : null, focus: out.focus, record: { ...base, from: "other", newKey, barrels: kind === "barrel" ? 1 : 0 } };
  }
  if (line.type === "box" && kind === "car") {
    const rest = lines.filter((row) => row !== line);
    const added = addCarLine(rest, newLineKey()) as BasketLine[];
    const car = added.length > rest.length ? added[added.length - 1] : null;
    if (!car || car.type !== "car") return null;
    const next = [...rest];
    next.splice(oldIndex, 0, { ...car, photos: line.photos });
    return { lines: next, step: "items", focus: { lineKey: car.key, field: "car" }, record: { ...base, from: "box", newKey: car.key, barrels: 0 } };
  }
  if (line.type === "box" && kind === "barrel") {
    const count = Math.max(1, line.quantity);
    const rest = lines.filter((row) => row !== line);
    return { lines: setBarrelQuantity(rest, barrelQuantity(rest) + count), step: null, focus: null, record: { ...base, from: "box", newKey: null, barrels: count } };
  }
  if (line.type === "barrel" && kind === "box") {
    // One barrel was something else (a suitcase): one barrel less, one box more.
    const box = newBoxLine(newLineKey());
    const fewer = setBarrelQuantity(lines, barrelQuantity(lines) - 1);
    return { lines: [...fewer, box], step: "items", focus: { lineKey: box.key, field: "box" }, record: { ...base, from: "barrel", oldLine: null, newKey: box.key, barrels: -1 } };
  }
  return null;
}

/** Undo: the line comes back as it was (what the move made goes, barrels added or taken are given back). */
export function undoReadyFix(lines: readonly BasketLine[], record: FixRecord): BasketLine[] {
  let next = [...lines];
  let at = record.oldIndex;
  if (record.newKey !== null) {
    const index = next.findIndex((row) => row.key === record.newKey);
    if (index >= 0) {
      at = index;
      next.splice(index, 1);
    }
  }
  if (record.barrels !== 0) next = setBarrelQuantity(next, barrelQuantity(next) - record.barrels);
  if (record.oldLine && !next.some((row) => row.key === record.oldLine!.key)) {
    next.splice(Math.min(Math.max(0, at), next.length), 0, record.oldLine);
  }
  return next;
}

/** On the submitted request: the moves the customer did not undo (§10.8). */
export function autoFixedField(records: readonly FixRecord[]): { autoFixed?: { itemId: string; from: string; to: string }[] } {
  return records.length > 0 ? { autoFixed: records.slice(0, MAX_FIXES).map((r) => ({ itemId: r.itemId, from: r.from, to: r.to })) } : {};
}

/** A line that was just moved is not also asked about (§10.8). */
export function withoutFixedLines(questions: readonly ReadyQuestion[], fixedItemIds: ReadonlySet<string>): ReadyQuestion[] {
  return questions.filter((q) => q.rule !== undefined || q.itemId === null || !fixedItemIds.has(q.itemId));
}
