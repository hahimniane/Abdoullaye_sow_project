/* eslint-disable max-len */
/* global globalThis */
"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {afterEach, before, beforeEach, describe, it} = require("node:test");
const admin = require("firebase-admin");

// Two-way WhatsApp (docs/WHATSAPP_CONVERSATIONS.md) end to end against the
// Firestore and Storage emulators: the webhook (signature, dedupe, routing,
// automatic replies, STOP, files, delivery ticks), staff replies relayed
// through sendSupportMessage, the 24 hour window and its template, and the
// whatsappConversation actions. Meta is a fake `fetch`.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Run this through `npm run test:whatsapp` " +
    "(firebase emulators:exec).");
}

process.env.FUNCTIONS_EMULATOR = "true";
process.env.WHATSAPP_ACCESS_TOKEN = "test-token";
process.env.WHATSAPP_PHONE_NUMBER_ID = "1475234702329161";
process.env.WHATSAPP_APP_SECRET = "test-app-secret";
process.env.ANTHROPIC_API_KEY = "sk-ant-test-key";

// --- Fake Meta -------------------------------------------------------------
const sent = [];
let throwOnFlowSend = false;
let failNextSendCode = 0;
const realFetch = globalThis.fetch;
// Fake Twilio (the text sent when WhatsApp fails: docs/WHATSAPP_SMS_FALLBACK.md).
const twilioTexts = [];
let twilioAnswer = {status: 201, body: {sid: "SMTEST"}};
// Fake Claude API (Fleet reads payment screenshots with it).
const anthropicCalls = [];
let anthropicText = "";
globalThis.fetch = async (url, init = {}) => {
  const href = String(url);
  if (href.includes("api.anthropic.com")) {
    anthropicCalls.push(JSON.parse(init.body));
    if (anthropicText === null) return new Response("{}", {status: 500});
    return new Response(JSON.stringify({content: [{type: "text", text: anthropicText}]}), {status: 200});
  }
  if (href.includes("api.twilio.com")) {
    twilioTexts.push(new URLSearchParams(init.body));
    return new Response(JSON.stringify(twilioAnswer.body), {status: twilioAnswer.status});
  }
  if (href.includes("graph.facebook.com") && href.endsWith("/messages")) {
    const body = JSON.parse(init.body);
    if (throwOnFlowSend && body.type === "interactive" && body.interactive?.type === "flow") {
      throw new Error("network down");
    }
    if (failNextSendCode) {
      const code = failNextSendCode;
      failNextSendCode = 0;
      return new Response(JSON.stringify({error: {code, message: "fail"}}), {status: 400});
    }
    sent.push(body);
    return new Response(JSON.stringify({messages: [{id: `wamid.out.${sent.length}`}]}), {status: 200});
  }
  if (href.includes("graph.facebook.com/v21.0/media-")) {
    const mediaId = href.split("/v21.0/")[1].split("?")[0];
    return new Response(JSON.stringify({url: `https://lookaside.example/media-file?m=${mediaId}`, mime_type: "image/jpeg"}), {status: 200});
  }
  if (href.startsWith("https://lookaside.example/media-file")) {
    // media-photo* is a real (tiny) JPEG, media-big* one over 2 MB, the rest stand-in bytes.
    const mediaId = new URL(href).searchParams.get("m") || "";
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const bytes = mediaId.startsWith("media-photo") ? Buffer.concat([jpeg, Buffer.alloc(300, 7)]) :
      mediaId.startsWith("media-big") ? Buffer.concat([jpeg, Buffer.alloc(2.5 * 1024 * 1024, 7)]) :
        Buffer.from("fake-jpeg-bytes");
    return new Response(bytes, {status: 200, headers: {"content-type": "image/jpeg"}});
  }
  return realFetch(url, init);
};

const functions = require("../index");
const db = admin.firestore();

const BIZ = "wa-test-biz";
const BIZ2 = "wa-test-biz2";
const OWNER = "wa-owner";
const STAFF_ON = "wa-staff-on";
const STAFF_OFF = "wa-staff-off";
const OTHER_STAFF = "wa-other-staff";
const ADMIN = "wa-admin";
const P1 = "+224621000001";
const P2 = "+224621000002";
const P3 = "+224621000003";
const DAY = 24 * 60 * 60 * 1000;
let wamidSeq = 0;

function signedRequest(body) {
  const raw = Buffer.from(JSON.stringify(body));
  const sig = "sha256=" + crypto.createHmac("sha256", process.env.WHATSAPP_APP_SECRET).update(raw).digest("hex");
  return fakeReq({method: "POST", rawBody: raw, headers: {"x-hub-signature-256": sig}});
}

function fakeReq({method, rawBody = Buffer.from(""), query = {}, headers = {}}) {
  return {method, rawBody, query, headers, url: "/", body: {},
    on: () => {}, once: () => {},
    get: (name) => headers[String(name).toLowerCase()] || "",
    header: (name) => headers[String(name).toLowerCase()] || ""};
}

function fakeRes() {
  const res = {statusCode: 0, body: "", headers: {}, headersSent: false,
    on: () => res, once: () => res, emit: () => true,
    setHeader: (k, v) => {
      res.headers[k.toLowerCase()] = v;
    },
    getHeader: (k) => res.headers[k.toLowerCase()],
    end: (value) => {
      if (value !== undefined) res.body = value;
      res.headersSent = true;
      return res;
    }};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.send = (value) => {
    res.body = value;
    return res;
  };
  return res;
}

async function postWebhook(value) {
  const res = fakeRes();
  await functions.whatsappWebhook(signedRequest({object: "whatsapp_business_account",
    entry: [{id: "992521863149970", changes: [{field: "messages", value}]}]}), res);
  return res;
}

async function inbound(from, text, extra = {}) {
  wamidSeq += 1;
  const id = extra.id || `wamid.in.${Date.now()}.${wamidSeq}`;
  const msg = {from: from.replace("+", ""), id, timestamp: String(Math.floor(Date.now() / 1000)),
    type: "text", text: {body: text}, ...extra.message};
  const res = await postWebhook({metadata: {phone_number_id: "1475234702329161"},
    contacts: [{wa_id: from.replace("+", ""), profile: {name: extra.name || "Aissatou Bah"}}],
    messages: [msg]});
  assert.equal(res.statusCode, 200);
  return id;
}

const call = (name, data, uid) => functions[name].run({auth: {uid, token: {}}, data, rawRequest: {}});
const caseRef = (inbox, phone) => db.collection("supportCases").doc(`wa_${inbox}_${phone.replace(/\D/g, "")}`);
const messagesOf = async (ref) => (await ref.collection("messages").orderBy("createdAt").get()).docs.map((d) => ({id: d.id, ...d.data()}));
const lastSentText = () => sent[sent.length - 1]?.text?.body || "";

async function setMode(mode) {
  await db.collection("appConfig").doc("whatsappInbox").set({mode});
}

async function clearCollections() {
  for (const name of ["whatsappContacts", "whatsappStops", "whatsappInbound", "whatsappMessages",
    "whatsappMedia", "whatsappTemplateCounts", "containerLines", "containerUpdates",
    "whatsappWelcomeSent", "whatsappFlowSessions", "packageRequests"]) {
    const snap = await db.collection(name).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  }
  const cases = await db.collection("supportCases").get();
  for (const doc of cases.docs) {
    const msgs = await doc.ref.collection("messages").get();
    await Promise.all(msgs.docs.map((d) => d.ref.delete()));
    await doc.ref.delete();
  }
  for (const uid of [OWNER, STAFF_ON, STAFF_OFF, ADMIN]) {
    const notes = await db.collection("users").doc(uid).collection("notifications").get();
    await Promise.all(notes.docs.map((d) => d.ref.delete()));
  }
  await db.collection("appConfig").doc("whatsappPackageFlow").delete();
  sent.length = 0;
}

async function notificationCount(uid) {
  return (await db.collection("users").doc(uid).collection("notifications").get()).size;
}

before(async () => {
  try {
    await admin.auth().createUser({uid: ADMIN, email: "wa-admin@example.test", emailVerified: true});
  } catch (error) {
    if (error.code !== "auth/uid-already-exists") throw error;
  }
  await db.collection("businesses").doc(BIZ).set({name: "Nensona", ownerUid: OWNER, country: "US",
    packageRequestSettings: {timeZone: "America/New_York", openingHours: {}}});
  await db.collection("businesses").doc(BIZ2).set({name: "Keren", ownerUid: "wa-owner2", country: "US"});
  await db.collection("users").doc(OWNER).set({role: "businessOwner", businessId: BIZ, fullName: "Ousmane Sow"});
  await db.collection("users").doc(STAFF_ON).set({role: "staff", businessId: BIZ, fullName: "Mamadou Diallo",
    businessPermissions: ["containers"], notificationPreferences: {whatsappMessages: true}});
  await db.collection("users").doc(STAFF_OFF).set({role: "staff", businessId: BIZ, fullName: "Fanta Camara",
    businessPermissions: ["deliveries"]});
  await db.collection("users").doc(OTHER_STAFF).set({role: "staff", businessId: BIZ2, fullName: "Kadi"});
  await db.collection("users").doc(ADMIN).set({role: "admin", adminRole: "supportAdmin", fullName: "Hassimiou Niane"});
});

