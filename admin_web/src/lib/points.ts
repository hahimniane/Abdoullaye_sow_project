/**
 * Laawol points (customer side): the shapes the `getMyPoints` callable
 * answers with and the pure text builders the Points screen shows. Dynamic
 * lines take the language explicitly so they stay testable; static copy goes
 * through french-dom.ts like the rest of the console.
 */

export type PointsLevel = "bronze" | "silver" | "gold" | "diamond";
export type PointsLang = "en" | "fr";

export type PointsBadge = { id: string; unlockedAtMs: number };

export type PointsEntry = {
  id: string;
  kind: string;
  reason: string;
  points: number;
  code: string;
  businessName: string;
  friendName: string;
  createdAtMs: number;
};

export type PointsBonuses = { welcome: boolean; firstPackage: boolean; profile: boolean };

export type PointsAccount = {
  enabled: true;
  lifetime: number;
  available: number;
  level: PointsLevel;
  min: number;
  next: PointsLevel | "";
  nextMin: number;
  toNext: number;
  progress: number;
  packages: number;
  inviteCode: string;
  inviteUrl: string;
  invitedBy: boolean;
  /** Who invited this customer; "" when unknown or nobody. */
  invitedByName: string;
  canUseInviteCode: boolean;
  /** Which one-time bonuses were earned already (an older server sends none: all false). */
  bonuses: PointsBonuses;
  badges: PointsBadge[];
  entries: PointsEntry[];
};

export const INVITE_CODE_STORAGE_KEY = "laawol.inviteCode";

export const POINTS_LEVELS: ReadonlyArray<{ id: PointsLevel; min: number }> = [
  { id: "bronze", min: 0 },
  { id: "silver", min: 1000 },
  { id: "gold", min: 5000 },
  { id: "diamond", min: 15000 },
];

const LEVEL_NAMES: Record<PointsLevel, Record<PointsLang, string>> = {
  bronze: { en: "Bronze", fr: "Bronze" },
  silver: { en: "Silver", fr: "Argent" },
  gold: { en: "Gold", fr: "Or" },
  diamond: { en: "Diamond", fr: "Diamant" },
};

export const BADGE_IDS = [
  "first_package",
  "first_barrel",
  "first_car",
  "first_air",
  "both_ways",
  "packages_5",
  "packages_25",
  "invited_friend",
] as const;

const BADGE_NAMES: Record<string, Record<PointsLang, string>> = {
  first_package: { en: "First package", fr: "Premier colis" },
  first_barrel: { en: "First barrel", fr: "Premier baril" },
  first_car: { en: "First car", fr: "Première voiture" },
  first_air: { en: "First air shipment", fr: "Premier envoi par avion" },
  both_ways: { en: "Both ways", fr: "Dans les deux sens" },
  packages_5: { en: "5 packages", fr: "5 colis" },
  packages_25: { en: "25 packages", fr: "25 colis" },
  invited_friend: { en: "Invited a friend", fr: "Ami invité" },
};

function num(value: unknown, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function str(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isLevel(value: unknown): value is PointsLevel {
  return value === "bronze" || value === "silver" || value === "gold" || value === "diamond";
}

function parseBonuses(value: unknown): PointsBonuses {
  const b = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return { welcome: b.welcome === true, firstPackage: b.firstPackage === true, profile: b.profile === true };
}

/** "point" or "points": English only 1 is singular; French 0 and 1 are. */
export function pointsWord(value: number, lang: PointsLang = "en") {
  const n = Math.abs(Math.round(num(value)));
  return (lang === "fr" ? n < 2 : n === 1) ? "point" : "points";
}

/** "Invited by Aminata"; "" when the name is not known. */
export function invitedByText(name: string, lang: PointsLang = "en") {
  const who = String(name ?? "").trim();
  if (!who) return "";
  return lang === "fr" ? `Invité par ${who}` : `Invited by ${who}`;
}

/** Reads the callable's answer. null means "show nothing about points". */
export function parsePointsAccount(data: unknown): PointsAccount | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.enabled !== true) return null;
  const level: PointsLevel = isLevel(d.level) ? d.level : "bronze";
  const badges = Array.isArray(d.badges) ? d.badges : [];
  const entries = Array.isArray(d.entries) ? d.entries : [];
  return {
    enabled: true,
    lifetime: Math.max(0, num(d.lifetime)),
    available: Math.max(0, num(d.available)),
    level,
    min: num(d.min),
    next: isLevel(d.next) ? d.next : "",
    nextMin: num(d.nextMin),
    toNext: Math.max(0, num(d.toNext)),
    progress: Math.min(1, Math.max(0, num(d.progress))),
    packages: Math.max(0, num(d.packages)),
    inviteCode: str(d.inviteCode),
    inviteUrl: str(d.inviteUrl),
    invitedBy: d.invitedBy === true,
    invitedByName: str(d.invitedByName).trim().slice(0, 80),
    bonuses: parseBonuses(d.bonuses),
    canUseInviteCode: d.canUseInviteCode === true,
    badges: badges.map((raw) => {
      const b = (raw ?? {}) as Record<string, unknown>;
      return { id: str(b.id), unlockedAtMs: Math.max(0, num(b.unlockedAtMs)) };
    }),
    entries: entries.map((raw) => {
      const e = (raw ?? {}) as Record<string, unknown>;
      return {
        id: str(e.id),
        kind: str(e.kind),
        reason: str(e.reason),
        points: num(e.points),
        code: str(e.code),
        businessName: str(e.businessName),
        friendName: str(e.friendName),
        createdAtMs: Math.max(0, num(e.createdAtMs)),
      };
    }),
  };
}

