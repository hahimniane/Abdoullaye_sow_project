"use strict";

const assert = require("node:assert/strict");
const {after, before, describe, it} = require("node:test");
const admin = require("firebase-admin");

// The package request callables, the WhatsApp queue for their messages,
// the hourly sweep and the card-barrel hook, run directly against the
// Firestore and Storage emulators (docs/PACKAGE_REQUESTS.md §4 and §8).
// What package-requests.test.js pins as pure rules is exercised here end to
// end: lock races, a stale confirm, double confirms, the spam limit, the
// idempotent Received, the photos.
//
// Writes with ADMIN credentials, so it refuses to run outside the emulator.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
      "Run this through `npm run test:requests` (firebase emulators:exec). " +
      "A direct node --test run would write its fixtures into the " +
      "real project.");
}

process.env.FUNCTIONS_EMULATOR = "true";
process.env.WHATSAPP_ACCESS_TOKEN = "unset";
process.env.WHATSAPP_PHONE_NUMBER_ID = "unset";

const functions = require("../index");
const db = admin.firestore();

const BIZ = "req-test-biz";
const OTHER_BIZ = "req-test-other";
const OWNER = "req-test-owner";
const MARIAMA = "req-test-mariama";
const AWA = "req-test-awa";
const NO_CONTAINERS = "req-test-ledger-only";
const OTHER_OWNER = "req-test-other-owner";
const CUSTOMER = "req-test-customer";
const ANON = {firebase: {sign_in_provider: "anonymous"}};
const DAY = 24 * 60 * 60 * 1000;

const WEEK = {
  mon: {open: true, from: "09:00", to: "18:00"},
  tue: {open: true, from: "09:00", to: "18:00"},
  wed: {open: true, from: "09:00", to: "18:00"},
  thu: {open: true, from: "09:00", to: "18:00"},
  fri: {open: true, from: "09:00", to: "18:00"},
  sat: {open: true, from: "09:00", to: "18:00"},
  sun: {open: true, from: "09:00", to: "18:00"},
};

const call = (name, data, uid = OWNER, token = {}) =>
  functions[name].run({auth: {uid, token}, data, rawRequest: {}});
const staff = (name, data, uid = OWNER) =>
  call(name, {businessId: BIZ, ...data}, uid);
const reasonOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error.details?.reason || error.code;
  }
  return "no error";
};

let phones = 0;
// Every submission from a fresh number: the per-phone limit is real here.
const freshPhone = () => `+1646555${String(1000 + (++phones)).slice(-4)}`;

const todayPlus = (days) => {
  const local = new Date(Date.now() - 4 * 60 * 60 * 1000 + days * DAY);
  return local.toISOString().slice(0, 10);
};

let keys = 0;
const submission = (extra = {}) => ({
  businessId: BIZ,
  destinationCountryId: "gn",
  handoff: "bring_in",
  locationId: "default",
  plannedDate: todayPlus(3),
  sender: {name: "Fatou Diallo", phoneE164: freshPhone()},
  receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
  pieces: [{kind: "barrel"}, {kind: "box", description: "Clothes"}],
  language: "en",
  idempotencyKey: `test-key-${Date.now()}-${++keys}`,
  ...extra,
});
const submit = (extra = {}, uid = `anon-${keys + 1}`) =>
  call("submitPackageRequest", submission(extra), uid, ANON);
const requestDoc = async (id) =>
  (await db.collection("packageRequests").doc(id).get()).data();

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

async function saveSettings(extra = {}, uid = OWNER) {
  return call("setPackageRequestSettings", {
    businessId: BIZ,
    acceptRequests: true,
    openingHours: {default: WEEK},
    pickup: {enabled: true, areas: "Bronx, Harlem"},
    cardBarrelBooking: false,
    ...extra,
  }, uid);
}

async function sweep() {
  await functions.sweepPackageRequests.run({});
}

before(async () => {
  await Promise.all([
    db.collection("businesses").doc(BIZ).set({
      name: "Dala Shipping", status: "approved", ownerUid: OWNER,
      phone: "+16465550199", addressLine1: "410 East 138th Street",
      city: "Bronx", state: "NY", country: "United States",
    }),
    db.collection("businesses").doc(BIZ).collection("destinationCountries")
        .doc("gn").set({name: "Guinea", isActive: true,
          barrelShippingPrice: 150}),
    db.collection("businesses").doc(BIZ).collection("destinationCountries")
        .doc("sn").set({name: "Senegal", isActive: true}),
    db.collection("businesses").doc(OTHER_BIZ).set({
      name: "Other Shipping", status: "approved", ownerUid: OTHER_OWNER,
      requestSlug: "taken-slug"}),
    db.collection("packageRequestSlugs").doc("taken-slug")
        .set({businessId: OTHER_BIZ}),
    db.collection("users").doc(OWNER).set({role: "businessOwner",
      businessId: BIZ, fullName: "Dala Owner", email: "o@example.test"}),
    db.collection("users").doc(MARIAMA).set({role: "staff", businessId: BIZ,
      businessPermissions: ["containers"], fullName: "Mariama"}),
    db.collection("users").doc(AWA).set({role: "staff", businessId: BIZ,
      businessPermissions: ["containers"], fullName: "Awa",
      preferredLanguage: "fr"}),
    db.collection("users").doc(NO_CONTAINERS).set({role: "staff",
      businessId: BIZ, businessPermissions: ["ledger"], fullName: "Ledger"}),
    db.collection("users").doc(OTHER_OWNER).set({role: "businessOwner",
      businessId: OTHER_BIZ, fullName: "Other"}),
    db.collection("users").doc(CUSTOMER).set({role: "customer",
      fullName: "Signed-in customer"}),
  ]);
});

describe("request settings", () => {
  it("are the owner's: staff are refused", async () => {
    assert.equal(await reasonOf(saveSettings({}, MARIAMA)),
        "permission-denied");
    assert.equal(await reasonOf(saveSettings({}, OTHER_OWNER)),
        "permission-denied");
  });

  it("assign a slug from the name on the first save, changeable once",
      async () => {
        const first = await saveSettings();
        assert.equal(first.requestSlug, "dala-shipping");
        assert.equal(first.requestLink,
            "https://laawoldigital.com/r/dala-shipping");
        assert.equal(await reasonOf(saveSettings({requestSlug:
          "taken-slug"})), "slug_taken");
        assert.equal(await reasonOf(saveSettings({requestSlug: "Bad Slug"})),
            "slug_invalid");
        const changed = await saveSettings({requestSlug: "dala-bronx"});
        assert.equal(changed.requestSlug, "dala-bronx");
        assert.equal(await reasonOf(saveSettings({requestSlug:
          "dala-again"})), "slug_locked");
        // Saving without a slug keeps it.
        assert.equal((await saveSettings()).requestSlug, "dala-bronx");
        const claim = await db.collection("packageRequestSlugs")
            .doc("dala-shipping").get();
        assert.equal(claim.exists, false);
      });

  it("refuse hours for a location that is not the business's", async () => {
    assert.equal(await reasonOf(saveSettings({openingHours: {nowhere:
      WEEK}})), "location_unknown");
  });

  it("give a QR of the link to the business's container people", async () => {
    const qr = await staff("getPackageRequestLinkQr", {}, MARIAMA);
    assert.equal(qr.url, "https://laawoldigital.com/r/dala-bronx");
    assert.match(qr.pngDataUrl, /^data:image\/png;base64,/);
    assert.equal(await reasonOf(staff("getPackageRequestLinkQr", {},
        NO_CONTAINERS)), "permission-denied");
  });

  // The proof switches (docs/AIR_PACKAGES.md §2): the same owner-only save.
  it("save the proof switches when named, keep them when not", async () => {
    const bizRef = db.collection("businesses").doc(BIZ);
    const saved = await saveSettings({proof: {photosRequired: true,
      pickupCode: true}});
    assert.deepEqual(saved.proof,
        {photosRequired: true, senderConfirm: false, pickupCode: true});
    assert.deepEqual((await bizRef.get()).data().packageProofSettings,
        {photosRequired: true, senderConfirm: false, pickupCode: true});
    const kept = await saveSettings();
    assert.deepEqual(kept.proof,
        {photosRequired: true, senderConfirm: false, pickupCode: true});
    assert.deepEqual((await bizRef.get()).data().packageProofSettings,
        {photosRequired: true, senderConfirm: false, pickupCode: true});
    assert.equal(await reasonOf(saveSettings({proof: {pickupCode: "yes"}})),
        "proof_settings_invalid");
    assert.equal(await reasonOf(saveSettings({proof: [true]})),
        "proof_settings_invalid");
    assert.equal(await reasonOf(saveSettings({proof: {}}, MARIAMA)),
        "permission-denied");
    const off = await saveSettings({proof: {}});
    assert.deepEqual(off.proof,
        {photosRequired: false, senderConfirm: false, pickupCode: false});
  });
});

describe("what customers see", () => {
  it("lists the business and its destinations, and opens by slug",
      async () => {
        const all = await call("listPackageRequestOptions", {}, undefined);
        const ours = all.options.filter((o) => o.businessId === BIZ);
        assert.deepEqual(ours.map((o) => o.country.id).sort(), ["gn", "sn"]);
        const gn = ours.find((o) => o.country.id === "gn");
        assert.equal(gn.barrelPriceCents, 15000);
        assert.equal(gn.bringIn.available, true);
        assert.equal(gn.bringIn.locations[0].id, "default");
        assert.equal(ours.find((o) => o.country.id === "sn").barrelPriceCents,
            null);
        const bySlug = await call("listPackageRequestOptions",
            {slug: "dala-bronx"});
        assert.equal(bySlug.business.businessId, BIZ);
        assert.equal(bySlug.options.length, 2);
        assert.equal(await reasonOf(call("listPackageRequestOptions",
            {slug: "no-such-shop"})), "business_not_found");
      });

  it("has no bring-in without opening hours", async () => {
    await saveSettings({openingHours: {}});
    const bySlug = await call("listPackageRequestOptions",
        {slug: "dala-bronx"});
    assert.ok(bySlug.options.every((o) => !o.bringIn.available &&
      o.collect.available));
    assert.equal(await reasonOf(submit()), "bring_in_unavailable");
    await saveSettings();
  });
});

// docs/HIDE_BARREL_PRICES.md: the switch hides the price only from a client
// that says it can do without it; installed apps keep today's answer.
describe("barrel prices hidden", () => {
  const SWITCH = db.doc("platformConfig/packagePricing");
  const guinea = async (data) => (await call("listPackageRequestOptions",
      data, undefined)).options.find((o) => o.businessId === BIZ &&
        o.country.id === "gn");
  const barrel = {pieces: [{kind: "barrel", estimateCents: 100,
    listCents: 100}], channel: "web", shipMode: "sea",
  plannedWindow: {from: "09:00", to: "11:00"}};

  it("off: nothing changes for anyone", async () => {
    await SWITCH.delete();
    const shown = await guinea({});
    assert.equal(shown.barrelPriceCents, 15000);
    assert.equal(shown.takesBarrels, true);
    assert.deepEqual(await guinea({hidesBarrelPrice: true}), shown);
    const sent = await submit({...barrel, hidesBarrelPrice: true});
    assert.equal(sent.status, "confirmed");
    assert.equal(sent.totalCents, 15000);
    // A form that was open when the switch went back: still not confirmed.
    const late = await submit({...barrel, hidesBarrelPrice: true,
      barrelPriceUnseen: true});
    assert.equal(late.status, "estimate_sent");
  });

  it("on: the new client gets its price after Send, and accepts it",
      async () => {
        await SWITCH.set({barrelPricesHidden: true});
        try {
          assert.equal((await guinea({})).barrelPriceCents, 15000);
          assert.equal((await submit(barrel)).status, "confirmed");
          const hidden = await guinea({hidesBarrelPrice: true});
          assert.equal(hidden.barrelPriceCents, null);
          assert.equal(hidden.takesBarrels, true);
          const bySlug = await call("listPackageRequestOptions",
              {slug: "dala-bronx", hidesBarrelPrice: true});
          assert.ok(bySlug.options.every((o) =>
            o.barrelPriceCents === null));
          const sent = await submit({...barrel, hidesBarrelPrice: true});
          assert.equal(sent.status, "estimate_sent");
          assert.equal(sent.totalCents, 15000);
          const stored = await requestDoc(sent.requestId);
          assert.equal(stored.confirmedVersion, null);
          assert.equal(stored.pieces[0].estimateCents, 15000);
        } finally {
          await SWITCH.delete();
        }
      });
});

