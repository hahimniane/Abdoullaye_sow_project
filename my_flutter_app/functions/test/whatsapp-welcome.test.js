"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const welcome = require("../whatsapp_welcome");

const NOW = Date.UTC(2026, 11, 6, 15);
const DAY = 24 * 60 * 60 * 1000;

describe("welcomeDecision", () => {
  it("welcomes a stranger", () => {
    assert.deepEqual(welcome.welcomeDecision({nowMs: NOW}),
        {send: true, reason: "welcome"});
  });
  it("never when the message opens the form", () => {
    assert.equal(welcome.welcomeDecision({nowMs: NOW, opensForm: true})
        .send, false);
  });
  it("never within 7 days of a business contact, again after", () => {
    const recent = welcome.welcomeDecision({nowMs: NOW,
      lastBusinessContactMs: NOW - 6 * DAY});
    assert.deepEqual(recent, {send: false, reason: "business_contact"});
    assert.equal(welcome.welcomeDecision({nowMs: NOW,
      lastBusinessContactMs: NOW - 8 * DAY}).send, true);
  });
  it("at most once a day", () => {
    const again = welcome.welcomeDecision({nowMs: NOW,
      lastWelcomeMs: NOW - 2 * 60 * 60 * 1000});
    assert.deepEqual(again, {send: false, reason: "welcomed_today"});
    assert.equal(welcome.welcomeDecision({nowMs: NOW,
      lastWelcomeMs: NOW - DAY - 1}).send, true);
  });
  it("a business contact wins over the daily gap in the reason", () => {
    assert.equal(welcome.welcomeDecision({nowMs: NOW, lastWelcomeMs: NOW - 1,
      lastBusinessContactMs: NOW - 1}).reason, "business_contact");
  });
});

describe("welcomeText", () => {
  it("is plain English and French, and says the message arrived", () => {
    assert.match(welcome.welcomeText("en"), /got your message/);
    assert.match(welcome.welcomeText("fr"), /bien reçu/);
    assert.match(welcome.welcomeText("fr"), /colis/);
    assert.doesNotMatch(welcome.welcomeText("en"),
        /lowest|cheapest|best price/i);
    assert.ok(welcome.welcomeText("en").length < 1024);
  });
});
