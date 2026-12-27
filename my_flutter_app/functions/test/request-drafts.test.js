"use strict";

// Unsent requests (docs/UNSENT_REQUESTS.md §5), against a small in-memory
// Firestore: no emulator.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");
const drafts = require("../request_drafts");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 27, 15);
const stamp = (ms) => ({toMillis: () => ms});
const ID = "draft-000000000001";

const value = (v) => typeof v?.toMillis === "function" ? v.toMillis() : v;
const at = (data, field) =>
  field.split(".").reduce((part, key) => part?.[key], data);

/**
 * @param {object} docs Documents by "collection/id".
 * @return {object} The parts of Firestore the module uses.
 */
function fakeDb(docs = {}) {
  const ref = (p) => ({
    path: p,
    get: async () => ({exists: Boolean(docs[p]), data: () => docs[p]}),
    set: async (data) => {
      docs[p] = data;
    },
    update: async (data) => {
      docs[p] = {...docs[p], ...data};
    },
  });
  const query = (name, filters = [], order = null, max = Infinity) => ({
    doc: (id) => ref(`${name}/${id}`),
    where: (field, op, wanted) =>
      query(name, [...filters, [field, op, value(wanted)]], order, max),
    orderBy: (field, dir) => query(name, filters, [field, dir], max),
    limit: (n) => query(name, filters, order, n),
    get: async () => {
      let rows = Object.keys(docs).filter((p) => p.startsWith(`${name}/`))
          .map((p) => ({id: p.slice(name.length + 1), ref: ref(p),
            data: () => docs[p]}));
      rows = rows.filter((row) => filters.every(([field, op, wanted]) => {
        const got = value(at(row.data(), field));
        if (got === undefined) return false;
        if (op === "==") return got === wanted;
        return op === ">=" ? got >= wanted : got < wanted;
      }));
      if (order) {
        rows.sort((a, b) => (value(at(a.data(), order[0])) -
          value(at(b.data(), order[0]))) * (order[1] === "desc" ? -1 : 1));
      }
      return {docs: rows.slice(0, max)};
    },
  });
  return {
    docs,
    collection: (name) => query(name),
    runTransaction: async (fn) => fn({
      get: (r) => r.get(),
      set: (r, data) => r.set(data),
      update: (r, data) => r.update(data),
    }),
    batch: () => {
      const gone = [];
      return {
        delete: (r) => gone.push(r.path),
        commit: async () => gone.forEach((p) => delete docs[p]),
      };
    },
  };
}

/**
 * @param {object} [extra] {docs, profiles, allowed}.
 * @return {object} {db, service, clock}.
 */
function setup({docs = {}, profiles = {}, allowed = true} = {}) {
  const db = fakeDb(docs);
  const clock = {now: NOW};
  const service = drafts.createRequestDrafts({db, stamp,
    now: () => clock.now,
    getProfile: async (uid) => profiles[uid],
    newDraftAllowed: async () => allowed});
  return {db, service, clock, stored: (id = ID) => db.docs[
      `requestDrafts/${id}`]};
}

const payload = (extra = {}) => ({draftId: ID, form: "to_us", source: "app",
  platform: "android", appVersion: "1.0.53+91", lang: "fr", step: "who",
  fields: {senderName: "Awa", senderPhoneRaw: "623408000",
    senderPhone: "+224623408000"}, ...extra});
const GUEST = {uid: "anon1", anonymous: true};

describe("shape", () => {
  it("refuses only a bad shape", async () => {
    const {service} = setup();
    const problem = async (extra) =>
      (await service.save(payload(extra), GUEST)).problem;
    assert.equal(await problem({draftId: "short"}), "draft_id_invalid");
    assert.equal(await problem({draftId: "a/b/c/d/e/f/g/h/i"}),
        "draft_id_invalid");
    assert.equal(await problem({form: "to_mars"}), "form_invalid");
    assert.equal(await problem({fields: {note: "x".repeat(33 * 1024)}}),
        "too_big");
  });
});

