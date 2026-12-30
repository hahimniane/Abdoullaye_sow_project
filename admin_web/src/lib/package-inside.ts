/**
 * "What is inside?" on an air package (docs/PACKAGE_INSIDE.md).
 *
 * Mirrors my_flutter_app/functions/package_inside.js: phones and other
 * electronics say how many and the price paid for one (air prices them on
 * value); everything else is a plain pick, weighed at drop-off, with an
 * optional weight the customer may know.
 */

import { PHONE_BRANDS } from "./phone-catalog.ts";

export const INSIDE_ELECTRONICS = ["phone", "laptop", "tablet", "electronics"] as const;
export const INSIDE_GOODS = ["clothes", "shoes", "food", "beauty", "medicine", "other"] as const;
export type InsideElectronicId = (typeof INSIDE_ELECTRONICS)[number];
export type InsideGoodId = (typeof INSIDE_GOODS)[number];
export type InsideId = InsideElectronicId | InsideGoodId;

export const INSIDE_LABELS: Record<InsideId, { en: string; fr: string }> = {
  phone: { en: "Phone", fr: "Téléphone" },
  laptop: { en: "Laptop", fr: "Ordinateur portable" },
  tablet: { en: "Tablet", fr: "Tablette" },
  electronics: { en: "Other electronics", fr: "Autre électronique" },
  clothes: { en: "Clothes", fr: "Vêtements" },
  shoes: { en: "Shoes", fr: "Chaussures" },
  food: { en: "Food", fr: "Nourriture" },
  beauty: { en: "Beauty products", fr: "Produits de beauté" },
  medicine: { en: "Medicine", fr: "Médicaments" },
  other: { en: "Other", fr: "Autre" },
};

export const INSIDE_LIMIT = { quantity: 50, paidCents: 10_000_000, paidCentsGnf: 100_000_000_000, otherText: 60, model: 40, weightLb: 2000, weightKg: 900 } as const;

/** The money a price paid is in (Guinea -> USA asks; absent = USD, as the server stores it). */
export type PaidCurrency = "USD" | "GNF";

/** New or second hand (owner 2026-12-19): required for every phone or electronic item. */
export const INSIDE_CONDITIONS = ["new", "used"] as const;
export type InsideCondition = (typeof INSIDE_CONDITIONS)[number];

export function isCondition(value: unknown): value is InsideCondition {
  return value === "new" || value === "used";
}

/** What the customer has tapped and typed, as the form keeps it. */
export type InsideDraft = {
  picks: InsideId[];
  /** How many of each electronic item picked (1 when not set). */
  counts: Partial<Record<InsideElectronicId, number>>;
  /** The price paid for one, as typed ("900", "450.50"). */
  paid: Partial<Record<InsideElectronicId, string>>;
  /** Which one ("iPhone 13"), optional, as typed. */
  model?: Partial<Record<InsideElectronicId, string>>;
  /** The money each price is in (USD when not set). */
  currency?: Partial<Record<InsideElectronicId, PaidCurrency>>;
  /** New or second hand, as tapped. */
  condition?: Partial<Record<InsideElectronicId, InsideCondition>>;
  otherText: string;
  weight: string;
  weightUnit: "lb" | "kg";
};

/** The cleaned facts, as the server stores them on the piece. */
export type Inside = {
  electronics: { id: InsideElectronicId; quantity: number; paidCents: number; currency?: "GNF"; model?: string; condition?: InsideCondition }[];
  goods: InsideGoodId[];
  otherText?: string;
  weight?: { value: number; unit: "lb" | "kg" };
};

export function emptyInside(weightUnit: "lb" | "kg" = "lb"): InsideDraft {
  return { picks: [], counts: {}, paid: {}, otherText: "", weight: "", weightUnit };
}

export function isElectronic(id: InsideId): id is InsideElectronicId {
  return (INSIDE_ELECTRONICS as readonly string[]).includes(id);
}

export function isInsideId(value: unknown): value is InsideId {
  return typeof value === "string" && ((INSIDE_ELECTRONICS as readonly string[]).includes(value) || (INSIDE_GOODS as readonly string[]).includes(value));
}

