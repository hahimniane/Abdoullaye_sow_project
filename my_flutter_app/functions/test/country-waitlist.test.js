"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const waitlist = require("../country_waitlist");
const {createCountryWaitlist} = require("../country_waitlist_handlers");
const {createAppDownloads} = require("../app_downloads_handlers");
const templates = require("../whatsapp_templates");
const flowLib = require("../whatsapp_package_flow");

const GOOD = {countryId: "mali", name: "  Awa  Traore ",
  phone: "+223 70 12 34 56", fromText: "", itemKind: "barrel",
  consent: true, lang: "fr", source: "app"};

test("validates a submission and cleans it", () => {
  const out = waitlist.validateJoin(GOOD);
  assert.deepEqual(out.errors, []);
  assert.equal(out.value.name, "Awa Traore");
  assert.equal(out.value.phone, "+22370123456");
  assert.equal(out.value.fromText, "United States");
  assert.equal(out.value.countryName, "Mali");
  assert.equal(out.value.lang, "fr");
  assert.equal(out.value.source, "app");
});

test("refuses each bad field with its own reason", () => {
  const reasons = (patch) => waitlist.validateJoin({...GOOD, ...patch}).errors;
  assert.deepEqual(reasons({countryId: "atlantis"}), ["country_invalid"]);
  // Only the number is asked: no name and no kind is a good answer.
  assert.deepEqual(reasons({name: " ", itemKind: ""}), []);
  assert.deepEqual(reasons({phone: "70123456"}), ["phone_invalid"]);
  assert.deepEqual(reasons({itemKind: "boat"}), ["item_kind_invalid"]);
  assert.deepEqual(reasons({consent: "yes"}), ["consent_required"]);
  assert.deepEqual(reasons({name: "x".repeat(81)}), ["text_too_long"]);
  assert.deepEqual(reasons({fromText: "y".repeat(81)}), ["text_too_long"]);
  assert.equal(waitlist.validateJoin({...GOOD, source: "other"}).value.source,
      "web");
});

test("document id is the digits and the country", () => {
  assert.equal(waitlist.docId("+223 70-12", "mali"), "2237012_mali");
});

test("served set follows the catalog id, then the name", () => {
  const served = waitlist.servedCountryIds([
    {country: {id: "guinea", name: "Guinea"}},
    {country: {id: "ivory", name: "Côte d'Ivoire"}},
    {country: {id: "zz-odd", name: "Nowhere"}},
  ]);
  assert.ok(waitlist.isServed("guinea", served));
  assert.ok(waitlist.isServed("c-te-d-ivoire", served));
  assert.ok(waitlist.isServed("zz-odd", served));
  assert.ok(!waitlist.isServed("mali", served));
});

test("waitlistDue: only untold entries of served countries", () => {
  const served = new Set(["mali"]);
  const rows = [
    {id: "a", data: {countryId: "mali", notifiedAt: null}},
    {id: "b", data: {countryId: "mali", notifiedAt: {}}},
    {id: "c", data: {countryId: "ghana", notifiedAt: null}},
  ];
  assert.deepEqual(waitlist.waitlistDue(rows, served).map((r) => r.id), ["a"]);
});

test("counts per country, most people first", () => {
  const rows = waitlist.countByCountry([
    {data: {countryId: "ghana", countryName: "Ghana", createdAtMs: 5}},
    {data: {countryId: "mali", countryName: "Mali", createdAtMs: 9,
      notifiedAt: true}},
    {data: {countryId: "mali", countryName: "Mali", createdAtMs: 7}},
  ]);
  assert.deepEqual(rows.map((r) => [r.countryId, r.count, r.notified,
    r.latestMs]), [["mali", 2, 1, 9], ["ghana", 1, 0, 5]]);
});

test("the words, English and French", () => {
  assert.equal(waitlist.thankYouText("en", "Mali"),
      "Thanks. We'll message you on WhatsApp as soon as a company ships to " +
      "Mali.");
  assert.match(waitlist.thankYouText("fr", "Mali"), /WhatsApp/);
  assert.match(waitlist.vettingText("en", "Mali"), /vetting trusted/);
  const rows = [{countryId: "mali", countryName: "Mali", count: 2},
    {countryId: "ghana", countryName: "Ghana", count: 1}];
  assert.equal(waitlist.waitlistSentence("en", rows),
      "2 people are waiting for Mali, 1 for Ghana.");
  assert.equal(waitlist.waitlistSentence("en", [rows[1]]),
      "1 person is waiting for Ghana.");
  assert.match(waitlist.waitlistSentence("fr", rows), /^2 personnes /);
  assert.equal(waitlist.waitlistSentence("en", []), "");
});

