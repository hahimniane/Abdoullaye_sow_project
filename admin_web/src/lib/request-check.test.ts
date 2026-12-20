import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import type { BasketLine } from "./package-compare.ts";
import { emptyInside, type InsideId } from "./package-inside.ts";
import * as check from "./request-check.ts";

// The check before Send (docs/AI_REQUEST_CHECK.md). The word list and the
// validation are a copy of functions/request_ai_check.js: the server's own
// cases run here exactly as they run there.

const fixtureUrl = new URL("../../../my_flutter_app/functions/test/fixtures/request-ai-check-cases.json", import.meta.url);
type Case = { name: string; input: Record<string, unknown>; expected: unknown; raw?: unknown; options?: { exclude?: string[]; max?: number } };
const cases = JSON.parse(readFileSync(fixtureUrl, "utf8")) as { wordList: Case[]; validate: Case[] };

/** The server's cleanInput for the fixture shapes (the fixtures are already clean). */
function asInput(raw: Record<string, unknown>): check.CheckInput {
  const items = (raw.items as check.CheckItem[]).map((item) => ({ ...item, description: item.description ?? "", count: item.count ?? 1 }));
  return {
    lang: raw.lang === "fr" ? "fr" : "en",
    mode: raw.mode === "sea" || raw.mode === "air" ? raw.mode : null,
    country: typeof raw.country === "string" ? raw.country : null,
    direction: raw.direction === "to_africa" ? "to_africa" : null,
    draftId: "",
    kinds: Array.isArray(raw.kinds) ? check.SET_KINDS.filter((kind) => (raw.kinds as string[]).includes(kind)) : null,
    items,
  };
}

describe("the word list matches the server", () => {
  for (const c of cases.wordList) {
    it(c.name, () => {
      assert.deepEqual(check.wordListQuestions(asInput(c.input)), c.expected);
    });
  }
});

describe("validation matches the server", () => {
  for (const c of cases.validate) {
    it(c.name, () => {
      assert.deepEqual(check.validateQuestions(c.raw, asInput(c.input), c.options ?? {}), c.expected);
    });
  }
});

const photo = { key: "p1", path: "requests/x/p1.jpg", previewUrl: "blob:1", status: "ready" as const };
const airPhone: BasketLine = { key: "l1", type: "other", kind: "box", description: "", photos: [photo], inside: { ...emptyInside(), picks: ["clothes", "other"], otherText: "Un téléphone" } };
const seaOther = (description: string): BasketLine => ({ key: "s1", type: "other", kind: "other", description, photos: [photo] });
const car: BasketLine = { key: "c1", type: "car", make: "Toyota", model: "Camry", year: "2015", runs: true, vin: "1HGCM82633A004352", transport: "", photos: [photo] };

describe("what the check sends", () => {
  it("sends item facts only: no photos, no VIN", () => {
    const input = check.checkInputFor([airPhone, car, { key: "b1", type: "barrel", quantity: 2 }], {
      lang: "fr",
      mode: "air",
      countryId: "GN",
      draftId: "d1",
      kinds: check.offeredKinds("air", { barrel: false, cars: false }),
    });
    assert.deepEqual(input.items, [
      { id: "l1", kind: "package", description: "", count: 1, inside: { picks: ["clothes", "other"], otherText: "Un téléphone", electronics: [] } },
      { id: "c1", kind: "car", description: "", count: 1, car: { year: "2015", make: "Toyota", model: "Camry", runs: true } },
      { id: "b1", kind: "barrel", description: "", count: 2 },
    ]);
    assert.equal(input.country, "gn");
    assert.doesNotMatch(JSON.stringify(input), /1HGCM|requests\/x|blob:/);
  });

  it("offers only the pictures the form has", () => {
    assert.deepEqual(check.offeredKinds("sea", { barrel: true, cars: false }), ["barrel", "box"]);
    assert.deepEqual(check.offeredKinds("sea", { barrel: false, cars: true }), ["box", "car"]);
    assert.ok(check.offeredKinds("air", { barrel: true, cars: true }).includes("phone"));
    assert.ok(!check.offeredKinds("air", { barrel: true, cars: true }).includes("barrel"));
  });

  it("'Un téléphone' under Other asks 'Is this a phone?' on this basket", () => {
    const input = check.checkInputFor([airPhone], { lang: "en", mode: "air", countryId: "gn", draftId: "d", kinds: check.offeredKinds("air", { barrel: false, cars: false }) });
    assert.deepEqual(check.wordListQuestions(input).map((q) => q.text), ["Is this a phone?"]);
  });

  it("the same basket is the same check, whatever the draft id", () => {
    const ctx = { lang: "en" as const, mode: "sea" as const, countryId: "gn", kinds: ["box"] };
    assert.equal(check.checkSignature(check.checkInputFor([seaOther("x")], { ...ctx, draftId: "a" })), check.checkSignature(check.checkInputFor([seaOther("x")], { ...ctx, draftId: "b" })));
    assert.notEqual(check.checkSignature(check.checkInputFor([seaOther("x")], { ...ctx, draftId: "a" })), check.checkSignature(check.checkInputFor([seaOther("y")], { ...ctx, draftId: "a" })));
  });
});

