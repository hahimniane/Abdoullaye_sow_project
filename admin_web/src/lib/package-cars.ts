/**
 * Cars in "Send a package" (one door: a customer sends a package, a barrel, a
 * car, or several at once, in ONE request).
 *
 * Contract with the server (submitPackageRequest): a car is a piece
 * `{kind: "car", car: {year, make, model, runs, vin?, transport?}, photoPaths}`,
 * at most 3 per request, always priced on request (never an instant price).
 * A car needs at least one photo (owner, 2026-12-17: a request for a car that
 * does not exist rang three businesses; a real owner or buyer has a picture,
 * the seller's or the auction's counts). The server refuses a website car
 * with no photo (`car_photo_required`). Every
 * business option carries `takesCars` (missing reads as false); a multi-business
 * ask must leave the car out of the businesses that do not take it.
 *
 * Pure: no Firebase, no React. Sentences built from data are produced here in
 * the page's language and rendered `data-no-translate`; fixed strings live in
 * the components and french-dom.ts.
 */

import type { Lang, PhotoDraft } from "./package-requests.ts";

/** The server's cap on cars in one request. */
export const MAX_CARS = 3;
/** The oldest model year a car may have (the server's own bound). */
export const OLDEST_CAR_YEAR = 1950;
/** The most photos one car may carry (the server's per-piece cap). */
export const CAR_PHOTO_LIMIT = 5;

/**
 * The single switch for the one door. `true`: the customer page shows ONE
 * entry, "Send a package or a car", and car transport requests are made in it;
 * the old "Car transport" tab is hidden for NEW requests (existing transport
 * requests stay visible and manageable). `false`: the two doors as before.
 */
export const ONE_DOOR_CARS = true;

export type CarTransport = "" | "open" | "enclosed";

/** A car the customer is adding: the same fields the transport form asks, as typed. */
export type CarLine = {
  key: string;
  type: "car";
  make: string;
  model: string;
  /** The model year as a string, so the drop-down's own value is kept. */
  year: string;
  runs: boolean;
  vin: string;
  transport: CarTransport;
  /** At least one is needed before the request can go; they are uploaded at Send like any piece's photos. */
  photos: PhotoDraft[];
};

/** The piece a car becomes in the request. */
export type CarPiece = {
  kind: "car";
  car: { year: number; make: string; model: string; runs: boolean; vin?: string; transport?: "open" | "enclosed" };
  photoPaths: string[];
};

/** What a stored or public car piece carries, read defensively. */
export type CarDetails = { year: number; make: string; model: string; runs: boolean; vin: string; transport: CarTransport };

const text = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);

export function newCarLine(key: string): CarLine {
  return { key, type: "car", make: "", model: "", year: "", runs: true, vin: "", transport: "", photos: [] };
}

/** Adds a blank car unless the request already holds the most it can. */
export function addCarLine<L extends { type: string }>(lines: readonly L[], key: string): (L | CarLine)[] {
  return carCount(lines) >= MAX_CARS ? [...lines] : [...lines, newCarLine(key)];
}

export function carCount(lines: readonly { type: string }[]): number {
  return lines.filter((line) => line.type === "car").length;
}

/** Every line is a car (a cars-only request). False for an empty basket. */
export function carsOnly(lines: readonly { type: string }[]): boolean {
  return lines.length > 0 && lines.every((line) => line.type === "car");
}

/** A VIN as typed: letters and digits only, capitals, at most 17. */
export function cleanVin(typed: string): string {
  return String(typed ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17);
}

/** A VIN is 17 letters and digits, never I, O or Q. Blank is fine (it is optional). */
export function vinProblem(vin: string): boolean {
  const value = text(vin, 40).toUpperCase();
  return value !== "" && !/^[A-HJ-NPR-Z0-9]{17}$/.test(value);
}

/** The car's name: "2015 Toyota Camry" (what the server writes as the piece's description). */
export function carDescription(car: { year: string | number; make: string; model: string }): string {
  return [text(car.year, 6), text(car.make, 60), text(car.model, 80)].filter(Boolean).join(" ");
}

