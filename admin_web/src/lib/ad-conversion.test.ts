import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { adClickFromUrl, rememberAdClick, reportAdRequest } from "./ad-conversion.ts";

const PIXEL = "pixel_test";
const DAY = 24 * 60 * 60 * 1000;

function visit(href: string, kept = new Map<string, string>()) {
  const sent: URL[] = [];
  const raw = {
    location: { href },
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => { kept.set(key, value); },
      removeItem: (key: string) => { kept.delete(key); },
    },
    navigator: {} as { globalPrivacyControl?: boolean },
    crypto: { randomUUID: () => `id-${sent.length}` },
    Image: class { set src(value: string) { sent.push(new URL(value)); } },
  };
  return { win: raw as never as Parameters<typeof reportAdRequest>[0], raw, sent, kept };
}

test("arriving from the ad sends nothing: the click is only kept on the device", () => {
  const v = visit("https://customer.laawoldigital.com/?service=barrel&to=SL&oppref=abc");
  rememberAdClick(v.win, 1000, PIXEL);
  assert.equal(v.kept.size, 1);
  assert.deepEqual(v.sent, []);
});

test("a request from an ad visitor is one lead, with nothing about the customer", () => {
  const v = visit("https://customer.laawoldigital.com/?service=barrel&oppref=abc");
  assert.equal(reportAdRequest(v.win, 1000, PIXEL), true);
  assert.equal(v.sent.length, 1);
  assert.equal(v.sent[0].origin + v.sent[0].pathname, "https://bzr.openai.com/v1/sdk/events");
  // Exactly these, so nobody adds a name, number or price without noticing.
  assert.deepEqual(Object.fromEntries(v.sent[0].searchParams), {
    pid: PIXEL, event: "lead_created", event_id: "id-0", oppref: "abc", "data[type]": "customer_action",
  });
  reportAdRequest(v.win, 2000, PIXEL);
  assert.equal(v.sent[1].searchParams.get("event_id"), "id-1");
});

test("coming back within 30 days without the code still counts, later does not", () => {
  const kept = new Map<string, string>();
  rememberAdClick(visit("https://x.test/?oppref=a%2Fb", kept).win, 0, PIXEL);
  const back = visit("https://x.test/?service=barrel", kept);
  assert.equal(reportAdRequest(back.win, 29 * DAY, PIXEL), true);
  assert.equal(back.sent[0].searchParams.get("oppref"), "a/b");
  const late = visit("https://x.test/?service=barrel", kept);
  assert.equal(reportAdRequest(late.win, 31 * DAY, PIXEL), false);
  assert.equal(kept.size, 0);
});

test("everyone else: OpenAI is never contacted", () => {
  for (const href of ["https://x.test/", "https://x.test/?oppref=", `https://x.test/?oppref=${"a".repeat(2001)}`]) {
    const v = visit(href);
    rememberAdClick(v.win, 0, PIXEL);
    assert.equal(reportAdRequest(v.win, 1, PIXEL), false);
    assert.deepEqual(v.sent, []);
    assert.equal(v.kept.size, 0);
  }
});

test("no pixel id means off, and a broken browser never breaks a sent request", () => {
  const off = visit("https://x.test/?oppref=abc");
  rememberAdClick(off.win, 0, "");
  assert.equal(reportAdRequest(off.win, 1, ""), false);
  assert.equal(off.kept.size + off.sent.length, 0);
  const broken = visit("https://x.test/?oppref=abc");
  broken.raw.Image = class { constructor() { throw new Error("blocked"); } } as never;
  assert.equal(reportAdRequest(broken.win, 1, PIXEL), false);
});

test("a browser that asks not to be shared is left alone", () => {
  const v = visit("https://x.test/?oppref=abc");
  v.raw.navigator.globalPrivacyControl = true;
  rememberAdClick(v.win, 0, PIXEL);
  assert.equal(reportAdRequest(v.win, 1, PIXEL), false);
  assert.equal(v.kept.size + v.sent.length, 0);
});

test("OpenAI's page-scanning script is not on our site", () => {
  assert.doesNotMatch(readFileSync("src/lib/ad-conversion.ts", "utf8"), /bzrcdn|oaiq|createElement/);
});

test("both ways of sending report, only after the server accepted", () => {
  const form = readFileSync("src/components/package-request-form.tsx", "utf8");
  assert.equal((form.match(/reportAdRequest\(\);\n\s+setStep\("sent"\);/g) ?? []).length, 2);
  assert.equal((form.match(/reportAdRequest\(\)/g) ?? []).length, 2);
  assert.match(readFileSync("src/components/console-router.tsx", "utf8"), /rememberAdClick\(\);/);
});