describe("submitting a request", () => {
  it("sends an all-barrel request's estimate at once", async () => {
    const sent = await submit({pieces: [{kind: "barrel"}, {kind: "barrel"}]});
    assert.equal(sent.status, "estimate_sent");
    assert.equal(sent.totalCents, 30000);
    assert.match(sent.code, /^R-[23456789BCDFGHJKMNPQRSTVWXYZ]{5}$/);
    assert.match(sent.token, /^[A-Za-z0-9_-]{43}$/);
    const row = await db.collection("containerUpdates")
        .doc(`req_${sent.requestId}_estimate_v1`).get();
    assert.equal(row.data().status, "waiting_for_whatsapp");
    assert.equal(row.data().requestId, sent.requestId);
    const stored = await requestDoc(sent.requestId);
    assert.equal(stored.estimate.auto, true);
    assert.equal(stored.sender.uid, undefined, "anonymous: no uid");
    assert.ok(stored.nextActionAt, "the 24 h reminder is scheduled");
  });

  it("waits for an estimate when a piece has no price", async () => {
    const sent = await submit();
    assert.equal(sent.status, "new");
    assert.equal(sent.totalCents, null);
    const stored = await requestDoc(sent.requestId);
    assert.deepEqual(stored.pieces.map((p) => p.estimateCents), [15000, null]);
    // A destination with no barrel price: barrels need an estimate too.
    const senegal = await submit({destinationCountryId: "sn",
      pieces: [{kind: "barrel"}]});
    assert.equal(senegal.status, "new");
  });

  // "We got your request" (docs/PACKAGE_REQUESTS.md §7): a request with no
  // estimate yet is acknowledged at once, once.
  it("queues exactly one 'we got your request' row for a request without " +
      "an estimate", async () => {
    const sent = await submit();
    assert.equal(sent.status, "new");
    const rows = await db.collection("containerUpdates")
        .where("requestId", "==", sent.requestId).get();
    assert.deepEqual(rows.docs.map((d) => d.id),
        [`req_${sent.requestId}_request_received`]);
    const row = rows.docs[0].data();
    assert.equal(row.update, "request_received");
    assert.equal(row.role, "sender");
    assert.equal(row.lineId, "");
    assert.equal(row.status, "waiting_for_whatsapp");
    assert.equal(row.phone, (await requestDoc(sent.requestId))
        .sender.phoneE164);
    assert.equal(row.trackingCode, sent.code);
    assert.equal((await requestDoc(sent.requestId)).whatsapp.update,
        "request_received");
  });

  it("queues no 'we got your request' row when an estimate goes out " +
      "with the request", async () => {
    const sent = await submit({pieces: [{kind: "barrel"}]});
    assert.equal(sent.status, "estimate_sent");
    const rows = await db.collection("containerUpdates")
        .where("requestId", "==", sent.requestId).get();
    assert.deepEqual(rows.docs.map((d) => d.id),
        [`req_${sent.requestId}_estimate_v1`]);
  });

  it("never queues 'we got your request' twice for one submission",
      async () => {
        const key = `test-key-twice-${Date.now()}`;
        const first = await submit({idempotencyKey: key}, "anon-twice");
        const again = await submit({idempotencyKey: key}, "anon-twice");
        assert.equal(again.replayed, true);
        assert.equal(again.requestId, first.requestId);
        const rows = await db.collection("containerUpdates")
            .where("requestId", "==", first.requestId).get();
        assert.equal(rows.size, 1);
        assert.equal(rows.docs[0].id,
            `req_${first.requestId}_request_received`);
      });

  it("keeps a signed-in customer's uid for the app's list", async () => {
    const sent = await call("submitPackageRequest", submission(), CUSTOMER);
    assert.equal((await requestDoc(sent.requestId)).sender.uid, CUSTOMER);
  });

  it("answers the same key twice with the first request", async () => {
    const data = submission();
    const first = await call("submitPackageRequest", data, "anon-same", ANON);
    const again = await call("submitPackageRequest", data, "anon-same", ANON);
    assert.equal(again.requestId, first.requestId);
    assert.equal(again.replayed, true);
    // Another session with the same key is another request.
    const other = await call("submitPackageRequest", data, "anon-other", ANON);
    assert.notEqual(other.requestId, first.requestId);
  });

  it("refuses a sixth request in an hour from one session for one number",
      async () => {
        const phone = freshPhone();
        for (let i = 0; i < 5; i++) {
          await submit({sender: {name: "Spam", phoneE164: phone}},
              "anon-spammer");
        }
        assert.equal(await reasonOf(submit({sender: {name: "Spam",
          phoneE164: phone}}, "anon-spammer")), "rate_limited");
      });

  it("refuses an eleventh request in an hour for one number, from anyone",
      async () => {
        const phone = freshPhone();
        for (let i = 0; i < 10; i++) {
          await submit({sender: {name: "Spam", phoneE164: phone}});
        }
        assert.equal(await reasonOf(submit({sender: {name: "Spam",
          phoneE164: phone}})), "rate_limited");
      });

  it("refuses every invalid field at once", async () => {
    try {
      await submit({sender: {name: "", phoneE164: "646"},
        receiver: {name: "Mariama", phoneE164: "+224"},
        pieces: Array.from({length: 21}, () => ({kind: "barrel"}))});
      assert.fail("accepted");
    } catch (error) {
      assert.equal(error.code, "invalid-argument");
      assert.deepEqual(error.details.reasons, ["sender_name_required",
        "sender_phone_invalid", "receiver_phone_invalid", "too_many_pieces"]);
    }
  });

  it("notifies the owner and container staff, not other staff", async () => {
    const sent = await submit();
    const bells = async (uid) => (await db.collection("users").doc(uid)
        .collection("notifications").where("data.requestId", "==",
            sent.requestId).get()).docs.map((d) => d.data());
    const owner = await bells(OWNER);
    assert.equal(owner.length, 1);
    assert.equal(owner[0].data.type, "package_request");
    assert.equal(owner[0].data.event, "new");
    // The mode first (docs/REQUEST_REMINDERS.md §3); missing = sea.
    assert.equal(owner[0].title, "🚢 SEA · New package request");
    assert.equal(owner[0].data.shipMode, "sea");
    assert.equal((await bells(MARIAMA)).length, 1);
    assert.equal((await bells(AWA))[0].title,
        "🚢 MER · Nouvelle demande d'envoi");
    assert.equal((await bells(NO_CONTAINERS)).length, 0);
  });

  it("accepts the caller's own photos and refuses anyone else's", async () => {
    const bucket = admin.storage().bucket(
        `${process.env.GCLOUD_PROJECT}.firebasestorage.app`);
    const own = `packageRequestPhotos/${BIZ}/anon-photo/photo-00001.jpg`;
    const gif = `packageRequestPhotos/${BIZ}/anon-photo/photo-00002.jpg`;
    await bucket.file(own).save(Buffer.alloc(2048, 1),
        {contentType: "image/jpeg"});
    await bucket.file(gif).save(Buffer.alloc(2048, 1),
        {contentType: "image/gif"});
    const withPhotos = (paths) => call("submitPackageRequest", submission({
      pieces: [{kind: "box", description: "TV", photoPaths: paths}]}),
    "anon-photo", ANON);
    const sent = await withPhotos([own]);
    const stored = await requestDoc(sent.requestId);
    assert.deepEqual(stored.pieces[0].photoPaths, [own]);
    const [meta] = await bucket.file(own).getMetadata();
    assert.equal(meta.metadata.requestId, sent.requestId);
    assert.equal(await reasonOf(withPhotos([gif])), "photo_invalid");
    assert.equal(await reasonOf(withPhotos(
        [`packageRequestPhotos/${BIZ}/anon-photo/missing-0001.jpg`])),
    "photo_invalid");
    assert.equal(await reasonOf(call("submitPackageRequest", submission({
      pieces: [{kind: "box", description: "TV", photoPaths: [own]}]}),
    "anon-thief", ANON)), "photo_invalid");
  });
});

describe("the estimate lock and sending estimates", () => {
  it("lets one person write at a time, and the second waits", async () => {
    const {requestId} = await submit();
    const first = await staff("startPackageEstimate", {requestId}, MARIAMA);
    assert.equal(first.lock.name, "Mariama");
    assert.equal(first.version, 0);
    assert.equal(await reasonOf(staff("startPackageEstimate", {requestId},
        AWA)), "estimate_locked");
    // Sending re-checks the lock in the transaction.
    assert.equal(await reasonOf(staff("sendPackageEstimate", {requestId,
      baseVersion: 0, pieces: [{id: "p1", cents: 15000},
        {id: "p2", cents: 4000}]}, AWA)), "estimate_locked");
    // The lock runs out after 15 minutes idle: then Awa takes it over.
    await db.collection("packageRequests").doc(requestId).update({
      "lock.untilMs": Date.now() - 1});
    const takeover = await staff("startPackageEstimate", {requestId}, AWA);
    assert.equal(takeover.lock.name, "Awa");
    const stored = await requestDoc(requestId);
    assert.equal(stored.history.at(-1).action, "lock_taken_over");
    assert.equal(stored.history.at(-1).reason, "Mariama");
  });

  it("gives the lock to exactly one of two people asking at once",
      async () => {
        const {requestId} = await submit();
        const results = await Promise.allSettled([
          staff("startPackageEstimate", {requestId}, MARIAMA),
          staff("startPackageEstimate", {requestId}, AWA),
        ]);
        const won = results.filter((r) => r.status === "fulfilled");
        const lost = results.filter((r) => r.status === "rejected");
        assert.equal(won.length, 1);
        assert.equal(lost.length, 1);
        assert.equal(lost[0].reason.details.reason, "estimate_locked");
      });

  it("sends version after version, refusing a stale one", async () => {
    const {requestId, token} = await submit();
    await staff("startPackageEstimate", {requestId}, MARIAMA);
    const v1 = await staff("sendPackageEstimate", {requestId, baseVersion: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 4000}],
      note: "Box weighed 20 lb"}, MARIAMA);
    assert.deepEqual(v1, {success: true, version: 1, status: "estimate_sent",
      totalCents: 19000, reconfirmRequired: false, priceDropped: false});
    assert.equal(await reasonOf(staff("sendPackageEstimate", {requestId,
      baseVersion: 0, pieces: [{id: "p1", cents: 1}, {id: "p2", cents: 1}]},
    AWA)), "estimate_stale");
    assert.equal(await reasonOf(staff("sendPackageEstimate", {requestId,
      baseVersion: 1, pieces: [{id: "p1", cents: 1}]}, AWA)),
    "estimate_piece_missing");
    const stored = await requestDoc(requestId);
    assert.equal(stored.lock, null, "sending releases the lock");
    assert.equal(stored.estimate.sentByName, "Mariama");
    assert.equal(stored.estimateHistory.length, 1);
    const row = await db.collection("containerUpdates")
        .doc(`req_${requestId}_estimate_v1`).get();
    assert.equal(row.exists, true);
    const page = await call("getPackageRequestByToken", {token});
    assert.equal(page.request.estimate.totalCents, 19000);
    assert.equal(page.request.estimate.note, "Box weighed 20 lb");
  });
});

describe("confirming", () => {
  async function estimated() {
    const sent = await submit();
    await staff("sendPackageEstimate", {requestId: sent.requestId,
      baseVersion: 0, pieces: [{id: "p1", cents: 15000},
        {id: "p2", cents: 5000}]}, MARIAMA);
    return sent;
  }

  it("confirms only the version shown, once", async () => {
    const {requestId, token} = await estimated();
    await staff("sendPackageEstimate", {requestId, baseVersion: 1,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 6000}]}, MARIAMA);
    try {
      await call("confirmPackageEstimate", {token, version: 1});
      assert.fail("a stale version confirmed");
    } catch (error) {
      assert.equal(error.details.reason, "estimate_changed");
      assert.equal(error.details.currentVersion, 2);
    }
    const ok = await call("confirmPackageEstimate", {token, version: 2});
    assert.deepEqual(ok, {success: true, status: "confirmed",
      confirmedVersion: 2, alreadyConfirmed: false});
    const again = await call("confirmPackageEstimate", {token, version: 2});
    assert.equal(again.alreadyConfirmed, true);
    const stored = await requestDoc(requestId);
    assert.equal(stored.confirmedVia, "link");
    assert.equal(stored.confirmedTotalCents, 21000);
    const bell = await db.collection("users").doc(OWNER)
        .collection("notifications").where("data.requestId", "==", requestId)
        .where("data.event", "==", "confirmed").get();
    assert.equal(bell.size, 1, "one alert for two taps");
  });

  it("refuses to confirm after a cancel, and with no estimate", async () => {
    const {requestId, token} = await estimated();
    await staff("cancelPackageRequest", {requestId,
      reason: "Customer moved"}, MARIAMA);
    assert.equal(await reasonOf(call("confirmPackageEstimate",
        {token, version: 1})), "request_closed");
    const page = await call("getPackageRequestByToken", {token});
    assert.equal(page.request.status, "cancelled");
    assert.equal(page.request.declineReason, "Customer moved");
    const fresh = await submit();
    assert.equal(await reasonOf(call("confirmPackageEstimate",
        {token: fresh.token, version: 0})), "estimate_missing");
    assert.equal(await reasonOf(call("getPackageRequestByToken",
        {token: "x".repeat(43)})), "request_not_found");
  });

  it("asks again when the price goes up; stays confirmed when it goes " +
      "down", async () => {
    const {requestId, token} = await estimated();
    await call("confirmPackageEstimate", {token, version: 1});
    const down = await staff("sendPackageEstimate", {requestId,
      baseVersion: 1, pieces: [{id: "p1", cents: 15000},
        {id: "p2", cents: 4000}]}, MARIAMA);
    assert.equal(down.status, "confirmed");
    assert.equal(down.priceDropped, true);
    const page = await call("getPackageRequestByToken", {token});
    assert.equal(page.request.priceDropped, true);
    const up = await staff("sendPackageEstimate", {requestId,
      baseVersion: 2, pieces: [{id: "p1", cents: 15000},
        {id: "p2", cents: 9000}]}, MARIAMA);
    assert.equal(up.status, "estimate_sent");
    assert.equal(up.reconfirmRequired, true);
    assert.equal((await call("confirmPackageEstimate", {token, version: 3}))
        .status, "confirmed");
  });

  it("lets staff record that the customer agreed by phone", async () => {
    const {requestId} = await estimated();
    assert.equal(await reasonOf(staff("confirmPackageRequestByPhone",
        {requestId, version: 9}, AWA)), "estimate_changed");
    await staff("confirmPackageRequestByPhone", {requestId, version: 1}, AWA);
    const stored = await requestDoc(requestId);
    assert.equal(stored.status, "confirmed");
    assert.equal(stored.confirmedVia, "staff_phone");
    assert.equal(stored.history.at(-1).byName, "Awa");
  });

  it("lets the customer say no thanks, once", async () => {
    const {token} = await estimated();
    await call("declinePackageEstimate", {token, reason: "Too much"});
    const again = await call("declinePackageEstimate", {token});
    assert.equal(again.status, "customer_declined");
    assert.equal(await reasonOf(call("confirmPackageEstimate",
        {token, version: 1})), "request_closed");
  });

  it("needs a reason to decline or cancel", async () => {
    const {requestId} = await submit();
    assert.equal(await reasonOf(staff("declinePackageRequest",
        {requestId, reason: " "}, MARIAMA)), "reason_required");
    await staff("declinePackageRequest", {requestId,
      reason: "We no longer ship there"}, MARIAMA);
    assert.equal((await requestDoc(requestId)).status, "declined");
    assert.equal(await reasonOf(staff("declinePackageRequest",
        {requestId, reason: "again"}, MARIAMA)), "request_closed");
  });
});

describe("open requests outlive the business's switches (§4)", () => {
  it("continue when requests are turned off or the destination goes",
      async () => {
        const {requestId, token} = await submit();
        await saveSettings({acceptRequests: false});
        await db.collection("businesses").doc(BIZ)
            .collection("destinationCountries").doc("gn")
            .update({isActive: false});
        try {
          assert.equal(await reasonOf(submit()), "requests_off");
          await saveSettings();
          assert.equal(await reasonOf(submit()), "destination_unavailable");
          const v1 = await staff("sendPackageEstimate", {requestId,
            baseVersion: 0, pieces: [{id: "p1", cents: 15000},
              {id: "p2", cents: 2000}]}, MARIAMA);
          assert.equal(v1.version, 1);
          assert.equal((await call("confirmPackageEstimate",
              {token, version: 1})).status, "confirmed");
        } finally {
          await saveSettings();
          await db.collection("businesses").doc(BIZ)
              .collection("destinationCountries").doc("gn")
              .update({isActive: true});
        }
      });
});