/** What is wrong with one car, as the server's codes (`car_invalid`, `car_photo_required`, `too_many_photos`, `photo_invalid`) plus `car_vin_invalid`. */
export function carLineProblems(line: CarLine, nowYear = new Date().getFullYear()): string[] {
  const errors: string[] = [];
  const year = Number(line.year);
  const complete =
    line.make.trim() !== "" &&
    line.make.trim().length <= 40 &&
    line.model.trim() !== "" &&
    line.model.trim().length <= 40 &&
    Number.isInteger(year) &&
    year >= OLDEST_CAR_YEAR &&
    year <= nowYear + 1;
  if (!complete) errors.push("car_invalid");
  if (vinProblem(line.vin)) errors.push("car_vin_invalid");
  if (line.photos.length === 0) errors.push("car_photo_required");
  if (line.photos.length > CAR_PHOTO_LIMIT) errors.push("too_many_photos");
  if (line.photos.some((photo) => photo.status === "error")) errors.push("photo_invalid");
  return errors;
}

/** The car as the piece the server takes. The VIN and the transport are left out unless given; the photos go as their uploaded paths. */
export function carPieceFor(line: CarLine): CarPiece {
  const vin = line.vin.trim().toUpperCase();
  return {
    kind: "car",
    car: {
      year: Number(line.year),
      make: line.make.trim(),
      model: line.model.trim(),
      runs: line.runs,
      ...(vin ? { vin } : {}),
      ...(line.transport ? { transport: line.transport } : {}),
    },
    photoPaths: line.photos.filter((photo) => photo.status === "ready" && photo.path).map((photo) => photo.path),
  };
}

// ---------------------------------------------------------------------------
// Which businesses take cars.
// ---------------------------------------------------------------------------

/** A business option takes cars only when the server says so (missing reads as no). */
export function optionTakesCars(option: { takesCars?: unknown } | null | undefined): boolean {
  return option?.takesCars === true;
}

/** A business that ships cars only (never turned on "Send a package"): it takes the cars of a basket, nothing else. */
export function optionCarsOnly(option: { carsOnly?: unknown } | null | undefined): boolean {
  return option?.carsOnly === true;
}

/**
 * Whether to offer the Car choice: at least one business here takes cars. Never
 * by air: `takesCars` is about the country, not the mode, so a business that
 * flies AND ships cars by sea would otherwise put "Add a car" on the Air page.
 */
export function carsOffered(options: readonly { takesCars?: unknown }[], mode: "sea" | "air" = "sea"): boolean {
  return mode === "sea" && options.some(optionTakesCars);
}

/**
 * The basket a business is shown and priced on: a business that does not take
 * cars leaves them out (its card says so); a business that ships cars only
 * keeps just the cars (its card says so too). Nothing else is touched.
 */
export function linesForOption<L extends { type: string }>(option: { takesCars?: unknown; carsOnly?: unknown }, lines: readonly L[]): L[] {
  if (optionCarsOnly(option)) return lines.filter((line) => line.type === "car");
  return optionTakesCars(option) ? [...lines] : lines.filter((line) => line.type !== "car");
}

/**
 * Whether a business is listed at all for this basket: a cars-only request
 * hides every business that does not take cars (it would have nothing to
 * price), and a business that ships cars only is listed only when the basket
 * holds a car.
 */
export function businessTakesBasket(option: { takesCars?: unknown; carsOnly?: unknown }, lines: readonly { type: string }[]): boolean {
  if (optionCarsOnly(option)) return carCount(lines) > 0;
  return !carsOnly(lines) || optionTakesCars(option);
}

/** How many items of the basket a business that ships cars only would leave behind (0 for any other business). */
export function packagesLeftOut(option: { carsOnly?: unknown } | null | undefined, lines: readonly { type: string }[]): number {
  return optionCarsOnly(option) ? lines.filter((line) => line.type !== "car").length : 0;
}

/**
 * A request to ONE business that ships cars only while something else is in
 * the basket: the customer must remove the other items or pick another
 * business (never dropped silently). The server's code is `packages_not_offered`.
 */
export function singleBusinessPackagesProblem(option: { carsOnly?: unknown } | null | undefined, lines: readonly { type: string }[]): string {
  return packagesLeftOut(option, lines) > 0 ? "packages_not_offered" : "";
}

/** The one notice for that case (English; french-dom.ts has the French). */
export const CARS_ONLY_NOTICE = "This business ships cars only. Remove the other items or choose another business.";

/** What a hand-over with no hours says (a business with no opening hours of its own). */
export const ARRANGE_HANDOVER_TEXT = "The business will contact you to arrange the hand-over";

/**
 * A request to ONE business that does not take cars while a car is in the
 * basket: the customer must remove the car or pick another company (the car is
 * never dropped silently). The server's code for it is `car_not_offered`.
 */
export function singleBusinessCarProblem(option: { takesCars?: unknown } | null | undefined, lines: readonly { type: string }[]): string {
  return option && carCount(lines) > 0 && !optionTakesCars(option) ? "car_not_offered" : "";
}

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

