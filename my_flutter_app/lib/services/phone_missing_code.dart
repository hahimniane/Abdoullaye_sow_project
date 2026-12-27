/// A local number typed with a "+" in front (2026-12-27, R-8Q7RP): a Guinean
/// typed "+623567481" for 623 56 74 81, the box read "+62" as Indonesia, and
/// the request stored an unreachable number. Same rule as
/// functions/phone_missing_code.js and
/// admin_web/src/lib/phone-missing-code.ts - change all three.
///
/// Only these countries, and only shapes no real international number has
/// (a nine-digit "+6..." number with a second digit 0-6 is too short for
/// every +60..+66 country). Anything else is left exactly as typed.
library;

const _shapes = <String, ({String callingCode, String national})>{
  'GN': (callingCode: '224', national: r'^6[0-6]\d{7}$'),
  'SN': (callingCode: '221', national: r'^7\d{8}$'),
  'ML': (callingCode: '223', national: r'^[789]\d{7}$'),
  'CI': (callingCode: '225', national: r'^0[157]\d{8}$'),
};

/// "+623567481" for Guinea -> "+224623567481"; anything else unchanged.
String withMissingCode(String value, String countryCode) {
  final shape = _shapes[countryCode.trim().toUpperCase()];
  if (shape == null) return value;
  final compact = value.trim().replaceAll(RegExp(r'[\s().\-/\u00a0]'), '');
  if (!RegExp(r'^\+\d+$').hasMatch(compact)) return value;
  final digits = compact.substring(1);
  if (digits.startsWith(shape.callingCode)) return value;
  return RegExp(shape.national).hasMatch(digits)
      ? '+${shape.callingCode}$digits'
      : value;
}
