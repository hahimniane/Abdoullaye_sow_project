import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  APP_BAR_DISMISS_MS,
  APP_STORE_ID,
  androidOpenAskHref,
  appBarDismissed,
  getAppTapProps,
  isCustomerSiteHost,
  isLaawolAppWebView,
  showAndroidAppBar,
  showSmartBanner,
  smartBannerContent,
  storeButtonsFor,
  storeKeyOf,
} from "./app-promo.ts";
import { APP_STORE_URL, PLAY_STORE_URL } from "./app-store-links.ts";
import { translateValue } from "./french-dom.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456"; // 43 characters
const NOW = 1_797_000_000_000;

test("a phone gets its own store first and big, the other small; a computer gets both big", () => {
  const ios = storeButtonsFor("ios");
  assert.deepEqual(ios.primary.map((l) => l.href), [APP_STORE_URL]);
  assert.deepEqual(ios.secondary.map((l) => l.href), [PLAY_STORE_URL]);
  const android = storeButtonsFor("android");
  assert.deepEqual(android.primary.map((l) => l.href), [PLAY_STORE_URL]);
  assert.deepEqual(android.secondary.map((l) => l.href), [APP_STORE_URL]);
  const desktop = storeButtonsFor("desktop");
  assert.deepEqual(desktop.primary.map((l) => l.store), ["app-store", "google-play"]);
  assert.deepEqual(desktop.secondary, []);
});

test("every tap is counted with its placement and store", () => {
  assert.equal(storeKeyOf({ store: "app-store" }), "ios");
  assert.equal(storeKeyOf({ store: "google-play" }), "android");
  assert.deepEqual(getAppTapProps("sent", "ios"), { placement: "sent", store: "ios", action: "get" });
  assert.deepEqual(getAppTapProps("prices", "android", "open"), { placement: "prices", store: "android", action: "open" });
});

test("the Smart App Banner names the live App Store id", () => {
  assert.equal(APP_STORE_ID, "6791795025");
  assert.equal(smartBannerContent(), "app-id=6791795025");
  assert.equal(smartBannerContent("not-an-id"), "");
  assert.equal(smartBannerContent(""), "");
});

test("the app's own WebView is told apart (its LaawolCard channel or its user agent)", () => {
  const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36";
  assert.equal(isLaawolAppWebView({ userAgent: ANDROID_CHROME }), false);
  assert.equal(isLaawolAppWebView({ userAgent: ANDROID_CHROME, hasAppChannel: true }), true);
  assert.equal(isLaawolAppWebView({ userAgent: "Laawol-App/1.0" }), true);
  assert.equal(isLaawolAppWebView({ userAgent: `${ANDROID_CHROME} LaawolApp/1.0.45` }), true);
  assert.equal(isLaawolAppWebView({}), false);
  // The channel name is the app's own (business_card_embed.dart).
  const app = readFileSync("../my_flutter_app/lib/services/business_card_embed.dart", "utf8");
  assert.ok(app.includes("const String cardEmbedChannelName = 'LaawolCard';"));
});

test("the top bar is the customer site's only (a local copy too, so it can be looked at)", () => {
  assert.equal(isCustomerSiteHost("customer.laawoldigital.com"), true);
  assert.equal(isCustomerSiteHost("CUSTOMER.laawoldigital.com"), true);
  assert.equal(isCustomerSiteHost("localhost"), true);
  assert.equal(isCustomerSiteHost("business.laawoldigital.com"), false);
  assert.equal(isCustomerSiteHost("admin.laawoldigital.com"), false);
  assert.equal(isCustomerSiteHost("laawoldigital.com"), false);
  assert.equal(isCustomerSiteHost(""), false);
});

test("'not now' on the Android bar hides it for 30 days, then it may show again", () => {
  assert.equal(appBarDismissed(null, NOW), false);
  assert.equal(appBarDismissed("", NOW), false);
  assert.equal(appBarDismissed("junk", NOW), false);
  assert.equal(appBarDismissed("0", NOW), false);
  assert.equal(appBarDismissed(String(NOW), NOW), true);
  assert.equal(appBarDismissed(String(NOW - APP_BAR_DISMISS_MS + 1), NOW), true);
  assert.equal(appBarDismissed(String(NOW - APP_BAR_DISMISS_MS), NOW), false);
  assert.equal(appBarDismissed(String(NOW - 31 * 24 * 60 * 60 * 1000), NOW), false);
  // A clock set back does not hide it for ever.
  assert.equal(appBarDismissed(String(NOW + 60_000), NOW), false);
});

test("the top bar: Android phones only, never in the app; iPhones get Apple's banner instead", () => {
  assert.equal(showAndroidAppBar({ platform: "android", inApp: false, dismissed: false }), true);
  assert.equal(showAndroidAppBar({ platform: "android", inApp: true, dismissed: false }), false);
  assert.equal(showAndroidAppBar({ platform: "android", inApp: false, dismissed: true }), false);
  assert.equal(showAndroidAppBar({ platform: "ios", inApp: false, dismissed: false }), false);
  assert.equal(showAndroidAppBar({ platform: "desktop", inApp: false, dismissed: false }), false);
  assert.equal(showSmartBanner({ platform: "ios", inApp: false }), true);
  assert.equal(showSmartBanner({ platform: "ios", inApp: true }), false);
  assert.equal(showSmartBanner({ platform: "android", inApp: false }), false);
  assert.equal(showSmartBanner({ platform: "desktop", inApp: false }), false);
});