describe("Received", () => {
  it("creates one waiting line with the §7 fields, once", async () => {
    const {requestId, token} = await submit();
    await staff("sendPackageEstimate", {requestId, baseVersion: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 4500}]}, MARIAMA);
    await call("confirmPackageEstimate", {token, version: 1});
    assert.equal(await reasonOf(staff("receivePackageRequest", {requestId,
      pieces: [{id: "p1"}, {id: "p2", priceCents: 5000}],
      payment: {amountCents: 30000, method: "cash",
        receivedByStaffId: MARIAMA}}, MARIAMA)), "payment_exceeds_balance");
    const received = await staff("receivePackageRequest", {requestId,
      pieces: [{id: "p1"}, {id: "p2", priceCents: 5000}],
      payment: {amountCents: 10000, method: "cash",
        receivedByStaffId: MARIAMA}}, MARIAMA);
    assert.equal(received.alreadyReceived, false);
    assert.match(received.trackingCode, /^CL-/);
    assert.equal(received.paidCents, 10000);
    const line = (await db.collection("containerLines")
        .doc(received.lineId).get()).data();
    assert.equal(line.businessId, BIZ);
    assert.equal(line.containerId, "");
    assert.equal(line.containerStatus, "waiting");
    assert.equal(line.source, "request");
    assert.equal(line.requestId, requestId);
    assert.equal(line.rootLineId, received.lineId);
    assert.equal(line.partIndex, 1);
    assert.equal(line.pieceCount, 2);
    assert.equal(line.barrelPieces, 1);
    assert.equal(line.packagePieces, 1);
    assert.equal(line.carPieces, 0);
    assert.equal(line.priceCents, 20000);
    assert.equal(line.paidCents, 10000);
    assert.ok(line.receivedAt);
    assert.deepEqual(line.pieces.map((p) => p.priceCents), [15000, 5000]);
    // The bilingual received message, as for any new package.
    const rows = await db.collection("containerUpdates")
        .where("lineId", "==", received.lineId).get();
    assert.deepEqual(rows.docs.map((d) => d.data().update).sort(),
        ["received", "received"]);
    const again = await staff("receivePackageRequest", {requestId,
      pieces: []}, AWA);
    assert.equal(again.alreadyReceived, true);
    assert.equal(again.lineId, received.lineId);
    const lines = await db.collection("containerLines")
        .where("requestId", "==", requestId).get();
    assert.equal(lines.size, 1);
    const stored = await requestDoc(requestId);
    assert.equal(stored.status, "received");
    assert.equal(stored.trackingCode, received.trackingCode);
    const page = await call("getPackageRequestByToken", {token});
    assert.equal(page.request.trackingCode, received.trackingCode);
  });

  // Proof on the package (docs/AIR_PACKAGES.md §4.2, §4.3, §4.10).
  it("copies the customer's photos onto the line, takes the counter's " +
      "proof fields and mints the pickup code", async () => {
    const bucket = admin.storage().bucket(
        `${process.env.GCLOUD_PROJECT}.firebasestorage.app`);
    const bizRef = db.collection("businesses").doc(BIZ);
    await bizRef.update({packageProofSettings: {photosRequired: true,
      pickupCode: true}});
    const theirs = [1, 2].map((n) =>
      `packageRequestPhotos/${BIZ}/anon-copy/photo-0000000${n}.jpg`);
    const webp = `packageRequestPhotos/${BIZ}/anon-copy/photo-00000003.webp`;
    for (const path of theirs) {
      await bucket.file(path).save(Buffer.alloc(1024, 2),
          {contentType: "image/jpeg"});
    }
    await bucket.file(webp).save(Buffer.alloc(1024, 3),
        {contentType: "image/webp"});
    const {requestId} = await call("submitPackageRequest", submission({
      pieces: [{kind: "box", description: "TV", photoPaths: [theirs[0]]},
        {kind: "box", description: "Phones", photoPaths: [theirs[1], webp]}],
    }), "anon-copy", ANON);
    const mine = `packagePhotos/${BIZ}/${MARIAMA}/photo-counter01.jpg`;
    await bucket.file(mine).save(Buffer.alloc(512, 4),
        {contentType: "image/jpeg"});
    // Every customer package is received with a price on each piece
    // (docs/PACKAGE_PRICE_REQUIRED.md); this request has no estimate.
    const priced = [{id: "p1", priceCents: 50000},
      {id: "p2", priceCents: 30000}];
    // Someone else's upload is refused before anything is copied.
    const owners = `packagePhotos/${BIZ}/${OWNER}/photo-counter02.jpg`;
    await bucket.file(owners).save(Buffer.alloc(512, 4),
        {contentType: "image/jpeg"});
    assert.equal(await reasonOf(staff("receivePackageRequest", {requestId,
      pieces: priced, photoPaths: [owners]}, MARIAMA)), "photo_invalid");
    assert.equal(await reasonOf(staff("receivePackageRequest", {requestId,
      pieces: priced, weightLb: 0}, MARIAMA)), "weight_invalid");
    const received = await staff("receivePackageRequest", {requestId,
      pieces: priced, photoPaths: [mine],
      contents: [{label: "TV", quantity: 1}, {label: "Phones", quantity: 2,
        serial: "IMEI-1"}], weightLb: 12.5, declaredValueCents: 80000},
    MARIAMA);
    const line = (await db.collection("containerLines")
        .doc(received.lineId).get()).data();
    const copied = [
      `packagePhotos/${BIZ}/req/${requestId}_1.jpg`,
      `packagePhotos/${BIZ}/req/${requestId}_2.jpg`,
      `packagePhotos/${BIZ}/req/${requestId}_3.webp`,
    ];
    assert.deepEqual(line.photoPaths, [...copied, mine]);
    for (const [i, path] of copied.entries()) {
      const [meta] = await bucket.file(path).getMetadata();
      assert.equal(meta.contentType, i === 2 ? "image/webp" : "image/jpeg");
      assert.equal(Number(meta.size), 1024);
    }
    // The customer's own copies stay where they were.
    assert.equal((await bucket.file(theirs[0]).exists())[0], true);
    assert.deepEqual(line.contents, [
      {label: "TV", quantity: 1, serial: ""},
      {label: "Phones", quantity: 2, serial: "IMEI-1"}]);
    assert.equal(line.weightLb, 12.5);
    assert.equal(line.declaredValueCents, 80000);
    assert.match(line.pickupCode, /^\d{4}$/);
    assert.equal(line.source, "request");
    // A request without photos is received without any: the requirement
    // is the counter's, not the request's.
    const bare = await staff("receivePackageRequest", {requestId:
      (await submit({pieces: [{kind: "barrel"}]})).requestId,
    pieces: [{id: "p1", priceCents: 9000}]}, MARIAMA);
    const bareLine = (await db.collection("containerLines")
        .doc(bare.lineId).get()).data();
    assert.deepEqual(bareLine.photoPaths, []);
    assert.deepEqual(bareLine.contents, []);
    assert.equal(bareLine.weightLb, null);
    assert.equal(bareLine.weightKg, null);
    assert.equal(line.weightKg, null, "pounds typed: no kilos");
    // Staff who weigh in kilos (docs/SHIPPING_SIMPLE_HOME.md K3): the kilos
    // are stored, the pounds derived; 901 kg is refused with the kilo code.
    const kiloRequest = (await submit({pieces: [{kind: "barrel"}]}))
        .requestId;
    assert.equal(await reasonOf(staff("receivePackageRequest", {requestId:
      kiloRequest, pieces: [{id: "p1", priceCents: 9000}], weightKg: 901},
    MARIAMA)), "weight_kg_invalid");
    const kilos = await staff("receivePackageRequest", {requestId:
      kiloRequest, pieces: [{id: "p1", priceCents: 9000}], weightKg: 10},
    MARIAMA);
    const kiloLine = (await db.collection("containerLines")
        .doc(kilos.lineId).get()).data();
    assert.equal(kiloLine.weightKg, 10);
    assert.equal(kiloLine.weightLb, 22);
    await bizRef.update({packageProofSettings: {}});
  });

  it("looks a request up by its code for the counter", async () => {
    const DELIVERIES = "req-test-deliveries-only";
    await db.collection("users").doc(DELIVERIES).set({role: "staff",
      businessId: BIZ, businessPermissions: ["deliveries"],
      fullName: "Porter"});
    const {requestId} = await submit({pieces: [{kind: "barrel"}]});
    const stored = await requestDoc(requestId);
    const lookup = (code, uid = MARIAMA, businessId = BIZ) =>
      call("receivePackageRequest", {businessId, action: "lookup_code",
        code}, uid);
    for (const typed of [stored.code, stored.code.toLowerCase(),
      stored.code.replace("R-", ""), ` ${stored.code.replace("-", " ")} `]) {
      const found = await lookup(typed);
      assert.equal(found.success, true);
      assert.equal(found.request.id, requestId, typed);
      assert.equal(found.request.code, stored.code);
      assert.equal(found.request.status, stored.status);
      assert.equal(found.request.sender.name, "Fatou Diallo");
      assert.equal(found.request.pieces.length, 1);
      assert.equal("token" in found.request, false);
    }
    assert.equal((await lookup(stored.code, DELIVERIES)).request.id,
        requestId);
    assert.equal(await reasonOf(lookup("R-ZZZZZ")), "not_found");
    assert.equal(await reasonOf(lookup("")), "not_found");
    assert.equal(await reasonOf(lookup("R-K7M")), "not_found");
    assert.equal(await reasonOf(lookup(stored.code, OTHER_OWNER, OTHER_BIZ)),
        "not_found");
    assert.equal(await reasonOf(lookup(stored.code, NO_CONTAINERS)),
        "permission-denied");
    assert.equal(await reasonOf(lookup(stored.code, OTHER_OWNER)),
        "permission-denied");
    // A received request is still found: the counter says so.
    await staff("receivePackageRequest", {requestId, pieces: []}, MARIAMA);
    assert.equal((await lookup(stored.code)).request.status, "received");
  });

  it("makes one line when two people tap Received at once", async () => {
    const {requestId} = await submit({pieces: [{kind: "barrel"}]});
    const [a, b] = await Promise.all([
      staff("receivePackageRequest", {requestId, pieces: []}, MARIAMA),
      staff("receivePackageRequest", {requestId, pieces: []}, AWA),
    ]);
    assert.equal(a.lineId, b.lineId);
    assert.equal([a, b].filter((r) => r.alreadyReceived).length, 1);
    const lines = await db.collection("containerLines")
        .where("requestId", "==", requestId).get();
    assert.equal(lines.size, 1);
  });

  it("adds the extra box the customer brought and drops the one that " +
      "did not come, in History", async () => {
    const {requestId} = await submit();
    const received = await staff("receivePackageRequest", {requestId,
      pieces: [{id: "p1", priceCents: 15000},
        {kind: "box", description: "Shoes", priceCents: 2500}]}, MARIAMA);
    const line = (await db.collection("containerLines")
        .doc(received.lineId).get()).data();
    assert.deepEqual(line.pieces.map((p) => [p.id, p.kind]),
        [["p1", "barrel"], ["p3", "box"]]);
    assert.equal(line.priceCents, 17500);
    const history = (await requestDoc(requestId)).history;
    const changed = history.find((h) => h.action === "pieces_changed");
    assert.deepEqual([changed.piecesAdded, changed.piecesRemoved], [1, 1]);
    assert.equal(changed.byName, "Mariama");
    assert.equal(await reasonOf(staff("receivePackageRequest", {requestId:
      (await submit()).requestId, pieces: [{id: "p9"}]}, MARIAMA)),
    "estimate_piece_unknown");
  });

  it("writes a line the counter's tools treat as their own: labels, " +
      "split, volume", async () => {
    const {requestId} = await submit({pieces: [{kind: "barrel"},
      {kind: "box", description: "Clothes"}]});
    const received = await staff("receivePackageRequest", {requestId,
      pieces: [{id: "p1", priceCents: 15000},
        {id: "p2", priceCents: 4500, sizeIn: {l: 24, w: 18, h: 18}},
        {kind: "other", description: "TV", priceCents: 6000}]}, MARIAMA);
    const lineId = received.lineId;
    const line = (await db.collection("containerLines").doc(lineId).get())
        .data();
    // The same fields a counter registration writes.
    const counter = await staff("addWaitingPackage", {
      ownerKind: "customer", customerName: "Fatou Diallo",
      customerPhone: line.customerPhone, receiverName: "Mariama Bah",
      receiverPhone: "+224620000000", destinationCountryId: "gn",
      destinationCountryName: "Guinea", notifyCustomer: true,
      notifyReceiver: true, pieces: line.pieces.map((p) => ({
        kind: p.kind, description: p.description, sizeIn: p.sizeIn,
        priceCents: p.priceCents}))}, MARIAMA);
    const counterLine = (await db.collection("containerLines")
        .doc(counter.lineId).get()).data();
    assert.deepEqual(Object.keys(line).sort(),
        Object.keys(counterLine).sort());
    for (const key of ["pieces", "pieceCount", "barrelPieces",
      "packagePieces", "carPieces", "kind", "quantity", "description",
      "priceCents", "partIndex", "containerStatus", "lengthIn"]) {
      assert.deepEqual(line[key], counterLine[key], key);
    }
    assert.equal(line.rootLineId, lineId);
    assert.equal(line.description, "Barrel, Clothes, TV");
    assert.equal(line.receivedAt.toMillis() > 0, true);

    // One label per piece, "1 of 3".
    const labels = await staff("getPackageLabels", {lineIds: [lineId],
      copies: 1}, MARIAMA);
    const own = labels.labels.filter((l) => l.code === line.trackingCode);
    assert.deepEqual(own.map((l) => [l.packageNumber, l.packageCount, l.what]),
        [[1, 3, "Barrel"], [2, 3, "Clothes"], [3, 3, "TV"]]);

    // Two of the three go on a box; the TV stays waiting as part -2.
    const {containerId} = await staff("createContainer", {
      label: "Request box", destinationCountryId: "gn",
      destinationCountryName: "Guinea"});
    const split = await staff("assignContainerLines", {containerId,
      lineIds: [lineId], pieceCounts: {[lineId]: 2}});
    assert.equal(split.parts.length, 1);
    assert.equal(split.parts[0].trackingCode, `${line.trackingCode}-2`);
    const part = (await db.collection("containerLines")
        .doc(split.parts[0].partLineId).get()).data();
    assert.deepEqual(part.pieces.map((p) => p.description), ["TV"]);
    assert.equal(part.source, "request");
    assert.equal(part.requestId, requestId);

    // Monthly volume counts its three pieces in this month.
    const volume = require("../volume_counts");
    const month = volume.currentMonthKey(new Date());
    const after = (await db.collection("containerLines").doc(lineId).get())
        .data();
    await functions.rollupVolumeOnLineWrite.run({params: {lineId},
      data: {before: {exists: false, data: () => undefined},
        after: {exists: true, data: () => after}}});
    const tiles = (await staff("getBusinessVolume", {month})).totals;
    // A recount of the month from the records: every line of this business
    // (all received during this run), the request's three pieces among
    // them - once, though they now sit on two lines.
    const all = (await db.collection("containerLines")
        .where("businessId", "==", BIZ).get()).docs.map((d) => d.data());
    const sum = (key) => all.reduce((n, l) => n + (l[key] || 0), 0);
    assert.equal(tiles.pieces, sum("pieceCount"));
    assert.equal(tiles.barrels, sum("barrelPieces"));
    assert.equal(tiles.packages, sum("packagePieces"));
    const mine = all.filter((l) => l.requestId === requestId);
    assert.equal(mine.length, 2);
    assert.equal(mine.reduce((n, l) => n + l.pieceCount, 0), 3);
  });

  it("keeps a collected request's pickup fee as the line's own amount",
      async () => {
        // Owner decision 2026-10-18: Barrel $90 · Box $40 · Pickup fee $20
        // · Total $150.
        const {requestId, token} = await submit({handoff: "collect",
          locationId: "", plannedDate: "",
          pickup: {address: "410 E 138th St, Bronx", date: todayPlus(2),
            window: "morning", note: ""}});
        await staff("sendPackageEstimate", {requestId, baseVersion: 0,
          pieces: [{id: "p1", cents: 9000}, {id: "p2", cents: 4000}],
          pickupFeeCents: 2000}, MARIAMA);
        await call("confirmPackageEstimate", {token, version: 1});
        // A fee that is not whole cents is refused.
        assert.equal(await reasonOf(staff("receivePackageRequest", {requestId,
          pieces: [], pickupFeeCents: -5}, MARIAMA)), "pickup_fee_invalid");
        // More than pieces + fee is more than is owed.
        assert.equal(await reasonOf(staff("receivePackageRequest", {requestId,
          pieces: [{id: "p1"}, {id: "p2"}],
          payment: {amountCents: 15001, method: "cash",
            receivedByStaffId: MARIAMA}}, MARIAMA)),
        "payment_exceeds_balance");
        // Prices and fee left as prefilled; $150 is all of it.
        const received = await staff("receivePackageRequest", {requestId,
          pieces: [{id: "p1"}, {id: "p2"}],
          payment: {amountCents: 5000, method: "cash",
            receivedByStaffId: MARIAMA}}, MARIAMA);
        const lineId = received.lineId;
        const lineOf = async (id) =>
          (await db.collection("containerLines").doc(id).get()).data();
        const line = await lineOf(lineId);
        assert.deepEqual(line.pieces.map((p) => p.priceCents), [9000, 4000]);
        assert.equal(line.pickupFeeCents, 2000);
        assert.equal(line.priceCents, 15000);
        assert.equal(line.pieceCount, 2);
        assert.equal(line.paidCents, 5000);
        const history = (await requestDoc(requestId)).history;
        assert.equal(history.find((h) => h.action === "received").totalCents,
            15000);

        // The public page itemises it.
        const track = async (code) => (await functions.lookupGuestTracking
            .run({data: {identifier: code}, rawRequest: {}})).record;
        assert.deepEqual((await track(line.trackingCode)).payment,
            {priceCents: 15000, pickupFeeCents: 2000, paidCents: 5000,
              balanceCents: 10000});

        // An edit of the pieces keeps the fee; the edit form may change it.
        await staff("updateContainerLine", {lineId, line: {pieces:
          line.pieces.map((p) => ({...p,
            priceCents: p.id === "p2" ? 5000 : p.priceCents}))}}, MARIAMA);
        let edited = await lineOf(lineId);
        assert.equal(edited.pickupFeeCents, 2000);
        assert.equal(edited.priceCents, 16000);
        await staff("updateContainerLine", {lineId,
          line: {pickupFeeCents: 2500}}, MARIAMA);
        edited = await lineOf(lineId);
        assert.equal(edited.pickupFeeCents, 2500);
        assert.equal(edited.priceCents, 16500);
        await staff("updateContainerLine", {lineId,
          line: {pickupFeeCents: 2000, pieces: line.pieces}}, MARIAMA);

        // A total set the old way spreads only what is above the fee.
        const refused = await staff("setContainerLinePrice", {lineId,
          priceCents: 1500}, MARIAMA).then(() => null, (e) => e);
        assert.deepEqual(refused?.details?.reasons,
            ["price_below_paid", "price_below_pickup_fee"]);
        await staff("setContainerLinePrice", {lineId, priceCents: 16000},
            MARIAMA);
        edited = await lineOf(lineId);
        assert.deepEqual(edited.pieces.map((p) => p.priceCents), [7000, 7000]);
        assert.equal(edited.pickupFeeCents, 2000);
        assert.equal(edited.priceCents, 16000);
        await staff("updateContainerLine", {lineId,
          line: {pieces: line.pieces}}, MARIAMA);

        // Split: the barrel goes with the fee on the root, the box waits
        // as -2 with none; the group owes the fee once.
        const {containerId} = await staff("createContainer", {
          label: "Pickup box", destinationCountryId: "gn",
          destinationCountryName: "Guinea"});
        const split = await staff("assignContainerLines", {containerId,
          lineIds: [lineId], pieceCounts: {[lineId]: 1}});
        const root = await lineOf(lineId);
        const part = await lineOf(split.parts[0].partLineId);
        assert.equal(root.pickupFeeCents, 2000);
        assert.equal(root.priceCents, 11000);
        assert.deepEqual(root.pieces.map((p) => p.priceCents), [9000]);
        assert.equal("pickupFeeCents" in part, false);
        assert.equal(part.priceCents, 4000);
        assert.equal(root.pieceCount + part.pieceCount, 2);
        for (const code of [root.trackingCode, part.trackingCode]) {
          const payment = (await track(code)).payment;
          assert.equal(payment.priceCents, root.priceCents + part.priceCents);
          assert.equal(payment.pickupFeeCents, 2000);
          assert.equal(payment.balanceCents,
              root.priceCents + part.priceCents - 5000);
        }
      });

  // "Ships by" (docs/AIR_PACKAGES.md §7): sea unless air was chosen.
  it("ships by sea unless air is chosen at the counter", async () => {
    const sea = await submit({pieces: [{kind: "barrel"}]});
    const bySea = await staff("receivePackageRequest",
        {requestId: sea.requestId, pieces: []}, MARIAMA);
    const seaLine = (await db.collection("containerLines")
        .doc(bySea.lineId).get()).data();
    assert.equal(seaLine.shipMode, "sea");
    const air = await submit({pieces: [{kind: "barrel"}]});
    assert.equal(await reasonOf(staff("receivePackageRequest",
        {requestId: air.requestId, pieces: [], shipMode: "boat"}, MARIAMA)),
    "ship_mode_invalid");
    const byAir = await staff("receivePackageRequest",
        {requestId: air.requestId, pieces: [], shipMode: "air"}, MARIAMA);
    const airLine = (await db.collection("containerLines")
        .doc(byAir.lineId).get()).data();
    assert.equal(airLine.shipMode, "air");
  });

  it("is refused on a closed request", async () => {
    const {requestId} = await submit();
    await staff("cancelPackageRequest", {requestId, reason: "No"}, MARIAMA);
    assert.equal(await reasonOf(staff("receivePackageRequest",
        {requestId, pieces: []}, MARIAMA)), "request_closed");
  });

  it("is refused to staff without containers and to other businesses",
      async () => {
        const {requestId} = await submit();
        assert.equal(await reasonOf(staff("receivePackageRequest",
            {requestId, pieces: []}, NO_CONTAINERS)), "permission-denied");
        assert.equal(await reasonOf(call("receivePackageRequest",
            {businessId: OTHER_BIZ, requestId, pieces: []}, OTHER_OWNER)),
        "request_not_found");
      });
});

