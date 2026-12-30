import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { newBoxLine } from "./package-box.ts";
import { emptySendDraft, type BasketLine } from "./package-compare.ts";
import { emptyInside, type InsideId } from "./package-inside.ts";
import { translateValue } from "./french-dom.ts";
import { checkInputFor, offeredKinds, type CheckInput } from "./request-check.ts";
import * as ready from "./request-ready.ts";

// "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10, owner 2026-12-30): every request is checked before
// Send, photos too, and a line under the wrong picture is moved by itself (§10.8).

const photo = (key: string) => ({ key, path: "", previewUrl: `blob:${key}`, status: "ready" as const });
const air = (key: string, picks: InsideId[], extra: Partial<ReturnType<typeof emptyInside>> = {}): BasketLine => ({
  key, type: "other", kind: "box", description: "", photos: [photo(`${key}-p`)], inside: { ...emptyInside(), picks, ...extra },
});
const seaOther = (key: string, description: string): Extract<BasketLine, { type: "other" }> => ({ key, type: "other", kind: "other", description, photos: [photo(`${key}-p`)] });

const DESTINATIONS = ready.destinationDials([{ id: "gn", name: "Guinea" }, { id: "sl", name: "Sierra Leone" }, { id: "sn", name: "Senegal" }]);
const CONTEXT: ready.ReadyContext = { destinations: DESTINATIONS, countryId: "gn" };

function inputOf(lines: BasketLine[], mode: "sea" | "air", lang: "en" | "fr" = "en"): CheckInput {
  return checkInputFor(lines, { lang, mode, countryId: "gn", draftId: "d", kinds: offeredKinds(mode, { barrel: true, cars: true }) });
}
function readyInput(lines: BasketLine[], mode: "sea" | "air", extra: Partial<ready.ReadyInput> = {}): ready.ReadyInput {
  return { ...inputOf(lines, mode), round: 1, photos: [], ...extra };
}

