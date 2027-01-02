"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const log = require("../call_log");
const clock = require("../business_clock");

const HOUR = 60 * 60 * 1000;
const ny = (key, hh = 0, mm = 0) => clock.midnightOf(key) +
  (hh * 60 + mm) * 60 * 1000;
// Wed 01/06/2027 15:00 New York.
const NOW = ny("2027-01-06", 15);

const ended = (extra = {}) => ({id: "c1", customerUid: "u1",
  customerName: "Mariama Diallo", customerPhoneE164: "+13475550100",
  businessId: "keren", businessName: "Keren", createdAtMs: NOW - 2 * HOUR,
  ringingAtMs: NOW - 2 * HOUR + 2000, status: "answered", seconds: 95,
  dialCallStatus: "completed", endedAtMs: NOW - 2 * HOUR + 2000 + 12000 +
    95000, ...extra});

describe("outcomeOf", () => {
  it("every outcome", () => {
    assert.equal(log.outcomeOf(ended()), "answered");
    assert.equal(log.outcomeOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "busy"})), "busy");
    assert.equal(log.outcomeOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "no-answer"})), "missed");
    assert.equal(log.outcomeOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "failed"})), "failed");
    assert.equal(log.outcomeOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "canceled"})), "missed");
    assert.equal(log.outcomeOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "completed"})), "missed");
    assert.equal(log.outcomeOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "no-answer", fallback: {to: "1234",
        outcome: "answered", seconds: 40, startedAtMs: 1, endedAtMs: 2}})),
    "fallback_answered");
    assert.equal(log.outcomeOf({status: "ringing", createdAtMs: NOW}),
        "ringing");
    assert.equal(log.outcomeOf({status: "starting", createdAtMs: NOW}),
        "ringing");
  });
  it("an old record with only status and seconds", () => {
    assert.equal(log.outcomeOf({status: "answered", seconds: 30}),
        "answered");
    assert.equal(log.outcomeOf({status: "missed", seconds: 0}), "missed");
  });
});

describe("timesOf", () => {
  it("ring and talk from the stored times", () => {
    const t = log.timesOf(ended());
    assert.equal(t.talkSeconds, 95);
    assert.equal(t.ringSeconds, 12);
    assert.equal(t.answeredAtMs, ended().endedAtMs - 95000);
  });
  it("a missing time -> null", () => {
    const t = log.timesOf(ended({ringingAtMs: undefined}));
    assert.equal(t.ringSeconds, null);
    assert.equal(t.talkSeconds, 95);
    const ringing = log.timesOf({status: "ringing"});
    assert.equal(ringing.talkSeconds, null);
    assert.equal(ringing.ringSeconds, null);
  });
  it("a Timestamp ringingAt works (old records)", () => {
    const at = NOW - 2 * HOUR + 2000;
    const t = log.timesOf(ended({ringingAtMs: undefined,
      ringingAt: {toMillis: () => at}}));
    assert.equal(t.ringSeconds, 12);
  });
  it("the fallback leg's talk counts, the company leg rang", () => {
    const start = NOW - HOUR;
    const t = log.timesOf({status: "missed", seconds: 0,
      dialCallStatus: "no-answer", ringingAtMs: start, endedAtMs:
        start + 18000, fallback: {outcome: "answered", seconds: 40,
        startedAtMs: start + 18000, endedAtMs: start + 70000}});
    assert.equal(t.talkSeconds, 40);
    assert.equal(t.ringSeconds, 18);
    assert.equal(t.answeredAtMs, start + 30000);
  });
  it("missed: no talk, the whole leg rang", () => {
    const t = log.timesOf(ended({status: "missed", seconds: 0,
      dialCallStatus: "no-answer"}));
    assert.equal(t.talkSeconds, 0);
    assert.equal(t.ringSeconds, 107);
    assert.equal(t.answeredAtMs, null);
  });
});

