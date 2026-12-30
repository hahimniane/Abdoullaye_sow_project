/**
 * The check before Send (docs/AI_REQUEST_CHECK.md), the website's side:
 * the items as the contract sends them (item facts only), the word list and
 * the validation (a copy of functions/request_ai_check.js, both run
 * functions/test/fixtures/request-ai-check-cases.json), and what a tapped
 * answer does to the basket.
 *
 * Pure: no Firebase, no React.
 */

import { boxLineSize, newBoxLine } from "./package-box.ts";
import { addCarLine } from "./package-cars.ts";
import { categoryLabel, newLineKey, readWeight, setBarrelQuantity, barrelQuantity, type BasketLine, type ShipMode } from "./package-compare.ts";
import { INSIDE_ELECTRONICS, insidePayload, readInsideWeight, type InsideElectronicId, type InsideId } from "./package-inside.ts";

export const MAX_CHECK_QUESTIONS = 2;
/** The longest a tap on Send waits for the check before sending anyway. */
export const CHECK_WAIT_MS = 3000;

export const ITEM_KINDS = ["barrel", "box", "item", "weight", "other", "package", "car"] as const;
export type CheckItemKind = (typeof ITEM_KINDS)[number];
const INSIDE_IDS = ["phone", "laptop", "tablet", "electronics", "clothes", "shoes", "food", "beauty", "medicine", "other"] as const;
export const AIR_TARGETS = INSIDE_IDS.filter((id) => id !== "other");
export const SEA_TARGETS = ["barrel", "box", "car"] as const;
export const SET_KINDS: readonly string[] = [...AIR_TARGETS, ...SEA_TARGETS];
export const FIELDS = ["description", "model", "paid", "car", "mode"] as const;

/** Things priced on what the customer paid (owner 12/19: a phone with no price never goes through). */
export const PRICED_KINDS: readonly string[] = ["phone", "laptop", "tablet", "electronics"];

/**
 * True when a question asks whether something is a phone / laptop / tablet / electronics: then there is no
 * "Send anyway", the customer answers Yes (and writes the price) or No (owner 12/19).
 */
export function mustAnswer(questions: readonly CheckQuestion[]): boolean {
  return questions.some((q) => q.choices.some((c) => c.action.type === "set_kind" && PRICED_KINDS.includes(c.action.kind)));
}

export type CheckField = (typeof FIELDS)[number];

export type CheckAction = { type: "set_kind"; kind: string } | { type: "focus_field"; field: CheckField } | { type: "keep" };
export type CheckChoice = { label: string; action: CheckAction };
export type CheckQuestion = { id: string; itemId: string | null; text: string; choices: CheckChoice[] };
export type CheckResult = { questions: CheckQuestion[]; source: "rules" | "ai" | "none" };

export type CheckInside = {
  picks: InsideId[];
  otherText?: string;
  electronics: { id: string; quantity: number; paidCents: number; model?: string }[];
  weight?: { value: number; unit: "lb" | "kg" };
};
export type CheckItem = {
  id: string;
  kind: CheckItemKind;
  description: string;
  count: number;
  inside?: CheckInside;
  weight?: { value: number; unit: "lb" | "kg" };
  box?: { size?: string; dimsIn?: { l: number; w: number; h: number } };
  car?: { year: string; make: string; model: string; runs?: boolean };
};
export type CheckInput = {
  lang: "en" | "fr";
  mode: ShipMode | null;
  country: string | null;
  direction: "to_africa" | "to_usa" | null;
  draftId: string;
  kinds: string[] | null;
  items: CheckItem[];
};

const LIMIT = { ITEMS: 30, ID: 64, DESCRIPTION: 200, OTHER_TEXT: 60, MODEL_TEXT: 40, COUNT: 50, TEXT: 140, LABEL: 40, CHOICES: 3 } as const;

// ---------------------------------------------------------------------------
// The basket as the contract sends it (§3.1): item facts only.
// ---------------------------------------------------------------------------

/** The set_kind targets this form offers right now (§4.1). */
export function offeredKinds(mode: ShipMode, offers: { barrel: boolean; cars: boolean }): string[] {
  if (mode === "air") return [...AIR_TARGETS];
  return [...(offers.barrel ? ["barrel"] : []), "box", ...(offers.cars ? ["car"] : [])];
}

