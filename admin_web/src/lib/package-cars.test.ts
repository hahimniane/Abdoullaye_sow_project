import assert from "node:assert/strict";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import { askPayload } from "./package-ask-form.ts";
import {
  CAR_PHOTO_LIMIT,
  MAX_CARS,
  ONE_DOOR_CARS,
  addCarLine,
  carCount,
  carDescription,
  carDetailLines,
  carLineProblems,
  carPieceFor,
  carPieceLine,
  carSummaryLines,
  carsCountText,
  carsGoOnlyToText,
  carsOffered,
  carsOnly,
  cleanVin,
  newCarLine,
  readCarDetails,
  singleBusinessCarProblem,
  singleBusinessPackagesProblem,
  packagesLeftOut,
  businessTakesBasket,
  linesForOption,
  CARS_ONLY_NOTICE,
  vinProblem,
  withCarsText,
  type CarLine,
} from "./package-cars.ts";
import {
  addCar,
  arrangesHandover,
  arrangeHandoverText,
  requestPlanText,
  whenProblems,
  compareRows,
  emptySendDraft,
  itemsProblems,
  photosStillUploading,
  piecesFor,
  setBarrelQuantity,
  submitPayload,
  visibleRows,
  type BasketLine,
} from "./package-compare.ts";
import { pieceSummaryText } from "./line-pieces.ts";
import { pieceKindLabel } from "./piece-drafts.ts";
import { REQUEST_ERROR_MESSAGES, REQUEST_ERROR_STEP, requestPieces, type RequestOption } from "./package-requests.ts";

const NO_DEPARTURE = { dateKey: "", source: "none" as const, approximate: false };
const WEEK = {
  mon: { open: true, from: "09:00", to: "18:00" },
  tue: { open: true, from: "09:00", to: "18:00" },
  wed: { open: true, from: "09:00", to: "18:00" },
  thu: { open: true, from: "09:00", to: "18:00" },
  fri: { open: true, from: "09:00", to: "18:00" },
  sat: { open: true, from: "10:00", to: "14:00" },
  sun: { open: false, from: "09:00", to: "18:00" },
};

function option(extra: Partial<RequestOption> & { businessId: string; businessName: string }): RequestOption {
  return {
    businessPhone: "+16465550199",
    profileImageUrl: "",
    slug: extra.businessId,
    country: { id: "guinea", name: "Guinea" },
    barrelPriceCents: 15000,
    cardBarrelBooking: false,
    bringIn: { available: true, locations: [{ id: "bronx", label: "Bronx", address: "410 E 138th St", hours: WEEK }] },
    collect: { available: false, areas: "" },
    timeZone: "America/New_York",
    routes: { sea: null, air: null },
    departures: { sea: NO_DEPARTURE, air: NO_DEPARTURE },
    ...extra,
  };
}

const CARS = option({ businessId: "cars", businessName: "Cars & Cargo", takesCars: true });
const PACKAGES = option({ businessId: "pkg", businessName: "Packages Only" });
const OLDER = option({ businessId: "old", businessName: "Older Server", takesCars: undefined });

const PHOTO = { key: "ph-1", path: "packageRequestPhotos/cars/u1/a.jpg", previewUrl: "blob:a", status: "ready" as const };

/** A complete car: make, model, year and its one needed photo. */
function car(extra: Partial<CarLine> = {}): CarLine {
  return { ...newCarLine("car-1"), make: "Toyota", model: "Camry", year: "2015", photos: [PHOTO], ...extra };
}

const draftWith = (lines: BasketLine[]) => ({ ...emptySendDraft(), countryId: "guinea", handoff: "bring_in" as const, lines });
const rowsFor = (lines: BasketLine[], options: RequestOption[]) =>
  compareRows(options, { countryId: "guinea", mode: "sea", lines, handoff: "bring_in", quotes: [] });

test("one door is on", () => {
  assert.equal(ONE_DOOR_CARS, true);
});

test("a car needs make, model and a real year", () => {
  assert.deepEqual(carLineProblems(car(), 2026), []);
  assert.deepEqual(carLineProblems(car({ make: "" }), 2026), ["car_invalid"]);
  assert.deepEqual(carLineProblems(car({ model: " " }), 2026), ["car_invalid"]);
  assert.deepEqual(carLineProblems(car({ year: "" }), 2026), ["car_invalid"]);
  assert.deepEqual(carLineProblems(car({ year: "1949" }), 2026), ["car_invalid"]);
  assert.deepEqual(carLineProblems(car({ year: "1950" }), 2026), []);
  assert.deepEqual(carLineProblems(car({ year: "2028" }), 2026), ["car_invalid"]);
  assert.deepEqual(carLineProblems(car({ year: "2027" }), 2026), []);
});

