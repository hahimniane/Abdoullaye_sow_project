"use strict";

// Company phone numbers for signed-in customers (docs/BUSINESS_NUMBERS.md):
// the +E.164 form of a saved business phone, who counts as signed in, and
// the compare-step rows a guest gets without any phone.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const phones = require("../business_phone");
const hidden = require("../hidden_businesses");
const toUs = require("../to_us_route");

const ACCOUNT = {uid: "U1", token: {firebase: {sign_in_provider: "phone"}}};
const ANON = {uid: "U1", token: {firebase: {sign_in_provider: "anonymous"}}};

describe("businessPhoneE164", () => {
  it("keeps a valid +E.164 number", () => {
    assert.equal(phones.businessPhoneE164("+19146774969"), "+19146774969");
    assert.equal(phones.businessPhoneE164("+1 (914) 677-4969"),
        "+19146774969");
    assert.equal(phones.businessPhoneE164("+224 620 00 00 00"),
        "+224620000000");
  });

  it("reads ten digits, or 1 + ten, as a US number", () => {
    assert.equal(phones.businessPhoneE164("9146774969"), "+19146774969");
    assert.equal(phones.businessPhoneE164("(914) 677-4969"), "+19146774969");
    assert.equal(phones.businessPhoneE164("914.677.4969"), "+19146774969");
    assert.equal(phones.businessPhoneE164("1 914 677 4969"), "+19146774969");
    assert.equal(phones.businessPhoneE164("19146774969"), "+19146774969");
  });

  it("gives \"\" for anything else", () => {
    for (const raw of ["", null, undefined, "   ", "call us", "677-4969",
      "29146774969", "091467749690", "+1 914 677", "+0 914 677 4969",
      "0046 70 123 4567", "914-677-4969 ext 2", "+1914677496x"]) {
      assert.equal(phones.businessPhoneE164(raw), "", String(raw));
    }
  });
});

describe("who is signed in", () => {
  it("a real account only", () => {
    assert.equal(phones.signedInAccount(ACCOUNT), true);
    assert.equal(phones.signedInAccount({uid: "U1", token: {}}), true);
    assert.equal(phones.signedInAccount(ANON), false);
    assert.equal(phones.signedInAccount({uid: "U1", token: {firebase:
      {identities: []}}}), false);
    assert.equal(phones.signedInAccount(null), false);
    assert.equal(phones.signedInAccount({token: {}}), false);
  });

  it("the prices page: the ask's own signed-in sender", () => {
    const ask = {sender: {name: "Fatou", uid: "U1"}};
    assert.equal(phones.ownsAsk(ACCOUNT, ask), true);
    assert.equal(phones.ownsAsk(ANON, ask), false, "anonymous, same uid");
    assert.equal(phones.ownsAsk({uid: "U2", token: {}}, ask), false);
    assert.equal(phones.ownsAsk(null, ask), false);
    assert.equal(phones.ownsAsk(ACCOUNT, {sender: {name: "Fatou"}}), false,
        "a guest-sent ask nobody has signed in to");
    assert.equal(phones.ownsAsk(ACCOUNT, null), false);
  });
});

describe("compare-step rows", () => {
  const row = (id, phone) => ({businessId: id, businessName: `Co ${id}`,
    businessPhone: phone, dropoff: {phoneE164: "+224620000000"}});

  it("an account gets the phone and its +E.164 form", () => {
    const rows = [row("a", "(914) 677-4969"), row("b", "677-4969"),
      row("c", "")];
    const out = phones.optionRowsWithPhones(rows, true);
    assert.deepEqual(out.map((r) => [r.businessPhone, r.businessPhoneE164]),
        [["(914) 677-4969", "+19146774969"], ["677-4969", ""], ["", ""]]);
  });

  it("a guest gets neither, and the rows it was given stay as they were",
      () => {
        const rows = [row("a", "+19146774969")];
        const out = phones.optionRowsWithPhones(rows, false);
        assert.equal(out[0].businessPhone, "");
        assert.equal(out[0].businessPhoneE164, "");
        assert.equal(out[0].businessName, "Co a", "names are not touched");
        assert.equal(out[0].dropoff.phoneE164, "+224620000000",
            "the Guinea -> USA drop-off phone is another field");
        assert.equal(rows[0].businessPhone, "+19146774969", "not mutated");
        assert.deepEqual(phones.optionRowsWithPhones(undefined, true), []);
      });

  it("rows with the names hidden carry no phone either way", () => {
    const merged = hidden.mergedOptions([{...row("a", "+19146774969"),
      country: {id: "gn", name: "Guinea"}, shipsBySea: true,
      bringIn: {available: true, locations: []},
      collect: {available: false}, routes: {sea: {items: [],
        perLbCents: {}, boxPricesCents: {}}, air: null}}]);
    assert.ok(merged.length > 0);
    for (const r of phones.optionRowsWithPhones(merged, true)) {
      assert.equal(r.businessPhone, "");
      assert.equal(r.businessPhoneE164, "");
    }
    const route = toUs.hiddenOptions([{...row("a", "+19146774969"),
      origin: {id: "gn"}, dropoff: {id: "d1", phoneE164: "+224620000000"}}]);
    assert.equal(phones.optionRowsWithPhones(route, true)[0]
        .businessPhoneE164, "");
  });
});
