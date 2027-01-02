"use strict";

/**
 * Calls through Laawol (docs/LAAWOL_CALLS.md).
 *
 * A signed-in customer taps "Call free": the call runs over their internet
 * (Twilio Voice SDK) and Twilio connects it to the company's normal phone.
 * The company hears a whisper ("Hi Nensona ... in Guinea"), then the two
 * people talk. Afterwards the company's staff get a push and a row in Calls.
 *
 * Dark until the owner funds Twilio: platformConfig/calls.enabled must be
 * true, and the four new Twilio secrets must exist.
 *
 * The first half of this file is pure (no Firestore, no network) and
 * unit-tested in test/laawol-calls.test.js. The second half,
 * createLaawolCallsHandlers(deps), touches Firestore and Storage; index.js
 * hands it its helpers and keeps one-line exports. Emulator tests:
 * test/laawol-calls-callables.test.js.
 *
 * Server-only collections (firestore.rules deny every client):
 *   laawolCalls/{callId}             one call
 *   laawolCallUsage/{uid}_{day}      seconds talked per US Eastern day
 *   laawolCallUsage/b_{businessId}_{day}  a business's calls to customers
 *
 * A business's staff may also call a request's customer through Laawol
 * (docs/CALL_CUSTOMER.md, startCustomerCall): `direction: "to_customer"`
 * calls ring the customer's phone, whose number stays on the server.
 *   businessContactTaps/{id}         taps on a company's number / WhatsApp
 *
 * On a request Laawol handles ("Laawol gets my best price",
 * docs/LAAWOL_HANDLES.md §16) the customer's "Call Laawol" is the same free
 * call: startLaawolCall({target: "laawol", askToken}) rings
 * platformConfig/laawolHandles.callPhoneE164; `direction: "to_laawol"`,
 * the customer's own minutes, the generic whisper, no fallback, no push.
 */

const crypto = require("node:crypto");
const {todayKey} = require("./arrive_by");
const {businessPhoneE164, phoneForCountry, requestCountryOf,
  signedInAccount} = require("./business_phone");
const {isAnonymousCaller} = require("./guest_contact");
const {strictE164} = require("./phone_e164");
const {ALL_COUNTRIES} = require("./country_catalog");
// The same check the SMS status callback uses (Twilio's documented
// algorithm, tested with Twilio's own example in test/sms-fallback.test.js).
const {twilioSignatureValid} = require("./sms_fallback");

const CALLS = "laawolCalls";
const USAGE = "laawolCallUsage";
const TAPS = "businessContactTaps";
const SWITCH_DOC = "calls";

const DEFAULTS = Object.freeze({dailyMinutesPerCustomer: 30,
  maxCallMinutes: 15, dailyMinutesPerBusiness: 120});
// A business calling a customer (docs/CALL_CUSTOMER.md): the customer's
// phone rings 30 s; no whisper, no fallback leg.
const DIRECTION_TO_CUSTOMER = "to_customer";
const CUSTOMER_RING_SECONDS = 30;
// A customer calling Laawol about a request Laawol handles
// (docs/LAAWOL_HANDLES.md §16): Laawol's phone rings 30 s (no fallback leg
// after it), the customer's own daily minutes.
const DIRECTION_TO_LAAWOL = "to_laawol";
const LAAWOL_TARGET = "laawol";
const LAAWOL_NAME = "Laawol";
const LAAWOL_RING_SECONDS = 30;
const HANDLES_DOC = "laawolHandles";
const PACKAGE_REQUESTS = "packageRequests";
const PACKAGE_ASKS = "packageAsks";
const REQUEST_CONTACTS = require("./request_contact").COLLECTION;
const callLog = require("./call_log");
const TOKEN_TTL_SECONDS = 600;
// A call that never reached Twilio within the token's life is not placed.
const START_WINDOW_MS = TOKEN_TTL_SECONDS * 1000;
// The company rings 18 s, before most cell voicemails pick up; when it does
// not answer and platformConfig/calls.fallbackPhone is set, Laawol's own
// phone rings 25 s (docs/LAAWOL_CALLS.md "No answer -> Laawol").
const BUSINESS_RING_SECONDS = 18;
const FALLBACK_RING_SECONDS = 25;
// laawolCallStatus?callId=&stage=fallback: the Dial action of that second
// leg. Never rings anyone again.
const STAGE_FALLBACK = "fallback";
const PAGE_SIZE = 50;
const VOICE_MAX_BYTES = 5 * 1024 * 1024;
const REGION = "us-central1";

