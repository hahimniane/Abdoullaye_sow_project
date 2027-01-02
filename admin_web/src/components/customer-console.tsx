"use client";

import { PendingInvitationsPrompt } from "@/components/pending-invitations-prompt";
import { useConsoleDocumentTitle } from "@/lib/document-title";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EmailAuthProvider,
  PhoneAuthProvider,
  type RecaptchaVerifier,
  linkWithCredential,
  reauthenticateWithCredential,
  sendEmailVerification,
  updatePhoneNumber,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  canonicalMake,
  canonicalModel,
  getMakes,
  getModels,
  getYears,
} from "@/lib/car-catalog";
import { useCarCatalog } from "@/lib/use-car-catalog";
import { DESTINATION_COUNTRIES } from "@/lib/destination-countries";
import { CalendarClock, Car, CircleAlert, CircleDollarSign, ClipboardList, Headphones, Home, LogOut, Menu, MessageCircle, Package, PackageSearch, Pencil, ReceiptText, Settings, ShieldCheck, Ship, Sparkles, Star, Truck, UserRound } from "lucide-react";
import { PointsCard, PointsPanel } from "@/components/customer/points-panel";
import { PointsCelebrations } from "@/components/customer/points-celebrations";
import { isDefinitiveInviteRefusal, type PointsAccount } from "@/lib/points";
import {
  forgetInviteCode,
  loadMyPoints,
  loadMyPointsChecked,
  redeemInviteCode,
  storedInviteCode,
} from "@/lib/points-client";

import { auth, db, functions } from "@/lib/firebase";
import { formatDate, formatMoney, text } from "@/lib/format";
import {
  STATUS_BUCKETS,
  type StatusBucket,
  statusBucket,
  statusLabel,
} from "@/lib/tracking-journey";
import { customerOrderAmount } from "@/lib/car-purchase";
import {
  carPurchaseIsViewing,
  viewingStatusLabel,
} from "@/lib/car-viewing";
import { customerCarListingIsEligible } from "@/lib/customer-service-eligibility";
import { type CustomerCollection, usePublicCars } from "@/lib/public-cars";
import { useSharedBarrelsEnabled } from "@/lib/feature-flags";
import type { FirestoreRow, UserProfile } from "@/types/admin";
import { CustomerCarViewing } from "@/components/customer-car-viewing";
import { CustomerCars } from "@/components/customer-cars";
import { NotificationBell } from "@/components/notification-bell";
import { ToggleRow } from "@/components/toggle-row";
import {
  mergeNotificationPreferences,
  notificationPreferenceFields,
} from "@/lib/notification-preferences";
import { CustomerPhoneField } from "@/components/customer-phone-field";
import { CustomerParkingPools } from "@/components/customer-parking-pools";
import {
  CustomerFreightQuotes,
  CustomerShippingServices,
  type FreightQuoteRequestRow,
  useCustomerFreightQuoteRequests,
} from "@/components/customer-shipping-services";
import { CustomerSupport } from "@/components/customer-support";
import { CustomerTracking } from "@/components/customer-tracking";
import { PageVideo, PageVideosProvider } from "@/components/page-video";
import { pageVideosAllowedFor } from "@/lib/page-videos";
import {
  ReviewComposerDrawer,
  useReviewedOrderKeys,
} from "@/components/customer-review-composer";
import { OrderDetailDrawer } from "@/components/order-detail-drawer";
import { ResumeCheckoutButton } from "@/components/resume-checkout-button";
import { FreightCustomerPay } from "@/components/freight-customer-pay";
import { isValidE164, isValidPhone, normalizePhone } from "@/lib/phone";
import { phoneVerificationErrorMessage } from "@/lib/phone-verification";
import { currentWebLanguage } from "@/lib/language";
import { cleanHomeCountryId, homeCountryOptions } from "@/lib/home-country";
import { SearchableSelect } from "@/components/searchable-select";
import { UserText } from "@/components/user-text";
import { HandledAsks, MyPackages, useMyShipmentsFeed } from "@/components/my-packages";
import { accountKeySet, pickInnerTab, toActivityMs, visiblePhoneItems, type ActivityAccountRecord } from "@/lib/customer-activity";
import {
  LoginCodeEntry,
  PhoneRefusalBox,
  useResendSeconds,
} from "@/components/phone-sign-in";
import {
  customerTabFromSearch,
  phoneHeldByAnotherAccount,
  phoneRefusalOf,
  phoneRefusalText,
  withTimeout,
  type PhoneRefusalText,
} from "@/lib/phone-accounts";
import {
  PHONE_AUTH_TIMEOUT_MS,
  invisibleRecaptcha,
  linkPhoneFromCredential,
  phoneCredentialFromError,
  requestPhoneLoginCode,
  verifyPhoneLinkCode,
} from "@/lib/phone-accounts-client";
import {
  customerOrdersInnerTab,
  customerTargetForNotification,
} from "@/lib/notification-routing";

type CustomerTab =
  | "home"
  | "services"
  | "parkingPools"
  | "cars"
  | "viewings"
  | "orders"
  | "support"
  | "points"
  | "profile";

type CustomerConsoleProps = {
  firebaseUser: User;
  profile: UserProfile;
  onSignOut: () => Promise<void> | void;
};

async function withPhoneVerificationTimeout<T>(request: Promise<T>) {
  return withTimeout(request, PHONE_AUTH_TIMEOUT_MS, { code: "auth/verification-timeout" });
}

function authErrorCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code ?? "")
    : "";
}

export type { CustomerCollection } from "@/lib/public-cars";

const tabs: Array<{
  id: CustomerTab;
  label: string;
  description: string;
  icon: typeof Home;
}> = [
  { id: "home", label: "Home", description: "Your activity at a glance", icon: Home },
  { id: "services", label: "Shipping services", description: "Barrels, freight, and car transport", icon: Ship },
  { id: "parkingPools", label: "Parking & shared barrels", description: "Reserve space or join a pool", icon: PackageSearch },
  { id: "cars", label: "Browse cars", description: "Listings from approved businesses", icon: Car },
  { id: "viewings", label: "Car viewings", description: "Appointments to see a car", icon: CalendarClock },
  { id: "orders", label: "My activity", description: "Packages, orders, cars and parking", icon: ClipboardList },
  { id: "support", label: "Support", description: "Messages about your orders", icon: Headphones },
  { id: "points", label: "Points", description: "Laawol points and rewards", icon: Sparkles },
  { id: "profile", label: "Profile", description: "Account and security", icon: UserRound },
];

