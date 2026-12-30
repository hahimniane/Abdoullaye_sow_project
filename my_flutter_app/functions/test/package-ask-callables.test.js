"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {before, describe, it} = require("node:test");
const admin = require("firebase-admin");

// Asking several businesses for a price (docs/ASK_BUSINESSES.md), end to end
// against the Auth, Firestore and Storage emulators: the gate, creating an
// ask (what each business can and cannot see), the business side (price,
// question, "Not for us"), the timers the sweep drives, choosing and
// switching, "Ask again", cancelling, the customer's WhatsApp messages and
// the counters behind the answer rates.
//
// Writes with ADMIN credentials, so it refuses to run outside the emulator.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
      "Run this through `npm run test:asks` (firebase emulators:exec). " +
      "A direct node --test run would write its fixtures into the " +
      "real project.");
}

process.env.FUNCTIONS_EMULATOR = "true";
process.env.WHATSAPP_ACCESS_TOKEN = "unset";
process.env.WHATSAPP_PHONE_NUMBER_ID = "unset";
process.env.WHATSAPP_APP_SECRET = "test-app-secret";

const functions = require("../index");
const packageAsks = require("../package_asks");
const db = admin.firestore();

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ANON = {firebase: {sign_in_provider: "anonymous"}};
const WEEK = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat",
  "sun"].map((day) => [day, {open: true, from: "09:00", to: "18:00"}]));

// Seven businesses: A and B send list prices (B is cheaper), C and E have
// none and stay silent, F and G are the pair the "slow" test misses, D does
// not take requests at all.
const SHOPS = {
  A: {name: "Alpha Shipping", barrel: 150, phone: 4000,
    plan: {Bronx: 15}},
  B: {name: "Bravo Cargo", barrel: 120, phone: 3500, plan: {Queens: 20}},
  C: {name: "Charlie Freight"},
  E: {name: "Echo Express"},
  F: {name: "Foxtrot Lines"},
  G: {name: "Golf Movers"},
  D: {name: "Delta Off", off: true},
};
const ID = Object.fromEntries(Object.keys(SHOPS).map((k) =>
  [k, `ask-test-${k.toLowerCase()}`]));
const OWNER = Object.fromEntries(Object.keys(SHOPS).map((k) =>
  [k, `ask-test-owner-${k.toLowerCase()}`]));

const call = (name, data, uid = "anon-default", token = ANON) =>
  functions[name].run({auth: {uid, token}, data, rawRequest: {}});
const staff = (shop, name, data) => call(name,
    {businessId: ID[shop], ...data}, OWNER[shop], {});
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
const freshPhone = () => `+1646556${String(1000 + (++phones)).slice(-4)}`;
let keys = 0;
const todayPlus = (days) => new Date(Date.now() - 4 * HOUR + days * DAY)
    .toISOString().slice(0, 10);

const phoneItems = (quantity = 2) => [{priceItemId: "i_phone", quantity}];
const boxesOf = () => [{kind: "box", description: "Phones"}];
const asksFor = (shops, extra = {}) => ({
  ask: true,
  businessIds: shops.map((s) => ID[s]),
  destinationCountryId: "gn",
  handoff: "bring_in",
  shipMode: "sea",
  channel: "web",
  sender: {name: "Fatou Diallo", phoneE164: freshPhone()},
  receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
  piecesByBusiness: Object.fromEntries(shops.map((s) =>
    [ID[s], SHOPS[s].phone ? phoneItems() : boxesOf()])),
  photoBusinessId: ID[shops[0]],
  language: "en",
  idempotencyKey: `ask-key-${Date.now()}-${++keys}`,
  ...extra,
});
const ask = (shops, extra = {}, uid = `anon-${keys + 1}`) =>
  call("submitPackageRequest", asksFor(shops, extra), uid);

const askDoc = async (id) =>
  ({id, ...(await db.collection("packageAsks").doc(id).get()).data()});
const children = async (askId) =>
  (await db.collection("packageRequests").where("askId", "==", askId)
      .get()).docs.map((d) => ({id: d.id, ...d.data()}));
const childOf = async (askId, shop) =>
  (await children(askId)).find((c) => c.businessId === ID[shop]);
const statsOf = async (shop) => (await db.collection("packageAskStats")
    .doc(ID[shop]).get()).data() || {};
const monthKey = () => new Date(Date.now() - 4 * HOUR).toISOString()
    .slice(0, 7);
const rowsOf = async (askId) => (await db.collection("containerUpdates")
    .where("askId", "==", askId).get()).docs
    .map((d) => ({id: d.id, ...d.data()}));
const bells = async (shop, event) => (await db.collection("users")
    .doc(OWNER[shop]).collection("notifications")
    .where("data.event", "==", event).get()).docs.map((d) => d.data());
const view = (token, uid = "anon-view") => call("getPackageRequestByToken",
    {askToken: token}, uid).then((r) => r.ask);
const act = (token, data, uid = "anon-act") => call("confirmPackageEstimate",
    {askToken: token, ...data}, uid);
const sweep = () => functions.sweepPackageRequests.run({});

// Moves an ask `ms` into the past: every deadline it holds, the prices'
// time stamps and the messages already sent, then marks it due.
async function age(askId, ms) {
  const ref = db.collection("packageAsks").doc(askId);
  const a = (await ref.get()).data();
  const patch = {
    createdAtMs: a.createdAtMs - ms,
    answerByMs: a.answerByMs - ms,
    endsAtMs: a.endsAtMs - ms,
    remindAtMs: a.remindAtMs - ms,
    nextActionAt: admin.firestore.Timestamp.fromMillis(Date.now() - 1000),
  };
  for (const name of ["firstAtMs", "summaryAtMs", "endingAtMs"]) {
    if (a.messages?.[name] > 0) {
      patch[`messages.${name}`] =
      a.messages[name] - ms;
    }
  }
  await ref.update(patch);
  for (const child of await children(askId)) {
    const own = {"ask.answerByMs": child.ask.answerByMs - ms,
      "ask.endsAtMs": child.ask.endsAtMs - ms};
    if (child.estimate?.sentAtMs) {
      own["estimate.sentAtMs"] = child.estimate.sentAtMs - ms;
    }
    if (child.closedAtMs > 0) own.closedAtMs = child.closedAtMs - ms;
    await db.collection("packageRequests").doc(child.id).update(own);
  }
}

// WhatsApp, faked at the fetch boundary.
const realFetch = global.fetch;
let whatsappCalls = [];
function fakeWhatsApp(answer) {
  whatsappCalls = [];
  global.fetch = async (url, init) => {
    if (!String(url).includes("graph.facebook.com")) {
      return realFetch(url, init);
    }
    whatsappCalls.push(JSON.parse(init.body));
    return new Response(JSON.stringify(answer.body || {}),
        {status: answer.status});
  };
}
function connectWhatsApp() {
  process.env.WHATSAPP_ACCESS_TOKEN = "EAAG-test-token";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "109876543210";
}
function disconnectWhatsApp() {
  process.env.WHATSAPP_ACCESS_TOKEN = "unset";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "unset";
  global.fetch = realFetch;
}
async function deliver(rowId) {
  const snap = await db.collection("containerUpdates").doc(rowId).get();
  return functions.deliverContainerCustomerUpdate.run({
    data: {
      before: {data: () => null},
      after: {data: () => ({...snap.data(), status: "queued"}),
        ref: snap.ref},
    },
    params: {messageId: rowId},
    time: new Date().toISOString(),
  });
}
const gate = (enabled) => db.collection("appConfig").doc("packageAsks")
    .set({enabled});

before(async () => {
  for (const [key, shop] of Object.entries(SHOPS)) {
    const id = ID[key];
    await db.collection("businesses").doc(id).set({
      name: shop.name, status: "approved", ownerUid: OWNER[key],
      phone: "+16465550199", addressLine1: "410 East 138th Street",
      city: "Bronx", state: "NY", country: "United States",
      ...(shop.plan ? {pickupPlan: {shared: {enabled: true,
        mode: "borough", boroughPrices: shop.plan}}} : {}),
    });
    await db.collection("businesses").doc(id)
        .collection("destinationCountries").doc("gn").set({name: "Guinea",
          isActive: true, ...(shop.barrel ?
            {barrelShippingPrice: shop.barrel} : {})});
    await db.collection("users").doc(OWNER[key]).set({
      role: "businessOwner", businessId: id, fullName: `${shop.name} Owner`,
      email: `${key.toLowerCase()}@example.test`});
    if (shop.off) continue;
    await call("setPackageRequestSettings", {businessId: id,
      acceptRequests: true, openingHours: {default: WEEK},
      pickup: {enabled: true, areas: "Bronx, Queens"},
      cardBarrelBooking: false}, OWNER[key], {});
    if (shop.phone) {
      await call("setPackageRequestSettings", {businessId: id,
        action: "price_list", routes: {gn: {sea: {items: [{label: "Phone",
          categoryId: "electronics", priceCents: shop.phone}],
        perLbCents: {clothing: 300}}}}}, OWNER[key], {});
    }
  }
  await gate(true);
});

describe("the gate", () => {
  it("refuses an ask while off, and the options say so", async () => {
    await gate(false);
    try {
      assert.equal(await reasonOf(ask(["A", "B"])), "ask_unavailable");
      const listed = await call("listPackageRequestOptions", {}, undefined);
      assert.equal(listed.askEnabled, false);
      const ours = listed.options.filter((o) => o.businessId === ID.A);
      assert.ok(ours.length > 0);
      assert.deepEqual(ours[0].ask, {answerRate: null, slow: false});
    } finally {
      await gate(true);
    }
  });

  it("is on with appConfig/packageAsks enabled", async () => {
    const listed = await call("listPackageRequestOptions", {}, undefined);
    assert.equal(listed.askEnabled, true);
    const bySlug = await call("listPackageRequestOptions", {slug:
      (await db.collection("businesses").doc(ID.A).get()).data().requestSlug});
    assert.equal(bySlug.askEnabled, true);
    assert.deepEqual(bySlug.options[0].ask, {answerRate: null, slow: false});
  });
});

