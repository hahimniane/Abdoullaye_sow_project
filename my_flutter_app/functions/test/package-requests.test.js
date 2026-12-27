"use strict";

// The pure rules of customer package requests (docs/PACKAGE_REQUESTS.md
// §2-§4, §7, §8): settings, eligibility, the submission, estimates and the
// lock, confirming, timers, the words in messages, the customer's view, and
// the line "Received" writes. The callables are exercised against the
// emulator in package-request-callables.test.js.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const pr = require("../package_requests");
const rr = require("../request_receive");
const volume = require("../volume_counts");
const {
  REQUEST_TEMPLATE,
  REQUEST_TEMPLATE_VARIABLES,
  requestTemplateForUpdate,
  requestTemplateMessage,
} = require("../whatsapp_templates");

const NY = "America/New_York";
// Tuesday, October 20, 2026, 3:00 PM in New York (19:00 UTC).
const NOW = Date.UTC(2026, 9, 20, 19, 0, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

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
  name: "Dala Shipping",
  status: "approved",
  phone: "+16465550199",
  requestSlug: "dala-shipping",
  packageRequestSettings: {
    acceptRequests: true,
    openingHours: {bronx: WEEK},
    pickup: {enabled: true, areas: "Bronx, Harlem"},
    cardBarrelBooking: false,
    timeZone: NY,
  },
  ...extra,
});
const LOCATIONS = [
  {id: "bronx", label: "Bronx office", address: "410 E 138th St, Bronx"},
  {id: "queens", label: "Queens", address: "1 Main St, Queens"},
];
const guinea = (extra = {}) => ({name: "Guinea", isActive: true,
  barrelShippingPrice: 150, ...extra});
const option = (biz = business(), dest = guinea()) => pr.requestOption({
  businessId: "dala", business: biz, destinationId: "gn",
  destination: dest, locations: LOCATIONS});

const submission = (extra = {}) => ({
  businessId: "dala",
  destinationCountryId: "gn",
  handoff: "bring_in",
  locationId: "bronx",
  plannedDate: "2026-10-24",
  sender: {name: "Fatou Diallo", phoneE164: "+16465550100"},
  receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
  pieces: [{kind: "barrel"}, {kind: "box", description: "Clothes"}],
  language: "en",
  idempotencyKey: "key-12345678",
  ...extra,
});
const validate = (input, opt = option(), biz = business()) =>
  pr.validateSubmission(input, {option: opt, business: biz,
    businessId: "dala", uid: "anon-1", nowMs: NOW});

describe("an ask defers the day and time", () => {
  const asked = (input, handoff = "bring_in") => pr.validateSubmission(
      submission({locationId: "", plannedDate: "", handoff, ...input}),
      {option: option(), business: business(), businessId: "dala",
        uid: "anon-1", nowMs: NOW, deferWhen: true});

  it("needs no day, time or place to bring in", () => {
    const out = asked({});
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.location, null);
    assert.equal(out.record.plannedDate, "");
    assert.equal(out.record.plannedWindow, null);
  });

  it("still needs the pickup address, and a request still needs a day",
      () => {
        assert.deepEqual(asked({}, "collect").errors,
            ["pickup_address_required"]);
        const out = asked({pickup: {address: "123 Main St, Bronx, NY"}},
            "collect");
        assert.deepEqual(out.errors, []);
        assert.equal(out.record.pickup.address, "123 Main St, Bronx, NY");
        assert.equal(out.record.pickup.date, "");
        assert.ok(validate(submission({plannedDate: ""}))
            .errors.includes("planned_date_invalid"));
      });
});

describe("where a business is (the option's area)", () => {
  it("is the main location's own city and state when it has them", () => {
    const locations = [{id: "bronx", label: "Bronx office",
      address: "410 E 138th St, Bronx", city: "Bronx", state: "NY"}];
    const opt = pr.requestOption({businessId: "dala",
      business: business({city: "Dallas", state: "TX"}),
      destinationId: "gn", destination: guinea(), locations});
    assert.deepEqual(opt.area, {city: "Bronx", state: "NY"});
  });

  it("falls back to the business's own city and state", () => {
    const opt = pr.requestOption({businessId: "dala",
      business: business({city: "Atlanta", state: "GA"}),
      destinationId: "gn", destination: guinea(), locations: LOCATIONS});
    assert.deepEqual(opt.area, {city: "Atlanta", state: "GA"});
  });

  it("reads a full US state name as its 2-letter code", () => {
    assert.deepEqual(pr.areaOf({city: "Dallas", state: "Texas"}),
        {city: "Dallas", state: "TX"});
    assert.deepEqual(pr.areaOf({city: "Albany", state: "new york"}),
        {city: "Albany", state: "NY"});
  });

  it("never carries a street or a postal code", () => {
    const opt = pr.requestOption({businessId: "dala",
      business: business({city: "Bronx", state: "NY",
        addressLine1: "410 E 138th St", postalCode: "10454"}),
      destinationId: "gn", destination: guinea(), locations: LOCATIONS});
    assert.deepEqual(Object.keys(opt.area).sort(), ["city", "state"]);
    assert.ok(!JSON.stringify(opt.area).includes("138th"));
    assert.ok(!JSON.stringify(opt.area).includes("10454"));
  });

  it("is empty strings when nothing is known (never undefined)", () => {
    assert.deepEqual(pr.areaOf({}), {city: "", state: ""});
    assert.deepEqual(pr.areaOf({city: "Bronx", state: "Narnia"}),
        {city: "Bronx", state: ""});
    assert.deepEqual(option().area, {city: "", state: ""});
  });

  it("is on a cars-only row too", () => {
    const opt = pr.requestOption({businessId: "a",
      business: {name: "Company A", status: "approved",
        enabledServices: ["carTransport"], city: "Houston", state: "TX"},
      destinationId: "x", destination: {name: "X", isActive: true,
        carTransportAvailable: true},
      locations: LOCATIONS, nowMs: NOW, allowCarsOnly: true});
    assert.equal(opt.carsOnly, true);
    assert.deepEqual(opt.area, {city: "Houston", state: "TX"});
  });
});

describe("request link slug", () => {
  it("comes from the business name and stays valid", () => {
    assert.equal(pr.slugFromName("Dala Shipping & Co."), "dala-shipping-co");
    assert.equal(pr.slugFromName("Société Générale d'Expédition"),
        "societe-generale-d-expedition");
    assert.ok(pr.slugValid(pr.slugFromName("A")));
    assert.ok(pr.slugValid(pr.slugFromName("")));
    assert.equal(pr.slugFromName("x".repeat(80)).length, 40);
  });

  it("is [a-z0-9-]{3,40} with no dash at the ends", () => {
    for (const ok of ["abc", "dala-shipping", "a1b", "x".repeat(40)]) {
      assert.ok(pr.slugValid(ok), ok);
    }
    for (const bad of ["ab", "-abc", "abc-", "ABC", "a b", "a--b",
      "x".repeat(41), "", null, 7]) {
      assert.ok(!pr.slugValid(bad), String(bad));
    }
  });

  it("numbers a taken slug within 40 characters", () => {
    assert.equal(pr.slugCandidate("dala", 0), "dala");
    assert.equal(pr.slugCandidate("dala", 2), "dala-2");
    const long = pr.slugCandidate("x".repeat(40), 12);
    assert.equal(long.length, 40);
    assert.ok(long.endsWith("-12") && pr.slugValid(long));
  });
});

describe("business settings", () => {
  it("keeps hours only for the business's own locations", () => {
    const out = pr.validateRequestSettings({
      acceptRequests: true,
      openingHours: {bronx: WEEK, elsewhere: WEEK},
      pickup: {enabled: false, areas: ""},
    }, {locationIds: ["bronx"]});
    assert.deepEqual(out.errors, ["location_unknown"]);
  });

  it("refuses a day that closes before it opens", () => {
    const out = pr.validateRequestSettings({
      openingHours: {bronx: {...WEEK, mon: {open: true, from: "18:00",
        to: "09:00"}}},
    }, {locationIds: ["bronx"]});
    assert.deepEqual(out.errors, ["hours_invalid"]);
  });

  it("needs the pickup areas when pickup is on", () => {
    assert.deepEqual(pr.validateRequestSettings({
      pickup: {enabled: true, areas: "  "}}, {}).errors,
    ["pickup_areas_required"]);
    assert.deepEqual(pr.validateRequestSettings({
      pickup: {enabled: true, areas: "x".repeat(301)}}, {}).errors,
    ["text_too_long"]);
  });

  it("defaults card barrels off and the zone to New York", () => {
    const out = pr.validateRequestSettings({}, {});
    assert.equal(out.settings.cardBarrelBooking, false);
    assert.equal(out.settings.acceptRequests, false);
    assert.equal(out.settings.timeZone, NY);
    assert.equal(pr.businessTimeZone("Not/AZone"), NY);
  });

  it("checks a requested slug", () => {
    assert.deepEqual(pr.validateRequestSettings({requestSlug: "Bad Slug"},
        {}).errors, ["slug_invalid"]);
    assert.equal(pr.validateRequestSettings({requestSlug: "Dala-NY"},
        {}).slug, "dala-ny");
  });
});

describe("which businesses a customer sees (§2, §4)", () => {
  it("offers bring-in only at locations with hours", () => {
    const opt = option();
    assert.equal(opt.bringIn.available, true);
    assert.deepEqual(opt.bringIn.locations.map((l) => l.id), ["bronx"]);
    assert.equal(opt.collect.available, true);
    assert.equal(opt.barrelPriceCents, 15000);
  });

  it("is not listed for bring-in without opening hours", () => {
    const noHours = business({packageRequestSettings: {
      ...business().packageRequestSettings, openingHours: {}}});
    const opt = option(noHours);
    assert.equal(opt.bringIn.available, false);
    assert.equal(opt.collect.available, true);
    const neither = business({packageRequestSettings: {
      ...business().packageRequestSettings, openingHours: {},
      pickup: {enabled: false, areas: ""}}});
    assert.equal(option(neither), null);
  });

  it("is not listed when requests are off, unapproved, or the " +
      "destination is inactive", () => {
    assert.equal(option(business({packageRequestSettings: {
      ...business().packageRequestSettings, acceptRequests: false}})), null);
    assert.equal(option(business({status: "pending"})), null);
    assert.equal(option(business(), guinea({isActive: false})), null);
    assert.equal(option(business({requestSlug: ""})), null);
  });

  it("treats a missing barrel price as needing an estimate", () => {
    assert.equal(option(business(), guinea({barrelShippingPrice: 0}))
        .barrelPriceCents, null);
  });
});

describe("the customer's submission", () => {
  it("accepts a complete bring-in request and prices its barrel", () => {
    const out = validate(submission());
    assert.deepEqual(out.errors, []);
    assert.equal(out.precondition, "");
    assert.equal(out.record.handoff, "bring_in");
    assert.deepEqual(out.record.location, {id: "bronx",
      label: "Bronx office", address: "410 E 138th St, Bronx"});
    assert.deepEqual(out.record.pieces.map((p) => [p.id, p.kind,
      p.estimateCents]), [["p1", "barrel", 15000], ["p2", "box", null]]);
    assert.equal(out.record.pieceCount, 2);
    assert.equal(out.record.barrelPieces, 1);
    assert.equal(out.record.packagePieces, 1);
  });

  it("refuses when the offer is not there (failed-precondition)", () => {
    assert.equal(validate(submission(), option(), null).precondition,
        "business_unavailable");
    const off = business({packageRequestSettings: {
      ...business().packageRequestSettings, acceptRequests: false}});
    assert.equal(validate(submission(), null, off).precondition,
        "requests_off");
    assert.equal(validate(submission(), null).precondition,
        "destination_unavailable");
    const noHours = business({packageRequestSettings: {
      ...business().packageRequestSettings, openingHours: {}}});
    assert.equal(validate(submission(), option(noHours), noHours)
        .precondition, "bring_in_unavailable");
    const noPickup = business({packageRequestSettings: {
      ...business().packageRequestSettings,
      pickup: {enabled: false, areas: ""}}});
    assert.equal(validate(submission({handoff: "collect"}),
        option(noPickup), noPickup).precondition, "collect_unavailable");
  });

  it("validates phones as E.164", () => {
    const out = validate(submission({
      sender: {name: "Fatou", phoneE164: "646 555 0100"},
      receiver: {name: "Mariama", phoneE164: "+224"},
    }));
    assert.deepEqual(out.errors, ["sender_phone_invalid",
      "receiver_phone_invalid"]);
    const formatted = validate(submission({
      sender: {name: "Fatou", phoneE164: "+1 (646) 555-0100"}}));
    assert.equal(formatted.record.sender.phoneE164, "+16465550100");
  });

  it("puts Guinea's code back on a receiver's local number typed after a +",
      () => {
        // R-8Q7RP (2026-12-27): "+623567481" was stored as Indonesian.
        const out = validate(submission({
          receiver: {name: "Boubacar", phoneE164: "+623567481"}}));
        assert.deepEqual(out.errors, []);
        assert.equal(out.record.receiver.phoneE164, "+224623567481");
        // A real international number, and the sender, are left alone.
        const abroad = validate(submission({
          sender: {name: "Fatou", phoneE164: "+623567481"},
          receiver: {name: "Ayu", phoneE164: "+6281234567890"}}));
        assert.equal(abroad.record.receiver.phoneE164, "+6281234567890");
        assert.equal(abroad.record.sender.phoneE164, "+623567481");
      });

  it("caps pieces at 20 and needs a description for boxes and items", () => {
    const many = Array.from({length: 21}, () => ({kind: "barrel"}));
    assert.ok(validate(submission({pieces: many})).errors
        .includes("too_many_pieces"));
    assert.deepEqual(validate(submission({pieces: []})).errors,
        ["pieces_required"]);
    assert.deepEqual(validate(submission({pieces: [{kind: "other"}]}))
        .errors, ["piece_description_required"]);
    // "car" became a real kind with docs/ONE_DOOR.md (test/one-door.test.js).
    assert.deepEqual(validate(submission({pieces: [{kind: "plane"}]}))
        .errors, ["piece_kind_invalid", "piece_description_required"]);
  });

  it("limits text lengths", () => {
    assert.deepEqual(validate(submission({
      sender: {name: "x".repeat(81), phoneE164: "+16465550100"}})).errors,
    ["text_too_long"]);
    assert.deepEqual(validate(submission({pieces: [{kind: "box",
      description: "x".repeat(121)}]})).errors, ["text_too_long"]);
  });

  it("checks photos belong to the caller, five at most", () => {
    const own = (n) => `packageRequestPhotos/dala/anon-1/photo-${n}-abcdef.jpg`;
    assert.deepEqual(validate(submission({pieces: [{kind: "box",
      description: "TV", photoPaths: [own(1), own(2)]}]})).errors, []);
    assert.deepEqual(validate(submission({pieces: [{kind: "box",
      description: "TV", photoPaths: [1, 2, 3, 4, 5, 6].map(own)}]})).errors,
    ["too_many_photos"]);
    for (const bad of [
      "packageRequestPhotos/other/anon-1/photo-1-abcdef.jpg",
      "packageRequestPhotos/dala/someone-else/photo-1-abcdef.jpg",
      "packageRequestPhotos/dala/anon-1/../x.jpg",
      "cars/dala/x/photo-1-abcdef.jpg",
    ]) {
      assert.deepEqual(validate(submission({pieces: [{kind: "box",
        description: "TV", photoPaths: [bad]}]})).errors, ["photo_invalid"],
      bad);
    }
    assert.deepEqual(validate(submission({pieces: [{kind: "box",
      description: "TV", photoPaths: [own(1), own(1)]}]})).errors,
    ["photo_invalid"]);
    assert.ok(pr.photoMetadataValid({contentType: "image/jpeg", size: 1000}));
    assert.ok(!pr.photoMetadataValid({contentType: "image/gif", size: 1000}));
    assert.ok(!pr.photoMetadataValid({contentType: "image/jpeg",
      size: 2 * 1024 * 1024}));
  });

  it("plans the day in the business's zone, never a closed day", () => {
    // 11:30 PM Oct 20 in New York is already Oct 21 in UTC: "today" is the
    // 20th there, so the 20th may still be chosen.
    const lateNight = Date.UTC(2026, 9, 21, 3, 30);
    const ok = pr.validateSubmission(submission({plannedDate: "2026-10-20"}),
        {option: option(), business: business(), businessId: "dala",
          uid: "anon-1", nowMs: lateNight});
    assert.deepEqual(ok.errors, []);
    assert.deepEqual(validate(submission({plannedDate: "2026-10-19"})).errors,
        ["planned_date_invalid"]);
    assert.deepEqual(validate(submission({plannedDate: "2026-12-25"})).errors,
        ["planned_date_invalid"]);
    // Sunday Oct 25 2026: closed.
    assert.deepEqual(validate(submission({plannedDate: "2026-10-25"})).errors,
        ["planned_day_closed"]);
    assert.deepEqual(validate(submission({plannedDate: "2026-02-30"})).errors,
        ["planned_date_invalid"]);
  });

  it("needs a pickup address, day and window to be collected", () => {
    const out = validate(submission({handoff: "collect",
      pickup: {address: "", date: "nope", window: "night"}}));
    assert.deepEqual(out.errors, ["pickup_address_required",
      "pickup_date_invalid", "pickup_window_invalid"]);
    const ok = validate(submission({handoff: "collect", locationId: "",
      plannedDate: "", pickup: {address: "12 Grand Concourse",
        date: "2026-10-22", window: "evening", note: "Ring twice"}}));
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.record.location, null);
    assert.equal(ok.record.plannedDate, "");
    assert.equal(ok.record.pickup.window, "evening");
  });

  it("needs a language and an idempotency key", () => {
    assert.deepEqual(validate(submission({language: "de",
      idempotencyKey: "x"})).errors,
    ["language_invalid", "idempotency_key_invalid"]);
  });
});

