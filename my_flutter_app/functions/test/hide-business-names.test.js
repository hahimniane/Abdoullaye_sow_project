"use strict";

// Company names hidden until they answer (docs/HIDE_BUSINESS_NAMES.md): what
// the form may know, who is asked, what the customer sees and reads, and the
// WhatsApp form. With the switch off nothing here is reached.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");

const asks = require("../package_asks");
const flow = require("../whatsapp_package_flow");
const hidden = require("../hidden_businesses");
const pricing = require("../package_pricing_switch");
const requests = require("../package_requests");
const requestMessages = require("../request_messages");
const templates = require("../whatsapp_templates");

const HOUR = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 3, 15, 0, 0);

// A requestOption row; `extra` wins.
const option = (id, extra = {}) => ({
  businessId: id, businessName: `Company ${id.toUpperCase()}`,
  businessPhone: "+16465550100", profileImageUrl: "https://x/logo.png",
  slug: `company-${id}`, country: {id: "gn", name: "Guinea"},
  barrelPriceCents: 30000, takesBarrels: true, cardBarrelBooking: true,
  area: {city: "Bronx", state: "NY"}, takesCars: false,
  bringIn: {available: true, locations: [{id: "l1", label: "Shop",
    address: "1 Main St", hours: {}}]},
  collect: {available: false, areas: ""}, timeZone: "America/New_York",
  routes: {sea: {items: [{id: `i_${id}_tv`, categoryId: "electronics",
    label: "TV", priceCents: 9000, includedLb: 0}],
  perLbCents: {clothing: 300}, boxPricesCents: {medium: 6000}}, air: null},
  departures: {sea: {dateKey: "2026-12-20"}}, shipsBySea: true,
  shipsByAir: false, rating: 4.5, reviewCount: 9, coversLoss: true,
  pickupPricing: {flatFeeCents: 2500}, ask: {slow: false, answerRate: 1},
  ...extra,
});
const air = (id, extra = {}) => option(id, {shipsByAir: true,
  routes: {sea: null, air: {items: [{id: `i_${id}_phone`,
    categoryId: "electronics", label: "phone", priceCents: 4000,
    includedLb: 1}], perLbCents: {food: 900}, boxPricesCents: {},
  unit: "kg"}}, ...extra});
const carsOnly = (id, extra = {}) => option(id, {carsOnly: true,
  takesCars: true, takesBarrels: false, barrelPriceCents: null, ...extra});

describe("the switch", () => {
  const made = (doc) => pricing.createPackagePricingSwitch({
    read: async () => doc, nowMs: () => 1, fresh: () => true, warn: () => {}});

  it("off when missing, on only for a client that can do without", async () => {
    assert.equal(pricing.businessNamesHiddenIn(undefined), false);
    assert.equal(pricing.businessNamesHiddenIn({businessNamesHidden: "yes"}),
        false);
    const on = made({businessNamesHidden: true});
    assert.equal(await on.namesHidden(), true);
    assert.equal(await on.namesHiddenFor({}), false);
    assert.equal(await on.namesHiddenFor({hidesBusinessNames: true}), true);
    // A customer with an account always sees the companies and chooses.
    assert.equal(await on.namesHiddenFor({hidesBusinessNames: true}, true),
        false);
    assert.equal(await made(null).namesHiddenFor({hidesBusinessNames: true}),
        false);
    // One switch does not move the other.
    assert.equal(await on.barrelsHidden(), false);
  });
});