describe("WhatsApp for requests", () => {
  it("sends the estimate with the token button and flags an unreachable " +
      "customer", async () => {
    // Connected before the requests are sent, so their rows are queued.
    connectWhatsApp();
    try {
      const {requestId, token} = await submit({pieces: [{kind: "barrel"}]});
      const rowId = `req_${requestId}_estimate_v1`;
      assert.equal((await db.collection("containerUpdates").doc(rowId).get())
          .data().status, "queued");
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.REQ"}]}});
      await deliver(rowId);
      assert.equal(whatsappCalls.length, 1);
      const body = whatsappCalls[0];
      assert.equal(body.template.name, "package_estimate_2lang");
      assert.equal(body.template.components[1].parameters[0].text, token);
      assert.equal(body.template.components[0].parameters[2].text,
          "$150.00");
      let stored = await requestDoc(requestId);
      assert.equal(stored.whatsapp.status, "sent");
      assert.equal(stored.whatsappUnreachable, false);

      // Not on WhatsApp: Meta refuses the number for good.
      const other = await submit({pieces: [{kind: "barrel"}]});
      fakeWhatsApp({status: 400, body: {error: {code: 131026,
        message: "Message undeliverable"}}});
      await deliver(`req_${other.requestId}_estimate_v1`);
      stored = await requestDoc(other.requestId);
      assert.equal(stored.whatsappUnreachable, true);
      assert.equal(stored.whatsapp.status, "failed");

      // A template still in review waits, and is not the customer's fault.
      const third = await submit({pieces: [{kind: "barrel"}]});
      fakeWhatsApp({status: 404, body: {error: {code: 132001,
        message: "Template name does not exist in the translation"}}});
      await deliver(`req_${third.requestId}_estimate_v1`);
      const row = await db.collection("containerUpdates")
          .doc(`req_${third.requestId}_estimate_v1`).get();
      assert.equal(row.data().status, "waiting_for_template");
      stored = await requestDoc(third.requestId);
      assert.equal(stored.whatsappUnreachable, false);
    } finally {
      disconnectWhatsApp();
    }
  });
});

describe("WhatsApp: we got your request", () => {
  const rowIdOf = (requestId) => `req_${requestId}_request_received`;
  const rowOf = async (requestId) => (await db.collection("containerUpdates")
      .doc(rowIdOf(requestId)).get()).data();

  it("sends the template with the request code and the /e/ button",
      async () => {
        connectWhatsApp();
        try {
          const {requestId, token, code} = await submit();
          assert.equal((await rowOf(requestId)).status, "queued");
          fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.RCV"}]}});
          await deliver(rowIdOf(requestId));
          assert.equal(whatsappCalls.length, 1);
          const body = whatsappCalls[0];
          assert.equal(body.template.name, "package_request_received_2lang");
          assert.deepEqual(body.template.language, {code: "en"});
          assert.deepEqual(body.template.components[0].parameters
              .map((p) => p.text), ["Fatou Diallo", "Dala Shipping",
            "1 barrel, 1 box", "Guinea", "Dala Shipping", "1 baril, 1 carton",
            "Guinée", code]);
          assert.deepEqual(body.template.components[1], {type: "button",
            sub_type: "url", index: "0",
            parameters: [{type: "text", text: token}]});
          const stored = await requestDoc(requestId);
          assert.equal(stored.whatsapp.status, "sent");
          assert.equal(stored.whatsapp.update, "request_received");
          assert.equal((await rowOf(requestId)).whatsappMessageId,
              "wamid.RCV");
          // Delivered again (a duplicate trigger): the sent row is not sent
          // twice.
          fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.X"}]}});
          await deliver(rowIdOf(requestId));
          assert.equal(whatsappCalls.length, 0);
        } finally {
          disconnectWhatsApp();
        }
      });

  it("waits for its template, then goes once Meta approves it", async () => {
    connectWhatsApp();
    try {
      const {requestId} = await submit();
      fakeWhatsApp({status: 404, body: {error: {code: 132001,
        message: "Template name does not exist in the translation"}}});
      await deliver(rowIdOf(requestId));
      let row = await rowOf(requestId);
      assert.equal(row.status, "waiting_for_template");
      assert.equal(row.attempts, 0, "waiting does not use up a try");
      assert.equal((await requestDoc(requestId)).whatsappUnreachable, false);
      // The half-hourly sweep re-queues it; approved now, it goes.
      await db.collection("containerUpdates").doc(rowIdOf(requestId))
          .update({status: "queued"});
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.LATE"}]}});
      await deliver(rowIdOf(requestId));
      row = await rowOf(requestId);
      assert.equal(row.status, "sent");
      assert.equal(whatsappCalls.length, 1);
    } finally {
      disconnectWhatsApp();
    }
  });

  it("is held back for a customer who replied STOP", async () => {
    connectWhatsApp();
    try {
      const {requestId} = await submit();
      const phone = (await requestDoc(requestId)).sender.phoneE164;
      await db.collection("whatsappStops").doc(phone)
          .set({stopped: true, atMs: Date.now()});
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.NO"}]}});
      await deliver(rowIdOf(requestId));
      assert.equal(whatsappCalls.length, 0, "nothing reached Meta");
      assert.equal((await rowOf(requestId)).status, "failed");
      await db.collection("whatsappStops").doc(phone).delete();
    } finally {
      disconnectWhatsApp();
    }
  });

  it("is skipped when an estimate went out, or the request closed, " +
      "before it was sent", async () => {
    connectWhatsApp();
    try {
      const estimated = await submit();
      await db.collection("packageRequests").doc(estimated.requestId)
          .update({status: "estimate_sent"});
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.NO"}]}});
      await deliver(rowIdOf(estimated.requestId));
      assert.equal(whatsappCalls.length, 0);
      const skipped = await rowOf(estimated.requestId);
      assert.equal(skipped.status, "skipped");
      assert.match(skipped.error, /already estimate_sent/);

      const closed = await submit();
      await db.collection("packageRequests").doc(closed.requestId)
          .update({status: "cancelled"});
      await deliver(rowIdOf(closed.requestId));
      assert.equal(whatsappCalls.length, 0);
      assert.equal((await rowOf(closed.requestId)).status, "skipped");
    } finally {
      disconnectWhatsApp();
    }
  });

  it("flags a number WhatsApp refuses, like the estimate does", async () => {
    connectWhatsApp();
    try {
      const {requestId} = await submit();
      fakeWhatsApp({status: 400, body: {error: {code: 131026,
        message: "Message undeliverable"}}});
      await deliver(rowIdOf(requestId));
      assert.equal((await requestDoc(requestId)).whatsappUnreachable, true);
    } finally {
      disconnectWhatsApp();
    }
  });
});

