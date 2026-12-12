"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const points = require("../points");
const ring = require("../request_ring");
const limits = require("../request_limits");

/**
 * A tiny in-memory Firestore: enough for the transactional helpers.
 *
 * @return {object} The fake db.
 */
function fakeDb() {
  const store = new Map();
  const mkRef = (path) => ({
    path,
    collection: (name) => ({doc: (id) => mkRef(`${path}/${name}/${id ||
      `auto${store.size}_${Math.random()}`}`)}),
  });
  const db = {
    store,
    collection: (name) => ({doc: (id) =>
      mkRef(`${name}/${id || `auto${Math.random()}`}`)}),
    runTransaction: async (fn) => {
      const writes = [];
      const tx = {
        get: async (ref) => {
          const data = store.get(ref.path);
          return {exists: data !== undefined, data: () => data};
        },
        set: (ref, data, opts) => writes.push({ref, data, opts}),
      };
      const result = await fn(tx);
      for (const {ref, data, opts} of writes) {
        store.set(ref.path, opts?.merge ?
          {...(store.get(ref.path) || {}), ...data} : {...data});
      }
      return result;
    },
  };
  return db;
}
const FV = {serverTimestamp: () => "TS"};

describe("review +25 is written with the review (issue 5)", () => {
  it("awards once and is idempotent on a retry", async () => {
    const db = fakeDb();
    const run = () => db.runTransaction(async (tx) => {
      const ref = db.collection(points.POINTS).doc("u1");
      const entry = ref.collection(points.ENTRIES).doc("review_L1");
      const [a, e] = await Promise.all([tx.get(ref), tx.get(entry)]);
      return points.awardReviewInTx(tx, db, FV, {uid: "u1", lineId: "L1",
        businessName: "Biz", account: a.exists ? a.data() : null,
        entryExists: e.exists});
    });
    assert.equal(await run(), 25);
    assert.equal(await run(), 0);
    const account = db.store.get("pointsAccounts/u1");
    // +100 joining once, +25 review once.
    assert.equal(account.lifetime, 125);
    assert.equal(account.available, 125);
    assert.ok(db.store.has("pointsAccounts/u1/entries/review_L1"));
    assert.ok(db.store.has("pointsAccounts/u1/entries/welcome"));
  });

  it("a failed transaction leaves no award behind (review rolls back too)",
      async () => {
        const db = fakeDb();
        await assert.rejects(db.runTransaction(async (tx) => {
          points.awardReviewInTx(tx, db, FV, {uid: "u1", lineId: "L1",
            businessName: "Biz", account: null, entryExists: false});
          throw new Error("review write failed");
        }));
        assert.equal(db.store.size, 0);
      });
});

describe("hard-deleted package root reverses its points (issue 2)", () => {
  const seed = (db) => {
    db.store.set("pointsGroups/b1_root1", {uid: "u1", businessId: "b1",
      rootId: "root1", points: 240, counted: true});
    db.store.set("pointsAccounts/u1", {lifetime: 440, available: 440});
    db.store.set("users/u1", {preferredLanguage: "fr"});
  };

  it("takes the points back once, with a history line", async () => {
    const db = fakeDb();
    seed(db);
    const args = {businessId: "b1", rootId: "root1", code: "ABC123"};
    const moved = await points.reverseDeletedPackage(db, FV, args);
    assert.equal(moved.add, -240);
    assert.equal(moved.uid, "u1");
    assert.equal(moved.lang, "fr");
    assert.equal(db.store.get("pointsAccounts/u1").lifetime, 200);
    assert.equal(db.store.get("pointsAccounts/u1").available, 200);
    assert.equal(db.store.get("pointsGroups/b1_root1").points, 0);
    // The group still says it counted: a first-package bonus never repeats.
    assert.equal(db.store.get("pointsGroups/b1_root1").counted, true);
    const lines = [...db.store.entries()].filter(([k]) =>
      k.startsWith("pointsAccounts/u1/entries/"));
    assert.equal(lines.length, 1);
    assert.equal(lines[0][1].points, -240);
    assert.equal(lines[0][1].reason, points.REASON.DELIVERY_UNDONE);
    // Rerun (the trigger fires again): nothing moves.
    assert.equal(await points.reverseDeletedPackage(db, FV, args), null);
    assert.equal(db.store.get("pointsAccounts/u1").lifetime, 200);
  });

  it("does nothing for a package that earned nothing or is pre-launch",
      async () => {
        const db = fakeDb();
        assert.equal(await points.reverseDeletedPackage(db, FV,
            {businessId: "b1", rootId: "nope"}), null);
        db.store.set("pointsGroups/b1_r2", {uid: "u1", preLaunch: true,
          points: 0});
        assert.equal(await points.reverseDeletedPackage(db, FV,
            {businessId: "b1", rootId: "r2"}), null);
      });

  it("never drives the balance below zero", async () => {
    const db = fakeDb();
    seed(db);
    db.store.set("pointsAccounts/u1", {lifetime: 100, available: 50});
    await points.reverseDeletedPackage(db, FV,
        {businessId: "b1", rootId: "root1"});
    assert.equal(db.store.get("pointsAccounts/u1").lifetime, 0);
    assert.equal(db.store.get("pointsAccounts/u1").available, 0);
  });
});

