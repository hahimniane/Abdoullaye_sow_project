"use strict";

// The pure rules of asking several businesses for a price
// (docs/ASK_BUSINESSES.md §4): the timeline (askStep), choosing and
// switching, what a business may write, ranks, the usual range, counters,
// the customer's view and the words in both languages.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const asks = require("../package_asks");
const pr = require("../package_requests");

const HOUR = 60 * 60 * 1000;
const NY = "America/New_York";
// Thursday, December 3, 2026, 10:00 AM in New York (15:00 UTC).
const T0 = Date.UTC(2026, 11, 3, 15, 0, 0);
const ANSWER_BY = T0 + 24 * HOUR;
const ENDS = T0 + 48 * HOUR;
const REMIND = ENDS - 6 * HOUR;

const ask = (extra = {}) => ({
  id: "ask1",
  token: "T".repeat(43),
  status: "open",
  endReason: "",
  count: 3,
  businessIds: ["a", "b", "c"],
  sender: {name: "Fatou Diallo", phoneE164: "+16465550100"},
  receiver: {name: "Ibrahima Diallo", phoneE164: "+224620000000"},
  language: "en",
  shipMode: "sea",
  handoff: "bring_in",
  destinationCountryId: "GN",
  destinationCountryName: "Guinea",
  timeZone: NY,
  createdAtMs: T0,
  answerByMs: ANSWER_BY,
  endsAtMs: ENDS,
  remindAtMs: REMIND,
  messages: {},
  chosenRequestId: "",
  ...extra,
});

const PIECES = [
  {id: "p1", kind: "barrel", description: "", photoPaths: ["x"]},
  {id: "p2", kind: "box", description: "Shoes", boxSize: "M", photoPaths: []},
];

const child = (id, extra = {}) => ({
  id,
  businessId: id,
  businessName: `Company ${id.toUpperCase()}`,
  code: `R-${id.toUpperCase()}1234`,
  token: `tok-${id}`,
  status: "new",
  handoff: "bring_in",
  timeZone: NY,
  pieces: PIECES,
  sender: {name: "", phoneE164: ""},
  ask: {count: 3, answerByMs: ANSWER_BY, endsAtMs: ENDS, state: "open",
    listPriceAuto: false, areaLabel: "", rank: null, questions: []},
  ...extra,
});

const priced = (id, cents, sentAtMs = T0 + HOUR, extra = {}) => child(id, {
  status: "estimate_sent",
  estimate: {version: 1, totalCents: cents, sentAtMs,
    pieces: [{id: "p1", cents: cents - 1000}, {id: "p2", cents: 1000}],
    pickupFeeCents: 0, note: ""},
  ...extra,
});

const withState = (c, state, status) => ({...c, status: status || c.status,
  ask: {...c.ask, state}});

describe("constants and messages", () => {
  it("has the contract's numbers", () => {
    assert.equal(asks.ASK_TIMER.ANSWER_MS, 24 * HOUR);
    assert.equal(asks.ASK_TIMER.HOLD_MS, 48 * HOUR);
    assert.equal(asks.ASK_TIMER.REMIND_BEFORE_MS, 6 * HOUR);
    assert.equal(asks.ASK_TIMER.QUESTIONS_PER_BUSINESS, 6);
    assert.equal(asks.ASK_TIMER.QUESTION_MAX, 300);
    assert.equal(asks.ASK_TIMER.MAX_BUSINESSES, 20);
    assert.equal(asks.ASK_TIMER.MIN_BUSINESSES, 2);
    assert.equal(asks.ASK_TIMER.SLOW_STREAK, 5);
    assert.equal(asks.ASK_TIMER.RANGE_DAYS, 90);
  });

  it("has a sentence for every refusal code, merged into the requests'",
      () => {
        const codes = ["ask_unavailable", "ask_too_few", "ask_too_many",
          "ask_open", "ask_not_found", "ask_closed", "ask_offer_unavailable",
          "ask_switch_closed", "ask_paid", "ask_answer_late",
          "ask_price_higher", "ask_no_contact", "ask_question_limit",
          "ask_question_open", "question_piece_unknown",
          "question_required", "ask_not_chosen"];
        for (const code of codes) {
          assert.ok(asks.ASK_MESSAGES[code].length > 5, code);
          assert.equal(pr.REQUEST_MESSAGES[code], asks.ASK_MESSAGES[code]);
        }
        assert.equal(pr.REQUEST_MESSAGES.ask_open,
            "You already asked businesses for a price to this country. " +
            "Your prices and the link to choose come on WhatsApp.");
        // The existing messages are still there.
        assert.equal(pr.REQUEST_MESSAGES.request_closed,
            "This request is closed.");
      });

  it("loads in either order without losing the messages", () => {
    const {execFileSync} = require("node:child_process");
    for (const order of [["package_asks", "package_requests"],
      ["package_requests", "package_asks"]]) {
      const out = execFileSync(process.execPath, ["-e",
        `const a=require("./${order[0]}");const b=require("./${order[1]}");` +
        "const r=require('./package_requests');" +
        "process.stdout.write(String(r.REQUEST_MESSAGES.ask_closed));"],
      {cwd: require("node:path").join(__dirname, "..")}).toString();
      assert.equal(out, "This request is closed.");
    }
  });
});

describe("areaLabel", () => {
  const table = [
    ["123 Grand Concourse, Bronx, NY 10456", undefined, "Bronx, NY 10456"],
    ["123 Grand Concourse Apt 4B, Bronx, NY 10456, USA", undefined,
      "Bronx, NY 10456"],
    ["45 Main St, Newark, nj 07102-1234", undefined, "Newark, NJ 07102"],
    ["45 Main St, Newark, NJ", undefined, "Newark, NJ"],
    ["123 Grand Concourse", undefined, ""],
    ["", undefined, ""],
    [null, undefined, ""],
    ["somewhere, 12 Elm St, NY 10456", undefined, ""],
    ["12 Elm St", {city: "Yonkers", state: "ny", zip: "10701"},
      "Yonkers, NY 10701"],
    ["12 Elm St", {borough: "Brooklyn", state: "NY"}, "Brooklyn, NY"],
    ["12 Elm St, Queens, NY 11101", {state: "NY"}, "Queens, NY 11101"],
  ];
  for (const [address, quote, expected] of table) {
    it(`${JSON.stringify(address)} -> ${JSON.stringify(expected)}`, () => {
      assert.equal(asks.areaLabel(address, quote), expected);
    });
  }

  it("never contains the street number", () => {
    assert.ok(!/123/.test(asks.areaLabel(
        "123 Grand Concourse, Bronx, NY 10456")));
  });
});

describe("hasContact", () => {
  const yes = ["call me 646 555 0100", "+1 (646) 555-0100", "6465550100",
    "whatsapp +224 620 00 00 00", "my number is 646-555-0100",
    "https://example.com/me", "www.shop.net", "find us at wa.me/16465550100",
    "mail me ali@example.com", "reach @ali", "dala.com is us",
    "0033 6 12 34 56 78"];
  const no = ["2 boxes 24x18x18", "$175.00", "$1,750.00 total", "",
    "3 barrels and 2 boxes", "bring it Friday at 5 pm", "weighs 12.5 lb",
    "room 204", "Is the box 30 x 30 x 30 inches?", null, undefined,
    "12 items, 40 lb"];
  for (const value of yes) {
    it(`flags ${JSON.stringify(value)}`, () => {
      assert.equal(asks.hasContact(value), true);
    });
  }
  for (const value of no) {
    it(`allows ${JSON.stringify(value)}`, () => {
      assert.equal(asks.hasContact(value), false);
    });
  }
});

describe("askSignature", () => {
  it("is the same for the same load in any order", () => {
    const a = [{kind: "barrel"}, {kind: "box", boxSize: "M"},
      {kind: "barrel"}];
    const b = [{kind: "box", boxSize: "M"}, {kind: "barrel"},
      {kind: "barrel"}];
    assert.equal(asks.askSignature(a), asks.askSignature(b));
    assert.equal(asks.askSignature(a), "barrel*2|box:M*1");
  });
  it("tells sizes and items apart and counts quantities", () => {
    assert.equal(asks.askSignature([{kind: "box", boxSize: "L"}]),
        "box:L*1");
    assert.equal(asks.askSignature([{kind: "box"}]), "box:custom*1");
    assert.equal(asks.askSignature([{kind: "other",
      price: {label: "Rice 25 lb", quantity: 3}}]), "item:rice 25 lb*3");
    assert.equal(asks.askSignature([{kind: "other"}]), "other*1");
    assert.equal(asks.askSignature([]), "");
    assert.equal(asks.askSignature(null), "");
  });
});

describe("offerState", () => {
  const table = [
    [child("a"), "waiting"],
    [priced("a", 5000), "priced"],
    [withState(priced("a", 5000), "chosen", "confirmed"), "chosen"],
    [withState(priced("a", 5000), "lost", "customer_declined"),
      "not_chosen"],
    [withState(child("a"), "declined", "declined"), "declined"],
    [withState(child("a"), "no_answer", "expired"), "no_answer"],
    [withState(priced("a", 5000), "no_choice", "expired"), "closed"],
    [withState(priced("a", 5000), "cancelled", "cancelled"), "closed"],
  ];
  for (const [value, expected] of table) {
    it(`${value.ask.state}/${value.status} is ${expected}`, () => {
      assert.equal(asks.offerState(value), expected);
    });
  }
});