describe("on only with the server's aiReady", () => {
  it("anything but aiReady: true keeps today's check", () => {
    assert.equal(ready.readyApplies({ aiReady: true }), true);
    for (const answer of [{}, { aiReady: false }, { aiReady: "true" }, { aiCheck: true }, null, undefined]) assert.equal(ready.readyApplies(answer), false);
  });
  it("the form keeps today's check and panel when it is off", () => {
    const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
    assert.ok(form.includes('aiReady ? readyStops("single") : checkStops("single")'));
    assert.ok(form.includes('aiReady ? readyStops("ask") : checkStops("ask")'));
    // Today's check does not start next to the new one, and nothing new is sent while it is off.
    assert.ok(form.includes("!aiCheck || aiReady || checkAsked.current"));
    assert.ok(form.includes("return aiReady ? { ...photoCheckedField"));
    assert.ok(form.includes("if (step !== \"people\" || !aiReady) return;"));
    assert.equal(form.match(/<RequestCheckPanel /g)?.length, 2);
    assert.equal(form.match(/\{aiReady && <ReadyFixLines /g)?.length, 2);
    assert.ok(form.includes("setAiReady(readyApplies(result))"));
  });
});

describe("photos: shrunk in the browser", () => {
  it("longest side 768 px, the shape kept, never made bigger", () => {
    assert.deepEqual(ready.shrunkSize(4032, 3024), { width: 768, height: 576 });
    assert.deepEqual(ready.shrunkSize(1000, 3000), { width: 256, height: 768 });
    assert.deepEqual(ready.shrunkSize(600, 400), { width: 600, height: 400 });
    assert.deepEqual(ready.shrunkSize(768, 768), { width: 768, height: 768 });
    assert.deepEqual(ready.shrunkSize(10000, 3), { width: 768, height: 1 });
    for (const [w, h] of [[0, 10], [10, 0], [Number.NaN, 5], [-1, 4]]) assert.equal(ready.shrunkSize(w, h), null);
  });
  it("one over 250 KB once shrunk is not sent", () => {
    assert.equal(ready.base64Bytes("TWFu"), 3);
    assert.equal(ready.base64Bytes("TWE="), 2);
    assert.equal(ready.base64Bytes("TQ=="), 1);
    const under = "A".repeat(83_333 * 4);
    assert.equal(ready.base64Bytes(under), 249_999);
    assert.equal(ready.photoFits(under), true);
    assert.equal(ready.base64Bytes(`${under}AA==`), 250_000);
    assert.equal(ready.photoFits(`${under}AA==`), true);
    assert.equal(ready.photoFits(`${under}AAA=`), false);
    assert.equal(ready.photoFits(""), false);
  });
  it("at most 4, one from each line first, each with its line", () => {
    const many: BasketLine = { ...seaOther("a", "tv"), photos: [photo("a1"), photo("a2"), photo("a3")] };
    const two: BasketLine = { ...seaOther("b", "sofa"), photos: [photo("b1"), photo("b2")] };
    const car: BasketLine = { key: "c", type: "car", make: "Toyota", model: "Corolla", year: "2015", runs: true, vin: "", transport: "", photos: [photo("c1")] };
    assert.deepEqual(ready.photoPicks([many, { key: "x", type: "barrel", quantity: 1 }, two, car]).map((p) => `${p.itemId}:${p.key}`), ["a:a1", "b:b1", "c:c1", "a:a2"]);
    assert.deepEqual(ready.photoPicks([{ ...two, photos: [{ ...photo("b1"), status: "error" as const }] }]), []);
  });
  it("the shrinking uses these sizes, JPEG about 0.7", () => {
    const shrink = readFileSync(new URL("./request-photo-shrink.ts", import.meta.url), "utf8");
    assert.ok(shrink.includes("shrunkSize(") && shrink.includes('toDataURL("image/jpeg", PHOTO_QUALITY)') && shrink.includes("photoFits(data)"));
    assert.equal(ready.PHOTO_QUALITY, 0.7);
    assert.equal(ready.MAX_CHECK_PHOTOS, 4);
  });
});

describe("the receiver's number: calling code and digit count, never the number", () => {
  it("reads the calling code the field put together", () => {
    assert.deepEqual(ready.receiverFacts("+232 76 123 456", "GN"), { dial: "232", digits: 8 });
    assert.deepEqual(ready.receiverFacts("+224621234567", "GN"), { dial: "224", digits: 9 });
    assert.deepEqual(ready.receiverFacts("+19175551234", "GN"), { dial: "1", digits: 10 });
    for (const bad of ["", "621234567", "+22", "+2246"]) assert.equal(ready.receiverFacts(bad, "GN"), undefined);
    assert.doesNotMatch(JSON.stringify(ready.receiverFacts("+23276123456", "GN")), /76123456/);
  });
  it("knows each destination's calling code", () => {
    assert.deepEqual(DESTINATIONS.map((d) => `${d.id}:${d.dial}`), ["gn:224", "sl:232", "sn:221"]);
    // Ids as codes or slugs, names in French: each still finds its code.
    assert.deepEqual(ready.destinationDials([{ id: "gn", name: "Guinée" }, { id: "sierra-leone", name: "Sierra Leone" }, { id: "cote-d-ivoire", name: "Côte d’Ivoire" }]).map((d) => `${d.id}:${d.code}`).slice(0, 2), ["gn:GN", "sierra-leone:SL"]);
  });
});

describe("the three rule questions (§10.4), always blocking", () => {
  it("1. a Sierra Leone number on a Guinea request", () => {
    const [q] = ready.readyRuleQuestions({ ...inputOf([seaOther("s", "sofa")], "sea"), receiver: { dial: "232", digits: 8 } }, CONTEXT);
    assert.equal(q.text, "The receiver's number is from Sierra Leone. Is it going to Sierra Leone?");
    assert.equal(q.blocking, true);
    assert.equal(q.itemId, null);
    assert.deepEqual(q.choices, [
      { label: "Yes, Sierra Leone", action: { type: "set_country", country: "sl" } },
      { label: "No, Guinea", action: { type: "focus_field", field: "receiverPhone" } },
    ]);
    const fr = ready.readyRuleQuestions({ ...inputOf([seaOther("s", "sofa")], "sea", "fr"), receiver: { dial: "232", digits: 8 } }, CONTEXT)[0];
    assert.deepEqual(fr.choices.map((c) => c.label), ["Oui, Sierra Leone", "Non, Guinea"]);
    assert.equal(fr.text, "Le numéro du destinataire est de Sierra Leone. Le colis va en Sierra Leone ?");
    const sn = ready.readyRuleQuestions({ ...inputOf([seaOther("s", "sofa")], "sea", "fr"), receiver: { dial: "221", digits: 9 } }, { ...CONTEXT, destinations: ready.destinationDials([{ id: "gn", name: "Guinée" }, { id: "sn", name: "Sénégal" }]) })[0];
    assert.equal(sn.text, "Le numéro du destinataire est du Sénégal. Le colis va au Sénégal ?");
    assert.deepEqual(ready.frenchPlace("CI", "Côte d'Ivoire"), { from: "de Côte d'Ivoire", to: "en Côte d'Ivoire" });
    assert.deepEqual(ready.frenchPlace("KM", "Comores"), { from: "des Comores", to: "aux Comores" });
  });
  it("not asked for a number of the country, a country nobody ships to, or after the customer said No", () => {
    const base = inputOf([seaOther("s", "sofa")], "sea");
    assert.deepEqual(ready.readyRuleQuestions({ ...base, receiver: { dial: "224", digits: 9 } }, CONTEXT), []);
    assert.deepEqual(ready.readyRuleQuestions({ ...base, receiver: { dial: "1", digits: 10 } }, CONTEXT), []);
    assert.deepEqual(ready.readyRuleQuestions({ ...base, receiver: { dial: "232", digits: 5 } }, CONTEXT), []);
    assert.deepEqual(ready.readyRuleQuestions(base, CONTEXT), []);
    const [q] = ready.readyRuleQuestions({ ...base, receiver: { dial: "232", digits: 8 } }, CONTEXT);
    assert.deepEqual(ready.readyRuleQuestions({ ...base, receiver: { dial: "232", digits: 8 } }, CONTEXT, { receiverAnswered: q.receiverKey }), []);
  });
  it("2. a phone bought for less than $20", () => {
    const line = air("p", ["phone"], { paid: { phone: "1" }, model: { phone: "iPhone 13" } });
    const [q] = ready.readyRuleQuestions(inputOf([line], "air"), CONTEXT);
    assert.equal(q.text, "Did you really pay $1 for this phone?");
    assert.deepEqual(q.choices, [{ label: "Change the price", action: { type: "focus_field", field: "paid" } }]);
    assert.equal(q.insideId, "phone");
    assert.equal(ready.readyRuleQuestions(inputOf([line], "air", "fr"), CONTEXT)[0].text, "Avez-vous vraiment payé $1 pour ce téléphone ?");
    assert.deepEqual(ready.readyRuleQuestions(inputOf([air("p", ["phone"], { paid: { phone: "20" } })], "air"), CONTEXT), []);
    const none = ready.readyRuleQuestions(inputOf([air("p", ["laptop"])], "air"), CONTEXT)[0];
    assert.deepEqual([none.text, none.choices[0].label], ["What price did you pay for this laptop?", "Write the price"]);
    assert.equal(ready.paidText(1250), "$12.50");
  });
  it("3. nothing a company can price", () => {
    const texts = (lines: BasketLine[], mode: "sea" | "air") => ready.readyRuleQuestions(inputOf(lines, mode), CONTEXT).map((q) => [q.text, q.choices[0].action]);
    assert.deepEqual(texts([air("a", [])], "air"), [["What is in this package?", { type: "focus_field", field: "contents" }]]);
    assert.deepEqual(texts([air("a", ["clothes"])], "air"), []);
    assert.deepEqual(texts([seaOther("s", "a1")], "sea"), [["What is it? Please write it.", { type: "focus_field", field: "contents" }]]);
    assert.deepEqual(texts([seaOther("s", "sofa")], "sea"), []);
    const box = { ...newBoxLine("b"), boxSize: "" } as unknown as BasketLine;
    assert.deepEqual(texts([box], "sea"), [["What size is this box?", { type: "focus_field", field: "size" }]]);
    assert.deepEqual(texts([newBoxLine("b2")], "sea"), []);
  });
  it("at most 3, the receiver first", () => {
    const lines = [seaOther("a", ""), seaOther("b", ""), seaOther("c", ""), seaOther("d", "")];
    const qs = ready.readyRuleQuestions({ ...inputOf(lines, "sea"), receiver: { dial: "232", digits: 8 } }, CONTEXT);
    assert.deepEqual(qs.map((q) => q.id), ["rule-receiver", "rule-contents-a", "rule-contents-b"]);
    assert.ok(qs.every((q) => q.blocking));
  });
});

describe("the server's answer is checked again", () => {
  const lines = [seaOther("s1", "1 box"), seaOther("s2", "sofa")];
  const q = (extra: Record<string, unknown>) => ({ itemId: "s1", text: "This photo does not show the items.", choices: [
    { label: "Change the photo", action: { type: "focus_field", field: "photo" } },
    { label: "This photo is right", action: { type: "keep" } },
  ], ...extra });
  it("blocking in round 1; from round 2 only a photo question still blocks", () => {
    const input = readyInput(lines, "sea", { photos: [{ itemId: "s1", data: "x" }] });
    const one = ready.readReadyAnswer({ questions: [q({ blocking: true, photoIndex: 0 })], checked: true }, input, CONTEXT);
    assert.deepEqual(one?.questions.map((x) => [x.blocking, x.photoIndex]), [[true, 0]]);
    assert.equal(one?.checked, true);
    // Regression 12/30 (live): a photo added again after a language switch came in round 2 and stopped blocking.
    const two = ready.readReadyAnswer({ questions: [q({ blocking: true, photoIndex: 0 })] }, { ...input, round: 2 }, CONTEXT);
    assert.deepEqual(two?.questions.map((x) => x.blocking), [true]);
    assert.equal(two?.checked, false);
    const notPhoto = { itemId: "s1", text: "What is inside?", blocking: true, choices: [{ label: "Add what is inside", action: { type: "focus_field", field: "contents" } }] };
    assert.deepEqual(ready.readReadyAnswer({ questions: [notPhoto] }, { ...input, round: 2 }, CONTEXT)?.questions.map((x) => x.blocking), [false]);
  });
  it("a blocking question keeps 'This photo is right' only about a photo", () => {
    const input = readyInput(lines, "sea");
    const notPhoto = { itemId: "s1", text: "What is inside?", blocking: true, choices: [{ label: "Add what is inside", action: { type: "focus_field", field: "contents" } }, { label: "No", action: { type: "keep" } }] };
    assert.deepEqual(ready.readReadyAnswer({ questions: [notPhoto] }, input, CONTEXT)?.questions, []);
    const fine = { ...notPhoto, choices: [notPhoto.choices[0]] };
    assert.equal(ready.readReadyAnswer({ questions: [fine] }, input, CONTEXT)?.questions.length, 1);
  });
  it("drops what does not fit: a photo index out of range, a country not offered, prices, a strange answer", () => {
    const input = readyInput(lines, "sea", { photos: [{ itemId: "s1", data: "x" }] });
    assert.equal(ready.readReadyAnswer({ questions: [q({ photoIndex: 3 })] }, input, CONTEXT)?.questions[0].photoIndex, undefined);
    const country = (to: string) => ({ itemId: null, text: "Is it going to Sierra Leone?", blocking: true, choices: [{ label: "Yes", action: { type: "set_country", country: to } }] });
    assert.deepEqual(ready.readReadyAnswer({ questions: [country("SL")] }, input, CONTEXT)?.questions[0].choices[0].action, { type: "set_country", country: "sl" });
    assert.deepEqual(ready.readReadyAnswer({ questions: [country("ml")] }, input, CONTEXT)?.questions, []);
    assert.deepEqual(ready.readReadyAnswer({ questions: [country("gn")] }, input, CONTEXT)?.questions, []);
    assert.deepEqual(ready.readReadyAnswer({ questions: [q({ text: "It costs $50 to send." })] }, input, CONTEXT)?.questions, []);
    assert.deepEqual(ready.readReadyAnswer({ questions: [q({ itemId: "zz" })] }, input, CONTEXT)?.questions, []);
    assert.equal(ready.readReadyAnswer({ nope: 1 }, input, CONTEXT), null);
    assert.equal(ready.readReadyAnswer(null, input, CONTEXT), null);
  });
  it("this device's rules come first, the server does not ask twice about the same line, 3 at most", () => {
    const input = readyInput([...lines, seaOther("s3", "bed"), seaOther("s4", "")], "sea");
    const server = ready.readReadyAnswer({ questions: ["s4", "s1", "s2", "s3"].map((itemId) => q({ itemId })) }, input, CONTEXT)!.questions;
    const rules = ready.readyRuleQuestions(input, CONTEXT);
    assert.deepEqual(ready.mergeReadyQuestions(rules, server).map((x) => x.itemId), ["s4", "s1", "s2"]);
    assert.equal(ready.mergeReadyQuestions(rules, server)[0].rule, "nothing");
  });
});

describe("blocking: no Send anyway, Send off", () => {
  const base = { id: "q", itemId: "s", text: "?", choices: [{ label: "Add it", action: { type: "focus_field" as const, field: "contents" as const } }] };
  it("any blocking question blocks", () => {
    assert.equal(ready.readyBlocked([{ ...base, blocking: false }, { ...base, blocking: true }]), true);
    assert.equal(ready.readyBlocked([{ ...base, blocking: false }]), false);
    assert.equal(ready.readyBlocked([]), false);
  });
  it("the panel hides Send anyway and turns Send off then, with its own words in both languages", () => {
    const panel = readFileSync(new URL("../components/request-check-panel.tsx", import.meta.url), "utf8");
    const readyPart = panel.slice(panel.indexOf("export const ReadyCheckPanel"));
    assert.match(readyPart, /const blocked = readyBlocked\(questions\);[\s\S]*\{blocked \? \(\s*<button aria-disabled="true" className="primary-button pkr-check-send" disabled type="button">\{sendLabel\}<\/button>\s*\) : \(\s*<button className="secondary-button pkr-check-send"[\s\S]*"Send anyway"/);
    assert.ok(panel.includes('{question.blocking && <strong className="pkr-check-fix-title">Fix this to send</strong>}'));
    assert.equal(translateValue("Fix this to send", "fr"), "Corrigez ceci pour envoyer");
    assert.equal(translateValue("Checking your request...", "fr"), "Nous vérifions votre demande...");
    assert.equal(translateValue("Undo", "fr"), "Annuler");
    const fr = readFileSync(new URL("./french-dom.ts", import.meta.url), "utf8");
    assert.ok(fr.includes('"The photo this question is about": "La photo dont parle la question"'));
  });
});

describe("rounds: nobody is trapped", () => {
  it("round 1, one more after each change, then send without checking", () => {
    let state: ready.ReadyRounds = ready.NO_ROUNDS;
    const step = (sig: string, due = false) => {
      const next = ready.nextRound({ ...state, due: state.due || due }, sig);
      if (next.action === "run") state = { round: next.round, due: false, sig };
      return next.action === "run" ? `run ${next.round}` : next.action;
    };
    assert.equal(step("a"), "run 1");
    assert.equal(step("a"), "reuse");
    assert.equal(step("a", true), "run 2");
    assert.equal(step("b"), "run 3");
    assert.equal(step("b"), "reuse");
    assert.equal(step("c"), "skip");
    assert.equal(step("b", true), "skip");
    assert.equal(ready.MAX_ROUNDS, 3);
  });
  it("the photos that go are part of the same request", () => {
    assert.notEqual(ready.readySignature("x", ["p1"]), ready.readySignature("x", ["p2"]));
    assert.equal(ready.readySignature("x", ["p1"]), ready.readySignature("x", ["p1"]));
  });
});

describe("what a tapped answer does", () => {
  const lines = [seaOther("s1", "1 box"), { ...newBoxLine("b1"), photos: [] } as BasketLine, air("a1", ["phone"], { paid: { phone: "1" } })];
  it("opens the right place", () => {
    assert.deepEqual(ready.applyReadyAction(lines, { itemId: "s1" }, { type: "focus_field", field: "photo" }, "sea"), { lines, step: "items", focus: null, photoLine: "s1" });
    assert.deepEqual(ready.applyReadyAction(lines, { itemId: "s1" }, { type: "focus_field", field: "contents" }, "sea").focus, { lineKey: "s1", field: "description" });
    assert.deepEqual(ready.applyReadyAction(lines, { itemId: "b1" }, { type: "focus_field", field: "size" }, "sea").focus, { lineKey: "b1", field: "box" });
    assert.deepEqual(ready.applyReadyAction(lines, { itemId: "a1", insideId: "phone" }, { type: "focus_field", field: "paid" }, "air").focus, { lineKey: "a1", field: "paid", insideId: "phone" });
    assert.equal(ready.applyReadyAction(lines, { itemId: null }, { type: "focus_field", field: "receiverPhone" }, "sea").receiver, true);
    assert.equal(ready.applyReadyAction(lines, { itemId: null }, { type: "focus_field", field: "mode" }, "sea").step, "where");
    assert.equal(ready.applyReadyAction(lines, { itemId: null }, { type: "set_country", country: "sl" }, "sea").country, "sl");
    assert.deepEqual(ready.applyReadyAction(lines, { itemId: "s1" }, { type: "keep" }, "sea"), { lines, step: null, focus: null });
  });
  it("another country keeps the basket and the people", () => {
    const draft = { ...emptySendDraft({ name: "A", phone: "+1" }), countryId: "gn", lines, receiverPhone: "+232", businessId: "x", plannedDate: "2026-12-31" };
    const moved = ready.moveRequestCountry(draft, "sl");
    assert.equal(moved.countryId, "sl");
    assert.equal(moved.lines, lines);
    assert.equal(moved.receiverPhone, "+232");
    assert.equal(moved.businessId, "");
    assert.equal(moved.plannedDate, "");
    assert.deepEqual(ready.moveRequestCountry(draft, "sl", { keepBusiness: true }), { ...draft, countryId: "sl" });
  });
  it("'This photo is right' goes on the request", () => {
    assert.deepEqual(ready.photoCheckedField(1), { photoChecked: "customer_kept" });
    assert.deepEqual(ready.photoCheckedField(0), {});
  });
});

describe("wrong category: moved at once, with Undo (§10.8)", () => {
  const fix = (itemId: string, kind: string, text = "We moved \"aifone\" to Phones.") => ({ itemId, action: { type: "set_kind", kind }, text });

  it("only a kind the form offers, a line of this check, once per line, never one undone", () => {
    const lines = [air("a1", ["other"], { otherText: "aifone" }), air("a2", ["clothes"])];
    const input = { ...readyInput(lines, "air"), kinds: ["clothes", "phone"] };
    const out = ready.readReadyFixes({ fixes: [fix("a1", "phone"), fix("a1", "laptop"), fix("zz", "phone"), fix("a2", "tablet"), { itemId: "a2", action: { type: "focus_field", field: "mode" } }] }, input);
    assert.deepEqual(out, [{ itemId: "a1", kind: "phone", text: "We moved \"aifone\" to Phones." }]);
    assert.deepEqual(ready.readReadyFixes({ fixes: [fix("a1", "phone")] }, input, new Set([ready.fixId("a1", "phone")])), []);
    assert.equal(ready.readReadyFixes({ fixes: [fix("a1", "phone", "It costs $5")] }, input)[0].text, "We moved it to Phones.");
    assert.equal(ready.movedText("phone", "fr"), "Nous l’avons mis dans : Téléphones.");
    assert.deepEqual(ready.readReadyFixes({ questions: [] }, input), []);
  });

  it("a phone typed under Other: moved, its price paid opens, Undo puts it back", () => {
    const lines = [air("a1", ["clothes", "other"], { otherText: "samsung s23" }), seaOther("x", "unused")];
    const out = ready.applyReadyFix(lines, { itemId: "a1", kind: "phone", text: "t" }, "air")!;
    const moved = out.lines[0];
    assert.ok(moved.type === "other");
    assert.deepEqual(moved.inside?.picks, ["clothes", "phone"]);
    assert.equal(moved.inside?.model?.phone, "samsung s23");
    assert.deepEqual(moved.photos, lines[0].type === "other" ? lines[0].photos : null);
    assert.equal(out.step, "items");
    assert.deepEqual(out.focus, { lineKey: "a1", field: "paid", insideId: "phone" });
    assert.deepEqual(out.record, { id: "a1>phone", itemId: "a1", from: "other", to: "phone", text: "t", oldLine: lines[0], oldIndex: 0, newKey: "a1", barrels: 0 });
    assert.deepEqual(ready.undoReadyFix(out.lines, out.record), lines);
  });

  it("a phone under Clothes: the wrong picture is replaced", () => {
    const lines = [air("a1", ["clothes"])];
    const out = ready.applyReadyFix(lines, { itemId: "a1", kind: "phone", text: "t" }, "air")!;
    assert.ok(out.lines[0].type === "other");
    assert.deepEqual(out.lines[0].inside?.picks, ["phone"]);
    assert.equal(out.record.from, "clothes");
    assert.deepEqual(ready.undoReadyFix(out.lines, out.record), lines);
    assert.equal(ready.applyReadyFix(lines, { itemId: "a1", kind: "clothes", text: "t" }, "air"), null);
  });

  it("sea: something else to a car or a barrel, a box to a car or a barrel, a barrel to a box - each undone exactly", () => {
    const keep: BasketLine = { key: "k", type: "barrel", quantity: 2 };
    const shape = (lines: BasketLine[]) => lines.map((line) => (line.type === "barrel" ? `barrel:${line.quantity}` : line.key)).sort();
    const cases: [BasketLine[], string, string, BasketLine["type"] | null][] = [
      [[seaOther("s", "toyota corolla"), keep], "s", "car", "car"],
      [[seaOther("s", "baril"), keep], "s", "barrel", null],
      [[{ ...newBoxLine("b"), photos: [photo("bp")] } as BasketLine, keep], "b", "car", "car"],
      [[keep, { ...newBoxLine("b"), quantity: 2 } as BasketLine], "b", "barrel", null],
      [[keep, seaOther("s", "sofa")], "k", "box", "box"],
    ];
    for (const [lines, itemId, kind, made] of cases) {
      const out = ready.applyReadyFix(lines, { itemId, kind, text: "t" }, "sea");
      assert.ok(out, `${itemId}>${kind}`);
      if (made) assert.ok(out.lines.some((line) => line.type === made && line.key === out.record.newKey), `${itemId}>${kind} made`);
      assert.notDeepEqual(shape(out.lines), shape(lines), `${itemId}>${kind} changed`);
      assert.deepEqual(shape(ready.undoReadyFix(out.lines, out.record)), shape(lines), `${itemId}>${kind} undone`);
    }
    // A box of 2 becomes 2 barrels; a car keeps the photos it had as a box.
    const two = ready.applyReadyFix([{ ...newBoxLine("b"), quantity: 2 } as BasketLine], { itemId: "b", kind: "barrel", text: "t" }, "sea")!;
    assert.deepEqual(two.lines.map((line) => line.type === "barrel" && line.quantity), [2]);
    const car = ready.applyReadyFix([{ ...newBoxLine("b"), photos: [photo("bp")] } as BasketLine], { itemId: "b", kind: "car", text: "t" }, "sea")!.lines[0];
    assert.ok(car.type === "car" && car.photos[0].key === "bp");
  });

  it("the moves not undone go on the request (5 at most); a moved line is not also asked about", () => {
    const out = ready.applyReadyFix([air("a1", ["clothes"])], { itemId: "a1", kind: "shoes", text: "t" }, "air")!;
    assert.deepEqual(ready.autoFixedField([out.record]), { autoFixed: [{ itemId: "a1", from: "clothes", to: "shoes" }] });
    assert.equal(ready.autoFixedField(Array(7).fill(out.record)).autoFixed?.length, 5);
    assert.deepEqual(ready.autoFixedField([]), {});
    const q = (itemId: string | null, rule?: ready.ReadyQuestion["rule"]): ready.ReadyQuestion => ({ id: String(itemId), itemId, text: "?", choices: [], blocking: false, ...(rule ? { rule } : {}) });
    assert.deepEqual(ready.withoutFixedLines([q("a1"), q("a2"), q(null), q("a1", "paid")], new Set(["a1"])).map((x) => `${x.itemId}${x.rule ?? ""}`), ["a2", "null", "a1paid"]);
  });

  it("the form makes the moves at once, sends the destinations it offers, and Undo never offers it again", () => {
    const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
    assert.ok(form.includes("readReadyFixes(response.data, input, undone, "));
    assert.ok(form.includes("undoneFixes.current.add(record.id)"));
    assert.ok(form.includes("const countries = choices.served.map((country) => country.id)"));
    assert.ok(form.includes("...autoFixedField(fixRecords)"));
  });
});

describe("regressions from the browser test (12/30)", () => {
  it("after 'No, Guinea' the server's own receiver question is dropped too, and the number is not sent again", () => {
    const input = readyInput([seaOther("s", "sofa")], "sea", { round: 2, receiver: { dial: "232", digits: 8 } });
    const [rule] = ready.readyRuleQuestions(input, CONTEXT);
    assert.equal(rule.receiverKey, ready.receiverKeyFor({ dial: "232", digits: 8 }, "GN"));
    const server = ready.readReadyAnswer({ questions: [{ itemId: null, text: "The receiver's number is from Sierra Leone. Is it going to Sierra Leone?", blocking: true, choices: [
      { label: "Yes, Sierra Leone", action: { type: "set_country", country: "sl" } },
      { label: "No, Guinea", action: { type: "focus_field", field: "receiverPhone" } },
    ] }] }, input, CONTEXT)!.questions;
    assert.equal(server.length, 1);
    const rulesAfterNo = ready.readyRuleQuestions(input, CONTEXT, { receiverAnswered: rule.receiverKey });
    assert.deepEqual(rulesAfterNo, []);
    assert.deepEqual(ready.mergeReadyQuestions(rulesAfterNo, server, { receiverAnswered: true }), []);
    // Without the answer it would still show (and, from round 2, without blocking): the bug.
    assert.equal(ready.mergeReadyQuestions(rulesAfterNo, server).length, 1);
    const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
    assert.ok(form.includes("receiverKeyFor(typedReceiver, draft.countryId) !== receiverAnswered.current ? typedReceiver : undefined"));
    assert.ok(form.includes("{ receiverAnswered: receiverDone }"));
  });

  it("'samsung galaxy' answered No to 'Is this a phone?' is never moved to a device by the check", () => {
    const lines = [air("a1", ["other"], { otherText: "samsung galaxy" })];
    const input = readyInput(lines, "air");
    const raw = { fixes: [{ itemId: "a1", action: { type: "set_kind", kind: "phone" }, text: "We moved it to Phones." }] };
    assert.equal(ready.readReadyFixes(raw, input).length, 1);
    assert.deepEqual(ready.readReadyFixes(raw, input, new Set(), new Set(["a1"])), []);
    for (const kind of ["phone", "laptop", "tablet", "electronics"]) assert.equal(ready.fixDeclined({ itemId: "a1", kind }, new Set(["a1"])), true);
    assert.equal(ready.fixDeclined({ itemId: "a1", kind: "clothes" }, new Set(["a1"])), false);
    assert.equal(ready.fixDeclined({ itemId: "a2", kind: "phone" }, new Set(["a1"])), false);
    const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
    assert.ok(form.includes("readReadyFixes(response.data, input, undone, declinedDeviceLines())"));
    assert.ok(form.includes("!fixDeclined(fix, declined)"));
  });
});