describe("creating an ask", () => {
  it("sends one ordinary request to each business, priced by its own list",
      async () => {
        const sent = await ask(["A", "B", "C"]);
        assert.equal(sent.success, true);
        assert.equal(sent.ask, true);
        assert.equal(sent.count, 3);
        assert.equal(sent.pricedCount, 2);
        assert.equal(sent.lowestCents, 7000);
        assert.match(sent.token, /^[A-Za-z0-9_-]{43}$/);
        assert.equal(sent.endsAtMs - sent.answerByMs, 24 * HOUR);
        assert.deepEqual(sent.skipped, []);
        assert.equal(sent.replayed, false);
        const kids = await children(sent.askId);
        assert.equal(kids.length, 3);
        const a = kids.find((c) => c.businessId === ID.A);
        const b = kids.find((c) => c.businessId === ID.B);
        const c = kids.find((k) => k.businessId === ID.C);
        assert.equal(a.status, "estimate_sent");
        assert.equal(a.estimate.totalCents, 8000);
        assert.equal(a.estimate.auto, true);
        assert.equal(a.ask.listPriceAuto, true);
        assert.equal(b.estimate.totalCents, 7000);
        assert.equal(c.status, "new");
        assert.equal(c.estimate, null);
        for (const kid of kids) {
          assert.equal(kid.ask.state, "open");
          assert.equal(kid.ask.count, 3);
          assert.notEqual(kid.status, "confirmed", "never confirmed here");
          assert.match(kid.token, /^[A-Za-z0-9_-]{43}$/);
          assert.equal(kid.confirmedVia, "");
        }
        assert.equal(new Set(kids.map((k) => k.token)).size, 3);
        assert.equal(new Set(kids.map((k) => k.code)).size, 3);
        // The ask holds the contact.
        const stored = await askDoc(sent.askId);
        assert.equal(stored.status, "open");
        assert.equal(stored.sender.name, "Fatou Diallo");
        assert.equal(stored.receiver.name, "Mariama Bah");
        assert.equal(stored.phoneKey.split("|")[1], "gn");
        assert.deepEqual(stored.businessIds, [ID.A, ID.B, ID.C]);
        assert.equal(stored.children[ID.B].requestId, b.id);
        assert.ok(stored.messages.firstAtMs > 0, "the first price was told");
        assert.equal(stored.nextAction, "expire_unanswered");
        assert.equal(stored.nextActionAt.toMillis(), stored.answerByMs);
        // Counters.
        const month = monthKey();
        assert.equal((await statsOf("A")).months[month].asked, 1);
        assert.equal((await statsOf("A")).months[month].priced, 1);
        assert.equal((await statsOf("C")).months[month].priced, undefined);
      });

  it("keeps the customer's name, number and receiver off every child",
      async () => {
        const data = asksFor(["A", "B", "C"]);
        const sent = await call("submitPackageRequest", data, "anon-hide");
        for (const kid of await children(sent.askId)) {
          const raw = JSON.stringify(kid);
          assert.equal(kid.sender.name, "");
          assert.equal(kid.sender.phoneE164, "");
          assert.equal(kid.sender.uid, undefined);
          assert.equal(kid.receiver.name, "");
          assert.equal(kid.receiver.phoneE164, "");
          assert.equal(kid.location, null);
          assert.equal(kid.locationId, "");
          assert.equal(kid.plannedDate, "");
          assert.ok(!raw.includes("Fatou"), "no sender name anywhere");
          assert.ok(!raw.includes("Mariama"), "no receiver name anywhere");
          assert.ok(!raw.includes(data.sender.phoneE164.slice(2)));
          assert.ok(!raw.includes("224620000000"));
        }
        // The counter's look-up by code is the staff view of a child too.
        const kid = (await children(sent.askId))[0];
        const code = kid.code;
        assert.equal(await reasonOf(call("receivePackageRequest",
            {action: "lookup_code", businessId: kid.businessId, code},
            OWNER[Object.keys(ID).find((k) => ID[k] === kid.businessId)],
            {})), "ask_not_chosen");
      });

  it("hides the street of a pickup and still prices the fee", async () => {
    const data = asksFor(["A", "B", "C"], {handoff: "collect",
      pickup: {address: "123 Main Street, Bronx, NY 10456"}});
    const sent = await call("submitPackageRequest", data, "anon-collect");
    // B's plan serves Queens only: left out, not an error.
    assert.deepEqual(sent.skipped, [{businessId: ID.B,
      reason: "pickup_out_of_area"}]);
    assert.equal(sent.count, 2);
    const a = await childOf(sent.askId, "A");
    const c = await childOf(sent.askId, "C");
    assert.equal(a.estimate.pickupFeeCents, 1500);
    assert.equal(a.estimate.totalCents, 8000 + 1500);
    assert.equal(a.status, "estimate_sent");
    assert.equal(c.status, "new", "no pickup pricing: asked unpriced");
    for (const kid of [a, c]) {
      assert.equal(kid.pickup.address, "Bronx, NY 10456");
      assert.equal(kid.pickup.hidden, true);
      assert.equal(kid.pickup.quote?.address, undefined);
      assert.ok(!JSON.stringify(kid).includes("123 Main"));
    }
    assert.equal(a.pickup.feeCents, 1500);
    const stored = await askDoc(sent.askId);
    assert.equal(stored.pickup.address, "123 Main Street, Bronx, NY 10456");
    assert.equal(stored.pickup.areaLabel, "Bronx, NY 10456");
    assert.equal(await childOf(sent.askId, "B"), undefined);
  });

  it("leaves out a business that cannot take it", async () => {
    const sent = await ask(["A", "B", "D"]);
    assert.deepEqual(sent.skipped, [{businessId: ID.D,
      reason: "requests_off"}]);
    assert.equal(sent.count, 2);
    assert.equal(await reasonOf(ask(["A", "D"])), "ask_too_few");
    assert.equal(await reasonOf(ask(["A"])), "ask_too_few");
    const many = asksFor(["A", "B"]);
    many.businessIds = Array.from({length: 21}, (_, i) => `x${i}`);
    assert.equal(await reasonOf(call("submitPackageRequest", many)),
        "ask_too_many");
    // Air: neither A nor B flies.
    assert.equal(await reasonOf(ask(["A", "B"], {shipMode: "air"})),
        "ask_too_few");
  });

  it("checks the form like a single request", async () => {
    assert.ok((await reasonsOf(ask(["A", "B"], {sender: {name: "",
      phoneE164: freshPhone()}}))).includes("sender_name_required"));
    assert.ok((await reasonsOf(ask(["A", "B"], {handoff: "collect"})))
        .includes("pickup_address_required"));
    assert.ok((await reasonsOf(ask(["A", "B"], {handoff: "elsewhere"})))
        .includes("handoff_invalid"));
    assert.ok((await reasonsOf(ask(["A", "B"], {channel: ""})))
        .includes("channel_invalid"));
  });

  it("replays the same key as the same ask", async () => {
    const data = asksFor(["A", "B", "C"]);
    const first = await call("submitPackageRequest", data, "anon-replay");
    const again = await call("submitPackageRequest", data, "anon-replay");
    assert.equal(again.replayed, true);
    assert.equal(again.askId, first.askId);
    assert.equal(again.token, first.token);
    assert.equal((await children(first.askId)).length, 3);
    const asks = await db.collection("packageAsks")
        .where("phoneKey", "==", (await askDoc(first.askId)).phoneKey).get();
    assert.equal(asks.size, 1);
  });

  it("allows one open ask per phone number, and sends its link again " +
      "at most once an hour", async () => {
    const data = asksFor(["A", "B", "C"]);
    const first = await call("submitPackageRequest", data, "anon-open");
    const second = {...data, idempotencyKey: `other-${++keys}-key`};
    for (let i = 0; i < 2; i++) {
      const error = await call("submitPackageRequest", second, "anon-open")
          .catch((e) => e);
      assert.equal(error.details.reason, "ask_open");
      assert.equal(JSON.stringify(error.details).includes(first.token),
          false, "the other ask's token never comes back");
    }
    const resend = (await rowsOf(first.askId))
        .filter((row) => row.update === "ask_resend");
    assert.equal(resend.length, 1);
    assert.equal(resend[0].requestId, "");
    assert.equal(resend[0].phone, data.sender.phoneE164);
  });

  it("copies the photos into every business's folder", async () => {
    const bucket = admin.storage().bucket(
        `${process.env.GCLOUD_PROJECT}.firebasestorage.app`);
    const uid = "anon-photos";
    const own = `packageRequestPhotos/${ID.A}/${uid}/photo-ask-0001.jpg`;
    await bucket.file(own).save(Buffer.alloc(2048, 1),
        {contentType: "image/jpeg"});
    const data = asksFor(["A", "B", "C"]);
    for (const id of Object.values(data.piecesByBusiness)) {
      id[0] = {...id[0], photoPaths: [own]};
    }
    const sent = await call("submitPackageRequest", data, uid);
    const kids = await children(sent.askId);
    for (const kid of kids) {
      const path = `packageRequestPhotos/${kid.businessId}/${uid}/` +
        "photo-ask-0001.jpg";
      assert.deepEqual(kid.pieces[0].photoPaths, [path]);
      const [meta] = await bucket.file(path).getMetadata();
      assert.equal(meta.metadata.askId, sent.askId);
      assert.equal(meta.metadata.requestId, kid.id);
    }
    // Someone else's file is refused.
    assert.equal(await reasonOf(call("submitPackageRequest",
        asksFor(["A", "B"], {piecesByBusiness: {[ID.A]: [{...phoneItems()[0],
          photoPaths: [own]}], [ID.B]: phoneItems()}}), "anon-thief")),
    "photo_invalid");
  });

  it("takes the customer's photo later from the ask's own link, for " +
      "every business", async () => {
    const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(300, 7)]).toString("base64");
    const addByAsk = (askToken, imageBase64 = JPEG) =>
      functions.addPackageRequestPhotoByToken.run({
        data: {askToken, imageBase64}, rawRequest: {}});
    // Boxes with no photo, sent with "add the photo later".
    const sent = await ask(["C", "E"], {photoLater: true});
    const before = await children(sent.askId);
    assert.equal(before.length, 2);
    for (const kid of before) {
      assert.equal(kid.photoAsk.source, "customer");
      assert.equal(kid.pieces[0].photoPaths?.length || 0, 0);
    }
    assert.equal((await view(sent.token)).photoAskOpen, true);
    const done = await addByAsk(sent.token);
    assert.equal(done.success, true);
    assert.equal(done.photoCount, 1);
    // One upload reaches every business of the ask.
    for (const kid of await children(sent.askId)) {
      assert.equal(kid.pieces[0].photoPaths.length, 1, kid.businessId);
      assert.ok(kid.pieces[0].photoPaths[0].startsWith(
          `packageRequestPhotos/${kid.businessId}/`));
    }
    assert.equal((await view(sent.token)).photoAskOpen, false);
    // Not a photo, a wrong link, and an ask that asked for no photo.
    assert.equal(await reasonOf(addByAsk("x".repeat(43))), "ask_not_found");
    const plain = await ask(["A", "B"]);
    assert.equal((await view(plain.token)).photoAskOpen, false);
    assert.equal(await reasonOf(addByAsk(plain.token)), "photo_not_asked");
  });

  it("serves the WhatsApp form's session uid", async () => {
    const data = asksFor(["A", "B"], {channel: "whatsapp"});
    const digits = data.sender.phoneE164.replace(/\D/g, "");
    const sent = await call("submitPackageRequest", data,
        `whatsapp:${digits}`);
    assert.equal(sent.count, 2);
    assert.equal((await askDoc(sent.askId)).sender.uid, undefined);
    assert.equal((await askDoc(sent.askId)).submittedByUid,
        `whatsapp:${digits}`);
  });

  it("tells each business: new request, or the list price that was sent",
      async () => {
        const sent = await ask(["A", "C"]);
        const kidA = await childOf(sent.askId, "A");
        const kidC = await childOf(sent.askId, "C");
        const forA = (await bells("A", "ask_list_price"))
            .filter((b) => b.data.requestId === kidA.id);
        const forC = (await bells("C", "ask_new"))
            .filter((b) => b.data.requestId === kidC.id);
        assert.equal(forA.length, 1);
        assert.equal(forC.length, 1);
        assert.match(forC[0].title, /open to 2 businesses/);
        assert.equal(JSON.stringify(forC[0]).includes("Alpha"), false,
            "a business never learns who else was asked");
      });
});

