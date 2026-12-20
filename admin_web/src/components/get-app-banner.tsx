"use client";

import { useState } from "react";

import {
  androidOpenAskHref,
  storeButtonsFor,
  storeKeyOf,
  type AppPromoPlacement,
} from "@/lib/app-promo";
import { devicePlatform, type DevicePlatform, type StoreLink } from "@/lib/app-store-links";
import { trackGetAppTap } from "@/lib/customer-analytics-events";

/** The store marks used by the public site's badges (public_site/app.html). */
export function StoreGlyph({ store, size = 18 }: { store: StoreLink["store"]; size?: number }) {
  if (store === "app-store") {
    return (
      <svg aria-hidden="true" fill="currentColor" height={size} viewBox="0 0 24 24" width={size}>
        <path d="M16.4 12.7c0-2 1.6-3 1.7-3a3.7 3.7 0 0 0-2.9-1.6c-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 8 .6 1 1.4 2 2.4 2 1 0 1.3-.6 2.5-.6s1.5.6 2.5.6 1.7-.9 2.3-1.9c.7-1 1-2 1-2.1 0 0-2-.8-2.1-2.9zM14.6 6.2c.5-.7.9-1.6.8-2.5-.8 0-1.7.5-2.3 1.2-.5.6-.9 1.5-.8 2.4.9.1 1.7-.4 2.3-1.1z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 24 24" width={size}>
      <path fill="#34d399" d="M3.6 2.3 13 11.7l2.6-2.6L5.2 3a2 2 0 0 0-1.6-.7z" />
      <path fill="#60a5fa" d="M3 2.8C2.8 3.1 2.7 3.5 2.7 4v16c0 .5.1.9.3 1.2L12.4 12 3 2.8z" />
      <path fill="#fbbf24" d="M16.7 9.5 13.7 12l3 2.5 3.2-1.8c.9-.5.9-1.9 0-2.4l-3.2-1.8z" />
      <path fill="#f87171" d="M3.6 21.7c.4.1.9 0 1.6-.4l10.4-6L13 12.3l-9.4 9.4z" />
    </svg>
  );
}

/** The real app icon (the same picture as the iOS AppIcon set). */
export function LaawolAppIcon({ size }: { size: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt="Laawol app icon" className="app-promo-icon" height={size} src="/apple-touch-icon.png" width={size} />
  );
}

/** A black store badge in the stores' own style: the mark, a small line, the store's name. */
function StoreBadge({ link, placement }: { link: StoreLink; placement: AppPromoPlacement }) {
  const apple = link.store === "app-store";
  return (
    <a
      aria-label={link.label}
      className="app-store-badge"
      data-store={link.store}
      href={link.href}
      onClick={() => trackGetAppTap(placement, storeKeyOf(link))}
      rel="noopener noreferrer"
      target="_blank"
    >
      <StoreGlyph size={apple ? 28 : 26} store={link.store} />
      <span className="app-store-badge-text">
        <small>{apple ? "Download on the" : "Get it on"}</small>
        <strong data-no-translate>{apple ? "App Store" : "Google Play"}</strong>
      </span>
    </a>
  );
}

type Variant = "follow" | "track" | "parking" | "sent" | "prices";

const DEFAULT_PLACEMENT: Record<Variant, AppPromoPlacement> = {
  follow: "tracking",
  track: "tracking",
  parking: "tracking",
  sent: "sent",
  prices: "prices",
};

function readPlatform(): DevicePlatform {
  if (typeof navigator === "undefined") return "desktop";
  return devicePlatform({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
}

/**
 * Offers the app (lib/app-promo.ts). Rendered only on the client (the
 * tracking view is a client-only dynamic import; the sent screen and the
 * prices page appear after the visitor acted or the page loaded), so the
 * device is known on first paint and the buttons never swap.
 *
 * A phone gets its own store first and big and the other one small; a
 * computer gets both. `variant="track"` is the app-first section at the top
 * of a tracking link (docs/PHONE_ACCOUNTS.md §10): the status stays right
 * below it, and nobody is made to install anything.
 *
 * What it may promise a website guest is in lib/app-promo.ts: alerts, never
 * "your request is in the app". "See your prices in the Laawol app" is said
 * only on an Android phone, where "Open the app" really opens the prices.
 */
export function GetAppBanner({
  variant = "follow",
  placement,
  askToken = "",
}: { variant?: Variant; placement?: AppPromoPlacement; askToken?: string } = {}) {
  const [platform] = useState(readPlatform);
  const where = placement ?? DEFAULT_PLACEMENT[variant];
  const { primary } = storeButtonsFor(platform);
  const openHref = variant === "prices" && platform === "android" ? androidOpenAskHref(askToken) : "";
  const titleId = `get-app-banner-title-${variant}`;

  // Owner 12/19: one picture, two words, one button. No explanations (most customers read poorly).
  // The parking card keeps its line: it is an account offer, not a "get the app" nudge.
  const title = variant === "parking" ? "Get the Laawol app" : "Get the app";
  const line = variant === "parking" ? "See your car, what you owe and every receipt in the app. Sign in with your WhatsApp number." : "";
  // The prices page offers the app only where it really opens the prices (Android); elsewhere nothing.
  if (variant === "prices" && !openHref) return null;

  // Sent: the dark card with a phone picture (owner 12/19, from his designer's drawing).
  if (variant === "sent") {
    return (
      <aside aria-labelledby={titleId} className="get-app-banner app-promo app-promo-sent" data-platform={platform}>
        <div aria-hidden="true" className="app-promo-phone">
          <i className="app-promo-phone-notch" />
          <LaawolAppIcon size={44} />
          <b data-no-translate>Laawol</b>
          <i className="app-promo-phone-home" />
        </div>
        <div className="app-promo-sent-side">
          <strong id={titleId}>{title}</strong>
          <div className="app-promo-actions">
            {primary.map((link) => (
              <StoreBadge key={link.store} link={link} placement={where} />
            ))}
          </div>
        </div>
      </aside>
    );
  }

  // Tracking and prices: one slim row under what the person came for.
  if (variant !== "parking") {
    return (
      <aside aria-labelledby={titleId} className={`get-app-banner app-promo app-promo-row app-promo-${variant}`} data-placement={where} data-platform={platform}>
        <LaawolAppIcon size={40} />
        <strong data-no-translate={openHref ? true : undefined} id={titleId}>{openHref ? "Laawol" : title}</strong>
        {openHref ? (
          <a className="app-promo-open" href={openHref} onClick={() => trackGetAppTap(where, "android", "open")}>
            Open the app
          </a>
        ) : (
          <div className="app-promo-actions">
            {primary.map((link) => (
              <StoreBadge key={link.store} link={link} placement={where} />
            ))}
          </div>
        )}
      </aside>
    );
  }

  // Parking keeps its card with one line: it is an account offer, not a "get the app" nudge.
  return (
    <aside aria-labelledby={titleId} className="get-app-banner app-promo app-promo-parking" data-platform={platform}>
      <div className="app-promo-head">
        <LaawolAppIcon size={52} />
        <div className="app-promo-words">
          <strong id={titleId}>{title}</strong>
          {line && <p>{line}</p>}
        </div>
      </div>
      <div className={`app-promo-actions${primary.length > 1 ? " both" : ""}`}>
        {primary.map((link) => (
          <StoreBadge key={link.store} link={link} placement={where} />
        ))}
      </div>
    </aside>
  );
}