export function CustomerConsole({
  firebaseUser,
  profile,
  onSignOut,
}: CustomerConsoleProps) {
  // Always Home. This used to open on Profile whenever the Auth user had no
  // phoneNumber - which is every customer who signed up with an email and
  // never did SMS verification, i.e. nearly all of them. It fired on every
  // page load and on the return from Stripe, so paying for a barrel dropped
  // the customer on an account form. A verified phone is a precondition for
  // shared barrels, and that feature asks for it where it is needed; it is
  // not a reason to withhold the rest of the console.
  // ...except a phone sign-in from a tracking link, which lands on My
  // packages (`/?open=packages`): read once, an arrival.
  // Laawol points: null while loading, when the program is off or when the
  // call fails - in every one of those cases nothing about points shows.
  const [points, setPoints] = useState<PointsAccount | null>(null);
  const isGuest = firebaseUser.isAnonymous === true;
  const reloadPoints = useCallback(() => {
    void loadMyPoints({ isAnonymous: isGuest }).then(setPoints);
  }, [isGuest]);
  useEffect(() => {
    let active = true;
    void (async () => {
      // A guest session has no points: no call, nothing shown, and a kept
      // invite code stays for the real sign-in.
      if (isGuest) {
        if (active) setPoints(null);
        return;
      }
      let { account, failed } = await loadMyPointsChecked({ isAnonymous: isGuest });
      // A friend's link left a code in this browser session: use it once,
      // quietly, and forget it only on a definitive answer (it worked, the
      // server refused it for good, or the account can no longer use a code).
      // A failed load keeps it for the next visit.
      const stored = storedInviteCode();
      if (stored && !failed && account) {
        if (account.canUseInviteCode) {
          try {
            await redeemInviteCode(stored);
            forgetInviteCode();
            account = await loadMyPoints({ isAnonymous: isGuest });
          } catch (caught) {
            if (isDefinitiveInviteRefusal(caught)) forgetInviteCode();
          }
        } else {
          forgetInviteCode();
        }
      }
      if (active) setPoints(account);
    })();
    return () => {
      active = false;
    };
  }, [firebaseUser.uid, isGuest]);
  // `?open=packages` (a tracking-link sign-in) lands on My activity with the
  // Packages filter selected; the old "packages" tab no longer exists.
  const [arrivedForPackages] = useState(
    () => typeof window !== "undefined" && customerTabFromSearch(window.location.search) === "packages",
  );
  const [activeTab, setActiveTab] = useState<CustomerTab>(() => (arrivedForPackages ? "orders" : "home"));
  useConsoleDocumentTitle(
    "customer",
    tabs.find((item) => item.id === activeTab)?.label,
  );
  // The record a clicked notification points at; cleared once shown so a
  // later manual visit to Orders does not re-scroll.
  const [focusedRecord, setFocusedRecord] = useState<{
    collection: string;
    id: string;
    openReview?: boolean;
  } | null>(null);
  const [focusCaseId, setFocusCaseId] = useState("");
  const sharedBarrelsEnabled = useSharedBarrelsEnabled();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailNotice, setEmailNotice] = useState("");
  const shipments = useCustomerBarrelShipments(firebaseUser.uid);
  const freight = useCustomerFreightShipments(firebaseUser.uid);
  const transports = useCustomerTransportRequests(firebaseUser.uid);
  const parking = useCustomerParkingRecords(firebaseUser.uid);
  const purchases = useCustomerCarPurchases(firebaseUser.uid);
  // A parcel the customer asked businesses to price belongs in the same list
  // as everything else they are waiting on. Before this there was nowhere to
  // see one: the prices could only be reached in the moment the request was
  // made, so closing that screen lost the thread.
  const priceRequests = useCustomerFreightQuoteRequests(firebaseUser.uid, true);
  // Set when the customer accepts a price from the orders drawer and asks to
  // finish the booking: the shipping form opens carrying that request.
  const [bookingQuoteRequestId, setBookingQuoteRequestId] = useState("");
  const [bookingQuoteBusinessId, setBookingQuoteBusinessId] = useState("");
  const cars = usePublicCars(activeTab === "cars");


  const trackedShipments = useMemo(
    () => [
      ...shipments.rows.map((row) => ({ ...row, relatedCollection: "barrelShipments" })),
      ...freight.rows.map((row) => ({ ...row, relatedCollection: "freightShipments" })),
      // A transported car is tracked exactly like a barrel: same journey card,
      // same trackingEvents feed, same carrier integration - the backend has
      // carried transportRequests in its tracking section map all along.
      ...transports.rows.map((row) => ({ ...row, relatedCollection: "transportRequests" })),
    ],
    [freight.rows, shipments.rows, transports.rows],
  );

  const allOrders = useMemo(
    () => [
      ...tagRows(shipments.rows, "Barrel shipment", "barrelShipments", Ship),
      ...tagRows(freight.rows, "Freight shipment", "freightShipments", PackageSearch),
      ...tagRows(transports.rows, "Car transport", "transportRequests", Truck),
      // A parked car the lot voided was a mistake, never the customer's.
      ...tagRows(parking.rows.filter((row) => row.voided !== true), "Car parking", "parkedCars", Car),
      ...tagRows(purchases.rows, "Car purchase", "carPurchases", CircleDollarSign),
      ...tagRows(
        priceRequests.rows,
        "Price request",
        "freightQuoteRequests",
        ReceiptText,
      ),
    ].sort((a, b) => rowTime(b.row) - rowTime(a.row)),
    [
      freight.rows,
      parking.rows,
      priceRequests.rows,
      purchases.rows,
      shipments.rows,
      transports.rows,
    ],
  );

  // A viewing is an appointment, not a purchase: nothing is bought and no
  // money moves. Mixing the two put "arrange to see a car" in the same list as
  // "money you have paid", which read as though a viewing were an order.
  const viewingOrders = useMemo(
    () => allOrders.filter((order) => carPurchaseIsViewing(order.row)),
    [allOrders],
  );
  const nonViewingOrders = useMemo(
    () => allOrders.filter((order) => !carPurchaseIsViewing(order.row)),
    [allOrders],
  );

  const dataLoading = [shipments, freight, transports, parking, purchases].some(
    (state) => state.loading,
  );
  const dataError = [shipments, freight, transports, parking, purchases]
    .map((state) => state.error)
    .find(Boolean) ?? "";

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }, [onSignOut, signingOut]);

  const handleEmailVerification = useCallback(async () => {
    if (sendingEmail) return;
    setSendingEmail(true);
    setEmailNotice("");
    try {
      await sendEmailVerification(firebaseUser);
      setEmailNotice("Verification email sent. Check your inbox.");
    } catch {
      setEmailNotice("The verification email could not be sent. Try again.");
    } finally {
      setSendingEmail(false);
    }
  }, [firebaseUser, sendingEmail]);

  return (
    <PageVideosProvider enabled={pageVideosAllowedFor(profile?.role)}>
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-title">
          <button
            aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"}
            className="sidebar-toggle topbar-menu"
            onClick={() => setSidebarCollapsed((value) => !value)}
            type="button"
          >
            <Menu size={18} />
          </button>
          <div className="brand-badge">Laawol Digital</div>
          <div className="topbar-heading">
            <h1>Customer workspace</h1>
            <p>Shop, track, and manage your Laawol services from any device.</p>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="admin-chip" title="Signed-in account">
            <UserRound size={18} />
            <span className="admin-chip-name">
              <UserText value={profile.fullName ?? firebaseUser.email} fallback="Customer" />
            </span>
            <span className="admin-role-tag">Customer</span>
          </div>
          <NotificationBell
            enabled={Boolean(firebaseUser.uid)}
            onSelect={(data) => {
              const target = customerTargetForNotification(data);
              setActiveTab(target.tab);
              setFocusedRecord(
                target.focus
                  ? {...target.focus, openReview: target.openReview}
                  : null,
              );
              setFocusCaseId(target.caseId ?? "");
            }}
            uid={firebaseUser.uid}
          />
          <button
            aria-label="Sign out"
            className="icon-button"
            data-loading={signingOut}
            disabled={signingOut}
            onClick={handleSignOut}
            title="Sign out"
            type="button"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main className={`workspace customer-workspace ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <nav className="sidebar customer-sidebar" aria-label="Customer sections">
          {tabs.filter((tab) => tab.id !== "points" || points).map((tab) => {
            const Icon = tab.icon;
            const label =
              tab.id === "parkingPools" && !sharedBarrelsEnabled
                ? "Parking"
                : tab.label;
            const description =
              tab.id === "parkingPools" && !sharedBarrelsEnabled
                ? "Reserve a parking space"
                : tab.description;
            return (
              <button
                className={activeTab === tab.id ? "active" : ""}
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                title={label}
                type="button"
              >
                <Icon size={18} />
                <span className="nav-text">
                  <b>{label}</b>
                  <small>{description}</small>
                </span>
              </button>
            );
          })}
        </nav>

        <section className="content">
          {/* A phone account has no email to verify. */}
          {Boolean(firebaseUser.email) && !firebaseUser.emailVerified && (
            <div className="info-band customer-verification-banner">
              <span>Verify your email to keep your account secure.</span>
              <button
                className="secondary-button"
                data-loading={sendingEmail}
                disabled={sendingEmail}
                onClick={() => void handleEmailVerification()}
                type="button"
              >
                {sendingEmail ? "Sending..." : "Send verification email"}
              </button>
              {emailNotice && <small>{emailNotice}</small>}
            </div>
          )}
          {/* Invitations waiting for this person (docs/STAFF_PHONE_INVITES.md
              §4.1): "Join <business>" or "Not now". */}
          <PendingInvitationsPrompt uid={firebaseUser.uid} />
          {dataError && <div className="error-box">We could not load all of your activity. {dataError}</div>}
          {activeTab === "home" && (
            <CustomerHome
              customerName={text(profile.fullName, "there")}
              loading={dataLoading}
              orders={allOrders}
              needsPhoneVerification={profile?.phoneVerified !== true}
              onOpenCars={() => setActiveTab("cars")}
              onOpenOrders={() => setActiveTab("orders")}
              onOpenProfile={() => setActiveTab("profile")}
              onSendPackage={() => setActiveTab("services")}
              uid={firebaseUser.uid}
              pointsCard={points ? <PointsCard account={points} onOpen={() => setActiveTab("points")} /> : null}
            />
          )}
          {activeTab === "cars" && (
            <CustomerCars
              firebaseUser={firebaseUser}
              profile={profile}
              state={cars}
            />
          )}
          {activeTab === "services" && (
            <CustomerShippingServices
              freightShipments={freight.rows}
              profile={profile}
            />
          )}
          {activeTab === "parkingPools" && (
            <CustomerParkingPools
              firebaseUser={firebaseUser}
              profile={profile}
            />
          )}
          {activeTab === "viewings" && (
            <OrderPanel
              focusedRecord={focusedRecord}
              loading={dataLoading}
              onFocusConsumed={() => setFocusedRecord(null)}
              orders={viewingOrders}
              title="Car viewings"
              uid={firebaseUser.uid}
            />
          )}
          {activeTab === "orders" && (
            <OrdersView
              onBookAgreedPrice={(requestId, businessId) => {
                setBookingQuoteRequestId(requestId);
                setBookingQuoteBusinessId(businessId);
                setActiveTab("services");
              }}
              focusedRecord={focusedRecord}
              initialInner={arrivedForPackages ? "packages" : undefined}
              onFocusConsumed={() => setFocusedRecord(null)}
              onOpenProfile={() => setActiveTab("profile")}
              onRated={reloadPoints}
              pointsEnabled={points !== null}
              loading={dataLoading}
              orders={nonViewingOrders}
              trackedShipments={trackedShipments}
              uid={firebaseUser.uid}
            />
          )}
          {activeTab === "support" && (
            <CustomerSupport
              caseId={focusCaseId}
              onCaseOpened={() => setFocusCaseId("")}
              references={allOrders.map(({ collectionName, label, row }) => ({
                collection: collectionName,
                id: row.id,
                label: `${label} · ${text(row.trackingCode ?? row.id)}`,
              }))}
              uid={firebaseUser.uid}
            />
          )}
          {activeTab === "points" && points && (
            <PointsPanel
              account={points}
              needsPhoneVerification={profile?.phoneVerified !== true}
              onInviteUsed={reloadPoints}
              onVerifyPhone={() => {
                setActiveTab("profile");
                // Land on the phone check, not the top of the profile.
                window.setTimeout(() => {
                  document
                    .getElementById("customer-phone-verification")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }, 120);
              }}
            />
          )}
          {activeTab === "profile" && (
            <ProfileView firebaseUser={firebaseUser} profile={profile} />
          )}
        </section>
      </main>
      {points && (
        <PointsCelebrations
          account={points}
          onSeeBadges={() => setActiveTab("points")}
          uid={firebaseUser.uid}
        />
      )}
    </div>
    </PageVideosProvider>
  );
}

function CustomerHome({
  customerName,
  loading,
  needsPhoneVerification,
  orders,
  onOpenCars,
  onOpenOrders,
  onOpenProfile,
  onSendPackage,
  uid,
  pointsCard,
}: {
  pointsCard?: ReactNode;
  customerName: string;
  loading: boolean;
  /** Phone not yet verified, so shared barrels would refuse this account. */
  needsPhoneVerification: boolean;
  orders: TaggedRow[];
  onOpenCars: () => void;
  onOpenOrders: () => void;
  onOpenProfile: () => void;
  /** The app's home leads with "Send a package"; the website home does too. */
  onSendPackage: () => void;
  uid: string;
}) {
  const openOrders = orders.filter(({ row }) => !isFinalStatus(text(row.status, ""))).length;
  return (
    <div className="stack">
      <section className="section-intro customer-welcome">
        <div>
          <span className="section-kicker">Customer account</span>
          <h2><span>Welcome, </span>{customerName}</h2>
          <p>Your mobile and web activity stays together in the same Laawol account.</p>
        </div>
        <div className="button-row">
          <PageVideo pageId="home" />
          <button className="primary-button" onClick={onSendPackage} type="button">
            <Package size={16} /> Send a package
          </button>
          <button className="secondary-button" onClick={onOpenCars} type="button">
            <Car size={16} /> Browse cars
          </button>
          <button className="secondary-button" onClick={onOpenOrders} type="button">
            <ClipboardList size={16} /> View my activity
          </button>
        </div>
      </section>
      {/* Phone verification stays discoverable without hijacking navigation:
          it is offered here, on the page the customer asked for, instead of
          replacing it with the account form on every single load. */}
      {needsPhoneVerification && (
        <section className="info-band customer-phone-prompt">
          <span>
            Verify your phone number to join shared barrels and get delivery
            updates by SMS.
          </span>
          <button className="secondary-button" onClick={onOpenProfile} type="button">
            <UserRound size={15} /> Verify phone
          </button>
        </section>
      )}
      {pointsCard}
      <div className="metric-grid">
        <Metric label="Open orders" value={loading ? "…" : String(openOrders)} />
        <Metric label="All activity" value={loading ? "…" : String(orders.length)} />
      </div>
      <OrderPanel loading={loading} orders={orders.slice(0, 5)} title="Recent activity" uid={uid} />
    </div>
  );
}

function OrdersView({
  onBookAgreedPrice,
  focusedRecord,
  initialInner,
  onFocusConsumed,
  onOpenProfile,
  onRated,
  pointsEnabled,
  loading,
  orders,
  trackedShipments,
  uid,
}: {
  focusedRecord: {collection: string; id: string; openReview?: boolean} | null;
  /** Arrive on the Packages filter (tracking-link sign-in). */
  initialInner?: "packages";
  onFocusConsumed: () => void;
  onOpenProfile: () => void;
  onRated?: () => void;
  pointsEnabled: boolean;
  loading: boolean;
  orders: TaggedRow[];
  trackedShipments: FirestoreRow[];
  onBookAgreedPrice?: (requestId: string, businessId: string) => void;
  uid: string;
}) {
  // A barrel used to appear twice on this page: once as a row here and once
  // as a tracking card below, under the same BS- number. One shipment is one
  // thing, so it gets one card - and that card opens this panel's drawer for
  // the actions (pay, cancel, review) the row used to carry.
  const [openKey, setOpenKey] = useState("");
  // The packages businesses recorded with the customer's phone: one load,
  // merged here with the account rows (an item the account lists is dropped).
  const feed = useMyShipmentsFeed();
  const [search, setSearch] = useState("");
  const accountRecords = useMemo<ActivityAccountRecord[]>(
    () => [
      ...orders.map(({collectionName, row}) => ({
        collection: collectionName,
        id: row.id,
        createdAtMs: toActivityMs(row.createdAt),
      })),
      ...trackedShipments.map((row) => ({
        collection: text(row.relatedCollection, ""),
        id: row.id,
        createdAtMs: toActivityMs(row.createdAt),
      })),
    ],
    [orders, trackedShipments],
  );
  const phoneCount = useMemo(
    () => visiblePhoneItems(accountRecords, feed.items).length,
    [accountRecords, feed.items],
  );
  const priceRequests = useMemo(
    () =>
      orders.filter(
        (order) => order.collectionName === "freightQuoteRequests",
      ),
    [orders],
  );
  // Everything left over lands in "Cars & parking", so a price request has to
  // be pulled out by name or it reads as a car.
  const untracked = useMemo(
    () =>
      orders.filter(
        (order) =>
          !TRACKED_COLLECTIONS.has(order.collectionName) &&
          order.collectionName !== "freightQuoteRequests",
      ),
    [orders],
  );

  // One tab per service, so a customer with barrels AND a car in transit is
  // not reading both interleaved. Tabs a customer has nothing in do not
  // render - an empty "Freight" tab is noise, not navigation.
  const barrels = useMemo(
    () =>
      trackedShipments.filter(
        (row) => text(row.relatedCollection, "") === "barrelShipments",
      ),
    [trackedShipments],
  );
  const freight = useMemo(
    () =>
      trackedShipments.filter(
        (row) => text(row.relatedCollection, "") === "freightShipments",
      ),
    [trackedShipments],
  );
  const transportJobs = useMemo(
    () =>
      trackedShipments.filter(
        (row) => text(row.relatedCollection, "") === "transportRequests",
      ),
    [trackedShipments],
  );
  const tabs = useMemo(
    () =>
      [
        // Packages first: what most customers come here for.
        {id: "packages" as const, label: "My packages", count: phoneCount},
        {id: "barrels" as const, label: "Barrels", count: barrels.length},
        {
          id: "freight" as const,
          label: "Freight",
          // Shipments and the parcels still waiting on a price are the same
          // service to the customer, so they are one tab and one count.
          count: freight.length + priceRequests.length,
        },
        {
          id: "transport" as const,
          label: "Car transport",
          count: transportJobs.length,
        },
        {
          id: "cars" as const,
          label: "Cars & parking",
          count: untracked.length,
        },
      ].filter(
        (tab) =>
          tab.count > 0 ||
          // Packages stays while its feed loads and when the customer arrived
          // on it (?open=packages): its empty message beats a vanished tab.
          (tab.id === "packages" && (feed.loading || initialInner === "packages")),
      ),
    [
      feed.loading,
      initialInner,
      barrels.length,
      freight.length,
      priceRequests.length,
      transportJobs.length,
      untracked.length,
      phoneCount,
    ],
  );
  // What the customer picked (or arrived on); null until then, so the default
  // is chosen from the counts and never moves under a click.
  const [chosenTab, setActiveTab] = useState<
    "barrels" | "freight" | "transport" | "cars" | "packages" | null
  >(initialInner ?? null);
  const [bucket, setBucket] = useState<"all" | StatusBucket>("all");
  const shownTab =
    pickInnerTab({
      chosen: chosenTab,
      available: tabs.map((tab) => tab.id),
      packagesLoading: feed.loading,
      packagesCount: phoneCount,
    }) ?? "barrels";
  const packagesOpen = shownTab === "packages";

  // A notification deep-link names one record; it must land on the tab that
  // record lives in, with no filter hiding it. Price requests live on Freight
  // ("Waiting on a price"), not the leftover Cars tab.
  useEffect(() => {
    if (!focusedRecord) return;
    setBucket("all");
    setActiveTab(customerOrdersInnerTab(focusedRecord.collection));
  }, [focusedRecord]);

  const tabRecords =
    shownTab === "barrels"
      ? barrels
      : shownTab === "freight"
        ? freight
        : shownTab === "transport"
          ? transportJobs
          : [];
  const bucketMatches = (status: string) =>
    bucket === "all" || statusBucket(status) === bucket;
  const shownRecords = tabRecords.filter((row) =>
    bucketMatches(text(row.status, "")),
  );
  // Price requests and the leftover "cars & parking" rows are both order
  // shaped rather than tracked shipments, so they render through here; which
  // set that is depends on the tab.
  const orderRowsForTab = shownTab === "freight" ? priceRequests : untracked;
  const shownOrders = orderRowsForTab.filter((order) =>
    bucketMatches(
      text(order.row.status ?? order.row.purchaseStatus, ""),
    ),
  );
  // Chips only for buckets that exist on this tab: a chip that always shows
  // an empty list is a dead end, not a filter.
  const presentBuckets = new Set(
    (shownTab === "cars"
      ? orderRowsForTab.map((order) =>
          text(order.row.status ?? order.row.purchaseStatus, ""),
        )
      : tabRecords.map((row) => text(row.status, ""))
    ).map(statusBucket),
  );

  return (
    <div className="stack">
      <PageVideo pageId="activity" row />
      {/* Requests Laawol is pricing (docs/LAAWOL_HANDLES.md §6). */}
      <HandledAsks />
      {tabs.length > 0 && (
        <div className="customer-orders-tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              aria-selected={shownTab === tab.id}
              className={shownTab === tab.id ? "active" : ""}
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setBucket("all");
              }}
              role="tab"
              type="button"
            >
              {tab.label}
              <span>{tab.id === "packages" && feed.loading ? "…" : tab.count}</span>
            </button>
          ))}
        </div>
      )}
      {/* Same segment pills the services screen sorts providers with -
          one design for "narrow what I'm looking at" everywhere. Always
          visible when the tab has records: a filter that hides itself
          when it would show one chip is a filter nobody learns exists. */}
      {tabs.length > 0 &&
        !packagesOpen &&
        (shownTab === "cars" ? orderRowsForTab : tabRecords).length > 0 && (
        <div
          aria-label="Filter by status"
          className="service-segments service-sort-segments"
          role="tablist"
        >
          {[{id: "all" as const, label: "All"},
            ...STATUS_BUCKETS.filter((item) => presentBuckets.has(item.id)),
          ].map((item) => (
            <span
              aria-selected={bucket === item.id}
              className={`segment ${bucket === item.id ? "active" : ""}`}
              key={item.id}
              onClick={() => setBucket(item.id)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                setBucket(item.id);
              }}
              role="tab"
              tabIndex={0}
            >
              {item.label}
            </span>
          ))}
        </div>
      )}
      <OrderPanel
        focusedRecord={focusedRecord}
        loading={loading}
        onBookAgreedPrice={onBookAgreedPrice}
        onFocusConsumed={onFocusConsumed}
        onOpenHandled={() => setOpenKey("")}
        openKey={openKey}
        openReview={focusedRecord?.openReview === true}
        orders={orders}
        title={
          shownTab === "freight"
            ? "Waiting on a price"
            : "Cars, transport & parking"
        }
        uid={uid}
        visibleOrders={
          !packagesOpen && (shownTab === "cars" || shownTab === "freight") ? shownOrders : []
        }
      />
      {!loading && shownTab !== "cars" && !packagesOpen && (
        <CustomerTracking
          focusedRecordId={focusedRecord?.id ?? ""}
          onFocusConsumed={
            focusedRecord?.openReview ? undefined : onFocusConsumed
          }
          onOpenDetails={(record) =>
            setOpenKey(`${text(record.relatedCollection, "")}:${record.id}`)
          }
          records={shownRecords}
          uid={uid}
        />
      )}
      {packagesOpen && (
        <label className="field customer-activity-search">
          <input
            aria-label="Search packages"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by tracking code or business"
            type="search"
            value={search}
          />
        </label>
      )}
      <MyPackages
        accountRecords={accountRecords}
        feed={feed}
        accountTabsEmpty={tabs.length === 0}
        hasAccountRows={orders.length + trackedShipments.length > 0}
        onOpenProfile={onOpenProfile}
        onRated={onRated}
        pointsEnabled={pointsEnabled}
        query={search}
        showList={packagesOpen || tabs.length === 0}
      />
    </div>
  );
}

// The collections that render as tracking cards, and so must not also be
// listed as plain order rows on the same page.
const TRACKED_COLLECTIONS = new Set([
  "barrelShipments",
  "freightShipments",
  "transportRequests",
]);

function OrderPanel({
  focusedRecord,
  loading,
  onBookAgreedPrice,
  onFocusConsumed,
  onOpenHandled,
  openKey = "",
  openReview = false,
  orders,
  title,
  uid,
  visibleOrders,
}: {
  focusedRecord?: {collection: string; id: string; openReview?: boolean} | null;
  loading: boolean;
  /** Called once an externally requested `openKey` has been opened. */
  onOpenHandled?: () => void;
  onFocusConsumed?: () => void;
  /** An order to open from outside the panel, e.g. from a tracking card. */
  openKey?: string;
  /** Open the review composer for the focused order. */
  openReview?: boolean;
  onBookAgreedPrice?: (requestId: string, businessId: string) => void;
  /** Every order the drawer may need to look up, listed or not. */
  orders: TaggedRow[];
  title: string;
  uid: string;
  /**
   * The subset to list, when something else on the page already shows the
   * rest. The panel hides itself entirely rather than render an empty box:
   * a customer whose only activity is barrels should not be told they have
   * no parking.
   */
  visibleOrders?: TaggedRow[];
}) {
  // The open record is held by key and looked up from the live rows, never
  // kept as a snapshot: a car viewing changes status while its drawer is open
  // - the seller counters, the customer accepts - and a copy frozen at open
  // time would keep offering the action that was just taken.
  const [selectedKey, setSelectedKey] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [editing, setEditing] = useState(false);
  // A tracking card asks for its own order by key. Consumed immediately so a
  // later manual close does not reopen it.
  useEffect(() => {
    if (!openKey) return;
    setSelectedKey(openKey);
    setReviewing(false);
    onOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);
  // A notification names one order (and sometimes asks to leave a review).
  // Open that drawer once the live rows contain it, then consume the focus
  // so a later visit to this list does not re-open it.
  useEffect(() => {
    if (!focusedRecord?.id) return;
    const match = orders.find(
      (order) =>
        order.row.id === focusedRecord.id &&
        (!focusedRecord.collection ||
          order.collectionName === focusedRecord.collection),
    );
    if (!match) return;
    setSelectedKey(orderKey(match));
    setReviewing(openReview || focusedRecord.openReview === true);
    const frame = requestAnimationFrame(() => {
      document
        .getElementById(`order-${match.row.id}`)
        ?.scrollIntoView({behavior: "smooth", block: "center"});
    });
    onFocusConsumed?.();
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedRecord, openReview, orders]);
  const selected = useMemo(
    () => orders.find((order) => orderKey(order) === selectedKey) ?? null,
    [orders, selectedKey],
  );
  const cancelAction = selected
    ? (pendingOrderCancellation(selected) ?? securedOrderCancellation(selected))
    : null;
  const reviewedKeys = useReviewedOrderKeys(uid);

  async function cancelSelectedOrder() {
    if (!selected || !cancelAction) return;
    // Secured cancellations move money, so they say what will happen and ask
    // first; pending ones never charged anything and keep the old one-click.
    if ("confirm" in cancelAction && cancelAction.confirm &&
        !window.confirm(cancelAction.confirm)) {
      return;
    }
    await httpsCallable(functions, cancelAction.callable)(cancelAction.payload);
  }

  const listed = visibleOrders ?? orders;
  // The drawer must stay mounted even when the list is hidden - a tracking
  // card can open an order whose row is not rendered here at all.
  const showSection = visibleOrders === undefined || listed.length > 0;

  return (
    <>
      {showSection && (
      <section className="panel">
        <div className="panel-header"><div><ClipboardList size={18} /><h2>{title}</h2></div></div>
        {loading && <div className="empty-state">Loading your activity...</div>}
        {!loading && listed.length === 0 && (
          <div className="empty-state">You do not have any activity here yet.</div>
        )}
        <div className="row-list">
          {listed.map((order) => {
            const { row, label, icon: Icon } = order;
            return (
              <button
                aria-label="Open order details"
                className={`data-row customer-order-row customer-order-button${
                  focusedRecord?.id === row.id ? " focused" : ""
                }`}
                id={`order-${row.id}`}
                key={orderKey(order)}
                onClick={() => {
                  setSelectedKey(orderKey(order));
                  setReviewing(false);
                }}
                type="button"
              >
                <Icon size={20} />
                <div>
                  <strong>{label}</strong>
                  <small data-no-translate>{text(row.trackingCode ?? row.trackingNumber ?? row.id)}</small>
                </div>
                <div>
                  <span className="status-pill compact">{orderStatusLabel(order)}</span>
                  <small>{formatDate(row.updatedAt ?? row.createdAt)}</small>
                </div>
              </button>
            );
          })}
        </div>
      </section>
      )}
      <OrderDetailDrawer
        cancelLabel={
          (cancelAction && "label" in cancelAction && cancelAction.label) ||
          "Cancel request"
        }
        onCancelOrder={cancelAction ? cancelSelectedOrder : undefined}
        onClose={() => {
          setSelectedKey("");
          setReviewing(false);
        }}
        open={Boolean(selected)}
        title={selected?.label ?? "Order details"}
      >
        {selected && (
          <>
            {/* A price request's whole point is the answers it collected, so
                the drawer leads with those and the choice between them rather
                than with a summary of a parcel the customer already knows
                about. Without this the card opened onto facts and no way to
                accept anything. */}
            {selected.collectionName === "freightQuoteRequests" && (
              <>
                <CustomerFreightQuotes
                  request={selected.row as FreightQuoteRequestRow}
                />
                {/* An agreed price is not yet a booking, and freight booking
                    is closed now (it folded into Send a package), so this
                    sends the customer to the shipping services, where Send a
                    package is. */}
                {text(selected.row.quoteStatus, "") === "selected" &&
                  !text(selected.row.bookedShipmentId, "") && (
                  <button
                    className="primary-button"
                    onClick={() => {
                      onBookAgreedPrice?.(
                        text(selected.row.id, ""),
                        text(selected.row.selectedBusinessId, ""),
                      );
                      setSelectedKey("");
                    }}
                    type="button"
                  >
                    Send a package
                  </button>
                )}
              </>
            )}
            <ResumeCheckoutButton
              record={{
                ...selected.row,
                collectionName: selected.collectionName,
              }}
            />
            <FreightCustomerPay
              record={{
                ...selected.row,
                collectionName: selected.collectionName,
              }}
            />
            <div className="customer-order-facts">
              <OrderFact
                label="Reference"
                value={text(
                  selected.row.trackingCode ??
                    selected.row.trackingNumber ??
                    selected.row.id,
                )}
              />
              <OrderFact label="Status" value={orderStatusLabel(selected)} />
              <OrderFact
                label="Service provider"
                value={text(selected.row.businessName, "Not set")}
              />
              <OrderFact
                label="Destination"
                value={text(
                  selected.row.destinationCountryName ??
                    selected.row.destinationCountry,
                  "Not set",
                )}
              />
              <OrderFact
                label="Receiver"
                value={text(
                  selected.row.receiverName ?? selected.row.buyerName,
                  "Not set",
                )}
              />
              <OrderFact
                label="Total"
                value={formatMoney(
                  customerOrderAmount(selected.row),
                  text(
                    selected.row.currency ?? selected.row.depositCurrency,
                    "USD",
                  ),
                )}
              />
              {Boolean(selected.row.holdUntilDate) && (
                <OrderFact
                  label="Hold until"
                  value={formatDate(selected.row.holdUntilDate)}
                />
              )}
              <OrderFact
                label="Created"
                value={formatDate(selected.row.createdAt)}
              />
              <OrderFact
                label="Updated"
                value={formatDate(
                  selected.row.updatedAt ?? selected.row.createdAt,
                )}
              />
            </div>
            {selected.collectionName === "carPurchases" &&
              carPurchaseIsViewing(selected.row) && (
                <CustomerCarViewing row={selected.row} />
              )}
            {transportEditWindowOpen(selected) && (
              <button
                className="secondary-button"
                onClick={() => setEditing(true)}
                type="button"
              >
                <Pencil size={15} /> Edit request
              </button>
            )}
            {isReviewEligibleStatus(
              text(selected.row.status ?? selected.row.purchaseStatus, ""),
            ) &&
              text(selected.row.businessId, "") &&
              (reviewedKeys.has(`${selected.collectionName}_${selected.row.id}`) ? (
                <span className="status-pill compact">Review submitted</span>
              ) : (
                <button
                  className="secondary-button"
                  onClick={() => setReviewing(true)}
                  type="button"
                >
                  <Star size={15} /> Leave a review
                </button>
              ))}
          </>
        )}
      </OrderDetailDrawer>
      {selected && transportEditWindowOpen(selected) && (
        <TransportEditDrawer
          onClose={() => setEditing(false)}
          open={editing}
          row={selected.row}
        />
      )}
      {selected && (
        <ReviewComposerDrawer
          businessId={text(selected.row.businessId, "")}
          businessName={text(selected.row.businessName, "")}
          onClose={() => setReviewing(false)}
          onSubmitted={() => setReviewing(false)}
          open={reviewing}
          orderTitle={text(
            selected.row.trackingCode ?? selected.row.trackingNumber ?? selected.row.id,
          )}
          relatedCollection={selected.collectionName}
          relatedId={selected.row.id}
        />
      )}
    </>
  );
}

function isReviewEligibleStatus(status: string) {
  return ["completed", "sold", "paid", "succeeded"].includes(status);
}

function OrderFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

// A car transport request stays editable until the customer selects a quote.
// No business "accepts" in this marketplace - they quote - so quote selection
// is the cutoff, not any business-side status.
function transportEditWindowOpen(order: TaggedRow) {
  return (
    order.collectionName === "transportRequests" &&
    // Must match the server's own precondition, or the button appears on a
    // request the callable will refuse: marketplace flow, still collecting,
    // and not yet past the quote deadline.
    Number(order.row.flowVersion ?? 1) === 2 &&
    text(order.row.quoteStatus, "") === "collecting" &&
    text(order.row.status, "") === "quote_requested"
  );
}

// Fields a quote was priced against. Editing one of these makes every quote
// already given a quote for a different job.
const TRANSPORT_QUOTED_FIELDS = [
  "carMake",
  "carModel",
  "carYear",
  "pickupArea",
  "vehicleOperable",
  "requestedTransportMethod",
  "destinationCountryId",
] as const;

/**
 * Cancellation for an order that is already PAID (secured), shipping flows
 * only. The money outcome is decided server-side by cancelSecuredCustomerOrder:
 * still-held payments release for free; captured ones refund minus the card
 * fee. The label and confirm copy here mirror those two outcomes so the
 * customer knows which one they are choosing before they press anything.
 */
function securedOrderCancellation(order: TaggedRow) {
  const status = text(order.row.status, "").toLowerCase();
  const paymentStatus = text(order.row.paymentStatus, "").toLowerCase();
  if (status !== "pending" || paymentStatus !== "succeeded") return null;

  const held = text(order.row.paymentHoldStatus, "") === "held";
  const copy = held
    ? {
        label: "Cancel order (free)",
        confirm:
          "Cancel this order? Your card was never charged - the hold is " +
          "released and you pay nothing.",
      }
    : {
        label: "Cancel order (refund minus card fee)",
        confirm:
          "Cancel this order? Your payment is refunded minus the card " +
          "processing fee, as stated at checkout.",
      };

  switch (order.collectionName) {
    case "freightShipments":
      return {
        callable: "cancelSecuredCustomerOrder",
        payload: { orderType: "freightShipment", recordId: order.row.id },
        ...copy,
      };
    case "transportRequests":
      // Paid transport uses the same secured path as shipping: "pending"
      // here means paid-but-not-scheduled. Once the carrier moves the job
      // to scheduled the status changes and this window closes, exactly as
      // the server enforces.
      return {
        callable: "cancelSecuredCustomerOrder",
        payload: { orderType: "transportJob", recordId: order.row.id },
        ...copy,
      };
    case "barrelShipments": {
      // A shipment born from a multi-destination order shares one payment
      // with its siblings, so the cancellable unit is the whole order.
      const orderId = text(order.row.orderId, "");
      if (orderId) {
        return {
          callable: "cancelSecuredCustomerOrder",
          payload: { orderType: "barrelOrder", recordId: orderId },
          label: held
            ? "Cancel whole order (free)"
            : "Cancel whole order (refund minus card fee)",
          confirm:
            "This shipment was paid together with the rest of its order, " +
            "so the whole order is cancelled. " +
            (held
              ? "Your card was never charged - you pay nothing."
              : "Your payment is refunded minus the card processing fee."),
        };
      }
      return {
        callable: "cancelSecuredCustomerOrder",
        payload: { orderType: "barrelShipment", recordId: order.row.id },
        ...copy,
      };
    }
    default:
      return null;
  }
}

function pendingOrderCancellation(order: TaggedRow) {
  // A marketplace transport request sits at "quote_requested", not "pending",
  // so the generic status gate below never matched it and the web console
  // offered no way to cancel - while the app did. Same callable, same window
  // (collecting quotes) as cancelTransportRequest enforces server-side.
  if (order.collectionName === "transportRequests") {
    return transportEditWindowOpen(order)
      ? {
          callable: "cancelTransportQuoteRequest",
          payload: { requestId: order.row.id },
        }
      : null;
  }
  const status = text(
    order.row.paymentStatus ?? order.row.purchaseStatus ?? order.row.status,
    "",
  ).toLowerCase();
  if (!["pending", "pending_payment"].includes(status)) return null;
  switch (order.collectionName) {
    case "barrelShipments":
      return {
        callable: "cancelPendingBarrelShipment",
        payload: { shipmentId: order.row.id },
      };
    case "freightShipments":
      return {
        callable: "cancelPendingFreightShipment",
        payload: { shipmentId: order.row.id },
      };
    case "parkedCars":
      return {
        callable: "cancelPendingParkingReservation",
        payload: { reservationId: order.row.id },
      };
    case "carPurchases":
      return {
        callable:
          order.row.paymentType === "viewing_reservation"
            ? "cancelCarViewingReservation"
            : "cancelPendingCarPurchase",
        payload: { purchaseId: order.row.id },
      };
    default:
      return null;
  }
}

function ProfileView({ firebaseUser, profile }: { firebaseUser: User; profile: UserProfile }) {
  const [fullName, setFullName] = useState(text(profile.fullName, ""));
  const [phone, setPhone] = useState(text(profile.phone, ""));
  const [homeCountry, setHomeCountry] = useState(cleanHomeCountryId(profile.homeCountryId));
  const homeCountryChoices = useMemo(
    () => homeCountryOptions(currentWebLanguage() === "fr" ? "fr" : "en"),
    [],
  );
  const [prefs, setPrefs] = useState(() =>
    mergeNotificationPreferences(profile.notificationPreferences),
  );
  const [saving, setSaving] = useState(false);
  const [verificationId, setVerificationId] = useState("");
  const [verificationPhone, setVerificationPhone] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [phoneNotice, setPhoneNotice] = useState("");
  const [phoneError, setPhoneError] = useState("");
  // A refusal of the phone-account callable, in the console's own words.
  const [phoneRefusal, setPhoneRefusal] = useState<PhoneRefusalText | null>(null);
  // "Verify on WhatsApp instead" (docs/PHONE_ACCOUNTS.md §7): a link code.
  const [whatsAppChallengeId, setWhatsAppChallengeId] = useState("");
  const [whatsAppCode, setWhatsAppCode] = useState("");
  const [whatsAppResendAt, setWhatsAppResendAt] = useState(0);
  const [whatsAppAction, setWhatsAppAction] = useState<"" | "send" | "verify">("");
  const whatsAppResendSeconds = useResendSeconds(whatsAppResendAt);
  // A phone-only account has no password to re-enter before deletion.
  const passwordAccount = Boolean(firebaseUser.email);
  const recaptcha = useRef<RecaptchaVerifier | null>(null);
  const normalizedDraft = normalizePhone(phone);
  // Require the backend's own record of verification (profile.phoneVerified),
  // not just a live match against the Auth SDK's phoneNumber: those two can
  // drift apart (e.g. a phone linked outside the normal verify-code flow),
  // and showing "Verified" here when the shared-barrel gate would still
  // reject the account is exactly the kind of mismatch that confuses users.
  const phoneVerified =
    isValidE164(normalizedDraft) &&
    normalizePhone(firebaseUser.phoneNumber || "") === normalizedDraft &&
    profile?.phoneVerified === true;

  function changePhone(value: string) {
    setPhone(value);
    if (
      (verificationId || whatsAppChallengeId) &&
      normalizePhone(value) !== verificationPhone
    ) {
      setVerificationId("");
      setVerificationPhone("");
      setVerificationCode("");
      setWhatsAppChallengeId("");
      setWhatsAppCode("");
      setPhoneNotice("");
      setPhoneError("");
      setPhoneRefusal(null);
    }
  }

  /** After the number reached this account by a merge or a WhatsApp code. */
  async function finishLinked(merged: boolean) {
    await firebaseUser.reload().catch(() => undefined);
    await firebaseUser.getIdToken(true).catch(() => undefined);
    setVerificationCode("");
    setVerificationId("");
    setVerificationPhone("");
    setWhatsAppChallengeId("");
    setWhatsAppCode("");
    setPhoneNotice("");
    setNotice(
      merged
        ? "Phone number verified. Packages recorded with it are now in My activity."
        : "Phone number verified.",
    );
  }

  async function sendWhatsAppLinkCode() {
    if (!isValidE164(phone) || verifying) return;
    setVerifying(true);
    setWhatsAppAction("send");
    setPhoneError("");
    setPhoneRefusal(null);
    setPhoneNotice("");
    try {
      const challenge = await requestPhoneLoginCode({ phone: normalizedDraft, purpose: "link" });
      setWhatsAppChallengeId(challenge.challengeId);
      setVerificationPhone(normalizedDraft);
      setWhatsAppCode("");
      setWhatsAppResendAt(Date.now() + challenge.resendAfterMs);
      setPhoneNotice("Code sent on WhatsApp. Enter the 6-digit code below.");
    } catch (caught) {
      setPhoneRefusal(phoneRefusalText(phoneRefusalOf(caught)));
    } finally {
      setVerifying(false);
      setWhatsAppAction("");
    }
  }

  async function confirmWhatsAppLinkCode() {
    if (!whatsAppChallengeId || whatsAppCode.length !== 6 || verifying) return;
    if (normalizedDraft !== verificationPhone) {
      setPhoneError("The phone number changed. Send a new verification code.");
      return;
    }
    setVerifying(true);
    setWhatsAppAction("verify");
    setPhoneError("");
    setPhoneRefusal(null);
    try {
      const result = await verifyPhoneLinkCode(whatsAppChallengeId, whatsAppCode);
      await finishLinked(result.merged);
    } catch (caught) {
      const refusal = phoneRefusalOf(caught);
      if (["code_expired", "too_many_attempts", "challenge_not_found"].includes(refusal.reason)) {
        setWhatsAppCode("");
        setWhatsAppResendAt(0);
      }
      setPhoneRefusal(phoneRefusalText(refusal));
    } finally {
      setVerifying(false);
      setWhatsAppAction("");
    }
  }

  useEffect(
    () => () => {
      recaptcha.current?.clear();
      recaptcha.current = null;
    },
    [],
  );

  async function saveProfile() {
    if (!fullName.trim() || !isValidPhone(phone) || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await httpsCallable(functions, "updateCustomerProfile")({
        fullName: fullName.trim(),
        phone: phone.trim(),
        homeCountryId: homeCountry,
        notificationPreferences: prefs,
      });
      setNotice("Profile saved.");
    } catch {
      setError("Your profile could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function sendPhoneCode() {
    if (!isValidE164(phone) || verifying) {
      setError("Use an international phone number beginning with +.");
      return;
    }
    setVerifying(true);
    setPhoneError("");
    setPhoneRefusal(null);
    setPhoneNotice("");
    try {
      if (!recaptcha.current) {
        recaptcha.current = invisibleRecaptcha("customer-phone-recaptcha");
      }
      auth.languageCode = currentWebLanguage();
      const provider = new PhoneAuthProvider(auth);
      const id = await withPhoneVerificationTimeout(
        provider.verifyPhoneNumber(normalizedDraft, recaptcha.current),
      );
      setVerificationId(id);
      setVerificationPhone(normalizedDraft);
      setPhoneNotice(
        "Verification code sent. Enter the 6-digit code below.",
      );
    } catch (caught) {
      recaptcha.current?.clear();
      recaptcha.current = null;
      setVerificationId("");
      setVerificationPhone("");
      setPhoneError(
        phoneVerificationErrorMessage(caught, window.location.hostname),
      );
    } finally {
      setVerifying(false);
    }
  }

  async function confirmPhone() {
    if (!verificationId || !verificationCode.trim() || verifying) return;
    if (normalizedDraft !== verificationPhone) {
      setPhoneError(
        "The phone number changed. Send a new verification code.",
      );
      return;
    }
    setVerifying(true);
    setPhoneError("");
    setPhoneRefusal(null);
    setPhoneNotice("");
    try {
      const credential = PhoneAuthProvider.credential(
        verificationId,
        verificationCode.trim(),
      );
      if (firebaseUser.phoneNumber) {
        await updatePhoneNumber(firebaseUser, credential);
      } else {
        await linkWithCredential(firebaseUser, credential);
      }
      await firebaseUser.getIdToken(true);
      await httpsCallable(functions, "syncVerifiedCustomerPhone")({});
      setVerificationCode("");
      setVerificationId("");
      setVerificationPhone("");
      setNotice("Phone number verified.");
    } catch (caught) {
      // The number is held by another Auth user - most often the account a
      // business's shipment made for it (docs/PHONE_ACCOUNTS.md §7). The code
      // just typed proves the number: sign that credential in on a separate
      // app, and the server moves the number (and its packages) here when
      // the holder never signed in. Any other holder is phone_in_use.
      const held = phoneHeldByAnotherAccount(authErrorCode(caught))
        ? phoneCredentialFromError(caught)
        : null;
      if (held) {
        try {
          setPhoneNotice("This number is on packages a business recorded. Adding it to your account...");
          const result = await linkPhoneFromCredential(held);
          await finishLinked(result.merged);
        } catch (mergeError) {
          setPhoneNotice("");
          setPhoneRefusal(phoneRefusalText(phoneRefusalOf(mergeError)));
        }
        return;
      }
      setPhoneError(
        phoneVerificationErrorMessage(caught, window.location.hostname),
      );
    } finally {
      setVerifying(false);
    }
  }

  async function requestDeletion() {
    if (deleting || (passwordAccount && !deletePassword)) return;
    setDeleting(true);
    setError("");
    setNotice("");
    try {
      // A phone account proves itself by its recent sign-in (the server
      // asks for one within 15 minutes); an email account re-enters its
      // password.
      if (firebaseUser.email) {
        const credential = EmailAuthProvider.credential(
          firebaseUser.email,
          deletePassword,
        );
        await reauthenticateWithCredential(firebaseUser, credential);
      }
      await firebaseUser.getIdToken(true);
      await httpsCallable(functions, "requestOwnAccountDeletion")({});
      setDeletePassword("");
      setNotice(
        "Account deletion requested. Laawol will complete it within 30 days.",
      );
    } catch {
      setError(
        passwordAccount
          ? "The deletion request could not be submitted. Check your password."
          : "For your security, sign out, sign in again with your phone, then request deletion.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-header">
          <div><Settings size={18} /><h2>Profile</h2></div>
        </div>
        {error && <div className="error-box">{error}</div>}
        {notice && <div className="info-band">{notice}</div>}
        <div className="customer-form-grid">
          <label>
            Full name
            <input
              autoComplete="name"
              onChange={(event) => setFullName(event.target.value)}
              value={fullName}
            />
          </label>
          <label>
            Email
            <input
              disabled
              type="email"
              value={text(profile.email ?? firebaseUser.email, "Not set")}
            />
          </label>
          <CustomerPhoneField
            id="profile-phone"
            label="Phone number"
            onChange={changePhone}
            disabled={verifying}
            value={phone}
          />
          <SearchableSelect
            emptyMessage="No countries match your search."
            id="profile-home-country"
            label="Home country"
            listLabel="Home country options"
            onChange={setHomeCountry}
            options={homeCountryChoices}
            placeholder="Search or choose a country"
            value={homeCountry}
          />
        </div>
        <div className="customer-profile-actions">
          <button
            className="primary-button"
            data-loading={saving}
            disabled={saving || !fullName.trim() || !isValidPhone(phone)}
            onClick={() => void saveProfile()}
            type="button"
          >
            {saving ? "Saving..." : "Save profile"}
          </button>
          <span
            className={`customer-phone-status ${
              phoneVerified ? "verified" : "unverified"
            }`}
          >
            {phoneVerified ? (
              <ShieldCheck aria-hidden="true" size={15} />
            ) : (
              <CircleAlert aria-hidden="true" size={15} />
            )}
            {phoneVerified ? "Verified" : "Not verified"}
          </span>
        </div>
        {!phoneVerified && (
          <div className="customer-phone-verification" id="customer-phone-verification">
            <div className="customer-phone-verification-head">
              <span className="customer-phone-verification-icon">
                <ShieldCheck aria-hidden="true" size={20} />
              </span>
              <div>
                <strong>Verify your phone number</strong>
                <p>
                  We will text a 6-digit code to {normalizedDraft || "your phone"}.
                  Standard messaging rates may apply.
                </p>
              </div>
            </div>
            <div aria-live="polite">
              {phoneNotice && <div className="info-band">{phoneNotice}</div>}
              {phoneError && <div className="error-box">{phoneError}</div>}
              {phoneRefusal && <PhoneRefusalBox refusal={phoneRefusal} />}
            </div>
            {!verificationId && !whatsAppChallengeId && (
              <>
                <button
                  className="primary-button customer-phone-send-code"
                  data-loading={verifying && whatsAppAction === ""}
                  disabled={verifying || !isValidE164(phone)}
                  onClick={() => void sendPhoneCode()}
                  type="button"
                >
                  {verifying && whatsAppAction === "" ? "Sending verification code..." : "Send verification code"}
                </button>
                <button
                  className="secondary-button customer-phone-send-code"
                  data-loading={whatsAppAction === "send"}
                  disabled={verifying || !isValidE164(phone)}
                  onClick={() => void sendWhatsAppLinkCode()}
                  type="button"
                >
                  <MessageCircle aria-hidden="true" size={16} />
                  {whatsAppAction === "send" ? "Sending code..." : "Verify on WhatsApp instead"}
                </button>
              </>
            )}
            {whatsAppChallengeId && (
              <LoginCodeEntry
                code={whatsAppCode}
                disabled={verifying}
                id="customer-phone-whatsapp-code"
                onCodeChange={(value) => {
                  setWhatsAppCode(value);
                  setPhoneRefusal(null);
                }}
                onResend={() => void sendWhatsAppLinkCode()}
                onVerify={() => void confirmWhatsAppLinkCode()}
                resendSeconds={whatsAppResendSeconds}
                resending={whatsAppAction === "send"}
                verifyLabel="Verify phone"
                verifying={whatsAppAction === "verify"}
                verifyingLabel="Verifying phone..."
              />
            )}
            {verificationId && (
              <div className="customer-phone-code-step">
                <label>
                  6-digit verification code
                  <input
                    autoComplete="one-time-code"
                    autoFocus
                    inputMode="numeric"
                    maxLength={6}
                    onChange={(event) =>
                      setVerificationCode(
                        event.target.value.replace(/\D/g, "").slice(0, 6),
                      )
                    }
                    placeholder="000000"
                    value={verificationCode}
                  />
                </label>
                <div className="customer-phone-code-actions">
                  <button
                    className="primary-button"
                    data-loading={verifying}
                    disabled={verifying || verificationCode.length !== 6}
                    onClick={() => void confirmPhone()}
                    type="button"
                  >
                    {verifying ? "Verifying phone..." : "Verify phone"}
                  </button>
                  <button
                    className="secondary-button"
                    data-loading={verifying}
                    disabled={verifying}
                    onClick={() => void sendPhoneCode()}
                    type="button"
                  >
                    {verifying ? "Sending..." : "Resend code"}
                  </button>
                </div>
              </div>
            )}
            <div id="customer-phone-recaptcha" />
          </div>
        )}
      </section>
      <section className="panel">
        <div className="panel-header">
          <div><Settings size={18} /><h2>Notification preferences</h2></div>
        </div>
        {error && <div className="error-box">{error}</div>}
        {notice && <div className="info-band">{notice}</div>}
        <div className="toggle-list">
          {notificationPreferenceFields.map((field) => (
            <ToggleRow
              key={field.key}
              label={field.label}
              hint={field.hint}
              checked={prefs[field.key]}
              onChange={(value) =>
                setPrefs((current) => ({ ...current, [field.key]: value }))
              }
            />
          ))}
        </div>
        <div className="customer-profile-actions">
          <button
            className="primary-button"
            data-loading={saving}
            disabled={saving || !fullName.trim() || !isValidPhone(phone)}
            onClick={() => void saveProfile()}
            type="button"
          >
            {saving ? "Saving..." : "Save preferences"}
          </button>
        </div>
      </section>
      <section className="panel customer-danger-zone">
        <div className="panel-header"><div><h2>Delete account</h2></div></div>
        {passwordAccount ? (
          <p>
            Enter your password to request deletion. Required transaction records
            may be retained for legal and accounting obligations.
          </p>
        ) : (
          <p>
            You signed in with your phone, so no password is needed. Required
            transaction records may be retained for legal and accounting
            obligations.
          </p>
        )}
        <div className="customer-delete-row">
          {passwordAccount && (
            <label>
              Current password
              <input
                autoComplete="current-password"
                onChange={(event) => setDeletePassword(event.target.value)}
                type="password"
                value={deletePassword}
              />
            </label>
          )}
          <button
            className="danger-button"
            data-loading={deleting}
            disabled={deleting || (passwordAccount && !deletePassword)}
            onClick={() => void requestDeletion()}
            type="button"
          >
            {deleting ? "Requesting..." : "Request account deletion"}
          </button>
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metric neutral"><span>{label}</span><strong>{value}</strong></div>;
}

function useCustomerCollection(collectionName: string, ownerField: string, uid: string): CustomerCollection {
  const [state, setState] = useState<CustomerCollection>({ rows: [], loading: true, error: "" });
  useEffect(() => {
    setState({ rows: [], loading: true, error: "" });
    const request = query(collection(db, collectionName), where(ownerField, "==", uid));
    return onSnapshot(request, (snapshot) => {
      setState({ rows: snapshot.docs.map((item) => ({ id: item.id, ...item.data() })), loading: false, error: "" });
    }, (error) => setState({ rows: [], loading: false, error: error.message }));
  }, [collectionName, ownerField, uid]);
  return state;
}

function useCustomerBarrelShipments(uid: string) {
  return useCustomerCollection("barrelShipments", "customerUid", uid);
}

function useCustomerFreightShipments(uid: string) {
  return useCustomerCollection("freightShipments", "customerUid", uid);
}

function useCustomerTransportRequests(uid: string) {
  return useCustomerCollection("transportRequests", "customerUid", uid);
}

function useCustomerParkingRecords(uid: string) {
  return useCustomerCollection("parkedCars", "customerUid", uid);
}

function useCustomerCarPurchases(uid: string) {
  return useCustomerCollection("carPurchases", "buyerUid", uid);
}


type TaggedRow = {
  row: FirestoreRow;
  label: string;
  collectionName: string;
  icon: typeof Car;
};

// Identity of one activity row across renders. The collection is part of it
// because two collections can hand out the same document id.
function orderKey(order: TaggedRow) {
  return `${order.collectionName}:${order.row.id}`;
}

// A status a customer can read. Only viewings are mapped: they are the one
// activity whose raw status words - viewing_countered, viewing_expired - say
// nothing to the person waiting on them. Everything else keeps the value it
// has always shown.
function orderStatusLabel(order: TaggedRow) {
  const status = text(order.row.status ?? order.row.purchaseStatus, "Pending");
  if (order.collectionName === "carPurchases") {
    return viewingStatusLabel(status) || status;
  }
  // Shipments already have customer-facing wording for every status they can
  // reach; without this the order list prints the raw enum ("in_transit")
  // while the tracking card below says "On its way" about the same barrel.
  // Deliberately not applied to the other collections: their statuses are a
  // different vocabulary, and "completed" means delivered for a shipment but
  // not for a parking booking.
  if (order.collectionName === "barrelShipments" ||
      order.collectionName === "freightShipments") {
    return statusLabel(status, order.row.destinationDelivery === true);
  }
  // A price request's own vocabulary. "quote_requested" is the backend's
  // word for it and means nothing to the person waiting; what they want to
  // know is whether a price has arrived yet.
  if (order.collectionName === "freightQuoteRequests") {
    const quoteStatus = text(order.row.quoteStatus, "collecting");
    if (quoteStatus === "selected") return "Price agreed";
    if (quoteStatus === "booked") return "Booked";
    if (quoteStatus === "cancelled") return "Cancelled";
    return "Waiting for prices";
  }
  return status;
}

function tagRows(
  rows: FirestoreRow[],
  label: string,
  collectionName: string,
  icon: typeof Car,
): TaggedRow[] {
  return rows.map((row) => ({ row, label, collectionName, icon }));
}

function rowTime(row: FirestoreRow) {
  const value = row.updatedAt ?? row.createdAt;
  if (value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") {
    return value.toMillis();
  }
  return 0;
}

function isFinalStatus(status: string) {
  return ["completed", "cancelled", "refunded", "sold", "delivered"].includes(status.toLowerCase());
}


/**
 * Lets a customer revise an open transport request from the web console -
 * the same window and the same warning as the mobile app.
 *
 * Only changed fields are sent: the server treats an unchanged resubmission
 * as a no-op, and posting the whole form back would void every quote on a
 * save that altered nothing.
 */
function TransportEditDrawer({
  onClose,
  open,
  row,
}: {
  onClose: () => void;
  open: boolean;
  row: Record<string, unknown>;
}) {
  // Loads the make/model/year catalog on demand; re-renders when it is in.
  useCarCatalog();
  const [form, setForm] = useState(() => ({
    customerPhone: text(row.customerPhone, ""),
    pickupAddress: text(row.pickupAddress, ""),
    pickupArea: text(row.pickupArea, ""),
    notes: text(row.notes, ""),
    // Seed from the catalog's spelling when the stored value only differs by
    // case, so the dependent pickers populate and saving cleans the record.
    carMake: canonicalMake(text(row.carMake, "")) || text(row.carMake, ""),
    carModel:
      canonicalModel(text(row.carMake, ""), text(row.carModel, "")) ||
      text(row.carModel, ""),
    carYear: text(row.carYear, ""),
    destinationCountryId: text(row.destinationCountryId, ""),
    requestedTransportMethod: text(row.requestedTransportMethod, "open"),
    vehicleOperable: row.vehicleOperable !== false,
  }));
  // Pickup fields only make sense once the customer says they want pickup,
  // so they stay hidden until then rather than sitting there unexplained.
  const [wantsPickup, setWantsPickup] = useState(
    () => text(row.pickupAddress, "").trim() !== "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const quoteCount = Number(row.quoteCount ?? 0);

  const withCurrent = (options: string[], current: string) =>
    current && !options.includes(current) ? [current, ...options] : options;
  const carMakeOptions = withCurrent(getMakes(), form.carMake);
  const carModelOptions = withCurrent(
    form.carMake ? getModels(form.carMake) : [],
    form.carModel,
  );
  const carYearOptions = withCurrent(
    form.carMake && form.carModel ? getYears(form.carMake, form.carModel) : [],
    form.carYear,
  );

  function changedFields() {
    const patch: Record<string, unknown> = {};
    const put = (key: string, next: unknown, before: unknown) => {
      if (String(next ?? "").trim() !== String(before ?? "").trim()) {
        patch[key] = next;
      }
    };
    put("customerPhone", form.customerPhone.trim(), row.customerPhone);
    put(
      "pickupAddress",
      wantsPickup ? form.pickupAddress.trim() : "",
      row.pickupAddress,
    );
    put(
      "destinationCountryId",
      form.destinationCountryId,
      row.destinationCountryId,
    );
    put("pickupArea", form.pickupArea.trim(), row.pickupArea);
    put("notes", form.notes.trim(), row.notes);
    put("carMake", form.carMake.trim(), row.carMake);
    put("carModel", form.carModel.trim(), row.carModel);
    put("carYear", form.carYear.trim(), row.carYear);
    put(
      "requestedTransportMethod",
      form.requestedTransportMethod,
      row.requestedTransportMethod,
    );
    if (form.vehicleOperable !== (row.vehicleOperable !== false)) {
      patch.vehicleOperable = form.vehicleOperable;
    }
    return patch;
  }

  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      await httpsCallable(
        functions,
        "updateTransportRequestDetails",
      )({ requestId: row.id, ...patch });
      setConfirming(false);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update this request. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  function attemptSave() {
    const patch = changedFields();
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    const affectsQuotes = TRANSPORT_QUOTED_FIELDS.some((f) => f in patch);
    // Warn BEFORE saving: the customer watched these quotes arrive, and
    // clearing them silently would read as losing them.
    if (affectsQuotes && quoteCount > 0) {
      setConfirming(true);
      return;
    }
    void save(patch);
  }

  if (!open) return null;

  return (
    <OrderDetailDrawer onClose={onClose} open={open} title="Edit your request">
      <p className="drawer-note">
        You can change your request until you choose a quote.
      </p>
      <div className="settings-form">
        <label>
          Phone
          <input
            onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
            value={form.customerPhone}
          />
        </label>
        <label>
          Do you need pickup?
          <select
            onChange={(e) => setWantsPickup(e.target.value === "yes")}
            value={wantsPickup ? "yes" : "no"}
          >
            <option value="no">No, I will drop the vehicle off</option>
            <option value="yes">Yes, collect it from an address</option>
          </select>
        </label>
        {wantsPickup && (
          <label>
            Pickup address
            <input
              onChange={(e) =>
                setForm({ ...form, pickupAddress: e.target.value })
              }
              value={form.pickupAddress}
            />
          </label>
        )}
        <label>
          Pickup area
          <input
            onChange={(e) => setForm({ ...form, pickupArea: e.target.value })}
            value={form.pickupArea}
          />
        </label>
        <label>
          Destination
          <select
            onChange={(e) =>
              setForm({ ...form, destinationCountryId: e.target.value })
            }
            value={form.destinationCountryId}
          >
            {!form.destinationCountryId && <option value="">Select a country</option>}
            {DESTINATION_COUNTRIES.map((country) => (
              <option key={country.id} value={country.id}>
                {country.name}
              </option>
            ))}
          </select>
        </label>
        <label className="wide-field">
          Notes
          <textarea
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            rows={2}
            value={form.notes}
          />
        </label>
        <label>
          Make
          <select
            onChange={(e) =>
              // Model and year belong to the previous make, so clear them
              // rather than leave an impossible combination behind.
              setForm({
                ...form,
                carMake: e.target.value,
                carModel: "",
                carYear: "",
              })
            }
            value={form.carMake}
          >
            {!form.carMake && <option value="">Select a make</option>}
            {carMakeOptions.map((make) => (
              <option key={make} value={make}>
                {make}
              </option>
            ))}
          </select>
        </label>
        <label>
          Model
          <select
            disabled={!form.carMake}
            onChange={(e) =>
              setForm({ ...form, carModel: e.target.value, carYear: "" })
            }
            value={form.carModel}
          >
            {!form.carModel && <option value="">Select a model</option>}
            {carModelOptions.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
        </label>
        <label>
          Year
          <select
            disabled={!form.carModel}
            onChange={(e) => setForm({ ...form, carYear: e.target.value })}
            value={form.carYear}
          >
            {!form.carYear && <option value="">Select a year</option>}
            {carYearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <label>
          Transport method
          <select
            onChange={(e) =>
              setForm({ ...form, requestedTransportMethod: e.target.value })
            }
            value={form.requestedTransportMethod}
          >
            <option value="open">Open</option>
            <option value="enclosed">Enclosed</option>
          </select>
        </label>
        <label>
          Vehicle is drivable
          <select
            onChange={(e) =>
              setForm({ ...form, vehicleOperable: e.target.value === "yes" })
            }
            value={form.vehicleOperable ? "yes" : "no"}
          >
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
      </div>
      {error && <div className="form-msg err">{error}</div>}
      {confirming ? (
        <div className="info-band">
          <b>This will reset your quotes.</b> Businesses priced their quotes on
          your current details. Saving clears the {quoteCount} quote
          {quoteCount === 1 ? "" : "s"} you already have, and businesses will be
          asked to quote again.
          <div className="drawer-actions">
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              type="button"
            >
              Keep editing
            </button>
            <button
              className="primary-button"
              disabled={busy}
              onClick={() => void save(changedFields())}
              type="button"
            >
              {busy ? "Saving..." : "Save and reset quotes"}
            </button>
          </div>
        </div>
      ) : (
        <button
          className="primary-button"
          disabled={busy}
          onClick={attemptSave}
          type="button"
        >
          {busy ? "Saving..." : "Save changes"}
        </button>
      )}
    </OrderDetailDrawer>
  );
}
