import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moreRingingText, newRingingIds, ringShouldStop, ringSoundShouldPlay, ringStopped, ringingTitle, RING_LIMIT_MS } from "./request-ring.ts";

const now = 1_800_000_000_000;

describe("console request ring", () => {
  it("never rings the first list after opening", () => {
    assert.deepEqual(newRingingIds(null, [{ id: "a", createdAtMs: now }], now), []);
  });
  it("rings a request that just arrived", () => {
    assert.deepEqual(newRingingIds(new Set(["a"]), [{ id: "a" }, { id: "b", createdAtMs: now - 5000 }], now), ["b"]);
  });
  it("does not ring an old one that only now synced, or a stopped one", () => {
    assert.deepEqual(newRingingIds(new Set(), [{ id: "old", createdAtMs: now - 10 * 60 * 1000 }, { id: "s", createdAtMs: now, ringStoppedAt: { seconds: 1 } }], now), []);
  });
  it("reads Firestore timestamps", () => {
    assert.deepEqual(newRingingIds(new Set(), [{ id: "t", createdAt: { seconds: (now - 1000) / 1000 } }], now), ["t"]);
  });
  it("plays the ringtone once per new request, never again for the same ones", () => {
    assert.equal(ringSoundShouldPlay(0, 1), true);
    assert.equal(ringSoundShouldPlay(1, 2), true);
    assert.equal(ringSoundShouldPlay(1, 1), false);
    assert.equal(ringSoundShouldPlay(2, 1), false);
    assert.equal(ringSoundShouldPlay(1, 0), false);
  });

  it("stops after a minute, when stopped, or when gone", () => {
    const rows = [{ id: "a" }];
    assert.equal(ringShouldStop("a", rows, now, now + 1000), false);
    assert.equal(ringShouldStop("a", rows, now, now + RING_LIMIT_MS), true);
    assert.equal(ringShouldStop("a", [{ id: "a", ringStoppedAt: 1 }], now, now + 1000), true);
    assert.equal(ringShouldStop("a", [], now, now + 1000), true);
    assert.equal(ringStopped({ ringStoppedAt: null }), false);
  });
  it("titles the tab in both languages", () => {
    assert.equal(ringingTitle("Laawol", 0, "en"), "Laawol");
    assert.equal(ringingTitle("Laawol", 1, "en"), "(1) New request · Laawol");
    assert.equal(ringingTitle("Laawol", 2, "fr"), "(2) Nouvelles demandes · Laawol");
  });
  it("says how many more ring", () => {
    assert.equal(moreRingingText(1, "en"), "");
    assert.equal(moreRingingText(2, "en"), "+1 more");
    assert.equal(moreRingingText(3, "fr"), "+2 autres");
    assert.equal(moreRingingText(2, "fr"), "+1 autre");
  });
});