describe("the business side", () => {
  it("sends a lower price freely, a higher one only with a reason, and " +
      "never contact details", async () => {
    const sent = await ask(["A", "B", "C"]);
    const a = await childOf(sent.askId, "A");
    const c = await childOf(sent.askId, "C");
    assert.deepEqual(await reasonsOf(staff("A", "sendPackageEstimate",
        {requestId: a.id, baseVersion: 1,
          pieces: [{id: "p1", cents: 9000}]})),
    ["raise_reason_required"]);
    assert.deepEqual(await reasonsOf(staff("A", "sendPackageEstimate",
        {requestId: a.id, baseVersion: 1,
          pieces: [{id: "p1", cents: 9000}],
          raise: {reason: "other", text: ""}})),
    ["raise_reason_invalid"]);
    assert.deepEqual(await reasonsOf(staff("A", "sendPackageEstimate",
        {requestId: a.id, baseVersion: 1,
          pieces: [{id: "p1", cents: 7500}],
          note: "call me on 646 555 0123"})), ["ask_no_contact"]);
    const lowered = await staff("A", "sendPackageEstimate",
        {requestId: a.id, baseVersion: 1,
          pieces: [{id: "p1", cents: 7500}],
          note: "Two phones, 24 x 18 x 18"});
    assert.equal(lowered.totalCents, 7500);
    const storedA = await db.collection("packageRequests").doc(a.id)
        .get();
    assert.equal(storedA.data().ask.listPriceAuto, false);
    assert.equal(storedA.data().estimate.raise, undefined);
    // A wrong price is corrected upward with a reason; the customer
    // sees the old price, the new one and why.
    const raised = await staff("A", "sendPackageEstimate",
        {requestId: a.id, baseVersion: 2,
          pieces: [{id: "p1", cents: 8200}],
          raise: {reason: "typo", text: ""}});
    assert.equal(raised.totalCents, 8200);
    assert.deepEqual((await db.collection("packageRequests").doc(a.id)
        .get()).data().estimate.raise,
    {fromCents: 7500, reason: "typo", text: ""});
    const shown = (await view(sent.token)).offers
        .find((o) => o.requestId === a.id);
    assert.deepEqual(shown.raises.map((r) => [r.fromCents, r.toCents,
      r.reason]), [[7500, 8200, "typo"]]);
    // The customer is told an offer changed: a WhatsApp row for the ask.
    assert.ok((await rowsOf(sent.askId)).some((r) =>
      r.update === "ask_changed"));
    // The customer is told by the ask, not by a message per price.
    assert.equal((await db.collection("containerUpdates")
        .doc(`req_${a.id}_estimate_v2`).get()).exists, false);
    // A silent business sends its first price: counted as an answer.
    const before = await statsOf("C");
    const first = await staff("C", "sendPackageEstimate",
        {requestId: c.id, baseVersion: 0,
          pieces: [{id: "p1", cents: 6500}]});
    assert.equal(first.status, "estimate_sent");
    const after = await statsOf("C");
    assert.equal(after.months[monthKey()].priced,
        (before.months?.[monthKey()]?.priced || 0) + 1);
    assert.equal(after.missStreak, 0);
    // Nothing but the ask's own messages: a summary once everyone spoke.
    const view1 = await view(sent.token);
    assert.equal(view1.pricedCount, 3);
    assert.equal(view1.lowestCents, 6500);
    // Other businesses' prices never show to a business: the child holds
    // only its own. A whole number only: timestamps like 1796617500123
    // hold "7500" too (failed CI on 2026-12-07).
    assert.doesNotMatch(JSON.stringify(await db
        .collection("packageRequests").doc(c.id).get()
        .then((d) => d.data())), /(^|[^0-9])7500([^0-9]|$)/);
  });

  it("refuses a price after the ask closed", async () => {
    const sent = await ask(["C", "E"]);
    const c = await childOf(sent.askId, "C");
    await age(sent.askId, 25 * HOUR);
    assert.equal(await reasonOf(staff("C", "sendPackageEstimate",
        {requestId: c.id, baseVersion: 0,
          pieces: [{id: "p1", cents: 6500}]})),
    "request_closed");
    assert.equal((await childOf(sent.askId, "C")).ask.state, "no_answer");
  });

  it("starts an estimate with the usual range of what customers chose",
      async () => {
        const sent = await ask(["C", "E"]);
        const c = await childOf(sent.askId, "C");
        const empty = await staff("C", "startPackageEstimate",
            {requestId: c.id});
        assert.equal(empty.usualRange, null);
        const signature = packageAsks.askSignature(c.pieces);
        for (const [i, shop] of ["A", "B", "F", "G", "A", "B"].entries()) {
          await db.collection("packageAskPrices").add({countryId: "gn",
            shipMode: "sea", signature, itemsCents: 5000 + i * 1000,
            businessId: ID[shop], askId: `seed-${i}`, requestId: `r${i}`,
            chosenAtMs: Date.now() - DAY, void: i === 5});
        }
        const range = await staff("C", "startPackageEstimate",
            {requestId: c.id});
        assert.deepEqual(range.usualRange, {lowCents: 5000,
          highCents: 9000});
        // A request that is not part of an ask has none.
        const single = await call("submitPackageRequest", {
          businessId: ID.C, destinationCountryId: "gn", handoff: "bring_in",
          locationId: "default", plannedDate: todayPlus(3),
          sender: {name: "Fatou", phoneE164: freshPhone()},
          receiver: {name: "Mariama", phoneE164: "+224620000000"},
          pieces: boxesOf(), language: "en", idempotencyKey: `s-${++keys}-key`,
        }, "anon-single");
        assert.equal((await staff("C", "startPackageEstimate",
            {requestId: single.requestId})).usualRange, undefined);
      });

  it("asks the customer a question, who answers it", async () => {
    const sent = await ask(["A", "C"]);
    const c = await childOf(sent.askId, "C");
    assert.deepEqual(await reasonsOf(staff("C", "sendPackageEstimate",
        {requestId: c.id, action: "question",
          text: "Write to me at x@y.com"})), ["ask_no_contact"]);
    assert.deepEqual(await reasonsOf(staff("C", "sendPackageEstimate",
        {requestId: c.id, action: "question", text: "  "})),
    ["question_required"]);
    const asked = await staff("C", "sendPackageEstimate",
        {requestId: c.id, action: "question", text: "How heavy is it?"});
    assert.equal(asked.success, true);
    const row = await db.collection("containerUpdates")
        .doc(`ask_${sent.askId}_ask_question_${asked.questionId}`).get();
    assert.equal(row.data().update, `ask_question_${asked.questionId}`);
    assert.equal(row.data().askId, sent.askId);
    await staff("C", "sendPackageEstimate", {requestId: c.id,
      action: "question", text: "And the size?"});
    // Six questions at most for one business.
    for (const text of ["Three?", "Four?", "Five?", "Six?"]) {
      await staff("C", "sendPackageEstimate", {requestId: c.id,
        action: "question", text});
    }
    assert.equal(await reasonOf(staff("C", "sendPackageEstimate",
        {requestId: c.id, action: "question", text: "One more?"})),
    "ask_question_limit");
    const page = await view(sent.token);
    const offer = page.offers.find((o) => o.requestId === c.id);
    assert.equal(offer.questions.length, 6);
    assert.equal(offer.questions[0].answer, "");
    // The customer answers.
    assert.equal(await reasonOf(act(sent.token, {action: "answer",
      requestId: c.id, questionId: asked.questionId, text: ""})),
    "question_required");
    assert.equal(await reasonOf(act(sent.token, {action: "answer",
      requestId: c.id, questionId: "nope", text: "20 kg"})),
    "ask_offer_unavailable");
    await act(sent.token, {action: "answer", requestId: c.id,
      questionId: asked.questionId, text: "About 20 kg"});
    const answered = (await view(sent.token)).offers
        .find((o) => o.requestId === c.id).questions[0];
    assert.equal(answered.answer, "About 20 kg");
    const told = (await bells("C", "ask_answer"))
        .filter((b) => b.data.requestId === c.id);
    assert.equal(told.length, 1);
    assert.match(told[0].body, /About 20 kg/);
    // Answered twice is answered once.
    await act(sent.token, {action: "answer", requestId: c.id,
      questionId: asked.questionId, text: "Changed my mind"});
    assert.equal((await view(sent.token)).offers
        .find((o) => o.requestId === c.id).questions[0].answer,
    "About 20 kg");
  });

  it("asks about one item; the answer and the photo reach every business",
      async () => {
        const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
          Buffer.alloc(300, 9)]).toString("base64");
        const sent = await ask(["C", "E"]);
        const c = await childOf(sent.askId, "C");
        const e = await childOf(sent.askId, "E");
        assert.deepEqual(await reasonsOf(staff("C", "sendPackageEstimate",
            {requestId: c.id, action: "question", pieceId: "p9",
              asks: ["what"]})), ["question_piece_unknown"]);
        assert.deepEqual(await reasonsOf(staff("C", "sendPackageEstimate",
            {requestId: c.id, action: "question", pieceId: "p1",
              asks: []})), ["question_required"]);
        const asked = await staff("C", "sendPackageEstimate",
            {requestId: c.id, action: "question", pieceId: "p1",
              asks: ["what", "photo"]});
        const afterAsk = await childOf(sent.askId, "C");
        assert.equal(afterAsk.ask.questions[0].text,
            "\"Phones\": What is it? Please send a photo.");
        assert.equal(afterAsk.ask.questions[0].textFr,
            "« Phones » : C'est quoi ? Merci d'envoyer une photo.");
        assert.deepEqual([afterAsk.photoAsk.pieceIds,
          afterAsk.photoAsk.source], [["p1"], "business"]);
        // One open question per item.
        assert.equal(await reasonOf(staff("C", "sendPackageEstimate",
            {requestId: c.id, action: "question", pieceId: "p1",
              asks: ["size"]})), "ask_question_open");
        const other = await staff("E", "sendPackageEstimate",
            {requestId: e.id, action: "question", pieceId: "p1",
              asks: ["what"]});
        const page = await view(sent.token);
        assert.equal(page.photoAskOpen, true);
        const shownQ = page.offers.find((o) => o.requestId === c.id)
            .questions[0];
        assert.deepEqual([shownQ.pieceId, shownQ.asks, shownQ.answered],
            ["p1", ["what", "photo"], false]);
        // The customer answers one business: both read it, on the item.
        await act(sent.token, {action: "answer", requestId: c.id,
          questionId: asked.questionId, text: "Two iPhones"});
        const [c2, e2] = [await childOf(sent.askId, "C"),
          await childOf(sent.askId, "E")];
        assert.equal(c2.pieces[0].said, "Two iPhones");
        assert.equal(e2.pieces[0].said, "Two iPhones");
        assert.equal(c2.ask.questions[0].answer, "Two iPhones");
        assert.equal(e2.ask.questions.find((q) =>
          q.id === other.questionId).answer, "Two iPhones");
        for (const shop of ["C", "E"]) {
          const told = (await bells(shop, "ask_answer")).filter((b) =>
            b.data.requestId === (shop === "C" ? c.id : e.id));
          assert.equal(told.length, 1, shop);
        }
        assert.equal((await view(sent.token)).pieces[0].said, "Two iPhones");
        // The photo, sent from the question's own box, lands on that item
        // for both businesses and marks the question.
        const photo = await functions.addPackageRequestPhotoByToken.run({
          data: {askToken: sent.token, imageBase64: JPEG, requestId: c.id,
            pieceId: "p1"}, rawRequest: {}});
        assert.equal(photo.success, true);
        const [c3, e3] = [await childOf(sent.askId, "C"),
          await childOf(sent.askId, "E")];
        assert.equal(c3.pieces[0].photoPaths.length, 1);
        assert.equal(e3.pieces[0].photoPaths.length, 1);
        assert.ok(e3.pieces[0].photoPaths[0].startsWith(
            `packageRequestPhotos/${e3.businessId}/`));
        assert.ok(c3.ask.questions[0].photoAtMs > 0);
        assert.equal((await view(sent.token)).offers
            .find((o) => o.requestId === c.id).questions[0].photo, true);
      });

  it("prices some items and says which it cannot take; choosing it takes " +
      "them off", async () => {
    const two = [{kind: "box", description: "Phones"},
      {kind: "box", description: "Glove"}];
    const sent = await ask(["C", "E"], {piecesByBusiness: {
      [ID.C]: two, [ID.E]: two}});
    const c = await childOf(sent.askId, "C");
    const e = await childOf(sent.askId, "E");
    assert.deepEqual(await reasonsOf(staff("C", "sendPackageEstimate",
        {requestId: c.id, baseVersion: 0, pieces: [
          {id: "p1", declined: true}, {id: "p2", declined: true}]})),
    ["estimate_all_declined"]);
    const part = await staff("C", "sendPackageEstimate",
        {requestId: c.id, baseVersion: 0, pieces: [
          {id: "p1", cents: 5000}, {id: "p2", declined: true}]});
    assert.equal(part.totalCents, 5000);
    await staff("E", "sendPackageEstimate", {requestId: e.id,
      baseVersion: 0, pieces: [{id: "p1", cents: 6000},
        {id: "p2", cents: 3000}]});
    const page = await call("getPackageRequestByToken",
        {askToken: sent.token, partialAware: true}, "anon-view")
        .then((r) => r.ask);
    // The price for everything comes first, though it is higher.
    assert.deepEqual(page.offers.map((o) => o.requestId), [e.id, c.id]);
    assert.equal(page.lowestCents, 9000);
    const offer = page.offers[1];
    assert.deepEqual(offer.takes, {count: 1, of: 2});
    assert.deepEqual(offer.declined.map((d) => d.description), ["Glove"]);
    assert.equal(offer.note, "");
    // A page that does not know refused lines reads them in the note.
    assert.equal((await view(sent.token)).offers[1].note,
        "Cannot take: Glove.");
    // Taking the refused item after all is not a raise: no reason asked.
    // (Left as it is here.) The customer chooses the partial price.
    await act(sent.token, {action: "choose", requestId: c.id, version: 1,
      when: {locationId: "default", plannedDate: todayPlus(3),
        plannedWindow: {from: "10:00", to: "12:00"}}});
    const chosen = await childOf(sent.askId, "C");
    assert.equal(chosen.status, "confirmed");
    assert.deepEqual(chosen.pieces.map((p) => p.description), ["Phones"]);
    assert.equal(chosen.pieceCount, 1);
    assert.deepEqual(chosen.removedPieces.map((p) => [p.description,
      p.removedBy]), [["Glove", "business"]]);
    assert.equal(chosen.confirmedTotalCents, 5000);
  });

  it("answers 'Not for us' without a reason, and counts it as an answer",
      async () => {
        const sent = await ask(["A", "E", "C"]);
        const e = await childOf(sent.askId, "E");
        const done = await staff("E", "declinePackageRequest",
            {requestId: e.id});
        assert.equal(done.status, "declined");
        const stored = await childOf(sent.askId, "E");
        assert.equal(stored.status, "declined");
        assert.equal(stored.ask.state, "declined");
        assert.ok(stored.ask.closedAtMs > 0);
        assert.ok(stored.closedAtMs > 0);
        assert.equal((await statsOf("E")).months[monthKey()].declined, 1);
        assert.equal((await statsOf("E")).missStreak, 0);
        // A plain request still needs its reason.
        const single = await call("submitPackageRequest", {
          businessId: ID.C, destinationCountryId: "gn", handoff: "bring_in",
          locationId: "default", plannedDate: todayPlus(3),
          sender: {name: "Fatou", phoneE164: freshPhone()},
          receiver: {name: "Mariama", phoneE164: "+224620000000"},
          pieces: boxesOf(), language: "en", idempotencyKey: `s-${++keys}-key`,
        }, "anon-single-2");
        assert.equal(await reasonOf(staff("C", "declinePackageRequest",
            {requestId: single.requestId})), "reason_required");
        // Staff cancelling a business that was not chosen: refused.
        const c = await childOf(sent.askId, "C");
        assert.equal(await reasonOf(staff("C", "cancelPackageRequest",
            {requestId: c.id, reason: "x"})), "ask_not_chosen");
      });

  it("takes no step of a business the customer has not chosen",
      async () => {
        const sent = await ask(["A", "B"]);
        const a = await childOf(sent.askId, "A");
        assert.equal(await reasonOf(staff("A", "confirmPackageRequestByPhone",
            {requestId: a.id, version: 1})), "ask_not_chosen");
        assert.equal(await reasonOf(staff("A", "receivePackageRequest",
            {requestId: a.id, pieces: []})), "ask_not_chosen");
        assert.equal(await reasonOf(staff("A", "setPackageRequestSettings",
            {action: "pay_resend", requestId: a.id})), "ask_not_chosen");
        assert.equal(await reasonOf(call("confirmPackageEstimate",
            {token: a.token, version: 1})), "ask_not_chosen");
        assert.equal(await reasonOf(call("declinePackageEstimate",
            {token: a.token})), "ask_not_chosen");
      });

  it("never reprices an ask's held price when the list changes",
      async () => {
        const sent = await ask(["A", "B"]);
        const before = (await childOf(sent.askId, "A")).estimate.totalCents;
        await call("setPackageRequestSettings", {businessId: ID.A,
          action: "price_list", routes: {gn: {sea: {items: [{label: "Phone",
            categoryId: "electronics", priceCents: 9000}],
          perLbCents: {clothing: 300}}}}}, OWNER.A, {});
        assert.equal((await childOf(sent.askId, "A")).estimate.totalCents,
            before);
        await call("setPackageRequestSettings", {businessId: ID.A,
          action: "price_list", routes: {gn: {sea: {items: [{label: "Phone",
            categoryId: "electronics", priceCents: 4000}],
          perLbCents: {clothing: 300}}}}}, OWNER.A, {});
      });
});

