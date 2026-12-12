"use strict";

/**
 * Laawol points (owner decisions 2026-12-11; design canvas
 * AtaWrpYvs8zgCbRMfioJCK).
 *
 * - 1 point for every $1 actually paid on a package booked through Laawol
 *   (app, website or Laawol's WhatsApp), counted once it is delivered AND
 *   fully paid. Changes later (refund, undo delivery, new price) move the
 *   points with them, with a history line.
 * - Bonuses: joining +100, first package +100, complete profile +50, a
 *   friend you invited gets their first package +200.
 * - Levels Bronze 0 / Silver 1,000 / Gold 5,000 / Diamond 15,000 on lifetime
 *   points. 8 badges, unlocked once.
 * - v1: earn and see only. Points have no cash value.
 *
 * Pure: no Firestore, no clock. index.js does the reads and writes.
 */

const POINTS = "pointsAccounts";
const ENTRIES = "entries";
const GROUPS = "pointsGroups";
const INVITES = "pointsInvites";
/** {enabled, launchAtMs}: off until launch day (decision 21). */
const CONFIG_DOC = "appConfig/points";

const BONUS = Object.freeze({
  WELCOME: 100,
  FIRST_PACKAGE: 100,
  PROFILE: 50,
  INVITE: 200,
  REVIEW: 25,
});

/** The friend's first package must be worth this many points (dollars)
 * before the inviter gets BONUS.INVITE (owner 2026-12-12: $25). */
const INVITE_MIN_POINTS = 25;

const LEVELS = Object.freeze([
  {id: "bronze", min: 0},
  {id: "silver", min: 1000},
  {id: "gold", min: 5000},
  {id: "diamond", min: 15000},
]);

const BADGES = Object.freeze([
  "first_package", "first_barrel", "first_car", "first_air",
  "both_ways", "packages_5", "packages_25", "invited_friend",
]);

/** History line kinds. Clients write the words in each language. */
const ENTRY = Object.freeze({
  WELCOME: "welcome",
  PROFILE: "profile",
  FIRST_PACKAGE: "first_package",
  PACKAGE: "package",
  INVITE: "invite",
  REVIEW: "review",
});

/** Why a package's points moved. */
const REASON = Object.freeze({
  DELIVERED: "delivered",
  PRICE_UP: "price_up",
  PRICE_DOWN: "price_down",
  PAYMENT_CANCELLED: "payment_cancelled",
  DELIVERY_UNDONE: "delivery_undone",
});

/** Line sources booked through Laawol (walk-ins are "counter"). */
const LAAWOL_SOURCES = Object.freeze(["request", "card_order"]);

const asRow = (v) => (v && typeof v === "object" ? v : {});
const text = (v, max = 200) =>
  (typeof v === "string" ? v.trim().slice(0, max) : "");
const cents = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * @param {*} value A Firestore Timestamp, millis, or nothing.
 * @return {number} Millis (0 when missing).
 */
function millis(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const row = asRow(value);
  if (typeof row.toMillis === "function") return Number(row.toMillis()) || 0;
  if (typeof row._seconds === "number") return row._seconds * 1000;
  if (typeof row.seconds === "number") return row.seconds * 1000;
  return 0;
}

/**
 * @param {object} config The appConfig/points doc.
 * @return {{enabled: boolean, launchAtMs: number}} The switch.
 */
function pointsConfig(config) {
  const row = asRow(config);
  const launchAtMs = Number(row.launchAtMs) || 0;
  return {enabled: row.enabled === true && launchAtMs > 0, launchAtMs};
}

/**
 * @param {number} lifetime Lifetime points.
 * @return {{level: string, min: number, next: string, nextMin: number,
 *   toNext: number, progress: number}} Where the person stands.
 */