describe("what the form may know", () => {
  it("says nothing about who, how many or how much", () => {
    const one = hidden.mergedOptions([option("a")]);
    const many = hidden.mergedOptions(["a", "b", "c", "d"].map((id) =>
      option(id)));
    assert.deepEqual(many, one, "four companies read like one");
    const said = JSON.stringify(many);
    for (const secret of ["Company", "company-", "6465550100", "logo", "Main",
      "Bronx", "9000", "30000", "6000", "\"ask\"", "i_a_tv", "4.5", "l1",
      "2026-12-20", "2500"]) {
      assert.doesNotMatch(said, new RegExp(secret), secret);
    }
    assert.equal(many[0].businessId, "");
    assert.equal(many[0].barrelPriceCents, null);
    assert.equal(many[0].takesBarrels, true);
    assert.deepEqual(many[0].routes.sea, {items: [{id: "electronics|tv",
      categoryId: "electronics", label: "TV", priceCents: null,
      includedLb: 0}], perLbCents: {}, boxPricesCents: {},
    weightCategories: ["clothing"]});
  });

  it("one row per way: country, Sea or Air, bring in or collect", () => {
    const rows = hidden.mergedOptions([
      option("a", {collect: {available: true, areas: "Bronx"}}),
      air("b", {shipsBySea: false}),
      option("c", {country: {id: "sl", name: "Sierra Leone"}})]);
    assert.deepEqual(rows.map((r) => [r.country.id, r.shipsBySea ? "sea" :
      "air", r.bringIn.available ? "bring_in" : "collect"]), [
      ["gn", "sea", "bring_in"], ["gn", "sea", "collect"],
      ["gn", "air", "bring_in"], ["sl", "sea", "bring_in"]]);
    // A kilo list reads in pounds; the smallest limit is the one shown.
    assert.equal(rows[2].routes.air.items[0].includedLb, 2.2);
    assert.deepEqual(hidden.mergedOptions([]), []);
  });

  it("a car is never offered by air", () => {
    const rows = hidden.mergedOptions([air("a", {takesCars: true}),
      carsOnly("b")]);
    const by = (mode) => rows.filter((r) => mode === "air" ? r.shipsByAir :
      r.shipsBySea);
    assert.equal(by("air").some((r) => r.takesCars), false);
    assert.equal(by("sea").every((r) => r.takesCars), true);
    assert.equal(rows.filter((r) => r.carsOnly).length, 1);
  });
});

describe("who is asked", () => {
  const box = {kind: "box", boxSize: "medium", quantity: 1};
  const car = {kind: "car", car: {}};
  const want = (extra) => ({countryId: "gn", shipMode: "sea",
    handoff: "bring_in", pieces: [box], ...extra});
  const ids = (options, extra) => hidden.companiesFor(options, want(extra))
      .companies.map((c) => c.businessId + (c.leftOut ? `-${c.leftOut}` : ""));
  const all = [option("a"), option("b", {takesCars: true}), carsOnly("c"),
    option("d", {collect: {available: true, areas: ""}}),
    option("e", {country: {id: "sl", name: "Sierra Leone"}}),
    air("f", {shipsBySea: false, takesCars: true})];

  it("every company that takes it, one is enough", () => {
    assert.deepEqual(ids(all), ["a", "b", "d"]);
    assert.deepEqual(ids(all, {handoff: "collect"}), ["d"]);
    assert.deepEqual(ids(all, {shipMode: "air"}), ["f"]);
    assert.deepEqual(ids(all, {countryId: "sl"}), ["e"]);
    assert.deepEqual(hidden.companiesFor(all, want({countryId: "ml"})),
        {companies: [], reason: "ask_nobody"});
  });

  it("a car goes to who takes cars, never by air", () => {
    assert.deepEqual(ids(all, {pieces: [car]}), ["b", "c"]);
    assert.deepEqual(ids(all, {pieces: [car, box]}), ["b"], "whole basket");
    assert.deepEqual(ids([option("a"), carsOnly("c")], {pieces: [car, box]}),
        ["a-cars", "c-packages"], "nobody takes it all: each says its part");
    assert.equal(hidden.companiesFor(all, want({pieces: [car],
      shipMode: "air"})).reason, "car_not_offered");
  });

  it("slow ones last, forty at most", () => {
    const many = Array.from({length: 60}, (_, i) => option(`b${i}`,
        i === 0 ? {ask: {slow: true}} : {}));
    const asked = ids(many);
    assert.equal(asked.length, hidden.MAX_COMPANIES);
    assert.equal(asked.includes("b0"), false);
  });

  it("each company gets its own item, or prices it itself", () => {
    const tv = {priceItemId: "electronics|tv", label: "TV", quantity: 2};
    const route = option("a").routes.sea;
    assert.equal(hidden.piecesForCompany([tv], route, "")[0].priceItemId,
        "i_a_tv");
    const other = hidden.piecesForCompany([tv], null, "")[0];
    assert.equal(other.label, "TV");
    assert.notEqual(other.priceItemId, "electronics|tv");
    assert.deepEqual(hidden.piecesForCompany([car, box], null, "cars"),
        [box]);
    assert.deepEqual(hidden.piecesForCompany([car, box], null, "packages"),
        [car]);
  });
});