test("the morning message adds the sentence, or stands alone", () => {
  const rows = [{countryId: "mali", countryName: "Mali", count: 2}];
  const accounts = {title: "Laawol: 1 new account", body: "1 staff."};
  assert.equal(waitlist.morningMessage("en", accounts, rows).body,
      "1 staff. 2 people are waiting for Mali.");
  assert.equal(waitlist.morningMessage("en", null, rows).title,
      "Laawol: waiting for a country");
  assert.equal(waitlist.morningMessage("en", accounts, []), accounts);
  assert.equal(waitlist.morningMessage("en", null, []), null);
});

test("Africa list: 54 catalog countries", () => {
  assert.equal(waitlist.africanCountries().length, 54);
  assert.equal(waitlist.countryByTypedName("  mali ").id, "mali");
  assert.equal(waitlist.countryByTypedName("Côte d’Ivoire").code, "CI");
  assert.equal(waitlist.countryByTypedName("nowhere"), null);
});

test("the template message", () => {
  const body = templates.countryAvailableTemplateMessage({
    phone: "+223 70 12 34 56", name: "Awa", country: "Mali", language: "fr"});
  assert.equal(body.to, "22370123456");
  assert.equal(body.template.name, "country_available");
  assert.equal(body.template.language.code, "fr");
  assert.deepEqual(body.template.components[0].parameters.map((p) => p.text),
      ["Awa", "Mali"]);
  assert.equal(templates.COUNTRY_AVAILABLE_BUTTON_URL,
      "https://customer.laawoldigital.com/?service=barrel");
});

/**
 * @param {object} store Documents by path.
 * @return {object} A tiny Firestore.
 */
function fakeDb(store) {
  const refOf = (path) => ({path, id: path.split("/").pop(),
    get: async () => ({exists: path in store, data: () => store[path]}),
    update: async (patch) => {
      store[path] = {...store[path], ...patch};
    }});
  return {
    store,
    doc: refOf,
    collection: (name) => ({
      doc: (id) => refOf(`${name}/${id}`),
      where: (...first) => {
        const filters = [first];
        let max = Infinity;
        const query = {
          where: (...next) => {
            filters.push(next);
            return query;
          },
          limit: (n) => {
            max = n;
            return query;
          },
          get: async () => {
            const keep = (d) => filters.every(([field, op, value]) =>
              op === "in" ? value.includes(d[field]) :
                (d[field] ?? null) === value);
            const docs = Object.keys(store).filter((k) =>
              k.startsWith(`${name}/`) && keep(store[k])).slice(0, max)
                .map((k) => ({id: k.split("/")[1], ref: refOf(k),
                  data: () => store[k]}));
            return {empty: docs.length === 0, docs};
          },
        };
        return query;
      },
    }),
    runTransaction: async (fn) => fn({
      get: (ref) => ref.get(),
      set: (ref, data) => {
        store[ref.path] = {...(store[ref.path] || {}), ...data};
      },
      update: (ref, data) => {
        store[ref.path] = {...store[ref.path], ...data};
      },
    }),
  };
}

const FV = {serverTimestamp: () => "NOW"};

/**
 * @param {object} store Documents.
 * @param {object} over Dependency overrides.
 * @return {object} The handlers and the messages sent.
 */
function harness(store, over = {}) {
  const sent = [];
  const handlers = createCountryWaitlist({
    db: fakeDb(store), FieldValue: FV, Timestamp: {}, logger: {warn() {}},
    servedIds: async () => new Set(["guinea"]),
    refuse: (status, reason, details) => Object.assign(new Error(reason),
        {code: status, details: {reason, ...details}}),
    sendWhatsApp: async (body) => {
      sent.push(body);
      return {ok: true, messageId: "w1"};
    },
    whatsappConfigured: () => true,
    ...over,
  });
  return {handlers, sent};
}

