import assert from "node:assert/strict";
import test from "node:test";

import { confirmedWaitingAction, confirmedWaitingText } from "./confirmed-waiting-note.ts";
import { translateValue } from "./french-dom.ts";

test("nothing is shown for zero", () => {
  assert.equal(confirmedWaitingText(0), "");
  assert.equal(confirmedWaitingText(0, "fr"), "");
});
test("singular and plural, English", () => {
  assert.equal(confirmedWaitingText(1), "1 confirmed request is waiting to be brought in");
  assert.equal(confirmedWaitingText(3), "3 confirmed requests are waiting to be brought in");
});
test("singular and plural, French", () => {
  assert.equal(confirmedWaitingText(1, "fr"), "1 demande confirmée attend d’être déposée");
  assert.equal(confirmedWaitingText(3, "fr"), "3 demandes confirmées attendent d’être déposées");
});
test("action label matches the French Waiting step", () => {
  assert.equal(confirmedWaitingAction(), "See in Waiting");
  assert.equal(confirmedWaitingAction("fr"), "Voir dans À charger");
  assert.equal(translateValue("See in Waiting", "fr"), "Voir dans À charger");
});
