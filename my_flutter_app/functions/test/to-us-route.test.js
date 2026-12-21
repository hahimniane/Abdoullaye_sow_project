/* eslint-disable max-len */
"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const toUs = require("../to_us_route");
const pr = require("../package_requests");
const pay = require("../package_pay_now");
const requestContact = require("../request_contact");
const requestReceive = require("../request_receive");
const {requestTemplateMessage, requestTemplateForUpdate, REQUEST_TEMPLATE_VARIABLES} =
  require("../whatsapp_templates");

// Guinea -> USA by air (docs/GUINEA_TO_USA.md): the route settings, the
// options, the submission, who is the customer, the drop-off message behind
// its switch, the hand-over decision and the views.

const NOW = Date.UTC(2026, 11, 19, 15, 0, 0);

const AIR = {
  items: [{id: "i_phone", categoryId: "electronics", label: "Phone", priceCents: 4000, includedLb: 2}],
  perLbCents: {clothing: 900},
  departure: {weekdays: ["wed"], everyWeeks: 1, anchorDate: ""},
};
const routeInput = (extra = {}) => ({
  originCountryId: "guinea",
  on: true,
  dropoff: {label: "Conakry office", address: "Kaloum, near the port, Conakry",
    phoneE164: "+224620000001"},
  arrival: {city: "New York", state: "New York"},
  air: AIR,
  ...extra,
});
const storedRoute = (extra = {}) => toUs.validateRouteSettings(routeInput(extra)).route;
const business = (extra = {}) => ({
  name: "Keetah Wayz", status: "approved", phone: "+13475550100",
  requestSlug: "keetah-wayz", reviewCount: 2, reviewRatingSum: 9,
  packageRequestSettings: {acceptRequests: false, timeZone: "America/New_York"},
  toUsRoutes: {guinea: storedRoute()},
  ...extra,
});
const option = (biz = business()) => toUs.routeOption({businessId: "keetah",
  business: biz, originId: "guinea", nowMs: NOW});
const submission = (extra = {}) => ({
  direction: "to_us",
  businessId: "keetah",
  originCountryId: "guinea",
  startedBy: "receiver",
  payer: "receiver",
  sender: {name: "Mamadou Bah", phoneE164: "+224620000099"},
  receiver: {name: "Aissatou Bah", phoneE164: "+16465550123",
    address: {street: "12 Main St", city: "Phoenix", state: "AZ", zip: "85001"}},
  pieces: [{priceItemId: "i_phone", quantity: 1}],
  language: "en",
  channel: "web",
  idempotencyKey: "key-12345678",
  ...extra,
});
const validate = (input, biz = business()) => toUs.validateSubmission(input,
    {business: biz, businessId: "keetah", option: option(biz), uid: "anon-1", nowMs: NOW});

describe("direction", () => {
  it("is from_us unless a client says to_us; anything else is refused", () => {
    assert.equal(toUs.directionOf({}), "from_us");
    assert.equal(toUs.directionOf({direction: ""}), "from_us");
    assert.equal(toUs.directionOf({direction: "to_us"}), "to_us");
    assert.equal(toUs.directionOf({direction: "from_us"}), "from_us");
    assert.equal(toUs.directionOf({direction: "sideways"}), "");
    assert.equal(toUs.directionOf(null), "from_us");
  });

  it("a client says it can show the route with directions: [to_us]", () => {
    assert.equal(toUs.clientKnowsToUs({directions: ["to_us"]}), true);
    assert.equal(toUs.clientKnowsToUs({}), false);
    assert.equal(toUs.clientKnowsToUs({directions: "to_us"}), false);
  });

  it("starts in Guinea only today; the list is the one place to add a country", () => {
    assert.deepEqual([...toUs.ORIGIN_IDS], ["guinea"]);
    assert.equal(toUs.originOf("Guinea").id, "guinea");
    assert.equal(toUs.originOf("mali"), null);
    assert.equal(toUs.DESTINATION.id, "united-states");
  });
});