describe("rows and words", () => {
  it("shortName", () => {
    assert.equal(log.shortName("Mariama Diallo"), "Mariama D.");
    assert.equal(log.shortName("  Mariama   bah diallo "), "Mariama D.");
    assert.equal(log.shortName("Mariama"), "Mariama");
    assert.equal(log.shortName(""), "");
  });
  it("a customer's call", () => {
    const row = log.callLogRow(ended({voiceMessagePath: "x.m4a",
      requestCode: "R-ABCDE", requestId: "r1"}), {nowMs: NOW,
      askToken: "tok"});
    assert.equal(row.rowId, "c1");
    assert.equal(row.kind, "call");
    assert.equal(row.direction, "to_business");
    assert.deepEqual(row.from, {kind: "customer", name: "Mariama D."});
    assert.deepEqual(row.to, {kind: "business", name: "Keren",
      businessId: "keren"});
    assert.deepEqual(row.customer, {uid: "u1", name: "Mariama Diallo",
      phoneE164: "+13475550100"});
    assert.equal(row.outcome, "answered");
    assert.equal(row.talkSeconds, 95);
    assert.equal(row.voiceMessage, true);
    assert.equal(row.requestCode, "R-ABCDE");
    assert.equal(row.askToken, "tok");
    assert.equal(log.whoText(row, "en"), "Mariama D. → Keren");
  });
  it("an old record with only status/seconds/customerName", () => {
    const row = log.callLogRow({id: "old", customerName: "Awa Bah",
      businessId: "nensona", status: "missed", seconds: 0,
      createdAt: {toMillis: () => NOW - 3 * HOUR}}, {nowMs: NOW});
    assert.equal(row.outcome, "missed");
    assert.equal(row.direction, "to_business");
    assert.equal(row.atMs, NOW - 3 * HOUR);
    assert.equal(row.businessName, "nensona");
    assert.equal(row.ringSeconds, null);
    assert.equal(row.talkSeconds, 0);
    assert.equal(row.requestCode, "");
  });
  it("a company's call to a customer", () => {
    const row = log.callLogRow(ended({direction: "to_customer",
      callerUid: "s1", callerName: "Yao Kouassi"}), {nowMs: NOW});
    assert.deepEqual(row.from, {kind: "business", name: "Keren",
      businessId: "keren", staffName: "Yao"});
    assert.equal(log.whoText(row, "en"), "Keren (Yao) → Mariama D.");
    assert.equal(row.needsFollowUp, false);
  });
  it("a tap row", () => {
    const row = log.tapLogRow({id: "t9", businessId: "keren", uid: "u2",
      kind: "whatsapp", source: "offer", atMs: NOW - HOUR},
    {user: {name: "Fatou Camara", phoneE164: "+19175550000"},
      businessName: "Keren", nowMs: NOW});
    assert.equal(row.rowId, "tap_t9");
    assert.equal(row.kind, "tap");
    assert.equal(row.tapKind, "whatsapp");
    assert.equal(row.outcome, "");
    assert.equal(row.talkSeconds, null);
    assert.equal(log.whoText(row, "fr"), "Fatou C. → Keren");
    assert.deepEqual(log.parseRowId("tap_t9"), {kind: "tap", id: "t9"});
    assert.deepEqual(log.parseRowId("c1"), {kind: "call", id: "c1"});
    assert.equal(log.parseRowId("a/b"), null);
    assert.equal(log.parseRowId(""), null);
  });
  it("no name -> Customer / Client", () => {
    const row = log.callLogRow(ended({customerName: ""}), {nowMs: NOW});
    assert.equal(log.whoText(row, "en"), "Customer → Keren");
    assert.equal(log.whoText(row, "fr"), "Client → Keren");
  });
});

describe("needs follow-up", () => {
  const at = (hoursAgo, extra = {}) => ended({createdAtMs: NOW -
    hoursAgo * HOUR, ...extra});
  it("23 h old no request -> false; 25 h -> true", () => {
    assert.equal(log.callLogRow(at(23), {nowMs: NOW}).needsFollowUp, false);
    assert.equal(log.callLogRow(at(25), {nowMs: NOW}).needsFollowUp, true);
    assert.equal(log.callLogRow(at(25, {status: "missed", seconds: 0,
      dialCallStatus: "no-answer"}), {nowMs: NOW}).needsFollowUp, true);
  });
  it("older than 14 days -> false", () => {
    assert.equal(log.callLogRow(at(14 * 24 + 1), {nowMs: NOW})
        .needsFollowUp, false);
  });
  it("a request at +3 h -> false", () => {
    const call = at(30);
    const base = log.callLogRow(call, {nowMs: NOW});
    const requests = [{businessId: "keren", submittedByUid: "u1",
      createdAtMs: call.createdAtMs + 3 * HOUR}];
    assert.equal(log.requestAfterOf(base, requests), true);
    assert.equal(log.callLogRow(call, {nowMs: NOW, requestAfter: true})
        .needsFollowUp, false);
    // Another company, too late, someone else: not counted.
    assert.equal(log.requestAfterOf(base, [{businessId: "nensona",
      submittedByUid: "u1", createdAtMs: call.createdAtMs + HOUR}]), false);
    assert.equal(log.requestAfterOf(base, [{businessId: "keren",
      submittedByUid: "u1", createdAtMs: call.createdAtMs + 25 * HOUR}]),
    false);
    assert.equal(log.requestAfterOf(base, [{businessId: "keren",
      sender: {uid: "u1"}, createdAtMs: call.createdAtMs + HOUR}]), true);
    assert.equal(log.requestAfterOf(base, [{businessId: "keren",
      submittedByUid: "u9", createdAtMs: call.createdAtMs + HOUR}]), false);
  });
  it("followed up -> false; to_customer -> false; a test is left out", () => {
    assert.equal(log.callLogRow(at(30), {nowMs: NOW, followUp: {byName: "A",
      note: "", atMs: NOW}}).needsFollowUp, false);
    assert.equal(log.callLogRow(at(30, {direction: "to_customer"}),
        {nowMs: NOW}).needsFollowUp, false);
    const test = log.callLogRow(at(30, {test: true}), {nowMs: NOW});
    assert.equal(test.needsFollowUp, false);
    assert.deepEqual(log.filterRows([test]), []);
    assert.equal(log.filterRows([test], {showTests: true}).length, 1);
  });
  it("a tap needs one too", () => {
    const tap = log.tapLogRow({id: "t", businessId: "keren", uid: "u2",
      kind: "tel", atMs: NOW - 30 * HOUR}, {nowMs: NOW});
    assert.equal(tap.needsFollowUp, true);
  });
});

