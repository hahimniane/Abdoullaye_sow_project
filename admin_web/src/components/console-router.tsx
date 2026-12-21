"use client";

import { rememberAdClick } from "@/lib/ad-conversion";
import { packageAudience } from "@/lib/request-audience";
import { prefetchPackageOptions, type PackageOptionsAnswer } from "@/lib/package-request-options";
import { requestSlugFromLocation } from "@/lib/package-requests";
import { effectiveProfile } from "@/lib/full-access";
import { FormEvent, useEffect, useRef, useState } from "react";
import { CONSOLE_TITLES } from "@/lib/document-title";
import dynamic from "next/dynamic";
import {
  User,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { MailCheck, RefreshCw, Send, ShieldCheck, Smartphone } from "lucide-react";

import {
  type ConsoleHost,
  consoleHostKind,
  offersPhoneSignIn,
} from "@/lib/console-host";
import { DisclosureCheckbox } from "@/components/disclosure-checkbox";
import { CustomerPhoneField } from "@/components/customer-phone-field";
import { PhoneSignIn } from "@/components/phone-sign-in";
import { completePhoneSignInOnce } from "@/lib/phone-accounts-client";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { SOCIAL_SIGN_IN_COPY, isSocialAccount } from "@/lib/social-sign-in";
import {
  completeSocialSignInOnce,
  linkPendingSocialCredential,
} from "@/lib/social-sign-in-client";
import { consoleAccessLost, resolveConsoleKind, serviceEntryApplies } from "@/lib/console-routing";
import { customerServiceFromLocation } from "@/lib/customer-service-intent";
import { effectiveServiceIntent, isPlainAddress } from "@/lib/customer-default-service";
import { BusinessCardPage } from "@/components/business-card-page";
import { ItemTagPage } from "@/components/item-tag-page";
import { StaffInvitePage } from "@/components/staff-invite-page";
import { inviteCodeFromPath, normalizeInviteCode } from "@/lib/points";
import { rememberInviteCode } from "@/lib/points-client";
import { legalAcceptance } from "@/lib/disclosures";
import { auth, db, functions } from "@/lib/firebase";
import { useFrenchDomTranslation } from "@/lib/french-dom-runtime";
import { isValidPhone } from "@/lib/phone";
import { createSessionGate } from "@/lib/auth-session-gate";
import {
  PROFILE_ATTEMPTS,
  PROFILE_ATTEMPT_TIMEOUT_MS,
  PROFILE_RETRY_DELAY_MS,
  refreshTokenSoftly,
  withRetries,
  withTimeout,
} from "@/lib/console-boot";
import type { FirestoreRow, UserProfile } from "@/types/admin";

// The three consoles are split out of the entry bundle. Each one is reachable
// only after the router has decided who is signed in, and the admin console
// alone is larger than everything else the page loads - a signed-out visitor
// opening a booking form was downloading all three and parsing them before the
// form could appear. `ssr: false` is the honest setting here: this is a static
// export and the router is a client component either way.
//
// Firebase, the sign-in card and the guest service entry stay eager. They are
// what the first paint actually needs, and deferring them would only move the
// wait rather than remove it.
// The same panel the router already shows while it works out who you are, so
// handing over to a lazily loaded console looks like the boot continuing
// rather than the page blanking.
const consoleLoading = () => (
  <div className="app-shell">
    <div className="center-panel">
      <RefreshCw className="spin" size={28} />
      <p>Opening console...</p>
    </div>
  </div>
);

const AdminConsole = dynamic(
  () => import("@/components/admin-console").then((m) => m.AdminConsole),
  { ssr: false, loading: consoleLoading },
);
const BusinessConsole = dynamic(
  () => import("@/components/business-console").then((m) => m.BusinessConsole),
  { ssr: false, loading: consoleLoading },
);
const CustomerConsole = dynamic(
  () => import("@/components/customer-console").then((m) => m.CustomerConsole),
  { ssr: false, loading: consoleLoading },
);
// A booking link's service entry (and the 6,000-line shipping forms behind
// it) is fetched only when the URL asks for a service. A plain sign-in visit
// never downloads it.
const CustomerServiceEntry = dynamic(
  () => import("@/components/customer-service-entry").then((m) => m.CustomerServiceEntry),
  { ssr: false, loading: consoleLoading },
);

const previewCustomerUser = {
  uid: "customer-preview",
  email: "customer@example.com",
  phoneNumber: "+12015550100",
} as User;

const previewCustomerProfile: UserProfile = {
  id: "customer-preview",
  role: "customer",
  fullName: "Preview Customer",
  email: "customer@example.com",
  phone: "+12015550100",
};

const previewBusinessUser = {
  uid: "business-preview",
  email: "owner@atlanticexports.com",
} as User;

const previewBusinessProfile: UserProfile = {
  id: "business-preview",
  role: "businessOwner",
  fullName: "Atlantic Owner",
  email: "owner@atlanticexports.com",
  businessId: "atlantic_exports",
  businessName: "Atlantic Exports",
  businessServices: [
    "barrelShipping",
    "sharedBarrels",
    "freight",
    "carSales",
    "carTransport",
    "carParking",
    "inventory",
  ],
};

const previewBusiness: FirestoreRow = {
  id: "atlantic_exports",
  name: "Atlantic Exports",
  phone: "+1 201 555 0120",
  email: "owner@atlanticexports.com",
  website: "https://atlanticexports.example.com",
  serviceNote: "Vehicle and shipping services for West Africa.",
  status: "changes_requested",
  enabledServices: [
    "barrelShipping",
    "sharedBarrels",
    "freight",
    "carSales",
    "carTransport",
    "carParking",
    "inventory",
  ],
  addressLine1: "410 East 138th Street",
  city: "Bronx",
  country: "United States",
  state: "NY",
  carHoldPricingMode: "flat",
  carHoldFlatFee: 500,
  carHoldDailyRate: 100,
  carHoldMaxDays: 14,
  freightPickupAvailable: true,
  freightPickupModel: "borough",
  freightPickupBoroughPrices: {
    Bronx: 40,
    Brooklyn: 55,
    Manhattan: 50,
    Queens: 55,
    "Staten Island": 65,
  },
  // Only the rows this business disagrees with. Everything else stays on the
  // platform's starting number, which is what most businesses will look like.
  freightCategoryRates: {electronics: 2.5},
  freightCustomCategories: [
    {
      id: "auto-parts",
      label: "Auto parts",
      hint: "Brake pads, filters, small engine parts",
      multiplier: 1.4,
    },
  ],
  freightCoverageEnabled: true,
  freightDestinationDeliveryAvailable: true,
  freightDestinationDeliveryFee: 15,
  parkingAddressLine1: "410 East 138th Street",
  parkingCity: "Bronx",
  parkingCountry: "United States",
  parkingState: "NY",
  parkingTotalSpaces: 48,
  parkingBlockedSpaces: 4,
  parkingDailyRate: 25,
  parkingWeeklyRate: 150,
  parkingMonthlyRate: 525,
  parkingMinimumDays: 2,
  parkingPickupAvailable: true,
  parkingPickupFee: 45,
  parkingInstructions: "Use the freight entrance on 139th Street.",
  stripeAccountId: "acct_atlantic_pending",
  chargesEnabled: false,
  payoutsEnabled: false,
  stripeRequirements: {
    currentlyDue: ["external_account", "business_profile.url"],
    pastDue: [],
    pendingVerification: [],
    disabledReason: "requirements.pending_verification",
  },
  verificationDocuments: {
    shippingAuthority: {
      fileName: "Warehouse agreement.pdf",
      url: "https://example.com/warehouse.pdf",
      status: "needs_changes",
    },
  },
  verificationReview: {
    note: "Complete Stripe updates in Stripe. Laawol only needs current freight or warehouse authority here.",
    documents: {
      shippingAuthority: {
        status: "needs_changes",
        note: "Upload a current agreement or freight-forwarder authority.",
      },
    },
  },
};

/** Signed in with a phone (a code or a text) and no email on the account. */
function phoneOnlyAccount(user: User) {
  return !user.isAnonymous && Boolean(user.phoneNumber) && !user.email;
}

/**
 * The profile, read once - retried quietly on a slow or failed first try
 * (console-boot.ts), each try bounded so the spinner always resolves.
 */
async function loadProfile(uid: string, keepGoing: () => boolean) {
  return withRetries(
    () => withTimeout(getDoc(doc(db, "users", uid)), PROFILE_ATTEMPT_TIMEOUT_MS, "profile-load-timeout"),
    {attempts: PROFILE_ATTEMPTS, delayMs: PROFILE_RETRY_DELAY_MS, keepGoing},
  );
}

type PreviewStripeState = "none" | "pending" | "ready";

function resolvePreviewStripeState(value: string | null): PreviewStripeState {
  if (value === "pending" || value === "ready") return value;
  return "none";
}

function businessForPreviewStripeState(state: PreviewStripeState): FirestoreRow {
  if (state === "ready") {
    return {
      ...previewBusiness,
      status: "approved",
      stripeAccountId: "acct_atlantic_ready",
      chargesEnabled: true,
      payoutsEnabled: true,
      stripeRequirements: {
        currentlyDue: [],
        pastDue: [],
        pendingVerification: [],
        disabledReason: "",
      },
    };
  }

  if (state === "pending") return previewBusiness;

  return {
    ...previewBusiness,
    stripeAccountId: "",
    chargesEnabled: false,
    payoutsEnabled: false,
    stripeRequirements: {
      currentlyDue: [],
      pastDue: [],
      pendingVerification: [],
      disabledReason: "requirements.pending_verification",
    },
  };
}

export function ConsoleRouter() {
  useFrenchDomTranslation();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileMissing, setProfileMissing] = useState(false);
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [previewConsole, setPreviewConsole] = useState<"admin" | "business" | "customer">("admin");
  const [previewStripeState, setPreviewStripeState] = useState<PreviewStripeState>("none");
  const [profileRetry, setProfileRetry] = useState(0);
  const [addressIntent, setServiceIntent] = useState(
    null as ReturnType<typeof customerServiceFromLocation>,
  );
  const [hostKind, setHostKind] = useState<ReturnType<typeof consoleHostKind>>("business");
  const [plainAddress, setPlainAddress] = useState(false);
  useEffect(() => {
    setHostKind(consoleHostKind(window.location.hostname));
    setPlainAddress(isPlainAddress(window.location.search));
  }, []);
  // A signed-out visitor on the customer host with no service lands on the send form, not a sign-in wall.
  const serviceIntent = effectiveServiceIntent({
    intent: addressIntent,
    host: hostKind,
    signedIn: Boolean(firebaseUser && !firebaseUser.isAnonymous),
    ready: !booting && !previewMode,
    plainAddress,
  });

  useEffect(() => {
    // Came from our ChatGPT ad: kept on this device until a request is sent.
    rememberAdClick();
    // A friend's invite link (laawoldigital.com/i/AMINATA7): keep the code for
    // after sign-in and carry on to the normal sign-in page. Item-tag codes
    // have a dash, so the two never collide.
    // On the live site the host rewrites /i/CODE to /?invite=CODE.
    const invite = inviteCodeFromPath(window.location.pathname) ||
      normalizeInviteCode(new URLSearchParams(window.location.search).get("invite"));
    if (invite) {
      rememberInviteCode(invite);
      window.history.replaceState(null, "", "/");
    }
    const intent = customerServiceFromLocation(window.location.pathname, window.location.search);
    setServiceIntent(intent);
    // "Send a package": ask for the businesses now, while the form's code is
    // still downloading, instead of after it has arrived
    // (lib/package-request-options.ts). The form picks this request up.
    if (intent === "barrel" || intent === "package-request") {
      const slug = requestSlugFromLocation(window.location.pathname, window.location.search);
      void packageAudience().then((audience) => prefetchPackageOptions(
        slug,
        (data) =>
          httpsCallable<Record<string, unknown>, PackageOptionsAnswer>(functions, "listPackageRequestOptions")(data)
            .then((result) => result.data),
        audience,
      )).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const localPreview =
      url.searchParams.get("preview") === "1" &&
      ["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (localPreview) {
      setPreviewMode(true);
      const requestedConsole = url.searchParams.get("console");
      setPreviewConsole(
        requestedConsole === "business" ? "business" :
        requestedConsole === "customer" ? "customer" : "admin",
      );
      setPreviewStripeState(resolvePreviewStripeState(url.searchParams.get("stripe")));
      setBooting(false);
      return undefined;
    }
    let active = true;
    // Ties profile loads and the live profile follower to the auth session
    // that started them: sign-out or an account switch ends both.
    const gate = createSessionGate();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      // A new session: any load or listener from the previous one stops here.
      const isCurrent = gate.begin();
      setFirebaseUser(user);
      setProfile(null);
      setProfileMissing(false);
      setAuthError("");
      if (!user) {
        setBooting(false);
        return;
      }
      // A guest's anonymous sign-in is still in flight when this listener
      // fires. Forcing a token refresh here raced that promise and the guest
      // panel reported it as "Check your connection". Guests also have no
      // profile until checkout writes one, so booting them through the
      // account spinner unmounted the panel they were still submitting.
      if (user.isAnonymous) {
        setProfileMissing(true);
        setBooting(false);
        return;
      }
      setBooting(true);
      try {
        // Storage rules read role/businessId/etc. from the ID token's custom
        // claims. Those claims are set server-side (syncUserCustomClaims)
        // whenever the Firestore profile changes, but a cached token doesn't
        // pick that up until it naturally expires (~1hr). Force a refresh on
        // every session load so a stale token never causes storage/unauthorized.
        // A refresh that fails or is slow no longer stops the console: the
        // current token still reads the profile (console-boot.ts).
        await refreshTokenSoftly(user);
        if (!active || !isCurrent()) return;
        const keepGoing = () => active && isCurrent();
        let snap = await loadProfile(user.uid, keepGoing);
        if (!active || !isCurrent()) return;
        // A first sign-in by text: the profile is written by
        // completePhoneSignIn (docs/PHONE_ACCOUNTS.md §5.3), which the
        // sign-in form may still be waiting on. Wait for the same call -
        // one request either way - then read the profile again, instead of
        // showing a phone account the invitation setup.
        if (!snap.exists() && phoneOnlyAccount(user)) {
          await completePhoneSignInOnce(user.uid).catch(() => undefined);
          if (!active || !isCurrent()) return;
          snap = await loadProfile(user.uid, keepGoing);
          if (!active || !isCurrent()) return;
        }
        // A first Google sign-in: the server makes a customer profile (never
        // business or platform access), or leaves the account to a waiting
        // invitation - which then shows the invitation setup below. An
        // existing account (same email) already has its profile and never
        // gets here.
        if (!snap.exists() && isSocialAccount(user.providerData)) {
          try {
            await completeSocialSignInOnce(user.uid);
          } catch {
            if (!active || !isCurrent()) return;
            setAuthError(SOCIAL_SIGN_IN_COPY.profileFailed);
            return;
          }
          if (!active || !isCurrent()) return;
          snap = await loadProfile(user.uid, keepGoing);
          if (!active || !isCurrent()) return;
        }
        if (!snap.exists()) {
          setProfileMissing(true);
          return;
        }
        setProfileMissing(false);
        // A full-access staff member sees the owner's screens
        // (docs/STAFF_FULL_ACCESS.md); the server checks the same way.
        setProfile(effectiveProfile({id: snap.id, ...snap.data()}) as UserProfile);
        // The access the session opened with, for noticing its removal.
        let lastLive: UserProfile | null = {id: snap.id, ...snap.data()} as UserProfile;
        let cutting = false;
        // Removal cuts access at once (docs/STAFF_PHONE_INVITES.md §5): the
        // server revoked the refresh tokens when it removed the access, so a
        // forced refresh fails and the session ends now instead of within
        // the hour. A refresh that still works (no revocation) just keeps
        // the session on the console its new profile opens.
        const cutIfAccessLost = (next: UserProfile | null) => {
          const lost = consoleAccessLost(lastLive, next);
          lastLive = next;
          if (!lost || cutting) return;
          cutting = true;
          user.getIdToken(true)
            .catch(() => signOut(auth).catch(() => undefined))
            .finally(() => {
              cutting = false;
            });
        };
        // The one-time load above decides the ROLE quickly (with a timeout),
        // but a session-long copy goes stale the moment the profile changes
        // server-side: verify a phone and the console kept saying "Not
        // verified" - banner and badge contradicting each other on the same
        // screen - until a full reload. Keep following the document for the
        // rest of the session.
        const follow = onSnapshot(
          doc(db, "users", user.uid),
          (live) => {
            if (!active || !isCurrent()) return;
            if (!live.exists()) {
              cutIfAccessLost(null);
              return;
            }
            const next = {id: live.id, ...live.data()} as UserProfile;
            setProfile(effectiveProfile(next) as UserProfile);
            cutIfAccessLost(next);
          },
          // Losing read access (e.g. right after sign-out) just ends the
          // follow; the one-time load already decided the console.
          () => undefined,
        );
        gate.follow(isCurrent, follow);
      } catch {
        if (!active || !isCurrent()) return;
        setAuthError("The connection is slow. We could not safely load your account role.");
        // Keep listening behind the message: the moment the profile answers,
        // open the console by itself - the same as pressing Retry.
        const heal = onSnapshot(
          doc(db, "users", user.uid),
          (live) => {
            if (!active || !isCurrent() || !live.exists()) return;
            setProfileRetry((value) => value + 1);
          },
          () => undefined,
        );
        gate.follow(isCurrent, heal);
      } finally {
        if (active && isCurrent()) setBooting(false);
      }
    });
    return () => {
      active = false;
      gate.close();
      unsubscribe();
    };
  }, [profileRetry]);

  if (previewMode) {
    if (previewConsole === "business") {
      return (
        <BusinessConsole
          firebaseUser={previewBusinessUser}
          profile={previewBusinessProfile}
          previewBusiness={businessForPreviewStripeState(previewStripeState)}
          onSignOut={() => setPreviewMode(false)}
        />
      );
    }
    if (previewConsole === "customer") {
      return (
        <CustomerConsole
          firebaseUser={previewCustomerUser}
          profile={previewCustomerProfile}
          onSignOut={() => setPreviewMode(false)}
        />
      );
    }
    return <AdminConsole />;
  }

  const resolvedKind = profile ? resolveConsoleKind(profile.role) : null;
  if (serviceIntent && serviceEntryApplies(serviceIntent, resolvedKind)) {
    // A shop's inventory tag scanned with a phone camera: a plain notice, no
    // sign-in and nothing read about the product (see item-tag-page.tsx).
    if (serviceIntent === "item-tag") return <ItemTagPage />;
    // A business card's QR (/c/<code>): the card, no sign-in.
    if (serviceIntent === "business-card") return <BusinessCardPage />;
    // A staff invitation's Accept button (/j/<token>): the page handles the
    // signed-out, matching-number and other-account states itself.
    if (serviceIntent === "staff-invite") {
      return <StaffInvitePage firebaseUser={firebaseUser} />;
    }
    return (
      <CustomerServiceEntry
        authenticated={Boolean(firebaseUser && profile)}
        authenticating={
          booting && Boolean(firebaseUser && !firebaseUser.isAnonymous)
        }
        authPanel={(initialMode) => (
          <RoleSignInCard
            authError={authError}
            embedded
            initialMode={initialMode}
            key={initialMode}
          />
        )}
        firebaseUser={firebaseUser}
        initialService={serviceIntent}
        profile={
          profile ?? {
            id: "guest",
            role: "customer",
          }
        }
      />
    );
  }

  if (booting) {
    return (
      <div className="app-shell">
        <div className="center-panel">
          <RefreshCw className="spin" size={28} />
          <p>Opening console...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    if (firebaseUser && profileMissing && !firebaseUser.isAnonymous) {
      return (
        <AccessInvitationSetup
          firebaseUser={firebaseUser}
          onActivated={() => setProfileRetry((value) => value + 1)}
          onSignOut={() => signOut(auth)}
        />
      );
    }
    if (firebaseUser && authError) {
      return (
        <ConsoleLoadError
          message={authError}
          onRetry={() => setProfileRetry((value) => value + 1)}
          onSignOut={() => signOut(auth)}
        />
      );
    }
    return <RoleSignInCard authError={authError} />;
  }

  const consoleKind = resolveConsoleKind(profile.role);

  if (consoleKind === "admin") {
    return <AdminConsole />;
  }

  if (consoleKind === "business") {
    return (
      <BusinessConsole
        firebaseUser={firebaseUser}
        profile={profile}
        onSignOut={() => signOut(auth)}
      />
    );
  }

  if (consoleKind === "customer") {
    return (
      <CustomerConsole
        firebaseUser={firebaseUser}
        profile={profile}
        onSignOut={() => signOut(auth)}
      />
    );
  }

  return (
    <div className="app-shell">
      <RoleSignInCard authError="This account role is not supported. Contact Laawol support." />
    </div>
  );
}

