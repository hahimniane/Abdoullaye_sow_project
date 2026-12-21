"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const {buildRequests, cutPage, stageOf} = require("../admin_requests");

const row = (id, data) => ({id, data: {createdAtMs: 1000, status: "new",
  businessId: "b1", businessName: "Keren", code: id, pieces: [], ...data}});

test("a number hidden from the business is shown to Laawol", () => {
  const [entry] = buildRequests([row("R-1", {contactSealed: true,
    sender: {name: "Awa", phoneE164: ""}, receiver: {name: "Bah",
      phoneE164: ""}})], {contacts: {"R-1": {
    sender: {phoneE164: "+12125550101"},
    receiver: {phoneE164: "+224620000001"}}}});
  assert.equal(entry.name, "Awa");
  assert.equal(entry.phone, "+12125550101");
  assert.equal(entry.receiverPhone, "+224620000001");
  assert.equal(entry.companies[0].numberHidden, true);
});

test("an ask to several companies is one entry, with the ask's contact", () => {
  const blank = {sender: {name: "", phoneE164: ""},
    receiver: {name: "", phoneE164: ""}, askId: "A1"};
  const entries = buildRequests([
    row("R-1", {...blank, status: "declined", declineReason: "Too big",
      pieces: [{kind: "box"}]}),
    row("R-2", {...blank, businessId: "b2", businessName: "Nensona",
      status: "estimate_sent", estimate: {totalCents: 12000},
      pieces: [{kind: "box"}, {kind: "barrel"}]}),
    row("R-3", {sender: {name: "Issa", phoneE164: "+12125550103"}}),
  ], {asks: {A1: {sender: {name: "Awa", phoneE164: "+12125550102"},
    receiver: {name: "Bah", phoneE164: "+224620000002"}}}});
  assert.equal(entries.length, 2);
  assert.equal(entries[0].id, "A1");
  assert.equal(entries[0].name, "Awa");
  assert.equal(entries[0].phone, "+12125550102");
  assert.equal(entries[0].receiverName, "Bah");
  assert.equal(entries[0].stage, "priced");
  assert.equal(entries[0].pieces.length, 2);
  assert.deepEqual(entries[0].companies.map((c) => [c.businessName, c.status,
    c.totalCents, c.reason]), [["Keren", "declined", null, "Too big"],
    ["Nensona", "estimate_sent", 12000, ""]]);
  assert.equal(entries[1].phone, "+12125550103");
});

test("a company added later leaves the date the customer sent it", () => {
  const [entry] = buildRequests([
    row("R-2", {askId: "A1", createdAtMs: 9000}),
    row("R-1", {askId: "A1", createdAtMs: 1000})]);
  assert.equal(entry.createdAtMs, 1000);
  assert.equal(entry.companies.length, 2);
});

test("stage: the best news of all the companies wins", () => {
  assert.equal(stageOf(["declined", "received"]), "accepted");
  assert.equal(stageOf(["new", "estimate_sent"]), "priced");
  assert.equal(stageOf(["declined", "new"]), "waiting");
  assert.equal(stageOf(["declined", "declined"]), "refused");
  assert.equal(stageOf(["declined", "customer_declined"]), "ended");
  assert.equal(stageOf(["expired"]), "ended");
});

test("tests are marked, never dropped", () => {
  const tests = {people: new Set(["p1"]), businesses: new Set(["demo"])};
  const marks = buildRequests([
    row("R-1", {submittedByUid: "p1"}),
    row("R-2", {businessId: "demo"}),
    row("R-3", {submittedByUid: "p2"}),
  ], {tests}).map((e) => e.test);
  assert.deepEqual(marks, [true, true, false]);
});

test("a guest request named TEST is a test, a real name is not", () => {
  const flag = (name) => buildRequests([{id: "g1", data: {
    businessId: "keren", status: "declined",
    sender: {name, phoneE164: "+10000000000"}}}])[0].test;
  assert.equal(flag("Hassimiou Niane TEST"), true);
  assert.equal(flag("TEST Laawol"), true);
  assert.equal(flag("Testa Diallo"), false);
  assert.equal(flag("Mamadou Test"), false);
  assert.equal(flag(""), false);
});

test("a page never cuts an ask in half", () => {
  const at = (id, ms) => row(id, {createdAtMs: ms});
  const full = [at("a", 30), at("b", 20), at("c", 10), at("d", 10)];
  const page = cutPage(full, 4);
  assert.deepEqual(page.rows.map((r) => r.id), ["a", "b"]);
  // The next page reads everything before 11, so 10 is read whole.
  assert.equal(page.nextBeforeMs, 11);
  assert.deepEqual(cutPage(full, 5), {rows: full, nextBeforeMs: 0});
});
