"use strict";

// One door (docs/ONE_DOOR.md): a car is a piece of a package request. Pure
// rules only: the car piece, which businesses take cars, the submission and
// the ask, pricing (a car is always "ask me"), the words, and what Received
// does with a car. Company A/B/C only.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const pr = require("../package_requests");
const rr = require("../request_receive");
const asks = require("../package_asks");
const offer = require("../car_offer");
const priceList = require("../package_price_list");

const NY = "America/New_York";
// Tuesday, October 20, 2026, 3:00 PM in New York.
const NOW = Date.UTC(2026, 9, 20, 19, 0, 0);
const WEEK = {
  mon: {open: true, from: "09:00", to: "18:00"},
  tue: {open: true, from: "09:00", to: "18:00"},
  wed: {open: true, from: "09:00", to: "18:00"},
  thu: {open: true, from: "09:00", to: "18:00"},
  fri: {open: true, from: "09:00", to: "18:00"},
  sat: {open: true, from: "10:00", to: "14:00"},
  sun: {open: false},
};
const business = (extra = {}) => ({
  name: "Company A",
  status: "approved",
  requestSlug: "company-a",
  packageRequestSettings: {acceptRequests: true,
    openingHours: {main: WEEK}, pickup: {enabled: true, areas: "Bronx"},
    cardBarrelBooking: false, timeZone: NY},
  ...extra,
});
const LOCATIONS = [{id: "main", label: "Main office", address: "1 Main St"}];
const country = (extra = {}) => ({name: "Country X", isActive: true,
  barrelShippingPrice: 150, carTransportAvailable: true, ...extra});
const option = (biz = business(), dest = country()) => pr.requestOption({
  businessId: "a", business: biz, destinationId: "x", destination: dest,
  locations: LOCATIONS});

const CAR = {year: 2019, make: "Toyota", model: "Camry", runs: true};
const carPiece = (car = {}, extra = {}) => ({kind: "car",
  car: {...CAR, ...car}, ...extra});
const submission = (pieces, extra = {}) => ({
  businessId: "a",
  destinationCountryId: "x",
  handoff: "bring_in",
  locationId: "main",
  plannedDate: "2026-10-24",
  sender: {name: "Sender One", phoneE164: "+16465550100"},
  receiver: {name: "Receiver Two", phoneE164: "+224620000000"},
  pieces,
  language: "en",
  idempotencyKey: "key-12345678",
  ...extra,
});
const validate = (input, opt = option(), biz = business()) =>
  pr.validateSubmission(input, {option: opt, business: biz,
    businessId: "a", uid: "anon-1", nowMs: NOW});

describe("who takes cars", () => {
  it("needs approved, the carTransport service and an active country with " +
      "car transport", () => {
    assert.equal(offer.takesCars(business(), country()), true);
    assert.equal(offer.takesCars(business({status: "pending"}), country()),
        false);
    assert.equal(offer.takesCars(business({enabledServices: ["freight"]}),
        country()), false);
    assert.equal(offer.takesCars(business({enabledServices: ["carTransport"]}),
        country()), true);
    assert.equal(offer.takesCars(business(), country({isActive: false})),
        false);
    assert.equal(offer.takesCars(business(),
        country({carTransportAvailable: false})), false);
    assert.equal(offer.takesCars(business(), null), false);
  });

  it("reads the per-service map first, as the transport marketplace does",
      () => {
        const map = (carTransport) => country({
          carTransportAvailable: !carTransport,
          serviceAvailability: {barrelShipping: true, carTransport}});
        assert.equal(offer.takesCars(business(), map(true)), true);
        assert.equal(offer.takesCars(business(), map(false)), false);
      });

  it("a business that never chose its services has the default list (cars " +
      "on); a stored non-list has none", () => {
    assert.equal(offer.businessHasCarService(undefined), true);
    assert.equal(offer.businessHasCarService(null), true);
    assert.equal(offer.businessHasCarService([]), false);
    assert.equal(offer.businessHasCarService("carTransport"), false);
  });

  it("every option row says takesCars", () => {
    assert.equal(option().takesCars, true);
    assert.equal(option(business(), country({carTransportAvailable: false}))
        .takesCars, false);
    assert.equal(option(business({enabledServices: ["barrelShipping"]}))
        .takesCars, false);
  });

  it("does not change who is offered a package request", () => {
    assert.equal(option(business({status: "pending"})), null);
    assert.equal(option(business({packageRequestSettings:
      {acceptRequests: false}})), null);
    assert.equal(option(business(), country({isActive: false})), null);
  });
});

