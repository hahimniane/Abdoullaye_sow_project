"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { LaawolAppIcon } from "@/components/get-app-banner";
import {
  APP_BAR_DISMISS_KEY,
  appBarDismissed,
  isCustomerSiteHost,
  isLaawolAppWebView,
  showAndroidAppBar,
  showSmartBanner,
  smartBannerContent,
  type AppPromoPlacement,
} from "@/lib/app-promo";
import { PLAY_STORE_URL, devicePlatform } from "@/lib/app-store-links";
import { trackGetAppTap } from "@/lib/customer-analytics-events";
import { currentWebLanguage } from "@/lib/language";

/** The empty element above the customer header the bar is drawn into (customer-service-entry.tsx). */
export const APP_TOP_BAR_SLOT_ID = "customer-app-bar-slot";

const SMART_BANNER_NAME = "apple-itunes-app";

function readStored(): string | null {
  try {
    return window.localStorage.getItem(APP_BAR_DISMISS_KEY);
  } catch {
    return null;
  }
}

/**
 * The small "get the app" bar at the top of a phone's screen, on the pages
 * after a request is sent, the prices page and the tracking pages only -
 * never on the request form before Send (lib/app-promo.ts).
 *
 * - iPhone: Apple's own Smart App Banner (`<meta name="apple-itunes-app">`),
 *   added while this is mounted and removed after, so it never stays on the
 *   form. Safari draws it; nothing is drawn here.
 * - Android: a slim bar (icon, Laawol, Get). "Not now" hides it for 30 days.
 * - A computer, or inside the Laawol app: nothing.
 *
 * Everything is decided after mount (the device and localStorage are not
 * known on the server), once.
 */
export function AppTopBar({ placement }: { placement: Exclude<AppPromoPlacement, "android_bar"> }) {
  const [state, setState] = useState<{ android: boolean; slot: HTMLElement | null } | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const platform = devicePlatform({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
    const inApp = isLaawolAppWebView({
      userAgent: navigator.userAgent,
      hasAppChannel: typeof (window as { LaawolCard?: unknown }).LaawolCard !== "undefined",
    });
    if (!isCustomerSiteHost(window.location.hostname)) return undefined;
    let added: HTMLMetaElement | null = null;
    if (showSmartBanner({ platform, inApp }) && !document.querySelector(`meta[name="${SMART_BANNER_NAME}"]`)) {
      added = document.createElement("meta");
      added.name = SMART_BANNER_NAME;
      added.content = smartBannerContent();
      document.head.appendChild(added);
    }
    const android = showAndroidAppBar({ platform, inApp, dismissed: appBarDismissed(readStored(), Date.now()) });
    // Decided once after mount: the device is unknown on the server.
    setState({ android, slot: document.getElementById(APP_TOP_BAR_SLOT_ID) });
    return () => {
      added?.remove();
    };
  }, []);

  if (!state?.android || hidden) return null;
  const fr = currentWebLanguage() === "fr";
  const bar = (
    <div className="app-top-bar" role="region" aria-label="Get the Laawol app on Google Play">
      <button
        aria-label="Not now"
        className="app-top-bar-close"
        onClick={() => {
          try {
            window.localStorage.setItem(APP_BAR_DISMISS_KEY, String(Date.now()));
          } catch {
            // Private browsing: hidden for this visit only.
          }
          setHidden(true);
        }}
        type="button"
      >
        <X aria-hidden="true" size={18} />
      </button>
      <LaawolAppIcon size={40} />
      <span className="app-top-bar-words">
        <strong data-no-translate>Laawol</strong>
        <small>Free on Google Play</small>
      </span>
      <a
        aria-label="Get the Laawol app on Google Play"
        className="app-top-bar-get"
        href={PLAY_STORE_URL}
        onClick={() => trackGetAppTap("android_bar", "android")}
        rel="noopener noreferrer"
        target="_blank"
      >
        {/* One word, written per language: a bare "Get" in the French dictionary would rewrite every other "Get". */}
        <span data-no-translate>{fr ? "Installer" : "Get"}</span>
      </a>
    </div>
  );
  return state.slot ? createPortal(bar, state.slot) : bar;
}