const ask = (extra = {}) => ({id: "ask1", token: "T".repeat(43),
  status: "open", namesHidden: true, businessIds: [], children: {}, count: 0,
  sender: {name: "Fatou", phoneE164: "+16465550100"}, receiver: {name: "M"},
  language: "en", shipMode: "air", handoff: "bring_in",
  destinationCountryId: "gn", destinationCountryName: "Guinea",
  timeZone: "America/New_York", createdAtMs: T0, answerByMs: T0 + 24 * HOUR,
  endsAtMs: T0 + 48 * HOUR, remindAtMs: T0 + 42 * HOUR, messages: {},
  chosenRequestId: "", ...extra});
const child = (id, extra = {}, state = {}) => ({id, businessId: id,
  businessName: `Company ${id.toUpperCase()}`, code: `R-${id}234`,
  token: `tok-${id}`, status: "new", handoff: "bring_in", language: "en",
  timeZone: "America/New_York", sender: {name: "Fatou"},
  pieces: [{id: "p1", kind: "barrel", description: "", photoPaths: []}],
  ask: {namesHidden: true, count: 4, state: "open", questions: [],
    answerByMs: T0 + 24 * HOUR, endsAtMs: T0 + 48 * HOUR, ...state}, ...extra});
const priced = (id, cents, state = {}) => child(id, {status: "estimate_sent",
  estimate: {version: 1, totalCents: cents, sentAtMs: T0,
    pieces: [{id: "p1", cents}]}}, state);
const question = {id: "q1", text: "What is it?", textFr: "C'est quoi ?",
  askedAtMs: T0, answer: ""};
const options = Object.fromEntries(["a", "b", "c", "d"].map((id) => [id,
  {rating: 4, reviewCount: 3, profileImageUrl: `https://x/${id}.png`,
    locations: [{id: "l", label: `Shop ${id}`, address: "1 Main"}]}]));

describe("what the customer sees after Send", () => {
  const view = (list, extra = {}) => asks.askView(ask(extra), list, {options},
      T0 + HOUR);

  it("only who sent a price, and never how many", () => {
    const v = view([priced("a", 17500), child("b"),
      child("c", {}, {state: "declined"}),
      child("d", {}, {state: "no_answer"})]);
    assert.equal(v.namesHidden, true);
    assert.deepEqual(v.offers.map((o) => [o.businessName, o.totalCents]),
        [["Company A", 17500]]);
    assert.equal("count" in v, false);
    assert.equal("answeredCount" in v, false);
    assert.equal(v.pricedCount, 1);
    assert.doesNotMatch(JSON.stringify(v), /Company [BCD]|Shop [bcd]/);
    const none = view([child("a"), child("b")]);
    assert.deepEqual(none.offers, []);
    assert.equal(none.pieces.length, 1, "what was sent is still there");
  });

  it("a question reads as a company asking, until it sends a price", () => {
    const v = view([child("b", {}, {questions: [question]})]);
    assert.equal(v.offers.length, 1);
    const [offer] = v.offers;
    assert.equal(offer.anonymous, true);
    assert.deepEqual([offer.businessId, offer.businessName,
      offer.profileImageUrl, offer.rating, offer.when.locations],
    ["", "", "", null, []]);
    assert.equal(offer.questions[0].text, "What is it?");
    assert.doesNotMatch(JSON.stringify(v), /Company B|Shop b/);
    const answered = view([priced("b", 5000, {questions: [question]})]);
    assert.equal(answered.offers[0].businessName, "Company B");
    assert.equal("anonymous" in answered.offers[0], false);
  });

  it("a company that only asked a question has no phone, even for the " +
      "owner (docs/BUSINESS_NUMBERS.md)", () => {
    const v = asks.askView(ask(), [child("b", {}, {questions: [question]}),
      priced("a", 5000)], {options, phonesForAccount: true,
      phones: {a: "+16465550100", b: "+16465550199"}}, T0 + HOUR);
    const named = v.offers.find((o) => o.businessName === "Company A");
    assert.equal(named.businessPhoneE164, "+16465550100");
    const unnamed = v.offers.find((o) => o.anonymous === true);
    assert.equal("businessPhone" in unnamed, false);
    assert.doesNotMatch(JSON.stringify(v), /6465550199/);
  });

  it("a price sent then taken back is hidden again", () => {
    assert.deepEqual(view([priced("a", 5000, {state: "declined"})]).offers,
        []);
  });

  it("says what a price does not cover", () => {
    const v = view([priced("a", 5000, {leftOut: "cars"}), priced("b", 6000)]);
    assert.equal(v.offers[0].leftOut, "cars");
    assert.equal("leftOut" in v.offers[1], false);
  });

  it("an ask from before, or with the switch off, reads as today", () => {
    const plainChild = (c) => {
      const {namesHidden, ...rest} = c.ask;
      assert.equal(namesHidden, true);
      return {...c, ask: rest};
    };
    const v = asks.askView(ask({namesHidden: undefined, count: 2,
      businessIds: ["a", "b"]}), [priced("a", 5000), child("b")]
        .map(plainChild), {options}, T0 + HOUR);
    assert.equal("namesHidden" in v, false);
    assert.deepEqual([v.count, v.answeredCount, v.pricedCount], [2, 1, 1]);
    assert.deepEqual(v.offers.map((o) => o.businessName),
        ["Company A", "Company B"]);
  });
});

