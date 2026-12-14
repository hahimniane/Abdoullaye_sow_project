import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { adClickFromUrl, rememberAdClick, reportAdRequest } from "./ad-conversion.ts";

const PIXEL = "pixel_test";
const DAY = 24 * 60 * 60 * 1000;

function visit(href: string, kept = new Map<string, string>()) {
  const scripts: string[] = [];
  const win = {
    location: { href },
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => { kept.set(key, value); },
      removeItem: (key: string) => { kept.delete(key); },
    },
    history: { state: { a: 1 }, replaceState: (_state: unknown, _title: string, url: string) => { win.location.href = url; } },
    document: { createElement: () => ({}), head: { appendChild: (el: { src: string }) => { scripts.push(el.src); } } },
    oaiq: undefined as undefined | { q?: unknown[][] },
  };
  return { win: win as never as Parameters<typeof reportAdRequest>[0], raw: win, scripts, kept };
}
const calls = (v: ReturnType<typeof visit>) => v.raw.oaiq?.q ?? [];

test("arriving from the ad sends nothing: the click is only kept on the device", () => {
  const v = visit("https://customer.laawoldigital.com/?service=barrel&to=SL&oppref=abc");
  rememberAdClick(v.win, 1000, PIXEL);
  assert.equal(v.kept.size, 1);
  assert.deepEqual(v.scripts, []);
  assert.deepEqual(calls(v), []);
});

test("a request from an ad visitor is one lead, with nothing about the customer", () => {
  const v = visit("https://customer.laawoldigital.com/?service=barrel&oppref=abc");
  assert.equal(reportAdRequest(v.win, 1000, PIXEL), true);
  assert.deepEqual(v.scripts, ["https://bzrcdn.openai.com/sdk/oaiq.min.js"]);
  assert.deepEqual(calls(v), [["init", { pixelId: PIXEL }], ["measure", "lead_created", { type: "customer_action" }]]);
  // A second request in the same visit: one more lead, the script only once.
  reportAdRequest(v.win, 2000, PIXEL);
  assert.equal(v.scripts.length, 1);
  assert.equal(calls(v).filter((call) => call[0] === "measure").length, 2);
});

test("coming back within 30 days without the code still counts, later does not", () => {
  const kept = new Map<string, string>();
  rememberAdClick(visit("https://x.test/?oppref=a%2Fb", kept).win, 0, PIXEL);
  const back = visit("https://x.test/?service=barrel", kept);
  assert.equal(reportAdRequest(back.win, 29 * DAY, PIXEL), true);
  assert.equal(adClickFromUrl(back.raw.location.href), "a/b");
  const late = visit("https://x.test/?service=barrel", kept);
  assert.equal(reportAdRequest(late.win, 31 * DAY, PIXEL), false);
  assert.equal(kept.size, 0);
});

test("everyone else: OpenAI's script is never loaded", () => {
  for (const href of ["https://x.test/", "https://x.test/?oppref=", `https://x.test/?oppref=${"a".repeat(2001)}`]) {
    const v = visit(href);
    rememberAdClick(v.win, 0, PIXEL);
    assert.equal(reportAdRequest(v.win, 1, PIXEL), false);
    assert.deepEqual(v.scripts, []);
    assert.equal(v.kept.size, 0);
  }
});

test("no pixel id means off, and a broken browser never breaks a sent request", () => {
  const off = visit("https://x.test/?oppref=abc");
  rememberAdClick(off.win, 0, "");
  assert.equal(reportAdRequest(off.win, 1, ""), false);
  assert.equal(off.kept.size + off.scripts.length, 0);
  const broken = visit("https://x.test/?oppref=abc");
  broken.raw.document.createElement = () => { throw new Error("blocked"); };
  assert.equal(reportAdRequest(broken.win, 1, PIXEL), false);
});

test("both ways of sending report, only after the server accepted", () => {
  const form = readFileSync("src/components/package-request-form.tsx", "utf8");
  assert.equal((form.match(/reportAdRequest\(\);\n\s+setStep\("sent"\);/g) ?? []).length, 2);
  assert.equal((form.match(/reportAdRequest\(\)/g) ?? []).length, 2);
  assert.match(readFileSync("src/components/console-router.tsx", "utf8"), /rememberAdClick\(\);/);
});
