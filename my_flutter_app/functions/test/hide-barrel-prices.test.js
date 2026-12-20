"use strict";

// Barrel prices hidden from customers (docs/HIDE_BARREL_PRICES.md): the
// switch, the options, a submitted barrel, and the WhatsApp form. The
// callables themselves are in package-request-callables.test.js and
// package-ask-callables.test.js (emulator).

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {describe, it} = require("node:test");

const pricing = require("../package_pricing_switch");
const flow = require("../whatsapp_package_flow");
const pr = require("../package_requests");

const NOW = Date.UTC(2026, 9, 20, 19, 0, 0);
const OPEN = {open: true, from: "09:00", to: "18:00"};
const WEEK = {mon: OPEN, tue: OPEN, wed: OPEN, thu: OPEN, fri: OPEN,
  sat: {open: false}, sun: {open: false}};
const LOCATIONS = [{id: "bronx", label: "Bronx", address: "1 Main St"}];
const business = (extra = {}) => ({name: "Company A", status: "approved",
  requestSlug: "company-a", packageRequestSettings: {acceptRequests: true,
    openingHours: {bronx: WEEK}, pickup: {enabled: false, areas: ""}},
  ...extra});
const PRICE_LIST = {routes: {gn: {sea: {items: [{id: "i_phone",
  categoryId: "electronics", label: "Phone", priceCents: 4000,
  includedLb: 0}], perLbCents: {}}}}};
const option = (extra = {}, dest = {}, biz = business()) =>
  pr.requestOption({businessId: "a", business: biz, destinationId: "gn",
    destination: {name: "Guinea", isActive: true, barrelShippingPrice: 150,
      ...dest}, locations: LOCATIONS, nowMs: NOW, ...extra});
const submission = (pieces, extra = {}) => ({businessId: "a",
  destinationCountryId: "gn", handoff: "bring_in", locationId: "bronx",
  plannedDate: "2026-10-23", shipMode: "sea", channel: "web",
  sender: {name: "Sender One", phoneE164: "+16465550100"},
  receiver: {name: "Receiver Two", phoneE164: "+224620000000"},
  pieces, language: "en", idempotencyKey: "key-12345678", ...extra});
const validate = (pieces, opt, extra = {}) => pr.validateSubmission(
    submission(pieces, extra), {option: opt, business: business(),
      businessId: "a", uid: "anon-1", nowMs: NOW, priceListDoc: PRICE_LIST});

describe("the Barrel prices switch", () => {
  const gate = (over = {}) => {
    const log = {reads: 0, warned: 0, nowMs: 1000,
      data: {barrelPricesHidden: true}};
    return {log, ...pricing.createPackagePricingSwitch({
      read: async () => {
        log.reads += 1;
        if (log.fail) throw new Error("unavailable");
        return log.data;
      },
      nowMs: () => log.nowMs,
      fresh: () => false,
      warn: () => {
        log.warned += 1;
      }, ...over})};
  };

  it("is off when missing or anything but true", () => {
    for (const data of [undefined, null, {}, {barrelPricesHidden: false},
      {barrelPricesHidden: "true"}, {barrelPricesHidden: 1}]) {
      assert.equal(pricing.barrelPricesHiddenIn(data), false);
    }
    assert.equal(pricing.barrelPricesHiddenIn(
        {barrelPricesHidden: true}), true);
  });

  it("hides only from a client that said it can do without the price",
      async () => {
        const g = gate();
        assert.equal(await g.barrelsHiddenFor({}), false);
        assert.equal(await g.barrelsHiddenFor(undefined), false);
        assert.equal(await g.barrelsHiddenFor({hidesBarrelPrice: "true"}),
            false);
        assert.equal(g.log.reads, 0, "an installed app costs no read");
        assert.equal(await g.barrelsHiddenFor({hidesBarrelPrice: true}), true);
        g.log.data = undefined;
        g.log.nowMs += pricing.SWITCH_MS;
        assert.equal(await g.barrelsHiddenFor({hidesBarrelPrice: true}), false);
      });

  it("reads at most once a minute, every time in the emulator", async () => {
    const g = gate();
    await g.barrelsHidden();
    g.log.nowMs += pricing.SWITCH_MS - 1;
    await g.barrelsHidden();
    assert.equal(g.log.reads, 1);
    g.log.nowMs += 1;
    await g.barrelsHidden();
    assert.equal(g.log.reads, 2);
    const emulator = gate({fresh: () => true});
    await emulator.barrelsHidden();
    await emulator.barrelsHidden();
    assert.equal(emulator.log.reads, 2);
  });

  it("keeps the last answer when a read fails, shown when none", async () => {
    const g = gate();
    g.log.fail = true;
    assert.equal(await g.barrelsHidden(), false);
    g.log.fail = false;
    assert.equal(await g.barrelsHidden(), true,
        "a failure is not kept a minute");
    g.log.fail = true;
    g.log.nowMs += pricing.SWITCH_MS;
    assert.equal(await g.barrelsHidden(), true);
    assert.equal(g.log.warned, 2);
  });
});