/** 1340 -> "1,340" (French: "1 340"). */
export function formatPoints(value: number, lang: PointsLang = "en") {
  const n = Math.round(num(value));
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US").format(n);
}

export function levelName(level: PointsLevel, lang: PointsLang = "en") {
  return LEVEL_NAMES[level]?.[lang] ?? "";
}

export function badgeName(id: string, lang: PointsLang = "en") {
  return BADGE_NAMES[id]?.[lang] ?? id;
}

/** "+120" / "-30" (a true minus sign). */
export function signedPoints(points: number, lang: PointsLang = "en") {
  const n = Math.round(num(points));
  if (n < 0) return `−${formatPoints(-n, lang)}`;
  return `+${formatPoints(n, lang)}`;
}

/** "240 points from Silver"; at the top level: "You reached the top level". */
export function progressText(account: Pick<PointsAccount, "next" | "toNext">, lang: PointsLang = "en") {
  if (!account.next) {
    return lang === "fr" ? "Vous avez atteint le niveau le plus élevé" : "You reached the top level";
  }
  const count = formatPoints(account.toNext, lang);
  const next = levelName(account.next, lang);
  if (lang === "fr") {
    return `${count} ${pointsWord(account.toNext, lang)} avant ${next}`;
  }
  return `${count} ${pointsWord(account.toNext, lang)} from ${next}`;
}

/** "Silver · 1,340 points" style headline pieces. */
export function pointsCountText(value: number, lang: PointsLang = "en") {
  const n = Math.round(num(value));
  return `${formatPoints(n, lang)} ${pointsWord(n, lang)}`;
}

/** The history line for one entry. */
export function historyLine(entry: PointsEntry, lang: PointsLang = "en") {
  const fr = lang === "fr";
  const biz = entry.businessName;
  switch (entry.kind) {
    case "welcome":
      return fr ? "Bienvenue chez Laawol" : "Welcome to Laawol";
    case "profile":
      return fr ? "Profil complété" : "Profile completed";
    case "first_package":
      return biz
        ? fr ? `Bonus premier colis · ${biz}` : `First package bonus · ${biz}`
        : fr ? "Bonus premier colis" : "First package bonus";
    case "review":
      return biz
        ? fr ? `Avis sur ${biz}` : `Rated ${biz}`
        : fr ? "Avis donné" : "Rated a company";
    case "invite": {
      const friend = entry.friendName;
      if (friend) {
        return fr
          ? `${friend} a reçu son premier colis`
          : `${friend} got their first package`;
      }
      return fr ? "Un ami invité a reçu son premier colis" : "A friend you invited got their first package";
    }
    case "package": {
      const where = biz ? ` · ${biz}` : "";
      switch (entry.reason) {
        case "price_up":
          return (fr ? "Le prix a augmenté" : "Price went up") + where;
        case "price_down":
          return (fr ? "Le prix a baissé" : "Price went down") + where;
        case "payment_cancelled":
          return (fr ? "Paiement annulé" : "Payment cancelled") + where;
        case "delivery_undone":
          return (fr ? "Livraison annulée" : "Delivery undone") + where;
        default:
          return (fr ? "Colis livré" : "Package delivered") + where;
      }
    }
    default:
      return fr ? "Points Laawol" : "Laawol points";
  }
}

