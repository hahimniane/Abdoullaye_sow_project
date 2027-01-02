"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const dashboard = require("../admin_dashboard");

const at = (iso) => Date.parse(iso);
const iso = (ms) => new Date(ms).toISOString();
// Sunday, 10:00 AM in New York.
const NOW = at("2026-12-20T15:00:00Z");
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let next = 0;
/**
 * @param {object} over Fields to set.
 * @return {object} A company's request, sent an hour ago.
 */
function req(over = {}) {
  next += 1;
  const id = over.id || `r${next}`;
  return {
    id, businessId: "b1", businessName: "Keren", status: "new",
    createdAtMs: NOW - HOUR, submittedByUid: `u-${id}`, askId: "",
    sender: {name: "Awa", phoneE164: ""}, shipMode: "sea", channel: "web",
    language: "en", destinationCountryId: "guinea",
    destinationCountryName: "Guinea", pieces: [{kind: "box"}],
    estimateHistory: [], estimate: null, closedAtMs: 0, ...over,
  };
}

/**
 * @param {number} createdAtMs When the request came.
 * @param {number} minutes How long the price took.
 * @param {number} totalCents The price.
 * @return {object} The estimate fields.
 */
function priced(createdAtMs, minutes, totalCents = 10000) {
  const estimate = {totalCents, sentAtMs: createdAtMs + minutes * MINUTE};
  return {createdAtMs, estimate, estimateHistory: [estimate],
    status: "estimate_sent"};
}

const line = (over = {}) => {
  next += 1;
  return {id: `l${next}`, businessId: "b1", ownerKind: "customer",
    createdAt: NOW - HOUR, priceCents: 10000, paidCents: 0,
    customerPhone: "", destinationCountryId: "guinea",
    destinationCountryName: "Guinea", ...over};
};

const build = (input = {}) => dashboard.buildDashboard({nowMs: NOW, days: 7,
  businesses: [{id: "b1", name: "Keren", status: "approved"},
    {id: "b2", name: "Nensona", status: "approved"},
    {id: "b3", name: "Closed", status: "suspended"}],
  bills: [], ...input});

describe("the windows", () => {
  it("only 7, 30 or 90 days; 30 for anything else", () => {
    assert.deepEqual([7, 30, 90, "90", 0, 12, "x", null, undefined]
        .map(dashboard.cleanDays), [7, 30, 90, 90, 30, 30, 30, 30, 30]);
  });

  it("starts at a New York midnight and compares to the same time", () => {
    const w = dashboard.dashboardWindows(NOW, 7);
    assert.equal(iso(w.current.fromMs), "2026-12-14T05:00:00.000Z");
    assert.equal(w.current.toMs, NOW);
    assert.equal(iso(w.prev.fromMs), "2026-12-07T05:00:00.000Z");
    assert.equal(iso(w.prev.toMs), "2026-12-13T15:00:00.000Z");
    assert.equal(iso(w.yesterday.toMs), "2026-12-19T15:00:00.000Z");
    assert.deepEqual([w.dayKeys[0], w.dayKeys[6]],
        ["2026-12-14", "2026-12-20"]);
  });

  it("late in the evening it is still the New York day", () => {
    const w = dashboard.dashboardWindows(at("2026-12-21T04:30:00Z"), 7);
    assert.equal(w.dayKeys[6], "2026-12-20");
    assert.equal(iso(w.prev.toMs), "2026-12-14T04:30:00.000Z");
    assert.ok(w.prev.toMs < w.current.fromMs);
  });

  it("the clocks going back (November) keep the same time of day", () => {
    // Wednesday 10 AM EST; a week before it was 10 AM EDT.
    const w = dashboard.dashboardWindows(at("2026-11-04T15:00:00Z"), 7);
    assert.equal(iso(w.current.fromMs), "2026-10-29T04:00:00.000Z");
    assert.equal(iso(w.prev.fromMs), "2026-10-22T04:00:00.000Z");
    assert.equal(iso(w.prev.toMs), "2026-10-28T14:00:00.000Z");
    // Sunday November 1 has 25 hours.
    assert.equal(w.dayStarts[4] - w.dayStarts[3], 25 * HOUR);
  });

  it("the clocks going forward (March) too", () => {
    const w = dashboard.dashboardWindows(at("2026-03-10T13:00:00Z"), 7);
    assert.equal(iso(w.current.fromMs), "2026-03-04T05:00:00.000Z");
    assert.equal(iso(w.prev.toMs), "2026-03-03T14:00:00.000Z");
    assert.equal(w.dayStarts[5] - w.dayStarts[4], 23 * HOUR);
  });

  it("puts every hour in its own day, across the 25-hour one", () => {
    const now = at("2026-11-04T15:00:00Z");
    const w = dashboard.dashboardWindows(now, 30);
    for (let ms = w.current.fromMs; ms <= now; ms += HOUR) {
      const i = dashboard.dayIndex(ms, w);
      assert.ok(ms >= w.dayStarts[i] &&
        (i === 29 || ms < w.dayStarts[i + 1]), iso(ms));
    }
    assert.equal(dashboard.dayIndex(w.current.fromMs - 1, w), -1);
    assert.equal(dashboard.dayIndex(now + 1, w), -1);
  });

  it("reads 90 days at least, and twice the period", () => {
    const from = (days) => iso(dashboard.dashboardWindows(NOW, days)
        .readFromMs).slice(0, 10);
    assert.deepEqual([from(7), from(30), from(90)],
        ["2026-09-22", "2026-09-22", "2026-06-24"]);
  });
});

