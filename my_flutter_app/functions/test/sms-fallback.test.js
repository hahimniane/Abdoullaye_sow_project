"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const sms = require("../sms_fallback");

const LINK = "https://customer.laawoldigital.com/t/CL-K7M4P2";
const TAIL = "Reply STOP to opt out, HELP for help.";

const row = (extra = {}) => ({role: "sender", update: "received",
  phone: "+16465550100", channel: undefined, ...extra});
const ready = {smsReady: true, switchOn: true};
const wanted = (rowExtra = {}, args = {}) => sms.smsFallbackWanted({
  row: row(rowExtra), business: {}, ...ready, ...args});

describe("isUsNumber", () => {
  it("accepts +1 and ten digits, however it is spaced", () => {
    for (const phone of ["+16465550100", "+1 646 555 0100",
      "+1 (646) 555-0100"]) {
      assert.equal(sms.isUsNumber(phone), true, phone);
    }
  });
  it("refuses everything else", () => {
    for (const phone of ["+224620000000", "6465550100", "16465550100",
      "+1646555010", "+164655501001", "", null, undefined]) {
      assert.equal(sms.isUsNumber(phone), false, String(phone));
    }
  });
});

describe("fallbackUpdateFor", () => {
  it("texts confirm as received and the five others as themselves", () => {
    assert.equal(sms.fallbackUpdateFor("confirm"), "received");
    for (const update of ["received", "shipped", "arrived", "delivered",
      "receipt"]) {
      assert.equal(sms.fallbackUpdateFor(update), update);
    }
  });
  it("is empty for anything that is not a text", () => {
    for (const update of ["at_port", "", "nope", null]) {
      assert.equal(sms.fallbackUpdateFor(update), "");
    }
  });
});

describe("smsFallbackBody", () => {
  const body = (update, extra = {}) => sms.smsFallbackBody({update,
    businessName: "Dala Shipping", code: "CL-K7M4P2", ...extra});
  it("comes from Laawol, in both languages, with the link and how to stop",
      () => {
        assert.equal(body("received"), "Laawol Digital: package CL-K7M4P2 " +
          `received at Dala Shipping / colis recu. ${LINK} ${TAIL}`);
        assert.equal(body("confirm"), body("received"));
        assert.equal(body("shipped"), "Laawol Digital: package CL-K7M4P2 " +
          `from Dala has left / colis parti. ${LINK} ${TAIL}`);
        assert.equal(body("arrived"), "Laawol Digital: package CL-K7M4P2 " +
          `from Dala Shipping is ready / colis pret. ${LINK} ${TAIL}`);
        assert.equal(body("delivered"), "Laawol Digital: package CL-K7M4P2 " +
          `from Dala delivered / colis remis. ${LINK} ${TAIL}`);
      });
  it("uses the receipt's own words and link for a receipt", () => {
    const out = body("receipt", {receiptLink: "https://x.test/d?p=1"});
    assert.equal(out, "Laawol Digital: receipt for package CL-K7M4P2 " +
      `dropped off at Dala Shipping / recu du colis: https://x.test/d?p=1 ${TAIL}`);
  });
  // Twilio refused the registration because texts opened with the business's
  // name (30474, 30499), and a text over 160 characters is billed twice.
  it("opens with Laawol and fits one text, whatever the business", () => {
    const long = ["Nensona Auto Sales and Shipping LLC", "Société Générale " +
      "des Expéditions de Conakry et Dakar", "A".repeat(80), "", null];
    for (const businessName of long) {
      for (const update of ["received", "shipped", "arrived", "delivered"]) {
        const out = body(update, {businessName});
        assert.ok(out.startsWith("Laawol Digital: "), out);
        assert.ok(out.endsWith(TAIL), out);
        assert.ok(out.length <= 160, `${out.length}: ${out}`);
        assert.match(out, /^[\x20-\x7e]+$/);
      }
    }
    assert.match(body("received", {businessName: long[0]}),
        / at Nensona Auto \/ /);
  });
  it("is empty for an update with no text, and survives no code", () => {
    assert.equal(body("at_port"), "");
    assert.equal(sms.smsFallbackBody({update: "received",
      businessName: ""}), "Laawol Digital: package received / colis recu. " +
      `https://customer.laawoldigital.com/t/ ${TAIL}`);
  });
});