describe("saving", () => {
  it("overwrites per key, clears with \"\", appends errors and steps",
      async () => {
        const {service, clock, stored} = setup();
        await service.save(payload(), GUEST);
        clock.now += 1000;
        await service.save(payload({step: "guinea",
          fields: {senderName: "Awa Bah", senderPhone: "", newBox: "x"},
          errors: [{step: "guinea", codes: ["sender_phone_invalid"]}]}), GUEST);
        clock.now += 1000;
        await service.save(payload({step: "guinea", fields: {},
          errors: [{step: "guinea", codes: ["sender_phone_invalid"]}]}), GUEST);
        const draft = stored();
        assert.deepEqual(draft.fields, {senderName: "Awa Bah",
          senderPhoneRaw: "623408000", newBox: "x"});
        assert.deepEqual(draft.stepsSeen.map((s) => s.step),
            ["who", "guinea"]);
        assert.equal(draft.errors.length, 2);
        assert.equal(draft.createdAt.toMillis(), NOW);
        assert.equal(draft.updatedAt.toMillis(), NOW + 2000);
        assert.equal(draft.expiresAt.toMillis(), NOW + 90 * DAY);
        assert.equal(draft.status, "open");
      });

  it("fills who it is from the server, never from the payload", async () => {
    const {service, stored} = setup({profiles: {u1: {role: "staff",
      fullName: "Real Name", phone: "+12125550100"}}});
    await service.save(payload({uid: "someone", accountPhone: "+10000000000",
      accountName: "Fake", accountRole: "customer", status: "sent"}),
    {uid: "u1", anonymous: false, tokenPhone: "+19175550101"});
    const draft = stored();
    assert.equal(draft.uid, "u1");
    assert.equal(draft.accountPhone, "+19175550101");
    assert.equal(draft.accountName, "Real Name");
    assert.equal(draft.accountRole, "staff");
    assert.equal(draft.status, "open");
  });

  it("builds the call list and names", async () => {
    const {service, stored} = setup();
    await service.save(payload({fields: {senderName: "Awa",
      receiverName: "Bah", senderPhone: "+224623408000",
      senderPhoneRaw: "623 40 80 00", receiverCountry: "US",
      receiverPhoneRaw: "9175550102"}}), GUEST);
    assert.deepEqual(stored().phones, ["+224623408000", "+19175550102"]);
    assert.deepEqual(stored().names, ["Awa", "Bah"]);
    // Not a valid number: kept as the digits typed, once.
    assert.deepEqual(drafts.phonesOf({senderPhone: "+22462340800",
      senderPhoneRaw: "62340800"}, ""), ["22462340800"]);
    assert.deepEqual(drafts.phonesOf({senderPhoneRaw: "62"}, ""), []);
  });

  it("puts the sender's number before the receiver's", () => {
    const fields = {receiverPhone: "+224620000001",
      senderPhone: "+19175550100"};
    assert.deepEqual(drafts.phonesOf(fields, ""),
        ["+19175550100", "+224620000001"]);
    // The person to call is never the receiver (unless it is the account).
    assert.deepEqual(drafts.contactPhones({fields,
      phones: ["+19175550100", "+224620000001"]}), ["+19175550100"]);
    assert.deepEqual(drafts.contactPhones({fields: {receiverPhone:
      "+224620000001"}, phones: ["+224620000001"],
    accountPhone: "+224620000001"}), ["+224620000001"]);
  });

  it("keeps the limits and never keeps a secret", () => {
    const many = Object.fromEntries(Array.from({length: 100},
        (_, i) => [`box${i}`, "y".repeat(600)]));
    const kept = drafts.mergeFields({}, many);
    assert.equal(Object.keys(kept).length, 80);
    assert.equal(kept.box0.length, 500);
    assert.deepEqual(drafts.mergeFields({}, {password: "a", otpCode: "1",
      code: "2", "bad.key": "3", receiverZip: "10001"}),
    {receiverZip: "10001"});
    let draft = null;
    for (let i = 0; i < 70; i++) {
      draft = drafts.mergeDraft(draft, payload({step: `s${i}`,
        errors: [{codes: ["x"]}]}), GUEST, NOW + i, stamp);
    }
    assert.equal(draft.stepsSeen.length, 60);
    assert.equal(draft.stepsSeen[59].step, "s69");
    assert.equal(draft.errors.length, 40);
  });

  it("caps writes and new drafts quietly", async () => {
    const full = setup({docs: {[`requestDrafts/${ID}`]:
      {uid: "anon1", writes: 300, status: "open"}}});
    assert.deepEqual(await full.service.save(payload(), GUEST),
        {success: true, skipped: true});
    const refused = setup({allowed: false});
    assert.deepEqual(await refused.service.save(payload(), GUEST),
        {success: true, skipped: true});
    assert.equal(refused.stored(), undefined);
  });

  it("is not writable by another session, but follows a sign-in", async () => {
    const {service, stored} = setup();
    await service.save(payload(), GUEST);
    const other = await service.save(payload({fields: {senderName: "X"}}),
        {uid: "anon2", anonymous: true});
    assert.equal(other.skipped, true);
    assert.equal(stored().fields.senderName, "Awa");
    await service.save(payload(), {uid: "signed", anonymous: false});
    assert.equal(stored().uid, "signed");
  });
});

