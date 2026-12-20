// "Tell me when you ship to my country" (docs/COUNTRY_WAITLIST.md): the
// destination picker offers every country; one nobody ships to opens a short
// form instead of the normal flow. Pure logic: the component only draws it.

import { COUNTRY_CATALOG } from "./country-catalog.ts";
import { destinationCountryOptionForRow } from "./destination-countries.ts";
import { countryName, e164, type RequestOption } from "./package-requests.ts";

type Lang = "en" | "fr";

export const WAITLIST_ITEM_KINDS = ["barrel", "packages", "car", "other"] as const;
export type WaitlistItemKind = (typeof WAITLIST_ITEM_KINDS)[number];

export const WAITLIST_KIND_LABELS: Record<WaitlistItemKind, string> = {
  barrel: "Barrel",
  packages: "Boxes or packages",
  car: "Car",
  other: "Something else",
};

export const WAITLIST_DEFAULT_FROM = "United States";
export const WAITLIST_LIMITS = { name: 80, fromText: 80 } as const;

export type WaitlistForm = {
  name: string;
  phone: string;
  fromText: string;
  itemKind: WaitlistItemKind | "";
  consent: boolean;
};

export function emptyWaitlistForm(seed: { name?: string; phone?: string } = {}): WaitlistForm {
  return {
    name: seed.name ?? "",
    phone: seed.phone ?? "",
    fromText: WAITLIST_DEFAULT_FROM,
    itemKind: "",
    consent: false,
  };
}

/** The catalog id a served destination stands for (an old spelling still maps). */
function canonicalId(country: { id: string; name: string }): string {
  const known = destinationCountryOptionForRow({ id: country.id, name: country.name });
  // "sierra_leone", "gn": another spelling of the id is still that country.
  return COUNTRY_CATALOG.find((entry) => entry.code === known.code)?.id ?? (known.id || country.id);
}

/** The catalog ids somebody ships to. */
export function servedCountryIds(options: readonly RequestOption[]): Set<string> {
  return new Set(options.map((option) => canonicalId(option.country)));
}

export type CountryChoices = {
  served: { id: string; name: string }[];
  others: { id: string; name: string }[];
};

/**
 * Every country, in two groups: where businesses ship (as the list was
 * before), then the rest alphabetically in the page's language. Served ids
 * keep the id the options carry, so the rest of the form works unchanged.
 */
export function countryChoices(
  options: readonly RequestOption[],
  lang: Lang,
  served: { id: string; name: string }[],
): CountryChoices {
  const ids = servedCountryIds(options);
  const others = COUNTRY_CATALOG.filter((entry) => !ids.has(entry.id))
    .map((entry) => ({ id: entry.id, name: countryName({ id: entry.id, name: entry.name }, lang) }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  return { served, others };
}

/**
 * "Shipping from" as a list (never free text): every country, labelled in the
 * page's language, valued by its English name so the console reads one way.
 */
export function fromCountryChoices(lang: Lang): { value: string; label: string }[] {
  return COUNTRY_CATALOG.map((entry) => ({ value: entry.name, label: countryName({ id: entry.id, name: entry.name }, lang) }))
    .sort((a, b) => a.label.localeCompare(b.label, lang));
}

/** True when a country is picked and no business ships there (any mode). */
export function needsWaitlist(options: readonly RequestOption[], countryId: string): boolean {
  if (!countryId) return false;
  if (options.some((option) => option.country.id === countryId)) return false;
  return !servedCountryIds(options).has(countryId);
}

/** The country a link (`?country=ML` or `?to=ML`, an ISO code) names in the full catalog, else "". */
export function catalogCountryForLink(search: string): string {
  const params = new URLSearchParams(search);
  const want = String(params.get("country") ?? params.get("to") ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(want)) return "";
  return COUNTRY_CATALOG.find((entry) => entry.code === want)?.id ?? "";
}

/** Only the number is asked (owner 12/19); a name already typed goes along. */
export function waitlistProblems(form: WaitlistForm): string[] {
  const errors: string[] = [];
  if (!e164(form.phone)) errors.push("phone_invalid");
  if (!form.consent) errors.push("consent_required");
  if (form.name.trim().length > WAITLIST_LIMITS.name || form.fromText.trim().length > WAITLIST_LIMITS.fromText) {
    errors.push("text_too_long");
  }
  return errors;
}

export const WAITLIST_MESSAGES: Record<string, string> = {
  country_invalid: "Choose a country.",
  name_required: "Enter your name.",
  phone_invalid: "Enter your WhatsApp number with its country code.",
  item_kind_invalid: "Choose what you are sending.",
  consent_required: "Tick the box so we can message you on WhatsApp.",
  text_too_long: "One of the answers is too long.",
  rate_limited: "Too many tries. Wait a little and try again.",
  generic: "We could not save that. Check your connection and try again.",
};

export function waitlistPayload(countryId: string, form: WaitlistForm, lang: Lang) {
  return {
    countryId,
    name: form.name.trim().slice(0, WAITLIST_LIMITS.name),
    phone: e164(form.phone),
    fromText: form.fromText.trim().slice(0, WAITLIST_LIMITS.fromText) || WAITLIST_DEFAULT_FROM,
    itemKind: form.itemKind,
    consent: form.consent === true,
    lang,
    source: "web" as const,
  };
}

export type WaitlistFailure = { kind: "served" } | { kind: "error"; message: string };

/** What a refusal of joinCountryWaitlist means for the screen. */
export function waitlistFailure(error: unknown): WaitlistFailure {
  const record = (error && typeof error === "object" ? error : {}) as { code?: unknown; details?: unknown };
  const details = (record.details && typeof record.details === "object" ? record.details : {}) as { reason?: unknown };
  const reason = typeof details.reason === "string" ? details.reason : "";
  if (reason === "country_served") return { kind: "served" };
  const code = typeof record.code === "string" ? record.code : "";
  if (WAITLIST_MESSAGES[reason]) return { kind: "error", message: WAITLIST_MESSAGES[reason] };
  if (code === "functions/resource-exhausted") return { kind: "error", message: WAITLIST_MESSAGES.rate_limited };
  return { kind: "error", message: WAITLIST_MESSAGES.generic };
}
