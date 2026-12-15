import assert from "node:assert/strict";
import { test } from "node:test";
import {
  carriedOnPct,
  formatDollars,
  formatMinutes,
  formatPercent,
  parseInsights,
  reasonLabel,
  sourceLabel,
} from "./insights.ts";

test("nothing stored yet reads as null, junk never throws", () => {
  assert.equal(parseInsights(null), null);
  assert.equal(parseInsights({}), null);
  assert.equal(parseInsights("x"), null);
  const sparse = parseInsights({ computedAtMs: 5, funnel: "bad", money: [], lost: 3 });
  assert.ok(sparse);
  assert.equal(sparse.funnel.stages.length, 5);
  assert.equal(sparse.funnel.stages[0].count, 0);
  assert.deepEqual(sparse.money.byBusiness, []);
  assert.equal(sparse.lost.total, 0);
  assert.equal(sparse.sources.adTracked, false);
});

test("a stored document keeps its numbers and fills names from ids", () => {
  const doc = parseInsights({
    computedAtMs: 1000,
    funnel: { stages: [{ id: "created", count: 10, pct: 100 }, { id: "priced", count: 8, pct: 80 }], delivered: 2, paid: 3 },
    responseSpeed: [{ businessId: "b1", answered: 4, medianMinutes: 30 }],
    money: { byRoute: [{ countryId: "GN", countryName: "Guinea", packages: 2, priceCents: 500, paidCents: 100 }] },
    sources: { byChannel: [{ id: "", count: 2 }], adTracked: false },
  });
  assert.ok(doc);
  assert.equal(doc.funnel.stages[1].count, 8);
  assert.equal(doc.funnel.stages[2].count, 0);
  assert.equal(doc.responseSpeed[0].businessName, "b1");
  assert.equal(doc.money.byRoute[0].name, "Guinea");
  assert.equal(doc.sources.byChannel[0].id, "unknown");
});

test("minutes read as minutes, hours or days", () => {
  assert.equal(formatMinutes(45), "45 min");
  assert.equal(formatMinutes(150), "2.5 h");
  assert.equal(formatMinutes(60 * 72), "3 d");
  assert.equal(formatMinutes(150, "fr"), "2,5 h");
  assert.equal(formatMinutes(0), "-");
});

test("percent and dollars follow the language", () => {
  assert.equal(formatPercent(12.5), "12.5%");
  assert.equal(formatPercent(12.5, "fr"), "12,5 %");
  assert.equal(formatDollars(123456), "$1,235");
  assert.equal(formatDollars(Number.NaN), "$0");
});

test("the share that carried on is of the stage before", () => {
  const stages = [
    { id: "created", count: 10, pct: 100 },
    { id: "priced", count: 5, pct: 50 },
    { id: "confirmed", count: 0, pct: 0 },
    { id: "received", count: 0, pct: 0 },
  ];
  assert.equal(carriedOnPct(stages, 0), 0);
  assert.equal(carriedOnPct(stages, 1), 50);
  assert.equal(carriedOnPct(stages, 2), 0);
  assert.equal(carriedOnPct(stages, 3), 0);
});

test("labels are in both languages and unknown ids stay as stored", () => {
  assert.equal(sourceLabel("whatsapp"), "WhatsApp");
  assert.equal(sourceLabel("web", "fr"), "Site web");
  assert.equal(sourceLabel("odd"), "odd");
  assert.equal(reasonLabel("(no reason given)", "fr"), "(aucune raison donnée)");
  assert.equal(reasonLabel("Too big", "fr"), "Too big");
});