/** Taps a picture on or off. */
export function togglePick(draft: InsideDraft, id: InsideId): InsideDraft {
  const on = draft.picks.includes(id);
  return { ...draft, picks: on ? draft.picks.filter((p) => p !== id) : [...draft.picks, id] };
}

export function countOf(draft: InsideDraft, id: InsideElectronicId): number {
  const n = draft.counts[id];
  return typeof n === "number" && n >= 1 ? n : 1;
}

/**
 * What a number box keeps of what was typed or pasted: figures, commas and one
 * point, never letters (owner 2026-12-19, "even on a computer").
 */
export function numbersOnly(typed: string): string {
  const kept = String(typed ?? "").replace(/[^\d.,]/g, "");
  const point = kept.indexOf(".");
  return point < 0 ? kept : kept.slice(0, point + 1) + kept.slice(point + 1).replace(/\./g, "");
}

/** "900", "$1,200", "450,50" to cents, or null when it does not read as a price. */
export function readPaidCents(typed: string): number | null {
  const raw = String(typed ?? "").replace(/[$\s]/g, "").replace(/,(\d{1,2})$/, ".$1").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const cents = Math.round(Number(raw) * 100);
  return cents >= 1 && cents <= INSIDE_LIMIT.paidCents ? cents : null;
}

/**
 * A price typed in Guinean francs ("8000000", "8 000 000", "8.000.000", "8,000,000") to hundredths of a franc (the
 * server keeps every paidCents in hundredths), or null. Francs are whole: no decimals.
 */
export function readPaidGnf(typed: string): number | null {
  const raw = String(typed ?? "").replace(/GNF/i, "").replace(/[\s.,\u00a0\u202f]/g, "");
  if (!/^\d+$/.test(raw)) return null;
  const cents = Number(raw) * 100;
  return cents >= 100 && cents <= INSIDE_LIMIT.paidCentsGnf ? cents : null;
}

/** A typed price in its money (USD cents or GNF hundredths), or null. */
export function readPaidIn(typed: string, currency: PaidCurrency | undefined): number | null {
  return currency === "GNF" ? readPaidGnf(typed) : readPaidCents(typed);
}

/** A typed weight ("10", "10,5") to a tenth, or null when blank or out of range. */
export function readInsideWeight(typed: string, unit: "lb" | "kg"): number | null {
  const raw = String(typed ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(raw)) return null;
  const value = Math.round(Number(raw) * 10) / 10;
  return value >= 0.1 && value <= (unit === "kg" ? INSIDE_LIMIT.weightKg : INSIDE_LIMIT.weightLb) ? value : null;
}

/** A typed "Which one?" with spaces trimmed and collapsed ("" when blank). */
export function cleanModel(typed: unknown): string {
  return typeof typed === "string" ? typed.replace(/\s+/g, " ").trim() : "";
}

/**
 * What an air package holds, named from the pictures tapped: "Phone (iPhone 13 Pro), Clothes". A device
 * says its brand or model when typed; the "other" picture says the words typed. "" when nothing is picked.
 * The review's "What they will see" and the photo reminder both read it (never fork it); the app's twin is
 * InsideDraft.names (my_flutter_app/lib/services/package_inside.dart).
 */
export function insidePicksName(inside: InsideDraft | undefined, lang: "en" | "fr"): string {
  if (!inside) return "";
  return inside.picks.map((id) => {
    if (id === "other") return inside.otherText.trim() || INSIDE_LABELS.other[lang];
    const which = cleanModel((inside.model as Record<string, string> | undefined)?.[id]);
    return which ? `${INSIDE_LABELS[id][lang]} (${which})` : INSIDE_LABELS[id][lang];
  }).join(", ");
}

/**
 * Whether the "model" is only the price again ("1300" under a phone bought for $1,300): the old app's free box
 * (R-7GHKT, 2026-12-21). The server's modelIsPrice; read here too, for requests stored before it.
 */