describe("isAnswered", () => {
  it("counts a price or Not for us, never a business closed before it " +
      "sent anything", () => {
    assert.equal(asks.isAnswered(priced("a", 5000)), true);
    assert.equal(asks.isAnswered(
        withState(child("a"), "declined", "declined")), true);
    assert.equal(asks.isAnswered(
        withState(priced("a", 5000), "lost", "customer_declined")), true);
    // The customer chose while these two had not answered yet.
    assert.equal(asks.isAnswered(
        withState(child("a"), "lost", "customer_declined")), false);
    assert.equal(asks.isAnswered(
        withState(child("a"), "cancelled", "cancelled")), false);
    assert.equal(asks.isAnswered(child("a")), false);
    assert.equal(asks.isAnswered(
        withState(child("a"), "no_answer", "expired")), false);
  });
});

describe("askPhase", () => {
  const chosenAsk = ask({status: "chosen", chosenRequestId: "a"});
  it("follows the status while open", () => {
    assert.equal(asks.askPhase(ask(), [], T0), "open");
    assert.equal(asks.askPhase(ask({status: "cancelled"}), [], T0),
        "cancelled");
    assert.equal(asks.askPhase(ask({status: "ended"}), [], T0), "ended");
  });
  it("an open ask is over at its end", () => {
    assert.equal(asks.askPhase(ask(), [], ENDS - 1), "open");
    assert.equal(asks.askPhase(ask(), [], ENDS), "ended");
  });
  it("a chosen child keeps the ask chosen", () => {
    for (const status of ["confirmed", "received", "estimate_sent"]) {
      const a = withState(priced("a", 5000), "chosen", status);
      assert.equal(asks.askPhase(chosenAsk, [a], T0 + 5 * HOUR), "chosen",
          status);
    }
  });
  it("a chosen child that closed reopens choosing while the hold lasts",
      () => {
        for (const status of ["cancelled", "declined", "expired"]) {
          const a = withState(priced("a", 5000), "chosen", status);
          assert.equal(asks.askPhase(chosenAsk, [a], ENDS - 1), "open",
              status);
          assert.equal(asks.askPhase(chosenAsk, [a], ENDS), "ended", status);
        }
      });
  it("a missing chosen child counts as closed", () => {
    assert.equal(asks.askPhase(chosenAsk, [], T0 + HOUR), "open");
  });
});

describe("askStep", () => {
  const step = (a, kids, now) => asks.askStep(a, kids, now);

  it("does nothing for an ask that is not open", () => {
    for (const status of ["ended", "cancelled"]) {
      assert.deepEqual(step(ask({status}), [child("a")], ENDS + HOUR), {
        expireChildren: [], end: null, messages: [], nextAction: "",
        nextActionAtMs: null});
    }
    const chosen = ask({status: "chosen", chosenRequestId: "a"});
    const a = withState(priced("a", 5000), "chosen", "confirmed");
    assert.equal(step(chosen, [a], ENDS + HOUR).nextAction, "");
    assert.deepEqual(step(chosen, [a], ENDS + HOUR).messages, []);
  });

  it("zero prices and nobody answered: just waits for the deadline", () => {
    const kids = [child("a"), child("b"), child("c")];
    const r = step(ask(), kids, T0);
    assert.deepEqual(r.messages, []);
    assert.deepEqual(r.expireChildren, []);
    assert.equal(r.end, null);
    assert.equal(r.nextAction, "expire_unanswered");
    assert.equal(r.nextActionAtMs, ANSWER_BY);
  });

  it("list prices at creation: first only, no summary when all priced",
      () => {
        const kids = [priced("a", 5000, T0), priced("b", 6000, T0),
          priced("c", 7000, T0)];
        const r = step(ask(), kids, T0);
        assert.deepEqual(r.messages, ["first"]);
        assert.equal(r.end, null);
        assert.equal(r.nextAction, "remind");
        assert.equal(r.nextActionAtMs, REMIND);
      });

  it("list prices at creation and a business still to answer: first now, " +
      "summary at the deadline", () => {
    const kids = [priced("a", 5000, T0), child("b"), child("c")];
    assert.deepEqual(step(ask(), kids, T0).messages, ["first"]);
    const later = step(ask({messages: {firstAtMs: T0}}), kids, ANSWER_BY - 1);
    assert.deepEqual(later.messages, []);
    assert.deepEqual(later.expireChildren, []);
    const at = step(ask({messages: {firstAtMs: T0}}), kids, ANSWER_BY);
    assert.deepEqual(at.expireChildren, [
      {id: "b", state: "no_answer"}, {id: "c", state: "no_answer"}]);
    assert.deepEqual(at.messages, ["summary"]);
    assert.equal(at.end, null);
    assert.equal(at.nextAction, "remind");
  });

  it("the first price sends first once", () => {
    const kids = [priced("a", 5000), child("b"), child("c")];
    assert.deepEqual(step(ask(), kids, T0 + 2 * HOUR).messages, ["first"]);
    assert.deepEqual(step(ask({messages: {firstAtMs: T0 + 2 * HOUR}}), kids,
        T0 + 3 * HOUR).messages, []);
  });

  it("a deadline edge: 1 ms before keeps waiting, at it expires", () => {
    const kids = [priced("a", 5000), child("b"), child("c")];
    const a = ask({messages: {firstAtMs: T0 + HOUR}});
    const before = step(a, kids, ANSWER_BY - 1);
    assert.deepEqual(before.expireChildren, []);
    assert.deepEqual(before.messages, []);
    assert.equal(before.nextAction, "expire_unanswered");
    assert.equal(before.nextActionAtMs, ANSWER_BY);
    const at = step(a, kids, ANSWER_BY);
    assert.deepEqual(at.expireChildren.map((c) => c.id), ["b", "c"]);
    assert.deepEqual(at.messages, ["summary"]);
  });

  it("every business answered early: summary at once", () => {
    const declined = withState(child("c"), "declined", "declined");
    const kids = [priced("a", 5000, T0 + HOUR), priced("b", 6000,
        T0 + 2 * HOUR), declined];
    const a = ask({messages: {firstAtMs: T0 + HOUR}});
    const r = step(a, kids, T0 + 3 * HOUR);
    assert.deepEqual(r.messages, ["summary"]);
    assert.deepEqual(r.expireChildren, []);
    assert.equal(r.end, null);
  });

  it("summary is not sent twice", () => {
    const kids = [priced("a", 5000, T0 + HOUR), priced("b", 6000,
        T0 + 2 * HOUR), priced("c", 7000, T0 + 3 * HOUR)];
    const a = ask({messages: {firstAtMs: T0 + HOUR,
      summaryAtMs: T0 + 3 * HOUR}});
    assert.deepEqual(step(a, kids, T0 + 4 * HOUR).messages, []);
  });

  it("all answered before first went out: first only (same picture)", () => {
    const kids = [priced("a", 5000, T0 + HOUR), priced("b", 6000, T0 + HOUR),
      withState(child("c"), "declined", "declined")];
    const r = step(ask(), kids, T0 + 2 * HOUR);
    assert.deepEqual(r.messages, ["first"]);
  });

  it("everyone declined or missed: no prices, the ask ends", () => {
    const kids = [withState(child("a"), "declined", "declined"),
      withState(child("b"), "declined", "declined"),
      withState(child("c"), "declined", "declined")];
    const r = step(ask(), kids, T0 + 2 * HOUR);
    assert.deepEqual(r.messages, ["no_prices"]);
    assert.equal(r.end, "no_prices");
    assert.equal(r.nextAction, "");
    assert.equal(r.nextActionAtMs, null);
  });

  it("nobody answered by the deadline: expire them, no prices, ends", () => {
    const kids = [child("a"), child("b"), child("c")];
    const before = step(ask(), kids, ANSWER_BY - 1);
    assert.equal(before.end, null);
    const r = step(ask(), kids, ANSWER_BY);
    assert.deepEqual(r.expireChildren.map((c) => c.id), ["a", "b", "c"]);
    assert.ok(r.expireChildren.every((c) => c.state === "no_answer"));
    assert.deepEqual(r.messages, ["no_prices"]);
    assert.equal(r.end, "no_prices");
  });

  it("the reminder: once, at remindAt, with a price, before the end", () => {
    const kids = [priced("a", 5000), priced("b", 6000), priced("c", 7000)];
    const a = ask({messages: {firstAtMs: T0, summaryAtMs: T0}});
    const before = step(a, kids, REMIND - 1);
    assert.deepEqual(before.messages, []);
    assert.equal(before.nextAction, "remind");
    assert.equal(before.nextActionAtMs, REMIND);
    const at = step(a, kids, REMIND);
    assert.deepEqual(at.messages, ["ending"]);
    assert.equal(at.nextAction, "end");
    assert.equal(at.nextActionAtMs, ENDS);
    const sent = ask({messages: {firstAtMs: T0, summaryAtMs: T0,
      endingAtMs: REMIND}});
    assert.deepEqual(step(sent, kids, REMIND + HOUR).messages, []);
    assert.equal(step(sent, kids, REMIND + HOUR).nextAction, "end");
  });

  it("no reminder without a price", () => {
    const kids = [withState(child("a"), "declined", "declined"),
      withState(child("b"), "no_answer", "expired")];
    const a = ask({count: 2, businessIds: ["a", "b"],
      messages: {summaryAtMs: ANSWER_BY}});
    assert.deepEqual(step(a, kids, REMIND).messages, []);
  });

  it("the end: 1 ms before nothing, at it the ask ends no_choice", () => {
    const kids = [priced("a", 5000), priced("b", 6000),
      withState(child("c"), "no_answer", "expired")];
    const a = ask({messages: {firstAtMs: T0, summaryAtMs: ANSWER_BY,
      endingAtMs: REMIND}});
    const before = step(a, kids, ENDS - 1);
    assert.equal(before.end, null);
    assert.deepEqual(before.expireChildren, []);
    const at = step(a, kids, ENDS);
    assert.equal(at.end, "no_choice");
    assert.deepEqual(at.expireChildren, [
      {id: "a", state: "no_choice"}, {id: "b", state: "no_choice"}]);
    assert.deepEqual(at.messages, []);
    assert.equal(at.nextAction, "");
    assert.equal(at.nextActionAtMs, null);
  });

  it("a late sweep after the end does not send a stale reminder", () => {
    const kids = [priced("a", 5000)];
    const r = step(ask({messages: {firstAtMs: T0}}), kids, ENDS + 5 * HOUR);
    assert.equal(r.end, "no_choice");
    assert.ok(!r.messages.includes("ending"));
  });

  it("a late sweep with zero prices ends no_prices and owes the news", () => {
    const kids = [withState(child("a"), "no_answer", "expired"),
      withState(child("b"), "declined", "declined")];
    const r = step(ask({count: 2, businessIds: ["a", "b"]}), kids,
        ENDS + HOUR);
    assert.equal(r.end, "no_prices");
    assert.deepEqual(r.messages, ["no_prices"]);
  });

  it("choosing again after the chosen business closed reaches the end", () => {
    const closed = withState(priced("a", 5000), "chosen", "cancelled");
    const lost = withState(priced("b", 6000), "lost", "customer_declined");
    const a = ask({status: "chosen", chosenRequestId: "a",
      messages: {firstAtMs: T0, summaryAtMs: T0, endingAtMs: T0}});
    const mid = step(a, [closed, lost], T0 + 5 * HOUR);
    assert.equal(mid.end, null);
    assert.equal(mid.nextAction, "end");
    const at = step(a, [closed, lost], ENDS);
    assert.equal(at.end, "no_choice");
    assert.deepEqual(at.expireChildren, [{id: "b", state: "no_choice"}]);
  });
});

