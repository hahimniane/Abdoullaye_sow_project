import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";

import {translateValue} from "./french-dom.ts";

const panel = readFileSync(new URL("../components/business/package-requests-panel.tsx", import.meta.url), "utf8");
const reminder = readFileSync(new URL("../components/business/waiting-requests.tsx", import.meta.url), "utf8");

// Owner 2026-12-12: closing the estimate opened from the reminder brought it
// straight back, because the live rows re-ran the focus effect.
test("a focused request opens once, not on every live update", () => {
  const effect = panel.slice(panel.indexOf("const focusHandled = useRef"), panel.indexOf("}, [focusId, rows]);"));
  assert.match(effect, /if \(focusHandled\.current === focusId\) return;/);
  assert.match(effect, /focusHandled\.current = focusId;\s*const status/);
  assert.ok(effect.indexOf("focusHandled.current = focusId") < effect.indexOf("setOpenId(focusId)"));
});

test("the reminder snoozes 10 minutes from X, the button, the backdrop and Answer now", () => {
  assert.match(reminder, /overlayDismiss\(remindLater\)/);
  assert.match(reminder, /aria-label="Remind me in 10 min"[^>]*onClick=\{remindLater\}/);
  assert.match(reminder, />Remind me in 10 min</);
  assert.match(reminder, /const open = \(id: string\) => \{\s*remindLater\(\);/);
  assert.match(reminder, /sessionStorage\.setItem\(SNOOZE_KEY/);
  assert.equal(translateValue("Remind me in 10 min", "fr"), "Me rappeler dans 10 min");
});