describe("ring recheck on a second NEW event (issue 4)", () => {
  it("replaces who may ring with the current staff", () => {
    const first = {uids: ["owner", "removed", "stays"]};
    const next = ring.rearmUids(first, ["owner", "stays", "newcomer"]);
    assert.deepEqual(next.uids, ["owner", "stays", "newcomer"]);
    assert.ok(!next.uids.includes("removed"));
  });

  it("keeps everyone ever rung so a stop still reaches them", () => {
    const next = ring.rearmUids({uids: ["a", "removed"]}, ["a", "new"]);
    assert.deepEqual(ring.stopTargets(next).sort(),
        ["a", "new", "removed"]);
    const again = ring.rearmUids({...next}, ["a"]);
    assert.deepEqual(again.uids, ["a"]);
    assert.deepEqual(ring.stopTargets(again).sort(),
        ["a", "new", "removed"]);
  });

  it("an old ring state without rungUids still stops its uids", () => {
    assert.deepEqual(ring.stopTargets({uids: ["x", "y"]}).sort(), ["x", "y"]);
  });

  it("the second ring skips people no longer allowed", () => {
    assert.deepEqual(ring.stillEligible(["a", "b", "c"], ["a", "c", "z"]),
        ["a", "c"]);
    assert.deepEqual(ring.stillEligible(["a"], []), []);
  });
});

describe("package request limits never lock out a number's owner (issue 3)",
    () => {
      const phone = "+1 (555) 123-4567";
      it("counts a submitter per number, and a number for everyone", () => {
        const [mine, anyone] = limits.packageRequestLimits({
          identity: "u1", phoneE164: phone});
        assert.equal(mine.limit, limits.PHONE_LIMIT);
        assert.equal(mine.identity, "submitter:u1|phone:15551234567");
        assert.equal(anyone.limit, limits.PHONE_ANY_LIMIT);
        assert.equal(anyone.identity, "phone:15551234567");
      });

      it("never counts the owner in the everyone bucket", () => {
        const owner = limits.packageRequestLimits({identity: "owner",
          phoneE164: phone, ownsPhone: true});
        assert.deepEqual(owner.map((l) => l.name),
            ["packageRequestSubmitterPhone"]);
      });

      it("knows the owner: WhatsApp session or verified profile", () => {
        assert.equal(limits.submitterOwnsPhone({uid: "whatsapp:15551234567",
          phoneE164: "+15551234567"}), true);
        assert.equal(limits.submitterOwnsPhone({uid: "whatsapp:1999",
          phoneE164: "+15551234567"}), false);
        assert.equal(limits.submitterOwnsPhone({uid: "u1",
          phoneE164: "+15551234567", profile: {phoneVerified: true,
            normalizedPhone: "+15551234567"}}), true);
        assert.equal(limits.submitterOwnsPhone({uid: "u1",
          phoneE164: "+15551234567", profile: {phoneVerified: false,
            normalizedPhone: "+15551234567"}}), false);
        assert.equal(limits.submitterOwnsPhone({uid: "u1",
          phoneE164: "+15551234567", profile: null}), false);
      });

      it("has nothing to count without a number", () => {
        assert.deepEqual(limits.packageRequestLimits({identity: "u1"}), []);
      });
    });
