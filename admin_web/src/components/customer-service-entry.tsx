"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeft, LogIn, X } from "lucide-react";
import type { User } from "firebase/auth";

import { usePublicCars } from "@/lib/public-cars";
import { CustomerShippingServices } from "@/components/customer-shipping-services";
import { GuestContactPanel } from "@/components/guest-contact-panel";
import { auth } from "@/lib/firebase";

// Each service panel is already gated on which service the visitor asked for,
// so only the chosen one is ever rendered - but a static import still shipped
// all four to everybody. Shipping stays eager: it is the service most links
// point at, and deferring it would put a round trip in front of the form.
const CustomerCars = dynamic(
  () => import("@/components/customer-cars").then((m) => m.CustomerCars),
  { ssr: false },
);
const CustomerParkingPools = dynamic(
  () => import("@/components/customer-parking-pools").then((m) => m.CustomerParkingPools),
  { ssr: false },
);
const GuestTracking = dynamic(
  () => import("@/components/guest-tracking").then((m) => m.GuestTracking),
  { ssr: false },
);
// Owners and staff scanning a package label get their staff view above the
// public result. Only their sessions ever load it: customers and guests are
// told apart before render, so they never download the staff code.
// The WhatsApp estimate button's page: only that link ever downloads it.
const PackageEstimatePage = dynamic(
  () => import("@/components/package-estimate-page").then((m) => m.PackageEstimatePage),
  { ssr: false },
);
const PackageAskPage = dynamic(
  () => import("@/components/package-ask-page").then((m) => m.PackageAskPage),
  { ssr: false },
);
const PackageStaffView = dynamic(
  () => import("@/components/package-staff-view").then((m) => m.PackageStaffView),
  { ssr: false },
);
import { recallGuestContact } from "@/lib/guest-contact";
import { packageCodeFrom, packageStaffCandidate } from "@/lib/package-staff";
import { APP_TOP_BAR_SLOT_ID, AppTopBar } from "@/components/app-top-bar";
import { GetAppBanner } from "@/components/get-app-banner";
import { LanguageSwitch } from "@/components/language-switch";
import { askTokenFromLocation, estimateTokenFromLocation, requestSlugFromLocation } from "@/lib/package-requests";
import type { CustomerService } from "@/lib/customer-service-intent";
import type { UserProfile } from "@/types/admin";

type CustomerServiceEntryProps = {
  authenticated: boolean;
  authenticating: boolean;
  authPanel: (initialMode: "sign-in" | "sign-up") => ReactNode;
  firebaseUser?: User | null;
  initialService: CustomerService;
  profile: UserProfile;
};