describe("chooseDecision", () => {
  const kids = () => [priced("a", 5000), priced("b", 6000),
    child("c"), withState(child("d"), "declined", "declined")];
  const decide = (a, list, id, version, now = T0 + 2 * HOUR) =>
    asks.chooseDecision(a, list, id, version, now);

  it("chooses an offer while open", () => {
    assert.deepEqual(decide(ask(), kids(), "a", 1),
        {action: "choose", code: "", from: ""});
  });

  it("refuses an unknown request, a waiting, declined or missed business",
      () => {
        for (const id of ["zzz", "c", "d"]) {
          assert.equal(decide(ask(), kids(), id, 1).code,
              "ask_offer_unavailable", id);
        }
        const missed = [withState(child("e"), "no_answer", "expired")];
        assert.equal(decide(ask(), missed, "e", 0).code,
            "ask_offer_unavailable");
      });

  it("refuses a version that changed with estimate_changed", () => {
    const r = decide(ask(), kids(), "a", 2);
    assert.deepEqual(r, {action: "refuse", code: "estimate_changed",
      from: ""});
    assert.equal(decide(ask(), kids(), "a", 0).code, "estimate_changed");
  });

  it("refuses a cancelled or ended ask", () => {
    assert.equal(decide(ask({status: "cancelled"}), kids(), "a", 1).code,
        "ask_closed");
    assert.equal(decide(ask({status: "ended"}), kids(), "a", 1).code,
        "ask_closed");
    assert.equal(decide(ask(), kids(), "a", 1, ENDS).code, "ask_closed");
  });

  describe("after a choice", () => {
    const chosenAsk = ask({status: "chosen", chosenRequestId: "a"});
    const afterChoice = (status = "confirmed", extra = {}) => [
      withState(priced("a", 5000, T0 + HOUR, extra), "chosen", status),
      withState(priced("b", 6000), "lost", "customer_declined"),
      withState(child("c"), "lost", "customer_declined"),
    ];

    it("the same business again is already", () => {
      assert.deepEqual(decide(chosenAsk, afterChoice(), "a", 1),
          {action: "already", code: "", from: ""});
      // The page may be stale: the version does not matter.
      assert.equal(decide(chosenAsk, afterChoice(), "a", 9).action,
          "already");
    });

    it("another priced business is a switch while the hold lasts", () => {
      assert.deepEqual(decide(chosenAsk, afterChoice(), "b", 1),
          {action: "switch", code: "", from: "a"});
      assert.equal(decide(chosenAsk, afterChoice(), "b", 1, ENDS - 1).action,
          "switch");
    });

    it("a business that never priced cannot be switched to", () => {
      assert.equal(decide(chosenAsk, afterChoice(), "c", 1).code,
          "ask_offer_unavailable");
    });

    it("refuses a switch with the version out of date", () => {
      assert.equal(decide(chosenAsk, afterChoice(), "b", 3).code,
          "estimate_changed");
    });

    it("refuses a switch once the package was received", () => {
      const r = decide(chosenAsk, afterChoice("received"), "b", 1);
      assert.deepEqual(r, {action: "refuse", code: "ask_switch_closed",
        from: ""});
    });

    it("refuses a switch when the hold is over", () => {
      assert.equal(decide(chosenAsk, afterChoice(), "b", 1, ENDS).code,
          "ask_switch_closed");
    });

    it("refuses a switch when the chosen request was paid by card", () => {
      const list = afterChoice("confirmed", {payment: {timing: "card"}});
      assert.equal(decide(chosenAsk, list, "b", 1).code, "ask_paid");
    });

    it("a closed chosen business reopens plain choosing", () => {
      const list = afterChoice("cancelled");
      assert.deepEqual(decide(chosenAsk, list, "b", 1),
          {action: "choose", code: "", from: ""});
    });
  });
});

describe("priceSendRefusal", () => {
  it("allows a first price before the deadline", () => {
    assert.equal(asks.priceSendRefusal(child("a"), 5000, ANSWER_BY - 1),
        null);
  });
  it("refuses a first price at or after the deadline", () => {
    assert.equal(asks.priceSendRefusal(child("a"), 5000, ANSWER_BY),
        "ask_answer_late");
  });
  it("lets a business who answered lower its price until the end", () => {
    const sent = priced("a", 5000);
    assert.equal(asks.priceSendRefusal(sent, 4000, ANSWER_BY + HOUR), null);
    assert.equal(asks.priceSendRefusal(sent, 5000, ANSWER_BY + HOUR), null);
    assert.equal(asks.priceSendRefusal(sent, 4000, ENDS), "ask_closed");
  });
  it("no longer refuses a higher price: the reason rule decides", () => {
    // Owner, 2026-12-18: a wrong price can be corrected upward until the
    // customer chooses (packageRequests.raiseDecision asks for the reason).
    assert.equal(asks.priceSendRefusal(priced("a", 5000), 5001, T0 + HOUR),
        null);
  });
  it("refuses when the ask is closed for this business", () => {
    for (const state of ["chosen", "lost", "declined", "no_answer",
      "no_choice", "cancelled"]) {
      assert.equal(asks.priceSendRefusal(withState(child("a"), state), 5000,
          T0 + HOUR), "ask_closed", state);
    }
    assert.equal(asks.priceSendRefusal({id: "x", ask: null}, 5000, T0),
        "ask_closed");
  });
});

describe("questionRefusal", () => {
  const withQuestions = (n) => child("a", {ask: {...child("a").ask,
    questions: Array.from({length: n}, (_, i) => ({id: `q${i}`,
      text: "x"}))}});
  it("accepts a plain question", () => {
    assert.equal(asks.questionRefusal(child("a"), "Is it a gift?"), null);
    assert.equal(asks.questionRefusal(withQuestions(1), "Weight?"), null);
  });
  it("refuses a closed ask", () => {
    assert.equal(asks.questionRefusal(withState(child("a"), "lost"), "Hi?"),
        "ask_closed");
  });
  it("refuses a seventh question", () => {
    assert.equal(asks.questionRefusal(withQuestions(5), "Another?"), null);
    assert.equal(asks.questionRefusal(withQuestions(6), "Another?"),
        "ask_question_limit");
  });
  it("a question about one item needs a tap or words, and a known item",
      () => {
        const c = child("a");
        assert.equal(asks.questionRefusal(c, "", {pieceId: "p2",
          asks: ["what", "photo"]}), null);
        assert.equal(asks.questionRefusal(c, "", {pieceId: "p2", asks: []}),
            "question_required");
        assert.equal(asks.questionRefusal(c, "", {pieceId: "p2",
          asks: ["nonsense"]}), "question_required");
        assert.equal(asks.questionRefusal(c, "", {pieceId: "p9",
          asks: ["what"]}), "question_piece_unknown");
        assert.equal(asks.questionRefusal(c, "Call me 6465550100",
            {pieceId: "p2", asks: ["what"]}), "ask_no_contact");
      });
  it("one open question per item", () => {
    const open = child("a", {ask: {...child("a").ask, questions: [
      {id: "q1", pieceId: "p2", asks: ["what"], text: "x", answer: ""}]}});
    assert.equal(asks.questionRefusal(open, "", {pieceId: "p2",
      asks: ["size"]}), "ask_question_open");
    assert.equal(asks.questionRefusal(open, "", {pieceId: "p1",
      asks: ["size"]}), null);
    const answered = child("a", {ask: {...child("a").ask, questions: [
      {id: "q1", pieceId: "p2", asks: ["photo"], text: "x", answer: "",
        answeredAtMs: T0 + HOUR, photoAtMs: T0 + HOUR}]}});
    assert.equal(asks.questionRefusal(answered, "", {pieceId: "p2",
      asks: ["size"]}), null);
  });
  it("refuses an empty question", () => {
    assert.equal(asks.questionRefusal(child("a"), "   "),
        "question_required");
    assert.equal(asks.questionRefusal(child("a"), null),
        "question_required");
  });
  it("refuses a question over 300 characters", () => {
    assert.equal(asks.questionRefusal(child("a"), "x".repeat(300)), null);
    assert.equal(asks.questionRefusal(child("a"), "x".repeat(301)),
        "text_too_long");
  });
  it("refuses contact details", () => {
    for (const text of ["call 646 555 0100", "see www.dala.net",
      "me@x.com"]) {
      assert.equal(asks.questionRefusal(child("a"), text),
          "ask_no_contact", text);
    }
    assert.equal(asks.questionRefusal(child("a"), "Is it 24x18x18?"), null);
  });
  it("checks the limit before the text", () => {
    assert.equal(asks.questionRefusal(withQuestions(6), ""),
        "ask_question_limit");
  });
});