describe("estimates", () => {
  const stored = () => ({...validate(submission()).record, status: "new"});

  it("sends version 1 by itself only when every piece is priced", () => {
    const allBarrels = validate(submission({pieces: [{kind: "barrel"},
      {kind: "barrel"}]})).record;
    const v1 = pr.automaticEstimate(allBarrels.pieces, NOW);
    assert.equal(v1.version, 1);
    assert.equal(v1.totalCents, 30000);
    assert.equal(v1.auto, true);
    assert.equal(pr.automaticEstimate(stored().pieces, NOW), null);
    const unpriced = validate(submission({pieces: [{kind: "barrel"}]}),
        option(business(), guinea({barrelShippingPrice: 0}))).record;
    assert.equal(pr.automaticEstimate(unpriced.pieces, NOW), null);
  });

  it("needs a price for every piece", () => {
    const request = stored();
    assert.deepEqual(pr.cleanEstimateInput({pieces: [{id: "p1",
      cents: 15000}]}, request, NOW).errors, ["estimate_piece_missing"]);
    assert.deepEqual(pr.cleanEstimateInput({pieces: [{id: "p1", cents: 1},
      {id: "p2", cents: -5}, {id: "p9", cents: 1}]}, request, NOW).errors,
    ["amount_invalid", "estimate_piece_unknown", "estimate_piece_missing"]);
    const ok = pr.cleanEstimateInput({pieces: [{id: "p1", cents: 15000},
      {id: "p2", cents: 4500}], note: "Box weighed"}, request, NOW);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.estimate.totalCents, 19500);
  });

  it("takes a pickup fee and schedule only for a collect request", () => {
    const request = stored();
    assert.deepEqual(pr.cleanEstimateInput({pieces: [{id: "p1", cents: 1},
      {id: "p2", cents: 1}], pickupFeeCents: 2000}, request, NOW).errors,
    ["pickup_fee_invalid"]);
    const collect = {...request, handoff: "collect"};
    const ok = pr.cleanEstimateInput({pieces: [{id: "p1", cents: 100},
      {id: "p2", cents: 100}], pickupFeeCents: 2000,
    pickupSchedule: {date: "2026-10-23", window: "morning"}}, collect, NOW);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.estimate.totalCents, 2200);
  });

  it("sends only over the current version, and not over someone's lock",
      () => {
        const request = {...stored(), status: "estimate_sent",
          estimate: {version: 2}};
        assert.equal(pr.estimateSendRefusal(request, {uid: "a", nowMs: NOW,
          baseVersion: 1}).code, "estimate_stale");
        assert.deepEqual(pr.estimateSendRefusal(request, {uid: "a",
          nowMs: NOW, baseVersion: 1}).details, {currentVersion: 2});
        assert.equal(pr.estimateSendRefusal(request, {uid: "a", nowMs: NOW,
          baseVersion: 2}), null);
        const locked = {...request, lock: {uid: "b", name: "Mariama",
          untilMs: NOW + 60000}};
        assert.deepEqual(pr.estimateSendRefusal(locked, {uid: "a",
          nowMs: NOW, baseVersion: 2}), {code: "estimate_locked",
          details: {lockedByName: "Mariama", untilMs: NOW + 60000}});
        // The holder sends; a lock that ran out stops nobody.
        assert.equal(pr.estimateSendRefusal(locked, {uid: "b", nowMs: NOW,
          baseVersion: 2}), null);
        assert.equal(pr.estimateSendRefusal(locked, {uid: "a",
          nowMs: NOW + 120000, baseVersion: 2}), null);
        assert.equal(pr.estimateSendRefusal({...request, status: "expired"},
            {uid: "a", nowMs: NOW, baseVersion: 2}).code, "request_closed");
        assert.equal(pr.estimateSendRefusal({...request,
          payment: {timing: "card"}}, {uid: "a", nowMs: NOW,
          baseVersion: 2}).code, "card_order");
      });

  it("asks again when the price goes up after confirming; tells when it " +
      "goes down", () => {
    const confirmed = {status: "confirmed", confirmedTotalCents: 20000};
    assert.deepEqual(pr.statusAfterEstimate(confirmed, 25000),
        {status: "estimate_sent", reconfirmRequired: true,
          priceDropped: false});
    assert.deepEqual(pr.statusAfterEstimate(confirmed, 18000),
        {status: "confirmed", reconfirmRequired: false, priceDropped: true});
    assert.deepEqual(pr.statusAfterEstimate(confirmed, 20000),
        {status: "confirmed", reconfirmRequired: false, priceDropped: true});
    assert.deepEqual(pr.statusAfterEstimate({status: "new"}, 1),
        {status: "estimate_sent", reconfirmRequired: false,
          priceDropped: false});
  });
});

describe("the estimate lock", () => {
  const open = {status: "new"};
  it("is taken, extended, and refused to a second person", () => {
    const first = pr.lockDecision(open, {uid: "a", nowMs: NOW});
    assert.equal(first.action, "take");
    assert.equal(first.lock.untilMs, NOW + 15 * 60 * 1000);
    const held = {...open, lock: {uid: "a", name: "Awa",
      untilMs: first.lock.untilMs}};
    assert.equal(pr.lockDecision(held, {uid: "a", nowMs: NOW + 60000})
        .action, "extend");
    const second = pr.lockDecision(held, {uid: "b", nowMs: NOW + 60000});
    assert.equal(second.action, "locked");
    assert.equal(second.previous.name, "Awa");
  });

  it("is taken over after 15 minutes idle", () => {
    const held = {...open, lock: {uid: "a", name: "Awa",
      untilMs: NOW + 15 * 60 * 1000}};
    assert.equal(pr.lockDecision(held, {uid: "b",
      nowMs: NOW + 15 * 60 * 1000}).action, "takeover");
    assert.equal(pr.lockDecision(held, {uid: "b",
      nowMs: NOW + 15 * 60 * 1000 - 1}).action, "locked");
  });

  it("is not offered on a closed or card-paid request", () => {
    assert.equal(pr.lockDecision({status: "received"}, {uid: "a",
      nowMs: NOW}).action, "closed");
    assert.equal(pr.lockDecision({status: "confirmed",
      payment: {timing: "card"}}, {uid: "a", nowMs: NOW}).action, "card");
  });
});

describe("confirming and declining (§4)", () => {
  const sent = {status: "estimate_sent", estimate: {version: 3}};
  it("confirms only the version shown", () => {
    assert.deepEqual(pr.confirmDecision(sent, 3), {action: "confirm"});
    assert.deepEqual(pr.confirmDecision(sent, 2), {action: "refuse",
      code: "estimate_changed", details: {currentVersion: 3}});
    assert.equal(pr.confirmDecision(sent, "3").code, "estimate_changed");
  });

  it("is idempotent once confirmed, and refuses closed requests", () => {
    assert.deepEqual(pr.confirmDecision({...sent, status: "confirmed"}, 1),
        {action: "already"});
    for (const status of ["expired", "cancelled", "declined",
      "customer_declined", "received"]) {
      assert.deepEqual(pr.confirmDecision({...sent, status}, 3),
          {action: "refuse", code: "request_closed", details: {status}});
    }
    assert.equal(pr.confirmDecision({status: "new"}, 1).code,
        "estimate_missing");
  });

  it("lets the customer say no thanks once", () => {
    assert.equal(pr.customerDeclineDecision(sent).action, "decline");
    assert.equal(pr.customerDeclineDecision({status: "customer_declined"})
        .action, "already");
    assert.equal(pr.customerDeclineDecision({status: "expired"}).code,
        "request_closed");
    assert.equal(pr.customerDeclineDecision({status: "confirmed",
      payment: {timing: "card"}}).code, "card_order");
  });

  it("lets staff decline before confirmation and cancel any open one", () => {
    assert.equal(pr.staffCloseRefusal({status: "new"}, "decline"), null);
    assert.equal(pr.staffCloseRefusal({status: "confirmed"}, "decline").code,
        "request_closed");
    assert.equal(pr.staffCloseRefusal({status: "confirmed"}, "cancel"), null);
    assert.equal(pr.staffCloseRefusal({status: "received"}, "cancel").code,
        "request_closed");
    assert.equal(pr.staffCloseRefusal({status: "confirmed",
      payment: {timing: "card"}}, "cancel").code, "card_order");
    assert.deepEqual(pr.cleanReason("  "), {reason: "",
      error: "reason_required"});
    assert.equal(pr.cleanReason("x".repeat(301)).error, "text_too_long");
    assert.equal(pr.cleanReason(" No longer ship there ").reason,
        "No longer ship there");
  });

  it("keeps at most 100 History entries", () => {
    let history = [];
    for (let i = 0; i < 105; i++) {
      history = pr.appendHistory(history, {atMs: i, action: "estimate_sent",
        byUid: "u", byName: "Awa", version: i});
    }
    assert.equal(history.length, 100);
    assert.equal(history[0].version, 5);
  });
});

describe("timers (§7 Timers, §8.9)", () => {
  it("alerts staff at 3 days and expires a never-estimated request at 30",
      () => {
        const request = {status: "new", createdAtMs: NOW, pieces: [],
          reminders: {staff1hAt: NOW, staff4hAt: NOW}};
        assert.deepEqual(pr.nextTimer(request),
            {action: "staff_alert", atMs: NOW + 3 * DAY});
        assert.deepEqual(pr.nextTimer({...request,
          reminders: {...request.reminders, staffAlert3dAt: NOW + 3 * DAY}}),
        {action: "expire", atMs: NOW + 30 * DAY});
      });

  it("reminds once at 24 h and expires 14 days after the last version",
      () => {
        const request = {status: "estimate_sent", createdAtMs: NOW - DAY,
          estimate: {version: 2, sentAtMs: NOW}};
        assert.deepEqual(pr.nextTimer(request),
            {action: "estimate_reminder", atMs: NOW + DAY});
        assert.deepEqual(pr.nextTimer({...request,
          reminders: {estimate24hAt: NOW + DAY}}),
        {action: "expire", atMs: NOW + 14 * DAY});
      });

  it("reminds about the drop-off 3 days after the planned day, in the " +
      "business's zone", () => {
    const request = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-31", timeZone: NY, confirmedAtMs: NOW};
    // Nov 3 2026, 9 AM in New York, after the DST change (EST, UTC-5).
    assert.deepEqual(pr.nextTimer(request), {action: "dropoff_reminder",
      atMs: Date.UTC(2026, 10, 3, 14, 0)});
    // Expires 30 days after the planned day (end of Nov 30 local).
    assert.equal(pr.expiryMs(request), Date.UTC(2026, 11, 1, 5, 0));
  });

  it("expires a confirmed request 30 days after confirming when that is " +
      "later", () => {
    const request = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-21", timeZone: NY,
      confirmedAtMs: NOW + 10 * DAY, reminders: {dropoff3dAt: 1}};
    assert.equal(pr.expiryMs(request), NOW + 40 * DAY);
  });

  it("sends no customer reminder for a collected request", () => {
    const request = {status: "confirmed", handoff: "collect",
      pickup: {date: "2026-10-22"}, timeZone: NY, confirmedAtMs: NOW};
    assert.equal(pr.nextTimer(request).action, "expire");
  });

  it("never expires a card-paid request", () => {
    assert.equal(pr.expiryMs({status: "confirmed",
      payment: {timing: "card"}, confirmedAtMs: NOW}), 0);
    assert.equal(pr.nextTimer({status: "confirmed", handoff: "bring_in",
      payment: {timing: "card"}, confirmedAtMs: NOW}), null);
  });

  it("deletes photos 90 days after a request ends or its line is ready " +
      "for pickup", () => {
    const pieces = [{id: "p1", photoPaths: ["packageRequestPhotos/a/b/c"]}];
    assert.deepEqual(pr.nextTimer({status: "declined", closedAtMs: NOW,
      pieces}), {action: "delete_photos", atMs: NOW + 90 * DAY});
    assert.deepEqual(pr.nextTimer({status: "received", receivedAtMs: NOW,
      pieces}), {action: "check_photos", atMs: NOW + 7 * DAY});
    assert.deepEqual(pr.nextTimer({status: "received", receivedAtMs: NOW,
      pieces}, {lineArrivedAtMs: NOW + 30 * DAY}),
    {action: "delete_photos", atMs: NOW + 120 * DAY});
    assert.equal(pr.nextTimer({status: "declined", closedAtMs: NOW, pieces,
      photosDeletedAt: NOW}), null);
    assert.equal(pr.nextTimer({status: "received", pieces: []}), null);
  });
});