describe("smsFallbackSwitchOn", () => {
  it("is on only for `on`, any case, trimmed", () => {
    for (const value of ["on", "ON", " On "]) {
      assert.equal(sms.smsFallbackSwitchOn({SMS_FALLBACK: value}), true);
    }
    for (const value of [undefined, "", "off", "true", "1", "yes"]) {
      assert.equal(sms.smsFallbackSwitchOn({SMS_FALLBACK: value}), false);
    }
    assert.equal(sms.smsFallbackSwitchOn({}), false);
  });
});

describe("smsFallbackWanted", () => {
  it("texts a US sender's failed update", () => {
    for (const update of ["received", "confirm", "shipped", "arrived",
      "delivered", "receipt"]) {
      assert.deepEqual(wanted({update}),
          {send: true, reason: "", record: false}, update);
    }
  });
  it("never texts the receiver, a text, a row already texted, or news that " +
      "is not a message", () => {
    assert.deepEqual(wanted({role: "receiver"}),
        {send: false, reason: "not_sender", record: false});
    assert.deepEqual(wanted({channel: "sms", update: "receipt"}),
        {send: false, reason: "channel_sms", record: false});
    assert.deepEqual(wanted({smsFallback: {status: "sent"}}),
        {send: false, reason: "already_texted", record: false});
    assert.deepEqual(wanted({update: "at_port"}),
        {send: false, reason: "not_a_text_update", record: false});
  });
  it("records a refusal for a number outside the US and a business that " +
      "turned it off", () => {
    assert.deepEqual(wanted({phone: "+224620000000"}),
        {send: false, reason: "not_us_number", record: true});
    assert.deepEqual(wanted({}, {business: {packageTextFallback: false}}),
        {send: false, reason: "business_off", record: true});
    // Missing or true is on.
    assert.equal(wanted({}, {business: {packageTextFallback: true}}).send,
        true);
  });
  it("does not record when texting is simply not on yet", () => {
    assert.deepEqual(wanted({}, {switchOn: false}),
        {send: false, reason: "switched_off", record: false});
    assert.deepEqual(wanted({}, {smsReady: false}),
        {send: false, reason: "not_configured", record: false});
    assert.deepEqual(wanted({}, {switchOn: false, smsReady: false}),
        {send: false, reason: "switched_off", record: false});
    // Dark means dark: while it is off, not even a reason that would be
    // written (a number abroad, a business that said no) is recorded.
    assert.deepEqual(wanted({phone: "+224620000000"}, {switchOn: false}),
        {send: false, reason: "switched_off", record: false});
    assert.deepEqual(wanted({phone: "+224620000000"}, {smsReady: false}),
        {send: false, reason: "not_configured", record: false});
    assert.deepEqual(wanted({}, {switchOn: false,
      business: {packageTextFallback: false}}),
    {send: false, reason: "switched_off", record: false});
  });
  it("is safe with nothing", () => {
    assert.equal(sms.smsFallbackWanted().send, false);
  });
});

describe("smsFallbackRecord", () => {
  it("records a sent text with its sid", () => {
    assert.deepEqual(sms.smsFallbackRecord(
        {ok: true, skipped: false, sid: "SM1", error: ""}, 5),
    {status: "sent", reason: "", twilioSid: "SM1", atMs: 5});
  });
  it("maps Twilio's STOP refusal (21610) to opted_out", () => {
    assert.deepEqual(sms.smsFallbackRecord({ok: false, skipped: false,
      sid: "", error: "Twilio answered 400", code: 21610}, 6),
    {status: "failed", reason: "opted_out", twilioSid: "", atMs: 6});
  });
  it("calls any other refusal twilio_error", () => {
    for (const result of [{ok: false, skipped: false, error: "x", code: 0},
      {ok: false, skipped: false, error: "x", code: 21211},
      {ok: false, skipped: false, error: "network"}]) {
      assert.equal(sms.smsFallbackRecord(result, 1).reason, "twilio_error");
    }
  });
  it("calls an unattempted text skipped", () => {
    assert.deepEqual(sms.smsFallbackRecord({ok: false, skipped: true,
      error: "not_configured"}, 7),
    {status: "skipped", reason: "not_configured", twilioSid: "", atMs: 7});
  });
  it("builds a skip record", () => {
    assert.deepEqual(sms.smsFallbackSkipRecord("business_off", 9),
        {status: "skipped", reason: "business_off", twilioSid: "", atMs: 9});
  });
});