/** The WhatsApp share link for an invite. */
export function inviteWhatsAppHref(account: Pick<PointsAccount, "inviteUrl" | "inviteCode">, lang: PointsLang = "en") {
  const link = account.inviteUrl || "";
  const body = lang === "fr"
    ? `Rejoins-moi sur Laawol pour envoyer des colis et gagner des points Laawol. Mon code : ${account.inviteCode}. ${link}`
    : `Join me on Laawol to send packages and earn Laawol points. My code: ${account.inviteCode}. ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(body.trim())}`;
}

/** The link as people read it: no scheme. */
export function inviteLinkLabel(inviteUrl: string) {
  return String(inviteUrl ?? "").replace(/^https?:\/\//, "");
}

/** An invite code from a link path or typed text; "" when it cannot be one. */
export function normalizeInviteCode(value: unknown) {
  const clean = String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z]{3,8}[0-9]{1,4}$/.test(clean) ? clean : "";
}

/**
 * A code typed or pasted: the bare code, `laawoldigital.com/i/AMINATA7`, a
 * full https link, or a `?invite=AMINATA7` link. "" when none is found.
 */
export function inviteCodeFromInput(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const path = /\/i\/([A-Za-z]{3,8}[0-9]{1,4})(?![A-Za-z0-9-])/.exec(text);
  if (path) return normalizeInviteCode(path[1]);
  const query = /[?&]invite=([A-Za-z]{3,8}[0-9]{1,4})(?![A-Za-z0-9])/.exec(text);
  if (query) return normalizeInviteCode(query[1]);
  return normalizeInviteCode(text);
}

/** How long a code kept from a friend's link stays usable. */
export const INVITE_CODE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** What goes in storage when a friend's link is opened: the code, when, and which browser session opened it. */
export function serializeStoredInvite(code: string, nowMs: number, sessionId: string) {
  return JSON.stringify({ code, at: Math.round(nowMs), session: sessionId });
}

/**
 * The code to try after sign-in, or "". Ignored when it is older than 30
 * days, when it was not left by this browser session (a code left in a shared
 * browser by an earlier visitor), or when it is unreadable (an older bare
 * code has no timestamp, so it is dropped).
 */
export function readStoredInvite(raw: unknown, nowMs: number, sessionId: string) {
  if (typeof raw !== "string" || !raw) return "";
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    const at = Number(d?.at);
    if (!d || typeof d !== "object" || !Number.isFinite(at)) return "";
    if (nowMs - at > INVITE_CODE_MAX_AGE_MS || at - nowMs > 60_000) return "";
    if (!sessionId || d.session !== sessionId) return "";
    return normalizeInviteCode(d.code);
  } catch {
    return "";
  }
}

/** True when the server's answer to using a code is final (it will never work), so the stored code can go. */
export function isDefinitiveInviteRefusal(error: unknown) {
  const raw = typeof error === "object" && error !== null
    ? `${(error as { message?: unknown }).message ?? ""} ${JSON.stringify((error as { details?: unknown }).details ?? "")}`
    : String(error ?? "");
  return /invite_[a-z_]+/.test(raw);
}

/** The code in `/i/AMINATA7` ("" for an item tag like `/i/IT-K7M4P2` or anything else). */
export function inviteCodeFromPath(pathname: string) {
  const match = /^\/i\/([A-Za-z]{3,8}[0-9]{1,4})\/?$/.exec(String(pathname ?? ""));
  return match ? normalizeInviteCode(match[1]) : "";
}

const INVITE_ERRORS: Record<string, Record<PointsLang, string>> = {
  invite_code_invalid: { en: "That code is not right. Check it and try again.", fr: "Ce code n'est pas valide. Vérifiez-le et réessayez." },
  invite_own_code: { en: "That is your own code.", fr: "C'est votre propre code." },
  invite_already_set: { en: "You already used an invite code.", fr: "Vous avez déjà utilisé un code d'invitation." },
  invite_phone_required: { en: "First confirm your phone number. It is added to this same account, no need to sign out.", fr: "Confirmez d'abord votre numéro de téléphone. Il est ajouté à ce même compte, inutile de vous déconnecter." },
  invite_not_new: { en: "Invite codes are for new customers, before a first package.", fr: "Les codes d'invitation sont pour les nouveaux clients, avant un premier colis." },
};

/** What to tell the person when the invite code is refused. */
export function inviteErrorText(error: unknown, lang: PointsLang = "en") {
  const raw = typeof error === "object" && error !== null
    ? `${(error as { message?: unknown }).message ?? ""} ${(error as { details?: unknown }).details ?? ""}`
    : String(error ?? "");
  for (const key of Object.keys(INVITE_ERRORS)) {
    if (raw.includes(key)) return INVITE_ERRORS[key][lang];
  }
  return lang === "fr" ? "Nous n'avons pas pu utiliser ce code. Réessayez." : "We could not use that code. Try again.";
}