describe("route settings", () => {
  it("stores a complete route: office, arrival city, air prices", () => {
    const out = toUs.validateRouteSettings(routeInput());
    assert.deepEqual(out.errors, []);
    assert.equal(out.originId, "guinea");
    assert.equal(out.route.on, true);
    assert.deepEqual(out.route.dropoff, {id: "to_us_guinea", label: "Conakry office",
      address: "Kaloum, near the port, Conakry", phoneE164: "+224620000001", hours: null});
    assert.deepEqual(out.route.arrival, {city: "New York", state: "NY"});
    assert.equal(out.route.weightUnit, "lb");
    assert.equal(out.route.air.items[0].label, "Phone");
    assert.deepEqual(out.route.air.perLbCents, {clothing: 900});
  });

  it("refuses an incomplete route that is on, with every reason", () => {
    const out = toUs.validateRouteSettings({originCountryId: "guinea", on: true,
      dropoff: {phoneE164: "123"}, arrival: {state: "Narnia"}});
    assert.deepEqual(out.errors.sort(), ["arrival_city_required",
      "arrival_state_invalid", "dropoff_address_required", "dropoff_phone_invalid"].sort());
    assert.equal(out.route, null);
  });

  it("a route can be on with no price list: it is offered, and the business prices each request", () => {
    for (const air of [undefined, {items: [], perLbCents: {}}]) {
      const out = toUs.validateRouteSettings(routeInput({air}));
      assert.deepEqual(out.errors, []);
      assert.equal(out.route.on, true);
      assert.deepEqual(toUs.liveOriginIds({guinea: out.route}), ["guinea"]);
      const option = toUs.routeOption({businessId: "k", originId: "guinea",
        business: {status: "approved", name: "Keetah Wayz", toUsRoutes: {guinea: out.route}}});
      assert.ok(option);
      assert.deepEqual(option.routes.air.items, []);
      assert.deepEqual(option.routes.air.perLbCents, {});
    }
  });

  it("an off route may be saved half done; an unknown start country never", () => {
    assert.deepEqual(toUs.validateRouteSettings({originCountryId: "guinea", on: false}).errors, []);
    assert.deepEqual(toUs.validateRouteSettings(routeInput({originCountryId: "mali"})).errors, ["origin_invalid"]);
  });

  it("air prices follow the price list's rules (no box sizes by air, kilos stamped)", () => {
    const boxes = toUs.validateRouteSettings(routeInput({air: {...AIR, boxPricesCents: {small: 2000}}}));
    assert.deepEqual(boxes.errors, ["box_sizes_sea_only"]);
    const kg = toUs.validateRouteSettings(routeInput({weightUnit: "kg"}));
    assert.equal(kg.route.air.unit, "kg");
    assert.equal(kg.route.weightUnit, "kg");
    assert.deepEqual(toUs.validateRouteSettings(routeInput({weightUnit: "stone"})).errors, ["unit_invalid"]);
  });

  it("office hours reuse the opening-hours week", () => {
    const week = {mon: {open: true, from: "09:00", to: "17:00"}};
    const out = toUs.validateRouteSettings(routeInput({dropoff: {address: "Kaloum", hours: week}}));
    assert.equal(out.route.dropoff.hours.mon.open, true);
    assert.equal(out.route.dropoff.hours.tue.open, false);
    const bad = toUs.validateRouteSettings(routeInput({dropoff: {address: "Kaloum",
      hours: {mon: {open: true, from: "18:00", to: "09:00"}}}}));
    assert.deepEqual(bad.errors, ["hours_invalid"]);
  });

  it("only a complete route that is on is listed (toUsRouteOrigins)", () => {
    assert.deepEqual(toUs.liveOriginIds(toUs.routesOf(business())), ["guinea"]);
    assert.deepEqual(toUs.liveOriginIds(toUs.routesOf(business({toUsRoutes:
      {guinea: storedRoute({on: false})}}))), []);
    assert.deepEqual(toUs.liveOriginIds(toUs.routesOf({})), []);
  });
});

