import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parkingBalanceNow } from "./parking-balance.ts";
import {
  accruedThroughCents,
  billDiscountLines,
  dayNumber,
  dayNumberOfKey,
  parkingMonthBillText,
  parkingMonthCustomerText,
  parkingMonthCustomers,
  parkingMonthStatement,
  rateOnDayCents,
  rateSegments,
  stayTotalCents,
} from "./parking-month-statement.ts";

// docs/PARKING_RATE_CHANGE.md: the same cases run on the server and the app.
const fixtureUrl = new URL("../../../my_flutter_app/functions/test/fixtures/parking-rate-change-cases.json", import.meta.url);
type Case = {
  name: string;
  row: Record<string, unknown>;
  today: string;
  rateOnDay?: Record<string, number>;
  segments?: { from: string; to: string; expect: unknown[] }[];
  stayTotal?: number;
  accruedThrough?: Record<string, number>;
  month?: Record<string, { monthCents: number; days: number; rateLines: unknown[] }>;
};
const fixture = JSON.parse(readFileSync(fixtureUrl, "utf8")) as { cases: Case[] };
const day = (key: string) => dayNumberOfKey(key)!;

test("every shared rate-change case gives the server's answer", () => {
  assert.ok(fixture.cases.length >= 6);
  for (const c of fixture.cases) {
    const today = day(c.today);
    for (const [key, cents] of Object.entries(c.rateOnDay ?? {})) {
      assert.equal(rateOnDayCents(c.row, day(key)), cents, `${c.name}: rate on ${key}`);
    }
    for (const s of c.segments ?? []) {
      assert.deepEqual(rateSegments(c.row, day(s.from), day(s.to)), s.expect, `${c.name}: segments ${s.from}..${s.to}`);
    }
    if (c.stayTotal !== undefined) {
      assert.equal(stayTotalCents(c.row, dayNumber(c.row.parkingDate)!, dayNumber(c.row.parkingEndDate)!), c.stayTotal, `${c.name}: stay total`);
    }
    for (const [key, cents] of Object.entries(c.accruedThrough ?? {})) {
      assert.equal(accruedThroughCents(c.row, day(key), today), cents, `${c.name}: accrued through ${key}`);
    }
    for (const [monthKey, want] of Object.entries(c.month ?? {})) {
      const bill = parkingMonthStatement(c.row, monthKey, new Date(`${c.today}T12:00:00Z`))!;
      assert.equal(bill.monthCents, want.monthCents, `${c.name}: ${monthKey} month cents`);
      assert.equal(bill.days, want.days, `${c.name}: ${monthKey} days`);
      assert.deepEqual(bill.rateLines, want.rateLines, `${c.name}: ${monthKey} rate lines`);
    }
  }
});

const changed = {
  id: "c", parkingDate: "2026-09-22T12:00:00Z", parkingEndDate: "2026-11-09T12:00:00Z", dailyRate: 12,
  totalCostCents: 57000, amountDueCents: 57000, paymentMethod: "direct", source: "business",
  vehicleMake: "Toyota", customerName: "Amadou",
  rateChanges: [{ id: "c1", fromDayKey: "2026-11-01", dailyRateCents: 1000, previousDailyRateCents: 1200 }],
};

test("the balance shows the rate on the last counted day and the whole stay's lines", () => {
  const b = parkingBalanceNow(changed, new Date("2026-12-10T15:00:00Z"))!;
  assert.equal(b.dailyRateCents, 1000);
  assert.equal(b.accruedCents, 57000);
  assert.deepEqual(b.rateLines?.map((l) => [l.days, l.rateCents]), [[40, 1200], [9, 1000]]);
  const plain = parkingBalanceNow({ ...changed, rateChanges: undefined, totalCostCents: 58800, amountDueCents: 58800 }, new Date("2026-12-10T15:00:00Z"))!;
  assert.equal(plain.dailyRateCents, 1200);
  assert.equal(plain.rateLines, undefined);
});

test("a discount: unpaid from before shows before it, one line per discount, the due unchanged", () => {
  const car = {
    ...changed,
    amountPaidCents: 10000,
    parkingDiscountCents: 5400,
    parkingDiscounts: [
      { id: "d1", amountCents: 1800, reason: "Long stay", atMs: 1 },
      { id: "d2", amountCents: 3600, reason: "Agreed", atMs: 2 },
      { id: "d3", amountCents: 9999, reason: "Undone one", atMs: 3, undone: true },
    ],
  };
  const now = new Date("2026-12-10T12:00:00Z");
  const bill = parkingMonthStatement(car, "2026-11", now)!;
  assert.equal(bill.priorDiscountCents + bill.monthDiscountCents, 5400);
  assert.deepEqual(bill.discounts.map((d) => d.reason), ["Long stay", "Agreed"]);
  assert.equal(bill.discounts.reduce((s, d) => s + d.amountCents, 0), 5400);
  // Shown: month + before - paid - discounts = due.
  const before = bill.priorUnpaidCents + bill.priorDiscountCents;
  assert.equal(bill.monthCents + before - bill.monthPaidCents - 5400, bill.dueCents);
  const text = parkingMonthBillText(bill, "Keren");
  assert.match(text, /Nov 1, 2026 to Nov 9, 2026: 9 days × \$10\.00 — \$90\.00/);
  assert.deepEqual(billDiscountLines(bill).map((d) => [d.reason, d.amountCents]), [["Long stay", 1800], ["Agreed", 3600]]);
  assert.match(text, /Discount — Long stay — -\$18\.00/);
  const [customer] = parkingMonthCustomers([bill]);
  assert.match(parkingMonthCustomerText(customer, "Keren"), /Discount — -\$54\.00/);
});

test("cars without changes bill exactly as before", () => {
  const plain = { ...changed, rateChanges: undefined, totalCostCents: 58800, amountDueCents: 58800 };
  const bill = parkingMonthStatement(plain, "2026-11", new Date("2026-12-10T12:00:00Z"))!;
  assert.equal(bill.rateLines.length, 1);
  assert.equal(bill.discounts.length, 0);
  assert.equal(bill.priorDiscountCents, 0);
  assert.match(parkingMonthBillText(bill, "Keren"), /Nov 1, 2026 to Nov 9, 2026: 9 days × \$12\.00 — \$108\.00/);
});