const FRIENDLY_ERRORS: Record<string, Record<PointsLang, string>> = {
  signin: { en: "Sign in again, then try again.", fr: "Reconnectez-vous, puis réessayez." },
  denied: { en: "You can't do that with this account.", fr: "Vous ne pouvez pas faire cela avec ce compte." },
  notYet: { en: "This isn't ready yet. Try again later.", fr: "Ce n'est pas encore prêt. Réessayez plus tard." },
  busy: { en: "Too many tries. Wait a moment, then try again.", fr: "Trop d'essais. Patientez un instant, puis réessayez." },
  network: { en: "We could not reach Laawol. Check your connection and try again.", fr: "Nous n'avons pas pu joindre Laawol. Vérifiez votre connexion et réessayez." },
  generic: { en: "Something went wrong. Try again.", fr: "Une erreur s'est produite. Réessayez." },
};

/** A Firebase / server error as a short sentence in the customer's language; never the raw message. */
export function friendlyErrorText(error: unknown, lang: PointsLang = "en") {
  const code = String((error as { code?: unknown } | null)?.code ?? "").replace(/^functions\//, "");
  let key = "generic";
  if (code === "unauthenticated") key = "signin";
  else if (code === "permission-denied") key = "denied";
  else if (code === "failed-precondition" || code === "not-found") key = "notYet";
  else if (code === "resource-exhausted") key = "busy";
  else if (code === "unavailable" || code === "deadline-exceeded" || code === "network-request-failed" || code === "internal") key = "network";
  return FRIENDLY_ERRORS[key][lang];
}

// ---------------------------------------------------------------------------
// Celebrations: what is new since this browser last showed a pop-up.
// ---------------------------------------------------------------------------

/** What one browser has already celebrated for one customer. */
export type CelebrationMemory = { lastEntryMs: number; badgeIds: string[] };

/** The Earned pop-up: the new positive entries, summed. */
export type EarnedMoment = {
  total: number;
  /** The new positive entries, newest first, at most 3 shown as lines. */
  entries: PointsEntry[];
  welcome: boolean;
  /** The level reached by these points; "" when the level did not change. */
  levelReached: PointsLevel | "";
};

export type CelebrationPlan = {
  earned: EarnedMoment | null;
  badgeIds: string[];
  /** What to store so none of this shows twice. */
  memory: CelebrationMemory;
};

export const CELEBRATION_STORAGE_PREFIX = "laawol.points.celebrated.";

export function celebrationStorageKey(uid: string) {
  return `${CELEBRATION_STORAGE_PREFIX}${uid}`;
}

/** The stored memory; null when there is none or it is unreadable (a first visit). */
export function parseCelebrationMemory(raw: unknown): CelebrationMemory | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    if (!d || typeof d !== "object") return null;
    const ids = Array.isArray(d.badgeIds) ? d.badgeIds.filter((x): x is string => typeof x === "string") : [];
    return { lastEntryMs: Math.max(0, num(d.lastEntryMs)), badgeIds: ids };
  } catch {
    return null;
  }
}

/** The level a lifetime total sits in. */
export function levelForLifetime(lifetime: number): PointsLevel {
  let level: PointsLevel = "bronze";
  for (const step of POINTS_LEVELS) if (num(lifetime) >= step.min) level = step.id;
  return level;
}

function levelRank(level: PointsLevel) {
  return POINTS_LEVELS.findIndex((l) => l.id === level);
}

/**
 * What to celebrate now. First time for this customer (no memory): nothing
 * from old history, except a lone welcome bonus. Otherwise the positive
 * entries newer than the last celebrated one, summed, plus every badge not
 * celebrated yet. Negative entries never celebrate.
 *
 * The lone welcome bonus is cheered only in its first two days: the
 * browser's memory can be lost (new browser, cleared data), and an old
 * account must never see "Welcome to Laawol" again (owner 2026-12-23).
 */
export const WELCOME_FRESH_MS = 2 * 24 * 60 * 60 * 1000;