describe("the customer's page", () => {
  it("shows the offers lowest first, with no contact, and finds only " +
      "real asks", async () => {
    const sent = await ask(["A", "B", "C"]);
    const page = await view(sent.token);
    assert.equal(page.status, "open");
    assert.equal(page.count, 3);
    assert.equal(page.pricedCount, 2);
    assert.equal(page.lowestCents, 7000);
    assert.deepEqual(page.offers.map((o) => o.businessName),
        ["Bravo Cargo", "Alpha Shipping", "Charlie Freight"]);
    assert.equal(page.offers[0].totalCents, 7000);
    assert.equal(page.offers[0].auto, true);
    assert.equal(page.offers[0].choosable, true);
    assert.equal(page.offers[2].state, "waiting");
    assert.equal(page.offers[2].choosable, false);
    assert.equal(page.offers[0].when.locations[0].id, "default");
    assert.equal(page.canChoose, true);
    assert.equal(page.canAskAgain, false);
    assert.equal(page.chosen, null);
    assert.equal(page.sender.name, "Fatou Diallo");
    assert.ok(Date.parse(page.endsAt) > Date.parse(page.now));
    assert.equal(await reasonOf(call("getPackageRequestByToken",
        {askToken: "x".repeat(43)})), "ask_not_found");
    assert.equal(await reasonOf(call("getPackageRequestByToken",
        {askToken: "short"})), "ask_not_found");
  });

  it("shows each company's phone to the ask's signed-in owner only " +
      "(docs/BUSINESS_NUMBERS.md)", async () => {
    const sent = await ask(["A", "B"]);
    // As a sign-in ties a guest's ask to the account (guest_requests.js).
    await db.collection("packageAsks").doc(sent.askId)
        .update({"sender.uid": "ask-phone-owner"});
    const pageAs = (uid, token) => call("getPackageRequestByToken",
        {askToken: sent.token}, uid, token).then((r) => r.ask);
    const owner = await pageAs("ask-phone-owner", {});
    assert.equal(owner.phonesForAccount, true);
    assert.equal(owner.offers.length, 2);
    for (const offer of owner.offers) {
      assert.equal(offer.businessPhone, "+16465550199");
      assert.equal(offer.businessPhoneE164, "+16465550199");
    }
    for (const page of [await view(sent.token),
      await pageAs("ask-phone-owner", ANON),
      await pageAs("someone-else", {})]) {
      assert.equal(page.phonesForAccount, false);
      for (const offer of page.offers) {
        assert.equal("businessPhone" in offer, false);
        assert.equal("businessPhoneE164" in offer, false);
      }
    }
  });

  it("gives the compare rows a company phone for accounts only",
      async () => {
        const alphaRows = (listed) => listed.options
            .filter((o) => o.businessId === ID.A);
        const guest = alphaRows(await call("listPackageRequestOptions", {},
            undefined));
        assert.ok(guest.length > 0);
        for (const row of guest) {
          assert.equal(row.businessPhone, "");
          assert.equal(row.businessPhoneE164, "");
        }
        const account = alphaRows(await call("listPackageRequestOptions", {},
            "options-phone-viewer", {}));
        assert.ok(account.length > 0);
        for (const row of account) {
          assert.equal(row.businessPhone, "+16465550199");
          assert.equal(row.businessPhoneE164, "+16465550199");
        }
      });

  it("says callsEnabled only to accounts while the calls switch is on " +
      "(docs/LAAWOL_CALLS.md)", async () => {
    const calls = db.collection("platformConfig").doc("calls");
    const sent = await ask(["A", "B"]);
    await db.collection("packageAsks").doc(sent.askId)
        .update({"sender.uid": "ask-call-owner"});
    const page = (uid, token) => call("getPackageRequestByToken",
        {askToken: sent.token}, uid, token);
    const options = (uid, token, data = {}) =>
      call("listPackageRequestOptions", data, uid, token);
    const slug = (await db.collection("businesses").doc(ID.A).get())
        .data().requestSlug;
    try {
      // Off (missing): false for everyone.
      await calls.delete();
      const off = await page("ask-call-owner", {});
      assert.equal(off.callsEnabled, false);
      assert.equal(off.ask.callsEnabled, false);
      assert.equal(off.callsOn, false);
      assert.equal((await page(undefined)).callsOn, false);
      assert.equal((await options("options-call-viewer", {})).callsEnabled,
          false);
      await calls.set({enabled: true});
      // The ask's signed-in owner, and any account on the compare step.
      const owner = await page("ask-call-owner", {});
      assert.equal(owner.callsEnabled, true);
      assert.equal(owner.ask.callsEnabled, true);
      assert.equal(owner.ask.phonesForAccount, true);
      assert.equal((await options("options-call-viewer", {})).callsEnabled,
          true);
      assert.equal((await options("options-call-viewer", {}, {slug}))
          .callsEnabled, true);
      // Never a guest, an anonymous session or someone else's page.
      for (const other of [await page(undefined),
        await page("ask-call-owner", ANON), await page("someone-else", {})]) {
        assert.equal(other.callsEnabled, false);
        assert.equal(other.ask.callsEnabled, false);
        // The switch alone, so a guest's line can say "Sign in to call".
        assert.equal(other.callsOn, true);
        assert.equal(other.ask.callsOn, true);
      }
      assert.equal((await options(undefined)).callsOn, true);
      assert.equal((await options(undefined)).callsEnabled, false);
      assert.equal((await options("options-call-anon", ANON)).callsEnabled,
          false);
      assert.equal((await options(undefined, ANON, {slug})).callsEnabled,
          false);
      await calls.set({enabled: "yes"});
      assert.equal((await page("ask-call-owner", {})).callsEnabled, false);
    } finally {
      await calls.delete();
    }
  });
});

