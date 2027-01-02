import assert from "node:assert/strict";
import test from "node:test";

import { addBoxLine, addCar, addOtherLine, setBarrelQuantity, type BasketLine } from "./package-compare.ts";
import { progressOf, progressOfScreen, progressPath } from "./package-progress.ts";
import {
  ITEMS_SCREEN_REASONS,
  REQUEST_HELP_WHATSAPP_URL,
  draftStepOfScreen,
  handoffScreenFor,
  itemsScreenProblems,
  itemsStepProblems,
  refusalScreen,
  screenOfDraftStep,
  sendStopScreen,
  setKindCount,
  speechLang,
  speechSafetyMs,
  speechText,
} from "./request-step-screens.ts";

const barrels = (n: number): BasketLine[] => setBarrelQuantity([], n);

test("Next on the items screen stops on a box with no size (regression: Send went back to Step 2)", () => {
  // A new box starts at Medium on the website; one with no size comes from an older kept draft.
  const lines = addBoxLine(barrels(1)).map((line) => (line.type === "box" ? { ...line, boxSize: "" as never } : line));
  const problems = itemsStepProblems({ lines, mode: "sea" });
  assert.ok(problems.includes("box_size_invalid"), problems.join(","));
});

test("Next on the items screen stops on an empty basket and an empty 'something else'", () => {
  assert.deepEqual(itemsStepProblems({ lines: [], mode: "sea" }), ["pieces_required"]);
  const other = addOtherLine(barrels(1), "other");
  assert.ok(itemsStepProblems({ lines: other, mode: "sea" }).includes("piece_description_required"));
});

test("Next on the items screen stops on a car without its details", () => {
  const problems = itemsStepProblems({ lines: addCar([]), mode: "sea" });
  assert.ok(problems.some((code) => code.startsWith("car_")), problems.join(","));
});

test("a basket with nothing wrong moves on", () => {
  assert.deepEqual(itemsStepProblems({ lines: barrels(2), mode: "sea" }), []);
});

test("on a business's own link Next also stops on a car it does not take, or other things beside cars only", () => {
  const car = addCar(barrels(1));
  const noCars = { takesCars: false };
  assert.ok(itemsStepProblems({ lines: car, mode: "sea", soleOption: noCars }).includes("car_not_offered"));
  // While the customer still chooses the company, the comparison says it (not the items screen).
  assert.ok(!itemsStepProblems({ lines: car, mode: "sea" }).includes("car_not_offered"));
  assert.ok(itemsStepProblems({ lines: barrels(1), mode: "sea", soleOption: { carsOnly: true } }).includes("packages_not_offered"));
});

test("the items screen's reasons mirror the app's set and keep only items reasons", () => {
  for (const code of ["box_size_invalid", "piece_description_required", "car_invalid", "inside_model_required", "weight_kg_invalid"]) {
    assert.ok(ITEMS_SCREEN_REASONS.has(code), code);
  }
  assert.deepEqual(itemsScreenProblems(["sender_name_required", "box_size_invalid", "window_invalid", "box_size_invalid", "photo_invalid"]), ["box_size_invalid", "photo_invalid"]);
});

test("Send stays on the last screen for names and numbers; goes back only for what it cannot fix", () => {
  assert.equal(sendStopScreen({ items: [], when: [] }), null);
  assert.equal(sendStopScreen({ items: [], when: ["window_invalid"] }), "when");
  assert.equal(sendStopScreen({ items: ["box_size_invalid"], when: ["window_invalid"] }), "items");
});

test("a server refusal stays on the last screen unless its field is earlier, then the earliest one", () => {
  assert.equal(refusalScreen(["sender_name_required", "receiver_phone_invalid"], "bring_in"), null);
  assert.equal(refusalScreen(["rate_limited"], "bring_in"), null);
  assert.equal(refusalScreen(["window_invalid", "box_size_invalid"], "bring_in"), "items");
  assert.equal(refusalScreen(["pickup_address_required"], "collect"), "pickup");
  assert.equal(refusalScreen(["handoff_invalid"], "collect"), "handoff");
  assert.equal(refusalScreen(["pickup_out_of_area", "window_invalid"], "collect"), "pickup");
  // The ask maps a day refusal to its own last screen.
  assert.equal(refusalScreen(["window_invalid"], "bring_in", (r) => (r === "window_invalid" ? "people" : undefined)), null);
});