describe("the words in messages", () => {
  const pieces = [{kind: "barrel"}, {kind: "barrel"}, {kind: "box"},
    {kind: "other"}];
  it("counts pieces by kind in both languages", () => {
    assert.equal(pr.describePieces(pieces, "en"),
        "2 barrels, 1 box, 1 item");
    assert.equal(pr.describePieces(pieces, "fr"),
        "2 barils, 1 carton, 1 article");
    assert.equal(pr.describePieces([{kind: "box"}, {kind: "box"}], "en"),
        "2 boxes");
  });

  it("writes money the US way and the French way", () => {
    assert.equal(pr.moneyText(125000, "en"), "$1,250.00");
    assert.equal(pr.moneyText(125000, "fr"), "1 250,00 $");
    assert.equal(pr.moneyText(5, "en"), "$0.05");
  });

  it("writes opening hours in one line, 12-hour in English", () => {
    assert.equal(pr.hoursText(WEEK, "en"),
        "Mon–Fri 9:00 AM–6:00 PM, Sat 10:00 AM–2:00 PM");
    assert.equal(pr.hoursText(WEEK, "fr"),
        "lun.–ven. 9 h 00–18 h 00, sam. 10 h 00–14 h 00");
    assert.equal(pr.hoursText({}, "en"), "by appointment");
  });

  it("fills the estimate template in its approved order with the token " +
      "button", () => {
    assert.equal(requestTemplateForUpdate("estimate_v3"),
        REQUEST_TEMPLATE.PACKAGE_ESTIMATE_2LANG);
    assert.equal(requestTemplateForUpdate("estimate_reminder"),
        REQUEST_TEMPLATE.PACKAGE_ESTIMATE_2LANG);
    assert.equal(requestTemplateForUpdate("dropoff_reminder"),
        REQUEST_TEMPLATE.PACKAGE_DROPOFF_REMINDER_2LANG);
    assert.equal(requestTemplateForUpdate("received"), null);
    assert.equal(REQUEST_TEMPLATE_VARIABLES.package_estimate_2lang.length,
        10);
    assert.equal(REQUEST_TEMPLATE_VARIABLES
        .package_dropoff_reminder_2lang.length, 8);
    const request = {sender: {name: "Fatou"}, businessName: "Dala Shipping",
      estimate: {totalCents: 19500}, pieces, destinationCountryName: "Guinea",
      code: "R-K7M4P", token: "t".repeat(43)};
    const values = pr.requestMessageValues(request,
        {destinationFr: "Guinée", hours: WEEK});
    const body = requestTemplateMessage({phone: "+1 646 555 0100",
      update: "estimate_v2", values});
    assert.equal(body.to, "16465550100");
    assert.equal(body.template.name, "package_estimate_2lang");
    assert.equal(body.template.language.code, "en");
    assert.deepEqual(body.template.components[0].parameters.map((p) =>
      p.text), ["Fatou", "Dala Shipping", "$195.00",
      "2 barrels, 1 box, 1 item", "Guinea", "Dala Shipping", "195,00 $",
      "2 barils, 1 carton, 1 article", "Guinée", "R-K7M4P"]);
    assert.deepEqual(body.template.components[1].parameters,
        [{type: "text", text: "t".repeat(43)}]);
    const reminder = requestTemplateMessage({phone: "+16465550100",
      update: "dropoff_reminder", values});
    assert.deepEqual(reminder.template.components[0].parameters.map((p) =>
      p.text), ["Fatou", "Dala Shipping", "2 barrels, 1 box, 1 item",
      "Mon–Fri 9:00 AM–6:00 PM, Sat 10:00 AM–2:00 PM", "Dala Shipping",
      "2 barils, 1 carton, 1 article",
      "lun.–ven. 9 h 00–18 h 00, sam. 10 h 00–14 h 00", "R-K7M4P"]);
  });
});

describe("what the /e/ page sees", () => {
  it("holds no phone numbers, photos, lock or staff names", () => {
    const record = {...validate(submission({pieces: [{kind: "box",
      description: "TV", photoPaths:
        ["packageRequestPhotos/dala/anon-1/photo-1-abcdef.jpg"]}]})).record,
    status: "estimate_sent", code: "R-K7M4P", token: "secret",
    lock: {uid: "staff", name: "Awa", untilMs: NOW},
    estimate: {version: 1, totalCents: 4500, pieces: [{id: "p1",
      cents: 4500}], sentByName: "Awa", sentByUid: "staff", sentAtMs: NOW},
    confirmedAtMs: NOW};
    const view = pr.publicRequestView("req1", record, business(),
        {hours: WEEK});
    const json = JSON.stringify(view);
    for (const secret of ["+16465550100", "+224", "packageRequestPhotos", "Awa",
      "staff", "secret"]) {
      assert.ok(!json.includes(secret), secret);
    }
    assert.equal(view.pieces[0].photoCount, 1);
    assert.equal(view.estimate.version, 1);
    assert.equal(view.business.phone, "+16465550199");
    assert.equal(view.location.hours.sat.from, "10:00");
    assert.equal(view.confirmedAt, new Date(NOW).toISOString());
  });
});

describe("card barrel orders (§8.10)", () => {
  const shipment = {businessId: "dala", orderId: "o1", quantity: 3,
    unitShippingFee: 150, shippingFee: 450, cardChargeAmountCents: 45000,
    senderName: "Fatou", customerPhone: "+16465550100", customerUid: "u1",
    receiverName: "Mariama", receiverPhone: "+224620000000",
    destinationCountryId: "gn", destinationCountryName: "Guinea",
    pickupRequested: false, officeLocationId: "bronx",
    officeLocationLabel: "Bronx", pickupAddress: "410 E 138th St"};

  it("becomes a confirmed, paid, card request with priced barrels", () => {
    const body = pr.cardRequestFromShipment(shipment, {shipmentId: "s1",
      businessName: "Dala", nowMs: NOW, timeZone: NY});
    assert.equal(body.status, "confirmed");
    assert.equal(body.confirmedVia, "card");
    assert.deepEqual(body.payment, {timing: "card", paidCents: 45000});
    assert.equal(body.pieces.length, 3);
    assert.ok(body.pieces.every((p) => p.kind === "barrel" &&
      p.estimateCents === 15000));
    assert.equal(body.estimate.totalCents, 45000);
    assert.deepEqual(body.cardOrder, {orderId: "o1", shipmentId: "s1"});
    assert.equal(body.sender.uid, "u1");
    assert.equal(pr.cardRequestFromShipment({...shipment, isGuest: true},
        {shipmentId: "s1", nowMs: NOW}).sender.uid, undefined);
  });

  it("keeps the pickup fee of a collected order", () => {
    const body = pr.cardRequestFromShipment({...shipment,
      pickupRequested: true, cardChargeAmountCents: 49000,
      pickupDateTime: new Date(Date.UTC(2026, 9, 22, 14))},
    {shipmentId: "s1", nowMs: NOW, timeZone: NY});
    assert.equal(body.handoff, "collect");
    assert.equal(body.estimate.pickupFeeCents, 4000);
    assert.equal(body.estimate.totalCents, 49000);
    assert.equal(body.pickup.date, "2026-10-22");
  });

  it("ends when the shipment is cancelled or refunded", () => {
    assert.ok(pr.shipmentEndsCardRequest({status: "cancelled"}));
    assert.ok(pr.shipmentEndsCardRequest({paymentStatus: "refunded"}));
    assert.ok(!pr.shipmentEndsCardRequest({status: "pending",
      paymentStatus: "succeeded"}));
  });
});

describe("staff notifications (§8.7)", () => {
  it("speaks the reader's language", () => {
    const request = {sender: {name: "Fatou"}, code: "R-K7M4P",
      pieces: [{kind: "barrel"}]};
    assert.deepEqual(pr.requestNotificationText("new", request, "en"),
        {title: "New package request", body: "Fatou · 1 barrel · R-K7M4P"});
    assert.deepEqual(pr.requestNotificationText("confirmed", request, "fr"),
        {title: "Estimation acceptée", body: "Fatou · 1 baril · R-K7M4P"});
  });
});

describe("the line Received writes (§7 line fields)", () => {
  const request = {
    handoff: "bring_in",
    sender: {name: "Fatou Diallo", phoneE164: "+16465550100"},
    receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
    destinationCountryId: "gn", destinationCountryName: "Guinea",
    pieces: [{id: "p1", kind: "barrel", description: "", estimateCents: 15000},
      {id: "p2", kind: "box", description: "Clothes", estimateCents: null}],
    estimate: {version: 1, pieces: [{id: "p1", cents: 15000},
      {id: "p2", cents: 4500}]},
    payment: {timing: "at_handoff", paidCents: 0},
  };
  const prices = (out) => out.pieces.map((p) => [p.id, p.priceCents]);

  it("prefills final prices from the estimate and refuses half-priced " +
      "loads", () => {
    const out = rr.cleanReceivePieces([{id: "p1"},
      {id: "p2", priceCents: 5000}], request);
    assert.deepEqual(out.errors, []);
    assert.deepEqual(prices(out), [["p1", 15000], ["p2", 5000]]);
    assert.equal(rr.receivedTotalCents(out.pieces), 20000);
    // An empty list keeps every piece at its estimate.
    assert.deepEqual(prices(rr.cleanReceivePieces([], request)),
        [["p1", 15000], ["p2", 4500]]);
    assert.deepEqual(rr.cleanReceivePieces([{id: "p1", priceCents: null},
      {id: "p2"}], request).errors, ["price_required"]);
    assert.deepEqual(rr.cleanReceivePieces([{id: "zz", priceCents: 1},
      {id: "p1", priceCents: -1}], request).errors,
    ["estimate_piece_unknown", "price_invalid"]);
    assert.deepEqual(rr.cleanReceivePieces([{id: "p1"}, {id: "p1"}], request)
        .errors, ["estimate_piece_unknown"]);
    // Every piece is priced now (docs/PACKAGE_PRICE_REQUIRED.md).
    const none = rr.cleanReceivePieces([{id: "p1", priceCents: null},
      {id: "p2", priceCents: null}], request);
    assert.deepEqual(none.errors, ["price_required"]);
    assert.deepEqual(rr.cleanReceivePieces([{id: "p1", priceCents: 0},
      {id: "p2", priceCents: 0}], request).errors,
    ["package_price_required"]);
  });

  it("writes one waiting line with every §7 field", () => {
    const line = rr.requestLineRecord(request, {lineId: "line1",
      requestId: "req1", payOnArrival: false, staffUid: "staff1",
      receivedAt: "TS"});
    for (const field of rr.REQUEST_LINE_FIELDS) {
      assert.ok(field in line, field);
    }
    assert.equal(line.containerId, "");
    assert.equal(line.containerStatus, "waiting");
    assert.equal(line.kind, "other");
    assert.equal(line.quantity, 2);
    // phase 1's summary for old apps (piecesSummaryFields).
    assert.equal(line.description, "Barrel, Clothes");
    assert.equal(line.priceCents, 19500);
    assert.equal(line.paidCents, 0);
    assert.equal(line.pieceCount, 2);
    assert.equal(line.barrelPieces, 1);
    assert.equal(line.packagePieces, 1);
    assert.equal(line.carPieces, 0);
    assert.equal(line.source, "request");
    assert.equal(line.requestId, "req1");
    assert.equal(line.rootLineId, "line1");
    assert.equal(line.partIndex, 1);
    assert.equal(line.receivedAt, "TS");
    assert.equal("receivedAtMs" in line, false);
    assert.equal(line.customerPhone, "+16465550100");
    assert.equal(line.receiverPhone, "+224620000000");
    assert.equal(line.notifyCustomer, true);
    assert.deepEqual(line.pieces, [
      {id: "p1", kind: "barrel", description: "", sizeIn: null,
        priceCents: 15000},
      {id: "p2", kind: "box", description: "Clothes", sizeIn: null,
        priceCents: 4500}]);
  });

  it("is the same document as the counter's line for the same pieces",
      () => {
        const {containerLineRecord, lineReceiptFields} =
          require("../container_manifest");
        const pieces = [
          {kind: "barrel", description: "", priceCents: 15000},
          {kind: "box", description: "Clothes and shoes",
            sizeIn: {l: 24, w: 18, h: 18}, priceCents: 4500},
          {kind: "other", description: "TV", priceCents: 6000}];
        const counter = {
          ...containerLineRecord({kind: "other", pieces, ownerKind: "customer",
            customerName: "Fatou Diallo", customerPhone: "+16465550100",
            receiverName: "Mariama Bah", receiverPhone: "+224620000000",
            notifyCustomer: true, notifyReceiver: true,
            destinationCountryId: "gn", destinationCountryName: "Guinea",
            payOnArrival: false},
          {containerId: "", containerStatus: "waiting",
            addedByStaffId: "staff1"}),
          ...lineReceiptFields({lineId: "line1", source: "counter",
            requestId: "", receivedAt: "TS"}),
        };
        const asked = {...request, pieces: pieces.map((p, i) => ({
          id: `p${i + 1}`, kind: p.kind, description: p.description,
          sizeIn: p.sizeIn || null, estimateCents: p.priceCents})),
        estimate: null};
        const received = rr.requestLineRecord(asked, {lineId: "line1",
          requestId: "req1", staffUid: "staff1", receivedAt: "TS"});
        assert.deepEqual(Object.keys(received).sort(),
            Object.keys(counter).sort());
        assert.deepEqual({...received, source: "counter", requestId: ""},
            counter);
        assert.equal(received.source, "request");
        assert.equal(received.description, "Barrel, Clothes and shoes, TV");

        // Labels: one per piece, "1 of 3", each piece's own name and size.
        const {containerLabelsModel} = require("../container_labels");
        const model = containerLabelsModel({container: null,
          lines: [{...received, trackingCode: "CL-K7M4P2"}],
          business: {name: "Dala"}, consoleUrl: "https://example.test",
          copies: 1});
        assert.deepEqual(model.labels.map((l) =>
          [l.packageNumber, l.packageCount, l.what, l.size]), [
          [1, 3, "Barrel", ""],
          [2, 3, "Clothes and shoes", "24 × 18 × 18 in"],
          [3, 3, "TV", ""]]);

        // Split: two of the three go, one stays as part 2.
        const lp = require("../line_pieces");
        const split = lp.splitPieces(received, 2);
        assert.equal(split.split, true);
        assert.deepEqual(split.going.map((p) => p.id), ["p1", "p2"]);
        assert.deepEqual(split.staying.map((p) => p.id), ["p3"]);

        // Monthly volume reads it like a counter line.
        const vc = require("../volume_counts");
        assert.deepEqual(vc.linePieces(received), vc.linePieces(counter));
        assert.deepEqual(vc.linePieces(received),
            {pieces: 3, barrels: 1, packages: 2, cars: 0});
      });

  it("takes a piece the customer brought on top, drops one that did not " +
      "come, and corrects what one is", () => {
    const out = rr.cleanReceivePieces([{id: "p2", priceCents: 5000,
      description: "Clothes and shoes", sizeIn: {l: 20, w: 20, h: 20}},
    {kind: "box", description: "Shoes", priceCents: 3000}], request);
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.pieces.map((p) => [p.id, p.kind, p.description]),
        [["p2", "box", "Clothes and shoes"], ["p3", "box", "Shoes"]]);
    assert.deepEqual(out.pieces[0].sizeIn, {l: 20, w: 20, h: 20});
    assert.equal(out.added, 1);
    assert.equal(out.removed, 1);
    assert.equal(rr.receivedTotalCents(out.pieces), 8000);
    const line = rr.requestLineRecord(request, {lineId: "l", requestId: "r",
      pieces: out.pieces, staffUid: "s", receivedAt: "TS"});
    assert.equal(line.pieceCount, 2);
    assert.equal(line.barrelPieces, 0);
    assert.equal(line.kind, "other");
    assert.deepEqual(line.pieces.map((p) => p.priceCents), [5000, 3000]);
    assert.deepEqual(rr.cleanReceivePieces([{kind: "tv", priceCents: 1},
      {kind: "other", priceCents: 1}], request).errors,
    ["piece_kind_invalid", "piece_description_required"]);
    assert.deepEqual(rr.cleanReceivePieces([{id: "p1",
      sizeIn: {l: 10, w: "", h: 5}}], request).errors, ["size_invalid"]);
    assert.deepEqual(rr.cleanReceivePieces([{kind: "box",
      description: "x".repeat(121), priceCents: 1}], request).errors,
    ["text_too_long"]);
    const many = Array.from({length: 21}, () => ({kind: "barrel",
      priceCents: 1}));
    assert.deepEqual(rr.cleanReceivePieces(many, request).errors,
        ["too_many_pieces"]);
  });

  it("calls an all-barrel load barrels, and a card one card_order", () => {
    const barrels = {...request, pieces: [{id: "p1", kind: "barrel"},
      {id: "p2", kind: "barrel"}], estimate: null,
    payment: {timing: "card", paidCents: 30000}};
    const out = rr.cleanReceivePieces([{id: "p1", priceCents: 15000},
      {id: "p2", priceCents: 15000}], barrels);
    const line = rr.requestLineRecord(barrels, {lineId: "l", requestId: "r",
      pieces: out.pieces, staffUid: "s", receivedAt: "TS"});
    assert.equal(line.kind, "barrels");
    assert.equal(line.quantity, 2);
    assert.equal(line.description, "");
    assert.equal(line.source, "card_order");
  });

  it("keeps a collected request's pickup fee beside the pieces", () => {
    const collect = {...request, handoff: "collect",
      estimate: {...request.estimate, pickupFeeCents: 2501}};
    // Owner decision 2026-10-18: the pieces open on the estimate's own
    // prices, the fee is the line's own amount (the same numbers in the
    // console's and the app's suites).
    assert.deepEqual([...rr.receivePrefillCents(collect)],
        [["p1", 15000], ["p2", 4500]]);
    assert.equal(rr.receivePrefillPickupFeeCents(collect), 2501);
    const out = rr.cleanReceivePieces([], collect);
    const fee = rr.cleanReceivePickupFee(undefined, collect);
    assert.deepEqual(fee, {pickupFeeCents: 2501, errors: []});
    assert.equal(rr.receivedTotalCents(out.pieces, fee.pickupFeeCents),
        22001);
    const line = rr.requestLineRecord(collect, {lineId: "l", requestId: "r",
      pieces: out.pieces, staffUid: "s", receivedAt: "TS"});
    assert.equal(line.pickupFeeCents, 2501);
    assert.equal(line.priceCents, 22001);
    assert.deepEqual(line.pieces.map((p) => p.priceCents), [15000, 4500]);
    // Staff may change it, to anything whole and not negative.
    assert.deepEqual(rr.cleanReceivePickupFee(2000, collect),
        {pickupFeeCents: 2000, errors: []});
    assert.deepEqual(rr.cleanReceivePickupFee(0, collect),
        {pickupFeeCents: 0, errors: []});
    for (const bad of [-1, 12.5, "", "abc"]) {
      assert.deepEqual(rr.cleanReceivePickupFee(bad, collect).errors,
          ["pickup_fee_invalid"], String(bad));
    }
    const typed = rr.requestLineRecord(collect, {lineId: "l", requestId: "r",
      pieces: out.pieces, pickupFeeCents: 2000, staffUid: "s",
      receivedAt: "TS"});
    assert.equal(typed.priceCents, 21500);
    // A bring-in request has no fee: none prefilled, none taken.
    assert.deepEqual([...rr.receivePrefillCents(request)],
        [["p1", 15000], ["p2", 4500]]);
    assert.equal(rr.receivePrefillPickupFeeCents(request), 0);
    const brought = rr.requestLineRecord(request, {lineId: "l",
      requestId: "r", staffUid: "s", receivedAt: "TS"});
    assert.equal("pickupFeeCents" in brought, false);
    assert.equal(brought.priceCents, 19500);
    assert.deepEqual(rr.cleanReceivePickupFee(2000, request).errors,
        ["pickup_fee_invalid"]);
    assert.deepEqual(rr.cleanReceivePickupFee(0, request),
        {pickupFeeCents: 0, errors: []});
    // Nothing priced yet: the fee waits on the line, no total until the
    // pieces have prices.
    const unpriced = {...collect, estimate: {pickupFeeCents: 2500},
      pieces: [{id: "p1", kind: "box", description: "TV"}]};
    assert.deepEqual([...rr.receivePrefillCents(unpriced)], [["p1", null]]);
    const waiting = rr.requestLineRecord(unpriced, {lineId: "l",
      requestId: "r", staffUid: "s", receivedAt: "TS"});
    assert.equal(waiting.pickupFeeCents, 2500);
    assert.equal(waiting.priceCents, null);
  });

  it("counts the same pieces with or without a pickup fee", () => {
    const collect = {...request, handoff: "collect",
      estimate: {...request.estimate, pickupFeeCents: 2000}};
    const withFee = rr.requestLineRecord(collect, {lineId: "l",
      requestId: "r", staffUid: "s", receivedAt: "TS"});
    const without = rr.requestLineRecord(collect, {lineId: "l",
      requestId: "r", pickupFeeCents: 0, staffUid: "s", receivedAt: "TS"});
    for (const key of ["pieceCount", "barrelPieces", "packagePieces",
      "carPieces", "quantity"]) {
      assert.equal(withFee[key], without[key], key);
    }
    assert.deepEqual(volume.linePieces(withFee), volume.linePieces(without));
    // Changing only the fee touches no month's rollup and no container's.
    const stored = {...without, businessId: "b1", createdAt: new Date()};
    assert.deepEqual(volume.lineWriteTargets({before: stored,
      after: {...stored, pickupFeeCents: 2000, priceCents: 21500},
      id: "l"}), {months: [], containerIds: []});
  });
});