describe("ranks", () => {
  it("is lowest first with the number of prices", () => {
    const r = asks.ranks([priced("a", 7000), priced("b", 5000),
      priced("c", 6000), child("d")]);
    assert.deepEqual(r, {b: {position: 1, of: 3}, c: {position: 2, of: 3},
      a: {position: 3, of: 3}});
  });
  it("ties share a position and skip the next", () => {
    const r = asks.ranks([priced("a", 5000), priced("b", 5000),
      priced("c", 6000), priced("d", 7000), priced("e", 7000)]);
    assert.deepEqual(Object.fromEntries(Object.entries(r)
        .map(([id, v]) => [id, v.position])),
    {a: 1, b: 1, c: 3, d: 4, e: 4});
    assert.ok(Object.values(r).every((v) => v.of === 5));
  });
  it("leaves out those that declined, missed or have no price", () => {
    const r = asks.ranks([priced("a", 5000),
      withState(child("b"), "declined", "declined"),
      withState(child("c"), "no_answer", "expired")]);
    assert.deepEqual(r, {a: {position: 1, of: 1}});
  });
  it("counts priced children whatever happened to them", () => {
    const r = asks.ranks([withState(priced("a", 5000), "chosen",
        "confirmed"), withState(priced("b", 6000), "lost",
        "customer_declined")]);
    assert.deepEqual(r, {a: {position: 1, of: 2}, b: {position: 2, of: 2}});
  });
  it("is empty without prices", () => {
    assert.deepEqual(asks.ranks([]), {});
    assert.deepEqual(asks.ranks(null), {});
  });
});

describe("usualRange", () => {
  const rows = (cents, businesses) => cents.map((c, i) => ({
    itemsCents: c, businessId: businesses[i % businesses.length]}));
  it("needs 5 rows", () => {
    assert.equal(asks.usualRange(rows([10000, 11000, 12000, 13000],
        ["a", "b", "c"])), null);
    assert.notEqual(asks.usualRange(rows([10000, 11000, 12000, 13000, 14000],
        ["a", "b", "c"])), null);
  });
  it("needs 3 businesses", () => {
    assert.equal(asks.usualRange(rows([10000, 11000, 12000, 13000, 14000],
        ["a", "b"])), null);
    assert.equal(asks.usualRange(rows([10000, 11000, 12000, 13000, 14000],
        ["a"])), null);
  });
  it("is the 10th and 90th percentile to the nearest $5", () => {
    assert.deepEqual(asks.usualRange(rows([10100, 11200, 12600, 13300,
      14900], ["a", "b", "c"])), {lowCents: 10000, highCents: 15000});
    const many = rows(Array.from({length: 20}, (_, i) => 10000 + i * 1000),
        ["a", "b", "c", "d"]);
    // Nearest rank: the 2nd of 20 and the 18th of 20.
    assert.deepEqual(asks.usualRange(many),
        {lowCents: 11000, highCents: 27000});
  });
  it("rounds half up to the nearest 500", () => {
    const r = asks.usualRange(rows([10250, 10250, 10250, 10250, 10250],
        ["a", "b", "c"]));
    assert.deepEqual(r, {lowCents: 10500, highCents: 10500});
  });
  it("ignores void rows and rows without a price", () => {
    const base = rows([10000, 11000, 12000, 13000, 14000], ["a", "b", "c"]);
    assert.equal(asks.usualRange([...base.slice(0, 4),
      {...base[4], void: true}]), null);
    assert.equal(asks.usualRange([...base.slice(0, 4),
      {itemsCents: null, businessId: "d"}]), null);
    assert.equal(asks.usualRange(null), null);
  });
});

describe("statsPatch, answerRate, isSlow", () => {
  it("adds one to the month's counter", () => {
    assert.deepEqual(asks.statsPatch("asked", "2026-12"),
        {increments: {"months.2026-12.asked": 1}, missStreak: null});
    assert.deepEqual(asks.statsPatch("won", "2026-12"),
        {increments: {"months.2026-12.won": 1}, missStreak: null});
  });
  it("an answer resets the streak, a miss adds to it", () => {
    assert.deepEqual(asks.statsPatch("priced", "2026-12"),
        {increments: {"months.2026-12.priced": 1}, missStreak: {set: 0}});
    assert.deepEqual(asks.statsPatch("declined", "2026-12"),
        {increments: {"months.2026-12.declined": 1}, missStreak: {set: 0}});
    assert.deepEqual(asks.statsPatch("missed", "2026-12"),
        {increments: {"months.2026-12.missed": 1}, missStreak: {inc: 1}});
  });
  it("unwon takes a win back and leaves the streak", () => {
    assert.deepEqual(asks.statsPatch("unwon", "2026-12"),
        {increments: {"months.2026-12.won": -1}, missStreak: null});
  });
  it("refuses an unknown event or month", () => {
    assert.equal(asks.statsPatch("nope", "2026-12"), null);
    assert.equal(asks.statsPatch("asked", "2026-13"), null);
    assert.equal(asks.statsPatch("asked", "Dec 2026"), null);
    assert.equal(asks.statsPatch("asked", undefined), null);
  });

  it("answerRate counts this and the two previous months", () => {
    const stats = {months: {
      "2026-12": {priced: 2, declined: 0, missed: 1},
      "2026-11": {priced: 1, declined: 1, missed: 0},
      "2026-10": {priced: 1, declined: 0, missed: 0},
      "2026-09": {missed: 50},
    }};
    // 5 answered of 6 closed.
    assert.equal(asks.answerRate(stats, "2026-12"), 0.83);
  });
  it("answerRate crosses the year", () => {
    const stats = {months: {"2027-01": {priced: 1},
      "2026-12": {priced: 1}, "2026-11": {missed: 1}}};
    assert.equal(asks.answerRate(stats, "2027-01"), 0.67);
    assert.equal(asks.answerRate(stats, "2027-02"), null);
  });
  it("answerRate is null under 3 closed asks", () => {
    assert.equal(asks.answerRate({months: {"2026-12": {priced: 2}}},
        "2026-12"), null);
    assert.equal(asks.answerRate({}, "2026-12"), null);
    assert.equal(asks.answerRate(null, "2026-12"), null);
    assert.equal(asks.answerRate({months: {"2026-12": {priced: 3}}},
        "2026-12"), 1);
    assert.equal(asks.answerRate({months: {"2026-12": {missed: 3}}},
        "2026-12"), 0);
  });
  it("isSlow is a streak of 5", () => {
    assert.equal(asks.isSlow({missStreak: 4}), false);
    assert.equal(asks.isSlow({missStreak: 5}), true);
    assert.equal(asks.isSlow({missStreak: 12}), true);
    assert.equal(asks.isSlow({}), false);
    assert.equal(asks.isSlow(null), false);
  });
});