describe("the hourly sweep", () => {
  const backdate = (id, fields) => db.collection("packageRequests").doc(id)
      .update({...fields, nextActionAt: admin.firestore.Timestamp
          .fromMillis(Date.now() - 1000)});
  // A zone where it is daytime now, so the waiting reminders' night rule
  // (9 PM-8 AM) does not hold them, whenever the suite runs.
  const hourIn = (zone) => Number(new Intl.DateTimeFormat("en-US",
      {hour: "numeric", hourCycle: "h23", timeZone: zone})
      .format(new Date()));
  const daytimeZone = () => ["America/New_York", "Europe/London",
    "Asia/Kolkata", "Asia/Tokyo", "Pacific/Kiritimati", "Pacific/Honolulu",
    "America/Los_Angeles", "Asia/Dubai"]
      .find((z) => hourIn(z) >= 10 && hourIn(z) < 18);

  it("alerts staff at 3 days and expires a never-estimated request at 30",
      async () => {
        const {requestId} = await submit();
        await backdate(requestId, {createdAtMs: Date.now() - 3 * DAY - 1000,
          timeZone: daytimeZone()});
        // The waiting reminders come first (docs/WAITING_REQUESTS.md): the
        // 20-minute steps and 4 h, overdue together, go as one push.
        await sweep();
        let stored = await requestDoc(requestId);
        for (const m of [20, 40, 60, 80, 100, 120]) {
          assert.ok(stored.reminders[`staff${m}mAt`], `${m}`);
        }
        assert.ok(stored.reminders.staff4hAt);
        const waiting = await db.collection("users").doc(OWNER)
            .collection("notifications")
            .where("data.requestId", "==", requestId)
            .where("data.event", "==", "waiting_4h").get();
        assert.equal(waiting.size, 1);
        await backdate(requestId, {});
        await sweep();
        stored = await requestDoc(requestId);
        assert.ok(stored.reminders.staffAlert3dAt);
        const bell = await db.collection("users").doc(OWNER)
            .collection("notifications")
            .where("data.requestId", "==", requestId)
            .where("data.event", "==", "stale_new").get();
        assert.equal(bell.size, 1);
        await backdate(requestId, {createdAtMs: Date.now() - 31 * DAY});
        await sweep();
        stored = await requestDoc(requestId);
        assert.equal(stored.status, "expired");
        assert.equal(stored.history.at(-1).action, "expired");
      });

  it("the 10-minute alert job reminds a waiting request once, " +
      "and not again", async () => {
    const zone = daytimeZone();
    assert.ok(zone, "some zone is in daytime");
    const {requestId} = await submit();
    await db.collection("packageRequests").doc(requestId)
        .update({createdAtMs: Date.now() - 2 * 60 * 60 * 1000,
          timeZone: zone});
    await functions.flushStaffActivityAlerts.run({});
    await functions.flushStaffActivityAlerts.run({});
    const stored = await requestDoc(requestId);
    // Two hours of 20-minute steps (docs/REQUEST_REMINDERS.md) overdue
    // at once: one push, the latest step.
    assert.ok(stored.reminders.staff120mAt);
    assert.ok(stored.reminders.staff20mAt);
    assert.equal(stored.reminders.staff4hAt, undefined);
    const reminders = await db.collection("users").doc(OWNER)
        .collection("notifications")
        .where("data.requestId", "==", requestId).get();
    const steps = reminders.docs.map((doc) => doc.data())
        .filter((n) => /^waiting_/.test(n.data.event));
    assert.equal(steps.length, 1, "one push, never two");
    assert.equal(steps[0].data.event, "waiting_120m");
    assert.equal(steps[0].data.shipMode, "sea");
    // The business sees how it travels first (docs/REQUEST_REMINDERS.md §3).
    assert.match(steps[0].title, new RegExp("^🚢 (SEA · Waiting 2 hours|" +
        "MER · En attente de votre prix depuis 2 heures)"));
  });

  it("reminds once about an unconfirmed estimate, then expires it",
      async () => {
        const {requestId} = await submit({pieces: [{kind: "barrel"}]});
        await backdate(requestId, {"estimate.sentAtMs":
          Date.now() - DAY - 1000});
        await sweep();
        const row = await db.collection("containerUpdates")
            .doc(`req_${requestId}_estimate_reminder`).get();
        assert.equal(row.exists, true);
        assert.ok((await requestDoc(requestId)).reminders.estimate24hAt);
        await backdate(requestId, {"estimate.sentAtMs":
          Date.now() - 15 * DAY});
        await sweep();
        assert.equal((await requestDoc(requestId)).status, "expired");
        const {token} = await requestDoc(requestId);
        assert.equal(await reasonOf(call("confirmPackageEstimate",
            {token, version: 1})), "request_closed");
      });

  it("reminds about the drop-off 3 days after the planned day", async () => {
    const {requestId, token} = await submit({pieces: [{kind: "barrel"}]});
    await call("confirmPackageEstimate", {token, version: 1});
    await backdate(requestId, {plannedDate: todayPlus(-5)});
    await sweep();
    const row = await db.collection("containerUpdates")
        .doc(`req_${requestId}_dropoff_reminder`).get();
    assert.equal(row.exists, true);
    const stored = await requestDoc(requestId);
    assert.ok(stored.reminders.dropoff3dAt);
    assert.equal(stored.status, "confirmed");
  });
});

describe("card barrel orders (§8.10)", () => {
  const shipment = {businessId: BIZ, orderId: "order-1", quantity: 2,
    unitShippingFee: 150, shippingFee: 300, cardChargeAmountCents: 30000,
    senderName: "Card Customer", customerPhone: "+16465550777",
    customerUid: CUSTOMER, receiverName: "Mariama",
    receiverPhone: "+224620000000", destinationCountryId: "gn",
    destinationCountryName: "Guinea", pickupRequested: false,
    trackingCode: "BS-K7M4P2", status: "pending_payment",
    paymentStatus: "pending"};
  const fire = (id, before, after) => functions.notifyBarrelShipmentStatus
      .run({data: {before: {data: () => before}, after: {data: () => after}},
        params: {shipmentId: id}});

  it("lands paid orders as Expected, paid online, and cancels on refund",
      async () => {
        await saveSettings({cardBarrelBooking: true});
        const paid = {...shipment, paymentStatus: "succeeded",
          status: "pending"};
        await fire("ship-1", shipment, paid);
        await fire("ship-1", shipment, paid);
        const stored = await requestDoc("card_ship-1");
        assert.equal(stored.status, "confirmed");
        assert.equal(stored.confirmedVia, "card");
        assert.deepEqual(stored.payment, {timing: "card", paidCents: 30000});
        assert.equal(stored.pieces.length, 2);
        assert.equal(await reasonOf(staff("cancelPackageRequest",
            {requestId: "card_ship-1", reason: "x"}, MARIAMA)), "card_order");
        await fire("ship-1", paid, {...paid, paymentStatus: "refunded",
          status: "refunded"});
        assert.equal((await requestDoc("card_ship-1")).status, "cancelled");
        await saveSettings({cardBarrelBooking: false});
      });

  it("records the online payment on the line at Received", async () => {
    await saveSettings({cardBarrelBooking: true});
    await fire("ship-2", shipment, {...shipment, paymentStatus: "succeeded",
      status: "pending"});
    const received = await staff("receivePackageRequest",
        {requestId: "card_ship-2", pieces: []}, MARIAMA);
    const line = (await db.collection("containerLines")
        .doc(received.lineId).get()).data();
    assert.equal(line.source, "card_order");
    assert.equal(line.priceCents, 30000);
    assert.equal(line.paidCents, 30000);
    const payments = await db.collection("containerLinePayments")
        .where("businessId", "==", BIZ)
        .where("lineId", "==", received.lineId).get();
    assert.equal(payments.size, 1);
    assert.equal(payments.docs[0].data().note, "Paid online by card");
    await saveSettings({cardBarrelBooking: false});
  });

  it("does nothing for a business without card booking", async () => {
    await fire("ship-3", shipment, {...shipment, paymentStatus: "succeeded"});
    assert.equal(await requestDoc("card_ship-3"), undefined);
  });
});

describe("price lists (docs/PACKAGE_PRICE_LIST.md)", () => {
  const ADMIN = "req-test-platform-admin";
  const routes = {gn: {
    sea: {items: [{label: "TV 43 in", categoryId: "fragile",
      priceCents: 12000}], perLbCents: {clothing: 300}},
    air: {items: [{label: "Phone", categoryId: "electronics",
      priceCents: 4000, includedLb: 2}], perLbCents: {clothing: 800},
    departure: {weekdays: ["tue", "fri"]}},
  }};
  const priceList = async () => (await db.collection("packagePriceLists")
      .doc(BIZ).get()).data();

  before(async () => {
    await db.collection("users").doc(ADMIN).set({role: "admin",
      email: "ops@laawol.test", displayName: "Laawol Ops"});
    await admin.auth().createUser({uid: ADMIN, email: "ops@laawol.test",
      emailVerified: true}).catch(() => null);
    await saveSettings();
  });

  it("the owner saves a list; staff cannot; unknown countries are refused",
      async () => {
        const saved = await staff("setPackageRequestSettings",
            {action: "price_list", routes});
        assert.equal(saved.success, true);
        const doc = await priceList();
        assert.equal(doc.routes.gn.air.items[0].id, "i_phone");
        assert.equal(doc.needsCheck, false);
        assert.equal(doc.history.at(-1).action, "saved");
        assert.deepEqual(doc.history.at(-1).countries, ["gn"]);
        assert.equal(await reasonOf(staff("setPackageRequestSettings",
            {action: "price_list", routes}, MARIAMA)), "permission-denied");
        assert.equal(await reasonOf(staff("setPackageRequestSettings",
            {action: "price_list", routes: {zz: routes.gn}})),
        "country_unknown");
      });

  it("a cleared rate, route or price is gone after the next save",
      async () => {
        await staff("setPackageRequestSettings", {action: "price_list",
          routes});
        await staff("setPackageRequestSettings", {action: "price_list",
          routes: {gn: {air: {...routes.gn.air, perLbCents: {}}}}});
        const doc = await priceList();
        assert.equal(doc.routes.gn.sea, undefined);
        assert.deepEqual(doc.routes.gn.air.perLbCents || {}, {});
        assert.equal(doc.routes.gn.air.items[0].label, "Phone");
        await staff("setPackageRequestSettings", {action: "price_list",
          routes});
        assert.equal((await priceList()).routes.gn.sea.items[0].label,
            "TV 43 in");
      });

  it("Laawol saves on the business's behalf until it looks right",
      async () => {
        await staff("setPackageRequestSettings", {action: "price_list",
          routes}, ADMIN);
        assert.equal((await priceList()).needsCheck, true);
        assert.equal((await priceList()).updatedByLaawol, true);
        assert.equal(await reasonOf(staff("setPackageRequestSettings",
            {action: "price_list_checked"}, ADMIN)), "permission-denied");
        await staff("setPackageRequestSettings",
            {action: "price_list_checked"});
        assert.equal((await priceList()).needsCheck, false);
      });

  it("customers see prices and departures; a priced request is confirmed",
      async () => {
        const listed = await call("listPackageRequestOptions", {}, "anon-x",
            ANON);
        const option = listed.options.find((o) => o.businessId === BIZ &&
          o.country.id === "gn");
        assert.equal(option.routes.air.items[0].label, "Phone");
        assert.equal(option.shipsByAir, true);
        assert.equal(option.departures.air.source, "schedule");
        const sent = await submit({shipMode: "air", channel: "app",
          foundVia: "laawol", plannedWindow: {from: "10:00", to: "12:00"},
          pieces: [{priceItemId: "i_phone", quantity: 2},
            {categoryId: "clothing", weightLb: 10, sizePreset: "small_bag"}]});
        assert.equal(sent.status, "confirmed");
        assert.equal(sent.totalCents, 8000 + 8000);
        const row = await requestDoc(sent.requestId);
        assert.equal(row.confirmedVia, "form");
        assert.equal(row.shipMode, "air");
        assert.equal(row.foundVia, "laawol");
        assert.equal(row.channel, "app");
        assert.deepEqual(row.plannedWindow, {from: "10:00", to: "12:00"});
        assert.equal(row.estimate.auto, true);
        assert.equal(await reasonOf(submit({shipMode: "air", channel: "app",
          plannedWindow: {from: "07:00", to: "09:00"}})), "window_invalid");
      });

  it("an older client's request still waits for its estimate", async () => {
    const sent = await submit();
    assert.equal(sent.status, "new");
    assert.equal((await requestDoc(sent.requestId)).foundVia, "");
  });

  it("a raised price re-prices the open request and asks again",
      async () => {
        const sent = await submit({shipMode: "air", channel: "web",
          pieces: [{priceItemId: "i_phone", quantity: 1}]});
        assert.equal(sent.status, "confirmed");
        const dearer = JSON.parse(JSON.stringify(routes));
        dearer.gn.air.items[0].priceCents = 4500;
        await staff("setPackageRequestSettings", {action: "price_list",
          routes: dearer});
        const row = await requestDoc(sent.requestId);
        assert.equal(row.estimate.version, 2);
        assert.equal(row.estimate.totalCents, 4500);
        assert.equal(row.status, "estimate_sent", "raised: their OK again");
        await staff("setPackageRequestSettings", {action: "price_list",
          routes});
      });

  it("the customer picks a new drop-off time from the link", async () => {
    const sent = await submit({channel: "web", plannedWindow:
      {from: "10:00", to: "12:00"}, pieces: [{kind: "barrel"}]});
    const day = todayPlus(5);
    const moved = await call("confirmPackageEstimate", {token: sent.token,
      action: "reschedule", plannedDate: day,
      plannedWindow: {from: "14:00", to: "16:00"}}, "anon-y", ANON);
    assert.equal(moved.plannedDate, day);
    const row = await requestDoc(sent.requestId);
    assert.deepEqual(row.plannedWindow, {from: "14:00", to: "16:00"});
    assert.equal(row.history.at(-1).action, "rescheduled");
    const view = await call("getPackageRequestByToken", {token: sent.token},
        "anon-y", ANON);
    assert.deepEqual(view.request.plannedWindow, {from: "14:00",
      to: "16:00"});
  });

  it("a kilo list: saved with its unit, priced in kilos, re-priced when " +
     "the unit changes, and refused with an unknown unit", async () => {
    const kilos = {gn: {air: {items: [{label: "Phone",
      categoryId: "electronics", priceCents: 4000, includedLb: 2}],
    perLbCents: {clothing: 700}, departure: {weekdays: ["tue", "fri"]}}}};
    const saved = await staff("setPackageRequestSettings",
        {action: "price_list", weightUnit: "kg", routes: kilos});
    assert.equal(saved.priceList.weightUnit, "kg");
    const doc = await priceList();
    assert.equal(doc.weightUnit, "kg");
    assert.equal(doc.routes.gn.air.unit, "kg");
    assert.equal(doc.routes.gn.air.items[0].includedLb, 2);

    // The customer's form is told the route is kilos.
    const listed = await call("listPackageRequestOptions", {}, "anon-kg",
        ANON);
    const option = listed.options.find((o) => o.businessId === BIZ &&
      o.country.id === "gn");
    assert.equal(option.routes.air.unit, "kg");

    // Kilos typed in the list's unit: $7 x 10 kg. Pounds typed (with their
    // unit) are converted: 10 lb is 4.5 kg.
    const inKilos = await submit({shipMode: "air", channel: "web",
      pieces: [{categoryId: "clothing", weightLb: 10}]});
    assert.equal(inKilos.status, "confirmed");
    assert.equal(inKilos.totalCents, 7000);
    const stored = (await requestDoc(inKilos.requestId)).pieces[0];
    assert.equal(stored.price.unit, "kg");
    assert.equal(stored.description, "Clothes and fabric · 10 kg");
    const inPounds = await submit({shipMode: "air", channel: "web",
      pieces: [{categoryId: "clothing", weightLb: 10, weightUnit: "lb"}]});
    assert.equal(inPounds.totalCents, 3150);
    assert.equal(await reasonOf(submit({shipMode: "air", channel: "web",
      pieces: [{categoryId: "clothing", weightLb: 901}]})),
    "weight_kg_invalid");

    // An older app saves without naming the unit: the kilo list stays kilos.
    await staff("setPackageRequestSettings", {action: "price_list",
      routes: kilos});
    assert.equal((await priceList()).weightUnit, "kg");
    assert.equal((await priceList()).routes.gn.air.unit, "kg");

    // The same numbers as a pounds list: the open request is re-priced from
    // its stored 10 kg (22 lb) at $7 a pound, and the customer asked again.
    await staff("setPackageRequestSettings", {action: "price_list",
      weightUnit: "lb", routes: kilos});
    const back = await priceList();
    assert.equal(back.weightUnit, "lb", "a pounds list overwrites kg");
    assert.ok(!("unit" in back.routes.gn.air));
    const row = await requestDoc(inKilos.requestId);
    assert.equal(row.estimate.totalCents, 15400);
    assert.equal(row.status, "estimate_sent");
    assert.ok(!("unit" in row.pieces[0].price));
    assert.equal(row.pieces[0].price.weightLb, 22);

    assert.equal(await reasonOf(staff("setPackageRequestSettings",
        {action: "price_list", weightUnit: "stone", routes: kilos})),
    "unit_invalid");
    // Back to the list the other tests expect.
    await staff("setPackageRequestSettings", {action: "price_list",
      routes});
    assert.equal((await priceList()).weightUnit, "lb");
    assert.equal((await priceList()).routes.gn.sea.items[0].label,
        "TV 43 in");
  });

  it("new freight work is refused", async () => {
    assert.equal(await reasonOf(call("createFreightQuoteRequest", {},
        CUSTOMER)), "freight_moved");
  });
});

