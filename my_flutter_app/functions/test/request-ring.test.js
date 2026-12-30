"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const ring = require("../request_ring");

describe("request ring", () => {
  it("rings only for new requests, asks and paid barrels", () => {
    for (const e of ["new", "ask_new", "card_paid"]) {
      assert.equal(ring.eventRings(e), true, e);
    }
    for (const e of ["confirmed", "waiting_1h", "waiting_4h", "stale_new",
      "customer_declined", "ask_won", "", undefined]) {
      assert.equal(ring.eventRings(e), false, String(e));
    }
  });

  it("makes a safe, stable tag: request-<id> (docs/REQUEST_REMINDERS.md)",
      () => {
        assert.equal(ring.ringTag("abc123"), "request-abc123");
        assert.equal(ring.ringTag("a/b c"), "request-abc");
        assert.ok(ring.ringTag("x".repeat(200)).length <= 64);
      });

  it("knows the reminders: 20-minute steps, 4 h, ask ending, 3 days", () => {
    for (const e of ["waiting_20m", "waiting_40m", "waiting_60m",
      "waiting_80m", "waiting_100m", "waiting_120m", "waiting_4h",
      "waiting_1h", "ask_ending", "stale_new"]) {
      assert.equal(ring.eventIsReminder(e), true, e);
      assert.equal(ring.eventRings(e), false, e);
    }
    for (const e of ["new", "ask_new", "confirmed", "photo_added",
      "message", "waiting_", "", undefined]) {
      assert.equal(ring.eventIsReminder(e), false, String(e));
    }
  });

  it("gives phones with ringing off the plain push", () => {
    const split = ring.splitRingTokens([
      {token: "a"}, {token: "b", ringRequests: false},
      {token: "c", ringRequests: true}, {token: " "}, null,
    ]);
    assert.deepEqual(split, {ring: ["a", "c"], plain: ["b"]});
  });

  it("a new request: the ding, its own channel, time-sensitive", () => {
    const o = ring.ringPlatformOptions("r1");
    assert.equal(o.android.priority, "high");
    assert.equal(o.android.notification.channelId, "package_requests");
    assert.equal(o.android.notification.sound, "request_ding");
    assert.equal(o.android.notification.defaultSound, false);
    assert.equal(o.android.notification.tag, "request-r1");
    assert.equal(o.apns.payload.aps.sound, "request_ding.caf");
    assert.equal(o.apns.payload.aps["interruption-level"], "time-sensitive");
    assert.equal(o.apns.headers["apns-collapse-id"], "request-r1");
    assert.equal(ring.OLD_ANDROID_CHANNEL, "new_request_ring");
  });

  it("a reminder: the same ding and tag, active on iPhone", () => {
    const o = ring.requestPlatformOptions("r1", {reminder: true});
    assert.equal(o.android.notification.channelId, "package_requests");
    assert.equal(o.android.notification.sound, "request_ding");
    assert.equal(o.android.notification.tag, "request-r1");
    assert.equal(o.apns.headers["apns-collapse-id"], "request-r1");
    assert.equal(o.apns.payload.aps.sound, "request_ding.caf");
    assert.equal(o.apns.payload.aps["interruption-level"], "active");
    assert.equal(o.apns.payload.aps["thread-id"], "request-r1");
  });

  it("a phone with ringing off: default sound, still the tag", () => {
    const o = ring.requestPlatformOptions("r1", {sound: false});
    assert.equal(o.android.notification.channelId, undefined);
    assert.equal(o.android.notification.defaultSound, true);
    assert.equal(o.android.notification.tag, "request-r1");
    assert.equal(o.apns.payload.aps.sound, "default");
    assert.equal(o.apns.headers["apns-collapse-id"], "request-r1");
  });

  it("the FCM messages: tag + collapse id + ding on every request push",
      () => {
        const base = {notification: {title: "🚢 SEA · New package request",
          body: "Awa"}, data: {type: "package_request", event: "new",
          requestId: "r1"}};
        const tokenDocs = [{token: "a"}, {token: "b", ringRequests: false}];
        const [ding, plain] = ring.requestPushBatches({tokenDocs, base,
          requestId: "r1"});
        assert.deepEqual(ding.tokens, ["a"]);
        assert.deepEqual(plain.tokens, ["b"]);
        assert.equal(ding.message.notification.title, base.notification.title);
        assert.equal(ding.message.data.ring, "1");
        assert.equal(ding.message.data.event, "new");
        assert.equal(ding.message.android.notification.tag, "request-r1");
        assert.equal(ding.message.android.notification.channelId,
            "package_requests");
        assert.equal(ding.message.android.notification.sound, "request_ding");
        assert.equal(ding.message.apns.headers["apns-collapse-id"],
            "request-r1");
        assert.equal(ding.message.apns.payload.aps.sound, "request_ding.caf");
        assert.equal(ding.message.apns.payload.aps["interruption-level"],
            "time-sensitive");
        assert.equal(plain.message.data.ring, undefined);
        assert.equal(plain.message.android.notification.tag, "request-r1");
        // A reminder: never the app's "New request" bar, active on iPhone,
        // the same tag so it replaces the new-request push.
        const [remind] = ring.requestPushBatches({tokenDocs, requestId: "r1",
          reminder: true, base: {...base, data: {...base.data,
            event: "waiting_20m"}}});
        assert.equal(remind.message.data.ring, undefined);
        assert.equal(remind.message.data.event, "waiting_20m");
        assert.equal(remind.message.android.notification.tag, "request-r1");
        assert.equal(remind.message.android.notification.sound,
            "request_ding");
        assert.equal(remind.message.apns.headers["apns-collapse-id"],
            "request-r1");
        assert.equal(remind.message.apns.payload.aps["interruption-level"],
            "active");
        // No tokens: nothing to send, nothing breaks.
        assert.deepEqual(ring.requestPushBatches({tokenDocs: [], base,
          requestId: "r1"}).map((b) => b.tokens), [[], []]);
      });

  it("stop is data-only", () => {
    const m = ring.ringStopMessage("r1");
    assert.equal(m.notification, undefined);
    assert.deepEqual(m.data, {type: "ring_stop", requestId: "r1",
      tag: "request-r1"});
    assert.equal(m.apns.payload.aps["content-available"], 1);
  });

  it("rings once only (owner 12/26/2026)", () => {
    assert.equal(ring.MAX_RINGS, 1);
    assert.equal(ring.secondRingDue({rings: 1, statusAtRing: "new"},
        {status: "new"}), false);
  });

  it("a second ring (if turned back on) needs it untouched", () => {
    const r = {rings: 0, statusAtRing: "new"};
    assert.equal(ring.secondRingDue(r, {status: "new"}), true);
    assert.equal(ring.secondRingDue({...r, stoppedAt: 1}, {status: "new"}),
        false);
    assert.equal(ring.secondRingDue({...r, rings: 1}, {status: "new"}),
        false);
    assert.equal(ring.secondRingDue(r, {status: "estimate_sent"}), false);
    assert.equal(ring.secondRingDue(r, {status: "cancelled"}), false);
    assert.equal(ring.secondRingDue({rings: 0, statusAtRing: "confirmed"},
        {status: "confirmed"}), true);
    assert.equal(ring.secondRingDue(null, {status: "new"}), false);
    assert.equal(ring.secondRingDue(r, null), false);
  });
});