describe("the timers", () => {
  it("expires the silent, summarises, reminds, then ends the ask with " +
      "ranks", async () => {
    const sent = await ask(["A", "B", "C", "E"]);
    const c = await childOf(sent.askId, "C");
    // 25 hours: the two that never answered are closed and counted.
    await age(sent.askId, 25 * HOUR);
    await sweep();
    for (const shop of ["C", "E"]) {
      const kid = await childOf(sent.askId, shop);
      assert.equal(kid.status, "expired");
      assert.equal(kid.ask.state, "no_answer");
      assert.ok(kid.ask.closedAtMs > 0);
      assert.equal((await statsOf(shop)).months[monthKey()].missed >= 1,
          true);
      assert.ok((await statsOf(shop)).missStreak >= 1);
    }
    const missed = (await bells("C", "ask_missed"))
        .filter((b) => b.data.requestId === c.id);
    assert.equal(missed.length, 1);
    let stored = await askDoc(sent.askId);
    assert.ok(stored.messages.summaryAtMs > 0);
    assert.equal((await rowsOf(sent.askId)).filter((r) =>
      r.update === "ask_summary").length, 1);
    assert.equal(stored.status, "open");
    assert.equal(stored.nextAction, "remind");
    // Running it again changes nothing (idempotent).
    await sweep();
    assert.equal((await rowsOf(sent.askId)).filter((r) =>
      r.update === "ask_summary").length, 1);
    // 6 hours before the end: one reminder.
    await age(sent.askId, 18 * HOUR);
    await sweep();
    await sweep();
    assert.equal((await rowsOf(sent.askId)).filter((r) =>
      r.update === "ask_ending").length, 1);
    stored = await askDoc(sent.askId);
    assert.ok(stored.messages.endingAtMs > 0);
    assert.equal(stored.status, "open");
    // 48 hours: not chosen, the ask ends and every price has its rank.
    await age(sent.askId, 6 * HOUR);
    await sweep();
    stored = await askDoc(sent.askId);
    assert.equal(stored.status, "ended");
    assert.equal(stored.endReason, "no_choice");
    assert.ok(stored.closedAtMs > 0);
    assert.equal(stored.nextAction, "");
    assert.equal(stored.nextActionAt, null);
    const a = await childOf(sent.askId, "A");
    const b = await childOf(sent.askId, "B");
    for (const kid of [a, b]) {
      assert.equal(kid.status, "expired");
      assert.equal(kid.ask.state, "no_choice");
    }
    assert.deepEqual(b.ask.rank, {position: 1, of: 2});
    assert.deepEqual(a.ask.rank, {position: 2, of: 2});
    assert.equal((await bells("A", "ask_no_choice")).length >= 1, true);
    const page = await view(sent.token);
    assert.equal(page.status, "ended");
    assert.equal(page.endReason, "no_choice");
    assert.equal(page.canAskAgain, true);
    assert.equal(page.canChoose, false);
    // Choosing now is refused.
    assert.equal(await reasonOf(act(sent.token, {action: "choose",
      requestId: b.id, version: 1, when: {}})), "ask_closed");
  });

  it("ends an ask nobody priced, and tells the customer", async () => {
    const sent = await ask(["C", "E"]);
    await age(sent.askId, 25 * HOUR);
    await sweep();
    const stored = await askDoc(sent.askId);
    assert.equal(stored.status, "ended");
    assert.equal(stored.endReason, "no_prices");
    const rows = await rowsOf(sent.askId);
    assert.equal(rows.filter((r) => r.update === "ask_no_prices").length, 1);
    assert.equal(rows.filter((r) => r.update === "ask_first").length, 0);
    assert.equal((await view(sent.token)).canAskAgain, true);
  });

  it("ends an ask the moment everyone said 'Not for us'", async () => {
    const sent = await ask(["C", "E"]);
    for (const shop of ["C", "E"]) {
      const kid = await childOf(sent.askId, shop);
      await staff(shop, "declinePackageRequest", {requestId: kid.id});
    }
    const stored = await askDoc(sent.askId);
    assert.equal(stored.status, "ended");
    assert.equal(stored.endReason, "no_prices");
  });

  it("opens the page up to date without a sweep", async () => {
    const sent = await ask(["A", "B", "C"]);
    await age(sent.askId, 49 * HOUR);
    const page = await view(sent.token);
    assert.equal(page.status, "ended");
    assert.equal((await childOf(sent.askId, "C")).ask.state, "no_answer");
    assert.equal((await childOf(sent.askId, "A")).ask.state, "no_choice");
  });

  it("marks a business slow after 5 unanswered asks, until it answers",
      async () => {
        const slowOf = async () => {
          const listed = await call("listPackageRequestOptions", {},
              undefined);
          return listed.options.find((o) => o.businessId === ID.F).ask;
        };
        for (let i = 0; i < 5; i++) {
          assert.equal((await slowOf()).slow, false);
          const sent = await ask(["F", "G"]);
          await age(sent.askId, 25 * HOUR);
          await sweep();
        }
        const slow = await slowOf();
        assert.equal(slow.slow, true);
        assert.equal(slow.answerRate, 0);
        assert.equal((await statsOf("F")).missStreak, 5);
        // One answer restores it.
        const sent = await ask(["F", "G"]);
        const f = await childOf(sent.askId, "F");
        await staff("F", "sendPackageEstimate",
            {requestId: f.id, baseVersion: 0,
              pieces: [{id: "p1", cents: 5000}]});
        assert.equal((await slowOf()).slow, false);
        assert.equal((await statsOf("F")).missStreak, 0);
      });
});

