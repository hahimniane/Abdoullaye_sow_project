/**
 * "A visitor from our ChatGPT ad sent a request", told to OpenAI Ads so the
 * owner sees what one real request costs (owner, 2026-12-14).
 *
 * As little as possible leaves our site:
 * - the ad puts a click code in the link (`?oppref=`). It is kept on the
 *   visitor's own device and nothing is sent when they arrive;
 * - OpenAI's script is loaded only once a request HAS been sent, on the "sent"
 *   screen, and only for a visitor who came from the ad. So it never sees the
 *   form with the customer's name and phone number, nor any other visitor;
 * - the event says "a lead was created". No name, number, item, price or id.
 *
 * Docs: https://developers.openai.com/ads/measurement-pixel
 */

/** From OpenAI Ads Manager > Conversions. Empty = everything here is off. */
export const OPENAI_PIXEL_ID = "NUVJTeDLPVtXPz8hWNbmNQ";

const SCRIPT_URL = "https://bzrcdn.openai.com/sdk/oaiq.min.js";
const CLICK_PARAM = "oppref";
const STORAGE_KEY = "laawol.adClick";
/** As long as OpenAI itself keeps a click. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CODE = 2000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Queue = ((...args: unknown[]) => void) & { q?: unknown[][] };
type AdWindow = {
  location: { href: string };
  localStorage: Store;
  history: { state: unknown; replaceState: (state: unknown, title: string, url: string) => void };
  document: Pick<Document, "createElement" | "head">;
  oaiq?: Queue;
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
  if (!win || !pixelId) return;
  const code = adClickFromUrl(win.location.href);
  if (!code) return;
  try {
    win.localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, atMs: nowMs }));
  } catch { /* storage is off: the address still has it on this page */ }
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
    const code = adClickFromUrl(win.location.href) || keptClick(win, nowMs);
    if (!code) return false;
    // OpenAI's script reads the click from the address, so a visitor who came
    // back later without it gets it put back.
    const url = new URL(win.location.href);
    if (url.searchParams.get(CLICK_PARAM) !== code) {
      url.searchParams.set(CLICK_PARAM, code);
      win.history.replaceState(win.history.state, "", url.toString());
    }
    if (!win.oaiq) {
      const queue: Queue = (...args: unknown[]) => { queue.q?.push(args); };
      queue.q = [];
      win.oaiq = queue;
      const script = win.document.createElement("script");
      script.async = true;
      script.src = SCRIPT_URL;
      win.document.head.appendChild(script);
      win.oaiq("init", { pixelId });
    }
    win.oaiq("measure", "lead_created", { type: "customer_action" });
    return true;
  } catch {
    return false;
  }
}

function browser(): AdWindow | undefined {
  return typeof window === "undefined" ? undefined : window as unknown as AdWindow;
}