function levelOf(lifetime) {
  const points = Math.max(0, Math.floor(Number(lifetime) || 0));
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (points >= LEVELS[i].min) index = i;
  }
  const here = LEVELS[index];
  const next = LEVELS[index + 1] || null;
  if (!next) {
    return {level: here.id, min: here.min, next: "", nextMin: 0, toNext: 0,
      progress: 1};
  }
  return {
    level: here.id, min: here.min, next: next.id, nextMin: next.min,
    toNext: next.min - points,
    progress: (points - here.min) / (next.min - here.min),
  };
}

/**
 * @param {object} line A containerLines doc.
 * @return {boolean} Booked through Laawol (not a walk-in).
 */
function isLaawolBooked(line) {
  const row = asRow(line);
  return LAAWOL_SOURCES.includes(text(row.source, 40)) &&
    Boolean(text(row.requestId, 128));
}

/**
 * @param {object} line A line.
 * @param {string} id Its id.
 * @return {string} Its group's root (payments live on the root).
 */
function rootOf(line, id) {
  return text(asRow(line).rootLineId, 200) || text(id, 200);
}

/**
 * What a package (one line, or a split group) is worth now.
 *
 * Points = whole dollars of the delivered lines' prices, only once the whole
 * group is paid in full, and never more than what was paid.
 *
 * @param {Array<{id: string, line: object}>} entries The group's lines.
 * @param {string} rootId The root.
 * @return {{points: number, paid: boolean, delivered: boolean,
 *   deliveredMs: number, facts: object}} The target and what it is.
 */
function groupTarget(entries, rootId) {
  const rows = (Array.isArray(entries) ? entries : [])
      .map((e) => ({id: text(asRow(e).id, 200), line: asRow(asRow(e).line)}))
      .filter((e) => e.id && rootOf(e.line, e.id) === rootId &&
        e.line.removed !== true && e.line.deleted !== true);
  const seen = new Set();
  let total = 0;
  let paidCents = 0;
  let deliveredPrice = 0;
  let deliveredMs = 0;
  let anyDelivered = false;
  const facts = {barrel: false, car: false, air: false, destination: ""};
  for (const {id, line} of rows) {
    if (seen.has(id)) continue;
    seen.add(id);
    const price = cents(line.priceCents);
    total += price;
    if (id === rootId) paidCents = cents(line.paidCents);
    const at = millis(line.deliveredAt);
    if (at > 0) {
      anyDelivered = true;
      deliveredPrice += price;
      deliveredMs = Math.max(deliveredMs, at);
    }
    const kind = text(line.kind, 20);
    const pieces = Array.isArray(line.pieces) ? line.pieces : [];
    if (kind === "barrels" || pieces.some((p) => asRow(p).kind === "barrel")) {
      facts.barrel = true;
    }
    if (kind === "car") facts.car = true;
    if (text(line.shipMode, 10) === "air") facts.air = true;
    if (!facts.destination) {
      facts.destination = text(line.destinationCountryId, 60).toUpperCase();
    }
  }
  const paid = total > 0 && paidCents >= total;
  const worth = Math.floor(Math.min(deliveredPrice, paidCents) / 100);
  const points = paid && anyDelivered ? worth : 0;
  return {points, paid, delivered: anyDelivered, deliveredMs, facts, worth};
}

/**
 * What the package should hold now, given what it holds (decision 8): a
 * balance still owed adds nothing, but takes away only what is no longer
 * paid (a price raised after delivery keeps the earned points).
 *
 * @param {object} target groupTarget().
 * @param {number} prev Points the package holds.
 * @return {object} The target with `points` settled.
 */
function settledTarget(target, prev) {
  const before = Math.max(0, Number(prev) || 0);
  if (!target.delivered || target.paid) return target;
  return {...target, points: Math.min(before, Number(target.worth) || 0)};
}

/**
 * Why the points of a package moved from `before` to `after`.
 *
 * @param {object} prev The group state before ({points, paid, delivered}).
 * @param {object} next The target now.
 * @return {string} A REASON.
 */