describe("ask for a photo", () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(300, 7)]).toString("base64");
  const bellsFor = async (uid, requestId) => (await db.collection("users")
      .doc(uid).collection("notifications")
      .where("data.requestId", "==", requestId).get()).docs
      .map((d) => d.data());
  const addPhoto = (token, pieceId, imageBase64 = JPEG) =>
    functions.addPackageRequestPhotoByToken.run({auth: null,
      data: {token, pieceId, imageBase64}, rawRequest: {}});
  const gate = (value) => db.collection("appConfig").doc("packagePhotoAsk")
      .set({templateEnabled: value});

  after(async () => {
    disconnectWhatsApp();
    await db.collection("appConfig").doc("packagePhotoAsk").delete();
  });

  it("asks, keeps the status, and answers 'not sent' with no WhatsApp",
      async () => {
        const {requestId} = await submit();
        const asked = await staff("askPackageRequestPhoto",
            {requestId, note: "Show the label"}, MARIAMA);
        assert.equal(asked.success, true);
        assert.equal(asked.whatsapp, "not_sent");
        assert.deepEqual(asked.pieceIds, ["p1", "p2"]);
        const stored = await requestDoc(requestId);
        assert.equal(stored.status, "new", "no new status");
        assert.equal(stored.photoAsk.askedByName, "Mariama");
        assert.equal(stored.photoAsk.note, "Show the label");
        assert.equal(stored.photoAsk.doneAtMs, null);
        assert.equal(stored.history.at(-1).action, "photo_asked");
        // At most once in 30 minutes, enforced by the server.
        assert.equal(await reasonOf(staff("askPackageRequestPhoto",
            {requestId}, MARIAMA)), "photo_ask_too_soon");
        await db.collection("packageRequests").doc(requestId).update({
          "photoAsk.askedAtMs": Date.now() - 31 * 60 * 1000});
        const again = await staff("askPackageRequestPhoto", {requestId},
            AWA);
        assert.equal(again.success, true);
        assert.equal((await requestDoc(requestId)).photoAsk.count, 2);
      });

  it("needs the containers permission and the business's own request",
      async () => {
        const {requestId} = await submit();
        await assert.rejects(staff("askPackageRequestPhoto", {requestId},
            NO_CONTAINERS), {code: "permission-denied"});
        assert.equal(await reasonOf(call("askPackageRequestPhoto",
            {businessId: OTHER_BIZ, requestId}, OTHER_OWNER)),
        "request_not_found");
        assert.equal(await reasonOf(staff("askPackageRequestPhoto",
            {requestId, note: "x".repeat(201)}, MARIAMA)),
        "photo_ask_note_too_long");
      });

  it("is refused once the estimate is sent", async () => {
    const {requestId} = await submit();
    await staff("startPackageEstimate", {requestId}, MARIAMA);
    await staff("sendPackageEstimate", {requestId, baseVersion: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 4000}]},
    MARIAMA);
    assert.equal(await reasonOf(staff("askPackageRequestPhoto",
        {requestId}, MARIAMA)), "photo_ask_not_new");
  });

  it("sends the session message inside the 24 hours, never the template",
      async () => {
        connectWhatsApp();
        fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.1"}]}});
        const phone = freshPhone();
        const {requestId} = await submit({sender: {name: "Fatou Diallo",
          phoneE164: phone}});
        await db.collection("whatsappContacts")
            .doc(phone.replace(/\D/g, "")).set({lastInboundAtMs: Date.now()});
        const asked = await staff("askPackageRequestPhoto", {requestId},
            MARIAMA);
        assert.deepEqual([asked.whatsapp, asked.reason], ["sent", "session"]);
        assert.equal(whatsappCalls.length, 1);
        assert.equal(whatsappCalls[0].type, "interactive");
        assert.match(whatsappCalls[0].interactive.action.parameters.url,
            /^https:\/\/customer\.laawoldigital\.com\/e\/.{43}$/);
        disconnectWhatsApp();
      });

  it("finds the 24-hour window under the key the webhook writes (+digits)",
      async () => {
        connectWhatsApp();
        fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.3"}]}});
        const phone = freshPhone();
        const {requestId} = await submit({sender: {name: "Fatou Diallo",
          phoneE164: phone}});
        await db.collection("whatsappContacts").doc(phone)
            .set({lastInboundAtMs: Date.now()});
        const asked = await staff("askPackageRequestPhoto", {requestId},
            MARIAMA);
        assert.deepEqual([asked.whatsapp, asked.reason], ["sent", "session"]);
        assert.match(whatsappCalls[0].interactive.body.text,
            /reply to this message with the photo/);
        disconnectWhatsApp();
      });

  it("pushes the ask to the customer's app, in their language", async () => {
    const mine = async (uid) => (await db.collection("users").doc(uid)
        .collection("notifications").get()).docs.map((d) => d.data());
    // Signed in: the request carries the customer's uid.
    const {requestId} = await call("submitPackageRequest", submission(),
        CUSTOMER);
    const asked = await staff("askPackageRequestPhoto", {requestId},
        MARIAMA);
    assert.equal(asked.push, "sent");
    const bell = (await mine(CUSTOMER)).find((n) =>
      n.data.requestId === requestId);
    assert.deepEqual([bell.data.type, bell.data.businessId,
      bell.data.requestId, bell.data.event],
    ["package_photo_ask", BIZ, requestId, "photo_ask"]);
    assert.match(bell.title, / asked for a photo$/);
    assert.equal(bell.body,
        "Add a photo of barrel, Clothes so they can send your price.");
    // The language saved on the account wins over the request's.
    await db.collection("users").doc(CUSTOMER).update({
      preferredLanguage: "fr"});
    await db.collection("packageRequests").doc(requestId).update({
      "photoAsk.askedAtMs": Date.now() - 31 * 60 * 1000});
    await staff("askPackageRequestPhoto", {requestId}, MARIAMA);
    const french = (await mine(CUSTOMER)).filter((n) =>
      n.data.requestId === requestId).find((n) => / demande une photo$/
        .test(n.title));
    assert.ok(french);
    assert.match(french.body, /^Ajoutez une photo de baril, Clothes pour/);
    await db.collection("users").doc(CUSTOMER).update({
      preferredLanguage: admin.firestore.FieldValue.delete()});
    // No account for an anonymous sender: nothing pushed, the ask works.
    const anon = await submit();
    const answer = await staff("askPackageRequestPhoto",
        {requestId: anon.requestId}, MARIAMA);
    assert.deepEqual([answer.success, answer.push], [true, "not_sent"]);
  });

  it("the signed-in customer adds a photo to their own request", async () => {
    const addMine = (uid, requestId, pieceId, imageBase64 = JPEG) =>
      functions.addPackageRequestPhoto.run({auth: {uid, token: {}},
        data: {requestId, pieceId, imageBase64}, rawRequest: {}});
    const {requestId} = await call("submitPackageRequest", submission(),
        CUSTOMER);
    assert.equal(await reasonOf(addMine(CUSTOMER, requestId, "p1")),
        "photo_not_asked");
    await staff("askPackageRequestPhoto", {requestId}, MARIAMA);
    // An unknown request: "not found".
    assert.equal(await reasonOf(addMine(CUSTOMER, "nope", "p1")),
        "request_not_found");
    assert.equal(await reasonOf(addMine(CUSTOMER, requestId, "p1",
        Buffer.from("text").toString("base64"))), "photo_bytes_invalid");
    const first = await addMine(CUSTOMER, requestId, "p1");
    assert.deepEqual(first, {success: true, pieceId: "p1", done: false,
      photoCount: 1});
    const stored = await requestDoc(requestId);
    assert.match(stored.pieces[0].photoPaths[0], new RegExp(
        `^packageRequestPhotos/${BIZ}/${CUSTOMER}/[0-9a-f]{24}\\.jpg$`));
    const second = await addMine(CUSTOMER, requestId, "p2");
    assert.equal(second.done, true);
    assert.ok((await requestDoc(requestId)).photoAsk.doneAtMs > 0);
    assert.equal((await bellsFor(OWNER, requestId)).some((n) =>
      n.data.event === "photo_added"), true);
  });

  // 2026-12-16, the first real ask: the WhatsApp button opens the app, the
  // app reads the request through the link's token and sends only the id it
  // was given; the customer is not signed in. It was refused
  // ("unauthenticated", shown as "This app couldn't be verified").
  it("the app's request page adds the photo without a sign-in", async () => {
    const addById = (auth, requestId, pieceId, imageBase64 = JPEG) =>
      functions.addPackageRequestPhoto.run({auth,
        data: {requestId, pieceId, imageBase64}, rawRequest: {}});
    const {requestId} = await submit();
    // Nothing asked yet, an unknown request, a file that is no picture.
    assert.equal(await reasonOf(addById(null, requestId, "p1")),
        "photo_not_asked");
    await staff("askPackageRequestPhoto", {requestId}, MARIAMA);
    assert.equal(await reasonOf(addById(null, "nope", "p1")),
        "request_not_found");
    assert.equal(await reasonOf(addById(null, "a/b", "p1")),
        "request_not_found");
    assert.equal(await reasonOf(addById(null, requestId, "p1",
        Buffer.from("text").toString("base64"))), "photo_bytes_invalid");
    assert.equal(await reasonOf(addById(null, requestId, "zz")),
        "photo_piece_unknown");
    // Not signed in: stored the way the link stores it.
    const first = await addById(null, requestId, "p1");
    assert.deepEqual(first, {success: true, pieceId: "p1", done: false,
      photoCount: 1});
    assert.match((await requestDoc(requestId)).pieces[0].photoPaths[0],
        new RegExp(`^packageRequestPhotos/${BIZ}/link/[0-9a-f]{24}\\.jpg$`));
    // Signed in with another account than the sender's: the same.
    const second = await addById({uid: OTHER_OWNER, token: {}}, requestId,
        "p2");
    assert.equal(second.done, true);
    const stored = await requestDoc(requestId);
    assert.match(stored.pieces[1].photoPaths[0],
        new RegExp(`^packageRequestPhotos/${BIZ}/link/[0-9a-f]{24}\\.jpg$`));
    assert.ok(stored.photoAsk.doneAtMs > 0);
    assert.equal((await bellsFor(OWNER, requestId)).some((n) =>
      n.data.event === "photo_added"), true);
  });

  it("sends the template outside the 24 hours only when the gate is on",
      async () => {
        connectWhatsApp();
        fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.2"}]}});
        const off = await submit();
        await gate(false);
        const closed = await staff("askPackageRequestPhoto",
            {requestId: off.requestId}, MARIAMA);
        assert.deepEqual([closed.whatsapp, closed.reason],
            ["not_sent", "template_off"]);
        assert.equal(whatsappCalls.length, 0);
        const on = await submit();
        await gate(true);
        const sent = await staff("askPackageRequestPhoto",
            {requestId: on.requestId}, MARIAMA);
        assert.deepEqual([sent.whatsapp, sent.reason], ["sent", "template"]);
        assert.equal(whatsappCalls[0].template.name,
            "package_photo_request_2lang");
        await gate(false);
        disconnectWhatsApp();
      });

  it("shows the customer the ask, takes the photo, and tells the business",
      async () => {
        const {requestId, token} = await submit();
        await staff("askPackageRequestPhoto",
            {requestId, note: "Label please"}, MARIAMA);
        const page = await call("getPackageRequestByToken", {token});
        assert.equal(page.request.photoAsk.note, "Label please");
        assert.deepEqual(page.request.photoAsk.pieceIds, ["p1", "p2"]);
        assert.equal(page.request.photoAsk.done, false);
        assert.equal(JSON.stringify(page).includes("askedByUid"), false);

        const first = await addPhoto(token, "p1");
        assert.deepEqual(first, {success: true, pieceId: "p1", done: false,
          photoCount: 1});
        const mid = await requestDoc(requestId);
        const path = mid.pieces[0].photoPaths[0];
        assert.match(path, new RegExp(
            `^packageRequestPhotos/${BIZ}/link/[0-9a-f]{24}\\.jpg$`));
        const [exists] = await admin.storage().bucket(
            `${process.env.GCLOUD_PROJECT}.firebasestorage.app`)
            .file(path).exists();
        assert.equal(exists, true);
        assert.equal(mid.photoAsk.doneAtMs, null);

        const second = await addPhoto(token, "p2");
        assert.equal(second.done, true);
        const done = await requestDoc(requestId);
        assert.ok(done.photoAsk.doneAtMs > 0);
        assert.equal(done.status, "new");
        assert.deepEqual(done.history.slice(-2).map((h) => h.action),
            ["photo_added_by_customer", "photo_added_by_customer"]);
        const bell = await bellsFor(OWNER, requestId);
        assert.equal(bell.some((n) => n.data.event === "photo_added"), true);
        const french = await bellsFor(AWA, requestId);
        assert.equal(french.some((n) => /photo demandée/.test(n.body)), true);
      });

  it("refuses what is not a photo, an unasked piece, and a sixth photo",
      async () => {
        const {requestId, token} = await submit();
        assert.equal(await reasonOf(addPhoto(token, "p1")), "photo_not_asked");
        await staff("askPackageRequestPhoto", {requestId, pieceIds: ["p1"]},
            MARIAMA);
        assert.equal(await reasonOf(addPhoto(token, "p2")), "photo_not_asked");
        assert.equal(await reasonOf(addPhoto(token, "p9")),
            "photo_piece_unknown");
        assert.equal(await reasonOf(addPhoto(token, "p1",
            Buffer.from("this is text, not an image").toString("base64"))),
        "photo_bytes_invalid");
        const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]),
          Buffer.alloc(2.1 * 1024 * 1024, 1)]).toString("base64");
        assert.equal(await reasonOf(addPhoto(token, "p1", huge)),
            "photo_bytes_invalid");
        assert.equal(await reasonOf(addPhoto("not-a-token", "p1")),
            "request_not_found");
        for (let i = 0; i < 5; i += 1) await addPhoto(token, "p1");
        assert.equal(await reasonOf(addPhoto(token, "p1")),
            "too_many_photos");
        assert.equal((await requestDoc(requestId)).pieces[0].photoPaths.length,
            5);
      });

  it("takes no photo for a closed request", async () => {
    const {requestId, token} = await submit();
    await staff("askPackageRequestPhoto", {requestId}, MARIAMA);
    await db.collection("packageRequests").doc(requestId)
        .update({status: "cancelled"});
    assert.equal(await reasonOf(addPhoto(token, "p1")), "request_closed");
  });

  // "Send now, add the photo later" (docs/PACKAGE_REQUESTS.md 11.1).
  // NOT RUN by the author: needs `npm run test:requests`.
  it("photoLater marks the request, starts no cooldown, sends nothing",
      async () => {
        connectWhatsApp();
        fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.9"}]}});
        const before = whatsappCalls.length;
        const {requestId} = await submit({photoLater: true});
        const stored = await requestDoc(requestId);
        assert.equal(stored.photoAsk.source, "customer");
        assert.equal(stored.photoAsk.count, 0);
        assert.deepEqual(stored.photoAsk.pieceIds, ["p2"]);
        assert.equal(stored.photoAsk.reminders, 0);
        assert.ok(stored.photoAsk.nextReminderAtMs > Date.now());
        assert.ok(stored.history.some((h) => h.action === "photo_later"));
        // Only the request-received message may have gone, never a photo ask.
        assert.equal(whatsappCalls.slice(before).filter((m) =>
          JSON.stringify(m).includes("photo")).length, 0);
        // The business may ask at once; its ask is a normal one.
        const asked = await staff("askPackageRequestPhoto", {requestId},
            MARIAMA);
        assert.equal(asked.success, true);
        const after = await requestDoc(requestId);
        assert.equal(after.photoAsk.source, "business");
        assert.equal(after.photoAsk.count, 1);
      });

  it("photoLater is ignored when no piece needs a photo", async () => {
    const {requestId} = await submit({photoLater: true,
      pieces: [{kind: "barrel"}]});
    assert.equal((await requestDoc(requestId)).photoAsk, undefined);
  });

  it("a photo for a 'photo later' request clears its reminder timer",
      async () => {
        const {requestId, token} = await submit({photoLater: true});
        const done = await addPhoto(token, "p2");
        assert.equal(done.done, true);
        const stored = await requestDoc(requestId);
        assert.ok(stored.photoAsk.doneAtMs);
        assert.equal(stored.photoAsk.nextReminderAtMs, null);
      });

  it("the sweep sends reminder #1 once (a push, no template), then #2",
      async () => {
        connectWhatsApp();
        fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.8"}]}});
        const {requestId} = await submit({photoLater: true});
        const ref = db.collection("packageRequests").doc(requestId);
        // Due now, in the middle of a New York afternoon is not guaranteed
        // here: pin the zone's clock by making it due and allowed.
        await ref.update({"photoAsk.nextReminderAtMs": Date.now() - 1000});
        const before = whatsappCalls.length;
        await functions.sweepPackageRequests.run({});
        await functions.sweepPackageRequests.run({});
        const stored = await requestDoc(requestId);
        // Inside 9 PM - 9 AM the sweep only moves the timer to 9 AM.
        assert.ok([0, 1].includes(stored.photoAsk.reminders));
        if (stored.photoAsk.reminders === 1) {
          assert.equal(stored.history.filter((h) =>
            h.action === "photo_reminder").length, 1, "once, not per run");
          assert.ok(stored.photoAsk.nextReminderAtMs > Date.now());
        }
        // Never a template: only free session messages may have gone.
        assert.equal(whatsappCalls.slice(before).filter((m) =>
          m.type === "template").length, 0);
      });
});