export function CustomerServiceEntry({
  authenticated,
  authenticating,
  authPanel,
  firebaseUser,
  initialService,
  profile,
}: CustomerServiceEntryProps) {
  const [authIntent, setAuthIntent] = useState<
    "account-access" | "service-continuation" | null
  >(null);
  const [continuedAfterAuth, setContinuedAfterAuth] = useState(false);
  // An anonymous session is not "authenticated" as far as the console router
  // is concerned, so the forms need to be told separately that the guest has
  // given their details and the submission may go ahead.
  const [guestReady, setGuestReady] = useState(
    // A guest who comes back still has their anonymous session but not the
    // contact that went with it - sessionStorage ends with the tab, the
    // session does not. Treat them as ready only if both survived.
    () => auth.currentUser?.isAnonymous === true && recallGuestContact() !== null,
  );
  // The mount-time check races Firebase's session restore: on a fresh
  // navigation (the tracking page's Continue-to-booking most of all)
  // `auth.currentUser` is still null for a moment, so a guest whose session
  // AND contact both survived was asked for their email and phone again.
  // Re-answer once the restored session actually arrives.
  useEffect(() => {
    if (firebaseUser?.isAnonymous === true && recallGuestContact() !== null) {
      setGuestReady(true);
    }
  }, [firebaseUser]);
  const [accountMode, setAccountMode] = useState<"sign-in" | "sign-up">(
    "sign-in",
  );
  const pendingContinuation = useRef<((ready: boolean) => void) | null>(null);
  const authOpen = authIntent !== null;

  function finishContinuation(ready: boolean) {
    const resolve = pendingContinuation.current;
    pendingContinuation.current = null;
    resolve?.(ready);
  }

  // The submit that opened this sheet waits on this promise. Resolving true
  // lets it go on to Stripe; resolving false (close / replace) aborts it
  // without creating a shipment.
  function askHowToContinue(): Promise<boolean> {
    finishContinuation(false);
    return new Promise((resolve) => {
      pendingContinuation.current = resolve;
      setAuthIntent("service-continuation");
    });
  }
  const guestAllowed = initialService === "barrel";
  // The container-line code the tracking page is on: the label's code from
  // the URL at arrival, then whatever the lookup box last found.
  const [packageCode, setPackageCode] = useState(() =>
    typeof window === "undefined" || initialService !== "tracking"
      ? ""
      : packageCodeFrom(new URLSearchParams(window.location.search).get("code")),
  );
  const staffCandidate =
    initialService === "tracking" &&
    authenticated &&
    packageStaffCandidate({
      profile,
      signedIn: Boolean(firebaseUser),
      isAnonymous: firebaseUser?.isAnonymous === true,
    });
  const cars = usePublicCars(initialService === "cars");
  // A request link (/r/<slug>) opens the barrel tab's request form on that
  // business; the estimate link (/e/<token>) opens the estimate page.
  const [{requestSlug, estimateToken, askToken}] = useState(() => {
    if (typeof window === "undefined") return {requestSlug: "", estimateToken: "", askToken: ""};
    return {
      requestSlug: requestSlugFromLocation(window.location.pathname, window.location.search),
      estimateToken: estimateTokenFromLocation(window.location.pathname, window.location.search),
      askToken: askTokenFromLocation(window.location.pathname, window.location.search),
    };
  });
  // Freight is part of Send a package: an old freight link is already
  // mapped to "barrel" (customer-service-intent.ts).
  // One door (ONE_DOOR_CARS): the old car transport link opens the same form
  // with a car already added; CustomerShippingServices maps "transport" to it.
  const shippingService:
    | "barrel"
    | "transport"
    | null =
    initialService === "barrel" || initialService === "package-request"
      ? "barrel"
      : initialService === "car-transport"
        ? "transport"
        : null;
  const authLabel =
    initialService === "tracking"
      ? "Open your account"
      : initialService === "cars"
      ? "Save your car request"
      : initialService === "parking"
        ? "Save your parking request"
        : initialService === "shared-barrels"
          ? "Save your shared-barrel request"
          : initialService === "car-transport"
            ? "Save your car transport request"
            : initialService === "barrel"
              ? "Save your barrel request"
              : "Save your package request";

  useEffect(() => {
    if (!authenticated || !authOpen) return;
    setAuthIntent(null);
    setContinuedAfterAuth(true);
    const resolve = pendingContinuation.current;
    pendingContinuation.current = null;
    resolve?.(true);
  }, [authOpen, authenticated]);

  return (
    <div className="customer-entry-shell">
      {/* The phone's small "get the app" bar (app-top-bar.tsx) is drawn here, above the header, on the
          sent screen, the prices page and the tracking pages only. */}
      <div id={APP_TOP_BAR_SLOT_ID} />
      {initialService === "package-ask" && <AppTopBar placement="prices" />}
      {initialService === "tracking" && !staffCandidate && <AppTopBar placement="tracking" />}
      <header className="customer-entry-header">
        <a aria-label="Laawol Digital" className="customer-entry-brand" href="https://laawoldigital.com">
          <span className="brand-badge">Laawol Digital</span>
          <span>
            <strong>Prepare your service request</strong>
            <small>
              {initialService === "tracking"
                ? "Check a booking without signing in."
                : initialService === "package-estimate"
                  ? "Your estimate, ready to confirm."
                  : initialService === "package-ask"
                    ? "Your prices, ready to choose."
                  : "Compare services and prepare your request."}
            </small>
          </span>
        </a>
        <div className="customer-entry-header-actions">
          <a className="text-button" href="https://laawoldigital.com/services.html">
            <ArrowLeft aria-hidden="true" size={16} />
            Explore services
          </a>
          <LanguageSwitch />
          {authenticated ? (
            <a className="secondary-button" href="/">
              Open my workspace
            </a>
          ) : (
            <button
              className="secondary-button"
              onClick={() => {
                setAccountMode("sign-in");
                setAuthIntent("account-access");
              }}
              type="button"
            >
              <LogIn aria-hidden="true" size={16} />
              Sign in
            </button>
          )}
        </div>
      </header>

      <main className="customer-entry-main">
        {continuedAfterAuth && (
          <div className="info-band" role="status">
            Your request is ready to continue.
          </div>
        )}
        {/* A business's request link (/r/<slug>, the printed QR) lands here
            when the app is not installed: offer the app first, the form stays
            right below. */}
        {requestSlug && !staffCandidate && <GetAppBanner placement="request_link" />}
        {shippingService && (
          <CustomerShippingServices
            authenticated={authenticated}
            guestReady={guestReady}
            initialService={shippingService}
            onAuthenticationRequired={askHowToContinue}
            profile={profile}
            requestSlug={requestSlug}
          />
        )}
        {["parking", "shared-barrels"].includes(initialService) && (
          <CustomerParkingPools
            authenticated={authenticated}
            firebaseUser={firebaseUser}
            initialArea={
              initialService === "shared-barrels" ? "pools" : "parking"
            }
            onAuthenticationRequired={() =>
              setAuthIntent("service-continuation")
            }
            profile={profile}
          />
        )}
        {initialService === "cars" && (
          <CustomerCars
            authenticated={authenticated}
            firebaseUser={firebaseUser}
            onAuthenticationRequired={() =>
              setAuthIntent("service-continuation")
            }
            profile={profile}
            state={cars}
          />
        )}
        {staffCandidate && packageCode && (
          <PackageStaffView code={packageCode} firebaseUser={firebaseUser} profile={profile} />
        )}
        {initialService === "package-estimate" && (
          <PackageEstimatePage token={estimateToken} />
        )}
        {initialService === "package-ask" && <PackageAskPage token={askToken} />}
        {initialService === "tracking" && (
          <GuestTracking
            authenticated={authenticated}
            onAccountAccess={(mode) => {
              setAccountMode(mode);
              setAuthIntent("account-access");
            }}
            onFound={(code) => {
              const next = packageCodeFrom(code);
              if (next) setPackageCode(next);
            }}
            offerApp={!staffCandidate}
          />
        )}
        <nav className="customer-other-services">
          <a className="text-button" href="https://laawoldigital.com/services.html">Other services</a>
        </nav>
      </main>

      {authOpen && (
        <div
          aria-labelledby="customer-auth-title"
          aria-modal="true"
          className="customer-auth-overlay"
          role="dialog"
        >
          <div className="customer-auth-sheet">
            <div className="customer-auth-context">
              <div>
                <span className="customer-service-kicker">Almost there</span>
                <h2 id="customer-auth-title">
                  {authIntent === "account-access"
                    ? "Access your Laawol account"
                    : guestAllowed
                      ? "How would you like to continue?"
                      : authLabel}
                </h2>
                {authIntent === "account-access" ? (
                  <p>
                    Sign in to open your workspace, or create an account if you
                    are new to Laawol.
                  </p>
                ) : guestAllowed ? (
                  <p>
                    Continue as a guest, or use a Laawol account. Either way
                    your request stays exactly as you filled it in.
                  </p>
                ) : (
                  <p>
                    Sign in or create a free account to save this request and
                    continue. Your details will stay here.
                  </p>
                )}
              </div>
              <button
                aria-label="Close account access"
                className="icon-button"
                disabled={authenticating}
                onClick={() => {
                  finishContinuation(false);
                  setAuthIntent(null);
                }}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            {authenticating ? (
              <div className="customer-auth-progress" role="status">
                <span className="loading-spinner" />
                Securing your account and restoring the request...
              </div>
            ) : authIntent === "service-continuation" && guestAllowed ? (
              <div className="customer-auth-choice">
                <GuestContactPanel
                  busy={authenticating}
                  onContinued={() => {
                    // A guest holds an anonymous session, which the console
                    // router does not count as authenticated, so the effect
                    // that closes this sheet after a sign-in never fires for
                    // them. Close it here or the overlay sits over the form
                    // they just came back to finish. Resolving the waiting
                    // submit is what actually opens Stripe - without it the
                    // customer is dumped back on Review & pay.
                    setAuthIntent(null);
                    setGuestReady(true);
                    setContinuedAfterAuth(true);
                    finishContinuation(true);
                  }}
                />
                <div className="customer-auth-divider">
                  <span>or</span>
                </div>
                <details className="customer-auth-account">
                  <summary>Use a Laawol account instead</summary>
                  {authPanel("sign-up")}
                </details>
              </div>
            ) : (
              authPanel(
                authIntent === "account-access" ? accountMode : "sign-up",
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
