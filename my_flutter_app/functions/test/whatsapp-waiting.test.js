/* eslint-disable max-len */
"use strict";

const assert = require("node:assert/strict");
const {beforeEach, describe, it} = require("node:test");

const wa = require("../whatsapp_inbox");
const waiting = require("../whatsapp_waiting");
const {planBackfill} = require("../scripts/backfill-whatsapp-waiting");

// WhatsApp "waiting for your reply" (docs/WHATSAPP_WAITING.md): the
// predicate, origin, counters, and the once-per-stretch reminders.
// Firestore is a small in-memory fake.

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 19, 15, 0, 0);
const DELETE = Symbol("delete");
const FV = {serverTimestamp: () => "ts", delete: () => DELETE};

function merge(target, patch) {
  const out = {...target};
  for (const [key, value] of Object.entries(patch)) {
    if (value === DELETE) delete out[key];
    else if (value && typeof value === "object" && !Array.isArray(value) &&
        out[key] && typeof out[key] === "object") out[key] = merge(out[key], value);
    else out[key] = value;
  }
  return out;
}

function fakeDb(seed = {}) {
  const store = new Map(Object.entries(seed));
  const docRef = (path) => ({
    path,
    id: path.split("/").pop(),
    get: async () => ({exists: store.has(path), id: path.split("/").pop(), data: () => store.get(path), ref: docRef(path)}),
    set: async (data, opts) => {
      store.set(path, opts?.merge && store.has(path) ? merge(store.get(path), data) : merge({}, data));
    },
    collection: (name) => collection(`${path}/${name}`),
  });
  function query(prefix, filters = [], order = null, max = Infinity) {
    const run = () => {
      let rows = [...store.entries()]
          .filter(([path]) => path.startsWith(`${prefix}/`) && !path.slice(prefix.length + 1).includes("/"))
          .map(([path, data]) => ({path, data}));
      for (const [field, op, value] of filters) {
        rows = rows.filter(({data}) => {
          const v = data[field];
          if (op === "==") return v === value;
          if (v === undefined) return false;
          if (op === ">") return v > value;
          if (op === "<=") return v <= value;
          return false;
        });
      }
      if (order) rows.sort((a, b) => a.data[order] - b.data[order]);
      return rows.slice(0, max);
    };
    const snap = () => {
      const rows = run();
      return {size: rows.length, empty: rows.length === 0,
        docs: rows.map(({path, data}) => ({id: path.split("/").pop(), ref: docRef(path), data: () => data}))};
    };
    return {
      where: (f, op, v) => query(prefix, [...filters, [f, op, v]], order, max),
      orderBy: (f) => query(prefix, filters, f, max),
      limit: (n) => query(prefix, filters, order, n),
      get: async () => snap(),
      count: () => ({get: async () => ({data: () => ({count: run().length})})}),
    };
  }
  function collection(path) {
    return {doc: (id) => docRef(`${path}/${id}`), ...query(path)};
  }
  return {
    store,
    collection,
    runTransaction: async (fn) => fn({
      get: async (ref) => ref.get(),
      set: (ref, data, opts) => ref.set(data, opts),
    }),
  };
}

const conv = (extra = {}) => ({
  caseType: "whatsapp", inbox: "biz_a", businessId: "biz_a",
  whatsappState: "needs_reply", waitingSinceMs: NOW - 3 * HOUR, ...extra,
});
const laawolConv = (extra = {}) => conv({inbox: wa.LAAWOL_INBOX, businessId: "", ...extra});

describe("waiting predicate and origin", () => {
  it("matches the console's Needs reply filter", () => {
    assert.equal(waiting.isWaiting(conv()), true);
    assert.equal(waiting.isWaiting(conv({whatsappState: "waiting_customer"})), false);
    assert.equal(waiting.isWaiting(conv({whatsappState: "done"})), false);
    // Asking which business is the customer's turn, not the business's.
    assert.equal(waiting.isWaiting(conv({whatsappState: "choosing"})), false);
    // No/unknown state falls back on the mirrored Support status.
    assert.equal(waiting.isWaiting({caseType: "whatsapp", status: "waiting_for_business"}), true);
    assert.equal(waiting.isWaiting({caseType: "whatsapp", whatsappState: "weird", status: "resolved"}), false);
    assert.equal(waiting.isWaiting({caseType: "whatsapp", status: "waiting_for_customer"}), false);
    assert.equal(waiting.isWaiting({caseType: "car_purchase", whatsappState: "needs_reply"}), false);
  });

  it("origin: Laawol's inbox is laawol, a business inbox is the business's", () => {
    assert.equal(waiting.originOf(laawolConv()), "laawol");
    assert.equal(waiting.originOf(conv()), "business");
    // Shipments a business saved itself never make a conversation Laawol's.
    assert.equal(waiting.originOf(conv({relatedCollection: "containerLines"})), "business");
    assert.equal(waiting.originOf(conv({laawolOrigin: true})), "laawol");
  });
});

