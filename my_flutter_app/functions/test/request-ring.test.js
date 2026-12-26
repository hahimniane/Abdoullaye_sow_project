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

  it("makes a safe, stable tag", () => {
    assert.equal(ring.ringTag("abc123"), "req_abc123");
    assert.equal(ring.ringTag("a/b c"), "req_abc");
    assert.ok(ring.ringTag("x".repeat(200)).length <= 60);
  });

  it("gives phones with ringing off the plain push", () => {
    const split = ring.splitRingTokens([
      {token: "a"}, {token: "b", ringRequests: false},
      {token: "c", ringRequests: true}, {token: " "}, null,
    ]);
    assert.deepEqual(split, {ring: ["a", "c"], plain: ["b"]});
  });

  it("rings with the custom sound, time-sensitive on iPhone", () => {
    const o = ring.ringPlatformOptions("r1");
    assert.equal(o.android.priority, "high");
    assert.equal(o.android.notification.channelId, "new_request_ring");
    assert.equal(o.android.notification.sound, "new_request");
    assert.equal(o.android.notification.tag, "req_r1");
    assert.equal(o.apns.payload.aps.sound, "new_request.caf");
    assert.equal(o.apns.payload.aps["interruption-level"], "time-sensitive");
    assert.equal(o.apns.headers["apns-collapse-id"], "req_r1");
  });

  it("stop is data-only", () => {
    const m = ring.ringStopMessage("r1");
    assert.equal(m.notification, undefined);
    assert.deepEqual(m.data, {type: "ring_stop", requestId: "r1",
      tag: "req_r1"});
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
