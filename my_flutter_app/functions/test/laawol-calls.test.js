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
        "<Dial callerId=\"+15555550100\" timeLimit=\"900\" timeout=\"25\" " +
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
        {enabled: true, testUids: [], testRingTo: "",
          dailyMinutesPerCustomer: 30, maxCallMinutes: 15});
    assert.deepEqual(calls.callsSwitchOf({enabled: true,
      dailyMinutesPerCustomer: 10, maxCallMinutes: -1}),
    {enabled: true, testUids: [], testRingTo: "",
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
    assert.match(block("startLaawolCall"),
        /secrets: LAAWOL_CALL_START_SECRETS/);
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
