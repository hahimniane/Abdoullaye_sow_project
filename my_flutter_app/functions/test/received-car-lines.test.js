"use strict";

// Received makes a real car line for each car of a request
// (docs/ONE_DOOR.md section 5): the split, the car line's shape (the same as
// a car staff add by hand), the VIN rules, the money spread over the lines,
// and the source contracts of the transaction in index.js. Company A only.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");

const rr = require("../request_receive");
const cm = require("../container_manifest");
const lp = require("../line_pieces");
const pr = require("../package_requests");
const pay = require("../package_pay_now");
const insights = require("../insights");

const indexSource = fs.readFileSync(path.join(__dirname, "..", "index.js"),
    "utf8");

const car = (id, extra = {}) => ({id, kind: "car",
  description: "2019 Toyota Camry", sizeIn: null, photoPaths: [],
  estimateCents: null,
  car: {year: 2019, make: "Toyota", model: "Camry", runs: true,
    vin: "1HGCM82633A004352", transport: "enclosed", ...extra}});
const barrel = (id) => ({id, kind: "barrel", description: "", sizeIn: null,
  photoPaths: [], estimateCents: 15000});
const request = (pieces, extra = {}) => ({
  status: "confirmed",
  handoff: "bring_in",
  pieces,
  estimate: {version: 1, pieces: pieces.map((p) => ({id: p.id,
    cents: p.kind === "car" ? 120000 : 15000}))},
  sender: {name: "Sender One", phoneE164: "+16465550100"},
  receiver: {name: "Receiver Two", phoneE164: "+224620000000"},
  destinationCountryId: "x",
  destinationCountryName: "Country X",
  foundVia: "laawol",
  ...extra,
});

describe("Received splits a request into lines", () => {
  it("mixed: the package line and one car line", () => {
    const out = rr.cleanReceivePieces([],
        request([barrel("p1"), car("p2")]));
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.pieces.map((p) => p.id), ["p1"]);
    assert.deepEqual(out.cars.map((c) => c.id), ["p2"]);
    const plan = rr.receivedPlan(out, 0);
    assert.equal(plan.lineCount, 2);
    assert.equal(plan.packageLine.priceCents, 15000);
    assert.equal(plan.cars[0].priceCents, 120000);
    assert.equal(plan.totalCents, 135000);
  });

  it("cars only: no package line at all", () => {
    const out = rr.cleanReceivePieces([], request([car("p1")]));
    assert.deepEqual(out.errors, []);
    const plan = rr.receivedPlan(out, 0);
    assert.equal(plan.packageLine, null);
    assert.equal(plan.lineCount, 1);
    assert.equal(plan.totalCents, 120000);
  });

  it("several cars: one line each, each with its own VIN", () => {
    const row = request([car("p1"), car("p2", {vin: "2T1BURHE0JC034461"}),
      barrel("p3")]);
    const out = rr.cleanReceivePieces([], row);
    assert.deepEqual(out.errors, []);
    assert.equal(rr.receivedPlan(out, 0).lineCount, 3);
    assert.deepEqual(out.cars.map((c) => c.vin),
        ["1HGCM82633A004352", "2T1BURHE0JC034461"]);
  });

  it("a request without cars is one package line, as before", () => {
    const out = rr.cleanReceivePieces([], request([barrel("p1")]));
    const plan = rr.receivedPlan(out, 0);
    assert.equal(plan.lineCount, 1);
    assert.equal(plan.cars.length, 0);
    assert.equal(plan.packageLine.priceCents, 15000);
  });

  it("a car left out (it did not come) is removed, not an error", () => {
    const out = rr.cleanReceivePieces([{id: "p1", priceCents: 15000}],
        request([barrel("p1"), car("p2")]));
    assert.deepEqual(out.errors, []);
    assert.equal(out.cars.length, 0);
    assert.equal(out.removed, 1);
  });

  it("every car at the counter is priced; a request is more than $0", () => {
    const unpriced = request([car("p1")], {estimate: null});
    assert.ok(rr.cleanReceivePieces([], unpriced).errors
        .includes("price_required"));
    const typed = rr.cleanReceivePieces([{id: "p1", priceCents: 90000}],
        unpriced);
    assert.deepEqual(typed.errors, []);
    assert.equal(typed.cars[0].priceCents, 90000);
    const zero = rr.cleanReceivePieces([{id: "p1", priceCents: 0}], unpriced);
    assert.ok(zero.errors.includes("package_price_required"));
  });

  it("staff may add pieces but never a car at Received", () => {
    const out = rr.cleanReceivePieces([{id: "p1", priceCents: 15000},
      {kind: "car", description: "Camry", priceCents: 5000}],
    request([barrel("p1")]));
    assert.ok(out.errors.includes("piece_kind_invalid"));
  });

  it("the 20-piece cap counts the cars", () => {
    const pieces = Array.from({length: 19}, (_, i) => barrel(`p${i + 1}`));
    const row = request([...pieces, car("p20")]);
    assert.deepEqual(rr.cleanReceivePieces([], row).errors, []);
    const extra = [...row.pieces.map((p) => ({id: p.id, priceCents: 100})),
      {kind: "box", description: "One more", priceCents: 100}];
    assert.ok(rr.cleanReceivePieces(extra, row).errors
        .includes("too_many_pieces"));
  });
});