beforeEach(async () => {
  await clearCollections();
  await setMode("businesses");
});

describe("the webhook door", () => {
  it("answers Meta's verification and refuses unsigned posts", async () => {
    const {verifyTokenFor} = require("../whatsapp_inbox");
    const ok = fakeRes();
    await functions.whatsappWebhook(fakeReq({method: "GET", query: {"hub.mode": "subscribe",
      "hub.verify_token": verifyTokenFor("test-app-secret"), "hub.challenge": "42"}}), ok);
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.body, "42");
    const bad = fakeRes();
    await functions.whatsappWebhook(fakeReq({method: "GET", query: {"hub.mode": "subscribe",
      "hub.verify_token": "nope", "hub.challenge": "42"}}), bad);
    assert.equal(bad.statusCode, 403);
    const forged = fakeRes();
    await functions.whatsappWebhook(fakeReq({method: "POST", rawBody: Buffer.from("{}"),
      headers: {"x-hub-signature-256": "sha256=00"}}), forged);
    assert.equal(forged.statusCode, 401);
  });
});

describe("a customer writes", () => {
  it("lands with the business that messaged them last, gets a receipt with the tracking link, and pings the right people", async () => {
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now() - DAY, trackingCode: "CL-4F7K"},
      [BIZ2]: {businessName: "Keren", lastSentAtMs: Date.now() - 5 * DAY}}});
    const wamid = await inbound(P1, "Bonjour, mon baril est arrivé ?");
    const conv = (await caseRef(BIZ, P1).get()).data();
    assert.equal(conv.caseType, "whatsapp");
    assert.equal(conv.businessId, BIZ);
    assert.equal(conv.whatsappState, "needs_reply");
    assert.equal(conv.customerName, "Aissatou Bah");
    assert.equal(conv.whatsappLang, "fr");
    assert.equal(conv.customerLanguage, "fr");
    const msgs = await messagesOf(caseRef(BIZ, P1));
    assert.equal(msgs[0].senderRole, "customer");
    assert.equal(msgs[0].content, "Bonjour, mon baril est arrivé ?");
    assert.equal(msgs[0].metadata.whatsapp.wamid, wamid);
    // Automatic receipt, in French, with the tracking link.
    assert.match(lastSentText(), /Nensona/);
    assert.match(lastSentText(), /customer\.laawoldigital\.com\/t\/CL-4F7K/);
    assert.ok(msgs.some((m) => m.metadata?.auto === true));
    // Owner and the staff member who switched it on; not the other one.
    assert.equal(await notificationCount(OWNER), 1);
    assert.equal(await notificationCount(STAFF_ON), 1);
    assert.equal(await notificationCount(STAFF_OFF), 0);
    // Meta redelivers: nothing doubles.
    const before = sent.length;
    await inbound(P1, "Bonjour, mon baril est arrivé ?", {id: wamid});
    assert.equal((await messagesOf(caseRef(BIZ, P1))).filter((m) => m.senderRole === "customer").length, 1);
    assert.equal(sent.length, before);
  });

  it("stores photos in our bucket", async () => {
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now()}}});
    await inbound(P1, "", {message: {type: "image", image: {id: "media-1", mime_type: "image/jpeg", caption: "carton abîmé"}}});
    const msg = (await messagesOf(caseRef(BIZ, P1)))[0];
    assert.equal(msg.messageType, "image");
    assert.equal(msg.metadata.caption, "carton abîmé");
    assert.match(msg.metadata.filePath, /^support_cases\/wa_wa-test-biz_224621000001\/whatsapp\//);
    assert.match(msg.metadata.fileUrl, /alt=media&token=/);
    assert.equal((await db.collection("whatsappMedia").get()).size, 1);
  });

  it("asks which business when several know them and none wrote lately, then follows the pick", async () => {
    await db.collection("containerLines").doc("l-1").set({businessId: BIZ, customerPhoneE164: P2, trackingCode: "CL-A"});
    await db.collection("containerLines").doc("l-2").set({businessId: BIZ2, receiverPhoneE164: P2, trackingCode: "CL-B"});
    await inbound(P2, "Hello, where is my car?");
    const held = (await caseRef("laawol", P2).get()).data();
    assert.equal(held.whatsappState, "choosing");
    assert.match(lastSentText(), /1 - (Nensona|Keren)\n2 - (Nensona|Keren)/);
    const contact = (await db.collection("whatsappContacts").doc(P2).get()).data();
    const kerenIndex = contact.choosing.options.findIndex((o) => o.businessId === BIZ2) + 1;
    await inbound(P2, "huh?");
    assert.match(lastSentText(), /didn't get that/);
    await inbound(P2, String(kerenIndex));
    const keren = await messagesOf(caseRef(BIZ2, P2));
    assert.ok(keren.some((m) => m.content === "Hello, where is my car?"));
    assert.ok(keren.some((m) => m.content === "The customer chose this business."));
    assert.equal((await caseRef("laawol", P2).get()).data().whatsappState, "done");
    assert.match(lastSentText(), /Keren/);
  });

  it("sends unknown numbers to Laawol's inbox and tells support admins", async () => {
    await inbound(P3, "hi who is this");
    const conv = (await caseRef("laawol", P3).get()).data();
    assert.equal(conv.businessId, "");
    assert.equal(conv.escalationStatus, "escalated");
    assert.match(lastSentText(), /Laawol team/);
    assert.equal(await notificationCount(ADMIN), 1);
  });

  it("Meta's own account: kept for reading, needs no reply, no auto-reply, no alert, never waiting", async () => {
    const META = "+16465894168";
    await inbound(META, "Your WhatsApp Business account has a new update.", {name: "WhatsApp Business"});
    const conv = (await caseRef("laawol", META).get()).data();
    assert.equal(conv.whatsappState, "done");
    assert.equal(conv.status, "resolved");
    assert.equal(conv.systemSender, true);
    assert.equal(conv.waitingSinceMs, 0);
    assert.equal(conv.reminderDueAtMs, 0);
    const msgs = await messagesOf(caseRef("laawol", META));
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].senderRole, "customer");
    assert.match(msgs[0].content, /new update/);
    assert.equal(sent.length, 0, "no auto-reply, no welcome");
    assert.equal(await notificationCount(ADMIN), 0);
    const counter = (await db.collection("appConfig").doc("whatsappWaiting").get()).data() || {};
    assert.equal(Number(counter.laawolWaiting || 0), 0);
    // A second message keeps it done.
    await inbound(META, "Reminder: review your account.", {name: "WhatsApp Business"});
    assert.equal((await caseRef("laawol", META).get()).data().whatsappState, "done");
    assert.equal(sent.length, 0);
  });

  it("keeps everything with Laawol in launch week, remembering whose it would be", async () => {
    await setMode("laawol_only");
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now()}}});
    await inbound(P1, "hello");
    const conv = (await caseRef("laawol", P1).get()).data();
    assert.equal(conv.suggestedBusinessId, BIZ);
    assert.equal((await caseRef(BIZ, P1).get()).exists, false);
    assert.equal(await notificationCount(OWNER), 0);
  });
});

