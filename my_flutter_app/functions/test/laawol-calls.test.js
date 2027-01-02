"use strict";

// Calls through Laawol (docs/LAAWOL_CALLS.md): the pure helpers. The
// callables and webhooks run against the emulators in
// test/laawol-calls-callables.test.js.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");
const calls = require("../laawol_calls");

const fromB64 = (part) => JSON.parse(Buffer.from(part, "base64url")
    .toString("utf8"));

describe("buildVoiceAccessToken", () => {
  const args = {accountSid: "AC" + "0".repeat(32),
    apiKeySid: "SK" + "1".repeat(32), apiKeySecret: "test-secret",
    appSid: "AP" + "2".repeat(32), identity: "c_uid123", ttlSeconds: 600,
    nowSeconds: 1767000000};

  it("is an HS256 JWT with Twilio's header and grants", () => {
    const token = calls.buildVoiceAccessToken(args);
    const [h, p, s] = token.split(".");
    assert.deepEqual(fromB64(h),
        {typ: "JWT", alg: "HS256", cty: "twilio-fpa;v=1"});
    assert.deepEqual(fromB64(p), {
      jti: `${args.apiKeySid}-1767000000`,
      iss: args.apiKeySid,
      sub: args.accountSid,
      iat: 1767000000,
      exp: 1767000600,
      grants: {identity: "c_uid123",
        voice: {outgoing: {application_sid: args.appSid}}},
    });
    const wanted = crypto.createHmac("sha256", "test-secret")
        .update(`${h}.${p}`).digest("base64url");
    assert.equal(s, wanted);
    assert.doesNotMatch(token, /[=+/]/);
  });

  it("a different secret signs differently", () => {
    const a = calls.buildVoiceAccessToken(args).split(".")[2];
    const b = calls.buildVoiceAccessToken({...args, apiKeySecret: "other"})
        .split(".")[2];
    assert.notEqual(a, b);
  });

  it("defaults to now and the 600 s life", () => {
    const before = Math.floor(Date.now() / 1000);
    const {ttlSeconds, nowSeconds, ...rest} = args;
    assert.ok(ttlSeconds && nowSeconds);
    const payload = fromB64(calls.buildVoiceAccessToken(rest).split(".")[1]);
    assert.ok(payload.iat >= before && payload.iat <= before + 2);
    assert.equal(payload.exp - payload.iat, calls.TOKEN_TTL_SECONDS);
    assert.equal(calls.TOKEN_TTL_SECONDS, 600);
  });
});

describe("identities", () => {
  it("c_ + uid, read back from Twilio's From", () => {
    assert.equal(calls.callIdentity("abc"), "c_abc");
    assert.equal(calls.identityFromTwilio("client:c_abc"), "c_abc");
    assert.equal(calls.identityFromTwilio("+15555550100"), "");
    assert.equal(calls.identityFromTwilio(undefined), "");
  });
});

describe("TwiML", () => {
  it("dials the company with every value escaped", () => {
    const xml = calls.buildDialTwiml({callerId: "+15555550100",
      businessE164: "+15555550199", timeLimitSeconds: 900,
      actionUrl: "https://x.test/laawolCallStatus?callId=a&b=<c>",
      whisperUrl: "https://x.test/laawolCallWhisper?callId=\"q\""});
    assert.equal(xml,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response>" +
        "<Dial callerId=\"+15555550100\" timeLimit=\"900\" timeout=\"18\" " +
        "answerOnBridge=\"true\" " +
        "action=\"https://x.test/laawolCallStatus?callId=a&amp;b=&lt;c&gt;\"" +
        " method=\"POST\"><Number " +
        "url=\"https://x.test/laawolCallWhisper?callId=&quot;q&quot;\" " +
        "method=\"POST\">+15555550199</Number></Dial></Response>");
  });

  it("never lets a value break out of its attribute", () => {
    const xml = calls.buildDialTwiml({callerId: "\"><Hangup/><x a=\"",
      businessE164: "</Number><Play>evil</Play>", timeLimitSeconds: 60,
      actionUrl: "a", whisperUrl: "b"});
    assert.doesNotMatch(xml, /<Hangup|<Play/);
    assert.equal(calls.xmlEscape("a'b&"), "a&apos;b&amp;");
  });

  it("the whisper is one sentence for the company and country", () => {
    assert.equal(calls.buildWhisperTwiml({businessName: "Nensona Auto Sales",
      customerCountry: "Guinea"}),
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response>" +
        "<Play>https://laawoldigital.com/call-voice/sarah/nensona-guinea.mp3" +
        "</Play></Response>");
    const url = (call) => calls.whisperClipUrl(call).split("/").pop();
    assert.equal(url({businessName: "Keren", customerCountry: "Atlantis <x>"}),
        "keren.mp3");
    assert.equal(url(), "generic.mp3");
    assert.equal(url({businessId: "landa_shipping"}), "landa.mp3");
    assert.equal(url({businessName: "L&A Shipping",
      customerCountry: "Côte d’Ivoire"}), "landa-ivory-coast.mp3");
    assert.equal(url({businessName: "Keetah Wayz Logistics",
      customerCountry: " United States "}), "keetah-united-states.mp3");
    assert.equal(url({businessName: "SANGOUYA LLC"}), "sangouya.mp3");
    assert.equal(url({businessName: "Other Co", customerCountry: "Gambie"}),
        "generic-gambia.mp3");
    // Every clip a call can ask for exists in public_site/call-voice/sarah/.
    const fs = require("node:fs");
    const path = require("node:path");
    const dir = path.join(__dirname, "../../../public_site/call-voice/sarah");
    for (const businessName of ["Nensona", "Keren", "Keetah", "Landa",
      "Sangouya", ""]) {
      for (const customerCountry of ["Guinea", "Senegal", "Sierra Leone",
        "Ivory Coast", "Mali", "Gambia", "Liberia", "Ghana", "Nigeria",
        "Cameroon", "Burkina Faso", "United States", "Canada", "France",
        ""]) {
        const file = url({businessName, customerCountry});
        assert.ok(fs.existsSync(path.join(dir, file)), file);
      }
    }
    assert.match(calls.rejectTwiml(), /<Response><Reject\/><\/Response>$/);
    assert.match(calls.hangupTwiml(), /<Response><Hangup\/><\/Response>$/);
  });
});

describe("twilioSignatureValid", () => {
  // Twilio's own documented example (the same one test/sms-fallback.test.js
  // checks: the calls reuse that function).
  const args = {authToken: "12345",
    url: "https://mycompany.com/myapp.php?foo=1&bar=2",
    params: {CallSid: "CA1234567890ABCDE", Caller: "+14158675309",
      Digits: "1234", From: "+14158675309", To: "+18005551212"},
    signature: "RSOYDt4T1cUTdK1PDd93/VVr8B8="};

  it("believes Twilio's documented example", () => {
    assert.equal(calls.twilioSignatureValid(args), true);
  });

  it("refuses anything tampered with", () => {
    for (const wrong of [{signature: ""}, {signature: "x"},
      {signature: undefined}, {authToken: "12346"}, {authToken: ""},
      {url: "https://mycompany.com/myapp.php?foo=1&bar=3"},
      {params: {...args.params, Digits: "1"}},
      {params: {...args.params, Extra: "1"}}]) {
      assert.equal(calls.twilioSignatureValid({...args, ...wrong}), false);
    }
  });

  it("any candidate URL may carry it", () => {
    assert.equal(calls.twilioRequestSigned({...args,
      urls: ["https://other.test/", args.url]}), true);
    assert.equal(calls.twilioRequestSigned({...args,
      urls: ["https://other.test/"]}), false);
    assert.equal(calls.twilioRequestSigned({...args, urls: []}), false);
  });

  it("a self-made signature over the calls' own fields", () => {
    const url = calls.functionUrl("demo-x", "laawolCallStatus") +
      "?callId=abc";
    const params = {DialCallStatus: "completed", DialCallDuration: "42",
      CallSid: "CA1"};
    const signed = Object.keys(params).sort()
        .reduce((all, k) => all + k + params[k], url);
    const signature = crypto.createHmac("sha1", "tok").update(signed)
        .digest("base64");
    assert.equal(calls.twilioSignatureValid({authToken: "tok", url, params,
      signature}), true);
    assert.equal(calls.twilioSignatureValid({authToken: "tok", url,
      params: {...params, DialCallDuration: "900"}, signature}), false);
  });
});

describe("the addresses Twilio signs", () => {
  it("canonical cloudfunctions.net first, then the request's own", () => {
    assert.equal(calls.functionUrl("demo-x", "laawolCallTwiml"),
        "https://us-central1-demo-x.cloudfunctions.net/laawolCallTwiml");
    const req = {originalUrl: "/?callId=abc",
      headers: {"x-forwarded-host": "us-central1-demo-x.cloudfunctions.net"}};
    assert.deepEqual(calls.signedUrlCandidates(req, "demo-x",
        "laawolCallStatus"), [
      "https://us-central1-demo-x.cloudfunctions.net/laawolCallStatus" +
        "?callId=abc",
      "https://us-central1-demo-x.cloudfunctions.net/?callId=abc",
    ]);
    const run = {originalUrl: "/", get: (k) => (k === "host" ?
      "laawolcalltwiml-abc-uc.a.run.app" : undefined)};
    assert.deepEqual(calls.signedUrlCandidates(run, "demo-x",
        "laawolCallTwiml"), [
      "https://us-central1-demo-x.cloudfunctions.net/laawolCallTwiml",
      "https://laawolcalltwiml-abc-uc.a.run.app/",
      "https://laawolcalltwiml-abc-uc.a.run.app/laawolCallTwiml",
    ]);
  });
});

