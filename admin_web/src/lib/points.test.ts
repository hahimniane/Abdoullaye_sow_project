import assert from "node:assert/strict";
import test from "node:test";

import {
  historyLine,
  inviteCodeFromPath,
  inviteErrorText,
  inviteWhatsAppHref,
  levelName,
  normalizeInviteCode,
  parsePointsAccount,
  pointsCountText,
  progressText,
  signedPoints,
  formatPoints,
  type PointsEntry,
} from "./points.ts";

const entry = (over: Partial<PointsEntry>): PointsEntry => ({
  id: "x", kind: "package", reason: "delivered", points: 10, code: "", businessName: "", friendName: "", createdAtMs: 0, ...over,
});

test("disabled or broken answers show nothing", () => {
  assert.equal(parsePointsAccount({ enabled: false }), null);
  assert.equal(parsePointsAccount(null), null);
  assert.equal(parsePointsAccount("x"), null);
});

test("enabled answers are read defensively", () => {
  const a = parsePointsAccount({ enabled: true, lifetime: 1340, level: "silver", next: "gold", toNext: 3660, progress: 4, badges: [{ id: "first_package", unlockedAtMs: 5 }], entries: [{ id: "a", points: -5 }] });
  assert.ok(a);
  assert.equal(a.level, "silver");
  assert.equal(a.progress, 1);
  assert.equal(a.badges[0].unlockedAtMs, 5);
  assert.equal(a.entries[0].points, -5);
  assert.equal(parsePointsAccount({ enabled: true, level: "weird" })?.level, "bronze");
});

test("number and level text", () => {
  assert.equal(formatPoints(1340), "1,340");
  assert.equal(signedPoints(-30), "−30");
  assert.equal(signedPoints(120), "+120");
  assert.equal(levelName("silver", "fr"), "Argent");
  assert.equal(levelName("gold", "fr"), "Or");
  assert.equal(levelName("diamond", "fr"), "Diamant");
  assert.equal(pointsCountText(1), "1 point");
  assert.equal(pointsCountText(1340), "1,340 points");
});

test("progress text", () => {
  assert.equal(progressText({ next: "silver", toNext: 240 }), "240 points from Silver");
  assert.equal(progressText({ next: "gold", toNext: 3660 }, "fr"), "3 660 points avant Or".replace(" ", " "));
  assert.equal(progressText({ next: "", toNext: 0 }), "You reached the top level");
});

test("history lines", () => {
  assert.equal(historyLine(entry({ kind: "welcome" })), "Welcome to Laawol");
  assert.equal(historyLine(entry({ businessName: "Keren" })), "Package delivered · Keren");
  assert.equal(historyLine(entry({ reason: "payment_cancelled", points: -40 })), "Payment cancelled");
  assert.equal(historyLine(entry({ reason: "price_up" }), "fr"), "Le prix a augmenté");
  assert.equal(historyLine(entry({ kind: "invite", friendName: "Awa" })), "Awa got their first package");
  assert.equal(historyLine(entry({ kind: "profile" }), "fr"), "Profil complété");
});

test("invite codes and links", () => {
  assert.equal(normalizeInviteCode(" aminata7 "), "AMINATA7");
  assert.equal(normalizeInviteCode("12"), "");
  assert.equal(inviteCodeFromPath("/i/AMINATA7"), "AMINATA7");
  assert.equal(inviteCodeFromPath("/i/aminata7/"), "AMINATA7");
  assert.equal(inviteCodeFromPath("/i/IT-K7M4P2"), "");
  assert.equal(inviteCodeFromPath("/c/ABCDEFGH"), "");
  const href = inviteWhatsAppHref({ inviteCode: "AMINATA7", inviteUrl: "https://laawoldigital.com/i/AMINATA7" });
  assert.ok(href.startsWith("https://wa.me/?text="));
  assert.ok(decodeURIComponent(href).includes("https://laawoldigital.com/i/AMINATA7"));
});

test("invite errors", () => {
  assert.equal(inviteErrorText({ message: "invite_own_code" }), "That is your own code.");
  assert.match(inviteErrorText({ message: "boom" }, "fr"), /Réessayez/);
});
