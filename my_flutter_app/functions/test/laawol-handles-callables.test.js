"use strict";

const assert = require("node:assert/strict");
const {before, describe, it} = require("node:test");
const admin = require("firebase-admin");

// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md), end to end against
// the Auth, Firestore and Storage emulators: the switch, a handled ask, the
// customer's held page, the one best-price ask per company, the result,
// Laawol's admin actions, the ten-minute sweep and what stays dark.
//
// Writes with ADMIN credentials, so it refuses to run outside the emulator.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
      "Run this through `npm run test:handles` (firebase emulators:exec). " +
      "A direct node --test run would write its fixtures into the " +
      "real project.");
}

process.env.FUNCTIONS_EMULATOR = "true";
process.env.WHATSAPP_ACCESS_TOKEN = "unset";
process.env.WHATSAPP_PHONE_NUMBER_ID = "unset";
process.env.WHATSAPP_APP_SECRET = "test-app-secret";

const functions = require("../index");
const db = admin.firestore();

const HOUR = 60 * 60 * 1000;
const ANON = {firebase: {sign_in_provider: "anonymous"}};
const WEEK = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat",
  "sun"].map((day) => [day, {open: true, from: "09:00", to: "18:00"}]));

const SHOPS = {
  A: {name: "Alpha Shipping"},
  B: {name: "Bravo Cargo"},
  C: {name: "Charlie Freight"},
};
const ID = Object.fromEntries(Object.keys(SHOPS).map((k) =>
  [k, `lh-test-${k.toLowerCase()}`]));
const OWNER = Object.fromEntries(Object.keys(SHOPS).map((k) =>
  [k, `lh-test-owner-${k.toLowerCase()}`]));
const BOSS = "lh-boss";

const call = (name, data, uid = "anon-default", token = ANON) =>
  functions[name].run({auth: {uid, token}, data, rawRequest: {}});
const staff = (shop, name, data) => call(name,
    {businessId: ID[shop], ...data}, OWNER[shop], {});
const boss = (action, data = {}, uid = BOSS) => call("requestMessages",
    {action, ...data}, uid, {});
const reasonOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.details?.reason || error.code;
  }
  return "no error";
};
const reasonsOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.details?.reasons || [error.code];
  }
  return [];
};

let phones = 0;
const freshPhone = () => `+1646557${String(1000 + (++phones)).slice(-4)}`;
let keys = 0;

const SETTINGS = db.collection("platformConfig").doc("laawolHandles");
const handlesOn = (extra = {}) => SETTINGS.set({enabled: true, ...extra});
const handlesOff = () => SETTINGS.set({enabled: false});

// Every company that ships to Guinea is asked (askAll); boxes have no list
// price, so each company prices by hand.
const handledAsk = (handling = {priority: "both", ready: true},
    extra = {}, uid = `anon-lh-${++keys}`) => call("submitPackageRequest", {
  ask: true,
  askAll: true,
  destinationCountryId: "gn",
  handoff: "bring_in",
  shipMode: "sea",
  channel: "web",
  sender: {name: "Fatou Diallo", phoneE164: freshPhone()},
  receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
  pieces: [{kind: "box", description: "Clothes"}],
  photoBusinessId: "all",
  language: "en",
  idempotencyKey: `lh-key-${Date.now()}-${keys}`,
  ...(handling ? {handling} : {}),
  ...extra,
}, uid);

const askDoc = async (id) =>
  ({id, ...(await db.collection("packageAsks").doc(id).get()).data()});
const children = async (askId) =>
  (await db.collection("packageRequests").where("askId", "==", askId)
      .get()).docs.map((d) => ({id: d.id, ...d.data()}));
const childOf = async (askId, shop) =>
  (await children(askId)).find((c) => c.businessId === ID[shop]);
const price = (shop, child, cents) => staff(shop, "sendPackageEstimate",
    {requestId: child.id, baseVersion: Number(child.estimate?.version) || 0,
      pieces: (child.pieces || []).map((p) => ({id: p.id, cents:
        Math.round(cents / child.pieces.length)}))});
const bestPrice = (shop, requestId, data) => staff(shop,
    "answerBetterPrice", {requestId, action: "best_price", ...data});
