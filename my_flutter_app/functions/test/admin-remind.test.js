"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");
const {AGAIN_MS, createAdminRemind, remindRefusal} =
  require("../admin_remind");
const {requestNotificationText} = require("../package_requests");

// Sunday, 10:00 AM in New York.
const NOW = Date.parse("2026-12-20T15:00:00Z");
const HOUR = 60 * 60 * 1000;

const row = (over = {}) => ({businessId: "b1", businessName: "Keren",
  status: "new", code: "R-AAAAA", createdAtMs: NOW - 3 * HOUR, askId: "",
  timeZone: "America/New_York", sender: {name: "Awa", phoneE164: "+1212555"},
  pieces: [{kind: "box"}], reminders: {}, ...over});
const asked = (businessId, over = {}) => row({businessId,
  businessName: businessId.toUpperCase(), askId: "A1",
  ask: {state: "open", answerByMs: NOW + 5 * HOUR}, ...over});

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/**
 * @param {Object<string, object>} rows packageRequests by id.
 * @param {object} [options] {staff (people per business), told (people a
 *   push reaches, null: everyone), phones (uids with a phone that gets our
 *   alerts, null: everyone)}.
 * @return {object} {remind, rows, pushes, audits}.
 */
function setup(rows, {staff = {}, told = null, phones = null} = {}) {
  const pushes = [];
  const audits = [];
  const warnings = [];
  const merge = (id, fields) => {
    for (const [key, value] of Object.entries(fields)) {
      const [first, second] = key.split(".");
      if (second) rows[id][first] = {...rows[id][first], [second]: value};
      else rows[id][first] = value;
    }
  };
  const ref = (id) => ({id,
    get: async () => ({id, exists: Boolean(rows[id]), ref: ref(id),
      data: () => rows[id] && {...rows[id]}}),
    update: async (fields) => merge(id, fields)});
  const db = {
    collection: () => ({doc: ref,
      where: (field, op, value) => ({get: async () => ({
        docs: await Promise.all(Object.keys(rows)
            .filter((id) => rows[id][field] === value)
            .map((id) => ref(id).get()))})})}),
    runTransaction: async (work) => work({get: (one) => one.get(),
      update: (one, fields) => merge(one.id, fields)}),
    batch: () => ({entries: [], commit: async function() {
      audits.push(...this.entries);
    }}),
  };
  const remind = createAdminRemind({
    HttpsError,
    logger: {warn: (...args) => warnings.push(args)},
    collection: "packageRequests",
    requireSuperAdmin: (user, message) => {
      if (user?.adminRole !== "superAdmin") {
        throw new HttpsError("permission-denied", message);
      }
    },
    roleOf: (user) => user.adminRole,
    staffOf: async (_, businessId) => new Map(Array.from(
        {length: staff[businessId] ?? 2}, (__, i) => [`u${i}`, {id: `u${i}`}])),
    reaches: async (_, person) => !phones || phones.includes(person.id),
    patch: (_, fields) => ({...fields, patched: true}),
    notify: async (_, push) => {
      pushes.push(push);
      return told ?? staff[push.businessId] ?? 2;
    },
    audit: (batch, entry) => batch.entries.push(entry),
  });
  return {rows, pushes, audits, warnings, remind: (requestId, {nowMs = NOW,
    adminRole = "superAdmin"} = {}) => remind(db, {requestId},
      {uid: "boss", user: {role: "admin", adminRole}, nowMs})};
}

describe("who is reminded", () => {
  const why = (over, nowMs = NOW) => remindRefusal(row(over), nowMs);

  it("only a company that can still send its first price", () => {
    assert.equal(why({}), "");
    for (const status of ["estimate_sent", "confirmed", "received",
      "declined", "customer_declined", "cancelled", "expired"]) {
      assert.equal(why({status}), "answered", status);
    }
    const ask = (over) => why({askId: "A1",
      ask: {state: "open", answerByMs: NOW + HOUR, ...over}});
    assert.equal(ask({}), "");
    assert.equal(ask({state: "lost"}), "answered");
    assert.equal(ask({answerByMs: NOW}), "answered", "its time is over");
  });

  it("not a company waiting for a photo it asked for", () => {
    const photoAsk = {source: "business", askedAtMs: NOW - HOUR,
      pieceIds: ["p1"], doneAtMs: 0};
    assert.equal(why({photoAsk}), "photo");
    assert.equal(why({photoAsk: {...photoAsk, source: "customer"}}), "");
    assert.equal(why({photoAsk: {...photoAsk, doneAtMs: NOW - HOUR}}), "");
  });

  it("once an hour", () => {
    const reminders = {adminRemindAt: NOW};
    assert.equal(why({reminders}, NOW + AGAIN_MS - 1), "recent");
    assert.equal(why({reminders}, NOW + AGAIN_MS), "");
    // The automatic reminders are counted apart.
    assert.equal(why({reminders: {staff1hAt: NOW}}), "");
  });

  it("never 9 PM to 8 AM where the company is", () => {
    const at = (iso, timeZone = "America/New_York") =>
      why({timeZone}, Date.parse(iso));
    assert.equal(at("2026-12-21T01:59:00Z"), "");
    assert.equal(at("2026-12-21T02:00:00Z"), "quiet");
    assert.equal(at("2026-12-21T12:59:00Z"), "quiet");
    assert.equal(at("2026-12-21T13:00:00Z"), "");
    assert.equal(at("2026-12-21T13:00:00Z", "America/Los_Angeles"), "quiet");
  });
});