describe("callOutcome", () => {
  it("answered only when completed with talk time", () => {
    assert.equal(calls.callOutcome("completed", "12"), "answered");
    assert.equal(calls.callOutcome("completed", 1), "answered");
    assert.equal(calls.callOutcome("answered", 30), "answered");
    for (const [status, seconds] of [["completed", 0], ["completed", ""],
      ["busy", 0], ["no-answer", 0], ["failed", 0], ["canceled", 0],
      ["busy", 30], ["", 10], [undefined, undefined]]) {
      assert.equal(calls.callOutcome(status, seconds), "missed",
          `${status} ${seconds}`);
    }
  });
});

describe("free minutes", () => {
  it("minutes and seconds left, never negative", () => {
    assert.equal(calls.minutesLeftToday(0, 30), 30);
    assert.equal(calls.minutesLeftToday(61, 30), 28);
    assert.equal(calls.minutesLeftToday(1800, 30), 0);
    assert.equal(calls.minutesLeftToday(5000, 30), 0);
    assert.equal(calls.minutesLeftToday(undefined, 30), 30);
    assert.equal(calls.secondsLeftToday(1750, 30), 50);
    assert.equal(calls.minutesLeftToday(1750, 30), 0);
  });

  it("the longest call is the smaller of the cap and what is left", () => {
    assert.equal(calls.maxSecondsFor(15, 1800), 900);
    assert.equal(calls.maxSecondsFor(15, 300), 300);
  });

  it("the day is New York's", () => {
    // 2026-12-30 03:30 UTC is still 12/29 in New York.
    const late = Date.UTC(2026, 11, 30, 3, 30);
    assert.equal(calls.usageDocId("u1", late), "u1_2026-12-29");
    const morning = Date.UTC(2026, 11, 30, 5, 30);
    assert.equal(calls.usageDocId("u1", morning), "u1_2026-12-30");
    // Summer time: UTC-4.
    assert.equal(calls.usageDocId("u1", Date.UTC(2026, 6, 4, 3, 59)),
        "u1_2026-07-03");
    assert.equal(calls.usageDocId("u1", Date.UTC(2026, 6, 4, 4, 0)),
        "u1_2026-07-04");
  });
});

describe("the switch", () => {
  it("off unless enabled is exactly true; defaults 30 / 15", () => {
    for (const data of [null, undefined, {}, {enabled: "true"},
      {enabled: 1}, {enabled: false}]) {
      assert.equal(calls.callsSwitchOf(data).enabled, false);
    }
    assert.deepEqual(calls.callsSwitchOf({enabled: true}),
        {enabled: true, testUids: [], testRingTo: "", fallbackPhone: "",
          dailyMinutesPerCustomer: 30, maxCallMinutes: 15});
    assert.deepEqual(calls.callsSwitchOf({enabled: true,
      dailyMinutesPerCustomer: 10, maxCallMinutes: -1}),
    {enabled: true, testUids: [], testRingTo: "", fallbackPhone: "",
      dailyMinutesPerCustomer: 10, maxCallMinutes: 15});
  });

  it("test mode: account list + a +E.164 phone only", () => {
    const row = calls.callsSwitchOf({testUids: [" a ", "", 3, null],
      testRingTo: "+19175550100"});
    assert.deepEqual(row.testUids, ["a", "3"]);
    assert.equal(row.testRingTo, "+19175550100");
    assert.equal(row.enabled, false);
    assert.equal(calls.callsSwitchOf({testRingTo: "9175550100"}).testRingTo,
        "");
  });
});

describe("who called", () => {
  it("country: the ask's from-country, then the profile's, then none", () => {
    assert.equal(calls.customerCountryOf({originCountryName: "Guinea"},
        {homeCountryId: "SN"}), "Guinea");
    assert.equal(calls.customerCountryOf({destinationCountryName: "Mali"},
        {homeCountryId: "GN"}), "Guinea");
    assert.equal(calls.customerCountryOf(null, {homeCountryId: "ci"}),
        "Côte d'Ivoire");
    assert.equal(calls.customerCountryOf(null, {}), "");
    assert.equal(calls.countryNameOfCode("ZZ"), "");
  });

  it("name from the profile, phone as E.164", () => {
    assert.equal(calls.customerNameOf({fullName: " Fatou Diallo "}, null),
        "Fatou Diallo");
    assert.equal(calls.customerNameOf({}, {token: {name: "Awa"}}), "Awa");
    assert.equal(calls.phoneE164Of("+224620000000"), "+224620000000");
    assert.equal(calls.phoneE164Of("(555) 555-0100"), "+15555550100");
    assert.equal(calls.phoneE164Of("12345"), "");
    assert.equal(calls.phoneE164Of("+1 555"), "");
    assert.equal(calls.phoneE164Of(""), "");
  });
});

describe("the staff push", () => {
  const call = {customerName: "Fatou", customerCountry: "Guinea",
    customerPhone: "+15555550100", seconds: 245};
  it("answered, missed and voice in English and French", () => {
    assert.deepEqual(calls.callPushWords("answered", call, "en"), {
      title: "Fatou called you (4 min)",
      body: "Found you on Laawol · Guinea · +15555550100"});
    assert.equal(calls.callPushWords("answered", call, "fr").title,
        "Fatou vous a appelé (4 min)");
    assert.equal(calls.callPushWords("missed", call, "en").title,
        "Missed call: Fatou");
    assert.equal(calls.callPushWords("missed", call, "fr").title,
        "Appel manqué : Fatou");
    assert.equal(calls.callPushWords("voice", call, "en").title,
        "Voice message from Fatou");
    assert.equal(calls.callPushWords("voice", call, "fr").title,
        "Message vocal de Fatou");
    assert.equal(calls.callPushWords("missed", call, "fr").body,
        "Vous a trouvé sur Laawol · Guinea · +15555550100");
  });
  it("a short call is 1 min; no name still reads", () => {
    assert.equal(calls.minutesOf(5), 1);
    assert.equal(calls.minutesOf(0), 0);
    assert.equal(calls.callPushWords("missed", {}, "en").title,
        "Missed call: A customer");
    assert.equal(calls.callPushWords("missed", {}, "en").body,
        "Found you on Laawol");
  });
});

describe("voice message path", () => {
  it("only a file right in the call's own folder", () => {
    assert.equal(calls.voicePathFor("c1", "laawolCalls/c1/voice.m4a"),
        "laawolCalls/c1/voice.m4a");
    for (const bad of ["laawolCalls/c2/voice.m4a", "laawolCalls/c1/",
      "laawolCalls/c1/a/b.m4a", "laawolCalls/c1/../c2/voice.m4a",
      "laawolCalls/c1/..", "other/c1/voice.m4a", "", undefined]) {
      assert.equal(calls.voicePathFor("c1", bad), "", String(bad));
    }
    assert.equal(calls.voicePathFor("", "laawolCalls//voice.m4a"), "");
  });
});

describe("wiring", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
      "utf8");
  const block = (name) => {
    const start = source.indexOf(`exports.${name} = `);
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf("\n\n", start));
  };
  it("the new secrets go only to the call functions", () => {
    for (const name of ["TWILIO_API_KEY_SID", "TWILIO_API_KEY_SECRET",
      "TWILIO_TWIML_APP_SID", "TWILIO_VOICE_CALLER_ID"]) {
      assert.match(source, new RegExp(`defineSecret\\("${name}"\\)`));
    }
    for (const handle of ["twilioApiKeySid", "twilioApiKeySecret",
      "twilioTwimlAppSid", "twilioVoiceCallerId"]) {
      const uses = source.split(handle).length - 1;
      // The definition, the twilio() reader and the secret list.
      assert.ok(uses <= 4, `${handle} used ${uses} times`);
    }
    for (const name of ["startLaawolCall", "startCustomerCall"]) {
      assert.match(block(name), /secrets: LAAWOL_CALL_START_SECRETS/);
      assert.match(block(name), /maxInstances: 1/);
    }
    for (const name of ["laawolCallTwiml", "laawolCallWhisper",
      "laawolCallStatus"]) {
      assert.match(block(name), /onRequest\(/);
      assert.match(block(name), /secrets: LAAWOL_CALL_WEBHOOK_SECRETS/);
    }
    for (const name of ["logBusinessContactTap", "attachLaawolCallVoice",
      "getLaawolCall", "listLaawolCalls"]) {
      assert.doesNotMatch(block(name), /secrets:/);
    }
  });
  it("both customer payloads carry callsEnabled", () => {
    assert.match(source, /callsEnabled: await laawolCalls\.callsEnabledFor/);
    assert.match(source, new RegExp(
        "const callsEnabled = await laawolCalls\\.callsEnabledFor\\(" +
        "signedIn,\\s*request\\.auth\\?\\.uid\\)"));
    assert.match(source, /page\.ask\?\.phonesForAccount === true/);
  });
});