const view = (token, uid = "anon-view") => call("getPackageRequestByToken",
    {askToken: token}, uid).then((r) => r.ask);
const act = (token, data, uid = "anon-act") => call("confirmPackageEstimate",
    {askToken: token, ...data}, uid);
const bells = async (shop, event) => (await db.collection("users")
    .doc(OWNER[shop]).collection("notifications")
    .where("data.event", "==", event).get()).docs.map((d) => d.data());
const rowsOf = async (askId) => (await db.collection("containerUpdates")
    .where("askId", "==", askId).get()).docs
    .map((d) => ({id: d.id, ...d.data()}));

// Moves a handled ask's timers into the past until its deadline passed a
// minute ago (the business clock may have paused over a weekend), and
// marks it due.
async function age(askId) {
  const ref = db.collection("packageAsks").doc(askId);
  const a = (await ref.get()).data();
  const h = a.handling;
  const ms = h.deadlineMs - Date.now() + 60 * 1000;
  await ref.update({
    "createdAtMs": a.createdAtMs - ms,
    "answerByMs": a.answerByMs - ms,
    "endsAtMs": a.endsAtMs - ms,
    "handling.deadlineMs": h.deadlineMs - ms,
    "handling.firstDeadlineMs": h.firstDeadlineMs - ms,
    "handling.halfwayAtMs": h.halfwayAtMs - ms,
    "handlingDueAtMs": Date.now() - 1000,
  });
  for (const child of await children(askId)) {
    await db.collection("packageRequests").doc(child.id).update({
      "ask.answerByMs": child.ask.answerByMs - ms,
      "ask.endsAtMs": child.ask.endsAtMs - ms});
  }
}

before(async () => {
  for (const [key, shop] of Object.entries(SHOPS)) {
    const id = ID[key];
    await db.collection("businesses").doc(id).set({
      name: shop.name, status: "approved", ownerUid: OWNER[key],
      phone: "+16465550199", addressLine1: "410 East 138th Street",
      city: "Bronx", state: "NY", country: "United States",
    });
    await db.collection("businesses").doc(id)
        .collection("destinationCountries").doc("gn").set({name: "Guinea",
          isActive: true});
    await db.collection("users").doc(OWNER[key]).set({
      role: "businessOwner", businessId: id, fullName: `${shop.name} Owner`,
      email: `${key.toLowerCase()}@example.test`});
    await call("setPackageRequestSettings", {businessId: id,
      acceptRequests: true, openingHours: {default: WEEK},
      pickup: {enabled: false, areas: ""},
      cardBarrelBooking: false}, OWNER[key], {});
  }
  await db.collection("users").doc(BOSS).set({role: "admin",
    adminRole: "superAdmin", email: "boss@example.test",
    fullName: "Laawol Boss"});
  await admin.auth().createUser({uid: BOSS, email: "lh-boss@example.test",
    emailVerified: true}).catch(() => null);
  await db.collection("appConfig").doc("packageAsks").set({enabled: true});
  await handlesOn();
});

describe("the switch", () => {
  it("off: refused, and the options say so; every other ask unchanged",
      async () => {
        await handlesOff();
        try {
          assert.equal(await reasonOf(handledAsk()), "handling_off");
          const listed = await call("listPackageRequestOptions", {},
              "anon-lh-off");
          assert.equal(listed.laawolHandles.enabled, false);
          // The same ask without Laawol goes as today.
          const plain = await handledAsk(null);
          assert.equal(plain.success, true);
          assert.equal((await askDoc(plain.askId)).handling, undefined);
        } finally {
          await handlesOn();
        }
      });

  it("on: the options carry the block; a bad choice is refused",
      async () => {
        const listed = await call("listPackageRequestOptions", {},
            "anon-lh-on");
        assert.equal(listed.laawolHandles.enabled, true);
        assert.equal(listed.laawolHandles.windowHours, 24);
        assert.equal(listed.laawolHandles.fastWindowHours, 6);
        assert.equal(listed.laawolHandles.whatsappE164, "+13475596214");
        assert.ok(Array.isArray(listed.laawolHandles.closedDays));
        assert.deepEqual(await reasonsOf(handledAsk({priority: "cheapest",
          ready: true})), ["handling_invalid"]);
        // Only for a request Laawol sends to every company.
        assert.deepEqual(await reasonsOf(handledAsk({priority: "both",
          ready: true}, {askAll: false, businessIds: [ID.A, ID.B],
          piecesByBusiness: {[ID.A]: [{kind: "box"}],
            [ID.B]: [{kind: "box"}]}, pieces: undefined})),
        ["handling_invalid"]);
      });
});