describe("filters and totals", () => {
  const rows = [
    log.callLogRow(ended({id: "a", createdAtMs: NOW - HOUR}), {nowMs: NOW}),
    log.callLogRow(ended({id: "b", createdAtMs: NOW - 30 * HOUR,
      status: "missed", seconds: 0, dialCallStatus: "busy"}), {nowMs: NOW}),
    log.callLogRow(ended({id: "c", businessId: "nensona",
      direction: "to_customer", createdAtMs: NOW - 2 * HOUR}), {nowMs: NOW}),
    log.tapLogRow({id: "t", businessId: "keren", uid: "u3", kind: "number",
      atMs: NOW - 40 * HOUR}, {nowMs: NOW}),
  ];
  it("filterRows", () => {
    assert.deepEqual(log.filterRows(rows).map((r) => r.rowId),
        ["a", "c", "b", "tap_t"]);
    assert.deepEqual(log.filterRows(rows, {businessId: "nensona"})
        .map((r) => r.rowId), ["c"]);
    assert.deepEqual(log.filterRows(rows, {direction: "to_customer"})
        .map((r) => r.rowId), ["c"]);
    assert.deepEqual(log.filterRows(rows, {outcome: "answered"})
        .map((r) => r.rowId), ["a", "c"]);
    assert.deepEqual(log.filterRows(rows, {outcome: "missed"})
        .map((r) => r.rowId), ["b"]);
    assert.deepEqual(log.filterRows(rows, {needsFollowUp: true})
        .map((r) => r.rowId), ["b", "tap_t"]);
  });
  it("totals across NY midnight and Monday", () => {
    // Wed 01/06 15:00: today = Wed; the week from Mon 01/04.
    const mk = (id, atMs, extra = {}) => log.callLogRow(ended({id,
      createdAtMs: atMs, ...extra}), {nowMs: NOW});
    const list = [
      mk("today", ny("2027-01-06", 0, 1)),
      mk("late-yesterday", ny("2027-01-05", 23, 59), {status: "missed",
        seconds: 0, dialCallStatus: "no-answer"}),
      mk("monday", ny("2027-01-04", 0, 0)),
      mk("sunday", ny("2027-01-03", 23, 59)),
      mk("test", ny("2027-01-06", 9), {test: true}),
      log.tapLogRow({id: "t", businessId: "k", uid: "u", kind: "tel",
        atMs: ny("2027-01-06", 10)}, {nowMs: NOW}),
    ];
    assert.deepEqual(log.totalsOf(list, NOW), {today: 1, week: 3,
      answeredPercent: 67, talkMinutes: 3});
    assert.deepEqual(log.totalsOf([], NOW), {today: 0, week: 0,
      answeredPercent: null, talkMinutes: 0});
  });
  it("rangeOf: default last 7 NY days, at most 31 days, follow-up 14 days",
      () => {
        const def = log.rangeOf({}, NOW);
        assert.equal(def.fromMs, ny("2026-12-31"));
        assert.equal(def.toMs, NOW);
        assert.equal(log.rangeOf({fromMs: NOW - 40 * 24 * HOUR, toMs: NOW},
            NOW).error, "range_invalid");
        assert.equal(log.rangeOf({fromMs: NOW, toMs: NOW - 1}, NOW).error,
            "range_invalid");
        assert.equal(log.rangeOf({fromMs: NOW - 31 * 24 * HOUR, toMs: NOW},
            NOW).error, "");
        assert.equal(log.rangeOf({needsFollowUp: true, fromMs: 5}, NOW)
            .fromMs, NOW - 14 * 24 * HOUR);
      });
  it("cleanFollowUpNote", () => {
    assert.deepEqual(log.cleanFollowUpNote(undefined), {note: "", error: ""});
    assert.deepEqual(log.cleanFollowUpNote("  Called back, sending Monday "),
        {note: "Called back, sending Monday", error: ""});
    assert.equal(log.cleanFollowUpNote("x".repeat(300)).error, "");
    assert.equal(log.cleanFollowUpNote("x".repeat(301)).error,
        "note_too_long");
    assert.equal(log.cleanFollowUpNote(42).error, "note_too_long");
  });
});

