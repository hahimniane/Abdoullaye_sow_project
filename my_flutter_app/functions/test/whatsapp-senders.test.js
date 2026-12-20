/* eslint-disable max-len */
"use strict";

const assert = require("node:assert/strict");
const {beforeEach, describe, it} = require("node:test");

const senders = require("../whatsapp_senders");
const wa = require("../whatsapp_inbox");
const {createWhatsAppConversations} = require("../whatsapp_conversations");
const {planChange} = require("../scripts/set-business-whatsapp-sender");

// Per-business WhatsApp numbers (docs/WHATSAPP_BUSINESS_NUMBERS.md): which
// number sends, whose 24-hour window counts, where an inbound message goes,
// and that nothing changes while no business has a sender. Firestore is a
// small in-memory fake; Meta is a recording `send`.

const MAIN = "1475234702329161";
const NENSONA_NUMBER = "1555000111222";
const KEREN_NUMBER = "1555000333444";
const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 19, 15, 0, 0);

// --- A tiny in-memory Firestore -------------------------------------------
const DELETE = Symbol("delete");
const FV = {
  serverTimestamp: () => ({__fv: "ts"}),
  increment: (n) => ({__fv: "inc", n}),
  delete: () => DELETE,
};

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === "object") {
    if (typeof value.toMillis === "function") return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clone(v)]));
  }
  return value;
}

function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function applyValue(prev, value) {
  if (value === DELETE) return undefined;
  if (value && value.__fv === "ts") return {__ts: true};
  if (value && value.__fv === "inc") return (Number(prev) || 0) + value.n;
  return value;
}

function mergeInto(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === "object" && !Array.isArray(value) &&
        !value.__fv && !value.__ts && typeof value.toMillis !== "function") {
      target[key] = mergeInto(
          typeof target[key] === "object" && target[key] && !target[key].__ts ? target[key] : {}, value);
    } else {
      const next = applyValue(target[key], value);
      if (next === undefined) delete target[key]; else target[key] = next;
    }
  }
  return target;
}

function fakeDb() {
  const store = new Map(); // path -> data
  let autoId = 0;
  const docRef = (path) => ({
    path,
    id: path.split("/").pop(),
    async get() {
      const data = store.get(path);
      return {exists: data !== undefined, id: path.split("/").pop(), ref: docRef(path), data: () => (data === undefined ? undefined : clone(data))};
    },
    async set(data, opts) {
      write(path, data, opts);
    },
    async create(data) {
      if (store.has(path)) throw Object.assign(new Error("already exists"), {code: 6});
      write(path, data);
    },
    async update(data) {
      const cur = store.get(path);
      if (cur === undefined) throw new Error("not found");
      const next = clone(cur);
      for (const [k, v] of Object.entries(data)) {
        const parts = k.split(".");
        let o = next;
        for (const p of parts.slice(0, -1)) o = (o[p] = o[p] || {});
        const val = applyValue(o[parts.at(-1)], v);
        if (val === undefined) delete o[parts.at(-1)]; else o[parts.at(-1)] = val;
      }
      store.set(path, next);
    },
    async delete() {
      store.delete(path);
    },
    collection: (name) => collection(`${path}/${name}`),
  });
  function write(path, data, opts) {
    if (opts && opts.merge) {
      store.set(path, mergeInto(clone(store.get(path) || {}), data));
    } else {
      store.set(path, mergeInto({}, data));
    }
  }
  const collection = (name) => {
    const filters = [];
    let max = Infinity;
    const query = {
      doc: (id) => docRef(`${name}/${id || `auto${++autoId}`}`),
      where(field, op, value) {
        filters.push({field, op, value});
        return query;
      },
      orderBy: () => query,
      limit(n) {
        max = n;
        return query;
      },
      async get() {
        const prefix = `${name}/`;
        const docs = [];
        for (const [path, data] of store) {
          if (!path.startsWith(prefix) || path.slice(prefix.length).includes("/")) continue;
          if (filters.every((f) => getPath(data, f.field) === f.value)) {
            docs.push({id: path.slice(prefix.length), ref: docRef(path), data: () => clone(data)});
          }
        }
        const sliced = docs.slice(0, max);
        return {docs: sliced, empty: sliced.length === 0};
      },
    };
    return query;
  };
  return {
    store,
    collection,
    doc: (path) => docRef(path),
    async runTransaction(fn) {
      return fn({
        get: (ref) => ref.get(),
        set: (ref, data, opts) => write(ref.path, data, opts),
        update: (ref, data) => ref.update(data),
      });
    },
    batch() {
      const ops = [];
      return {
        set: (ref, data, opts) => ops.push(() => write(ref.path, data, opts)),
        update: (ref, data) => ops.push(() => ref.update(data)),
        commit: async () => ops.forEach((op) => op()),
      };
    },
    seed(path, data) {
      store.set(path, clone(data));
    },
  };
}

