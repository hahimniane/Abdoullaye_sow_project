"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {before, describe, it} = require("node:test");
const admin = require("firebase-admin");

// Calls through Laawol (docs/LAAWOL_CALLS.md), end to end against the Auth,
// Firestore and Storage emulators: starting a call (guest, anonymous, off,
// the daily cap, ok), Twilio's three webhooks (signature, identity, the
// TwiML, the outcome, the minutes, the staff push), the voice message, the
// call's state and the business's list, and the contact taps. Nothing
// reaches Twilio: the webhooks are called with requests signed here.
//
// Writes with ADMIN credentials, so it refuses to run outside the emulator.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
      "Run this through `npm run test:calls` (firebase emulators:exec). " +
      "A direct node --test run would write its fixtures into the " +
      "real project.");
}

process.env.FUNCTIONS_EMULATOR = "true";
process.env.WHATSAPP_ACCESS_TOKEN = "unset";
process.env.WHATSAPP_PHONE_NUMBER_ID = "unset";
// Test-only Twilio values (the emulator reads secrets from the env).
const AUTH_TOKEN = "test-auth-token-0123456789abcdef";
process.env.TWILIO_ACCOUNT_SID = "AC" + "a".repeat(32);
process.env.TWILIO_AUTH_TOKEN = AUTH_TOKEN;
process.env.TWILIO_API_KEY_SID = "SK" + "b".repeat(32);
process.env.TWILIO_API_KEY_SECRET = "test-api-key-secret";
process.env.TWILIO_TWIML_APP_SID = "AP" + "c".repeat(32);
process.env.TWILIO_VOICE_CALLER_ID = "+15555550000";
process.env.TWILIO_FROM_NUMBER = "+15555550001";

const functions = require("../index");
const laawolCalls = require("../laawol_calls");
const db = admin.firestore();
const PROJECT = process.env.GCLOUD_PROJECT;
const bucket = admin.storage().bucket(`${PROJECT}.firebasestorage.app`);

const ANON = {firebase: {sign_in_provider: "anonymous"}};
const BIZ = "calls-test-biz";
const BIZ_NO_PHONE = "calls-test-biz-nophone";
const OTHER_BIZ = "calls-test-other";
const OWNER = "calls-test-owner";
const STAFF_FR = "calls-test-staff-fr";
const OTHER_OWNER = "calls-test-other-owner";
const CUSTOMER = "calls-test-customer";

const call = (name, data, uid = CUSTOMER, token = {}) =>
  functions[name].run({auth: uid === null ? undefined : {uid, token}, data,
    rawRequest: {}});
const reasonOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.details?.reason || error.code;
  }
  return "no error";
};
const codeOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.code;
  }
  return "no error";
};
const setSwitch = (data) => db.collection("platformConfig").doc("calls")
    .set(data);
const today = () => laawolCalls.usageDocId(CUSTOMER, Date.now());
const callDoc = async (id) =>
  (await db.collection("laawolCalls").doc(id).get()).data();
const bells = async (uid) => (await db.collection("users").doc(uid)
    .collection("notifications").where("data.type", "==", "laawol_call")
    .get()).docs.map((d) => d.data());

// Enough of an Express response for the onRequest wrapper (as
// test/container-callables.test.js fakes it).
function fakeRes() {
  const res = {statusCode: 0, body: "", headers: {}, headersSent: false,
    on: () => res, once: () => res, emit: () => true};
  res.set = (k, v) => {
    res.headers[k.toLowerCase()] = v;
    return res;
  };
  res.setHeader = res.set;
  res.getHeader = (k) => res.headers[k.toLowerCase()];
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.send = (value) => {
    res.body = value;
    res.headersSent = true;
    return res;
  };
  res.end = (value) => {
    if (value !== undefined) res.body = value;
    res.headersSent = true;
    return res;
  };
  return res;
}

const sign = (url, params, token = AUTH_TOKEN) => crypto
    .createHmac("sha1", token).update(Object.keys(params).sort()
        .reduce((all, k) => all + k + params[k], url)).digest("base64");

/**
 * Calls a webhook the way Twilio does: POST to the cloudfunctions.net
 * address, the fields signed with the auth token.
 *
 * @param {string} name The function.
 * @param {object} params The POST fields.
 * @param {object} opts {query, signature}.
 * @return {Promise<object>} The fake response.
 */