describe("endFields (what the status webhook stores)", () => {
  it("answered, missed, fallback", () => {
    assert.deepEqual(log.endFields(ended()), {outcome: "answered",
      talkSeconds: 95, ringSeconds: 12,
      answeredAtMs: ended().endedAtMs - 95000});
    const missed = ended({status: "missed", seconds: 0,
      dialCallStatus: "no-answer", fallback: {outcome: "ringing"}});
    assert.equal(log.endFields(missed).outcome, "missed");
    const fb = {...missed, fallback: {outcome: "answered", seconds: 40,
      endedAtMs: NOW}};
    assert.deepEqual(log.endFields(fb), {outcome: "fallback_answered",
      talkSeconds: 40, ringSeconds: 107, answeredAtMs: NOW - 40000});
  });
});

// A customer's call to Laawol about a request Laawol handles
// (docs/LAAWOL_HANDLES.md §16).
describe("a customer's call to Laawol", () => {
  const toLaawol = (extra = {}) => ended({direction: "to_laawol",
    businessId: "", businessName: "Laawol", requestCode: "L-ABC234",
    callee: {kind: "laawol", id: "laawol", name: "Laawol",
      phoneE164: "+13475550100"}, ...extra});

  it("reads Customer -> Laawol, listed as Customer called, no company", () => {
    const row = log.callLogRow(toLaawol(), {nowMs: NOW});
    assert.equal(log.whoText(row), "Mariama D. → Laawol");
    assert.equal(log.whoText(row, "fr"), "Mariama D. → Laawol");
    assert.equal(row.direction, "to_business");
    assert.deepEqual(row.to, {kind: "laawol", name: "Laawol", businessId: ""});
    assert.equal(row.businessId, "");
    assert.equal(row.requestCode, "L-ABC234");
    assert.equal(row.talkSeconds, 95);
    assert.deepEqual(log.filterRows([row], {direction: "to_business"})
        .map((r) => r.rowId), ["c1"]);
    assert.deepEqual(log.filterRows([row], {direction: "to_customer"}), []);
    assert.deepEqual(log.filterRows([row], {businessId: "keren"}), []);
    assert.equal(log.totalsOf([row], NOW).today, 1);
  });

  it("missed: needs a follow-up at once (up to 14 days); answered never",
      () => {
        const missed = (extra = {}) => log.callLogRow(toLaawol({
          status: "missed", seconds: 0, dialCallStatus: "no-answer",
          ...extra}), {nowMs: NOW});
        assert.equal(missed().needsFollowUp, true);
        assert.equal(missed({dialCallStatus: "busy"}).needsFollowUp, true);
        assert.equal(log.callLogRow(toLaawol(), {nowMs: NOW}).needsFollowUp,
            false);
        assert.equal(log.callLogRow(toLaawol({createdAtMs: NOW - 15 * 24 *
          HOUR}), {nowMs: NOW}).needsFollowUp, false);
        assert.equal(missed({createdAtMs: NOW - 15 * 24 * HOUR,
          ringingAtMs: 0, endedAtMs: 0}).needsFollowUp, false);
        assert.equal(log.callLogRow(toLaawol({status: "missed", seconds: 0,
          dialCallStatus: "no-answer"}), {nowMs: NOW, followUp: {byName: "A",
          atMs: NOW}}).needsFollowUp, false);
        assert.equal(missed({test: true}).needsFollowUp, false);
        // Their request already exists: it still needs the call back.
        const row = missed();
        assert.equal(log.needsFollowUp({...row, requestAfter: true}, NOW),
            true);
      });
});