test("a VIN is 17 letters and digits without I, O or Q, and optional", () => {
  assert.equal(vinProblem(""), false);
  assert.equal(vinProblem("1HGCM82633A004352"), false);
  assert.equal(vinProblem("1hgcm82633a004352"), false);
  assert.equal(vinProblem("1HGCM82633A00435"), true, "16 characters");
  assert.equal(vinProblem("1HGCM82633A0043521"), true, "18 characters");
  for (const bad of ["I", "O", "Q"]) assert.equal(vinProblem(`1HGCM82633A00435${bad}`), true, bad);
  assert.equal(vinProblem("1HGCM82633A00435!"), true);
  assert.deepEqual(carLineProblems(car({ vin: "1HGCM82633A00435O" }), 2026), ["car_vin_invalid"]);
  assert.equal(cleanVin("1hg-cm 8263 3a004352zz"), "1HGCM82633A004352");
});

test("a car piece carries what the server takes, VIN and transport only when given", () => {
  assert.deepEqual(carPieceFor(car()), { kind: "car", car: { year: 2015, make: "Toyota", model: "Camry", runs: true }, photoPaths: [PHOTO.path] });
  assert.deepEqual(carPieceFor(car({ runs: false, vin: "1hgcm82633a004352", transport: "enclosed" })), {
    kind: "car",
    car: { year: 2015, make: "Toyota", model: "Camry", runs: false, vin: "1HGCM82633A004352", transport: "enclosed" },
    photoPaths: [PHOTO.path],
  });
  assert.equal(carDescription(car()), "2015 Toyota Camry");
});

// Owner, 2026-12-17: a request for a car that did not exist rang three businesses. A car needs one photo.
test("a car needs at least one photo before it can be sent", () => {
  assert.deepEqual(carLineProblems(newCarLine("c"), 2026), ["car_invalid", "car_photo_required"], "a new car starts with no photo");
  assert.deepEqual(carLineProblems(car({ photos: [] }), 2026), ["car_photo_required"]);
  assert.deepEqual(carLineProblems(car({ photos: [PHOTO] }), 2026), []);
  const five = Array.from({ length: CAR_PHOTO_LIMIT }, (_, i) => ({ ...PHOTO, key: `ph-${i}` }));
  assert.deepEqual(carLineProblems(car({ photos: five }), 2026), []);
  assert.deepEqual(carLineProblems(car({ photos: [...five, { ...PHOTO, key: "ph-x" }] }), 2026), ["too_many_photos"]);
  assert.deepEqual(carLineProblems(car({ photos: [{ ...PHOTO, status: "error" }] }), 2026), ["photo_invalid"], "a photo that did not upload does not count as sent");
  assert.deepEqual(itemsProblems([car({ photos: [] })]), ["car_photo_required"], "the items step stops on it");
  assert.equal(REQUEST_ERROR_STEP.car_photo_required, "items");
  assert.equal(typeof REQUEST_ERROR_MESSAGES.car_photo_required, "string");
});

test("a car's photos travel as their uploaded paths; one still uploading or failed is left out", () => {
  const photos = [PHOTO, { ...PHOTO, key: "ph-2", path: "", status: "uploading" as const }, { ...PHOTO, key: "ph-3", path: "x", status: "error" as const }];
  assert.deepEqual(carPieceFor(car({ photos })).photoPaths, [PHOTO.path]);
  assert.equal(photosStillUploading([car({ photos })]), true);
  assert.equal(photosStillUploading([car()]), false);
});

test("a request card names the car, not just \"1 car\"", () => {
  const details = readCarDetails({ kind: "car", car: { year: 2019, make: "Toyota", model: "Camry", runs: false, vin: "1HGCM82633A004352" } });
  assert.equal(carPieceLine({ description: "2019 Toyota Camry", car: details }, "en"), "2019 Toyota Camry · Runs: No · VIN 1HGCM82633A004352");
  assert.equal(carPieceLine({ description: "", car: details }, "fr"), "2019 Toyota Camry · Roule : non · VIN 1HGCM82633A004352");
  assert.equal(carPieceLine({ description: "", car: null }, "en"), "Car");
  assert.equal(carPieceLine({ car: null }, "fr"), "Voiture");
});

