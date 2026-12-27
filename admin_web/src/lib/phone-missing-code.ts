/**
 * A local number typed with a "+" in front (2026-12-27, R-8Q7RP): a Guinean
 * typed "+623567481" for 623 56 74 81, the box read "+62" as Indonesia, and
 * the request stored an unreachable number. Same rule as
 * my_flutter_app/functions/phone_missing_code.js and
 * my_flutter_app/lib/services/phone_missing_code.dart - change all three.
 *
 * Only these countries, and only shapes no real international number has
 * (a nine-digit "+6..." number with a second digit 0-6 is too short for every
 * +60..+66 country). Anything else is left exactly as typed.
 */
const SHAPES: Readonly<Record<string, { callingCode: string; national: RegExp }>> = {
  GN: { callingCode: "224", national: /^6[0-6]\d{7}$/ },
  SN: { callingCode: "221", national: /^7\d{8}$/ },
  ML: { callingCode: "223", national: /^[789]\d{7}$/ },
  CI: { callingCode: "225", national: /^0[157]\d{8}$/ },
};

/** "+623567481" for Guinea -> "+224623567481"; anything else unchanged. */
export function withMissingCode(value: string, countryCode: string): string {
  const shape = SHAPES[countryCode.trim().toUpperCase()];
  if (!shape) return value;
  const compact = value.trim().replace(/[\s().\-/\u00a0]/g, "");
  if (!/^\+\d+$/.test(compact)) return value;
  const digits = compact.slice(1);
  if (digits.startsWith(shape.callingCode)) return value;
  return shape.national.test(digits) ? `+${shape.callingCode}${digits}` : value;
}