describe("a car piece", () => {
  it("is stored with its description, car fields and no price", () => {
    const out = validate(submission([carPiece({vin: " 1hgcm82633a004352 ",
      transport: "enclosed"}, {description: "client text", sizeIn: {l: 1, w: 1,
      h: 1}, price: {source: "item"}, estimateCents: 5, priceItemId: "z"})]));
    assert.deepEqual(out.errors, []);
    const piece = out.record.pieces[0];
    assert.equal(piece.kind, "car");
    assert.equal(piece.description, "2019 Toyota Camry");
    assert.equal(piece.sizeIn, null);
    assert.equal(piece.estimateCents, null);
    assert.equal(piece.price, undefined);
    assert.equal(piece.listCents, undefined);
    assert.deepEqual(piece.car, {year: 2019, make: "Toyota", model: "Camry",
      runs: true, vin: "1HGCM82633A004352", transport: "enclosed"});
    assert.equal(out.record.carPieces, 1);
    assert.equal(out.record.packagePieces, 0);
    assert.equal(out.record.barrelPieces, 0);
  });

  it("keeps vin and transport optional", () => {
    const {car} = pr.cleanCar({...CAR, vin: "", transport: null}, NOW);
    assert.deepEqual(car, {year: 2019, make: "Toyota", model: "Camry",
      runs: true});
  });

  it("refuses each bad field with car_invalid", () => {
    const bad = [
      {year: 1949}, {year: 2028}, {year: 2019.5}, {year: "abc"},
      {year: undefined}, {make: ""}, {make: "  "}, {make: "x".repeat(41)},
      {make: 5}, {model: ""}, {model: "y".repeat(41)}, {model: undefined},
      {runs: undefined}, {runs: "yes"}, {runs: 1},
      {vin: "1HGCM82633A00435"}, {vin: "1HGCM82633A0043521"},
      {vin: "1HGCM82633A00435I"}, {vin: "1HGCM82633A00435O"},
      {vin: "1HGCM82633A00435Q"}, {vin: 12345},
      {transport: "flatbed"},
    ];
    for (const change of bad) {
      const out = validate(submission([carPiece(change)]));
      assert.deepEqual(out.errors, ["car_invalid"], JSON.stringify(change));
    }
    for (const car of [undefined, null, "car", []]) {
      const out = validate(submission([{kind: "car", car}]));
      assert.deepEqual(out.errors, ["car_invalid"]);
    }
  });

  it("takes the model years 1950 to next year, and a year typed as digits",
      () => {
        for (const year of [1950, 2026, 2027, "2024"]) {
          assert.deepEqual(validate(submission([carPiece({year})])).errors,
              [], String(year));
        }
        assert.equal(validate(submission([carPiece({year: "2024"})]))
            .record.pieces[0].car.year, 2024);
      });

  it("collapses the spaces in make and model", () => {
    const out = validate(submission([carPiece({make: "  Land   Rover ",
      model: "Range  Rover "})]));
    assert.equal(out.record.pieces[0].description,
        "2019 Land Rover Range Rover");
  });

  it("allows at most 3 cars", () => {
    assert.deepEqual(validate(submission([carPiece(), carPiece(),
      carPiece()])).errors, []);
    assert.deepEqual(validate(submission([carPiece(), carPiece(), carPiece(),
      carPiece()])).errors, ["too_many_cars"]);
  });

  it("may be the whole request, or sit with barrels and boxes", () => {
    assert.deepEqual(validate(submission([carPiece()])).errors, []);
    const mixed = validate(submission([{kind: "barrel"}, carPiece(),
      {kind: "box", description: "Clothes"}]));
    assert.deepEqual(mixed.errors, []);
    assert.deepEqual(mixed.record.pieces.map((p) => p.kind),
        ["barrel", "car", "box"]);
    assert.equal(mixed.record.pieceCount, 3);
    assert.equal(mixed.record.carPieces, 1);
    assert.equal(mixed.record.barrelPieces, 1);
    assert.equal(mixed.record.packagePieces, 1);
  });

  it("is refused with car_not_offered where the business takes no cars",
      () => {
        const noCars = option(business(),
            country({carTransportAvailable: false}));
        assert.deepEqual(validate(submission([carPiece()]), noCars).errors,
            ["car_not_offered"]);
        assert.deepEqual(validate(submission([{kind: "barrel"}, carPiece()]),
            noCars).errors, ["car_not_offered"]);
        // Barrels alone still go.
        assert.deepEqual(validate(submission([{kind: "barrel"}]), noCars)
            .errors, []);
      });

  it("takes photos like any piece, and ignores a photo path that is not " +
      "the caller's", () => {
    const own = "packageRequestPhotos/a/anon-1/abcdefgh12.jpg";
    assert.deepEqual(validate(submission([carPiece({}, {photoPaths: [own]})]))
        .errors, []);
    assert.deepEqual(validate(submission([carPiece({}, {photoPaths:
      ["packageRequestPhotos/a/other/abcdefgh12.jpg"]})])).errors,
    ["photo_invalid"]);
  });

  it("is the same in an ask, whose day and time are left for later", () => {
    const asked = (pieces, opt) => pr.validateSubmission(submission(pieces,
        {locationId: "", plannedDate: ""}), {option: opt, business:
          business(), businessId: "a", uid: "anon-1", nowMs: NOW,
    deferWhen: true});
    assert.deepEqual(asked([carPiece()], option()).errors, []);
    assert.deepEqual(asked([carPiece()], option(business(),
        country({carTransportAvailable: false}))).errors,
    ["car_not_offered"]);
  });

  // Owner, 2026-12-17: a request for a car that did not exist rang three
  // businesses. The website's form attaches the photo, so a website car
  // with none is refused; the app's form cannot yet, so it still passes.
  it("a website car needs a photo; the app and WhatsApp are not asked " +
      "yet", () => {
    const photo = "packageRequestPhotos/a/anon-1/0123456789abcdef.jpg";
    assert.deepEqual(pr.CAR_PHOTO_CHANNELS, ["web"]);
    assert.deepEqual(
        validate(submission([carPiece()], {channel: "web"})).errors,
        ["car_photo_required"]);
    assert.deepEqual(validate(submission([carPiece({}, {photoPaths: []})],
        {channel: "web"})).errors, ["car_photo_required"]);
    const withPhoto = validate(submission(
        [carPiece({}, {photoPaths: [photo]})], {channel: "web"}));
    assert.deepEqual(withPhoto.errors, []);
    assert.deepEqual(withPhoto.record.pieces[0].photoPaths, [photo]);
    assert.deepEqual(withPhoto.photoPaths, [photo]);
    for (const channel of ["app", "whatsapp", undefined]) {
      assert.deepEqual(validate(submission([carPiece()],
          channel ? {channel} : {})).errors, [], String(channel));
    }
    // Each car needs its own: one with, one without, is refused.
    assert.deepEqual(validate(submission(
        [carPiece({}, {photoPaths: [photo]}), carPiece({model: "Corolla"})],
        {channel: "web"})).errors, ["car_photo_required"]);
    // A photo in someone else's folder says photo_invalid, not "add one".
    assert.deepEqual(validate(submission(
        [carPiece({}, {photoPaths: ["packageRequestPhotos/b/x/0.jpg"]})],
        {channel: "web"})).errors, ["photo_invalid"]);
    // "Ask again" on a request sent before the rule still goes through.
    assert.deepEqual(pr.validateSubmission(
        submission([carPiece()], {channel: "web"}),
        {option: option(), business: business(), businessId: "a",
          uid: "anon-1", nowMs: NOW, carPhotoWaived: true}).errors, []);
    // Barrels and boxes are untouched by the rule.
    assert.deepEqual(validate(submission([{kind: "barrel"}],
        {channel: "web"})).errors, []);
  });

  it("has a message for each refusal", () => {
    for (const code of ["car_invalid", "car_not_offered", "too_many_cars",
      "car_photo_required"]) {
      assert.ok(pr.REQUEST_MESSAGES[code], code);
    }
  });

  it("leaves the old kinds as they were", () => {
    assert.deepEqual(pr.PIECE_KINDS, ["barrel", "box", "other", "car"]);
    assert.equal(validate(submission([{kind: "plane"}])).errors[0],
        "piece_kind_invalid");
  });
});