describe("the words of every message", () => {
  const values = (list, update) => asks.askMessageValues(ask(), list, update,
      T0);
  it("no count in English or French", () => {
    const list = [priced("a", 5000), priced("b", 6000), child("c")];
    for (const update of ["ask_first", "ask_summary", "ask_changed",
      "ask_resend", "ask_ending"]) {
      const v = values(list, update);
      assert.doesNotMatch(`${v.pricesEn} ${v.pricesFr}`, /\d/, update);
    }
    const one = values([priced("a", 5000), child("c")], "ask_first");
    assert.equal(one.pricesEn, "a price is ready");
    assert.equal(one.pricesFr, "un prix est prêt");
    assert.equal(values(list, "ask_first").pricesFr, "vos prix sont prêts");
    const none = values([child("a"), child("b")], "ask_no_prices");
    assert.equal(none.countEn, "companies");
    assert.equal(none.countFr, "entreprises");
  });

  it("a question on WhatsApp says A company / Une entreprise", () => {
    const list = [child("b", {}, {questions: [question]})];
    const message = templates.askTemplateMessage({phone: "+16465550100",
      update: "ask_question_q1", values: values(list, "ask_question_q1")});
    const said = message.template.components[0].parameters
        .map((p) => p.text);
    assert.ok(said.includes("A company"), said.join("|"));
    assert.ok(said.includes("Une entreprise"), said.join("|"));
    assert.doesNotMatch(JSON.stringify(message), /Company B/);
    // With its price in, its name is in both halves, as today.
    const known = templates.askTemplateMessage({phone: "+16465550100",
      update: "ask_question_q1", values: values([priced("b", 5000,
          {questions: [question]})], "ask_question_q1")});
    assert.equal(known.template.components[0].parameters
        .filter((p) => p.text === "Company B").length, 2);
  });

  it("the photo texts and the request page name nobody", () => {
    const row = child("b", {photoAsk: {pieceIds: ["p1"], source: "business",
      askedAtMs: T0}});
    const said = ["en", "fr"].flatMap((lang) => [
      requests.photoAskPushText(row, lang),
      requests.photoReminderPushText(row, lang),
      requests.photoAskSessionText({...row, language: lang}, "u"),
      requestMessages.customerPushText(asks.shownBusinessName(row, lang),
          "voice", lang)]);
    assert.doesNotMatch(JSON.stringify(said), /Company B/);
    assert.match(requests.photoAskPushText(row, "en").title, /^A company /);
    assert.match(requests.photoAskPushText(row, "fr").title,
        /^Une entreprise /);
    assert.match(requests.photoAskSessionText(row, "u").body,
        /Hi Fatou, a company asked/);
    const page = requests.publicRequestView("b", row, {name: "Company B",
      phone: "+16465550100"});
    assert.deepEqual(page.business, {id: "", name: "A company", phone: "",
      anonymous: true});
    const known = requests.publicRequestView("b", priced("b", 5000),
        {name: "Company B", phone: "+1"});
    assert.deepEqual(known.business, {id: "b", name: "Company B",
      phone: "+1"});
  });

  it("a business asked alone never reads \"1 businesses\"", () => {
    for (const lang of ["en", "fr"]) {
      for (const event of ["ask_new", "ask_missed"]) {
        const said = asks.askNotificationText(event, child("a", {},
            {count: 1}), lang);
        assert.doesNotMatch(`${said.title} ${said.body}`,
            /1 (businesses|entreprises)/);
      }
    }
    assert.equal(asks.askNotificationText("ask_new", child("a"), "en").title,
        "New request open to 4 businesses", "as today");
  });

  it("has an English text for every new refusal", () => {
    assert.ok(requests.REQUEST_MESSAGES.ask_nobody);
  });
});

