import assert from "node:assert/strict";
import test from "node:test";

import { effectiveServiceIntent } from "./customer-default-service.ts";

test("signed out on the customer host with no service: the send form", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: false, ready: true }), "barrel");
});

test("signed in: as today (no service means the console)", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: true, ready: true }), null);
});

test("business and admin hosts: as today", () => {
  for (const host of ["business", "admin"] as const) {
    assert.equal(effectiveServiceIntent({ intent: null, host, signedIn: false, ready: true }), null);
  }
});

test("an explicit service always wins", () => {
  assert.equal(effectiveServiceIntent({ intent: "tracking", host: "customer", signedIn: false, ready: true }), "tracking");
  assert.equal(effectiveServiceIntent({ intent: "package-estimate", host: "customer", signedIn: true, ready: true }), "package-estimate");
  assert.equal(effectiveServiceIntent({ intent: "cars", host: "business", signedIn: false, ready: true }), "cars");
});

test("nothing is decided before the sign-in state is known", () => {
  assert.equal(effectiveServiceIntent({ intent: null, host: "customer", signedIn: false, ready: false }), null);
});