describe("options", () => {
  it("a switched-on approved business offers Guinea -> its arrival city, by air", () => {
    const opt = option();
    assert.equal(opt.direction, "to_us");
    assert.deepEqual(opt.origin, {id: "guinea", name: "Guinea", nameFr: "Guinée", city: "Conakry"});
    assert.deepEqual(opt.country, {id: "united-states", name: "United States"});
    assert.deepEqual(opt.arrival, {city: "New York", state: "NY"});
    assert.equal(opt.dropoff.address, "Kaloum, near the port, Conakry");
    assert.equal(opt.routes.sea, null);
    assert.equal(opt.routes.air.items[0].id, "i_phone");
    assert.equal(opt.shipsByAir, true);
    assert.equal(opt.shipsBySea, false);
    assert.equal(opt.takesCars, false);
    assert.equal(opt.rating, 4.5);
    // Next Wednesday's flight, from the route's own schedule.
    assert.equal(opt.departures.air.dateKey, "2026-12-23");
  });

  it("its own switch decides, not the US -> Africa one", () => {
    assert.ok(option(business({packageRequestSettings: {acceptRequests: false}})));
    assert.equal(option(business({toUsRoutes: {guinea: storedRoute({on: false})}})), null);
    assert.equal(option(business({status: "pending"})), null);
    assert.equal(toUs.routeOption({businessId: "keetah", business: business(), originId: "mali"}), null);
  });
});