// One number per country (docs/LAAWOL_CALLS.md): a call rings the number
// for the customer's country.
describe("which number a call rings", () => {
  const KEREN = {status: "approved", phone: "(914) 598-9154",
    countryPhones: {"guinea": "+13475628973", "c-te-d-ivoire": "+19293711987"}};

  it("the ask's country first, then the countryId sent, then none", () => {
    assert.deepEqual(calls.callCountryOf({destinationCountryId: "guinea",
      destinationCountryName: "Guinea"}, {countryId: "c-te-d-ivoire"}),
    {id: "guinea", name: "Guinea"});
    assert.deepEqual(calls.callCountryOf({direction: "to_us",
      originCountryId: "guinea", destinationCountryId: "united-states"}, {}),
    {id: "guinea", name: ""});
    assert.deepEqual(calls.callCountryOf(null, {countryId: "c-te-d-ivoire"}),
        {id: "c-te-d-ivoire", name: ""});
    assert.deepEqual(calls.callCountryOf({}, {countryId: "gn"}),
        {id: "gn", name: ""}, "an ask with no country");
    assert.equal(calls.callCountryOf(null, {}), null);
    assert.equal(calls.callCountryOf(null, null), null);
  });

  it("rings the country's number, else the main phone, as +E.164", () => {
    const ring = (ask, data) => calls.businessRingTo(KEREN,
        calls.callCountryOf(ask, data));
    assert.equal(ring({destinationCountryName: "Guinea"}, {}), "+13475628973");
    assert.equal(ring(null, {countryId: "c-te-d-ivoire"}), "+19293711987");
    assert.equal(ring(null, {countryId: "ci"}), "+19293711987");
    assert.equal(ring(null, {countryId: "senegal"}), "+19145989154");
    assert.equal(ring(null, {}), "+19145989154");
    assert.equal(calls.businessRingTo(null, null), "");
    assert.equal(calls.businessRingTo({phone: ""}, null), "");
  });
});

// No answer -> Laawol (docs/LAAWOL_CALLS.md): a company that does not
// answer in 18 s hands the call to platformConfig/calls.fallbackPhone.
describe("no answer -> Laawol: the pure part", () => {
  const OWN = "+19175550123";
  const missed = {fallbackPhone: OWN, businessE164: "+19145989154",
    dialCallStatus: "no-answer", dialSeconds: "0", callStatus: "in-progress"};

  it("only a US +1 number is a fallback phone", () => {
    assert.equal(calls.usFallbackPhone("+1 (917) 555-0123"), OWN);
    for (const bad of ["", null, undefined, "9175550123", "+19175550",
      "+224621000000", "+33612345678", "+10175550123", "+19171550123",
      "tel:+19175550123", 19175550123]) {
      assert.equal(calls.usFallbackPhone(bad), "", String(bad));
    }
    assert.equal(calls.callsSwitchOf({fallbackPhone: OWN}).fallbackPhone,
        OWN);
    assert.equal(calls.callsSwitchOf({fallbackPhone: "+224621000000"})
        .fallbackPhone, "");
    assert.equal(calls.maskedLast4(OWN), "\u20260123");
    assert.equal(calls.maskedLast4("12"), "");
  });

  it("rings the fallback for busy / no-answer / failed / completed 0 s",
      () => {
        for (const [dialCallStatus, dialSeconds] of [["no-answer", "0"],
          ["busy", "0"], ["failed", ""], ["completed", "0"],
          ["NO-ANSWER", undefined]]) {
          assert.equal(calls.fallbackRingTo({...missed, dialCallStatus,
            dialSeconds}), OWN, dialCallStatus);
        }
        // Twilio's CallStatus may say the customer's leg still rings.
        assert.equal(calls.fallbackRingTo({...missed, callStatus: "ringing"}),
            OWN);
        assert.equal(calls.fallbackRingTo({...missed, callStatus: undefined}),
            OWN);
      });

  it("never when unset, invalid, the same number, answered, the customer " +
      "hung up, or already tried", () => {
    const none = (change) => assert.equal(calls.fallbackRingTo({...missed,
      ...change}), "", JSON.stringify(change));
    none({fallbackPhone: ""});
    none({fallbackPhone: undefined});
    none({fallbackPhone: "+224621000000"});
    none({fallbackPhone: "9175550123"});
    none({businessE164: OWN});
    none({dialCallStatus: "completed", dialSeconds: "40"});
    none({dialCallStatus: "answered", dialSeconds: "40"});
    none({dialCallStatus: "canceled"});
    none({dialCallStatus: ""});
    none({callStatus: "completed"});
    none({callStatus: "canceled"});
    none({stage: calls.STAGE_FALLBACK});
    none({tried: true});
    assert.equal(calls.fallbackRingTo(), "");
  });

  it("the company rings 18 s, the fallback 25 s", () => {
    assert.equal(calls.BUSINESS_RING_SECONDS, 18);
    assert.equal(calls.FALLBACK_RING_SECONDS, 25);
    const args = {callerId: "+18885550100", businessE164: OWN,
      timeLimitSeconds: 900, actionUrl: "a", whisperUrl: "w"};
    assert.match(calls.buildDialTwiml(args), / timeout="18" /);
    assert.match(calls.buildDialTwiml({...args, timeoutSeconds: 25}),
        / timeout="25" /);
  });

  it("the customer sees a normal end when the fallback answered", () => {
    assert.deepEqual(calls.customerViewOf({status: "missed", seconds: 0,
      fallback: {outcome: "answered", seconds: 95}}),
    {status: "answered", seconds: 95});
    assert.deepEqual(calls.customerViewOf({status: "missed",
      fallback: {outcome: "ringing", seconds: 0}}),
    {status: "ringing", seconds: 0});
    assert.deepEqual(calls.customerViewOf({status: "missed",
      fallback: {outcome: "missed", seconds: 0}}),
    {status: "missed", seconds: 0});
    assert.deepEqual(calls.customerViewOf({status: "missed", seconds: 0}),
        {status: "missed", seconds: 0});
    assert.deepEqual(calls.customerViewOf({status: "answered", seconds: 30}),
        {status: "answered", seconds: 30});
  });
});