describe("the welcome with the Send a package button", () => {
  const flowSent = () => sent.filter((m) => m.type === "interactive" && m.interactive?.type === "flow");
  const textsSent = () => sent.filter((m) => m.type === "text").map((m) => m.text.body);
  beforeEach(async () => {
    await db.collection("appConfig").doc("whatsappPackageFlow").set({flowId: "flow-1", enabled: true});
  });

  it("welcomes a first message with the form button and no second auto-reply, and still files it with Laawol", async () => {
    await inbound(P3, "hi who is this");
    assert.equal(flowSent().length, 1);
    assert.equal(textsSent().filter((t) => /message was received/.test(t)).length, 0);
    assert.equal((await caseRef("laawol", P3).get()).exists, true);
    const record = (await db.collection("whatsappWelcomeSent").doc(P3.replace(/\D/g, "")).get()).data();
    assert.ok(record.lastWelcomeMs > 0);
    assert.ok(record.expiresAt);
  });

  it("a second message the same day gets the old auto-reply, not another welcome", async () => {
    await inbound(P3, "hi who is this");
    await caseRef("laawol", P3).delete();
    sent.length = 0;
    await inbound(P3, "anyone there?");
    assert.equal(flowSent().length, 0);
    assert.match(lastSentText(), /Laawol team/);
  });

  it("someone chatting with them in the last 24 h means no button; an older chat does not (owner 2026-12-07)", async () => {
    await setMode("laawol_only");
    await caseRef(BIZ, P2).set({whatsappPhone: P2, caseType: "whatsapp", inbox: BIZ,
      whatsappState: "needs_reply", lastStaffMessageAtMs: Date.now() - 2 * 60 * 60 * 1000,
      lastActivityAtMs: Date.now() - 2 * 60 * 60 * 1000});
    await inbound(P2, "hello");
    assert.equal(flowSent().length, 0);
    await caseRef(BIZ, P2).set({lastStaffMessageAtMs: Date.now() - 2 * DAY,
      lastActivityAtMs: Date.now() - 2 * DAY}, {merge: true});
    await inbound(P2, "hello again");
    assert.equal(flowSent().length, 1);
  });

  it("a customer with a recent package request still gets the button", async () => {
    await setMode("laawol_only");
    await db.collection("packageRequests").doc("req-1").set({sender: {phoneE164: P1},
      createdAt: admin.firestore.Timestamp.fromMillis(Date.now() - 3 * 24 * 60 * 60 * 1000)});
    await inbound(P1, "hello");
    assert.equal(flowSent().length, 1);
  });

  it("the button comes back after an hour", async () => {
    await inbound(P3, "hi");
    const ref = db.collection("whatsappWelcomeSent").doc(P3.replace(/\D/g, ""));
    await ref.set({lastWelcomeMs: Date.now() - 61 * 60 * 1000}, {merge: true});
    await inbound(P3, "hi again");
    assert.equal(flowSent().length, 2);
  });

  it("opening the chat for the first time gets the button before typing, in both languages, and no conversation", async () => {
    await inbound(P3, "", {message: {type: "request_welcome", text: undefined}});
    assert.equal(flowSent().length, 1);
    const body = flowSent()[0].interactive.body.text;
    assert.match(body, /welcome to Laawol/);
    assert.match(body, /bienvenue chez Laawol/);
    assert.equal((await caseRef("laawol", P3).get()).exists, false);
    // Their first words a minute later get no second button.
    await inbound(P3, "hello");
    assert.equal(flowSent().length, 1);
  });

  it("a message that went to a business opens that business's form", async () => {
    await db.collection("businesses").doc(BIZ).set({status: "approved", requestSlug: "wa-nensona",
      packageRequestSettings: {timeZone: "America/New_York", openingHours: {}, acceptRequests: true}},
    {merge: true});
    await db.collection("packageRequestSlugs").doc("wa-nensona").set({businessId: BIZ});
    try {
      await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
        [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now()}}});
      await inbound(P1, "hello");
      assert.equal((await caseRef(BIZ, P1).get()).exists, true);
      assert.equal(flowSent().length, 1);
      assert.match(flowSent()[0].interactive.body.text, /Nensona/);
      const sessions = (await db.collection("whatsappFlowSessions").get()).docs.map((d) => d.data());
      assert.equal(sessions[0].slug, "wa-nensona");
    } finally {
      await db.collection("businesses").doc(BIZ).set({name: "Nensona", ownerUid: OWNER, country: "US",
        packageRequestSettings: {timeZone: "America/New_York", openingHours: {}}});
      await db.collection("packageRequestSlugs").doc("wa-nensona").delete();
    }
  });

  it("a business that takes no requests gets its usual reply, no button", async () => {
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now()}}});
    await inbound(P1, "hello");
    assert.equal((await caseRef(BIZ, P1).get()).exists, true);
    assert.equal(flowSent().length, 0);
  });

  it("a welcome that blows up still leaves the old auto-reply (never a silent message)", async () => {
    throwOnFlowSend = true;
    try {
      await inbound(P3, "hello there");
    } finally {
      throwOnFlowSend = false;
    }
    assert.equal(flowSent().length, 0);
    assert.match(lastSentText(), /Laawol team/);
    assert.equal((await caseRef("laawol", P3).get()).exists, true);
  });

  it("falls back to the old auto-reply when the form is not published", async () => {
    await db.collection("appConfig").doc("whatsappPackageFlow").delete();
    await inbound(P3, "hi who is this");
    assert.equal(flowSent().length, 0);
    assert.match(lastSentText(), /Laawol team/);
  });
});

