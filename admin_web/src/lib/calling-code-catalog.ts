// AUTO-PORTED from my_flutter_app/lib/data/calling_code_catalog.dart.
// Generated from Google's libphonenumber metadata. Keep this complete registry
// in sync with mobile; phone fields must never use a private partial list.
import { COUNTRY_CATALOG } from "./country-catalog.ts";

const CALLING_CODE_DATA = `
AD:376 AE:971 AF:93 AG:1 AI:1 AL:355 AM:374 AO:244 AR:54 AS:1 AT:43 AU:61 AW:297 AX:358 AZ:994
BA:387 BB:1 BD:880 BE:32 BF:226 BG:359 BH:973 BI:257 BJ:229 BL:590 BM:1 BN:673 BO:591 BQ:599 BR:55 BS:1 BT:975 BW:267 BY:375 BZ:501
CA:1 CC:61 CD:243 CF:236 CG:242 CH:41 CI:225 CK:682 CL:56 CM:237 CN:86 CO:57 CR:506 CU:53 CV:238 CW:599 CX:61 CY:357 CZ:420
DE:49 DJ:253 DK:45 DM:1 DO:1 DZ:213 EC:593 EE:372 EG:20 EH:212 ER:291 ES:34 ET:251
FI:358 FJ:679 FK:500 FM:691 FO:298 FR:33 GA:241 GB:44 GD:1 GE:995 GF:594 GG:44 GH:233 GI:350 GL:299 GM:220 GN:224 GP:590 GQ:240 GR:30 GT:502 GU:1 GW:245 GY:592
HK:852 HN:504 HR:385 HT:509 HU:36 ID:62 IE:353 IL:972 IM:44 IN:91 IO:246 IQ:964 IR:98 IS:354 IT:39
JE:44 JM:1 JO:962 JP:81 KE:254 KG:996 KH:855 KI:686 KM:269 KN:1 KP:850 KR:82 KW:965 KY:1 KZ:7
LA:856 LB:961 LC:1 LI:423 LK:94 LR:231 LS:266 LT:370 LU:352 LV:371 LY:218
MA:212 MC:377 MD:373 ME:382 MF:590 MG:261 MH:692 MK:389 ML:223 MM:95 MN:976 MO:853 MP:1 MQ:596 MR:222 MS:1 MT:356 MU:230 MV:960 MW:265 MX:52 MY:60 MZ:258
NA:264 NC:687 NE:227 NF:672 NG:234 NI:505 NL:31 NO:47 NP:977 NR:674 NU:683 NZ:64
OM:968 PA:507 PE:51 PF:689 PG:675 PH:63 PK:92 PL:48 PM:508 PR:1 PS:970 PT:351 PW:680 PY:595 QA:974
RE:262 RO:40 RS:381 RU:7 RW:250 SA:966 SB:677 SC:248 SD:249 SE:46 SG:65 SH:290 SI:386 SJ:47 SK:421 SL:232 SM:378 SN:221 SO:252 SR:597 SS:211 ST:239 SV:503 SX:1 SY:963 SZ:268
TC:1 TD:235 TG:228 TH:66 TJ:992 TK:690 TL:670 TM:993 TN:216 TO:676 TR:90 TT:1 TV:688 TW:886 TZ:255
UA:380 UG:256 US:1 UY:598 UZ:998 VA:39 VC:1 VE:58 VG:1 VI:1 VN:84 VU:678 WF:681 WS:685 YE:967 YT:262 ZA:27 ZM:260 ZW:263
`.trim();

export const CALLING_CODE_BY_COUNTRY = Object.freeze(
  Object.fromEntries(
    CALLING_CODE_DATA.split(/\s+/).map((entry) => entry.split(":")),
  ) as Record<string, string>,
);

export type CallingCodeOption = {
  code: string;
  countryId: string;
  countryName: string;
  callingCode: string;
  dialCode: string;
  flag: string;
};

const PINNED_COUNTRIES = ["US", "GN", "SN", "ML", "CI", "GM", "SL", "LR"];

export const CALLING_CODE_OPTIONS: readonly CallingCodeOption[] =
  COUNTRY_CATALOG.flatMap((country) => {
    const callingCode = CALLING_CODE_BY_COUNTRY[country.code];
    if (!callingCode) return [];
    return [{
      code: country.code,
      countryId: country.id,
      countryName: country.name,
      callingCode,
      dialCode: `+${callingCode}`,
      flag: countryFlag(country.code),
    }];
  }).sort((left, right) => {
    const leftPin = PINNED_COUNTRIES.indexOf(left.code);
    const rightPin = PINNED_COUNTRIES.indexOf(right.code);
    if (leftPin >= 0 || rightPin >= 0) {
      if (leftPin < 0) return 1;
      if (rightPin < 0) return -1;
      return leftPin - rightPin;
    }
    return left.countryName.localeCompare(right.countryName);
  });

export function callingCodeOptionForCountry(code: string) {
  const normalized = code.trim().toUpperCase();
  return CALLING_CODE_OPTIONS.find((option) => option.code === normalized);
}