describe("what an option says", () => {
  it("is today's answer plus takesBarrels with nothing hidden", () => {
    const shown = option();
    assert.equal(shown.barrelPriceCents, 15000);
    assert.equal(shown.takesBarrels, true);
    assert.deepEqual(option({hideBarrelPrice: false}), shown);
  });

  it("hidden: only the price goes", () => {
    const hidden = option({hideBarrelPrice: true});
    assert.deepEqual(hidden, {...option(), barrelPriceCents: null});
    assert.ok(!JSON.stringify(hidden).includes("15000"));
  });

  it("still ships by sea when a barrel price was its only sea price", () => {
    // Flies, no sea price list: sea only because of the barrel.
    const opt = option({hideBarrelPrice: true}, {},
        business({shipsByAir: true}));
    assert.equal(opt.shipsByAir, true);
    assert.equal(opt.barrelPriceCents, null);
    assert.equal(opt.shipsBySea, true);
  });

  it("a business with no barrel price takes none, hidden or not", () => {
    for (const hideBarrelPrice of [false, true]) {
      assert.equal(option({hideBarrelPrice}, {barrelShippingPrice: 0})
          .takesBarrels, false);
    }
  });

  it("a cars-only business takes no barrels", () => {
    const opt = pr.requestOption({businessId: "c", business: {name: "Cars",
      status: "approved", enabledServices: ["carTransport"]},
    destinationId: "gn", destination: {name: "Guinea", isActive: true,
      carTransportAvailable: true, barrelShippingPrice: 150},
    locations: LOCATIONS, nowMs: NOW, allowCarsOnly: true,
    hideBarrelPrice: true});
    assert.equal(opt.carsOnly, true);
    assert.equal(opt.takesBarrels, false);
  });
});

describe("a submitted barrel", () => {
  it("is priced from the saved price, whatever the client says", () => {
    const out = validate([{kind: "barrel", estimateCents: 100,
      listCents: 100, priceCents: 100, price: {source: "barrel",
        unitCents: 100, quantity: 1}}], option(),
    {barrelPriceCents: 100, totalCents: 100});
    assert.deepEqual(out.errors, []);
    assert.equal(out.record.pieces[0].estimateCents, 15000);
    assert.equal(out.record.pieces[0].price.source, "barrel");
    assert.equal(pr.automaticEstimate(out.record.pieces, NOW).totalCents,
        15000);
  });

  it("must be accepted first only when its price was not shown", () => {
    const barrel = [{kind: "barrel"}];
    const box = [{kind: "box"}];
    const unseen = pricing.barrelPriceUnseen;
    assert.equal(unseen({}, barrel, false), false, "today");
    assert.equal(unseen({hidesBarrelPrice: true}, barrel, false), false);
    assert.equal(unseen({}, barrel, true), true);
    assert.equal(unseen({barrelPriceUnseen: true}, barrel, false), true,
        "the form was opened before the switch changed");
    assert.equal(unseen({barrelPriceUnseen: "true"}, barrel, false), false);
    assert.equal(unseen({barrelPriceUnseen: true}, box, true), false);
    assert.equal(unseen(undefined, undefined, true), false);
  });
});