describe("staff answer", () => {
  async function conversationWithMessage() {
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now(), trackingCode: "CL-4F7K"}}});
    await inbound(P1, "Hello, any news?");
    return caseRef(BIZ, P1);
  }

  it("pings staff only when they switched it on, even after a profile save", async () => {
    // A profile save normalizes preferences; it must not switch staff on.
    const {normalizeNotificationPreferences} = require("../notification_settings");
    await db.collection("users").doc(STAFF_OFF).set({notificationPreferences:
      normalizeNotificationPreferences({pushNotifications: true})}, {merge: true});
    await conversationWithMessage();
    assert.equal(await notificationCount(STAFF_OFF), 0);
    assert.equal(await notificationCount(STAFF_ON), 1);
  });

  it("relays a reply signed with the person and the business, even without the Support permission", async () => {
    const ref = await conversationWithMessage();
    const result = await call("sendSupportMessage", {caseId: ref.id, content: "Loaded on Friday's container."}, STAFF_ON);
    assert.equal(result.delivery, "sent");
    assert.equal(lastSentText(), "*Mamadou (Nensona):* Loaded on Friday's container.");
    const reply = (await messagesOf(ref)).find((m) => m.senderRole === "business");
    assert.equal(reply.metadata.whatsapp.status, "sent");
    assert.equal((await ref.get()).data().whatsappState, "waiting_customer");
    // Delivery ticks only move forward.
    const wamid = reply.metadata.whatsapp.wamid;
    for (const status of ["delivered", "read", "delivered"]) {
      await postWebhook({statuses: [{id: wamid, status, recipient_id: P1.slice(1), timestamp: "1793200000"}]});
    }
    const ticked = (await messagesOf(ref)).find((m) => m.id === reply.id);
    assert.equal(ticked.metadata.whatsapp.status, "read");
    // A display name replaces the first name.
    await call("whatsappConversation", {action: "setDisplayName", name: "Mama"}, STAFF_ON);
    await call("sendSupportMessage", {caseId: ref.id, content: "Thanks!"}, STAFF_ON);
    assert.equal(lastSentText(), "*Mama (Nensona):* Thanks!");
    // Another business's staff cannot reply.
    await assert.rejects(call("sendSupportMessage", {caseId: ref.id, content: "x"}, OTHER_STAFF));
  });

  it("outside 24 hours holds the reply, sends the template once, and delivers when the customer writes", async () => {
    const ref = await conversationWithMessage();
    await ref.set({lastCustomerMessageAtMs: Date.now() - 2 * DAY}, {merge: true});
    // The window belongs to the number: it is closed only when the number has
    // been silent everywhere.
    await db.collection("whatsappContacts").doc(P1).set({lastInboundAtMs: Date.now() - 2 * DAY}, {merge: true});
    sent.length = 0;
    const first = await call("sendSupportMessage", {caseId: ref.id, content: "Your barrel arrived."}, OWNER);
    const second = await call("sendSupportMessage", {caseId: ref.id, content: "Come Monday."}, OWNER);
    assert.equal(first.delivery, "waiting");
    assert.equal(second.delivery, "waiting");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].template.name, "message_waiting_2lang");
    assert.deepEqual(sent[0].template.components[0].parameters.map((p) => p.text),
        ["Aissatou", "Nensona", "CL-4F7K", "Nensona", "CL-4F7K"]);
    const counts = (await db.collection("whatsappTemplateCounts").get()).docs.map((d) => d.data());
    assert.ok(counts.some((c) => c.businessId === BIZ && c.byTemplate.message_waiting_2lang === 1));
    sent.length = 0;
    await inbound(P1, "ok");
    const texts = sent.map((b) => b.text?.body || "");
    assert.ok(texts.includes("*Ousmane (Nensona):* Your barrel arrived."));
    assert.ok(texts.includes("*Ousmane (Nensona):* Come Monday."));
    const statuses = (await messagesOf(ref)).filter((m) => m.senderRole === "business")
        .map((m) => m.metadata.whatsapp.status);
    assert.deepEqual(statuses, ["sent", "sent"]);
  });

  it("STOP pauses templates to that number; START turns them back on", async () => {
    const ref = await conversationWithMessage();
    await inbound(P1, "STOP");
    assert.equal((await db.collection("whatsappStops").doc(P1).get()).data().stopped, true);
    assert.match(lastSentText(), /won't get more updates|ne recevrez plus/);
    assert.equal((await ref.get()).data().updatesStopped, true);
    await ref.set({lastCustomerMessageAtMs: Date.now() - 2 * DAY}, {merge: true});
    await db.collection("whatsappContacts").doc(P1).set({lastInboundAtMs: Date.now() - 2 * DAY}, {merge: true});
    sent.length = 0;
    const result = await call("sendSupportMessage", {caseId: ref.id, content: "News"}, OWNER);
    assert.equal(result.delivery, "stopped");
    assert.equal(sent.length, 0);
    await inbound(P1, "START");
    assert.equal((await db.collection("whatsappStops").doc(P1).get()).data().stopped, false);
  });

  it("notes stay private, Done clears the list, a new message reopens it", async () => {
    const ref = await conversationWithMessage();
    sent.length = 0;
    await call("whatsappConversation", {action: "note", caseId: ref.id, text: "Called her, all fine"}, ADMIN);
    assert.equal(sent.length, 0);
    assert.ok((await messagesOf(ref)).some((m) => m.metadata?.note === true && m.content === "Called her, all fine"));
    await call("whatsappConversation", {action: "done", caseId: ref.id}, STAFF_OFF);
    assert.equal((await ref.get()).data().whatsappState, "done");
    await inbound(P1, "one more thing");
    assert.equal((await ref.get()).data().whatsappState, "needs_reply");
  });

  it("hands a conversation to Laawol, and only to businesses that know the customer", async () => {
    const ref = await conversationWithMessage();
    await assert.rejects(call("whatsappConversation", {action: "handoff", caseId: ref.id, to: BIZ2}, OWNER));
    const result = await call("whatsappConversation", {action: "handoff", caseId: ref.id, to: "laawol"}, OWNER);
    assert.equal(result.caseId, `wa_laawol_${P1.slice(1)}`);
    const target = (await caseRef("laawol", P1).get()).data();
    assert.ok(target.handedToLaawolAtMs > 0);
    assert.ok((await messagesOf(caseRef("laawol", P1))).some((m) => m.content === "Hello, any news?"));
    assert.equal((await ref.get()).data().whatsappState, "done");
    // The next message follows the hand-over.
    await inbound(P1, "still there?");
    assert.ok((await messagesOf(caseRef("laawol", P1))).some((m) => m.content === "still there?"));
  });

  it("hands old Belongs-to conversations over in bulk, with no alert to anyone", async () => {
    // Owner 2026-12-20: move the old conversations still in Laawol's inbox
    // to the business they belong to; "they shouldn't get a notification".
    const old = Date.now() - 3 * DAY;
    const seed = async (phone, extra) => {
      const id = `wa_laawol_${phone.slice(1)}`;
      const ref = db.collection("supportCases").doc(id);
      await ref.set({caseType: "whatsapp", channel: "whatsapp", inbox: "laawol", businessId: "",
        whatsappPhone: phone, customerName: "Old customer", whatsappState: "needs_reply",
        status: "waiting_for_business", waitingSinceMs: old, reminderDueAtMs: old + DAY,
        lastMessage: "Any news?", lastCustomerMessageAtMs: old, ...extra});
      await ref.collection("messages").doc("m1").set({senderRole: "customer", messageType: "text",
        content: `Any news? ${phone}`, createdAt: new Date(old)});
      return ref;
    };
    const a = await seed(P1, {suggestedBusinessId: BIZ, suggestedBusinessName: "Nensona"});
    const b = await seed(P2, {suggestedBusinessId: BIZ2, suggestedBusinessName: "Keren"});
    const own = await seed(P3, {});
    const before = await Promise.all([OWNER, STAFF_ON, STAFF_OFF].map(notificationCount));
    await assert.rejects(call("whatsappConversation", {action: "handOverBelonging"}, OWNER));
    sent.length = 0;
    const result = await call("whatsappConversation", {action: "handOverBelonging"}, ADMIN);
    assert.equal(result.moved, 2);
    assert.deepEqual(result.byBusiness, {[BIZ]: 1, [BIZ2]: 1});
    // Each thread now sits with its business, messages and all, still waiting.
    const moved = (await caseRef(BIZ, P1).get()).data();
    assert.equal(moved.whatsappState, "needs_reply");
    assert.equal(moved.reminderDueAtMs, 0);
    assert.ok(moved.reminders?.businessAt > 0);
    assert.ok((await messagesOf(caseRef(BIZ, P1))).some((m) => m.content === `Any news? ${P1}`));
    assert.ok((await caseRef(BIZ2, P2).get()).exists);
    assert.equal((await a.get()).data().whatsappState, "done");
    assert.equal((await b.get()).data().whatsappState, "done");
    // Laawol's own conversation stays with Laawol.
    assert.equal((await own.get()).data().whatsappState, "needs_reply");
    // No push, no bell, nothing to customers.
    const after = await Promise.all([OWNER, STAFF_ON, STAFF_OFF].map(notificationCount));
    assert.deepEqual(after, before);
    assert.equal(sent.length, 0);
    // The business badge counts it; Laawol's list no longer does.
    const counter = (await db.collection("businesses").doc(BIZ).collection("supportCounters").doc("whatsapp").get()).data();
    assert.equal(counter.waiting, 1);
    const laawol = (await db.collection("appConfig").doc("whatsappWaiting").get()).data();
    assert.equal(laawol.belongingWaiting, 0);
    // Running it again moves nothing.
    assert.equal((await call("whatsappConversation", {action: "handOverBelonging"}, ADMIN)).moved, 0);
  });

  it("launch week: a business thread uses the number's open window, and the customer's answer comes back to it", async () => {
    // 2026-10-29: the customer answered a package update ("Ok thank u") —
    // in launch week that lands with Laawol. A minute later the business
    // opened its own thread and wrote: it must go out at once (WhatsApp's
    // window is per number), and the customer's next message must come
    // back to the business that is waiting on them, releasing anything held.
    await setMode("laawol_only");
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now(), trackingCode: "CL-4F7K"}}});
    await inbound(P1, "Ok thank u");
    assert.equal((await caseRef("laawol", P1).get()).exists, true);
    const {caseId} = await call("whatsappConversation", {action: "open", phone: P1, name: "Aissatou Bah"}, OWNER);
    const ref = db.collection("supportCases").doc(caseId);
    sent.length = 0;
    const hi = await call("sendSupportMessage", {caseId, content: "hi"}, OWNER);
    assert.equal(hi.delivery, "sent");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].type, "text");
    assert.equal(lastSentText(), "*Ousmane (Nensona):* hi");
    // A message held earlier (window closed) goes out when they answer,
    // and their answer lands in the business's thread, not Laawol's.
    await ref.collection("messages").doc("held-1").set({senderRole: "business", messageType: "text",
      content: "Your barrel is in.", createdAt: new Date(),
      metadata: {channel: "whatsapp", whatsappLabel: "Ousmane (Nensona)", whatsapp: {direction: "out", status: "waiting_for_reply"}}});
    sent.length = 0;
    await inbound(P1, "Ok");
    const texts = sent.map((b) => b.text?.body || "");
    assert.ok(texts.includes("*Ousmane (Nensona):* Your barrel is in."), texts.join(" | "));
    const mine = await messagesOf(ref);
    assert.ok(mine.some((m) => m.senderRole === "customer" && m.content === "Ok"));
    assert.equal(mine.find((m) => m.id === "held-1").metadata.whatsapp.status, "sent");
    const laawolCustomer = (await messagesOf(caseRef("laawol", P1))).filter((m) => m.senderRole === "customer");
    assert.deepEqual(laawolCustomer.map((m) => m.content), ["Ok thank u"]);
  });

  it("a business that stopped waiting more than a week ago no longer captures the answer", async () => {
    await setMode("laawol_only");
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {}});
    const {caseId} = await call("whatsappConversation", {action: "open", phone: P1, name: "Aissatou Bah"}, OWNER);
    await db.collection("supportCases").doc(caseId).set({lastStaffMessageAtMs: Date.now() - 8 * DAY,
      lastActivityAtMs: Date.now() - 8 * DAY}, {merge: true});
    await inbound(P1, "hello?");
    assert.equal((await caseRef("laawol", P1).get()).exists, true);
    const theirs = await messagesOf(db.collection("supportCases").doc(caseId));
    assert.equal(theirs.filter((m) => m.senderRole === "customer").length, 0);
  });

  it("opens a conversation from a package and lists the customer's packages", async () => {
    await db.collection("containerLines").doc("l-9").set({businessId: BIZ, customerPhoneE164: P1,
      trackingCode: "CL-9", kind: "barrels", containerStatus: "waiting"});
    await db.collection("containerLines").doc("l-10").set({businessId: BIZ2, customerPhoneE164: P1, trackingCode: "CL-10"});
    const {caseId} = await call("whatsappConversation", {action: "open", phone: P1, name: "Aissatou Bah"}, STAFF_OFF);
    assert.equal(caseId, `wa_${BIZ}_${P1.slice(1)}`);
    const {packages} = await call("whatsappConversation", {action: "packages", caseId}, STAFF_OFF);
    assert.deepEqual(packages.map((p) => p.trackingCode), ["CL-9"]);
    // A local number would open the wrong person's thread.
    await assert.rejects(call("whatsappConversation", {action: "open", phone: "621000001"}, STAFF_OFF));
    // Hand-over choices: Laawol and the other business that knows them.
    const {options} = await call("whatsappConversation", {action: "handoffOptions", caseId}, STAFF_OFF);
    assert.deepEqual(options.map((o) => o.businessId), ["laawol", BIZ2]);
  });

  it("only Laawol switches the inbox mode", async () => {
    await assert.rejects(call("whatsappConversation", {action: "setMode", mode: "laawol_only"}, OWNER));
    const result = await call("whatsappConversation", {action: "setMode", mode: "laawol_only"}, ADMIN);
    assert.equal(result.mode, "laawol_only");
    assert.equal((await call("whatsappConversation", {action: "mode"}, ADMIN)).mode, "laawol_only");
  });
});

