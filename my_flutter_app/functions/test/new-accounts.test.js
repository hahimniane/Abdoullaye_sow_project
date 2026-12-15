"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const accounts = require("../new_accounts");
const {createAppDownloads} = require("../app_downloads_handlers");

// 2026-12-15 9:10 AM and 8:50 AM in New York (EST, UTC-5).
const NINE_TEN = Date.UTC(2026, 11, 15, 14, 10);
const EIGHT_FIFTY = Date.UTC(2026, 11, 15, 13, 50);

test("due once a day from 9 AM New York; window starts at the last end", () => {
  assert.equal(accounts.accountsDue({}, EIGHT_FIFTY).due, false);
  const first = accounts.accountsDue({}, NINE_TEN);
  assert.equal(first.due, true);
  assert.equal(first.day, "2026-12-15");
  assert.equal(first.fromMs, NINE_TEN - accounts.DAY_MS);
  assert.equal(accounts.accountsDue({sentDay: "2026-12-15"}, NINE_TEN).due,
      false);
  const kept = NINE_TEN - 3 * 60 * 60 * 1000;
  assert.equal(accounts.accountsDue({sentDay: "2026-12-14", throughMs: kept},
      NINE_TEN).fromMs, kept);
});

test("kinds: self sign-up, added from a package, owner, staff; admins out",
    () => {
      assert.equal(accounts.accountKind({role: "customer"}), "signedUp");
      assert.equal(accounts.accountKind({}), "signedUp");
      assert.equal(accounts.accountKind({role: "customer",
        accountOrigin: "shipment"}), "added");
      assert.equal(accounts.accountKind({role: "businessOwner"}), "owner");
      assert.equal(accounts.accountKind({role: "staff"}), "staff");
      assert.equal(accounts.accountKind({role: "admin"}), null);
    });

test("test people and anyone of a test business are not counted", () => {
  const tests = accounts.testSets({"person:p1": {}, "business:b1": {},
    "bad": {}});
  const counts = accounts.countAccounts([
    {id: "p1", data: {role: "customer"}},
    {id: "s1", data: {role: "staff", businessId: "b1"}},
    {id: "c1", data: {role: "customer"}},
    {id: "c2", data: {role: "customer", accountOrigin: "shipment"}},
    {id: "o1", data: {role: "businessOwner", businessId: "real"}},
  ], tests);
  assert.deepEqual(counts,
      {signedUp: 1, added: 1, owner: 1, staff: 0, total: 3});
});

test("message only on days with news, in both languages", () => {
  assert.equal(accounts.accountsMessage("en", {total: 0}), null);
  const counts = {signedUp: 3, added: 1, owner: 0, staff: 1, total: 5};
  assert.deepEqual(accounts.accountsMessage("en", counts), {
    title: "Laawol: 5 new accounts",
    body: "3 customers signed up, 1 customer added from a package, 1 staff.",
  });
  assert.deepEqual(accounts.accountsMessage("fr", counts), {
    title: "Laawol : 5 nouveaux comptes",
    body: "3 clients inscrits eux-mêmes, 1 client ajouté depuis un colis, " +
      "1 employé.",
  });
  assert.equal(accounts.accountsMessage("en",
      {signedUp: 1, added: 0, owner: 0, staff: 0, total: 1}).title,
  "Laawol: 1 new account");
});

/**
 * A tiny Firestore stand-in for the handler.
 *
 * @param {object} docs Docs by path.
 * @param {object[]} users Users returned by the createdAt query.
 * @return {object}
 */
function fakeDb(docs, users) {
  const doc = (path) => ({
    path,
    get: async () => ({exists: Boolean(docs[path]), data: () => docs[path]}),
  });
  return {
    collection: (name) => ({
      doc: (id) => doc(`${name}/${id}`),
      where: () => ({where: () => ({limit: () => ({get: async () => ({
        docs: users.map((u) => ({id: u.id, data: () => u.data}))})})})}),
    }),
    runTransaction: async (fn) => fn({
      get: (ref) => ref.get(),
      set: (ref, value) => {
        docs[ref.path] = {...(docs[ref.path] || {}), ...value};
      },
    }),
  };
}

test("handler: tells super admins once, keeps the window", async () => {
  const docs = {"platformConfig/testRecords": {entries: {"person:t": {}}}};
  const sent = [];
  const handlers = createAppDownloads({
    db: fakeDb(docs, [{id: "t", data: {}}, {id: "c", data: {}}]),
    admins: async () => [
      {id: "boss", role: "admin", adminRole: "superAdmin"},
      {id: "helper", role: "admin", adminRole: "support"}],
    isBlocked: () => false,
    logger: {info() {}, warn() {}},
    notify: async (message) => sent.push(message),
    now: () => NINE_TEN,
  });
  assert.equal(await handlers.sendNewAccountsSummary(), "sent");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].uid, "boss");
  assert.equal(sent[0].title, "Laawol: 1 new account");
  assert.equal(sent[0].data.type, "new_accounts");
  assert.equal(docs["appDownloadState/newAccounts"].sentDay, "2026-12-15");
  assert.equal(await handlers.sendNewAccountsSummary(), "not_due");
  assert.equal(sent.length, 1);
});