describe("askView", () => {
  const extras = {
    options: {
      a: {profileImageUrl: "https://img/a.png", rating: 4.5,
        reviewCount: 10, coversLoss: true, departureKey: "2026-12-20",
        slow: false, timeZone: NY, locations: [{id: "l1", label: "Main",
          address: "1 Main St, Bronx, NY 10456", hours: {mon: {open: true,
            from: "09:00", to: "18:00"}}}]},
      b: {rating: 0, reviewCount: 0, slow: true},
    },
    chosenBusinessPhone: "+16465550111",
    nextAskToken: "",
  };
  const kids = () => [
    child("c", {ask: {...child("c").ask}}),
    priced("b", 6000, T0 + 2 * HOUR, {sender: {name: "Secret",
      phoneE164: "+19999999999"}, hiddenField: "x"}),
    priced("a", 5000, T0 + HOUR, {estimate: {version: 3, totalCents: 5500,
      sentAtMs: T0 + HOUR, pieces: [{id: "p1", cents: 4000},
        {id: "p2", cents: 500}], pickupFeeCents: 1000,
      note: "Bring ID", internal: "no"}}),
    withState(child("d"), "declined", "declined"),
  ];
  const a4 = () => ask({count: 4, businessIds: ["a", "b", "c", "d"],
    pickup: {address: "123 Grand Concourse, Bronx, NY 10456",
      areaLabel: "Bronx, NY 10456"}, children: {}});
  const view = (a = a4(), list = kids(), now = T0 + 5 * HOUR) =>
    asks.askView(a, list, extras, now);

  it("sorts prices lowest first, then waiting, then the rest", () => {
    const v = view();
    assert.deepEqual(v.offers.map((o) => o.businessId),
        ["a", "b", "c", "d"]);
    assert.deepEqual(v.offers.map((o) => o.state),
        ["priced", "priced", "waiting", "declined"]);
  });

  it("breaks price ties by the order businesses were asked", () => {
    const list = [priced("c", 5000), priced("a", 5000), priced("b", 5000)];
    const v = view(ask({businessIds: ["a", "b", "c"]}), list);
    assert.deepEqual(v.offers.map((o) => o.businessId), ["a", "b", "c"]);
  });

  it("counts and the lowest price", () => {
    const v = view();
    assert.equal(v.count, 4);
    assert.equal(v.answeredCount, 3);
    assert.equal(v.pricedCount, 2);
    assert.equal(v.lowestCents, 5500);
    assert.equal(v.status, "open");
    assert.equal(v.canChoose, true);
    assert.equal(v.canSwitch, false);
    assert.equal(v.canCancel, true);
    assert.equal(v.canAskAgain, false);
    assert.equal(v.chosen, null);
  });

  it("carries the priced offer in full", () => {
    const o = view().offers[0];
    assert.equal(o.requestId, "a");
    assert.equal(o.businessName, "Company A");
    assert.equal(o.profileImageUrl, "https://img/a.png");
    assert.equal(o.rating, 4.5);
    assert.equal(o.reviewCount, 10);
    assert.equal(o.coversLoss, true);
    assert.equal(o.departureKey, "2026-12-20");
    assert.equal(o.slow, false);
    assert.equal(o.version, 3);
    assert.equal(o.totalCents, 5500);
    assert.equal(o.itemsCents, 4500);
    assert.equal(o.pickupFeeCents, 1000);
    assert.deepEqual(o.pieces, [{id: "p1", cents: 4000},
      {id: "p2", cents: 500}]);
    assert.equal(o.note, "Bring ID");
    assert.equal(o.sentAt, new Date(T0 + HOUR).toISOString());
    assert.equal(o.choosable, true);
    assert.equal(o.when.timeZone, NY);
    assert.equal(o.when.locations[0].label, "Main");
  });

  it("an unrated business has no rating and a slow one says so", () => {
    const b = view().offers.find((o) => o.businessId === "b");
    assert.equal(b.rating, null);
    assert.equal(b.slow, true);
  });

  it("a waiting or declined business has no price and is not choosable",
      () => {
        const v = view();
        for (const id of ["c", "d"]) {
          const o = v.offers.find((x) => x.businessId === id);
          assert.equal(o.totalCents, null);
          assert.equal(o.choosable, false);
          assert.deepEqual(o.pieces, []);
          assert.equal(o.version, 0);
        }
      });

  it("never exposes hidden contact or another business's data", () => {
    const json = JSON.stringify(view());
    for (const secret of ["Secret", "+19999999999", "hiddenField",
      "internal", "+16465550100", "+224620000000", "tok-a", "tok-b",
      "R-A1234", "+16465550111"]) {
      assert.ok(!json.includes(secret), secret);
    }
    const v = view();
    assert.deepEqual(Object.keys(v.sender), ["name"]);
    assert.deepEqual(Object.keys(v.receiver), ["name"]);
    assert.equal(v.sender.name, "Fatou Diallo");
    assert.equal(v.chosen, null);
  });

  it("exposes only the listed offer fields", () => {
    assert.deepEqual(Object.keys(view().offers[0]).sort(), [
      "arrival", "auto", "bargain", "bargainClosedReason",
      "bargainOpen", "businessId", "businessName", "canMeet",
      "choosable", "clarity",
      "coversLoss", "declined",
      "departureKey", "itemsCents", "messages", "messagesClosedReason",
      "messagesOpen", "note", "perKg", "pickupFeeCents", "pieces",
      "profileImageUrl", "questions", "raises", "rating", "requestId",
      "reviewCount",
      "sentAt", "slow", "state", "takes", "totalCents", "transit", "version",
      "when"]);
  });

  it("the pieces carry no price and no photo path", () => {
    const v = view();
    assert.equal(v.pieces.length, 2);
    assert.equal(v.pieces[0].photoCount, 1);
    assert.ok(!("price" in v.pieces[0]));
    assert.ok(!("photoPaths" in v.pieces[0]));
    assert.ok(!("estimateCents" in v.pieces[0]));
  });

  it("dates are ISO strings and now comes from the server", () => {
    const v = view();
    assert.equal(v.createdAt, new Date(T0).toISOString());
    assert.equal(v.answerBy, new Date(ANSWER_BY).toISOString());
    assert.equal(v.endsAt, new Date(ENDS).toISOString());
    assert.equal(v.now, new Date(T0 + 5 * HOUR).toISOString());
    assert.equal(v.pickupAddress, "123 Grand Concourse, Bronx, NY 10456");
  });

  it("shows a question and its answer without who asked", () => {
    const list = kids();
    list[2].ask = {...list[2].ask, questions: [{id: "q1",
      text: "Is it fragile?", byName: "Awa", askedAtMs: T0 + 3 * HOUR,
      answer: "Yes", answeredAtMs: T0 + 4 * HOUR}]};
    const o = view(a4(), list).offers.find((x) => x.businessId === "a");
    assert.deepEqual(o.questions, [{id: "q1", text: "Is it fragile?",
      textFr: "Is it fragile?", words: "", pieceId: "", asks: [],
      askedAt: new Date(T0 + 3 * HOUR).toISOString(), answer: "Yes",
      answeredAt: new Date(T0 + 4 * HOUR).toISOString(), photo: false,
      answered: true}]);
    assert.ok(!JSON.stringify(o).includes("Awa"));
  });

  it("a chosen ask names the chosen business with its phone and code", () => {
    const list = [
      withState(priced("a", 5000, T0 + HOUR, {code: "R-A1234",
        token: "tok-a", plannedDate: "2026-12-10",
        plannedWindow: {from: "10:00", to: "11:00"},
        location: {id: "l1", label: "Main", address: "1 Main St"}}),
      "chosen", "confirmed"),
      withState(priced("b", 6000), "lost", "customer_declined"),
    ];
    const v = asks.askView(ask({status: "chosen", chosenRequestId: "a",
      businessIds: ["a", "b"], count: 2}), list, extras, T0 + 6 * HOUR);
    assert.equal(v.status, "chosen");
    assert.equal(v.canChoose, false);
    assert.equal(v.canSwitch, true);
    assert.equal(v.chosen.businessName, "Company A");
    assert.equal(v.chosen.businessPhone, "+16465550111");
    assert.equal(v.chosen.token, "tok-a");
    assert.equal(v.chosen.code, "R-A1234");
    assert.equal(v.chosen.totalCents, 5000);
    assert.equal(v.chosen.plannedDate, "2026-12-10");
    assert.deepEqual(v.chosen.plannedWindow, {from: "10:00", to: "11:00"});
    assert.deepEqual(v.chosen.location, {label: "Main",
      address: "1 Main St"});
    // The other business can be switched to.
    assert.equal(v.offers.find((o) => o.businessId === "b").choosable, true);
    assert.equal(v.offers.find((o) => o.businessId === "a").choosable,
        false);
  });

  it("cannot switch once picked up or after the hold", () => {
    const received = [withState(priced("a", 5000), "chosen", "received"),
      withState(priced("b", 6000), "lost", "customer_declined")];
    const a = ask({status: "chosen", chosenRequestId: "a",
      businessIds: ["a", "b"], count: 2});
    assert.equal(asks.askView(a, received, extras, T0 + HOUR).canSwitch,
        false);
    const confirmed = [withState(priced("a", 5000), "chosen", "confirmed"),
      withState(priced("b", 6000), "lost", "customer_declined")];
    assert.equal(asks.askView(a, confirmed, extras, ENDS).canSwitch, false);
  });

  it("a chosen child that closed reopens choosing", () => {
    const list = [withState(priced("a", 5000), "chosen", "cancelled"),
      withState(priced("b", 6000), "lost", "customer_declined")];
    const v = asks.askView(ask({status: "chosen", chosenRequestId: "a",
      businessIds: ["a", "b"], count: 2}), list, extras, T0 + 6 * HOUR);
    assert.equal(v.status, "open");
    assert.equal(v.chosen, null);
    assert.equal(v.canChoose, true);
  });

  it("an ended ask offers Ask again once, then the next link", () => {
    const ended = ask({status: "ended", endReason: "no_choice"});
    const v = asks.askView(ended, [priced("a", 5000)], extras, ENDS + HOUR);
    assert.equal(v.status, "ended");
    assert.equal(v.endReason, "no_choice");
    assert.equal(v.canAskAgain, true);
    assert.equal(v.canChoose, false);
    assert.equal(v.canCancel, false);
    const again = asks.askView({...ended, nextAskId: "ask2"},
        [priced("a", 5000)], {...extras, nextAskToken: "N".repeat(43)},
        ENDS + HOUR);
    assert.equal(again.canAskAgain, false);
    assert.equal(again.nextAskToken, "N".repeat(43));
    const cancelled = asks.askView(ask({status: "cancelled"}), [], extras,
        T0 + HOUR);
    assert.equal(cancelled.canAskAgain, true);
  });

  it("phones on every offer only for the signed-in owner " +
      "(docs/BUSINESS_NUMBERS.md)", () => {
    const phones = {a: "(914) 677-4969", b: "+16465550122", c: "677-4969",
      d: ""};
    const owner = asks.askView(a4(), kids(), {...extras,
      phonesForAccount: true, phones}, T0 + 5 * HOUR);
    assert.equal(owner.phonesForAccount, true);
    assert.deepEqual(owner.offers.map((o) => [o.businessId, o.businessPhone,
      o.businessPhoneE164]), [["a", "(914) 677-4969", "+19146774969"],
      ["b", "+16465550122", "+16465550122"], ["c", "677-4969", ""],
      ["d", "", ""]]);
    // A guest, an anonymous session or another account: the page says so
    // and no offer carries a phone, even when the map is passed by mistake.
    for (const v of [view(), asks.askView(a4(), kids(), {...extras,
      phonesForAccount: false, phones}, T0 + 5 * HOUR)]) {
      assert.equal(v.phonesForAccount, false);
      for (const o of v.offers) {
        assert.equal("businessPhone" in o, false);
        assert.equal("businessPhoneE164" in o, false);
      }
      assert.doesNotMatch(JSON.stringify(v.offers), /677|6465550122/);
    }
  });

  it("the chosen business's phone has its +E.164 form for WhatsApp", () => {
    const list = [withState(priced("a", 5000), "chosen", "confirmed")];
    const chosen = (phone) => asks.askView(ask({status: "chosen",
      chosenRequestId: "a", businessIds: ["a"], count: 1}), list,
    {...extras, chosenBusinessPhone: phone}, T0 + 6 * HOUR).chosen;
    assert.equal(chosen("+16465550111").businessPhoneE164, "+16465550111");
    assert.equal(chosen("914 677 4969").businessPhone, "914 677 4969");
    assert.equal(chosen("914 677 4969").businessPhoneE164, "+19146774969");
    assert.equal(chosen("677-4969").businessPhoneE164, "");
  });

  it("works without extras or children", () => {
    const v = asks.askView(ask(), [], {}, T0);
    assert.equal(v.phonesForAccount, false);
    assert.deepEqual(v.offers, []);
    assert.equal(v.lowestCents, null);
    assert.equal(v.canChoose, false);
  });
});