describe("choosing and switching", () => {
  const when = () => ({locationId: "default", plannedDate: todayPlus(3),
    plannedWindow: {from: "10:00", to: "12:00"}});

  it("checks the day and time of the chosen business", async () => {
    const sent = await ask(["A", "B"]);
    const b = await childOf(sent.askId, "B");
    assert.ok((await reasonsOf(act(sent.token, {action: "choose",
      requestId: b.id, version: 1, when: {}})))
        .includes("planned_date_invalid"));
    assert.equal(await reasonOf(act(sent.token, {action: "choose",
      requestId: b.id, version: 1, when: {...when(),
        plannedWindow: {from: "03:00", to: "05:00"}}})), "window_invalid");
    assert.equal(await reasonOf(act(sent.token, {action: "choose",
      requestId: b.id, version: 7, when: when()})), "estimate_changed");
    assert.equal(await reasonOf(act(sent.token, {action: "choose",
      requestId: "nothing", version: 1, when: when()})),
    "ask_offer_unavailable");
    assert.equal(await reasonOf(act("z".repeat(43), {action: "choose",
      requestId: b.id, version: 1, when: when()})), "ask_not_found");
    assert.equal((await childOf(sent.askId, "B")).status, "estimate_sent");
  });

  it("confirms the chosen business with the contact, closes the others " +
      "with their rank and counts it", async () => {
    const sent = await ask(["A", "B", "C"]);
    const a = await childOf(sent.askId, "A");
    const b = await childOf(sent.askId, "B");
    const c = await childOf(sent.askId, "C");
    // A business that never sent a price cannot be chosen.
    assert.equal(await reasonOf(act(sent.token, {action: "choose",
      requestId: c.id, version: 0, when: when()})), "ask_offer_unavailable");
    const wonBefore = (await statsOf("B")).months?.[monthKey()]?.won || 0;
    const answer = await act(sent.token, {action: "choose",
      requestId: b.id, version: 1, when: when()});
    assert.equal(answer.success, true);
    assert.equal(answer.status, "chosen");
    assert.equal(answer.requestId, b.id);
    assert.equal(answer.token, b.token);
    assert.equal(answer.code, b.code);
    assert.equal(answer.switched, false);
    const chosen = await childOf(sent.askId, "B");
    assert.equal(chosen.status, "confirmed");
    assert.equal(chosen.confirmedVia, "link");
    assert.equal(chosen.confirmedVersion, 1);
    assert.equal(chosen.confirmedTotalCents, 7000);
    assert.equal(chosen.sender.name, "Fatou Diallo");
    assert.equal(chosen.sender.phoneE164.length > 5, true);
    assert.equal(chosen.receiver.name, "Mariama Bah");
    assert.equal(chosen.locationId, "default");
    assert.equal(chosen.plannedDate, when().plannedDate);
    assert.deepEqual(chosen.plannedWindow, {from: "10:00", to: "12:00"});
    assert.equal(chosen.ask.state, "chosen");
    assert.equal(chosen.history.at(-1).action, "chosen");
    // The others never held the contact, and are closed.
    for (const [kid, rank] of [[a, {position: 2, of: 2}], [c, null]]) {
      const stored = await childOf(sent.askId, kid.businessId ===
        ID.A ? "A" : "C");
      assert.equal(stored.status, "customer_declined");
      assert.equal(stored.ask.state, "lost");
      assert.deepEqual(stored.ask.rank, rank);
      assert.equal(stored.sender.name, "");
      assert.equal(stored.sender.phoneE164, "");
      assert.ok(!JSON.stringify(stored).includes("Fatou"),
          JSON.stringify(stored));
    }
    const stored = await askDoc(sent.askId);
    assert.equal(stored.status, "chosen");
    assert.equal(stored.chosenRequestId, b.id);
    assert.equal(stored.chosenBusinessId, ID.B);
    assert.deepEqual(stored.switches, []);
    assert.equal(stored.nextAction, "");
    // Counters and the price history.
    assert.equal((await statsOf("B")).months[monthKey()].won, wonBefore + 1);
    const prices = (await db.collection("packageAskPrices")
        .where("askId", "==", sent.askId).get()).docs.map((d) => d.data());
    assert.equal(prices.length, 1);
    assert.equal(prices[0].itemsCents, 7000);
    assert.equal(prices[0].businessId, ID.B);
    assert.equal(prices[0].void, false);
    assert.equal(prices[0].shipMode, "sea");
    assert.equal(prices[0].countryId, "gn");
    assert.equal(prices[0].signature, packageAsks.askSignature(b.pieces));
    // Told: the winner and the priced loser.
    assert.equal((await bells("B", "ask_won"))
        .filter((n) => n.data.requestId === b.id).length, 1);
    const lost = (await bells("A", "ask_lost"))
        .filter((n) => n.data.requestId === a.id);
    assert.equal(lost.length, 1);
    assert.match(lost[0].body, /2nd lowest of 2/);
    assert.equal((await bells("C", "ask_lost"))
        .filter((n) => n.data.requestId === c.id).length, 0);
    // The page, and choosing the same business again.
    const page = await view(sent.token);
    assert.equal(page.status, "chosen");
    assert.equal(page.chosen.requestId, b.id);
    assert.equal(page.chosen.businessPhone, "+16465550199");
    assert.equal(page.chosen.status, "confirmed");
    assert.equal(page.canChoose, false);
    assert.equal(page.canSwitch, true);
    assert.equal(page.canCancel, false);
    const again = await act(sent.token, {action: "choose",
      requestId: b.id, version: 1, when: when()});
    assert.equal(again.switched, false);
    assert.equal(await reasonOf(act(sent.token, {action: "cancel"})),
        "ask_closed");
    // The request has its own page now.
    const own = await call("getPackageRequestByToken", {token: b.token});
    assert.equal(own.request.status, "confirmed");
  });

  it("changes to another business until the package is received",
      async () => {
        const sent = await ask(["A", "B", "C"]);
        const a = await childOf(sent.askId, "A");
        const b = await childOf(sent.askId, "B");
        await act(sent.token, {action: "choose", requestId: b.id,
          version: 1, when: when()});
        const switched = await act(sent.token, {action: "choose",
          requestId: a.id, version: 1, when: when()});
        assert.equal(switched.switched, true);
        const nowA = await childOf(sent.askId, "A");
        const nowB = await childOf(sent.askId, "B");
        assert.equal(nowA.status, "confirmed");
        assert.equal(nowA.ask.state, "chosen");
        assert.equal(nowA.sender.name, "Fatou Diallo");
        assert.equal(nowA.closedAtMs, 0, "the closed offer was reopened");
        assert.equal(nowA.confirmedTotalCents, 8000);
        // The first business is told, and loses everything it was given.
        assert.equal(nowB.status, "customer_declined");
        assert.equal(nowB.ask.state, "lost");
        assert.equal(nowB.sender.name, "");
        assert.equal(nowB.sender.phoneE164, "");
        assert.equal(nowB.receiver.name, "");
        assert.equal(nowB.plannedDate, "");
        assert.equal(nowB.location, null);
        assert.ok(!JSON.stringify(nowB).includes("Fatou"),
            JSON.stringify(nowB));
        // Its history says what happened: chosen, then left for another.
        assert.deepEqual(nowB.history.map((h) => h.action).slice(-2),
            ["chosen", "customer_declined"]);
        assert.equal((await bells("B", "ask_switched_away"))
            .filter((n) => n.data.requestId === b.id).length, 1);
        const stored = await askDoc(sent.askId);
        assert.equal(stored.chosenRequestId, a.id);
        assert.equal(stored.switches.length, 1);
        assert.equal(stored.switches[0].fromRequestId, b.id);
        assert.equal(stored.switches[0].toRequestId, a.id);
        const prices = (await db.collection("packageAskPrices")
            .where("askId", "==", sent.askId).get()).docs
            .map((d) => d.data());
        assert.equal(prices.length, 2);
        assert.equal(prices.find((p) => p.businessId === ID.B).void, true);
        assert.equal(prices.find((p) => p.businessId === ID.A).void, false);
        assert.equal((await statsOf("B")).months[monthKey()].won >= 0, true);
        assert.equal((await view(sent.token)).chosen.requestId, a.id);
      });

  it("refuses a change once the package is received, paid by card, or " +
      "the hold is over", async () => {
    const received = await ask(["A", "B"]);
    const a1 = await childOf(received.askId, "A");
    const b1 = await childOf(received.askId, "B");
    await act(received.token, {action: "choose", requestId: b1.id,
      version: 1, when: when()});
    await db.collection("packageRequests").doc(b1.id)
        .update({status: "received", lineId: "line-1"});
    assert.equal(await reasonOf(act(received.token, {action: "choose",
      requestId: a1.id, version: 1, when: when()})), "ask_switch_closed");

    const paid = await ask(["A", "B"]);
    const a2 = await childOf(paid.askId, "A");
    const b2 = await childOf(paid.askId, "B");
    await act(paid.token, {action: "choose", requestId: b2.id, version: 1,
      when: when()});
    await db.collection("packageRequests").doc(b2.id)
        .update({payment: {timing: "card", paidCents: 7000}});
    assert.equal(await reasonOf(act(paid.token, {action: "choose",
      requestId: a2.id, version: 1, when: when()})), "ask_paid");

    const held = await ask(["A", "B"]);
    const a3 = await childOf(held.askId, "A");
    const b3 = await childOf(held.askId, "B");
    await act(held.token, {action: "choose", requestId: b3.id, version: 1,
      when: when()});
    await age(held.askId, 49 * HOUR);
    assert.equal(await reasonOf(act(held.token, {action: "choose",
      requestId: a3.id, version: 1, when: when()})), "ask_switch_closed");
    assert.equal((await childOf(held.askId, "B")).status, "confirmed");
  });

  it("takes a pickup's day, window and note, and the real address",
      async () => {
        const sent = await call("submitPackageRequest", asksFor(["A", "C"],
            {handoff: "collect", pickup: {address:
              "123 Main Street, Bronx, NY 10456"}}), "anon-pick");
        const a = await childOf(sent.askId, "A");
        assert.deepEqual(await reasonsOf(act(sent.token, {action: "choose",
          requestId: a.id, version: 1, when: {pickup: {date: "nope",
            window: "never"}}})), ["pickup_date_invalid",
          "pickup_window_invalid"]);
        await act(sent.token, {action: "choose", requestId: a.id, version: 1,
          when: {pickup: {date: todayPlus(2), window: "14:00-16:00",
            note: "Ring twice"}}});
        const chosen = await childOf(sent.askId, "A");
        assert.equal(chosen.pickup.address,
            "123 Main Street, Bronx, NY 10456");
        assert.equal(chosen.pickup.date, todayPlus(2));
        assert.equal(chosen.pickup.window, "14:00-16:00");
        assert.equal(chosen.pickup.note, "Ring twice");
        assert.equal(chosen.pickup.feeCents, 1500);
        assert.equal(chosen.pickup.hidden, undefined);
        assert.equal(chosen.status, "confirmed");
        // The chosen business can now work with it.
        const found = await call("receivePackageRequest",
            {action: "lookup_code", businessId: ID.A, code: chosen.code},
            OWNER.A, {});
        assert.equal(found.request.sender.name, "Fatou Diallo");
      });

  it("asks again after the ask ended or was cancelled, without retyping",
      async () => {
        const sent = await ask(["A", "B", "C"]);
        assert.equal(await reasonOf(act(sent.token, {action: "ask_again"})),
            "ask_open");
        await age(sent.askId, 49 * HOUR);
        const second = await act(sent.token, {action: "ask_again"});
        assert.equal(second.ask, true);
        assert.equal(second.count, 3);
        assert.equal(second.pricedCount, 2);
        assert.notEqual(second.askId, sent.askId);
        assert.notEqual(second.token, sent.token);
        const next = await askDoc(second.askId);
        assert.equal(next.previousAskId, sent.askId);
        assert.equal(next.sender.name, "Fatou Diallo");
        assert.equal((await askDoc(sent.askId)).nextAskId, second.askId);
        const page = await view(sent.token);
        assert.equal(page.canAskAgain, false);
        assert.equal(page.nextAskToken, second.token);
        // A second tap returns the same new ask.
        const repeat = await act(sent.token, {action: "ask_again"});
        assert.equal(repeat.askId, second.askId);
        assert.equal(repeat.replayed, true);
        assert.equal((await children(second.askId)).length, 3);
      });

  // docs/HIDE_BARREL_PRICES.md: the price is hidden only before Send.
  it("answers a barrel with its price at once while the switch hides it",
      async () => {
        const barrel = [{kind: "barrel"}];
        const SWITCH = db.doc("platformConfig/packagePricing");
        await SWITCH.set({barrelPricesHidden: true});
        try {
          const sent = await ask(["A", "B"], {
            piecesByBusiness: {[ID.A]: barrel, [ID.B]: barrel}});
          assert.equal(sent.pricedCount, 2);
        } finally {
          await SWITCH.delete();
        }
      });

  // docs/HIDE_BUSINESS_NAMES.md: the form knows no company; the server asks
  // everyone who can take it and says only who sent a price.
  it("asks every company without naming one, until it has a price",
      async () => {
        const SWITCH = db.doc("platformConfig/packagePricing");
        await SWITCH.set({businessNamesHidden: true});
        try {
          const list = (data) => call("listPackageRequestOptions", data,
              "anon-names");
          const old = await list({});
          assert.equal("namesHidden" in old, false, "installed apps");
          assert.ok(old.options.some((o) => o.businessId === ID.A));
          const merged = await list({hidesBusinessNames: true});
          assert.equal(merged.namesHidden, true);
          assert.ok(merged.options.every((o) => o.businessId === "" &&
            o.businessName === ""));
          // Signed in to an account: the companies, to choose from.
          const mine = await call("listPackageRequestOptions",
              {hidesBusinessNames: true}, "customer-names", {});
          assert.equal("namesHidden" in mine, false);
          assert.ok(mine.options.some((o) => o.businessId === ID.A &&
            o.businessName !== ""));
          const item = merged.options.flatMap((o) =>
            o.routes.sea?.items || []).find((i) => i.label === "Phone");
          const data = asksFor(["A"], {askAll: true, photoBusinessId: "all",
            pieces: [{priceItemId: item.id, label: "Phone", quantity: 2}]});
          delete data.businessIds;
          delete data.piecesByBusiness;
          const sent = await call("submitPackageRequest", data, "anon-all");
          assert.equal(sent.namesHidden, true);
          assert.equal("count" in sent, false);
          assert.deepEqual(sent.skipped, []);
          const kids = await children(sent.askId);
          const named = kids.filter((k) => k.estimate).map((k) =>
            k.businessId).sort();
          assert.ok(kids.length > named.length, "one company has no price");
          assert.ok(named.includes(ID.A) && named.includes(ID.B));
          const stored = await askDoc(sent.askId);
          assert.deepEqual([stored.businessIds, stored.children,
            stored.count], [[], {}, 0]);
          // Laawol hears of silence after an hour, never in the night.
          const alertHour = Number(new Intl.DateTimeFormat("en-US", {
            hour: "numeric", hourCycle: "h23", timeZone: "America/New_York",
          }).format(stored.adminAlertDueAtMs));
          assert.ok(alertHour >= 8 && alertHour < 21, `hour ${alertHour}`);
          assert.ok(stored.adminAlertDueAtMs >= stored.createdAtMs + HOUR);
          const page = await view(sent.token);
          assert.deepEqual(page.offers.map((o) => o.businessId).sort(),
              named);
          assert.equal("count" in page, false);
          // Nobody ships there: the waitlist, not an error about companies.
          assert.equal(await reasonOf(call("submitPackageRequest", {...data,
            destinationCountryId: "ml", idempotencyKey: `none-${Date.now()}`,
          }, "anon-all")), "ask_nobody");
        } finally {
          await SWITCH.delete();
        }
      });

  // Owner, 2026-12-21: "I want this request to go to Keren as well".
  it("a super admin sends an open request to one more company", async () => {
    await db.collection("users").doc("boss").set({role: "admin",
      adminRole: "superAdmin", email: "boss@example.test"});
    await Promise.all(["boss", OWNER.B].map((uid) =>
      admin.auth().createUser({uid, email: `${uid}@example.test`,
        emailVerified: true})));
    const add = (data, uid = "boss") => call("requestMessages",
        {action: "adminAddCompany", ...data}, uid, {});
    const sent = await ask(["A", "C"]);
    const requestId = (await childOf(sent.askId, "C")).id;
    // What the customer said since is on the others' lines.
    for (const kid of await children(sent.askId)) {
      await db.collection("packageRequests").doc(kid.id).update({
        pieces: kid.pieces.map((p) => ({...p, said: "Two iPhones"}))});
    }
    assert.equal(await reasonOf(add({requestId}, OWNER.B)),
        "permission-denied");
    const {companies} = await add({requestId});
    const ids = companies.map((row) => row.businessId);
    assert.ok(ids.includes(ID.B) && ids.includes(ID.E));
    assert.ok(!ids.includes(ID.A) && !ids.includes(ID.C), "already asked");
    assert.ok(!ids.includes(ID.D), "takes no requests");
    assert.equal(await reasonOf(add({requestId, businessId: ID.D})),
        "company_cannot");

    const {added} = await add({requestId, businessId: ID.B});
    assert.equal(added.businessId, ID.B);
    const kids = await children(sent.askId);
    assert.equal(kids.length, 3);
    assert.ok(kids.every((kid) => kid.ask.count === 3));
    const mine = kids.find((kid) => kid.businessId === ID.B);
    const page = await askDoc(sent.askId);
    assert.equal(mine.code, added.code);
    assert.equal(mine.estimate.totalCents, 2 * SHOPS.B.phone,
        "its own list price, not the first company's");
    assert.deepEqual([mine.ask.answerByMs, mine.ask.endsAtMs],
        [page.answerByMs, page.endsAtMs], "the same time to answer");
    assert.deepEqual(mine.sender, {name: "", phoneE164: ""});
    assert.ok(page.businessIds.includes(ID.B));
    assert.equal(page.children[ID.B].requestId, mine.id);
    assert.ok((await view(sent.token)).offers.some((o) =>
      o.businessId === ID.B));
    assert.ok((await bells("B", "ask_list_price")).some((bell) =>
      bell.data.requestId === mine.id));
    assert.equal(await reasonOf(add({requestId, businessId: ID.B})),
        "ask_already_sent");

    // One without a price list is asked for its price.
    await add({requestId, businessId: ID.E});
    const waiting = await childOf(sent.askId, "E");
    assert.deepEqual([waiting.status, waiting.pieces[0].said],
        ["new", "Two iPhones"]);

    await act(sent.token, {action: "cancel"});
    assert.equal(await reasonOf(add({requestId, businessId: ID.F})),
        "ask_closed");
  });

  // Owner, 2026-12-17: a request for a car that did not exist rang three
  // businesses. A website car needs its photo; a car sent before the rule
  // can still be asked again from its page, which has nowhere to add one.
  it("refuses a website car without a photo, and still asks an older car " +
      "again", async () => {
    const gn = (shop) => db.collection("businesses").doc(ID[shop])
        .collection("destinationCountries").doc("gn");
    await Promise.all(["A", "B"].map((shop) =>
      gn(shop).update({carTransportAvailable: true})));
    try {
      const car = {kind: "car",
        car: {year: 2019, make: "Toyota", model: "Camry", runs: true}};
      const cars = (extra = {}) => asksFor(["A", "B"], {
        piecesByBusiness: {[ID.A]: [car], [ID.B]: [car]}, ...extra});
      assert.deepEqual(await reasonsOf(call("submitPackageRequest", cars(),
          "anon-car-1")), ["car_photo_required"]);
      // The app's form cannot attach a car photo yet: not asked there.
      const sent = await call("submitPackageRequest",
          cars({channel: "app"}), "anon-car-2");
      assert.equal(sent.count, 2);
      // As if the website had sent it before the rule.
      await db.collection("packageAsks").doc(sent.askId)
          .update({channel: "web"});
      await age(sent.askId, 49 * HOUR);
      const second = await act(sent.token, {action: "ask_again"});
      assert.equal(second.ask, true);
      assert.equal(second.count, 2);
      assert.equal((await askDoc(second.askId)).channel, "web");
    } finally {
      await Promise.all(["A", "B"].map((shop) => gn(shop).update(
          {carTransportAvailable: admin.firestore.FieldValue.delete()})));
    }
  });

  it("cancels an ask nobody was chosen in", async () => {
    const sent = await ask(["A", "B", "C"]);
    const done = await act(sent.token, {action: "cancel"});
    assert.deepEqual(done, {success: true, status: "cancelled"});
    for (const kid of await children(sent.askId)) {
      assert.equal(kid.status, "cancelled");
      assert.equal(kid.ask.state, "cancelled");
    }
    assert.equal((await askDoc(sent.askId)).status, "cancelled");
    const page = await view(sent.token);
    assert.equal(page.status, "cancelled");
    assert.equal(page.canAskAgain, true);
    const second = await act(sent.token, {action: "ask_again"});
    assert.equal(second.count, 3);
    assert.equal(await reasonOf(act(sent.token, {action: "cancel"})),
        "ask_closed");
    assert.equal(await reasonOf(act(sent.token, {action: "sing"})),
        "action_invalid");
  });
});

