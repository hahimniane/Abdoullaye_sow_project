"use strict";

// One car, one stay at a time (owner 2026-12-06, docs/PARKED_VIN_GUARD.md):
// a VIN already parked at the business is refused a second stay that
// overlaps it. Keren's 2013 Prius was entered by Yao on Dec 4 and again by
// Abdoulaye on Dec 5 (backdated to Dec 4), so it was billed twice. Pure;
// index.js feeds it the business's parkedCars rows with the same VIN.

const {isActiveParkingRow} = require("./parking_occupancy");
const {dayNumber, dayKeyOf} = require("./parking_month_statement");

/** Shorter keys (a plate typed in the VIN box, "N/A") are not checked. */
const MIN_VIN_KEY = 6;

const PARKED_VIN_REFUSAL = "vin_already_parked";

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * The VIN as the rule compares it: capitals, no spaces.
 *
 * @param {*} value A VIN as typed or stored.
 * @return {string} The key ("" for none).
 */
function parkedVinKey(value) {
  return String(value ?? "").toUpperCase().replace(/\s+/g, "");
}

/**
 * The stay this car already has that the new one would overlap, or null.
 * A voided or cancelled stay never counts; a stay counts from its start day
 * up to (not including) its leave day, so a car that left on a day can come
 * back that same day. Two stays starting the same day always clash.
 *
 * @param {object} candidate The new (or edited) stay: `{vinNumber,
 *   startDate, endDate}`.
 * @param {object[]} rows The business's parkedCars rows (with `id`).
 * @param {object} options `{excludeId}`: the record being edited.
 * @return {?object} The clashing row, the earliest first.
 */
function parkedVinConflict(candidate, rows, options = {}) {
  const key = parkedVinKey(candidate?.vinNumber);
  if (key.length < MIN_VIN_KEY) return null;
  const start = dayNumber(candidate?.startDate);
  if (start === null) return null;
  const end = candidate?.endDate ? dayNumber(candidate.endDate) : null;
  const newEnd = end === null ? Infinity : end;
  const excludeId = text(options.excludeId, 200);
  const clashes = (Array.isArray(rows) ? rows : []).filter((row) => {
    if (!row || typeof row !== "object") return false;
    if (excludeId && text(row.id, 200) === excludeId) return false;
    if (!isActiveParkingRow(row)) return false;
    if (parkedVinKey(row.vinNumber) !== key) return false;
    const from = dayNumber(row.parkingDate);
    if (from === null) return false;
    const leave = row.parkingEndDate ? dayNumber(row.parkingEndDate) : null;
    const to = leave === null ? Infinity : leave;
    return from === start || (from < newEnd && start < to);
  });
  clashes.sort((a, b) => (dayNumber(a.parkingDate) ?? 0) -
    (dayNumber(b.parkingDate) ?? 0));
  return clashes[0] || null;
}

/**
 * The refusal's details: what the form shows ("already parked: PK-XZHX99,
 * Abdoulaye Sow, since Dec 4, 2026").
 *
 * @param {object} row The clashing parkedCars row.
 * @return {object} `{reason, existingEntryId, existingTrackingCode,
 *   existingParkingDate ("YYYY-MM-DD"), existingCustomerName}`.
 */
function parkedVinRefusalDetails(row) {
  const day = dayNumber(row?.parkingDate);
  return {
    reason: PARKED_VIN_REFUSAL,
    existingEntryId: text(row?.id, 200),
    existingTrackingCode: text(row?.trackingCode, 40),
    existingParkingDate: day === null ? "" : dayKeyOf(day),
    existingCustomerName: text(row?.customerName, 120) ||
      text(row?.ownerName, 120),
  };
}

/**
 * The refusal's English message (clients build their own from the details).
 *
 * @param {object} row The clashing parkedCars row.
 * @return {string} "This car is already parked (PK-XZHX99)."
 */
function parkedVinMessage(row) {
  const code = text(row?.trackingCode, 40);
  return `This car is already parked${code ? ` (${code})` : ""}. ` +
    "Open that record instead of parking it again.";
}

module.exports = {
  MIN_VIN_KEY,
  PARKED_VIN_REFUSAL,
  parkedVinConflict,
  parkedVinKey,
  parkedVinMessage,
  parkedVinRefusalDetails,
};
