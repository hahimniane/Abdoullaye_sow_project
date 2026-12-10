"use strict";

// docs/PARKING_RATE_CHANGE.md: a car's daily rate changes from a date.
// The shared fixture pins the three copies (functions, web, app); the rest
// checks the server planners.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const fixture = require("./fixtures/parking-rate-change-cases.json");
const {
  accruedThroughCents,
  billDiscountLines,
  dayNumber,
  parkingBalanceNow,
  parkingMonthBillText,
  parkingMonthCustomerText,
  parkingMonthCustomers,
  parkingMonthStatement,
  rateOnDayCents,
  rateSegments,
  stayTotalCents,
} = require("../parking_month_statement");
const {
  businessParkingClosePlan,
  businessParkingOwnRateCents,
  businessParkingRateChangePlan,
  businessParkingRateChangeUndoPlan,
} = require("../business_parking_entry");
const {stayStatementModel} = require("../parking_receipt_pdf");
const {rateChangeText} = require("../parking_whatsapp");

const noon = (key) => new Date(`${key}T12:00:00Z`);
const day = (key) => dayNumber(key);

describe("rate change: the shared fixture", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const today = noon(c.today);
      for (const [key, cents] of Object.entries(c.rateOnDay || {})) {
        assert.equal(rateOnDayCents(c.row, day(key)), cents, `rate on ${key}`);
      }
      for (const seg of c.segments || []) {
        assert.deepEqual(rateSegments(c.row, day(seg.from), day(seg.to)),
            seg.expect);
      }
      if (c.stayTotal !== undefined) {
        assert.equal(stayTotalCents(c.row, dayNumber(c.row.parkingDate),
            dayNumber(c.row.parkingEndDate)), c.stayTotal);
      }
      for (const [key, cents] of Object.entries(c.accruedThrough || {})) {
        assert.equal(accruedThroughCents(c.row, day(key), day(c.today)),
            cents, `accrued through ${key}`);
      }
      for (const [monthKey, want] of Object.entries(c.month || {})) {
        const s = parkingMonthStatement(c.row, monthKey, today);
        assert.equal(s.monthCents, want.monthCents);
        assert.equal(s.days, want.days);
        assert.deepEqual(s.rateLines, want.rateLines);
      }
    });
  }
});

describe("rate change: helpers", () => {
  it("a car without changes keeps today's behavior", () => {
    const row = {parkingDate: "2026-11-01T12:00:00Z", dailyRate: 12};
    assert.equal(accruedThroughCents(row, day("2026-11-10"),
        day("2026-11-10")), 12000);
    const balance = parkingBalanceNow(row, noon("2026-11-10"));
    assert.equal(balance.rateLines, undefined);
    assert.equal(balance.dailyRateCents, 1200);
  });

  it("the balance shows the current rate and a line per rate", () => {
    const row = {parkingDate: "2026-10-20T12:00:00Z", dailyRate: 12,
      rateChanges: [{id: "a", fromDayKey: "2026-11-15",
        dailyRateCents: 1000}]};
    const b = parkingBalanceNow(row, noon("2026-11-30"));
    assert.equal(b.dailyRateCents, 1000);
    assert.deepEqual(b.rateLines.map((l) => [l.days, l.rateCents, l.cents]),
        [[26, 1200, 31200], [16, 1000, 16000]]);
    assert.equal(b.accruedCents, 47200);
  });

  it("a closed stay's balance shows the rate on the leave day", () => {
    const c = fixture.cases[1];
    const b = parkingBalanceNow(c.row, noon("2026-12-10"));
    assert.equal(b.dailyRateCents, 1000);
    assert.equal(b.accruedCents, 57000);
    assert.equal(b.rateLines.length, 2);
  });

  it("bill texts print one line per rate", () => {
    const c = fixture.cases[2];
    const bill = parkingMonthStatement({...c.row, id: "x",
      customerName: "Amadou"}, "2026-11", noon(c.today));
    const textOut = parkingMonthBillText(bill, "Lot");
    assert.match(textOut,
        /Nov 1, 2026 to Nov 14, 2026: 14 days × \$12.00 — \$168.00/);
    assert.match(textOut,
        /Nov 15, 2026 to Nov 30, 2026: 16 days × \$10.00 — \$160.00/);
    const customers = parkingMonthCustomers([bill]);
    const customerText = parkingMonthCustomerText(customers[0], "Lot");
    assert.match(customerText, /16 days × \$10.00/);
  });
});

