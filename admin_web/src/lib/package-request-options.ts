/**
 * The businesses behind "Send a package" (`listPackageRequestOptions`),
 * loaded as early and as rarely as possible (owner, 11/11/2026: the page took
 * ~5 s, "customers aren't patient").
 *
 * - The router starts the call the moment the URL asks for a package page,
 *   in parallel with downloading the form's code (`prefetchPackageOptions`).
 *   The form then picks up the same request instead of starting its own.
 * - The last answer is kept on the device. A returning customer sees the
 *   countries at once while a fresh answer replaces it in the background.
 *
 * The cache only ever shortens the wait: the form still loads fresh data,
 * and prices are confirmed again when the customer asks for them.
 */

import { HIDES_BARREL_PRICE, HIDES_BUSINESS_NAMES } from "./package-requests.ts";

/** How long a kept answer may be shown while the fresh one loads. */
export const PACKAGE_OPTIONS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// v2: an answer kept before 12/20/2026 names the companies for everyone.
const KEY_PREFIX = "laawol.packageOptions.v2.";

/**
 * A customer signed in to an account sees the companies; a guest may not (docs/HIDE_BUSINESS_NAMES.md rule 9).
 * The two answers are kept apart, so the names never stay on screen after someone signs out.
 */
export type PackageAudience = "account" | "guest";

export function audienceOf(user: { isAnonymous: boolean } | null | undefined): PackageAudience {
  return user && !user.isAnonymous ? "account" : "guest";
}

/** `callsEnabled`: calls through Laawol are on for this signed-in viewer (docs/LAAWOL_CALLS.md). */
export type PackageOptionsAnswer = { business: unknown; options: unknown[]; callsEnabled?: boolean };

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

function keyFor(slug: string, audience: PackageAudience) {
  return `${KEY_PREFIX}${audience}.${String(slug || "").trim().toLowerCase() || "all"}`;
}

/** Whether a stored value is a usable answer: the shape the form reads. */
export function validPackageAnswer(value: unknown): value is PackageOptionsAnswer {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return Array.isArray(v.options) && v.options.length > 0 &&
    v.options.every((o) => o && typeof o === "object" &&
      typeof (o as { country?: { id?: unknown } }).country?.id === "string");
}

/** The kept answer for this link, or null when there is none, it is too old, or unreadable. */
export function readCachedPackageOptions(
  storage: Storage | null | undefined,
  slug: string,
  nowMs: number,
  audience: PackageAudience = "guest",
): PackageOptionsAnswer | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(keyFor(slug, audience));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { atMs?: unknown; data?: unknown };
    const atMs = Number(parsed?.atMs);
    if (!Number.isFinite(atMs) || nowMs - atMs > PACKAGE_OPTIONS_MAX_AGE_MS || atMs > nowMs + 60_000) return null;
    return validPackageAnswer(parsed.data) ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Keeps a fresh answer on the device (best effort: full or blocked storage is ignored). */
export function writeCachedPackageOptions(
  storage: Storage | null | undefined,
  slug: string,
  data: unknown,
  nowMs: number,
  audience: PackageAudience = "guest",
) {
  if (!storage || !validPackageAnswer(data)) return;
  try {
    storage.setItem(keyFor(slug, audience), JSON.stringify({ atMs: nowMs, data }));
  } catch {
    // Private mode or a full disk: the page just loads without the shortcut.
  }
}

/** The browser's localStorage, or null where it is blocked. */
export function deviceStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

// One request in flight per link, shared by the router's prefetch and the
// form (and by a form that mounts twice).
const inFlight = new Map<string, Promise<PackageOptionsAnswer>>();
/** How long a just-arrived answer is reused instead of asking again. */
const FRESH_FOR_MS = 30_000;

/** The fresh answer for a link: the request in flight, else a new one. Kept on the device. */
export function loadPackageOptions(
  slug: string,
  fetcher: (data: Record<string, unknown>) => Promise<PackageOptionsAnswer>,
  audience: PackageAudience = "guest",
): Promise<PackageOptionsAnswer> {
  return inFlight.get(keyFor(slug, audience)) ?? startPackageOptions(slug, fetcher, audience);
}

function startPackageOptions(
  slug: string,
  fetcher: (data: Record<string, unknown>) => Promise<PackageOptionsAnswer>,
  audience: PackageAudience = "guest",
): Promise<PackageOptionsAnswer> {
  const key = keyFor(slug, audience);
  const request = fetcher({ ...(slug ? { slug } : {}), ...HIDES_BARREL_PRICE, ...HIDES_BUSINESS_NAMES }).then((data) => {
    writeCachedPackageOptions(deviceStorage(), slug, data, Date.now(), audience);
    return data;
  });
  inFlight.set(key, request);
  const forget = () => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  };
  // A fresh answer is still good for a moment: the form often mounts just
  // after the router's early request came back. A failure is forgotten at
  // once so "Try again" really asks again.
  request.then(() => {
    const timer = setTimeout(forget, FRESH_FOR_MS) as unknown as { unref?: () => void };
    timer.unref?.(); // never keeps a test process (Node) alive
  }, forget);
  return request;
}

/** Starts the request early (the router, before the form's code has arrived). */
export function prefetchPackageOptions(
  slug: string,
  fetcher: (data: Record<string, unknown>) => Promise<PackageOptionsAnswer>,
  audience: PackageAudience = "guest",
) {
  if (inFlight.has(keyFor(slug, audience))) return;
  startPackageOptions(slug, fetcher, audience).catch(() => undefined);
}