describe("a business's customer in Laawol's inbox", () => {
  it("is the business's, and never reminds Laawol", () => {
    const c = laawolConv({suggestedBusinessId: "biz_a", waitingSinceMs: NOW - 30 * HOUR});
    assert.equal(waiting.belongsToBusiness(c), true);
    assert.equal(waiting.reminderDue(c, NOW), null);
    const own = laawolConv({waitingSinceMs: NOW - 7 * HOUR});
    assert.equal(waiting.belongsToBusiness(own), false);
    assert.equal(waiting.reminderDue(own, NOW), "laawol");
  });
});

describe("counters", () => {
  it("counts per inbox, the oldest wait, and Laawol's by business", () => {
    const {inboxes, laawol} = waiting.countersFor([
      conv({waitingSinceMs: NOW - 5 * HOUR}), conv({waitingSinceMs: NOW - 1 * HOUR}),
      conv({whatsappState: "done"}), conv({inbox: "biz_b", businessId: "biz_b"}),
      laawolConv({suggestedBusinessId: "biz_a", waitingSinceMs: NOW - 9 * HOUR}),
      laawolConv({}),
    ]);
    assert.deepEqual(inboxes.biz_a, {waiting: 2, oldestWaitingAtMs: NOW - 5 * HOUR});
    assert.equal(inboxes.biz_b.waiting, 1);
    // A business's customer still in Laawol's inbox is listed, never Laawol's.
    assert.equal(laawol.laawolWaiting, 1);
    assert.equal(laawol.belongingWaiting, 1);
    assert.deepEqual(laawol.byBusiness, {biz_a: 1, [waiting.UNASSIGNED]: 1});
  });

  it("recount writes a business counter and Laawol's, idempotently", async () => {
    const db = fakeDb({
      "supportCases/a": conv({waitingSinceMs: NOW - 4 * HOUR}),
      "supportCases/b": conv({waitingSinceMs: NOW - 2 * HOUR}),
      "supportCases/c": conv({whatsappState: "done", waitingSinceMs: 0}),
      "supportCases/d": conv({inbox: "biz_b", businessId: "biz_b"}),
      "supportCases/l": laawolConv({suggestedBusinessId: "biz_b"}),
    });
    const service = waiting.createWhatsAppWaiting({db, FieldValue: FV, now: () => NOW});
    await service.recount("biz_a");
    await service.recount("biz_a");
    const counter = db.store.get("businesses/biz_a/supportCounters/whatsapp");
    assert.equal(counter.waiting, 2);
    assert.equal(counter.oldestWaitingAtMs, NOW - 4 * HOUR);
    await service.recount(wa.LAAWOL_INBOX);
    const config = db.store.get("appConfig/whatsappWaiting");
    assert.equal(config.laawolWaiting, 0);
    assert.equal(config.belongingWaiting, 1);
    assert.deepEqual(config.byBusiness, {biz_b: 1});
    // Answered: the number drops to zero.
    db.store.set("supportCases/a", conv({whatsappState: "waiting_customer", waitingSinceMs: 0}));
    db.store.set("supportCases/b", conv({whatsappState: "done", waitingSinceMs: 0}));
    await service.recount("biz_a");
    assert.deepEqual(db.store.get("businesses/biz_a/supportCounters/whatsapp").waiting, 0);
  });

  it("a failing recount never throws into the message path", async () => {
    const db = fakeDb();
    db.collection = () => {
      throw new Error("boom");
    };
    const service = waiting.createWhatsAppWaiting({db, FieldValue: FV, now: () => NOW, logger: {warn() {}}});
    assert.equal(await service.recount("biz_a"), null);
  });
});

