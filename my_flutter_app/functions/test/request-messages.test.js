"use strict";

// docs/REQUEST_VOICE.md: the pure rules of messages on a request.
const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const rm = require("../request_messages");
const pr = require("../package_requests");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);
const b64 = (bytes) => Buffer.alloc(bytes, 1).toString("base64");
const voice = (extra = {}) => ({kind: "voice", mime: "audio/webm",
  audioBase64: b64(900), durationMs: 4000, ...extra});

describe("validateSend", () => {
  it("accepts text and trims it", () => {
    const r = rm.validateSend({kind: "text", text: "  Hello  "});
    assert.equal(r.ok, true);
    assert.deepEqual(r.message, {kind: "text", text: "Hello"});
  });

  it("refuses empty and too-long text", () => {
    assert.equal(rm.validateSend({kind: "text", text: "  "}).reason,
        "message_empty");
    assert.equal(rm.validateSend({kind: "text", text: "a".repeat(1001)})
        .reason, "message_too_long");
    assert.equal(rm.validateSend({kind: "text", text: "a".repeat(1000)}).ok,
        true);
  });

  it("allows a phone number in text at any time", () => {
    const r = rm.validateSend({kind: "text",
      text: "Call me on +1 (555) 123-4567"});
    assert.equal(r.ok, true);
  });

  it("checks voice length, size and type", () => {
    assert.equal(rm.validateSend(voice()).ok, true);
    assert.equal(rm.validateSend(voice({durationMs: 999})).reason,
        "voice_too_short");
    assert.equal(rm.validateSend(voice({durationMs: 300000})).ok, true);
    assert.equal(rm.validateSend(voice({durationMs: 300001})).reason,
        "voice_too_long");
    assert.equal(rm.validateSend(voice({
      audioBase64: b64(10 * 1024 * 1024 + 1)})).reason, "voice_too_long");
    assert.equal(rm.validateSend(voice({mime: "image/png"})).reason,
        "message_empty");
    assert.equal(rm.validateSend(voice({audioBase64: ""})).reason,
        "message_empty");
    assert.equal(rm.validateSend({kind: "photo"}).ok, false);
  });

  it("picks the file extension", () => {
    assert.equal(rm.validateSend(voice({mime: "audio/mp4"})).message.ext,
        "m4a");
    assert.equal(rm.validateSend(voice({mime: "audio/webm;codecs=opus"}))
        .message.ext, "webm");
    assert.equal(rm.audioPath("b1", "r1", "m1", "m4a"),
        "requestMessages/b1/r1/m1.m4a");
  });
});

describe("conversationState", () => {
  it("is open while the request is open", () => {
    for (const status of ["new", "estimate_sent", "confirmed", "received"]) {
      assert.deepEqual(rm.conversationState({status}, NOW),
          {open: true, closedReason: ""});
    }
  });

  it("stays open 7 days after the request ends, then closes", () => {
    const row = (days) => ({status: "cancelled",
      closedAtMs: NOW - days * DAY});
    assert.equal(rm.conversationState(row(6), NOW).open, true);
    assert.deepEqual(rm.conversationState(row(8), NOW),
        {open: false, closedReason: "done"});
  });

  it("closes 7 days after delivery", () => {
    const row = (days) => ({status: "received",
      deliveredAtMs: NOW - days * DAY});
    assert.equal(rm.conversationState(row(3), NOW).open, true);
    assert.equal(rm.conversationState(row(9), NOW).closedReason, "done");
  });

  it("closes a child of an ask at once when another was chosen", () => {
    const child = {status: "estimate_sent", askId: "a1",
      ask: {state: "lost"}};
    assert.deepEqual(rm.conversationState(child, NOW),
        {open: false, closedReason: "chosen_other"});
    assert.equal(rm.conversationState({...child, ask: {state: "open"}}, NOW)
        .open, true);
  });
});

