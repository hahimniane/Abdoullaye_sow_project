// The first three screens of "Send a package", where most visitors stopped
// (PostHog, 12/2026): big country buttons, a barrel already in the basket from
// the barrel link, and one tap on "Bring it in" / "Collect from me" moving on.
// Pure rules only: components/package-request-form.tsx draws them.

import { countryFlag } from "./calling-code-catalog.ts";
import { catalogCountryForLink } from "./country-waitlist.ts";
import { destinationCountryOptionForRow } from "./destination-countries.ts";
import { linkedCountryId, type Handoff, type RequestOption } from "./package-requests.ts";
import { handoffProblems, type BasketLine } from "./package-compare.ts";

/** How many big country buttons at most; every country stays in the "Another country" list below them. */
export const QUICK_COUNTRY_MAX = 6;

export type QuickCountry = { id: string; name: string; flag: string };

/**
 * The big country buttons: the countries businesses ship to right now, in the
 * order the country list already shows them (the served group of
 * `countryChoices`), each with its flag. Never a hardcoded list.
 */
export function quickCountries(served: readonly { id: string; name: string }[], max = QUICK_COUNTRY_MAX): QuickCountry[] {
  return served.slice(0, Math.max(0, max)).map((country) => ({
    id: country.id,
    name: country.name,
    flag: countryFlag(destinationCountryOptionForRow({ id: country.id, name: country.name }).code),
  }));
}

/**
 * The country a link opens the form on: `?to=GN` when a business ships there
 * (the option's own id), else, on the general form, any country of the full
 * catalog (`?to=` or `?country=`), which opens its waiting list. "" for none.
 */
export function linkedStartCountry(search: string, options: readonly RequestOption[], viaBusiness: boolean): string {
  return linkedCountryId(search, options) || (viaBusiness ? "" : catalogCountryForLink(search));
}

/** The visitor came from the barrel link (`?service=barrel`), the public site's "Send a barrel". */
export function cameFromBarrelLink(search: string): boolean {
  return new URLSearchParams(search).get("service") === "barrel";
}

/**
 * The starting barrel on the items screen, for a visitor from the barrel link:
 *  - "add": put one barrel in the basket (it is empty and barrels are offered);
 *  - "wait": barrels are not offered on this route (Air): keep the wish for a later Sea basket;
 *  - "skip": never (not from the barrel link, or the customer already has something in the basket).
 * The form asks once: after "add" or "skip" it never adds one again, so a removed barrel stays removed.
 */
export function startingBarrel(input: { fromBarrelLink: boolean; barrelOffered: boolean; lines: readonly BasketLine[] }): "add" | "wait" | "skip" {
  if (!input.fromBarrelLink) return "skip";
  if (input.lines.length > 0) return "skip";
  return input.barrelOffered ? "add" : "wait";
}

/**
 * A tap on "Bring it in" or "Collect from me": "go" moves on at once (like the
 * Sea / Air photo buttons); "stay" when Collect still needs its pickup address
 * on this same screen (Continue then moves on once it is there).
 */
export function handoffTap(handoff: Handoff, pickupAddress: string): "go" | "stay" {
  return handoffProblems({ handoff, pickupAddress }).length === 0 ? "go" : "stay";
}

/**
 * The country already chosen, shown alone with its flag once picked (owner 12/19: the other
 * buttons and "Another country" under a chosen country made people think they still had to
 * choose). Looks in the served countries first, then the full catalog. null when none is chosen.
 */
export function chosenCountry(
  countryId: string,
  served: readonly { id: string; name: string }[],
  others: readonly { id: string; name: string }[],
): QuickCountry | null {
  if (!countryId) return null;
  const row = served.find((c) => c.id === countryId) ?? others.find((c) => c.id === countryId);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    flag: countryFlag(destinationCountryOptionForRow({ id: row.id, name: row.name }).code),
  };
}