describe("numbers people typed", () => {
  it("phone numbers go, sizes and prices stay", () => {
    const clean = (value) => dashboard.withoutNumbers(value);
    assert.equal(clean("Awa (212) 555-0101"), "Awa");
    assert.equal(clean("+224 620 00 00 01 Bah"), "Bah");
    assert.equal(clean("2 boxes 24x18x18, $175.00"),
        "2 boxes 24x18x18, $175.00");
    assert.equal(clean("2015 Toyota"), "2015 Toyota");
    assert.equal(clean(null), "");
  });
});

describe("requests", () => {
  const lastWeek = at("2026-12-10T15:00:00Z");

  it("one ask to several companies is one request", () => {
    const created = NOW - 5 * HOUR;
    const ask = (id, businessId, over) => req({id, businessId, askId: "A1",
      submittedByUid: "guest", sender: {name: "", phoneE164: ""},
      createdAtMs: created, ask: {state: "open"}, ...over});
    const answer = build({
      requests: [
        ask("k1", "b1", {...priced(created, 30, 12000), status: "confirmed",
          confirmedAtMs: NOW - HOUR, confirmedTotalCents: 11000,
          ask: {state: "chosen"}}),
        ask("k2", "b2", {...priced(created, 90, 13000),
          status: "customer_declined", closedAtMs: NOW - HOUR,
          declineReason: "Customer chose another business",
          ask: {state: "lost"}}),
        req({sender: {name: "Awa", phoneE164: "+12125550101"}}),
      ],
      asks: {A1: {sender: {name: "Awa", phoneE164: "+12125550101"}}},
    });
    assert.deepEqual(answer.kpis.requests, {value: 2, prev: 0});
    assert.deepEqual(answer.kpis.people, {value: 1, prev: 0});
    assert.deepEqual(answer.kpis.dealsCents, {value: 11000, prev: 0});
    assert.deepEqual(answer.funnel,
        {sent: 2, priced: 1, accepted: 1, received: 0});
    assert.equal(answer.lost.total, 0, "not chosen is not a lost request");
    assert.deepEqual(answer.companies.map((c) => [c.name, c.asked,
      c.answered, c.waiting, c.accepted, c.medianMinutes]),
    [["Keren", 2, 1, 1, 1, 30], ["Nensona", 1, 1, 0, 0, 90]]);
    assert.deepEqual(answer.speed, {medianMinutes: 60, answered: 2,
      automatic: 0, withinHourPct: 50});
    assert.deepEqual(answer.activity.map((a) => [a.kind, a.businessName,
      a.cents, a.count]), [
      ["accepted", "Keren", 11000, 0],
      ["request_sent", "Keren", 0, 0],
      ["price_sent", "Nensona", 13000, 0],
      ["price_sent", "Keren", 12000, 0],
      ["request_sent", "", 0, 2],
    ]);
  });

  it("the window before stops at the same time, and at what was known then",
      () => {
        const answer = build({requests: [
          // Sunday Dec 13, 9 AM: inside the window before; 11 AM: not.
          req({createdAtMs: at("2026-12-13T14:00:00Z")}),
          req({createdAtMs: at("2026-12-13T16:00:00Z")}),
          // Accepted in that window, and accepted only since.
          req({...priced(lastWeek, 10), status: "confirmed",
            confirmedAtMs: lastWeek + DAY, confirmedTotalCents: 5000}),
          req({...priced(lastWeek, 10), status: "confirmed",
            confirmedAtMs: NOW - DAY, confirmedTotalCents: 7000}),
        ]});
        assert.deepEqual(answer.kpis.requests, {value: 0, prev: 3});
        assert.deepEqual(answer.kpis.priced, {value: 0, prev: 2});
        assert.deepEqual(answer.kpis.accepted, {value: 0, prev: 1});
        assert.deepEqual(answer.kpis.dealsCents, {value: 0, prev: 5000});
        // The series tells the acceptance on its own day.
        assert.deepEqual(answer.series.map((d) => d.accepted),
            [0, 0, 0, 0, 0, 1, 0]);
      });

  it("Laawol gets my best price: a held price is no price for the customer",
      () => {
        const created = NOW - 5 * HOUR;
        const child = (id, businessId) => req({id, businessId, askId: "H1",
          handledBy: "laawol", submittedByUid: "guest",
          sender: {name: "", phoneE164: ""}, createdAtMs: created,
          ...priced(created, 30, 12000), ask: {state: "open"}});
        const held = build({requests: [child("h1", "b1"), child("h2", "b2")],
          asks: {H1: {handledBy: "laawol", handling: {state: "ready",
            sentAtMs: 0}}}});
        assert.deepEqual(held.funnel,
            {sent: 1, priced: 0, accepted: 0, received: 0});
        const sent = build({requests: [child("h1", "b1"), child("h2", "b2")],
          asks: {H1: {handledBy: "laawol", handling: {state: "sent",
            sentAtMs: NOW - HOUR}}}});
        assert.deepEqual(sent.funnel,
            {sent: 1, priced: 1, accepted: 0, received: 0});
      });

  it("a deal called off is not a deal; its price was still sent", () => {
    const answer = build({requests: [req({...priced(NOW - 5 * HOUR, 5),
      status: "cancelled", confirmedAtMs: NOW - 4 * HOUR,
      confirmedTotalCents: 9000, closedAtMs: NOW - HOUR})]});
    assert.deepEqual(answer.funnel,
        {sent: 1, priced: 1, accepted: 0, received: 0});
    assert.equal(answer.kpis.dealsCents.value, 0);
    assert.equal(answer.lost.byStatus.cancelled, 1);
  });

  it("test businesses, test people and the word TEST are left out", () => {
    const answer = build({
      testEntries: {"business:b2": {}, "person:tester": {}},
      requests: [
        req(), req({businessId: "b2"}), req({submittedByUid: "tester"}),
        req({sender: {name: "Hassimiou Niane TEST", phoneE164: ""}}),
        req({askId: "A1", sender: {name: "", phoneE164: ""}}),
      ],
      asks: {A1: {sender: {name: "Awa TEST"}}},
      lines: [line(), line({businessId: "b2"}), line({customerUid: "tester"}),
        line({customerName: "Bah TEST"})],
      users: [{id: "tester", createdAt: NOW - HOUR},
        {id: "u2", fullName: "Issa TEST", createdAt: NOW - HOUR},
        {id: "u3", fullName: "Issa", createdAt: NOW - HOUR}],
      waitlist: [{id: "1_mali", countryId: "mali", name: "A TEST",
        createdAt: NOW - HOUR}, {id: "2_mali", countryId: "mali",
        uid: "tester", createdAt: NOW - HOUR}],
      applications: [{id: "a1", businessId: "b2", submittedAt: NOW - HOUR}],
      bills: [{businessId: "b2", unpaidCents: 900}],
    });
    assert.equal(answer.kpis.requests.value, 1);
    assert.equal(answer.kpis.packages.value, 1);
    assert.equal(answer.kpis.accounts.value, 1);
    assert.deepEqual(answer.companies.map((c) => c.businessId), ["b1"]);
    assert.deepEqual(answer.waitlist, []);
    assert.equal(answer.bills.unpaidCents, 0);
    assert.deepEqual(answer.activity.map((a) => a.kind).sort(),
        ["account", "packages", "request_sent"]);
  });

  it("a price sent at once is automatic, not an answer", () => {
    const answer = build({requests: [req(priced(NOW - HOUR, 0)), req()]});
    assert.deepEqual(answer.speed, {medianMinutes: null, answered: 0,
      automatic: 1, withinHourPct: 0});
    const [keren] = answer.companies;
    assert.deepEqual([keren.automatic, keren.answered, keren.waiting,
      keren.medianMinutes], [1, 0, 1, null]);
    assert.equal(answer.funnel.priced, 1);
    assert.ok(!answer.activity.some((a) => a.kind === "price_sent"));
  });

  it("what they send, how, in which language and from where", () => {
    const {mix} = build({requests: [
      req({pieces: [{kind: "barrel"}, {kind: "barrel"}, {kind: "car"}],
        customerLanguage: "fr", language: "en"}),
      req({shipMode: "air", channel: "whatsapp", language: "",
        pieces: [{kind: "other"}, {kind: "strange"}]}),
      req({channel: "", pieces: null}),
    ]});
    assert.deepEqual(mix, {
      ship: {sea: 2, air: 1},
      kinds: {barrel: 1, box: 0, car: 1, other: 1},
      language: {fr: 1, en: 1, unknown: 1},
      channel: {web: 1, app: 0, whatsapp: 1, other: 1},
      found: {laawol: 0, business: 0, unknown: 3},
    });
  });

  it("when they send: New York weekday and hour, over 90 days", () => {
    const {whenSent} = build({requests: [
      req({createdAtMs: at("2026-12-20T05:30:00Z")}), // Sunday 12:30 AM.
      req({createdAtMs: at("2026-11-02T04:30:00Z")}), // Sunday 11:30 PM.
      req({createdAtMs: at("2026-10-20T17:00:00Z")}), // Tuesday 1 PM EDT.
      req({createdAtMs: at("2026-09-01T17:00:00Z")}), // Too long ago.
    ]});
    assert.equal(whenSent.total, 3);
    assert.equal(whenSent.days, 90);
    assert.deepEqual([whenSent.cells.length, whenSent.cells[0].length],
        [7, 24]);
    assert.deepEqual([whenSent.cells[0][0], whenSent.cells[0][23],
      whenSent.cells[2][13]], [1, 1, 1]);
  });

  it("lost requests: once per customer, by what ended them", () => {
    const closed = {closedAtMs: NOW - HOUR};
    const answer = build({requests: [
      req({...closed, status: "declined", declineReason: "Too big"}),
      req({...closed, askId: "A1", status: "declined",
        declineReason: "Too big"}),
      req({...closed, askId: "A1", status: "expired",
        declineReason: "No answer in time"}),
      req({...closed, askId: "A2", status: "declined",
        declineReason: "Call me at 917 555 0101"}),
      req({...closed, askId: "A2", status: "declined",
        declineReason: ""}),
      // Sent two months ago, ended this week; and ended before this week.
      req({...closed, status: "customer_declined",
        createdAtMs: NOW - 60 * DAY, declineReason: "too big"}),
      req({status: "expired", createdAtMs: NOW - 60 * DAY,
        closedAtMs: NOW - 20 * DAY}),
      req({askId: "A3", status: "declined", ...closed}),
      req({askId: "A3", status: "new"}),
    ]});
    assert.deepEqual(answer.lost, {
      total: 4,
      byStatus: {declined: 2, customerDeclined: 1, cancelled: 0,
        expired: 1},
      byReason: [{reason: "Too big", count: 2},
        {reason: "Call me at", count: 1},
        {reason: "No answer in time", count: 1}],
    });
  });
});