function reasonFor(prev, next) {
  const before = Number(prev?.points) || 0;
  if (before === 0) return REASON.DELIVERED;
  if (next.points > before) return REASON.PRICE_UP;
  if (!next.delivered) return REASON.DELIVERY_UNDONE;
  return next.paid ? REASON.PRICE_DOWN : REASON.PAYMENT_CANCELLED;
}

/**
 * @param {object} facts Account facts {packages, barrel, car, air, toAfrica,
 *   toUs, invited}.
 * @return {string[]} The badges those facts earn.
 */
function badgesFor(facts) {
  const f = asRow(facts);
  const packages = Number(f.packages) || 0;
  const out = [];
  if (packages >= 1) out.push("first_package");
  if (f.barrel) out.push("first_barrel");
  if (f.car) out.push("first_car");
  if (f.air) out.push("first_air");
  if (f.toAfrica && f.toUs) out.push("both_ways");
  if (packages >= 5) out.push("packages_5");
  if (packages >= 25) out.push("packages_25");
  if (f.invited) out.push("invited_friend");
  return out;
}

/**
 * Account facts after a package first counts.
 *
 * @param {object} facts Before.
 * @param {object} groupFacts groupTarget().facts.
 * @return {object} After.
 */
function factsWithPackage(facts, groupFacts) {
  const f = {...asRow(facts)};
  const g = asRow(groupFacts);
  f.packages = (Number(f.packages) || 0) + 1;
  if (g.barrel) f.barrel = true;
  if (g.car) f.car = true;
  if (g.air) f.air = true;
  if (g.destination === "US") f.toUs = true;
  else if (g.destination) f.toAfrica = true;
  return f;
}

/**
 * The badges in `after` not yet unlocked.
 *
 * @param {object} unlocked {badgeId: ms}.
 * @param {object} facts Facts now.
 * @return {string[]} New badges.
 */
function newBadges(unlocked, facts) {
  const have = asRow(unlocked);
  return badgesFor(facts).filter((id) => !have[id]);
}

/**
 * @param {object} user A users doc.
 * @return {boolean} Name and home country filled in, and a way to reach
 *   them: an email or a verified phone (owner 2026-12-12; phone sign-in
 *   customers have no email).
 */
function profileComplete(user) {
  const u = asRow(user);
  const reachable = Boolean(text(u.email, 200)) || u.phoneVerified === true;
  return Boolean(text(u.fullName, 120) &&
    /^[A-Z]{2}$/.test(text(u.homeCountryId, 4)) && reachable);
}

/**
 * An invite code from a name: letters of the first name (A-Z, up to 8) and
 * a number. `n` makes the next try when the code is taken.
 *
 * @param {string} name The person's name.
 * @param {number} n Try number (0, 1, ...).
 * @param {number} salt A number from the uid (stable per person).
 * @return {string} e.g. "AMINATA7".
 */
function inviteCodeFor(name, n, salt) {
  const first = String(name || "").normalize("NFD")
      .replace(/[̀-ͯ]/g, "").toUpperCase()
      .replace(/[^A-Z ]/g, "").trim().split(/\s+/)[0] || "LAAWOL";
  const letters = first.slice(0, 8).padEnd(3, "X");
  const number = 2 + ((Math.abs(Number(salt) || 0) + n * 7) % (n < 3 ? 8 :
    9000));
  return `${letters}${number}`;
}

/**
 * @param {string} uid A uid.
 * @return {number} A stable small number from it.
 */