// The webhook itself, on an in-memory Firestore (the emulator suite covers
// the rest of the handler).
describe("no answer -> Laawol: laawolCallStatus", () => {
  const AUTH_TOKEN = "test-auth-token-0123456789abcdef";
  const PROJECT = "demo-calls";
  const OWN = "+19175550123";

  /**
   * @param {object} switchDoc platformConfig/calls.
   * @return {object} {handlers, docs, pushes}.
   */
  function world(switchDoc) {
    const docs = new Map();
    docs.set("platformConfig/calls", switchDoc);
    const pushes = [];
    const apply = (key, data, merge) => {
      const old = docs.get(key) || {};
      const next = merge ? {...old} : {};
      for (const [k, v] of Object.entries(data)) {
        next[k] = v && v.__inc !== undefined ? (Number(old[k]) || 0) +
          v.__inc : v;
      }
      docs.set(key, next);
    };
    const refOf = (key) => ({
      key,
      get: async () => ({exists: docs.has(key), data: () => docs.get(key)}),
    });
    const db = {
      collection: (name) => ({doc: (id) => refOf(`${name}/${id}`)}),
      runTransaction: async (fn) => fn({
        get: (ref) => ref.get(),
        update: (ref, data) => apply(ref.key, data, true),
        set: (ref, data, opts) => apply(ref.key, data, opts?.merge === true),
      }),
    };
    const handlers = calls.createLaawolCallsHandlers({
      admin: {firestore: () => db},
      HttpsError: class extends Error {},
      logger: {warn: () => {}},
      FieldValue: {serverTimestamp: () => "ts",
        increment: (n) => ({__inc: n})},
      staffOf: async () => new Map([["owner", {id: "owner"}]]),
      notify: async (payload) => pushes.push(payload),
      recipientLanguage: () => "en",
      relatedRecordFields: () => ({}),
      requireBusinessPermission: async (uid) => {
        if (uid !== "owner") throw new Error("not staff");
      },
      staffSection: "containers",
      twilio: () => ({authToken: AUTH_TOKEN, callerId: "+18885550100"}),
      project: () => PROJECT,
      nowMs: () => Date.UTC(2026, 11, 30, 17, 0),
    });
    return {handlers, docs, pushes};
  }

  const sign = (url, params) => crypto.createHmac("sha1", AUTH_TOKEN)
      .update(Object.keys(params).sort().reduce((all, k) =>
        all + k + params[k], url)).digest("base64");

  async function report(handlers, params, query) {
    const url = calls.functionUrl(PROJECT, "laawolCallStatus") + query;
    const res = {statusCode: 0, body: "", headers: {}};
    res.set = (k, v) => {
      res.headers[k.toLowerCase()] = v;
      return res;
    };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.send = (body) => {
      res.body = body;
      return res;
    };
    const search = new URLSearchParams(query.replace(/^\?/, ""));
    await handlers.laawolCallStatus({method: "POST", body: params,
      query: Object.fromEntries(search.entries()),
      headers: {"x-twilio-signature": sign(url, params)},
      originalUrl: `/${query}`}, res);
    return res;
  }

  const ringing = (docs, extra = {}) => docs.set("laawolCalls/c1", {
    customerUid: "u1", customerName: "Fatou", businessId: "keren",
    businessName: "Keren Auto Sales", businessPhoneE164: "+13475628973",
    status: "ringing", seconds: 0, maxSeconds: 900,
    createdAtMs: Date.UTC(2026, 11, 30, 16, 59), ...extra});
  const usage = (docs) => docs.get("laawolCallUsage/u1_2026-12-30");
  const noAnswer = {DialCallStatus: "no-answer", DialCallDuration: "0",
    CallStatus: "in-progress", CallSid: "CA1"};

  it("missed company -> rings the owner once, with the same whisper; " +
      "his minutes count; the customer sees a normal end", async () => {
    const {handlers, docs, pushes} = world({enabled: true,
      fallbackPhone: OWN});
    ringing(docs);
    const first = await report(handlers, noAnswer, "?callId=c1");
    assert.equal(first.statusCode, 200);
    const base = `https://us-central1-${PROJECT}.cloudfunctions.net`;
    assert.equal(first.body, calls.buildDialTwiml({
      callerId: "+18885550100", businessE164: OWN, timeLimitSeconds: 900,
      timeoutSeconds: 25,
      actionUrl: `${base}/laawolCallStatus?callId=c1&stage=fallback`,
      whisperUrl: `${base}/laawolCallWhisper?callId=c1`}));
    assert.match(first.body, /callId=c1&amp;stage=fallback/);
    let row = docs.get("laawolCalls/c1");
    // The company keeps its missed call and its push.
    assert.equal(row.status, "missed");
    assert.equal(row.seconds, 0);
    assert.deepEqual(row.fallback, {to: "\u20260123", outcome: "ringing",
      seconds: 0, startedAtMs: Date.UTC(2026, 11, 30, 17, 0)});
    assert.equal(pushes.length, 1);
    assert.equal(pushes[0].title, "Missed call: Fatou");
    assert.equal(calls.customerViewOf(row).status, "ringing");

    // A repeated company report rings no one again.
    const again = await report(handlers, noAnswer, "?callId=c1");
    assert.match(again.body, /<Response><Hangup\/><\/Response>$/);
    assert.equal(pushes.length, 1);

    // The owner talks 95 s: counted on the customer's day, no new push.
    const answered = {DialCallStatus: "completed", DialCallDuration: "95",
      CallStatus: "in-progress", CallSid: "CA1"};
    const second = await report(handlers, answered,
        "?callId=c1&stage=fallback");
    assert.equal(second.statusCode, 200);
    assert.match(second.body, /<Response><Hangup\/><\/Response>$/);
    row = docs.get("laawolCalls/c1");
    assert.equal(row.status, "missed");
    assert.equal(row.fallback.outcome, "answered");
    assert.equal(row.fallback.seconds, 95);
    assert.equal(row.fallback.to, "\u20260123");
    assert.equal(usage(docs).secondsUsed, 95);
    assert.equal(pushes.length, 1);
    assert.deepEqual(calls.customerViewOf(row),
        {status: "answered", seconds: 95});

    // Twilio retrying the fallback report counts nothing twice.
    await report(handlers, answered, "?callId=c1&stage=fallback");
    assert.equal(usage(docs).secondsUsed, 95);

    // The customer's screen reads a normal end; the company, its miss.
    assert.deepEqual(await handlers.getLaawolCall({auth: {uid: "u1"},
      data: {callId: "c1"}}),
    {status: "answered", seconds: 95, businessName: "Keren Auto Sales"});
    assert.deepEqual(await handlers.getLaawolCall({auth: {uid: "owner"},
      data: {callId: "c1"}}),
    {status: "missed", seconds: 0, businessName: "Keren Auto Sales"});
  });

  it("the fallback leg not answered: missed for all, no dial", async () => {
    const {handlers, docs} = world({enabled: true, fallbackPhone: OWN});
    ringing(docs);
    await report(handlers, noAnswer, "?callId=c1");
    const res = await report(handlers, {...noAnswer,
      DialCallStatus: "no-answer"}, "?callId=c1&stage=fallback");
    assert.doesNotMatch(res.body, /<Dial/);
    const row = docs.get("laawolCalls/c1");
    assert.equal(row.fallback.outcome, "missed");
    assert.equal(calls.customerViewOf(row).status, "missed");
    assert.equal(usage(docs), undefined);
  });

  it("time limit = what is left of the call's maxSeconds", async () => {
    const {handlers, docs} = world({enabled: true, fallbackPhone: OWN});
    ringing(docs, {maxSeconds: 420});
    const res = await report(handlers, noAnswer, "?callId=c1");
    assert.match(res.body, /timeLimit="420" timeout="25"/);
  });

  it("today's hang-up when unset, invalid, the company's own number, or " +
      "the customer left", async () => {
    for (const [switchDoc, extra, params] of [
      [{enabled: true}, {}, noAnswer],
      [{enabled: true, fallbackPhone: "+224621000000"}, {}, noAnswer],
      [{enabled: true, fallbackPhone: OWN}, {businessPhoneE164: OWN},
        noAnswer],
      [{enabled: true, fallbackPhone: OWN}, {},
        {...noAnswer, CallStatus: "completed", DialCallStatus: "canceled"}],
      [{enabled: true, fallbackPhone: OWN}, {},
        {DialCallStatus: "completed", DialCallDuration: "60",
          CallStatus: "in-progress"}],
    ]) {
      const {handlers, docs, pushes} = world(switchDoc);
      ringing(docs, extra);
      const res = await report(handlers, params, "?callId=c1");
      assert.match(res.body, /<Response><Hangup\/><\/Response>$/,
          JSON.stringify(switchDoc));
      assert.equal(docs.get("laawolCalls/c1").fallback, undefined);
      assert.equal(pushes.length, 1);
    }
  });

  it("a fallback report for a call that never rang the owner is ignored",
      async () => {
        const {handlers, docs} = world({enabled: true, fallbackPhone: OWN});
        ringing(docs);
        const res = await report(handlers, {DialCallStatus: "completed",
          DialCallDuration: "300"}, "?callId=c1&stage=fallback");
        assert.match(res.body, /<Hangup\/>/);
        assert.equal(docs.get("laawolCalls/c1").status, "ringing");
        assert.equal(usage(docs), undefined);
      });

  it("the signature covers the stage", async () => {
    const {handlers, docs} = world({enabled: true, fallbackPhone: OWN});
    ringing(docs);
    const url = calls.functionUrl(PROJECT, "laawolCallStatus") + "?callId=c1";
    const res = {status(code) {
      this.statusCode = code;
      return this;
    }, send() {
      return this;
    }, set() {
      return this;
    }};
    // Signed without the stage, sent with it: refused.
    await handlers.laawolCallStatus({method: "POST", body: noAnswer,
      query: {callId: "c1", stage: "fallback"},
      headers: {"x-twilio-signature": sign(url, noAnswer)},
      originalUrl: "/?callId=c1&stage=fallback"}, res);
    assert.equal(res.statusCode, 403);
  });
});

// Business calls the customer (docs/CALL_CUSTOMER.md): the pure part.
describe("call customer: the pure part", () => {
  const US = "+19175550111";

  it("the customer's number: request, contact, ask, verified profile", () => {
    const pick = (args) => calls.customerPhoneForCall(args);
    const askChild = {askId: "a1", sender: {name: "", phoneE164: ""}};
    assert.deepEqual(pick({request: {sender: {phoneE164: US}},
      contact: {sender: {phoneE164: "+19175550222"}}}),
    {phoneE164: US, source: "request"});
    assert.deepEqual(pick({request: {contactSealed: true,
      sender: {phoneE164: ""}}, contact: {sender: {phoneE164: US}},
    ask: {sender: {phoneE164: "+19175550333"}}}),
    {phoneE164: US, source: "contact"});
    assert.deepEqual(pick({request: askChild, contact: null,
      ask: {sender: {phoneE164: US}},
      profile: {phoneVerified: true, phone: "+19175550444"}}),
    {phoneE164: US, source: "ask"});
    // The ask is read only for an ask child.
    assert.deepEqual(pick({request: {sender: {}},
      ask: {sender: {phoneE164: US}}}), {phoneE164: "", source: ""});
    assert.deepEqual(pick({request: askChild, ask: {sender: {}},
      profile: {phoneVerified: true, phone: "(917) 555-0111"}}),
    {phoneE164: US, source: "profile"});
    assert.deepEqual(pick({request: askChild, authPhone: US}),
        {phoneE164: US, source: "profile"});
    // An unproven or guest profile phone is not the customer's.
    assert.deepEqual(pick({request: askChild,
      profile: {phoneVerified: false, phone: US}}), {phoneE164: "",
      source: ""});
    assert.deepEqual(pick({request: askChild,
      profile: {phoneVerified: true, isGuest: true, phone: US}}),
    {phoneE164: "", source: ""});
    assert.equal(calls.verifiedProfilePhone({phoneVerified: true,
      normalizedPhone: "19175550111"}), US);
    // A number that is not a number falls through to the next step.
    assert.deepEqual(pick({request: {sender: {phoneE164: "12"}},
      contact: {sender: {phoneE164: US}}}), {phoneE164: US,
      source: "contact"});
    assert.deepEqual(pick(), {phoneE164: "", source: ""});
    // International numbers are found (and refused by the callable).
    assert.equal(pick({request: {sender: {phoneE164: "+224620000000"}}})
        .phoneE164, "+224620000000");
  });

  it("the customer's account, +1 only, the business's day, 120 min", () => {
    assert.equal(calls.customerUidForCall({sender: {uid: "u1"},
      submittedByUid: "u2"}), "u1");
    assert.equal(calls.customerUidForCall({ownerUid: "u3"}), "u3");
    assert.equal(calls.customerUidForCall({sender: {}},
        {sender: {uid: "u4"}}), "u4");
    assert.equal(calls.customerUidForCall({submittedByUid: "u5"}), "u5");
    assert.equal(calls.customerUidForCall({
      submittedByUid: "whatsapp:19175550111"}), "");
    assert.equal(calls.customerUidForCall(null), "");
    assert.equal(calls.isNorthAmericanE164(US), true);
    assert.equal(calls.isNorthAmericanE164("+14165550100"), true);
    for (const bad of ["+224620000000", "+33612345678", "+1917555", "",
      "9175550111", undefined]) {
      assert.equal(calls.isNorthAmericanE164(bad), false, String(bad));
    }
    assert.equal(calls.businessUsageDocId("keren",
        Date.UTC(2026, 11, 30, 3, 30)), "b_keren_2026-12-29");
    assert.equal(calls.callsSettingsOf({enabled: true})
        .dailyMinutesPerBusiness, 120);
    assert.equal(calls.callsSettingsOf({dailyMinutesPerBusiness: 45})
        .dailyMinutesPerBusiness, 45);
    assert.equal(calls.callsSettingsOf({dailyMinutesPerBusiness: -1})
        .dailyMinutesPerBusiness, 120);
    // The customer->business switch keeps its shape.
    assert.equal("dailyMinutesPerBusiness" in calls.callsSwitchOf({}), false);
  });

  it("rings the customer 30 s, no whisper, every value escaped", () => {
    assert.equal(calls.buildCustomerDialTwiml({callerId: "+18885550100",
      customerE164: US, timeLimitSeconds: 900,
      actionUrl: "https://x.test/laawolCallStatus?callId=a&b=<c>"}),
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response>" +
        "<Dial callerId=\"+18885550100\" timeLimit=\"900\" timeout=\"30\" " +
        "answerOnBridge=\"true\" " +
        "action=\"https://x.test/laawolCallStatus?callId=a&amp;b=&lt;c&gt;\"" +
        " method=\"POST\"><Number>+19175550111</Number></Dial></Response>");
    const xml = calls.buildCustomerDialTwiml({callerId: "\"><Hangup/>",
      customerE164: "</Number><Play>x</Play>", timeLimitSeconds: 0,
      actionUrl: "a"});
    assert.doesNotMatch(xml, /<Hangup|<Play|url=/);
    assert.match(xml, /timeLimit="1"/);
  });
});

