// "Sea or Air?" is always asked, and a mode nobody offers to that country says
// so and offers a way out (docs/SHIP_MODE_CHOICE.md). Pure logic: the form only
// draws it. Seen 2026-12-16: a customer who wanted Air picked a country nobody
// flies to, was never shown the choice, and landed at a sea business.

import { destinationCountryOptionForRow } from "./destination-countries.ts";
import { modeOptions, type ShipMode } from "./package-compare.ts";
import { countryName, type RequestOption } from "./package-requests.ts";

type Lang = "en" | "fr";

/**
 * Land neighbours, by catalog id. A CURATED list (West Africa, where Laawol's
 * businesses ship): it only decides which nearby country is suggested, and a
 * suggestion is shown only when a business really ships there by that mode.
 */
export const NEARBY_COUNTRIES: Readonly<Record<string, readonly string[]>> = {
  "benin": ["togo", "nigeria", "burkina-faso", "niger"],
  "burkina-faso": ["mali", "niger", "benin", "togo", "ghana", "c-te-d-ivoire"],
  "c-te-d-ivoire": ["liberia", "guinea", "mali", "burkina-faso", "ghana"],
  "gambia": ["senegal"],
  "ghana": ["c-te-d-ivoire", "burkina-faso", "togo"],
  "guinea": ["sierra-leone", "liberia", "guinea-bissau", "senegal", "mali", "c-te-d-ivoire"],
  "guinea-bissau": ["senegal", "guinea"],
  "liberia": ["sierra-leone", "guinea", "c-te-d-ivoire"],
  "mali": ["senegal", "guinea", "c-te-d-ivoire", "burkina-faso", "niger", "mauritania"],
  "mauritania": ["senegal", "mali"],
  "niger": ["nigeria", "benin", "burkina-faso", "mali"],
  "nigeria": ["benin", "niger"],
  "senegal": ["gambia", "guinea-bissau", "guinea", "mali", "mauritania"],
  "sierra-leone": ["guinea", "liberia"],
  "togo": ["ghana", "benin", "burkina-faso"],
};

/** At most this many nearby countries are suggested. */
export const NEARBY_LIMIT = 2;

function canonicalId(country: { id: string; name: string }): string {
  return destinationCountryOptionForRow({ id: country.id, name: country.name }).id || country.id;
}

export type ModeGap = {
  /** The mode the customer asked for, which nobody offers to this country. */
  mode: ShipMode;
  /** The other mode, when a business offers it to this country; else "". */
  otherMode: ShipMode | "";
  /** Nearby countries a business ships to by the asked mode (ids as the options carry them). */
  nearby: { id: string; name: string }[];
};

/**
 * What to say when the customer's mode is not offered to their country: null
 * when it is offered (or nothing is chosen yet).
 */
export function modeGap(options: readonly RequestOption[], countryId: string, wanted: ShipMode | "", lang: Lang): ModeGap | null {
  if (!countryId || !wanted) return null;
  if (modeOptions(options, countryId, wanted).length > 0) return null;
  const other: ShipMode = wanted === "air" ? "sea" : "air";
  const here = options.find((option) => option.country.id === countryId);
  const neighbours = NEARBY_COUNTRIES[here ? canonicalId(here.country) : countryId] ?? [];
  const nearby = new Map<string, { id: string; name: string; rank: number }>();
  for (const option of options) {
    if (wanted === "air" ? option.shipsByAir !== true : option.shipsBySea === false) continue;
    const rank = neighbours.indexOf(canonicalId(option.country));
    if (rank < 0 || option.country.id === countryId) continue;
    if (!nearby.has(option.country.id)) nearby.set(option.country.id, { id: option.country.id, name: countryName(option.country, lang), rank });
  }
  return {
    mode: wanted,
    otherMode: modeOptions(options, countryId, other).length > 0 ? other : "",
    nearby: [...nearby.values()].sort((a, b) => a.rank - b.rank).slice(0, NEARBY_LIMIT).map(({ id, name }) => ({ id, name })),
  };
}

/** Whether the form asks "Sea or Air?" for this country: always, except on a business's own link that offers one mode. */
export function modeIsAsked(input: { countryId: string; waiting: boolean; viaBusiness: boolean; airOffered: boolean; seaOffered: boolean }): boolean {
  if (!input.countryId || input.waiting) return false;
  return input.viaBusiness ? input.airOffered && input.seaOffered : input.airOffered || input.seaOffered;
}

/**
 * What a tap on the "Sea" or "Air" button does. The two are big photo buttons
 * (owner, 2026-12-16: most customers do not read well, so the picture is the
 * button): one tap answers the question AND moves on when a business offers
 * that mode there; otherwise the way out is shown and the customer stays.
 */
export function modeTap(options: readonly RequestOption[], countryId: string, mode: ShipMode): "go" | "gap" {
  return countryId !== "" && modeOptions(options, countryId, mode).length > 0 ? "go" : "gap";
}

/** The mode a country change keeps: the customer's own pick when it is offered there, else the country's start mode. */
export function modeAfterCountry(options: readonly RequestOption[], countryId: string, wanted: ShipMode | "", start: ShipMode): ShipMode {
  return wanted && modeOptions(options, countryId, wanted).length > 0 ? wanted : start;
}

// ---------------------------------------------------------------------------
// Words (both languages; shown with data-no-translate because they carry names).
// ---------------------------------------------------------------------------

// The owner's wording (2026-12-16): never "nobody ships there" - Laawol is
// talking to businesses for these routes, so it says it is still vetting them.
export function gapTitle(mode: ShipMode, country: string, lang: Lang): string {
  if (lang === "fr") {
    return mode === "air"
      ? `${country} : nous vérifions encore les entreprises qui y envoient par avion.`
      : `${country} : nous vérifions encore les entreprises qui y envoient par mer.`;
  }
  return mode === "air"
    ? `We are still vetting businesses that fly to ${country}.`
    : `We are still vetting businesses that ship by sea to ${country}.`;
}

/** The one big word on each photo button: the thing in the picture. */
export function travelWord(mode: ShipMode, lang: Lang): string {
  if (lang === "fr") return mode === "air" ? "Avion" : "Bateau";
  return mode === "air" ? "Air" : "Sea";
}

export function nearbyLabel(mode: ShipMode, country: string, lang: Lang): string {
  if (lang === "fr") return mode === "air" ? `Envoyer par avion vers un pays voisin : ${country}` : `Envoyer par mer vers un pays voisin : ${country}`;
  return mode === "air" ? `Fly it to ${country} instead` : `Ship it by sea to ${country} instead`;
}

export function nearbyNote(country: string, lang: Lang): string {
  if (lang === "fr") return `Le colis arrive dans ce pays (${country}). Votre destinataire le récupère là-bas.`;
  return `It arrives in ${country}. Your receiver collects it there.`;
}

export function otherModeLabel(other: ShipMode, country: string, lang: Lang): string {
  if (lang === "fr") return other === "air" ? `Envoyer par avion : ${country}` : `Envoyer par mer : ${country}`;
  return other === "air" ? `Send it by air to ${country}` : `Send it by sea to ${country}`;
}
