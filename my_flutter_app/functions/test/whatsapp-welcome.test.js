"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const welcome = require("../whatsapp_welcome");

const NOW = Date.UTC(2026, 11, 6, 15);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("welcomeDecision", () => {
  it("welcomes a stranger", () => {
    assert.deepEqual(welcome.welcomeDecision({nowMs: NOW}),
        {send: true, reason: "welcome"});
  });
  it("never when the message opens the form", () => {
    assert.equal(welcome.welcomeDecision({nowMs: NOW, opensForm: true})
        .send, false);
  });
  it("never while someone is chatting with them (24 h), again after", () => {
    const live = welcome.welcomeDecision({nowMs: NOW,
      lastStaffReplyMs: NOW - 23 * HOUR});
    assert.deepEqual(live, {send: false, reason: "live_chat"});
    assert.equal(welcome.welcomeDecision({nowMs: NOW,
      lastStaffReplyMs: NOW - 25 * HOUR}).send, true);
  });
  it("at most once an hour", () => {
    const again = welcome.welcomeDecision({nowMs: NOW,
      lastWelcomeMs: NOW - 30 * 60 * 1000});
    assert.deepEqual(again, {send: false, reason: "welcomed_recently"});
    assert.equal(welcome.welcomeDecision({nowMs: NOW,
      lastWelcomeMs: NOW - HOUR - 1}).send, true);
  });
  it("a customer with shipments still gets it (owner 2026-12-07)", () => {
    // Only a live chat stops it; having packages with a business does not.
    assert.equal(welcome.welcomeDecision({nowMs: NOW, lastWelcomeMs: 0,
      lastStaffReplyMs: NOW - 3 * DAY}).send, true);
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
  it("names the business the message went to", () => {
    assert.match(welcome.welcomeText("en", "Nensona"), /writing to Nensona/);
    assert.match(welcome.welcomeText("fr", "Nensona"), /écrire à Nensona/);
    assert.match(welcome.welcomeText("en"), /writing to Laawol/);
  });
  it("the first-open welcome is in both languages", () => {
    const text = welcome.firstOpenText();
    assert.match(text, /send a package/i);
    assert.match(text, /envoyer un colis/);
    assert.ok(text.length < 1024);
  });
});