describe("withSmsResult", () => {
  const summary = () => ({update: "received", atMs: 1, results: [
    {role: "sender", status: "failed", delivery: "failed"},
    {role: "receiver", status: "sent"}]});
  it("adds sms to the sender's entry and leaves the failure as it was", () => {
    const out = sms.withSmsResult(summary(), "confirm", "sender", "sent");
    assert.deepEqual(out.results, [{role: "sender", status: "failed",
      delivery: "failed", sms: "sent"}, {role: "receiver", status: "sent"}]);
    assert.equal(out.atMs, 1);
  });
  it("changes nothing for a receipt, another update, a missing role or " +
      "the same answer", () => {
    assert.equal(sms.withSmsResult(summary(), "receipt", "sender", "sent"),
        null);
    assert.equal(sms.withSmsResult(summary(), "shipped", "sender", "sent"),
        null);
    assert.equal(sms.withSmsResult(summary(), "received", "owner", "sent"),
        null);
    assert.equal(sms.withSmsResult(null, "received", "sender", "sent"), null);
    assert.equal(sms.withSmsResult(summary(), "received", "sender", "maybe"),
        null);
    const done = sms.withSmsResult(summary(), "received", "sender", "failed");
    assert.equal(sms.withSmsResult(done, "received", "sender", "failed"),
        null);
  });
});

describe("the customer's yes", () => {
  it("is kept under the number itself, US and Canada only", () => {
    assert.equal(sms.consentId("+1 (646) 555-0100"), "+16465550100");
    assert.equal(sms.consentId("+224620000000"), "");
    assert.equal(sms.consentId(""), "");
  });
  it("is a recorded true, nothing else", () => {
    assert.equal(sms.consentGiven({agreed: true}), true);
    for (const value of [null, undefined, {}, {agreed: false},
      {agreed: "yes"}]) {
      assert.equal(sms.consentGiven(value), false);
    }
  });
  it("is confirmed in one text that names Laawol, HELP and STOP", () => {
    assert.ok(sms.CONSENT_CONFIRMATION.startsWith("Laawol Digital: "));
    assert.ok(sms.CONSENT_CONFIRMATION.length <= 160);
    assert.match(sms.CONSENT_CONFIRMATION, /Msg & data rates may apply/);
    assert.match(sms.CONSENT_CONFIRMATION, /HELP.*STOP/);
  });
});

describe("the question after a package is saved", () => {
  const phone = "+16465550100";
  it("is asked once, of a number we text, while texting is on", () => {
    assert.equal(sms.textAskWanted({live: true, phone, consent: null}), true);
    assert.equal(sms.textAskWanted({live: true, phone, consent: {}}), true);
    for (const args of [{live: false, phone}, {live: true, phone: ""},
      {live: true, phone: "+224620000000"},
      {live: true, phone, consent: {agreed: true}},
      {live: true, phone, consent: {agreed: false}}, null]) {
      assert.equal(sms.textAskWanted(args), false, JSON.stringify(args));
    }
  });
});