describe("sent", () => {
  it("marks the same session's draft, which is never reopened", async () => {
    const {service, stored} = setup();
    await service.save(payload(), GUEST);
    assert.equal(await service.markSent({draftId: ID, uid: "anon2",
      anonymous: true, requestId: "r1"}), false);
    assert.equal(await service.markSent({draftId: "nope", uid: "anon1",
      requestId: "r1"}), false);
    assert.equal(await service.markSent({draftId: ID, uid: "anon1",
      anonymous: true, requestId: "r1"}), true);
    assert.equal(stored().status, "sent");
    assert.equal(stored().sentRequestId, "r1");
    assert.deepEqual(await service.save(payload(), GUEST),
        {success: true, sent: true});
  });
});

/**
 * @param {string} id Draft id suffix.
 * @param {object} [extra] Fields over the defaults.
 * @return {object} A docs entry.
 */
function row(id, extra = {}) {
  return {[`requestDrafts/draft-00000000000${id}`]: {
    uid: `u${id}`, status: "open", called: null, accountPhone: "",
    accountRole: "customer", fields: {senderName: "A"},
    phones: [`+22462000000${id}`], names: ["A"],
    createdAt: stamp(NOW - 1000 * Number(id)),
    updatedAt: stamp(NOW - 1000 * Number(id)), ...extra}};
}

const listDocs = () => ({
  ...row("1"),
  ...row("2", {status: "sent"}),
  ...row("3", {fields: {}, phones: [], names: []}),
  ...row("4", {accountRole: "staff"}),
  ...row("5", {uid: "tester"}),
  ...row("6", {called: {at: stamp(NOW), by: "boss", note: ""}}),
  ...row("7", {updatedAt: stamp(NOW - 40 * DAY)}),
  "platformConfig/testRecords": {entries: {"person:tester": {}}},
});
const ids = (result) => result.drafts.map((d) => d.draftId.slice(-1));

describe("the list", () => {
  it("leaves out sent, empty, staff, test and old drafts", async () => {
    const {service} = setup({docs: listDocs()});
    const open = await service.list({});
    assert.deepEqual(ids(open), ["1"]);
    assert.equal(open.emptyCount, 1);
    assert.equal(open.drafts[0].updatedAt, NOW - 1000);
    assert.deepEqual(ids(await service.list({show: "called"})), ["6"]);
    assert.deepEqual(ids(await service.list({show: "all"})), ["1", "2", "6"]);
    assert.deepEqual(ids(await service.list({includeStaff: true})),
        ["1", "4", "5"]);
    assert.deepEqual(ids(await service.list({days: 60})), ["1", "7"]);
  });

  it("says who sent a request later, by session or by number", async () => {
    const newer = {createdAtMs: NOW, createdAt: stamp(NOW)};
    const {service} = setup({docs: {
      ...row("1"), ...row("2"), ...row("3"), ...row("4"), ...row("5"),
      "packageRequests/a": {submittedByUid: "u1", ...newer},
      "packageRequests/b": {sender: {phoneE164: "+224620000002"}, ...newer},
      "packageRequestContacts/c":
        {sender: {phoneE164: "+224620000003"}, createdAtMs: NOW},
      // Sent before the form was opened.
      "packageRequests/d": {submittedByUid: "u4", createdAtMs: NOW - DAY,
        createdAt: stamp(NOW - DAY)},
    }});
    const {drafts: rows} = await service.list({});
    assert.deepEqual(rows.map((r) => r.sentLater),
        [true, true, true, false, false]);
  });

  it("never says a sent draft or a receiver's number was sent later",
      async () => {
        const newer = {createdAtMs: NOW, createdAt: stamp(NOW)};
        const {service} = setup({docs: {
          ...row("1", {status: "sent", sentRequestId: "own"}),
          ...row("2", {phones: ["+224620000009"],
            fields: {senderName: "A", receiverPhone: "+224620000009"}}),
          "packageRequests/own": {submittedByUid: "u1", ...newer},
          "packageRequests/x": {sender: {phoneE164: "+224620000009"},
            ...newer},
        }});
        const {drafts: rows} = await service.list({show: "all"});
        assert.deepEqual(rows.map((r) => [r.draftId.slice(-1), r.sentLater]),
            [["1", false], ["2", false]]);
      });

  it("marks called and undoes it", async () => {
    const {service, stored} = setup();
    await service.save(payload(), GUEST);
    const {called} = await service.markCalled({draftId: ID, note: " busy "},
        "boss");
    assert.deepEqual(called, {at: NOW, by: "boss", note: "busy"});
    assert.equal(stored().called.by, "boss");
    await service.save(payload(), GUEST);
    assert.equal(stored().called.by, "boss", "a later save keeps it");
    await service.markCalled({draftId: ID, undo: true}, "boss");
    assert.equal(stored().called, null);
    assert.equal(await service.markCalled({draftId: "draft-unknown-000001"},
        "boss"), null);
  });
});