test("'Open the app' on Android is an intent to the app's /a/ link, Google Play if it is missing", () => {
  const href = androidOpenAskHref(TOKEN);
  assert.equal(
    href,
    `intent://customer.laawoldigital.com/a/${TOKEN}#Intent;scheme=https;package=com.laawoldigital.app;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`,
  );
  assert.equal(androidOpenAskHref(""), "");
  assert.equal(androidOpenAskHref("short"), "");
  assert.equal(androidOpenAskHref(`${TOKEN}/../x`), "");
  // The app really claims /a/ on Android - and iOS does not, so "Open" is Android only.
  const manifest = readFileSync("../my_flutter_app/android/app/src/main/AndroidManifest.xml", "utf8");
  assert.match(manifest, /android:host="customer\.laawoldigital\.com"\s*android:pathPrefix="\/a\/"/);
  const gradle = readFileSync("../my_flutter_app/android/app/build.gradle", "utf8");
  assert.ok(gradle.includes('applicationId "com.laawoldigital.app"'));
  // iOS deliberately does not claim /a/ yet (AndroidManifest.xml's note).
  const aasa = read("../../public/.well-known/apple-app-site-association");
  assert.ok(!aasa.includes('"/a/*"'), "if iOS starts claiming /a/, offer Open the app on iPhones too");
});

test("the app moments sit where they should: after Send, under the prices, under tracking", () => {
  const form = read("../components/package-request-form.tsx");
  // Nothing is added to the form before Send: the app card appears only on the sent screens. No top bar (owner 12/19).
  const cards = [...form.matchAll(/<GetAppBanner variant="sent"/g)].map((m) => m.index ?? 0);
  // Three sent screens: "Laawol is getting your price" (docs/LAAWOL_HANDLES.md §6), the ask, the one business.
  assert.equal(cards.length, 3, "every sent screen offers the app");
  assert.ok(!/AppTopBar/.test(form));
  const firstSent = form.indexOf('if (step === "sent" && askSent && handlingSent)');
  assert.ok(firstSent > 0 && firstSent < form.indexOf('if (step === "sent" && askSent)'), "the handled sent screen comes first");
  const afterSent = form.indexOf('if (step === "where")');
  for (const at of cards) assert.ok(at > firstSent && at < afterSent, "only inside the sent screens");
  // The one-business sent screen: the code box first, the app card, then "See your request".
  const one = form.slice(form.indexOf('if (step === "sent" && sent)'), afterSent);
  assert.ok(one.indexOf("pkr-sent-code") < one.indexOf("<GetAppBanner"));
  assert.ok(one.indexOf("<GetAppBanner") < one.indexOf("See your request"));

  const ask = read("../components/package-ask-page.tsx");
  assert.match(ask, /<GetAppBanner askToken=\{token\} variant="prices" \/>/);
  // Below the prices, never above them.
  assert.ok(ask.indexOf('<GetAppBanner askToken={token} variant="prices" />') > ask.indexOf('<ul className="pkr-ask-cards">'));

  // Tracking: the status first, the app row under it.
  const tracking = read("../components/guest-tracking.tsx");
  const offer = tracking.slice(tracking.indexOf("{offerApp ? ("));
  assert.ok(offer.indexOf("{resultSection}") < offer.indexOf('<GetAppBanner variant={arrivedWithCode ? "track" : "follow"} />'));

  const entry = read("../components/customer-service-entry.tsx");
  assert.ok(!/AppTopBar|APP_TOP_BAR/.test(entry), "no top bar on phones");
});

test("every app button counts its tap", () => {
  const banner = read("../components/get-app-banner.tsx");
  assert.match(banner, /trackGetAppTap\(/);
  const analytics = read("./customer-analytics-events.ts");
  assert.match(analytics, /GET_APP_TAP_EVENT/);
});

test("the app moments' copy has its French, and the French converges", () => {
  const copy = [
    "The Laawol app",
    "Get the app for alerts on your phone.",
    "See your prices in the Laawol app",
    "After installing, tap your WhatsApp link again.",
    "Get updates in the app",
    "Open the app",
    "Download on the",
    "Get it on",
    "Laawol app icon",
    "Free on Google Play",
    "Not now",
    "Get the Laawol app on Google Play",
  ];
  for (const english of copy) {
    const french = translateValue(english, "fr");
    assert.notEqual(french, english, `${english} has a French entry`);
    assert.equal(translateValue(french, "fr"), french, `${english} converges`);
  }
  assert.equal(translateValue("Get", "fr"), "Get");
  // The rejected claim is not on the site: a guest's request is not in the app's My activity.
  for (const file of ["../components/get-app-banner.tsx", "../components/package-request-form.tsx"]) {
    assert.ok(!read(file).includes("your request is there"), `${file} makes no "request is there" claim`);
  }
});