describe("what the review found (2026-12-20)", () => {
  it("a chosen company that cancels is the reason, not the others", () => {
    const answer = build({requests: [
      req({askId: "A1", businessId: "b1", status: "cancelled",
        closedAtMs: NOW - HOUR, declineReason: "Container is full",
        ask: {state: "chosen"}}),
      req({askId: "A1", businessId: "b2", status: "customer_declined",
        closedAtMs: NOW - 2 * HOUR,
        declineReason: "Customer chose another business",
        ask: {state: "lost"}}),
    ]});
    assert.equal(answer.lost.byStatus.cancelled, 1);
    assert.equal(answer.lost.byStatus.customerDeclined, 0);
    assert.deepEqual(answer.lost.byReason,
        [{reason: "Container is full", count: 1}]);
  });

  it("a price taken back is one reply, not two", () => {
    const created = NOW - 5 * HOUR;
    const answer = build({requests: [
      req({businessId: "b1", createdAtMs: created,
        ...priced(created, 30, 12000), status: "declined",
        closedAtMs: NOW - HOUR}),
      req({businessId: "b1", createdAtMs: created, status: "new"}),
    ]});
    const keren = answer.companies.find((c) => c.businessId === "b1");
    assert.deepEqual([keren.asked, keren.replied, keren.waiting], [2, 1, 1]);
  });
});

