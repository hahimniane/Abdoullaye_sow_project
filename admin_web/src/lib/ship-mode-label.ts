/**
 * The big Sea / Air label a business sees on every request
 * (docs/REQUEST_REMINDERS.md §3): a company that does both never misreads
 * which way a request travels.
 *
 * Pure: no Firebase, no React. The label itself is `ShipModeLabel` in
 * components/business/ships-by.tsx; French comes from french-dom.ts
 * ("SEA" -> "MER", "AIR" -> "AVION", and the aria-labels).
 */
import type { PackageShipMode } from "./package-proof.ts";

type Row = Record<string, unknown>;

const asRow = (value: unknown): Row => (value && typeof value === "object" ? (value as Row) : {});

/**
 * How a request travels: `shipMode: "air"` is air, anything else (missing,
 * "sea", junk) is sea. A Guinea -> USA request (`direction: "to_us"`) only
 * ever flies.
 */
export function requestTravelMode(row: unknown): PackageShipMode {
  const r = asRow(row);
  if (r.direction === "to_us") return "air";
  return r.shipMode === "air" ? "air" : "sea";
}

/** The words of the label (English; french-dom.ts turns them into French). */
export const SHIP_MODE_LABEL: Record<PackageShipMode, { text: string; aria: string }> = {
  sea: { text: "SEA", aria: "Travels by sea" },
  air: { text: "AIR", aria: "Travels by air" },
};

/**
 * The French words, for pages marked data-no-translate (french-dom.ts skips
 * them): the Laawol admin "Laawol handles it" page. Same words as the
 * french-dom.ts entries.
 */
export const SHIP_MODE_LABEL_FR: Record<PackageShipMode, { text: string; aria: string }> = {
  sea: { text: "MER", aria: "Voyage par bateau" },
  air: { text: "AVION", aria: "Voyage par avion" },
};

/** The label's words in a language: English unless `lang` is "fr". */
export function shipModeWords(mode: PackageShipMode, lang?: "en" | "fr"): { text: string; aria: string } {
  return (lang === "fr" ? SHIP_MODE_LABEL_FR : SHIP_MODE_LABEL)[mode === "air" ? "air" : "sea"];
}
