"use strict";

// Change a parked car's daily rate from a date (docs/PARKING_RATE_CHANGE.md)
// end to end against the Firestore emulator: change, undo, who may, History.
//
// Run through `npm run test:parking-rate-change` (firebase emulators:exec).

const assert = require("node:assert/strict");
const {before, describe, it} = require("node:test");
const admin = require("firebase-admin");

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
      "Run this through `npm run test:parking-rate-change` (firebase " +
      "emulators:exec). A direct node --test run would write its fixtures " +
      "into the real project.");
}
process.env.FUNCTIONS_EMULATOR = "true";

const functions = require("../index");
admin.auth().getUser = async (uid) => ({
  uid, email: `${uid}@example.test`, emailVerified: true});
const db = admin.firestore();
const {Timestamp} = admin.firestore;

const BIZ = "pkrate-lot";
const OWNER = "pkrate-owner";
const STAFF = "pkrate-staff";
const PACKAGES_ONLY = "pkrate-packages";

const run = (name, uid, data) => functions[name].run({
  auth: {uid, token: {}}, data, rawRequest: {}});
const act = (uid, action, data) =>
  run("updateBusinessParkingEntry", uid, {action, ...data});
const car = async (id) => (await db.collection("parkedCars").doc(id).get())
    .data();
const history = async (id) => (await db.collection("lotLedgerAudit")
    .where("entityId", "==", id).get()).docs.map((d) => d.data().summary);
const refused = (reason) => (error) => error.details?.reason === reason;
const key = (offsetDays) => new Date(Date.now() + offsetDays * 86400000)
    .toISOString().slice(0, 10);
const us = (k) => `${k.slice(5, 7)}/${k.slice(8, 10)}/${k.slice(0, 4)}`;

let n = 0;
async function seedCar(extra) {
  const id = `pkrate-car-${++n}`;
  await db.collection("parkedCars").doc(id).set({
    businessId: BIZ, source: "business", enteredByBusiness: true,
    paymentMethod: "direct", paymentStatus: "awaiting_direct_payment",
    status: "reserved", customerName: `Customer ${n}`,
    customerPhone: `+1201555${3000 + n}`, carMake: "Toyota",
    carModel: "RAV4", carYear: "2019", dailyRate: 12,
    ...extra,
  });
  return id;
}
const daysAgo = (d) => Timestamp.fromDate(
    new Date(Date.now() - d * 86400000));

before(async () => {
  await Promise.all([
    db.collection("businesses").doc(BIZ).set({
      name: "Rate Lot", status: "approved", ownerUid: OWNER,
      country: "United States", enabledServices: ["carParking"],
      parkingTotalSpaces: 10, parkingDailyRate: 12,
      parkingRates: [{id: "deal10", label: "Deal", dailyRate: 10}],
    }),
    db.collection("users").doc(OWNER).set({role: "businessOwner",
      businessId: BIZ, fullName: "Owner One"}),
    db.collection("users").doc(STAFF).set({role: "staff", businessId: BIZ,
      businessPermissions: ["parking"], fullName: "Lot Staff"}),
    db.collection("users").doc(PACKAGES_ONLY).set({role: "staff",
      businessId: BIZ, businessPermissions: ["barrels"],
      fullName: "Package Staff"}),
  ]);
});

describe("change a rate", () => {
  it("staff change an open stay from a date, then undo it", async () => {
    const id = await seedCar({parkingDate: daysAgo(10)});
    const from = key(-3);
    const answer = await act(STAFF, "rate_change", {entryId: id,
      fromDayKey: from, dailyRateCents: 1000, parkingRateId: "deal10"});
    assert.equal(answer.success, true);
    assert.equal(answer.summary,
        `Daily rate $12.00 → $10.00 from ${us(from)}`);
    let c = await car(id);
    assert.equal(c.dailyRate, 12);
    assert.equal(c.rateChanges.length, 1);
    assert.equal(c.rateChanges[0].parkingRateLabel, "Deal");
    assert.equal(c.rateChanges[0].byUid, STAFF);
    assert.equal(c.rateChanges[0].id, answer.changeId);

    const undone = await act(STAFF, "rate_change_undo",
        {entryId: id, changeId: answer.changeId});
    assert.equal(undone.success, true);
    c = await car(id);
    assert.deepEqual(c.rateChanges, []);
    assert.equal(c.revertedRateChanges[0].why, "undone");
    assert.deepEqual(await history(id).then((l) => l.sort()), [
      `Daily rate $12.00 → $10.00 from ${us(from)}`,
      `Rate change undone ($10.00 from ${us(from)})`,
    ].sort());
  });

  it("a closed stay gets its total recomputed", async () => {
    const id = await seedCar({parkingDate: daysAgo(10),
      parkingEndDate: daysAgo(1), amountDueCents: 12000,
      totalCostCents: 12000});
    const answer = await act(OWNER, "rate_change", {entryId: id,
      fromDayKey: key(-5), dailyRateCents: 1000});
    assert.equal(answer.oldTotalCents, 12000);
    assert.equal(answer.newTotalCents, 12000 - 5 * 200);
    const c = await car(id);
    assert.equal(c.amountDueCents, 11000);
    assert.equal(c.totalCost, 110);
  });

  it("the whole stay changes the base rate", async () => {
    const id = await seedCar({parkingDate: daysAgo(4)});
    await act(STAFF, "rate_change", {entryId: id,
      fromDayKey: key(-4), dailyRateCents: 900});
    const c = await car(id);
    assert.equal(c.dailyRate, 9);
    assert.deepEqual(c.rateChanges, []);
    assert.ok((await history(id))[0].endsWith("for the whole stay"));
  });

  it("refuses with named reasons, and to staff without parking", async () => {
    const id = await seedCar({parkingDate: daysAgo(4)});
    await assert.rejects(act(STAFF, "rate_change", {entryId: id,
      fromDayKey: key(-2), dailyRateCents: 1200}), refused("rate_same"));
    await assert.rejects(act(STAFF, "rate_change", {entryId: id,
      fromDayKey: key(-9), dailyRateCents: 1000}),
    refused("rate_date_before_start"));
    await assert.rejects(act(STAFF, "rate_change", {entryId: id,
      fromDayKey: key(-2), dailyRateCents: 1000, parkingRateId: "nope"}),
    refused("rate_card_unknown"));
    await assert.rejects(act(STAFF, "rate_change", {entryId: id,
      fromDayKey: key(-2), dailyRateCents: 1100, parkingRateId: "deal10"}),
    refused("rate_card_mismatch"));
    await assert.rejects(act(PACKAGES_ONLY, "rate_change", {entryId: id,
      fromDayKey: key(-2), dailyRateCents: 1000}),
    (error) => error.code === "permission-denied");
    await assert.rejects(act(STAFF, "rate_change", {
      entryId: await seedCar({parkingDate: daysAgo(4), voided: true}),
      fromDayKey: key(-2), dailyRateCents: 1000}), refused("car_voided"));
    await assert.rejects(act(STAFF, "rate_change_undo",
        {entryId: id, changeId: "none"}), refused("rate_change_not_found"));
  });
});