async function twilio(name, params, {query = "", signature} = {}) {
  const url = laawolCalls.functionUrl(PROJECT, name) + query;
  const headers = {"x-twilio-signature": signature ?? sign(url, params),
    "content-type": "application/x-www-form-urlencoded"};
  const res = fakeRes();
  const search = new URLSearchParams(query.replace(/^\?/, ""));
  await functions[name]({method: "POST", body: params,
    query: Object.fromEntries(search.entries()), headers,
    originalUrl: `/${query}`, url: `/${query}`,
    rawBody: Buffer.from(new URLSearchParams(params).toString()),
    on: () => {}, once: () => {},
    get: (k) => headers[String(k).toLowerCase()],
    header: (k) => headers[String(k).toLowerCase()]}, res);
  return res;
}

const start = (extra = {}, uid = CUSTOMER, token = {}) =>
  call("startLaawolCall", {businessId: BIZ, source: "offer", ...extra}, uid,
      token);

before(async () => {
  await db.collection("businesses").doc(BIZ).set({name: "Alpha Shipping",
    status: "approved", ownerUid: OWNER, phone: "(555) 555-0199"});
  await db.collection("businesses").doc(BIZ_NO_PHONE).set({
    name: "No Phone Cargo", status: "approved", ownerUid: OTHER_OWNER,
    phone: ""});
  await db.collection("businesses").doc(OTHER_BIZ).set({name: "Other",
    status: "approved", ownerUid: OTHER_OWNER, phone: "+15555550177"});
  await db.collection("users").doc(OWNER).set({role: "businessOwner",
    businessId: BIZ, fullName: "Alpha Owner",
    email: "owner@example.test"});
  await db.collection("users").doc(STAFF_FR).set({role: "staff",
    businessId: BIZ, fullName: "Staff FR", preferredLanguage: "fr",
    businessPermissions: ["containers"], email: "staff@example.test"});
  await db.collection("users").doc(OTHER_OWNER).set({role: "businessOwner",
    businessId: OTHER_BIZ, fullName: "Other Owner",
    email: "other@example.test"});
  await db.collection("users").doc(CUSTOMER).set({role: "customer",
    fullName: "Fatou Diallo", phone: "+15555550123", homeCountryId: "GN"});
  await setSwitch({enabled: true});
});

describe("startLaawolCall", () => {
  it("refuses a guest and an anonymous session", async () => {
    assert.equal(await codeOf(start({}, null)), "unauthenticated");
    assert.equal(await codeOf(start({}, "anon-x", ANON)), "unauthenticated");
  });

  it("refuses while the switch is off (or missing)", async () => {
    try {
      await setSwitch({enabled: false});
      assert.equal(await reasonOf(start()), "calls_off");
      await db.collection("platformConfig").doc("calls").delete();
      assert.equal(await reasonOf(start()), "calls_off");
    } finally {
      await setSwitch({enabled: true});
    }
  });

  it("refuses a company with no phone or none at all", async () => {
    assert.equal(await reasonOf(start({businessId: BIZ_NO_PHONE})),
        "business_not_found");
    assert.equal(await reasonOf(start({businessId: "nope"})),
        "business_not_found");
  });

  it("starts a call: the record, a Voice token, the time limit",
      async () => {
        const askRef = db.collection("packageAsks").doc("calls-ask-1");
        await askRef.set({token: "T".repeat(43),
          sender: {uid: CUSTOMER}, destinationCountryName: "Guinea"});
        const started = await start({askToken: "T".repeat(43)}, CUSTOMER,
            {phone_number: "+15555550124"});
        assert.equal(started.identity, `c_${CUSTOMER}`);
        assert.equal(started.maxSeconds, 900);
        const [h, p, s] = started.token.split(".");
        const payload = JSON.parse(Buffer.from(p, "base64url").toString());
        assert.equal(payload.grants.identity, `c_${CUSTOMER}`);
        assert.equal(payload.grants.voice.outgoing.application_sid,
            process.env.TWILIO_TWIML_APP_SID);
        assert.equal(payload.exp - payload.iat, 600);
        assert.equal(s, crypto.createHmac("sha256",
            process.env.TWILIO_API_KEY_SECRET).update(`${h}.${p}`)
            .digest("base64url"));
        const row = await callDoc(started.callId);
        assert.equal(row.customerUid, CUSTOMER);
        assert.equal(row.customerName, "Fatou Diallo");
        // The verified number first, then the profile's.
        assert.equal(row.customerPhone, "+15555550124");
        assert.equal(row.customerCountry, "Guinea");
        assert.equal(row.businessId, BIZ);
        assert.equal(row.businessName, "Alpha Shipping");
        assert.equal(row.businessPhoneE164, "+15555550199");
        assert.equal(row.askId, "calls-ask-1");
        assert.equal(row.source, "offer");
        assert.equal(row.status, "starting");
        assert.equal(row.seconds, 0);
        assert.equal(row.voiceMessagePath, null);
        assert.ok(row.createdAt);
      });

  it("someone else's ask token is not linked", async () => {
    await db.collection("packageAsks").doc("calls-ask-2").set({
      token: "U".repeat(43), sender: {uid: "someone-else"}});
    const started = await start({askToken: "U".repeat(43)});
    assert.equal((await callDoc(started.callId)).askId, null);
    assert.equal((await callDoc(started.callId)).customerPhone,
        "+15555550123");
  });

  it("caps the day: what is left, then minutes_used", async () => {
    const ref = db.collection("laawolCallUsage").doc(today());
    try {
      await ref.set({secondsUsed: 25 * 60});
      assert.equal((await start()).maxSeconds, 300);
      await ref.set({secondsUsed: 30 * 60 - 30});
      assert.equal(await reasonOf(start()), "minutes_used");
      await setSwitch({enabled: true, dailyMinutesPerCustomer: 60,
        maxCallMinutes: 5});
      assert.equal((await start()).maxSeconds, 300);
    } finally {
      await ref.delete();
      await setSwitch({enabled: true});
    }
  });
});