const SOURCES = Object.freeze(["compare", "offer", "chosen", "company"]);
const TAP_KINDS = Object.freeze(["number", "whatsapp", "tel"]);
const STATUS = Object.freeze({
  STARTING: "starting",
  RINGING: "ringing",
  ANSWERED: "answered",
  MISSED: "missed",
});
const FUNCTION_NAMES = Object.freeze({
  TWIML: "laawolCallTwiml",
  WHISPER: "laawolCallWhisper",
  STATUS: "laawolCallStatus",
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/**
 * @param {*} value Anything.
 * @param {number} max Longest kept.
 * @return {string} Trimmed text, at most `max` characters.
 */
function text(value, max = 200) {
  return String(value ?? "").trim().slice(0, max);
}

/**
 * @param {Buffer|string} input Bytes or text.
 * @return {string} base64url without padding.
 */
function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

/**
 * A Twilio Voice access token: an HS256 JWT signed with the API key secret.
 *
 * @param {object} args {accountSid, apiKeySid, apiKeySecret, appSid,
 *   identity, ttlSeconds, nowSeconds (for tests; default now)}.
 * @return {string} The JWT.
 */
function buildVoiceAccessToken({accountSid, apiKeySid, apiKeySecret, appSid,
  identity, ttlSeconds = TOKEN_TTL_SECONDS, nowSeconds}) {
  const now = Number.isFinite(nowSeconds) ? Math.floor(nowSeconds) :
    Math.floor(Date.now() / 1000);
  const header = {typ: "JWT", alg: "HS256", cty: "twilio-fpa;v=1"};
  const payload = {
    jti: `${apiKeySid}-${now}`,
    iss: apiKeySid,
    sub: accountSid,
    iat: now,
    exp: now + Math.max(1, Math.floor(Number(ttlSeconds) || 0)),
    grants: {identity, voice: {outgoing: {application_sid: appSid}}},
  };
  const unsigned = `${base64url(JSON.stringify(header))}.` +
    base64url(JSON.stringify(payload));
  const signature = crypto.createHmac("sha256", String(apiKeySecret))
      .update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

/**
 * @param {string} uid The customer's uid.
 * @return {string} Their Twilio client identity.
 */
function callIdentity(uid) {
  return `c_${uid}`;
}

/**
 * @param {*} from Twilio's `From` ("client:c_<uid>").
 * @return {string} The identity ("c_<uid>"), or "".
 */
function identityFromTwilio(from) {
  const value = text(from, 300);
  return value.startsWith("client:") ? value.slice("client:".length) : "";
}

/**
 * @param {*} value Anything.
 * @return {string} Safe inside an XML attribute or element.
 */
function xmlEscape(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

const XML_HEAD = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>";

/**
 * @param {string} inner The verbs.
 * @return {string} A TwiML document.
 */
function twimlResponse(inner) {
  return `${XML_HEAD}<Response>${inner}</Response>`;
}

/**
 * The TwiML that rings the company: Laawol's number shows, the company hears
 * the whisper on pick-up, the call ends at the time limit. The fallback leg
 * (Laawol's own phone) is the same Dial with a longer ring.
 *
 * @param {object} args {callerId, businessE164, timeLimitSeconds, actionUrl,
 *   whisperUrl, timeoutSeconds (ring time; default the company's 18 s)}.
 * @return {string} TwiML.
 */
function buildDialTwiml({callerId, businessE164, timeLimitSeconds, actionUrl,
  whisperUrl, timeoutSeconds = BUSINESS_RING_SECONDS}) {
  const limit = Math.max(1, Math.floor(Number(timeLimitSeconds) || 0));
  const ring = Math.max(5, Math.floor(Number(timeoutSeconds) ||
    BUSINESS_RING_SECONDS));
  return twimlResponse(
      `<Dial callerId="${xmlEscape(callerId)}" timeLimit="${limit}" ` +
      `timeout="${ring}" answerOnBridge="true" ` +
      `action="${xmlEscape(actionUrl)}" method="POST">` +
      `<Number url="${xmlEscape(whisperUrl)}" method="POST">` +
      `${xmlEscape(businessE164)}</Number></Dial>`);
}

// A professional ElevenLabs voice ("Sarah", owner's pick 12/30): one natural
// sentence per company and country, served from the public site
// (public_site/call-voice/sarah/): "Hi Nensona, you have a call from a
// Laawol customer in Guinea." A company without its own clip hears "Hi,";
// a country without its own clip is left out of the sentence.
const WHISPER_CLIP_BASE = "https://laawoldigital.com/call-voice/sarah/";
const WHISPER_COUNTRY_CLIPS = {
  "guinea": "guinea", "guinee": "guinea", "senegal": "senegal",
  "sierra leone": "sierra-leone", "cote d'ivoire": "ivory-coast",
  "ivory coast": "ivory-coast", "mali": "mali", "gambia": "gambia",
  "the gambia": "gambia", "gambie": "gambia", "liberia": "liberia",
  "ghana": "ghana", "nigeria": "nigeria", "cameroon": "cameroon",
  "cameroun": "cameroon", "burkina faso": "burkina-faso",
  "united states": "united-states", "united states of america":
    "united-states", "usa": "united-states", "etats-unis": "united-states",
  "canada": "canada", "france": "france",
};
// The companies with their own greeting: a word found in the company's
// name or id picks the clip.
const WHISPER_BUSINESS_CLIPS = [
  ["nensona", "nensona"], ["keren", "keren"], ["keetah", "keetah"],
  ["landa", "landa"], ["l&a", "landa"], ["l & a", "landa"],
  ["sangouya", "sangouya"],
];

/**
 * @param {string} value Any name.
 * @return {string} Lower case, no accents, straight apostrophes.
 */
function clipKey(value) {
  return text(value, 120).normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[\u2019`]/g, "'")
      .toLowerCase().trim();
}

/**
 * @param {string} countryName The customer's country, or "".
 * @return {string} The country's clip key, or "".
 */
function whisperCountryKey(countryName) {
  return WHISPER_COUNTRY_CLIPS[clipKey(countryName)] || "";
}

/**
 * @param {string} businessName The company's name, or "".
 * @param {string} businessId The company's id, or "".
 * @return {string} The company's clip key ("generic" when it has none).
 */
function whisperBusinessKey(businessName, businessId = "") {
  const keys = [clipKey(businessName), clipKey(businessId)];
  const hit = WHISPER_BUSINESS_CLIPS.find(([word]) =>
    keys.some((key) => key.includes(word)));
  return hit ? hit[1] : "generic";
}

/**
 * @param {object} call {businessName, businessId, customerCountry}.
 * @return {string} The one clip the company hears.
 */
function whisperClipUrl({businessName = "", businessId = "",
  customerCountry = ""} = {}) {
  const country = whisperCountryKey(customerCountry);
  return `${WHISPER_CLIP_BASE}${whisperBusinessKey(businessName, businessId)}` +
    `${country ? `-${country}` : ""}.mp3`;
}

/**
 * What the company hears when it picks up: "Hi Nensona, you have a call
 * from a Laawol customer in Guinea."
 *
 * @param {object} call {businessName, businessId, customerCountry}.
 * @return {string} TwiML.
 */
function buildWhisperTwiml(call = {}) {
  return twimlResponse(`<Play>${xmlEscape(whisperClipUrl(call))}</Play>`);
}

/** @return {string} TwiML that refuses the call. */
function rejectTwiml() {
  return twimlResponse("<Reject/>");
}

/** @return {string} TwiML that ends the call. */
function hangupTwiml() {
  return twimlResponse("<Hangup/>");
}

/**
 * @param {*} dialCallStatus Twilio's DialCallStatus.
 * @param {*} durationSeconds Twilio's DialCallDuration.
 * @return {string} "answered" | "missed".
 */
function callOutcome(dialCallStatus, durationSeconds) {
  const status = text(dialCallStatus, 40).toLowerCase();
  const seconds = Number(durationSeconds) || 0;
  if ((status === "completed" || status === "answered") && seconds > 0) {
    return STATUS.ANSWERED;
  }
  return STATUS.MISSED;
}

/**
 * @param {*} value platformConfig/calls.fallbackPhone.
 * @return {string} A US +1 E.164 number, or "" (anything else is ignored).
 */
function usFallbackPhone(value) {
  const compact = String(value ?? "").replace(/[\s().-]/g, "");
  return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(compact) ? compact : "";
}

/**
 * @param {string} e164 A number.
 * @return {string} "…1234": the last four digits only (what the call record
 *   keeps of the fallback phone).
 */
function maskedLast4(e164) {
  const digits = String(e164 ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `\u2026${digits.slice(-4)}` : "";
}

// The company's Dial ended in one of these with no talk: try Laawol's phone.
// "canceled" is the customer hanging up, so it never rings anyone.
const FALLBACK_DIAL_STATUSES = Object.freeze(["busy", "no-answer", "failed",
  "completed"]);
// The customer's own leg (Twilio's CallStatus on the Dial action) is gone.
const CALLER_GONE = Object.freeze(["completed", "canceled", "busy", "failed",
  "no-answer"]);

/**
 * Whether the company's missed leg goes on to Laawol's phone, and where.
 *
 * @param {object} args {fallbackPhone (the switch's), businessE164 (what the
 *   company leg rang), dialCallStatus, dialSeconds (DialCallDuration),
 *   callStatus (the customer's leg), stage ("" | "fallback"), tried (the call
 *   already carries a fallback)}.
 * @return {string} The +1 number to ring, or "" (today's hang-up).
 */
function fallbackRingTo({fallbackPhone, businessE164, dialCallStatus,
  dialSeconds, callStatus, stage = "", tried = false} = {}) {
  const to = usFallbackPhone(fallbackPhone);
  if (!to || stage === STAGE_FALLBACK || tried) return "";
  const business = String(businessE164 ?? "").replace(/[\s().-]/g, "");
  if (business === to) return "";
  const status = text(dialCallStatus, 40).toLowerCase();
  if (!FALLBACK_DIAL_STATUSES.includes(status) ||
      callOutcome(status, dialSeconds) !== STATUS.MISSED) {
    return "";
  }
  if (CALLER_GONE.includes(text(callStatus, 40).toLowerCase())) return "";
  return to;
}

/**
 * What the customer's screen reads (getLaawolCall): the company's outcome,
 * except that a call Laawol's phone answered ended normally ("answered",
 * its seconds), and one still ringing Laawol's phone is "ringing" (the
 * screen keeps checking). The company keeps its missed call.
 *
 * @param {object} call The stored call.
 * @return {{status: string, seconds: number}}
 */
function customerViewOf(call = {}) {
  const status = String(call.status || "");
  const seconds = Number(call.seconds) || 0;
  const fallback = call.fallback && typeof call.fallback === "object" ?
    call.fallback : null;
  if (status !== STATUS.MISSED || !fallback) return {status, seconds};
  if (fallback.outcome === STATUS.ANSWERED) {
    return {status: STATUS.ANSWERED,
      seconds: Number(fallback.seconds) || 0};
  }
  if (fallback.outcome === STATUS.RINGING) {
    return {status: STATUS.RINGING, seconds: 0};
  }
  return {status, seconds};
}

/**
 * @param {*} usedSeconds Seconds talked today.
 * @param {*} dailyMinutes The daily allowance.
 * @return {number} Seconds left today (never below 0).
 */
function secondsLeftToday(usedSeconds, dailyMinutes) {
  const allowed = Math.max(0, Number(dailyMinutes) || 0) * 60;
  return Math.max(0, Math.floor(allowed - Math.max(0,
      Number(usedSeconds) || 0)));
}

/**
 * Free minutes left today. "Today" is the US Eastern day: usageDocId keys
 * the usage on it, so the allowance starts again at midnight in New York.
 *
 * @param {*} usedSeconds Seconds talked today.
 * @param {*} dailyMinutes The daily allowance.
 * @return {number} Whole minutes left.
 */
function minutesLeftToday(usedSeconds, dailyMinutes) {
  return Math.floor(secondsLeftToday(usedSeconds, dailyMinutes) / 60);
}

/**
 * @param {string} uid The customer.
 * @param {number} nowMs Now.
 * @return {string} laawolCallUsage id: `${uid}_${YYYY-MM-DD in New York}`.
 */
function usageDocId(uid, nowMs) {
  return `${uid}_${todayKey(nowMs)}`;
}

/**
 * The switch, with defaults. Missing or `enabled !== true` is off.
 *
 * @param {*} data platformConfig/calls.
 * @return {{enabled: boolean, testUids: string[], testRingTo: string,
 *   fallbackPhone: string, dailyMinutesPerCustomer: number,
 *   maxCallMinutes: number}}
 */
function callsSwitchOf(data) {
  const row = data && typeof data === "object" ? data : {};
  const positive = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  // Test mode (owner 12/30): before calls are on for everyone, these
  // accounts alone see Call free, and their calls ring testRingTo instead
  // of the company (no push to the company, not in its Calls list).
  const testUids = (Array.isArray(row.testUids) ? row.testUids : [])
      .map((uid) => String(uid || "").trim()).filter(Boolean).slice(0, 20);
  const testRingTo = /^\+[1-9]\d{7,14}$/.test(String(row.testRingTo || "")) ?
    String(row.testRingTo) : "";
  return {
    enabled: row.enabled === true,
    testUids,
    testRingTo,
    // No answer -> Laawol (owner 12/30): a US number that rings when the
    // company does not answer. Missing or not +1 = no fallback.
    fallbackPhone: usFallbackPhone(row.fallbackPhone),
    dailyMinutesPerCustomer: positive(row.dailyMinutesPerCustomer,
        DEFAULTS.dailyMinutesPerCustomer),
    maxCallMinutes: positive(row.maxCallMinutes, DEFAULTS.maxCallMinutes),
  };
}

/**
 * @param {number} maxCallMinutes The longest call.
 * @param {number} secondsLeft Seconds left today.
 * @return {number} The time limit of the next call, in seconds.
 */
function maxSecondsFor(maxCallMinutes, secondsLeft) {
  return Math.max(0, Math.floor(Math.min(Number(maxCallMinutes) * 60,
      Number(secondsLeft))));
}

/**
 * @param {string} project The Firebase project id.
 * @param {string} name A function's name.
 * @return {string} Its public https address (as the SMS status callback
 *   and the parkingDocument photo links are built).
 */
function functionUrl(project, name) {
  return `https://${REGION}-${project}.cloudfunctions.net/${name}`;
}

/**
 * Every address Twilio may have signed for this request: the canonical
 * cloudfunctions.net one (what Laawol gives Twilio) and the one the request
 * itself arrived on (a run.app address, a forwarded host).
 *
 * @param {object} req The request (headers, originalUrl / url).
 * @param {string} project The project id.
 * @param {string} name The function's name.
 * @return {string[]} Candidate URLs, no duplicates.
 */
function signedUrlCandidates(req, project, name) {
  const header = (key) => {
    const value = typeof req?.get === "function" ? req.get(key) :
      req?.headers?.[key];
    return text(Array.isArray(value) ? value[0] : value, 300)
        .split(",")[0].trim();
  };
  const path = String(req?.originalUrl || req?.url || "/");
  const queryAt = path.indexOf("?");
  const query = queryAt >= 0 ? path.slice(queryAt) : "";
  const out = [];
  if (project) out.push(`${functionUrl(project, name)}${query}`);
  const host = header("x-forwarded-host") || header("host");
  if (host) {
    const pathOnly = queryAt >= 0 ? path.slice(0, queryAt) : path;
    out.push(`https://${host}${pathOnly}${query}`);
    // Behind cloudfunctions.net the function sees "/" as its path.
    if (pathOnly === "/" || pathOnly === "") {
      out.push(`https://${host}/${name}${query}`);
    }
  }
  return [...new Set(out)];
}

/**
 * @param {object} args {authToken, urls, params, signature}.
 * @return {boolean} Whether any candidate URL carries Twilio's signature.
 */
function twilioRequestSigned({authToken, urls, params, signature}) {
  return (urls || []).some((url) => twilioSignatureValid({authToken, url,
    params, signature}));
}

/**
 * @param {*} code ISO alpha-2 (homeCountryId).
 * @return {string} The English country name, or "".
 */
function countryNameOfCode(code) {
  const iso = text(code, 4).toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso)) return "";
  const found = ALL_COUNTRIES.find((country) => country.code === iso);
  return found ? found.name : "";
}

/**
 * The customer's country as the company hears it: the ask's from-country,
 * then the profile's home country, then "".
 *
 * @param {?object} ask The ask (or null).
 * @param {?object} profile users/{uid}.
 * @return {string}
 */
function customerCountryOf(ask, profile) {
  const fromAsk = text(ask?.originCountryName || ask?.origin?.name, 80);
  if (fromAsk) return fromAsk;
  return countryNameOfCode(profile?.homeCountryId) ||
    text(profile?.country, 80);
}

/**
 * The country whose company number a call rings (docs/LAAWOL_CALLS.md "One
 * number per country"): the caller's own ask's country, else the
 * `countryId` the screen sends (a call before any request), else none (the
 * company's main phone).
 *
 * @param {?object} ask The caller's own ask (or null).
 * @param {?object} data The callable data.
 * @return {?object} {id, name}, or null.
 */
function callCountryOf(ask, data) {
  if (ask) {
    const country = requestCountryOf(ask);
    if (country.id || country.name) return country;
  }
  const id = text(data?.countryId, 80);
  return id ? {id, name: ""} : null;
}

/**
 * The +E.164 number a call to a company rings for a customer of one
 * country: phoneForCountry (business_phone.js), else "".
 *
 * @param {?object} business businesses/{id} (approved).
 * @param {?object} country callCountryOf.
 * @return {string} +E.164, or "".
 */
function businessRingTo(business, country) {
  return business ? businessPhoneE164(phoneForCountry(business, country)) :
    "";
}

/**
 * @param {?object} profile users/{uid}.
 * @param {?object} auth The callable's auth.
 * @return {string} The customer's name, or "".
 */
function customerNameOf(profile, auth) {
  return text(profile?.fullName || profile?.displayName || profile?.name ||
    auth?.token?.name, 120);
}

/**
 * @param {*} phone A saved number.
 * @return {string} +E.164, or "" (a bare US number counts).
 */
function phoneE164Of(phone) {
  return strictE164(text(phone, 40)) || businessPhoneE164(phone);
}

/**
 * @param {number} seconds Talked.
 * @return {number} Minutes as staff read them (at least 1 for a real call).
 */
function minutesOf(seconds) {
  const n = Math.max(0, Number(seconds) || 0);
  return n > 0 ? Math.max(1, Math.round(n / 60)) : 0;
}

const WORDS = Object.freeze({
  en: {
    answered: (name, n) => `${name} called you (${n} min)`,
    missed: (name) => `Missed call: ${name}`,
    voice: (name) => `Voice message from ${name}`,
    found: "Found you on Laawol",
    someone: "A customer",
  },
  fr: {
    answered: (name, n) => `${name} vous a appelé (${n} min)`,
    missed: (name) => `Appel manqué : ${name}`,
    voice: (name) => `Message vocal de ${name}`,
    found: "Vous a trouvé sur Laawol",
    someone: "Un client",
  },
});

/**
 * The staff push for a call, in one language.
 *
 * @param {string} event "answered" | "missed" | "voice".
 * @param {object} call The stored call.
 * @param {string} language "en" | "fr".
 * @return {{title: string, body: string}}
 */
function callPushWords(event, call, language) {
  const words = language === "fr" ? WORDS.fr : WORDS.en;
  const name = text(call?.customerName, 120) || words.someone;
  const title = event === STATUS.ANSWERED ?
    words.answered(name, minutesOf(call?.seconds)) :
    event === "voice" ? words.voice(name) : words.missed(name);
  const body = [words.found, text(call?.customerCountry, 80),
    text(call?.customerPhone, 40)].filter(Boolean).join(" · ");
  return {title, body};
}

/**
 * @param {string} callId The call.
 * @param {*} storagePath What the client says it uploaded.
 * @return {string} The path when it is a file right in the call's folder,
 *   else "".
 */
function voicePathFor(callId, storagePath) {
  const path = text(storagePath, 300);
  const prefix = `${CALLS}/${callId}/`;
  if (!callId || !path.startsWith(prefix)) return "";
  const file = path.slice(prefix.length);
  return /^[A-Za-z0-9._-]{1,64}$/.test(file) && !file.includes("..") ?
    path : "";
}

/**
 * @param {*} value A Firestore time, ms or nothing.
 * @return {number} ms, or 0.
 */
function msOf(value) {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return 0;
}

/**
 * @param {*} value A secret's value.
 * @return {boolean} Whether it is a real value (not empty, not "unset").
 */
function secretSet(value) {
  const v = text(value, 4000);
  return v !== "" && v.toLowerCase() !== "unset";
}

// ---------------------------------------------------------------------------
// Business calls the customer (docs/CALL_CUSTOMER.md): pure part
// ---------------------------------------------------------------------------

/**
 * The switch as a business->customer call reads it: callsSwitchOf plus the
 * business's daily minutes (kept out of callsSwitchOf, whose shape the
 * customer->business calls rely on).
 *
 * @param {*} data platformConfig/calls.
 * @return {object} callsSwitchOf(data) + {dailyMinutesPerBusiness}.
 */
function callsSettingsOf(data) {
  const row = data && typeof data === "object" ? data : {};
  const n = Number(row.dailyMinutesPerBusiness);
  return {...callsSwitchOf(data),
    dailyMinutesPerBusiness: Number.isFinite(n) && n > 0 ? n :
      DEFAULTS.dailyMinutesPerBusiness};
}

/**
 * @param {string} businessId The business.
 * @param {number} nowMs Now.
 * @return {string} laawolCallUsage id of the business's US Eastern day:
 *   `b_${businessId}_${YYYY-MM-DD}`.
 */
function businessUsageDocId(businessId, nowMs) {
  return `b_${businessId}_${todayKey(nowMs)}`;
}

/**
 * @param {*} e164 A number.
 * @return {boolean} Whether it is a +1 (US / Canada) number.
 */
function isNorthAmericanE164(e164) {
  return /^\+1\d{10}$/.test(String(e164 ?? ""));
}

/**
 * @param {?object} profile users/{uid}.
 * @return {string} Its phone as +E.164 when the account proved it with a
 *   code (`phoneVerified === true`, not a guest), else "".
 */
function verifiedProfilePhone(profile) {
  if (!profile || profile.phoneVerified !== true || profile.isGuest === true) {
    return "";
  }
  return phoneE164Of(profile.phoneE164 || profile.phone ||
    (profile.normalizedPhone ? `+${profile.normalizedPhone}` : ""));
}

/**
 * The customer's account on a request (the one whose verified phone is the
 * last resort): the signed-in sender, the Guinea -> USA starter, the ask's
 * signed-in sender, else the session that sent it (never a WhatsApp one).
 *
 * @param {?object} request The stored request.
 * @param {?object} ask The parent ask (or null).
 * @return {string} The uid, or "".
 */
function customerUidForCall(request, ask = null) {
  const submitted = text(request?.submittedByUid, 128);
  const found = [request?.sender?.uid, request?.ownerUid, ask?.sender?.uid,
    submitted.includes(":") ? "" : submitted]
      .map((uid) => text(uid, 128)).find((uid) => uid && !uid.includes("/"));
  return found || "";
}

/**
 * The number a business->customer call rings (docs/CALL_CUSTOMER.md),
 * first found:
 *   1. the request's own sender number;
 *   2. the sealed request's packageRequestContacts sender number;
 *   3. an ask child's parent ask sender number;
 *   4. the customer account's verified phone (profile, then sign-in).
 *
 * @param {object} args {request, contact, ask, profile, authPhone}.
 * @return {{phoneE164: string, source: string}} source = "request" |
 *   "contact" | "ask" | "profile" | "" (none).
 */
function customerPhoneForCall({request = null, contact = null, ask = null,
  profile = null, authPhone = ""} = {}) {
  const steps = [
    ["request", request?.sender?.phoneE164],
    ["contact", contact?.sender?.phoneE164],
    ["ask", text(request?.askId) ? ask?.sender?.phoneE164 : ""],
    ["profile", verifiedProfilePhone(profile) || authPhone],
  ];
  for (const [source, value] of steps) {
    const phoneE164 = phoneE164Of(value);
    if (phoneE164) return {phoneE164, source};
  }
  return {phoneE164: "", source: ""};
}

/**
 * The TwiML that rings the customer for a business: Laawol's number shows,
 * 30 s ring, no whisper.
 *
 * @param {object} args {callerId, customerE164, timeLimitSeconds,
 *   actionUrl}.
 * @return {string} TwiML.
 */
function buildCustomerDialTwiml({callerId, customerE164, timeLimitSeconds,
  actionUrl}) {
  const limit = Math.max(1, Math.floor(Number(timeLimitSeconds) || 0));
  return twimlResponse(
      `<Dial callerId="${xmlEscape(callerId)}" timeLimit="${limit}" ` +
      `timeout="${CUSTOMER_RING_SECONDS}" answerOnBridge="true" ` +
      `action="${xmlEscape(actionUrl)}" method="POST">` +
      `<Number>${xmlEscape(customerE164)}</Number></Dial>`);
}

/**
 * The number "Call Laawol" rings on a handled request.
 *
 * @param {*} raw The stored platformConfig/laawolHandles.
 * @return {string} Its +E.164 `callPhoneE164`, or "" (no call).
 */
function laawolRingTo(raw) {
  return require("./laawol_handles").settingsOf(raw).callPhoneE164;
}

/**
 * @param {?object} ask A stored ask.
 * @return {boolean} Whether Laawol handles it (a customer may call Laawol
 *   about it).
 */
function isHandledAsk(ask) {
  return Boolean(ask) && ask.handling?.by === "laawol";
}

// ---------------------------------------------------------------------------
// Firestore / Storage half
// ---------------------------------------------------------------------------

/**
 * @param {object} deps {
 *   admin, HttpsError, logger, FieldValue,
 *   requireBusinessPermission(uid, businessId, section) -> user,
 *   staffSection: "containers",
 *   callerVerifiedPhone(request) -> Promise<string>,
 *   staffOf(db, businessId) -> Promise<Map<uid, user>> (the people who get
 *     request pushes),
 *   notify(payload) -> Promise (safeSendPreferenceNotification),
 *   recipientLanguage(user) -> "en" | "fr",
 *   relatedRecordFields(collection, id) -> object,
 *   enforceCallableRateLimit(request, options) -> Promise,
 *   bucket() -> a Storage bucket,
 *   voiceDownloadUrl(bucketName, path, token) -> string,
 *   twilio() -> {accountSid, authToken, apiKeySid, apiKeySecret, appSid,
 *     callerId} (secret values, "" when unset),
 *   isOpenStatus(status) -> boolean (package_requests; loaded lazily when
 *     not given),
 *   authPhoneOf(uid) -> Promise<string> (optional: an account's sign-in
 *     phone, the last resort of a call to a customer),
 *   project() -> string, nowMs() -> number}.
 * @return {object} The handlers.
 */
function createLaawolCallsHandlers(deps) {
  const {admin, HttpsError, logger, FieldValue} = deps;
  const db = () => admin.firestore();
  const now = () => (deps.nowMs ? deps.nowMs() : Date.now());
  const project = () => text(deps.project ? deps.project() :
    process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT, 100);
  const twilio = () => (deps.twilio ? deps.twilio() : {});
  const refuse = (status, reason, message = "The call was refused.") =>
    new HttpsError(status, message, {reason});

  let switchCache = {atMs: 0, value: null};
  /**
   * platformConfig/calls, read at most once a minute (every read on the
   * emulator, so tests can flip it).
   *
   * @return {Promise<object>} callsSettingsOf(...).
   */
  async function callsSwitch() {
    const nowMs = Date.now();
    const emulator = process.env.FUNCTIONS_EMULATOR === "true";
    if (!emulator && switchCache.value && nowMs - switchCache.atMs < 60000) {
      return switchCache.value;
    }
    try {
      const snap = await db().collection("platformConfig").doc(SWITCH_DOC)
          .get();
      switchCache = {atMs: nowMs, value: callsSettingsOf(snap.data())};
    } catch (error) {
      logger.warn("Calls switch not read",
          {error: String(error?.message || error)});
      return callsSettingsOf(null);
    }
    return switchCache.value;
  }

  /**
   * `callsEnabled` on a customer payload: the switch is on and the viewer
   * is signed in with a real account (the same rule as company phones).
   *
   * @param {boolean} signedIn Whether the viewer may see phones.
   * @param {string} uid The viewer (a test-mode account sees calls early).
   * @return {Promise<boolean>}
   */
  async function callsEnabledFor(signedIn, uid = "") {
    if (!signedIn) return false;
    const settings = await callsSwitch();
    return settings.enabled || isTester(settings, uid);
  }

  /**
   * `callsOn` on a customer payload: the switch alone, whoever looks, so a
   * guest's sign-in line can say "Sign in to call". Carries no phone.
   *
   * @return {Promise<boolean>}
   */
  async function callsSwitchOn() {
    return (await callsSwitch()).enabled === true;
  }

  const isTester = (settings, uid) => Boolean(uid) &&
    settings.testUids.includes(String(uid));

  const twilioReady = (secrets) => ["accountSid", "apiKeySid",
    "apiKeySecret", "appSid"].every((key) => secretSet(secrets[key]));

  /**
   * @param {string} token An ask's link token.
   * @param {string} uid The caller.
   * @return {Promise<?object>} The caller's own ask, or null.
   */
  async function ownAskByToken(token, uid) {
    const value = text(token, 100);
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(value)) return null;
    const snap = await db().collection("packageAsks")
        .where("token", "==", value).limit(1).get();
    if (snap.empty) return null;
    const ask = {id: snap.docs[0].id, ...snap.docs[0].data()};
    return String(ask.sender?.uid || "") === uid ? ask : null;
  }

  const requireAccount = (request) => {
    if (!request.auth?.uid || isAnonymousCaller(request.auth)) {
      throw refuse("unauthenticated", "sign_in_required", "Sign in first.");
    }
    return request.auth.uid;
  };

  const validId = (value) => {
    const id = text(value, 200);
    return id && !id.includes("/") ? id : "";
  };

  /**
   * startLaawolCall({businessId, askToken?, countryId?, source}): countryId
   * (optional) picks the number of that country when there is no ask.
   *
   * @param {object} request The callable request.
   * @return {Promise<object>} {callId, token, identity, maxSeconds}.
   */
  async function startLaawolCall(request) {
    const uid = requireAccount(request);
    const data = request.data || {};
    const settings = await callsSwitch();
    const tester = isTester(settings, uid);
    if (!settings.enabled && !tester) {
      throw refuse("failed-precondition", "calls_off", "Calls are off.");
    }
    const secrets = twilio();
    if (!twilioReady(secrets)) {
      logger.warn("Calls are on but Twilio Voice is not set up");
      throw refuse("failed-precondition", "calls_off", "Calls are off.");
    }
    await deps.enforceCallableRateLimit(request, {name: "startLaawolCall",
      limit: 20, windowSeconds: 60 * 60});
    if (data.target === LAAWOL_TARGET) {
      return startCallToLaawol(request, {uid, settings, tester, secrets});
    }
    const businessId = validId(data.businessId);
    const businessSnap = businessId ?
      await db().collection("businesses").doc(businessId).get() : null;
    const business = businessSnap?.exists ? businessSnap.data() || {} : null;
    const approved = business && String(business.status) === "approved";
    // A company with no number at all is refused before anything is read.
    const numbers = approved ? [business.phone,
      ...Object.values(business.countryPhones || {})] : [];
    if (!numbers.some((number) => businessPhoneE164(number))) {
      throw refuse("not-found", "business_not_found",
          "This company cannot take calls.");
    }
    const nowMs = now();
    const usageRef = db().collection(USAGE).doc(usageDocId(uid, nowMs));
    const [usageSnap, profileSnap, verified, ask] = await Promise.all([
      usageRef.get(),
      db().collection("users").doc(uid).get(),
      deps.callerVerifiedPhone(request).catch(() => ""),
      data.askToken ? ownAskByToken(data.askToken, uid) : null,
    ]);
    // The number for the customer's country (Keren: Guinea and Côte
    // d'Ivoire each have their own), else the company's main phone.
    const realE164 = businessRingTo(business, callCountryOf(ask, data));
    const test = tester && Boolean(settings.testRingTo) && Boolean(realE164);
    const businessE164 = test ? settings.testRingTo : realE164;
    if (!businessE164) {
      throw refuse("not-found", "business_not_found",
          "This company cannot take calls.");
    }
    const secondsLeft = secondsLeftToday(usageSnap.data()?.secondsUsed,
        settings.dailyMinutesPerCustomer);
    if (minutesLeftToday(usageSnap.data()?.secondsUsed,
        settings.dailyMinutesPerCustomer) < 1) {
      throw refuse("resource-exhausted", "minutes_used",
          "You used today's free minutes.");
    }
    const maxSeconds = maxSecondsFor(settings.maxCallMinutes, secondsLeft);
    const profile = profileSnap.exists ? profileSnap.data() || {} : {};
    const customerPhone = text(verified || profile.phone, 40);
    const source = SOURCES.includes(data.source) ? data.source : "company";
    const customerName = customerNameOf(profile, request.auth);
    const customerPhoneE164 = phoneE164Of(customerPhone);
    const linked = await requestOfAsk(ask, businessId);
    const ref = db().collection(CALLS).doc();
    await ref.set({
      // The call log (docs/LAAWOL_HANDLES.md §11).
      direction: "to_business",
      caller: {kind: "customer", uid, name: customerName,
        phoneE164: customerPhoneE164},
      callee: {kind: "business", id: businessId,
        name: text(business.name || businessId, 120),
        phoneE164: realE164},
      requestId: linked.requestId,
      requestCode: linked.requestCode,
      customerUid: uid,
      customerName,
      customerPhone,
      customerPhoneE164,
      customerCountry: customerCountryOf(ask, profile),
      businessId,
      businessName: text(business.name || businessId, 120),
      businessPhoneE164: businessE164,
      askId: ask ? ask.id : null,
      source,
      status: STATUS.STARTING,
      seconds: 0,
      maxSeconds,
      createdAt: FieldValue.serverTimestamp(),
      createdAtMs: nowMs,
      voiceMessagePath: null,
      test,
    });
    const identity = callIdentity(uid);
    const token = buildVoiceAccessToken({
      accountSid: secrets.accountSid, apiKeySid: secrets.apiKeySid,
      apiKeySecret: secrets.apiKeySecret, appSid: secrets.appSid, identity,
      ttlSeconds: TOKEN_TTL_SECONDS, nowSeconds: Math.floor(nowMs / 1000)});
    return {callId: ref.id, token, identity, maxSeconds};
  }

  /**
   * startLaawolCall({target: "laawol", askToken}): the customer calls Laawol
   * about their own request Laawol handles (docs/LAAWOL_HANDLES.md §16).
   * Same switch, token, daily minutes and length as a call to a company.
   *
   * @param {object} request The callable request.
   * @param {object} ctx {uid, settings, tester, secrets} (checked already).
   * @return {Promise<object>} {callId, token, identity, maxSeconds}.
   */
  async function startCallToLaawol(request, {uid, settings, tester,
    secrets}) {
    const data = request.data || {};
    const nowMs = now();
    const usageRef = db().collection(USAGE).doc(usageDocId(uid, nowMs));
    const [ask, handlesSnap, usageSnap, profileSnap, verified] =
      await Promise.all([
        data.askToken ? ownAskByToken(data.askToken, uid) : null,
        db().collection("platformConfig").doc(HANDLES_DOC).get(),
        usageRef.get(),
        db().collection("users").doc(uid).get(),
        deps.callerVerifiedPhone(request).catch(() => ""),
      ]);
    if (!isHandledAsk(ask)) {
      throw refuse("not-found", "ask_not_found",
          "This request was not found.");
    }
    const realE164 = laawolRingTo(handlesSnap.data());
    if (!realE164) {
      throw refuse("failed-precondition", "no_laawol_phone",
          "Laawol cannot take calls right now.");
    }
    const test = tester && Boolean(settings.testRingTo);
    const ringTo = test ? settings.testRingTo : realE164;
    const secondsLeft = secondsLeftToday(usageSnap.data()?.secondsUsed,
        settings.dailyMinutesPerCustomer);
    if (minutesLeftToday(usageSnap.data()?.secondsUsed,
        settings.dailyMinutesPerCustomer) < 1) {
      throw refuse("resource-exhausted", "minutes_used",
          "You used today's free minutes.");
    }
    const maxSeconds = maxSecondsFor(settings.maxCallMinutes, secondsLeft);
    const profile = profileSnap.exists ? profileSnap.data() || {} : {};
    const customerPhone = text(verified || profile.phone, 40);
    const customerName = customerNameOf(profile, request.auth);
    const customerPhoneE164 = phoneE164Of(customerPhone);
    const ref = db().collection(CALLS).doc();
    await ref.set({
      direction: DIRECTION_TO_LAAWOL,
      caller: {kind: "customer", uid, name: customerName,
        phoneE164: customerPhoneE164},
      callee: {kind: "laawol", id: "laawol", name: LAAWOL_NAME,
        phoneE164: realE164},
      requestId: "",
      requestCode: text(ask.handling?.code, 12),
      customerUid: uid,
      customerName,
      customerPhone,
      customerPhoneE164,
      customerCountry: customerCountryOf(ask, profile),
      // No company: no business's Calls list or push ever sees it.
      businessId: "",
      businessName: LAAWOL_NAME,
      businessPhoneE164: ringTo,
      askId: ask.id,
      source: "handled",
      status: STATUS.STARTING,
      seconds: 0,
      maxSeconds,
      createdAt: FieldValue.serverTimestamp(),
      createdAtMs: nowMs,
      voiceMessagePath: null,
      test,
    });
    const identity = callIdentity(uid);
    const token = buildVoiceAccessToken({
      accountSid: secrets.accountSid, apiKeySid: secrets.apiKeySid,
      apiKeySecret: secrets.apiKeySecret, appSid: secrets.appSid, identity,
      ttlSeconds: TOKEN_TTL_SECONDS, nowSeconds: Math.floor(nowMs / 1000)});
    return {callId: ref.id, token, identity, maxSeconds};
  }

  /**
   * The request a customer's call is about: the ask's chosen child when it
   * is this company's, else the Laawol code of a handled ask.
   *
   * @param {?object} ask The customer's ask ({id, ...}), if any.
   * @param {string} businessId The company called.
   * @return {Promise<{requestId: string, requestCode: string}>}
   */
  async function requestOfAsk(ask, businessId) {
    const none = {requestId: "", requestCode: text(ask?.handling?.code, 12)};
    const chosenId = validId(ask?.chosenRequestId);
    if (!chosenId) return none;
    try {
      const snap = await db().collection(PACKAGE_REQUESTS).doc(chosenId).get();
      const child = snap.exists ? snap.data() || {} : null;
      if (!child || String(child.businessId) !== businessId) return none;
      return {requestId: chosenId, requestCode: text(child.code, 20)};
    } catch (_) {
      return none;
    }
  }

  /**
   * @param {object} request A stored package request.
   * @return {boolean} Whether it is still open (new, estimate sent or
   *   confirmed): package_requests.isOpenStatus, the test every price /
   *   accept / message action of the server uses.
   */
  function requestOpen(request) {
    const isOpen = deps.isOpenStatus ||
      require("./package_requests").isOpenStatus;
    return isOpen(request?.status);
  }

  /**
   * customerPhoneForCall with its reads: the contact document, the parent
   * ask and the customer's profile are read only when the earlier steps
   * found no number.
   *
   * @param {string} requestId The request.
   * @param {object} request The stored request.
   * @return {Promise<{phoneE164: string, source: string,
   *   customerUid: string}>}
   */
  async function loadCustomerPhoneForCall(requestId, request) {
    const found = (args) => customerPhoneForCall({request, ...args});
    let result = found({});
    if (result.phoneE164) {
      return {...result, customerUid: customerUidForCall(request)};
    }
    const contactSnap = await db().collection(REQUEST_CONTACTS)
        .doc(requestId).get();
    const contact = contactSnap.exists ? contactSnap.data() || {} : null;
    result = found({contact});
    if (result.phoneE164) {
      return {...result, customerUid: customerUidForCall(request)};
    }
    const askId = validId(request.askId);
    const askSnap = askId ?
      await db().collection(PACKAGE_ASKS).doc(askId).get() : null;
    const ask = askSnap?.exists ? askSnap.data() || {} : null;
    result = found({contact, ask});
    const customerUid = customerUidForCall(request, ask);
    if (result.phoneE164 || !customerUid) return {...result, customerUid};
    const profileSnap = await db().collection("users").doc(customerUid)
        .get();
    const profile = profileSnap.exists ? profileSnap.data() || {} : null;
    const authPhone = profile?.isGuest === true || !deps.authPhoneOf ? "" :
      await deps.authPhoneOf(customerUid).catch(() => "");
    return {...found({contact, ask, profile, authPhone}), customerUid};
  }

  /**
   * startCustomerCall({businessId, requestId}): a business's staff call
   * the customer of a request through Laawol (docs/CALL_CUSTOMER.md). The
   * customer's number never leaves the server.
   *
   * @param {object} request The callable request.
   * @return {Promise<object>} {callId, token, identity, maxSeconds}.
   */
  async function startCustomerCall(request) {
    const uid = requireAccount(request);
    const data = request.data || {};
    const businessId = validId(data.businessId);
    if (!businessId || !(await isStaffOf(uid, businessId))) {
      throw refuse("permission-denied", "not_staff",
          "Only this company's staff can call its customers.");
    }
    const requestId = validId(data.requestId);
    const requestSnap = requestId ?
      await db().collection(PACKAGE_REQUESTS).doc(requestId).get() : null;
    const packageRequest = requestSnap?.exists ? requestSnap.data() || {} :
      null;
    if (!packageRequest || String(packageRequest.businessId) !== businessId) {
      throw refuse("not-found", "request_not_found",
          "This request was not found.");
    }
    const settings = await callsSwitch();
    const tester = isTester(settings, uid);
    if (!settings.enabled && !tester) {
      throw refuse("failed-precondition", "calls_off", "Calls are off.");
    }
    const secrets = twilio();
    if (!twilioReady(secrets)) {
      logger.warn("Calls are on but Twilio Voice is not set up");
      throw refuse("failed-precondition", "calls_off", "Calls are off.");
    }
    await deps.enforceCallableRateLimit(request, {name: "startCustomerCall",
      limit: 60, windowSeconds: 60 * 60});
    if (!requestOpen(packageRequest)) {
      throw refuse("failed-precondition", "request_closed",
          "This request is closed.");
    }
    const found = await loadCustomerPhoneForCall(requestId, packageRequest);
    if (!found.phoneE164) {
      throw refuse("failed-precondition", "no_customer_phone",
          "There is no number for this customer.");
    }
    if (!isNorthAmericanE164(found.phoneE164)) {
      throw refuse("failed-precondition", "international_number",
          "Only US and Canada numbers can be called.");
    }
    const nowMs = now();
    const [usageSnap, businessSnap, callerSnap] = await Promise.all([
      db().collection(USAGE).doc(businessUsageDocId(businessId, nowMs)).get(),
      db().collection("businesses").doc(businessId).get(),
      db().collection("users").doc(uid).get(),
    ]);
    const used = usageSnap.exists ? usageSnap.data()?.secondsUsed : 0;
    const secondsLeft = secondsLeftToday(used,
        settings.dailyMinutesPerBusiness);
    if (minutesLeftToday(used, settings.dailyMinutesPerBusiness) < 1) {
      throw refuse("resource-exhausted", "minutes_used",
          "This company used today's call minutes.");
    }
    const maxSeconds = maxSecondsFor(settings.maxCallMinutes, secondsLeft);
    // Test mode: a tester's call rings testRingTo, never the customer.
    const test = tester && Boolean(settings.testRingTo);
    const business = businessSnap.exists ? businessSnap.data() || {} : {};
    const caller = callerSnap.exists ? callerSnap.data() || {} : {};
    const ref = db().collection(CALLS).doc();
    const callerName = customerNameOf(caller, request.auth);
    const customerName = text(packageRequest.sender?.name, 120);
    await ref.set({
      direction: DIRECTION_TO_CUSTOMER,
      // The call log (docs/LAAWOL_HANDLES.md §11). The real number stays in
      // customerPhoneE164 only (a test call keeps the test number there).
      caller: {kind: "business_staff", uid, name: callerName,
        phoneE164: "", businessId},
      callee: {kind: "customer", id: found.customerUid || "",
        name: customerName,
        phoneE164: test ? settings.testRingTo : found.phoneE164},
      placedByUid: uid,
      placedByName: callerName,
      requestCode: text(packageRequest.code, 20),
      callerUid: uid,
      callerName,
      businessId,
      businessName: text(business.name || businessId, 120),
      requestId,
      askId: validId(packageRequest.askId) || null,
      customerUid: found.customerUid || null,
      // Only the name the business already sees on the request (an ask
      // child's stays blank until the customer chooses it).
      customerName,
      customerPhoneE164: test ? settings.testRingTo : found.phoneE164,
      status: STATUS.STARTING,
      seconds: 0,
      maxSeconds,
      createdAt: FieldValue.serverTimestamp(),
      createdAtMs: nowMs,
      test,
    });
    const identity = callIdentity(uid);
    const token = buildVoiceAccessToken({
      accountSid: secrets.accountSid, apiKeySid: secrets.apiKeySid,
      apiKeySecret: secrets.apiKeySecret, appSid: secrets.appSid, identity,
      ttlSeconds: TOKEN_TTL_SECONDS, nowSeconds: Math.floor(nowMs / 1000)});
    return {callId: ref.id, token, identity, maxSeconds};
  }

  /**
   * logBusinessContactTap({businessId, kind, askToken?, source}).
   * Signed-in only; anyone else (and anything odd) is quietly ignored.
   *
   * @param {object} request The callable request.
   * @return {Promise<{logged: boolean}>}
   */
  async function logBusinessContactTap(request) {
    if (!signedInAccount(request.auth)) return {logged: false};
    const data = request.data || {};
    const businessId = validId(data.businessId);
    if (!businessId || !TAP_KINDS.includes(data.kind)) return {logged: false};
    try {
      await deps.enforceCallableRateLimit(request,
          {name: "logBusinessContactTap", limit: 120, windowSeconds: 60 * 60});
      const ask = data.askToken ?
        await ownAskByToken(data.askToken, request.auth.uid) : null;
      await db().collection(TAPS).add({
        businessId,
        uid: request.auth.uid,
        kind: data.kind,
        source: SOURCES.includes(data.source) ? data.source : "company",
        askId: ask ? ask.id : null,
        at: FieldValue.serverTimestamp(),
        atMs: now(),
      });
      return {logged: true};
    } catch (error) {
      logger.warn("Contact tap not logged",
          {error: String(error?.message || error)});
      return {logged: false};
    }
  }

  /**
   * Pushes the business's staff (the people who get request pushes), each
   * in their language. Best-effort.
   *
   * @param {string} event "answered" | "missed" | "voice".
   * @param {string} callId The call.
   * @param {object} call The stored call (after the change).
   * @return {Promise<number>} How many people were told.
   */
  async function pushStaff(event, callId, call) {
    if (call.test === true) return 0;
    try {
      const people = await deps.staffOf(db(), String(call.businessId));
      await Promise.all([...people.values()].map((user) => {
        const words = callPushWords(event, call,
            deps.recipientLanguage(user));
        return deps.notify({
          uid: user.id,
          preferenceKey: "businessActivity",
          title: words.title,
          body: words.body,
          data: {
            type: "laawol_call",
            event,
            businessId: String(call.businessId),
            callId,
            ...deps.relatedRecordFields(CALLS, callId),
          },
          pushOnly: true,
        });
      }));
      return people.size;
    } catch (error) {
      logger.warn("Call push failed", {callId, event,
        error: String(error?.message || error)});
      return 0;
    }
  }

  /**
   * attachLaawolCallVoice({callId, storagePath}).
   *
   * @param {object} request The callable request.
   * @return {Promise<{success: boolean}>}
   */
  async function attachLaawolCallVoice(request) {
    const uid = requireAccount(request);
    const data = request.data || {};
    const callId = validId(data.callId);
    const ref = callId ? db().collection(CALLS).doc(callId) : null;
    const snap = ref ? await ref.get() : null;
    if (!snap?.exists) throw refuse("not-found", "call_not_found");
    const call = snap.data() || {};
    // A business's call to a customer takes no voice message (it would push
    // the business a "Voice message from" about its own call).
    if (String(call.customerUid) !== uid ||
        call.direction === DIRECTION_TO_CUSTOMER) {
      throw refuse("permission-denied", "not_your_call");
    }
    if (call.status !== STATUS.MISSED) {
      throw refuse("failed-precondition", "call_not_missed");
    }
    const path = voicePathFor(callId, data.storagePath);
    if (!path) throw refuse("invalid-argument", "path_invalid");
    const bucket = deps.bucket();
    const file = bucket.file(path);
    let meta;
    try {
      [meta] = await file.getMetadata();
    } catch (error) {
      throw refuse("failed-precondition", "voice_missing");
    }
    if (!/^audio\//.test(String(meta?.contentType || "")) ||
        Number(meta?.size) > VOICE_MAX_BYTES) {
      throw refuse("invalid-argument", "voice_invalid");
    }
    // A download token, as request voice messages carry: the link works
    // without a signing key (also on the emulator).
    const voiceToken = crypto.randomUUID();
    await file.setMetadata({metadata: {firebaseStorageDownloadTokens:
      voiceToken}});
    const first = !call.voiceMessagePath;
    const nowMs = now();
    await ref.update({voiceMessagePath: path, voiceMessageToken: voiceToken,
      voiceMessageAt: FieldValue.serverTimestamp(),
      voiceMessageAtMs: nowMs});
    // A call to Laawol has no company to tell: Admin > Calls shows it.
    if (first && call.direction !== DIRECTION_TO_LAAWOL) {
      await pushStaff("voice", callId, {...call, voiceMessagePath: path});
    }
    return {success: true};
  }

  /**
   * @param {string} uid The caller.
   * @param {string} businessId The business.
   * @return {Promise<boolean>} Whether they are that business's staff.
   */
  async function isStaffOf(uid, businessId) {
    try {
      await deps.requireBusinessPermission(uid, businessId,
          deps.staffSection);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * getLaawolCall({callId}): the customer of the call or the business's
   * staff.
   *
   * @param {object} request The callable request.
   * @return {Promise<{status: string, seconds: number,
   *   businessName: string}>}
   */
  async function getLaawolCall(request) {
    if (!request.auth?.uid) {
      throw refuse("unauthenticated", "sign_in_required", "Sign in first.");
    }
    const uid = request.auth.uid;
    const callId = validId(request.data?.callId);
    const snap = callId ? await db().collection(CALLS).doc(callId).get() :
      null;
    if (!snap?.exists) throw refuse("not-found", "call_not_found");
    const call = snap.data() || {};
    if (call.direction === DIRECTION_TO_CUSTOMER) {
      // A business's call to a customer: its staff only, never the phone.
      if (!(await isStaffOf(uid, String(call.businessId)))) {
        throw refuse("permission-denied", "not_your_call");
      }
      return {status: String(call.status || ""),
        seconds: Number(call.seconds) || 0,
        businessName: String(call.businessName || ""),
        customerName: String(call.customerName || "")};
    }
    const customer = String(call.customerUid) === uid;
    if (!customer && !(await isStaffOf(uid, String(call.businessId)))) {
      throw refuse("permission-denied", "not_your_call");
    }
    // The customer whose call Laawol's phone answered sees a normal end;
    // the company's staff still see their missed call.
    const view = customer ? customerViewOf(call) :
      {status: String(call.status || ""), seconds: Number(call.seconds) || 0};
    return {status: view.status, seconds: view.seconds,
      businessName: String(call.businessName || "")};
  }

  /**
   * listLaawolCalls({businessId, cursor?}): newest first, 50 a page.
   *
   * @param {object} request The callable request.
   * @return {Promise<{calls: object[], nextCursor: ?number}>}
   */
  async function listLaawolCalls(request) {
    if (!request.auth?.uid) {
      throw refuse("unauthenticated", "sign_in_required", "Sign in first.");
    }
    // Laawol's call log (docs/LAAWOL_HANDLES.md Part B): super admins only.
    if (request.data?.action === "follow_up") return followUpCall(request);
    if (request.data?.scope === "all") return listAllCalls(request);
    const businessId = validId(request.data?.businessId);
    if (!businessId) throw refuse("invalid-argument", "business_required");
    await deps.requireBusinessPermission(request.auth.uid, businessId,
        deps.staffSection);
    let query = db().collection(CALLS).where("businessId", "==", businessId)
        .orderBy("createdAtMs", "desc");
    const cursor = Number(request.data?.cursor);
    if (Number.isFinite(cursor) && cursor > 0) query = query.startAfter(cursor);
    const snap = await query.limit(PAGE_SIZE).get();
    const bucket = snap.docs.some((d) => d.data()?.voiceMessagePath) ?
      deps.bucket() : null;
    // Test calls and the business's own calls to customers (they carry the
    // hidden number) are not listed.
    const calls = snap.docs.filter((doc) => doc.data()?.test !== true &&
      doc.data()?.direction !== DIRECTION_TO_CUSTOMER)
        .map((doc) => {
          const call = doc.data() || {};
          const path = String(call.voiceMessagePath || "");
          const token = String(call.voiceMessageToken || "");
          return {
            callId: doc.id,
            customerName: String(call.customerName || ""),
            customerPhone: String(call.customerPhone || ""),
            customerPhoneE164: String(call.customerPhoneE164 || "") ||
          phoneE164Of(call.customerPhone),
            customerCountry: String(call.customerCountry || ""),
            status: String(call.status || ""),
            seconds: Number(call.seconds) || 0,
            createdAt: msOf(call.createdAtMs || call.createdAt),
            voiceMessageUrl: path && token && bucket ?
          deps.voiceDownloadUrl(bucket.name, path, token) : null,
          };
        });
    const last = snap.docs[snap.docs.length - 1];
    return {calls, nextCursor: snap.docs.length === PAGE_SIZE && last ?
      msOf(last.data()?.createdAtMs) || null : null};
  }

  /**
   * @param {object} request The callable request.
   * @return {Promise<object>} The super admin's profile (refused otherwise).
   */
  async function requireLaawolAdmin(request) {
    if (typeof deps.getUserProfile !== "function" ||
        typeof deps.requireSuperAdmin !== "function") {
      throw refuse("permission-denied", "not_allowed");
    }
    const profile = await deps.getUserProfile(request.auth.uid);
    deps.requireSuperAdmin(profile, "Only super admins can see the calls");
    return profile || {};
  }

  /**
   * Runs `work` over `items`, a few at a time.
   *
   * @param {Array} items The items.
   * @param {Function} work async (item) => value.
   * @param {number} [size] At once.
   * @return {Promise<Array>} The values, in order.
   */
  async function inChunks(items, work, size = 10) {
    const out = [];
    for (let i = 0; i < items.length; i += size) {
      out.push(...await Promise.all(items.slice(i, i + size).map(work)));
    }
    return out;
  }

  /**
   * @param {string[]} ids Document ids.
   * @param {string} collection The collection.
   * @return {Promise<Map<string, object>>} The docs found, by id.
   */
  async function docsById(ids, collection) {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map();
    for (let i = 0; i < unique.length; i += 300) {
      const refs = unique.slice(i, i + 300).map((id) =>
        db().collection(collection).doc(id));
      if (!refs.length) continue;
      const snaps = await db().getAll(...refs);
      snaps.forEach((snap) => {
        if (snap.exists) map.set(snap.id, snap.data() || {});
      });
    }
    return map;
  }

  /**
   * listLaawolCalls({scope: "all", fromMs, toMs, businessId?, direction?,
   * outcome?, needsFollowUp?, showTests?, cursor?}): every call and contact
   * tap, newest first, with the follow-up rule.
   *
   * @param {object} request The callable request.
   * @return {Promise<{rows: object[], totals: object, nextCursor: ?number,
   *   nowMs: number}>}
   */
  async function listAllCalls(request) {
    await requireLaawolAdmin(request);
    const data = request.data || {};
    const nowMs = now();
    const range = callLog.rangeOf(data, nowMs);
    if (range.error) {
      throw new HttpsError("invalid-argument", "Choose at most 31 days.",
          {reason: range.error, reasons: [range.error]});
    }
    const weekMs = callLog.periodStarts(nowMs).weekMs;
    // The totals always cover this week, whatever range is listed.
    const readFrom = Math.min(range.fromMs, weekMs);
    const readTo = Math.max(range.toMs, nowMs);
    const cap = callLog.RANGE.MAX_ROWS;
    const [callSnap, tapSnap] = await Promise.all([
      db().collection(CALLS).where("createdAtMs", ">=", readFrom)
          .where("createdAtMs", "<=", readTo).orderBy("createdAtMs", "desc")
          .limit(cap).get(),
      db().collection(TAPS).where("atMs", ">=", readFrom)
          .where("atMs", "<=", readTo).orderBy("atMs", "desc")
          .limit(cap).get(),
    ]);
    const calls = callSnap.docs.map((d) => ({id: d.id, ...d.data()}));
    const taps = tapSnap.docs.map((d) => ({id: d.id, ...d.data()}));
    const rowIds = [...calls.map((c) => c.id),
      ...taps.map((t) => `${callLog.TAP_PREFIX}${t.id}`)];
    const [followUps, users, businesses, asks] = await Promise.all([
      docsById(rowIds, callLog.FOLLOWUPS),
      docsById(taps.map((t) => String(t.uid || "")), "users"),
      docsById(taps.map((t) => String(t.businessId || "")), "businesses"),
      docsById([...calls, ...taps].map((r) => String(r.askId || "")),
          PACKAGE_ASKS),
    ]);
    const userOf = (uid) => {
      const profile = users.get(uid) || {};
      return {name: customerNameOf(profile, null),
        phoneE164: phoneE164Of(verifiedProfilePhone(profile) ||
          profile.phone)};
    };
    const tokenOf = (askId) => String(asks.get(String(askId || ""))?.token ||
      "");
    let rows = [
      ...calls.map((c) => callLog.callLogRow(c, {nowMs,
        followUp: followUps.get(c.id), askToken: tokenOf(c.askId)})),
      ...taps.map((t) => callLog.tapLogRow(t, {nowMs, user: userOf(
          String(t.uid || "")),
      businessName: businesses.get(String(t.businessId || ""))?.name,
      followUp: followUps.get(`${callLog.TAP_PREFIX}${t.id}`),
      askToken: tokenOf(t.askId)})),
    ];
    const totals = callLog.totalsOf(rows, nowMs);
    rows = callLog.filterRows(rows, {fromMs: range.fromMs, toMs: range.toMs,
      showTests: data.showTests === true});
    // "Sent a request": one query per customer over the rows' 24 h windows.
    const byUid = new Map();
    for (const row of rows) {
      const uid = row.customer?.uid;
      if (!uid || row.direction === DIRECTION_TO_CUSTOMER) continue;
      const span = byUid.get(uid) || {from: row.atMs, to: row.atMs};
      span.from = Math.min(span.from, row.atMs);
      span.to = Math.max(span.to, row.atMs);
      byUid.set(uid, span);
    }
    const requestsOf = new Map();
    await inChunks([...byUid.entries()], async ([uid, span]) => {
      try {
        const snap = await db().collection(PACKAGE_REQUESTS)
            .where("submittedByUid", "==", uid)
            .where("createdAtMs", ">=", span.from)
            .where("createdAtMs", "<=",
                span.to + callLog.FOLLOW_UP.REQUEST_WINDOW_MS)
            .orderBy("createdAtMs", "asc").limit(200).get();
        requestsOf.set(uid, snap.docs.map((d) => d.data() || {}));
      } catch (error) {
        logger.warn("Call log request check failed",
            {error: String(error?.message || error)});
        requestsOf.set(uid, []);
      }
    });
    rows = rows.map((row) => {
      const requestAfter = callLog.requestAfterOf(row,
          requestsOf.get(row.customer?.uid) || []);
      const next = {...row, requestAfter};
      next.needsFollowUp = callLog.needsFollowUp(next, nowMs);
      return next;
    });
    rows = callLog.filterRows(rows, {businessId: data.businessId,
      direction: data.direction, outcome: data.outcome,
      needsFollowUp: data.needsFollowUp === true, showTests:
        data.showTests === true});
    const cursor = Number(data.cursor);
    if (Number.isFinite(cursor) && cursor > 0) {
      rows = rows.filter((row) => row.atMs < cursor);
    }
    const page = rows.slice(0, PAGE_SIZE * 4);
    const more = rows.length > page.length;
    return {rows: page, totals,
      nextCursor: more ? page[page.length - 1].atMs : null, nowMs};
  }

  /**
   * listLaawolCalls({action: "follow_up", rowId, note?}): marks a call or
   * tap followed up (the last one counts; the audit log keeps them all).
   *
   * @param {object} request The callable request.
   * @return {Promise<{success: boolean, followUp: object}>}
   */
  async function followUpCall(request) {
    const profile = await requireLaawolAdmin(request);
    const data = request.data || {};
    const cleaned = callLog.cleanFollowUpNote(data.note);
    if (cleaned.error) {
      throw new HttpsError("invalid-argument", "The note is too long.",
          {reason: cleaned.error, reasons: [cleaned.error]});
    }
    const target = callLog.parseRowId(data.rowId);
    const collection = target?.kind === "tap" ? TAPS : CALLS;
    const snap = target ?
      await db().collection(collection).doc(target.id).get() : null;
    if (!snap?.exists) {
      throw refuse("not-found", "call_not_found", "This call was not found.");
    }
    const uid = request.auth.uid;
    const nowMs = now();
    const rowId = String(data.rowId);
    const byName = customerNameOf(profile, request.auth) ||
      text(profile.email, 120);
    const followUp = {rowId, kind: target.kind,
      ...(target.kind === "tap" ? {tapId: target.id} : {callId: target.id}),
      byUid: uid, byName, note: cleaned.note, atMs: nowMs,
      createdAt: FieldValue.serverTimestamp()};
    const batch = db().batch();
    batch.set(db().collection(callLog.FOLLOWUPS).doc(rowId), followUp);
    if (typeof deps.setAdminAuditLog === "function") {
      deps.setAdminAuditLog(batch, {action: "call_followed_up",
        actorUid: uid, actorRole: "superAdmin", targetCollection: collection,
        targetId: target.id, targetLabel: rowId,
        metadata: {note: cleaned.note}});
    }
    await batch.commit();
    return {success: true, followUp: {byName, note: cleaned.note,
      atMs: nowMs}};
  }

  // ----- Twilio webhooks --------------------------------------------------

  const sendXml = (res, xml) => {
    res.set("Content-Type", "text/xml");
    res.status(200).send(xml);
  };

  /**
   * @param {object} req The request.
   * @param {object} res The response.
   * @param {string} name This function's name.
   * @return {?object} The POST fields when Twilio signed them, else null
   *   (and a 403 has been sent).
   */
  function signedParams(req, res, name) {
    const params = req.body && typeof req.body === "object" ? req.body : {};
    const authToken = text(twilio().authToken, 200);
    const signature = typeof req.get === "function" ?
      req.get("x-twilio-signature") : req.headers?.["x-twilio-signature"];
    if (req.method !== "POST" || !secretSet(authToken) ||
        !twilioRequestSigned({authToken, params, signature,
          urls: signedUrlCandidates(req, project(), name)})) {
      logger.warn("Call webhook with a bad signature", {name});
      res.status(403).send("Bad signature");
      return null;
    }
    return params;
  }

  const callIdOf = (req, params) => validId(req.query?.callId ||
    params.callId);

  /**
   * laawolCallTwiml: the TwiML App's Voice URL. Rings the company.
   *
   * @param {object} req The request.
   * @param {object} res The response.
   * @return {Promise<void>}
   */
  async function laawolCallTwiml(req, res) {
    const params = signedParams(req, res, FUNCTION_NAMES.TWIML);
    if (!params) return;
    const callId = callIdOf(req, params);
    const identity = identityFromTwilio(params.From);
    if (!callId || !identity) {
      sendXml(res, rejectTwiml());
      return;
    }
    const ref = db().collection(CALLS).doc(callId);
    const nowMs = now();
    const call = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const row = snap.exists ? snap.data() || {} : null;
      // A business's call to a customer is placed by its staff member.
      const placedBy = row?.direction === DIRECTION_TO_CUSTOMER ?
        row.callerUid : row?.customerUid;
      if (!row || row.status !== STATUS.STARTING ||
          callIdentity(String(placedBy || "")) !== identity ||
          nowMs - (Number(row.createdAtMs) || 0) > START_WINDOW_MS) {
        return null;
      }
      tx.update(ref, {status: STATUS.RINGING,
        twilioCallSid: text(params.CallSid, 64),
        ringingAt: FieldValue.serverTimestamp(), ringingAtMs: nowMs});
      return row;
    });
    if (!call) {
      sendXml(res, rejectTwiml());
      return;
    }
    if (call.direction === DIRECTION_TO_CUSTOMER) {
      // The customer's phone rings 30 s: no whisper, no fallback leg.
      sendXml(res, buildCustomerDialTwiml({
        callerId: text(twilio().callerId, 20),
        customerE164: String(call.customerPhoneE164 || ""),
        timeLimitSeconds: Number(call.maxSeconds) ||
          DEFAULTS.maxCallMinutes * 60,
        actionUrl: dialUrls(callId).actionUrl,
      }));
      return;
    }
    // A call to Laawol (handled request): the generic whisper ("Hi, you
    // have a call from a Laawol customer in Guinea"), a 30 s ring, no
    // fallback after it.
    sendXml(res, buildDialTwiml({
      callerId: text(twilio().callerId, 20),
      businessE164: String(call.businessPhoneE164 || ""),
      timeLimitSeconds: Number(call.maxSeconds) ||
        DEFAULTS.maxCallMinutes * 60,
      ...dialUrls(callId),
      ...(call.direction === DIRECTION_TO_LAAWOL ?
        {timeoutSeconds: LAAWOL_RING_SECONDS} : {}),
    }));
  }

  /**
   * laawolCallWhisper?callId=: what the company hears on pick-up.
   *
   * @param {object} req The request.
   * @param {object} res The response.
   * @return {Promise<void>}
   */
  async function laawolCallWhisper(req, res) {
    const params = signedParams(req, res, FUNCTION_NAMES.WHISPER);
    if (!params) return;
    const callId = callIdOf(req, params);
    const snap = callId ? await db().collection(CALLS).doc(callId).get() :
      null;
    sendXml(res, buildWhisperTwiml(snap?.exists ? snap.data() || {} : {}));
  }

  /**
   * The urls of the next Dial for a call.
   *
   * @param {string} callId The call.
   * @param {string} stage "" | "fallback".
   * @return {{actionUrl: string, whisperUrl: string}}
   */
  function dialUrls(callId, stage = "") {
    const base = project();
    const query = `?callId=${encodeURIComponent(callId)}`;
    return {
      actionUrl: `${functionUrl(base, FUNCTION_NAMES.STATUS)}${query}` +
        (stage ? `&stage=${stage}` : ""),
      whisperUrl: `${functionUrl(base, FUNCTION_NAMES.WHISPER)}${query}`,
    };
  }

  /**
   * Adds talked seconds to the customer's day (the day the call started: a
   * call across midnight counts for the day it was placed).
   *
   * @param {object} tx The transaction.
   * @param {object} row The stored call.
   * @param {number} seconds Talked.
   * @param {number} nowMs Now.
   */
  function countSeconds(tx, row, seconds, nowMs) {
    const uid = String(row.customerUid || "");
    if (!uid || !(seconds > 0)) return;
    tx.set(db().collection(USAGE).doc(usageDocId(uid,
        Number(row.createdAtMs) || nowMs)), {
      uid,
      secondsUsed: FieldValue.increment(seconds),
      updatedAt: FieldValue.serverTimestamp(),
    }, {merge: true});
  }

  /**
   * Adds talked seconds to the business's day (the day the call started),
   * for its calls to customers.
   *
   * @param {object} tx The transaction.
   * @param {object} row The stored call.
   * @param {number} seconds Talked.
   * @param {number} nowMs Now.
   */
  function countBusinessSeconds(tx, row, seconds, nowMs) {
    const businessId = String(row.businessId || "");
    if (!businessId || !(seconds > 0)) return;
    tx.set(db().collection(USAGE).doc(businessUsageDocId(businessId,
        Number(row.createdAtMs) || nowMs)), {
      businessId,
      secondsUsed: FieldValue.increment(seconds),
      updatedAt: FieldValue.serverTimestamp(),
    }, {merge: true});
  }

  /**
   * laawolCallStatus?callId= (the Dial action): answered or missed, the
   * minutes counted, the staff told. A repeated report changes nothing.
   * A missed company leg rings platformConfig/calls.fallbackPhone once
   * (docs/LAAWOL_CALLS.md "No answer -> Laawol"); that leg reports back
   * with &stage=fallback.
   *
   * @param {object} req The request.
   * @param {object} res The response.
   * @return {Promise<void>}
   */
  async function laawolCallStatus(req, res) {
    const params = signedParams(req, res, FUNCTION_NAMES.STATUS);
    if (!params) return;
    const callId = callIdOf(req, params);
    if (!callId) {
      sendXml(res, hangupTwiml());
      return;
    }
    const stage = text(req.query?.stage, 20) === STAGE_FALLBACK ?
      STAGE_FALLBACK : "";
    const outcome = callOutcome(params.DialCallStatus,
        params.DialCallDuration);
    const seconds = outcome === STATUS.ANSWERED ?
      Math.max(0, Math.floor(Number(params.DialCallDuration) || 0)) : 0;
    const ref = db().collection(CALLS).doc(callId);
    const nowMs = now();
    if (stage === STAGE_FALLBACK) {
      // Laawol's phone: its outcome and minutes; the company was told
      // already, so no push. Once only.
      await db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const row = snap.exists ? snap.data() || {} : null;
        if (!row || row.fallback?.outcome !== STATUS.RINGING) return;
        const fallback = {...row.fallback, outcome, seconds,
          dialCallStatus: text(params.DialCallStatus, 40),
          endedAtMs: nowMs};
        tx.update(ref, {fallback, ...callLog.endFields({...row, fallback})});
        countSeconds(tx, row, seconds, nowMs);
      });
      sendXml(res, hangupTwiml());
      return;
    }
    const settings = await callsSwitch();
    const result = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const row = snap.exists ? snap.data() || {} : null;
      if (!row || [STATUS.ANSWERED, STATUS.MISSED].includes(row.status)) {
        return null;
      }
      if (row.direction === DIRECTION_TO_CUSTOMER) {
        // A business's call to a customer: outcome + the business's
        // minutes. No push, no fallback.
        const end = {status: outcome, seconds,
          dialCallStatus: text(params.DialCallStatus, 40), endedAtMs: nowMs};
        tx.update(ref, {...end, endedAt: FieldValue.serverTimestamp(),
          ...callLog.endFields({...row, ...end})});
        countBusinessSeconds(tx, row, seconds, nowMs);
        return {noPush: true};
      }
      if (row.direction === DIRECTION_TO_LAAWOL) {
        // A customer's call to Laawol: outcome + the customer's minutes.
        // No company to push, no fallback (Laawol's phone was the one).
        const end = {status: outcome, seconds,
          dialCallStatus: text(params.DialCallStatus, 40), endedAtMs: nowMs};
        tx.update(ref, {...end, endedAt: FieldValue.serverTimestamp(),
          ...callLog.endFields({...row, ...end})});
        countSeconds(tx, row, seconds, nowMs);
        return {noPush: true};
      }
      const fallbackTo = fallbackRingTo({
        fallbackPhone: settings.fallbackPhone,
        businessE164: row.businessPhoneE164,
        dialCallStatus: params.DialCallStatus,
        dialSeconds: params.DialCallDuration,
        callStatus: params.CallStatus, stage, tried: Boolean(row.fallback)});
      const update = {status: outcome, seconds,
        dialCallStatus: text(params.DialCallStatus, 40),
        endedAt: FieldValue.serverTimestamp(), endedAtMs: nowMs};
      if (fallbackTo) {
        update.fallback = {to: maskedLast4(fallbackTo),
          outcome: STATUS.RINGING, seconds: 0, startedAtMs: nowMs};
      }
      Object.assign(update, callLog.endFields({...row, ...update,
        endedAt: null}));
      tx.update(ref, update);
      countSeconds(tx, row, seconds, nowMs);
      return {after: {...row, ...update}, fallbackTo};
    });
    if (result?.noPush) {
      sendXml(res, hangupTwiml());
      return;
    }
    // The company keeps its missed call (push + Calls row) either way.
    if (result) await pushStaff(outcome, callId, result.after);
    if (result?.fallbackTo) {
      const call = result.after;
      sendXml(res, buildDialTwiml({
        callerId: text(twilio().callerId, 20),
        businessE164: result.fallbackTo,
        timeLimitSeconds: Math.max(1, (Number(call.maxSeconds) ||
          DEFAULTS.maxCallMinutes * 60) - seconds),
        timeoutSeconds: FALLBACK_RING_SECONDS,
        ...dialUrls(callId, STAGE_FALLBACK),
      }));
      return;
    }
    sendXml(res, hangupTwiml());
  }

  return {
    callsSwitch,
    callsEnabledFor,
    callsSwitchOn,
    startLaawolCall,
    startCustomerCall,
    logBusinessContactTap,
    attachLaawolCallVoice,
    getLaawolCall,
    listLaawolCalls,
    laawolCallTwiml,
    laawolCallWhisper,
    laawolCallStatus,
  };
}