describe("submission", () => {
  it("the US side starts it: a drop-off at the Conakry office, by air, to the USA", () => {
    const out = validate(submission());
    assert.deepEqual(out.errors, []);
    assert.equal(out.precondition, "");
    const r = out.record;
    assert.equal(r.direction, "to_us");
    assert.equal(r.originCountryId, "guinea");
    assert.equal(r.destinationCountryId, "united-states");
    assert.equal(r.destinationCountryName, "United States");
    assert.equal(r.handoff, "bring_in");
    assert.equal(r.handoffToArrange, true);
    assert.equal(r.shipMode, "air");
    assert.deepEqual(r.location, {id: "to_us_guinea", label: "Conakry office",
      address: "Kaloum, near the port, Conakry"});
    assert.equal(r.startedBy, "receiver");
    assert.equal(r.payer, "receiver");
    assert.deepEqual(r.sender, {name: "Mamadou Bah", phoneE164: "+224620000099"});
    assert.deepEqual(r.receiver.address, {street: "12 Main St", apartment: "", city: "Phoenix", state: "AZ", zip: "85001"});
    assert.equal(r.toUs.handoverWish, "", "the form did not ask");
    assert.equal(r.toUs.receiverOutsideArrivalState, true);
    assert.equal(r.toUs.handover.mode, "undecided");
    assert.equal(r.toUs.dropoffMessage.status, "pending");
    // Priced by the route's air list, like any air request.
    assert.equal(r.pieces[0].estimateCents, 4000);
    assert.ok(pr.automaticEstimate(r.pieces, NOW));
  });

  it("the Guinea side starts it: no drop-off message needed; a New York receiver is not far", () => {
    const out = validate(submission({startedBy: "sender", payer: "sender",
      receiver: {name: "Aissatou Bah", phoneE164: "+16465550123", address: {city: "Bronx", state: "NY"}}}));
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.toUs.dropoffMessage.status, "not_needed");
    assert.equal(out.record.toUs.receiverOutsideArrivalState, false);
    assert.equal(out.record.receiver.address.zip, "");
  });

  it("what is inside works as for any air request", () => {
    const out = validate(submission({pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "phone", quantity: 1, paidCents: 30000, model: "Tecno Spark 20"}], goods: ["clothes"]}}]}));
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.pieces[0].estimateCents, null, "priced by the business");
    assert.match(out.record.pieces[0].description, /Phone \(Tecno Spark 20\), bought for \$300/);
    assert.deepEqual(validate(submission({pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "phone", quantity: 1, paidCents: 30000}], goods: []}}]})).errors,
    ["inside_model_required"], "R-XNVZF: no phone without its brand or model");
  });

  it("keeps the apartment and what the receiver asked for (pickup or mail it on)", () => {
    const out = validate(submission({handoverWish: "mail",
      receiver: {name: "Aissatou Bah", phoneE164: "+16465550123",
        address: {street: "12 Main St", apartment: "  Apt   4B ", city: "Phoenix", state: "AZ", zip: "85001"}}}));
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.receiver.address.apartment, "Apt 4B");
    assert.equal(out.record.toUs.handoverWish, "mail");
    assert.equal(out.record.toUs.handover.mode, "undecided", "a wish, never the decision");
    const view = pr.publicRequestView("r1", {...out.record, status: "new"}, {});
    assert.equal(view.toUs.handoverWish, "mail");
    assert.ok(!JSON.stringify(view).includes("Apt 4B"), "no street or apartment on /e/");
    assert.equal(validate(submission({handoverWish: "pickup"})).record.toUs.handoverWish, "pickup");
    assert.deepEqual(validate(submission({handoverWish: "drone"})).errors, ["handover_wish_invalid"]);
    const long = validate(submission({receiver: {name: "A", phoneE164: "+16465550123",
      address: {city: "Phoenix", state: "AZ", apartment: "x".repeat(61)}}}));
    assert.deepEqual(long.errors, ["text_too_long"]);
  });

  it("a phone bought in Conakry says its price in Guinean francs", () => {
    const out = validate(submission({pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "phone", quantity: 1, paidCents: 800000000, currency: "GNF", model: "iPhone 13"}], goods: []}}]}));
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.record.pieces[0].inside.electronics, [{id: "phone", quantity: 1, paidCents: 800000000, currency: "GNF", model: "iPhone 13"}]);
    assert.match(out.record.pieces[0].description, /Phone \(iPhone 13\), bought for 8,000,000 GNF/);
    const fr = validate(submission({language: "fr", pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "laptop", quantity: 1, paidCents: 500000000, currency: "GNF", model: "HP 15"}], goods: []}}]}));
    assert.match(fr.record.pieces[0].description, /acheté 5 000 000 GNF/);
    // Dollars stay as before (no currency stored); a GNF price may be far above the dollar cap.
    const usd = validate(submission({pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "phone", quantity: 1, paidCents: 30000, currency: "USD", model: "Samsung"}], goods: []}}]}));
    assert.deepEqual(usd.record.pieces[0].inside.electronics, [{id: "phone", quantity: 1, paidCents: 30000, model: "Samsung"}]);
    assert.deepEqual(validate(submission({pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "phone", quantity: 1, paidCents: 800000000}], goods: []}}]})).errors, ["inside_paid_invalid"]);
    assert.deepEqual(validate(submission({pieces: [{kind: "box", description: "", inside: {
      electronics: [{id: "phone", quantity: 1, paidCents: 100, currency: "EUR"}], goods: []}}]})).errors, ["inside_invalid"]);
  });

  it("refuses every problem at once", () => {
    const out = validate(submission({startedBy: "cousin", payer: "", handoff: "collect", shipMode: "sea",
      receiver: {name: "", phoneE164: "12", address: {city: "", state: "Ontario", zip: "1234"}}}));
    assert.deepEqual(out.errors.sort(), ["handoff_invalid", "payer_invalid", "receiver_city_required",
      "receiver_name_required", "receiver_phone_invalid", "receiver_state_invalid",
      "receiver_zip_invalid", "ship_mode_invalid", "started_by_invalid"].sort());
  });

  it("no route, no ask, no cars", () => {
    assert.equal(toUs.validateSubmission(submission(), {business: business(), businessId: "keetah",
      option: null, uid: "u", nowMs: NOW}).precondition, "to_us_route_unavailable");
    assert.equal(validate(submission({ask: true})).precondition, "to_us_ask_unavailable");
    assert.deepEqual(validate(submission({originCountryId: "mali"})).errors, ["origin_invalid"]);
    assert.equal(validate(submission(), business({status: "pending"})).precondition, "business_unavailable");
    const car = validate(submission({pieces: [{kind: "car", car: {year: 2015, make: "Toyota",
      model: "Corolla", runs: true, vin: "1HGCM82633A004352"}}]}));
    assert.ok(car.errors.length > 0 || car.precondition, "a car never flies");
  });
});