describe("test mode (switch off, chosen accounts only)", () => {
  it("a tester sees and starts calls; they ring the test phone; the " +
      "company is never told and never lists it", async () => {
    try {
      await setSwitch({enabled: false, testUids: [CUSTOMER],
        testRingTo: "+15555550177"});
      assert.equal(await reasonOf(start({}, "calls-not-a-tester")),
          "calls_off");
      const {callId} = await start();
      const row = await callDoc(callId);
      assert.equal(row.test, true);
      assert.equal(row.businessPhoneE164, "+15555550177");
      const ownerBells = (await bells(OWNER)).length;
      await twilio("laawolCallTwiml", {
        AccountSid: process.env.TWILIO_ACCOUNT_SID,
        CallSid: "CA" + "9".repeat(32), From: `client:c_${CUSTOMER}`,
        To: "", callId});
      await twilio("laawolCallStatus", {DialCallStatus: "completed",
        DialCallDuration: "60", CallSid: "CA9"},
      {query: `?callId=${callId}`});
      assert.equal((await callDoc(callId)).status, "answered");
      assert.equal((await bells(OWNER)).length, ownerBells);
      const listed = await call("listLaawolCalls", {businessId: BIZ}, OWNER);
      assert.ok(!listed.calls.some((c) => c.callId === callId));
    } finally {
      await setSwitch({enabled: true});
    }
  });
});

