import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { DRAFT_LABELS_FOR_TESTS, draftDevice, draftFieldRows, draftPhones, draftRefusals, draftRoute, draftStepWords, draftWhen, parseDrafts, shownDrafts, tappedText } from "./admin-drafts.ts";
import { TEXT_TRANSLATIONS, translateValue } from "./french-dom.ts";

const at = Date.parse("2026-12-26T05:30:00Z");
const answer = {
  success: true,
  emptyCount: 2,
  drafts: [
    {
      draftId: "d1", form: "to_us", source: "app", platform: "android", lang: "fr", createdAt: at, updatedAt: at + 1000, step: "guinea",
      stepsSeen: [{ step: "who", at }, { step: "guinea", at }],
      fields: { senderName: "Al", senderPhoneRaw: "62340800", handoff: "bring_in", empty: "" },
      errors: [1, 2, 3, 4, 5].map((n) => ({ step: "guinea", codes: ["sender_phone_invalid"], at: at + n })),
      phones: ["+22462340800", "62340800"], names: ["Al"], accountPhone: "+22462340800", accountRole: "customer", status: "open", called: null, sentLater: true,
    },
    { draftId: "d2", form: "to_africa", createdAt: at, called: { at, by: "u", note: "no answer" }, status: "open" },
    { draftId: "d3", form: "to_africa", createdAt: at, status: "sent" },
  ],
};

describe("Didn't send list", () => {
  const drafts = parseDrafts(answer);

  it("reads the rows, with epoch millisecond times", () => {
    assert.equal(drafts.length, 3);
    assert.equal(drafts[0].createdAtMs, at);
    assert.equal(drafts[0].stepsSeen.length, 2);
    assert.equal("empty" in drafts[0].fields, false);
    assert.deepEqual(drafts[1].called, { atMs: at, note: "no answer" });
    assert.deepEqual(parseDrafts(null), []);
  });

  it("filters Open, Called and All, keeping the server's order", () => {
    assert.deepEqual(shownDrafts(drafts, "open").map((d) => d.draftId), ["d1"]);
    assert.deepEqual(shownDrafts(drafts, "called").map((d) => d.draftId), ["d2"]);
    assert.deepEqual(shownDrafts(drafts, "all").map((d) => d.draftId), ["d1", "d2", "d3"]);
  });

  it("gives each number Call and WhatsApp links and marks the account's", () => {
    const [full, typed] = draftPhones(drafts[0]);
    assert.deepEqual(full, { phone: "+22462340800", tel: "tel:+22462340800", whatsapp: "https://wa.me/22462340800", account: true, complete: true, role: "sender" });
    assert.deepEqual(typed, { phone: "62340800", tel: "tel:62340800", whatsapp: "https://wa.me/62340800", account: false, complete: false, role: "sender" });
  });

  it("names the receiver's number so staff call the right person", () => {
    const rows = draftPhones({ phones: ["+19175550100", "+224620000001"], accountPhone: "", fields: { senderPhone: "+19175550100", receiverPhone: "+224620000001" } });
    assert.deepEqual(rows.map((row) => row.role), ["sender", "receiver"]);
  });

  it("says when, where from, on what, in US order and 12 hours in both languages", () => {
    assert.equal(draftWhen(at, "en"), "Sat 12/26, 12:30 AM");
    assert.equal(draftWhen(at, "fr"), "sam. 12/26, 12:30 AM");
    assert.equal(draftDevice(drafts[0], "en"), "Android app");
    assert.equal(draftDevice(drafts[1], "fr"), "Site web");
    assert.equal(draftRoute(drafts[0], "en"), "Guinea → USA · By air");
    assert.equal(draftRoute({ form: "to_africa", fields: { toCountry: "Guinée", shipMode: "sea" } }, "fr"), "USA → Guinée · Par bateau");
  });

  it("counts the same refusal once, with the request's own error words", () => {
    const [refusal] = draftRefusals(drafts[0]);
    assert.equal(refusal.times, 5);
    assert.deepEqual(refusal.messages, ["Enter your WhatsApp number with its country code."]);
    assert.equal(tappedText(refusal, "en"), "Tapped Continue 5 times:");
    assert.equal(tappedText({ step: "review", times: 1 }, "fr"), "A touché Envoyer une fois :");
    assert.notEqual(translateValue(refusal.messages[0], "fr"), refusal.messages[0]);
  });

  it("lists every box, taps in words, unknown boxes under their key", () => {
    assert.deepEqual(draftFieldRows({ newBox: "x", handoff: "bring_in", senderName: "Al" }, "fr"), [
      { key: "senderName", label: "Sender's name", value: "Al" },
      { key: "handoff", label: "Drop off or pickup", value: "Dépose le colis" },
      { key: "newBox", label: "newBox", value: "x" },
    ]);
  });

  it("has French for every fixed word, and the forms' notice", () => {
    const view = readFileSync(new URL("../components/admin-unsent-view.tsx", import.meta.url), "utf8");
    const inView = [...view.matchAll(/>([A-Z][^<>{}()=;\n]*)<\//g)].map((m) => m[1].trim());
    assert.ok(inView.includes("Mark called") && inView.includes("Show staff and tests"));
    const strings = [...DRAFT_LABELS_FOR_TESTS, ...inView, "Didn't send", "Nobody left a request unsent in the last 30 days.", "We keep what you type so we can help you if you don't finish."];
    for (const value of strings) assert.ok(Object.hasOwn(TEXT_TRANSLATIONS, value), `no French for: ${value}`);
  });

  it("says the app's steps and extra boxes in words", () => {
    const steps = ["where", "items", "handoff", "pickup", "compare", "when", "people", "who", "guinea", "usa", "pays", "prices", "business", "review"];
    for (const step of steps) assert.notEqual(draftStepWords(step), step);
    const rows = draftFieldRows({ company: "b1", dropOffDay: "2027-01-02", dropOffTime: "10:00-12:00", pickupDay: "2027-01-03", pickupTime: "morning" }, "en");
    for (const row of rows) assert.notEqual(row.label, row.key);
  });

  it("is a tab of the Requests page, read and marked through requestMessages", () => {
    const page = readFileSync(new URL("../components/admin-requests-view.tsx", import.meta.url), "utf8");
    assert.ok(page.includes('action: "listDrafts"'));
    assert.ok(page.includes('action: "markDraftCalled"'));
    assert.ok(page.includes("{\"Didn't send\"}"));
    assert.ok(page.includes("<UnsentList"));
  });
});