describe("a tapped answer", () => {
  it("'Yes, a phone' moves Other to the phone picture and opens its price paid", () => {
    const out = check.applyCheckAction([airPhone], "l1", { type: "set_kind", kind: "phone" }, "air");
    const line = out.lines[0];
    assert.ok(line.type === "other");
    assert.deepEqual(line.inside?.picks, ["clothes", "phone"]);
    assert.equal(line.inside?.otherText, "");
    assert.deepEqual(line.photos, [photo]);
    assert.equal(out.step, "items");
    assert.deepEqual(out.focus, { lineKey: "l1", field: "paid", insideId: "phone" });
  });

  it("'Yes, clothes' needs nothing typed: back to the last look", () => {
    const out = check.applyCheckAction([airPhone], "l1", { type: "set_kind", kind: "shoes" }, "air");
    assert.ok(out.lines[0].type === "other");
    assert.deepEqual(out.lines[0].inside?.picks, ["clothes", "shoes"]);
    assert.equal(out.step, null);
    assert.equal(out.focus, null);
  });

  it("'Yes, a barrel' (sea) adds a barrel in place of the line", () => {
    const out = check.applyCheckAction([{ key: "b", type: "barrel", quantity: 1 }, seaOther("baril")], "s1", { type: "set_kind", kind: "barrel" }, "sea");
    assert.deepEqual(out.lines, [{ key: "b", type: "barrel", quantity: 2 }]);
    assert.equal(out.step, null);
  });

  it("'Yes, a box' (sea) becomes a box line with the photos, opened on the items", () => {
    const out = check.applyCheckAction([seaOther("box")], "s1", { type: "set_kind", kind: "box" }, "sea");
    assert.equal(out.lines.length, 1);
    const box = out.lines[0];
    assert.equal(box.type, "box");
    assert.deepEqual(box.type === "box" ? box.photos : null, [photo]);
    assert.deepEqual(out.focus, { lineKey: box.key, field: "box" });
    assert.equal(out.step, "items");
  });

  it("'Yes, a car' (sea) becomes a car to fill in, in the same place", () => {
    const keep: BasketLine = { key: "b", type: "barrel", quantity: 1 };
    const out = check.applyCheckAction([seaOther("toyota"), keep], "s1", { type: "set_kind", kind: "car" }, "sea");
    assert.equal(out.lines[0].type, "car");
    assert.equal(out.lines[1], keep);
    assert.deepEqual(out.focus, { lineKey: out.lines[0].key, field: "car" });
  });

  it("'No' and a stale answer change nothing", () => {
    const lines = [seaOther("box")];
    assert.deepEqual(check.applyCheckAction(lines, "s1", { type: "keep" }, "sea"), { lines, step: null, focus: null });
    assert.deepEqual(check.applyCheckAction(lines, "gone", { type: "set_kind", kind: "box" }, "sea"), { lines, step: null, focus: null });
    assert.deepEqual(check.applyCheckAction(lines, "s1", { type: "set_kind", kind: "phone" }, "air"), { lines, step: null, focus: null });
  });

  it("a missing detail opens that field; Sea or Air goes back to the first step", () => {
    assert.deepEqual(check.applyCheckAction([seaOther("asdf")], "s1", { type: "focus_field", field: "description" }, "sea").focus, { lineKey: "s1", field: "description" });
    assert.equal(check.applyCheckAction([car], null, { type: "focus_field", field: "mode" }, "air").step, "where");
    const phone: BasketLine = { key: "l2", type: "other", kind: "box", description: "", photos: [], inside: { ...emptyInside(), picks: ["phone"], paid: { phone: "300" } } };
    assert.deepEqual(check.applyCheckAction([phone], "l2", { type: "focus_field", field: "model" }, "air").focus, { lineKey: "l2", field: "model", insideId: "phone" });
  });
});