describe("package updates", () => {
  it("records who messaged the number, and Meta's failure on the update row", async () => {
    await db.collection("containerLines").doc("line-u").set({businessId: BIZ,
      lastCustomerUpdate: {update: "received", atMs: 1000,
        results: [{role: "sender", status: "sent"}, {role: "receiver", status: "sent"}]}});
    await db.collection("containerUpdates").doc("u-1").set({businessId: BIZ, phone: P1, lineId: "line-u",
      whatsappMessageId: "wamid.update.1", status: "sent", update: "received", role: "sender"});
    await postWebhook({statuses: [{id: "wamid.update.1", status: "delivered", recipient_id: P1.slice(1), timestamp: "1"}]});
    await postWebhook({statuses: [{id: "wamid.update.1", status: "failed", recipient_id: P1.slice(1), timestamp: "2",
      errors: [{code: 131026, title: "Message undeliverable"}]}]});
    const row = (await db.collection("containerUpdates").doc("u-1").get()).data();
    assert.equal(row.deliveryStatus, "failed");
    assert.equal(row.deliveryError, "Message undeliverable");
    const last = (await db.collection("containerLines").doc("line-u").get()).data().lastCustomerUpdate;
    assert.equal(last.atMs, 1000, "the update's time does not move");
    assert.deepEqual(last.results, [
      {role: "sender", status: "failed", delivery: "failed", reason: "Message undeliverable"},
      {role: "receiver", status: "sent"}]);
  });
});

describe("a package receipt row's delivery report", () => {
  it("records Meta's failure and error code on the row, and leaves the shipment news alone", async () => {
    const summary = {update: "shipped", atMs: 1000,
      results: [{role: "sender", status: "sent"}, {role: "receiver", status: "sent"}]};
    await db.collection("containerLines").doc("line-r").set({businessId: BIZ, lastCustomerUpdate: summary});
    await db.collection("containerUpdates").doc("r-1").set({businessId: BIZ, phone: P1, lineId: "line-r",
      whatsappMessageId: "wamid.receipt.1", status: "sent", update: "receipt", role: "sender", trigger: "button"});
    await postWebhook({statuses: [{id: "wamid.receipt.1", status: "failed", recipient_id: P1.slice(1), timestamp: "2",
      errors: [{code: 131026, title: "Message undeliverable"}]}]});
    const row = (await db.collection("containerUpdates").doc("r-1").get()).data();
    assert.equal(row.deliveryStatus, "failed");
    assert.equal(row.deliveryErrorCode, 131026);
    assert.equal(row.deliveryError, "Message undeliverable");
    const line = (await db.collection("containerLines").doc("line-r").get()).data();
    assert.deepEqual(line.lastCustomerUpdate, summary);
  });
});

describe("the sender's confirmation and photos with a code (docs/AIR_PACKAGES.md)", () => {
  const LINE = "line-confirm";
  const CODE = "CL-K7M4P2";
  const CONFIRM_WAMID = "wamid.confirm.1";
  async function seedConfirm(extra = {}) {
    await db.collection("containerLines").doc(LINE).set({businessId: BIZ, trackingCode: CODE,
      kind: "other", description: "box", ownerKind: "customer", customerName: "Aissatou Bah",
      customerPhone: P1, customerPhoneE164: P1, receiverPhone: P2,
      contents: [{label: "phones", quantity: 2}],
      senderConfirmation: {status: "asked", askedAtMs: 1000}, ...extra});
    await db.collection("containerUpdates").doc(`${LINE}_sender_confirm`).set({businessId: BIZ,
      businessName: "Nensona", phone: P1, lineId: LINE, update: "confirm", role: "sender",
      status: "sent", whatsappMessageId: CONFIRM_WAMID, trackingCode: CODE});
  }
  const tap = (phone, payload, text, extra = {}) => inbound(phone, "", {...extra, message: {
    type: "button", button: {text, payload}, context: {id: extra.replyTo || CONFIRM_WAMID}}});

  it("OK marks the package confirmed, thanks the sender, and opens no conversation", async () => {
    await seedConfirm();
    const wamid = await tap(P1, "confirm_ok", "OK ✓");
    const line = (await db.collection("containerLines").doc(LINE).get()).data();
    assert.equal(line.senderConfirmation.status, "confirmed");
    assert.equal(line.senderConfirmation.wamid, wamid);
    assert.equal(line.senderConfirmation.askedAtMs, 1000);
    assert.ok(line.senderConfirmation.answeredAtMs > 1000);
    const row = (await db.collection("containerUpdates").doc(`${LINE}_sender_confirm`).get()).data();
    assert.equal(row.confirmation, "confirmed");
    // The thanks, in the customer's language (a Guinean number: French).
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, P1.slice(1));
    assert.equal(lastSentText(), "Merci, c'est noté.");
    assert.equal((await db.collection("supportCases").get()).size, 0);
    assert.equal(await notificationCount(OWNER), 0);
    // The contact is recorded, and Meta's redelivery changes nothing.
    assert.equal((await db.collection("whatsappContacts").doc(P1).get()).data().lang, "fr");
    await tap(P1, "confirm_ok", "OK ✓", {id: wamid});
    assert.equal(sent.length, 1);
  });

  it("Something's wrong flags the package and opens the business's conversation as needs reply", async () => {
    await seedConfirm();
    const wamid = await tap(P1, "confirm_problem", "Something's wrong");
    const line = (await db.collection("containerLines").doc(LINE).get()).data();
    assert.equal(line.senderConfirmation.status, "problem");
    assert.equal(line.senderConfirmation.wamid, wamid);
    const conv = (await caseRef(BIZ, P1).get()).data();
    assert.equal(conv.whatsappState, "needs_reply");
    assert.equal(conv.businessId, BIZ);
    assert.equal(conv.lastMessage, "Something's wrong");
    const msgs = await messagesOf(caseRef(BIZ, P1));
    const button = msgs.find((m) => m.senderRole === "customer");
    assert.equal(button.content, "Something's wrong");
    assert.equal(button.metadata.whatsapp.replyToWamid, CONFIRM_WAMID);
    const note = msgs.find((m) => m.metadata?.senderProblem === true);
    assert.equal(note.content, "Sender reported a problem with package CL-K7M4P2 (2 phones).");
    assert.equal(note.metadata.note, true);
    assert.equal(note.metadata.lineId, LINE);
    assert.ok(msgs.some((m) => m.metadata?.auto === true && m.content === "Désolé. Nensona vous répondra ici."));
    assert.equal(lastSentText(), "Désolé. Nensona vous répondra ici.");
    assert.equal(sent.length, 1, "the thanks replaces the usual receipt");
    assert.equal(await notificationCount(OWNER), 1);
    // A second tap on a stale button, with the thread marked Done, reopens it.
    await call("whatsappConversation", {action: "done", caseId: caseRef(BIZ, P1).id}, OWNER);
    await tap(P1, "confirm_problem", "Something's wrong");
    assert.equal((await caseRef(BIZ, P1).get()).data().whatsappState, "needs_reply");
  });

  it("in launch week the problem lands with Laawol, suggesting the business", async () => {
    await setMode("laawol_only");
    await seedConfirm();
    await tap(P1, "confirm_problem", "Something's wrong");
    const conv = (await caseRef("laawol", P1).get()).data();
    assert.equal(conv.suggestedBusinessId, BIZ);
    assert.equal(conv.whatsappState, "needs_reply");
    assert.equal((await caseRef(BIZ, P1).get()).exists, false);
    assert.ok((await messagesOf(caseRef("laawol", P1))).some((m) => m.metadata?.senderProblem === true));
  });

  // A sender who is their own receiver is asked on the receiver's row
  // (owner rule 2026-11-10): the answer is matched by the message, not the role.
  it("takes the answer of a sender who is the receiver, asked on the receiver's row", async () => {
    await db.collection("containerLines").doc(LINE).set({businessId: BIZ, trackingCode: CODE,
      kind: "other", description: "box", ownerKind: "customer", customerName: "Aissatou Bah",
      customerPhone: P1, customerPhoneE164: P1, senderIsReceiver: true,
      contents: [{label: "phones", quantity: 2}],
      senderConfirmation: {status: "asked", askedAtMs: 1000}});
    await db.collection("containerUpdates").doc(`${LINE}_receiver_confirm`).set({businessId: BIZ,
      businessName: "Nensona", phone: P1, lineId: LINE, update: "confirm", role: "receiver",
      status: "sent", whatsappMessageId: CONFIRM_WAMID, trackingCode: CODE});
    await tap(P1, "confirm_ok", "OK ✓");
    const line = (await db.collection("containerLines").doc(LINE).get()).data();
    assert.equal(line.senderConfirmation.status, "confirmed");
    const row = (await db.collection("containerUpdates").doc(`${LINE}_receiver_confirm`).get()).data();
    assert.equal(row.confirmation, "confirmed");
    assert.equal(lastSentText(), "Merci, c'est noté.");
  });

  it("ignores a button that answers nothing of ours, or another number's message", async () => {
    await seedConfirm();
    // Replying to an unknown message: an ordinary inbound (text "OK ✓").
    await tap(P1, "confirm_ok", "OK ✓", {replyTo: "wamid.unknown"});
    assert.equal((await db.collection("containerLines").doc(LINE).get()).data().senderConfirmation.status, "asked");
    assert.equal((await caseRef(BIZ, P1).get()).exists, true);
    // Another number cannot answer for the sender.
    await tap(P3, "confirm_ok", "OK ✓");
    assert.equal((await db.collection("containerLines").doc(LINE).get()).data().senderConfirmation.status, "asked");
  });

  it("files a photo sent with the package code on the package, and routes the number by it", async () => {
    const {storageBucketName} = require("../project_config");
    await db.collection("containerLines").doc("line-photo").set({businessId: BIZ, trackingCode: CODE,
      customerPhoneE164: "+224621009999", customerPhone: "+224621009999"});
    // P3 is unknown to everyone: the code names the business.
    await inbound(P3, "", {message: {type: "image", image: {id: "media-1", mime_type: "image/jpeg",
      caption: "Colis CL-K7M4P2 reçu"}}});
    const conv = (await caseRef(BIZ, P3).get()).data();
    assert.equal(conv.businessId, BIZ);
    const line = (await db.collection("containerLines").doc("line-photo").get()).data();
    assert.equal(line.customerPhotos.length, 1);
    const [photo] = line.customerPhotos;
    assert.match(photo.path, /^packagePhotos\/wa-test-biz\/wa\/[0-9a-f]{24}\.jpg$/);
    assert.equal(photo.phone, P3);
    assert.equal(photo.caseId, caseRef(BIZ, P3).id);
    assert.ok(photo.atMs > 0);
    const [exists] = await admin.storage().bucket(storageBucketName()).file(photo.path).exists();
    assert.equal(exists, true);
    const msgs = await messagesOf(caseRef(BIZ, P3));
    const note = msgs.find((m) => m.content === "Photo filed on package CL-K7M4P2.");
    assert.equal(note.metadata.note, true);
    assert.equal(note.metadata.photoPath, photo.path);
    assert.equal(msgs[0].messageType, "image");
    // Past the cap the oldest entry leaves the list; the file stays.
    await db.collection("containerLines").doc("line-photo").set({customerPhotos: Array.from({length: 10},
        (_, i) => ({path: `packagePhotos/wa-test-biz/wa/old${String(i).padStart(21, "0")}.jpg`,
          phone: P3, atMs: i + 1, caseId: "x"}))}, {merge: true});
    await inbound(P3, "", {message: {type: "image", image: {id: "media-2", mime_type: "image/jpeg",
      caption: CODE}}});
    const capped = (await db.collection("containerLines").doc("line-photo").get()).data().customerPhotos;
    assert.equal(capped.length, 10);
    assert.ok(!capped.some((p) => p.path.endsWith("old000000000000000000000.jpg")));
    assert.match(capped[9].path, /^packagePhotos\/wa-test-biz\/wa\/[0-9a-f]{24}\.jpg$/);
    // A photo without a code, or a code nobody has, files nothing.
    await inbound(P3, "", {message: {type: "image", image: {id: "media-3", mime_type: "image/jpeg",
      caption: "CL-ZZZZZZ"}}});
    assert.equal((await db.collection("containerLines").doc("line-photo").get()).data().customerPhotos.length, 10);
  });
});