describe("a mixed ask: one business takes cars, one does not", () => {
  it("each business is checked on its own pieces", () => {
    const withCars = option();
    const without = option(business({name: "Company B"}),
        country({carTransportAvailable: false}));
    const asked = (pieces, opt) => pr.validateSubmission(submission(pieces,
        {locationId: "", plannedDate: ""}), {option: opt, business:
          business(), businessId: "a", uid: "anon-1", nowMs: NOW,
    deferWhen: true});
    // The client sends the car to A only and barrels to both.
    assert.deepEqual(asked([{kind: "barrel"}, carPiece()], withCars).errors,
        []);
    assert.deepEqual(asked([{kind: "barrel"}], without).errors, []);
    // A car sent to B is refused.
    assert.deepEqual(asked([{kind: "barrel"}, carPiece()], without).errors,
        ["car_not_offered"]);
  });

  it("the ask's price-history key counts a car on its own", () => {
    const key = asks.askSignature([{kind: "barrel"}, {kind: "car"},
      {kind: "car"}]);
    assert.equal(key, "barrel*1|car*2");
  });
});

describe("a car is always ask-me", () => {
  const stored = (pieces) => validate(submission(pieces)).record.pieces;

  it("no automatic estimate while a car is unpriced", () => {
    assert.equal(pr.automaticEstimate(stored([carPiece()]), NOW), null);
    assert.equal(pr.automaticEstimate(stored([{kind: "barrel"}, carPiece()]),
        NOW), null);
    // Barrels alone are priced, as before.
    const barrels = pr.cleanPieces([{kind: "barrel"}],
        {barrelPriceCents: 15000}).pieces;
    assert.equal(pr.automaticEstimate(barrels, NOW).totalCents, 15000);
  });

  it("the price list never prices a car", () => {
    const route = {items: [{id: "i1", label: "Item", priceCents: 500,
      categoryId: "clothes"}], perLbCents: {clothes: 300},
    boxPricesCents: {s: 1000}};
    const out = priceList.pricePiece(route, {kind: "car", priceItemId: "i1"});
    assert.equal(out.price !== null && out.price.source, "item",
        "pricePiece alone still reads an item id; cleanPieces never passes " +
        "one for a car");
    const kept = pr.cleanPieces([carPiece({}, {priceItemId: "i1",
      categoryId: "clothes", weightLb: 5, quantity: 2})],
    {route, barrelPriceCents: 15000, takesCars: true, nowMs: NOW}).pieces[0];
    assert.equal(kept.estimateCents, null);
    assert.equal(kept.price, undefined);
    const basket = priceList.priceBasket(route, [{kind: "car"}, {kind:
      "barrel"}], {barrelPriceCents: 15000});
    assert.equal(basket.allPriced, false);
    assert.equal(basket.unpricedCount, 2 - 1);
    assert.equal(basket.totalCents, null);
  });

  it("re-pricing from the list leaves a car alone", () => {
    const pieces = stored([carPiece()]);
    const out = priceList.repricePieces(pieces, {items: [], perLbCents: {},
      boxPricesCents: {}});
    assert.equal(out.changed, false);
  });

  it("the business prices it through the normal estimate", () => {
    const request = {pieces: stored([{kind: "barrel"}, carPiece()]),
      handoff: "bring_in", status: "new", timeZone: NY, estimateHistory: [],
      estimate: null};
    // The car must be priced: leaving it out refuses.
    const missing = pr.cleanEstimateInput({pieces: [{id: "p1", cents: 0,
      free: true}]}, request, NOW);
    assert.deepEqual(missing.errors, ["estimate_piece_missing"]);
    const sent = pr.cleanEstimateInput({pieces: [
      {id: "p1", cents: 15000}, {id: "p2", cents: 120000}]}, request, NOW);
    assert.deepEqual(sent.errors, []);
    assert.equal(sent.estimate.totalCents, 135000);
    assert.deepEqual(sent.estimate.pieces.map((r) => r.id), ["p1", "p2"]);
    // One total for everything works too.
    const one = pr.cleanEstimateInput({oneTotal: true, itemsCents: 130000,
      pieces: [{id: "p1"}, {id: "p2"}]}, request, NOW);
    assert.deepEqual(one.errors, []);
    assert.equal(one.estimate.totalCents, 130000);
    // A zero price needs Free, as for any piece.
    assert.equal(pr.cleanEstimateInput({pieces: [{id: "p1", cents: 100},
      {id: "p2", cents: 0}]}, request, NOW).errors[0], "piece_price_required");
    assert.deepEqual(pr.cleanEstimateInput({pieces: [{id: "p1", cents: 100},
      {id: "p2", cents: 0, free: true}]}, request, NOW).errors, []);
  });
});