describe("the waiting stretch", () => {
  const service = waiting.createWhatsAppWaiting({db: fakeDb(), FieldValue: FV, now: () => NOW});

  it("starts at the customer's message, and a second message keeps it", () => {
    const first = service.stretchFields(null, "needs_reply", NOW - HOUR, conv());
    assert.equal(first.waitingSinceMs, NOW - HOUR);
    assert.equal(first.reminderDueAtMs, NOW - HOUR + waiting.BUSINESS_REMINDER_MS);
    assert.equal(first.reminders, DELETE);
    const again = service.stretchFields(conv({waitingSinceMs: NOW - 3 * HOUR}), "needs_reply", NOW, conv());
    assert.deepEqual(again, {waitingSinceMs: NOW - 3 * HOUR});
  });

  it("restarts after a reply or Done, and a Laawol stretch waits 6 hours", () => {
    const answered = conv({whatsappState: "waiting_customer", waitingSinceMs: 0});
    assert.equal(service.stretchFields(answered, "needs_reply", NOW, conv()).waitingSinceMs, NOW);
    assert.deepEqual(service.stretchFields(conv(), "waiting_customer", 0, conv()), {waitingSinceMs: 0, reminderDueAtMs: 0});
    assert.deepEqual(service.stretchFields(conv(), "done", 0, conv()), {waitingSinceMs: 0, reminderDueAtMs: 0});
    assert.equal(service.stretchFields(null, "needs_reply", NOW, laawolConv()).reminderDueAtMs, NOW + 6 * HOUR);
  });
});

describe("reminders", () => {
  it("thresholds: a business at 2 hours, Laawol's own at 6", () => {
    assert.equal(waiting.reminderDue(conv({waitingSinceMs: NOW - 119 * 60 * 1000}), NOW), null);
    assert.equal(waiting.reminderDue(conv({waitingSinceMs: NOW - 2 * HOUR}), NOW), "business");
    assert.equal(waiting.reminderDue(laawolConv({waitingSinceMs: NOW - 5 * HOUR}), NOW), null);
    assert.equal(waiting.reminderDue(laawolConv({waitingSinceMs: NOW - 6 * HOUR}), NOW), "laawol");
    assert.equal(waiting.reminderDue(conv({waitingSinceMs: 0}), NOW), null);
    assert.equal(waiting.reminderDue(conv({whatsappState: "done"}), NOW), null);
  });

  let db;
  let service;
  let sent;
  beforeEach(() => {
    db = fakeDb({
      "supportCases/biz": conv({reminderDueAtMs: NOW - 1}),
      "supportCases/lw": laawolConv({waitingSinceMs: NOW - 7 * HOUR, reminderDueAtMs: NOW - HOUR}),
      "supportCases/early": conv({waitingSinceMs: NOW - HOUR, reminderDueAtMs: NOW + HOUR}),
      "supportCases/answered": conv({whatsappState: "waiting_customer", waitingSinceMs: 0, reminderDueAtMs: NOW - HOUR}),
    });
    service = waiting.createWhatsAppWaiting({db, FieldValue: FV, now: () => NOW});
    sent = [];
  });
  const notify = async (claimed) => {
    sent.push(`${claimed.kind}:${claimed.conv.id}`);
  };

  it("sends each due reminder once per stretch, never for an answered one", async () => {
    const first = await service.sweepReminders({notify});
    assert.deepEqual(sent.sort(), ["business:biz", "laawol:lw"]);
    assert.equal(first.sent, 2);
    assert.equal(db.store.get("supportCases/biz").reminders.businessAt, NOW);
    assert.equal(db.store.get("supportCases/biz").reminderDueAtMs, 0);
    assert.equal(db.store.get("supportCases/answered").reminderDueAtMs, 0);
    await service.sweepReminders({notify});
    assert.equal(sent.length, 2);
  });

  it("a new stretch can be reminded again", async () => {
    await service.sweepReminders({notify});
    const patch = service.stretchFields(
        {...db.store.get("supportCases/biz"), whatsappState: "waiting_customer"},
        "needs_reply", NOW - 2 * HOUR, conv());
    db.store.set("supportCases/biz", merge(db.store.get("supportCases/biz"), {...patch, whatsappState: "needs_reply"}));
    await service.sweepReminders({notify});
    assert.equal(sent.filter((s) => s === "business:biz").length, 2);
  });

  it("business-saved conversations never alert Laawol", async () => {
    const kinds = [];
    await service.sweepReminders({notify: async ({kind}) => kinds.push(kind)});
    assert.equal(kinds.filter((k) => k === "laawol").length, 1, "only the Laawol-inbox conversation");
    assert.equal(waiting.originOf(db.store.get("supportCases/biz")), "business");
  });

  it("recounts the inboxes it saw (the safety net)", async () => {
    db.store.set("businesses/biz_a/supportCounters/whatsapp", {waiting: 9, oldestWaitingAtMs: 1});
    await service.sweepReminders({notify});
    assert.equal(db.store.get("businesses/biz_a/supportCounters/whatsapp").waiting, 2);
  });
});