// The counter's look-up by code (docs/AIR_PACKAGES.md §4.10) and the proof
// fields a received line carries (§4.2).
describe("the request code at the counter", () => {
  it("normalizes what was typed or scanned", () => {
    for (const typed of ["R-K7M4P", "r-k7m4p", "RK7M4P", "k7m4p",
      " r k7m4p ", "R - K7M4P", "r-k7-m4p"]) {
      assert.equal(pr.normalizeRequestCode(typed), "R-K7M4P", typed);
    }
    for (const bad of ["", "K7M4", "K7M4P2", "CL-K7M4P2", null, undefined,
      "R-K7M!P"]) {
      assert.equal(pr.normalizeRequestCode(bad), "", String(bad));
    }
  });

  it("keeps a code that starts with R when typed without its prefix", () => {
    // R is a code letter too; stripping it from "RK7M4" lost 1 code in 28.
    for (const typed of ["RK7M4", "rk7m4", "R-RK7M4", "rrk7m4", " r rk7m4 "]) {
      assert.equal(pr.normalizeRequestCode(typed), "R-RK7M4", typed);
    }
    assert.equal(pr.normalizeRequestCode("RRRRR"), "R-RRRRR");
    assert.equal(pr.normalizeRequestCode("R-RRRRR"), "R-RRRRR");
  });

  it("writes the proof fields staff typed on the received line", () => {
    const request = {
      handoff: "bring_in",
      sender: {name: "Fatou Diallo", phoneE164: "+16465550100"},
      receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
      destinationCountryId: "gn", destinationCountryName: "Guinea",
      pieces: [{id: "p1", kind: "barrel", description: "",
        estimateCents: 15000}],
      payment: {timing: "at_handoff", paidCents: 0},
    };
    const copied = "packagePhotos/biz/req/req1abcdefghij_1.jpg";
    const line = rr.requestLineRecord(request, {lineId: "line1",
      requestId: "req1", staffUid: "staff1", receivedAt: "TS",
      photoPaths: [copied],
      contents: [{label: "Phones", quantity: 2}], weightLb: 4,
      declaredValueCents: 50000});
    assert.deepEqual(line.photoPaths, [copied]);
    assert.deepEqual(line.contents,
        [{label: "Phones", quantity: 2, serial: ""}]);
    assert.equal(line.weightLb, 4);
    assert.equal(line.declaredValueCents, 50000);
    const bare = rr.requestLineRecord(request, {lineId: "line1",
      requestId: "req1", staffUid: "staff1", receivedAt: "TS"});
    assert.deepEqual(bare.photoPaths, []);
    assert.deepEqual(bare.contents, []);
    assert.equal(bare.weightLb, null);
    assert.equal(bare.declaredValueCents, null);
  });

  it("is an action on receivePackageRequest for containers or deliveries " +
      "staff, never a new export", () => {
    const {readFileSync} = require("node:fs");
    const path = require("node:path");
    const source = readFileSync(path.join(__dirname, "..", "index.js"),
        "utf8");
    assert.ok(!source.includes("exports.packageRequestAction ="));
    assert.ok(!source.includes("exports.lookupPackageRequest"));
    const from = source.indexOf("exports.receivePackageRequest = onCall(");
    const body = source.slice(from, source.indexOf("\nexports.", from + 1));
    assert.match(body, /action \|\| ""\) === "lookup_code"/);
    const lookup = source.slice(
        source.indexOf("async function lookupPackageRequestByCode("),
        source.indexOf("async function copyRequestPhotos("));
    assert.match(lookup, /\[CONTAINER_SECTION, DELIVERIES_SECTION\]/);
    assert.match(lookup, /packageRequests\.normalizeRequestCode/);
    assert.match(lookup, /requestError\("not-found", "not_found"\)/);
    assert.match(lookup, /const \{token, \.\.\.request\}/);
  });
});

