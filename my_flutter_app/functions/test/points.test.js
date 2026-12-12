"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const points = require("../points");

const line = (over) => ({source: "request", requestId: "rq1",
  priceCents: 24000, paidCents: 0, kind: "barrels",
  destinationCountryId: "GN", ...over});

describe("points: which packages earn", () => {
  it("only Laawol-booked lines with a request", () => {
    assert.equal(points.isLaawolBooked(line()), true);
    assert.equal(points.isLaawolBooked(line({source: "card_order"})), true);
    assert.equal(points.isLaawolBooked(line({source: "counter"})), false);
    assert.equal(points.isLaawolBooked(line({requestId: ""})), false);
  });
});

describe("points: package target", () => {
  it("earns only when delivered and fully paid, $1 = 1 point", () => {
    const g = (l) => points.groupTarget([{id: "a", line: l}], "a");
    assert.equal(g(line({paidCents: 24000})).points, 0);
    assert.equal(g(line({deliveredAt: 5})).points, 0);
    assert.equal(g(line({deliveredAt: 5, paidCents: 23999})).points, 0);
    assert.equal(g(line({deliveredAt: 5, paidCents: 24050})).points, 240);
  });

  it("split package: payments on the root, points on delivered parts", () => {
    const entries = [
      {id: "a", line: line({paidCents: 30000, deliveredAt: 9,
        priceCents: 20000})},
      {id: "b", line: line({rootLineId: "a", priceCents: 10000})},
    ];
    const t = points.groupTarget(entries, "a");
    assert.equal(t.paid, true);
    assert.equal(t.points, 200);
  });

  it("price raised after delivery keeps what was earned", () => {
    const t = points.groupTarget([{id: "a", line: line({deliveredAt: 5,
      priceCents: 30000, paidCents: 24000})}], "a");
    assert.equal(t.points, 0);
    assert.equal(points.settledTarget(t, 240).points, 240);
  });

  it("a refund takes points off; undoing delivery takes all", () => {
    const refunded = points.groupTarget([{id: "a", line: line({
      deliveredAt: 5, paidCents: 10000})}], "a");
    const settled = points.settledTarget(refunded, 240);
    assert.equal(settled.points, 100);
    assert.equal(points.reasonFor({points: 240}, settled),
        points.REASON.PAYMENT_CANCELLED);
    const undone = points.groupTarget([{id: "a", line: line({
      paidCents: 24000})}], "a");
    assert.equal(points.settledTarget(undone, 240).points, 0);
    assert.equal(points.reasonFor({points: 240}, undone),
        points.REASON.DELIVERY_UNDONE);
  });

  it("names the reason", () => {
    assert.equal(points.reasonFor({points: 0}, {points: 240}),
        points.REASON.DELIVERED);
    assert.equal(points.reasonFor({points: 240},
        {points: 300, delivered: true, paid: true}), points.REASON.PRICE_UP);
    assert.equal(points.reasonFor({points: 240},
        {points: 200, delivered: true, paid: true}),
    points.REASON.PRICE_DOWN);
  });

  it("reads what the package was", () => {
    const t = points.groupTarget([{id: "a", line: line({shipMode: "air",
      pieces: [{kind: "box"}], kind: "other",
      destinationCountryId: "us"})}], "a");
    assert.deepEqual(t.facts, {barrel: false, car: false, air: true,
      destination: "US"});
  });
});