describe("packages and money", () => {
  it("counts the customers' packages, never the shop's stock", () => {
    const answer = build({lines: [
      line({priceCents: 20000, paidCents: 5000}),
      line({ownerKind: "stock", priceCents: 99900}),
      line({businessId: "b3", createdAt: NOW - 2 * DAY, priceCents: null,
        destinationCountryId: "", destinationCountryName: "Guinea"}),
      line({createdAt: at("2026-12-12T15:00:00Z"), priceCents: 700}),
    ]});
    assert.deepEqual(answer.kpis.packages, {value: 2, prev: 1});
    assert.deepEqual(answer.kpis.billedCents, {value: 20000, prev: 700});
    assert.deepEqual(answer.kpis.paidCents, {value: 5000, prev: 0});
    assert.deepEqual(answer.today.packages, {value: 1, prev: 0});
    assert.equal(answer.series[6].billedCents, 20000);
    assert.equal(answer.series[4].packages, 1);
    // A country typed by name only is the same country.
    assert.deepEqual(answer.routes, [{countryId: "guinea",
      countryName: "Guinea", requests: 0, packages: 2, askedPackages: 0,
      billedCents: 20000}]);
    // A suspended company shows because it did something.
    assert.deepEqual(answer.companies.map((c) => [c.businessId, c.status,
      c.packages]), [["b1", "approved", 1], ["b3", "suspended", 1],
      ["b2", "approved", 0]]);
  });

  it("from a customer's request, or saved by the company itself", () => {
    const answer = build({
      requests: [req({foundVia: "laawol"}), req({foundVia: "business"}),
        req()],
      lines: [
        line({requestId: "r1", priceCents: 20000, paidCents: 5000}),
        // Its second half, on another container, is the same package.
        line({requestId: "r1", splitFromLineId: "x", priceCents: 1000,
          receivedAt: NOW - HOUR}),
        line({priceCents: 300, paidCents: 300}),
        line({priceCents: 400, businessId: "b2"})],
    });
    const value = (key) => answer.kpis[key].value;
    assert.deepEqual([value("askedPackages"), value("savedPackages"),
      value("packages")], [1, 2, 3]);
    assert.deepEqual([value("askedBilledCents"), value("savedBilledCents"),
      value("billedCents")], [21000, 700, 21700]);
    assert.deepEqual([value("askedPaidCents"), value("savedPaidCents"),
      value("paidCents")], [5000, 300, 5300]);
    assert.deepEqual([answer.today.askedPackages.value,
      answer.today.savedPackages.value], [1, 2]);
    assert.deepEqual([answer.series[6].askedPackages,
      answer.series[6].askedBilledCents], [1, 21000]);
    assert.deepEqual(answer.companies.slice(0, 2).map((c) =>
      [c.name, c.packages, c.askedPackages]),
    [["Keren", 2, 1], ["Nensona", 1, 0]]);
    assert.equal(answer.routes[0].askedPackages, 1);
    assert.deepEqual(answer.mix.found, {laawol: 1, business: 1, unknown: 1});
    assert.deepEqual(answer.activity.filter((a) => a.businessName === "Keren" &&
      ["received", "packages"].includes(a.kind)).map((a) => [a.kind, a.count,
      a.cents]).sort(), [["packages", 1, 300], ["received", 1, 20000]]);
  });

  it("a package split over two containers is one package, on its day", () => {
    const answer = build({lines: [
      line({id: "root", createdAt: at("2026-12-10T15:00:00Z"),
        priceCents: 6000, customerPhone: "+1"}),
      line({splitFromLineId: "root", createdAt: NOW - HOUR,
        receivedAt: at("2026-12-10T15:00:00Z"), priceCents: 4000,
        customerPhone: "+1"}),
    ]});
    assert.deepEqual(answer.kpis.packages, {value: 0, prev: 1});
    assert.deepEqual(answer.kpis.billedCents, {value: 0, prev: 10000});
    assert.equal(answer.repeat.repeatCustomers, 0);
  });

  it("unpaid months: added up per company, unknown when not read", () => {
    const answer = build({bills: [{businessId: "b1", unpaidCents: 100},
      {businessId: "b1", unpaidCents: 250}, {businessId: "b3",
        unpaidCents: 900}]});
    assert.deepEqual(answer.bills, {unpaidCents: 1250, byBusiness: [
      {businessId: "b3", name: "Closed", unpaidCents: 900},
      {businessId: "b1", name: "Keren", unpaidCents: 350}]});
    assert.deepEqual(answer.companies.map((c) => [c.name, c.unpaidCents]),
        [["Closed", 900], ["Keren", 350], ["Nensona", 0]]);
    const unknown = build({bills: null});
    assert.equal(unknown.bills.unpaidCents, null);
    assert.equal(unknown.companies[0].unpaidCents, null);
  });

  it("customers who came back, a request and its package counted once", () => {
    const {repeat} = build({
      requests: [req({sender: {name: "A", phoneE164: "+1"}}),
        req({sender: {name: "B", phoneE164: "+2"},
          createdAtMs: NOW - 80 * DAY})],
      lines: [line({customerPhone: "+1", requestId: "r1"}),
        line({customerPhone: "+2"}), line({customerPhone: "+3"})],
    });
    assert.deepEqual(repeat, {windowDays: 90, customers: 3,
      repeatCustomers: 1, sharePct: 33.3});
  });
});

