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

// 2026-12-15 and 12-16: the owner's phone was signed out of the super admin
// account; two mornings' messages were pushed to no phone and lost.
test("handler: a message no phone took is held, then sent when one is back",
    async () => {
      const docs = {};
      const told = [];
      const pushed = [];
      const phones = {boss: 0, patron: 0};
      let clock = NINE_TEN;
      const handlers = createAppDownloads({
        db: fakeDb(docs, [{id: "c", data: {}}, {id: "d", data: {}}]),
        admins: async () => [
          {id: "boss", role: "admin", adminRole: "superAdmin"},
          {id: "patron", role: "admin", adminRole: "superAdmin",
            preferredLanguage: "fr", language: "fr"},
          {id: "helper", role: "admin", adminRole: "support"}],
        isBlocked: () => false,
        logger: {info() {}, warn() {}},
        notify: async (message) => told.push(message),
        phoneCount: async (uid) => phones[uid] || 0,
        pushToPhones: async (message) => {
          if (!phones[message.uid]) return 0;
          pushed.push(message);
          return phones[message.uid];
        },
        now: () => clock,
      });
      // Nothing held: nothing to do.
      assert.equal(await handlers.sendHeldAlerts(), "none");
      // No phone anywhere: the bell still gets it, and it is held.
      assert.equal(await handlers.sendNewAccountsSummary(), "sent");
      assert.equal(told.length, 2);
      const held = docs["appDownloadState/held"].items;
      assert.equal(held.length, 1);
      assert.equal(held[0].type, "new_accounts");
      assert.equal(held[0].en.title, "Laawol: 2 new accounts");
      assert.match(held[0].fr.title, /nouveaux comptes/);
      // Still no phone: it waits, and nothing is pushed.
      assert.equal(await handlers.sendHeldAlerts(), "waiting");
      assert.equal(pushed.length, 0);
      assert.equal(docs["appDownloadState/held"].items.length, 1);
      // The next morning, still away: a second one is held behind it.
      clock = NINE_TEN + 24 * 60 * 60 * 1000;
      assert.equal(await handlers.sendNewAccountsSummary(), "sent");
      assert.equal(docs["appDownloadState/held"].items.length, 2);
      // The French admin's phone is back: both go out, in French, push
      // only (the bell is not written twice), and the list empties.
      phones.patron = 1;
      assert.equal(await handlers.sendHeldAlerts(), "sent");
      assert.equal(told.length, 4);
      assert.equal(pushed.length, 2);
      assert.deepEqual(pushed.map((one) => one.uid), ["patron", "patron"]);
      assert.match(pushed[0].title, /nouveaux comptes/);
      assert.equal(pushed[0].data.type, "new_accounts");
      assert.deepEqual(docs["appDownloadState/held"].items, []);
      assert.equal(await handlers.sendHeldAlerts(), "none");
    });

test("handler: with a phone signed in nothing is held", async () => {
  const docs = {};
  const handlers = createAppDownloads({
    db: fakeDb(docs, [{id: "c", data: {}}]),
    admins: async () => [
      {id: "boss", role: "admin", adminRole: "superAdmin"}],
    isBlocked: () => false,
    logger: {info() {}, warn() {}},
    notify: async () => null,
    phoneCount: async () => 1,
    pushToPhones: async () => 1,
    now: () => NINE_TEN,
  });
  assert.equal(await handlers.sendNewAccountsSummary(), "sent");
  assert.equal(docs["appDownloadState/held"], undefined);
  assert.equal(await handlers.sendHeldAlerts(), "none");
});

test("handler: a phone count that fails holds nothing", async () => {
  const docs = {};
  const handlers = createAppDownloads({
    db: fakeDb(docs, [{id: "c", data: {}}]),
    admins: async () => [
      {id: "boss", role: "admin", adminRole: "superAdmin"}],
    isBlocked: () => false,
    logger: {info() {}, warn() {}},
    notify: async () => null,
    phoneCount: async () => {
      throw new Error("offline");
    },
    pushToPhones: async () => 0,
    now: () => NINE_TEN,
  });
  assert.equal(await handlers.sendNewAccountsSummary(), "sent");
  assert.equal(docs["appDownloadState/held"], undefined);
});

test("heldAfter keeps the newest six, oldest first", () => {
  const item = (n) => ({type: "t", atMs: n, en: {title: `T${n}`, body: ""}});
  const {heldAfter, MAX_HELD} = require("../app_downloads");
  let list = [];
  for (let n = 1; n <= 8; n++) list = heldAfter(list, item(n));
  assert.equal(list.length, MAX_HELD);
  assert.deepEqual(list.map((one) => one.atMs), [3, 4, 5, 6, 7, 8]);
  assert.deepEqual(heldAfter("junk", item(1)).map((one) => one.atMs), [1]);
  assert.deepEqual(heldAfter([null, {en: {}}], item(2))
      .map((one) => one.atMs), [2]);
});

// docs/UNSENT_REQUESTS.md: the people who left a request unsent.
test("handler: the unsent line is told even with no new account", async () => {
  const sent = [];
  const handlers = createAppDownloads({
    db: fakeDb({}, []),
    admins: async () => [
      {id: "boss", role: "admin", adminRole: "superAdmin"}],
    isBlocked: () => false,
    logger: {info() {}, warn() {}},
    notify: async (message) => sent.push(message),
    unsentCount: async () => 3,
    now: () => NINE_TEN,
  });
  assert.equal(await handlers.sendNewAccountsSummary(), "sent");
  assert.equal(sent[0].body, "3 people didn't send a request yesterday.");
});