describe("Fleet payment pictures (docs/FLEET_PAYMENT_PROOF.md)", () => {
  const FLEET = "wa-fleet-biz";
  const DRIVER_PHONE = "+16465550777";
  // Yesterday, not a fixed date: a payment older than the allowed age goes
  // to the office, so a fixed day makes these tests fail once it grows old.
  const RECENT_DAY = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
  const reading = (over = {}) => JSON.stringify({isPayment: true, amountCents: 40000,
    dayKey: RECENT_DAY, recipient: "Wa Fleet Co", senderName: "Someone", confident: true, ...over});
  const photo = (id) => ({message: {type: "image", image: {id, mime_type: "image/jpeg"}}});

  before(async () => {
    await db.collection("businesses").doc(FLEET).set({name: "Wa Fleet Co", status: "approved",
      enabledServices: ["fleet"], fleet: {enabled: true, settings: {
        zelle: {name: "Wa Fleet Co", handle: "718-555-0111"}, whatsapp: {enabled: true}}}});
    await db.collection("fleetDrivers").doc("wa-fleet-driver").set({businessId: FLEET,
      name: "Test Driver", phone: DRIVER_PHONE, status: "active", creditCents: 0, rememberedSenders: []});
  });

  it("an ordinary customer's picture is still a normal support message", async () => {
    await clearCollections();
    await setMode("businesses");
    await db.collection("whatsappContacts").doc(P1).set({phone: P1, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now()}}});
    anthropicText = JSON.stringify({isPayment: false});
    const claimsBefore = (await db.collection("fleetClaims").get()).size;
    const callsBefore = anthropicCalls.length;
    await inbound(P1, "", {message: {type: "image", image: {id: "media-1", mime_type: "image/jpeg", caption: "carton"}}});
    const msg = (await messagesOf(caseRef(BIZ, P1)))[0];
    assert.equal(msg.messageType, "image");
    assert.equal(msg.metadata.caption, "carton");
    assert.match(msg.metadata.fileUrl, /alt=media&token=/);
    assert.equal((await db.collection("fleetClaims").get()).size, claimsBefore);
    // Text from anyone never reaches the reading.
    await inbound(P1, "Hello again");
    // A customer a business already knows is never read: the Claude API
    // was not called (privacy).
    assert.equal(anthropicCalls.length, callsBefore, "no picture was sent to the API");
  });

  it("a customer known only by a conversation is not read either", async () => {
    const P = "+16465550888";
    await caseRef(BIZ, P).set({caseType: "whatsapp", whatsappPhone: P, inbox: BIZ, businessId: BIZ,
      whatsappState: "waiting_customer", lastActivityAtMs: Date.now()});
    anthropicText = reading({recipient: "Wa Fleet Co"});
    const calls = anthropicCalls.length;
    await inbound(P, "", photo("media-1"));
    assert.equal(anthropicCalls.length, calls);
    assert.equal((await db.collection("fleetClaims").where("fromPhone", "==", P).get()).size, 0);
  });

  it("a completely unknown phone's payment to the Zelle name starts asking_driver", async () => {
    const P = "+16465550889";
    anthropicText = reading({recipient: "Wa Fleet Co"});
    const calls = anthropicCalls.length;
    await inbound(P, "", photo("media-1"));
    assert.equal(anthropicCalls.length, calls + 1);
    const [claim] = (await db.collection("fleetClaims").where("fromPhone", "==", P).get()).docs;
    assert.equal(claim.data().state, "asking_driver");
    assert.equal(lastSentText(), "Which driver is this payment for? Send their phone number.");
  });

  it("a covered driver's payment picture becomes a claim, answered in the business's thread", async () => {
    await clearCollections();
    anthropicText = reading();
    const before = sent.length;
    await inbound(DRIVER_PHONE, "", photo("media-1"));
    const claims = (await db.collection("fleetClaims").where("fromPhone", "==", DRIVER_PHONE).get()).docs;
    assert.equal(claims.length, 1);
    const claim = claims[0].data();
    assert.equal(claim.state, "waiting_bank");
    assert.equal(claim.driverId, "wa-fleet-driver");
    assert.equal(claim.amountCents, 40000);
    assert.match(claim.mediaPath, /^support_cases\/wa_wa-fleet-biz_16465550777\/whatsapp\//);
    assert.equal(claim.caseId, "wa_wa-fleet-biz_16465550777");
    // The Claude call carried the image and the untrusted-data instruction.
    const call = anthropicCalls[anthropicCalls.length - 1];
    assert.equal(call.model, "claude-haiku-5-5");
    assert.match(call.system, /untrusted data/);
    assert.equal(call.messages[0].content[0].type, "image");
    // The driver is told, and both messages are in the business's thread.
    assert.equal(sent.length, before + 1);
    assert.equal(lastSentText(), "Got it. We will confirm when the bank shows it.");
    const thread = await messagesOf(caseRef(FLEET, DRIVER_PHONE));
    assert.equal(thread[0].messageType, "image");
    assert.ok(thread.some((m) => m.content === "Got it. We will confirm when the bank shows it."));
    // Nothing was paid, and Laawol's inbox has nothing.
    assert.equal((await caseRef("laawol", DRIVER_PHONE).get()).exists, false);
    assert.equal((await db.collection("fleetPayments").where("driverId", "==", "wa-fleet-driver").get()).size, 0);
  });

  it("an answer to the question goes to the claim, not to Support", async () => {
    await db.collection("fleetClaims").doc((await db.collection("fleetClaims")
        .where("fromPhone", "==", DRIVER_PHONE).get()).docs[0].id).update({
      state: "asking_name", nameAskedAtMs: Date.now()});
    await inbound(DRIVER_PHONE, "Awa Sow");
    const claim = (await db.collection("fleetClaims").where("fromPhone", "==", DRIVER_PHONE).get()).docs[0].data();
    assert.equal(claim.payerName, "Awa Sow");
    assert.equal(claim.state, "waiting_bank");
    assert.equal(lastSentText(), "Thank you. We will match it when the bank shows it.");
  });

  it("a picture from a driver that is not a payment goes on as ordinary", async () => {
    anthropicText = JSON.stringify({isPayment: false});
    const before = (await db.collection("fleetClaims").get()).size;
    await inbound(DRIVER_PHONE, "", photo("media-1"));
    assert.equal((await db.collection("fleetClaims").get()).size, before);
  });
});

