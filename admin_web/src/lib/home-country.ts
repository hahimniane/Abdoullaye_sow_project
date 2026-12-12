import { COUNTRY_CATALOG } from "./country-catalog.ts";
import type { SearchableOption } from "./searchable-options.ts";

/**
 * The customer's home country: every country in the canonical catalog,
 * keyed by ISO alpha-2 code (what `updateCustomerProfile.homeCountryId`
 * stores). "" means none chosen.
 */
export function homeCountryOptions(lang: "en" | "fr" = "en"): SearchableOption[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([lang], { type: "region" });
  } catch {
    names = null;
  }
  return COUNTRY_CATALOG.map((country) => {
    const localized = names?.of(country.code) ?? country.name;
    return {
      label: localized,
      keywords: `${country.code} ${country.name} ${localized}`,
      value: country.code,
    };
  });
}

/** A stored value as a valid catalog code, or "" (unknown or malformed values never reach the select). */
export function cleanHomeCountryId(value: unknown) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return COUNTRY_CATALOG.some((country) => country.code === code) ? code : "";
}