test("the pickup address is its own screen, kept as the handoff step", () => {
  assert.equal(handoffScreenFor("collect"), "pickup");
  assert.equal(handoffScreenFor("bring_in"), "handoff");
  assert.equal(handoffScreenFor(""), "handoff");
  assert.equal(draftStepOfScreen("pickup"), "handoff");
  assert.equal(draftStepOfScreen("compare"), "compare");
  assert.equal(screenOfDraftStep("handoff", "collect"), "pickup");
  assert.equal(screenOfDraftStep("handoff", "bring_in"), "handoff");
  assert.equal(screenOfDraftStep("people", "collect"), "people");
});

test("step counting: the pickup screen is the handoff step, half a step on, on every path", () => {
  for (const path of [{ viaBusiness: false }, { viaBusiness: true }, { viaBusiness: false, namesHidden: true }]) {
    const handoff = progressOf("handoff", path)!;
    const pickup = progressOfScreen("pickup", path)!;
    assert.equal(pickup.index, handoff.index, "same step number");
    assert.equal(pickup.total, progressPath(path).length, "same total");
    assert.ok(pickup.fraction > handoff.fraction && pickup.fraction < (handoff.index + 1) / handoff.total);
    // Every other screen counts as before.
    for (const step of progressPath(path)) assert.deepEqual(progressOfScreen(step, path), progressOf(step, path));
  }
  assert.equal(progressOfScreen("pickup", { viaBusiness: false })?.index, 3);
  assert.equal(progressOfScreen("pickup", { viaBusiness: true })?.total, 5);
  assert.equal(progressOfScreen("sent", { viaBusiness: false }), null);
});

test("Listen reads the question and the choices, in the page's language", () => {
  assert.equal(speechText(["How does it get to the company?", "Tap one picture.", "  Bring it in ", "", null, "I drop it off"]), "How does it get to the company? Tap one picture. Bring it in. I drop it off.");
  // A button's name and its small line, one under the other, are two sentences.
  assert.equal(speechText(["Sea\nBarrels, big boxes and cars"]), "Sea. Barrels, big boxes and cars.");
  assert.equal(speechLang("fr"), "fr-FR");
  assert.equal(speechLang("en"), "en-US");
  assert.equal(speechSafetyMs("one two"), 6000);
  assert.ok(speechSafetyMs(Array.from({ length: 30 }, () => "word").join(" ")) > 6000);
});

test("Need help goes to Laawol's WhatsApp, the number only", () => {
  assert.equal(REQUEST_HELP_WHATSAPP_URL, "https://wa.me/13475596214");
});

test("a picture tile's count adds lines of its kind and takes the last ones off", () => {
  const isBox = (line: BasketLine) => line.type === "box";
  const start = barrels(1);
  const two = setKindCount(start, isBox, 2, addBoxLine);
  assert.equal(two.filter(isBox).length, 2);
  assert.equal(two[0].type, "barrel", "other lines stay as they are");
  const firstBox = two.find(isBox)!;
  const one = setKindCount(two, isBox, 1, addBoxLine);
  assert.deepEqual(one.filter(isBox).map((line) => line.key), [firstBox.key], "minus takes the last box off");
  assert.deepEqual(setKindCount(one, isBox, 0, addBoxLine), start);
  assert.equal(setKindCount(start, isBox, Number.NaN, addBoxLine).length, 1);
});

test("the Laawol questions save as the hand-off step", () => {
  for (const screen of ["how", "priority", "ready"] as const) assert.equal(draftStepOfScreen(screen), "handoff");
  const path = { viaBusiness: false, handled: true };
  assert.equal(progressOfScreen("priority", path)?.index, progressOf("how", path)?.index);
  assert.ok(progressOfScreen("ready", path)!.fraction > progressOfScreen("priority", path)!.fraction);
});