describe("accounts", () => {
  it("made by the customer, made by a company, named by a customer", () => {
    const from = (collection, field) => ({accountOrigin: "shipment",
      createdFrom: {collection, recordId: "x", field}});
    const answer = build({users: [
      {id: "1", createdAt: NOW - HOUR, fullName: "Awa"},
      {id: "2", createdAt: NOW - HOUR,
        ...from("packageRequests", "senderPhone")},
      {id: "3", createdAt: NOW - HOUR,
        ...from("packageRequests", "receiverPhone")},
      {id: "4", createdAt: NOW - HOUR,
        ...from("containerLines", "customerPhone")},
      {id: "5", createdAt: NOW - HOUR, role: "staff"},
      {id: "6", createdAt: at("2026-12-19T14:00:00Z")},
    ]});
    assert.deepEqual(answer.kpis.accounts, {value: 3, prev: 0});
    assert.deepEqual(answer.kpis.accountsAdded, {value: 1, prev: 0});
    assert.deepEqual(answer.kpis.accountsNamed, {value: 1, prev: 0});
    assert.deepEqual(answer.today.accountsAdded, {value: 1, prev: 0});
    assert.equal(answer.series[6].accountsAdded, 1);
    assert.deepEqual(answer.today.accounts, {value: 2, prev: 1});
    assert.deepEqual(answer.series.map((d) => d.accounts),
        [0, 0, 0, 0, 0, 1, 2]);
  });
});