describe("the Twilio webhooks", () => {
  const voiceFields = (callId, uid = CUSTOMER) => ({
    AccountSid: process.env.TWILIO_ACCOUNT_SID, CallSid: "CA" + "1".repeat(32),
    From: `client:c_${uid}`, To: "", callId});

  it("refuses a bad signature with 403", async () => {
    const {callId} = await start();
    const res = await twilio("laawolCallTwiml", voiceFields(callId),
        {signature: "bad"});
    assert.equal(res.statusCode, 403);
    assert.equal((await callDoc(callId)).status, "starting");
    const signedWrong = await twilio("laawolCallTwiml", voiceFields(callId),
        {signature: sign(laawolCalls.functionUrl(PROJECT, "laawolCallTwiml"),
            voiceFields(callId), "wrong-token-0123456789")});
    assert.equal(signedWrong.statusCode, 403);
  });

  it("rejects another identity, then rings the company for the right one",
      async () => {
        const {callId} = await start();
        const wrong = await twilio("laawolCallTwiml",
            voiceFields(callId, "intruder"));
        assert.equal(wrong.statusCode, 200);
        assert.match(wrong.body, /<Reject\/>/);
        assert.equal((await callDoc(callId)).status, "starting");

        const ok = await twilio("laawolCallTwiml", voiceFields(callId));
        assert.equal(ok.statusCode, 200);
        assert.equal(ok.headers["content-type"], "text/xml");
        const base = `https://us-central1-${PROJECT}.cloudfunctions.net`;
        assert.equal(ok.body, laawolCalls.buildDialTwiml({
          callerId: "+15555550000", businessE164: "+15555550199",
          timeLimitSeconds: 900,
          actionUrl: `${base}/laawolCallStatus?callId=${callId}`,
          whisperUrl: `${base}/laawolCallWhisper?callId=${callId}`}));
        const row = await callDoc(callId);
        assert.equal(row.status, "ringing");
        assert.equal(row.twilioCallSid, "CA" + "1".repeat(32));
        // Only once: a replay is refused.
        assert.match((await twilio("laawolCallTwiml",
            voiceFields(callId))).body, /<Reject\/>/);
        // An unknown call too.
        assert.match((await twilio("laawolCallTwiml",
            voiceFields("no-such-call"))).body, /<Reject\/>/);
      });

  it("whispers the company's name and the customer's country", async () => {
    const {callId} = await start();
    const res = await twilio("laawolCallWhisper", {CallSid: "CA2"},
        {query: `?callId=${callId}`});
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /call-voice\/sarah\/[a-z]+-guinea\.mp3<\/Play>/);
  });

  it("an answered call: the seconds, the minutes used, the staff told",
      async () => {
        const {callId} = await start();
        await twilio("laawolCallTwiml", voiceFields(callId));
        const before = (await db.collection("laawolCallUsage").doc(today())
            .get()).data()?.secondsUsed || 0;
        const ownerBells = (await bells(OWNER)).length;
        const fields = {DialCallStatus: "completed", DialCallDuration: "245",
          CallSid: "CA3"};
        const res = await twilio("laawolCallStatus", fields,
            {query: `?callId=${callId}`});
        assert.equal(res.statusCode, 200);
        assert.match(res.body, /<Response><Hangup\/><\/Response>$/);
        const row = await callDoc(callId);
        assert.equal(row.status, "answered");
        assert.equal(row.seconds, 245);
        assert.ok(row.endedAt);
        const usage = (await db.collection("laawolCallUsage").doc(today())
            .get()).data();
        assert.equal(usage.secondsUsed, before + 245);
        const told = (await bells(OWNER)).filter((b) =>
          b.data.callId === callId);
        assert.equal((await bells(OWNER)).length, ownerBells + 1);
        assert.equal(told[0].title, "Fatou Diallo called you (4 min)");
        assert.equal(told[0].data.event, "answered");
        assert.equal(told[0].data.businessId, BIZ);
        const french = (await bells(STAFF_FR)).find((b) =>
          b.data.callId === callId);
        assert.equal(french.title, "Fatou Diallo vous a appelé (4 min)");
        // Twilio retrying the same report counts nothing twice.
        await twilio("laawolCallStatus", fields,
            {query: `?callId=${callId}`});
        assert.equal((await db.collection("laawolCallUsage").doc(today())
            .get()).data().secondsUsed, before + 245);
        assert.equal((await bells(OWNER)).filter((b) =>
          b.data.callId === callId).length, 1);
        await db.collection("laawolCallUsage").doc(today()).delete();
      });

  it("a missed call: no minutes, a Missed call push", async () => {
    const {callId} = await start();
    await twilio("laawolCallTwiml", voiceFields(callId));
    await twilio("laawolCallStatus", {DialCallStatus: "no-answer",
      DialCallDuration: "0"}, {query: `?callId=${callId}`});
    const row = await callDoc(callId);
    assert.equal(row.status, "missed");
    assert.equal(row.seconds, 0);
    assert.equal((await db.collection("laawolCallUsage").doc(today())
        .get()).exists, false);
    const told = (await bells(OWNER)).find((b) => b.data.callId === callId);
    assert.equal(told.title, "Missed call: Fatou Diallo");
    assert.equal((await bells(STAFF_FR)).find((b) =>
      b.data.callId === callId).title, "Appel manqué : Fatou Diallo");
    // The customer's screen reads it.
    assert.deepEqual(await call("getLaawolCall", {callId}),
        {status: "missed", seconds: 0, businessName: "Alpha Shipping"});
  });
});

