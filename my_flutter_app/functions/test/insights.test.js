"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const insights = require("../insights");

const NOW = Date.UTC(2026, 11, 15, 12);
const DAY = insights.DAY_MS;
const ago = (days) => NOW - days * DAY;

/**
 * @param {object} over Fields to set.
 * @return {object} A request.
 */
function req(over = {}) {
  return {
    id: "r", businessId: "b1", businessName: "Ship One", status: "new",
    createdAtMs: ago(2), sender: {phoneE164: "+1111"}, estimateHistory: [],
    channel: "web", foundVia: "laawol", ...over,
  };
}

test("funnel counts each stage once and drops test records", () => {
  const requests = [
    req({id: "a"}),
    req({id: "b", status: "estimate_sent",
      estimateHistory: [{sentAtMs: ago(2) + 600000}]}),
    req({id: "c", status: "confirmed", confirmedAtMs: ago(1)}),
    req({id: "d", status: "received", lineId: "L1"}),
    req({id: "e", status: "received", lineId: "L2"}),
    req({id: "f", status: "declined",
      estimateHistory: [{sentAtMs: ago(2) + 1000000}]}),
    req({id: "t", businessId: "test1", status: "received", lineId: "L9"}),
    req({id: "old", createdAtMs: ago(40), status: "received", lineId: "L1"}),
  ];
  const lines = [
    {id: "L1", businessId: "b1", deliveredAt: {}, priceCents: 100,
      paidCents: 0, createdAt: ago(1)},
    {id: "L2", businessId: "b1", priceCents: 100, paidCents: 100,
      createdAt: ago(1)},
  ];
  const out = insights.computeInsights({
    requests, lines, names: {}, nowMs: NOW,
    testEntries: {"business:test1": {}},
  });
  const stages = Object.fromEntries(
      out.funnel.stages.map((s) => [s.id, s.count]));
  assert.deepEqual(stages, {created: 6, priced: 5, confirmed: 3,
    received: 2, deliveredOrPaid: 2});
  assert.equal(out.funnel.delivered, 1);
  assert.equal(out.funnel.paid, 1);
});

test("response speed: median minutes, automatic estimates apart", () => {
  const requests = [
    req({id: "1", estimateHistory: [{sentAtMs: ago(2) + 10 * 60000}]}),
    req({id: "2", estimateHistory: [{sentAtMs: ago(2) + 30 * 60000}]}),
    req({id: "3", estimateHistory: [{sentAtMs: ago(2) + 50 * 60000}]}),
    req({id: "4", estimateHistory: [{sentAtMs: ago(2)}]}),
    req({id: "5"}),
  ];
  const [row] = insights.computeResponseSpeed(requests, {b1: "Ship One"});
  assert.equal(row.medianMinutes, 30);
  assert.equal(row.answered, 3);
  assert.equal(row.automatic, 1);
  assert.equal(row.waiting, 1);
});

test("repeat customers: a request and its package are one send", () => {
  const requests = [
    req({id: "a", sender: {phoneE164: "+1"}}),
    req({id: "b", sender: {phoneE164: "+1"}, createdAtMs: ago(60)}),
    req({id: "c", sender: {phoneE164: "+2"}}),
    req({id: "d", sender: {phoneE164: "+3"}, lineId: "L"}),
  ];
  const lines = [
    {id: "L", requestId: "d", customerPhone: "+3"},
    {id: "M", customerPhone: "+4"},
    {id: "N", customerPhone: "+4"},
  ];
  const out = insights.computeRepeat(requests, lines);
  assert.equal(out.customers, 4);
  assert.equal(out.repeatCustomers, 2);
  assert.equal(out.sharePct, 50);
});

test("money sums price and paid by business and route", () => {
  const lines = [
    {id: "1", businessId: "b1", destinationCountryId: "GN",
      destinationCountryName: "Guinea", priceCents: 5000, paidCents: 2000},
    {id: "2", businessId: "b1", destinationCountryId: "SL",
      destinationCountryName: "Sierra Leone", priceCents: 1000,
      paidCents: 1000},
    {id: "3", businessId: "b2", destinationCountryId: "GN",
      destinationCountryName: "Guinea", priceCents: 500, paidCents: 0},
    {id: "4", businessId: "b2", ownerKind: "stock", priceCents: 99999},
  ];
  const out = insights.computeMoney(lines, {b1: "One", b2: "Two"});
  assert.equal(out.totalPriceCents, 6500);
  assert.equal(out.totalPaidCents, 3000);
  assert.deepEqual(out.byBusiness.map((b) => [b.businessName, b.priceCents]),
      [["One", 6000], ["Two", 500]]);
  assert.deepEqual(out.byRoute.map((b) => [b.countryName, b.packages]),
      [["Guinea", 2], ["Sierra Leone", 1]]);
});

test("sources count channel and found-via; ads are not tracked", () => {
  const out = insights.computeSources([
    req({channel: "web"}), req({channel: "web", foundVia: "business"}),
    req({channel: "", foundVia: ""}),
  ]);
  assert.equal(out.adTracked, false);
  assert.deepEqual(out.byChannel,
      [{id: "web", count: 2}, {id: "unknown", count: 1}]);
  assert.deepEqual(out.byFoundVia,
      [{id: "laawol", count: 1}, {id: "business", count: 1},
        {id: "unknown", count: 1}].sort((a, b) => b.count - a.count ||
        a.id.localeCompare(b.id)));
});

test("lost requests: by reason (any case) and business, 30 days", () => {
  const requests = [
    req({status: "declined", declineReason: "Too big", closedAtMs: ago(3)}),
    req({status: "declined", declineReason: "too big", closedAtMs: ago(4)}),
    req({status: "expired", closedAtMs: ago(5)}),
    req({status: "customer_declined", declineReason: "Price",
      closedAtMs: ago(1), businessId: "b2"}),
    req({status: "cancelled", closedAtMs: ago(45), createdAtMs: ago(60)}),
    req({status: "received"}),
  ];
  const out = insights.computeLost(requests, {b1: "One", b2: "Two"}, NOW);
  assert.equal(out.total, 4);
  assert.deepEqual(out.byStatus,
      {declined: 2, customerDeclined: 1, cancelled: 0, expired: 1});
  assert.deepEqual(out.byReason[0], {reason: "Too big", count: 2});
  assert.equal(out.byBusiness[0].businessName, "One");
  assert.equal(out.byBusiness[0].total, 3);
});

test("test people are left out of requests and lines", () => {
  const out = insights.computeInsights({
    nowMs: NOW, names: {},
    requests: [req({sender: {phoneE164: "+1", uid: "u1"}}), req()],
    lines: [{id: "L", businessId: "b1", customerUid: "u1", createdAt: ago(1),
      priceCents: 100}],
    testEntries: {"person:u1": {}},
  });
  assert.equal(out.sources.total, 1);
  assert.equal(out.money.totalPriceCents, 0);
});

test("empty input gives zeroed numbers, never an error", () => {
  const out = insights.computeInsights({nowMs: NOW});
  assert.equal(out.funnel.stages[0].count, 0);
  assert.equal(out.repeat.sharePct, 0);
  assert.equal(out.lost.total, 0);
});