test("at most 3 cars; the basket shows the limit to the server too", () => {
  let lines: { type: string }[] = [];
  for (let i = 0; i < 5; i++) lines = addCarLine(lines, `c${i}`);
  assert.equal(carCount(lines), MAX_CARS);
  const four = [car({ key: "a" }), car({ key: "b" }), car({ key: "c" }), car({ key: "d" })];
  assert.ok(itemsProblems(four).includes("too_many_cars"));
  assert.ok(REQUEST_ERROR_MESSAGES.too_many_cars && REQUEST_ERROR_MESSAGES.car_invalid && REQUEST_ERROR_MESSAGES.car_not_offered);
  assert.equal(REQUEST_ERROR_STEP.car_not_offered, "items");
});

test("the items step reports an unfinished car and does not count it as a barrel", () => {
  assert.ok(itemsProblems([car({ year: "" })]).includes("car_invalid"));
  assert.deepEqual(itemsProblems([car()]), []);
  const lines = addCar(setBarrelQuantity([], 2));
  assert.equal(carCount(lines), 1);
  assert.equal(lines.length, 2);
});

test("the Car choice is offered only when some business here takes cars", () => {
  assert.equal(carsOffered([PACKAGES, OLDER]), false, "missing takesCars reads as false");
  assert.equal(carsOffered([PACKAGES, CARS]), true);
  assert.equal(carsOffered([]), false);
});

test("a car is never offered by air, even when a business that flies also ships cars by sea", () => {
  assert.equal(carsOffered([PACKAGES, CARS], "air"), false);
  assert.equal(carsOffered([PACKAGES, CARS], "sea"), true);
});

test("a cars-only request lists only businesses that take cars", () => {
  const rows = rowsFor([car()], [CARS, PACKAGES, OLDER]);
  assert.deepEqual(rows.map((row) => row.businessId), ["cars"]);
  assert.equal(carsOnly([car()]), true);
});

test("a mixed basket keeps every business; the one without cars is priced on the rest", () => {
  const lines: BasketLine[] = [{ key: "b", type: "barrel", quantity: 2 }, car()];
  const rows = rowsFor(lines, [CARS, PACKAGES]);
  const withCars = rows.find((row) => row.businessId === "cars");
  const without = rows.find((row) => row.businessId === "pkg");
  assert.ok(withCars && without);
  // The car is priced on request, so the barrels are the known part, the car waits.
  assert.equal(withCars.allPriced, false);
  assert.equal(withCars.pricedCents, 30000);
  assert.equal(withCars.hasCar, true);
  assert.equal(withCars.carsLeftOut, 0);
  assert.ok(withCars.waitingItems.some((note) => note.en === "2015 Toyota Camry"));
  // The business without cars: barrels only, fully priced, the car noted as left out.
  assert.equal(without.allPriced, true);
  assert.equal(without.totalCents, 30000);
  assert.equal(without.carsLeftOut, 1);
  assert.equal(without.hasCar, false);
});

test("a car alone is never an instant price", () => {
  const [row] = rowsFor([car()], [CARS]);
  assert.equal(row.allPriced, false);
  assert.equal(row.totalCents, null);
  assert.equal(row.pricedCents, 0);
  assert.equal(row.piecesToQuote, 1);
});

test("an ask omits the car for businesses that do not take it", () => {
  const lines: BasketLine[] = [{ key: "b", type: "barrel", quantity: 1 }, car({ runs: false })];
  const rows = rowsFor(lines, [CARS, PACKAGES]);
  const payload = askPayload(draftWith(lines), rows, { lang: "en", idempotencyKey: "key-12345678" });
  assert.deepEqual(payload.piecesByBusiness.cars.map((piece) => piece.kind), ["barrel", "car"]);
  assert.deepEqual(payload.piecesByBusiness.pkg.map((piece) => piece.kind), ["barrel"]);
  assert.deepEqual(payload.piecesByBusiness.cars[1], { kind: "car", car: { year: 2015, make: "Toyota", model: "Camry", runs: false }, photoPaths: [PHOTO.path] });
});