describe("attachLaawolCallVoice", () => {
  const missedCall = async () => {
    const {callId} = await start();
    await db.collection("laawolCalls").doc(callId).update({status: "missed"});
    return callId;
  };
  const upload = (path, contentType = "audio/mp4") => bucket.file(path)
      .save(Buffer.from("fake audio"), {contentType, resumable: false});

  it("only the call's customer, only after a missed call", async () => {
    const callId = await missedCall();
    const path = `laawolCalls/${callId}/voice.m4a`;
    await upload(path);
    assert.equal(await reasonOf(call("attachLaawolCallVoice",
        {callId, storagePath: path}, "someone-else")), "not_your_call");
    assert.equal(await codeOf(call("attachLaawolCallVoice",
        {callId, storagePath: path}, "anon-y", ANON)), "unauthenticated");
    const {callId: ringing} = await start();
    assert.equal(await reasonOf(call("attachLaawolCallVoice",
        {callId: ringing, storagePath: `laawolCalls/${ringing}/voice.m4a`})),
    "call_not_missed");
    assert.equal(await reasonOf(call("attachLaawolCallVoice",
        {callId, storagePath: `laawolCalls/${ringing}/voice.m4a`})),
    "path_invalid");
    assert.equal(await reasonOf(call("attachLaawolCallVoice",
        {callId, storagePath: `laawolCalls/${callId}/missing.m4a`})),
    "voice_missing");
    const image = `laawolCalls/${callId}/voice.webm`;
    await upload(image, "image/png");
    assert.equal(await reasonOf(call("attachLaawolCallVoice",
        {callId, storagePath: image})), "voice_invalid");

    const ownerBells = (await bells(OWNER)).length;
    assert.deepEqual(await call("attachLaawolCallVoice",
        {callId, storagePath: path}), {success: true});
    const row = await callDoc(callId);
    assert.equal(row.voiceMessagePath, path);
    assert.ok(row.voiceMessageAt);
    const voice = (await bells(OWNER)).filter((b) =>
      b.data.callId === callId && b.data.event === "voice");
    assert.equal(voice.length, 1);
    assert.equal(voice[0].title, "Voice message from Fatou Diallo");
    assert.equal((await bells(OWNER)).length, ownerBells + 1);
  });
});

describe("getLaawolCall and listLaawolCalls", () => {
  it("the call is the customer's and the business's staff's", async () => {
    const {callId} = await start();
    assert.equal((await call("getLaawolCall", {callId})).status, "starting");
    assert.equal((await call("getLaawolCall", {callId}, OWNER)).status,
        "starting");
    assert.equal(await codeOf(call("getLaawolCall", {callId},
        OTHER_OWNER)), "permission-denied");
    assert.equal(await codeOf(call("getLaawolCall", {callId}, null)),
        "unauthenticated");
  });

  it("lists the business's calls to its staff only, newest first",
      async () => {
        assert.equal(await codeOf(call("listLaawolCalls",
            {businessId: BIZ}, OTHER_OWNER)), "permission-denied");
        assert.equal(await codeOf(call("listLaawolCalls",
            {businessId: BIZ}, CUSTOMER)), "permission-denied");
        const listed = await call("listLaawolCalls", {businessId: BIZ},
            OWNER);
        assert.ok(listed.calls.length >= 5);
        const times = listed.calls.map((c) => c.createdAt);
        assert.deepEqual(times, [...times].sort((a, b) => b - a));
        const row = listed.calls[0];
        assert.deepEqual(Object.keys(row).sort(), ["callId", "createdAt",
          "customerCountry", "customerName", "customerPhone",
          "customerPhoneE164", "seconds", "status", "voiceMessageUrl"]);
        assert.equal(row.customerName, "Fatou Diallo");
        assert.match(row.customerPhoneE164, /^\+1555555012\d$/);
        assert.equal(typeof row.createdAt, "number");
        const withVoice = listed.calls.find((c) => c.voiceMessageUrl);
        assert.ok(withVoice, "the voice message has a link");
        assert.match(withVoice.voiceMessageUrl,
            /laawolCalls%2F[^%]+%2Fvoice\.m4a\?alt=media&token=/);
        assert.equal(listed.nextCursor, null);
        // Staff with the containers section see them too.
        assert.ok((await call("listLaawolCalls", {businessId: BIZ},
            STAFF_FR)).calls.length >= 5);
        // Nothing of another business.
        assert.deepEqual((await call("listLaawolCalls",
            {businessId: OTHER_BIZ}, OTHER_OWNER)).calls, []);
      });
});

