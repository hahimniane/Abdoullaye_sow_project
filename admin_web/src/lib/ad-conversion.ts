/**
 * "A visitor from our ChatGPT ad sent a request", told to OpenAI Ads so the
 * owner sees what one real request costs (owner, 2026-12-14).
 *
 * As little as possible leaves our site:
 * - the ad puts a click code in the link (`?oppref=`). It is kept on the
 *   visitor's own device and nothing is sent when they arrive;
 * - only once a request HAS been sent, and only for a visitor who came from
 *   the ad, one image request tells OpenAI "a lead was created" with that code.
 *   No name, number, item, price or request id;
 * - a browser that asks not to be shared (Global Privacy Control) is left alone.
 *
 * Never OpenAI's JavaScript pixel: it scans the page and its forms for names,
 * emails and phone numbers ("automatic advanced matching"), and Ads Manager
 * has no switch for that. The privacy page promises we do not send those.
 *
 * Docs: https://developers.openai.com/ads/image-tag
 */

/** From OpenAI Ads Manager > Conversions. Empty = everything here is off. */
export const OPENAI_PIXEL_ID = "NUVJTeDLPVtXPz8hWNbmNQ";

const EVENT_URL = "https://bzr.openai.com/v1/sdk/events";
const CLICK_PARAM = "oppref";
const STORAGE_KEY = "laawol.adClick";
/** As long as OpenAI itself keeps a click. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CODE = 2000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type AdWindow = {
  location: { href: string };
  localStorage: Store;
  navigator: { globalPrivacyControl?: boolean };
  crypto: { randomUUID?: () => string };
  Image: new () => { src: string };
};

/** The ad's click code in an address, or "". */
export function adClickFromUrl(href: string): string {
  try {
    const code = new URL(href).searchParams.get(CLICK_PARAM)?.trim() ?? "";
    return code.length <= MAX_CODE ? code : "";
  } catch {
    return "";
  }
}

/** Keeps the click code on this device. A page without one changes nothing. */
export function rememberAdClick(win: AdWindow | undefined = browser(), nowMs = Date.now(), pixelId = OPENAI_PIXEL_ID): void {
  if (!win || !pixelId || optedOut(win)) return;
  const code = adClickFromUrl(win.location.href);
  if (!code) return;
  try {
    win.localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, atMs: nowMs }));
  } catch { /* storage is off: the address still has it on this page */ }
}

function optedOut(win: AdWindow): boolean {
  return win.navigator.globalPrivacyControl === true;
}

function keptClick(win: AdWindow, nowMs: number): string {
  try {
    const kept = JSON.parse(win.localStorage.getItem(STORAGE_KEY) ?? "null") as { code?: unknown; atMs?: unknown } | null;
    if (!kept) return "";
    const age = nowMs - Number(kept.atMs);
    if (typeof kept.code === "string" && age >= 0 && age < KEEP_MS) return kept.code;
    win.localStorage.removeItem(STORAGE_KEY);
  } catch { /* nothing kept */ }
  return "";
}

/**
 * Call once, after the server has accepted a request. Does nothing for a
 * visitor who did not come from the ad, and never throws: a request that was
 * sent must not look failed because of an ad script.
 *
 * @return whether OpenAI is being told.
 */
export function reportAdRequest(win: AdWindow | undefined = browser(), nowMs = Date.now(), pixelId = OPENAI_PIXEL_ID): boolean {
  if (!win || !pixelId) return false;
  try {
    if (optedOut(win)) return false;
    const code = adClickFromUrl(win.location.href) || keptClick(win, nowMs);
    if (!code) return false;
    new win.Image().src = leadUrl(pixelId, code, win.crypto.randomUUID?.() ?? `${nowMs}-${Math.random().toString(36).slice(2)}`);
    return true;
  } catch {
    return false;
  }
}

/** The whole of what OpenAI is told. `eventId` is random: it only stops one request being counted twice. */
export function leadUrl(pixelId: string, code: string, eventId: string): string {
  const url = new URL(EVENT_URL);
  url.searchParams.set("pid", pixelId);
  url.searchParams.set("event", "lead_created");
  url.searchParams.set("event_id", eventId);
  url.searchParams.set(CLICK_PARAM, code);
  url.searchParams.set("data[type]", "customer_action");
  return url.toString();
}

function browser(): AdWindow | undefined {
  return typeof window === "undefined" ? undefined : window as unknown as AdWindow;
}