describe("the WhatsApp form", () => {
  const barrelRow = (options, lang = "en") => flow.catalogFor(options, "sea",
      lang).find((row) => row.id === "barrel");
  const step = (f, screen, data) => f.handle({action: "data_exchange",
    screen, flow_token: "tok", data: {screen, ...data}});
  const walk = async (options, lang) => {
    let session = {phone: "+16465550100", lang, slug: "",
      profileName: "Fatou", expiresAtMs: 9e15};
    const created = [];
    const f = flow.createPackageFlow({
      loadSession: async () => session,
      saveSession: async (token, patch) => {
        session = {...session, ...patch};
      },
      loadOptions: async () => ({business: null, options}),
      pickupQuotes: async () => [],
      createRequest: async (data) => {
        created.push(data);
        return {code: "R-B2C3D", token: "t".repeat(43), status: "new"};
      },
      nowMs: () => 1, todayKey: () => "2026-10-20", nowMinutes: () => 600,
    });
    const seen = [];
    const go = async (screen, data) => {
      const out = await step(f, screen, data);
      seen.push(out);
      return out;
    };
    await go("WHERE", {country: "gn", mode: "sea"});
    await go("ITEMS", {item_1: "barrel"});
    await go("AMOUNTS", {qty_1: "2"});
    const pick = await go("HOW", {how: "bring_in"});
    const when = await go("PICK", {business: "a"});
    await go("WHEN", {when: when.data.whens[0].id});
    const review = await go("PEOPLE", {sender_name: "F",
      receiver_name: "M", receiver_phone: "+224620000000"});
    await go("REVIEW", {});
    return {pick, review, created, seen};
  };
  const two = (extra) => [option(extra), {...option(extra), businessId: "b",
    businessName: "Company B"}];

  it("offers the barrel by takesBarrels, and says who prices it", () => {
    assert.equal(barrelRow([option()]).description, "", "as today");
    const hidden = [option({hideBarrelPrice: true})];
    assert.equal(barrelRow(hidden).description, "The business quotes it");
    assert.equal(barrelRow(hidden, "fr").description,
        "L'entreprise donne son prix");
    assert.equal(barrelRow([option({hideBarrelPrice: true},
        {barrelShippingPrice: 0})]), undefined);
    assert.equal(flow.catalogFor(hidden, "air", "en")
        .some((row) => row.id === "barrel"), false);
  });

  it("shown: the price is there as today", async () => {
    const out = await walk(two({}), "en");
    assert.match(out.pick.data.businesses[0].description, /^\$300/);
    assert.match(out.review.data.summary, /Total: \$300/);
  });

  for (const lang of ["en", "fr"]) {
    it(`hidden: no screen says a price, and the request goes (${lang})`,
        async () => {
          const out = await walk(two({hideBarrelPrice: true}), lang);
          for (const screen of out.seen) {
            const said = JSON.stringify({...screen.data, items: undefined});
            assert.doesNotMatch(said, /\$\s?\d|\d\s?\$/, screen.screen);
          }
          assert.deepEqual(out.created[0].pieces,
              [{kind: "barrel"}, {kind: "barrel"}]);
        });
  }
});

describe("the callables", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "index.js"),
      "utf8");
  const body = (start, end) => {
    const from = source.indexOf(start);
    assert.ok(from > 0, start);
    return source.slice(from, source.indexOf(end, from));
  };

  it("the list follows the switch; a submission keeps its price", () => {
    assert.match(body("exports.listPackageRequestOptions", "\n);\n"),
        /packagePricing\(db\)\s+\.barrelsHiddenFor\(request\.data\)/);
    const create = body("async function createPackageRequest(", "\n}\n");
    assert.doesNotMatch(create, /hideBarrelPrice/);
    assert.match(create, /confirmedByForm = Boolean\(.*!priceUnseen\)/);
    assert.doesNotMatch(body("async function createPackageAsk(", "\n}\n"),
        /barrel/i);
  });

  it("WhatsApp hides without being asked, and never confirms", () => {
    const wa = body("function packageFlowEndpoint()", "\n}\n");
    assert.match(wa, /packagePricing\(db\)\.barrelsHidden\(\)/);
    assert.equal(wa.match(/hidesBarrelPrice: true/g).length, 1);
  });

  it("WhatsApp answers with the price and the link to accept it", () => {
    const request = {code: "R-B2C3D", businessName: "Company A",
      estimate: {totalCents: 30000}};
    assert.equal(flow.priceToAcceptText({request, lang: "en", link: "L"}),
        "Request R-B2C3D: Company A's price is $300. Open your request to " +
        "accept it: L");
    assert.equal(flow.priceToAcceptText({request, lang: "fr", link: "L"}),
        "Demande R-B2C3D : le prix de Company A est 300 $. Ouvrez votre " +
        "demande pour l'accepter : L");
  });
});