function accessActivationError(error: unknown) {
  const record =
    error && typeof error === "object"
      ? (error as {
          code?: unknown;
          details?: {reason?: unknown};
        })
      : {};
  const value = String(record.code ?? "");
  const reason = String(record.details?.reason ?? "");
  if (value === "auth/too-many-requests") {
    return "Too many verification emails were requested. Wait a few minutes and try again.";
  }
  if (value === "auth/network-request-failed" || value === "functions/unavailable") {
    return "The access service could not be reached. Check your connection and try again.";
  }
  if (
    value === "functions/not-found" ||
    reason === "active-invitation-not-found"
  ) {
    return "No active invitation was found for this account. Ask the sender to resend it.";
  }
  if (reason === "invitation-selection-required") {
    return "More than one active invitation was found. Ask Laawol support to choose the correct access.";
  }
  if (
    reason === "invitation-expired" ||
    reason === "invitation-not-pending"
  ) {
    return "This invitation has expired or was cancelled. Ask the sender to resend it.";
  }
  if (
    value === "functions/failed-precondition" ||
    reason === "verified-email-required"
  ) {
    return "This invitation cannot be activated yet. Ask the sender to resend it.";
  }
  return "We could not activate this invitation. Try again or ask the sender to resend it.";
}

function AccessInvitationSetup({
  firebaseUser,
  onActivated,
  onSignOut,
}: {
  firebaseUser: User;
  onActivated: () => void;
  onSignOut: () => void;
}) {
  const [emailVerified, setEmailVerified] = useState(
    firebaseUser.emailVerified,
  );
  const [busy, setBusy] = useState<"" | "sending" | "activating">("");
  const [verificationCooldown, setVerificationCooldown] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const activationInFlight = useRef(false);

  useEffect(() => {
    if (!verificationCooldown) return undefined;
    const timer = window.setTimeout(
      () => setVerificationCooldown(false),
      60_000,
    );
    return () => window.clearTimeout(timer);
  }, [verificationCooldown]);

  async function sendVerification() {
    if (busy || verificationCooldown) return;
    setBusy("sending");
    setNotice("");
    setError("");
    try {
      auth.languageCode = document.documentElement.lang.startsWith("fr")
        ? "fr"
        : "en";
      await sendEmailVerification(auth.currentUser ?? firebaseUser);
      setVerificationCooldown(true);
      setNotice(
        "Verification email sent. Open the link, then return here to continue.",
      );
    } catch (sendError) {
      setError(accessActivationError(sendError));
    } finally {
      setBusy("");
    }
  }

  async function activateInvitation() {
    if (busy || activationInFlight.current) return;
    activationInFlight.current = true;
    setBusy("activating");
    setNotice("");
    setError("");
    try {
      const currentUser = auth.currentUser ?? firebaseUser;
      await currentUser.reload();
      const refreshedUser = auth.currentUser ?? currentUser;
      if (refreshedUser.uid !== firebaseUser.uid) {
        throw new Error("invitation-auth-user-changed");
      }
      const verified = refreshedUser.emailVerified === true;
      setEmailVerified(verified);
      if (!verified) {
        setNotice(
          "Firebase has not confirmed the email yet. Open the verification link, then try again.",
        );
        return;
      }
      await refreshedUser.getIdToken(true);
      await httpsCallable(functions, "acceptAccessInvitation")({});
      onActivated();
    } catch (activationError) {
      try {
        const recoveredProfile = await loadProfile(firebaseUser.uid, () => true);
        if (recoveredProfile.exists()) {
          onActivated();
          return;
        }
      } catch {
        // Preserve the original activation error when recovery cannot confirm
        // that a concurrent attempt already created the profile.
      }
      setError(accessActivationError(activationError));
    } finally {
      activationInFlight.current = false;
      setBusy("");
    }
  }

  return (
    <div className="app-shell">
      <main className="access-activation-screen">
        <section
          aria-labelledby="access-activation-title"
          className="access-activation-card"
        >
          <div className="access-activation-mark" aria-hidden="true">
            {emailVerified ? <ShieldCheck size={28} /> : <MailCheck size={28} />}
          </div>
          <div className="access-activation-copy">
            <span>Invitation security</span>
            <h1 id="access-activation-title">Finish setting up your access</h1>
            <p>
              Your password is ready. Verify the invited email, then Laawol
              will activate the platform or business role assigned to you.
            </p>
            <strong>{firebaseUser.email}</strong>
          </div>
          <ol className="access-activation-steps">
            <li className="complete">
              <span>1</span>
              <div>
                <strong>Password created</strong>
                <small>Your password is never shared with the inviter.</small>
              </div>
            </li>
            <li className={emailVerified ? "complete" : ""}>
              <span>2</span>
              <div>
                <strong>Verify invited email</strong>
                <small>
                  This confirms the invitation belongs to the signed-in person.
                </small>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Activate assigned access</strong>
                <small>Laawol opens the correct workspace and permissions.</small>
              </div>
            </li>
          </ol>
          {notice && <div className="info-band" role="status">{notice}</div>}
          {error && <div className="error-box" role="alert">{error}</div>}
          <div className="access-activation-actions">
            {!emailVerified && (
              <button
                className="secondary-button"
                disabled={Boolean(busy) || verificationCooldown}
                onClick={sendVerification}
                type="button"
              >
                {busy === "sending" ? (
                  <RefreshCw className="spin" size={16} />
                ) : (
                  <Send size={16} />
                )}
                {busy === "sending"
                  ? "Sending verification email..."
                  : verificationCooldown
                    ? "Verification email sent"
                    : "Send verification email"}
              </button>
            )}
            <button
              className="primary-button"
              disabled={Boolean(busy)}
              onClick={activateInvitation}
              type="button"
            >
              {busy === "activating" && (
                <RefreshCw className="spin" size={16} />
              )}
              {busy === "activating"
                ? "Activating access..."
                : emailVerified
                  ? "Activate my access"
                  : "I verified — continue"}
            </button>
          </div>
          <button className="text-button" onClick={onSignOut} type="button">
            Sign out and use another account
          </button>
        </section>
      </main>
    </div>
  );
}

