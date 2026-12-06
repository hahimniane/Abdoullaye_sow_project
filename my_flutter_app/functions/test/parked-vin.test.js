"use strict";

// One car, one stay at a time (docs/PARKED_VIN_GUARD.md): the pure rule.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const {
  PARKED_VIN_REFUSAL,
  parkedVinConflict,
  parkedVinKey,
  parkedVinMessage,
  parkedVinRefusalDetails,
} = require("../parked_vin");

const VIN = "JTDKN3DU9D0353089";
const d = (key) => new Date(`${key}T12:00:00Z`);
const row = (extra) => ({id: "a", vinNumber: VIN, status: "reserved",
  parkingDate: d("2026-12-04"), parkingEndDate: null,
  trackingCode: "PK-XZHX99", customerName: "Abdoulaye Sow", ...extra});

describe("parkedVinConflict", () => {
  it("Keren's Prius: the same car again, backdated to the same day, clashes",
      () => {
        const clash = parkedVinConflict(
            {vinNumber: VIN, startDate: d("2026-12-04"), endDate: null},
            [row()]);
        assert.equal(clash.id, "a");
      });

  it("compares without capitals or spaces", () => {
    assert.equal(parkedVinKey(" jtdkn3du9d 0353089 "), VIN);
    assert.ok(parkedVinConflict(
        {vinNumber: "jtdkn3du9d 0353089", startDate: d("2026-12-10")},
        [row()]));
  });

  it("a later stay while the first is still open clashes", () => {
    assert.ok(parkedVinConflict(
        {vinNumber: VIN, startDate: d("2026-12-20"), endDate: null},
        [row()]));
  });

  it("an earlier closed stay that ends before the open one starts is fine",
      () => {
        assert.equal(parkedVinConflict(
            {vinNumber: VIN, startDate: d("2026-11-01"),
              endDate: d("2026-11-20")}, [row()]), null);
      });

  it("a car that left can come back, even the same day it left", () => {
    const left = row({parkingDate: d("2026-11-01"),
      parkingEndDate: d("2026-11-10")});
    assert.equal(parkedVinConflict(
        {vinNumber: VIN, startDate: d("2026-11-10")}, [left]), null);
    assert.ok(parkedVinConflict(
        {vinNumber: VIN, startDate: d("2026-11-09")}, [left]));
  });

  it("voided and cancelled stays never count", () => {
    assert.equal(parkedVinConflict({vinNumber: VIN,
      startDate: d("2026-12-04")}, [row({voided: true}),
      row({id: "b", status: "cancelled"})]), null);
  });

  it("the record being edited does not clash with itself", () => {
    assert.equal(parkedVinConflict({vinNumber: VIN,
      startDate: d("2026-12-04")}, [row()], {excludeId: "a"}), null);
  });

  it("another VIN, a short key or no start day is never checked", () => {
    assert.equal(parkedVinConflict({vinNumber: "2T3DFREV7GW486871",
      startDate: d("2026-12-04")}, [row()]), null);
    assert.equal(parkedVinConflict({vinNumber: "N/A",
      startDate: d("2026-12-04")}, [row({vinNumber: "N/A"})]), null);
    assert.equal(parkedVinConflict({vinNumber: VIN, startDate: null},
        [row()]), null);
  });

  it("names the earliest clashing stay", () => {
    const clash = parkedVinConflict({vinNumber: VIN,
      startDate: d("2026-12-05")}, [row({id: "late",
      parkingDate: d("2026-12-03")}), row({id: "early",
      parkingDate: d("2026-12-01")})]);
    assert.equal(clash.id, "early");
  });
});

describe("the refusal", () => {
  it("carries the record to open, its day as a key, and a plain message",
      () => {
        assert.deepEqual(parkedVinRefusalDetails(row()), {
          reason: PARKED_VIN_REFUSAL,
          existingEntryId: "a",
          existingTrackingCode: "PK-XZHX99",
          existingParkingDate: "2026-12-04",
          existingCustomerName: "Abdoulaye Sow",
        });
        assert.equal(parkedVinMessage(row()),
            "This car is already parked (PK-XZHX99). Open that record " +
            "instead of parking it again.");
      });
});