describe("price lists on requests (docs/PACKAGE_PRICE_LIST.md)", () => {
  const listDoc = {routes: {gn: {
    sea: {items: [{id: "i_tv", categoryId: "fragile", label: "TV",
      priceCents: 12000, includedLb: 0}], perLbCents: {clothing: 300},
    boxPricesCents: {small: 2500, medium: 3500},
    departure: {weekdays: ["sat"], everyWeeks: 1, anchorDate: ""}},
    air: {items: [{id: "i_phone", categoryId: "electronics",
      label: "Phone", priceCents: 4000, includedLb: 2}],
    perLbCents: {clothing: 800}, departure: null},
  }}};
  const priced = (biz = business({shipsByAir: true, reviewCount: 4,
    reviewRatingSum: 18, freightCoverageEnabled: true})) =>
    pr.requestOption({businessId: "dala", business: biz,
      destinationId: "gn", destination: guinea(), locations: LOCATIONS,
      priceListDoc: listDoc, nowMs: NOW,
      planned: [{mode: "air", countryId: "gn", dateKey: "2026-10-23",
        departed: false}]});
  const check = (input, opt = priced()) => pr.validateSubmission(input, {
    option: opt, business: business(), businessId: "dala", uid: "anon-1",
    nowMs: NOW, priceListDoc: listDoc});

  it("an option shows prices, departures, rating and cover", () => {
    const opt = priced();
    assert.equal(opt.routes.air.items[0].label, "Phone");
    assert.deepEqual(opt.routes.sea.perLbCents, {clothing: 300});
    assert.deepEqual(opt.departures.air, {dateKey: "2026-10-23",
      source: "planned", approximate: false});
    assert.deepEqual(opt.departures.sea, {dateKey: "2026-10-24",
      source: "schedule", approximate: false});
    assert.equal(opt.rating, 4.5);
    assert.equal(opt.reviewCount, 4);
    assert.equal(opt.coversLoss, true);
    assert.equal(opt.shipsByAir, true);
    assert.equal(opt.pickupPricing, null);
  });

  it("legacy freight departure days are the schedule when none is set", () => {
    const opt = pr.requestOption({businessId: "dala", business: business(),
      destinationId: "gn", destination: guinea({freightAirDepartureDays:
        ["thursday"]}), locations: LOCATIONS, nowMs: NOW});
    assert.equal(opt.departures.air.dateKey, "2026-10-22");
    assert.equal(opt.shipsByAir, false);
    assert.equal(opt.routes.air, null);
  });

  it("air can be on for some countries only (Keren, 2026-12-21)", () => {
    const option = (destinationId, extra) => pr.requestOption({
      businessId: "dala", business: business(extra), destinationId,
      destination: guinea(), locations: LOCATIONS, nowMs: NOW});
    const guineaOnly = {shipsByAir: true, airCountryIds: ["guinea"]};
    assert.equal(option("guinea", guineaOnly).shipsByAir, true);
    assert.equal(option("guinea", guineaOnly).shipsBySea, true,
        "its barrel price keeps it under Sea");
    assert.equal(option("cote-divoire", guineaOnly).shipsByAir, false);
    assert.equal(option("cote-divoire", guineaOnly).shipsBySea, true);
    assert.equal(option("cote-divoire", {shipsByAir: true}).shipsByAir, true,
        "no list means every country, as before");
    assert.equal(option("guinea", {shipsByAir: false,
      airCountryIds: ["guinea"]}).shipsByAir, false);
    const priced = pr.requestOption({businessId: "dala",
      business: business(guineaOnly), destinationId: "gn",
      destination: guinea(), locations: LOCATIONS, nowMs: NOW,
      priceListDoc: listDoc});
    assert.equal(priced.shipsByAir, true, "air prices still say it flies");
  });

  it("prices list pieces by Air and keeps what the customer chose", () => {
    const out = check(submission({shipMode: "air", channel: "web",
      foundVia: "laawol", plannedWindow: {from: "11:00", to: "13:00"},
      pieces: [{priceItemId: "i_phone", quantity: 2},
        {categoryId: "clothing", weightLb: 50, sizePreset: "suitcase"}]}));
    assert.deepEqual(out.errors, []);
    const r = out.record;
    assert.equal(r.shipMode, "air");
    assert.equal(r.foundVia, "laawol");
    assert.equal(r.channel, "web");
    assert.deepEqual(r.plannedWindow, {from: "11:00", to: "13:00"});
    assert.deepEqual(r.pieces.map((p) => [p.description, p.estimateCents]),
        [["2 × Phone", 8000], ["Clothes and fabric · 50 lb", 40000]]);
    assert.equal(r.pieces[1].sizePreset, "suitcase");
    assert.equal(r.pieces[0].price.includedLb, 2);
    assert.ok(pr.automaticEstimate(r.pieces, NOW));
  });

  it("keeps the language the customer writes in, for staff only", () => {
    const typed = check(submission({language: "en", pieces: [{kind: "other",
      description: "des habits pour ma mère", quantity: 1}]}));
    assert.equal(typed.record.language, "en");
    assert.equal(typed.record.customerLanguage, "fr");
    assert.equal(check(submission({language: "fr"})).record.customerLanguage,
        "fr");
    assert.equal(check(submission({language: "en"})).record.customerLanguage,
        "en");
  });

  it("air: what is inside becomes the piece's facts and its words", () => {
    const out = check(submission({shipMode: "air", language: "en",
      pieces: [{kind: "box", description: "", inside: {
        electronics: [{id: "phone", quantity: 2, paidCents: 90000,
          model: "Samsung"}],
        goods: ["clothes", "other"], otherText: " rice  cooker ",
        weight: {value: "40,5", unit: "lb"}}}]}));
    assert.deepEqual(out.errors, []);
    const piece = out.record.pieces[0];
    assert.deepEqual(piece.inside, {
      electronics: [{id: "phone", quantity: 2, paidCents: 90000,
        model: "Samsung"}],
      goods: ["clothes", "other"], otherText: "rice cooker",
      weight: {value: 40.5, unit: "lb"}});
    assert.equal(piece.description,
        "2 × Phone (Samsung), bought for $900 each · " +
        "Clothes, rice cooker · " +
        "about 40.5 lb");
    assert.equal(piece.estimateCents, null, "priced by the business");
  });

  it("air: 'Which one?' names the phone; required; too long refused", () => {
    const out = check(submission({shipMode: "air", language: "en",
      pieces: [{kind: "box", description: "", inside: {electronics: [
        {id: "phone", quantity: 1, paidCents: 60000, model: "  iPhone   13 "},
        {id: "laptop", quantity: 1, paidCents: 30000, model: "HP 15"}]}}]}));
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.record.pieces[0].inside.electronics, [
      {id: "phone", quantity: 1, paidCents: 60000, model: "iPhone 13"},
      {id: "laptop", quantity: 1, paidCents: 30000, model: "HP 15"}]);
    assert.equal(out.record.pieces[0].description,
        "Phone (iPhone 13), bought for $600 · " +
        "Laptop (HP 15), bought for $300");
    // No model: refused, not sent with "model not given" (R-XNVZF).
    const none = check(submission({shipMode: "air", language: "en",
      pieces: [{kind: "box", description: "", inside: {electronics: [
        {id: "phone", quantity: 1, paidCents: 20000, condition: "used"}]}}]}));
    assert.deepEqual(none.errors, ["inside_model_required"]);
    const fr = check(submission({shipMode: "air", language: "fr",
      pieces: [{kind: "box", inside: {electronics: [{id: "phone",
        quantity: 2, paidCents: 50000, model: "Samsung A15"}]}}]}));
    assert.match(fr.record.pieces[0].description,
        /^2 × Téléphone \(Samsung A15\), achetés .+ chacun$/);
    const long = check(submission({shipMode: "air", pieces: [{kind: "box",
      inside: {electronics: [{id: "phone", quantity: 1, paidCents: 100,
        model: "x".repeat(41)}]}}]}));
    assert.ok(long.errors.length > 0);
  });

  it("air: inside in French, and a typed description wins", () => {
    const fr = check(submission({shipMode: "air", language: "fr",
      pieces: [{kind: "box", inside: {electronics: [{id: "laptop",
        quantity: 1, paidCents: 45050, model: "HP 15"}], goods: ["shoes"]}}]}));
    assert.deepEqual(fr.errors, []);
    assert.equal(fr.record.pieces[0].description,
        "Ordinateur portable (HP 15), acheté $450.50 · " +
        "Chaussures");
    const typed = check(submission({shipMode: "air", pieces: [{kind: "box",
      description: "Gifts", inside: {goods: ["food"]}}]}));
    assert.equal(typed.record.pieces[0].description, "Gifts");
    assert.deepEqual(typed.record.pieces[0].inside, {electronics: [],
      goods: ["food"]});
  });

  it("air: a price typed as the model is not a model (R-7GHKT)", () => {
    const send = (model, paidCents, id = "phone") => check(submission({
      shipMode: "air", language: "en", pieces: [{kind: "box", inside: {
        electronics: [{id, quantity: 1, paidCents, model}]}}]}))
        .record?.pieces[0].inside.electronics[0].model;
    const errorsOf = (model, paidCents) => check(submission({shipMode: "air",
      pieces: [{kind: "box", inside: {electronics: [{id: "phone",
        quantity: 1, paidCents, model}]}}]})).errors;
    for (const typed of ["1300", "$1300", "1,300", "1300$", "1300 dollars",
      "1300.00"]) {
      assert.deepEqual(errorsOf(typed, 130000), ["inside_model_required"],
          typed);
    }
    assert.equal(send("13", 130000), "13", "iPhone 13");
    assert.equal(send("iPhone 13", 1300), "iPhone 13");
    assert.equal(send("3310", 130000), "3310");
    assert.deepEqual(errorsOf("450,50", 45050), ["inside_model_required"]);
  });

  it("air: a long list never loses the weight or its unit (R-7GHKT)", () => {
    const send = (inside, language) => check(submission({shipMode: "air",
      language, pieces: [{kind: "box", inside}]})).record.pieces[0];
    const inside = {electronics: [
      {id: "phone", quantity: 1, paidCents: 130000, model: "iPhone 18 Pro Max"},
      {id: "tablet", quantity: 1, paidCents: 30000, model: "Samsung"}],
    goods: ["clothes", "shoes", "beauty"], weight: {value: "2,2", unit: "kg"}};
    const fr = send(inside, "fr");
    assert.ok(fr.description.length <= 120, fr.description);
    assert.match(fr.description, /^Téléphone \(iPhone 18 Pro Max\), acheté/);
    assert.match(fr.description, /… · environ 2,2 kg$/);
    assert.deepEqual(fr.inside.goods, ["clothes", "shoes", "beauty"],
        "every item is still on the request");
    const worst = send({electronics: ["phone", "laptop", "tablet",
      "electronics"].map((id) => ({id, quantity: 50, paidCents: 9999999,
      model: "x".repeat(40), condition: "used"})), goods: ["clothes"],
    weight: {value: "1999.9", unit: "lb"}}, "en");
    assert.ok(worst.description.length <= 120, worst.description);
    assert.match(worst.description, /about 1999\.9 lb$/);
    const {insideSummary} = require("../package_inside");
    const one = insideSummary({electronics: [{id: "laptop", quantity: 50,
      paidCents: 100000000000, currency: "GNF", model: "x".repeat(40),
      condition: "used"}], goods: ["clothes"],
    weight: {value: 1999.9, unit: "lb"}}, "fr");
    assert.ok(one.length <= 120, one);
    assert.match(one, /… · environ 1999,9 lb$/);
  });

  it("air: refuses an electronic item without its price, and bad picks", () => {
    const codes = (inside) => check(submission({shipMode: "air",
      pieces: [{kind: "box", inside}]})).errors;
    assert.deepEqual(codes({electronics: [{id: "phone", quantity: 1}]}),
        ["inside_paid_required"]);
    assert.deepEqual(codes({electronics: [{id: "phone", quantity: 1,
      paidCents: 0}]}), ["inside_paid_invalid"]);
    assert.deepEqual(codes({electronics: [{id: "phone", quantity: 0,
      paidCents: 100}]}), ["inside_quantity_invalid"]);
    assert.deepEqual(codes({goods: ["gold"]}), ["inside_invalid"]);
    assert.deepEqual(codes({goods: ["clothes", "clothes"]}),
        ["inside_invalid"]);
    assert.deepEqual(codes({goods: ["other"]}), ["inside_other_required"]);
    assert.deepEqual(codes({}), ["inside_empty"]);
    assert.deepEqual(codes({goods: ["food"], weight: {value: "abc"}}),
        ["weight_invalid"]);
    assert.deepEqual(codes({goods: ["food"], weight: {value: "950",
      unit: "kg"}}), ["weight_kg_invalid"]);
    assert.deepEqual(codes("phone"), ["inside_invalid"]);
  });

  it("air: new or second hand is kept and said; older apps may omit it", () => {
    const send = (condition, language) => check(submission({shipMode: "air",
      ...(language ? {language} : {}), pieces: [{kind: "box", inside: {
        electronics: [{id: "phone", quantity: 1, paidCents: 60000,
          model: "iPhone 13", ...(condition ? {condition} : {})}]}}]}));
    const used = send("used");
    assert.deepEqual(used.errors, []);
    assert.equal(used.record.pieces[0].inside.electronics[0].condition,
        "used");
    assert.equal(used.record.pieces[0].description,
        "Phone (iPhone 13), second hand, bought for $600");
    assert.equal(send("new", "fr").record.pieces[0].description,
        "Téléphone (iPhone 13), état neuf, acheté $600");
    assert.deepEqual(send("").errors, []);
    assert.deepEqual(send("broken").errors, ["inside_condition_invalid"]);
    assert.deepEqual(send("constructor").errors,
        ["inside_condition_invalid"]);
  });

  it("air without inside (app 1.0.43) and sea with inside keep working", () => {
    const old = check(submission({shipMode: "air", pieces: [{kind: "box",
      description: "Clothes"}]}));
    assert.deepEqual(old.errors, []);
    assert.equal(old.record.pieces[0].inside, undefined);
    const sea = check(submission({pieces: [{kind: "other",
      description: "TV", inside: {goods: ["gold"]}}]}));
    assert.deepEqual(sea.errors, []);
    assert.equal(sea.record.pieces[0].inside, undefined);
  });

  it("an older client keeps sea, no window and no found-via", () => {
    const out = check(submission());
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.shipMode, "sea");
    assert.equal(out.record.plannedWindow, null);
    assert.equal(out.record.foundVia, "");
    assert.equal(out.record.pieces[0].estimateCents, 15000, "barrel price");
  });

  it("refuses Air where the business does not fly, and bad windows", () => {
    const noAir = pr.requestOption({businessId: "dala", business: business(),
      destinationId: "gn", destination: guinea(), locations: LOCATIONS,
      nowMs: NOW});
    assert.equal(check(submission({shipMode: "air"}), noAir).precondition,
        "air_unavailable");
    for (const plannedWindow of [{from: "09:00", to: "12:00"},
      {from: "13:00", to: "15:00"}, {from: "11:00", to: "11:10"}, "x"]) {
      assert.deepEqual(check(submission({plannedWindow})).errors,
          ["window_invalid"], JSON.stringify(plannedWindow));
    }
    assert.deepEqual(check(submission({shipMode: "train"})).errors,
        ["ship_mode_invalid"]);
    assert.deepEqual(check(submission({pieces: [{priceItemId: "i_tv",
      quantity: 0}]})).errors, ["quantity_invalid"]);
  });

  describe("on a kilo price list (docs/SHIPPING_SIMPLE_HOME.md K)", () => {
    const kiloDoc = {weightUnit: "kg", routes: {gn: {
      sea: {items: [{id: "i_phone", categoryId: "electronics",
        label: "Phone", priceCents: 4000, includedLb: 2}],
      perLbCents: {clothing: 700, general: 2500}, unit: "kg",
      departure: null}}}};
    const kiloOpt = () => pr.requestOption({businessId: "dala",
      business: business(), destinationId: "gn", destination: guinea(),
      locations: LOCATIONS, priceListDoc: kiloDoc, nowMs: NOW});
    const kiloCheck = (input) => pr.validateSubmission(input, {
      option: kiloOpt(), business: business(), businessId: "dala",
      uid: "anon-1", nowMs: NOW, priceListDoc: kiloDoc});

    it("the option says its route is kilos; a pounds route says nothing",
        () => {
          assert.equal(kiloOpt().routes.sea.unit, "kg");
          assert.equal(kiloOpt().routes.air, null);
          assert.ok(!("unit" in priced().routes.sea));
          assert.ok(!("unit" in priced().routes.air));
        });

    it("prices kilos typed in the list's unit", () => {
      const out = kiloCheck(submission({pieces: [{categoryId: "general",
        weightLb: 10}]}));
      assert.deepEqual(out.errors, []);
      const piece = out.record.pieces[0];
      assert.equal(piece.estimateCents, 25000);
      assert.equal(piece.description, "General goods · 10 kg");
      assert.equal(piece.price.unit, "kg");
    });

    it("converts pounds a customer typed (and says what it did)", () => {
      const out = kiloCheck(submission({pieces: [{categoryId: "general",
        weightLb: 50, weightUnit: "lb"}]}));
      assert.deepEqual(out.errors, []);
      const piece = out.record.pieces[0];
      assert.equal(piece.price.weightLb, 22.7);
      assert.equal(piece.estimateCents, 56750);
      assert.equal(piece.description, "General goods · 22.7 kg");
    });

    it("refuses more than 900 kg with the kilo message", () => {
      const out = kiloCheck(submission({pieces: [{categoryId: "general",
        weightLb: 901}]}));
      assert.deepEqual(out.errors, ["weight_kg_invalid"]);
      assert.match(pr.REQUEST_MESSAGES.weight_kg_invalid, /kilos/);
      assert.ok(pr.REQUEST_MESSAGES.unit_invalid);
      assert.deepEqual(kiloCheck(submission({pieces: [{categoryId:
        "general", weightLb: 5, weightUnit: "oz"}]})).errors,
      ["unit_invalid"]);
    });

    it("the /e/ page carries the kilo unit on a weighed piece only", () => {
      const record = {...kiloCheck(submission({pieces: [
        {categoryId: "general", weightLb: 10}, {priceItemId: "i_phone"}]}))
          .record, status: "received", code: "R-K7M4P", token: "secret"};
      const view = pr.publicRequestView("req1", record, business(),
          {hours: WEEK});
      assert.equal(view.pieces[0].price.unit, "kg");
      assert.equal(view.pieces[0].price.weightLb, 10);
      assert.equal(view.pieces[1].price.unit, "kg");
      const lb = {...check(submission({pieces: [{categoryId: "clothing",
        weightLb: 50}]})).record, status: "received", code: "R-K7M4P",
      token: "secret"};
      const lbView = pr.publicRequestView("req1", lb, business(),
          {hours: WEEK});
      assert.ok(!("unit" in lbView.pieces[0].price));
    });
  });

  it("a Sea option carries the box prices; Air carries none", () => {
    const opt = priced();
    assert.deepEqual(opt.routes.sea.boxPricesCents,
        {small: 2500, medium: 3500});
    assert.deepEqual(opt.routes.air.boxPricesCents, {});
  });

  it("stores a box's size and inches, and the inches win", () => {
    const out = check(submission({pieces: [
      {kind: "box", boxSize: "small", quantity: 2},
      {kind: "box", boxSize: "small", dimsIn: {l: 20, w: 16, h: 14}},
      {kind: "box", dimsIn: {l: 40, w: 30, h: 30}},
      {kind: "box", boxSize: "large"},
    ]}));
    assert.deepEqual(out.errors, []);
    const [a, b, c, d] = out.record.pieces;
    assert.equal(a.boxSize, "small");
    assert.equal(a.dimsIn, null);
    assert.equal(a.description, "2 × Small box");
    assert.equal(a.estimateCents, 5000);
    assert.equal(a.price.source, "box_size");
    assert.equal(a.price.boxSize, "small");
    assert.equal(b.boxSize, "medium", "inches beat the chosen size");
    assert.deepEqual(b.dimsIn, {l: 20, w: 16, h: 14});
    assert.equal(b.estimateCents, 3500);
    assert.equal(c.boxSize, "xl");
    assert.equal(c.estimateCents, null, "extra large is quoted");
    assert.equal(c.price, undefined);
    assert.equal(d.boxSize, "large");
    assert.equal(d.estimateCents, null, "this business did not price Large");
  });

  it("describes a box in the customer's language", () => {
    const out = check(submission({language: "fr", pieces: [
      {kind: "box", boxSize: "medium"}]}));
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.pieces[0].description, "Boîte moyenne");
    assert.equal(out.record.pieces[0].price.label, "Medium box");
  });

  it("refuses a box with a bad size or bad inches", () => {
    assert.deepEqual(check(submission({pieces: [{kind: "box",
      boxSize: "huge"}]})).errors, ["box_size_invalid"]);
    for (const dimsIn of [{l: 0, w: 5, h: 5}, {l: 121, w: 5, h: 5},
      {l: "NaN", w: 5, h: 5}, {l: 5, w: 5}, "20x16x14"]) {
      assert.deepEqual(check(submission({pieces: [{kind: "box",
        boxSize: "small", dimsIn}]})).errors, ["dims_invalid"],
      JSON.stringify(dimsIn));
    }
    for (const code of ["box_size_invalid", "dims_invalid"]) {
      assert.ok(pr.REQUEST_MESSAGES[code], code);
    }
  });

  it("an older box (a description only) is stored as before", () => {
    const out = check(submission({pieces: [{kind: "box",
      description: "Blue box"}]}));
    assert.deepEqual(out.errors, []);
    const piece = out.record.pieces[0];
    assert.equal(piece.boxSize, undefined);
    assert.equal(piece.dimsIn, undefined);
    assert.equal(piece.estimateCents, null);
  });

  it("the /e/ page shows each box's size, inches and price source", () => {
    const record = {...check(submission({pieces: [
      {kind: "box", dimsIn: {l: 20, w: 16, h: 14}}, {kind: "barrel"}]}))
        .record,
    status: "received", code: "R-K7M4P", token: "secret"};
    const view = pr.publicRequestView("req1", record, business(),
        {hours: WEEK});
    assert.equal(view.pieces[0].boxSize, "medium");
    assert.deepEqual(view.pieces[0].dimsIn, {l: 20, w: 16, h: 14});
    assert.equal(view.pieces[0].price.boxSize, "medium");
    assert.equal(view.pieces[0].price.source, "box_size");
    assert.equal(view.pieces[1].boxSize, "");
    assert.equal(view.pieces[1].price.boxSize, "");
  });

  it("a pickup window may be two hours", () => {
    const pickup = {address: "1 Main St", date: "2026-10-22",
      window: "14:00-16:00"};
    const out = check(submission({handoff: "collect", pickup}));
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.pickup.window, "14:00-16:00");
    assert.deepEqual(check(submission({handoff: "collect",
      pickup: {...pickup, window: "06:00-08:00"}})).errors,
    ["pickup_window_invalid"]);
  });

  it("a windowed drop-off gets the morning reminder and Still coming", () => {
    const request = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-24", plannedWindow: {from: "11:00", to: "13:00"},
      timeZone: NY, confirmedAtMs: NOW, createdAtMs: NOW, reminders: {}};
    const first = pr.nextTimer(request);
    assert.equal(first.action, "dropoff_today");
    assert.equal(new Date(first.atMs).toISOString(),
        "2026-10-24T12:00:00.000Z", "8 AM New York");
    const second = pr.nextTimer({...request,
      reminders: {dropoffTodayAt: first.atMs}});
    assert.equal(second.action, "still_coming");
    assert.equal(new Date(second.atMs).toISOString(),
        "2026-10-25T14:00:00.000Z", "10 AM the day after");
    const values = pr.requestMessageValues({...request, sender: {name: "F"},
      pieces: []}, {update: "dropoff_today", nowMs: first.atMs});
    assert.equal(values.hoursEn, "today, 11:00 AM–1:00 PM");
    assert.equal(values.hoursFr, "aujourd'hui, 11 h 00–13 h 00");
    assert.equal(requestTemplateForUpdate("still_coming"),
        REQUEST_TEMPLATE.PACKAGE_DROPOFF_REMINDER_2LANG);
    // The reminder ahead of the drop-off has its own wording ("See you
    // ..."), filled with the same eight values in the same order.
    assert.equal(requestTemplateForUpdate("dropoff_today"),
        REQUEST_TEMPLATE.PACKAGE_DROPOFF_AHEAD_2LANG);
    assert.equal(REQUEST_TEMPLATE.PACKAGE_DROPOFF_AHEAD_2LANG,
        "package_dropoff_ahead_2lang");
    const T = REQUEST_TEMPLATE;
    assert.deepEqual(REQUEST_TEMPLATE_VARIABLES[T.PACKAGE_DROPOFF_AHEAD_2LANG],
        REQUEST_TEMPLATE_VARIABLES[T.PACKAGE_DROPOFF_REMINDER_2LANG]);
    const message = requestTemplateMessage({phone: "+19175550100",
      update: "dropoff_today", values: {...values, token: "tok"}});
    assert.equal(message.template.name, "package_dropoff_ahead_2lang");
    assert.equal(message.template.components[0].parameters[3].text,
        "today, 11:00 AM–1:00 PM");
    assert.equal(message.template.components[1].parameters[0].text, "tok");
  });

  // R-GY4D8, 2026-11-16: the 8 AM reminder of an 8-10 AM drop-off went out
  // at 8:26 AM (the sweep is hourly), after the window had started.
  it("a morning drop-off is reminded the evening before, as tomorrow", () => {
    const request = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-24", plannedWindow: {from: "08:00", to: "10:00"},
      timeZone: NY, confirmedAtMs: NOW, createdAtMs: NOW, reminders: {}};
    const first = pr.nextTimer(request);
    assert.equal(first.action, "dropoff_today");
    assert.equal(new Date(first.atMs).toISOString(),
        "2026-10-23T22:00:00.000Z", "6 PM New York the evening before");
    assert.equal(pr.dropoffReminderMs(request), first.atMs);
    // Even an hour late (the sweep is hourly) it is still ahead of 8 AM.
    const values = pr.requestMessageValues({...request, sender: {name: "F"},
      pieces: []}, {update: "dropoff_today",
      nowMs: first.atMs + 59 * 60 * 1000});
    assert.equal(values.hoursEn, "tomorrow, 8:00 AM–10:00 AM");
    assert.equal(values.hoursFr, "demain, 8 h 00–10 h 00");
    // 10:59 is still the evening before; 11:00 is 8 AM that day.
    assert.equal(new Date(pr.dropoffReminderMs({...request,
      plannedWindow: {from: "10:30", to: "12:30"}})).toISOString(),
    "2026-10-23T22:00:00.000Z");
    assert.equal(new Date(pr.dropoffReminderMs({...request,
      plannedWindow: {from: "11:00", to: "13:00"}})).toISOString(),
    "2026-10-24T12:00:00.000Z");
  });

  it("a reminder is not sent once the drop-off window has started", () => {
    const request = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-24", plannedWindow: {from: "08:00", to: "10:00"},
      timeZone: NY};
    const eight = Date.parse("2026-10-24T12:00:00.000Z");
    assert.equal(pr.requestMessageSkipReason(request, "dropoff_today",
        eight - 60 * 1000), "");
    assert.match(pr.requestMessageSkipReason(request, "dropoff_today",
        eight + 26 * 60 * 1000), /already started/);
    // Other messages, and callers that give no moment, are untouched.
    assert.equal(pr.requestMessageSkipReason(request, "still_coming",
        eight + 26 * 60 * 1000), "");
    assert.equal(pr.requestMessageSkipReason(request, "dropoff_today"), "");
  });

  it("no reminder when the time was chosen after its moment", () => {
    const base = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-24", plannedWindow: {from: "08:00", to: "10:00"},
      timeZone: NY, createdAtMs: NOW, reminders: {}};
    const evening = Date.parse("2026-10-23T22:00:00.000Z");
    // Confirmed at 9 PM for 8 AM the next morning: they have just seen it.
    const late = pr.nextTimer({...base,
      confirmedAtMs: evening + 3 * 60 * 60 * 1000});
    assert.equal(late.action, "still_coming");
    // Confirmed days ago, then a new time picked after the reminder's
    // moment: the same.
    const moved = pr.nextTimer({...base, confirmedAtMs: NOW,
      plannedSetAtMs: evening + 60 * 1000});
    assert.equal(moved.action, "still_coming");
    // A new time picked before that moment is reminded as usual.
    const early = pr.nextTimer({...base, confirmedAtMs: NOW,
      plannedSetAtMs: evening - 60 * 1000});
    assert.equal(early.action, "dropoff_today");
    assert.equal(early.atMs, evening);
  });

  it("the customer picks a new time and the reminders start over", () => {
    const request = {status: "confirmed", handoff: "bring_in",
      plannedDate: "2026-10-22", timeZone: NY,
      reminders: {dropoffTodayAt: 1, stillComingAt: 2, estimate24hAt: 3}};
    const ok = pr.rescheduleDecision(request, {plannedDate: "2026-10-24",
      plannedWindow: {from: "10:00", to: "12:00"}}, {hours: WEEK,
      nowMs: NOW});
    assert.equal(ok.code, "");
    assert.deepEqual(ok.patch, {plannedDate: "2026-10-24",
      plannedWindow: {from: "10:00", to: "12:00"},
      reminders: {estimate24hAt: 3}, plannedSetAtMs: NOW});
    assert.equal(pr.rescheduleDecision(request, {plannedDate: "2026-10-25",
      plannedWindow: "10:00-12:00"}, {hours: WEEK, nowMs: NOW}).code,
    "planned_day_closed");
    assert.equal(pr.rescheduleDecision({...request, status: "received"},
        {}, {hours: WEEK, nowMs: NOW}).code, "request_closed");
  });

  it("the received line keeps where the customer found the business", () => {
    const line = rr.requestLineRecord({status: "confirmed",
      handoff: "bring_in", foundVia: "laawol", sender: {name: "F",
        phoneE164: "+16465550100"}, receiver: {name: "M",
        phoneE164: "+224620000000"}, destinationCountryId: "gn",
      destinationCountryName: "Guinea", pieces: [{id: "p1", kind: "box",
        description: "TV", estimateCents: 12000}], estimate: null},
    {lineId: "l1", requestId: "r1", staffUid: "s", receivedAt: "TS"});
    assert.equal(line.foundVia, "laawol");
  });
});