describe("reminder words", () => {
  it("English and French, no personal data", () => {
    assert.equal(waiting.reminderText("business", 2, "en").body, "A customer has been waiting 2 hours for your reply on WhatsApp");
    assert.equal(waiting.reminderText("business", 2, "fr").body, "Un client attend votre réponse sur WhatsApp depuis 2 heures");
    assert.match(waiting.reminderText("laawol", 6, "fr").body, /Laawol/);
    assert.match(waiting.reminderText("business", 1, "en").body, /1 hour /);
  });
});

describe("backfill", () => {
  it("counts every inbox and stamps conversations that already wait", () => {
    const rows = [
      {id: "a", data: conv({waitingSinceMs: undefined, lastCustomerMessageAtMs: NOW - 10 * HOUR})},
      {id: "b", data: conv({whatsappState: "done"})},
      {id: "c", data: conv({inbox: "biz_c", businessId: "biz_c", whatsappState: "done"})},
      {id: "d", data: laawolConv({waitingSinceMs: NOW - HOUR})},
    ];
    const plan = planBackfill(rows, NOW);
    assert.equal(plan.patches.length, 1);
    assert.equal(plan.patches[0].fields.waitingSinceMs, NOW - 10 * HOUR);
    // Already late: reminded an hour from now, not in a burst.
    assert.equal(plan.patches[0].fields.reminderDueAtMs, NOW + HOUR);
    assert.equal(plan.counters.biz_a.waiting, 1);
    assert.deepEqual(plan.counters.biz_c, {waiting: 0, oldestWaitingAtMs: 0});
    assert.equal(plan.laawol.laawolWaiting, 1);
  });
});

describe("Meta's own account (system sender)", () => {
  const META = "+16465894168";
  const meta = (extra = {}) => laawolConv({whatsappPhone: META, customerPhone: META,
    waitingSinceMs: NOW - 8 * HOUR, ...extra});

  it("never waits, never reminds, never counts", () => {
    assert.equal(waiting.isSystemConversation(meta()), true);
    assert.equal(waiting.isSystemConversation(laawolConv({systemSender: true})), true);
    assert.equal(waiting.isSystemConversation(laawolConv({whatsappPhone: "+224621000001"})), false);
    assert.equal(waiting.isWaiting(meta()), false);
    assert.equal(waiting.reminderDue(meta(), NOW), null);
    const {laawol, inboxes} = waiting.countersFor([meta(), laawolConv({whatsappPhone: "+224621000001"})]);
    assert.equal(laawol.laawolWaiting, 1, "only the real customer");
    assert.equal(inboxes.laawol.waiting, 1);
  });

  it("the sweep closes an old open conversation with it and never reminds", async () => {
    const db = fakeDb({
      "supportCases/meta": meta({reminderDueAtMs: NOW - HOUR}),
      "supportCases/real": laawolConv({whatsappPhone: "+224621000001", waitingSinceMs: NOW - 7 * HOUR, reminderDueAtMs: NOW - HOUR}),
    });
    const service = waiting.createWhatsAppWaiting({db, FieldValue: FV, now: () => NOW});
    const kinds = [];
    await service.sweepReminders({notify: async ({conv: c}) => kinds.push(c.id)});
    assert.deepEqual(kinds, ["real"]);
    const closed = db.store.get("supportCases/meta");
    assert.equal(closed.whatsappState, "done");
    assert.equal(closed.systemSender, true);
    assert.equal(closed.waitingSinceMs, 0);
    assert.equal(closed.reminderDueAtMs, 0);
    // Kept, not deleted: staff can still read it.
    assert.ok(db.store.has("supportCases/meta"));
    // Counted out of Laawol's waiting number.
    assert.equal(db.store.get("appConfig/whatsappWaiting").laawolWaiting, 1);
  });

  it("the backfill marks it done", () => {
    const plan = planBackfill([{id: "m", data: meta()}], NOW);
    assert.equal(plan.patches.length, 1);
    assert.equal(plan.patches[0].fields.whatsappState, "done");
    assert.equal(plan.patches[0].fields.systemSender, true);
    assert.equal(plan.laawol.laawolWaiting, 0);
  });
});