describe("who is the customer", () => {
  const record = validate(submission()).record;
  it("the person who filled the form gets the request's messages", () => {
    assert.equal(toUs.customerSide(record), "receiver");
    assert.deepEqual(toUs.customerOf(record), {name: "Aissatou Bah", phoneE164: "+16465550123"});
    assert.equal(requestContact.customerPhone(record, null), "+16465550123");
    assert.equal(requestContact.senderPhone(record, null), "+224620000099");
    const bySender = {...record, startedBy: "sender"};
    assert.equal(toUs.customerSide(bySender), "sender");
    // Every other request: the sender, as always.
    assert.equal(toUs.customerSide({sender: {}, startedBy: "receiver"}), "sender");
  });

  it("a sealed request's customer number comes from its contact document", () => {
    const sealed = requestContact.seal(record);
    assert.equal(requestContact.customerPhone(sealed.record, null), "");
    assert.equal(requestContact.customerPhone(sealed.record, sealed.contact), "+16465550123");
  });

  it("the request messages greet the customer and say where it lands", () => {
    const values = pr.requestMessageValues({...record, code: "R-ABCDE", token: "t"}, {});
    assert.equal(values.name, "Aissatou Bah");
    assert.equal(values.destinationEn, "New York, United States");
    assert.equal(values.destinationFr, "New York, États-Unis");
  });

  it("the owner is only the signed-in starter", () => {
    assert.equal(toUs.ownerUidOf({ownerUid: "u1"}), "u1");
    assert.equal(toUs.ownerUidOf({sender: {uid: "u2"}}), "");
  });

  it("staff see the route in the new-request push", () => {
    const en = pr.requestNotificationText("new", record, "en");
    assert.equal(en.title, "New request Guinea → USA");
    assert.equal(pr.requestNotificationText("new", record, "fr").title, "Nouvelle demande Guinée → USA");
    assert.equal(pr.requestNotificationText("new", {pieces: []}, "en").title, "New package request");
  });
});

describe("the drop-off message to the sender (switch OFF)", () => {
  const record = {...validate(submission()).record, status: "new", code: "R-ABCDE", token: "T".repeat(43),
    businessName: "Keetah Wayz"};

  it("is off until the owner turns TO_US_DROPOFF_TEMPLATE on", () => {
    assert.equal(toUs.dropoffSwitchOn({}), false);
    assert.equal(toUs.dropoffSwitchOn({TO_US_DROPOFF_TEMPLATE: " ON "}), true);
    assert.deepEqual(toUs.dropoffMessageDecision(record, {switchOn: false}), {send: false, status: "switched_off"});
    assert.deepEqual(toUs.dropoffMessageDecision(record, {switchOn: true}), {send: true, status: "queued"});
  });

  it("only when the US side started it, the request is open and the sender has a number", () => {
    assert.equal(toUs.dropoffMessageDecision({...record, startedBy: "sender"}, {switchOn: true}).status, "not_needed");
    assert.equal(toUs.dropoffMessageDecision({...record, status: "cancelled"}, {switchOn: true}).status, "closed");
    assert.equal(toUs.dropoffMessageDecision({...record, sender: {name: "M"}}, {switchOn: true}).status, "no_phone");
    assert.equal(toUs.dropoffMessageDecision({status: "new"}, {switchOn: true}).status, "not_needed");
  });

  it("fills its ten variables and the /e/ button", () => {
    assert.equal(requestTemplateForUpdate(toUs.DROPOFF_UPDATE), "package_to_us_dropoff_2lang");
    assert.equal(REQUEST_TEMPLATE_VARIABLES.package_to_us_dropoff_2lang.length, 10);
    const body = requestTemplateMessage({phone: "+224620000099", update: toUs.DROPOFF_UPDATE,
      values: toUs.dropoffMessageValues(record)});
    assert.equal(body.to, "224620000099");
    assert.deepEqual(body.template.components[0].parameters.map((p) => p.text), [
      "Mamadou Bah", "Aissatou Bah", "Keetah Wayz", "1 item", "Aissatou Bah", "Keetah Wayz", "1 article",
      "Conakry office, Kaloum, near the port, Conakry", "+224620000001", "R-ABCDE"]);
    assert.equal(body.template.components[1].parameters[0].text, "T".repeat(43));
  });
});