describe("the 'we got your request' message (request_received)", () => {
  it("is for a request that has no estimate, and goes stale after one",
      () => {
        assert.equal(pr.REQUEST_RECEIVED_UPDATE, "request_received");
        assert.equal(pr.requestMessageSkipReason({status: "new"},
            "request_received"), "");
        for (const status of ["estimate_sent", "confirmed"]) {
          assert.match(pr.requestMessageSkipReason({status},
              "request_received"), /already/);
        }
      });

  it("skips every message of a request that has closed", () => {
    for (const status of ["declined", "customer_declined", "cancelled",
      "expired", "received"]) {
      for (const update of ["request_received", "estimate_v1",
        "dropoff_reminder"]) {
        assert.equal(pr.requestMessageSkipReason({status}, update),
            `The request is ${status}.`);
      }
    }
  });

  it("leaves the other messages of an open request alone", () => {
    for (const status of ["new", "estimate_sent", "confirmed"]) {
      assert.equal(pr.requestMessageSkipReason({status}, "estimate_v2"), "");
    }
  });

  it("fills the template from the stored request, in both languages", () => {
    const values = pr.requestMessageValues({
      businessName: "Dala Shipping", code: "R-48KQ2", token: "T".repeat(43),
      sender: {name: "Fatou Diallo"}, destinationCountryName: "Guinea",
      pieces: [{kind: "barrel"}, {kind: "box", description: "Clothes"}],
    }, {update: "request_received", destinationFr: "Guinée"});
    assert.equal(values.requestCode, "R-48KQ2");
    assert.equal(values.destinationEn, "Guinea");
    assert.equal(values.destinationFr, "Guinée");
    assert.ok(values.piecesEn.length > 0 && values.piecesFr.length > 0);
    assert.equal(values.token, "T".repeat(43));
  });
});

