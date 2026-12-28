/**
 * "How this page works" page videos (docs/PAGE_VIDEOS.md): the pure part.
 *
 * A customer page that has a clip opens it by itself the first time this
 * browser opens that page, and shows a "Watch how" pill afterwards. The clips
 * and their list (`/page-videos/manifest.json`) live in the website's public
 * folder; the app reads the same list. Everything here is plain data in, data
 * out: the component (components/page-video.tsx) does the fetching, storage
 * and DOM.
 */

export const PAGE_VIDEO_IDS = [
  "home",
  "send_where",
  "send_items",
  "send_handoff",
  "send_compare",
  "send_when",
  "send_people",
  "to_us",
  "prices",
  "messages",
  "tracking",
  "activity",
] as const;

export type PageVideoId = (typeof PAGE_VIDEO_IDS)[number];
export type PageVideoPlatform = "app" | "web";
export type PageVideoLang = "en" | "fr";

/** localStorage key: JSON object `{pageId: v}` (the version last opened by itself). */
export const PAGE_VIDEO_SEEN_KEY = "laawol.pageVideo.seen";
/** The website serves clips relative to this folder. */
export const PAGE_VIDEO_BASE = "/page-videos/";
export const PAGE_VIDEO_MANIFEST_URL = `${PAGE_VIDEO_BASE}manifest.json`;
/** A clip that has not started playing by then closes without being marked seen. */
export const PAGE_VIDEO_START_TIMEOUT_MS = 6_000;
/** The manifest fetch gives up after this long (= no videos for this page load). */
export const PAGE_VIDEO_MANIFEST_TIMEOUT_MS = 8_000;
/** How often an auto-open waiting behind another pop-up looks again. */
export const PAGE_VIDEO_WAIT_POLL_MS = 800;

export type PageVideoClip = {
  v: number;
  seconds?: number;
  app?: Partial<Record<PageVideoLang, string>>;
  web?: Partial<Record<PageVideoLang, string>>;
};

export type PageVideoManifest = {
  version: number;
  clips: Partial<Record<PageVideoId, PageVideoClip>>;
};

export type PageVideoSeen = Record<string, number>;

/** The one clip a page plays: where it is and which version. */
export type PageVideoSource = { pageId: PageVideoId; url: string; v: number; seconds: number | null };

const PAGE_ID_SET: ReadonlySet<string> = new Set(PAGE_VIDEO_IDS);

export function isPageVideoId(value: unknown): value is PageVideoId {
  return typeof value === "string" && PAGE_ID_SET.has(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A clip path from the manifest, relative to `/page-videos/`: plain folder and
 * file names ending in .mp4 / .webm. No leading slash, no `..`, no scheme, no
 * query - the list cannot point the player anywhere else.
 */
export function isSafeClipPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > 200) return false;
  if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_.-]+)*\.(?:mp4|webm)$/.test(value)) return false;
  return !value.split("/").some((part) => part === "." || part === "..");
}

function parseLangPaths(value: unknown): Partial<Record<PageVideoLang, string>> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Partial<Record<PageVideoLang, string>> = {};
  for (const lang of ["en", "fr"] as const) {
    if (isSafeClipPath(value[lang])) out[lang] = value[lang] as string;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The manifest as fetched, checked. Anything that is not `{version, clips}`
 * is null (= no videos). A clip without a whole positive `v`, an unknown page
 * id, or a bad path is dropped on its own; the rest of the list still works.
 */
export function parseManifest(raw: unknown): PageVideoManifest | null {
  if (!isRecord(raw)) return null;
  const version = raw.version;
  if (typeof version !== "number" || !Number.isFinite(version) || version < 1) return null;
  if (!isRecord(raw.clips)) return null;
  const clips: Partial<Record<PageVideoId, PageVideoClip>> = {};
  for (const [pageId, entry] of Object.entries(raw.clips)) {
    if (!isPageVideoId(pageId) || !isRecord(entry)) continue;
    const v = entry.v;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) continue;
    const clip: PageVideoClip = { v };
    if (typeof entry.seconds === "number" && Number.isFinite(entry.seconds) && entry.seconds > 0) clip.seconds = entry.seconds;
    const app = parseLangPaths(entry.app);
    const web = parseLangPaths(entry.web);
    if (app) clip.app = app;
    if (web) clip.web = web;
    if (!app && !web) continue;
    clips[pageId] = clip;
  }
  return { version, clips };
}

/** The clip language for a page language: French is `fr`, anything else `en`. */
export function pageVideoLang(lang: string | null | undefined): PageVideoLang {
  return String(lang ?? "").trim().toLowerCase().startsWith("fr") ? "fr" : "en";
}

/**
 * The clip for one page, platform and language, or null. No fallback to the
 * other language: a missing language means no pop-up and no pill there.
 */