describe("WhatsApp messages to the customer", () => {
  const template = (call0) => call0.template.name;
  const texts = (call0) => call0.template.components[0].parameters
      .map((p) => p.text);

  it("sends each message of the timeline with the ask's link", async () => {
    connectWhatsApp();
    try {
      const sent = await ask(["A", "B", "C"]);
      const token = sent.token;
      const first = `ask_${sent.askId}_ask_first`;
      assert.equal((await db.collection("containerUpdates").doc(first)
          .get()).data().status, "queued");
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.F"}]}});
      await deliver(first);
      assert.equal(whatsappCalls.length, 1);
      assert.equal(template(whatsappCalls[0]), "package_ask_prices_v2_2lang");
      assert.equal(texts(whatsappCalls[0]).length, 9);
      assert.equal(texts(whatsappCalls[0])[0], "Fatou Diallo");
      assert.equal(texts(whatsappCalls[0])[1], "2 prices are ready");
      assert.equal(texts(whatsappCalls[0])[2], "Guinea");
      assert.equal(texts(whatsappCalls[0])[3], "$70.00");
      assert.equal(texts(whatsappCalls[0])[6], "Guinée");
      assert.deepEqual(whatsappCalls[0].template.components[1], {
        type: "button", sub_type: "url", index: "0",
        parameters: [{type: "text", text: token}]});
      assert.equal((await db.collection("containerUpdates").doc(first)
          .get()).data().status, "sent");
      assert.equal((await askDoc(sent.askId)).whatsapp.status, "sent");
      // Twice is once.
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.X"}]}});
      await deliver(first);
      assert.equal(whatsappCalls.length, 0);

      // A business asks a question.
      const c = await childOf(sent.askId, "C");
      const asked = await staff("C", "sendPackageEstimate", {requestId: c.id,
        action: "question", text: "How heavy is it?"});
      const questionRow = `ask_${sent.askId}_ask_question_${asked.questionId}`;
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.Q"}]}});
      await deliver(questionRow);
      assert.equal(template(whatsappCalls[0]), "package_ask_question_2lang");
      assert.deepEqual(texts(whatsappCalls[0]), ["Fatou Diallo",
        "Charlie Freight", "How heavy is it?", "Charlie Freight",
        "How heavy is it?"]);

      // Time passes: the summary and the reminder.
      await age(sent.askId, 25 * HOUR);
      await sweep();
      await age(sent.askId, 18 * HOUR);
      await sweep();
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.S"}]}});
      await deliver(`ask_${sent.askId}_ask_summary`);
      assert.equal(template(whatsappCalls[0]), "package_ask_prices_v2_2lang");
      assert.equal(texts(whatsappCalls[0])[1],
          "1 of 3 businesses answered: 2 prices".replace("1 of 3", "2 of 3"));
      await deliver(`ask_${sent.askId}_ask_ending`);
      assert.equal(template(whatsappCalls[1]), "package_ask_ending_v2_2lang");
      assert.equal(texts(whatsappCalls[1]).length, 7);
      assert.match(texts(whatsappCalls[1])[3], /\d{1,2}:\d{2} (AM|PM)/);
      assert.match(texts(whatsappCalls[1])[6], /\d{2}:\d{2}/);
    } finally {
      disconnectWhatsApp();
    }
  });

  it("tells the customer when nobody sent a price", async () => {
    connectWhatsApp();
    try {
      const sent = await ask(["C", "E"]);
      await age(sent.askId, 25 * HOUR);
      await sweep();
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.N"}]}});
      await deliver(`ask_${sent.askId}_ask_no_prices`);
      assert.equal(template(whatsappCalls[0]), "package_ask_no_price_v2_2lang");
      assert.deepEqual(texts(whatsappCalls[0]), ["Fatou Diallo",
        "2 businesses", "Guinea", "2 entreprises", "Guinée"]);
    } finally {
      disconnectWhatsApp();
    }
  });

  it("skips a message that no longer applies", async () => {
    connectWhatsApp();
    try {
      const sent = await ask(["A", "B", "C"]);
      const b = await childOf(sent.askId, "B");
      const c = await childOf(sent.askId, "C");
      const asked = await staff("C", "sendPackageEstimate", {requestId: c.id,
        action: "question", text: "How heavy?"});
      await act(sent.token, {action: "answer", requestId: c.id,
        questionId: asked.questionId, text: "20 kg"});
      await act(sent.token, {action: "choose", requestId: b.id, version: 1,
        when: {locationId: "default", plannedDate: todayPlus(3)}});
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.NO"}]}});
      for (const row of [`ask_${sent.askId}_ask_first`,
        `ask_${sent.askId}_ask_question_${asked.questionId}`]) {
        await deliver(row);
        const stored = (await db.collection("containerUpdates").doc(row)
            .get()).data();
        assert.equal(stored.status, "skipped");
      }
      assert.equal(whatsappCalls.length, 0);
    } finally {
      disconnectWhatsApp();
    }
  });

  it("waits for its template, then goes once Meta approves it", async () => {
    connectWhatsApp();
    try {
      const sent = await ask(["A", "B"]);
      const row = `ask_${sent.askId}_ask_first`;
      fakeWhatsApp({status: 404, body: {error: {code: 132001,
        message: "Template name does not exist in the translation"}}});
      await deliver(row);
      const waiting = (await db.collection("containerUpdates").doc(row)
          .get()).data();
      assert.equal(waiting.status, "waiting_for_template");
      assert.equal(waiting.attempts, 0);
      await db.collection("containerUpdates").doc(row)
          .update({status: "queued"});
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.LATE"}]}});
      await deliver(row);
      assert.equal((await db.collection("containerUpdates").doc(row)
          .get()).data().status, "sent");
    } finally {
      disconnectWhatsApp();
    }
  });

  it("waits for WhatsApp to be connected, like every message",
      async () => {
        const sent = await ask(["A", "B"]);
        const row = (await db.collection("containerUpdates")
            .doc(`ask_${sent.askId}_ask_first`).get()).data();
        assert.equal(row.status, "waiting_for_whatsapp");
        assert.equal(row.askId, sent.askId);
      });
});