describe("nobody answered for an hour", () => {
  const due = (list, extra = {}, tests = new Set(), now = T0 + HOUR) =>
    asks.unansweredAlertDue(ask({adminAlertDueAtMs: T0 + HOUR, ...extra}),
        list, tests, now);
  it("once due, with no price, not cancelled and not a test", () => {
    assert.equal(due([child("a"), child("b")]), true);
    assert.equal(due([child("a")], {}, new Set(), T0 + HOUR - 1), false);
    assert.equal(due([child("a"), priced("b", 5000)]), false);
    assert.equal(due([child("a")], {status: "cancelled"}), false);
    assert.equal(due([child("a")], {adminAlertDueAtMs: undefined}), false);
    assert.equal(due([child("a")], {}, new Set(["a"])), false);
    assert.equal(due([child("a"), child("b")], {}, new Set(["a"])), true);
  });
  it("says the code, the country and Sea or Air", () => {
    assert.deepEqual(asks.unansweredAlertText(ask(), [child("a")], "en"),
        {title: "Nobody answered for 1 hour",
          body: "Request R-a234 · Guinea · by air"});
    assert.deepEqual(asks.unansweredAlertText(ask({shipMode: "sea"}),
        [child("a")], "fr", "Guinée"),
    {title: "Personne n'a répondu depuis 1 heure",
      body: "Demande R-a234 · Guinée · par bateau"});
  });
});

