/**
 * Custom events for the customer site's PostHog (public/customer-analytics.js
 * loads it on customer.laawoldigital.com only; anywhere else `window.posthog`
 * is missing and these do nothing).
 */

import {
  GET_APP_TAP_EVENT,
  getAppTapProps,
  type AppPromoPlacement,
  type AppStoreKey,
} from "./app-promo.ts";

type PostHogLike = {
  capture?: (event: string, props?: Record<string, unknown>, options?: Record<string, unknown>) => void;
};

/** A tap on an app button: `get_app_tap` {placement, store, action}. Never throws. */
export function trackGetAppTap(
  placement: AppPromoPlacement,
  store: AppStoreKey,
  action: "get" | "open" = "get",
) {
  try {
    const posthog = (globalThis as { posthog?: PostHogLike }).posthog;
    // Sent at once: the tap often leaves the page for a store or the app.
    posthog?.capture?.(GET_APP_TAP_EVENT, getAppTapProps(placement, store, action), { send_instantly: true });
  } catch {
    // Counting must never break the button.
  }
}

/**
 * A page video opened (`page_video_open` {page, how, lang}) or closed
 * (`page_video_close` {page, seconds, finished}) - docs/PAGE_VIDEOS.md. Never throws.
 */
export function trackPageVideo(event: string, props: Record<string, unknown>) {
  try {
    const posthog = (globalThis as { posthog?: PostHogLike }).posthog;
    posthog?.capture?.(event, props);
  } catch {
    // Counting must never break the video.
  }
}