describe("words: dates, ranks, values", () => {
  it("formats the end in US style and in French", () => {
    // Friday, December 4, 2026, 6:00 PM in New York (23:00 UTC).
    const ms = Date.UTC(2026, 11, 4, 23, 0, 0);
    assert.equal(asks.askTimeText(ms, NY, "en"), "Fri, Dec 4, 6:00 PM");
    assert.equal(asks.askTimeText(ms, NY, "fr"), "ven. 4 déc., 18:00");
    assert.equal(asks.askTimeText(ms, "", "en"), "Fri, Dec 4, 6:00 PM");
    assert.equal(asks.askTimeText(ms, "America/Los_Angeles", "en"),
        "Fri, Dec 4, 3:00 PM");
    assert.equal(asks.askTimeText(Date.UTC(2026, 11, 4, 5, 5, 0), NY, "en"),
        "Fri, Dec 4, 12:05 AM");
    assert.equal(asks.askTimeText(Date.UTC(2026, 11, 4, 17, 0, 0), NY, "en"),
        "Fri, Dec 4, 12:00 PM");
  });

  it("writes the rank in both languages", () => {
    const table = [
      [{position: 1, of: 3}, "Your price was the lowest of 3.",
        "Votre prix était le plus bas sur 3."],
      [{position: 2, of: 3}, "Your price was 2nd lowest of 3.",
        "Votre prix était le 2e plus bas sur 3."],
      [{position: 3, of: 5}, "Your price was 3rd lowest of 5.",
        "Votre prix était le 3e plus bas sur 5."],
      [{position: 4, of: 5}, "Your price was 4th lowest of 5.",
        "Votre prix était le 4e plus bas sur 5."],
      [{position: 11, of: 12}, "Your price was 11th lowest of 12.",
        "Votre prix était le 11e plus bas sur 12."],
      [{position: 21, of: 22}, "Your price was 21st lowest of 22.",
        "Votre prix était le 21e plus bas sur 22."],
    ];
    for (const [rank, en, fr] of table) {
      assert.equal(asks.rankText(rank, "en"), en);
      assert.equal(asks.rankText(rank, "fr"), fr);
    }
    for (const rank of [null, {position: 1, of: 1}, {position: 0, of: 3},
      {position: 4, of: 3}, {}]) {
      assert.equal(asks.rankText(rank, "en"), "");
    }
  });

  describe("askMessageValues", () => {
    const endsAt = Date.UTC(2026, 11, 4, 23, 0, 0);
    const a = ask({endsAtMs: endsAt, count: 4, token: "K".repeat(43)});
    const four = (n) => [
      ...[["a", 17500], ["b", 21000], ["c", 19000]].slice(0, n)
          .map(([id, cents]) => priced(id, cents)),
      ...Array.from({length: 4 - n}, (_, i) => withState(child(`x${i}`),
          "declined", "declined")),
    ];

    it("the first message: prices ready, the lowest, the end", () => {
      const v = asks.askMessageValues(a, four(2), "ask_first", T0,
          {destinationFr: "Guinée"});
      assert.equal(v.name, "Fatou Diallo");
      assert.equal(v.pricesEn, "2 prices are ready");
      assert.equal(v.pricesFr, "2 prix sont prêts");
      assert.equal(v.destinationEn, "Guinea");
      assert.equal(v.destinationFr, "Guinée");
      assert.equal(v.lowestEn, "$175.00");
      assert.equal(v.lowestFr, "175,00 $");
      assert.equal(v.endsEn, "Fri, Dec 4, 6:00 PM");
      assert.equal(v.endsFr, "ven. 4 déc., 18:00");
      assert.equal(v.token, "K".repeat(43));
    });

    it("one price reads in the singular", () => {
      const v = asks.askMessageValues(a, four(1), "ask_resend", T0);
      assert.equal(v.pricesEn, "1 price is ready");
      assert.equal(v.pricesFr, "1 prix est prêt");
      assert.equal(v.destinationFr, "Guinea");
    });

    it("the summary says how many answered", () => {
      const all = asks.askMessageValues(a, four(3), "ask_summary", T0);
      assert.equal(all.pricesEn, "All 4 businesses answered: 3 prices");
      assert.equal(all.pricesFr, "Les 4 entreprises ont répondu : 3 prix");
      const part = [priced("a", 17500), priced("b", 21000),
        withState(child("c"), "no_answer", "expired"),
        withState(child("d"), "no_answer", "expired")];
      const some = asks.askMessageValues(a, part, "ask_summary", T0);
      assert.equal(some.pricesEn, "2 of 4 businesses answered: 2 prices");
      assert.equal(some.pricesFr,
          "2 entreprises sur 4 ont répondu : 2 prix");
      const one = asks.askMessageValues(a, [priced("a", 17500),
        withState(child("b"), "declined", "declined"),
        withState(child("c"), "declined", "declined"),
        withState(child("d"), "declined", "declined")], "ask_summary", T0);
      assert.equal(one.pricesEn, "All 4 businesses answered: 1 price");
    });

    it("no prices: the count and no lowest price", () => {
      const v = asks.askMessageValues(a, four(0), "ask_no_prices", T0);
      assert.equal(v.countEn, "4 businesses");
      assert.equal(v.countFr, "4 entreprises");
      assert.equal(v.lowestEn, "");
    });

    it("a question carries the business and the text", () => {
      const list = four(2);
      list[1] = {...list[1], ask: {...list[1].ask, questions: [{id: "q9",
        text: "Is it fragile?", askedAtMs: T0}]}};
      const v = asks.askMessageValues(a, list, "ask_question_q9", T0);
      assert.equal(v.question, "Is it fragile?");
      assert.equal(v.business, "Company B");
      const none = asks.askMessageValues(a, list, "ask_question_zzz", T0);
      assert.equal(none.question, "");
    });

    it("uses the ask's time zone", () => {
      const la = ask({endsAtMs: endsAt, timeZone: "America/Los_Angeles"});
      assert.equal(asks.askMessageValues(la, four(1), "ask_ending", T0)
          .endsEn, "Fri, Dec 4, 3:00 PM");
    });

    it("always fits the template's variables", () => {
      const {ASK_TEMPLATE_VARIABLES, askTemplateForUpdate,
        askTemplateMessage} = require("../whatsapp_templates");
      for (const update of ["ask_first", "ask_summary", "ask_resend",
        "ask_no_prices", "ask_ending"]) {
        const values = asks.askMessageValues(a, four(2), update, T0);
        const template = askTemplateForUpdate(update);
        for (const variable of ASK_TEMPLATE_VARIABLES[template]) {
          assert.equal(typeof values[variable], "string", variable);
        }
        assert.ok(askTemplateMessage({phone: "+16465550100", update, values}));
      }
    });
  });

  describe("askNotificationText", () => {
    const base = child("a", {
      code: "R-48KQ2",
      sender: {name: "Fatou Diallo"},
      ask: {...child("a").ask, count: 4, areaLabel: "Bronx, NY 10456",
        answerByMs: Date.UTC(2026, 11, 4, 23, 0, 0),
        rank: {position: 2, of: 3}},
      estimate: {version: 1, totalCents: 17500},
    });
    const what = "1 barrel, 1 box";
    const table = [
      ["ask_new", "New request open to 4 businesses",
        `${what} · Bronx, NY 10456 · Answer by Fri, Dec 4, 6:00 PM`,
        "Nouvelle demande ouverte à 4 entreprises",
        "1 baril, 1 carton · Bronx, NY 10456 · Répondez avant ven. 4 déc., " +
        "18:00"],
      ["ask_list_price", "Your list price was sent",
        `${what} · Bronx, NY 10456 · $175.00 · You can change it until ` +
        "Fri, Dec 4, 6:00 PM",
        "Votre prix de liste a été envoyé",
        "1 baril, 1 carton · Bronx, NY 10456 · 175,00 $ · Modifiez-le " +
        "avant ven. 4 déc., 18:00"],
      ["ask_won", "The customer chose you",
        `Fatou Diallo · ${what} · R-48KQ2`, "Le client vous a choisi",
        "Fatou Diallo · 1 baril, 1 carton · R-48KQ2"],
      ["ask_lost", "The customer chose another business",
        `${what} · Your price was 2nd lowest of 3.`,
        "Le client a choisi une autre entreprise",
        "1 baril, 1 carton · Votre prix était le 2e plus bas sur 3."],
      ["ask_no_choice", "Customer did not choose",
        `${what} · Your price was 2nd lowest of 3.`,
        "Le client n'a pas choisi",
        "1 baril, 1 carton · Votre prix était le 2e plus bas sur 3."],
      ["ask_switched_away", "The customer changed to another business",
        `${what} · R-48KQ2`, "Le client a changé d'entreprise",
        "1 baril, 1 carton · R-48KQ2"],
      ["ask_missed", "You did not answer in time",
        `${what} · Asked to 4 businesses`, "Vous n'avez pas répondu à temps",
        "1 baril, 1 carton · Demande envoyée à 4 entreprises"],
    ];
    for (const [event, titleEn, bodyEn, titleFr, bodyFr] of table) {
      it(`${event} in English and French`, () => {
        assert.deepEqual(asks.askNotificationText(event, base, "en"),
            {title: titleEn, body: bodyEn});
        assert.deepEqual(asks.askNotificationText(event, base, "fr"),
            {title: titleFr, body: bodyFr});
      });
    }

    it("ask_answer shows the customer's answer", () => {
      assert.deepEqual(asks.askNotificationText("ask_answer", base, "en",
          {answer: "Yes, it is fragile"}), {
        title: "The customer answered your question",
        body: `Yes, it is fragile · ${what}`});
      assert.equal(asks.askNotificationText("ask_answer", base, "fr")
          .title, "Le client a répondu à votre question");
    });

    it("takes the rank from extra before the child", () => {
      const r = asks.askNotificationText("ask_lost", base, "en",
          {rank: {position: 1, of: 3}});
      assert.equal(r.body, `${what} · Your price was the lowest of 3.`);
    });

    it("no rank and no name still reads well", () => {
      const plain = child("a", {sender: {name: ""}});
      assert.equal(asks.askNotificationText("ask_won", plain, "en").body,
          `A customer · ${what} · R-A1234`);
      assert.equal(asks.askNotificationText("ask_won", plain, "fr").body,
          `Un client · 1 baril, 1 carton · R-A1234`);
      assert.equal(asks.askNotificationText("ask_lost", plain, "en").body,
          what);
    });

    it("an unknown event falls back to a plain title", () => {
      assert.equal(asks.askNotificationText("zzz", base, "en").title,
          "Price request");
    });
  });
});

