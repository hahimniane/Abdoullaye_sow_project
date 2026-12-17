import assert from "node:assert/strict";
import test from "node:test";

import { effectiveServiceIntent, isPlainAddress } from "./customer-default-service.ts";

test("signed out on the customer host with no service: the send form", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: false, ready: true, plainAddress: true }), "barrel");
});

test("signed in: as today (no service means the console)", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: true, ready: true, plainAddress: true }), null);
});

test("business and admin hosts: as today", () => {
  for (const host of ["business", "admin"] as const) {
    assert.equal(effectiveServiceIntent({ intent: null, host, signedIn: false, ready: true, plainAddress: true }), null);
  }
});

test("an explicit service always wins", () => {
  assert.equal(effectiveServiceIntent({ intent: "tracking", host: "customer", signedIn: false, ready: true, plainAddress: true }), "tracking");
  assert.equal(effectiveServiceIntent({ intent: "package-estimate", host: "customer", signedIn: true, ready: true, plainAddress: true }), "package-estimate");
  assert.equal(effectiveServiceIntent({ intent: "cars", host: "business", signedIn: false, ready: true, plainAddress: true }), "cars");
});

test("nothing is decided before the sign-in state is known", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: false, ready: false, plainAddress: true }), null);
});

test("an invite code, a payment return or a deep link keeps the sign-in screen", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: false, ready: true, plainAddress: false }), null);
  assert.equal(isPlainAddress("?invite=ABC12"), false);
  assert.equal(isPlainAddress("?stripe=return"), false);
  assert.equal(isPlainAddress("?open=request&h=1"), false);
});

test("language, destination and ad tags do not change the screen", () => {
  assert.equal(isPlainAddress(""), true);
  assert.equal(isPlainAddress("?lang=en"), true);
  assert.equal(isPlainAddress("?to=GN&utm_source=facebook&utm_campaign=x&fbclid=abc"), true);
});