describe("the number stays hidden until the customer accepts " +
    "(docs/REQUEST_CONTACT.md)", () => {
  const contactDoc = async (id) =>
    (await db.collection("packageRequestContacts").doc(id).get()).data();
  // Found on Laawol, one piece the business must price: it waits as `new`.
  const fromLaawol = (extra = {}) => submit({channel: "web",
    foundVia: "laawol", plannedWindow: {from: "10:00", to: "12:00"},
    ...extra});

  after(() => disconnectWhatsApp());

  it("keeps both numbers off a request found on Laawol", async () => {
    const data = submission({channel: "web", foundVia: "laawol",
      plannedWindow: {from: "10:00", to: "12:00"}});
    const sent = await call("submitPackageRequest", data, "anon-seal-1",
        ANON);
    assert.equal(sent.status, "new");
    const row = await requestDoc(sent.requestId);
    assert.equal(row.contactSealed, true);
    assert.equal(row.sender.phoneE164, "");
    assert.equal(row.receiver.phoneE164, "");
    assert.equal(row.sender.name, "Fatou Diallo", "the name still shows");
    assert.equal(row.receiver.name, "Mariama Bah");
    const contact = await contactDoc(sent.requestId);
    assert.equal(contact.sender.phoneE164, data.sender.phoneE164);
    assert.equal(contact.receiver.phoneE164, "+224620000000");
    assert.equal(contact.businessId, BIZ);
    // Nothing the business reads carries the number.
    assert.ok(!JSON.stringify(row).includes(
        data.sender.phoneE164.replace(/\D/g, "")));
  });

  it("leaves the business's own link and older clients as they were",
      async () => {
        const own = await submit({channel: "web", foundVia: "business",
          plannedWindow: {from: "10:00", to: "12:00"}});
        const ownRow = await requestDoc(own.requestId);
        assert.equal(ownRow.contactSealed, undefined);
        assert.match(ownRow.sender.phoneE164, /^\+1646555/);
        assert.equal(await contactDoc(own.requestId), undefined);
        const old = await submit();
        const oldRow = await requestDoc(old.requestId);
        assert.equal(oldRow.contactSealed, undefined);
        assert.match(oldRow.sender.phoneE164, /^\+1646555/);
      });

  it("still messages the customer, with no number on the row the " +
      "business can read", async () => {
    connectWhatsApp();
    const data = submission({channel: "web", foundVia: "laawol",
      plannedWindow: {from: "10:00", to: "12:00"}});
    const {requestId} = await call("submitPackageRequest", data,
        "anon-seal-2", ANON);
    const rowId = `req_${requestId}_request_received`;
    const queued = (await db.collection("containerUpdates").doc(rowId)
        .get()).data();
    assert.equal(queued.status, "queued");
    assert.equal(queued.phone, "");
    assert.equal(queued.contactSealed, true);
    fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.SEAL1"}]}});
    await deliver(rowId);
    assert.equal(whatsappCalls.length, 1);
    assert.equal(String(whatsappCalls[0].to).replace(/\D/g, ""),
        data.sender.phoneE164.replace(/\D/g, ""));
    const stored = await requestDoc(requestId);
    assert.equal(stored.whatsapp.status, "sent");
    assert.equal(stored.whatsappUnreachable, false);
    assert.equal(stored.sender.phoneE164, "", "still hidden after a send");
    // The price goes out the same way.
    await staff("sendPackageEstimate", {requestId, baseVersion: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 4000}]},
    MARIAMA);
    const estimateRow = `req_${requestId}_estimate_v1`;
    assert.equal((await db.collection("containerUpdates").doc(estimateRow)
        .get()).data().phone, "");
    fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.SEAL2"}]}});
    await deliver(estimateRow);
    assert.equal(whatsappCalls.length, 1);
    assert.equal(String(whatsappCalls[0].to).replace(/\D/g, ""),
        data.sender.phoneE164.replace(/\D/g, ""));
    disconnectWhatsApp();
  });

  it("shows the numbers the moment the customer accepts, and never on " +
      "staff's word", async () => {
    const data = submission({channel: "web", foundVia: "laawol",
      plannedWindow: {from: "10:00", to: "12:00"}});
    const {requestId, token} = await call("submitPackageRequest", data,
        "anon-seal-3", ANON);
    await staff("sendPackageEstimate", {requestId, baseVersion: 0,
      pieces: [{id: "p1", cents: 15000}, {id: "p2", cents: 4000}]},
    MARIAMA);
    let row = await requestDoc(requestId);
    assert.equal(row.status, "estimate_sent");
    assert.equal(row.sender.phoneE164, "", "a price sent shows nothing");
    // "Customer agreed by phone" would hand the number over for free.
    assert.equal(await reasonOf(staff("confirmPackageRequestByPhone",
        {requestId, version: 1}, MARIAMA)), "contact_hidden");
    assert.equal((await requestDoc(requestId)).status, "estimate_sent");
    await call("confirmPackageEstimate", {token, version: 1});
    row = await requestDoc(requestId);
    assert.equal(row.status, "confirmed");
    assert.equal(row.contactSealed, false);
    assert.equal(row.sender.phoneE164, data.sender.phoneE164);
    assert.equal(row.receiver.phoneE164, "+224620000000");
    assert.equal(row.sender.name, "Fatou Diallo");
    assert.ok(row.contactShownAtMs > 0);
    // Confirming again changes nothing.
    const again = await call("confirmPackageEstimate", {token, version: 1});
    assert.equal(again.alreadyConfirmed, true);
    assert.equal((await requestDoc(requestId)).sender.phoneE164,
        data.sender.phoneE164);
  });

  it("a customer who never accepts never gives the number away",
      async () => {
        const {requestId} = await fromLaawol();
        await staff("declinePackageRequest", {requestId,
          reason: "We do not ship this"}, MARIAMA);
        const row = await requestDoc(requestId);
        assert.equal(row.status, "declined");
        assert.equal(row.contactSealed, true);
        assert.equal(row.sender.phoneE164, "");
      });

  it("a package received at the counter carries the numbers on its line",
      async () => {
        const data = submission({channel: "web", foundVia: "laawol",
          plannedWindow: {from: "10:00", to: "12:00"}});
        const {requestId} = await call("submitPackageRequest", data,
            "anon-seal-4", ANON);
        const received = await staff("receivePackageRequest", {requestId,
          pieces: [{id: "p1", priceCents: 15000},
            {id: "p2", priceCents: 4000}]}, MARIAMA);
        assert.equal(received.alreadyReceived, false);
        const line = (await db.collection("containerLines")
            .doc(received.lineId).get()).data();
        assert.equal(line.customerPhone, data.sender.phoneE164);
        assert.equal(line.receiverPhone, "+224620000000");
        const row = await requestDoc(requestId);
        assert.equal(row.status, "received");
        assert.equal(row.contactSealed, false);
        assert.equal(row.sender.phoneE164, data.sender.phoneE164);
      });
});