describe("what package_requests.js now does for an ask", () => {
  const stored = (status, extra = {}) => ({status, createdAtMs: T0,
    timeZone: NY, ...extra});
  it("a request of an open ask has no expiry or alert of its own", () => {
    const open = {state: "open"};
    assert.equal(pr.expiryMs(stored("new", {ask: open})), 0);
    // Only the business's waiting reminders (docs/WAITING_REQUESTS.md).
    assert.equal(pr.nextTimer(stored("new", {ask: open})).action,
        "staff_remind");
    const reminded = {staff1hAt: 1, staff4hAt: 1};
    assert.equal(pr.nextTimer(stored("new", {ask: open,
      reminders: reminded})), null);
    const sent = stored("estimate_sent", {ask: open,
      estimate: {sentAtMs: T0, totalCents: 5000}});
    assert.equal(pr.expiryMs(sent), 0);
    assert.equal(pr.nextTimer(sent), null);
  });
  it("an ordinary request keeps its timers", () => {
    assert.equal(pr.expiryMs(stored("new")), T0 + pr.TIMER.NEW_EXPIRY_MS);
    assert.equal(pr.nextTimer(stored("new")).action, "staff_remind");
    assert.equal(pr.nextTimer(stored("new", {reminders: {staff1hAt: 1,
      staff4hAt: 1}})).action, "staff_alert");
    const sent = stored("estimate_sent", {estimate: {sentAtMs: T0,
      totalCents: 5000}});
    assert.equal(pr.nextTimer(sent).action, "estimate_reminder");
  });
  it("a closed ask's request has its ordinary timers again", () => {
    assert.equal(pr.expiryMs(stored("new", {ask: {state: "no_answer"}})),
        T0 + pr.TIMER.NEW_EXPIRY_MS);
  });
  it("photo timers of an open ask's request are unchanged", () => {
    const withPhotos = stored("new", {ask: {state: "open"},
      reminders: {staff1hAt: 1, staff4hAt: 1},
      pieces: [{photoPaths: ["x"]}]});
    assert.equal(pr.nextTimer(withPhotos), null);
    const closed = stored("expired", {ask: {state: "no_choice"},
      closedAtMs: T0, pieces: [{photoPaths: ["x"]}]});
    assert.equal(pr.nextTimer(closed).action, "delete_photos");
  });
  it("cleanWhen reads a bring-in day and a pickup like a submission", () => {
    const option = {timeZone: NY,
      bringIn: {available: true, locations: [{id: "l1", label: "Main",
        address: "1 Main St", hours: {mon: {open: true, from: "09:00",
          to: "18:00"}, tue: {open: true, from: "09:00", to: "18:00"},
        wed: {open: true, from: "09:00", to: "18:00"}}}]}};
    // Tuesday, December 8, 2026.
    const ok = pr.cleanWhen({plannedDate: "2026-12-08",
      plannedWindow: {from: "10:00", to: "11:00"}},
    {option, handoff: "bring_in", nowMs: T0});
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.location.id, "l1");
    assert.equal(ok.plannedDate, "2026-12-08");
    assert.deepEqual(ok.plannedWindow, {from: "10:00", to: "11:00"});
    const bad = pr.cleanWhen({plannedDate: "2026-12-06"},
        {option, handoff: "bring_in", nowMs: T0});
    assert.deepEqual(bad.errors, ["planned_day_closed"]);
    const pickup = pr.cleanWhen({pickup: {address: "1 A St", date:
      "2026-12-08", window: "morning", note: "gate"}},
    {option, handoff: "collect", nowMs: T0});
    assert.deepEqual(pickup.errors, []);
    assert.deepEqual(pickup.pickup, {address: "1 A St", date: "2026-12-08",
      window: "morning", note: "gate"});
    assert.deepEqual(pr.cleanWhen({}, {option, handoff: "collect",
      nowMs: T0}).errors, ["pickup_address_required", "pickup_date_invalid",
      "pickup_window_invalid"]);
    assert.deepEqual(pr.cleanWhen({}, {option, handoff: "nope",
      nowMs: T0}).errors, []);
  });
});

// ---------------------------------------------------------------------------
// docs/REQUEST_FIXES.md (owner, 2026-12-18): a question about one item, a
// line a business cannot take, a raised price with its reason.
// ---------------------------------------------------------------------------

describe("a question about one item", () => {
  it("is worded in both languages with the item first", () => {
    const q = asks.newQuestion(child("a"), {pieceId: "p2",
      asks: ["photo", "what"], text: " One carton? "},
    {id: "q1", byName: "Awa", nowMs: T0 + HOUR});
    assert.equal(q.text,
        "\"Shoes\": What is it? Please send a photo. One carton?");
    assert.equal(q.textFr,
        "« Shoes » : C'est quoi ? Merci d'envoyer une photo. One carton?");
    assert.deepEqual([q.pieceId, q.asks, q.words, q.answer, q.photoAtMs],
        ["p2", ["what", "photo"], "One carton?", "", 0]);
  });
  it("a piece with no description is called by its kind", () => {
    const q = asks.newQuestion(child("a"), {pieceId: "p1", asks: ["count"]},
        {id: "q1", byName: "Awa", nowMs: T0});
    assert.equal(q.text, "\"Barrel\": How many are there?");
    assert.equal(q.textFr, "« Baril » : Combien y en a-t-il ?");
  });
  it("a general question keeps the business's own words", () => {
    const q = asks.newQuestion(child("a"), {text: "Is it a gift?",
      asks: ["what"]}, {id: "q1", byName: "Awa", nowMs: T0});
    assert.deepEqual([q.text, q.textFr, q.pieceId, q.asks],
        ["Is it a gift?", "Is it a gift?", "", []]);
  });
  it("never passes the template's 300 characters", () => {
    const q = asks.newQuestion(child("a"), {pieceId: "p2", asks: ["what"],
      text: "x".repeat(300)}, {id: "q1", byName: "", nowMs: T0});
    assert.equal(q.text.length, 300);
  });
  it("a photo of the item answers the question that asked for one", () => {
    const c = child("a", {ask: {...child("a").ask, questions: [
      {id: "q1", pieceId: "p2", asks: ["what", "photo"], answer: "",
        answeredAtMs: 0, photoAtMs: 0},
      {id: "q2", pieceId: "p1", asks: ["photo"], answer: "",
        answeredAtMs: 0, photoAtMs: 0}]}});
    const next = asks.questionPhotoPatch(c, "p2", T0 + 2 * HOUR);
    assert.equal(next.questions[0].photoAtMs, T0 + 2 * HOUR);
    assert.equal(next.questions[0].answeredAtMs, T0 + 2 * HOUR);
    assert.equal(next.questions[1].photoAtMs, 0);
    assert.equal(asks.questionAnswered(next.questions[0]), true);
    // No question asked for a photo of that item: nothing to mark.
    assert.equal(asks.questionPhotoPatch(child("a"), "p2", T0), null);
    assert.equal(asks.questionPhotoPatch(c, "p9", T0), null);
  });
  it("the customer's words reach the item and every open question on it",
      () => {
        const c = child("b", {ask: {...child("b").ask, questions: [
          {id: "q7", pieceId: "p2", asks: ["what"], answer: "",
            answeredAtMs: 0},
          {id: "q8", pieceId: "p1", asks: ["what"], answer: "",
            answeredAtMs: 0}]}});
        const shared = asks.shareAnswerPatch(c, "p2", " Work gloves ",
            T0 + HOUR);
        assert.equal(shared.pieces[1].said, "Work gloves");
        assert.equal(shared.pieces[0].said, undefined);
        assert.equal(shared.ask.questions[0].answer, "Work gloves");
        assert.equal(shared.ask.questions[1].answer, "");
        assert.equal(shared.answered, true);
        // A business that asked nothing still sees what was said.
        const quiet = asks.shareAnswerPatch(child("c"), "p2", "Work gloves",
            T0);
        assert.equal(quiet.pieces[1].said, "Work gloves");
        assert.equal(quiet.answered, false);
        assert.equal(asks.shareAnswerPatch(child("c"), "", "x", T0), null);
        assert.equal(asks.shareAnswerPatch(child("c"), "p9", "x", T0), null);
      });
  it("the WhatsApp message carries each language's own words", () => {
    const c = child("a", {ask: {...child("a").ask, questions: [
      asks.newQuestion(child("a"), {pieceId: "p2", asks: ["what"]},
          {id: "q1", byName: "Awa", nowMs: T0})]}});
    const v = asks.askMessageValues(ask(), [c, child("b")],
        "ask_question_q1", T0 + HOUR);
    assert.equal(v.question, "\"Shoes\": What is it?");
    assert.equal(v.questionFr, "« Shoes » : C'est quoi ?");
    assert.equal(v.business, "Company A");
  });
});