describe("ask for a photo", () => {
  const request = (extra = {}) => ({
    status: "new", code: "R-48KQ2", token: "T".repeat(43),
    sender: {name: "Fatou Diallo", phoneE164: "+16465550101"},
    businessName: "Dala Shipping", language: "en",
    pieces: [
      {id: "p1", kind: "barrel", photoPaths: []},
      {id: "p2", kind: "box", description: "Clothes",
        photoPaths: ["packageRequestPhotos/dala/u1/aaaaaaaa.jpg"]},
      {id: "p3", kind: "box", description: "Shoes"},
    ],
    history: [],
    ...extra,
  });
  const who = {nowMs: NOW, uid: "staff1", name: "Mariama"};

  it("asks for the pieces without a photo, with a note and history", () => {
    const d = pr.photoAskDecision(request(), {note: "  Show the label "}, who);
    assert.equal(d.code, undefined);
    assert.deepEqual(d.pieceIds, ["p1", "p3"]);
    assert.deepEqual(d.patch.photoAsk, {askedAtMs: NOW, askedByUid: "staff1",
      askedByName: "Mariama", note: "Show the label",
      pieceIds: ["p1", "p3"], count: 1, doneAtMs: null,
      source: "business", reminders: 0, nextReminderAtMs: NOW + 3 * HOUR});
    assert.equal(d.patch.history.at(-1).action, "photo_asked");
  });

  it("can ask for some of them, and refuses an unknown piece", () => {
    const some = pr.photoAskDecision(request(), {pieceIds: ["p3"]}, who);
    assert.deepEqual(some.patch.photoAsk.pieceIds, ["p3"]);
    assert.equal(pr.photoAskDecision(request(), {pieceIds: ["p9"]}, who).code,
        "photo_ask_piece_unknown");
    // A piece that already has a photo is not asked for.
    assert.equal(pr.photoAskDecision(request(), {pieceIds: ["p2"]}, who).code,
        "photo_ask_nothing_missing");
  });

  it("only while the request waits for a price", () => {
    assert.equal(pr.photoAskDecision(request({status: "estimate_sent"}), {},
        who).code, "photo_ask_not_new");
    assert.equal(pr.photoAskDecision(request({status: "cancelled"}), {}, who)
        .code, "request_closed");
  });

  it("limits the note to 200 characters", () => {
    assert.equal(pr.photoAskDecision(request(), {note: "x".repeat(201)}, who)
        .code, "photo_ask_note_too_long");
    assert.equal(pr.photoAskDecision(request(), {note: "x".repeat(200)}, who)
        .code, undefined);
  });

  it("asks again at most once in 30 minutes", () => {
    const asked = request({photoAsk: {askedAtMs: NOW - 29 * 60 * 1000,
      pieceIds: ["p1"], count: 1, doneAtMs: null}});
    const soon = pr.photoAskDecision(asked, {}, who);
    assert.equal(soon.code, "photo_ask_too_soon");
    assert.equal(soon.details.retryAtMs, NOW - 29 * 60 * 1000 + 30 * 60 * 1000);
    const later = pr.photoAskDecision(request({photoAsk: {
      askedAtMs: NOW - 31 * 60 * 1000, pieceIds: ["p1"], count: 1,
      doneAtMs: null}}), {}, who);
    assert.equal(later.patch.photoAsk.count, 2);
  });

  it("is waiting only while asked, not answered and new", () => {
    assert.equal(pr.waitingForPhoto(request()), false);
    const asked = request({photoAsk: {pieceIds: ["p1"], doneAtMs: null}});
    assert.equal(pr.waitingForPhoto(asked), true);
    assert.equal(pr.waitingForPhoto({...asked, status: "estimate_sent"}),
        false);
    assert.equal(pr.waitingForPhoto({...asked,
      photoAsk: {pieceIds: ["p1"], doneAtMs: NOW}}), false);
  });

  const asked = () => request({photoAsk: {askedAtMs: NOW - 1000,
    askedByUid: "staff1", askedByName: "Mariama", note: "",
    pieceIds: ["p1", "p3"], count: 1, doneAtMs: null}});
  const path = "packageRequestPhotos/dala/link/bbbbbbbbbbbb.jpg";

  it("adds the customer's photo and is done when every asked piece has one",
      () => {
        const first = pr.addPhotoDecision(asked(), {pieceId: "p1"},
            {nowMs: NOW, path});
        assert.equal(first.code, undefined);
        assert.equal(first.firstForPiece, true);
        assert.equal(first.doneNow, false);
        assert.deepEqual(first.patch.pieces[0].photoPaths, [path]);
        assert.equal(first.patch.history.at(-1).action,
            "photo_added_by_customer");
        const afterFirst = {...asked(), ...first.patch};
        const second = pr.addPhotoDecision(afterFirst, {pieceId: "p3"},
            {nowMs: NOW + 1, path: path.replace("bbbb", "cccc")});
        assert.equal(second.doneNow, true);
        assert.equal(second.patch.photoAsk.doneAtMs, NOW + 1);
      });

  it("refuses a closed request, an unknown or unasked piece, a sixth photo",
      () => {
        const args = {nowMs: NOW, path};
        assert.equal(pr.addPhotoDecision(request({status: "confirmed",
          photoAsk: asked().photoAsk}), {pieceId: "p1"}, args).code,
        "request_closed");
        assert.equal(pr.addPhotoDecision(asked(), {pieceId: "p9"}, args).code,
            "photo_piece_unknown");
        assert.equal(pr.addPhotoDecision(asked(), {pieceId: "p2"}, args).code,
            "photo_not_asked");
        assert.equal(pr.addPhotoDecision(request(), {pieceId: "p1"}, args)
            .code, "photo_not_asked");
        const full = asked();
        full.pieces[0].photoPaths = ["a", "b", "c", "d", "e"];
        assert.equal(pr.addPhotoDecision(full, {pieceId: "p1"}, args).code,
            "too_many_photos");
      });

  it("still takes a photo once the estimate is sent", () => {
    const sent = {...asked(), status: "estimate_sent"};
    assert.equal(pr.addPhotoDecision(sent, {pieceId: "p1"},
        {nowMs: NOW, path}).code, undefined);
  });

  it("reads the real image type from the first bytes", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    assert.equal(pr.imageTypeOfBytes(jpeg).ext, "jpg");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0]);
    assert.equal(pr.imageTypeOfBytes(png).type, "image/png");
    const webp = Buffer.from("RIFF0000WEBPVP8 ");
    assert.equal(pr.imageTypeOfBytes(webp).ext, "webp");
    assert.equal(pr.imageTypeOfBytes(Buffer.from("GIF89a....")), null);
    assert.equal(pr.imageTypeOfBytes(Buffer.alloc(0)), null);
  });

  it("checks an upload: base64 text, a real image, under 2 MB", () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(100, 1)]);
    const ok = pr.cleanPhotoUpload(jpeg.toString("base64"));
    assert.equal(ok.type, "image/jpeg");
    assert.equal(pr.cleanPhotoUpload("data:image/jpeg;base64," +
      jpeg.toString("base64")).ext, "jpg");
    assert.equal(pr.cleanPhotoUpload("").code, "photo_bytes_invalid");
    assert.equal(pr.cleanPhotoUpload("not base64!!").code,
        "photo_bytes_invalid");
    assert.equal(pr.cleanPhotoUpload(Buffer.from("hello world, text")
        .toString("base64")).code, "photo_bytes_invalid");
    // A photo right at the browser's ~1.5 MB target passes...
    const target = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(1.5 * 1024 * 1024, 1)]);
    assert.equal(pr.cleanPhotoUpload(target.toString("base64")).type,
        "image/jpeg");
    // ...and 2 MB, the ceiling of every request photo, does not.
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(2 * 1024 * 1024, 1)]);
    assert.equal(pr.cleanPhotoUpload(big.toString("base64")).code,
        "photo_bytes_invalid");
  });

  it("shows the customer only what the page needs", () => {
    assert.equal(pr.publicPhotoAsk(request()), null);
    const view = pr.publicPhotoAsk({...asked(), photoAsk: {...asked().photoAsk,
      note: "The label please"}});
    assert.deepEqual(Object.keys(view).sort(),
        ["askedAt", "done", "note", "pieceIds", "source"]);
    assert.equal(view.done, false);
    assert.equal(pr.publicPhotoAsk({...asked(), status: "cancelled"}), null);
    const page = pr.publicRequestView("r1", asked(), {name: "Dala Shipping"});
    assert.deepEqual(page.photoAsk.pieceIds, ["p1", "p3"]);
    assert.equal(JSON.stringify(page).includes("staff1"), false);
  });

  it("words the message in the request's language, and the staff alert",
      () => {
        const en = pr.photoAskSessionText(request(), "https://x/e/T");
        assert.match(en.body, /Dala Shipping asked for a photo/);
        assert.equal(en.button, "Add a photo");
        const fr = pr.photoAskSessionText(request({language: "fr"}), "u");
        assert.match(fr.body, /vous demande une photo/);
        assert.equal(fr.button, "Ajouter une photo");
        assert.match(pr.requestNotificationText("photo_added", request(), "en")
            .body, /added the photo you asked for — request R-48KQ2/);
        assert.match(pr.requestNotificationText("photo_added", request(), "fr")
            .body, /a ajouté la photo demandée/);
      });

  it("adds the reply line to the session message, never the template", () => {
    const en = pr.photoAskSessionText(request(), "u");
    assert.match(en.body,
        /\n\nYou can also reply to this message with the photo\.$/);
    const fr = pr.photoAskSessionText(request({language: "fr"}), "u");
    assert.match(fr.body,
        /\n\nVous pouvez aussi répondre à ce message avec la photo\.$/);
    assert.ok(en.body.length <= 1000);
  });

  it("words the app push without the note, in both languages", () => {
    const row = request({photoAsk: {pieceIds: ["p1", "p3"],
      note: "Show the label"}});
    assert.deepEqual(pr.photoAskPushText(row, "en"), {
      title: "Dala Shipping asked for a photo",
      body: "Add a photo of barrel, Shoes so they can send your price."});
    assert.deepEqual(pr.photoAskPushText(row, "fr"), {
      title: "Dala Shipping demande une photo",
      body: "Ajoutez une photo de baril, Shoes pour recevoir votre prix."});
    assert.match(pr.photoAskPushText(request({photoAsk: {pieceIds: []}}),
        "en").body, /Add a photo of your package so/);
    assert.equal(pr.photoAskPiecesText(row, "fr"), "baril, Shoes");
  });

  it("checks photo bytes like the page's upload", () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(100)]);
    assert.equal(pr.cleanPhotoBytes(jpeg).ext, "jpg");
    assert.equal(pr.cleanPhotoBytes(Buffer.from("not an image")).code,
        "photo_bytes_invalid");
    assert.equal(pr.cleanPhotoBytes(Buffer.alloc(0)).code,
        "photo_bytes_invalid");
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(2 * 1024 * 1024)]);
    assert.equal(pr.cleanPhotoBytes(big).code, "photo_too_large");
    // A big file that is not an image is invalid, not "too large".
    assert.equal(pr.cleanPhotoBytes(Buffer.alloc(3 * 1024 * 1024)).code,
        "photo_bytes_invalid");
  });

  it("refuses the same stored file twice", () => {
    const first = pr.addPhotoDecision(asked(), {pieceId: "p1"},
        {nowMs: NOW, path});
    const again = pr.addPhotoDecision({...asked(), ...first.patch},
        {pieceId: "p1"}, {nowMs: NOW, path});
    assert.equal(again.code, "photo_duplicate");
  });

  describe("which open ask a WhatsApp photo answers", () => {
    const PHONE = "+16465550101";
    const open = (id, askedAtMs, pieceIds, over = {}) => ({
      ...request({photoAsk: {askedAtMs, pieceIds, doneAtMs: null}, ...over}),
      id});
    it("picks the most recently asked request, first piece without photo",
        () => {
          const older = open("r-old", NOW - 5000, ["p1"]);
          const newer = open("r-new", NOW - 1000, ["p3", "p1"]);
          const t = pr.photoAskTargetForPhone([older, newer], NOW, PHONE);
          assert.deepEqual([t.requestId, t.pieceId], ["r-new", "p3"]);
        });
    it("an ask's requests (no phone given) name one request and piece to " +
        "upload to; a finished ask names none", () => {
      const a = open("child-a", NOW - 1, ["p1"], {askId: "ask1"});
      const b = open("child-b", NOW - 1, ["p1"], {askId: "ask1"});
      const t = pr.photoAskTargetForPhone([a, b], NOW);
      assert.ok(["child-a", "child-b"].includes(t.requestId));
      assert.equal(t.pieceId, "p1");
      a.photoAsk.doneAtMs = NOW;
      b.photoAsk.doneAtMs = NOW;
      assert.equal(pr.photoAskTargetForPhone([a, b], NOW), null);
    });
    it("skips asked pieces that already have a photo", () => {
      // p2 has a photo; asked order p2, p3, p1 -> p3 first.
      const t = pr.photoAskTargetForPhone([open("r", NOW - 1, ["p2", "p3",
        "p1"])], NOW);
      assert.equal(t.pieceId, "p3");
    });
    it("when every asked piece has one, the first under the limit", () => {
      const row = open("r", NOW - 1, ["p2", "p1"]);
      row.pieces[0].photoPaths = ["a"];
      row.pieces[1].photoPaths = ["a", "b", "c", "d", "e"];
      assert.equal(pr.photoAskTargetForPhone([row], NOW).pieceId, "p1");
      row.pieces[0].photoPaths = ["a", "b", "c", "d", "e"];
      assert.equal(pr.photoAskTargetForPhone([row], NOW), null);
    });
    it("ignores done asks, closed requests and other phones", () => {
      const done = open("a", NOW - 1, ["p1"]);
      done.photoAsk.doneAtMs = NOW;
      const closed = open("b", NOW - 1, ["p1"], {status: "confirmed"});
      const noAsk = {...request(), id: "c"};
      const other = open("d", NOW - 1, ["p1"],
          {sender: {name: "X", phoneE164: "+16465559999"}});
      assert.equal(pr.photoAskTargetForPhone([done, closed, noAsk, other],
          NOW, PHONE), null);
      assert.equal(pr.photoAskTargetForPhone([], NOW), null);
      assert.equal(pr.photoAskTargetForPhone(null, NOW), null);
      // An estimate that was already sent still takes the photo.
      const sent = open("e", NOW - 1, ["p1"], {status: "estimate_sent"});
      assert.equal(pr.photoAskTargetForPhone([sent], NOW, PHONE).requestId,
          "e");
    });
  });

  it("words the WhatsApp answer to a photo, in both languages", () => {
    const say = (over) => pr.photoAskReplyText({business: "Dala Shipping",
      ...over});
    assert.equal(say({kind: "more", language: "en", pieceTitle: "barrel",
      remaining: ["Shoes", "Box"]}),
    "Got your photo of barrel. Please also send a photo of: Shoes, Box.");
    assert.equal(say({kind: "more", language: "fr", pieceTitle: "baril",
      remaining: ["Shoes"]}),
    "Merci ! Photo reçue : baril. Envoyez aussi une photo de : Shoes.");
    assert.equal(say({kind: "done", language: "en"}),
        "Got your photo. Dala Shipping will send your price.");
    assert.equal(say({kind: "done", language: "fr"}),
        "Merci ! Photo reçue. Dala Shipping vous enverra votre prix.");
    assert.match(say({kind: "too_large", language: "en"}),
        /too big.*2 MB.*Add a photo/);
    assert.match(say({kind: "too_large", language: "fr"}),
        /trop lourde.*2 Mo/);
    assert.match(say({kind: "unreadable", language: "en"}), /JPEG, PNG/);
    assert.match(say({kind: "unreadable", language: "fr"}), /JPEG, PNG/);
  });

  it("has the bilingual template: name, business, what + note, token",
      () => {
        assert.equal(requestTemplateForUpdate("photo_ask"),
            REQUEST_TEMPLATE.PACKAGE_PHOTO_REQUEST_2LANG);
        assert.equal(REQUEST_TEMPLATE.PACKAGE_PHOTO_REQUEST_2LANG,
            "package_photo_request_2lang");
        const row = request({photoAsk: {pieceIds: ["p1", "p3"],
          note: "Show\nthe   label"}});
        const texts = pr.photoAskTemplateTexts(row);
        assert.equal(texts.en, "barrel, Shoes. Show the label");
        assert.equal(texts.fr, "baril, Shoes. Show the label");
        const message = requestTemplateMessage({phone: "+16465550101",
          update: "photo_ask",
          values: {...pr.requestMessageValues(row, {}),
            photoAskEn: texts.en, photoAskFr: texts.fr}});
        assert.equal(message.template.name, "package_photo_request_2lang");
        assert.deepEqual(message.template.components[0].parameters
            .map((p) => p.text), ["Fatou Diallo", "Dala Shipping",
          texts.en, "Dala Shipping", texts.fr]);
        assert.equal(message.template.components[1].parameters[0].text,
            "T".repeat(43));
      });

  it("falls back to 'your package' and caps the text", () => {
    const none = pr.photoAskTemplateTexts(request({photoAsk: {pieceIds: []}}));
    assert.deepEqual(none, {en: "your package", fr: "votre colis"});
    const long = pr.photoAskTemplateTexts(request({photoAsk: {
      pieceIds: ["p1"], note: "x".repeat(200)}}));
    assert.ok(long.en.length <= 300);
  });
});

describe("send now, add the photo later", () => {
  const pieces = [
    {id: "p1", kind: "barrel"},
    {id: "p2", kind: "box", description: "Clothes", photoPaths: ["a.jpg"]},
    {id: "p3", kind: "box", description: "Shoes", photoPaths: []},
    {id: "p4", kind: "other", description: "Sofa"},
    {id: "p5", kind: "box", estimateCents: 5000},
  ];
  const later = () => pr.photoLaterAsk(pieces, NOW);

  it("asks for the box / other pieces with no photo and no price", () => {
    assert.deepEqual(later(), {askedAtMs: NOW, askedByUid: "",
      askedByName: "", note: "", pieceIds: ["p3", "p4"], count: 0,
      doneAtMs: null, source: "customer", reminders: 0,
      nextReminderAtMs: NOW + 3 * HOUR});
  });

  it("is ignored when no piece needs a photo", () => {
    assert.equal(pr.photoLaterAsk([pieces[0], pieces[1], pieces[4]], NOW),
        null);
    assert.equal(pr.photoLaterAsk([], NOW), null);
    assert.equal(pr.photoLaterAsk(undefined, NOW), null);
  });

  it("writes one history line, and none when there is no ask", () => {
    const h = pr.photoLaterHistory([], later(), "Fatou");
    assert.equal(h.at(-1).action, "photo_later");
    assert.equal(h.at(-1).reason, "p3, p4");
    assert.deepEqual(pr.photoLaterHistory([], null, "Fatou"), []);
  });

  it("does not start the business's 30-minute wait", () => {
    const request = {status: "new", pieces, history: [], photoAsk: later()};
    const who = {nowMs: NOW + 60 * 1000, uid: "s1", name: "Mariama"};
    const d = pr.photoAskDecision(request, {}, who);
    assert.equal(d.code, undefined);
    assert.equal(d.patch.photoAsk.source, "business");
    assert.equal(d.patch.photoAsk.count, 1);
    // Now the business's own ask holds for 30 minutes.
    const again = pr.photoAskDecision({...request,
      photoAsk: d.patch.photoAsk}, {}, {...who, nowMs: who.nowMs + 60000});
    assert.equal(again.code, "photo_ask_too_soon");
  });

  it("is matched by a WhatsApp picture like any open ask", () => {
    const target = pr.photoAskTargetForPhone([{id: "r1", status: "new",
      sender: {phoneE164: "+16465550101"}, pieces, photoAsk: later()}], NOW,
    "+16465550101");
    assert.equal(target.requestId, "r1");
    assert.equal(target.pieceId, "p3");
  });

  it("tells the customer's page who asked", () => {
    const view = pr.publicPhotoAsk({status: "new", photoAsk: later()});
    assert.equal(view.source, "customer");
    assert.equal(pr.publicPhotoAsk({status: "new", photoAsk: {
      ...later(), source: undefined}}).source, "business");
  });

  it("says it in its own words on WhatsApp", () => {
    const request = {businessName: "Dala", code: "R-1", language: "en",
      sender: {name: "Fatou"}, photoAsk: later()};
    const own = pr.photoAskSessionText(request, "https://x/e/t");
    assert.match(own.body, /as soon as it sees your photo/);
    assert.doesNotMatch(own.body, /asked for a photo/);
    const theirs = pr.photoAskSessionText({...request,
      photoAsk: {...later(), source: "business"}}, "https://x/e/t");
    assert.match(theirs.body, /asked for a photo/);
  });

  it("matches the same piece of another business by place and kind", () => {
    const a = [{id: "p1", kind: "box"}, {id: "p2", kind: "other"}];
    const b = [{id: "q1", kind: "box"}, {id: "q2", kind: "other"}];
    assert.equal(pr.siblingPieceId(a, "p2", b), "q2");
    assert.equal(pr.siblingPieceId(a, "p1", [{id: "q1", kind: "other"}]), "");
    assert.equal(pr.siblingPieceId(a, "p9", b), "");
    assert.equal(pr.siblingPieceId(a, "p2", [b[0]]), "");
  });

  it("closing the ask clears its reminder timer", () => {
    const request = {status: "new", pieces: [{id: "p3", kind: "box"}],
      history: [], photoAsk: {...later(), pieceIds: ["p3"]}};
    const d = pr.addPhotoDecision(request, {pieceId: "p3"},
        {nowMs: NOW, path: "x.jpg"});
    assert.equal(d.doneNow, true);
    assert.equal(d.patch.photoAsk.nextReminderAtMs, null);
  });
});

