/**
 * Cars in "Send a package" (one door: a customer sends a package, a barrel, a
 * car, or several at once, in ONE request).
 *
 * Contract with the server (submitPackageRequest): a car is a piece
 * `{kind: "car", car: {year, make, model, runs, vin?, transport?}}`, at most 3
 * per request, always priced on request (never an instant price). Every
 * business option carries `takesCars` (missing reads as false); a multi-business
 * ask must leave the car out of the businesses that do not take it.
 *
 * Pure: no Firebase, no React. Sentences built from data are produced here in
 * the page's language and rendered `data-no-translate`; fixed strings live in
 * the components and french-dom.ts.
 */

import type { Lang } from "./package-requests.ts";

/** The server's cap on cars in one request. */
export const MAX_CARS = 3;
/** The oldest model year a car may have (the server's own bound). */
export const OLDEST_CAR_YEAR = 1950;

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
};

/** The piece a car becomes in the request. */
export type CarPiece = {
  kind: "car";
  car: { year: number; make: string; model: string; runs: boolean; vin?: string; transport?: "open" | "enclosed" };
};

/** What a stored or public car piece carries, read defensively. */
export type CarDetails = { year: number; make: string; model: string; runs: boolean; vin: string; transport: CarTransport };

const text = (value: unknown, max = 200): string => String(value ?? "").trim().slice(0, max);

export function newCarLine(key: string): CarLine {
  return { key, type: "car", make: "", model: "", year: "", runs: true, vin: "", transport: "" };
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

/** What is wrong with one car, as the server's codes (`car_invalid`) plus `car_vin_invalid`. */
export function carLineProblems(line: CarLine, nowYear = new Date().getFullYear()): string[] {
  const errors: string[] = [];
  const year = Number(line.year);
  const complete =
    line.make.trim() !== "" &&
    line.model.trim() !== "" &&
    Number.isInteger(year) &&
    year >= OLDEST_CAR_YEAR &&
    year <= nowYear + 1;
  if (!complete) errors.push("car_invalid");
  if (vinProblem(line.vin)) errors.push("car_vin_invalid");
  return errors;
}

/** The car as the piece the server takes. The VIN and the transport are left out unless given. */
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
  };
}

// ---------------------------------------------------------------------------
// Which businesses take cars.
// ---------------------------------------------------------------------------

/** A business option takes cars only when the server says so (missing reads as no). */
export function optionTakesCars(option: { takesCars?: unknown } | null | undefined): boolean {
  return option?.takesCars === true;
}

/** Whether to offer the Car choice at all: at least one business here takes cars. */
export function carsOffered(options: readonly { takesCars?: unknown }[]): boolean {
  return options.some(optionTakesCars);
}

/**
 * The basket a business is shown and priced on: a business that does not take
 * cars leaves them out (its card says so). Packages are never touched.
 */
export function linesForOption<L extends { type: string }>(option: { takesCars?: unknown }, lines: readonly L[]): L[] {
  return optionTakesCars(option) ? [...lines] : lines.filter((line) => line.type !== "car");
}

/**
 * Whether a business is listed at all for this basket: a cars-only request
 * hides every business that does not take cars (it would have nothing to price).
 */
export function businessTakesBasket(option: { takesCars?: unknown }, lines: readonly { type: string }[]): boolean {
  return !carsOnly(lines) || optionTakesCars(option);
}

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