describe("the words", () => {
  const pieces = [{kind: "barrel"}, {kind: "barrel"}, {kind: "car"}];

  it("name the car first, in both languages", () => {
    assert.equal(pr.describePieces(pieces, "en"), "1 car, 2 barrels");
    assert.equal(pr.describePieces(pieces, "fr"), "1 voiture, 2 barils");
    assert.equal(pr.describePieces([{kind: "car"}, {kind: "car"}], "en"),
        "2 cars");
    assert.equal(pr.describePieces([{kind: "car"}, {kind: "car"}], "fr"),
        "2 voitures");
    assert.equal(pr.describePieces([{kind: "car"}, {kind: "box"},
      {kind: "other"}], "en"), "1 car, 1 box, 1 item");
  });

  it("are in the new-request alert to the business", () => {
    const request = {sender: {name: "Sender One"}, code: "R-AB123", pieces};
    assert.equal(pr.requestNotificationText("new", request, "en").body,
        "Sender One · 1 car, 2 barrels · R-AB123");
    assert.equal(pr.requestNotificationText("new", request, "fr").body,
        "Sender One · 1 voiture, 2 barils · R-AB123");
    assert.equal(pr.requestNotificationText("waiting_1h", request, "en").body,
        "Sender One · 1 car, 2 barrels · R-AB123");
  });

  it("the WhatsApp variables carry them", () => {
    const values = pr.requestMessageValues({pieces, sender: {name: "S"},
      code: "R-AB123", token: "t"});
    assert.equal(values.piecesEn, "1 car, 2 barrels");
    assert.equal(values.piecesFr, "1 voiture, 2 barils");
  });

  it("the customer's page shows the car", () => {
    const view = pr.carView({year: 2019, make: "Toyota", model: "Camry",
      runs: false, vin: "1HGCM82633A004352", transport: "open", secret: 1});
    assert.deepEqual(view, {car: {year: 2019, make: "Toyota", model: "Camry",
      runs: false, vin: "1HGCM82633A004352", transport: "open"}});
    assert.deepEqual(pr.carView(null), {});
    assert.deepEqual(pr.carView(undefined), {});
  });
});