describe("downloads", () => {
  const downloadDays = [
    {store: "apple", day: "2026-12-10", first: 4},
    {store: "apple", day: "2026-12-13", first: 50},
    {store: "apple", day: "2026-12-17", first: 2, again: 9},
    {store: "play", day: "2026-12-16", first: 1},
  ];
  const downloadState = {apple: {through: "2026-12-18", first: 60, again: 9},
    play: {through: "2026-12-16", first: 20}};

  it("a day not published is null; a published quiet day is 0", () => {
    const answer = build({downloadDays, downloadState});
    assert.deepEqual(answer.series.map((d) => [d.apple, d.google]), [
      [0, 0], [0, 0], [0, 1], [2, null], [0, null], [null, null],
      [null, null]]);
    assert.deepEqual(answer.downloads, {apple: 2, google: 1,
      allTime: {apple: 60, google: 20}, throughApple: "2026-12-18",
      throughGoogle: "2026-12-16", countries: null,
      noCountry: {period: 3, allTime: 80}});
  });

  it("by country: most first, and what no store placed is said", () => {
    const answer = build({downloadState, downloadDays: [
      {store: "apple", day: "2026-12-10", first: 4, countries: {GN: 4}},
      {store: "apple", day: "2026-12-17", first: 5,
        countries: {US: 3, GN: 1}},
      {store: "play", day: "2026-12-16", first: 2, countries: {GN: 2}},
    ], downloadCountries: {
      apple: {through: "2026-12-18", byCountry: {US: 40, GN: 10, FR: 5}},
      play: {through: "2026-12-16", byCountry: {GN: 20}}}});
    assert.deepEqual(answer.downloads.countries, [
      {code: "GN", apple: 1, google: 2, allTime: 30},
      {code: "US", apple: 3, google: 0, allTime: 40},
      {code: "FR", apple: 0, google: 0, allTime: 5}]
        .sort((a, b) => (b.apple + b.google) - (a.apple + a.google) ||
          b.allTime - a.allTime));
    assert.deepEqual(answer.downloads.noCountry, {period: 1, allTime: 5});
  });

  it("compares the known days only with the same days before", () => {
    // December 13's 50 stand against December 20, not published yet.
    assert.deepEqual(build({downloadDays, downloadState}).kpis.downloads,
        {value: 3, prev: 4});
  });

  it("a store that is not connected, and days before the first one", () => {
    const answer = build({days: 90, nowMs: at("2026-09-10T15:00:00Z"),
      downloadState: {apple: {through: "2026-09-09"}}});
    const day = (key) => answer.series.find((d) => d.day === key);
    assert.deepEqual([day("2026-08-31").apple, day("2026-09-01").apple,
      day("2026-09-10").apple, day("2026-09-01").google],
    [null, 0, null, null]);
    assert.equal(answer.downloads.throughGoogle, "");
  });
});