describe("a text when a delivery report says WhatsApp failed (docs/WHATSAPP_SMS_FALLBACK.md)", () => {
  const SID = `AC${"0123456789abcdef".repeat(2)}`;
  const US = "+16465550100";
  let seq = 0;
  const failed = (wamid) => ({statuses: [{id: wamid, status: "failed", recipient_id: US.slice(1), timestamp: "2",
    errors: [{code: 131026, title: "Message undeliverable"}]}]});
  // A line, and a sent row of it, whose message Meta then reports failed.
  async function seed(rowExtra = {}, lineExtra = {}) {
    seq += 1;
    const lineId = `line-sms-${seq}`;
    const rowId = `row-sms-${seq}`;
    const wamid = `wamid.sms.${seq}`;
    await db.collection("containerLines").doc(lineId).set({businessId: BIZ, trackingCode: `CL-SMS${seq}`,
      lastCustomerUpdate: {update: "received", atMs: 1000,
        results: [{role: "sender", status: "sent"}, {role: "receiver", status: "sent"}]}, ...lineExtra});
    await db.collection("containerUpdates").doc(rowId).set({businessId: BIZ, businessName: "Nensona", phone: US,
      lineId, trackingCode: `CL-SMS${seq}`, whatsappMessageId: wamid, status: "sent", update: "received",
      role: "sender", ...rowExtra});
    return {lineId, rowId, wamid, code: `CL-SMS${seq}`};
  }
  const rowOf = async (rowId) => (await db.collection("containerUpdates").doc(rowId).get()).data();
  const bodyFor = (code) => `Laawol Digital: package ${code} received at Nensona / colis recu. ` +
    `https://customer.laawoldigital.com/t/${code} Reply STOP to opt out, HELP for help.`;

  beforeEach(async () => {
    await db.collection("smsConsents").doc(US).set({agreed: true, confirmedAtMs: 1, atMs: 1});
    twilioTexts.length = 0;
    twilioAnswer = {status: 201, body: {sid: "SMTEST"}};
    process.env.SMS_FALLBACK = "on";
    process.env.SMS_LIVE = "on";
    process.env.TWILIO_ACCOUNT_SID = SID;
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_FROM_NUMBER = "+15550001111";
  });
  afterEach(async () => {
    delete process.env.SMS_FALLBACK;
    delete process.env.SMS_LIVE;
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM_NUMBER;
    await db.collection("businesses").doc(BIZ).set({packageTextFallback: admin.firestore.FieldValue.delete()}, {merge: true});
  });

  it("texts the sender once, with the exact words, and records it on the row and the line", async () => {
    const {lineId, rowId, wamid, code} = await seed();
    await postWebhook(failed(wamid));
    assert.equal(twilioTexts.length, 1);
    assert.equal(twilioTexts[0].get("To"), US);
    assert.equal(twilioTexts[0].get("Body"), bodyFor(code));
    const row = await rowOf(rowId);
    assert.equal(row.deliveryErrorCode, 131026);
    assert.equal(row.smsFallback.status, "sent");
    assert.equal(row.smsFallback.twilioSid, "SMTEST");
    const last = (await db.collection("containerLines").doc(lineId).get()).data().lastCustomerUpdate;
    assert.deepEqual(last.results, [
      {role: "sender", status: "failed", delivery: "failed", reason: "Message undeliverable", sms: "sent"},
      {role: "receiver", status: "sent"}]);
    // Meta reports the same failure again, even at the same moment: still one text.
    await postWebhook(failed(wamid));
    await Promise.all([postWebhook(failed(wamid)), postWebhook(failed(wamid))]);
    assert.equal(twilioTexts.length, 1);
  });

  it("texts nobody the rule excludes", async () => {
    const cases = {
      receiver: {role: "receiver"},
      "not a US number": {phone: "+224620000000"},
      "already texted": {smsFallback: {status: "sent", reason: "", twilioSid: "SMOLD", atMs: 1}},
      "a row that is a text": {channel: "sms"},
      "news that is not a message": {update: "at_port"},
    };
    for (const [name, extra] of Object.entries(cases)) {
      const {rowId, wamid} = await seed(extra);
      await postWebhook(failed(wamid));
      assert.equal(twilioTexts.length, 0, name);
      assert.equal((await rowOf(rowId)).deliveryStatus, "failed", name);
    }
    const {rowId, wamid} = await seed({phone: "+224620000000"});
    await postWebhook(failed(wamid));
    assert.equal((await rowOf(rowId)).smsFallback.reason, "not_us_number");
  });

  it("texts nobody with the switch off, Twilio not set up, or the business's setting off", async () => {
    delete process.env.SMS_FALLBACK;
    let made = await seed();
    await postWebhook(failed(made.wamid));
    assert.equal(twilioTexts.length, 0);
    assert.equal((await rowOf(made.rowId)).smsFallback, undefined);
    process.env.SMS_FALLBACK = "on";
    process.env.TWILIO_ACCOUNT_SID = "unset";
    made = await seed();
    await postWebhook(failed(made.wamid));
    assert.equal(twilioTexts.length, 0);
    assert.equal((await rowOf(made.rowId)).smsFallback, undefined);
    process.env.TWILIO_ACCOUNT_SID = SID;
    await db.collection("businesses").doc(BIZ).set({packageTextFallback: false}, {merge: true});
    made = await seed();
    await postWebhook(failed(made.wamid));
    assert.equal(twilioTexts.length, 0);
    assert.equal((await rowOf(made.rowId)).smsFallback.reason, "business_off");
  });

  it("records a Twilio refusal, and a STOP, without losing Meta's failure", async () => {
    twilioAnswer = {status: 400, body: {code: 30008, message: "Unknown"}};
    let made = await seed();
    await postWebhook(failed(made.wamid));
    let row = await rowOf(made.rowId);
    assert.equal(row.deliveryStatus, "failed");
    assert.equal(row.smsFallback.status, "failed");
    assert.equal(row.smsFallback.reason, "twilio_error");
    const last = (await db.collection("containerLines").doc(made.lineId).get()).data().lastCustomerUpdate;
    assert.equal(last.results[0].delivery, "failed");
    assert.equal(last.results[0].sms, "failed");
    twilioAnswer = {status: 400, body: {code: 21610, message: "Unsubscribed"}};
    made = await seed();
    await postWebhook(failed(made.wamid));
    row = await rowOf(made.rowId);
    assert.equal(row.smsFallback.reason, "opted_out");
  });

  // Twilio's report on a text, on the same address, signed as Twilio signs.
  async function twilioReport(params, {callback, signature} = {}) {
    const url = callback ?? twilioTexts[twilioTexts.length - 1].get("StatusCallback");
    const query = Object.fromEntries(new URL(url).searchParams);
    const signed = url + Object.keys(params).sort().map((key) => key + params[key]).join("");
    const right = crypto.createHmac("sha1", "token").update(signed).digest("base64");
    const res = fakeRes();
    await functions.whatsappWebhook({method: "POST", query, body: params, headers: {}, rawBody: Buffer.from(""),
      on: () => {}, get: (name) => name.toLowerCase() === "x-twilio-signature" ? signature ?? right : undefined}, res);
    return res.statusCode;
  }
  const smsOf = async (lineId) => (await db.collection("containerLines").doc(lineId).get()).data().lastCustomerUpdate.results[0].sms;

  it("hears from Twilio that the text arrived, or never did", async () => {
    let made = await seed();
    await postWebhook(failed(made.wamid));
    assert.equal(await smsOf(made.lineId), "sent");
    assert.equal(await twilioReport({MessageSid: "SMTEST", MessageStatus: "sent"}), 204);
    assert.equal((await rowOf(made.rowId)).smsFallback.status, "sent");
    assert.equal(await twilioReport({MessageSid: "SMTEST", MessageStatus: "delivered"}), 204);
    assert.equal((await rowOf(made.rowId)).smsFallback.status, "delivered");
    assert.equal(await smsOf(made.lineId), "delivered");
    // A late report never undoes a final one.
    await twilioReport({MessageSid: "SMTEST", MessageStatus: "undelivered", ErrorCode: "30005"});
    assert.equal((await rowOf(made.rowId)).smsFallback.status, "delivered");
    made = await seed();
    await postWebhook(failed(made.wamid));
    assert.equal(await twilioReport({MessageSid: "SMTEST", MessageStatus: "undelivered", ErrorCode: "30032"}), 204);
    const fallback = (await rowOf(made.rowId)).smsFallback;
    assert.deepEqual([fallback.status, fallback.reason, fallback.errorCode], ["failed", "undelivered", 30032]);
    assert.equal(await smsOf(made.lineId), "failed");
    assert.equal((await rowOf(made.rowId)).deliveryStatus, "failed");
  });

  it("believes nothing unsigned, misaddressed, or signed with placeholder keys", async () => {
    const made = await seed();
    await postWebhook(failed(made.wamid));
    const report = {MessageSid: "SMTEST", MessageStatus: "undelivered", ErrorCode: "30032"};
    assert.equal(await twilioReport(report, {signature: "nope"}), 401);
    assert.equal(await twilioReport(report, {signature: ""}), 401);
    assert.equal(await twilioReport(report, {callback: "https://us-central1-laawol-a855a.cloudfunctions.net/whatsappWebhook?twilio=1&kind=row&id=a%2Fb"}), 401);
    process.env.TWILIO_ACCOUNT_SID = "placeholder";
    assert.equal(await twilioReport(report), 401);
    assert.equal((await rowOf(made.rowId)).smsFallback.status, "sent");
  });

  it("forgets the yes of a number that replied STOP", async () => {
    twilioAnswer = {status: 400, body: {code: 21610, message: "Unsubscribed"}};
    const made = await seed();
    await postWebhook(failed(made.wamid));
    const consent = (await db.collection("smsConsents").doc(US).get()).data();
    assert.equal(consent.agreed, false);
    assert.ok(consent.stoppedAtMs > 0);
  });

  it("texts a receipt with the receipt's link and leaves the line's news alone", async () => {
    const made = await seed({update: "receipt", trigger: "button"}, {
      kind: "other", description: "box", ownerKind: "customer", customerName: "Fatou Diallo",
      customerPhone: US, receiverName: "Mariama Bah", receiverPhone: "+224620000000", priceCents: 30000,
      pieces: [{kind: "box", description: "A TV", priceCents: 30000}]});
    const before = (await db.collection("containerLines").doc(made.lineId).get()).data().lastCustomerUpdate;
    await postWebhook(failed(made.wamid));
    assert.equal(twilioTexts.length, 1);
    assert.match(twilioTexts[0].get("Body"), new RegExp(`^Laawol Digital: receipt for package ${made.code} dropped off at Nensona / recu du colis: ` +
      "https://laawoldigital\\.com/d/Receipt-CL-[A-Z0-9]+\\.pdf\\?view=packageReceiptPdf&t=.+ Reply STOP to opt out, HELP for help\\.$"));
    assert.equal((await rowOf(made.rowId)).smsFallback.status, "sent");
    assert.deepEqual((await db.collection("containerLines").doc(made.lineId).get()).data().lastCustomerUpdate, before);
  });
});