describe("rate change: discounts shown on the bill", () => {
  const row = {id: "d", parkingDate: "2026-10-20T12:00:00Z",
    parkingEndDate: null, dailyRate: 10, customerName: "Bah",
    parkingDiscountCents: 1800,
    parkingDiscounts: [{id: "1", amountCents: 1800, reason: "Long stay"},
      {id: "2", amountCents: 500, reason: "gone", undone: true}]};

  it("returns the part before the month and the live discounts", () => {
    const s = parkingMonthStatement(row, "2026-11", noon("2026-11-30"));
    // Oct 20-31 is 12 days = $120 before; the discount covers $18 of it.
    assert.equal(s.priorDiscountCents, 1800);
    assert.equal(s.monthDiscountCents, 0);
    assert.equal(s.priorUnpaidCents, 10200);
    assert.deepEqual(s.discounts, [{amountCents: 1800, reason: "Long stay"}]);
    assert.equal(s.dueCents, 10200 + 30000);
  });

  it("the text shows unpaid from before, then the discount with its reason",
      () => {
        const s = parkingMonthStatement(row, "2026-11", noon("2026-11-30"));
        const lines = parkingMonthBillText(s, "Lot").split("\n");
        const before = lines.findIndex((l) => l.startsWith("Unpaid from"));
        const discount = lines.findIndex((l) => l.startsWith("Discount"));
        assert.equal(lines[before], "Unpaid from before — $120.00");
        assert.equal(lines[discount], "Discount — Long stay — -$18.00");
        assert.ok(before < discount);
        assert.deepEqual(billDiscountLines(s),
            [{amountCents: 1800, reason: "Long stay"}]);
        assert.equal(lines.at(-1), "BALANCE DUE: $402.00");
      });

  it("a discount that fits in the month stays a month discount", () => {
    const s = parkingMonthStatement(
        {...row, parkingDate: "2026-11-01T12:00:00Z"},
        "2026-11", noon("2026-11-30"));
    assert.equal(s.priorDiscountCents, 0);
    assert.equal(s.monthDiscountCents, 1800);
  });
});

describe("rate change: receipts and WhatsApp", () => {
  const changed = fixture.cases[1].row;
  const balance = parkingBalanceNow(changed, noon("2026-12-10"));

  it("the receipt shows the change and a row per rate", () => {
    const model = stayStatementModel({business: {name: "Lot"},
      car: {...changed, trackingCode: "PK1"}, balance});
    const rate = model.rows.find((r) => r.label.startsWith("Daily rate"));
    assert.equal(rate.value, "$12.00 → $10.00 from 11/01/2026");
    assert.ok(model.rows.some((r) => /40 days × \$12.00 — \$480.00/
        .test(r.value)));
  });

  it("the WhatsApp rate reads the change in both languages", () => {
    assert.equal(rateChangeText(balance, "en"),
        "$12.00 → $10.00 a day from 11/01/2026");
    assert.equal(rateChangeText(balance, "fr"),
        "12,00 $ → 10,00 $ par jour à partir du 01/11/2026");
    assert.equal(rateChangeText({dailyRateCents: 1200}, "en"),
        "$12.00 a day");
  });
});

const openCar = (extra) => ({
  source: "business", enteredByBusiness: true, paymentMethod: "direct",
  paymentStatus: "awaiting_direct_payment", dailyRate: 12,
  parkingDate: "2026-10-20T12:00:00Z", parkingEndDate: null, ...extra,
});
const closedCar = (extra) => ({
  ...openCar({parkingDate: "2026-09-22T12:00:00Z",
    parkingEndDate: "2026-11-09T12:00:00Z", amountDueCents: 58800,
    totalCostCents: 58800}), ...extra,
});
const plan = (entry, over = {}) => businessParkingRateChangePlan({
  entry, fromDayKey: "2026-11-01", dailyRateCents: 1000,
  today: "2026-11-05", uid: "u1", nowMs: 5, changeId: "c1", ...over,
});
const card = {id: "r1", label: "Monthly deal", dailyRate: 10};