describe("the WhatsApp form's finish", () => {
  const WHATSAPP_APP_SECRET = process.env.WHATSAPP_APP_SECRET;
  const fakeReq = (rawBody, headers) => ({method: "POST", rawBody, query: {},
    headers, url: "/", body: {}, on: () => {}, once: () => {},
    get: (name) => headers[String(name).toLowerCase()] || "",
    header: (name) => headers[String(name).toLowerCase()] || ""});
  const fakeRes = () => {
    const res = {statusCode: 0, body: "", headers: {}, headersSent: false,
      on: () => res, once: () => res, emit: () => true,
      setHeader: () => {}, getHeader: () => undefined,
      end: () => res};
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.send = (value) => {
      res.body = value;
      return res;
    };
    return res;
  };

  it("answers the chat with the ask's link, how many were asked and the " +
      "lowest price", async () => {
    connectWhatsApp();
    try {
      const phone = "+16465557788";
      const token = "ask-flow-session-token";
      await db.collection("whatsappFlowSessions").doc(token).set({phone,
        lang: "en", askToken: "T".repeat(43), askCount: 3,
        askPricedCount: 2, askLowestCents: 7000,
        expiresAtMs: Date.now() + HOUR});
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.DONE"}]}});
      const body = {object: "whatsapp_business_account", entry: [{
        id: "992521863149970", changes: [{field: "messages", value: {
          metadata: {phone_number_id: "109876543210"},
          contacts: [{wa_id: phone.slice(1), profile: {name: "Fatou"}}],
          messages: [{id: `wamid.in.${Date.now()}`, from: phone.slice(1),
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: "interactive", interactive: {type: "nfm_reply",
              nfm_reply: {name: "flow", body: "Sent",
                response_json: JSON.stringify({flow_token: token,
                  ask_token: "T".repeat(43)})}}}]}}]}]};
      const raw = Buffer.from(JSON.stringify(body));
      const sig = "sha256=" + crypto.createHmac("sha256",
          WHATSAPP_APP_SECRET).update(raw).digest("hex");
      const res = fakeRes();
      await functions.whatsappWebhook(fakeReq(raw,
          {"x-hub-signature-256": sig}), res);
      assert.equal(res.statusCode, 200);
      assert.equal(whatsappCalls.length, 1);
      assert.equal(whatsappCalls[0].type, "text");
      const text = whatsappCalls[0].text.body;
      assert.match(text, /Your request was sent/);
      assert.match(text, /2 prices already in, lowest \$70/);
      assert.ok(text.includes(`https://customer.laawoldigital.com/a/${
        "T".repeat(43)}`));
    } finally {
      disconnectWhatsApp();
    }
  });
});

// "Ask for a better price" (docs/ASK_DISCOUNT.md): the customer types the
// price they want once; the business says yes, a counter, or best price.
describe("asking for a better price", () => {
  const when = () => ({locationId: "default", plannedDate: todayPlus(3),
    plannedWindow: {from: "10:00", to: "12:00"}});
  const askFor = (token, requestId, cents) => call("askBetterPrice",
      {askToken: token, requestId, cents}, "anon-bargain");
  const answer = (shop, requestId, data) => staff(shop,
      "answerBetterPrice", {requestId, ...data});
  const offerOf = async (token, requestId) => (await view(token)).offers
      .find((o) => o.requestId === requestId);

  it("asks, the business says yes, the total is lowered and the " +
      "customer can choose it", async () => {
    const sent = await ask(["A", "B"]);
    const a = await childOf(sent.askId, "A");
    const total = a.estimate.totalCents;
    const floor = Math.ceil(total * 0.9);
    // Not lower, below the floor, not a number: refused.
    assert.equal(await reasonOf(askFor(sent.token, a.id, total)),
        "bargain_not_lower");
    assert.equal(await reasonOf(askFor(sent.token, a.id, floor - 1)),
        "bargain_too_low");
    assert.equal(await reasonOf(askFor(sent.token, a.id, 0)),
        "bargain_too_low");
    // The wrong ask link is not the customer of this request.
    assert.equal(await reasonOf(call("askBetterPrice", {askToken:
      "z".repeat(43), requestId: a.id, cents: floor}, "anon-bargain")),
    "ask_not_found");
    const open = await offerOf(sent.token, a.id);
    assert.equal(open.bargainOpen, true);
    assert.equal("bargainFloorCents" in open, false);
    assert.equal("bargainMaxPercent" in open, false);
    assert.equal(open.bargainClosedReason, "");
    const asked = await askFor(sent.token, a.id, floor + 100);
    assert.equal(asked.ok, true);
    assert.equal(asked.bargain.state, "waiting");
    assert.equal(asked.bargain.askedCents, floor + 100);
    assert.equal(asked.bargain.fromCents, total);
    assert.equal(await reasonOf(askFor(sent.token, a.id, floor + 200)),
        "bargain_used");
    // The customer's page: waiting, no second ask, the old price stays
    // choosable, the other business is not told.
    const waiting = await offerOf(sent.token, a.id);
    assert.equal(waiting.bargain.state, "waiting");
    assert.equal(waiting.bargain.answeredByUid, undefined);
    assert.equal(waiting.bargainOpen, false);
    assert.equal(waiting.bargainClosedReason, "used");
    assert.equal(waiting.choosable, true);
    const b = await childOf(sent.askId, "B");
    assert.equal(b.bargain, undefined);
    assert.equal((await offerOf(sent.token, b.id)).bargainOpen, true);
    // The business answers: a counter must sit strictly between.
    assert.equal(await reasonOf(answer("A", a.id, {answer: "counter",
      cents: floor + 100})), "bargain_counter_invalid");
    assert.equal(await reasonOf(answer("A", a.id, {answer: "counter",
      cents: total})), "bargain_counter_invalid");
    const yes = await answer("A", a.id, {answer: "yes"});
    assert.equal(yes.ok, true);
    assert.equal(yes.totalCents, floor + 100);
    assert.equal(yes.bargain.state, "yes");
    assert.equal(await reasonOf(answer("A", a.id, {answer: "best"})),
        "bargain_answered");
    const stored = await childOf(sent.askId, "A");
    assert.equal(stored.estimate.totalCents, floor + 100);
    assert.equal(stored.estimate.version, 2);
    assert.equal(stored.estimate.oneTotal, true);
    assert.equal(stored.estimateHistory.at(-1).totalCents, floor + 100);
    assert.equal(stored.bargain.answeredCents, floor + 100);
    assert.ok(stored.history.some((h) => h.action === "bargain_asked"));
    assert.ok(stored.history.some((h) => h.action === "bargain_answered"));
    // The customer is told the offer changed.
    assert.ok((await rowsOf(sent.askId)).some((r) =>
      r.update === "ask_changed"));
    const shown = await offerOf(sent.token, a.id);
    assert.equal(shown.totalCents, floor + 100);
    assert.equal(shown.version, 2);
    assert.equal(shown.bargain.state, "yes");
    assert.equal(shown.bargain.answeredCents, floor + 100);
    assert.equal(shown.clarity.savedCents, total - (floor + 100));
    // The old version is refused; the new one can be chosen.
    assert.equal(await reasonOf(act(sent.token, {action: "choose",
      requestId: a.id, version: 1, when: when()})), "estimate_changed");
    const chosen = await act(sent.token, {action: "choose",
      requestId: a.id, version: 2, when: when()});
    assert.equal(chosen.success, true);
    assert.equal((await childOf(sent.askId, "A"))
        .confirmedTotalCents, floor + 100);
    // Agreed: the other business can no longer be asked.
    assert.equal(await reasonOf(askFor(sent.token, b.id, floor)),
        "bargain_agreed");
  });

  it("accepts the ask page token with the ask id, as the app sends it",
      async () => {
        const sent = await ask(["A", "B"]);
        const a = await childOf(sent.askId, "A");
        const floor = Math.ceil(a.estimate.totalCents * 0.9);
        try {
          await call("askBetterPrice", {requestId: a.id, token: sent.token,
            askId: sent.askId, cents: floor - 1}, "anon-bargain");
          assert.fail("should refuse");
        } catch (error) {
          assert.equal(error.details.reason, "bargain_too_low");
          assert.equal(error.details.triesLeft, 2);
          assert.equal("floorCents" in error.details, false);
        }
        assert.equal(await reasonOf(call("askBetterPrice", {requestId: a.id,
          token: sent.token, askId: "other-ask", cents: floor},
        "anon-bargain")), "ask_not_found");
        const ok = await call("askBetterPrice", {requestId: a.id,
          token: sent.token, askId: sent.askId, cents: floor},
        "anon-bargain");
        assert.equal(ok.bargain.state, "waiting");
      });

  it("counters, keeps the best price, hides in the last 2 hours and " +
      "obeys the business's setting", async () => {
    const sent = await ask(["A", "B"]);
    const a = await childOf(sent.askId, "A");
    const b = await childOf(sent.askId, "B");
    const total = a.estimate.totalCents;
    const floor = Math.ceil(total * 0.9);
    await askFor(sent.token, a.id, floor);
    const counter = await answer("A", a.id, {answer: "counter",
      cents: floor + 300});
    assert.equal(counter.totalCents, floor + 300);
    assert.equal((await childOf(sent.askId, "A")).estimate.totalCents,
        floor + 300);
    // "This is my best price": nothing changes but the answer.
    const bTotal = b.estimate.totalCents;
    await askFor(sent.token, b.id, Math.ceil(bTotal * 0.9));
    const best = await answer("B", b.id, {answer: "best"});
    assert.equal(best.totalCents, bTotal);
    assert.equal(best.bargain.state, "best");
    const after = await childOf(sent.askId, "B");
    assert.equal(after.estimate.version, 1);
    assert.equal(after.bargain.answeredCents, undefined);
    // Too late: the last 2 hours of the comparison.
    const sent2 = await ask(["A", "B"]);
    const a2 = await childOf(sent2.askId, "A");
    await db.collection("packageRequests").doc(a2.id).update(
        {"ask.endsAtMs": Date.now() + HOUR});
    assert.equal(await reasonOf(askFor(sent2.token, a2.id,
        Math.ceil(a2.estimate.totalCents * 0.95))), "bargain_late");
    assert.equal((await offerOf(sent2.token, a2.id)).bargainClosedReason,
        "late");
    // The business's setting: invalid refused; off hides; 20% moves floor.
    const settings = (bargain) => call("setPackageRequestSettings",
        {businessId: ID.B, acceptRequests: true, openingHours:
          {default: WEEK}, pickup: {enabled: true, areas: "Bronx, Queens"},
        cardBarrelBooking: false, ...(bargain ? {bargain} : {})},
        OWNER.B, {});
    assert.equal(await reasonOf(settings({on: true, maxPercent: 3})),
        "bargain_setting_invalid");
    await settings({on: false, maxPercent: 10});
    const sent3 = await ask(["A", "B"]);
    const b3 = await childOf(sent3.askId, "B");
    assert.equal(await reasonOf(askFor(sent3.token, b3.id,
        Math.ceil(b3.estimate.totalCents * 0.95))), "bargain_off");
    assert.equal((await offerOf(sent3.token, b3.id)).bargainClosedReason,
        "off");
    // An older page saves without `bargain`: the setting is kept.
    await settings(null);
    assert.equal((await db.collection("businesses").doc(ID.B).get())
        .data().packageRequestSettings.bargain.on, false);
    await settings({on: true, maxPercent: 20});
    const sent4 = await ask(["A", "B"]);
    const b4 = await childOf(sent4.askId, "B");
    const seen = await offerOf(sent4.token, b4.id);
    // The customer never sees the business's limit.
    assert.equal(seen.bargainMaxPercent, undefined);
    assert.equal(seen.bargainFloorCents, undefined);
    assert.equal(seen.bargainOpen, true);
    // 15% off fits a 20% setting (it would be too low under 10%).
    await askFor(sent4.token, b4.id, Math.ceil(b4.estimate.totalCents * 0.85));
    assert.equal((await offerOf(sent4.token, b4.id)).bargain.state,
        "waiting");
    await settings({on: true, maxPercent: 10});
  });

  it("a new price while the customer waits is the answer", async () => {
    const sent = await ask(["A", "B"]);
    const a = await childOf(sent.askId, "A");
    const total = a.estimate.totalCents;
    const target = Math.ceil(total * 0.9);
    await askFor(sent.token, a.id, target);
    await staff("A", "sendPackageEstimate", {requestId: a.id,
      baseVersion: 1, pieces: [{id: "p1", cents: target - 100}]});
    const stored = await childOf(sent.askId, "A");
    assert.equal(stored.bargain.state, "yes");
    assert.equal(stored.bargain.answeredCents, target - 100);
  });
});