describe("a line the business cannot take, on the customer's page", () => {
  const partial = (id, cents) => priced(id, cents, T0 + HOUR, {
    estimate: {version: 1, totalCents: cents, sentAtMs: T0 + HOUR,
      pieces: [{id: "p1", cents}, {id: "p2", cents: 0, declined: true}],
      pickupFeeCents: 0, note: "Fragile items welcome"}});
  const viewOf = (list, extras = {}) => asks.askView(ask(), list,
      {options: {}, ...extras}, T0 + 2 * HOUR);

  it("names what is left out and how many it takes", () => {
    const o = viewOf([partial("a", 4000), child("b")],
        {partialAware: true}).offers[0];
    assert.deepEqual(o.takes, {count: 1, of: 2});
    assert.deepEqual(o.declined, [{id: "p2", kind: "box",
      description: "Shoes"}]);
    assert.deepEqual(o.pieces, [{id: "p1", cents: 4000}]);
    assert.equal(o.note, "Fragile items welcome");
    assert.equal(o.clarity.pieces.length, 1);
  });
  it("an older page or app reads it in the note", () => {
    const o = viewOf([partial("a", 4000), child("b")]).offers[0];
    assert.equal(o.note, "Cannot take: Shoes. Fragile items welcome");
    const fr = asks.askView(ask({language: "fr"}),
        [partial("a", 4000), child("b")], {options: {}}, T0 + 2 * HOUR);
    assert.equal(fr.offers[0].note,
        "Ne prend pas : Shoes. Fragile items welcome");
  });
  it("a price for everything comes before a lower price for less", () => {
    const v = viewOf([partial("a", 4000), priced("b", 9000), child("c")]);
    assert.deepEqual(v.offers.map((o) => o.businessId), ["b", "a", "c"]);
    assert.equal(v.lowestCents, 9000);
    const m = asks.askMessageValues(ask(),
        [partial("a", 4000), priced("b", 9000)], "ask_first", T0 + HOUR);
    assert.equal(m.lowestEn, "$90.00");
    // Only partial prices: the lowest of them is what there is.
    const only = asks.askMessageValues(ask(), [partial("a", 4000)],
        "ask_first", T0 + HOUR);
    assert.equal(only.lowestEn, "$40.00");
  });
  it("a full offer takes everything", () => {
    const o = viewOf([priced("a", 5000)]).offers[0];
    assert.deepEqual(o.takes, {count: 2, of: 2});
    assert.deepEqual(o.declined, []);
    assert.deepEqual(o.raises, []);
  });
});

describe("a raised price, on the customer's page and in messages", () => {
  it("shows every raise with old price, new price and reason", () => {
    const raised = priced("a", 101500, T0 + 3 * HOUR, {estimateHistory: [
      {version: 1, totalCents: 7500, sentAtMs: T0 + HOUR},
      {version: 2, totalCents: 101500, sentAtMs: T0 + 3 * HOUR,
        raise: {fromCents: 7500, reason: "more_items", text: ""}}]});
    const o = asks.askView(ask(), [raised], {options: {}},
        T0 + 4 * HOUR).offers[0];
    assert.deepEqual(o.raises, [{fromCents: 7500, toCents: 101500,
      reason: "more_items", text: "",
      at: new Date(T0 + 3 * HOUR).toISOString()}]);
  });
  it("words the changed-offer message and notification", () => {
    const v = asks.askMessageValues(ask(), [priced("a", 5000),
      priced("b", 6000)], "ask_changed", T0 + HOUR);
    assert.equal(v.pricesEn,
        "a business changed its offer (2 prices are ready)");
    assert.equal(v.pricesFr,
        "une entreprise a modifié son offre (2 prix sont prêts)");
    assert.deepEqual(asks.askChangedPushText(ask(), "en"), {
      title: "An offer changed",
      body: "A business changed its offer for your package to Guinea. " +
        "Tap to see the new price."});
    assert.deepEqual(asks.askChangedPushText(ask(), "fr", "Guinée"), {
      title: "Une offre a changé",
      body: "Une entreprise a modifié son offre pour votre envoi vers " +
        "Guinée. Touchez pour voir le nouveau prix."});
  });
  it("a photo answer is worded for the business", () => {
    assert.equal(asks.askNotificationText("ask_answer", child("a"), "en",
        {photo: true}).body.startsWith("Photo added"), true);
    assert.equal(asks.askNotificationText("ask_answer", child("a"), "fr",
        {photo: true}).body.startsWith("Photo ajoutée"), true);
  });
});

// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md): the customer and the
// companies never see how Laawol works inside (e2e findings 2027-01-02).
describe("a handled ask says less", () => {
  const lh = require("../laawol_handles");
  const handling = (state, extra = {}) => ({by: "laawol", priority: "both",
    ready: true, code: lh.handlingCode("ask1"), state, deadlineMs: ENDS,
    sentAtMs: state === "sent" || state === "chosen" ? T0 + 2 * HOUR : 0,
    result: {requestId: "a", tag: "both"}, ...extra});
  const handledAsk = (state, extra = {}) => ask({handledBy: "laawol",
    handling: handling(state), businessIds: ["a", "b"], count: 2, ...extra});
  // A best-price round lowered A from 140 to 128: "was" 140 on its lines.
  const lowered = (id, extra = {}) => priced(id, 12800, T0 + HOUR, {
    handledBy: "laawol", askId: "ask1",
    handling: {by: "laawol", ready: true, final: true},
    estimate: {version: 2, totalCents: 12800, sentAtMs: T0 + HOUR,
      oneTotal: true, pieces: [{id: "p1", cents: 6400, normalCents: 7000},
        {id: "p2", cents: 6400, normalCents: 7000}], pickupFeeCents: 0,
      note: ""}, ...extra});

  it("the other prices show the final price only: no normal, no saving",
      () => {
        const v = asks.askView(handledAsk("sent"), [lowered("a"),
          priced("b", 15000, T0 + HOUR, {handledBy: "laawol",
            askId: "ask1"})], {}, T0 + 3 * HOUR);
        const a = v.offers.find((o) => o.requestId === "a");
        assert.equal(a.totalCents, 12800);
        assert.equal(a.clarity.savedCents, 0);
        assert.equal(a.clarity.normalItemsCents, null);
        assert.equal(a.clarity.forAll, false);
        assert.ok(a.clarity.pieces.every((p) => p.normalCents === null &&
          p.savedCents === 0));
        // An ordinary ask keeps its saving.
        const plain = asks.askView(ask(), [priced("a", 12800, T0 + HOUR, {
          estimate: lowered("a").estimate})], {}, T0 + 3 * HOUR);
        assert.equal(plain.offers[0].clarity.savedCents, 1200);
      });

  it("the chosen request is shown with the L- code", () => {
    const v = asks.askView(handledAsk("chosen", {status: "chosen",
      chosenRequestId: "a"}), [withState(lowered("a"), "chosen",
        "confirmed")], {}, T0 + 3 * HOUR);
    assert.equal(v.chosen.code, lh.handlingCode("ask1"));
    assert.match(v.chosen.code, /^L-/);
    assert.equal(lh.customerCode(lowered("a")), lh.handlingCode("ask1"));
    assert.equal(lh.customerCode(child("b")), "R-B1234");
  });

  it("no rank is written or told on a handled ask", () => {
    const list = [lowered("a"), priced("b", 15000)];
    assert.deepEqual(asks.ranksFor(handledAsk("sent"), list), {});
    assert.deepEqual(Object.keys(asks.ranksFor(ask(), list)).sort(),
        ["a", "b"]);
    const lost = {...lowered("a"), ask: {...lowered("a").ask, state: "lost",
      rank: {position: 1, of: 3}}};
    const text = asks.askNotificationText("ask_lost", lost, "en");
    assert.doesNotMatch(`${text.title} ${text.body}`, /lowest/);
    const plainText = asks.askNotificationText("ask_lost",
        {...child("b"), ask: {...child("b").ask, rank: {position: 1, of: 3}}},
        "en");
    assert.match(plainText.body, /lowest of 3/);
  });

  it("a company is not told how many companies were asked", () => {
    assert.equal(asks.askNotificationText("ask_new", lowered("a"), "en")
        .title, "New price request");
    assert.equal(asks.askNotificationText("ask_new", lowered("a"), "fr")
        .title, "Nouvelle demande de prix");
    assert.match(asks.askNotificationText("ask_new", child("b"), "en").title,
        /open to 3 businesses/);
  });
});

describe("a handled request's customer page says less", () => {
  const lh = require("../laawol_handles");
  it("L- code and no saving on the /e/ page", () => {
    const request = {code: "R-A1234", handledBy: "laawol", askId: "ask1",
      status: "confirmed", handoff: "bring_in", pieces: PIECES,
      estimate: {version: 2, totalCents: 12800, oneTotal: true,
        pieces: [{id: "p1", cents: 6400, normalCents: 7000},
          {id: "p2", cents: 6400, normalCents: 7000}], pickupFeeCents: 0}};
    const v = pr.publicRequestView("a", request, {}, {nowMs: T0});
    assert.equal(v.code, lh.handlingCode("ask1"));
    assert.equal(v.estimate.clarity.savedCents, 0);
    assert.equal(v.estimate.clarity.normalItemsCents, null);
    const plain = pr.publicRequestView("a", {...request, handledBy: ""}, {},
        {nowMs: T0});
    assert.equal(plain.code, "R-A1234");
    assert.equal(plain.estimate.clarity.savedCents, 1200);
  });
});