describe("rate change plan: refusals", () => {
  const reason = (entry, over) => plan(entry, over).reason;
  it("names every refusal", () => {
    assert.equal(reason(openCar({voided: true})), "car_voided");
    assert.equal(reason(openCar({source: "customer",
      enteredByBusiness: false})), "not_a_business_entry");
    assert.equal(reason(openCar({paymentMethod: "payment_link"})),
        "payment_method_not_direct");
    assert.equal(reason(openCar({weeklyRate: 70})),
        "priced_by_week_or_month");
    assert.equal(reason(openCar({monthlyRate: 200})),
        "priced_by_week_or_month");
    assert.equal(reason(openCar(), {dailyRateCents: 0}), "rate_bad_amount");
    assert.equal(reason(openCar(), {dailyRateCents: 10.5}),
        "rate_bad_amount");
    assert.equal(reason(openCar(), {dailyRateCents: 100001}),
        "rate_bad_amount");
    assert.equal(reason(openCar(), {fromDayKey: "11/01/2026"}),
        "rate_bad_date");
    assert.equal(reason(openCar(), {fromDayKey: "2026-02-31"}),
        "rate_bad_date");
    assert.equal(reason(openCar(), {fromDayKey: "2026-10-19"}),
        "rate_date_before_start");
    assert.equal(reason(openCar(), {fromDayKey: "2026-12-07"}),
        "rate_date_too_far");
    assert.equal(reason(closedCar(), {fromDayKey: "2026-11-10"}),
        "rate_date_after_end");
    assert.equal(reason(openCar(), {parkingRateId: "zz", card: null}),
        "rate_card_unknown");
    assert.equal(reason(openCar(), {parkingRateId: "r1",
      card: {...card, dailyRate: 11}}), "rate_card_mismatch");
    assert.equal(reason(openCar(), {dailyRateCents: 1200}), "rate_same");
    assert.equal(reason(openCar(), {dailyRateCents: 1200,
      fromDayKey: "2026-10-20"}), "rate_same");
  });

  it("refuses a rate below what was paid and discounted", () => {
    const p = plan(closedCar({amountPaidCents: 58000,
      paymentStatus: "awaiting_direct_payment"}), {dailyRateCents: 100});
    assert.equal(p.reason, "rate_below_paid");
    const q = plan(closedCar({amountPaidCents: 50000,
      parkingDiscountCents: 7500, parkingDiscounts: []}));
    assert.equal(q.reason, "rate_below_paid");
  });
});