function oneLine(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** One line of the basket as a check item. Never a photo, a VIN or a price list id. */
export function checkItemFor(line: BasketLine, mode: ShipMode): CheckItem {
  const count = (n: number) => Math.min(LIMIT.COUNT, Math.max(1, Math.round(n) || 1));
  switch (line.type) {
    case "barrel":
      return { id: line.key, kind: "barrel", description: "", count: count(line.quantity) };
    case "item":
      return { id: line.key, kind: "item", description: oneLine(line.label, LIMIT.DESCRIPTION), count: count(line.quantity) };
    case "weight": {
      const value = readWeight(line.weightLb, line.weightUnit);
      return { id: line.key, kind: "weight", description: categoryLabel(line.categoryId, "en"), count: 1, ...(value !== null ? { weight: { value, unit: line.weightUnit } } : {}) };
    }
    case "box":
      return { id: line.key, kind: "box", description: "", count: count(line.quantity), box: { size: boxLineSize(line), ...(line.dims ? { dimsIn: { l: line.dims.l, w: line.dims.w, h: line.dims.h } } : {}) } };
    case "car":
      return { id: line.key, kind: "car", description: "", count: 1, car: { year: /^\d{4}$/.test(line.year) ? line.year : "", make: oneLine(line.make, 40), model: oneLine(line.model, 40), runs: line.runs } };
    default: {
      if (mode === "air" && line.inside) {
        const payload = insidePayload(line.inside);
        const otherText = line.inside.picks.includes("other") ? oneLine(line.inside.otherText, LIMIT.OTHER_TEXT) : "";
        const weight = readInsideWeight(line.inside.weight, line.inside.weightUnit);
        return {
          id: line.key,
          kind: "package",
          description: "",
          count: 1,
          inside: {
            picks: INSIDE_IDS.filter((id) => line.inside!.picks.includes(id)),
            ...(otherText ? { otherText } : {}),
            electronics: payload.electronics.map((row) => ({ id: row.id, quantity: row.quantity, paidCents: row.paidCents, ...(row.model ? { model: row.model } : {}) })),
            ...(weight !== null ? { weight: { value: weight, unit: line.inside.weightUnit } } : {}),
          },
        };
      }
      return { id: line.key, kind: mode === "air" ? "package" : "other", description: oneLine(line.description, LIMIT.DESCRIPTION), count: 1, ...(mode === "air" ? { inside: { picks: [], electronics: [] } } : {}) };
    }
  }
}

/** The callable's input for this basket (docs/AI_REQUEST_CHECK.md §3.1). */
export function checkInputFor(
  lines: readonly BasketLine[],
  context: { lang: "en" | "fr"; mode: ShipMode; countryId: string; draftId: string; kinds: string[] },
): CheckInput {
  return {
    lang: context.lang === "fr" ? "fr" : "en",
    mode: context.mode,
    country: /^[a-z]{2,3}$/i.test(context.countryId) ? context.countryId.toLowerCase() : null,
    direction: "to_africa",
    draftId: context.draftId,
    kinds: context.kinds,
    items: lines.slice(0, LIMIT.ITEMS).map((line) => checkItemFor(line, context.mode)),
  };
}

/** The same basket asks the same check (the draft id aside). */
export function checkSignature(input: CheckInput): string {
  return JSON.stringify({ ...input, draftId: "" });
}

// ---------------------------------------------------------------------------
// What each item may be asked (§4) - as functions/request_ai_check.js.
// ---------------------------------------------------------------------------

function picksOf(item: CheckItem): string[] {
  return item.kind === "package" && item.inside ? item.inside.picks : [];
}

export function setKindTargets(input: CheckInput, item: CheckItem): string[] {
  const offered = (kind: string) => input.kinds === null || input.kinds.includes(kind);
  if (input.mode === "air" && picksOf(item).includes("other")) return AIR_TARGETS.filter((kind) => offered(kind) && !picksOf(item).includes(kind));
  if (input.mode === "sea" && item.kind === "other") return SEA_TARGETS.filter(offered);
  return [];
}

export function focusFields(input: CheckInput, item: CheckItem | null): CheckField[] {
  if (!item) return ["mode"];
  const fields: CheckField[] = [];
  const picks = picksOf(item);
  if (item.kind === "other" || picks.includes("other")) fields.push("description");
  if (picks.some((id) => (INSIDE_ELECTRONICS as readonly string[]).includes(id))) fields.push("model", "paid");
  if (item.kind === "car") fields.push("car");
  fields.push("mode");
  return fields;
}

// ---------------------------------------------------------------------------
// The word list (no AI) - as functions/request_ai_check.js.
// ---------------------------------------------------------------------------

export function wordsOf(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function hasWord(words: string[], list: readonly string[]): boolean {
  return words.some((word) => list.includes(word) || (word.length > 3 && word.endsWith("s") && list.includes(word.slice(0, -1))));
}

type Rule = { kind: string; words: readonly string[]; unless?: readonly string[] };
const TV_WORDS = ["tv", "tvs", "tele", "television", "televiseur"];
const AIR_RULES: Rule[] = [
  { kind: "electronics", words: TV_WORDS },
  { kind: "laptop", words: ["laptop", "ordinateur", "ordi", "computer", "macbook", "chromebook", "pc"] },
  { kind: "tablet", words: ["tablet", "tablette", "ipad"], unless: ["chocolat", "chocolate", "medicament", "medicine", "vitamin", "vitamine", "paracetamol"] },
  {
    kind: "phone",
    words: ["phone", "telephone", "iphone", "smartphone", "samsung", "galaxy", "portable", "cellphone", "cellulaire", "tecno", "infinix", "itel", "huawei"],
    unless: ["charger", "chargeur", "coque", "case", "cable", "ecouteur", "earphone", "earbud", "accessoire", "accessory"],
  },
  { kind: "clothes", words: ["clothes", "clothing", "vetement", "habit"] },
  { kind: "shoes", words: ["shoes", "shoe", "chaussure", "sneakers", "sandale", "sandal"] },
  { kind: "food", words: ["food", "nourriture", "aliment"] },
  { kind: "medicine", words: ["medicine", "medicament", "medication"] },
  { kind: "beauty", words: ["cosmetics", "cosmetique", "maquillage", "makeup", "parfum", "perfume"] },
];
const SEA_RULES: Rule[] = [
  {
    kind: "car",
    words: ["car", "voiture", "vehicule", "vehicle", "toyota", "honda", "nissan", "lexus", "hyundai", "mercedes"],
    unless: ["part", "piece", "pneu", "tire", "tyre", "moteur", "engine", "jante", "rim", "jouet", "toy"],
  },
  { kind: "barrel", words: ["barrel", "baril", "fut", "drum"] },
  { kind: "box", words: ["box", "boxes", "carton", "boite", "caisse"] },
];

const ASK: Record<string, Record<"en" | "fr", [string, string]>> = {
  phone: { en: ["Is this a phone?", "Yes, a phone"], fr: ["Est-ce un téléphone ?", "Oui, un téléphone"] },
  laptop: { en: ["Is this a laptop?", "Yes, a laptop"], fr: ["Est-ce un ordinateur portable ?", "Oui, un ordinateur"] },
  tablet: { en: ["Is this a tablet?", "Yes, a tablet"], fr: ["Est-ce une tablette ?", "Oui, une tablette"] },
  electronics: { en: ["Is this a TV?", "Yes, a TV"], fr: ["Est-ce une télé ?", "Oui, une télé"] },
  clothes: { en: ["Are these clothes?", "Yes, clothes"], fr: ["Ce sont des vêtements ?", "Oui, des vêtements"] },
  shoes: { en: ["Are these shoes?", "Yes, shoes"], fr: ["Ce sont des chaussures ?", "Oui, des chaussures"] },
  food: { en: ["Is this food?", "Yes, food"], fr: ["Est-ce de la nourriture ?", "Oui, de la nourriture"] },
  medicine: { en: ["Is this medicine?", "Yes, medicine"], fr: ["Ce sont des médicaments ?", "Oui, des médicaments"] },
  beauty: { en: ["Are these beauty products?", "Yes, beauty products"], fr: ["Ce sont des produits de beauté ?", "Oui, produits de beauté"] },
  barrel: { en: ["Is this a barrel?", "Yes, a barrel"], fr: ["Est-ce un baril ?", "Oui, un baril"] },
  box: { en: ["Is this a box?", "Yes, a box"], fr: ["Est-ce une boîte ?", "Oui, une boîte"] },
  car: { en: ["Is this a car?", "Yes, a car"], fr: ["Est-ce une voiture ?", "Oui, une voiture"] },
};
const NO_LABEL = { en: "No", fr: "Non" } as const;

function wordListKind(input: CheckInput, item: CheckItem): string | null {
  let text = "";
  let rules: Rule[] = [];
  if (input.mode === "air" && picksOf(item).includes("other")) {
    text = item.inside?.otherText ?? "";
    rules = AIR_RULES;
  } else if (input.mode === "sea" && item.kind === "other") {
    text = item.description;
    rules = SEA_RULES;
    if (hasWord(wordsOf(text), TV_WORDS)) return null;
  } else {
    return null;
  }
  const words = wordsOf(text);
  if (words.length === 0) return null;
  const targets = setKindTargets(input, item);
  for (const rule of rules) {
    if (!hasWord(words, rule.words)) continue;
    if (rule.unless && hasWord(words, rule.unless)) continue;
    return targets.includes(rule.kind) ? rule.kind : null;
  }
  return null;
}

/** The word-list questions (at most 2, in item order). */
export function wordListQuestions(input: CheckInput): CheckQuestion[] {
  const questions: CheckQuestion[] = [];
  for (const item of input.items) {
    if (questions.length >= MAX_CHECK_QUESTIONS) break;
    const kind = wordListKind(input, item);
    if (!kind) continue;
    const [text, yes] = ASK[kind][input.lang];
    questions.push({
      id: `wl-${item.id}`,
      itemId: item.id,
      text,
      choices: [
        { label: yes, action: { type: "set_kind", kind } },
        { label: NO_LABEL[input.lang], action: { type: "keep" } },
      ],
    });
  }
  return questions;
}

// ---------------------------------------------------------------------------
// "Is it electronic?" while filling in (§9): asked under the Other field.
// ---------------------------------------------------------------------------

export type ElectronicsInput = CheckInput & { stage: "electronics" };
/** What is known about the words under one package's Other picture. */
export type ElectronicsVerdict = { words: string; kind: string | null; checked: boolean; answered: boolean };

/** The same words, however they are spaced or capitalised. */
export function sameWords(text: string | undefined): string {
  return String(text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Only the air packages whose Other has words, or null when there are none. */
export function electronicsInput(input: CheckInput): ElectronicsInput | null {
  if (input.mode !== "air") return null;
  const items = input.items.filter((item) => picksOf(item).includes("other") && sameWords(item.inside?.otherText) !== "");
  return items.length > 0 ? { ...input, items, stage: "electronics" } : null;
}

/** The server's answer as line id -> kind (null: not electronic), or null when it cannot be used. */
export function readElectronics(raw: unknown, input: ElectronicsInput): { checked: boolean; kinds: Record<string, string | null> } | null {
  const row = raw && typeof raw === "object" ? (raw as { electronics?: unknown; checked?: unknown }) : {};
  if (!Array.isArray(row.electronics)) return null;
  const found = row.electronics as { id?: unknown; kind?: unknown }[];
  const kinds: Record<string, string | null> = {};
  for (const item of input.items) {
    const kind = found.find((e) => e && e.id === item.id)?.kind;
    kinds[item.id] = typeof kind === "string" && PRICED_KINDS.includes(kind) ? kind : null;
  }
  return { checked: row.checked === true, kinds };
}

/** The word list's answer, when the call failed or was slow. */
export function wordListElectronics(input: ElectronicsInput): { checked: boolean; kinds: Record<string, string | null> } {
  const kinds: Record<string, string | null> = {};
  for (const item of input.items) {
    // A picture already ticked does not hide a second phone.
    const kind = wordListKind({ ...input, kinds: null }, { ...item, inside: { electronics: [], otherText: item.inside?.otherText, picks: ["other"] } });
    kinds[item.id] = kind && PRICED_KINDS.includes(kind) ? kind : null;
  }
  return { checked: false, kinds };
}

/**
 * The question under the Other field (§9.3), or null when there is no picture left to move it to. The guess can be
 * the wrong device, so "another device" is always offered: a "No" must never let a phone through.
 */
export function electronicsQuestion(lineKey: string, kind: string, picks: readonly string[], lang: "en" | "fr"): CheckQuestion | null {
  const target = picks.includes(kind) ? "electronics" : kind;
  if (!PRICED_KINDS.includes(target) || picks.includes(target)) return null;
  const set = (id: string): CheckAction => ({ type: "set_kind", kind: id });
  const no: CheckChoice = { label: NO_LABEL[lang], action: { type: "keep" } };
  const base = { id: `el-${lineKey}`, itemId: lineKey };
  if (target === "electronics") {
    return { ...base, text: lang === "fr" ? "Est-ce un appareil électronique ?" : "Is this electronic?", choices: [{ label: lang === "fr" ? "Oui" : "Yes", action: set("electronics") }, no] };
  }
  const [text, yes] = ASK[target][lang];
  const other = picks.includes("electronics") ? [] : [{ label: lang === "fr" ? "Oui, un autre appareil" : "Yes, another device", action: set("electronics") }];
  return { ...base, text, choices: [{ label: yes, action: set(target) }, ...other, no] };
}

/** Is a question about this line still waiting for an answer? */
export function electronicsOpen(verdict: ElectronicsVerdict | undefined, otherText: string | undefined): boolean {
  return Boolean(verdict && verdict.kind && !verdict.answered && verdict.words === sameWords(otherText));
}

/** Nothing more to ask about a device for these words: the customer answered, or the AI read them. */
export function electronicsSettled(verdict: ElectronicsVerdict | undefined, otherText: string | undefined): boolean {
  return Boolean(verdict && verdict.words === sameWords(otherText) && (verdict.answered || (verdict.checked && !verdict.kind)));
}

const GENERIC_WORDS = [
  "un", "une", "le", "la", "mon", "ma", "my", "a", "an", "the", "de", "des",
  "phone", "telephone", "portable", "smartphone", "cellphone", "laptop", "ordinateur", "ordi", "computer", "pc", "tablet", "tablette", ...TV_WORDS,
];

/** The typed words worth keeping in "Which one?" ("samsung s23"), "" when they only name the thing ("un téléphone"). */
export function modelFromWords(text: string | undefined): string {
  const words = wordsOf(text ?? "");
  return words.length > 0 && words.some((word) => !hasWord([word], GENERIC_WORDS)) ? oneLine(text, LIMIT.MODEL_TEXT).trim() : "";
}

// ---------------------------------------------------------------------------
// Validation (any answer is checked again here: never trust the wire).
// ---------------------------------------------------------------------------

export const BANNED = new RegExp(
  [
    "[$€£]",
    "\\b\\d+\\s*(?:usd|dollars?|cfa|fcfa|gnf)\\b",
    "\\bf\\s?cfa\\b",
    "\\bco[uû]ts?\\b",
    "\\bcosts?\\b",
    "\\btarif",
    "\\bcheap",
    "\\bcher\\b",
    "\\bd[ée]part",
    "\\bleaves? on\\b",
    "\\bpartira",
    "\\bpart le\\b",
    "\\bship(?:s|ping)? date\\b",
  ].join("|"),
  "i",
);

function cleanAction(raw: unknown): CheckAction | null {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!row) return null;
  if (row.type === "set_kind") return typeof row.kind === "string" && SET_KINDS.includes(row.kind) ? { type: "set_kind", kind: row.kind } : null;
  if (row.type === "focus_field") return typeof row.field === "string" && (FIELDS as readonly string[]).includes(row.field) ? { type: "focus_field", field: row.field as CheckField } : null;
  if (row.type === "keep") return { type: "keep" };
  return null;
}

function actionFits(input: CheckInput, item: CheckItem | null, action: CheckAction): boolean {
  if (action.type === "keep") return true;
  if (action.type === "set_kind") return Boolean(item) && setKindTargets(input, item!).includes(action.kind);
  return focusFields(input, item).includes(action.field);
}

/** Only questions that fit the contract and this basket; anything else is dropped. */
export function validateQuestions(raw: unknown, input: CheckInput, options: { exclude?: string[]; max?: number; idPrefix?: string } = {}): CheckQuestion[] {
  const { exclude = [], max = MAX_CHECK_QUESTIONS, idPrefix = "ai" } = options;
  const list = raw && typeof raw === "object" && Array.isArray((raw as { questions?: unknown }).questions) ? ((raw as { questions: unknown[] }).questions) : [];
  const asked = new Set<string>(exclude);
  const out: CheckQuestion[] = [];
  for (const entry of list.slice(0, 6)) {
    if (out.length >= max) break;
    if (!entry || typeof entry !== "object") continue;
    const q = entry as Record<string, unknown>;
    const itemId = typeof q.itemId === "string" && q.itemId.trim() ? q.itemId.trim() : null;
    const item = itemId ? (input.items.find((row) => row.id === itemId) ?? null) : null;
    if (itemId && !item) continue;
    const key = itemId ?? "";
    if (asked.has(key)) continue;
    const text = typeof q.text === "string" ? q.text.replace(/\s+/g, " ").trim() : "";
    if (text.length < 3 || text.length > LIMIT.TEXT || BANNED.test(text)) continue;
    const choices: CheckChoice[] = [];
    const labels = new Set<string>();
    for (const c of Array.isArray(q.choices) ? q.choices.slice(0, 6) : []) {
      if (choices.length >= LIMIT.CHOICES) break;
      const choice = c && typeof c === "object" ? (c as Record<string, unknown>) : {};
      const label = typeof choice.label === "string" ? choice.label.replace(/\s+/g, " ").trim() : "";
      const action = cleanAction(choice.action);
      if (!label || label.length > LIMIT.LABEL || BANNED.test(label) || !action || labels.has(label.toLowerCase()) || !actionFits(input, item, action)) continue;
      labels.add(label.toLowerCase());
      choices.push({ label, action });
    }
    const fixes = choices.filter((c) => c.action.type !== "keep");
    if (fixes.length === 0) continue;
    if (!item && fixes.some((c) => c.action.type !== "focus_field" || c.action.field !== "mode")) continue;
    asked.add(key);
    out.push({ id: `${idPrefix}-${out.length + 1}`, itemId, text, choices });
  }
  return out;
}

/** The callable's answer, checked again against the basket it was asked about. */
export function readCheckResult(raw: unknown, input: CheckInput): CheckQuestion[] {
  return validateQuestions(raw, input, { idPrefix: "q" });
}

// ---------------------------------------------------------------------------
// What a tapped answer does to the basket (§4).
// ---------------------------------------------------------------------------

/** Where the customer goes after an answer: the items step on one field, Sea or Air, or stays on the last look. */
export type CheckFocus = { lineKey: string; field: CheckField | "box"; insideId?: string };
export type CheckOutcome = { lines: BasketLine[]; step: "items" | "where" | null; focus: CheckFocus | null };

const ELECTRONIC = new Set<string>(INSIDE_ELECTRONICS);

/** Applies one answer. An answer that no longer fits the basket changes nothing. */
export function applyCheckAction(lines: readonly BasketLine[], itemId: string | null, action: CheckAction, mode: ShipMode): CheckOutcome {
  const same: CheckOutcome = { lines: [...lines], step: null, focus: null };
  if (action.type === "keep") return same;
  if (action.type === "focus_field" && action.field === "mode") return { ...same, step: "where" };
  const line = itemId ? lines.find((row) => row.key === itemId) : undefined;
  if (!line) return same;
  if (action.type === "focus_field") {
    if (action.field === "model" || action.field === "paid") {
      const first = line.type === "other" ? line.inside?.picks.find((id) => ELECTRONIC.has(id)) : undefined;
      return { ...same, step: "items", focus: { lineKey: line.key, field: action.field, ...(first ? { insideId: first } : {}) } };
    }
    return { ...same, step: "items", focus: { lineKey: line.key, field: action.field } };
  }
  // set_kind
  if (line.type !== "other") return same;
  if (mode === "air") {
    const inside = line.inside;
    if (!inside || !inside.picks.includes("other") || !(AIR_TARGETS as readonly string[]).includes(action.kind)) return same;
    const kind = action.kind as InsideId;
    const picks = [...inside.picks.filter((id) => id !== "other" && id !== kind), kind];
    // "samsung s23" under Other is the model: kept in "Which one?", never over what is already there.
    const said = ELECTRONIC.has(kind) && !(inside.model?.[kind as InsideElectronicId] ?? "").trim() ? modelFromWords(inside.otherText) : "";
    const model = said ? { ...(inside.model ?? {}), [kind]: said } : inside.model;
    const next = lines.map((row) => (row === line ? { ...line, inside: { ...inside, picks, otherText: "", ...(model ? { model } : {}) } } : row));
    // Electronics are priced on what was paid: that field is required, so it opens.
    return ELECTRONIC.has(kind) ? { lines: next, step: "items", focus: { lineKey: line.key, field: "paid", insideId: kind } } : { lines: next, step: null, focus: null };
  }
  const rest = lines.filter((row) => row !== line);
  if (action.kind === "barrel") {
    return { lines: setBarrelQuantity(rest, barrelQuantity(rest) + 1), step: null, focus: null };
  }
  if (action.kind === "box") {
    const box = { ...newBoxLine(newLineKey()), photos: line.photos };
    return { lines: lines.map((row) => (row === line ? box : row)), step: "items", focus: { lineKey: box.key, field: "box" } };
  }
  if (action.kind === "car") {
    const added = addCarLine(rest, newLineKey()) as BasketLine[];
    const car = added.length > rest.length ? added[added.length - 1] : null;
    if (!car || car.type !== "car") return same;
    const withPhotos = { ...car, photos: line.photos };
    const index = lines.indexOf(line);
    const next = [...rest];
    next.splice(index, 0, withPhotos);
    return { lines: next, step: "items", focus: { lineKey: car.key, field: "car" } };
  }
  return same;
}
