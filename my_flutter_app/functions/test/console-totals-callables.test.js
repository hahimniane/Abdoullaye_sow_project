"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");
const {Timestamp} = require("firebase-admin/firestore");

const {cacheDocId, createConsoleTotalsHandlers} =
  require("../console_totals");
const {invoiceBoard, lotLedgerTotals} = require("../console_summaries");

class HttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// A small in-memory Firestore: the subset the handlers use.
// ---------------------------------------------------------------------------

function comparable(value) {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  return value;
}

function compare(a, b) {
  const x = comparable(a);
  const y = comparable(b);
  if (x === y) return 0;
  if (x === undefined || x === null) return -1;
  if (y === undefined || y === null) return 1;
  return x < y ? -1 : 1;
}

function matches(row, [field, op, value]) {
  if (!(field in row)) return false;
  const actual = comparable(row[field]);
  const wanted = comparable(value);
  switch (op) {
    case "==": return actual === wanted;
    case "<": return typeof actual === typeof wanted && actual < wanted;
    case "<=": return typeof actual === typeof wanted && actual <= wanted;
    case ">": return typeof actual === typeof wanted && actual > wanted;
    case ">=": return typeof actual === typeof wanted && actual >= wanted;
    case "in": return wanted.includes(actual);
    default: throw new Error(`fake firestore: unhandled op ${op}`);
  }
}

function snapshotOf(id, data) {
  return {id, exists: data !== undefined, data: () => data && {...data}};
}