describe("points: levels and badges", () => {
  it("levels on lifetime points", () => {
    assert.equal(points.levelOf(0).level, "bronze");
    assert.equal(points.levelOf(999).toNext, 1);
    assert.equal(points.levelOf(1340).level, "silver");
    assert.equal(points.levelOf(1340).toNext, 3660);
    assert.equal(points.levelOf(5000).level, "gold");
    const top = points.levelOf(20000);
    assert.equal(top.level, "diamond");
    assert.equal(top.next, "");
    assert.equal(top.progress, 1);
  });

  it("badges unlock once from facts", () => {
    let facts = {};
    facts = points.factsWithPackage(facts, {barrel: true,
      destination: "GN"});
    assert.deepEqual(points.newBadges({}, facts),
        ["first_package", "first_barrel"]);
    facts = points.factsWithPackage(facts, {air: true, destination: "US"});
    const fresh = points.newBadges({first_package: 1, first_barrel: 1},
        facts);
    assert.deepEqual(fresh, ["first_air", "both_ways"]);
    for (let i = 0; i < 3; i++) facts = points.factsWithPackage(facts, {});
    assert.ok(points.badgesFor(facts).includes("packages_5"));
    assert.ok(!points.badgesFor(facts).includes("packages_25"));
  });

  it("profile needs name, home country and an email or verified phone",
      () => {
        assert.equal(points.profileComplete({fullName: "A", email: "a@b.c",
          homeCountryId: "GN"}), true);
        assert.equal(points.profileComplete({fullName: "A",
          phoneVerified: true, homeCountryId: "SN"}), true);
        // Unverified phone only: not reachable.
        assert.equal(points.profileComplete({fullName: "A", phone: "+1 2",
          homeCountryId: "SN"}), false);
        assert.equal(points.profileComplete({fullName: "A", email: "a@b.c"}),
            false);
        assert.equal(points.profileComplete({fullName: "A", email: "a@b.c",
          homeCountryId: "Guinea"}), false);
        assert.equal(points.profileComplete({email: "a@b.c",
          homeCountryId: "GN"}), false);
      });

  it("view says which one-time bonuses were given", () => {
    const v = points.accountView({firstPackageBonus: true}, []);
    assert.deepEqual(v.bonuses, {welcome: true, firstPackage: true,
      profile: false});
  });
});

describe("points: invites and words", () => {
  it("codes from names, accepted when typed loosely", () => {
    const code = points.inviteCodeFor("Aïssatou Sow", 0, 12345);
    assert.match(code, /^AISSATOU[0-9]+$/);
    assert.equal(points.normalizeInviteCode(` ${code.toLowerCase()} `),
        code);
    assert.equal(points.normalizeInviteCode("x"), "");
    assert.notEqual(points.inviteCodeFor("Ali", 0, 7),
        points.inviteCodeFor("Ali", 1, 7));
    assert.match(points.inviteCodeFor("", 0, 1), /^LAAWOL/);
  });

  it("push words in both languages", () => {
    const en = points.pointsPushText({points: 1240, code: "RQ-7K2P",
      reason: "delivered", level: "silver", lang: "en"});
    assert.equal(en.title, "+1,240 points");
    assert.match(en.body, /RQ-7K2P was delivered\. You reached Silver\./);
    const fr = points.pointsPushText({points: -240, code: "RQ-7K2P",
      reason: "payment_cancelled", lang: "fr"});
    assert.equal(fr.title, "−240 points");
    assert.match(fr.body, /colis RQ-7K2P/);
  });

  it("config is off until enabled with a launch time", () => {
    assert.equal(points.pointsConfig({enabled: true}).enabled, false);
    assert.equal(points.pointsConfig({enabled: true, launchAtMs: 1})
        .enabled, true);
    assert.equal(points.pointsConfig(null).enabled, false);
  });
});

describe("points: rating a Laawol package", () => {
  const review = require("../business_review");
  it("a package can be reviewed once delivered", () => {
    assert.equal(review.ORDER_TYPE_BY_COLLECTION.containerLines, "package");
    assert.equal(review.normalizeOrderStatus(review.statusFieldsByCollection(
        {deliveredAt: 5}, "containerLines")), "completed");
    assert.equal(review.normalizeOrderStatus(review.statusFieldsByCollection(
        {}, "containerLines")), "pending");
    assert.equal(points.BONUS.REVIEW, 25);
    assert.equal(points.ENTRY.REVIEW, "review");
  });
});