function ConsoleLoadError({
  message,
  onRetry,
  onSignOut,
}: {
  message: string;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="app-shell">
      <div className="center-panel">
        <h2>We could not open your console</h2>
        <p>{message}</p>
        <p>Retry without signing out or losing your session.</p>
        <div className="button-row">
          <button className="primary-button" type="button" onClick={onRetry}>
            <RefreshCw size={16} /> Retry
          </button>
          <button className="secondary-button" type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

function RoleSignInCard({
  authError,
  embedded = false,
  initialMode = "sign-in",
}: {
  authError: string;
  embedded?: boolean;
  initialMode?: "sign-in" | "sign-up";
}) {
  const [mode, setMode] = useState<"sign-in" | "sign-up" | "forgot">(
    initialMode,
  );
  // Decided after mount: the same bundle serves all three hosts, and the
  // prerendered HTML must match the first client render on every one of
  // them. Until it resolves, the panel shows the customer shape.
  const [consoleHost, setConsoleHost] = useState<ConsoleHost>("customer");
  useEffect(() => {
    const host = consoleHostKind(window.location.hostname);
    setConsoleHost(host);
    // The business and admin consoles have no self-serve account to create:
    // a sign-up here only ever made a customer account that the business
    // domain then routed straight back to the customer workspace.
    if (host !== "customer") {
      setMode((current) => (current === "sign-up" ? "sign-in" : current));
    }
    // The shared static page carries the customer site's title ("Send a
    // barrel..."): the business and admin sign-in tabs say what they are.
    if (host === "customer") return undefined;
    const apply = () => {
      document.title = CONSOLE_TITLES[host];
    };
    apply();
    const frame = requestAnimationFrame(apply);
    return () => cancelAnimationFrame(frame);
  }, []);
  const customerSignUp = consoleHost === "customer";
  const phoneSignInOffered = offersPhoneSignIn(consoleHost);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // "Sign in with your phone" (customer and business hosts): a WhatsApp or text code
  // instead of the email and password. Its own panel, not a nested form.
  const [phoneMode, setPhoneMode] = useState(false);
  // Continue with Google is running: the other sign-in buttons wait.
  const [googleBusy, setGoogleBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || googleBusy) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      if (mode === "forgot") {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice("Password reset email sent. Check your inbox.");
        return;
      }
      if (mode === "sign-up") {
        if (!isValidPhone(phone)) {
          throw new Error("Enter a valid phone number with 7 to 15 digits.");
        }
        if (!accepted) {
          throw new Error("Accept the terms and privacy policy to continue.");
        }
        await httpsCallable(functions, "createCustomerUser")({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim(),
          legalAcceptance: legalAcceptance(accepted),
        });
        const credential = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password,
        );
        if (!credential.user.emailVerified) {
          await sendEmailVerification(credential.user);
        }
        return;
      }
      const signedIn = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      // A Google sign-in that found this email's account: link it now.
      await linkPendingSocialCredential(signedIn.user);
    } catch (authActionError) {
      setError(readableAuthError(authActionError));
    } finally {
      setSubmitting(false);
    }
  }

  const screen = (
      <div className={`login-screen ${embedded ? "login-screen-embedded" : ""}`}>
        <div className="login-header">
          <div className="brand-mark">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Laawol" width={34} height={34} style={{ borderRadius: 8, display: "block" }} />
          </div>
          <div>
            <h1>Laawol Digital</h1>
            <p>
              {consoleHost === "business"
                ? "Sign in to open your business workspace."
                : consoleHost === "admin"
                  ? "Sign in to open your platform workspace."
                  : "Sign in to open your customer, business, or platform workspace."}
            </p>
          </div>
        </div>
        {phoneMode && phoneSignInOffered ? (
          <div className="login-card">
            <h2>Sign in with your phone</h2>
            {consoleHost === "business" && (
              <p className="card-sub">
                {"For staff who were invited by phone. Owners sign in with their email and password."}
              </p>
            )}
            <PhoneSignIn
              idPrefix={embedded ? "embedded-phone-sign-in" : "phone-sign-in"}
              onBack={() => setPhoneMode(false)}
            />
          </div>
        ) : (
        <form className="login-card" onSubmit={submit}>
          <div className="auth-mode-tabs" aria-label="Account access">
            <button
              className={mode === "sign-in" ? "active" : ""}
              onClick={() => {
                setMode("sign-in");
                setError("");
                setNotice("");
              }}
              type="button"
            >
              Sign in
            </button>
            {customerSignUp && (
              <button
                className={mode === "sign-up" ? "active" : ""}
                onClick={() => {
                  setMode("sign-up");
                  setError("");
                  setNotice("");
                }}
                type="button"
              >
                Create account
              </button>
            )}
          </div>
          <h2>
            {mode === "sign-up"
              ? "Create your customer account"
              : mode === "forgot"
                ? "Reset your password"
                : "Sign in"}
          </h2>
          {mode === "sign-up" && (
            <label>
              Full name
              <input
                autoComplete="name"
                required
                type="text"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </label>
          )}
          <label>
            Email
            <input
              autoComplete="email"
              inputMode="email"
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          {mode !== "forgot" && (
            <label>
              Password
              <input
                autoComplete={
                  mode === "sign-up" ? "new-password" : "current-password"
                }
                minLength={6}
                required
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
          )}
          {mode === "sign-up" && (
            <>
              <CustomerPhoneField
                id="signup-phone"
                label="Phone number"
                onChange={setPhone}
                required
                value={phone}
              />
              <DisclosureCheckbox
                accepted={accepted}
                onChange={setAccepted}
                variant="legal"
              />
            </>
          )}
          {(error || authError) && <div className="error-box">{error || authError}</div>}
          {notice && <div className="info-band">{notice}</div>}
          <button
            className="primary-button"
            type="submit"
            disabled={submitting || googleBusy}
          >
            {submitting
              ? "Please wait..."
              : mode === "sign-up"
                ? "Create account"
                : mode === "forgot"
                  ? "Send reset email"
                  : "Sign in"}
          </button>
          {mode === "sign-in" && (
            <button
              className="text-button"
              onClick={() => {
                setMode("forgot");
                setError("");
                setNotice("");
              }}
              type="button"
            >
              Forgot password?
            </button>
          )}
          {mode !== "forgot" && (
            <>
              <div className="customer-auth-divider login-or">
                <span>or</span>
              </div>
              {/* Every host and role: an existing account (same email)
                  opens as itself, a new one is a customer. */}
              <GoogleSignInButton
                disabled={submitting}
                onBusyChange={setGoogleBusy}
                onError={setError}
              />
            </>
          )}
          {mode === "sign-in" && phoneSignInOffered && (
            <>
              <button
                className="secondary-button"
                disabled={submitting || googleBusy}
                onClick={() => {
                  setPhoneMode(true);
                  setError("");
                  setNotice("");
                }}
                type="button"
              >
                <Smartphone aria-hidden="true" size={16} />
                Sign in with your phone
              </button>
            </>
          )}
          {(mode === "sign-up" ||
            (consoleHost === "business" && mode === "sign-in")) && (
            <p className="card-sub" style={{margin: "6px 0 0", textAlign: "center"}}>
              Listing a business?{" "}
              <a href="https://laawoldigital.com/partner.html">
                Apply on laawoldigital.com
              </a>
            </p>
          )}
          {mode === "forgot" && (
            <button
              className="text-button"
              onClick={() => {
                setMode("sign-in");
                setError("");
                setNotice("");
              }}
              type="button"
            >
              Back to sign in
            </button>
          )}
        </form>
        )}
      </div>
  );
  return embedded ? screen : <div className="app-shell">{screen}</div>;
}

function readableAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (
    message.includes("auth/invalid-credential") ||
    message.includes("auth/wrong-password") ||
    message.includes("auth/user-not-found")
  ) {
    return "Email or password is incorrect.";
  }
  if (message.includes("auth/too-many-requests")) {
    return "Too many attempts. Try again later.";
  }
  if (message.includes("auth/network-request-failed")) {
    return "Network error. Check your connection and try again.";
  }
  if (
    message.includes("already-exists") ||
    message.includes("email-already-exists")
  ) {
    return "An account already exists with this email. Sign in instead.";
  }
  if (
    message.includes("invalid-argument") ||
    message.includes("invalid-email")
  ) {
    return "Check the information you entered and try again.";
  }
  if (message.includes("resource-exhausted")) {
    return "Too many attempts. Wait a moment and try again.";
  }
  if (error instanceof Error && !message.includes("Firebase")) return message;
  return "We could not complete this request. Try again.";
}