test("a single request to a business without cars is flagged, never silently dropped", () => {
  const lines: BasketLine[] = [{ key: "b", type: "barrel", quantity: 1 }, car()];
  assert.equal(singleBusinessCarProblem(PACKAGES, lines), "car_not_offered");
  assert.equal(singleBusinessCarProblem(CARS, lines), "");
  const barrelsOnly: BasketLine[] = [{ key: "b", type: "barrel", quantity: 1 }];
  assert.equal(singleBusinessCarProblem(PACKAGES, barrelsOnly), "");
  // The payload to a car-taking business holds the car.
  const payload = submitPayload({ ...draftWith(lines), plannedDate: "2026-11-05", plannedWindow: "09:00-11:00" }, CARS, { lang: "en", idempotencyKey: "key-12345678", viaBusiness: false });
  assert.deepEqual(payload.pieces.map((piece) => piece.kind), ["barrel", "car"]);
  assert.deepEqual(piecesFor(lines, PACKAGES, "sea").map((piece) => piece.kind), ["barrel"]);
});

test("summary wording in English and French", () => {
  assert.equal(pieceSummaryText([{ kind: "barrel" }, { kind: "barrel" }, { kind: "box" }, { kind: "car" }], "en"), "1 car, 2 barrels, 1 box");
  assert.equal(pieceSummaryText([{ kind: "car" }], "en"), "1 car");
  assert.equal(carsCountText(1, "en"), "1 car");
  assert.equal(carsCountText(2, "en"), "2 cars");
  assert.equal(carsCountText(2, "fr"), "2 voitures");
  assert.equal(withCarsText("2 barrels, 1 box", 1, "en"), "2 barrels, 1 box, 1 car");
  assert.equal(withCarsText("", 2, "en"), "2 cars");
  assert.equal(withCarsText("2 barrels", 0, "en"), "2 barrels");
  assert.deepEqual(carSummaryLines([car({ runs: false, vin: "1HGCM82633A004352", transport: "open" })], "en"), [
    "2015 Toyota Camry · Runs: No · VIN 1HGCM82633A004352 · Open transport",
  ]);
  assert.deepEqual(carSummaryLines([car()], "en"), ["2015 Toyota Camry · Runs: Yes"]);
  assert.equal(carsGoOnlyToText(1, ["Cars & Cargo"], "en"), "The car goes only to Cars & Cargo.");
  assert.equal(carsGoOnlyToText(2, ["A", "B"], "en"), "The cars go only to A and B.");
});

test("a request's car piece reads back for the customer and the business", () => {
  const row = {
    pieces: [
      { id: "p1", kind: "barrel", description: "" },
      { id: "p2", kind: "car", description: "2015 Toyota Camry", car: { year: 2015, make: "Toyota", model: "Camry", runs: false, vin: "1hgcm82633a004352", transport: "enclosed" }, estimateCents: null },
    ],
  };
  const pieces = requestPieces(row);
  assert.equal(pieces[1].kind, "car");
  assert.equal(pieces[1].description, "2015 Toyota Camry");
  const details = readCarDetails(row.pieces[1]);
  assert.ok(details);
  assert.deepEqual(carDetailLines(details, "en"), ["Runs: No", "VIN 1HGCM82633A004352", "Enclosed transport"]);
  assert.equal(readCarDetails({ kind: "car", description: "x" }), null);
  assert.equal(pieceKindLabel("car", "en"), "Car");
  assert.equal(pieceKindLabel("car", "fr"), "Voiture");
});

test("every new customer string has a French entry", () => {
  for (const text of [
    "Send a package or a car",
    "Add a car",
    "Add another car",
    "Remove this car",
    "Remove the car",
    "Price on request",
    "Does it run and drive?",
    "Transport (optional)",
    "No preference",
    "Doesn't ship cars — packages only",
    REQUEST_ERROR_MESSAGES.car_invalid,
    REQUEST_ERROR_MESSAGES.car_vin_invalid,
    REQUEST_ERROR_MESSAGES.car_not_offered,
    REQUEST_ERROR_MESSAGES.too_many_cars,
    "Loading the car list...",
    "The car list could not load.",
    "Price on request. The business sends you its price on WhatsApp. You can add up to 3 cars, with your barrels and boxes.",
  ]) {
    assert.notEqual(translateValue(text, "fr"), text, text);
  }
});

test("with a car in the basket, a business that leaves it behind is listed after those that take it", () => {
  const lines: BasketLine[] = [{ key: "b", type: "barrel", quantity: 1 }, car()];
  for (const order of [[CARS, PACKAGES], [PACKAGES, CARS]]) {
    const shown = visibleRows(rowsFor(lines, order), "best", { picksUp: false, coversLoss: false, rated: false }).shown;
    assert.deepEqual(shown.map((row) => row.businessId), ["cars", "pkg"]);
  }
});

// ---------------------------------------------------------------------------
// A business that ships cars only (docs/ONE_DOOR.md section 9).
// ---------------------------------------------------------------------------