// --- Fixture --------------------------------------------------------------
let db;
let clock;
let sent;
let service;
let flowOpened;
let lookup;

function build({withSenders = true} = {}) {
  db = fakeDb();
  clock = NOW;
  sent = [];
  flowOpened = [];
  lookup = senders.createWhatsAppSenders({db: () => db, now: () => clock});
  service = createWhatsAppConversations({
    db, bucket: null, FieldValue: FV, Timestamp: {fromMillis: (ms) => ({toMillis: () => ms, __ts: true})},
    logger: {warn() {}, error() {}, info() {}},
    now: () => clock,
    send: async (body, opts = {}) => {
      sent.push({body, from: String(opts.phoneNumberId || "")});
      return {ok: true, httpStatus: 200, messageId: `wamid.out.${sent.length}`, error: ""};
    },
    ...(withSenders ? {senders: lookup} : {}),
    notifyConversation: async () => {},
    shipmentQueries: () => [],
    fleetClaims: {handleInbound: async () => null},
    photoAsk: {attach: async () => null},
    packageFlow: {
      openRequest: () => null,
      open: async (args) => {
        flowOpened.push(args);
        return true;
      },
      completed: async () => {},
      slugFor: async () => "nensona",
    },
  });
}

function seedBusinesses({nensonaEnabled = true} = {}) {
  db.seed("businesses/nensona", {name: "Nensona", status: "approved", whatsappSender: {
    phoneNumberId: NENSONA_NUMBER, displayPhone: "+1 (914) 555-0100",
    displayName: "Nensona Shipping by Laawol", enabled: nensonaEnabled}});
  db.seed("businesses/keren", {name: "Keren", status: "approved", whatsappSender: {
    phoneNumberId: KEREN_NUMBER, displayPhone: "+1 (914) 555-0200",
    displayName: "Keren Auto Sales by Laawol", enabled: true}});
  db.seed("businesses/other", {name: "Other", status: "approved"});
  db.seed("appConfig/whatsappSenders", {byPhoneNumberId: {
    [NENSONA_NUMBER]: "nensona", [KEREN_NUMBER]: "keren"}});
}

function inbound({id, from = "+224621000001", text = "Bonjour", to = MAIN, at = clock}) {
  return {wamid: id, phoneNumberId: to, from, profileName: "Aissatou", timestampMs: at,
    type: "text", text, media: null, replyToWamid: "", buttonPayload: ""};
}

const caseId = (inbox, phone = "+224621000001") => wa.conversationId(inbox, phone);

beforeEach(() => build());