describe("hand-over in the USA", () => {
  const record = {...validate(submission()).record, status: "confirmed"};
  const who = {uid: "staff1", name: "Fanta", nowMs: NOW};

  it("pickup, or mail it on with an optional price the receiver pays", () => {
    assert.deepEqual(toUs.handoverDecision(record, {mode: "pickup"}, who).handover,
        {mode: "pickup", mailCents: null, note: "", byUid: "staff1", byName: "Fanta", atMs: NOW});
    const mail = toUs.handoverDecision(record, {mode: "mail", mailCents: 2500, note: "USPS Priority"}, who);
    assert.equal(mail.handover.mailCents, 2500);
    assert.equal(mail.handover.note, "USPS Priority");
    assert.equal(toUs.handoverDecision({...record, status: "received"}, {mode: "mail"}, who).error, "");
  });

  it("refuses a bad choice, a price on pickup, a closed or other request", () => {
    assert.equal(toUs.handoverDecision(record, {mode: "drone"}, who).error, "handover_invalid");
    assert.equal(toUs.handoverDecision(record, {mode: "pickup", mailCents: 100}, who).error, "mail_price_invalid");
    assert.equal(toUs.handoverDecision(record, {mode: "mail", mailCents: -1}, who).error, "mail_price_invalid");
    assert.equal(toUs.handoverDecision({...record, status: "cancelled"}, {mode: "pickup"}, who).precondition, "request_closed");
    assert.equal(toUs.handoverDecision({status: "new"}, {mode: "pickup"}, who).precondition, "not_to_us");
  });
});

describe("views, money and lines", () => {
  const record = {...validate(submission()).record, status: "confirmed", code: "R-ABCDE"};

  it("the /e/ view adds the route without numbers or street", () => {
    const view = pr.publicRequestView("r1", record, {name: "Keetah Wayz"});
    assert.equal(view.direction, "to_us");
    assert.deepEqual(view.origin, {id: "guinea", name: "Guinea"});
    assert.equal(view.startedBy, "receiver");
    assert.equal(view.payer, "receiver");
    assert.equal(view.receiverCity, "Phoenix");
    assert.equal(view.receiverState, "AZ");
    assert.deepEqual(view.toUs.arrival, {city: "New York", state: "NY"});
    assert.equal(view.toUs.handover.mode, "undecided");
    assert.equal(view.toUs.handoverWish, "");
    assert.ok(!JSON.stringify(view).includes("12 Main St"));
    assert.ok(!JSON.stringify(view).includes("+1646"));
    // Any other request: none of it.
    const other = pr.publicRequestView("r2", {status: "new", pieces: []}, {});
    assert.equal(other.direction, undefined);
    assert.equal(other.toUs, undefined);
  });

  it("Laawol takes no money on the route: Pay now is never offered", () => {
    const priced = {...record, estimate: {totalCents: 4000, pieces: [{id: "p1", cents: 4000}], auto: false}};
    assert.deepEqual(pay.payNowState(priced, {payNow: true}),
        {payable: false, amountCents: 4000, reason: "to_us_route"});
  });

  it("the received line carries the route and flies", () => {
    const line = requestReceive.requestLineRecord(record, {lineId: "l1", requestId: "r1",
      staffUid: "s1", receivedAt: "ts", shipMode: "sea"});
    assert.equal(line.direction, "to_us");
    assert.equal(line.originCountryId, "guinea");
    assert.equal(line.payer, "receiver");
    assert.equal(line.shipMode, "air");
    assert.equal(line.destinationCountryId, "united-states");
    assert.equal(line.customerName, "Mamadou Bah", "the sender hands it over");
    assert.equal(line.receiverName, "Aissatou Bah");
    const plain = requestReceive.requestLineRecord({...record, direction: undefined}, {lineId: "l1",
      requestId: "r1", staffUid: "s1", receivedAt: "ts", shipMode: "sea"});
    assert.equal(plain.direction, undefined);
  });
});