describe("the waiting list and the activity", () => {
  it("most people first, 12 at most, told people left out", () => {
    const waitlist = Array.from({length: 15}, (_, i) =>
      ({id: `x_${i}`, countryId: `c${i}`, countryName: `C${i}`,
        createdAt: NOW - i * MINUTE}));
    waitlist.push({id: "y", countryId: "c9", countryName: "C9",
      createdAt: NOW - HOUR}, {id: "z", countryId: "c0", countryName: "C0",
      createdAt: NOW - HOUR, notifiedAt: NOW});
    const answer = build({waitlist});
    assert.equal(answer.waitlist.length, 12);
    assert.deepEqual(answer.waitlist.slice(0, 2), [
      {countryId: "c9", countryName: "C9", count: 2},
      {countryId: "c0", countryName: "C0", count: 1}]);
    // Open by sea, wanted by air: its own row, with the way.
    assert.deepEqual(build({waitlist: [{id: "a_guinea_air",
      countryId: "guinea", countryName: "Guinea", shipMode: "air",
      createdAt: NOW}]}).waitlist, [
      {countryId: "guinea", countryName: "Guinea", count: 1, shipMode: "air"}]);
  });

  it("the newest 40, with no number anywhere", () => {
    const phone = "+1 (212) 555-0101";
    const requests = Array.from({length: 45}, (_, i) =>
      req({id: `q${i}`, createdAtMs: NOW - i * MINUTE,
        sender: {name: `Awa ${phone}`, phoneE164: "+12125550101"},
        receiver: {name: "Bah", phoneE164: "+12125550101"},
        pieces: [{kind: "box", description: `3 × Large box ${phone}`,
          boxSize: "large", photoPaths: ["secret"], price: {quantity: 3,
            cents: 5}}, {kind: "car", car: {year: 2015, make: "Toyota",
          model: "Camry", vin: "1HGCM82633A004352"}}]}));
    const answer = build({requests,
      waitlist: [{id: "12125550101_mali", countryId: "mali",
        countryName: "Mali", name: phone, createdAt: NOW}],
      users: [{id: "u1", fullName: "+12125550101", createdAt: NOW}]});
    assert.equal(answer.activity.length, 40);
    const text = JSON.stringify(answer);
    assert.doesNotMatch(text, /2125550101|555-0101|1HGCM|secret/);
    const sent = answer.activity.find((a) => a.kind === "request_sent");
    assert.equal(sent.name, "Awa");
    assert.equal(sent.requestId, "q0");
    assert.deepEqual(sent.what, [
      {kind: "box", description: "3 × Large box", boxSize: "large",
        price: {quantity: 3}},
      {kind: "car", description: "", car: {year: 2015, make: "Toyota",
        model: "Camry"}}]);
    assert.equal(new Set(answer.activity.map((a) => a.id)).size, 40);
  });

  it("says who refused, and one line per company per day of packages", () => {
    const answer = build({
      requests: [
        req({id: "no", createdAtMs: NOW - DAY, status: "declined",
          closedAtMs: NOW - 3 * HOUR}),
        req({id: "customer", createdAtMs: NOW - DAY,
          status: "customer_declined", closedAtMs: NOW - 4 * HOUR}),
        req({id: "late", createdAtMs: NOW - DAY, status: "expired",
          closedAtMs: NOW - 4 * HOUR}),
      ],
      lines: [line({priceCents: 100, createdAt: NOW - HOUR}),
        line({priceCents: 200, createdAt: NOW - 2 * HOUR}),
        line({priceCents: 400, createdAt: at("2026-12-20T04:59:00Z")}),
        line({businessId: "b2", createdAt: NOW - HOUR})],
    });
    const of = (kind) => answer.activity.filter((a) => a.kind === kind);
    assert.deepEqual(of("refused").map((a) => a.requestId), ["no"]);
    assert.deepEqual(of("customer_refused").map((a) => a.requestId),
        ["customer"]);
    assert.deepEqual(of("packages").map((a) => [a.id, a.businessName,
      a.count, a.cents]), [
      ["packages_b1_2026-12-20", "Keren", 2, 300],
      ["packages_b2_2026-12-20", "Nensona", 1, 10000],
      ["packages_b1_2026-12-19", "Keren", 1, 400]]);
  });
});