// The callable and the webhooks, on an in-memory Firestore.
describe("call customer: startCustomerCall and the webhooks", () => {
  const AUTH_TOKEN = "test-auth-token-0123456789abcdef";
  const PROJECT = "demo-calls";
  const NOW = Date.UTC(2026, 11, 30, 17, 0);
  const DAY = "2026-12-30";
  const CUSTOMER_US = "+19175550111";
  const RING_TO = "+19175550999";

  class HttpsError extends Error {
    /**
     * @param {string} code The code.
     * @param {string} message The message.
     * @param {object} details {reason}.
     */
    constructor(code, message, details) {
      super(message);
      this.code = code;
      this.details = details;
    }
  }

  /**
   * @param {object} switchDoc platformConfig/calls.
   * @return {object} {handlers, docs, pushes}.
   */
  function world(switchDoc = {enabled: true}) {
    const docs = new Map();
    if (switchDoc) docs.set("platformConfig/calls", switchDoc);
    docs.set("businesses/keren", {name: "Keren Auto Sales",
      status: "approved", phone: "+19145989154"});
    docs.set("users/staff1", {fullName: "Aminata Staff"});
    const pushes = [];
    let nextId = 0;
    const apply = (key, data, merge) => {
      const old = docs.get(key) || {};
      const next = merge ? {...old} : {};
      for (const [k, v] of Object.entries(data)) {
        next[k] = v && v.__inc !== undefined ? (Number(old[k]) || 0) +
          v.__inc : v;
      }
      docs.set(key, next);
    };
    const refOf = (key) => ({
      key,
      id: key.split("/").pop(),
      get: async () => ({exists: docs.has(key), data: () => docs.get(key),
        id: key.split("/").pop()}),
      set: async (data, opts) => apply(key, data, opts?.merge === true),
      update: async (data) => apply(key, data, true),
    });
    const db = {
      collection: (name) => ({
        doc: (id) => refOf(`${name}/${id === undefined ?
          `auto${++nextId}` : id}`),
        where: (field, op, value) => {
          const limited = {
            get: async () => {
              const rows = [...docs.entries()]
                  .filter(([k, v]) => k.startsWith(`${name}/`) &&
                    v[field] === value)
                  .sort((a, b) => b[1].createdAtMs - a[1].createdAtMs);
              return {empty: rows.length === 0,
                docs: rows.map(([k, v]) => ({id: k.split("/")[1],
                  data: () => v}))};
            },
          };
          return {orderBy: () => ({limit: () => limited}),
            limit: () => limited};
        },
      }),
      runTransaction: async (fn) => fn({
        get: (ref) => ref.get(),
        update: (ref, data) => apply(ref.key, data, true),
        set: (ref, data, opts) => apply(ref.key, data, opts?.merge === true),
      }),
    };
    const handlers = calls.createLaawolCallsHandlers({
      admin: {firestore: () => db},
      HttpsError,
      logger: {warn: () => {}},
      FieldValue: {serverTimestamp: () => "ts",
        increment: (n) => ({__inc: n})},
      staffOf: async () => new Map([["staff1", {id: "staff1"}]]),
      notify: async (payload) => pushes.push(payload),
      recipientLanguage: () => "en",
      relatedRecordFields: () => ({}),
      requireBusinessPermission: async (uid, businessId, section) => {
        assert.equal(section, "containers");
        if (!(uid === "staff1" && businessId === "keren")) {
          throw new HttpsError("permission-denied", "no");
        }
      },
      staffSection: "containers",
      enforceCallableRateLimit: async () => {},
      callerVerifiedPhone: async () => "+224620000111",
      bucket: () => ({name: "b", file: () => ({
        getMetadata: async () => [{contentType: "audio/mp4", size: 10}],
        setMetadata: async () => {}})}),
      voiceDownloadUrl: () => "",
      twilio: () => ({accountSid: "AC" + "0".repeat(32),
        authToken: AUTH_TOKEN, apiKeySid: "SK" + "1".repeat(32),
        apiKeySecret: "test-secret", appSid: "AP" + "2".repeat(32),
        callerId: "+18885550100"}),
      project: () => PROJECT,
      nowMs: () => NOW,
    });
    return {handlers, docs, pushes};
  }

  const sealed = (docs, extra = {}, phone = CUSTOMER_US) => {
    docs.set("packageRequests/r1", {businessId: "keren", status: "new",
      contactSealed: true, foundVia: "laawol",
      sender: {name: "Fatou", phoneE164: "", uid: "cust1"}, ...extra});
    docs.set("packageRequestContacts/r1", {businessId: "keren",
      sender: {phoneE164: phone}, receiver: {phoneE164: ""}});
  };
  const start = (handlers, data = {businessId: "keren", requestId: "r1"},
      uid = "staff1", token = {}) => handlers.startCustomerCall({
    auth: uid === null ? undefined : {uid, token}, data});
  const reasonOf = async (promise) => {
    try {
      await promise;
    } catch (error) {
      return `${error.code}:${error.details?.reason || ""}`;
    }
    return "no error";
  };

  it("the refusal table", async () => {
    const cases = [
      ["no auth", (d) => sealed(d), {uid: null},
        "unauthenticated:sign_in_required"],
      ["anonymous", (d) => sealed(d), {token: {firebase:
        {sign_in_provider: "anonymous"}}},
      "unauthenticated:sign_in_required"],
      ["not staff", (d) => sealed(d), {uid: "cust1"},
        "permission-denied:not_staff"],
      ["other business's staff", (d) => sealed(d),
        {data: {businessId: "other", requestId: "r1"}},
        "permission-denied:not_staff"],
      ["missing request", () => {}, {}, "not-found:request_not_found"],
      ["request of another business",
        (d) => sealed(d, {businessId: "other"}), {},
        "not-found:request_not_found"],
      ["switch off", (d) => sealed(d), {switchDoc: {enabled: false}},
        "failed-precondition:calls_off"],
      ["no switch", (d) => sealed(d), {switchDoc: null},
        "failed-precondition:calls_off"],
      ...["declined", "customer_declined", "cancelled", "expired",
        "received"].map((status) => [`closed ${status}`,
        (d) => sealed(d, {status}), {}, "failed-precondition:request_closed"]),
      ["no phone anywhere", (d) => sealed(d, {sender: {name: "Fatou"}}, ""),
        {}, "failed-precondition:no_customer_phone"],
      ["international", (d) => sealed(d, {}, "+224620000000"), {},
        "failed-precondition:international_number"],
      ["minutes used", (d) => {
        sealed(d);
        d.set(`laawolCallUsage/b_keren_${DAY}`, {secondsUsed: 120 * 60 - 30});
      }, {}, "resource-exhausted:minutes_used"],
      ["a lower daily cap", (d) => {
        sealed(d);
        d.set(`laawolCallUsage/b_keren_${DAY}`, {secondsUsed: 600});
      }, {switchDoc: {enabled: true, dailyMinutesPerBusiness: 10}},
      "resource-exhausted:minutes_used"],
    ];
    for (const [name, seed, opts, wanted] of cases) {
      const {handlers, docs} = world("switchDoc" in opts ? opts.switchDoc :
        undefined);
      seed(docs);
      const got = await reasonOf(start(handlers, opts.data,
        "uid" in opts ? opts.uid : "staff1", opts.token));
      assert.equal(got, wanted, name);
      assert.equal([...docs.keys()].some((k) => k.startsWith("laawolCalls/")),
          false, `${name}: no call saved`);
    }
  });

  it("opens all three open statuses; the cap leaves the rest of today",
      async () => {
        for (const status of ["new", "estimate_sent", "confirmed"]) {
          const {handlers, docs} = world();
          sealed(docs, {status});
          docs.set(`laawolCallUsage/b_keren_${DAY}`,
              {secondsUsed: 120 * 60 - 300});
          const out = await start(handlers);
          assert.equal(out.maxSeconds, 300, status);
        }
      });

  it("saves the call with the hidden number; returns no phone", async () => {
    const {handlers, docs} = world();
    sealed(docs);
    const out = await start(handlers);
    assert.deepEqual(Object.keys(out).sort(),
        ["callId", "identity", "maxSeconds", "token"]);
    assert.equal(out.identity, "c_staff1");
    assert.equal(out.maxSeconds, 900);
    assert.doesNotMatch(JSON.stringify(out), /9175550111/);
    const payload = JSON.parse(Buffer.from(out.token.split(".")[1],
        "base64url").toString("utf8"));
    assert.equal(payload.grants.identity, "c_staff1");
    assert.equal(payload.exp - payload.iat, 600);
    assert.deepEqual(docs.get(`laawolCalls/${out.callId}`), {
      direction: "to_customer", callerUid: "staff1",
      callerName: "Aminata Staff", businessId: "keren",
      businessName: "Keren Auto Sales", requestId: "r1", askId: null,
      customerUid: "cust1", customerName: "Fatou",
      customerPhoneE164: CUSTOMER_US, status: "starting", seconds: 0,
      maxSeconds: 900, createdAt: "ts", createdAtMs: NOW, test: false,
      // The call log's who-called-whom (docs/LAAWOL_HANDLES.md §13).
      caller: {kind: "business_staff", uid: "staff1",
        name: "Aminata Staff", businessId: "keren", phoneE164: ""},
      callee: {kind: "customer", id: "cust1", name: "Fatou",
        phoneE164: CUSTOMER_US},
      placedByUid: "staff1", placedByName: "Aminata Staff",
      requestCode: ""});
  });

  it("an ask child: the parent ask's number, no name shown", async () => {
    const {handlers, docs} = world();
    docs.set("packageRequests/r1", {businessId: "keren",
      status: "estimate_sent", askId: "ask1",
      sender: {name: "", phoneE164: ""}, submittedByUid: "cust1"});
    docs.set("packageAsks/ask1", {sender: {name: "Fatou Diallo",
      phoneE164: CUSTOMER_US, uid: "cust1"}});
    const out = await start(handlers);
    const row = docs.get(`laawolCalls/${out.callId}`);
    assert.equal(row.customerPhoneE164, CUSTOMER_US);
    assert.equal(row.askId, "ask1");
    assert.equal(row.customerName, "");
  });

  it("last resort: the customer's verified profile phone", async () => {
    const {handlers, docs} = world();
    docs.set("packageRequests/r1", {businessId: "keren", status: "new",
      askId: "ask1", sender: {name: "", phoneE164: ""},
      submittedByUid: "cust1"});
    docs.set("packageAsks/ask1", {sender: {name: "F", phoneE164: ""}});
    docs.set("users/cust1", {phoneVerified: true, phone: CUSTOMER_US});
    const out = await start(handlers);
    assert.equal(docs.get(`laawolCalls/${out.callId}`).customerPhoneE164,
        CUSTOMER_US);
    docs.set("users/cust1", {phoneVerified: false, phone: CUSTOMER_US});
    assert.equal(await reasonOf(start(handlers)),
        "failed-precondition:no_customer_phone");
  });

  it("test mode: a tester rings testRingTo, the call is a test",
      async () => {
        const {handlers, docs} = world({enabled: false, testUids: ["staff1"],
          testRingTo: RING_TO});
        sealed(docs);
        const out = await start(handlers);
        const row = docs.get(`laawolCalls/${out.callId}`);
        assert.equal(row.customerPhoneE164, RING_TO);
        assert.equal(row.test, true);
      });

  const sign = (url, params) => crypto.createHmac("sha1", AUTH_TOKEN)
      .update(Object.keys(params).sort().reduce((all, k) =>
        all + k + params[k], url)).digest("base64");
  const fakeRes = () => {
    const res = {statusCode: 0, body: ""};
    res.set = () => res;
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.send = (body) => {
      res.body = body;
      return res;
    };
    return res;
  };
  const hook = async (handlers, name, params, query) => {
    const url = calls.functionUrl(PROJECT, name) + query;
    const res = fakeRes();
    const search = new URLSearchParams(query.replace(/^\?/, ""));
    await handlers[name]({method: "POST", body: params,
      query: Object.fromEntries(search.entries()),
      headers: {"x-twilio-signature": sign(url, params)},
      originalUrl: `/${query}`}, res);
    return res;
  };

  it("TwiML: only the staff member's identity places it; rings the " +
      "customer 30 s, no whisper", async () => {
    const {handlers, docs} = world();
    sealed(docs);
    const {callId} = await start(handlers);
    const query = `?callId=${callId}`;
    // The customer's identity (customerUid) may not place it.
    const wrong = await hook(handlers, "laawolCallTwiml",
        {From: "client:c_cust1", CallSid: "CA9"}, query);
    assert.match(wrong.body, /<Reject\/>/);
    assert.equal(docs.get(`laawolCalls/${callId}`).status, "starting");
    const res = await hook(handlers, "laawolCallTwiml",
        {From: "client:c_staff1", CallSid: "CA1"}, query);
    const base = `https://us-central1-${PROJECT}.cloudfunctions.net`;
    assert.equal(res.body, calls.buildCustomerDialTwiml({
      callerId: "+18885550100", customerE164: CUSTOMER_US,
      timeLimitSeconds: 900,
      actionUrl: `${base}/laawolCallStatus?callId=${callId}`}));
    assert.doesNotMatch(res.body, /laawolCallWhisper|url=/);
    const row = docs.get(`laawolCalls/${callId}`);
    assert.equal(row.status, "ringing");
    assert.equal(row.twilioCallSid, "CA1");
    // Placed once only.
    const again = await hook(handlers, "laawolCallTwiml",
        {From: "client:c_staff1", CallSid: "CA2"}, query);
    assert.match(again.body, /<Reject\/>/);
  });

  it("status: outcome + the business's minutes; no push, no fallback, " +
      "no customer minutes", async () => {
    const {handlers, docs, pushes} = world({enabled: true,
      fallbackPhone: "+19175550123"});
    sealed(docs);
    const {callId} = await start(handlers);
    await hook(handlers, "laawolCallTwiml",
        {From: "client:c_staff1", CallSid: "CA1"}, `?callId=${callId}`);
    const answered = {DialCallStatus: "completed", DialCallDuration: "95",
      CallStatus: "in-progress", CallSid: "CA1"};
    const res = await hook(handlers, "laawolCallStatus", answered,
        `?callId=${callId}`);
    assert.match(res.body, /<Response><Hangup\/><\/Response>$/);
    const row = docs.get(`laawolCalls/${callId}`);
    assert.equal(row.status, "answered");
    assert.equal(row.seconds, 95);
    assert.equal(row.endedAtMs, NOW);
    assert.equal(row.fallback, undefined);
    assert.equal(docs.get(`laawolCallUsage/b_keren_${DAY}`).secondsUsed, 95);
    assert.equal(docs.get(`laawolCallUsage/staff1_${DAY}`), undefined);
    assert.equal(docs.get(`laawolCallUsage/cust1_${DAY}`), undefined);
    assert.equal(pushes.length, 0);
    // Twilio retrying counts nothing twice.
    await hook(handlers, "laawolCallStatus", answered, `?callId=${callId}`);
    assert.equal(docs.get(`laawolCallUsage/b_keren_${DAY}`).secondsUsed, 95);

    // Missed: no fallback leg even with a fallback phone set.
    const w2 = world({enabled: true, fallbackPhone: "+19175550123"});
    sealed(w2.docs);
    const second = await start(w2.handlers);
    await hook(w2.handlers, "laawolCallTwiml",
        {From: "client:c_staff1", CallSid: "CA3"},
        `?callId=${second.callId}`);
    const missed = await hook(w2.handlers, "laawolCallStatus",
        {DialCallStatus: "no-answer", DialCallDuration: "0",
          CallStatus: "in-progress", CallSid: "CA3"},
        `?callId=${second.callId}`);
    assert.doesNotMatch(missed.body, /<Dial/);
    assert.equal(w2.docs.get(`laawolCalls/${second.callId}`).status,
        "missed");
    assert.equal(w2.docs.get(`laawolCallUsage/b_keren_${DAY}`), undefined);
    assert.equal(w2.pushes.length, 0);
  });

  it("get: the business's staff, never the phone; list skips it",
      async () => {
        const {handlers, docs} = world();
        sealed(docs);
        const {callId} = await start(handlers);
        const got = await handlers.getLaawolCall({auth: {uid: "staff1"},
          data: {callId}});
        assert.deepEqual(got, {status: "starting", seconds: 0,
          businessName: "Keren Auto Sales", customerName: "Fatou"});
        assert.doesNotMatch(JSON.stringify(got), /9175550111/);
        // Not even the customer whose number was rung reads it.
        assert.equal(await reasonOf(handlers.getLaawolCall({
          auth: {uid: "cust1"}, data: {callId}})),
        "permission-denied:not_your_call");
        // Nor attaches a voice message to it.
        docs.set(`laawolCalls/${callId}`, {...docs.get(`laawolCalls/${callId}`),
          status: "missed"});
        assert.equal(await reasonOf(handlers.attachLaawolCallVoice({
          auth: {uid: "cust1", token: {}},
          data: {callId, storagePath: `laawolCalls/${callId}/v.m4a`}})),
        "permission-denied:not_your_call");
        // A customer's call to the business is still listed.
        docs.set("laawolCalls/in1", {businessId: "keren", customerUid: "c9",
          customerName: "Awa", customerPhone: "+19175550777",
          status: "answered", seconds: 60, createdAtMs: NOW - 1000});
        const list = await handlers.listLaawolCalls({auth: {uid: "staff1"},
          data: {businessId: "keren"}});
        assert.deepEqual(list.calls.map((c) => c.callId), ["in1"]);
        assert.doesNotMatch(JSON.stringify(list), /9175550111/);
      });

  // "Call Laawol" on a request Laawol handles (docs/LAAWOL_HANDLES.md §16):
  // the same free call, to platformConfig/laawolHandles.callPhoneE164.
  const LAAWOL_PHONE = "+13475550100";
  const ASK_TOKEN = "handledAskToken_0123456789";
  const handledAsk = (docs, extra = {}) => {
    docs.set("packageAsks/ask1", {token: ASK_TOKEN,
      sender: {uid: "cust1", name: "Fatou Diallo"}, originCountryName: "Guinea",
      handling: {by: "laawol", code: "L-ABC234"}, ...extra});
    docs.set("platformConfig/laawolHandles", {enabled: true,
      callPhoneE164: LAAWOL_PHONE});
    docs.set("users/cust1", {fullName: "Fatou Diallo"});
  };
  const callLaawol = (handlers, data = {target: "laawol",
    askToken: ASK_TOKEN}, uid = "cust1", token = {}) =>
    handlers.startLaawolCall({auth: uid === null ? undefined : {uid, token},
      data});

  it("call Laawol: the refusal table", async () => {
    const cases = [
      ["no auth", (d) => handledAsk(d), {uid: null},
        "unauthenticated:sign_in_required"],
      ["anonymous", (d) => handledAsk(d), {token: {firebase:
        {sign_in_provider: "anonymous"}}},
      "unauthenticated:sign_in_required"],
      ["switch off", (d) => handledAsk(d), {switchDoc: {enabled: false}},
        "failed-precondition:calls_off"],
      ["no token", (d) => handledAsk(d), {data: {target: "laawol"}},
        "not-found:ask_not_found"],
      ["someone else's ask", (d) => handledAsk(d), {uid: "cust2"},
        "not-found:ask_not_found"],
      ["an ask Laawol does not handle",
        (d) => handledAsk(d, {handling: null}), {},
        "not-found:ask_not_found"],
      ["no Laawol number", (d) => {
        handledAsk(d);
        d.set("platformConfig/laawolHandles", {enabled: true,
          callPhoneE164: ""});
      }, {}, "failed-precondition:no_laawol_phone"],
      ["minutes used", (d) => {
        handledAsk(d);
        d.set(`laawolCallUsage/cust1_${DAY}`, {secondsUsed: 30 * 60 - 20});
      }, {}, "resource-exhausted:minutes_used"],
    ];
    for (const [name, seed, opts, wanted] of cases) {
      const {handlers, docs} = world("switchDoc" in opts ? opts.switchDoc :
        undefined);
      seed(docs);
      const got = await reasonOf(callLaawol(handlers, opts.data,
        "uid" in opts ? opts.uid : "cust1", opts.token));
      assert.equal(got, wanted, name);
      assert.equal([...docs.keys()].some((k) => k.startsWith("laawolCalls/")),
          false, `${name}: no call saved`);
    }
  });

  it("call Laawol: saved as customer -> Laawol with the L- code; the " +
      "customer's own minutes", async () => {
    const {handlers, docs} = world();
    handledAsk(docs);
    docs.set(`laawolCallUsage/cust1_${DAY}`, {secondsUsed: 30 * 60 - 240});
    const out = await callLaawol(handlers);
    assert.equal(out.identity, "c_cust1");
    assert.ok(out.token);
    assert.equal(out.maxSeconds, 240);
    const row = docs.get(`laawolCalls/${out.callId}`);
    assert.equal(row.direction, "to_laawol");
    assert.deepEqual(row.callee, {kind: "laawol", id: "laawol",
      name: "Laawol", phoneE164: LAAWOL_PHONE});
    assert.equal(row.caller.kind, "customer");
    assert.equal(row.caller.name, "Fatou Diallo");
    assert.equal(row.businessId, "");
    assert.equal(row.businessName, "Laawol");
    assert.equal(row.businessPhoneE164, LAAWOL_PHONE);
    assert.equal(row.requestCode, "L-ABC234");
    assert.equal(row.askId, "ask1");
    assert.equal(row.customerUid, "cust1");
    assert.equal(row.customerPhoneE164, "+224620000111");
    assert.equal(row.status, "starting");
    assert.equal(row.test, false);
    // The log reads it as "Fatou D. → Laawol".
    const logRow = require("../call_log").callLogRow({id: out.callId, ...row},
        {nowMs: NOW});
    assert.equal(require("../call_log").whoText(logRow), "Fatou D. → Laawol");
    assert.equal(logRow.direction, "to_business");
    assert.equal(logRow.requestCode, "L-ABC234");
  });

  it("call Laawol: test mode rings testRingTo", async () => {
    const {handlers, docs} = world({enabled: false, testUids: ["cust1"],
      testRingTo: RING_TO});
    handledAsk(docs);
    const out = await callLaawol(handlers);
    const row = docs.get(`laawolCalls/${out.callId}`);
    assert.equal(row.businessPhoneE164, RING_TO);
    assert.equal(row.callee.phoneE164, LAAWOL_PHONE);
    assert.equal(row.test, true);
  });

  it("call Laawol: TwiML rings Laawol 30 s with the generic whisper; " +
      "status counts the customer's minutes, no push, no fallback",
  async () => {
    const {handlers, docs, pushes} = world({enabled: true,
      fallbackPhone: "+19175550123"});
    handledAsk(docs);
    const {callId} = await callLaawol(handlers);
    const query = `?callId=${callId}`;
    const wrong = await hook(handlers, "laawolCallTwiml",
        {From: "client:c_staff1", CallSid: "CA9"}, query);
    assert.match(wrong.body, /<Reject\/>/);
    const res = await hook(handlers, "laawolCallTwiml",
        {From: "client:c_cust1", CallSid: "CA1"}, query);
    const base = `https://us-central1-${PROJECT}.cloudfunctions.net`;
    assert.equal(res.body, calls.buildDialTwiml({
      callerId: "+18885550100", businessE164: LAAWOL_PHONE,
      timeLimitSeconds: 900, timeoutSeconds: 30,
      actionUrl: `${base}/laawolCallStatus${query}`,
      whisperUrl: `${base}/laawolCallWhisper${query}`}));
    const whisper = await hook(handlers, "laawolCallWhisper", {}, query);
    assert.match(whisper.body, /call-voice\/sarah\/generic-guinea\.mp3/);

    const answered = {DialCallStatus: "completed", DialCallDuration: "75",
      CallStatus: "in-progress", CallSid: "CA1"};
    const done = await hook(handlers, "laawolCallStatus", answered, query);
    assert.match(done.body, /<Response><Hangup\/><\/Response>$/);
    const row = docs.get(`laawolCalls/${callId}`);
    assert.equal(row.status, "answered");
    assert.equal(row.outcome, "answered");
    assert.equal(row.talkSeconds, 75);
    assert.equal(row.fallback, undefined);
    assert.equal(docs.get(`laawolCallUsage/cust1_${DAY}`).secondsUsed, 75);
    assert.equal(pushes.length, 0);
    await hook(handlers, "laawolCallStatus", answered, query);
    assert.equal(docs.get(`laawolCallUsage/cust1_${DAY}`).secondsUsed, 75);
    const got = await handlers.getLaawolCall({auth: {uid: "cust1"},
      data: {callId}});
    assert.deepEqual(got, {status: "answered", seconds: 75,
      businessName: "Laawol"});

    // Missed: no fallback leg, no push; a voice message pushes nobody.
    const w2 = world({enabled: true, fallbackPhone: "+19175550123"});
    handledAsk(w2.docs);
    const second = await callLaawol(w2.handlers);
    const q2 = `?callId=${second.callId}`;
    await hook(w2.handlers, "laawolCallTwiml",
        {From: "client:c_cust1", CallSid: "CA3"}, q2);
    const missed = await hook(w2.handlers, "laawolCallStatus",
        {DialCallStatus: "no-answer", DialCallDuration: "0",
          CallStatus: "in-progress", CallSid: "CA3"}, q2);
    assert.doesNotMatch(missed.body, /<Dial/);
    assert.equal(w2.docs.get(`laawolCalls/${second.callId}`).status,
        "missed");
    await w2.handlers.attachLaawolCallVoice({auth: {uid: "cust1", token: {}},
      data: {callId: second.callId,
        storagePath: `laawolCalls/${second.callId}/voice.m4a`}});
    assert.ok(w2.docs.get(`laawolCalls/${second.callId}`).voiceMessagePath);
    assert.equal(w2.pushes.length, 0);
    // No company's staff reads it.
    assert.equal(await reasonOf(w2.handlers.getLaawolCall({
      auth: {uid: "staff1"}, data: {callId: second.callId}})),
    "permission-denied:not_your_call");
  });

  it("laawolRingTo / isHandledAsk", () => {
    assert.equal(calls.laawolRingTo({callPhoneE164: "+1 (347) 555-0100"}),
        "+13475550100");
    assert.equal(calls.laawolRingTo({callPhoneE164: "12345"}), "");
    assert.equal(calls.laawolRingTo(null), "");
    assert.equal(calls.isHandledAsk({handling: {by: "laawol"}}), true);
    assert.equal(calls.isHandledAsk({handling: null}), false);
    assert.equal(calls.isHandledAsk(null), false);
  });
});