describe("a handled request", () => {
  let sent;
  let token;

  it("is one ask to every company, with a code and a deadline", async () => {
    sent = await handledAsk({priority: "both", ready: true});
    token = sent.token;
    assert.equal(sent.success, true);
    assert.equal(sent.pricedCount, 0);
    assert.equal(sent.lowestCents, null);
    assert.match(sent.handling.code, /^L-[2-9B-DF-HJ-NP-TV-Z]{6}$/);
    assert.equal(sent.handling.priority, "both");
    assert.ok(Date.parse(sent.handling.deadline) > Date.now());
    const stored = await askDoc(sent.askId);
    assert.equal(stored.handledBy, "laawol");
    assert.equal(stored.handling.state, "waiting");
    assert.equal(stored.answerByMs, stored.handling.deadlineMs);
    assert.equal(stored.endsAtMs, stored.handling.deadlineMs + 48 * HOUR);
    assert.ok(stored.handlingDueAtMs > Date.now());
    const kids = await children(sent.askId);
    assert.ok(kids.length >= 3);
    for (const kid of kids) {
      assert.equal(kid.handledBy, "laawol");
      assert.equal(kid.handling.by, "laawol");
      assert.equal(kid.handling.ready, true);
      assert.equal(kid.handling.final, false);
    }
  });

  it("the customer sees no prices yet and cannot choose", async () => {
    const a = await childOf(sent.askId, "A");
    // After a manual price the best-price sheet opens on screen.
    const priced = await price("A", a, 9000);
    assert.equal(priced.bestPriceAsk.fromCents, 9000);
    const page = await view(token);
    assert.equal(page.handling.phase, "waiting");
    assert.equal(page.handling.code, sent.handling.code);
    assert.equal(page.handling.result, null);
    for (const offer of page.offers || []) {
      assert.equal(offer.totalCents ?? null, null, "no price shown");
      assert.equal(offer.choosable, false);
      assert.equal(offer.businessName || "", "", "no name shown");
    }
    assert.equal(await reasonOf(act(token, {action: "choose",
      requestId: a.id, version: 1})), "handled_not_ready");
    // No WhatsApp about a price while Laawol holds them.
    assert.ok(!(await rowsOf(sent.askId)).some((r) =>
      /price|changed|first/.test(String(r.update))));
  });

  it("the company's first price opens ONE best-price ask", async () => {
    const a = await childOf(sent.askId, "A");
    assert.equal(a.handling.bestPriceAsk.fromCents, 9000);
    assert.ok(a.handling.bestPriceAsk.floorCents < 9000);
    assert.equal(a.handling.bestPriceAsk.answer, "");
    // No bell for a manual price: the sheet opened on screen.
    assert.equal((await bells("A", "best_price_asked")).length, 0);
    // The customer's own bargain is closed on a handled request.
    assert.equal(await reasonOf(call("askBetterPrice", {askToken: token,
      requestId: a.id, cents: 8500}, "anon-lh-bargain")), "bargain_laawol");
    // Higher, below the floor: refused (the same price counts as "best").
    assert.equal(await reasonOf(bestPrice("A", a.id, {answer: "lower",
      cents: 9100})), "best_price_not_lower");
    assert.equal(await reasonOf(bestPrice("A", a.id, {answer: "lower",
      cents: 100})), "best_price_too_low");
    const lowered = await bestPrice("A", a.id, {answer: "lower",
      cents: 8500});
    assert.equal(lowered.ok, true);
    assert.equal(lowered.totalCents, 8500);
    assert.equal(lowered.handling.final, true);
    assert.equal(lowered.handling.bestPriceAsk.answer, "lowered");
    const after = await childOf(sent.askId, "A");
    assert.equal(after.estimate.totalCents, 8500);
    assert.equal(after.estimate.version, 2);
    assert.equal(after.handling.final, true);
    assert.ok(after.history.some((h) => h.action === "best_price_lowered"));
    // One answer only; the price is final for the company.
    assert.equal(await reasonOf(bestPrice("A", a.id, {answer: "best"})),
        "best_price_answered");
    assert.equal(await reasonOf(price("A", after, 8000)),
        "handled_price_final");
  });

  it("every company final: the result is ready for Laawol", async () => {
    const b = await childOf(sent.askId, "B");
    await price("B", b, 9500);
    const kept = await bestPrice("B", b.id, {answer: "best"});
    assert.equal(kept.totalCents, 9500);
    for (const kid of await children(sent.askId)) {
      if (kid.businessId === ID.A || kid.businessId === ID.B) continue;
      const shop = Object.keys(ID).find((k) => ID[k] === kid.businessId);
      await call("declinePackageRequest", {businessId: kid.businessId,
        requestId: kid.id}, shop ? OWNER[shop] : "nobody", {})
          .catch(() => null);
    }
    const detail = await boss("adminHandledDetail", {askId: sent.askId});
    assert.equal(detail.ask.state, "ready");
    assert.equal(detail.ask.tab, "ready");
    assert.equal(detail.result.requestId,
        (await childOf(sent.askId, "A")).id, "the lowest, on time");
    assert.ok(detail.result.why);
    const a = detail.companies.find((c) => c.businessId === ID.A);
    assert.equal(a.firstCents, 9000);
    assert.equal(a.totalCents, 8500);
    assert.equal(a.bestPrice.answer, "lowered");
    assert.equal(a.final, true);
    // Still hidden from the customer until Laawol sends it.
    assert.equal((await view(token)).handling.phase, "waiting");
    const list = await boss("adminHandledList");
    assert.ok(list.asks.some((row) => row.askId === sent.askId &&
      row.tab === "ready"));
    // Not for customers or companies.
    assert.match(await reasonOf(boss("adminHandledList", {}, OWNER.A)),
        /permission|denied/);
  });

  it("Laawol sends it once: the customer sees one price", async () => {
    const out = await boss("adminHandledSend", {askId: sent.askId});
    assert.equal(out.success, true);
    assert.ok(out.sentAtMs > 0);
    assert.equal(typeof out.told.push, "boolean");
    assert.equal(out.told.whatsapp, false, "whatsappOn is off");
    assert.equal(await reasonOf(boss("adminHandledSend",
        {askId: sent.askId})), "handled_already_sent");
    assert.equal(await reasonOf(boss("adminHandledHold",
        {askId: sent.askId, hold: true})), "handled_already_sent");
    const stored = await askDoc(sent.askId);
    assert.equal(stored.handling.state, "sent");
    assert.ok(stored.handling.told.resultAtMs > 0);
    assert.ok(stored.endsAtMs >= Date.now() + 47 * HOUR);
    const page = await view(token);
    assert.equal(page.handling.phase, "result");
    assert.equal(page.handling.result.requestId,
        (await childOf(sent.askId, "A")).id);
    // WhatsApp off: no row for the new templates.
    assert.ok(!(await rowsOf(sent.askId)).some((r) =>
      String(r.update).startsWith("ask_handled")));
  });

  it("agreed on the phone: chosen, the company is told", async () => {
    const a = await childOf(sent.askId, "A");
    const out = await boss("adminHandledAgreed", {askId: sent.askId,
      requestId: a.id});
    assert.equal(out.success, true);
    const chosen = await childOf(sent.askId, "A");
    assert.equal(chosen.confirmedVia, "laawol_phone");
    const stored = await askDoc(sent.askId);
    assert.equal(stored.status, "chosen");
    assert.equal(stored.handling.state, "chosen");
    assert.equal(stored.handling.chosenVia, "phone");
    assert.ok((await bells("A", "handled_won")).length >= 1);
    const audit = await db.collection("adminAuditLogs")
        .where("targetId", "==", sent.askId).get();
    assert.ok(audit.docs.map((d) => d.data().action)
        .includes("laawol_handled_agreed"));
  });
});