describe("senderFor", () => {
  it("is the main number (\"\") for every kind while no business has a sender", async () => {
    for (const kind of [...senders.BUSINESS_KINDS, ...senders.MARKETPLACE_KINDS, "unknown"]) {
      assert.equal(await lookup.senderFor({businessId: "nensona", kind}), "");
    }
    assert.equal(await lookup.senderFor({businessId: "", kind: "container_update"}), "");
  });

  it("gives an enabled business its number for the business's own record kinds", async () => {
    seedBusinesses();
    for (const kind of senders.BUSINESS_KINDS) {
      assert.equal(await lookup.senderFor({businessId: "nensona", kind}), NENSONA_NUMBER, kind);
      assert.equal(await lookup.senderFor({businessId: "keren", kind}), KEREN_NUMBER, kind);
    }
  });

  it("never moves a marketplace message off the main number", async () => {
    seedBusinesses();
    for (const kind of senders.MARKETPLACE_KINDS) {
      assert.equal(await lookup.senderFor({businessId: "nensona", kind}), "", kind);
    }
  });

  it("uses the main number for a business without a sender or with it switched off", async () => {
    seedBusinesses({nensonaEnabled: false});
    assert.equal(await lookup.senderFor({businessId: "nensona", kind: "container_update"}), "");
    assert.equal(await lookup.senderFor({businessId: "other", kind: "container_update"}), "");
    assert.equal(await lookup.senderFor({businessId: "keren", kind: "parking"}), KEREN_NUMBER);
  });

  it("trusts only a number the webhook map lists for that business", async () => {
    seedBusinesses();
    db.seed("appConfig/whatsappSenders", {byPhoneNumberId: {[NENSONA_NUMBER]: "keren", [KEREN_NUMBER]: "keren"}});
    assert.equal(await lookup.senderFor({businessId: "nensona", kind: "container_update"}), "");
  });

  it("uses the business document the caller already has, and caches the map for 5 minutes", async () => {
    seedBusinesses();
    const business = {whatsappSender: {phoneNumberId: NENSONA_NUMBER, displayPhone: "x", displayName: "y", enabled: true}};
    assert.equal(await lookup.senderFor({businessId: "nensona", kind: "container_update", business}), NENSONA_NUMBER);
    // The map is cached: removing it is not seen until the cache expires.
    db.store.delete("appConfig/whatsappSenders");
    assert.equal(await lookup.businessForPhoneNumberId(NENSONA_NUMBER), "nensona");
    clock += 5 * 60 * 1000 + 1;
    assert.equal(await lookup.businessForPhoneNumberId(NENSONA_NUMBER), "");
  });

  it("normalizes a stored sender", () => {
    assert.equal(senders.normalizeSender({phoneNumberId: "abc", enabled: true}), null);
    assert.equal(senders.normalizeSender(null), null);
    assert.equal(senders.normalizeSender({phoneNumberId: NENSONA_NUMBER, enabled: "yes"}).enabled, false);
  });
});

describe("the 24-hour window is per business number", () => {
  const contact = {lastInboundAtMs: NOW - 2 * HOUR, inboundByNumber: {[NENSONA_NUMBER]: NOW - 30 * HOUR}};

  it("reads the main number's time for the main number and the business number's for its own", () => {
    assert.equal(senders.lastInboundAtMs({contact, conv: {}, phoneNumberId: ""}), NOW - 2 * HOUR);
    assert.equal(senders.lastInboundAtMs({contact, conv: {}, phoneNumberId: NENSONA_NUMBER}), NOW - 30 * HOUR);
    assert.equal(senders.lastInboundAtMs({contact, conv: {}, phoneNumberId: KEREN_NUMBER}), 0);
  });

  it("a conversation's own time counts only for the number it lives on", () => {
    const conv = {viaPhoneNumberId: NENSONA_NUMBER, lastCustomerMessageAtMs: NOW - HOUR};
    assert.equal(senders.lastInboundAtMs({contact, conv, phoneNumberId: NENSONA_NUMBER}), NOW - HOUR);
    assert.equal(senders.lastInboundAtMs({contact, conv, phoneNumberId: ""}), NOW - 2 * HOUR);
  });

  it("a message to a business number never opens the main number's window", async () => {
    seedBusinesses();
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    const stored = db.store.get("whatsappContacts/+224621000001");
    assert.equal(stored.inboundByNumber[NENSONA_NUMBER], NOW);
    assert.equal(stored.lastInboundAtMs, undefined);
    await service.handleInbound(inbound({id: "w2", to: MAIN, at: NOW + 1}));
    assert.equal(db.store.get("whatsappContacts/+224621000001").lastInboundAtMs, NOW);
  });

  it("a staff reply goes free-form from the business number inside ITS window", async () => {
    seedBusinesses();
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    sent.length = 0;
    const caseRef = db.doc(`supportCases/${caseId("nensona")}`);
    const msgRef = caseRef.collection("messages").doc("staff1");
    await msgRef.set({senderRole: "business", senderName: "Mamadou", content: "On the way", messageType: "text", metadata: {}});
    const outcome = await service.relayStaffMessage({caseRef, messageRef: msgRef, user: {fullName: "Mamadou"}, isAdmin: false});
    assert.equal(outcome, "sent");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].body.type, "text");
    assert.equal(sent[0].from, NENSONA_NUMBER);
  });

  it("a reply 30 hours after the last message to the business number waits and sends the template from that number, even if the main number's window is open", async () => {
    seedBusinesses();
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    // The customer then wrote to Laawol's main number (a different conversation): the main window is open.
    clock += 29 * HOUR;
    await service.handleInbound(inbound({id: "w2", to: MAIN, text: "hello laawol", at: clock}));
    clock += HOUR;
    sent.length = 0;
    const caseRef = db.doc(`supportCases/${caseId("nensona")}`);
    const msgRef = caseRef.collection("messages").doc("staff1");
    await msgRef.set({senderRole: "business", senderName: "Mamadou", content: "late", messageType: "text", metadata: {}});
    const outcome = await service.relayStaffMessage({caseRef, messageRef: msgRef, user: {fullName: "Mamadou"}, isAdmin: false});
    assert.equal(outcome, "waiting");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].body.type, "template");
    assert.equal(sent[0].from, NENSONA_NUMBER);
    // When the customer answers on that number, the held message goes out from it.
    sent.length = 0;
    clock += HOUR;
    await service.handleInbound(inbound({id: "w3", to: NENSONA_NUMBER, at: clock}));
    const freeForm = sent.filter((s) => s.body.type === "text" && /late/.test(s.body.text.body));
    assert.equal(freeForm.length, 1);
    assert.equal(freeForm[0].from, NENSONA_NUMBER);
  });

  it("a message to a business number does not release what is held on the main number", async () => {
    seedBusinesses();
    // Held message in Laawol's own thread (customer unknown to any business).
    db.seed(`supportCases/${caseId("laawol")}`, {caseType: "whatsapp", inbox: "laawol", businessId: "", whatsappPhone: "+224621000001", viaPhoneNumberId: "", whatsappState: "waiting_customer"});
    db.seed(`supportCases/${caseId("laawol")}/messages/held1`, {senderRole: "admin", senderName: "Laawol", content: "held", messageType: "text", metadata: {channel: "whatsapp", whatsapp: {status: "waiting_for_reply"}}});
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    assert.equal(sent.filter((s) => s.body.text?.body?.includes("held")).length, 0);
    await service.handleInbound(inbound({id: "w2", to: MAIN, at: clock + 1}));
    assert.equal(sent.filter((s) => s.body.text?.body?.includes("held")).length, 1);
  });
});