export function modelIsPrice(model: string, paidCents: number): boolean {
  const bare = model.replace(/USD|GNF|dollars?|[$\s]/gi, "").replace(/[.,](\d{1,2})$/, ".$1").replace(/[.,](?=\d{3})/g, "");
  return /^\d+(\.\d{1,2})?$/.test(bare) && Math.round(Number(bare) * 100) === paidCents;
}

/** What is wrong, as the server's codes ([] when it can be sent). */
export function insideProblems(draft: InsideDraft): string[] {
  const errors: string[] = [];
  const add = (code: string) => {
    if (!errors.includes(code)) errors.push(code);
  };
  if (draft.picks.length === 0) add("inside_empty");
  for (const id of draft.picks) {
    if (!isElectronic(id)) continue;
    const typed = (draft.paid[id] ?? "").trim();
    if (!typed) add("inside_paid_required");
    else if (readPaidIn(typed, draft.currency?.[id]) === null) add("inside_paid_invalid");
    if (!isCondition(draft.condition?.[id])) add("inside_condition_required");
    if (!modelGiven(id, draft.model?.[id], readPaidIn(typed, draft.currency?.[id]))) add("inside_model_required");
    if (cleanModel(draft.model?.[id]).length > INSIDE_LIMIT.model) add("text_too_long");
  }
  if (draft.picks.includes("other") && !draft.otherText.trim()) add("inside_other_required");
  if (draft.otherText.trim().length > INSIDE_LIMIT.otherText) add("text_too_long");
  if (draft.weight.trim() && readInsideWeight(draft.weight, draft.weightUnit) === null) {
    add(draft.weightUnit === "kg" ? "weight_kg_invalid" : "weight_invalid");
  }
  return errors;
}

/** The `inside` a piece sends (picks in the order of the pictures). */
export function insidePayload(draft: InsideDraft): Inside {
  const electronics = INSIDE_ELECTRONICS.filter((id) => draft.picks.includes(id)).map((id) => {
    const model = cleanModel(draft.model?.[id]).slice(0, INSIDE_LIMIT.model);
    const gnf = draft.currency?.[id] === "GNF";
    return {
      id,
      quantity: countOf(draft, id),
      paidCents: readPaidIn(draft.paid[id] ?? "", draft.currency?.[id]) ?? 0,
      ...(gnf ? { currency: "GNF" as const } : {}),
      ...(model ? { model } : {}),
      ...(isCondition(draft.condition?.[id]) ? { condition: draft.condition[id] } : {}),
    };
  });
  const goods = INSIDE_GOODS.filter((id) => draft.picks.includes(id));
  const otherText = goods.includes("other") ? draft.otherText.replace(/\s+/g, " ").trim().slice(0, INSIDE_LIMIT.otherText) : "";
  const weight = readInsideWeight(draft.weight, draft.weightUnit);
  return {
    electronics,
    goods,
    ...(otherText ? { otherText } : {}),
    ...(weight !== null ? { weight: { value: weight, unit: draft.weightUnit } } : {}),
  };
}