describe("hold and settings", () => {
  it("held: a ready result does not go by itself", async () => {
    await handlesOn({autoSend: true});
    try {
      const sent = await handledAsk({priority: "price", ready: false});
      assert.equal((await boss("adminHandledHold", {askId: sent.askId,
        hold: true})).held.byUid, BOSS);
      // ready: false -> no best-price ask; the first price is final.
      const a = await childOf(sent.askId, "A");
      await price("A", a, 7000);
      assert.equal((await childOf(sent.askId, "A")).handling.bestPriceAsk,
          null);
      await age(sent.askId);
      await boss("adminHandledDetail", {askId: sent.askId});
      let stored = await askDoc(sent.askId);
      assert.equal(stored.handling.state, "ready");
      assert.equal(stored.handling.result.tag, "price");
      // Let go: it goes now.
      await boss("adminHandledHold", {askId: sent.askId, hold: false});
      stored = await askDoc(sent.askId);
      assert.equal(stored.handling.state, "sent");
      assert.equal(stored.handling.sentBy.auto, true);
    } finally {
      await handlesOn();
    }
  });

  it("settings: checked, saved, audited", async () => {
    assert.equal(await reasonOf(boss("adminHandledSettings", {settings:
      {windowHours: 3, fastWindowHours: 6}})), "handled_settings_invalid");
    const saved = await boss("adminHandledSettings", {settings:
      {enabled: true, windowHours: 24, fastWindowHours: 6, bothDays: 5,
        bothPercent: 15, autoSend: false, whatsappOn: false,
        callPhoneE164: "+13475596214"}});
    assert.equal(saved.settings.bothDays, 5);
    assert.equal(saved.settings.updatedByUid, BOSS);
    assert.equal((await SETTINGS.get()).data().bothPercent, 15);
    assert.match(await reasonOf(boss("adminHandledSettings",
        {settings: {enabled: false}}, OWNER.A)), /permission|denied/);
    await handlesOn();
  });
});