describe("photo reminders", () => {
  // Tuesday 3 PM NY. The ask was made at 12:00 PM, so #1 is due at 3 PM.
  const ask = (extra = {}) => ({status: "new", timeZone: NY,
    businessName: "Dala", history: [],
    pieces: [{id: "p1", kind: "box"}],
    photoAsk: {askedAtMs: NOW - 3 * HOUR, pieceIds: ["p1"], count: 0,
      doneAtMs: null, source: "customer", reminders: 0,
      nextReminderAtMs: NOW, ...extra}});

  it("does nothing before it is due, or when there is no timer", () => {
    assert.equal(pr.photoReminderDecision(ask({nextReminderAtMs: NOW + 1}),
        NOW).action, "none");
    assert.equal(pr.photoReminderDecision({status: "new"}, NOW).action,
        "none");
    assert.equal(pr.photoReminderDecision(ask({nextReminderAtMs: null}),
        NOW).action, "none");
  });

  it("sends #1 and plans #2 for 10 AM the next day", () => {
    const d = pr.photoReminderDecision(ask(), NOW);
    assert.equal(d.action, "send");
    assert.equal(d.number, 1);
    assert.equal(d.patch.photoAsk.reminders, 1);
    // Wednesday, October 21, 10:00 AM in New York.
    assert.equal(d.patch.photoAsk.nextReminderAtMs,
        Date.UTC(2026, 9, 21, 14, 0, 0));
    assert.equal(d.patch.history.at(-1).action, "photo_reminder");
    assert.equal(d.patch.history.at(-1).reason, "#1");
  });

  it("keeps #2 at least 12 hours after #1", () => {
    // #1 goes out at 8 PM: the next 10 AM is 14 h later, fine.
    const at8pm = Date.UTC(2026, 9, 21, 0, 0, 0);
    const d = pr.photoReminderDecision(ask({nextReminderAtMs: at8pm}), at8pm);
    assert.equal(d.patch.photoAsk.nextReminderAtMs,
        Date.UTC(2026, 9, 21, 14, 0, 0));
    // #1 at 9:30 AM would be 24.5 h; and one just before 10 AM the day
    // before's rule never lands under 12 h.
    const at930 = Date.UTC(2026, 9, 21, 13, 30, 0);
    const e = pr.photoReminderDecision(ask({nextReminderAtMs: at930}), at930);
    assert.ok(e.patch.photoAsk.nextReminderAtMs - at930 >= 12 * HOUR);
  });

  it("sends #2 and then stops for good", () => {
    const d = pr.photoReminderDecision(ask({reminders: 1}), NOW);
    assert.equal(d.action, "send");
    assert.equal(d.number, 2);
    assert.equal(d.patch.photoAsk.nextReminderAtMs, null);
    const after = pr.photoReminderDecision(ask({reminders: 2}), NOW);
    assert.equal(after.action, "stop");
    assert.equal(after.patch.photoAsk.nextReminderAtMs, null);
  });

  it("never between 9 PM and 9 AM: waits for 9 AM", () => {
    const night = Date.UTC(2026, 9, 21, 2, 0, 0); // 10 PM Tuesday
    const d = pr.photoReminderDecision(ask({nextReminderAtMs: night}), night);
    assert.equal(d.action, "defer");
    assert.equal(d.patch.photoAsk.nextReminderAtMs,
        Date.UTC(2026, 9, 21, 13, 0, 0));
    assert.equal(d.patch.photoAsk.reminders, 0);
    const early = Date.UTC(2026, 9, 21, 10, 0, 0); // 6 AM Wednesday
    const e = pr.photoReminderDecision(ask({nextReminderAtMs: early}), early);
    assert.equal(e.action, "defer");
    assert.equal(e.patch.photoAsk.nextReminderAtMs,
        Date.UTC(2026, 9, 21, 13, 0, 0));
    // 9:00 AM sharp is allowed.
    const nine = Date.UTC(2026, 9, 21, 13, 0, 0);
    assert.equal(pr.photoReminderDecision(ask({nextReminderAtMs: nine}),
        nine).action, "send");
  });

  it("uses the business's own zone", () => {
    // 3 PM NY is noon in Los Angeles: allowed; 9 PM NY is 6 PM there.
    const la = {...ask(), timeZone: "America/Los_Angeles"};
    const nineNy = Date.UTC(2026, 9, 21, 1, 0, 0);
    la.photoAsk.nextReminderAtMs = nineNy;
    assert.equal(pr.photoReminderDecision(la, nineNy).action, "send");
  });

  it("stops when answered or when the request moved on", () => {
    assert.equal(pr.photoReminderDecision(ask({doneAtMs: NOW - 1}), NOW)
        .action, "stop");
    for (const status of ["confirmed", "cancelled", "declined"]) {
      assert.equal(pr.photoReminderDecision({...ask(), status}, NOW).action,
          "stop");
    }
    assert.equal(pr.photoReminderDecision({...ask(), status: "estimate_sent"},
        NOW).action, "send");
  });

  it("counts business asks the same way", () => {
    const d = pr.photoReminderDecision(ask({source: "business"}), NOW);
    assert.equal(d.action, "send");
  });

  it("writes the same number only once (a re-run sees the bump)", () => {
    const first = pr.photoReminderDecision(ask(), NOW);
    const written = {...ask(), ...first.patch};
    assert.equal(pr.photoReminderDecision(written, NOW).action, "none");
  });

  it("words the push for both languages", () => {
    const request = {businessName: "Dala", pieces: [
      {id: "p1", kind: "box", description: "Shoes"}], photoAsk: {
      pieceIds: ["p1"]}};
    const en = pr.photoReminderPushText(request, "en");
    assert.equal(en.title, "Add your photo to get your price");
    assert.match(en.body, /Dala needs a photo of Shoes/);
    const fr = pr.photoReminderPushText(request, "fr");
    assert.equal(fr.title, "Ajoutez votre photo pour recevoir votre prix");
    assert.match(fr.body, /Dala a besoin d'une photo/);
  });

  it("DST: 10 AM stays 10 AM local across the clock change", () => {
    // Saturday, Oct 31, 2026 4 PM EDT; the next 10 AM is Sunday Nov 1,
    // after the clocks went back at 2 AM (UTC-5).
    const sat = Date.UTC(2026, 9, 31, 20, 0, 0);
    const d = pr.photoReminderDecision(ask({nextReminderAtMs: sat}), sat);
    assert.equal(d.patch.photoAsk.nextReminderAtMs,
        Date.UTC(2026, 10, 1, 15, 0, 0));
  });
});

// ---------------------------------------------------------------------------
// docs/REQUEST_FIXES.md (owner, 2026-12-18): "the business should be able to
// say they can deliver the first item and not the second", and "when a
// business raises the price they should tell a reason".
// ---------------------------------------------------------------------------

describe("a line the business cannot take", () => {
  const stored = () => ({...validate(submission()).record, status: "new"});

  it("is left out of the total and needs no price", () => {
    const ok = pr.cleanEstimateInput({pieces: [{id: "p1", cents: 15000},
      {id: "p2", declined: true}]}, stored(), NOW);
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.estimate.totalCents, 15000);
    assert.deepEqual(ok.estimate.pieces[1], {id: "p2", cents: 0,
      declined: true});
    assert.deepEqual(pr.declinedPieceIds(ok.estimate), ["p2"]);
  });

  it("refusing every line is Not for us, not a price", () => {
    assert.deepEqual(pr.cleanEstimateInput({pieces: [
      {id: "p1", declined: true}, {id: "p2", declined: true}]}, stored(),
    NOW).errors, ["estimate_all_declined"]);
  });

  it("cannot be refused by a new price once the customer agreed", () => {
    assert.deepEqual(pr.cleanEstimateInput({pieces: [{id: "p1", cents: 15000},
      {id: "p2", declined: true}]}, {...stored(), status: "confirmed"},
    NOW).errors, ["decline_after_agreed"]);
  });

  it("one total is shared only by the lines taken", () => {
    const ok = pr.cleanEstimateInput({oneTotal: true, itemsCents: 9000,
      pieces: [{id: "p1"}, {id: "p2", declined: true}]}, stored(), NOW);
    assert.deepEqual(ok.errors, []);
    assert.deepEqual(ok.estimate.pieces.map((r) => [r.id, r.cents,
      r.declined === true]), [["p1", 9000, false], ["p2", 0, true]]);
    assert.equal(ok.estimate.totalCents, 9000);
  });

  it("is not part of the savings or the lines the customer is shown", () => {
    const request = {...stored(), status: "estimate_sent", estimate: {
      version: 1, totalCents: 15000, pickupFeeCents: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 0,
        declined: true}]}};
    const view = pr.publicRequestView("r1", request).estimate;
    assert.deepEqual(view.pieces, [{id: "p1", cents: 15000}]);
    assert.equal(view.clarity.pieces.length, 1);
    assert.equal(view.declined.length, 1);
    assert.equal(view.declined[0].id, "p2");
    assert.equal(pr.sendLessOptions({...request,
      estimate: {...request.estimate, forAll: true}}), null);
  });

  it("goes off the request when the customer accepts, and is kept", () => {
    const request = {...stored(), status: "estimate_sent", estimate: {
      version: 1, totalCents: 15000, pickupFeeCents: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 0,
        declined: true}]}};
    const plan = pr.takenPlan(request, NOW);
    assert.deepEqual(plan.pieces.map((p) => p.id), ["p1"]);
    assert.equal(plan.pieceCount, 1);
    assert.deepEqual(plan.removedPieces.map((p) => [p.id, p.removedBy,
      p.removedAtMs]), [["p2", "business", NOW]]);
    // The page still says what was not taken, after the pieces are gone.
    const after = {...request, ...plan};
    assert.deepEqual(pr.declinedView(after).map((d) => d.id), ["p2"]);
    assert.equal(pr.takenPlan(after, NOW), null);
    // Nothing refused: nothing to do.
    assert.equal(pr.takenPlan({...request, estimate: {
      ...request.estimate, pieces: [{id: "p1", cents: 1},
        {id: "p2", cents: 1}]}}, NOW), null);
  });
});

describe("a raised price says why", () => {
  const sent = (totalCents, pieces) => ({estimate: {version: 1, totalCents,
    pieces: pieces || [{id: "p1", cents: totalCents}]},
  estimateHistory: [{version: 1, totalCents, sentAtMs: NOW - HOUR}]});
  const body = (totalCents, pieces) => ({totalCents,
    pieces: pieces || [{id: "p1", cents: totalCents}]});

  it("a first price, the same price and a lower price need nothing", () => {
    assert.deepEqual(pr.raiseDecision({}, body(5000), {}, {required: true}),
        {code: null, raise: null});
    assert.deepEqual(pr.raiseDecision(sent(5000), body(5000), {},
        {required: true}), {code: null, raise: null});
    assert.deepEqual(pr.raiseDecision(sent(5000), body(4000), {},
        {required: true}), {code: null, raise: null});
  });

  it("a higher price is refused without a reason where one is required",
      () => {
        assert.equal(pr.raiseDecision(sent(7500), body(101500), {},
            {required: true}).code, "raise_reason_required");
        // A request of one business from an older app: kept, no reason.
        assert.deepEqual(pr.raiseDecision(sent(7500), body(101500), {}),
            {code: null, raise: {fromCents: 7500, reason: "", text: ""}});
      });

  it("keeps the reason with the old price", () => {
    assert.deepEqual(pr.raiseDecision(sent(7500), body(101500),
        {raise: {reason: "more_items"}}, {required: true}),
    {code: null, raise: {fromCents: 7500, reason: "more_items", text: ""}});
    assert.deepEqual(pr.raiseDecision(sent(7500), body(8000),
        {raise: {reason: "other", text: " Customs fee went up "}},
        {required: true}).raise,
    {fromCents: 7500, reason: "other", text: "Customs fee went up"});
  });

  it("refuses an unknown reason, another reason with no words, long words " +
      "and contact details", () => {
    const check = (raise, args = {required: true}) =>
      pr.raiseDecision(sent(7500), body(8000), {raise}, args).code;
    assert.equal(check({reason: "because"}), "raise_reason_invalid");
    assert.equal(check({reason: "other", text: "  "}),
        "raise_reason_invalid");
    assert.equal(check({reason: "typo", text: "x".repeat(121)}),
        "raise_reason_invalid");
    assert.equal(check({reason: "other", text: "call 6465550100"},
        {required: true, hasContact: (t) => /\d{7}/.test(t)}),
    "ask_no_contact");
  });

  it("taking a line that was refused before is not a raise", () => {
    const before = sent(5000, [{id: "p1", cents: 5000},
      {id: "p2", cents: 0, declined: true}]);
    assert.deepEqual(pr.raiseDecision(before, body(7000, [
      {id: "p1", cents: 5000}, {id: "p2", cents: 2000}]), {},
    {required: true}), {code: null, raise: null});
  });

  it("the customer is shown every raise, oldest first", () => {
    const request = {estimateHistory: [
      {version: 1, totalCents: 7500, sentAtMs: NOW - 3 * HOUR},
      {version: 2, totalCents: 9000, sentAtMs: NOW - 2 * HOUR,
        raise: {fromCents: 7500, reason: "typo", text: ""}},
      {version: 3, totalCents: 8000, sentAtMs: NOW - HOUR},
      {version: 4, totalCents: 101500, sentAtMs: NOW,
        raise: {fromCents: 8000, reason: "other", text: "50 boxes"}}]};
    assert.deepEqual(pr.raisesOf(request), [
      {fromCents: 7500, toCents: 9000, reason: "typo", text: "",
        atMs: NOW - 2 * HOUR},
      {fromCents: 8000, toCents: 101500, reason: "other", text: "50 boxes",
        atMs: NOW}]);
    assert.deepEqual(pr.raisesOf({}), []);
  });
});

describe("a photo asked for in a question about one item", () => {
  const stored = () => ({...validate(submission()).record, status: "new"});

  it("opens a photo ask for that item", () => {
    const ask = pr.questionPhotoAsk(stored(), "p2",
        {nowMs: NOW, uid: "u1", name: "Awa"});
    assert.deepEqual([ask.pieceIds, ask.source, ask.doneAtMs, ask.count],
        [["p2"], "business", null, 1]);
    assert.equal(pr.questionPhotoAsk(stored(), "p9", {nowMs: NOW}), null);
  });

  it("joins an ask that is already open, served first", () => {
    const request = {...stored(), photoAsk: {askedAtMs: NOW - HOUR,
      pieceIds: ["p1"], source: "customer", doneAtMs: null, count: 0}};
    const ask = pr.questionPhotoAsk(request, "p2", {nowMs: NOW});
    assert.deepEqual([ask.pieceIds, ask.source, ask.askedAtMs],
        [["p2", "p1"], "customer", NOW]);
  });

  it("a photo shared from another business of the ask needs no ask", () => {
    const request = stored();
    assert.equal(pr.addPhotoDecision(request, {pieceId: "p2"},
        {nowMs: NOW, path: "a/b.jpg"}).code, "photo_not_asked");
    const shared = pr.addPhotoDecision(request, {pieceId: "p2"},
        {nowMs: NOW, path: "a/b.jpg", shared: true});
    assert.equal(shared.code, undefined);
    assert.deepEqual(shared.patch.pieces.find((p) => p.id === "p2")
        .photoPaths.slice(-1), ["a/b.jpg"]);
    assert.equal(shared.doneNow, false);
  });
});
