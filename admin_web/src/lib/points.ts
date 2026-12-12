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
  canUseInviteCode: boolean;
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
    return `${count} ${account.toNext === 1 ? "point" : "points"} avant ${next}`;
  }
  return `${count} ${account.toNext === 1 ? "point" : "points"} from ${next}`;
}

/** "Silver · 1,340 points" style headline pieces. */
export function pointsCountText(value: number, lang: PointsLang = "en") {
  const n = Math.round(num(value));
  return `${formatPoints(n, lang)} ${Math.abs(n) === 1 ? "point" : "points"}`;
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

/** The code in `/i/AMINATA7` ("" for an item tag like `/i/IT-K7M4P2` or anything else). */
export function inviteCodeFromPath(pathname: string) {
  const match = /^\/i\/([A-Za-z]{3,8}[0-9]{1,4})\/?$/.exec(String(pathname ?? ""));
  return match ? normalizeInviteCode(match[1]) : "";
}

const INVITE_ERRORS: Record<string, Record<PointsLang, string>> = {
  invite_code_invalid: { en: "That code is not right. Check it and try again.", fr: "Ce code n'est pas valide. Vérifiez-le et réessayez." },
  invite_own_code: { en: "That is your own code.", fr: "C'est votre propre code." },
  invite_already_set: { en: "You already used an invite code.", fr: "Vous avez déjà utilisé un code d'invitation." },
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