export function clipFor(
  manifest: PageVideoManifest | null | undefined,
  pageId: PageVideoId,
  platform: PageVideoPlatform,
  lang: string,
): PageVideoSource | null {
  const clip = manifest?.clips[pageId];
  if (!clip) return null;
  const path = clip[platform]?.[pageVideoLang(lang)];
  if (!path) return null;
  return { pageId, url: `${PAGE_VIDEO_BASE}${path}`, v: clip.v, seconds: clip.seconds ?? null };
}

/** The stored seen object, or `{}` for nothing / anything unreadable. */
export function parseSeen(raw: string | null | undefined): PageVideoSeen {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!isRecord(value)) return {};
  const out: PageVideoSeen = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === "number" && Number.isInteger(v) && v > 0) out[key] = v;
  }
  return out;
}

/** The seen object after `pageId` opened at version `v` (never goes down). */
export function withSeen(seen: PageVideoSeen, pageId: PageVideoId, v: number): PageVideoSeen {
  return { ...seen, [pageId]: Math.max(seen[pageId] ?? 0, v) };
}

/**
 * Whether the page opens its clip by itself now: there is a web clip in this
 * language and this browser has not opened this version before. `seen` null
 * means storage is blocked: nothing can be remembered, so it never opens by
 * itself (it would open on every visit) - the pill still works.
 */
export function shouldAutoOpen(
  pageId: PageVideoId,
  manifest: PageVideoManifest | null | undefined,
  seen: PageVideoSeen | null,
  lang: string = "en",
): boolean {
  if (seen === null) return false;
  const source = clipFor(manifest, pageId, "web", lang);
  if (!source) return false;
  return source.v > (seen[pageId] ?? 0);
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** The seen object from storage; null when storage is blocked (it throws). */
export function readSeen(storage: StorageLike | null | undefined): PageVideoSeen | null {
  if (!storage) return null;
  try {
    return parseSeen(storage.getItem(PAGE_VIDEO_SEEN_KEY));
  } catch {
    return null;
  }
}

/** Remember that `pageId` opened at version `v`; false when storage is blocked. */
export function writeSeen(storage: StorageLike | null | undefined, pageId: PageVideoId, v: number): boolean {
  if (!storage) return false;
  try {
    const next = withSeen(parseSeen(storage.getItem(PAGE_VIDEO_SEEN_KEY)), pageId, v);
    storage.setItem(PAGE_VIDEO_SEEN_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

/** `0:04`, `0:09`, `1:05`: whole seconds, minutes unpadded. */
export function formatClock(seconds: number | null | undefined): string {
  const whole = typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 0..1 for the thin progress bar. */
export function progressFraction(current: number, duration: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(duration) || duration <= 0) return 0;
  return Math.min(1, Math.max(0, current / duration));
}

/**
 * The words of the pill and the pop-up, both languages, the same as the app
 * (docs/PAGE_VIDEOS.md "Strings"). The website renders them already in the
 * page's language (data-no-translate): "Got it" means "Compris" elsewhere on
 * the site, and here it must read "J'ai compris" as in the app.
 */
export const PAGE_VIDEO_COPY: Record<PageVideoLang, {
  title: string;
  watch: string;
  gotIt: string;
  sound: string;
  close: string;
}> = {
  en: {
    title: "How this page works",
    watch: "Watch how",
    gotIt: "Got it",
    sound: "Tap for sound",
    close: "Close",
  },
  fr: {
    title: "Comment marche cette page",
    watch: "Voir comment",
    gotIt: "J'ai compris",
    sound: "Touchez pour le son",
    close: "Fermer",
  },
};

/**
 * "Send a package" screens (package-request-form.tsx) to their page ids. The
 * pickup-address screen, the waiting screens and "sent" have no clip.
 */
export function packageStepPageId(step: string): PageVideoId | null {
  switch (step) {
    case "where": return "send_where";
    case "items": return "send_items";
    case "handoff": return "send_handoff";
    case "compare": return "send_compare";
    case "when": return "send_when";
    case "people": return "send_people";
    default: return null;
  }
}

/**
 * Page videos are for customers and guests only: never staff, business
 * owners or admins. A guest on a service link carries the role "customer".
 */
export function pageVideosAllowedFor(role: string | null | undefined): boolean {
  return role === "customer";
}

export type PageVideoHow = "auto" | "button";

export const PAGE_VIDEO_OPEN_EVENT = "page_video_open";
export const PAGE_VIDEO_CLOSE_EVENT = "page_video_close";

export function pageVideoOpenProps(page: PageVideoId, how: PageVideoHow, lang: string) {
  return { page, how, lang: pageVideoLang(lang) };
}

/** `seconds` = how far the video got (one decimal); `finished` = it reached the end. */
export function pageVideoCloseProps(page: PageVideoId, seconds: number, finished: boolean) {
  const value = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 10) / 10 : 0;
  return { page, seconds: value, finished };
}
