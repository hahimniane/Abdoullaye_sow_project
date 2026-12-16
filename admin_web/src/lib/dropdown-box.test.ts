import assert from "node:assert/strict";
import test from "node:test";

import { dropdownBox } from "./dropdown-box.ts";

test("a narrow field still opens a list at least 260px wide", () => {
  assert.deepEqual(dropdownBox(16, 80, 375), { left: 16, width: 260 });
});

test("a wide field keeps its own width", () => {
  assert.deepEqual(dropdownBox(16, 343, 375), { left: 16, width: 343 });
});

test("the list slides left to stay on a small screen, and never exceeds it", () => {
  assert.deepEqual(dropdownBox(200, 80, 360), { left: 92, width: 260 });
  assert.deepEqual(dropdownBox(0, 80, 250), { left: 8, width: 234 });
});
