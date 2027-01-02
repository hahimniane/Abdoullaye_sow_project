import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { clarityOf, estimateSavings, withoutSavings } from "./estimate-display.ts";

// The server's functions/estimate_display.js is the authority; the shared
// cases run here exactly as on the server (docs/PRICE_CLARITY.md).
const fixtureUrl = new URL("../../../my_flutter_app/functions/test/fixtures/estimate-display-cases.json", import.meta.url);
const { savings } = JSON.parse(readFileSync(fixtureUrl, "utf8")) as { savings: Array<{ name: string; estimate: Record<string, unknown> | null; expect: unknown }> };

test("the shared fixture is the full one", () => {
  assert.ok(savings.length >= 8);
});

for (const c of savings) {
  test(`shared case: ${c.name}`, () => {
    assert.deepEqual(estimateSavings(c.estimate), c.expect);
  });
}

test("clarityOf reads the server's view and ignores junk", () => {
  assert.equal(clarityOf(null), null);
  const view = clarityOf({ oneTotal: false, normalItemsCents: 15000, savedCents: 1000, pieces: [{ id: "p1", cents: 9000, free: false, quoted: false, normalCents: 10000, savedCents: 1000 }, { id: "p2", cents: "x" }] });
  assert.equal(view?.savedCents, 1000);
  assert.equal(view?.lines[1].cents, 0);
  assert.equal(view?.itemsCents, 9000);
});

test("listCentsOf mirrors the server", async () => {
  const { listCentsOf } = await import("./estimate-display.ts");
  assert.equal(listCentsOf({}, { id: "p1", listCents: 9000, estimateCents: 5000 }), 9000);
  assert.equal(listCentsOf({ estimateHistory: [{ auto: true, pieces: [{ id: "p1", cents: 10000 }] }, { auto: false, pieces: [{ id: "p1", cents: 8000 }] }] }, { id: "p1", estimateCents: 8000 }), 10000);
  assert.equal(listCentsOf({}, { id: "p1", estimateCents: 10000 }), 10000);
  assert.equal(listCentsOf({ estimate: { auto: false, pieces: [{ id: "p1", cents: 8000 }] } }, { id: "p1", estimateCents: 8000 }), null);
});

test("withoutSavings keeps the price and drops every normal price and saving", () => {
  const c = clarityOf({ oneTotal: false, normalItemsCents: 14000, savedCents: 1200, forAll: true,
    pieces: [{ id: "p1", cents: 12800, quoted: true, normalCents: 14000, savedCents: 1200 }] });
  const plain = withoutSavings(c);
  assert.equal(plain?.itemsCents, 12800);
  assert.equal(plain?.lines[0].cents, 12800);
  assert.deepEqual([plain?.normalItemsCents, plain?.savedCents, plain?.forAll, plain?.lines[0].normalCents, plain?.lines[0].savedCents], [null, 0, false, null, 0]);
  assert.equal(withoutSavings(null), null);
});
