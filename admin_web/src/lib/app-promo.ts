/**
 * The "get the Laawol app" moments on the customer website: the card on the
 * request-sent screen, the bar on the prices page (/a/<token>), the banner on
 * a tracking page (/t/<code>). (A phone top bar was built and dropped, owner 12/19.)
 *
 * Pure: no React, no window. `app-promo.test.ts` runs it under node; the
 * component (get-app-banner.tsx) is a thin wrapper.
 *
 * What the app can honestly promise a website guest (checked 2026-12-19):
 * - It does NOT list a guest's request to several businesses, and never shows
 *   its prices in "My activity" (phone_accounts.js PHONE_RECORD_SOURCES has no
 *   packageAsks; packageRequestPublicRecord carries no prices). So the copy
 *   says "alerts on your phone", never "your request is there".
 * - Android: the app claims /a/ links (AndroidManifest.xml), so a link to the
 *   prices page really opens the app's prices screen. iOS does not (the
 *   apple-app-site-association lists no /a/*), so "Open the app" is Android
 *   only.
 */

import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  storeLinksFor,
  type DevicePlatform,
  type StoreLink,
} from "./app-store-links.ts";

/** Where an app button sits (the PostHog `placement`). */
export type AppPromoPlacement =
  | "sent"
  | "prices"
  | "tracking"
  | "android_bar"
  | "request_link";

/** The PostHog `store` of a tap. */
export type AppStoreKey = "ios" | "android";

export const ANDROID_PACKAGE = "com.laawoldigital.app";

/** The App Store id, for the Smart App Banner (`apple-itunes-app`). */
export const APP_STORE_ID = /\/id(\d+)/.exec(APP_STORE_URL)?.[1] ?? "";

/** The Smart App Banner's `content`, or "" when there is no id. */
export function smartBannerContent(appId: string = APP_STORE_ID): string {
  return /^\d+$/.test(appId) ? `app-id=${appId}` : "";
}

/**
 * The store buttons of a phone and a computer: the phone's own store first
 * and big, the other one small (the visitor may hold a friend's phone); a
 * computer gets both big.
 */
export function storeButtonsFor(platform: DevicePlatform): {
  primary: StoreLink[];
  secondary: StoreLink[];
} {
  const both = storeLinksFor("desktop");
  if (platform === "desktop") return { primary: both, secondary: [] };
  const own = storeLinksFor(platform);
  const ownStores = new Set(own.map((link) => link.store));
  return { primary: own, secondary: both.filter((link) => !ownStores.has(link.store)) };
}

export function storeKeyOf(link: Pick<StoreLink, "store">): AppStoreKey {
  return link.store === "app-store" ? "ios" : "android";
}

/** The PostHog event of an app button. */
export const GET_APP_TAP_EVENT = "get_app_tap";

export function getAppTapProps(
  placement: AppPromoPlacement,
  store: AppStoreKey,
  action: "get" | "open" = "get",
): { placement: AppPromoPlacement; store: AppStoreKey; action: "get" | "open" } {
  return { placement, store, action };
}

/**
 * Inside the Laawol app itself (its WebViews: the business card embed opens
 * customer.laawoldigital.com with a `LaawolCard` JavaScript channel), or a
 * build that names itself "Laawol-App"/"LaawolApp" in its user agent. The app
 * is never offered there.
 */
export function isLaawolAppWebView(env: {
  userAgent?: string | null;
  hasAppChannel?: boolean;
}): boolean {
  if (env.hasAppChannel) return true;
  return /Laawol-?App/i.test(String(env.userAgent ?? ""));
}

/**
 * The top bar belongs to the customer site (customer.laawoldigital.com). The
 * same pages can open on the business and admin consoles' hosts, where it
 * never shows; a local copy (localhost) shows it so it can be looked at.
 */
export function isCustomerSiteHost(hostname: string | null | undefined): boolean {
  const host = String(hostname ?? "").trim().toLowerCase();
  return host === "customer.laawoldigital.com" || host === "localhost" || host === "127.0.0.1";
}

// ---- The Android top bar's "not now" ----------------------------------------

export const APP_BAR_DISMISS_KEY = "laawol.appBar.dismissedAtMs";
export const APP_BAR_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

/** Whether a dismissal kept in localStorage still hides the bar. */
export function appBarDismissed(stored: string | null | undefined, nowMs: number): boolean {
  const at = Number(String(stored ?? "").trim());
  if (!stored || !Number.isFinite(at) || at <= 0) return false;
  const elapsed = nowMs - at;
  return elapsed >= 0 && elapsed < APP_BAR_DISMISS_MS;
}

/**
 * The small top bar shows on an Android phone only (an iPhone gets Apple's
 * own Smart App Banner, a computer nothing), never inside the app, and not
 * for 30 days after "not now".
 */
export function showAndroidAppBar(input: {
  platform: DevicePlatform;
  inApp: boolean;
  dismissed: boolean;
}): boolean {
  return input.platform === "android" && !input.inApp && !input.dismissed;
}

/** Whether to add Apple's Smart App Banner tag: an iPhone or iPad, outside the app. */
export function showSmartBanner(input: { platform: DevicePlatform; inApp: boolean }): boolean {
  return input.platform === "ios" && !input.inApp && smartBannerContent() !== "";
}

// ---- "Open the app" on Android ----------------------------------------------

const CUSTOMER_HOST = "customer.laawoldigital.com";
const ASK_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * An Android intent link that opens the app's prices screen for an ask
 * (the app's `/a/` filter, AndroidManifest.xml), and Google Play when the
 * app is not installed. "" for a token the app would not read.
 */
export function androidOpenAskHref(token: string): string {
  const clean = String(token ?? "").trim();
  if (!ASK_TOKEN.test(clean)) return "";
  const fallback = encodeURIComponent(PLAY_STORE_URL);
  return `intent://${CUSTOMER_HOST}/a/${clean}#Intent;scheme=https;package=${ANDROID_PACKAGE};S.browser_fallback_url=${fallback};end`;
}