const CARS_ONLY = option({ businessId: "carsonly", businessName: "Company C", takesCars: true, carsOnly: true });
const barrel = (): BasketLine => ({ key: "b1", type: "barrel", quantity: 1 }) as BasketLine;

test("a cars-only business is listed only when the basket has a car", () => {
  assert.equal(businessTakesBasket(CARS_ONLY, [barrel()]), false);
  assert.equal(businessTakesBasket(CARS_ONLY, [car()]), true);
  assert.equal(businessTakesBasket(CARS_ONLY, [car(), barrel()]), true);
  assert.deepEqual(rowsFor([barrel()], [CARS_ONLY, PACKAGES]).map((row) => row.businessId), ["pkg"]);
});

test("a cars-only business is priced and sent the car alone, its card says so", () => {
  const lines = [car(), barrel()];
  assert.deepEqual(linesForOption(CARS_ONLY, lines).map((line) => line.type), ["car"]);
  const [row] = rowsFor(lines, [CARS_ONLY]);
  assert.equal(row.carsOnlyBusiness, true);
  assert.equal(row.packagesLeftOut, 1);
  assert.deepEqual(piecesFor(lines, CARS_ONLY, "sea").map((piece) => piece.kind), ["car"]);
  // A car-only basket leaves nothing behind.
  assert.equal(rowsFor([car()], [CARS_ONLY])[0].packagesLeftOut, 0);
  assert.equal(packagesLeftOut(PACKAGES, lines), 0);
});

test("a business that leaves things behind comes after one that takes everything", () => {
  const rows = rowsFor([car(), barrel()], [CARS_ONLY, CARS]);
  const { shown } = visibleRows(rows, "best", { picksUp: false, coversLoss: false, rated: false });
  assert.deepEqual(shown.map((row) => row.businessId), ["cars", "carsonly"]);
});

test("one pick of a cars-only business with packages in the basket is blocked with the one notice", () => {
  assert.equal(singleBusinessPackagesProblem(CARS_ONLY, [car(), barrel()]), "packages_not_offered");
  assert.equal(singleBusinessPackagesProblem(CARS_ONLY, [car()]), "");
  assert.equal(singleBusinessPackagesProblem(CARS, [car(), barrel()]), "");
  assert.equal(CARS_ONLY_NOTICE, REQUEST_ERROR_MESSAGES.packages_not_offered);
  assert.equal(REQUEST_ERROR_STEP.packages_not_offered, "items");
});

test("the cars-only wording has French", () => {
  assert.equal(translateValue("Ships cars only", "fr"), "Expédie des voitures uniquement");
  assert.match(translateValue(CARS_ONLY_NOTICE, "fr"), /voitures uniquement/);
  assert.match(translateValue("The business will contact you to arrange the hand-over", "fr"), /contactera/);
  for (const message of [REQUEST_ERROR_MESSAGES.vin_required, REQUEST_ERROR_MESSAGES.vin_duplicate, REQUEST_ERROR_MESSAGES.vin_already_loaded, REQUEST_ERROR_MESSAGES.request_changed]) {
    assert.notEqual(translateValue(message, "fr"), message, message);
  }
});

test("a business with no hours: no day or time, the business arranges the hand-over", () => {
  const arrange = option({ businessId: "arr", businessName: "Company D", takesCars: true, carsOnly: true, handoffToArrange: true, bringIn: { available: true, locations: [], mainLocation: { id: "main", label: "Main", address: "1 Main St" } } });
  assert.equal(arrangesHandover(arrange, "bring_in"), true);
  assert.equal(arrangesHandover(arrange, "collect"), false);
  assert.equal(arrangesHandover(CARS, "bring_in"), false);
  assert.deepEqual(whenProblems(draftWith([car()]), arrange), []);
  assert.notDeepEqual(whenProblems(draftWith([car()]), CARS), []);
  const payload = submitPayload(draftWith([car()]), arrange, { lang: "en", idempotencyKey: "k", viaBusiness: false });
  assert.equal((payload as { locationId?: string }).locationId, "main");
  assert.equal("plannedDate" in payload, false);
  assert.equal(arrangeHandoverText("en"), "The business will contact you to arrange the hand-over");
  assert.equal(
    requestPlanText({ handoff: "bring_in", plannedDate: "", plannedWindow: null, pickup: null, handoffToArrange: true }, "en"),
    "The business will contact you to arrange the hand-over",
  );
});