module.exports = {
  CALLS,
  USAGE,
  TAPS,
  DEFAULTS,
  FUNCTION_NAMES,
  SOURCES,
  STATUS,
  TAP_KINDS,
  TOKEN_TTL_SECONDS,
  BUSINESS_RING_SECONDS,
  FALLBACK_RING_SECONDS,
  STAGE_FALLBACK,
  buildDialTwiml,
  buildCustomerDialTwiml,
  buildVoiceAccessToken,
  buildWhisperTwiml,
  whisperClipUrl,
  callIdentity,
  callOutcome,
  callPushWords,
  callsSwitchOf,
  callsSettingsOf,
  businessRingTo,
  businessUsageDocId,
  customerPhoneForCall,
  customerUidForCall,
  isNorthAmericanE164,
  verifiedProfilePhone,
  DIRECTION_TO_CUSTOMER,
  CUSTOMER_RING_SECONDS,
  DIRECTION_TO_LAAWOL,
  LAAWOL_TARGET,
  LAAWOL_RING_SECONDS,
  laawolRingTo,
  isHandledAsk,
  callCountryOf,
  countryNameOfCode,
  customerCountryOf,
  customerNameOf,
  customerViewOf,
  fallbackRingTo,
  functionUrl,
  hangupTwiml,
  identityFromTwilio,
  maxSecondsFor,
  minutesLeftToday,
  minutesOf,
  maskedLast4,
  phoneE164Of,
  rejectTwiml,
  secondsLeftToday,
  signedUrlCandidates,
  twilioRequestSigned,
  twilioSignatureValid,
  usFallbackPhone,
  usageDocId,
  voicePathFor,
  xmlEscape,
  createLaawolCallsHandlers,
};