describe("logBusinessContactTap", () => {
  const taps = async () => (await db.collection("businessContactTaps")
      .where("businessId", "==", BIZ).get()).docs.map((d) => d.data());

  it("logs an account's tap, quietly ignores anyone else", async () => {
    const before = (await taps()).length;
    assert.deepEqual(await call("logBusinessContactTap",
        {businessId: BIZ, kind: "whatsapp", source: "compare"}),
    {logged: true});
    assert.deepEqual(await call("logBusinessContactTap",
        {businessId: BIZ, kind: "number"}, "anon-z", ANON), {logged: false});
    assert.deepEqual(await call("logBusinessContactTap",
        {businessId: BIZ, kind: "number"}, null), {logged: false});
    assert.deepEqual(await call("logBusinessContactTap",
        {businessId: BIZ, kind: "fax"}), {logged: false});
    const after = await taps();
    assert.equal(after.length, before + 1);
    const tap = after.find((t) => t.kind === "whatsapp");
    assert.equal(tap.uid, CUSTOMER);
    assert.equal(tap.source, "compare");
    assert.equal(tap.askId, null);
    assert.ok(tap.at);
  });
});

// Laawol's call log (docs/LAAWOL_HANDLES.md Part B, §13): super admins see
// every call and tap, with who called whom and how long, and mark the
// follow-ups.
describe("the call log (scope all) and follow-ups", () => {
  const BOSS = "calls-test-boss";
  before(async () => {
    await db.collection("users").doc(BOSS).set({role: "admin",
      adminRole: "superAdmin", email: "calls-boss@example.test",
      fullName: "Laawol Boss"});
    await admin.auth().createUser({uid: BOSS,
      email: "calls-boss@example.test", emailVerified: true})
        .catch(() => null);
  });

  it("lists calls and taps for super admins only, newest first",
      async () => {
        const now = Date.now();
        await db.collection("laawolCalls").doc("log-old").set({
          direction: "to_business", customerUid: CUSTOMER,
          customerName: "Fatou Diallo", businessId: BIZ,
          businessName: "Calls Test", status: "answered",
          dialCallStatus: "completed", seconds: 95,
          createdAtMs: now - 2 * 24 * 3600 * 1000});
        await call("logBusinessContactTap", {businessId: BIZ,
          kind: "number", source: "compare"});
        assert.equal(await codeOf(call("listLaawolCalls", {scope: "all"},
            OWNER)), "permission-denied");
        assert.equal(await reasonOf(call("listLaawolCalls", {scope: "all",
          fromMs: now - 40 * 24 * 3600 * 1000, toMs: now}, BOSS)),
        "range_invalid");
        const out = await call("listLaawolCalls", {scope: "all",
          fromMs: now - 7 * 24 * 3600 * 1000, toMs: now + 60000}, BOSS);
        const ids = out.rows.map((r) => r.rowId);
        assert.ok(ids.includes("log-old"));
        assert.ok(ids.some((id) => id.startsWith("tap_")));
        for (let i = 1; i < out.rows.length; i++) {
          assert.ok(out.rows[i - 1].atMs >= out.rows[i].atMs, "newest first");
        }
        const old = out.rows.find((r) => r.rowId === "log-old");
        assert.equal(old.talkSeconds, 95);
        assert.equal(old.from.kind, "customer");
        assert.equal(old.to.name, "Calls Test");
        assert.equal(old.needsFollowUp, true, "2 days, no request since");
        assert.ok(out.totals && typeof out.totals === "object");
      });

  it("marks a follow-up once, audited; the row no longer needs one",
      async () => {
        const mark = await call("listLaawolCalls", {action: "follow_up",
          rowId: "log-old", note: "Called back"}, BOSS);
        assert.equal(mark.success, true);
        assert.equal(mark.followUp.note, "Called back");
        const saved = (await db.collection("laawolCallFollowups")
            .doc("log-old").get()).data();
        assert.equal(saved.byUid, BOSS);
        const audit = await db.collection("adminAuditLogs")
            .where("action", "==", "call_followed_up").get();
        assert.ok(audit.docs.some((d) => d.data().targetId === "log-old"));
        const now = Date.now();
        const out = await call("listLaawolCalls", {scope: "all",
          fromMs: now - 7 * 24 * 3600 * 1000, toMs: now + 60000,
          needsFollowUp: true}, BOSS);
        assert.ok(!out.rows.some((r) => r.rowId === "log-old"));
        assert.equal(await reasonOf(call("listLaawolCalls",
            {action: "follow_up", rowId: "nope"}, BOSS)), "call_not_found");
      });
});