describe("the ten-minute sweep", () => {
  it("no price at the deadline: one more window and the customer is " +
      "told once; WhatsApp stays dark", async () => {
    const sent = await handledAsk({priority: "both", ready: true});
    await age(sent.askId);
    await functions.flushStaffActivityAlerts.run({});
    const once = await askDoc(sent.askId);
    assert.ok(once.handling.extendedAtMs > 0);
    assert.ok(once.handling.deadlineMs > Date.now());
    assert.ok(once.handling.told.laterAtMs > 0);
    assert.deepEqual(once.handling.outbox, []);
    assert.ok(once.handling.firstDeadlineMs < Date.now(),
        "the first deadline stays where it passed");
    // Again: nothing new is told.
    await db.collection("packageAsks").doc(sent.askId).update({
      handlingDueAtMs: Date.now() - 1000});
    await functions.flushStaffActivityAlerts.run({});
    const twice = await askDoc(sent.askId);
    assert.equal(twice.handling.told.laterAtMs,
        once.handling.told.laterAtMs);
    assert.ok(!(await rowsOf(sent.askId)).some((r) =>
      String(r.update).startsWith("ask_handled")));
    // The extension passes with nothing: Laawol calls the customer.
    await age(sent.askId);
    await functions.flushStaffActivityAlerts.run({});
    const needsCall = await askDoc(sent.askId);
    assert.equal(needsCall.handling.state, "needs_call");
    assert.ok(needsCall.handling.told.adminNeedsCallAtMs > 0);
    const list = await boss("adminHandledList");
    assert.ok(list.asks.some((row) => row.askId === sent.askId &&
      row.tab === "needs_call"));
  });

  it("cancelled by the customer: closed, nothing more to the customer",
      async () => {
        const sent = await handledAsk({priority: "fast", ready: true});
        await act(sent.token, {action: "cancel"});
        const stored = await askDoc(sent.askId);
        assert.equal(stored.handling.state, "closed");
        assert.ok(!(stored.handling.outbox || []).some((item) =>
          !item.startsWith("admin_")));
      });
});
