import assert from "node:assert/strict";
import test from "node:test";

import {
  historyLine,
  friendlyErrorText,
  inviteCodeFromInput,
  invitedByText,
  isDefinitiveInviteRefusal,
  pointsWord,
  readStoredInvite,
  serializeStoredInvite,
  INVITE_CODE_MAX_AGE_MS,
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
  badgesUnlockedText,
  earnedHeadline,
  earnedReason,
  isAlreadyRatedError,
  levelForLifetime,
  levelReachedText,
  parseCelebrationMemory,
  WELCOME_FRESH_MS,
  planCelebration,
  ratePackageTarget,
  reviewPointsAwarded,
  reviewThanksText,
  type PointsAccount,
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

const account = (over: Partial<PointsAccount>): PointsAccount => ({
  ...(parsePointsAccount({ enabled: true }) as PointsAccount), ...over,
});

test("first visit stores old history without celebrating", () => {
  const a = account({ entries: [entry({ id: "1", createdAtMs: 50 }), entry({ id: "2", createdAtMs: 90 })], badges: [{ id: "first_package", unlockedAtMs: 5 }] });
  const plan = planCelebration(a, null);
  assert.equal(plan.earned, null);
  assert.deepEqual(plan.badgeIds, []);
  assert.deepEqual(plan.memory, { lastEntryMs: 90, badgeIds: ["first_package"] });
});

test("a lone welcome bonus is celebrated once", () => {
  const a = account({ entries: [entry({ kind: "welcome", points: 100, createdAtMs: 10 })] });
  const plan = planCelebration(a, null, 10);
  assert.equal(plan.earned?.total, 100);
  assert.equal(plan.earned?.welcome, true);
  assert.equal(earnedReason(plan.earned!, "en"), "Welcome to Laawol");
  assert.equal(planCelebration(a, plan.memory).earned, null);
});

test("new positive entries are summed; negatives and old ones are ignored", () => {
  const a = account({
    lifetime: 1340, level: "silver",
    entries: [
      entry({ id: "a", points: 200, createdAtMs: 300 }),
      entry({ id: "b", points: 40, createdAtMs: 200 }),
      entry({ id: "c", points: -90, createdAtMs: 250 }),
      entry({ id: "d", points: 500, createdAtMs: 100 }),
    ],
  });
  const plan = planCelebration(a, { lastEntryMs: 150, badgeIds: [] });
  assert.equal(plan.earned?.total, 240);
  assert.equal(plan.earned?.entries.length, 2);
  assert.equal(plan.memory.lastEntryMs, 300);
  assert.equal(earnedHeadline(240), "+240 points");
  assert.equal(earnedReason(plan.earned!, "en"), "From 2 new entries in your history");
  // 1340 - 240 = 1100 is already Silver: no level line.
  assert.equal(plan.earned?.levelReached, "");
  const second = planCelebration(a, plan.memory);
  assert.equal(second.earned, null);
});

test("a level change is named", () => {
  const a = account({ lifetime: 1040, level: "silver", entries: [entry({ points: 100, createdAtMs: 9 })] });
  const plan = planCelebration(a, { lastEntryMs: 1, badgeIds: [] });
  assert.equal(plan.earned?.levelReached, "silver");
  assert.equal(levelReachedText("silver"), "You reached Silver");
  assert.equal(levelReachedText("gold", "fr"), "Vous avez atteint le niveau Or");
  assert.equal(levelForLifetime(999), "bronze");
  assert.equal(levelForLifetime(5000), "gold");
});

test("a negative-only change celebrates nothing", () => {
  const a = account({ entries: [entry({ points: -40, createdAtMs: 500 })] });
  const plan = planCelebration(a, { lastEntryMs: 1, badgeIds: [] });
  assert.equal(plan.earned, null);
  assert.equal(plan.memory.lastEntryMs, 500);
});

test("each new badge is celebrated once", () => {
  const a = account({ badges: [{ id: "first_package", unlockedAtMs: 5 }, { id: "first_barrel", unlockedAtMs: 7 }, { id: "first_car", unlockedAtMs: 0 }] });
  const plan = planCelebration(a, { lastEntryMs: 0, badgeIds: ["first_package"] });
  assert.deepEqual(plan.badgeIds, ["first_barrel"]);
  assert.deepEqual(planCelebration(a, plan.memory).badgeIds, []);
  assert.equal(badgesUnlockedText(3), "3 of 8 badges unlocked");
});

test("celebration memory is read defensively", () => {
  assert.equal(parseCelebrationMemory(null), null);
  assert.equal(parseCelebrationMemory("{bad"), null);
  assert.deepEqual(parseCelebrationMemory('{"lastEntryMs":5,"badgeIds":["a",3]}'), { lastEntryMs: 5, badgeIds: ["a"] });
});

test("rating a delivered request package", () => {
  const base = { collection: "containerLines", key: "containerLines/L2", businessId: "B", source: "request", deliveredAtMs: 5 };
  assert.deepEqual(ratePackageTarget(base), { relatedId: "L2", businessId: "B" });
  assert.deepEqual(ratePackageTarget({ ...base, rootLineId: "L1" }), { relatedId: "L1", businessId: "B" });
  assert.ok(ratePackageTarget({ ...base, source: "card_order" }));
  assert.equal(ratePackageTarget({ ...base, source: "counter" }), null);
  assert.equal(ratePackageTarget({ ...base, deliveredAtMs: 0 }), null);
  assert.equal(ratePackageTarget({ ...base, collection: "parkedCars" }), null);
  assert.equal(ratePackageTarget({ ...base, businessId: "" }), null);
});

test("review answers and lines", () => {
  assert.equal(reviewPointsAwarded({ success: true, pointsAwarded: 25 }), 25);
  assert.equal(reviewPointsAwarded({ pointsAwarded: 0 }), 0);
  assert.equal(reviewPointsAwarded(null), 0);
  assert.equal(isAlreadyRatedError({ code: "functions/already-exists" }), true);
  assert.equal(isAlreadyRatedError({ code: "functions/permission-denied" }), false);
  assert.equal(reviewThanksText(25), "Thank you for rating this company. +25 points");
  assert.equal(reviewThanksText(0, "fr"), "Merci d'avoir donné votre avis.");
  assert.equal(historyLine(entry({ kind: "review", businessName: "Keren", points: 25 })), "Rated Keren");
  assert.equal(historyLine(entry({ kind: "review", businessName: "Keren" }), "fr"), "Avis sur Keren");
});

test("bonuses, invitedByName and the guest answer", () => {
  const a = parsePointsAccount({ enabled: true, invitedByName: " Aminata ", bonuses: { welcome: true, profile: true, junk: 1 } }) as PointsAccount;
  assert.deepEqual(a.bonuses, { welcome: true, firstPackage: false, profile: true });
  assert.equal(a.invitedByName, "Aminata");
  const older = parsePointsAccount({ enabled: true }) as PointsAccount;
  assert.deepEqual(older.bonuses, { welcome: false, firstPackage: false, profile: false });
  assert.equal(older.invitedByName, "");
  assert.equal(parsePointsAccount({ enabled: false }), null);
  assert.equal(invitedByText("Aminata"), "Invited by Aminata");
  assert.equal(invitedByText("Aminata", "fr"), "Invité par Aminata");
  assert.equal(invitedByText("  "), "");
});

test("1 point, never 1 points (English and French)", () => {
  assert.equal(pointsCountText(1), "1 point");
  assert.equal(pointsCountText(1, "fr"), "1 point");
  assert.equal(pointsCountText(0, "fr"), "0 point");
  assert.equal(pointsCountText(0), "0 points");
  assert.equal(pointsCountText(2, "fr"), "2 points");
  assert.equal(pointsWord(-1), "point");
  assert.equal(earnedHeadline(1), "+1 point");
  assert.equal(earnedHeadline(1, "fr"), "+1 point");
  assert.equal(progressText({ next: "silver", toNext: 1 }), "1 point from Silver");
  assert.equal(progressText({ next: "silver", toNext: 1 }, "fr"), "1 point avant Argent");
  assert.equal(progressText({ next: "silver", toNext: 2 }), "2 points from Silver");
  assert.equal(reviewThanksText(1), "Thank you for rating this company. +1 point");
  assert.equal(reviewThanksText(25, "fr"), "Merci d'avoir donné votre avis. +25 points Laawol");
});

test("a pasted invite link gives its code", () => {
  assert.equal(inviteCodeFromInput("AMINATA7"), "AMINATA7");
  assert.equal(inviteCodeFromInput("laawoldigital.com/i/AMINATA7"), "AMINATA7");
  assert.equal(inviteCodeFromInput(" https://laawoldigital.com/i/aminata7/ "), "AMINATA7");
  assert.equal(inviteCodeFromInput("https://laawoldigital.com/?invite=AMINATA7"), "AMINATA7");
  assert.equal(inviteCodeFromInput("Join me! laawoldigital.com/i/AMINATA7 thanks"), "AMINATA7");
  assert.equal(inviteCodeFromInput("laawoldigital.com/i/IT-K7M4P2"), "");
  assert.equal(inviteCodeFromInput("hello world"), "");
  assert.equal(inviteCodeFromInput(""), "");
});

test("a stored invite code: this session, under 30 days", () => {
  const now = 1_800_000_000_000;
  const raw = serializeStoredInvite("AMINATA7", now, "s1");
  assert.equal(readStoredInvite(raw, now + 1000, "s1"), "AMINATA7");
  assert.equal(readStoredInvite(raw, now + INVITE_CODE_MAX_AGE_MS - 1, "s1"), "AMINATA7");
  assert.equal(readStoredInvite(raw, now + INVITE_CODE_MAX_AGE_MS + 1, "s1"), "");
  assert.equal(readStoredInvite(raw, now + 1000, "other-session"), "");
  assert.equal(readStoredInvite(raw, now + 1000, ""), "");
  assert.equal(readStoredInvite("AMINATA7", now, "s1"), "");
  assert.equal(readStoredInvite("{broken", now, "s1"), "");
  assert.equal(readStoredInvite(null, now, "s1"), "");
});

test("only a final refusal removes a stored invite code", () => {
  assert.equal(isDefinitiveInviteRefusal({ message: "invite_own_code" }), true);
  assert.equal(isDefinitiveInviteRefusal({ message: "x", details: "invite_not_new" }), true);
  assert.equal(isDefinitiveInviteRefusal({ code: "functions/unavailable", message: "network" }), false);
  assert.equal(isDefinitiveInviteRefusal(null), false);
});

test("raw server or Firebase text never reaches the customer", () => {
  const raw = { code: "functions/failed-precondition", message: "Order is not delivered yet (containerLines/abc)" };
  for (const lang of ["en", "fr"] as const) {
    const text = friendlyErrorText(raw, lang);
    assert.ok(!text.includes("containerLines"));
  }
  assert.match(friendlyErrorText({ code: "functions/unauthenticated" }), /Sign in/);
  assert.match(friendlyErrorText({ code: "functions/unavailable" }, "fr"), /connexion/);
  assert.match(friendlyErrorText(new Error("Firebase: Error (auth/internal)")), /Something went wrong/);
  assert.match(friendlyErrorText(undefined, "fr"), /erreur/);
});

test("invite_phone_required is friendly and final", () => {
  const err = { code: "functions/failed-precondition", message: "invite_phone_required" };
  assert.equal(inviteErrorText(err), "First confirm your phone number. It is added to this same account, no need to sign out.");
  assert.match(inviteErrorText(err, "fr"), /numéro de téléphone/);
  assert.equal(isDefinitiveInviteRefusal(err), true);
});

test("an old welcome bonus is never cheered again on a new browser", () => {
  const a = account({ entries: [entry({ kind: "welcome", points: 100, createdAtMs: 10 })] });
  assert.equal(planCelebration(a, null, 10 + WELCOME_FRESH_MS + 1).earned, null);
  assert.equal(planCelebration(a, null, 10 + WELCOME_FRESH_MS).earned?.welcome, true);
  const undated = account({ entries: [entry({ kind: "welcome", points: 100, createdAtMs: 0 })] });
  assert.equal(planCelebration(undated, null, 1000).earned, null);
});