describe("rate change plan: open stay", () => {
  it("adds a change from a date and writes its record", () => {
    const p = plan(openCar(), {parkingRateId: "r1", card});
    assert.equal(p.ok, true);
    assert.equal(p.update.dailyRate, undefined, "base rate untouched");
    assert.deepEqual(p.update.rateChanges, [{id: "c1",
      fromDayKey: "2026-11-01", dailyRateCents: 1000, parkingRateId: "r1",
      parkingRateLabel: "Monthly deal", previousDailyRateCents: 1200,
      byUid: "u1", atMs: 5}]);
    assert.equal(p.summary, "Daily rate $12.00 → $10.00 from 11/01/2026");
    assert.equal(p.update.amountDueCents, undefined, "open: no total");
  });

  it("a typed price carries no card", () => {
    const p = plan(openCar());
    assert.equal(p.change.parkingRateId, "");
    assert.equal(p.change.parkingRateLabel, "");
  });

  it("the whole stay changes the base rate and clears earlier changes", () => {
    const car = openCar({rateChanges: [{id: "old",
      fromDayKey: "2026-11-01", dailyRateCents: 1000}]});
    const p = plan(car, {fromDayKey: "2026-10-20", dailyRateCents: 900,
      parkingRateId: "r1", card: {...card, dailyRate: 9}});
    assert.equal(p.ok, true);
    assert.equal(p.update.dailyRate, 9);
    assert.equal(p.update.dailyRateCents, 900);
    assert.equal(p.update.parkingRateId, "r1");
    assert.deepEqual(p.update.rateChanges, []);
    assert.equal(p.update.revertedRateChanges[0].why, "replaced");
    assert.equal(p.update.revertedRateChanges[0].id, "old");
    assert.equal(p.summary,
        "Daily rate $12.00 → $9.00 for the whole stay");
  });

  it("a typed whole-stay price clears the card", () => {
    const p = plan(openCar({parkingRateId: "r1", parkingRateLabel: "X"}),
        {fromDayKey: "2026-10-20", dailyRateCents: 900});
    assert.equal(p.update.parkingRateId, "");
    assert.equal(p.update.parkingRateLabel, "");
  });

  it("supersedes changes from the same day or later, keeps earlier ones",
      () => {
        const car = openCar({rateChanges: [
          {id: "a", fromDayKey: "2026-10-25", dailyRateCents: 1100},
          {id: "b", fromDayKey: "2026-11-10", dailyRateCents: 800},
          {id: "c", fromDayKey: "2026-11-01", dailyRateCents: 1000}]});
        const p = plan(car, {dailyRateCents: 950});
        assert.equal(p.ok, true);
        assert.deepEqual(p.update.rateChanges.map((c) => c.id), ["a", "c1"]);
        assert.equal(p.change.previousDailyRateCents, 1100);
        assert.deepEqual(p.update.revertedRateChanges
            .map((c) => [c.id, c.why]), [["c", "replaced"], ["b", "replaced"]]);
        assert.equal(p.summary, "Daily rate $10.00 → $9.50 from 11/01/2026");
      });

  it("is not same when a later change would be dropped", () => {
    const car = openCar({rateChanges: [
      {id: "b", fromDayKey: "2026-11-10", dailyRateCents: 800}]});
    assert.equal(plan(car, {dailyRateCents: 1200}).ok, true);
  });
});

describe("rate change plan: closed stay", () => {
  it("recomputes the total and keeps a paid car's status honest", () => {
    const p = plan(closedCar());
    assert.equal(p.ok, true);
    assert.equal(p.oldTotalCents, 58800);
    assert.equal(p.newTotalCents, 57000);
    assert.equal(p.update.amountDueCents, 57000);
    assert.equal(p.update.totalCostCents, 57000);
    assert.equal(p.update.amountDue, 570);
    assert.equal(p.update.totalCost, 570);
    assert.equal(p.update.paymentStatus, undefined, "still owing");
    assert.equal(p.summary, "Daily rate $12.00 → $10.00 from 11/01/2026 " +
      "— total $588.00 → $570.00");
  });

  it("a paid car that now owes goes back to awaiting payment", () => {
    const paid = closedCar({paymentStatus: "paid", amountPaidCents: 58800,
      directPaymentReceived: true});
    const up = plan(paid, {fromDayKey: "2026-09-22", dailyRateCents: 1300});
    assert.equal(up.ok, true);
    assert.equal(up.newTotalCents, 63700);
    assert.equal(up.update.paymentStatus, "awaiting_direct_payment");
    assert.equal(up.update.directPaymentReceived, false);
  });

  it("money plus discount that now covers the total settles it", () => {
    const car = closedCar({amountPaidCents: 50000,
      parkingDiscountCents: 7000, parkingDiscounts: [
        {id: "d", amountCents: 7000, reason: "x"}]});
    const p = plan(car);
    assert.equal(p.ok, true);
    assert.equal(p.update.paymentStatus, "paid");
    assert.equal(p.update.directPaymentReceived, true);
    assert.equal(p.update.status, "reserved");
  });

  it("a paid car stays paid when the rate drops to exactly covered", () => {
    const car = closedCar({paymentStatus: "paid", amountPaidCents: 57000,
      directPaymentReceived: true});
    const p = plan(car);
    assert.equal(p.ok, true);
    assert.equal(p.update.paymentStatus, "paid");
  });

  it("the whole stay re-prices every day", () => {
    const p = plan(closedCar(), {fromDayKey: "2026-09-22",
      dailyRateCents: 1000});
    assert.equal(p.newTotalCents, 49 * 1000);
    assert.equal(p.summary, "Daily rate $12.00 → $10.00 for the whole " +
      "stay — total $588.00 → $490.00");
  });

  it("the minimum days apply at the last day's rate", () => {
    const car = closedCar({parkingDate: "2026-11-30T12:00:00Z",
      parkingEndDate: "2026-12-01T12:00:00Z", minimumDays: 3,
      amountDueCents: 3600, totalCostCents: 3600});
    const p = plan(car, {fromDayKey: "2026-12-01"});
    assert.equal(p.newTotalCents, 3200);
  });
});