describe("the server's answer is checked again", () => {
  it("keeps valid questions for this basket and drops the rest", () => {
    const input = check.checkInputFor([seaOther("asdf")], { lang: "en", mode: "sea", countryId: "gn", draftId: "d", kinds: ["box"] });
    const raw = {
      questions: [
        { id: "ai-1", itemId: "s1", text: "What is it?", choices: [{ label: "Write it", action: { type: "focus_field", field: "description" } }, { label: "No", action: { type: "keep" } }] },
        { id: "ai-2", itemId: "zz", text: "What?", choices: [{ label: "Write it", action: { type: "focus_field", field: "description" } }] },
      ],
      source: "ai",
    };
    assert.deepEqual(check.readCheckResult(raw, input).map((q) => q.itemId), ["s1"]);
    assert.deepEqual(check.readCheckResult({ nope: true }, input), []);
  });
});

describe("a phone is never sent without its price (owner 12/19)", () => {
  const q = (kind: string) => ({ id: "q", itemId: "l1", text: "?", choices: [
    { label: "Yes", action: { type: "set_kind" as const, kind } },
    { label: "No", action: { type: "keep" as const } },
  ] });
  it("no Send anyway when it asks about a phone, laptop, tablet or electronics", () => {
    for (const kind of ["phone", "laptop", "tablet", "electronics"]) assert.equal(check.mustAnswer([q(kind)]), true);
  });
  it("Send anyway stays for clothes, a barrel or a box", () => {
    for (const kind of ["clothes", "barrel", "box"]) assert.equal(check.mustAnswer([q(kind)]), false);
    assert.equal(check.mustAnswer([]), false);
  });
  it("the panel hides Send anyway then, in both languages", () => {
    const panel = readFileSync(new URL("../components/request-check-panel.tsx", import.meta.url), "utf8");
    assert.ok(panel.includes("mustAnswer(questions)"));
    const fr = readFileSync(new URL("./french-dom.ts", import.meta.url), "utf8");
    assert.ok(fr.includes('"Answer the question to send.": "Répondez à la question pour envoyer."'));
  });
});