// Laawol's call log (docs/LAAWOL_HANDLES.md Part B, §13): scope "all" and
// the follow-up mark, on a small in-memory Firestore.
describe("the call log: listLaawolCalls scope all + follow_up", () => {
  const DAY = 24 * 60 * 60 * 1000;
  // Wednesday 12/30/2026 noon, New York.
  const NOW = Date.UTC(2026, 11, 30, 17, 0);

  class HttpsError extends Error {
    /**
     * @param {string} code The code.
     * @param {string} message The message.
     * @param {object} details {reason}.
     */
    constructor(code, message, details) {
      super(message);
      this.code = code;
      this.details = details;
    }
  }

  /**
   * @return {object} {handlers, docs, audits}.
   */
  function world() {
    const docs = new Map();
    const audits = [];
    const snapOf = (key) => ({exists: docs.has(key), id: key.split("/")[1],
      data: () => docs.get(key)});
    const refOf = (key) => ({key, id: key.split("/")[1],
      get: async () => snapOf(key)});
    const query = (name, filters = [], order = null, max = 1e9) => ({
      where: (f, op, v) => query(name, [...filters, [f, op, v]], order, max),
      orderBy: (f, dir = "asc") => query(name, filters, [f, dir], max),
      limit: (n) => query(name, filters, order, n),
      get: async () => {
        const ok = (v, op, want) => op === "==" ? v === want :
          op === ">=" ? v >= want : op === "<=" ? v <= want :
            op === ">" ? v > want : v < want;
        let rows = [...docs.entries()].filter(([k, v]) =>
          k.startsWith(`${name}/`) && filters.every(([f, op, want]) =>
            ok(v[f], op, want)));
        if (order) {
          rows.sort((a, b) => (a[1][order[0]] - b[1][order[0]]) *
            (order[1] === "desc" ? -1 : 1));
        }
        rows = rows.slice(0, max);
        return {docs: rows.map(([k]) => snapOf(k))};
      },
    });
    const db = {
      collection: (name) => ({...query(name),
        doc: (id) => refOf(`${name}/${id}`)}),
      getAll: async (...refs) => refs.map((r) => snapOf(r.key)),
      batch: () => {
        const ops = [];
        return {set: (ref, data) => ops.push([ref.key, data]),
          commit: async () => ops.forEach(([k, v]) => docs.set(k, v))};
      },
    };
    const handlers = calls.createLaawolCallsHandlers({
      admin: {firestore: () => db},
      HttpsError,
      logger: {warn: () => {}},
      FieldValue: {serverTimestamp: () => "ts",
        increment: (n) => ({__inc: n})},
      staffOf: async () => new Map(),
      notify: async () => {},
      recipientLanguage: () => "en",
      relatedRecordFields: () => ({}),
      requireBusinessPermission: async () => {
        throw new HttpsError("permission-denied", "no");
      },
      staffSection: "containers",
      getUserProfile: async (uid) => docs.get(`users/${uid}`) || null,
      requireSuperAdmin: (profile) => {
        if (profile?.superAdmin !== true) {
          throw new HttpsError("permission-denied", "super admins only");
        }
      },
      setAdminAuditLog: (batch, entry) => audits.push(entry),
      twilio: () => ({}),
      project: () => "demo-calls",
      nowMs: () => NOW,
    });
    docs.set("users/boss", {superAdmin: true, fullName: "Hashim Niane"});
    docs.set("users/cust1", {fullName: "Fatou Diallo",
      phoneVerified: true, phone: "+19175550111"});
    docs.set("businesses/keren", {name: "Keren Auto Sales"});
    return {handlers, docs, audits};
  }

  const call = (id, extra) => [`laawolCalls/${id}`, {
    direction: "to_business", customerUid: "cust1",
    customerName: "Fatou Diallo", customerPhoneE164: "+19175550111",
    businessId: "keren", businessName: "Keren Auto Sales",
    status: "answered", dialCallStatus: "completed", seconds: 125,
    test: false, ...extra}];
  const list = (handlers, data, uid = "boss") => handlers.listLaawolCalls({
    auth: {uid, token: {}}, data: {scope: "all", ...data}});
  const reasonOf = async (promise) => {
    try {
      await promise;
    } catch (error) {
      return `${error.code}:${error.details?.reason || ""}`;
    }
    return "no error";
  };

  it("super admins only; at most 31 days", async () => {
    const {handlers} = world();
    assert.match(await reasonOf(list(handlers, {}, "cust1")),
        /^permission-denied/);
    assert.equal(await reasonOf(list(handlers, {fromMs: NOW - 40 * DAY,
      toMs: NOW})), "invalid-argument:range_invalid");
  });

  it("calls and contact taps together, newest first, with who and how " +
      "long", async () => {
    const {handlers, docs} = world();
    docs.set(...call("old", {createdAtMs: NOW - 2 * DAY}));
    docs.set(...call("new", {createdAtMs: NOW - 60 * 60 * 1000,
      direction: "to_customer", callerUid: "staff1",
      callerName: "Aminata Staff", status: "missed",
      dialCallStatus: "no-answer", seconds: 0}));
    docs.set("businessContactTaps/t1", {uid: "cust1", businessId: "keren",
      kind: "whatsapp", atMs: NOW - 3 * DAY});
    const out = await list(handlers, {fromMs: NOW - 7 * DAY, toMs: NOW});
    assert.deepEqual(out.rows.map((r) => r.rowId), ["new", "old", "tap_t1"]);
    const [missed, answered, tap] = out.rows;
    assert.equal(missed.direction, "to_customer");
    assert.equal(missed.from.staffName, "Aminata");
    assert.equal(answered.talkSeconds, 125);
    assert.equal(answered.to.name, "Keren Auto Sales");
    assert.equal(tap.kind, "tap");
    assert.equal(tap.customer.name, "Fatou Diallo");
    assert.equal(tap.businessName, "Keren Auto Sales");
    assert.equal(out.nextCursor, null);
    assert.equal(out.nowMs, NOW);
    assert.ok(out.totals && typeof out.totals === "object");
  });

  it("follow-up: due after a day with no request; a request after it " +
      "or a mark clears it", async () => {
    const {handlers, docs} = world();
    docs.set(...call("c1", {createdAtMs: NOW - 2 * DAY}));
    docs.set(...call("c2", {createdAtMs: NOW - 3 * DAY}));
    // A request to Keren within 24 h of c2.
    docs.set("packageRequests/r1", {submittedByUid: "cust1",
      businessId: "keren", createdAtMs: NOW - 3 * DAY + 60 * 60 * 1000});
    let out = await list(handlers, {fromMs: NOW - 7 * DAY, toMs: NOW});
    const byId = (id) => out.rows.find((r) => r.rowId === id);
    assert.equal(byId("c1").needsFollowUp, true);
    assert.equal(byId("c2").needsFollowUp, false);
    assert.equal(byId("c2").requestAfter, true);
    out = await list(handlers, {fromMs: NOW - 7 * DAY, toMs: NOW,
      needsFollowUp: true});
    assert.deepEqual(out.rows.map((r) => r.rowId), ["c1"]);
    const marked = await handlers.listLaawolCalls({auth: {uid: "boss",
      token: {}}, data: {action: "follow_up", rowId: "c1",
      note: "Called back, sending Friday"}});
    assert.equal(marked.success, true);
    assert.equal(marked.followUp.byName, "Hashim Niane");
    assert.equal(docs.get("laawolCallFollowups/c1").note,
        "Called back, sending Friday");
    out = await list(handlers, {fromMs: NOW - 7 * DAY, toMs: NOW});
    assert.equal(byId("c1").needsFollowUp, false);
    assert.equal(byId("c1").followUp.note, "Called back, sending Friday");
  });

  it("follow_up: audit row, unknown row, note too long, taps too",
      async () => {
        const {handlers, docs, audits} = world();
        docs.set("businessContactTaps/t1", {uid: "cust1",
          businessId: "keren", kind: "phone", atMs: NOW - 2 * DAY});
        const mark = (data, uid = "boss") => handlers.listLaawolCalls({
          auth: {uid, token: {}}, data: {action: "follow_up", ...data}});
        await mark({rowId: "tap_t1"});
        assert.equal(docs.get("laawolCallFollowups/tap_t1").tapId, "t1");
        assert.equal(audits.length, 1);
        assert.equal(audits[0].action, "call_followed_up");
        assert.equal(await reasonOf(mark({rowId: "nope"})),
            "not-found:call_not_found");
        assert.equal(await reasonOf(mark({rowId: "tap_t1",
          note: "x".repeat(301)})), "invalid-argument:note_too_long");
        assert.match(await reasonOf(mark({rowId: "tap_t1"}, "cust1")),
            /^permission-denied/);
      });

  it("test calls are hidden unless asked for", async () => {
    const {handlers, docs} = world();
    docs.set(...call("t", {createdAtMs: NOW - DAY, test: true}));
    assert.equal((await list(handlers, {fromMs: NOW - 7 * DAY, toMs: NOW}))
        .rows.length, 0);
    assert.equal((await list(handlers, {fromMs: NOW - 7 * DAY, toMs: NOW,
      showTests: true})).rows.length, 1);
  });
});