test("join: writes one document, repeats update it", async () => {
  const store = {};
  const {handlers} = harness(store);
  const first = await handlers.join(GOOD, {uid: "", source: "web"});
  assert.equal(first.created, true);
  const key = "countryWaitlist/22370123456_mali";
  assert.equal(store[key].notifiedAt, null);
  assert.equal(store[key].uid, null);
  assert.equal(store[key].source, "web");
  store[key].notifiedAt = "TOLD";
  const second = await handlers.join({...GOOD, name: "Awa T"},
      {uid: "u1", source: "web"});
  assert.equal(second.created, false);
  assert.equal(store[key].name, "Awa T");
  assert.equal(store[key].notifiedAt, "TOLD");
  // The short form sends only the number: the name and kind are kept.
  await handlers.join({...GOOD, name: "", itemKind: ""},
      {uid: "", source: "web"});
  assert.equal(store[key].name, "Awa T");
  assert.equal(store[key].itemKind, "barrel");
  assert.equal(Object.keys(store).length, 1);
});

test("join: refuses a served country and a bad form", async () => {
  const {handlers} = harness({});
  await assert.rejects(handlers.join({...GOOD, countryId: "guinea"},
      {uid: "", source: "web"}), {code: "failed-precondition"});
  await assert.rejects(handlers.join({...GOOD, consent: false},
      {uid: "", source: "web"}), {code: "invalid-argument"});
});

test("notify: off does nothing and marks nobody", async () => {
  const entry = {countryId: "guinea", phone: "+224620000000", name: "A",
    lang: "en", notifiedAt: null};
  for (const config of [undefined, {notifyEnabled: false}]) {
    const store = {"countryWaitlist/1_guinea": {...entry}};
    if (config) store["appConfig/countryWaitlist"] = config;
    const {handlers, sent} = harness(store);
    assert.equal((await handlers.notify()).outcome, "off");
    assert.equal(sent.length, 0);
    assert.equal(store["countryWaitlist/1_guinea"].notifiedAt, null);
  }
});

test("notify: tells served countries once, in their language", async () => {
  const store = {
    "appConfig/countryWaitlist": {notifyEnabled: true},
    "countryWaitlist/1_guinea": {countryId: "guinea", phone: "+224620000000",
      name: "Awa", lang: "fr", notifiedAt: null},
    "countryWaitlist/2_mali": {countryId: "mali", phone: "+22370123456",
      name: "B", lang: "en", notifiedAt: null},
  };
  const {handlers, sent} = harness(store);
  const out = await handlers.notify();
  assert.deepEqual([out.told, out.failed], [1, 0]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "224620000000");
  assert.equal(sent[0].template.language.code, "fr");
  assert.equal(store["countryWaitlist/1_guinea"].notifiedAt, "NOW");
  assert.equal(store["countryWaitlist/2_mali"].notifiedAt, null);
  assert.equal((await handlers.notify()).told, 0);
  assert.equal(sent.length, 1);
});

test("notify: a passing failure retries, a refusal does not", async () => {
  const store = {
    "appConfig/countryWaitlist": {notifyEnabled: true},
    "countryWaitlist/1_guinea": {countryId: "guinea", phone: "+224620000000",
      name: "A", lang: "en", notifiedAt: null},
  };
  let result = {ok: false, httpStatus: 0, error: "timeout"};
  const {handlers} = harness(store, {sendWhatsApp: async () => result});
  await handlers.notify();
  assert.equal(store["countryWaitlist/1_guinea"].notifiedAt, null);
  assert.equal(store["countryWaitlist/1_guinea"].notifyStatus, "retry");
  result = {ok: false, httpStatus: 400, error: "stopped"};
  await handlers.notify();
  assert.equal(store["countryWaitlist/1_guinea"].notifiedAt, "NOW");
  assert.equal(store["countryWaitlist/1_guinea"].notifyStatus, "failed");
});

test("notify: a long line for other countries never hides who is due",
    async () => {
      const store = {"appConfig/countryWaitlist": {notifyEnabled: true}};
      for (let i = 0; i < waitlist.NOTIFY_BATCH + 50; i += 1) {
        store[`countryWaitlist/${1000 + i}_mali`] = {countryId: "mali",
          countryName: "Mali", phone: `+223${1000 + i}`, name: "M",
          lang: "fr", notifiedAt: null};
      }
      store["countryWaitlist/9_guinea"] = {countryId: "guinea",
        countryName: "Guinea", phone: "+2249", name: "G", lang: "en",
        notifiedAt: null};
      const {handlers, sent} = harness(store);
      const out = await handlers.notify();
      assert.equal(out.told, 1);
      assert.equal(sent.length, 1);
      assert.equal(store["countryWaitlist/9_guinea"].notifyStatus, "sent");
      assert.equal(store["countryWaitlist/1000_mali"].notifiedAt, null);
    });