describe("is it electronic? under the Other field (owner 12/19, contract section 9)", () => {
  const air = (otherText: string, picks: InsideId[] = ["other"]): BasketLine => ({ key: "a1", type: "other", kind: "box", description: "", photos: [], inside: { ...emptyInside(), picks, otherText } });
  const inputOf = (...lines: BasketLine[]) => check.electronicsInput(check.checkInputFor(lines, { lang: "en", mode: "air", countryId: "gn", draftId: "d", kinds: check.offeredKinds("air", { barrel: false, cars: false }) }));
  const actions = (q: ReturnType<typeof check.electronicsQuestion>) => q?.choices.map((c) => [c.label, c.action.type === "set_kind" ? c.action.kind : c.action.type]);

  it("sends only air packages with words under Other", () => {
    assert.equal(inputOf(air("")), null);
    assert.equal(inputOf(air("phone", ["clothes"])), null);
    assert.equal(inputOf(air("aifone"), { ...air(""), key: "a2" } as BasketLine)?.items.length, 1);
    assert.equal(inputOf(air("aifone"))?.stage, "electronics");
  });
  it("reads the server's kinds; an old server or a strange kind is not used", () => {
    const input = inputOf(air("aifone"))!;
    assert.deepEqual(check.readElectronics({ checked: true, electronics: [{ id: "a1", kind: "phone" }] }, input), { checked: true, kinds: { a1: "phone" } });
    assert.deepEqual(check.readElectronics({ checked: true, electronics: [{ id: "a1", kind: "car" }, { id: "zz", kind: "phone" }] }, input), { checked: true, kinds: { a1: null } });
    assert.equal(check.readElectronics({ questions: [], source: "none" }, input), null);
  });
  it("the word list answers only for devices when the call fails", () => {
    assert.deepEqual(check.wordListElectronics(inputOf(air("Un telephone"))!), { checked: false, kinds: { a1: "phone" } });
    assert.deepEqual(check.wordListElectronics(inputOf(air("chaussures"))!).kinds, { a1: null });
    // A phone already ticked in the package does not hide a second one.
    assert.deepEqual(check.wordListElectronics(inputOf(air("telephone samsung", ["phone", "other"]))!).kinds, { a1: "phone" });
  });
  it("offers another device, so a wrong guess never ends in No", () => {
    assert.deepEqual(actions(check.electronicsQuestion("a1", "laptop", ["other"], "en")), [["Yes, a laptop", "laptop"], ["Yes, another device", "electronics"], ["No", "keep"]]);
    assert.deepEqual(actions(check.electronicsQuestion("a1", "electronics", ["other"], "fr")), [["Oui", "electronics"], ["Non", "keep"]]);
    assert.deepEqual(actions(check.electronicsQuestion("a1", "phone", ["phone", "other"], "en")), [["Yes", "electronics"], ["No", "keep"]]);
    assert.equal(check.electronicsQuestion("a1", "phone", ["phone", "electronics", "other"], "en"), null);
  });
  it("is open until answered, for these words only, and settled after", () => {
    const v = { words: "aifone", kind: "phone", checked: true, answered: false };
    assert.equal(check.electronicsOpen(v, " Aifone "), true);
    assert.equal(check.electronicsOpen(v, "aifone 13"), false);
    assert.equal(check.electronicsOpen({ ...v, answered: true }, "aifone"), false);
    assert.equal(check.electronicsSettled({ ...v, answered: true }, "aifone"), true);
    assert.equal(check.electronicsSettled({ ...v, kind: null }, "aifone"), true);
    assert.equal(check.electronicsSettled({ ...v, kind: null, checked: false }, "aifone"), false);
    assert.equal(check.electronicsSettled(undefined, "aifone"), false);
  });
  it("keeps the model the customer wrote, not the name of the thing", () => {
    for (const text of ["phone", "Un téléphone", "mon ordinateur portable", "2 phones", ""]) assert.equal(check.modelFromWords(text), text === "2 phones" ? "2 phones" : "");
    assert.equal(check.modelFromWords("samsung  s23"), "samsung s23");
    const moved = check.applyCheckAction([air("samsung s23")], "a1", { type: "set_kind", kind: "phone" }, "air");
    const line = moved.lines[0];
    assert.ok(line.type === "other" && line.inside?.model?.phone === "samsung s23" && line.inside.picks.join() === "phone");
    assert.deepEqual(moved.focus, { lineKey: "a1", field: "paid", insideId: "phone" });
  });
  it("Continue and both Sends wait for it, and it reads in French", () => {
    const form = readFileSync(new URL("../components/package-request-form.tsx", import.meta.url), "utf8");
    assert.equal(form.match(/await electronicsStops\(/g)?.length, 3);
    const fr = readFileSync(new URL("./french-dom.ts", import.meta.url), "utf8");
    assert.ok(fr.includes('"Answer the question to continue.": "Répondez à la question pour continuer."'));
  });
});
