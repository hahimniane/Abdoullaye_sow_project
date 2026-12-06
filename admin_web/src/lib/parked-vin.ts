/**
 * One car, one stay at a time (owner 2026-12-06, docs/PARKED_VIN_GUARD.md).
 * The rule lives on the server (`my_flutter_app/functions/parked_vin.js`):
 * a VIN already parked at the business is refused a second, overlapping stay
 * with `details.reason === "vin_already_parked"`. This module only reads that
 * refusal and words it for the form.
 */

export type ParkedVinRefusal = {
  entryId: string;
  trackingCode: string;
  /** "YYYY-MM-DD", or "" when the record has no day. */
  parkingDate: string;
  customerName: string;
};

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/**
 * The refusal inside a callable error, or null for any other error. Reads
 * `details.reason`; the SDK prefixes the code, so the code is not relied on.
 */
export function parkedVinRefusal(error: unknown): ParkedVinRefusal | null {
  const details = record(record(error).details);
  if (details.reason !== "vin_already_parked") return null;
  return {
    entryId: str(details.existingEntryId),
    trackingCode: str(details.existingTrackingCode),
    parkingDate: str(details.existingParkingDate),
    customerName: str(details.existingCustomerName),
  };
}

/**
 * "This car is already parked: PK-XZHX99 (Abdoulaye Sow, since Dec 4, 2026).
 * Open that record instead of parking it again." Built in the page's
 * language, because it carries typed values the dictionary must not touch.
 */
export function parkedVinNotice(
  found: ParkedVinRefusal,
  formatDay: (dayKey: string, lang: "en" | "fr") => string,
  lang: "en" | "fr",
): string {
  const fr = lang === "fr";
  const code = found.trackingCode || (fr ? "sans code" : "no code");
  const parts = [
    found.customerName,
    found.parkingDate ? `${fr ? "depuis le" : "since"} ${formatDay(found.parkingDate, lang)}` : "",
  ].filter(Boolean);
  const about = parts.length > 0 ? ` (${parts.join(", ")})` : "";
  return fr
    ? `Cette voiture est déjà garée : ${code}${about}. Ouvrez ce dossier au lieu de la garer une deuxième fois.`
    : `This car is already parked: ${code}${about}. Open that record instead of parking it again.`;
}
