"use strict";

// A driver's witness (docs/FLEET.md section 19): the person who comes with a
// new driver and vouches for them. Pure: no Firestore, no clock.
//
// Mirrored in admin_web/src/lib/fleet-witness.ts and
// my_flutter_app/lib/services/fleet_witness.dart; the three read the shared
// cases in test/fixtures/fleet-witness-cases.json.

const WITNESS_RELATIONS = Object.freeze(
    ["family", "friend", "coworker", "other"]);
const WITNESS_ID_TYPES = Object.freeze(
    ["driver_license", "state_id", "passport", "tlc_license", "other"]);

const text = (value, max) => String(value ?? "").trim().slice(0, max);

/**
 * A phone as the Fleet stores it (E.164, US by default).
 *
 * @param {*} raw What was typed.
 * @return {string} "+1..." or "".
 */
function witnessPhone(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

/**
 * The witness as typed, trimmed and cut to size. Unknown pick-list values
 * become "".
 *
 * @param {*} raw The asked witness.
 * @return {object} {name, phone, relation, address, idType, idNumber}.
 */
function normalizeWitness(raw) {
  const w = raw && typeof raw === "object" ? raw : {};
  const relation = text(w.relation, 20);
  const idType = text(w.idType, 20);
  return {
    name: text(w.name, 120),
    phone: witnessPhone(w.phone),
    relation: WITNESS_RELATIONS.includes(relation) ? relation : "",
    address: {
      line1: text(w.address?.line1, 160),
      city: text(w.address?.city, 80),
      state: text(w.address?.state, 40),
      zip: text(w.address?.zip, 12),
    },
    idType: WITNESS_ID_TYPES.includes(idType) ? idType : "",
    idNumber: text(w.idNumber, 40),
  };
}

/**
 * @param {object} w A normalized witness.
 * @return {boolean} True when nothing at all was filled in.
 */
function witnessIsBlank(w) {
  return !w.name && !w.phone && !w.relation && !w.idType && !w.idNumber &&
    !w.address.line1 && !w.address.city && !w.address.state && !w.address.zip;
}

/**
 * @param {object} w A normalized witness.
 * @return {string[]} The required parts still missing, in form order:
 *   name, phone, relation, address, idType, idNumber. The ZIP is optional.
 */
function witnessMissing(w) {
  const missing = [];
  if (!w.name) missing.push("name");
  if (w.phone.replace(/\D/g, "").length < 8) missing.push("phone");
  if (!w.relation) missing.push("relation");
  if (!w.address.line1 || !w.address.city || !w.address.state) {
    missing.push("address");
  }
  if (!w.idType) missing.push("idType");
  if (!w.idNumber) missing.push("idNumber");
  return missing;
}

/**
 * What `driver_save` does with the witness it was sent.
 *
 * - `raw` undefined: an app version from before witnesses. Nothing changes
 *   (a new driver is saved without one and shows "No witness on file").
 * - Adding a driver: the witness must be complete.
 * - Editing: a complete witness is saved; a blank one is accepted only when
 *   the driver has none yet (drivers from before the rule); a witness on
 *   file is never emptied.
 * - The witness is never the driver (same phone number).
 *
 * @param {*} raw `driver.witness` as sent, or undefined.
 * @param {object} ctx {adding, driverPhone (E.164), hasWitness}.
 * @return {object} {action: "keep"} | {action: "save", witness} |
 *   {action: "refuse", reason, missing?}.
 */
function witnessDecision(raw, ctx) {
  if (raw === undefined || raw === null) return {action: "keep"};
  const witness = normalizeWitness(raw);
  if (witnessIsBlank(witness)) {
    if (!ctx.adding && !ctx.hasWitness) return {action: "keep"};
    return {action: "refuse", reason: "fleet_witness_required",
      missing: witnessMissing(witness)};
  }
  const missing = witnessMissing(witness);
  if (missing.length) {
    return {action: "refuse", reason: "fleet_witness_required", missing};
  }
  if (ctx.driverPhone && witness.phone === ctx.driverPhone) {
    return {action: "refuse", reason: "fleet_witness_same"};
  }
  return {action: "save", witness};
}

module.exports = {
  WITNESS_RELATIONS,
  WITNESS_ID_TYPES,
  normalizeWitness,
  witnessIsBlank,
  witnessMissing,
  witnessDecision,
  witnessPhone,
};