describe("rate change plan: undo", () => {
  const withChange = (extra) => closedCar({rateChanges: [{id: "c1",
    fromDayKey: "2026-11-01", dailyRateCents: 1000,
    previousDailyRateCents: 1200}], amountDueCents: 57000,
  totalCostCents: 57000, ...extra});

  it("moves the change to history and restores the total", () => {
    const p = businessParkingRateChangeUndoPlan({entry: withChange(),
      changeId: "c1", uid: "u2", nowMs: 9});
    assert.equal(p.ok, true);
    assert.deepEqual(p.update.rateChanges, []);
    assert.equal(p.update.revertedRateChanges[0].why, "undone");
    assert.equal(p.update.revertedRateChanges[0].revertedByUid, "u2");
    assert.equal(p.oldTotalCents, 57000);
    assert.equal(p.newTotalCents, 58800);
    assert.equal(p.update.amountDueCents, 58800);
    assert.equal(p.summary, "Rate change undone ($10.00 from 11/01/2026)");
  });

  it("refuses an unknown change, and an undo that falls below paid", () => {
    assert.equal(businessParkingRateChangeUndoPlan({entry: withChange(),
      changeId: "nope"}).reason, "rate_change_not_found");
    assert.equal(businessParkingRateChangeUndoPlan({entry: closedCar(),
      changeId: "c1"}).reason, "rate_change_not_found");
    assert.equal(businessParkingRateChangeUndoPlan({
      entry: withChange({voided: true}), changeId: "c1"}).reason,
    "car_voided");
  });

  it("an undo can reopen a paid car", () => {
    const p = businessParkingRateChangeUndoPlan({
      entry: withChange({paymentStatus: "paid", amountPaidCents: 57000}),
      changeId: "c1"});
    assert.equal(p.update.paymentStatus, "awaiting_direct_payment");
  });

  it("an open stay has no totals", () => {
    const p = businessParkingRateChangeUndoPlan({
      entry: openCar({rateChanges: [{id: "c1", fromDayKey: "2026-11-01",
        dailyRateCents: 1000}]}), changeId: "c1"});
    assert.equal(p.ok, true);
    assert.equal(p.newTotalCents, 0);
    assert.equal(p.update.amountDueCents, undefined);
  });
});

describe("rate change: closing and editing dates price by the rule", () => {
  const car = openCar({parkingDate: "2026-10-31T12:00:00Z",
    rateChanges: [{id: "c1", fromDayKey: "2026-11-01",
      dailyRateCents: 1000}]});

  it("the close plan sums the days at their rates", () => {
    const p = businessParkingClosePlan({entry: car,
      endDate: new Date("2026-11-10T12:00:00Z")});
    assert.equal(p.ok, true);
    assert.equal(p.amountDueCents, 1200 + 10 * 1000);
    assert.equal(p.update.totalCostCents, 11200);
  });

  it("the close plan is unchanged without changes", () => {
    const p = businessParkingClosePlan({entry: openCar({
      parkingDate: "2026-10-31T12:00:00Z"}),
    endDate: new Date("2026-11-10T12:00:00Z")});
    assert.equal(p.amountDueCents, 11 * 1200);
  });

  it("editing dates re-prices with the changes", () => {
    const cents = businessParkingOwnRateCents({record: car,
      start: new Date("2026-10-31T12:00:00Z"),
      end: new Date("2026-11-10T12:00:00Z")});
    assert.equal(cents, 11200);
    assert.equal(businessParkingOwnRateCents({
      record: {dailyRate: 12}, start: new Date("2026-10-31T12:00:00Z"),
      end: new Date("2026-11-10T12:00:00Z")}), 13200);
  });
});