describe("morning summary and cleanup", () => {
  it("counts customers with a number, once each", async () => {
    const {service} = setup({docs: {...listDocs(),
      ...row("8", {phones: ["+224620000001"]}),
      ...row("9", {phones: []})}});
    // Drafts 1 and 6; 8 is the same number as 1.
    assert.equal(await service.unsentCount(NOW - DAY, NOW), 2);
  });

  it("adds its line only when there is someone", () => {
    const message = {title: "T", body: "B."};
    assert.equal(drafts.withUnsent("en", message, 0), message);
    assert.equal(drafts.withUnsent("en", null, 0), null);
    assert.equal(drafts.withUnsent("en", message, 3).body,
        "B. 3 people didn't send a request yesterday.");
    assert.equal(drafts.withUnsent("fr", null, 3).body,
        "3 personnes n'ont pas envoyé leur demande hier.");
    assert.equal(drafts.withUnsent("en", null, 1).body,
        "1 person didn't send a request yesterday.");
  });

  it("deletes only the expired", async () => {
    const {service, db} = setup({docs: {
      ...row("1", {expiresAt: stamp(NOW - 1)}),
      ...row("2", {expiresAt: stamp(NOW + DAY)})}});
    assert.equal(await service.cleanup(), 1);
    assert.deepEqual(Object.keys(db.docs),
        ["requestDrafts/draft-000000000002"]);
  });
});

describe("wiring", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
      "utf8");

  it("saves through the warm guest callable, behind a session", () => {
    assert.match(source,
        /action === "saveDraft"\) \{\s*return savePackageRequestDraft/);
    assert.match(source, new RegExp("async function savePackageRequestDraft" +
        "\\(request\\) \\{\\s*const uid = requireAuth\\(request\\);"));
  });

  it("marks sent on every path of submitPackageRequest", () => {
    assert.match(source,
        /return markRequestDraftSent\(request, await create\(/);
  });

  it("lets only super admins list or mark", () => {
    for (const action of ["listDrafts", "markDraftCalled"]) {
      assert.match(source, new RegExp(`action === "${action}"\\) \\{\\s*` +
        "const uid = requireAuth\\(request\\);\\s*" +
        "requireSuperAdmin\\(await getUserProfile\\(uid\\)"));
    }
  });

  it("denies every client in the rules, and cleans up nightly", () => {
    const rules = fs.readFileSync(
        path.join(__dirname, "..", "..", "firestore.rules"), "utf8");
    assert.match(rules, new RegExp("match /requestDrafts/\\{draftId\\} \\{" +
        "\\s*allow read, write: if false;"));
    const nightly = source.slice(
        source.indexOf("exports.computeInsightsNightly = "));
    assert.match(nightly, /requestDrafts\(\)\.cleanup\(\)/);
  });
});