// Twilio accepts a text and a carrier refuses it seconds later (30032).
describe("Twilio's report on a text", () => {
  it("is asked for at an address with no phone number in it", () => {
    assert.equal(sms.statusCallbackUrl("row", "abc_DEF-1"),
        "https://us-central1-laawol-a855a.cloudfunctions.net/" +
        "whatsappWebhook?twilio=1&kind=row&id=abc_DEF-1");
    for (const [kind, id] of [["row", ""], ["row", "a/b"], ["row", "a&b=1"],
      ["row", "+16465550100"], ["other", "abc"]]) {
      assert.equal(sms.statusCallbackUrl(kind, id), "");
    }
  });
  it("reads only final answers", () => {
    const read = (MessageStatus, ErrorCode) => sms.parseTwilioStatus(
        {MessageStatus, ErrorCode, MessageSid: "SM1"});
    for (const status of ["queued", "sending", "sent", "accepted", ""]) {
      assert.equal(read(status).status, "");
    }
    assert.deepEqual(read("delivered"),
        {status: "delivered", sid: "SM1", code: 0});
    assert.deepEqual(read("undelivered", "30032"),
        {status: "failed", sid: "SM1", code: 30032});
    assert.equal(read("failed").status, "failed");
    assert.deepEqual(sms.parseTwilioStatus(null),
        {status: "", sid: "", code: 0});
  });
  // Twilio's own documented example.
  it("believes only Twilio's signature", () => {
    const args = {authToken: "12345",
      url: "https://mycompany.com/myapp.php?foo=1&bar=2",
      params: {CallSid: "CA1234567890ABCDE", Caller: "+14158675309",
        Digits: "1234", From: "+14158675309", To: "+18005551212"},
      signature: "RSOYDt4T1cUTdK1PDd93/VVr8B8="};
    assert.equal(sms.twilioSignatureValid(args), true);
    for (const wrong of [{signature: ""}, {signature: "x"},
      {authToken: "12346"}, {authToken: ""}, {url: "https://x.test"},
      {params: {...args.params, Digits: "1"}}]) {
      assert.equal(sms.twilioSignatureValid({...args, ...wrong}), false);
    }
  });
});

describe("the texts of a handled ask", () => {
  it("result and later, word for word", () => {
    assert.equal(sms.handledSmsBody({event: "handled_result", token: "abc"}),
        "Laawol Digital: your price is ready / votre prix est pret. " +
        "https://customer.laawoldigital.com/a/abc Reply STOP to opt out, " +
        "HELP for help.");
    // Mon 01/11/2027 6:00 PM New York = 23:00 UTC.
    assert.equal(sms.handledSmsBody({event: "handled_later", token: "abc",
      deadlineMs: Date.UTC(2027, 0, 11, 23)}),
    "Laawol Digital: your price will come by Mon 6:00 PM / votre prix " +
        "arrivera lun. 18:00. https://customer.laawoldigital.com/a/abc " +
        "Reply STOP to opt out, HELP for help.");
    assert.equal(sms.handledSmsBody({event: "other"}), "");
  });
});

// What the reviewers read must be what is sent.
describe("the public page says the same words", () => {
  const read = (file) => require("node:fs").readFileSync(
      require("node:path").join(__dirname, "../../../public_site", file),
      "utf8").replace(/&amp;/g, "&");
  for (const file of ["sms-en.html", "sms.html"]) {
    it(`${file} carries the confirmation and every sample`, () => {
      const page = read(file);
      assert.ok(page.includes(sms.CONSENT_CONFIRMATION));
      for (const update of ["received", "shipped", "arrived", "delivered"]) {
        assert.ok(page.includes(sms.smsFallbackBody({update,
          businessName: "Example Co", code: "CL-K7M4P2"})), update);
      }
      assert.ok(page.includes(sms.smsFallbackBody({update: "receipt",
        businessName: "Example Co", code: "CL-K7M4P2",
        receiptLink: "https://laawoldigital.com/d/…"})));
      // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.10).
      assert.ok(page.includes(sms.handledSmsBody({event: "handled_result",
        token: "EXAMPLE"})), "handled_result");
      assert.ok(page.includes(sms.handledSmsBody({event: "handled_later",
        token: "EXAMPLE", deadlineMs: Date.UTC(2027, 0, 11, 23)})),
      "handled_later");
    });
  }
});