describe("inbound routing by phoneNumberId", () => {
  it("a message to a business number goes straight into that business's conversation", async () => {
    seedBusinesses();
    const outcome = await service.handleInbound(inbound({id: "w1", to: KEREN_NUMBER, text: "Hi, my car?"}));
    assert.equal(outcome, "business_number");
    const conv = db.store.get(`supportCases/${caseId("keren")}`);
    assert.equal(conv.businessId, "keren");
    assert.equal(conv.inbox, "keren");
    assert.equal(conv.viaPhoneNumberId, KEREN_NUMBER);
    assert.equal(conv.whatsappState, "needs_reply");
    assert.equal(db.store.has(`supportCases/${caseId("laawol")}`), false);
  });

  it("ignores launch-week mode, a pending which-business question and known businesses", async () => {
    seedBusinesses();
    db.seed("appConfig/whatsappInbox", {mode: "laawol_only"});
    db.seed("whatsappContacts/+224621000001", {phone: "+224621000001", businesses: {
      nensona: {businessName: "Nensona", lastSentAtMs: NOW - HOUR}, other: {businessName: "Other", lastSentAtMs: NOW - 2 * HOUR}},
    choosing: {options: [{businessId: "nensona", businessName: "Nensona"}], askedAtMs: NOW - HOUR, attempts: 0}});
    const outcome = await service.handleInbound(inbound({id: "w1", to: KEREN_NUMBER}));
    assert.equal(outcome, "business_number");
    assert.ok(db.store.has(`supportCases/${caseId("keren")}`));
    assert.equal(sent.some((s) => /Reply|1 -/.test(s.body.text?.body || "")), false);
  });

  it("never sends the Send a package button or the package form, even on a first open", async () => {
    seedBusinesses();
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    await service.handleInbound({...inbound({id: "w2", to: NENSONA_NUMBER, text: ""}), type: "request_welcome"});
    await service.handleInbound(inbound({id: "w3", to: NENSONA_NUMBER, text: "send a package"}));
    assert.deepEqual(flowOpened, []);
    assert.equal(sent.some((s) => s.body.type === "interactive"), false);
  });

  it("answers from the business number when it answers at all (closed hours / received)", async () => {
    seedBusinesses();
    db.seed("businesses/nensona", {name: "Nensona", status: "approved", whatsappSender: {
      phoneNumberId: NENSONA_NUMBER, displayPhone: "x", displayName: "y", enabled: true},
    packageRequestSettings: {openingHours: {mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: []}}});
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    assert.ok(sent.length > 0, "an automatic reply goes out");
    for (const s of sent) assert.equal(s.from, NENSONA_NUMBER);
  });

  it("a number we do not know is treated like Laawol's main number", async () => {
    seedBusinesses();
    const outcome = await service.handleInbound(inbound({id: "w1", to: "999000111"}));
    assert.equal(outcome, "laawol");
    assert.equal(db.store.get(`supportCases/${caseId("laawol")}`).viaPhoneNumberId, "");
  });

  it("STOP to a business number still pauses templates from every business", async () => {
    seedBusinesses();
    await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER, text: "STOP"}));
    assert.equal(await service.isStopped("+224621000001"), true);
  });
});