describe("summary", () => {
  it("counts unread for the other side and clears for the reader", () => {
    let s = rm.summaryAfterSend(null, "customer", NOW);
    assert.deepEqual(s, {count: 1, lastAtMs: NOW, lastFrom: "customer",
      unreadForBusiness: 1, unreadForCustomer: 0});
    s = rm.summaryAfterSend(s, "business", NOW + 1);
    assert.equal(s.unreadForCustomer, 1);
    assert.equal(s.unreadForBusiness, 1);
    assert.equal(rm.waitingForBusiness({messages: s}), true);
    s = rm.summaryAfterRead(s, "business");
    assert.equal(s.unreadForBusiness, 0);
    assert.equal(s.unreadForCustomer, 1);
    assert.equal(rm.waitingForBusiness({messages: s}), false);
    assert.deepEqual(rm.summaryAfterRead(s, "admin"), s);
  });

  it("reads a missing summary as zeros", () => {
    assert.deepEqual(rm.summaryOf(undefined), {count: 0, lastAtMs: 0,
      lastFrom: "", unreadForBusiness: 0, unreadForCustomer: 0});
  });
});

describe("views", () => {
  it("shows a voice message with its link, or expired without one", () => {
    const stored = rm.messageDoc({from: "business", uid: "u1",
      name: "Fatou", message: rm.validateSend(voice()).message,
      path: "requestMessages/b/r/m.webm", nowMs: NOW});
    assert.equal(stored.expireAtMs, NOW + 365 * DAY);
    const seen = rm.messageView("m1", stored, "https://x");
    assert.equal(seen.audioUrl, "https://x");
    assert.equal(seen.byName, "Fatou");
    assert.equal(seen.audioPath, undefined);
    const gone = rm.messageView("m1", {...stored, ...rm.expiredPatch(stored)},
        "");
    assert.equal(gone.expired, true);
    assert.equal(gone.audioUrl, undefined);
  });

  it("hides the name of a customer message", () => {
    const stored = rm.messageDoc({from: "customer", uid: "", name: "Ann",
      message: {kind: "text", text: "hi"}, path: "", nowMs: NOW});
    assert.equal(rm.messageView("m", stored).byName, "");
    assert.equal(rm.messageView("m", stored).text, "hi");
  });

  it("the request view carries the summary and whether it is open", () => {
    const view = pr.publicRequestView("r1", {status: "estimate_sent",
      messages: {count: 2, lastAtMs: NOW, lastFrom: "business",
        unreadForCustomer: 1}}, {}, {nowMs: NOW});
    assert.equal(view.messagesOpen, true);
    assert.equal(view.messagesClosedReason, "");
    assert.equal(view.messages.count, 2);
    assert.equal(view.messages.unreadForCustomer, 1);
  });
});

describe("words", () => {
  it("push and WhatsApp text in both languages", () => {
    assert.equal(rm.staffPushText("voice", "en").title,
        "New voice message from a customer");
    assert.equal(rm.staffPushText("text", "fr").title,
        "Nouveau message d'un client");
    assert.equal(rm.staffPushText("voice", "fr").title,
        "Nouveau message vocal d'un client");
    assert.match(rm.whatsappText("Keren", "voice", "en").body,
        /Keren sent you a voice message about your request\. Tap to listen\./);
    assert.match(rm.customerPushText("Keren", "text", "fr").body, /Keren/);
  });
});

describe("the callable's source contract", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
      "utf8");
  const rules = fs.readFileSync(path.join(__dirname, "..", "..",
      "firestore.rules"), "utf8");

  it("is capped at 2 instances and rate limits sends to 60 an hour", () => {
    assert.match(source,
        /exports\.requestMessages = onCall\(\s*\{[^}]*?maxInstances: 2/);
    assert.equal(rm.LIMIT.SEND_PER_HOUR, 60);
  });

  it("WhatsApp stays behind platformConfig/requestVoice.whatsapp", () => {
    assert.match(source, /doc\("requestVoice"\)/);
    assert.match(source, /gate\.whatsapp !== true/);
  });

  it("clients never read the messages subcollection", () => {
    assert.match(rules,
        /match \/messages\/\{messageId\} \{\s*allow read, write: if false;/);
  });
});