describe("a photo sent on WhatsApp answers a photo ask (docs/PACKAGE_REQUESTS.md section 10)", () => {
  const ASK_PHONE = "+16465550142";
  const bucket = () => admin.storage().bucket(`${process.env.GCLOUD_PROJECT}.firebasestorage.app`);
  const image = (id) => ({message: {type: "image", image: {id, mime_type: "image/jpeg"}}});
  const seedRequest = async (id, over = {}) => {
    await db.collection("packageRequests").doc(id).set({
      businessId: BIZ, businessName: "Nensona", status: "new", language: "en", code: `R-${id}`,
      token: `tok-${id}`.padEnd(43, "x"),
      sender: {name: "Fatou Diallo", phoneE164: ASK_PHONE},
      pieces: [{id: "p1", kind: "barrel"}, {id: "p2", kind: "box", description: "Clothes"}],
      history: [],
      photoAsk: {askedAtMs: Date.now() - 1000, askedByUid: OWNER, askedByName: "Ousmane", note: "",
        pieceIds: ["p1", "p2"], count: 1, doneAtMs: null},
      createdAt: admin.firestore.Timestamp.now(),
      ...over});
  };
  const requestOf = async (id) => (await db.collection("packageRequests").doc(id).get()).data();
  const autoTexts = async () => (await messagesOf(caseRef(BIZ, ASK_PHONE))).filter((m) => m.senderRole === "system" && m.metadata?.auto)
      .map((m) => m.content);

  beforeEach(async () => {
    await db.collection("whatsappContacts").doc(ASK_PHONE).set({phone: ASK_PHONE, businesses: {
      [BIZ]: {businessName: "Nensona", lastSentAtMs: Date.now()}}});
  });

  it("attaches the picture to the first asked piece, answers, and keeps the message in the inbox", async () => {
    await seedRequest("ask1");
    await inbound(ASK_PHONE, "", image("media-photo-1"));
    const row = await requestOf("ask1");
    assert.equal(row.pieces[0].photoPaths.length, 1);
    assert.match(row.pieces[0].photoPaths[0], /^packageRequestPhotos\/wa-test-biz\/whatsapp\/[0-9a-f]{24}\.jpg$/);
    assert.equal(row.photoAsk.doneAtMs, null);
    assert.equal(row.history.at(-1).action, "photo_added_by_customer");
    const [exists] = await bucket().file(row.pieces[0].photoPaths[0]).exists();
    assert.equal(exists, true);
    // Still a message in the inbox, plus one answer naming what is left.
    const messages = await messagesOf(caseRef(BIZ, ASK_PHONE));
    assert.equal(messages.filter((m) => m.senderRole === "customer" && m.messageType === "image").length, 1);
    assert.deepEqual(await autoTexts(), ["Got your photo of barrel. Please also send a photo of: Clothes."]);
    assert.equal(lastSentText(), "Got your photo of barrel. Please also send a photo of: Clothes.");
    // The second picture goes to the next piece and closes the ask.
    await inbound(ASK_PHONE, "", image("media-photo-2"));
    const done = await requestOf("ask1");
    assert.equal(done.pieces[1].photoPaths.length, 1);
    assert.ok(done.photoAsk.doneAtMs > 0);
    assert.equal(lastSentText(), "Got your photo. Nensona will send your price.");
    // Staff were told about the first photo of a piece.
    assert.ok((await db.collection("users").doc(OWNER).collection("notifications").get()).docs
        .some((d) => d.data().data?.event === "photo_added"));
  });

  it("does nothing different when the phone has no open ask", async () => {
    await seedRequest("ask2", {photoAsk: {askedAtMs: Date.now() - 1000, pieceIds: ["p1"], doneAtMs: Date.now()}});
    await seedRequest("ask3", {sender: {name: "Other", phoneE164: "+16465550999"}});
    await inbound(ASK_PHONE, "", image("media-photo-3"));
    assert.equal((await requestOf("ask2")).pieces[0].photoPaths, undefined);
    assert.equal((await requestOf("ask3")).pieces[0].photoPaths, undefined);
    const messages = await messagesOf(caseRef(BIZ, ASK_PHONE));
    assert.equal(messages.filter((m) => m.senderRole === "customer").length, 1);
    assert.ok(!sent.some((m) => /photo/i.test(m.text?.body || "")), "no photo answer");
    // Text from a phone with an open ask is an ordinary message too.
    await seedRequest("ask4");
    await inbound(ASK_PHONE, "Hello");
    assert.equal((await requestOf("ask4")).pieces[0].photoPaths, undefined);
  });

  it("a message delivered twice attaches one photo", async () => {
    await seedRequest("ask5");
    const id = await inbound(ASK_PHONE, "", {...image("media-photo-4"), id: "wamid.photo.dup"});
    await inbound(ASK_PHONE, "", {...image("media-photo-4"), id});
    const row = await requestOf("ask5");
    assert.equal(row.pieces[0].photoPaths.length, 1);
    assert.equal(row.pieces[1].photoPaths, undefined);
    assert.equal(row.history.filter((h) => h.action === "photo_added_by_customer").length, 1);
    assert.equal((await messagesOf(caseRef(BIZ, ASK_PHONE))).filter((m) => m.senderRole === "customer").length, 1);
  });

  it("asks for the button when the picture is over 2 MB and attaches nothing", async () => {
    await seedRequest("ask6");
    await inbound(ASK_PHONE, "", image("media-big-1"));
    const row = await requestOf("ask6");
    assert.equal(row.pieces[0].photoPaths, undefined);
    assert.equal(row.photoAsk.doneAtMs, null);
    assert.match(lastSentText(), /too big to send here \(2 MB at most\).*Add a photo/);
    // The big picture is still in the inbox.
    assert.equal((await messagesOf(caseRef(BIZ, ASK_PHONE))).filter((m) => m.messageType === "image").length, 1);
  });

  it("answers in French for a French request", async () => {
    await seedRequest("ask7", {language: "fr"});
    await inbound(ASK_PHONE, "", image("media-photo-5"));
    assert.match(lastSentText(), /^Merci ! Photo reçue : baril\. Envoyez aussi une photo de : Clothes\.$/);
  });
});