export function callingCodeOptionForPhone(
  value: string,
  fallbackCountry = "US",
) {
  const fallback =
    callingCodeOptionForCountry(fallbackCountry) ??
    callingCodeOptionForCountry("US") ??
    CALLING_CODE_OPTIONS[0];
  const normalized = value.trim().replace(/[\s().-]/g, "");
  if (!normalized.startsWith("+")) return fallback;
  const digits = normalized.slice(1).replace(/\D/g, "");
  if (!digits) return fallback;
  if (fallback && digits.startsWith(fallback.callingCode)) return fallback;
  return [...CALLING_CODE_OPTIONS]
    .filter((option) => digits.startsWith(option.callingCode))
    .sort((left, right) =>
      right.callingCode.length - left.callingCode.length ||
      pinnedIndex(left.code) - pinnedIndex(right.code) ||
      left.countryName.localeCompare(right.countryName),
    )[0] ?? fallback;
}

export function composeInternationalPhone(
  callingCode: string,
  nationalNumber: string,
) {
  // Idempotent: a value that already carries its own "+" is international.
  // Prefixing it again is how "+224" got stacked onto a number repeatedly.
  if (nationalNumber.trim().startsWith("+")) {
    const digits = nationalNumber.replace(/\D/g, "");
    return digits ? `+${digits}` : "";
  }
  const code = callingCode.replace(/\D/g, "");
  let national = nationalNumber.replace(/\D/g, "");
  // People type the trunk "0" of their own country ("076 123 456", "0621 ..."): it is not part of the
  // international number, so one leading 0 is dropped. Not for +1 (no trunk 0 there; US numbers are
  // untouched) nor +39 (Italian numbers keep their 0).
  if (!KEEPS_LEADING_ZERO.includes(code) && national.startsWith("0")) national = national.slice(1);
  return code && national ? `+${code}${national}` : "";
}

/** Calling codes whose national numbers are left exactly as typed. */
const KEEPS_LEADING_ZERO: readonly string[] = ["1", "39"];

/**
 * The country a phone field shows. The stored number wins when it names one
 * (a saved recipient, an existing record); otherwise the country the person
 * picked; only when they have picked nothing, the form's default (e.g. the
 * destination). An empty number never discards the person's pick.
 */
export function phoneFieldCountry(
  value: string,
  chosenCountry: string | null | undefined,
  fallbackCountry: string,
) {
  const chosen = chosenCountry ? callingCodeOptionForCountry(chosenCountry) : undefined;
  const fallback =
    callingCodeOptionForCountry(fallbackCountry) ??
    callingCodeOptionForCountry("US") ??
    CALLING_CODE_OPTIONS[0];
  const preferred = chosen ?? fallback;
  const normalized = value.trim().replace(/[\s().-]/g, "");
  if (!normalized.startsWith("+")) return preferred.code;
  const digits = normalized.slice(1).replace(/\D/g, "");
  if (!digits || digits.startsWith(preferred.callingCode)) return preferred.code;
  const named = callingCodeOptionForPhone(normalized, preferred.code);
  return named && digits.startsWith(named.callingCode) ? named.code : preferred.code;
}

/**
 * What the number input shows for a stored value under the country showing.
 * Round-trips: feeding it back through phoneFromTyped stores the same value,
 * so re-rendering or retyping can never add the calling code twice. A stored
 * "+" number that does not match the country is shown whole, "+" included,
 * rather than as national digits that would get another code in front.
 */
export function phoneFieldNationalNumber(
  value: string,
  selected: { callingCode: string },
) {
  const normalized = value.trim().replace(/[\s().-]/g, "");
  const digits = normalized.replace(/\D/g, "");
  if (!normalized.startsWith("+")) return digits;
  // A "+" typed on its own stays on screen: the next keys say the country.
  if (!digits) return normalized === "+" ? "+" : "";
  return digits.startsWith(selected.callingCode)
    ? digits.slice(selected.callingCode.length)
    : `+${digits}`;
}

/**
 * What the field stores for what was typed or pasted. A number typed with
 * its own "+" is already international: it names its country, and putting
 * the selected calling code in front of it again would store an unreachable
 * number (+224 620... becoming +224224620...).
 */
export function phoneFromTyped(
  typed: string,
  selected: { code: string; callingCode: string },
  fallbackCountryCode: string,
  selectCountry?: (code: string) => void,
) {
  const normalized = typed.trim().replace(/[\s().-]/g, "");
  if (!normalized.startsWith("+")) {
    return composeInternationalPhone(selected.callingCode, typed);
  }
  const digits = normalized.slice(1).replace(/\D/g, "");
  // The first key of an international number: keep the "+" (dropping it made "+1 917..." typed key by key into
  // +224 1917... under the Guinea flag).
  if (!digits) return "+";
  const named = callingCodeOptionForPhone(normalized, fallbackCountryCode);
  if (!named || !digits.startsWith(named.callingCode)) {
    return digits ? `+${digits}` : "";
  }
  if (named.code !== selected.code) selectCountry?.(named.code);
  return composeInternationalPhone(
    named.callingCode,
    digits.slice(named.callingCode.length),
  );
}

function pinnedIndex(code: string) {
  const index = PINNED_COUNTRIES.indexOf(code);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

/** The flag emoji for an ISO code ("GN" -> the Guinea flag); "" for anything that is not two letters. */
export function countryFlag(code: string) {
  if (!/^[A-Za-z]{2}$/.test(code)) return "";
  return String.fromCodePoint(
    ...code.toUpperCase().split("").map((letter) => 127397 + letter.charCodeAt(0)),
  );
}