describe("the VIN of a car line", () => {
  it("staff type it when the customer gave none (the counter's rule: " +
      "six to seventeen characters)", () => {
    const row = request([car("p1", {vin: undefined})]);
    const none = rr.cleanReceivePieces([], row);
    assert.ok(none.errors.includes("vin_required"));
    const short = rr.cleanReceivePieces([{id: "p1", vin: "12345",
      priceCents: 1000}], row);
    assert.ok(short.errors.includes("vin_required"));
    const typed = rr.cleanReceivePieces([{id: "p1", vin: " 1hgcm82633a004352 ",
      priceCents: 1000}], row);
    assert.deepEqual(typed.errors, []);
    assert.equal(typed.cars[0].vin, "1HGCM82633A004352");
    // The same rule container_manifest applies to a car staff add by hand.
    assert.ok(cm.validateContainerLine({kind: "car", vinNumber: "12345",
      ownerKind: "customer", receiverName: "R", receiverPhone: "+16465550100",
      priceCents: 100}).includes("vin_required"));
  });

  it("staff may correct the customer's VIN", () => {
    const out = rr.cleanReceivePieces([{id: "p1", vin: "2T1BURHE0JC034461",
      priceCents: 1000}], request([car("p1")]));
    assert.equal(out.cars[0].vin, "2T1BURHE0JC034461");
  });

  it("two cars of one request cannot share a VIN", () => {
    const out = rr.cleanReceivePieces([], request([car("p1"), car("p2")]));
    assert.ok(out.errors.includes("vin_duplicate"));
  });

  it("a VIN already waiting or on a container refuses the whole Received " +
      "with the same lock rule as addWaitingPackage", () => {
    const start = indexSource.indexOf("exports.receivePackageRequest");
    const end = indexSource.indexOf("function receivedLinesResult");
    const body = indexSource.slice(start, end);
    assert.match(body, /takeVinLock\(tx, db, \{businessId,/);
    assert.match(body, /containerVinLockRef\(db, businessId, car\.vin\)/);
    // The refusal names the car so the screen can say which.
    assert.match(body, /pieceId: one\.pieceIds\[0\], vin: one\.vin/);
    // Locks are read before anything is written, and created in the same
    // transaction (a lost race runs the whole thing again).
    assert.ok(body.indexOf("takeVinLock") < body.indexOf("tx.set(one.ref"));
    assert.match(body, /tx\.create\(one\.lockRef, lockBody\)/);
    assert.match(body, /error\?\.code !== 6 &&/);
    assert.match(body, /"already-exists"/);
  });
});

describe("the car line is a normal waiting car line", () => {
  const row = request([car("p2")]);
  const out = rr.cleanReceivePieces([], row);
  const line = rr.requestCarLineRecord(row, out.cars[0], {lineId: "L2",
    requestId: "R1", staffUid: "staff1", receivedAt: "t",
    photoPaths: []});

  it("has the shape addWaitingPackage gives a car", () => {
    const manual = cm.containerLineRecord({kind: "car",
      vinNumber: "1HGCM82633A004352", carMake: "Toyota", carModel: "Camry",
      carYear: "2019", ownerKind: "customer", customerName: "Sender One",
      customerPhone: "+16465550100", receiverName: "Receiver Two",
      receiverPhone: "+224620000000", notifyCustomer: true,
      notifyReceiver: true, destinationCountryId: "x",
      destinationCountryName: "Country X", priceCents: 120000},
    {containerId: "", containerStatus: cm.LINE_STATUS_WAITING,
      addedByStaffId: "staff1"});
    for (const key of Object.keys(manual)) {
      if (["shipMode", "photoPaths"].includes(key)) continue;
      assert.deepEqual(line[key], manual[key], key);
    }
    assert.equal(line.kind, "car");
    assert.equal(line.vinNumber, "1HGCM82633A004352");
    assert.equal(line.carMake, "Toyota");
    assert.equal(line.carYear, "2019");
    assert.equal(line.containerStatus, "waiting");
    assert.equal(line.containerId, "");
    assert.equal(line.carPieces, 1);
    assert.equal(line.pieceCount, 1);
    assert.equal(line.quantity, 1);
    assert.equal(line.pieces, null);
    assert.equal(line.shipMode, "sea");
  });

  it("carries the request's people, destination, price and link back", () => {
    assert.equal(line.priceCents, 120000);
    assert.equal(line.customerName, "Sender One");
    assert.equal(line.receiverName, "Receiver Two");
    assert.equal(line.destinationCountryId, "x");
    assert.equal(line.source, "request");
    assert.equal(line.requestId, "R1");
    assert.equal(line.rootLineId, "L2");
    assert.equal(line.partIndex, 1);
    assert.equal(line.foundVia, "laawol");
    assert.equal(line.requestPieceId, "p2");
    assert.equal(line.carRuns, true);
    assert.equal(line.carTransport, "enclosed");
  });

  it("a car that does not run says so", () => {
    const stalled = rr.requestCarLineRecord(request([car("p2",
        {runs: false})]), rr.cleanReceivePieces([],
        request([car("p2", {runs: false})])).cars[0],
    {lineId: "L", requestId: "R", staffUid: "s", receivedAt: "t"});
    assert.equal(stalled.carRuns, false);
  });

  it("an air request still sends its car by sea", () => {
    const air = request([car("p2")], {shipMode: "air"});
    const record = rr.requestCarLineRecord(air, rr.cleanReceivePieces([], air)
        .cars[0], {lineId: "L", requestId: "R", staffUid: "s",
      receivedAt: "t"});
    assert.equal(record.shipMode, "sea");
  });

  it("the package line never holds a car piece", () => {
    const mixed = request([barrel("p1"), car("p2")]);
    const cleaned = rr.cleanReceivePieces([], mixed);
    const pkg = rr.requestLineRecord(mixed, {lineId: "L1", requestId: "R1",
      staffUid: "s", receivedAt: "t", pieces: cleaned.pieces});
    assert.equal(pkg.carPieces, 0);
    assert.equal(pkg.kind, "barrels");
    assert.deepEqual(lp.pieceErrors(pkg.pieces), []);
  });

  it("a collected request's pickup fee rides on the package line, or on " +
      "the first car when there is no package", () => {
    const both = rr.receivedPlan(rr.cleanReceivePieces([],
        request([barrel("p1"), car("p2")])), 2000);
    assert.equal(both.packageLine.priceCents, 17000);
    assert.equal(both.cars[0].priceCents, 120000);
    assert.equal(both.totalCents, 137000);
    const only = rr.receivedPlan(rr.cleanReceivePieces([],
        request([car("p1"), car("p2", {vin: "2T1BURHE0JC034461"})])), 2000);
    assert.equal(only.cars[0].priceCents, 122000);
    assert.equal(only.cars[0].pickupFeeCents, 2000);
    assert.equal(only.cars[1].priceCents, 120000);
    assert.equal(only.totalCents, 242000);
    const record = rr.requestCarLineRecord(request([car("p1")]),
        only.cars[0], {lineId: "L", requestId: "R", staffUid: "s",
          receivedAt: "t"});
    assert.equal(record.pickupFeeCents, 2000);
  });
});

describe("photos go to the line they belong to", () => {
  it("the package line gets its pieces' photos, a car its own", () => {
    const row = request([
      {...barrel("p1"), photoPaths: ["packagePhotos/a/x/1.jpg"]},
      {...car("p2"), photoPaths: ["packagePhotos/a/x/2.jpg",
        "packagePhotos/a/x/1.jpg"]},
    ]);
    const sources = rr.requestPhotoSources(row);
    assert.deepEqual(sources.packagePaths, ["packagePhotos/a/x/1.jpg"]);
    assert.deepEqual(sources.carPaths.get("p2"),
        ["packagePhotos/a/x/2.jpg"]);
  });
});

describe("money already paid is spread over the lines", () => {
  it("fills the first line, then the next, each up to its price", () => {
    assert.deepEqual(rr.spreadCents(50000, [15000, 120000]), [15000, 35000]);
    assert.deepEqual(rr.spreadCents(200000, [15000, 120000]),
        [15000, 120000]);
    assert.deepEqual(rr.spreadCents(0, [15000]), [0]);
    assert.deepEqual(rr.spreadCents(100, [null, 500]), [0, 100]);
  });

  it("one line: that line's share, as before", () => {
    assert.deepEqual(rr.spreadCents(8000, [8000]), [8000]);
  });

  it("the online payment is remembered per line, and a refund takes off " +
      "the last lines first", () => {
    const stored = pay.receivedPayNow({paidCents: 135000, refundedCents: 0,
      status: "paid"}, {linePaymentId: "a", lineId: "L1", totalCents: 135000,
      nowMs: 1, linePayments: [{id: "a", lineId: "L1", amountCents: 15000},
        {id: "b", lineId: "L2", amountCents: 120000}]});
    assert.equal(stored.linePaymentId, "a");
    assert.equal(stored.linePayments.length, 2);
    assert.equal(stored.receivedTotalCents, 135000);
    // 20,000 refunded of 135,000: 115,000 is still paid.
    const kept = pay.lineCreditsAfterRefund(stored.linePayments,
        {paidCents: 135000, refundedCents: 20000, status: "partly_refunded"});
    assert.deepEqual(kept, [{id: "a", amountCents: 15000},
      {id: "b", amountCents: 100000}]);
    // Everything refunded: nothing stays.
    const none = pay.lineCreditsAfterRefund(stored.linePayments,
        {paidCents: 135000, refundedCents: 135000, status: "refunded"});
    assert.deepEqual(none.map((p) => p.amountCents), [0, 0]);
  });

  it("one line payment is stored as before (no list)", () => {
    const stored = pay.receivedPayNow({paidCents: 100}, {linePaymentId: "a",
      lineId: "L1", totalCents: 100, nowMs: 1,
      linePayments: [{id: "a", lineId: "L1", amountCents: 100}]});
    assert.equal(stored.linePayments, undefined);
  });
});

describe("the receive transaction (source contract)", () => {
  const start = indexSource.indexOf("exports.receivePackageRequest");
  const end = indexSource.indexOf("function receivedLinesResult");
  const body = indexSource.slice(start, end);

  it("writes every line, lock, payment and the request in one transaction",
      () => {
        assert.equal((body.match(/db\.runTransaction/g) || []).length, 1);
        assert.match(body, /tx\.set\(one\.ref, \{/);
        assert.match(body, /tx\.update\(ref, requestPatch\(row, \{/);
        assert.match(body, /lineIds: built\.map/);
        assert.match(body, /receivedLines: built\.map/);
      });

  it("gives each line its own code and its own received message", () => {
    assert.match(body, /codes\.includes\(code\)/);
    assert.match(body,
        /for \(const one of result\.built\) \{\n\s+await queuePackage/);
  });

  it("refuses when the lines or their prices moved while it was typed", () => {
    assert.match(body, /reason: "request_changed"/);
  });

  it("answers with every line, and the first one as before", () => {
    assert.match(body, /lines: result\.built\.map/);
    assert.match(body, /lineId: result\.lineId/);
  });
});

describe("what readers of a received request see", () => {
  it("the customer's page lists each line's code", () => {
    const view = pr.receivedLinesView([
      {lineId: "L1", trackingCode: "CL-AAA", kind: "package",
        label: "Barrel"},
      {lineId: "L2", trackingCode: "CL-BBB", kind: "car",
        label: "2019 Toyota Camry"},
      {lineId: "L3", trackingCode: ""}]);
    assert.deepEqual(view, [
      {trackingCode: "CL-AAA", kind: "package", label: "Barrel"},
      {trackingCode: "CL-BBB", kind: "car", label: "2019 Toyota Camry"}]);
    assert.deepEqual(pr.receivedLinesView(undefined), []);
    assert.match(fs.readFileSync(path.join(__dirname, "..",
        "package_requests.js"), "utf8"), /lines: receivedLinesView/);
  });

  it("the funnel counts a request delivered / paid only when all its " +
      "lines are", () => {
    const requests = [{status: "received", lineId: "L1",
      lineIds: ["L1", "L2"], confirmedAtMs: 1}];
    const lines = (second) => new Map([
      ["L1", {deliveredAt: 5, priceCents: 100, paidCents: 100}],
      ["L2", second]]);
    const half = insights.computeFunnel(requests, lines({priceCents: 100,
      paidCents: 0}));
    assert.equal(half.delivered, 0);
    assert.equal(half.paid, 0);
    const done = insights.computeFunnel(requests, lines({deliveredAt: 6,
      priceCents: 100, paidCents: 100}));
    assert.equal(done.delivered, 1);
    assert.equal(done.paid, 1);
  });

  it("the photo timer waits for every line to arrive", () => {
    const start = indexSource.indexOf("async function runPackageRequestTimer");
    const body = indexSource.slice(start, start + 2500);
    assert.match(body, /first\.lineIds/);
    assert.match(body, /allArrived/);
  });

  it("an older request (one line, no list) answers with that line", () => {
    const fn = indexSource.slice(indexSource.indexOf(
        "function receivedLinesResult"));
    assert.match(fn.slice(0, 900), /row\?\.lineId/);
  });
});
