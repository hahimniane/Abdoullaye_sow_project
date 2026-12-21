"use strict";

// A business that takes cars but never turned on "Send a package" is offered
// for cars only (docs/ONE_DOOR.md section 9): the option row, the pieces it
// takes, the hand-off without hours, and who is alerted. Company A only.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");

const pr = require("../package_requests");

const NY = "America/New_York";
const NOW = Date.UTC(2026, 9, 20, 19, 0, 0);
const WEEK = {
  mon: {open: true, from: "09:00", to: "18:00"},
  tue: {open: true, from: "09:00", to: "18:00"},
  wed: {open: true, from: "09:00", to: "18:00"},
  thu: {open: true, from: "09:00", to: "18:00"},
  fri: {open: true, from: "09:00", to: "18:00"},
  sat: {open: false}, sun: {open: false},
};
const LOCATIONS = [{id: "main", label: "Main office", address: "1 Main St"}];
const country = (extra = {}) => ({name: "Country X", isActive: true,
  carTransportAvailable: true, ...extra});
// A business that never set up "Send a package".
const carBusiness = (extra = {}) => ({name: "Company A", status: "approved",
  enabledServices: ["carTransport"], ...extra});
const row = (biz = carBusiness(), dest = country(), allowCarsOnly = true,
    locations = LOCATIONS) => pr.requestOption({businessId: "a", business: biz,
  destinationId: "x", destination: dest, locations, nowMs: NOW,
  allowCarsOnly});
const CAR = {kind: "car", car: {year: 2019, make: "Toyota", model: "Camry",
  runs: true}};
const submission = (pieces, extra = {}) => ({
  businessId: "a", destinationCountryId: "x", handoff: "bring_in",
  locationId: "main", plannedDate: "2026-10-23",
  sender: {name: "Sender One", phoneE164: "+16465550100"},
  receiver: {name: "Receiver Two", phoneE164: "+224620000000"},
  pieces, language: "en", idempotencyKey: "key-12345678", ...extra,
});
const validate = (input, opt = row(), biz = carBusiness()) =>
  pr.validateSubmission(input, {option: opt, business: biz, businessId: "a",
    uid: "anon-1", nowMs: NOW});

describe("the cars-only option row", () => {
  it("a car business without requests on is offered, takesCars and " +
      "carsOnly", () => {
    const option = row();
    assert.equal(option.takesCars, true);
    assert.equal(option.carsOnly, true);
    assert.equal(option.country.id, "x");
    assert.equal(option.barrelPriceCents, null);
    assert.equal(option.collect.available, false);
    assert.equal(option.shipsByAir, false);
  });

  it("is not offered unless the caller asks (every other reader is " +
      "unchanged)", () => {
    assert.equal(row(carBusiness(), country(), false), null);
  });

  it("needs approved, the carTransport service and a car destination", () => {
    assert.equal(row(carBusiness({status: "pending"})), null);
    assert.equal(row(carBusiness({enabledServices: ["freight"]})), null);
    assert.equal(row(carBusiness(), country({isActive: false})), null);
    assert.equal(row(carBusiness(), country({carTransportAvailable: false})),
        null);
  });

  it("a normal business is not carsOnly", () => {
    const normal = row(carBusiness({requestSlug: "company-a",
      packageRequestSettings: {acceptRequests: true,
        openingHours: {main: WEEK}, timeZone: NY}}));
    assert.equal(normal.carsOnly, undefined);
    assert.equal(normal.takesCars, true);
  });

  it("a business with requests on but no way to hand over packages is " +
      "offered for cars only", () => {
    const option = row(carBusiness({requestSlug: "company-a",
      packageRequestSettings: {acceptRequests: true}}));
    assert.equal(option.carsOnly, true);
  });

  it("keeps its form link name when it has one, and invents none", () => {
    assert.equal(row().slug, "");
    assert.equal(row(carBusiness({requestSlug: "company-a"})).slug,
        "company-a");
  });
});