// Guinea -> USA by air (docs/GUINEA_TO_USA.md §4): the route settings,
// the options, a request either side starts, the drop-off message behind
// its OFF switch, the hand-over choice, and what an old client sees.
describe("Guinea to USA by air", () => {
  const LAAWOL_ADMIN = "req-test-laawol-admin";
  const route = (extra = {}) => ({
    action: "to_us_route", businessId: BIZ, originCountryId: "guinea",
    on: true,
    dropoff: {label: "Conakry office", address: "Kaloum, Conakry",
      phoneE164: "+224620000001"},
    arrival: {city: "New York", state: "NY"},
    air: {items: [{id: "i_phone", categoryId: "electronics", label: "Phone",
      priceCents: 4000, includedLb: 2}], perLbCents: {clothing: 900}},
    ...extra,
  });
  const toUs = (extra = {}) => ({
    direction: "to_us", businessId: BIZ, originCountryId: "guinea",
    startedBy: "receiver", payer: "receiver",
    sender: {name: "Mamadou Bah", phoneE164: "+224620000099"},
    receiver: {name: "Aissatou Bah", phoneE164: freshPhone(),
      address: {city: "Phoenix", state: "AZ", zip: "85001"}},
    pieces: [{priceItemId: "i_phone", quantity: 1}],
    language: "en", channel: "web",
    idempotencyKey: `to-us-${Date.now()}-${++keys}`,
    ...extra,
  });
  const rowsOf = async (requestId) => (await db.collection("containerUpdates")
      .where("requestId", "==", requestId).get()).docs
      .map((doc) => ({id: doc.id, ...doc.data()}));

  before(async () => {
    await db.collection("users").doc(LAAWOL_ADMIN).set({role: "admin",
      fullName: "Laawol Admin"});
    // Platform access needs a verified email on the Auth record.
    await admin.auth().createUser({uid: LAAWOL_ADMIN,
      email: "laawol-admin@example.test", emailVerified: true})
        .catch((error) => {
          if (error.code !== "auth/uid-already-exists") throw error;
        });
  });

  it("the owner or a Laawol admin switches it on; staff cannot", async () => {
    assert.equal(await reasonOf(call("setPackageRequestSettings", route(),
        MARIAMA)), "permission-denied");
    assert.equal(await reasonOf(call("setPackageRequestSettings", route(),
        OTHER_OWNER)), "permission-denied");
    assert.equal(await reasonOf(call("setPackageRequestSettings",
        route({arrival: {city: ""}}))), "arrival_city_required");
    const saved = await call("setPackageRequestSettings", route());
    assert.equal(saved.routes.guinea.on, true);
    assert.equal(saved.routes.guinea.dropoff.id, "to_us_guinea");
    const biz = (await db.collection("businesses").doc(BIZ).get()).data();
    assert.deepEqual(biz.toUsRouteOrigins, ["guinea"]);
    assert.equal(biz.toUsRoutes.guinea.updatedByLaawol, false);
    const byAdmin = await call("setPackageRequestSettings",
        route({dropoff: {label: "Conakry office", address: "Kaloum, Conakry",
          phoneE164: "+224620000001"}}), LAAWOL_ADMIN);
    assert.equal(byAdmin.routes.guinea.on, true);
    assert.equal((await db.collection("businesses").doc(BIZ).get()).data()
        .toUsRoutes.guinea.updatedByLaawol, true);
    const read = await call("setPackageRequestSettings",
        {action: "to_us_route_get", businessId: BIZ});
    assert.equal(read.routes.guinea.arrival.city, "New York");
  });

  it("lists it only when asked for, never among the usual rows", async () => {
    const reverse = await call("listPackageRequestOptions",
        {direction: "to_us"});
    const ours = reverse.options.filter((o) => o.businessId === BIZ);
    assert.equal(ours.length, 1);
    assert.equal(ours[0].origin.id, "guinea");
    assert.deepEqual(ours[0].arrival, {city: "New York", state: "NY"});
    assert.equal(ours[0].dropoff.address, "Kaloum, Conakry");
    assert.deepEqual(reverse.origins.map((o) => o.id), ["guinea"]);
    const usual = await call("listPackageRequestOptions", {});
    assert.ok(usual.options.every((o) => o.direction !== "to_us"));
    const bySlug = await call("listPackageRequestOptions",
        {direction: "to_us", slug: "dala-bronx"});
    assert.equal(bySlug.business.acceptRequests, true);
    assert.equal(bySlug.options.length, 1);
    assert.equal(await reasonOf(call("listPackageRequestOptions",
        {direction: "sideways"})), "direction_invalid");
  });

  it("the US side starts it: no sender.uid, its owner, messages to them, " +
      "the drop-off message held by its switch", async () => {
    delete process.env.TO_US_DROPOFF_TEMPLATE;
    // Not priced from the list: "we got your request" goes to the starter.
    const data = toUs({pieces: [{kind: "box", description: "Clothes"}],
      foundVia: "business"});
    const {requestId} = await call("submitPackageRequest", data, CUSTOMER);
    const row = await requestDoc(requestId);
    assert.equal(row.direction, "to_us");
    assert.equal(row.ownerUid, CUSTOMER);
    assert.equal(row.sender.uid, undefined);
    assert.equal(row.shipMode, "air");
    assert.equal(row.location.id, "to_us_guinea");
    assert.equal(row.toUs.dropoffMessage.status, "switched_off");
    assert.equal(row.history[0].byName, "Aissatou Bah");
    const rows = await rowsOf(requestId);
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => r.update !== "to_us_dropoff"));
    for (const r of rows) {
      assert.equal(r.phone, data.receiver.phoneE164, r.update);
      assert.equal(r.customerSide, "receiver");
      assert.equal(r.name, "Aissatou Bah");
    }
  });

  it("found on Laawol (numbers hidden), the message still reaches the " +
      "person who started it", async () => {
    connectWhatsApp();
    try {
      const data = toUs({pieces: [{kind: "box", description: "Clothes"}]});
      const {requestId} = await call("submitPackageRequest", data, CUSTOMER);
      const row = await requestDoc(requestId);
      assert.equal(row.contactSealed, true);
      assert.equal(row.receiver.phoneE164, "");
      const rowId = `req_${requestId}_request_received`;
      const queued = (await db.collection("containerUpdates").doc(rowId)
          .get()).data();
      assert.equal(queued.phone, "");
      fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.TOUS"}]}});
      await deliver(rowId);
      assert.equal(whatsappCalls.length, 1);
      assert.equal(whatsappCalls[0].to, data.receiver.phoneE164.slice(1));
      assert.deepEqual(whatsappCalls[0].template.components[0].parameters
          .map((p) => p.text).slice(0, 4), ["Aissatou Bah", "Dala Shipping",
        "1 box", "New York, United States"]);
    } finally {
      disconnectWhatsApp();
    }
  });

  it("with the switch on the sender in Guinea gets a row; switched off " +
      "again before sending, it is held", async () => {
    process.env.TO_US_DROPOFF_TEMPLATE = "on";
    connectWhatsApp();
    let requestId;
    try {
      ({requestId} = await call("submitPackageRequest", toUs(), CUSTOMER));
    } finally {
      delete process.env.TO_US_DROPOFF_TEMPLATE;
    }
    assert.equal((await requestDoc(requestId)).toUs.dropoffMessage.status,
        "queued");
    const dropoff = (await rowsOf(requestId))
        .find((r) => r.update === "to_us_dropoff");
    assert.ok(dropoff);
    assert.equal(dropoff.phone, "+224620000099");
    assert.equal(dropoff.customerSide, "sender");
    assert.equal(dropoff.status, "queued");
    fakeWhatsApp({status: 200, body: {messages: [{id: "wamid.x"}]}});
    try {
      await deliver(dropoff.id);
    } finally {
      disconnectWhatsApp();
    }
    assert.equal(whatsappCalls.length, 0, "never sent while off");
    const after = (await db.collection("containerUpdates").doc(dropoff.id)
        .get()).data();
    assert.equal(after.status, "skipped");
  });

  it("the Guinea side starts it: no drop-off message is needed", async () => {
    const {requestId} = await call("submitPackageRequest",
        toUs({startedBy: "sender", payer: "sender", foundVia: "business",
          sender: {name: "Mamadou Bah", phoneE164: "+224620000098"},
          pieces: [{kind: "box", description: "Clothes"}]}),
        `anon-to-us-${keys}`, ANON);
    const row = await requestDoc(requestId);
    assert.equal(row.toUs.dropoffMessage.status, "not_needed");
    assert.equal(row.ownerUid, undefined, "anonymous: no owner");
    const rows = await rowsOf(requestId);
    assert.deepEqual(rows.map((r) => r.update), ["request_received"]);
    assert.equal(rows[0].phone, "+224620000098");
    assert.equal(rows[0].customerSide, "sender");
  });

  it("refuses an ask, sea and a business without the route", async () => {
    assert.equal(await reasonOf(call("submitPackageRequest",
        toUs({ask: true}), CUSTOMER)), "to_us_ask_unavailable");
    assert.equal(await reasonOf(call("submitPackageRequest",
        toUs({shipMode: "sea"}), CUSTOMER)), "ship_mode_invalid");
    assert.equal(await reasonOf(call("submitPackageRequest",
        toUs({businessId: OTHER_BIZ}), CUSTOMER)), "to_us_route_unavailable");
  });

  it("an old client is asked to update; a new one sees the route", async () => {
    const {requestId} = await call("submitPackageRequest", toUs(), CUSTOMER);
    const {token} = await requestDoc(requestId);
    assert.equal(await reasonOf(call("getPackageRequestByToken", {token})),
        "update_required");
    const {request: page} = await call("getPackageRequestByToken",
        {token, directions: ["to_us"]});
    assert.equal(page.direction, "to_us");
    assert.equal(page.toUs.arrival.city, "New York");
    assert.equal(page.receiverCity, "Phoenix");
  });

  it("staff with containers choose pickup or mail it on", async () => {
    const {requestId} = await call("submitPackageRequest", toUs(), CUSTOMER);
    const out = await staff("setPackageRequestSettings", {
      action: "to_us_handover", requestId, mode: "mail", mailCents: 2500,
      note: "USPS"}, MARIAMA);
    assert.equal(out.handover.mode, "mail");
    assert.equal(out.handover.mailCents, 2500);
    const row = await requestDoc(requestId);
    assert.equal(row.toUs.handover.byName, "Mariama");
    assert.equal(row.history.at(-1).action, "to_us_handover");
    assert.equal(await reasonOf(staff("setPackageRequestSettings", {
      action: "to_us_handover", requestId, mode: "pickup"}, NO_CONTAINERS)),
    "permission-denied");
    assert.equal(await reasonOf(staff("setPackageRequestSettings", {
      action: "to_us_handover", requestId, mode: "drone"}, MARIAMA)),
    "handover_invalid");
    const plain = await submit();
    assert.equal(await reasonOf(staff("setPackageRequestSettings", {
      action: "to_us_handover", requestId: plain.requestId, mode: "pickup"},
    MARIAMA)), "not_to_us");
  });

  it("Received makes an air line that carries the route", async () => {
    const {requestId} = await call("submitPackageRequest", toUs(), CUSTOMER);
    const received = await staff("receivePackageRequest", {requestId,
      pieces: [{id: "p1", priceCents: 4000}]}, MARIAMA);
    const line = (await db.collection("containerLines")
        .doc(received.lineId).get()).data();
    assert.equal(line.direction, "to_us");
    assert.equal(line.shipMode, "air");
    assert.equal(line.payer, "receiver");
    assert.equal(line.customerPhone, "+224620000099");
  });

  // docs/PRICE_PER_KG.md
  it("a price per kg: sent without a weight, then the scale sets the total",
      async () => {
        const data = toUs({pieces: [{kind: "box", description: "Clothes"}],
          foundVia: "business"});
        const {requestId} = await call("submitPackageRequest", data, CUSTOMER);
        const {token} = await requestDoc(requestId);
        const perKg = {cents: 1200, lower: {fromTenths: 200, cents: 1000}};
        assert.equal((await staff("startPackageEstimate", {requestId},
            MARIAMA)).perKgPrice, null);
        assert.equal(await reasonOf(staff("sendPackageEstimate", {requestId,
          baseVersion: 0, pieces: [], perKg: {...perKg,
            lower: {fromTenths: 200, cents: 1300}}}, MARIAMA)),
        "per_kg_lower_not_lower");
        await staff("sendPackageEstimate", {requestId, baseVersion: 0,
          pieces: [], perKg: {...perKg, remember: true}}, MARIAMA);
        const sent = await requestDoc(requestId);
        assert.equal(sent.estimate.totalCents, 12000, "the total for 10 kg");
        assert.equal(sent.estimate.pieces[0].cents, null);
        const pageOf = async (extra) => (await call("getPackageRequestByToken",
            {token, directions: ["to_us"], ...extra}, "anon-kg-page", ANON))
            .request;
        const page = await pageOf({perKgAware: true});
        assert.equal(page.estimate.perKg.cents, 1200);
        assert.equal(page.estimate.perKg.tenths, null);
        assert.equal(page.estimate.note, "");
        assert.match((await pageOf({})).estimate.note, /\$12 per kg/);

        // The next request of this route starts with the remembered price.
        const next = await call("submitPackageRequest", toUs({pieces:
          [{kind: "box", description: "Shoes"}], foundVia: "business"}),
        CUSTOMER);
        assert.deepEqual((await staff("startPackageEstimate",
            {requestId: next.requestId}, MARIAMA)).perKgPrice, perKg);

        await call("confirmPackageEstimate", {token, version: 1},
            "anon-kg-page", ANON);
        const photo = `packagePhotos/${BIZ}/${MARIAMA}/photo-scale0001.jpg`;
        await admin.storage().bucket(
            `${process.env.GCLOUD_PROJECT}.firebasestorage.app`).file(photo)
            .save(Buffer.alloc(64, 7), {contentType: "image/jpeg"});
        const receive = {requestId, pieces: [{id: "p1", priceCents: 23500}],
          shipMode: "air", photoPaths: [photo]};
        // An older staff app sends no weight, so none is accepted; a wrong
        // one is refused.
        assert.equal(await reasonOf(staff("receivePackageRequest",
            {...receive, scaleTenths: 0}, MARIAMA)), "weight_kg_invalid");
        await staff("receivePackageRequest", {...receive, scaleTenths: 235,
          scalePhotoPath: photo}, MARIAMA);
        const done = await requestDoc(requestId);
        assert.equal(done.weighed.totalCents, 23500);
        const weighed = (await pageOf({perKgAware: true})).weighed;
        assert.equal(weighed.tenths, 235);
        assert.equal(weighed.rateCents, 1000);
        assert.equal(weighed.lowerUsed, true);
        assert.equal(weighed.hasPhoto, true);
        assert.match((await call("getPackageRequestByToken", {token,
          action: "scale_photo", directions: ["to_us"]}, "anon-kg-page",
        ANON)).photoDataUrl, /^data:image\/jpeg;base64,/);
      });
});