describe("nothing changes while no business has a sender", () => {
  it("routes a message to the main number exactly as before", async () => {
    const outcome = await service.handleInbound(inbound({id: "w1", to: MAIN}));
    assert.equal(outcome, "laawol");
    assert.ok(db.store.has(`supportCases/${caseId("laawol")}`));
    assert.equal(db.store.get("whatsappContacts/+224621000001").lastInboundAtMs, NOW);
    assert.equal(db.store.get("whatsappContacts/+224621000001").inboundByNumber, undefined);
    for (const s of sent) assert.equal(s.from, "");
  });

  it("treats a number id in the event as the main number when the project has no sender map", async () => {
    const outcome = await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    assert.equal(outcome, "laawol");
    assert.equal(db.store.get("whatsappContacts/+224621000001").lastInboundAtMs, NOW);
  });

  it("works with a service built without the senders lookup at all", async () => {
    build({withSenders: false});
    const outcome = await service.handleInbound(inbound({id: "w1", to: NENSONA_NUMBER}));
    assert.equal(outcome, "laawol");
    const caseRef = db.doc(`supportCases/${caseId("laawol")}`);
    const msgRef = caseRef.collection("messages").doc("staff1");
    await msgRef.set({senderRole: "admin", senderName: "Laawol", content: "ok", messageType: "text", metadata: {}});
    sent.length = 0;
    assert.equal(await service.relayStaffMessage({caseRef, messageRef: msgRef, user: {fullName: "A"}, isAdmin: true}), "sent");
    assert.equal(sent[0].from, "");
  });
});

describe("the owner script's plan", () => {
  const base = {businessId: "nensona", phoneNumberId: NENSONA_NUMBER, displayPhone: "+1 (914) 555-0100", displayName: "Nensona Shipping by Laawol"};

  it("a new sender starts off and lands in the map", () => {
    const plan = planChange(base, {current: undefined, map: {}});
    assert.equal(plan.error, "");
    assert.equal(plan.sender.enabled, false);
    assert.deepEqual(plan.map, {[NENSONA_NUMBER]: "nensona"});
  });

  it("--enabled switches it on and keeps the rest", () => {
    const first = planChange(base, {current: undefined, map: {}});
    const on = planChange({businessId: "nensona", enabled: true}, {current: first.sender, map: first.map});
    assert.equal(on.error, "");
    assert.equal(on.sender.enabled, true);
    assert.equal(on.sender.displayName, "Nensona Shipping by Laawol");
  });

  it("refuses a number that belongs to another business or is the main number", () => {
    assert.match(planChange(base, {current: undefined, map: {[NENSONA_NUMBER]: "keren"}}).error, /already belongs/);
    assert.match(planChange({...base, mainPhoneNumberId: NENSONA_NUMBER}, {current: undefined, map: {}}).error, /main number/);
    assert.match(planChange({...base, phoneNumberId: "+1914"}, {current: undefined, map: {}}).error, /phone-number-id/);
  });

  it("--clear removes both halves; a changed number id replaces the old map entry", () => {
    const cleared = planChange({businessId: "nensona", clear: true}, {current: {phoneNumberId: NENSONA_NUMBER}, map: {[NENSONA_NUMBER]: "nensona", [KEREN_NUMBER]: "keren"}});
    assert.equal(cleared.sender, null);
    assert.deepEqual(cleared.map, {[KEREN_NUMBER]: "keren"});
    const moved = planChange({...base, phoneNumberId: "1555000999000"}, {current: {phoneNumberId: NENSONA_NUMBER, displayPhone: "a", displayName: "b", enabled: true}, map: {[NENSONA_NUMBER]: "nensona"}});
    assert.deepEqual(moved.map, {"1555000999000": "nensona"});
    assert.equal(moved.sender.enabled, true);
  });
});