describe("the WhatsApp form", () => {
  it("looks up once whether the number has an account, and keeps it",
      async () => {
        let session = {phone: "+16465550100", lang: "en", slug: "",
          expiresAtMs: 9e15};
        let lookups = 0;
        const known = [];
        const f = flow.createPackageFlow({
          loadSession: async () => ({...session}),
          saveSession: async (token, patch) => {
            session = {...session, ...patch};
          },
          hasAccount: async (phone) => {
            lookups += 1;
            assert.equal(phone, "+16465550100");
            return true;
          },
          loadOptions: async ({hasAccount}) => {
            known.push(await hasAccount());
            return {business: null, options: [option("a"), option("b")]};
          },
          askEnabled: async () => true,
          nowMs: () => 1, todayKey: () => "2026-10-20", nowMinutes: () => 600,
        });
        await f.handle({action: "INIT", flow_token: "tok"});
        await f.handle({action: "data_exchange", screen: "WHERE",
          flow_token: "tok", data: {screen: "WHERE", country: "gn",
            mode: "sea"}});
        assert.deepEqual(known, [true, true]);
        assert.equal(lookups, 1);
      });

  const walk = async (lang, {how = "bring_in", fail} = {}) => {
    let session = {phone: "+16465550100", lang, slug: "",
      profileName: "Fatou", expiresAtMs: 9e15};
    const sent = [];
    const f = flow.createPackageFlow({
      loadSession: async () => session,
      saveSession: async (token, patch) => {
        session = {...session, ...patch};
      },
      loadOptions: async () => ({business: null, namesHidden: true,
        options: hidden.mergedOptions([option("a", {collect:
          {available: true, areas: ""}}), option("b")])}),
      pickupQuotes: async () => assert.fail("no quotes per company"),
      createRequest: async () => assert.fail("never one request"),
      askEnabled: async () => true,
      createAsk: async (data) => {
        sent.push(data);
        if (fail) throw Object.assign(new Error("x"), {details: fail});
        return {token: "t".repeat(43), namesHidden: true, pricedCount: 1,
          lowestCents: 17500};
      },
      nowMs: () => 1, todayKey: () => "2026-10-20", nowMinutes: () => 600,
    });
    const seen = [];
    const go = async (screen, data) => {
      const out = await f.handle({action: "data_exchange", screen,
        flow_token: "tok", data: {screen, ...data}});
      seen.push(out);
      return out;
    };
    const items = await go("WHERE", {country: "gn", mode: "sea"});
    await go("ITEMS", {item_1: items.data.items.find((i) =>
      /TV/.test(i.title)).id, item_2: "barrel"});
    await go("AMOUNTS", {qty_1: "2", qty_2: "1"});
    const pick = await go("HOW", {how, address: "1 Main St, Bronx, NY"});
    const people = await go("PICK", {});
    const review = await go("PEOPLE", {sender_name: "F", receiver_name: "M",
      receiver_phone: "+224620000000"});
    const last = await go("REVIEW", {});
    return {pick, people, review, last, sent, seen, session};
  };

  for (const lang of ["en", "fr"]) {
    it(`no name, price or count, then one ask to all (${lang})`, async () => {
      const out = await walk(lang);
      assert.equal(out.pick.screen, "PICK");
      assert.deepEqual([out.pick.data.single, out.pick.data.multi],
          [false, false], "nothing to choose");
      assert.match(out.pick.data.l_intro, lang === "fr" ?
        /entreprises d'envoi approuvées/ : /approved shipping companies/);
      assert.equal(out.people.screen, "PEOPLE", "no day and time yet");
      assert.equal(out.review.screen, "REVIEW");
      for (const screen of out.seen) {
        assert.doesNotMatch(JSON.stringify({...screen.data,
          items: (screen.data.items || []).map((i) => [i.title,
            i.description])}), /Company|\$\s?\d|\d\s?\$/, screen.screen);
      }
      const [data] = out.sent;
      assert.equal(data.askAll, true);
      assert.equal("businessIds" in data, false);
      assert.equal("piecesByBusiness" in data, false);
      assert.equal(data.photoBusinessId, "all");
      assert.equal(data.destinationCountryId, "gn");
      assert.deepEqual(data.pieces, [{priceItemId: "electronics|tv",
        quantity: 2, label: "TV", kind: "other"}, {kind: "barrel"}]);
      assert.equal(out.last.screen, "SUCCESS");
      assert.equal(out.session.askAll, true);
    });
  }

  it("says why when nobody can take it", async () => {
    const said = async (fail) => (await walk("en", {fail})).last.data
        .error_message;
    assert.match(await said({reason: "ask_nobody"}), /We're working on it/);
    assert.match(await said({reason: "pickup_out_of_area"}),
        /Nobody picks up/);
  });

  it("the chat message after Send has no count", () => {
    for (const lang of ["en", "fr"]) {
      const text = flow.askDoneText({pricedCount: 2, lowestCents: 17500, lang,
        link: "L", namesHidden: true});
      assert.doesNotMatch(text.replace(/175/, ""), /\d/);
      assert.match(text, /175/);
    }
  });
});

describe("the callables", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
      "utf8");
  const body = (start, end = "\n}\n") => {
    const from = source.indexOf(start);
    assert.ok(from > 0, start);
    return source.slice(from, source.indexOf(end, from));
  };
  it("the list hides only off a company's own link", () => {
    const list = body("exports.listPackageRequestOptions", "\n);\n");
    assert.ok(list.indexOf("if (slug) {") < list.indexOf("namesHiddenFor"));
    assert.match(list, /askEnabled && await pricing\.namesHiddenFor/);
    // Signed in = a real account, never an anonymous session
    // (business_phone.js signedInAccount, test/business-phone.test.js).
    assert.match(list,
        /const signedIn = businessPhones\.signedInAccount\(request\.auth\)/);
    assert.match(list, /namesHiddenFor\(request\.data, signedIn\)/);
  });
  it("the ask the sender can read says nothing about who was asked", () => {
    const create = body("async function createPackageAsk(");
    assert.match(create,
        /namesHidden: true, businessIds: \[\], children: \{\}/);
    assert.match(create, /askAll && kept\.length === 0/);
  });
  it("the hourly alert has its own try in the ten-minute job", () => {
    assert.match(body("exports.flushStaffActivityAlerts", "\n);\n"),
        /try \{\s+const alerted = await alertUnansweredAsks/);
  });
});