export function planCelebration(
  account: PointsAccount,
  memory: CelebrationMemory | null,
  nowMs: number = Date.now(),
): CelebrationPlan {
  const unlocked = account.badges.filter((b) => b.unlockedAtMs > 0 && b.id).map((b) => b.id);
  const newest = account.entries.reduce((max, e) => Math.max(max, e.createdAtMs), memory?.lastEntryMs ?? 0);
  const nextMemory: CelebrationMemory = { lastEntryMs: newest, badgeIds: [...new Set(unlocked)] };

  if (!memory) {
    const only = account.entries.length === 1 ? account.entries[0] : null;
    const freshWelcome = !!only && only.createdAtMs > 0 && only.createdAtMs >= nowMs - WELCOME_FRESH_MS;
    if (only && only.kind === "welcome" && only.points > 0 && freshWelcome) {
      return {
        earned: { total: only.points, entries: [only], welcome: true, levelReached: "" },
        badgeIds: [],
        memory: nextMemory,
      };
    }
    return { earned: null, badgeIds: [], memory: nextMemory };
  }

  const fresh = account.entries
    .filter((e) => e.points > 0 && e.createdAtMs > memory.lastEntryMs)
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
  let earned: EarnedMoment | null = null;
  if (fresh.length > 0) {
    const total = fresh.reduce((sum, e) => sum + e.points, 0);
    const before = levelForLifetime(account.lifetime - total);
    const reached = levelRank(account.level) > levelRank(before) ? account.level : "";
    earned = {
      total,
      entries: fresh,
      welcome: fresh.length === 1 && fresh[0].kind === "welcome",
      levelReached: reached,
    };
  }
  const seen = new Set(memory.badgeIds);
  const badgeIds = [...new Set(unlocked)].filter((id) => !seen.has(id));
  return { earned, badgeIds, memory: nextMemory };
}

/** The big line: "+240 points". */
export function earnedHeadline(total: number, lang: PointsLang = "en") {
  return `${signedPoints(total, lang)} ${pointsWord(total, lang)}`;
}

/** What the points are for: one history line, or a count when there are several. */
export function earnedReason(moment: EarnedMoment, lang: PointsLang = "en") {
  if (moment.welcome) return lang === "fr" ? "Bienvenue chez Laawol" : "Welcome to Laawol";
  if (moment.entries.length === 1) return historyLine(moment.entries[0], lang);
  const n = moment.entries.length;
  return lang === "fr" ? `Pour ${n} nouveautés dans votre historique` : `From ${n} new entries in your history`;
}

/** "You reached Silver". */
export function levelReachedText(level: PointsLevel, lang: PointsLang = "en") {
  return lang === "fr" ? `Vous avez atteint le niveau ${levelName(level, lang)}` : `You reached ${levelName(level, lang)}`;
}

/** The first badge pop-up line: "3 of 8 badges unlocked". */
export function badgesUnlockedText(count: number, lang: PointsLang = "en") {
  return lang === "fr" ? `${count} badges sur ${BADGE_IDS.length} débloqués` : `${count} of ${BADGE_IDS.length} badges unlocked`;
}

// ---------------------------------------------------------------------------
// Rating a company after a delivery (+25 points)
// ---------------------------------------------------------------------------

export const REVIEW_POINTS = 25;

/** The ids of a Laawol request / card-order package the customer may rate. */
export function ratePackageTarget(item: {
  collection: string;
  key: string;
  businessId: string;
  source?: string;
  rootLineId?: string;
  deliveredAtMs?: number;
  role?: string;
}): { relatedId: string; businessId: string } | null {
  if (item.collection !== "containerLines" || !item.businessId) return null;
  if (item.source !== "request" && item.source !== "card_order") return null;
  if (!(Number(item.deliveredAtMs) > 0)) return null;
  const own = item.key.split("/").slice(1).join("/");
  const relatedId = item.rootLineId || own;
  return relatedId ? { relatedId, businessId: item.businessId } : null;
}

/** Reads the review callable's answer. */
export function reviewPointsAwarded(data: unknown) {
  const n = Number((data as { pointsAwarded?: unknown } | null)?.pointsAwarded);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** True when the server said this order was already rated. */
export function isAlreadyRatedError(error: unknown) {
  const e = (error ?? {}) as { code?: unknown; message?: unknown };
  return String(e.code ?? "").includes("already-exists");
}

/** The thank-you after a rating. */
export function reviewThanksText(pointsAwarded: number, lang: PointsLang = "en") {
  const fr = lang === "fr";
  const base = fr ? "Merci d'avoir donné votre avis." : "Thank you for rating this company.";
  if (!(pointsAwarded > 0)) return base;
  const word = pointsWord(pointsAwarded, lang);
  return `${base} ${fr ? `+${pointsAwarded} ${word} Laawol` : `+${pointsAwarded} ${word}`}`;
}
