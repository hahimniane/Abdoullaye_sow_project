// Pure logic for the search-first address entry (docs/ADDRESS_ENTRY.md).
// No React, no Firebase: the component calls these so the row mapping, the
// session token and the keyboard rules can be unit-tested.

import { cleanAddressPart, type StructuredAddress } from "./address-fields.ts";

export const MIN_QUERY_LENGTH = 3;
export const SEARCH_PAUSE_MS = 250;
export const MAX_PREDICTIONS = 6;
export const US_COUNTRY_NAME = "United States";

/** One row of the fast `suggestPickupAddresses` answer. */
export type AddressPrediction = {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  /** Present only when an older server answered with full parts. */
  streetLine?: string;
  postalCode?: string;
  /** The whole server row, so an old full answer can be used as the pick. */
  source: Record<string, unknown>;
};

export type AddressRow =
  | { kind: "locate" }
  | { kind: "prediction"; prediction: AddressPrediction }
  | { kind: "manual" };

/** Suggestions start after 3 characters. */
export function shouldSearch(query: string): boolean {
  return cleanAddressPart(query).length >= MIN_QUERY_LENGTH;
}

/**
 * Cleans the server answer into at most six rows. An older server (no fast
 * mode) sends only `description`; the bold line is then its first segment.
 */
export function normalizePredictions(raw: unknown): AddressPrediction[] {
  if (!Array.isArray(raw)) return [];
  const rows: AddressPrediction[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const source = item as Record<string, unknown>;
    const placeId = cleanAddressPart(source.placeId);
    const description = cleanAddressPart(source.description);
    if (!placeId || !description || seen.has(placeId)) continue;
    seen.add(placeId);
    const comma = description.indexOf(",");
    const mainText =
      cleanAddressPart(source.mainText) ||
      (comma > 0 ? description.slice(0, comma).trim() : description);
    const secondaryText =
      cleanAddressPart(source.secondaryText) ||
      (comma > 0 ? description.slice(comma + 1).trim() : "");
    rows.push({
      placeId,
      description,
      mainText,
      secondaryText,
      streetLine: cleanAddressPart(source.streetLine) || undefined,
      postalCode: cleanAddressPart(source.postalCode) || undefined,
      source,
    });
    if (rows.length >= MAX_PREDICTIONS) break;
  }
  return rows;
}

/**
 * The list the customer sees: "Use my current location" first (only when the
 * caller supports it), the suggestions, then "Enter the address yourself".
 */
export function buildRows(
  predictions: AddressPrediction[],
  options: { locate?: boolean; manual?: boolean } = {},
): AddressRow[] {
  const rows: AddressRow[] = [];
  if (options.locate) rows.push({ kind: "locate" });
  for (const prediction of predictions) {
    rows.push({ kind: "prediction", prediction });
  }
  if (options.manual !== false) rows.push({ kind: "manual" });
  return rows;
}

/** An older server already sent the parts, so no details call is needed. */
export function predictionHasParts(prediction: AddressPrediction): boolean {
  return Boolean(prediction.streetLine && prediction.postalCode);
}

/** A fresh Places session token: one per search, a new one after a pick. */
export function newSessionToken(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } })
    .crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export type RowKey = "ArrowDown" | "ArrowUp" | "Home" | "End";

/** Next highlighted row for an arrow key; arrows wrap, -1 means none. */
export function moveActive(
  current: number,
  key: RowKey,
  count: number,
): number {
  if (count <= 0) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown") return current < 0 || current >= count - 1 ? 0 : current + 1;
  return current <= 0 ? count - 1 : current - 1;
}

/** ZIP keeps digits only, at most five. */
export function normalizeZip(value: string): string {
  return String(value ?? "").replace(/\D/g, "").slice(0, 5);
}

export function zipIsValid(value: string): boolean {
  return /^\d{5}$/.test(cleanAddressPart(value));
}

/** Lines of the confirmed card: bold street, then "Bronx, NY 10467". */
export function confirmedCardLines(address: Partial<StructuredAddress>): {
  title: string;
  subtitle: string;
} {
  const city = cleanAddressPart(address.city);
  const regionZip = [cleanAddressPart(address.state), cleanAddressPart(address.postalCode)]
    .filter(Boolean)
    .join(" ");
  return {
    title: cleanAddressPart(address.streetLine),
    subtitle: [city, regionZip].filter(Boolean).join(", "),
  };
}

/** True once there is enough to show the confirmed card. */
export function isConfirmed(address: Partial<StructuredAddress>): boolean {
  return Boolean(
    cleanAddressPart(address.streetLine) &&
      cleanAddressPart(address.city) &&
      cleanAddressPart(address.state),
  );
}

export type DetailsFailure = "needs_number" | "not_found" | "other";

/** Reads the refusal codes of `pickupAddressDetails` (spec section 1). */
export function detailsFailureKind(error: unknown): DetailsFailure {
  const source = (error ?? {}) as { code?: unknown; message?: unknown; details?: unknown };
  const text = [source.code, source.message, JSON.stringify(source.details ?? "")]
    .map((part) => String(part ?? ""))
    .join(" ");
  if (text.includes("address_needs_number")) return "needs_number";
  if (text.includes("address_not_found")) return "not_found";
  return "other";
}

export type LocateFailure = "denied" | "no_position" | "not_found" | "other";

/**
 * Why "Use where I am now" failed: the browser said no (GeolocationPositionError
 * code 1), it could not get a position (code 2 / 3, or no geolocation at all),
 * or the server found no building there.
 */
export function locateFailureKind(error: unknown): LocateFailure {
  const source = (error ?? {}) as { code?: unknown; message?: unknown; details?: unknown };
  if (source.code === 1) return "denied";
  if (source.code === 2 || source.code === 3 || source.code === "unsupported") return "no_position";
  const text = [source.code, source.message, JSON.stringify(source.details ?? "")]
    .map((part) => String(part ?? ""))
    .join(" ");
  if (text.includes("address_not_found") || text.includes("address_needs_number")) return "not_found";
  return "other";
}

/** Plain words for each failure; French lives in french-dom.ts. */
export const LOCATE_FAILURE_TEXT: Record<LocateFailure, string> = {
  denied: "Your browser did not share where you are. Type the address below.",
  no_position: "We could not find where you are. Type the address below.",
  not_found: "We could not find a street address here. Type it below.",
  other: "Something went wrong. Type the address below.",
};

/**
 * Forces the country the screen shows. US-only entry always carries
 * "United States" so the composed line the pricing callables read is complete.
 */
export function withCountry(
  address: StructuredAddress,
  allowOtherCountries: boolean,
): StructuredAddress {
  if (allowOtherCountries) return address;
  // An empty address stays empty, so the composed line is not just a country.
  const empty = [
    address.streetLine,
    address.apartment,
    address.city,
    address.state,
    address.postalCode,
  ].every((part) => !cleanAddressPart(part));
  return { ...address, country: empty ? "" : US_COUNTRY_NAME };
}