describe("the hand-off of a cars-only business", () => {
  const withHours = carBusiness({packageRequestSettings: {
    acceptRequests: false, openingHours: {main: WEEK}, timeZone: NY}});

  it("with saved hours: bring-in at its main address on its open days", () => {
    const option = row(withHours);
    assert.equal(option.handoffToArrange, false);
    assert.equal(option.bringIn.available, true);
    assert.equal(option.bringIn.locations[0].address, "1 Main St");
    const ok = validate(submission([CAR]), option, withHours);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.record.plannedDate, "2026-10-23");
    assert.equal(ok.record.carsOnly, true);
    assert.equal(ok.record.handoffToArrange, undefined);
    // A day it is closed is still refused.
    const closed = validate(submission([CAR], {plannedDate: "2026-10-24"}),
        option, withHours);
    assert.deepEqual(closed.errors, ["planned_day_closed"]);
  });

  it("with no hours: handoffToArrange, and no day or time is asked", () => {
    const option = row();
    assert.equal(option.handoffToArrange, true);
    assert.equal(option.bringIn.available, true);
    assert.deepEqual(option.bringIn.locations, []);
    assert.equal(option.bringIn.mainLocation.address, "1 Main St");
    const out = validate(submission([CAR], {plannedDate: undefined,
      locationId: undefined}), option);
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.handoffToArrange, true);
    assert.equal(out.record.plannedDate, "");
    assert.equal(out.record.plannedWindow, null);
    assert.equal(out.record.locationId, "main");
    assert.equal(out.record.carsOnly, true);
  });

  it("with no address at all it still takes the request (no location)", () => {
    const option = row(carBusiness(), country(), true, []);
    assert.equal(option.handoffToArrange, true);
    const out = validate(submission([CAR], {plannedDate: undefined,
      locationId: undefined}), option);
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.location, null);
  });

  it("the arranged hand-off is relaxed only for this case", () => {
    // A normal business still needs its day.
    const normalBiz = carBusiness({requestSlug: "company-a",
      packageRequestSettings: {acceptRequests: true,
        openingHours: {main: WEEK}, timeZone: NY}});
    const normal = row(normalBiz);
    const noDay = validate(submission([CAR], {plannedDate: undefined}),
        normal, normalBiz);
    assert.ok(noDay.errors.includes("planned_date_invalid"));
    // Collecting is not offered by a cars-only business.
    const collect = validate(submission([CAR], {handoff: "collect",
      pickup: {address: "1 Elm", date: "2026-10-23", window: "morning"}}));
    assert.equal(collect.precondition, "collect_unavailable");
  });
});

describe("the pieces a cars-only business takes", () => {
  it("only cars: any other piece is packages_not_offered", () => {
    const out = validate(submission([{kind: "barrel"}]));
    assert.ok(out.errors.includes("packages_not_offered"));
    const mixed = validate(submission([CAR, {kind: "barrel"}]));
    assert.ok(mixed.errors.includes("packages_not_offered"));
    assert.ok(pr.REQUEST_MESSAGES.packages_not_offered);
  });

  it("cars alone go through, as a request waiting for the price", () => {
    const out = validate(submission([CAR, {...CAR}]));
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.carPieces, 2);
    assert.equal(pr.automaticEstimate(out.record.pieces, NOW), null);
  });

  it("a request without any piece is still refused", () => {
    assert.ok(validate(submission([])).errors.includes("pieces_required"));
  });

  it("is not switched on for requests: the usual refusal is lifted only " +
      "for a cars-only row", () => {
    const out = validate(submission([CAR]));
    assert.equal(out.precondition, "");
    const normalRow = {...row(), carsOnly: undefined};
    const refused = validate(submission([CAR]), normalRow);
    assert.equal(refused.precondition, "requests_off");
  });
});

describe("who is alerted", () => {
  it("a cars-only request also reaches the transport staff", () => {
    assert.deepEqual(pr.requestAlertSections({carsOnly: true}),
        ["containers", "transport"]);
    assert.deepEqual(pr.requestAlertSections({}), ["containers"]);
    assert.deepEqual(pr.requestAlertSections(null), ["containers"]);
  });

  it("the sender wires the request into the staff lookup and the ring", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
        "utf8");
    assert.match(source, /packageRequestStaffOf\(db, businessId, request\)/);
    assert.match(source, /claimed\.ring\.businessId, claimed\.row\)/);
    assert.match(source, /sections\.some\(\(section\) =>\s+hasBusiness/);
  });
});

describe("what the list callable reads (source contract)", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
      "utf8");

  it("only the form's list callable asks for cars-only rows; the WhatsApp " +
      "form and the country waiting list never see them", () => {
    assert.match(source,
        /allPackageRequestOptions\(db,\n\s+\{allowCarsOnly: true, hide/);
    const whatsapp = source.slice(source.indexOf("loadOptions: async"),
        source.indexOf("pickupQuotes: (address, ids)"));
    assert.match(whatsapp, /allPackageRequestOptions\(db,/);
    assert.match(whatsapp, /packageRequestOptionsOf\(db, doc,/);
    assert.doesNotMatch(whatsapp, /allowCarsOnly/);
    assert.match(source,
        /servedCountryIds\(\n\s+await allPackageRequestOptions\(db\)\)/);
  });

  it("a read never writes to a business (no slug is made)", () => {
    const start = source.indexOf("async function carsOnlyPackageOptions");
    const body = source.slice(start, start + 2200);
    assert.doesNotMatch(body, /\.set\(|\.update\(|\.create\(/);
  });

  it("submitting loads the cars-only row", () => {
    const start = source.indexOf("async function loadPackageRequestOption");
    assert.match(source.slice(start, start + 1200), /allowCarsOnly: true/);
  });
});
