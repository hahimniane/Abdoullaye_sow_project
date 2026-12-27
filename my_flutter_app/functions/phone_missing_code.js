"use strict";

/**
 * A local number typed with a "+" in front (2026-12-27, R-8Q7RP): a Guinean
 * receiver typed "+623567481" for 623 56 74 81, the phone box read "+62" as
 * Indonesia, and the request stored an unreachable number. The same rule
 * lives in admin_web/src/lib/phone-missing-code.ts and
 * my_flutter_app/lib/services/phone_missing_code.dart - change all three.
 *
 * Only the destination countries listed here, and only number shapes that no
 * real international number has (each was checked against every calling code
 * it could be read as: a nine-digit "+6..." number with a second digit 0-6 is
 * too short for Malaysia, Australia, Indonesia, the Philippines, New Zealand,
 * Singapore and Thailand). Anything else is left exactly as typed.
 */

const SHAPES = Object.freeze({
  GN: {callingCode: "224", national: /^6[0-6]\d{7}$/},
  SN: {callingCode: "221", national: /^7\d{8}$/},
  ML: {callingCode: "223", national: /^[789]\d{7}$/},
  CI: {callingCode: "225", national: /^0[157]\d{8}$/},
});

// Destination ids and names as stored ("gn", "guinea", "c-te-d-ivoire").
// Exact matches only: "Guinea-Bissau" and "Equatorial Guinea" are not Guinea.
const ISO_BY_NAME = Object.freeze({
  "guinea": "GN", "guinée": "GN", "guinee": "GN",
  "senegal": "SN", "sénégal": "SN",
  "mali": "ML",
  "côte d'ivoire": "CI", "cote d'ivoire": "CI", "ivory coast": "CI",
  "c-te-d-ivoire": "CI", "cote-d-ivoire": "CI", "ivory-coast": "CI",
});

/**
 * @param {{id: *, name: *}|null|undefined} country A destination.
 * @return {string} Its ISO code when it is one of SHAPES, else "".
 */
function destinationIso(country) {
  const value = country && typeof country === "object" ? country : {};
  for (const raw of [value.id, value.name]) {
    const key = String(raw ?? "").trim().toLowerCase();
    if (!key) continue;
    const iso = /^[a-z]{2}$/.test(key) ? key.toUpperCase() : ISO_BY_NAME[key];
    if (iso && SHAPES[iso]) return iso;
  }
  return "";
}

/**
 * @param {*} value A phone as sent ("+623567481").
 * @param {string} iso The country the number is for (the destination).
 * @return {string} The number with the country's code put back
 *   ("+224623567481"), or the value unchanged.
 */
function withMissingCode(value, iso) {
  const typed = String(value ?? "");
  const shape = SHAPES[String(iso || "").toUpperCase()];
  if (!shape) return typed;
  const compact = typed.trim().replace(/[\s().\-/\u00a0]/g, "");
  if (!/^\+\d+$/.test(compact)) return typed;
  const digits = compact.slice(1);
  if (digits.startsWith(shape.callingCode)) return typed;
  return shape.national.test(digits) ? `+${shape.callingCode}${digits}` :
    typed;
}

module.exports = {destinationIso, withMissingCode};