test("notify: waits when WhatsApp is not connected", async () => {
  const store = {"appConfig/countryWaitlist": {notifyEnabled: true},
    "countryWaitlist/1_guinea": {countryId: "guinea", notifiedAt: null}};
  const {handlers} = harness(store, {whatsappConfigured: () => false});
  assert.equal((await handlers.notify()).outcome, "not_configured");
  assert.equal(store["countryWaitlist/1_guinea"].notifiedAt, null);
});

test("the morning push carries the waitlist sentence", async () => {
  const NINE_TEN = Date.UTC(2026, 11, 15, 14, 10);
  const sent = [];
  const docs = {};
  const db = {
    collection: (name) => ({
      doc: (id) => ({id, path: `${name}/${id}`,
        get: async () => ({exists: false, data: () => ({})})}),
      where: () => ({where: () => ({limit: () => ({get: async () =>
        ({docs: []})})})}),
    }),
    doc: (path) => ({path, get: async () => ({exists: false})}),
    runTransaction: async (fn) => fn({
      get: async () => ({exists: false, data: () => ({})}),
      set: (ref, data) => {
        docs[ref.path] = data;
      },
    }),
  };
  const handlers = createAppDownloads({db,
    admins: async () => [{id: "boss", role: "admin",
      adminRole: "superAdmin"}],
    isBlocked: () => false, logger: {info() {}, warn() {}},
    notify: async (m) => sent.push(m), now: () => NINE_TEN,
    waitlistCounts: async () => [{countryId: "mali", countryName: "Mali",
      count: 2}]});
  assert.equal(await handlers.sendNewAccountsSummary(), "sent");
  assert.equal(sent[0].body, "2 people are waiting for Mali.");
});

test("WhatsApp form: the not-listed row, the screen, the doc", async () => {
  const json = flowLib.flowJson();
  assert.ok(json.routing_model.WHERE.includes("WAITLIST"));
  assert.ok(flowLib.SCREENS.includes("WAITLIST"));
  const saved = [];
  const joined = [];
  const session = {phone: "+16465550100", lang: "en", slug: "",
    profileName: "Fatou", expiresAtMs: 9e15};
  const flow = flowLib.createPackageFlow({
    loadSession: async () => session,
    saveSession: async (t, patch) => saved.push(patch),
    loadOptions: async () => ({business: null, options: [{businessId: "a",
      businessName: "Company A", country: {id: "guinea", name: "Guinea"}}]}),
    joinWaitlist: async (data) => {
      joined.push(data);
      return {success: true};
    },
    waitlistEnabled: async () => true,
    nowMs: () => 1,
  });
  const init = await flow.handle({action: "INIT", flow_token: "tok"});
  const last = init.data.countries[init.data.countries.length - 1];
  assert.equal(last.id, "not-listed");
  for (const lang of ["en", "fr"]) {
    const title = flowLib.words(lang).notListed;
    assert.ok(title.length <= 30, title);
  }
  const where = await flow.handle({action: "data_exchange",
    flow_token: "tok", data: {screen: "WHERE", country: "not-listed",
      mode: "sea"}});
  assert.equal(where.screen, "WAITLIST");
  assert.ok(where.data.wl_countries.length <= 200);
  assert.ok(!where.data.wl_countries.some((c) => c.id === "guinea"));
  assert.equal(where.data.wl_countries.at(-1).id, "other");
  const bad = await flow.handle({action: "data_exchange",
    flow_token: "tok", data: {screen: "WAITLIST", country: "other",
      other: "Narnia", kind: "barrel"}});
  assert.equal(bad.screen, "WAITLIST");
  assert.ok(bad.data.error_message);
  const done = await flow.handle({action: "data_exchange",
    flow_token: "tok", data: {screen: "WAITLIST", country: "other",
      other: "mali", kind: "car"}});
  assert.equal(done.screen, "SUCCESS");
  assert.equal(done.data.extension_message_response.params.waitlist_country,
      "mali");
  assert.deepEqual([joined[0].countryId, joined[0].name, joined[0].phone,
    joined[0].itemKind, joined[0].consent], ["mali", "Fatou",
    "+16465550100", "car", true]);
  assert.ok(saved.length > 0);
});