describe("a car at Received", () => {
  const request = () => {
    const record = validate(submission([{kind: "barrel"}, carPiece({
      vin: "1HGCM82633A004352", runs: false})])).record;
    return {...record, status: "confirmed", estimate: {version: 2,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 120000}]}};
  };

  it("stays a car, apart from the package pieces, at its estimate", () => {
    const out = rr.cleanReceivePieces([], request());
    // No VIN was given by the customer for the barrel's sake: this car has
    // one, so nothing is missing.
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.pieces.map((p) => [p.kind, p.priceCents]),
        [["barrel", 15000]]);
    assert.equal(out.cars.length, 1);
    assert.equal(out.cars[0].priceCents, 120000);
    assert.equal(out.cars[0].vin, "1HGCM82633A004352");
    assert.equal(out.cars[0].runs, false);
  });

  it("the package line keeps its pieces' total; the car has its own line",
      () => {
        const plan = rr.receivedPlan(rr.cleanReceivePieces([], request()), 0);
        assert.equal(plan.packageLine.priceCents, 15000);
        assert.equal(plan.cars[0].priceCents, 120000);
        assert.equal(plan.totalCents, 135000);
        const line = rr.requestLineRecord(request(), {lineId: "L1",
          requestId: "R1", staffUid: "s", receivedAt: "t",
          pieces: plan.packageLine.pieces});
        assert.equal(line.priceCents, 15000);
        assert.equal(line.pieceCount, 1);
        assert.equal(line.barrelPieces, 1);
        assert.equal(line.carPieces, 0);
        assert.equal(line.source, "request");
      });

  it("an unpriced car still needs a price at the counter", () => {
    const unpriced = {...request(), estimate: null};
    const out = rr.cleanReceivePieces([], unpriced);
    assert.ok(out.errors.includes("price_required"));
    const typed = rr.cleanReceivePieces([{id: "p1", priceCents: 15000},
      {id: "p2", priceCents: 90000}], unpriced);
    assert.deepEqual(typed.errors, []);
  });

  it("a piece that is not a car cannot become one at the counter", () => {
    const out = rr.cleanReceivePieces([
      {id: "p1", kind: "car", description: "Thing", priceCents: 1},
      {id: "p2", priceCents: 5000}], request());
    assert.deepEqual(out.errors, []);
    assert.equal(out.pieces[0].kind, "other");
    assert.equal(out.cars[0].priceCents, 5000);
  });

  it("a request without cars is received exactly as before", () => {
    const plain = {pieces: [{id: "p1", kind: "box", description: "Clothes",
      sizeIn: null, estimateCents: 4000}], estimate: null};
    const out = rr.cleanReceivePieces([], plain);
    assert.deepEqual(out.pieces.map((p) => [p.kind, p.description,
      p.priceCents]), [["box", "Clothes", 4000]]);
  });
});