function uidSalt(uid) {
  let h = 0;
  for (const c of String(uid || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * @param {*} code What someone typed or the link carried.
 * @return {string} The code as stored ("" when it cannot be one).
 */
function normalizeInviteCode(code) {
  const clean = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z]{3,8}[0-9]{1,4}$/.test(clean) ? clean : "";
}

/**
 * The account as clients see it.
 *
 * @param {object} account pointsAccounts doc.
 * @param {object[]} entries History, newest first.
 * @return {object} The view.
 */
function accountView(account, entries) {
  const a = asRow(account);
  const lifetime = Math.max(0, Number(a.lifetime) || 0);
  return {
    enabled: true,
    lifetime,
    available: Math.max(0, Number(a.available) || 0),
    ...levelOf(lifetime),
    badges: BADGES.map((id) => ({id,
      unlockedAtMs: millis(asRow(a.badges)[id]) || 0})),
    packages: Number(asRow(a.facts).packages) || 0,
    inviteCode: text(a.inviteCode, 20),
    // Which one-time bonuses were given (for "Ways to earn" done marks;
    // the history list is cut to the newest rows).
    bonuses: {welcome: true, firstPackage: a.firstPackageBonus === true,
      profile: a.profileBonus === true},
    entries: (Array.isArray(entries) ? entries : []).map((e) => {
      const row = asRow(e);
      return {
        id: text(row.id, 200),
        kind: text(row.kind, 30),
        reason: text(row.reason, 30),
        points: Number(row.points) || 0,
        code: text(row.code, 40),
        businessName: text(row.businessName, 120),
        friendName: text(row.friendName, 120),
        createdAtMs: millis(row.createdAt) || Number(row.createdAtMs) || 0,
      };
    }),
  };
}

/**
 * The push after points move ("+240 points").
 *
 * @param {object} args {points, code, reason, level (new level or ""),
 *   kind, lang}.
 * @return {{title: string, body: string}} Words.
 */
function pointsPushText({points, code, reason, level, kind, lang}) {
  const fr = lang === "fr";
  const n = Math.abs(Number(points) || 0);
  const num = n.toLocaleString(fr ? "fr-FR" : "en-US").replace(/\u202f/g,
      " ");
  const sign = points < 0 ? "\u2212" : "+";
  const title = `${sign}${num} points`;
  const levelName = {
    bronze: "Bronze", silver: fr ? "Argent" : "Silver", gold: fr ? "Or" :
      "Gold", diamond: fr ? "Diamant" : "Diamond"}[level] || "";
  let body;
  if (kind === ENTRY.INVITE) {
    body = fr ? "Votre ami a reçu son premier colis." :
      "Your friend got their first package.";
  } else if (reason === REASON.DELIVERED) {
    body = fr ? `Le colis ${code} a été livré.` :
      `Package ${code} was delivered.`;
  } else if (points < 0) {
    body = fr ? `Changement sur le colis ${code}.` :
      `Change on package ${code}.`;
  } else {
    body = fr ? `Prix mis à jour sur le colis ${code}.` :
      `Price updated on package ${code}.`;
  }
  if (levelName) {
    body += fr ? ` Vous passez au niveau ${levelName}.` :
      ` You reached ${levelName}.`;
  }
  return {title, body};
}

/**
 * Starts an account inside a transaction when there is none: joining +100
 * and nothing else. The caller reads `account` in the same transaction.
 *
 * @param {object} tx Transaction.
 * @param {object} db Firestore.
 * @param {object} FieldValue Firestore FieldValue (serverTimestamp).
 * @param {string} uid The person.
 * @param {object|null} account The account read in this transaction.
 * @return {object} The account as it will be after this transaction.
 */
function startAccountInTx(tx, db, FieldValue, uid, account) {
  if (account) return {...account};
  const ref = db.collection(POINTS).doc(uid);
  const next = {uid, lifetime: BONUS.WELCOME, available: BONUS.WELCOME,
    badges: {}, facts: {packages: 0}, profileBonus: false,
    createdAt: FieldValue.serverTimestamp()};
  tx.set(ref, next);
  tx.set(ref.collection(ENTRIES).doc("welcome"), {
    kind: ENTRY.WELCOME, points: BONUS.WELCOME,
    createdAt: FieldValue.serverTimestamp()});
  return next;
}

/**
 * The +25 for rating a delivered package, written inside the same
 * transaction as the review itself, so a review is never saved without its
 * award (a failed award rolls the review back and the customer retries) and
 * a retried call never pays twice (the history line `review_<lineId>` is
 * the once-only marker).
 *
 * All reads must already be done: `account`, `entryExists` and the user
 * come from tx.get() calls made before the first write.
 *
 * @param {object} tx Transaction.
 * @param {object} db Firestore.
 * @param {object} FieldValue Firestore FieldValue.
 * @param {object} args {uid, lineId, businessName, account (data or null),
 *   entryExists}.
 * @return {number} Points given (0 when already given).
 */
function awardReviewInTx(tx, db, FieldValue, {uid, lineId, businessName,
  account, entryExists}) {
  if (entryExists) return 0;
  const ref = db.collection(POINTS).doc(uid);
  const current = startAccountInTx(tx, db, FieldValue, uid, account || null);
  const now = FieldValue.serverTimestamp();
  tx.set(ref, {
    lifetime: (Number(current.lifetime) || 0) + BONUS.REVIEW,
    available: (Number(current.available) || 0) + BONUS.REVIEW,
    updatedAt: now}, {merge: true});
  tx.set(ref.collection(ENTRIES).doc(`review_${lineId}`), {
    kind: ENTRY.REVIEW, points: BONUS.REVIEW, businessName, createdAt: now});
  return BONUS.REVIEW;
}

/**
 * A package whose root line was hard-deleted: take back what it earned,
 * the way a refund or an undone delivery does. Idempotent: the group
 * remembers it holds 0 afterwards, so a rerun moves nothing.
 *
 * @param {object} db Firestore.
 * @param {object} FieldValue Firestore FieldValue.
 * @param {object} args {businessId, rootId, code (tracking code of the
 *   deleted line, for the history line)}.
 * @return {Promise<object|null>} {uid, add (negative), code, reason,
 *   level: "", lang} for the push, or null when nothing was held.
 */
async function reverseDeletedPackage(db, FieldValue, {businessId, rootId,
  code}) {
  const groupRef = db.collection(GROUPS).doc(`${businessId}_${rootId}`);
  return db.runTransaction(async (tx) => {
    const groupSnap = await tx.get(groupRef);
    const group = groupSnap.exists ? asRow(groupSnap.data()) : null;
    const prev = Math.max(0, Number(group?.points) || 0);
    const uid = text(group?.uid, 200);
    if (!group || group.preLaunch || prev === 0 || !uid) return null;
    const accountRef = db.collection(POINTS).doc(uid);
    const [accountSnap, userSnap] = await Promise.all([tx.get(accountRef),
      tx.get(db.collection("users").doc(uid))]);
    const now = FieldValue.serverTimestamp();
    const account = accountSnap.exists ? asRow(accountSnap.data()) : {};
    tx.set(accountRef, {
      lifetime: Math.max(0, (Number(account.lifetime) || 0) - prev),
      available: Math.max(0, (Number(account.available) || 0) - prev),
      updatedAt: now}, {merge: true});
    tx.set(accountRef.collection(ENTRIES).doc(), {
      kind: ENTRY.PACKAGE, reason: REASON.DELIVERY_UNDONE, points: -prev,
      code: text(code, 40), createdAt: now, order: 0});
    tx.set(groupRef, {points: 0, updatedAt: now, deletedRoot: true},
        {merge: true});
    const user = userSnap.exists ? asRow(userSnap.data()) : {};
    return {uid, add: -prev, code: text(code, 40),
      reason: REASON.DELIVERY_UNDONE, inviter: "", level: "",
      lang: text(user.preferredLanguage || "en", 2)};
  });
}

module.exports = {
  INVITE_MIN_POINTS,
  startAccountInTx, awardReviewInTx, reverseDeletedPackage,
  POINTS, ENTRIES, GROUPS, INVITES, CONFIG_DOC,
  BONUS, LEVELS, BADGES, ENTRY, REASON, LAAWOL_SOURCES,
  millis, pointsConfig, levelOf, isLaawolBooked, rootOf, groupTarget,
  settledTarget, reasonFor, badgesFor, factsWithPackage, newBadges,
  profileComplete,
  inviteCodeFor, uidSalt, normalizeInviteCode, accountView,
  pointsPushText,
};
