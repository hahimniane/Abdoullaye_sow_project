/**
 * The make / model / year lists on the customer's request form. The catalog
 * itself (`car-catalog.ts`, ported from the mobile app) is shared with other
 * features and is NOT edited here: this file only filters what this form
 * offers, adds the common makes the catalog lacks, and gives every list a way
 * out ("Other (type it)") so no customer is stuck.
 */

/** The value of the "Other (type it)" option (never a make or model name). */
export const OTHER_VALUE = "__other__";
/** The longest make or model the server accepts (package_requests.js LIMIT.CAR_TEXT). */
export const CAR_TEXT_MAX = 40;
/** The oldest year this form offers (the server accepts back to 1950). */
export const FORM_OLDEST_YEAR = 1960;

/** Makes nobody ships to West Africa from here; hidden on this form only. */
export const HIDDEN_MAKES: readonly string[] = ["Wolseley", "Zil", "Packard", "Moskvitch", "Iran Khodro", "Hima (Huawei/Changan)"];
/** Models of the catalog that are not cars a customer sends (1930s-40s codes), per make. */
export const HIDDEN_MODELS: Readonly<Record<string, readonly string[]>> = { Toyota: ["AA", "AB", "AC"] };
/** Common makes the catalog lacks; their models are typed ("Other"). */
export const EXTRA_MAKES: readonly string[] = ["Peugeot", "Tata", "Mahindra", "Daihatsu", "Hino", "Scion"];

const sortNames = (names: Iterable<string>) => Array.from(new Set(names)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

export function formMakes(catalogMakes: readonly string[]): string[] {
  const hidden = new Set(HIDDEN_MAKES.map((m) => m.toLowerCase()));
  const kept = catalogMakes.filter((make) => !hidden.has(make.toLowerCase()));
  const lower = new Set(kept.map((m) => m.toLowerCase()));
  return sortNames([...kept, ...EXTRA_MAKES.filter((m) => !lower.has(m.toLowerCase()))]);
}

export function formModels(make: string, catalogModels: readonly string[]): string[] {
  const hidden = new Set((HIDDEN_MODELS[make] ?? []).map((m) => m.toLowerCase()));
  return catalogModels.filter((model) => !hidden.has(model.toLowerCase()));
}

/** Every year from next year back to 1960 (a model's catalog range is a hint, never a wall). */
export function formYears(nowYear: number): string[] {
  const years: string[] = [];
  for (let year = nowYear + 1; year >= FORM_OLDEST_YEAR; year -= 1) years.push(String(year));
  return years;
}

/** What a typed make or model is stored as: trimmed, one space between words, at most 40 characters. */
export function cleanOther(value: string): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, CAR_TEXT_MAX);
}

/** A typed value as the user is typing it (spaces kept inside, capped at 40). */
export function typingOther(value: string): string {
  return String(value ?? "").replace(/\s{2,}/g, " ").replace(/^\s+/, "").slice(0, CAR_TEXT_MAX);
}

/** Whether a stored make / model is one the lists offer (else the field shows as "Other"). */
export function isListed(value: string, offered: readonly string[]): boolean {
  const target = String(value ?? "").trim().toLowerCase();
  return target !== "" && offered.some((name) => name.toLowerCase() === target);
}

/**
 * Whether a make / model field shows "Other (type it)". The customer's own pick (`picked`, null until they
 * touch the list) wins. Otherwise a stored value is "Other" only once the lists have loaded and do not offer
 * it: before then nothing can be told, and a draft restored on a reload must keep its listed "Toyota" /
 * "Corolla" (12/30 bug: the card decided while the catalog was still empty and froze both as Other).
 */
export function showsOther(value: string, offered: readonly string[], listsReady: boolean, picked: boolean | null): boolean {
  if (picked !== null) return picked;
  return listsReady && String(value ?? "").trim() !== "" && !isListed(value, offered);
}

/** Which of a car's three fields are empty, for the red outline and the message of that field. */
export function emptyCarFields(car: { make: string; model: string; year: string }): { make: boolean; model: boolean; year: boolean } {
  return { make: cleanOther(car.make) === "", model: cleanOther(car.model) === "", year: String(car.year ?? "").trim() === "" };
}

/** The helper under a list that cannot be used yet. */
export function chooseFirstText(field: "model" | "year", lang: "en" | "fr"): string {
  if (field === "model") return lang === "fr" ? "Choisissez d’abord la marque" : "Choose the make first";
  return lang === "fr" ? "Choisissez d’abord le modèle" : "Choose the model first";
}