class FakeQuery {
  constructor(db, name, state = {}) {
    this.db = db;
    this.name = name;
    this.state = {filters: [], orders: [], limit: null, after: null,
      ...state};
  }
  with(change) {
    return new FakeQuery(this.db, this.name, {...this.state, ...change});
  }
  where(field, op, value) {
    return this.with({filters: [...this.state.filters, [field, op, value]]});
  }
  orderBy(field, direction = "asc") {
    return this.with({orders: [...this.state.orders, [field, direction]]});
  }
  limit(n) {
    return this.with({limit: n});
  }
  startAfter(doc) {
    return this.with({after: doc.id});
  }
  select() {
    return this;
  }
  rows() {
    this.db.reads.push(this.name);
    const all = Object.entries(this.db.data[this.name] || {})
        .map(([id, data]) => ({id, data}))
        .filter(({data}) => this.state.filters.every((f) => matches(data, f)));
    const inequality = this.state.filters
        .find(([, op]) => !["==", "in"].includes(op));
    const orders = this.state.orders.length ? this.state.orders :
      inequality ? [[inequality[0], "asc"]] : [];
    all.sort((a, b) => {
      for (const [field, direction] of orders) {
        const c = compare(a.data[field], b.data[field]);
        if (c !== 0) return direction === "desc" ? -c : c;
      }
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    let rows = all;
    if (this.state.after) {
      const at = rows.findIndex((row) => row.id === this.state.after);
      rows = rows.slice(at + 1);
    }
    if (this.state.limit != null) rows = rows.slice(0, this.state.limit);
    return rows;
  }
  async get() {
    return {docs: this.rows().map(({id, data}) => snapshotOf(id, data))};
  }
  count() {
    return {get: async () => ({data: () => ({count: this.rows().length})})};
  }
  aggregate(spec) {
    return {get: async () => {
      const rows = this.rows();
      const out = {};
      for (const [key, field] of Object.entries(spec)) {
        out[key] = field.aggregateType === "count" ? rows.length :
          rows.reduce((sum, {data}) =>
            sum + (typeof data[field._field] === "number" ?
              data[field._field] : 0), 0);
      }
      return {data: () => out};
    }};
  }
  doc(id) {
    const db = this.db;
    const name = this.name;
    // Firestore reads "/" as a path separator: `collection(c).doc("a/b")`
    // names a collection, and the Admin SDK throws.
    if (typeof id !== "string" || !id || id.includes("/")) {
      throw new Error(`Value for argument "documentPath" must point to a ` +
        `document, but was "${name}/${id}".`);
    }
    return {
      name, id,
      get: async () => snapshotOf(id, (db.data[name] || {})[id]),
      set: async (data) => {
        db.data[name] = db.data[name] || {};
        db.data[name][id] = data;
        db.writes.push(`${name}/${id}`);
      },
    };
  }
}

function fakeDb(data) {
  const db = {data, reads: [], writes: []};
  db.collection = (name) => new FakeQuery(db, name);
  db.getAll = async (...refs) => Promise.all(refs.map((ref) => ref.get()));
  return db;
}

// ---------------------------------------------------------------------------
// Handlers wired to stand-in permission helpers.
// ---------------------------------------------------------------------------

const USERS = {
  owner: {role: "businessOwner", businessId: "biz"},
  ledgerStaff: {role: "staff", businessId: "biz",
    businessPermissions: ["ledger"]},
  parkingStaff: {role: "staff", businessId: "biz",
    businessPermissions: ["parking"]},
  invoicesStaff: {role: "staff", businessId: "biz",
    businessPermissions: ["invoices"]},
  containersStaff: {role: "staff", businessId: "biz",
    businessPermissions: ["containers"]},
  supportStaff: {role: "staff", businessId: "biz",
    businessPermissions: ["support"]},
  outsider: {role: "businessOwner", businessId: "other"},
  customer: {role: "customer"},
  financeAdmin: {role: "admin", effectiveCapabilities: ["finance"]},
  financeViewer: {role: "admin", effectiveCapabilities: [],
    effectiveSections: {finance: "view"}},
  opsAdmin: {role: "admin", effectiveCapabilities: ["operations"]},
  bareAdmin: {role: "admin", effectiveCapabilities: [],
    effectiveSections: {}},
  superAdmin: {role: "admin", adminRole: "superAdmin",
    effectiveCapabilities: [], effectiveSections: {}},
};

function hasBusinessPermission(user, section) {
  if (user.role === "admin" || user.role === "businessOwner") return true;
  return (user.businessPermissions || []).includes(section);
}

function handlersFor(data, {touchGuard = false, clock = null} = {}) {
  const db = fakeDb(data);
  let gated = false;
  const gates = [];
  const firestore = () => {
    if (touchGuard && !gated) {
      throw new Error("database read before the permission check");
    }
    return db;
  };
  const requireBusinessManager = async (uid, businessId) => {
    gates.push(["manager", businessId]);
    const user = USERS[uid];
    const ok = user && (user.role === "admin" ||
      (["staff", "businessOwner"].includes(user.role) &&
        user.businessId === businessId));
    if (!ok) {
      throw new HttpsError("permission-denied", "Business access denied");
    }
    gated = true;
    return user;
  };
  const handlers = createConsoleTotalsHandlers({
    admin: {firestore},
    HttpsError,
    logger: {warn: () => {}},
    requireAuth: (request) => {
      if (!request.auth) throw new HttpsError("unauthenticated", "Sign in");
      return request.auth.uid;
    },
    requireBusinessManager,
    requireBusinessPermission: async (uid, businessId, section) => {
      gates.push(["section", section]);
      gated = false;
      const user = await requireBusinessManager(uid, businessId);
      gated = false;
      if (!hasBusinessPermission(user, section)) {
        throw new HttpsError("permission-denied", "Not allowed");
      }
      gated = true;
      return user;
    },
    hasBusinessPermission,
    getUserProfile: async (uid) => {
      gated = true;
      return USERS[uid] || {role: "customer"};
    },
    hasAdminCapability: (user, capability) => user.role === "admin" &&
      (user.effectiveCapabilities || []).includes(capability),
    hasAdminSectionAccess: (user, section) => user.role === "admin" &&
      ["view", "manage"].includes((user.effectiveSections || {})[section]),
    requireSuperAdmin: (user, message) => {
      if (user.adminRole !== "superAdmin") {
        throw new HttpsError("permission-denied", message);
      }
    },
    normalizeBusinessServices: (raw) => Array.isArray(raw) ? raw :
      ["barrelShipping", "freight", "carSales", "carTransport", "carParking"],
    ensureParkingOccupancyIndexed: async () => {},
    now: () => new Date(clock ? clock.ms : "2026-10-05T15:00:00Z"),
  });
  return {handlers, db, gates};
}

const call = (uid, data = {}, {verified = true} = {}) => ({
  auth: uid ? {uid, token: {email_verified: verified}} : null, data});

describe("console totals callables: who may call", () => {
  const businessCalls = [
    ["getInvoiceBoardTotals", "ledger"],
    ["getLotLedgerTotals", "ledger"],
    ["getParkingTotals", "parking"],
  ];

  for (const [name, section] of businessCalls) {
    it(`${name} is gated on the ${section} section`, async () => {
      const {handlers, gates} = handlersFor({}, {touchGuard: true});
      await assert.rejects(handlers[name](call(null, {businessId: "biz"})),
          {code: "unauthenticated"});
      await assert.rejects(handlers[name](call("outsider",
          {businessId: "biz"})), {code: "permission-denied"});
      const wrongStaff = section === "ledger" ? "parkingStaff" :
        "ledgerStaff";
      await assert.rejects(handlers[name](call(wrongStaff,
          {businessId: "biz"})), {code: "permission-denied"});
      await assert.rejects(handlers[name](call("customer",
          {businessId: "biz"})), {code: "permission-denied"});
      assert.ok(gates.some(([kind, value]) =>
        kind === "section" && value === section));
    });
  }

  it("getInvoiceBoardTotals also opens for staff holding only invoices",
      async () => {
        const {handlers} = handlersFor({invoices: {}}, {touchGuard: true});
        const result = await handlers.getInvoiceBoardTotals(
            call("invoicesStaff", {businessId: "biz", today: "2026-10-05"}));
        assert.equal(result.board.count, 0);
        // Ledger staff and the owner keep working.
        await handlers.getInvoiceBoardTotals(
            call("ledgerStaff", {businessId: "biz", today: "2026-10-05"}));
        await handlers.getInvoiceBoardTotals(
            call("owner", {businessId: "biz", today: "2026-10-05"}));
        // The lot ledger totals are NOT opened by the invoices permission.
        await assert.rejects(handlers.getLotLedgerTotals(
            call("invoicesStaff", {businessId: "biz"})),
        {code: "permission-denied"});
      });

  it("getBusinessOverview needs someone who works for that business",
      async () => {
        const {handlers} = handlersFor({}, {touchGuard: true});
        await assert.rejects(handlers.getBusinessOverview(call("outsider",
            {businessId: "biz"})), {code: "permission-denied"});
        await assert.rejects(handlers.getBusinessOverview(call("owner", {})),
            {code: "invalid-argument"});
      });

  it("getPlatformEarnings needs finance (capability or view access)",
      async () => {
        const {handlers} = handlersFor({});
        await assert.rejects(handlers.getPlatformEarnings(call("opsAdmin")),
            {code: "permission-denied"});
        await assert.rejects(handlers.getPlatformEarnings(call("owner")),
            {code: "permission-denied"});
        const viewer = await handlers.getPlatformEarnings(
            call("financeViewer"));
        assert.ok(viewer.summary, "a finance viewer reads the earnings");
        const manager = await handlers.getPlatformEarnings(
            call("financeAdmin"));
        assert.ok(manager.summary);
      });

  it("getAdminOverview is for verified platform administrators only",
      async () => {
        const {handlers} = handlersFor({});
        await assert.rejects(handlers.getAdminOverview(call("owner")),
            {code: "permission-denied"});
        await assert.rejects(handlers.getAdminOverview(call(null)),
            {code: "unauthenticated"});
        await assert.rejects(handlers.getAdminOverview(
            call("bareAdmin", {}, {verified: false})),
        {code: "permission-denied"});
        // Today is every admin's landing tab, view-only roles included.
        const overview = await handlers.getAdminOverview(call("bareAdmin"));
        assert.equal(typeof overview.users.total, "number");
      });
});

describe("console totals callables: what they answer", () => {
  it("the invoice board counts every invoice of that business only",
      async () => {
        const invoices = {};
        for (let i = 0; i < 1200; i += 1) {
          invoices[`inv${i}`] = {businessId: "biz",
            status: i % 3 === 0 ? "paid" : "open",
            dueOn: i % 5 === 0 ? "2026-09-01" : "2026-12-01",
            balanceCents: i % 3 === 0 ? 0 : 100, paidCents: 50};
        }
        invoices.foreign = {businessId: "other", status: "open",
          dueOn: "2026-01-01", balanceCents: 99999, paidCents: 99999};
        const {handlers} = handlersFor({invoices});
        const result = await handlers.getInvoiceBoardTotals(
            call("ledgerStaff", {businessId: "biz", today: "2026-10-05"}));
        const own = Object.values(invoices)
            .filter((row) => row.businessId === "biz");
        assert.deepEqual(result.board, invoiceBoard(own, "2026-10-05"));
        assert.equal(result.board.count, 1200);
      });

  it("answers the lot ledger's possible duplicates over every activity",
      async () => {
        const at = (iso) => Timestamp.fromDate(new Date(iso));
        const job = {activityTypeId: "dispatch",
          activityTypeLabel: "Dispatch", vinNumber: "1HGCM82633A004352"};
        const data = {
          lotActivities: {
            // Months apart: a date-paged list would never show both.
            d1: {businessId: "biz", ...job, customerName: "Alimou",
              customerPhone: "2015551234", trackingCode: "LA-D1",
              feeCents: 5000, activityDate: at("2025-01-05T12:00:00Z")},
            d2: {businessId: "biz", ...job, customerName: "alimou",
              trackingCode: "LA-D2", feeCents: 5000,
              activityDate: at("2026-10-02T12:00:00Z")},
            v1: {businessId: "biz", ...job, customerName: "Alimou",
              voided: true, activityDate: at("2026-10-03T12:00:00Z")},
            x1: {businessId: "other", ...job, customerName: "Alimou",
              activityDate: at("2026-10-02T12:00:00Z")},
          },
        };
        const {handlers} = handlersFor(data);
        await assert.rejects(handlers.getLotLedgerTotals(call("parkingStaff",
            {businessId: "biz", action: "vinDuplicates"})),
        {code: "permission-denied"});
        const result = await handlers.getLotLedgerTotals(call("ledgerStaff",
            {businessId: "biz", action: "vinDuplicates"}));
        assert.equal(result.complete, true);
        assert.equal(result.duplicates.length, 1);
        const [group] = result.duplicates;
        assert.equal(group.sameCustomer, true);
        assert.deepEqual(group.activities.map((row) => row.id), ["d1", "d2"]);
        assert.equal(group.activities[1].trackingCode, "LA-D2");
        assert.equal(group.activities[1].activityDate,
            Date.parse("2026-10-02T12:00:00Z"));
        assert.equal(result.ledger, undefined);
      });

  it("the ledger totals match the definition over the same records",
      async () => {
        const at = (iso) => Timestamp.fromDate(new Date(iso));
        const data = {
          lotActivities: {
            a1: {businessId: "biz", feeCents: 5000, activityTypeId: "t",
              activityDate: at("2026-10-02T12:00:00Z"),
              activityDateMonth: "2026-10", paymentStatus: "succeeded"},
            a2: {businessId: "biz", feeCents: 8000, activityTypeId: "t",
              activityDate: at("2026-07-02T12:00:00Z"),
              activityDateMonth: "2026-07",
              paymentStatus: "awaiting_direct_payment",
              amountPaidCents: 3000},
            a3: {businessId: "biz", feeCents: 4000, activityTypeId: "t",
              activityDate: at("2025-02-02T12:00:00Z"),
              activityDateMonth: "2025-02",
              paymentStatus: "awaiting_direct_payment",
              amountPaidCents: 1000},
            x1: {businessId: "other", feeCents: 99999, activityTypeId: "t",
              activityDate: at("2026-10-02T12:00:00Z"),
              activityDateMonth: "2026-10", paymentStatus: "succeeded"},
          },
          lotActivityPayments: {
            p1: {businessId: "biz", activityId: "a2", amountCents: 3000,
              paidAtMonth: "2026-07"},
            // Paid in October against a job billed in February 2025.
            p2: {businessId: "biz", activityId: "a3", amountCents: 1000,
              paidAtMonth: "2026-10"},
          },
          lotExpenseLines: {},
          lotExpenseEntries: {
            e1: {businessId: "biz", month: "2026-10", amountCents: 700},
            e2: {businessId: "biz", month: "", amountCents: 300,
              spentAt: at("2026-10-03T12:00:00Z")},
          },
          parkedCars: {},
          businesses: {biz: {name: "Biz"}},
        };
        const {handlers} = handlersFor(data);
        const request = {businessId: "biz", rangeStart: "2026-07",
          rangeEnd: "2026-10", month: "2026-10", year: 2026,
          nowMonth: "2026-10", timeZone: "UTC"};
        const result = await handlers.getLotLedgerTotals(
            call("ledgerStaff", request));
        const own = (name) => Object.entries(data[name])
            .map(([id, row]) => ({id, ...row}))
            .filter((row) => row.businessId === "biz");
        const expected = lotLedgerTotals({
          activities: own("lotActivities"),
          payments: own("lotActivityPayments"),
          expenseLines: [],
          expenseEntries: own("lotExpenseEntries"),
          rangeStart: "2026-07", rangeEnd: "2026-10", month: "2026-10",
          year: 2026, nowMonth: "2026-10", timeZone: "UTC"});
        assert.deepEqual(result.ledger, expected);
        assert.equal(result.ledger.scoreboard.collectedCents, 9000);
        assert.equal(result.ledger.monthExpenseCents, 1000);
        assert.equal(result.complete, true);
      });

  it("caches the business overview and refreshes it only when asked",
      async () => {
        const data = {
          businesses: {biz: {enabledServices: ["carSales"]}},
          cars: {c1: {businessId: "biz", status: "active", price: 9000}},
          carPurchases: {p1: {businessId: "biz", purchaseStatus: "pending",
            depositAmount: 500}},
          supportCases: {},
        };
        const {handlers, db} = handlersFor(data);
        const first = await handlers.getBusinessOverview(
            call("owner", {businessId: "biz"}));
        assert.equal(first.cached, false);
        assert.equal(first.overview.metrics.activeListings, 1);
        assert.equal(first.overview.metrics.pendingPurchases, 1);
        assert.equal(first.overview.activeInventoryValue, 9000);
        const readsAfterFirst = db.reads.length;
        const second = await handlers.getBusinessOverview(
            call("owner", {businessId: "biz"}));
        assert.equal(second.cached, true);
        assert.deepEqual(second.overview, first.overview);
        assert.equal(db.reads.length, readsAfterFirst,
            "a cached answer reads no records");
        // A refresh inside the first minute still serves the cache.
        const third = await handlers.getBusinessOverview(
            call("owner", {businessId: "biz", refresh: true}));
        assert.equal(third.cached, true);
      });

  // The Today page (business_overview.js): a shipping business's real month.
  function todayData() {
    const at = (iso) => Timestamp.fromDate(new Date(iso));
    return {
      businesses: {biz: {enabledServices: ["barrelShipping", "carSales"]}},
      volumeMonthly: {
        "biz_2026-10": {businessId: "biz", month: "2026-10", pieces: 42,
          barrels: 30, packages: 11, cars: 1, containersShipped: 1,
          containerPieces: 20, containers: [{id: "k1", cars: 2,
            barrels: 15, packages: 3}]},
        "biz_2026-09": {businessId: "biz", month: "2026-09", pieces: 20,
          barrels: 15, packages: 5, cars: 0},
      },
      containers: {
        k2: {businessId: "biz", status: "loading", label: "Conakry 12",
          barrelCount: 6, otherCount: 2, lineCount: 4,
          createdAt: at("2026-10-01T12:00:00Z")},
        k3: {businessId: "biz", status: "arrived", label: "Old"},
        k9: {businessId: "other", status: "loading", label: "Not ours"},
      },
      packageRequests: {
        r1: {businessId: "biz", status: "new"},
        r2: {businessId: "biz", status: "confirmed"},
        r3: {businessId: "biz", status: "received"},
      },
      containerLines: {
        l1: {businessId: "biz", containerStatus: "waiting", priceCents: 10000,
          paidCents: 4000},
        l2: {businessId: "biz", containerStatus: "loading", priceCents: 6000,
          paidCents: 6000},
        l3: {businessId: "other", containerStatus: "waiting",
          priceCents: 99900, paidCents: 0},
      },
      containerLinePayments: {
        p1: {businessId: "biz", amountCents: 4000, method: "cash",
          reverted: false, createdAt: at("2026-10-02T15:00:00Z")},
        p2: {businessId: "biz", amountCents: 6000, method: "zelle",
          reverted: false, createdAt: at("2026-09-12T15:00:00Z")},
        p3: {businessId: "biz", amountCents: 500, method: "cash",
          reverted: true, createdAt: at("2026-10-02T15:00:00Z")},
        p4: {businessId: "other", amountCents: 70000, method: "cash",
          reverted: false, createdAt: at("2026-10-02T15:00:00Z")},
      },
      invoices: {
        i1: {businessId: "biz", status: "open", balanceCents: 2500},
        i2: {businessId: "biz", status: "paid", balanceCents: 0},
      },
      invoicePayments: {
        ip1: {businessId: "biz", amountCents: 1500, method: "check",
          paidOn: "2026-10-04", reverted: false},
      },
      barrelShipments: {
        b1: {businessId: "biz", status: "pending", paymentStatus: "succeeded",
          totalCents: 8000, paidAt: at("2026-10-03T12:00:00Z")},
      },
      cars: {c1: {businessId: "biz", status: "active", price: 9000}},
      carPurchases: {},
      supportCases: {s1: {businessId: "biz", status: "open"}},
    };
  }

  it("Today counts the month's real work and money for the owner",
      async () => {
        const {handlers} = handlersFor(todayData());
        const result = await handlers.getBusinessOverview(
            call("owner", {businessId: "biz"}));
        const today = result.today;
        assert.equal(result.complete, true);
        assert.equal(today.month, "2026-10");
        assert.equal(today.activity.current.packages, 11);
        assert.equal(today.activity.current.barrels, 30);
        assert.equal(today.activity.current.carsShipped, 2);
        assert.equal(today.activity.previous.packages, 5);
        assert.equal(today.activity.change.packages, 120);
        assert.equal(today.containers.loading, 1);
        assert.deepEqual(today.containers.list.map((c) => c.name),
            ["Conakry 12"]);
        assert.equal(today.queues.packageRequests, 2);
        assert.equal(today.queues.waitingPackages, 1);
        assert.equal(today.queues.openInvoices, 1);
        assert.equal(today.queues.barrelOrders, 1);
        assert.equal(today.queues.supportRequests, 1);
        assert.equal(today.owed.packagesCents, 6000);
        assert.equal(today.owed.invoicesCents, 2500);
        assert.equal(today.owed.totalCents, 8500);
        // Counter (package + invoice) and online, this month only.
        assert.equal(today.money.current.totalCents, 4000 + 1500 + 8000);
        assert.equal(today.money.current.byMethod.cash, 4000);
        assert.equal(today.money.current.byMethod.check, 1500);
        assert.equal(today.money.current.byMethod.online, 8000);
        assert.equal(today.money.previous.byMethod.zelle, 6000);
        assert.equal(today.listings.active, 1);
        assert.deepEqual(today.unavailable, []);
        // The legacy block stays for consoles on the previous bundle.
        assert.equal(result.overview.metrics.activeListings, 1);
      });

  it("Today shows staff only what their own tabs show", async () => {
    const {handlers} = handlersFor(todayData());
    const staff = await handlers.getBusinessOverview(
        call("containersStaff", {businessId: "biz"}));
    assert.equal(staff.today.activity.current.packages, 11);
    assert.equal(staff.today.owed.packagesCents, 6000);
    assert.equal(staff.today.owed.totalCents, null);
    assert.equal(staff.today.money, null);
    assert.equal(staff.today.queues.openInvoices, null);
    assert.equal(staff.overview, null, "no business-wide earnings");
    // Served from the same cached count, cut differently.
    const support = await handlers.getBusinessOverview(
        call("supportStaff", {businessId: "biz"}));
    assert.equal(support.cached, true);
    assert.equal(support.today.activity, null);
    assert.equal(support.today.containers, null);
    assert.equal(support.today.queues.supportRequests, 1);
    assert.equal(support.today.queues.packageRequests, null);
    assert.equal(support.today.listings, null);
  });

  it("Today answers when one read fails, says so, and does not cache it",
      async () => {
        const {handlers, db} = handlersFor(todayData());
        const collection = db.collection;
        db.collection = (name) => {
          if (name === "containerLinePayments") {
            throw new Error("FAILED_PRECONDITION: the query requires an index");
          }
          return collection(name);
        };
        const first = await handlers.getBusinessOverview(
            call("owner", {businessId: "biz"}));
        assert.equal(first.complete, false);
        assert.deepEqual(first.today.unavailable, ["packagePayments"]);
        // Everything else still answers.
        assert.equal(first.today.activity.current.packages, 11);
        assert.equal(first.today.money.current.byMethod.check, 1500);
        assert.equal(first.today.money.current.byMethod.cash, 0);
        assert.ok(!db.writes.some((p) => p.startsWith("consoleSummaryCache/")),
            "a partial answer is not cached");
        db.collection = collection;
        const second = await handlers.getBusinessOverview(
            call("owner", {businessId: "biz"}));
        assert.equal(second.cached, false);
        assert.equal(second.complete, true);
        assert.equal(second.today.money.current.byMethod.cash, 4000);
      });

  // Regression: the parking cache key embeds the viewer's zone, and an
  // unencoded "America/New_York" made the cache id a path - every ledger
  // and parking total failed ("Totals could not be loaded").
  for (const timeZone of ["America/New_York",
    "America/Argentina/Buenos_Aires", "Africa/Conakry", "UTC", ""]) {
    it(`ledger and parking totals load for a viewer in "${timeZone}"`,
        async () => {
          const data = {
            lotActivities: {}, lotActivityPayments: {}, lotExpenseLines: {},
            lotExpenseEntries: {},
            parkedCars: {},
            businesses: {biz: {name: "Biz", parkingTotalSpaces: 10}},
          };
          const {handlers, db} = handlersFor(data);
          const ledger = await handlers.getLotLedgerTotals(call("ledgerStaff",
              {businessId: "biz", year: 2026, timeZone}));
          assert.equal(ledger.complete, true);
          const parking = await handlers.getParkingTotals(call("parkingStaff",
              {businessId: "biz", year: 2026, timeZone}));
          assert.equal(parking.parking.year, 2026);
          const cacheWrites = db.writes
              .filter((path) => path.startsWith("consoleSummaryCache/"));
          assert.ok(cacheWrites.length > 0, "the ended-stays cache is written");
          for (const written of cacheWrites) {
            assert.equal(written.split("/").length, 2,
                `${written} is one document id`);
          }
          // The second call is served from the cache written by the first.
          const again = await handlers.getParkingTotals(call("parkingStaff",
              {businessId: "biz", year: 2026, timeZone}));
          assert.equal(again.parking.endedComputedAtMs,
              parking.parking.endedComputedAtMs);
        });
  }
});

describe("console totals: cache document ids", () => {
  it("encodes path separators and keeps plain keys unchanged", () => {
    assert.equal(cacheDocId("businessOverview__biz__cars"),
        "businessOverview__biz__cars");
    assert.equal(cacheDocId("parkingEnded__biz__2026__UTC"),
        "parkingEnded__biz__2026__UTC");
    const zoned = cacheDocId("parkingEnded__biz__2026__America/New_York");
    assert.equal(zoned, "parkingEnded__biz__2026__America%2FNew_York");
    assert.doesNotMatch(zoned, /\//);
  });

  it("never collides two zones and never yields an invalid id", () => {
    const a = cacheDocId("k__America/New_York");
    const b = cacheDocId("k__America_New_York");
    assert.notEqual(a, b);
    for (const key of ["", ".", "..", "__x__", "x".repeat(2000),
      "a/b/c/d", "biz with spaces/é"]) {
      const id = cacheDocId(key);
      assert.ok(id.length > 0 && id.length <= 400, key);
      assert.doesNotMatch(id, /\//);
      assert.notEqual(id, ".");
      assert.notEqual(id, "..");
      assert.doesNotMatch(id, /^__.*__$/);
    }
  });

  it("every cache read and write goes through the encoder", () => {
    const source = fs.readFileSync(
        path.join(__dirname, "..", "console_totals.js"), "utf8");
    const cacheDocs = source.match(
        /collection\(CACHE_COLLECTION\)\s*\.doc\(([^)]*\)?)\)/g) || [];
    assert.ok(cacheDocs.length >= 2);
    for (const use of cacheDocs) assert.match(use, /\.doc\(cacheDocId\(/);
  });
});

describe("the super admins' dashboard (getAdminOverview view)", () => {
  const at = (iso) => Date.parse(iso);
  const NOW = at("2026-12-20T15:00:00Z"); // 10 AM in New York.
  const stamp = (iso) => Timestamp.fromMillis(at(iso));
  const dashboard = (uid, data = {}) =>
    call(uid, {view: "dashboard", ...data});
  const store = () => ({
    platformConfig: {testRecords: {entries: {"business:demo": {}}}},
    businesses: {b1: {name: "Keren", status: "approved"},
      demo: {name: "Demo", status: "approved"}},
    packageRequests: {
      r1: {businessId: "b1", askId: "", status: "new", contactSealed: true,
        createdAtMs: at("2026-12-20T14:00:00Z"), submittedByUid: "u1",
        sender: {name: "Awa", phoneE164: ""}, pieces: [{kind: "box"}],
        shipMode: "sea", channel: "web", destinationCountryId: "guinea",
        destinationCountryName: "Guinea"},
      t1: {businessId: "demo", status: "new",
        createdAtMs: at("2026-12-20T14:00:00Z"), sender: {name: "Demo"}},
    },
    packageRequestContacts: {r1: {sender: {phoneE164: "+12125550101"}}},
    containerLines: {l1: {businessId: "b1", ownerKind: "customer",
      createdAt: stamp("2026-12-19T15:00:00Z"), priceCents: 20000,
      paidCents: 5000, customerPhone: "+12125550101"}},
    users: {u1: {role: "customer", fullName: "Awa",
      createdAt: stamp("2026-12-20T13:00:00Z")}},
    countryWaitlist: {"12125550199_mali": {countryId: "mali",
      countryName: "Mali", name: "Issa", phone: "+12125550199",
      createdAt: stamp("2026-12-18T15:00:00Z")}},
    businessApplications: {a1: {businessId: "new", businessName: "New Co",
      ownerName: "Bah", ownerPhone: "+12125550188",
      submittedAt: stamp("2026-12-17T15:00:00Z")}},
    appDownloadDays: {"apple_2026-12-18": {store: "apple",
      day: "2026-12-18", first: 3, again: 1}},
    appDownloadState: {summary: {apple: {through: "2026-12-18", first: 9}}},
    billingMonths: {m1: {businessId: "b1", status: "closed",
      unpaidCents: 4500}, m2: {businessId: "b1", status: "open",
      unpaidCents: 100}},
  });

  it("is for super admins only, whatever the view was before", async () => {
    const {handlers, db} = handlersFor(store(), {clock: {ms: NOW}});
    for (const uid of ["bareAdmin", "financeAdmin", "owner", "customer"]) {
      await assert.rejects(handlers.getAdminOverview(dashboard(uid)),
          {code: "permission-denied"});
    }
    await assert.rejects(handlers.getAdminOverview(dashboard(null)),
        {code: "unauthenticated"});
    await assert.rejects(handlers.getAdminOverview(call("superAdmin",
        {view: "dashboard"}, {verified: false})),
    {code: "permission-denied"});
    assert.deepEqual(db.reads, []);
  });

  it("leaves the old answer alone without the view", async () => {
    const {handlers, db} = handlersFor(store(), {clock: {ms: NOW}});
    for (const data of [{}, {view: "other"}, {days: 7}]) {
      const answer = await handlers.getAdminOverview(call("superAdmin",
          data));
      assert.deepEqual(Object.keys(answer), ["users", "businesses", "cars",
        "barrelShipments", "freightShipments", "purchases", "applications",
        "missingProfiles", "computedAtMs"]);
    }
    assert.equal(db.writes.length, 0);
  });

  it("answers from the records, with no phone number in it", async () => {
    const {handlers, db} = handlersFor(store(), {clock: {ms: NOW}});
    const answer = await handlers.getAdminOverview(
        dashboard("superAdmin", {days: 7}));
    assert.equal(answer.days, 7);
    assert.equal(answer.complete, true);
    assert.equal(answer.computedAtMs, NOW);
    assert.deepEqual(answer.kpis.requests, {value: 1, prev: 0});
    assert.deepEqual(answer.kpis.accounts, {value: 1, prev: 0});
    assert.deepEqual(answer.kpis.packages, {value: 1, prev: 0});
    assert.deepEqual(answer.kpis.downloads, {value: 3, prev: 0});
    // The sealed number says the request and the package are one customer.
    assert.equal(answer.repeat.customers, 1);
    assert.equal(answer.repeat.repeatCustomers, 1);
    assert.deepEqual(answer.bills, {unpaidCents: 4500, byBusiness: [
      {businessId: "b1", name: "Keren", unpaidCents: 4500}]});
    assert.deepEqual(answer.companies.map((c) => [c.businessId, c.asked,
      c.waiting, c.unpaidCents]), [["b1", 1, 1, 4500]]);
    assert.deepEqual(answer.waitlist, [{countryId: "mali",
      countryName: "Mali", count: 1}]);
    assert.deepEqual(answer.activity.map((a) => a.kind), ["request_sent",
      "account", "packages", "waitlist", "application"]);
    assert.doesNotMatch(JSON.stringify(answer), /2125550/);
    // One read per collection, whatever the number of rows.
    assert.equal(new Set(db.reads).size, db.reads.length);
  });

  it("keeps each period five minutes, and refreshes after one", async () => {
    const clock = {ms: NOW};
    const data = store();
    const {handlers, db} = handlersFor(data, {clock});
    const ask = (more) => handlers.getAdminOverview(
        dashboard("superAdmin", more));
    assert.equal((await ask()).days, 30);
    assert.deepEqual(db.writes,
        ["consoleSummaryCache/adminDashboard__v1__30"]);
    data.packageRequests.r2 = {...data.packageRequests.r1,
      submittedByUid: "u2"};
    const reads = db.reads.length;
    const again = await ask({refresh: true});
    assert.equal(again.kpis.requests.value, 1, "younger than a minute");
    assert.equal(db.reads.length, reads);
    clock.ms += 61 * 1000;
    assert.equal((await ask()).kpis.requests.value, 1);
    assert.equal((await ask({refresh: true})).kpis.requests.value, 2);
    data.packageRequests.r3 = {...data.packageRequests.r1};
    clock.ms += 5 * 60 * 1000;
    assert.equal((await ask()).kpis.requests.value, 3, "expired");
    // Another period has its own entry; a strange one is the default.
    assert.equal((await ask({days: 90})).days, 90);
    assert.equal((await ask({days: 12})).days, 30);
    assert.equal((await ask({days: "x"})).days, 30);
  });

  it("says when a part was not read, and does not keep that", async () => {
    const {handlers, db} = handlersFor(store(), {clock: {ms: NOW}});
    const collection = db.collection;
    db.collection = (name) => {
      if (name !== "billingMonths") return collection(name);
      const broken = collection(name);
      broken.with = () => broken;
      broken.get = async () => {
        throw new Error("no index");
      };
      return broken;
    };
    const answer = await handlers.getAdminOverview(dashboard("superAdmin"));
    assert.equal(answer.complete, false);
    assert.equal(answer.companies[0].unpaidCents, null);
    assert.deepEqual(answer.bills, {unpaidCents: null, byBusiness: []});
    assert.equal(answer.kpis.requests.value, 1);
    assert.deepEqual(db.writes, []);
  });

  it("only asks for what an index serves", () => {
    const {indexes, fieldOverrides = []} = JSON.parse(fs.readFileSync(
        path.join(__dirname, "..", "..", "firestore.indexes.json"), "utf8"));
    assert.ok(indexes.some((index) =>
      index.collectionGroup === "billingMonths" &&
      index.fields.map((f) => f.fieldPath).join() === "status,unpaidCents"));
    const read = ["packageRequests", "packageAsks", "containerLines", "users",
      "businessApplications", "countryWaitlist", "appDownloadDays"];
    assert.deepEqual(fieldOverrides.filter((o) =>
      read.includes(o.collectionGroup)), []);
  });
});

describe("console totals callables: wiring", () => {
  const root = path.join(__dirname, "..");
  const index = fs.readFileSync(path.join(root, "index.js"), "utf8");
  const rules = fs.readFileSync(path.join(root, "..", "firestore.rules"),
      "utf8");

  it("exports every handler with the browser callable options", () => {
    const options = index.match(
        new RegExp("const CONSOLE_TOTALS_CALLABLE_OPTIONS = " +
          "Object\\.freeze\\(\\{([^}]*)\\}\\)"));
    assert.ok(options, "shared options object missing");
    assert.match(options[1], /enforceAppCheck: ENFORCE_APP_CHECK/);
    assert.match(options[1], /cors: true/);
    assert.match(options[1], /invoker: "public"/);
    for (const name of ["getBusinessOverview", "getInvoiceBoardTotals",
      "getLotLedgerTotals", "getParkingTotals", "getAdminOverview",
      "getPlatformEarnings"]) {
      assert.match(index, new RegExp(`exports\\.${name} = onCall\\(` +
        `CONSOLE_TOTALS_CALLABLE_OPTIONS,\\s*consoleTotals\\.${name}\\);`));
    }
  });

  it("keeps the summary cache out of every client's reach", () => {
    assert.doesNotMatch(rules, /consoleSummaryCache/);
    assert.doesNotMatch(rules, /match \/\{document=\*\*\}/);
  });
});