describe("adminRemind", () => {
  it("super admins only, and a request that exists", async () => {
    const {remind, pushes} = setup({r1: row()});
    for (const adminRole of ["operationsManager", "", undefined]) {
      await assert.rejects(remind("r1", {adminRole: adminRole || "none"}),
          {code: "permission-denied"});
    }
    await assert.rejects(remind(""), {code: "invalid-argument"});
    await assert.rejects(remind("a/b"), {code: "invalid-argument"});
    await assert.rejects(remind("gone"), {code: "not-found"});
    assert.deepEqual(pushes, []);
  });

  it("pushes the one-hour words, stamps and writes the audit log",
      async () => {
        const {remind, rows, pushes, audits} = setup({r1: row()});
        assert.deepEqual(await remind("r1"), {
          reminded: [{businessId: "b1", businessName: "Keren", people: 2}],
          skipped: []});
        assert.equal(pushes.length, 1);
        assert.equal(pushes[0].event, "waiting_1h");
        assert.equal(requestNotificationText(pushes[0].event,
            pushes[0].request, "en").title,
        "A customer is waiting for your price");
        assert.equal(rows.r1.reminders.adminRemindAt, NOW);
        assert.equal(rows.r1.patched, true, "its timers are worked out");
        assert.equal(audits.length, 1);
        assert.equal(audits[0].action, "package_request_reminded");
        assert.equal(audits[0].actorUid, "boss");
        assert.equal(audits[0].actorRole, "superAdmin");
        assert.deepEqual(audits[0].metadata.reminded,
            [{businessId: "b1", people: 2}]);
        assert.doesNotMatch(JSON.stringify(audits), /Awa|1212555/);
        // Pressed again: nobody, and nothing more in the log.
        assert.deepEqual(await remind("r1", {nowMs: NOW + HOUR / 2}), {
          reminded: [],
          skipped: [{businessId: "b1", businessName: "Keren",
            why: "recent"}]});
        assert.equal(pushes.length, 1);
        assert.equal(audits.length, 1);
      });

  it("every company of the ask, each for its own reason", async () => {
    const {remind, pushes, warnings} = setup({
      k1: asked("b1", {status: "estimate_sent"}), k2: asked("b2"),
      k3: asked("b3", {reminders: {adminRemindAt: NOW - HOUR / 2}}),
      k4: asked("b4", {photoAsk: {source: "business",
        askedAtMs: NOW - HOUR, pieceIds: ["p1"], doneAtMs: 0}}),
      k5: asked("b5", {timeZone: "Asia/Tokyo"}), k6: asked("b6"),
      other: row({businessId: "b7"}),
    }, {staff: {b6: 0, b2: 3}});
    const answer = await remind("k1");
    assert.deepEqual(answer.reminded,
        [{businessId: "b2", businessName: "B2", people: 3}]);
    assert.deepEqual(answer.skipped.map((s) => [s.businessId, s.why]), [
      ["b1", "answered"], ["b3", "recent"], ["b4", "photo"],
      ["b5", "quiet"], ["b6", "nobody"]]);
    assert.deepEqual(pushes.map((p) => p.requestId), ["k2"]);
    assert.deepEqual(warnings, []);
  });

  it("staff without a phone that gets alerts: not reminded", async () => {
    const none = setup({r1: row()}, {phones: []});
    const answer = await none.remind("r1");
    assert.deepEqual(answer.reminded, []);
    assert.equal(answer.skipped[0].why, "nobody");
    assert.equal(none.pushes.length, 0);
    assert.equal(none.rows.r1.reminders.adminRemindAt, undefined);
    assert.equal(none.audits.length, 0);
    const one = setup({r1: row()}, {phones: ["u1"]});
    assert.equal((await one.remind("r1")).reminded[0].people, 1);
  });

  it("nobody was told: the hour is given back, no audit line", async () => {
    const before = NOW - 5 * HOUR;
    const {remind, rows, audits} = setup(
        {r1: row({reminders: {adminRemindAt: before}})}, {told: 0});
    assert.deepEqual((await remind("r1")).skipped.map((s) => s.why),
        ["nobody"]);
    assert.equal(rows.r1.reminders.adminRemindAt, before);
    assert.deepEqual(audits, []);
  });

  it("two admins pressing together send one push", async () => {
    const {remind, pushes} = setup({r1: row()});
    const answers = await Promise.all([remind("r1"), remind("r1")]);
    assert.equal(pushes.length, 1);
    assert.deepEqual(answers.flatMap((a) => a.skipped.map((s) => s.why)),
        ["recent"]);
  });
});

describe("the callable's source contract", () => {
  it("requestMessages has the action and hands it the real rules", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
        "utf8");
    assert.match(source, new RegExp("if \\(action === \"adminRemind\"\\) " +
      "\\{\\s+const uid = requireAuth\\(request\\);"));
    assert.match(source, new RegExp("createAdminRemind\\(\\{[^}]*" +
      "requireSuperAdmin,[^}]*staffOf: packageRequestStaffOf,[^}]*" +
      "notify: notifyPackageRequestStaff,\\s+audit: setAdminAuditLog"));
  });
});