function dollars(cents: number): string {
  const whole = cents % 100 === 0;
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

/** A price paid in its money: "$900", or "8,000,000 GNF" ("8 000 000 GNF" in French) - the server's paidText. */
export function paidText(row: { paidCents: number; currency?: string }, lang: "en" | "fr" = "en"): string {
  if (row.currency !== "GNF") return dollars(row.paidCents);
  const francs = String(Math.round(row.paidCents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "fr" ? " " : ",");
  return `${francs} GNF`;
}

/** A stored inside read back (from a request), or null when there is none. */
export function readInside(raw: unknown): Inside | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const electronics = (Array.isArray(row.electronics) ? row.electronics : []).flatMap((e) => {
    const item = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
    const id = item.id;
    return isInsideId(id) && isElectronic(id) && Number.isInteger(item.quantity) && Number.isInteger(item.paidCents)
      ? [{ id, quantity: item.quantity as number, paidCents: item.paidCents as number, ...(item.currency === "GNF" ? { currency: "GNF" as const } : {}), ...(cleanModel(item.model) && !modelIsPrice(cleanModel(item.model), item.paidCents as number) ? { model: cleanModel(item.model).slice(0, INSIDE_LIMIT.model) } : {}), ...(isCondition(item.condition) ? { condition: item.condition } : {}) }]
      : [];
  });
  const goods = (Array.isArray(row.goods) ? row.goods : []).filter((g): g is InsideGoodId => isInsideId(g) && !isElectronic(g));
  if (electronics.length === 0 && goods.length === 0) return null;
  const w = row.weight && typeof row.weight === "object" ? (row.weight as Record<string, unknown>) : null;
  return {
    electronics,
    goods,
    ...(typeof row.otherText === "string" && row.otherText ? { otherText: row.otherText } : {}),
    ...(w && typeof w.value === "number" ? { weight: { value: w.value, unit: w.unit === "kg" ? "kg" : "lb" } } : {}),
  };
}

/** Words that fit a phone, a tablet or several of them. */
export const CONDITION_WORDS: Record<InsideCondition, { en: string; fr: string }> = {
  new: { en: "new", fr: "état neuf" },
  used: { en: "second hand", fr: "d’occasion" },
};

/** Priced on the model, so staff are told when it is missing. */
const NEEDS_MODEL: readonly InsideElectronicId[] = ["phone", "laptop", "tablet"];

/**
 * A phone, tablet or laptop needs its brand or model (R-XNVZF, owner
 * 2026-12-21): the business prices on it. The price typed again ("1300") is
 * not a model. Other electronics may leave it empty. The server's rule.
 */
export function modelGiven(id: string, typed: string | undefined, paidCents: number | null): boolean {
  if (!NEEDS_MODEL.includes(id as InsideElectronicId)) return true;
  const model = cleanModel(typed);
  return model !== "" && !(paidCents !== null && modelIsPrice(model, paidCents));
}

/**
 * What a business reads, one line each: "2 × Phone · new · bought for $900 each ·
 * price it on value", then "Clothes, Shoes", then the weight said.
 */
export function insideLines(inside: Inside, lang: "en" | "fr"): { electronics: string[]; goods: string; weight: string } {
  const fr = lang === "fr";
  const label = (id: InsideId) => INSIDE_LABELS[id][fr ? "fr" : "en"];
  const electronics = inside.electronics.map((row) => {
    const model = row.model || (NEEDS_MODEL.includes(row.id) ? (fr ? "modèle non précisé" : "model not given") : "");
    const what = model ? `${label(row.id)} (${model})` : label(row.id);
    const state = row.condition ? ` · ${CONDITION_WORDS[row.condition][fr ? "fr" : "en"]}` : "";
    const name = `${row.quantity > 1 ? `${row.quantity} × ${what}` : what}${state}`;
    const paid = paidText(row, lang);
    return fr
      ? `${name} · acheté${row.quantity > 1 ? "s" : ""} ${paid}${row.quantity > 1 ? " chacun" : ""}`
      : `${name} · bought for ${paid}${row.quantity > 1 ? " each" : ""}`;
  });
  const goods = inside.goods.map((id) => (id === "other" && inside.otherText ? inside.otherText : label(id))).join(", ");
  const weight = inside.weight
    ? fr
      ? `Le client dit environ ${String(inside.weight.value).replace(".", ",")} ${inside.weight.unit}`
      : `Customer says about ${inside.weight.value} ${inside.weight.unit}`
    : "";
  return { electronics, goods, weight };
}

/**
 * Where a business sees what the item sells for today (owner 2026-12-19: some
 * customers write $200 for a $400 phone). Only the model goes in the search;
 * "" when there is none, or when it is a phone brand alone.
 */
export function marketPriceUrl(row: Inside["electronics"][number]): string {
  const model = (row.model ?? "").trim();
  if (!model || PHONE_BRANDS.some((brand) => brand.name.toLowerCase() === model.toLowerCase())) return "";
  return `https://www.google.com/search?q=${encodeURIComponent(`${model} ${row.condition === "used" ? "used price" : "price"}`)}`;
}