describe("the answer", () => {
  it("has the agreed shape, with nothing at all to show", () => {
    const answer = dashboard.buildDashboard({nowMs: NOW, days: 30});
    assert.deepEqual(Object.keys(answer), ["days", "fromMs", "toMs",
      "prevFromMs", "prevToMs", "complete", "kpis", "today", "series",
      "funnel", "speed", "companies", "routes", "mix", "whenSent", "lost",
      "repeat", "downloads", "waitlist", "bills", "activity"]);
    assert.deepEqual(Object.keys(answer.kpis), ["requests", "people",
      "priced", "accepted", "dealsCents", "accounts", "accountsAdded",
      "accountsNamed", "packages", "billedCents", "paidCents",
      "askedPackages", "askedBilledCents", "askedPaidCents",
      "savedPackages", "savedBilledCents", "savedPaidCents", "downloads"]);
    assert.deepEqual(Object.keys(answer.series[0]), ["day", "requests",
      "accepted", "accounts", "accountsAdded", "packages", "askedPackages",
      "billedCents", "askedBilledCents", "paidCents", "apple", "google"]);
    assert.equal(answer.series.length, 30);
    assert.equal(answer.speed.medianMinutes, null);
    assert.equal(answer.complete, true);
    assert.equal(dashboard.buildDashboard({nowMs: NOW, days: 30,
      complete: false}).complete, false);
  });

  it("works through 20,000 records of each kind in one go", () => {
    const many = (make) => Array.from({length: 20000}, (_, i) => make(i));
    const started = process.hrtime.bigint();
    build({days: 90,
      requests: many((i) => req({id: `m${i}`, createdAtMs: NOW - i * 60000})),
      lines: many((i) => line({id: `n${i}`, createdAt: NOW - i * 60000})),
      users: many((i) => ({id: `u${i}`, createdAt: NOW - i * 60000}))});
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 5000, `${Math.round(ms)} ms`);
  });
});