describe("wiring in index.js", () => {
  const {readFileSync} = require("node:fs");
  const path = require("node:path");
  const source = readFileSync(path.join(__dirname, "..", "index.js"), "utf8");
  const body = (start) => {
    const from = source.indexOf(start);
    return source.slice(from, source.indexOf("\nexports.", from + 1));
  };

  it("adds no new export: actions on existing callables", () => {
    assert.ok(!/exports\.[A-Za-z]*ToUs[A-Za-z]* =/.test(source));
    assert.match(body("exports.listPackageRequestOptions = onCall("), /listToUsPackageOptions\(db/);
    assert.match(body("exports.setPackageRequestSettings = onCall("), /"to_us_handover"/);
    assert.match(body("exports.setPackageRequestSettings = onCall("), /"to_us_route"/);
  });

  it("an old client is asked to update instead of seeing a to_us request", () => {
    assert.match(body("exports.getPackageRequestByToken = onCall("),
        /toUsRoute\.isToUs\(row\) && !toUsRoute\.clientKnowsToUs\(request\.data\)/);
  });

  it("a to_us request never gets sender.uid", () => {
    assert.match(source, /\.\.\.\(anonymous \|\| toUs \? \{\} : \{uid\}\)/);
    assert.match(source, /\.\.\.\(toUs && !anonymous \? \{ownerUid: uid\} : \{\}\)/);
  });
});

describe("company hidden from a guest until it answers (docs/HIDE_BUSINESS_NAMES.md)", () => {
  const hidden = () => toUs.validateSubmission(submission(), {business: business(),
    businessId: "keetah", option: option(), uid: "anon-1", nowMs: NOW, namesHidden: true}).record;
  const view = (request) => pr.publicRequestView("r1", {status: "new", code: "R-ABCDE", language: "en",
    ...request}, business(), {nowMs: NOW});

  it("the form gets the trip and prices, never who, where or how many", () => {
    const rows = toUs.hiddenOptions([option(), {...option(), businessId: "other", businessName: "Other"}]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].companyHidden, true);
    assert.doesNotMatch(JSON.stringify({...rows[0], businessId: ""}), /Keetah|keetah-wayz|Kaloum|\+224620000001|\+13475550100/);
    assert.equal(rows[0].routes.air.items[0].label, "Phone");
  });

  it("the request page hides the name and the office, then shows both with the price", () => {
    const before = view(hidden());
    assert.equal(before.business.name, "A company");
    assert.equal(before.location, null);
    assert.equal(before.toUs.companyHidden, true);
    assert.doesNotMatch(JSON.stringify(before), /Keetah|Kaloum|\+224620000001|\+13475550100/);
    const after = view({...hidden(), status: "estimate_sent", estimate: {version: 1, totalCents: 8000, lines: []}});
    assert.equal(after.business.name, "Keetah Wayz");
    assert.equal(after.toUs.dropoff.address, "Kaloum, near the port, Conakry");
    assert.equal(after.toUs.companyHidden, undefined);
  });

  it("the messages say \"A company\" too; a request that was never hidden is as before", () => {
    assert.equal(pr.requestMessageValues(hidden(), {nowMs: NOW}).business, "A company");
    assert.equal(pr.requestMessageValues(hidden(), {nowMs: NOW}).businessFr, "Une entreprise");
    const open = view(validate(submission()).record);
    assert.equal(open.business.name, "Keetah Wayz");
    assert.equal(open.toUs.dropoff.label, "Conakry office");
  });
});
