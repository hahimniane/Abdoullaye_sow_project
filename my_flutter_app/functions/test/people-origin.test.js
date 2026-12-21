"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const {accountAddedBy, addedByFilter, filterByAddedBy, addedByRecord} =
  require("../people_origin");

const made = (collection, field, extra = {}) => ({
  role: "customer", accountOrigin: "shipment",
  createdFrom: {collection, recordId: "r1", field}, ...extra});

test("a number a business typed is added by the business", () => {
  for (const [collection, field] of [["containerLines", "customerPhone"],
    ["containerLines", "receiverPhone"], ["parkedCars", "customerPhone"],
    ["barrelShipments", "receiverPhone"],
    ["transportRequests", "customerPhone"]]) {
    assert.equal(accountAddedBy(made(collection, field)), "business");
  }
  // Signing in later does not change who added them.
  assert.equal(accountAddedBy(made("parkedCars", "customerPhone",
      {firstSignInAt: new Date()})), "business");
  // Accounts older than createdFrom.
  assert.equal(accountAddedBy({accountOrigin: "shipment"}), "business");
});

test("a sign-up, a sign-in and a request of one's own are the person", () => {
  assert.equal(accountAddedBy({role: "customer"}), "self");
  assert.equal(accountAddedBy({role: "customer",
    accountOrigin: "phone_sign_in"}), "self");
  assert.equal(accountAddedBy(made("packageRequests", "sender.phoneE164")),
      "self");
  assert.equal(accountAddedBy(made("freightQuoteRequests", "customerPhone")),
      "self");
});

test("the receiver of a customer's request was named by that customer", () => {
  assert.equal(accountAddedBy(made("packageRequests", "receiver.phoneE164")),
      "customer");
});

test("only customers have an answer", () => {
  for (const role of ["admin", "staff", "businessOwner"]) {
    assert.equal(accountAddedBy({role, accountOrigin: "shipment"}), "");
  }
  assert.equal(accountAddedBy(null), "");
});

test("the filter keeps the wanted rows and ignores an unknown value", () => {
  const rows = [{id: "b", addedBy: "business"}, {id: "s", addedBy: "self"},
    {id: "a", addedBy: ""}];
  assert.deepEqual(filterByAddedBy(rows, "business").map((r) => r.id), ["b"]);
  assert.deepEqual(filterByAddedBy(rows, "self").map((r) => r.id), ["s"]);
  for (const value of ["all", "", undefined, {}]) {
    assert.equal(addedByFilter(value), "");
    assert.equal(filterByAddedBy(rows, value).length, 3);
  }
});

test("the record is given only for a business, and never a path", () => {
  assert.deepEqual(addedByRecord(made("parkedCars", "customerPhone")),
      {collection: "parkedCars", recordId: "r1"});
  assert.equal(addedByRecord(made("packageRequests", "sender.phoneE164")),
      null);
  assert.equal(addedByRecord({accountOrigin: "shipment"}), null);
  assert.equal(addedByRecord(made("a/b", "customerPhone")), null);
});