/** "1 car" / "2 cars" / "1 voiture" / "2 voitures". */
export function carsCountText(count: number, lang: Lang): string {
  if (lang === "fr") return `${count} ${count === 1 ? "voiture" : "voitures"}`;
  return `${count} ${count === 1 ? "car" : "cars"}`;
}

/**
 * "2 barrels, 1 box, 1 car": what a request holds in a few words, cars included.
 * `others` is the rest of the wording (barrels, boxes, ...) built elsewhere.
 */
export function withCarsText(others: string, cars: number, lang: Lang): string {
  if (cars <= 0) return others;
  return others ? `${others}, ${carsCountText(cars, lang)}` : carsCountText(cars, lang);
}

/** Open / enclosed in the page's language ("" when not chosen). */
export function carTransportText(transport: CarTransport, lang: Lang): string {
  if (transport === "open") return lang === "fr" ? "Transport ouvert" : "Open transport";
  if (transport === "enclosed") return lang === "fr" ? "Transport fermé" : "Enclosed transport";
  return "";
}

/** A stored or public car piece read back: null when the piece carries no car details. */
export function readCarDetails(piece: unknown): CarDetails | null {
  const row = piece && typeof piece === "object" ? (piece as Record<string, unknown>) : null;
  const car = row && row.car && typeof row.car === "object" ? (row.car as Record<string, unknown>) : null;
  if (!car) return null;
  const transport = text(car.transport, 20);
  return {
    year: Number.isInteger(Number(car.year)) ? Number(car.year) : 0,
    make: text(car.make, 60),
    model: text(car.model, 80),
    runs: car.runs !== false,
    vin: text(car.vin, 17).toUpperCase(),
    transport: transport === "open" || transport === "enclosed" ? transport : "",
  };
}

/**
 * The details under a car: "Runs and drives" / "Does not run" · "VIN ..." ·
 * "Open transport". Nothing is invented: only what the customer gave.
 */
export function carDetailLines(details: CarDetails, lang: Lang): string[] {
  const fr = lang === "fr";
  const lines = [details.runs ? (fr ? "Roule : oui" : "Runs: Yes") : fr ? "Roule : non" : "Runs: No"];
  if (details.vin) lines.push(`VIN ${details.vin}`);
  const transport = carTransportText(details.transport, lang);
  if (transport) lines.push(transport);
  return lines;
}

/** The car's name from its details, "2015 Toyota Camry" (a blank year is left out). */
export function carName(details: CarDetails): string {
  return carDescription({ year: details.year > 0 ? details.year : "", make: details.make, model: details.model });
}

/**
 * One line for a stored car piece, as a business reads it on a request card:
 * "2019 Toyota Camry · Runs: Yes · VIN ...". The card used to say only
 * "1 car" (owner, 2026-12-17: a business could not tell what car it was asked
 * about before opening the request). `description` is the server's own name
 * for the piece; the details fill it in when it is missing.
 */
export function carPieceLine(piece: { description?: string; car: CarDetails | null }, lang: Lang): string {
  const name = text(piece.description, 200) || (piece.car ? carName(piece.car) : "") || (lang === "fr" ? "Voiture" : "Car");
  return [name, ...(piece.car ? carDetailLines(piece.car, lang) : [])].join(" · ");
}

/** One line per car of the basket: "2015 Toyota Camry · Runs: Yes · VIN ..." (for the review and the sent screen). */
export function carSummaryLines(lines: readonly { type: string }[], lang: Lang): string[] {
  return (lines.filter((line): line is CarLine => line.type === "car")).map((line) => {
    const details: CarDetails = {
      year: Number(line.year) || 0,
      make: line.make,
      model: line.model,
      runs: line.runs,
      vin: line.vin.trim().toUpperCase(),
      transport: line.transport,
    };
    return [carName(details) || (lang === "fr" ? "Voiture" : "Car"), ...carDetailLines(details, lang)].join(" · ");
  });
}

/** "The car goes only to Alpha Cargo." (several asked, some do not take cars). */
export function carsGoOnlyToText(cars: number, names: readonly string[], lang: Lang): string {
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${lang === "fr" ? "et" : "and"} ${names[names.length - 1]}` : names[0] ?? "";
  if (lang === "fr") return `${cars === 1 ? "La voiture est envoyée" : "Les voitures sont envoyées"} seulement à ${list}.`;
  return `${cars === 1 ? "The car goes" : "The cars go"} only to ${list}.`;
}
