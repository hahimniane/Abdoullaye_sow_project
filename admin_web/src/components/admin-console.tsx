"use client";

import { FULL_ACCESS_EXPLAINED, fullAccessRequest } from "@/lib/full-access";
import { ImportSheet as FleetImportSheet } from "@/components/business/fleet-settings";
import { moneyDollars } from "@/lib/money-input";
import { useConsoleDocumentTitle } from "@/lib/document-title";

import {
  FormEvent,
  Fragment,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  PhoneAuthProvider,
  RecaptchaVerifier,
  User,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updatePhoneNumber,
} from "firebase/auth";
import {
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import {
  Activity,
  ArrowUpRight,
  BadgeDollarSign,
  BarChart3,
  Building2,
  Car,
  Check,
  ClipboardList,
  DatabaseZap,
  Flag,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  Globe2,
  HandCoins,
  PhoneCall,
  Lightbulb,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Star,
  Store,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  X,
} from "lucide-react";

import { CustomerPhoneField } from "@/components/customer-phone-field";
import { NotificationBell } from "@/components/notification-bell";
import { NobodyAnswered, WaitingTooLong } from "@/components/business/waiting-requests";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";
import {
  InviteLinkShare,
  InviteMethodSwitch,
} from "@/components/staff-invite-fields";
import { phoneCountryForBusiness } from "@/lib/container-manifest";
import {
  STAFF_INVITE_COPY,
  STAFF_INVITE_FALLBACK,
  STAFF_INVITE_REFUSAL_COPY,
  inviteNeedsSharing,
  staffInviteResultFrom,
  type InviteMethod,
  type StaffInviteResult,
} from "@/lib/staff-phone-invite";
import { isValidE164, normalizePhone } from "@/lib/phone";
import { PriceListPanel } from "@/components/business/price-list-panel";
import { ToUsRoutePanel } from "@/components/business/to-us-route-panel";
import { ReviewsPanel } from "@/components/business/reviews-panel";
import { SearchableSelect } from "@/components/searchable-select";
import { ToggleRow } from "@/components/toggle-row";
import { isTestRecord } from "@/lib/test-records";
import { saveTestMark, useTestRecords } from "@/lib/use-test-records";
import { barrelPriceSwitchWords, businessNameSwitchWords, type BarrelPriceSwitchWords } from "@/lib/barrel-price-switch";
import { saveBarrelPricesHidden, saveBusinessNamesHidden, useBarrelPriceSwitch, type BarrelPriceSwitchState } from "@/lib/use-barrel-price-switch";
import { chatDisplayName, whatsappMessagesOn } from "@/lib/whatsapp-conversations";
import {
  mergeNotificationPreferences,
  platformActivityNotificationPreferenceFields,
  receivesPlatformActivityAlerts,
} from "@/lib/notification-preferences";
import { COUNTRY_CATALOG } from "@/lib/country-catalog";
import { CITIES_BY_STATE, US_STATE_NAMES } from "@/lib/us-locations";
import { auth, db, functions, storage } from "@/lib/firebase";
import { LaawolWaitingCard, useLaawolWaiting } from "@/components/whatsapp-waiting-card";
import { waitingBadge } from "@/lib/whatsapp-waiting";
import { firebaseConsoleUrl } from "@/lib/project-config";
import { ensureBrowserDisplayableImage } from "@/lib/heic-convert";
import {
  mergedAdminRoles as mergedRoles,
  resolveAdminRoleKey,
  resolveAssignableAdminRole,
  type AdminAccessLevel as AccessLevel,
  type AdminPermissionsConfig as PermissionsConfig,
  type AdminRoleConfig as RoleConfig,
} from "@/lib/admin-access";
import {
  VERIFICATION_STATUSES,
  buildBusinessVerificationChecklist,
  businessServiceLabel,
  businessServicesFromRow,
  businessVerificationActionCount,
  resolveBusinessStripeVerification,
  summarizeVerificationItems,
  type BusinessVerificationItem,
  type BusinessVerificationSummary,
  type BusinessStripeVerification,
  type VerificationStatus,
} from "@/lib/business-verification";
import { shippingServiceIds } from "@/lib/business-sidebar";
import {
  businessHasInventory,
  businessRequestedInventory,
  setBusinessInventoryRequest,
} from "@/lib/inventory";
import { fleetEnabled } from "@/lib/fleet";
import { airAfterCountrySwitch, airCountryIdsOf, fliesTo, shipsByAirOf } from "@/lib/package-proof";
import {
  SERVICE_FEE_KEYS,
  SERVICE_FEE_LABELS,
  SERVICE_PLATFORM_FEE_FIELD,
  hasStoredServiceFeeOverride,
  parseServiceFeePercent,
  resolveServiceFeeForKey,
  storedServiceFeeRate,
  type PlatformFeeSource,
  type ServiceFeeKey,
} from "@/lib/business-service-fees";
import {
  billingPlanPayload,
  validateBillingPlanDraft,
  type BillingMode,
} from "@/lib/business-billing-plan";
import {
  asDate,
  formatDate,
  formatMoney,
  optionalText,
  text,
} from "@/lib/format";
import {
  centsToDollars,
  type PlatformEarningsBusinessRow,
  type PlatformEarningsFocus,
  type PlatformEarningsSeries,
  type PlatformEarningsServiceRow,
  type PlatformEarningsSummary,
} from "@/lib/platform-earnings";
import {
  canonicalDestinationServiceAvailability,
  destinationDepartureDays,
  destinationRateError,
  destinationServiceAvailability,
  type DestinationServiceAvailability,
} from "@/lib/destination-pricing";
import {
  adminAreaIds,
  roleCapabilityAreas,
  roleEditableAreas,
  withFollowingTabs,
  type AdminCapability,
} from "@/lib/admin-areas";
import { AdminVolumeView } from "@/components/volume-views";
import { AdminBillsView } from "@/components/billing-views";
import { AdminInsightsView } from "@/components/insights-view";
import { AdminCountryWaitlistView } from "@/components/country-waitlist-view";
import { AdminRequestsView } from "@/components/admin-requests-view";
import { AdminCallsView } from "@/components/admin-calls-view";
import { AdminHandlesView } from "@/components/admin-handles-view";
import type { FirestoreRow, Role, UserProfile } from "@/types/admin";
import {
  PEOPLE_ADDED_BY,
  PEOPLE_SIGN_IN_STATES,
  buildBusinessDirectory,
  buildUserDirectory,
  filterPeopleByAddedBy,
  filterPeopleBySignIn,
  personAddedByLabel,
  personContact,
  personDisplayName,
  personHasEmail,
  personNotSignedInYet,
  collectPeoplePages,
  signInStateForAddedBy,
  type PeopleAddedBy,
  type PeoplePage,
  type PeopleSignInState,
} from "@/lib/admin-directory";
import { FieldInfo } from "@/components/field-info";
import { SupportCasesPanel } from "@/components/support/support-cases-panel";
import { UserText } from "@/components/user-text";
import {
  LoadMoreButton,
  ShowMoreButton,
  useShowMore,
} from "@/components/show-more";
import { TotalsStatus } from "@/components/totals-status";
import { type QueryFilterSpec } from "@/lib/paged-query";
import { usePagedQuery, type PagedRows } from "@/lib/use-paged-query";
import { useServerTotals } from "@/lib/use-server-totals";
import {
  TODAY_RECENT_LIMIT,
  adminOverviewFromRows,
  adminTodayMetrics,
  emptyPlatformEarnings,
  localPlatformEarnings,
  platformEarningsPayload,
  type AdminOverviewResponse,
  type AdminTodayMetrics,
  type PlatformEarningsResponse,
} from "@/lib/admin-overview";
import {
  confirmImportantAction,
  type ActionConfirmationOptions,
  type ActionRunner,
} from "@/lib/action-confirmation";
import { adminTargetForNotification } from "@/lib/notification-routing";
import { LabelLogoCard } from "@/components/business/label-logo-card";
import { WhatsAppNumberLine } from "@/components/business/whatsapp-number-line";

const tabs = adminAreaIds;

type Tab = string;

const navGroups: Array<{ label: string; tabs: Tab[] }> = [
  { label: "Overview", tabs: ["today", "requests", "handles", "calls", "insights", "waiting"] },
  { label: "Network", tabs: ["businesses", "people"] },
  {
    label: "Queues",
    tabs: ["marketplace", "operations", "finance", "volume", "bills", "support"],
  },
  { label: "System", tabs: ["website", "tools", "settings"] },
];

const accountRoleOptions: Role[] = ["admin", "customer"];
const businessRoleOptions = ["businessOwner", "staff"] as const;
// AUTO-PORTED from my_flutter_app/functions/index.js
// VALID_BUSINESS_PERMISSIONS. Keep the invitation payload complete.
// "freight" is not offered here: it only opens old freight records now (Freight
// folded into Send a package), so a new invitation does not grant it. Staff who
// already hold it keep it (see business/profile-support-people.tsx).
const businessStaffPermissionOptions = [
  "profile",
  "listings",
  "purchases",
  "barrels",
  "transport",
  "parking",
  "ledger",
  "invoices",
  "destinations",
  "people",
  "reviews",
  "support",
  "growth",
  "containers",
  "inventory",
  "deliveries",
  "fleet",
  "fleet_admin",
] as const;

function businessPermissionLabel(permission: string) {
  if (permission === "carSales") return "Car sales";
  if (permission === "ledger") return "Lot ledger";
  if (permission === "containers") return "Containers";
  if (permission === "inventory") return "Inventory";
  if (permission === "invoices") return "Invoices";
  if (permission === "deliveries") return "Deliveries";
  if (permission === "fleet") return "Fleet";
  if (permission === "fleet_admin") return "Fleet admin";
  return permission.charAt(0).toUpperCase() + permission.slice(1);
}

// Which service must be active before a permission actually does anything.
// Not enforced/disabled here - a business can grant it ahead of turning the
// service on, so staff already have access the moment it goes live instead
// of needing a second invite/edit round trip.
const businessPermissionRequiredService: Partial<Record<string, string | readonly string[]>> = {
  barrels: "barrelShipping",
  freight: "freight",
  transport: "carTransport",
  parking: "carParking",
  ledger: "carParking",
  containers: shippingServiceIds, // any shipping service
  deliveries: shippingServiceIds, // handing packages over: any shipping service
  listings: "carSales",
  purchases: "carSales",
  inventory: "inventory",
};

function businessOffersService(
  business: FirestoreRow | null | undefined,
  serviceId: string | readonly string[],
) {
  const services = Array.isArray(business?.enabledServices)
    ? business.enabledServices.map((item) => text(item, ""))
    : [];
  const wanted = typeof serviceId === "string" ? [serviceId] : serviceId;
  return wanted.some((id) => services.includes(id));
}

// ---- Admin roles & privileges (RBAC) ----
// Roles are fully dynamic: super admins create/edit them in Settings and they
// are stored in Firestore (platformConfig/permissions). Each role grants each
// console SECTION an access level ("none" | "view" | "manage") AND may be
// limited to a set of platform SERVICES. The backend reads the same config.

// Derived, never hand-listed: a new area declared in admin-areas.ts becomes
// something a role can be granted without anyone editing this file. Getting
// that wrong shipped areas no role could ever reach.
const EDITABLE_SECTIONS: Array<{
  tab: Tab;
  key: string;
  cap: AdminCapability;
  label: string;
}> = roleEditableAreas.map((area) => ({
  tab: area.id,
  key: area.id,
  cap: area.cap as AdminCapability,
  label: area.label,
}));
const EDITABLE_CAPS: Array<{
  key: string;
  cap: AdminCapability;
  label: string;
}> = roleCapabilityAreas.map((area) => ({
  key: area.id,
  cap: area.cap as AdminCapability,
  label: area.label,
}));
const ACCESS_LEVELS: AccessLevel[] = ["none", "view", "manage"];

// Canonical platform services a role can be scoped to.
const PLATFORM_SERVICES: Array<{ id: string; label: string }> = [
  { id: "barrelShipping", label: "Barrel shipping" },
  { id: "sharedBarrels", label: "Shared barrels" },
  { id: "carSales", label: "Car sales" },
  { id: "carTransport", label: "Car transport" },
  { id: "carParking", label: "Car parking" },
];
// Freight is retired (folded into Send a package). A role that was already
// limited to it keeps the line, read-only in meaning, so it can be untoggled.
const RETIRED_PLATFORM_SERVICE = { id: "freight", label: "Freight (retired)" };


const ROLE_LABELS_BUILTIN: Record<string, string> = {
  superAdmin: "Super admin",
  operationsManager: "Operations manager",
  financeManager: "Finance manager",
  supportAdmin: "Support admin",
  contentManager: "Content manager",
};


const SUPER_ADMIN_TABS: Tab[] = adminAreaIds;

type Perms = {
  role: string;
  label: string;
  tabs: Tab[];
  can: (capability: AdminCapability) => boolean;
  services: string[] | null; // null = all services
  canService: (serviceId: string) => boolean;
};


function roleLabel(roleKey: string, config: PermissionsConfig | null): string {
  if (roleKey === "superAdmin") return ROLE_LABELS_BUILTIN.superAdmin;
  return (
    mergedRoles(config)[roleKey]?.label ??
    ROLE_LABELS_BUILTIN[roleKey] ??
    roleKey
  );
}

function roleOptionList(
  config: PermissionsConfig | null,
): Array<{ key: string; label: string }> {
  const roles = mergedRoles(config);
  return [
    { key: "superAdmin", label: ROLE_LABELS_BUILTIN.superAdmin },
    ...Object.keys(roles).map((key) => ({ key, label: roles[key].label })),
  ];
}

function resolvePerms(
  profile: UserProfile | null,
  previewMode: boolean,
  config: PermissionsConfig | null,
): Perms {
  const effective = resolveAdminRoleKey(profile?.adminRole, previewMode);
  if (effective === "superAdmin") {
    return {
      role: "superAdmin",
      label: ROLE_LABELS_BUILTIN.superAdmin,
      tabs: SUPER_ADMIN_TABS,
      can: () => true,
      services: null,
      canService: () => true,
    };
  }
  const role = mergedRoles(config)[effective];
  if (!role) {
    return {
      role: effective,
      label: roleLabel(effective, config) || "Access not configured",
      tabs: ["today"],
      can: () => false,
      services: [],
      canService: () => false,
    };
  }
  const allowedTabs: Tab[] = ["today"];
  const caps = new Set<AdminCapability>();
  for (const section of EDITABLE_SECTIONS) {
    const level = role.sections[section.key] ?? "none";
    if (level === "view" || level === "manage") allowedTabs.push(section.tab);
    if (level === "manage") caps.add(section.cap);
  }
  for (const extra of EDITABLE_CAPS) {
    if ((role.sections[extra.key] ?? "none") === "manage") caps.add(extra.cap);
  }
  // The support capability is a stand-alone cap (not a section), so surface its
  // own tab whenever the role can reply to support.
  if (caps.has("support")) allowedTabs.push("support");
  const services = role.services.length ? role.services : null;
  return {
    role: effective,
    label: role.label,
    // Volume opens with Finance (admin-areas.ts "follows").
    tabs: withFollowingTabs(allowedTabs),
    can: (capability) => caps.has(capability),
    services,
    canService: (serviceId) =>
      services === null || services.includes(serviceId),
  };
}

function useRolePermissionsConfig(enabled: boolean): PermissionsConfig | null {
  const [config, setConfig] = useState<PermissionsConfig | null>(null);
  useEffect(() => {
    if (!enabled) {
      setConfig(null);
      return;
    }
    return onSnapshot(
      doc(db, "platformConfig", "permissions"),
      (snap) =>
        setConfig(snap.exists() ? (snap.data() as PermissionsConfig) : {}),
      () => setConfig({}),
    );
  }, [enabled]);
  return config;
}
const businessStatuses = [
  "pending",
  "approved",
  "suspended",
  "changes_requested",
  "rejected",
];
const listingStatuses = ["active", "inactive", "reserved", "sold"];
const operationalStatuses = [
  "pending",
  "active",
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
  "sold",
  "reserved",
  "inactive",
];
const freightStatuses = [
  "pending_payment",
  "pending",
  "in_transit",
  "ready_for_pickup",
  "completed",
  "cancelled",
];
const purchaseStatuses = [
  "pending",
  "viewing_scheduled",
  "reserved",
  "completed",
  "cancelled",
  "no_show",
  "refunded",
  "forfeited",
];
// Freight is retired (folded into Send a package): it is not in this list, so
// no picker offers it and a new business never gets it. A business that
// already has it keeps it, named in `retiredBusinessServices`.
const businessServices = [
  { id: "barrelShipping", label: "Barrel shipping" },
  { id: "sharedBarrels", label: "Shared barrels" },
  { id: "carSales", label: "Car sales" },
  { id: "carParking", label: "Car parking" },
  { id: "carTransport", label: "Car transport" },
  { id: "inventory", label: "Inventory" },
];
const retiredBusinessServices = [{ id: "freight", label: "Freight (retired)" }];
// What a business opens with when an admin adds it, or when its record names
// no services: the shipping and vehicle services. Inventory is a shop's own
// tool, switched on per business by an admin, so it is never on by default.
const defaultBusinessServiceIds = businessServices
  .filter((service) => service.id !== "inventory")
  .map((service) => service.id);

const statusLabels = {
  other: "Other",
  pending: "Pending",
  approved: "Approved",
  active: "Active",
  scheduled: "Scheduled",
  in_progress: "In progress",
  in_review: "In review",
  in_transit: "In transit",
  completed: "Completed",
  cancelled: "Cancelled",
  sold: "Sold",
  reserved: "Reserved",
  inactive: "Halted",
  suspended: "Suspended",
  rejected: "Rejected",
  changes_requested: "Changes requested",
  open: "Open",
  closed: "Closed",
  blocked: "Blocked",
  delivered: "Delivered",
  draft: "Draft",
  expired: "Expired",
  full: "Full",
  hold_review_required: "Hold review required",
  missing: "Missing",
  missing_profile: "Missing profile",
  needs_changes: "Needs changes",
  not_required: "Not required",
  not_applicable: "Not applicable",
  paid: "Paid",
  partially_filled: "Partially filled",
  pending_payment: "Pending payment",
  pending_seal: "Pending seal",
  ready_for_pickup: "Ready for pickup",
  sealed: "Sealed",
  waiting_on_platform: "Waiting on platform",
  viewing_scheduled: "Viewing scheduled",
  submitted: "Submitted",
  verified: "Verified",
  no_show: "No show",
  balance_due: "Balance due",
  awaiting_estimate_payment: "Awaiting estimate payment",
  awaiting_weight: "Awaiting weight",
  awaiting_weight_confirmation: "Awaiting weight confirmation",
  awaiting_balance_payment: "Awaiting balance payment",
  balance_payment_pending: "Balance payment pending",
  settlement_processing: "Settlement processing",
  refund_processing: "Refund processing",
  settled: "Settled",
  needs_attention: "Needs attention",
  collected_by_business: "Collected by business",
  refund_pending: "Refund pending",
  refunded: "Refunded",
  air: "Air",
  sea: "Sea",
  confirmed: "Confirmed",
  succeeded: "Succeeded",
  blocked_pending_settlement: "Blocked pending settlement",
  forfeited: "Forfeited",
  queued: "Queued",
  processing: "Processing",
  sent: "Sent",
  failed: "Failed",
  provider_not_configured: "Provider setup",
  no_recipient: "No recipient",
  disabled: "Disabled",
  opted_out: "Opted out",
};

type Toast = {
  type: "success" | "error";
  message: string;
};

type BusyAction = {
  id: number;
  label: string;
};

type SupportDraft = {
  businessId: string;
  priority: string;
  subject: string;
  message: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  relatedCollection: string;
  relatedId: string;
  relatedLabel: string;
};

type FinanceLedgerRow = {
  id: string;
  source: string;
  sourceLabel: string;
  sourceCollection: string;
  sourceId: string;
  title: string;
  businessId: string;
  businessName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  amount: number;
  currency: string;
  status: string;
  occurredAt: unknown;
  occurredAtMs: number;
  relatedLabel: string;
  searchText: string;
  record: FirestoreRow;
};

const supportPriorities = ["normal", "urgent", "blocked"] as const;

function emptySupportDraft(businessId = ""): SupportDraft {
  return {
    businessId,
    priority: "normal",
    subject: "",
    message: "",
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    relatedCollection: "",
    relatedId: "",
    relatedLabel: "",
  };
}

function loadingActionLabel(label: string) {
  const value = label.trim();
  const lower = value.toLowerCase();
  if (lower.includes("destination") && lower.includes("updated"))
    return "Updating destination...";
  if (lower.includes("profile") && lower.includes("updated"))
    return "Saving profile...";
  if (lower.includes("photo") && lower.includes("uploaded"))
    return "Uploading photo...";
  if (lower.includes("phone") && lower.includes("sent"))
    return "Sending phone code...";
  if (lower.includes("phone") && lower.includes("confirmed"))
    return "Confirming phone...";
  if (lower.includes("deleted"))
    return value.replace(/deleted/i, "Deleting...");
  if (lower.includes("created"))
    return value.replace(/created/i, "Creating...");
  if (lower.includes("updated"))
    return value.replace(/updated/i, "Updating...");
  if (lower.includes("saved")) return value.replace(/saved/i, "Saving...");
  if (lower.includes("complete"))
    return value.replace(/complete/i, "Running...");
  return `${value}...`;
}

const previewData = {
  users: [
    {
      id: "admin-preview",
      fullName: "Platform Administrator",
      email: "admin@laawoldigital.com",
      role: "admin",
      adminRole: "superAdmin",
      emailVerified: true,
      hasAuth: true,
      hasProfile: true,
    },
    {
      id: "owner-keren",
      fullName: "Keren Manager",
      email: "owner@kerenautos.com",
      role: "businessOwner",
      businessId: "keren_auto_sales",
      businessName: "Keren Auto Sales",
      emailVerified: true,
      hasAuth: true,
      hasProfile: true,
    },
    {
      id: "staff-yard",
      fullName: "Yard Staff",
      email: "yard@laawoldigital.com",
      role: "staff",
      businessId: "keren_auto_sales",
      businessName: "Keren Auto Sales",
      disabled: true,
      emailVerified: true,
      hasAuth: true,
      hasProfile: true,
    },
    {
      id: "customer-a",
      fullName: "Mamadou Diallo",
      email: "mamadou@example.com",
      phone: "+1 718 555 0199",
      role: "customer",
      emailVerified: false,
      hasAuth: true,
      hasProfile: true,
      activityReferences: [
        {
          id: "VX-BRL-1048",
          label: "VX-BRL-1048",
          service: "Barrel shipping",
          status: "In transit",
        },
      ],
    },
    {
      id: "invitation-preview",
      invitationId: "invitation-preview",
      fullName: "Fatou Barry",
      email: "fatou@example.com",
      role: "invited",
      category: "invitation",
      invitationKind: "business",
      businessId: "atlantic_exports",
      businessName: "Atlantic Exports",
      accountStatus: "pending",
      hasAuth: true,
      hasProfile: false,
    },
    {
      id: "deletion-preview",
      fullName: "Ousmane Ba",
      email: "ousmane@example.com",
      role: "customer",
      accountDeletionStatus: "pending",
      emailVerified: true,
      hasAuth: true,
      hasProfile: true,
    },
    {
      id: "contact-aissatou",
      fullName: "Aissatou Bah",
      email: "aissatou@example.com",
      phone: "+1 718 555 0134",
      role: "missing_profile",
      businessName: "Keren Auto Sales",
      hasProfile: false,
      _inferred: true,
      _sourceCode: "VX-BRL-1048",
    },
  ],
  businesses: [
    {
      id: "keren_auto_sales",
      name: "Keren Auto Sales",
      phone: "+1 718 555 0110",
      email: "ops@kerenautos.com",
      status: "approved",
      enabledServices: [
        "carSales",
        "carParking",
        "carTransport",
        "barrelShipping",
      ],
      serviceNote: "Cars, parking, transport, barrel shipping",
      featureConsent: true,
      marketingBlurb:
        "Cars, parking, transport, and shipping support for customers moving between the U.S. and West Africa.",
      logoUrl: "https://placehold.co/256x256?text=K",
      stripeAccountId: "acct_keren_ready",
      chargesEnabled: true,
      payoutsEnabled: true,
      stripeRequirements: {
        currentlyDue: [],
        pastDue: [],
        pendingVerification: [],
      },
      verificationReview: {
        documents: {
          dealerLicense: {status: "verified"},
          parkingFacilityProof: {status: "verified"},
          transportInsurance: {status: "verified"},
          shippingAuthority: {status: "verified"},
        },
      },
    },
    {
      id: "atlantic_exports",
      name: "Atlantic Exports",
      phone: "+1 646 555 0182",
      email: "hello@atlanticexports.com",
      status: "pending",
      enabledServices: ["barrelShipping", "sharedBarrels", "freight"],
      featureStatus: "requested",
      marketingBlurb:
        "Barrel and shared-load shipping with clear destination pricing.",
      serviceNote: "Pending document review",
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
        },
      },
      verificationReview: {
        documents: {
          shippingAuthority: {
            status: "needs_changes",
            note: "Agreement must show current year.",
          },
        },
        note: "Send Stripe updates through Stripe. Laawol only needs the current warehouse proof before approval.",
      },
    },
  ],
  featuredBusinesses: [
    {
      id: "keren_auto_sales",
      businessId: "keren_auto_sales",
      displayName: "Keren Auto Sales",
      logoUrl: "https://placehold.co/256x256?text=K",
      blurb:
        "Cars, parking, transport, and shipping support for the road home.",
      services: ["carSales", "carParking", "carTransport"],
      order: 1,
      active: true,
    },
  ],
  cars: [
    {
      id: "camry-2021",
      title: "2021 Toyota Camry SE",
      make: "Toyota",
      model: "Camry",
      year: "2021",
      price: 18500,
      status: "active",
      businessName: "Keren Auto Sales",
      locationCity: "Bronx",
      locationState: "NY",
    },
    {
      id: "rav4-2020",
      title: "2020 Toyota RAV4 XLE",
      make: "Toyota",
      model: "RAV4",
      year: "2020",
      price: 22800,
      status: "reserved",
      businessName: "Keren Auto Sales",
      locationCity: "Newark",
      locationState: "NJ",
    },
    {
      id: "accord-2019",
      title: "2019 Honda Accord Sport",
      make: "Honda",
      model: "Accord",
      year: "2019",
      price: 17100,
      isRebuiltTitle: false,
      status: "active",
      businessName: "Keren Auto Sales",
      locationCity: "Queens",
      locationState: "NY",
    },
    {
      id: "escape-2018",
      title: "2018 Ford Escape SEL",
      make: "Ford",
      model: "Escape",
      year: "2018",
      price: 12900,
      isRebuiltTitle: true,
      status: "sold",
      businessName: "Keren Auto Sales",
      locationCity: "Brooklyn",
      locationState: "NY",
    },
    {
      id: "civic-2022",
      title: "2022 Honda Civic EX",
      make: "Honda",
      model: "Civic",
      year: "2022",
      price: 21400,
      status: "inactive",
      businessName: "Atlantic Exports",
      locationCity: "Jersey City",
      locationState: "NJ",
    },
  ],
  barrelShipments: [
    {
      id: "SHIP-1048",
      trackingCode: "VX-BRL-1048",
      receiverName: "Aissatou Bah",
      businessName: "Keren Auto Sales",
      destinationCountryName: "Guinea",
      price: 275,
      status: "pending",
      customerEmail: "aissatou@example.com",
    },
    {
      id: "SHIP-1042",
      trackingCode: "VX-BRL-1042",
      receiverName: "Ibrahima Sow",
      businessName: "Keren Auto Sales",
      destinationCountryName: "Senegal",
      price: 310,
      status: "completed",
      customerEmail: "ibrahima@example.com",
    },
  ],
  freightShipments: [
    {
      id: "FRT-2084",
      trackingCode: "LW-FRT-2084",
      senderName: "Mamadou Diallo",
      receiverName: "Aminata Kamara",
      receiverPhone: "+232 76 123456",
      businessId: "atlantic_exports",
      businessName: "Atlantic Exports",
      destinationCountryName: "Sierra Leone",
      mode: "sea",
      status: "awaiting_balance_payment",
      paymentStatus: "succeeded",
      estimatedWeightKg: 20,
      verifiedWeightKg: 23.5,
      weightVerificationStatus: "confirmed",
      pricePerKg: 8,
      estimatedTotal: 160,
      finalTotal: 188,
      balanceDue: 28,
      refundDue: 0,
      priceSettlementStatus: "balance_due",
      payoutStatus: "blocked_pending_settlement",
      weightConfirmedAt: "2026-07-14T14:30:00.000Z",
      weightConfirmedByUid: "staff-atlantic-1",
      statusUpdatedAt: "2026-07-14T14:31:00.000Z",
      statusUpdatedBy: "staff-atlantic-1",
    },
  ],
  transportRequests: [
    {
      id: "TR-302",
      trackingCode: "VX-TR-302",
      ownerName: "Mamadou Diallo",
      carMake: "Toyota",
      carModel: "Camry",
      carYear: "2021",
      status: "scheduled",
      price: 450,
      businessName: "Keren Auto Sales",
    },
  ],
  parkedCars: [
    {
      id: "PK-88",
      trackingCode: "VX-PK-88",
      ownerName: "Fatou Camara",
      carMake: "Honda",
      carModel: "CR-V",
      carYear: "2018",
      status: "active",
      totalCost: 140,
      businessName: "Keren Auto Sales",
    },
  ],
  purchases: [
    {
      id: "PUR-77",
      carTitle: "2020 Toyota RAV4 XLE",
      buyerName: "Mamadou Diallo",
      buyerEmail: "mamadou@example.com",
      depositAmount: 500,
      depositCurrency: "USD",
      paymentStatus: "paid",
      purchaseStatus: "pending",
      businessName: "Keren Auto Sales",
    },
  ],
  supportRequests: [
    {
      id: "SR-1",
      businessId: "keren_auto_sales",
      businessName: "Keren Auto Sales",
      subject: "Confirm card return for RF-17",
      priority: "urgent",
      status: "open",
      customerEmail: "aissatou@example.com",
      relatedLabel: "Refund RF-17",
      createdAt: "2026-06-20",
    },
  ],
  pricing: [
    {
      id: "guinea",
      destinationCountryName: "Guinea",
      businessName: "Keren Auto Sales",
      price: 275,
      status: "active",
    },
    {
      id: "senegal",
      destinationCountryName: "Senegal",
      businessName: "Keren Auto Sales",
      price: 310,
      status: "active",
    },
  ],
  destinations: [
    {
      id: "guinea",
      businessId: "keren_auto_sales",
      name: "Guinea",
      code: "GN",
      businessName: "Keren Auto Sales",
      barrelShippingPrice: 275,
      barrelShippingDeliveryEstimateMinDays: 21,
      barrelShippingDeliveryEstimateMaxDays: 28,
      destinationNote:
        "Conakry warehouse receives cleared barrels Monday through Friday.",
      isActive: true,
    },
    {
      id: "senegal",
      businessId: "keren_auto_sales",
      name: "Senegal",
      code: "SN",
      businessName: "Keren Auto Sales",
      barrelShippingPrice: 310,
      barrelShippingDeliveryEstimateMinDays: 24,
      barrelShippingDeliveryEstimateMaxDays: 31,
      destinationNote: "Dakar pickup requires receiver ID and tracking code.",
      isActive: true,
    },
    {
      id: "gambia",
      businessId: "keren_auto_sales",
      name: "Gambia",
      code: "GM",
      businessName: "Keren Auto Sales",
      barrelShippingPrice: 295,
      barrelShippingDeliveryEstimateMinDays: 24,
      barrelShippingDeliveryEstimateMaxDays: 31,
      destinationNote:
        "Banjul route runs through the Senegal dispatch partner.",
      isActive: true,
    },
  ],
  applications: [
    {
      id: "APP-9",
      businessName: "Atlantic Exports",
      applicantEmail: "owner@atlanticexports.com",
      status: "pending",
      type: "business_application",
    },
  ],
  notifications: [
    {
      id: "NOTE-4",
      businessName: "Atlantic Exports",
      message: "Business application waiting for review",
      status: "pending",
      type: "business_application",
    },
  ],
  notificationDeliveries: [
    {
      id: "delivery-email-1",
      channel: "email",
      provider: "firebaseTriggerEmail",
      status: "sent",
      to: "owner@atlanticexports.com",
      title: "Business review update",
      body: "Your business is approved.",
      preferenceKey: "businessActivity",
      createdAt: "2026-07-08",
      providerStatus: "SUCCESS",
      providerMessageId: "smtp-preview-1",
    },
    {
      id: "delivery-email-2",
      channel: "email",
      provider: "firebaseTriggerEmail",
      status: "failed",
      to: "support@example.com",
      title: "Support case update",
      body: "A support case needs attention.",
      preferenceKey: "supportActivity",
      createdAt: "2026-07-08",
      providerStatus: "ERROR",
      lastError: "SMTP authentication failed",
    },
    {
      id: "delivery-sms-1",
      channel: "sms",
      provider: "none",
      status: "provider_not_configured",
      to: "+17185550199",
      title: "Shipment update",
      body: "Your barrel shipment changed status.",
      preferenceKey: "shipmentActivity",
      createdAt: "2026-07-08",
      lastError: "SMS sender provider is not connected.",
    },
  ],
} satisfies Record<string, FirestoreRow[]>;

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function rowStatus(row: FirestoreRow, field = "status") {
  return text(row[field], "pending").toLowerCase();
}

function countWhere(
  rows: FirestoreRow[],
  predicate: (row: FirestoreRow) => boolean,
) {
  return rows.reduce((total, row) => total + (predicate(row) ? 1 : 0), 0);
}

function countBy(rows: FirestoreRow[], field: string) {
  return rows.reduce<Record<string, number>>((counts, row) => {
    const value = rowStatus(row, field);
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

function statusLabel(value: unknown) {
  const key = text(value, "pending").toLowerCase() as keyof typeof statusLabels;
  return statusLabels[key] ?? text(value, "Pending");
}

const deliveryStatusFilters = [
  { id: "action_needed", label: "Action needed" },
  { id: "all", label: "All statuses" },
  { id: "queued", label: "Queued" },
  { id: "processing", label: "Processing" },
  { id: "sent", label: "Sent" },
  { id: "failed", label: "Failed" },
  { id: "provider_not_configured", label: "Provider setup" },
  { id: "no_recipient", label: "No recipient" },
] as const;

function deliveryNeedsAttention(row: FirestoreRow) {
  return [
    "failed",
    "provider_not_configured",
    "no_recipient",
    "queued",
  ].includes(rowStatus(row));
}

function deliveryCanRetry(row: FirestoreRow) {
  return (
    ["failed", "provider_not_configured", "queued"].includes(rowStatus(row)) &&
    ["email", "sms"].includes(text(row.channel, "").toLowerCase())
  );
}

function deliverySearchText(row: FirestoreRow) {
  return [
    row.id,
    row.channel,
    row.provider,
    row.status,
    row.to,
    row.title,
    row.body,
    row.preferenceKey,
    row.recipientUid,
    row.lastError,
    row.providerStatus,
  ]
    .map((value) => text(value, ""))
    .join(" ")
    .toLowerCase();
}

function deliveryStatusClass(status: string) {
  return [
    "failed",
    "provider_not_configured",
    "no_recipient",
    "queued",
  ].includes(status)
    ? "warning"
    : "";
}

async function commitStatusChange({
  collectionName,
  targetId,
  nextStatus,
}: {
  collectionName: string;
  targetId: string;
  nextStatus: string;
}) {
  await httpsCallable(
    functions,
    "updateAdminRecordStatus",
  )({
    collectionName,
    recordId: targetId,
    status: nextStatus,
  });
}

async function deleteAdminRecord(collectionName: string, recordId: string) {
  await httpsCallable(
    functions,
    "deleteAdminRecord",
  )({
    collectionName,
    recordId,
  });
}

async function sendBusinessSupportRequest(draft: SupportDraft) {
  await httpsCallable(
    functions,
    "sendBusinessSupportRequest",
  )({
    businessId: draft.businessId.trim(),
    priority: draft.priority,
    subject: draft.subject.trim(),
    message: draft.message.trim(),
    customerName: draft.customerName.trim(),
    customerEmail: draft.customerEmail.trim(),
    customerPhone: draft.customerPhone.trim(),
    relatedCollection: draft.relatedCollection.trim(),
    relatedId: draft.relatedId.trim(),
    relatedLabel: draft.relatedLabel.trim(),
  });
}

function optionalDate(value: unknown) {
  const formatted = formatDate(value);
  return formatted === "Not set" ? "" : formatted;
}

function optionalMoney(value: unknown, currency = "USD") {
  if (value === undefined || value === null || value === "") return "";
  return formatMoney(value, currency);
}

function optionalWeightKg(value: unknown) {
  if (value === undefined || value === null || value === "") return "";
  const weight = Number(value);
  return Number.isFinite(weight) ? `${weight.toLocaleString()} kg` : "";
}

function countryFlag(code: unknown) {
  const value = text(code, "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(value)) return "🏳";
  return String.fromCodePoint(
    ...[...value].map((char) => char.charCodeAt(0) - 65 + 0x1f1e6),
  );
}

function detailRows(rows: Array<[string, unknown]>) {
  return rows
    .map(([label, value]) => [label, text(value, "")] as [string, string])
    .filter(([, value]) => value.length > 0);
}

function urgencyRank(item: { kind: string; status: string }) {
  if (item.kind === "business") return 1;
  if (item.kind === "purchase") return 2;
  if (item.kind === "shipment") return 3;
  if (item.status === "pending") return 4;
  return 5;
}

function isBusinessMember(user: FirestoreRow) {
  const role = text(user.role, "");
  return (
    (role === "businessOwner" || role === "staff") && user._inferred !== true
  );
}

function isPlatformAdmin(user: FirestoreRow) {
  return text(user.role, "") === "admin" && user._inferred !== true;
}

function isCustomerAccount(user: FirestoreRow) {
  // A real customer is anyone with a saved profile and the customer role.
  // Auth-listing status must not gate this — a profile doc is a real account.
  return (
    text(user.role, "customer") === "customer" &&
    user._inferred !== true &&
    user.hasProfile !== false
  );
}

function isContactReference(user: FirestoreRow) {
  return user._inferred === true || user.hasProfile === false;
}

function businessRecordKey(row: FirestoreRow) {
  return {
    id: text(row.businessId, "").trim().toLowerCase(),
    name: text(row.businessName, "").trim().toLowerCase(),
  };
}

function belongsToBusiness(row: FirestoreRow, business: FirestoreRow) {
  const record = businessRecordKey(row);
  const businessId = text(business.id, "").trim().toLowerCase();
  const businessName = text(business.name, "").trim().toLowerCase();
  return Boolean(
    (record.id && record.id === businessId) ||
    (record.name && record.name === businessName),
  );
}

function userDisplayName(user: FirestoreRow) {
  // An account made from a shipment has a name and a phone, and no email.
  return personDisplayName(user);
}

function userMeta(user: FirestoreRow) {
  return [
    user.email,
    user.phone,
    user.role === "admin" ? user.adminRole : null,
    user.businessName,
    user.hasAuth === false ? "Profile only" : null,
    user.disabled ? "Disabled" : "",
    user.emailVerified === false ? "Email not verified" : "",
    user._inferred ? `Seen in ${text(user._sourceCode, "records")}` : "",
  ]
    .filter(Boolean)
    .join(" • ");
}

type PeoplePersonKind =
  | "admin"
  | "business"
  | "customer"
  | "invitation"
  | "contact";
type PeoplePersonStatus =
  | "active"
  | "unverified"
  | "suspended"
  | "invited"
  | "pendingDeletion"
  | "reference";

async function setMarketplacePersonStatus(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "setMarketplaceUserStatus")(payload);
}

async function revokeMarketplacePersonSessions(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "revokeUserSessions")(payload);
}

async function sendMarketplaceRecoveryEmail(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "sendUserRecoveryEmail")(payload);
}

async function inviteMarketplaceAdmin(payload: Record<string, unknown>) {
  return httpsCallable(functions, "invitePlatformAdmin")(payload);
}

async function inviteMarketplaceBusinessMember(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "inviteBusinessMember")(payload);
}

async function resendMarketplaceInvitation(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "resendAccessInvitation")(payload);
}

async function cancelMarketplaceInvitation(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "cancelAccessInvitation")(payload);
}

function currentInterfaceLocale() {
  if (typeof document === "undefined") return "en";
  return document.documentElement.lang.toLowerCase().startsWith("fr")
    ? "fr"
    : "en";
}

async function updateMarketplaceMembership(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "updateBusinessMembership")(payload);
}

async function transferMarketplaceOwnership(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "transferBusinessOwnership")(payload);
}

async function reviewMarketplaceDeletion(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "reviewAccountDeletion")(payload);
}

async function finalizeMarketplaceDeletion(
  payload: Record<string, unknown>,
) {
  return httpsCallable(functions, "finalizeAccountDeletion")(payload);
}

function peoplePersonId(user: Record<string, unknown>) {
  return text(
    user.id ?? user.uid ?? user.invitationId ?? user.email ?? user.phone,
    "",
  );
}

function peoplePersonStatus(user: FirestoreRow): PeoplePersonStatus {
  if (text(user.category, "") === "invitation") return "invited";
  if (isContactReference(user)) return "reference";
  const deletion = text(
    user.accountDeletionStatus ?? user.deletionStatus,
    "",
  ).toLowerCase();
  if (
    deletion === "pending" ||
    deletion === "requested" ||
    user.deletionRequested === true
  ) {
    return "pendingDeletion";
  }
  const invitation = text(
    user.invitationStatus ?? user.inviteStatus,
    "",
  ).toLowerCase();
  if (
    invitation === "pending" ||
    invitation === "sent" ||
    invitation === "invited" ||
    user.invited === true
  ) {
    return "invited";
  }
  const accountStatus = text(user.accountStatus ?? user.status, "").toLowerCase();
  if (
    user.disabled === true ||
    accountStatus === "disabled" ||
    accountStatus === "suspended"
  ) {
    return "suspended";
  }
  // Only an email can be unverified: a phone account has none to verify.
  if (user.hasAuth !== false && user.emailVerified === false && personHasEmail(user)) {
    return "unverified";
  }
  return "active";
}

function peoplePersonKind(user: FirestoreRow): PeoplePersonKind {
  const category = text(user.category, "");
  if (category === "invitation") return "invitation";
  if (category === "platform") return "admin";
  if (category === "business") return "business";
  if (category === "missing_profile") return "contact";
  if (peoplePersonStatus(user) === "invited") return "invitation";
  if (isPlatformAdmin(user)) return "admin";
  if (isBusinessMember(user)) return "business";
  if (isContactReference(user)) return "contact";
  return "customer";
}

function peoplePersonKindLabel(user: FirestoreRow) {
  const labels: Record<PeoplePersonKind, string> = {
    admin: "Platform admin",
    business: "Business person",
    customer: "Customer",
    invitation: "Invitation",
    contact: "Contact reference",
  };
  return labels[peoplePersonKind(user)];
}

function peoplePersonStatusLabel(user: FirestoreRow) {
  const labels: Record<PeoplePersonStatus, string> = {
    active: "Active",
    unverified: "Unverified",
    suspended: "Suspended",
    invited: "Invited",
    pendingDeletion: "Pending deletion",
    reference: "Reference only",
  };
  return labels[peoplePersonStatus(user)];
}

function peopleInitials(value: string) {
  const parts = value
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "—";
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
}

type PeopleMembership = {
  businessId: string;
  businessName: string;
  role: string;
};

function peopleMemberships(user: FirestoreRow): PeopleMembership[] {
  const memberships = Array.isArray(user.businessMemberships)
    ? user.businessMemberships
    : [];
  const normalized = memberships.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const membership = value as Record<string, unknown>;
    const businessId = text(membership.businessId ?? membership.id, "");
    const businessName = text(
      membership.businessName ?? membership.name,
      businessId,
    );
    if (!businessId && !businessName) return [];
    return [
      {
        businessId,
        businessName,
        role: text(membership.role, "staff"),
      },
    ];
  });
  if (normalized.length > 0) return normalized;
  if (!isBusinessMember(user)) return [];
  return [
    {
      businessId: text(user.businessId, ""),
      businessName: text(
        user.businessName,
        text(user.businessId, "Business"),
      ),
      role: text(user.role, "staff"),
    },
  ];
}

type PeopleActivityReference = {
  id: string;
  label: string;
  meta: string;
};

function peopleActivityReferences(user: FirestoreRow) {
  const values = Array.isArray(user.activityReferences)
    ? user.activityReferences
    : Array.isArray(user.marketplaceActivity)
      ? user.marketplaceActivity
      : [];
  const references: PeopleActivityReference[] = values.flatMap(
    (value, index) => {
      if (typeof value === "string") {
        return [{id: `${index}-${value}`, label: value, meta: "Marketplace record"}];
      }
      if (!value || typeof value !== "object") return [];
      const reference = value as Record<string, unknown>;
      const id = text(reference.id ?? reference.code, String(index));
      return [
        {
          id,
          label: text(
            reference.label ??
              reference.title ??
              reference.trackingCode ??
              reference.purchaseCode ??
              reference.code,
            "Marketplace record",
          ),
          meta: [
            reference.service ?? reference.type ?? reference.collection,
            reference.status,
          ]
            .filter(Boolean)
            .map((item) => text(item, ""))
            .join(" • "),
        },
      ];
    },
  );
  if (user._inferred === true) {
    references.unshift({
      id: text(user._sourceId, peoplePersonId(user)),
      label: text(user._sourceCode, "Service record"),
      meta: "Contact reference",
    });
  }
  return references;
}

/** Order by document id: every document has one, so none is left out. */
const DOCUMENT_ID = "__name__";

type AdminCollectionOptions = {
  /** Rows per page, or null for every document (only for collections
   * bounded by nature). */
  pageSize: number | null;
  /** The field the pages walk, newest first unless `direction` says
   * otherwise. A document without this field is not returned by an ordered
   * query, so it must be one every writer stamps. Default "createdAt". */
  orderBy?: string;
  direction?: "asc" | "desc";
  /** Narrow in the query, not after it. */
  where?: readonly QueryFilterSpec[];
};

/**
 * A platform-wide collection, live. A capped read is always ordered (newest
 * first) and walked with "Load more": the old `limit(N)` with no order was
 * answered with the first N documents by id - a random subset - so past N,
 * new records went missing and every figure counted from them was wrong.
 */
function useAdminCollection(
  name: string,
  enabled: boolean,
  options: AdminCollectionOptions,
): PagedRows {
  const { pageSize, where: filters } = options;
  const order =
    pageSize != null || options.orderBy
      ? {
          field: options.orderBy ?? "createdAt",
          direction: options.direction ?? "desc",
        }
      : null;
  return usePagedQuery({
    source: { path: [name] },
    filters,
    orderBy: order,
    pageSize,
    enabled,
  });
}

/** Stamps a collection-group row with the document that holds it. */
function parentRowExtra(snapshot: QueryDocumentSnapshot<DocumentData>) {
  return {
    _parentId: snapshot.ref.parent.parent?.id ?? "",
    _parentPath: snapshot.ref.parent.parent?.path ?? "",
  };
}

const FLAGGED_REVIEW_FILTERS: readonly QueryFilterSpec[] = [
  ["moderationStatus", "==", "flagged"],
];

// A plain collectionGroup("reviews") listen is denied by firestore.rules: the
// {path=**}/reviews rule that authorizes this collection-group query is only
// provable when the query itself filters to moderationStatus == "flagged", so
// that filter has to be baked into the query here rather than left to a
// generic caller. Newest flags first, a page at a time.
function useFlaggedReviews(enabled: boolean, pageSize = 50): PagedRows {
  return usePagedQuery({
    source: { group: "reviews" },
    filters: FLAGGED_REVIEW_FILTERS,
    orderBy: { field: "createdAt", direction: "desc" },
    pageSize,
    enabled,
    rowExtra: parentRowExtra,
  });
}

/** One call of listMarketplacePeople, as a PeoplePage. */
async function fetchPeoplePage(data: Record<string, unknown>): Promise<PeoplePage> {
  const result = await httpsCallable(functions, "listMarketplacePeople")(data);
  const answer = result.data as {
    people?: FirestoreRow[];
    users?: FirestoreRow[];
    nextPageToken?: string;
    pageToken?: string;
  };
  return {
    rows: answer.people ?? answer.users ?? [],
    nextPageToken: answer.nextPageToken ?? answer.pageToken ?? "",
  };
}

/**
 * The People directory's pages of listMarketplacePeople. `signInState`
 * keeps accounts a shipment made and nobody signed in to yet out of the
 * main list by default (docs/PHONE_ACCOUNTS.md §9); changing it, or who
 * added the person (`addedBy`), reloads.
 */
function useAdminAuthUsers(
  enabled: boolean,
  signInState: PeopleSignInState = "signed_in",
  addedBy: PeopleAddedBy = "all",
) {
  const [rows, setRows] = useState<FirestoreRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [pageToken, setPageToken] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setRows([]);
      setLoading(false);
      setLoadingMore(false);
      setError("");
      setPageToken("");
      return;
    }

    let active = true;
    setLoading(true);
    setError("");
    const safetyTimeout = window.setTimeout(() => {
      if (!active) return;
      active = false;
      setLoading(false);
      setError(
        "People are taking too long to load. Refresh and try again.",
      );
    }, 12000);
    collectPeoplePages(
      (token) => fetchPeoplePage({
        pageSize: 100,
        pageToken: token,
        signInState,
        addedBy,
        ...(token ? {includeInvitations: false} : {}),
      }),
      "",
    )
      .then((page) => {
        if (!active) return;
        setRows(page.rows);
        setPageToken(page.nextPageToken);
      })
        .catch((listError) => {
          if (!active) return;
          setRows([]);
        setError(
          "Firebase Auth user listing is unavailable. Showing profile and activity records.",
        );
        })
        .finally(() => {
          window.clearTimeout(safetyTimeout);
          if (active) setLoading(false);
        });

    return () => {
      active = false;
      window.clearTimeout(safetyTimeout);
    };
  }, [addedBy, enabled, refreshToken, signInState]);

  const refresh = useCallback(() => {
    setRefreshToken((value) => value + 1);
  }, []);

  const loadMore = useCallback(async () => {
    if (!enabled || !pageToken || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await collectPeoplePages(
        (token) => fetchPeoplePage({
          pageSize: 100,
          pageToken: token,
          includeInvitations: false,
          signInState,
          addedBy,
        }),
        pageToken,
      );
      const nextRows = page.rows;
      setRows((current) => {
        const seen = new Set(current.map((row) => peoplePersonId(row)));
        return [
          ...current,
          ...nextRows.filter((row) => !seen.has(peoplePersonId(row))),
        ];
      });
      setPageToken(page.nextPageToken);
    } catch {
      setError("More people could not be loaded. Try again.");
    } finally {
      setLoadingMore(false);
    }
  }, [addedBy, enabled, loadingMore, pageToken, signInState]);

  const searchAll = useCallback(
    async (search: string) => {
      const value = search.trim();
      if (!enabled || !value) return;
      setLoading(true);
      setError("");
      try {
        const result = await httpsCallable(
          functions,
          "listMarketplacePeople",
        )({search: value});
        const data = result.data as {
          people?: FirestoreRow[];
          users?: FirestoreRow[];
        };
        const matches = data.people ?? data.users ?? [];
        setRows((current) => {
          const matchIds = new Set(
            matches.map((row) => peoplePersonId(row)),
          );
          return [
            ...matches,
            ...current.filter(
              (row) => !matchIds.has(peoplePersonId(row)),
            ),
          ];
        });
      } catch {
        setError("Marketplace-wide people search could not be completed.");
      } finally {
        setLoading(false);
      }
    },
    [enabled],
  );

  return {
    rows,
    loading,
    loadingMore,
    error,
    hasMore: pageToken.length > 0,
    loadMore,
    searchAll,
    refresh,
  };
}

function destinationRowExtra(snapshot: QueryDocumentSnapshot<DocumentData>) {
  return { businessId: snapshot.ref.parent.parent?.id ?? "" };
}

function compareDestinationRows(a: FirestoreRow, b: FirestoreRow) {
  const businessCompare = text(a.businessName, "").localeCompare(
    text(b.businessName, ""),
  );
  if (businessCompare !== 0) return businessCompare;
  return text(a.name, a.id).localeCompare(text(b.name, b.id));
}

// Every business's destination countries, complete: at most one document per
// business per country, and coverage is judged across all of them, so a
// capped page would silently drop whole businesses from the coverage view.
function useAdminDestinationCoverage(enabled: boolean) {
  const coverage = usePagedQuery({
    source: { group: "destinationCountries" },
    pageSize: null,
    enabled,
    rowExtra: destinationRowExtra,
  });
  const rows = useMemo(
    () => [...coverage.rows].sort(compareDestinationRows),
    [coverage.rows],
  );
  return {
    rows,
    loading: coverage.loading,
    error: coverage.error,
    refresh: coverage.refresh,
  };
}

function inviteErrorMessage(error: unknown) {
  const reason =
    error && typeof error === "object" && "details" in error
      ? text(
          (error as {details?: {reason?: unknown}}).details?.reason,
          "",
        )
      : "";
  // The same refusal copy as the business People panel
  // (docs/STAFF_PHONE_INVITES.md §4), phone and email alike.
  const shared = STAFF_INVITE_REFUSAL_COPY[reason];
  if (shared) return shared;
  return error instanceof Error && error.message ?
    error.message :
    STAFF_INVITE_FALLBACK;
}

function adminVerificationErrorMessage(error: unknown) {
  const code =
    error && typeof error === "object" && "code" in error
      ? text((error as {code?: unknown}).code, "")
      : "";
  if (code === "auth/too-many-requests") {
    return "Too many verification requests were sent. Wait a few minutes, then try again.";
  }
  if (code === "auth/network-request-failed") {
    return "The verification request could not reach Firebase. Check your connection and try again.";
  }
  return "Email verification could not be completed right now. Try again.";
}

async function withAdminVerificationTimeout<T>(task: Promise<T>) {
  let timeoutId: number | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => {
        timeoutId = window.setTimeout(
          () => reject(new Error("admin-email-verification-timeout")),
          12000,
        );
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
  }
}

export function AdminConsole() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminEmailVerified, setAdminEmailVerified] = useState(false);
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("today");
  const [notificationCaseId, setNotificationCaseId] = useState("");
  // Bell -> Support: a WhatsApp message opens the WhatsApp view.
  const [notificationSupportView, setNotificationSupportView] = useState<"cases" | "whatsapp">("cases");
  // Bell -> Businesses: the business a platform activity alert names.
  const [notificationBusinessId, setNotificationBusinessId] = useState("");
  // Bell -> "Laawol handles it": the ask it names. Calls -> Requests: the code to find.
  const [notificationAskId, setNotificationAskId] = useState("");
  const [requestSearch, setRequestSearch] = useState("");
  // Same bundle serves every subdomain, so the tab title has to be set here
  // rather than in layout metadata - otherwise all three consoles read alike.
  useConsoleDocumentTitle("admin", tabLabel(activeTab));
  const [toast, setToast] = useState<Toast | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null);
  const actionSequence = useRef(0);
  const [previewMode, setPreviewMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const isAdmin = profile?.role === "admin";
  const enabled = Boolean(firebaseUser && isAdmin && !previewMode);
  const rolePermsConfig = useRolePermissionsConfig(enabled);
  const perms = useMemo(
    () => resolvePerms(profile, previewMode, rolePermsConfig),
    [profile, previewMode, rolePermsConfig],
  );

  // Keep the active tab within the admin's allowed sections.
  useEffect(() => {
    if (!perms.tabs.includes(activeTab)) {
      setActiveTab(perms.tabs[0] ?? "today");
    }
  }, [perms, activeTab]);

  // WhatsApp customers waiting for Laawol's own reply (docs/WHATSAPP_WAITING.md):
  // the server's counter, live; only for admins with the support capability.
  const laawolWaiting = useLaawolWaiting(enabled && perms.can("support"));

  const tabNeeds = (...required: Tab[]) =>
    enabled && required.includes(activeTab);
  // Today's figures are counted by the server over every record; the tab
  // reads no collection to count. Its queue is the newest few open records
  // per kind, read only while Today is open.
  const onToday = enabled && activeTab === "today";
  const overview = useServerTotals<AdminOverviewResponse>(
    "getAdminOverview",
    onToday ? {} : null,
  );
  // Requests waiting for a business's price, for "Waiting too long"
  // (docs/WAITING_REQUESTS.md). Oldest first: the late ones come first.
  const waitingRequests = useAdminCollection("packageRequests", onToday, {
    pageSize: 100,
    orderBy: "createdAt",
    direction: "asc",
    where: [["status", "==", "new"]],
  });
  const recentPending = (
    field = "status",
    orderBy = "createdAt",
  ): AdminCollectionOptions => ({
    pageSize: TODAY_RECENT_LIMIT,
    orderBy,
    where: [[field, "==", "pending"]],
  });
  const recentBusinesses = useAdminCollection(
    "businesses",
    onToday,
    recentPending(),
  );
  // Applications carry submittedAt, never createdAt.
  const recentApplications = useAdminCollection(
    "businessApplications",
    onToday,
    recentPending("status", "submittedAt"),
  );
  const recentPurchases = useAdminCollection(
    "carPurchases",
    onToday,
    recentPending("purchaseStatus"),
  );
  const recentShipments = useAdminCollection(
    "barrelShipments",
    onToday,
    recentPending(),
  );
  const recentFreight = useAdminCollection(
    "freightShipments",
    onToday,
    recentPending(),
  );

  // Each list below is a page of its collection, live, with "Load more"
  // for the rest (see olderRecordLists). Newest first by createdAt where
  // every writer stamps it. Where some writers do not, the list walks the
  // document id instead: an ordered query leaves out every document missing
  // its order field, and a missing record is worse than an unsorted one.
  // users: guest profiles and some admin/staff creates have no createdAt.
  const userProfiles = useAdminCollection(
    "users",
    tabNeeds("businesses"),
    { pageSize: 1000, orderBy: DOCUMENT_ID, direction: "asc" },
  );
  const businesses = useAdminCollection(
    "businesses",
    tabNeeds(
      "businesses",
      "marketplace",
      "operations",
      "finance",
      "website",
      "settings",
      "volume",
    ) ||
      (enabled && activeTab === "people" && adminEmailVerified),
    { pageSize: 500 },
  );
  const cars = useAdminCollection(
    "cars",
    tabNeeds("businesses", "marketplace", "operations"),
    { pageSize: 1000 },
  );
  const barrelShipments = useAdminCollection(
    "barrelShipments",
    tabNeeds("businesses", "operations", "finance"),
    { pageSize: 1000 },
  );
  const freightShipments = useAdminCollection(
    "freightShipments",
    tabNeeds("businesses", "operations"),
    { pageSize: 1000 },
  );
  const transportRequests = useAdminCollection(
    "transportRequests",
    tabNeeds("businesses", "operations"),
    { pageSize: 1000 },
  );
  // parkedCars: the app's "print receipt only" entry stamps no createdAt.
  const parkedCars = useAdminCollection(
    "parkedCars",
    tabNeeds("businesses", "operations"),
    { pageSize: 1000, orderBy: DOCUMENT_ID, direction: "asc" },
  );
  const purchases = useAdminCollection(
    "carPurchases",
    tabNeeds("businesses", "operations", "finance"),
    { pageSize: 1000 },
  );
  const barrelPoolBalances = useAdminCollection(
    "barrelPoolBalanceRequests",
    tabNeeds("finance"),
    { pageSize: 500 },
  );
  // Two fixed documents (barrelPickup, serviceFees): read complete.
  const pricing = useAdminCollection(
    "shipmentPricing",
    tabNeeds("marketplace", "settings"),
    { pageSize: null },
  );
  const destinations = useAdminDestinationCoverage(
    enabled && (activeTab === "businesses" || activeTab === "marketplace"),
  );
  const flaggedReviews = useFlaggedReviews(tabNeeds("marketplace"));
  const applications = useAdminCollection(
    "businessApplications",
    tabNeeds("businesses"),
    { pageSize: 150, orderBy: "submittedAt" },
  );
  const notifications = useAdminCollection(
    "platformNotifications",
    tabNeeds("businesses", "website"),
    { pageSize: 150 },
  );
  // Deliveries synced back from the mail/SMS provider carry only
  // updatedAt, which every delivery has; newest activity first.
  const notificationDeliveries = useAdminCollection(
    "notificationDeliveries",
    enabled && perms.tabs.includes("settings"),
    { pageSize: 250, orderBy: "updatedAt" },
  );
  const supportRequests = useAdminCollection(
    "businessSupportRequests",
    tabNeeds("businesses"),
    { pageSize: 500 },
  );
  // At most one per business, removed on unpublish: read complete.
  const featuredBusinesses = useAdminCollection(
    "featuredBusinesses",
    enabled && perms.tabs.includes("website"),
    { pageSize: null },
  );
  // Lists with records not loaded yet. One "Load more" under the tab asks
  // each of them for its next page.
  // (Deliveries load on every tab for an admin who can open Settings, so
  // they only offer more on Settings itself.)
  const olderRecordLists = [
    userProfiles,
    businesses,
    cars,
    barrelShipments,
    freightShipments,
    transportRequests,
    parkedCars,
    purchases,
    barrelPoolBalances,
    applications,
    notifications,
    supportRequests,
    ...(activeTab === "settings" ? [notificationDeliveries] : []),
  ].filter((list) => list.hasMore || list.loadingMore);
  const loadingOlderRecords = olderRecordLists.some(
    (list) => list.loadingMore,
  );
  const loadOlderRecords = () =>
    olderRecordLists.forEach((list) => {
      if (list.hasMore) list.loadMore();
    });
  // Accounts a shipment made, not signed in to yet, stay out of the main
  // list unless asked for.
  const [peopleSignInState, setPeopleSignInState] =
    useState<PeopleSignInState>("signed_in");
  const [peopleAddedBy, setPeopleAddedBy] = useState<PeopleAddedBy>("all");
  const authUsers = useAdminAuthUsers(
    tabNeeds("people") && adminEmailVerified,
    peopleSignInState,
    peopleAddedBy,
  );
  const carRows = previewMode ? previewData.cars : cars.rows;
  const shipmentRows = previewMode
    ? previewData.barrelShipments
    : barrelShipments.rows;
  const freightRows = previewMode
    ? previewData.freightShipments
    : freightShipments.rows;
  const transportRows = previewMode
    ? previewData.transportRequests
    : transportRequests.rows;
  // A voided parked car is history: out of every platform count and list.
  // Memoized: a fresh array every render would re-run every memo below.
  const liveParkedRows = useMemo(
    () => parkedCars.rows.filter((row) => row.voided !== true),
    [parkedCars.rows],
  );
  const parkedRows = previewMode ? previewData.parkedCars : liveParkedRows;
  const purchaseRows = previewMode ? previewData.purchases : purchases.rows;
  const barrelPoolBalanceRows = previewMode ? [] : barrelPoolBalances.rows;
  const flaggedReviewRows = previewMode ? [] : flaggedReviews.rows;
  const pricingRows = previewMode ? previewData.pricing : pricing.rows;
  const destinationRows = previewMode
    ? previewData.destinations
    : destinations.rows;
  const applicationRows = previewMode
    ? previewData.applications
    : applications.rows;
  const notificationRows = previewMode
    ? previewData.notifications
    : notifications.rows;
  const notificationDeliveryRows = previewMode
    ? previewData.notificationDeliveries
    : notificationDeliveries.rows;
  const previewBusinesses = useMemo(() => {
    if (!previewMode) return previewData.businesses;
    const previewStripeReady =
      typeof window !== "undefined" &&
      new URL(window.location.href).searchParams.get("stripe") === "ready";
    if (!previewStripeReady) return previewData.businesses;
    return previewData.businesses.map((business) =>
      business.id === "atlantic_exports"
        ? {
            ...business,
            stripeAccountId: "acct_atlantic_ready",
            chargesEnabled: true,
            payoutsEnabled: true,
            stripeRequirements: {
              currentlyDue: [],
              pastDue: [],
              pendingVerification: [],
              disabledReason: "",
            },
          }
        : business,
    );
  }, [previewMode]);
  const supportRequestRows = previewMode
    ? previewData.supportRequests
    : supportRequests.rows;
  const todayMetrics = useMemo(
    () =>
      adminTodayMetrics(
        previewMode
          ? adminOverviewFromRows({
              users: previewData.users,
              businesses: previewBusinesses,
              cars: previewData.cars,
              barrelShipments: previewData.barrelShipments,
              freightShipments: previewData.freightShipments,
              purchases: previewData.purchases,
              applications: previewData.applications,
            })
          : overview.data,
      ),
    [previewMode, previewBusinesses, overview.data],
  );
  const featuredBusinessRows = previewMode
    ? previewData.featuredBusinesses
    : featuredBusinesses.rows;
  const profileRows = useMemo(() => {
    const rows = userProfiles.rows.map((row) => ({
      ...row,
      uid: row.uid ?? row.id,
      hasProfile: true,
      _inferred: false,
    }));
    if (!profile) return rows;
    const currentUserId = profile.id;
    const includesCurrentUser = rows.some((row) => {
      return text(row.uid ?? row.id, "") === currentUserId;
    });
    if (includesCurrentUser) return rows;
    return [
      ...rows,
      {...profile, uid: profile.id, hasProfile: true, _inferred: false},
    ];
  }, [profile, userProfiles.rows]);
  // Both directories walk every operational collection, so they are rebuilt
  // only when one of those collections changes - not on every keystroke.
  const authUserRows = authUsers.rows;
  const userRows = useMemo(
    () =>
      previewMode
        ? previewData.users
        : buildUserDirectory(profileRows, authUserRows, [
            shipmentRows,
            transportRows,
            parkedRows,
            purchaseRows,
            supportRequestRows,
          ]),
    [
      previewMode,
      profileRows,
      authUserRows,
      shipmentRows,
      transportRows,
      parkedRows,
      purchaseRows,
      supportRequestRows,
    ],
  );
  const businessSourceRows = businesses.rows;
  const businessRows = useMemo(
    () =>
      previewMode
        ? previewBusinesses
        : buildBusinessDirectory(businessSourceRows, [
            carRows,
            shipmentRows,
            transportRows,
            parkedRows,
            purchaseRows,
            pricingRows,
            destinationRows,
            applicationRows,
            notificationRows,
            supportRequestRows,
          ]),
    [
      previewMode,
      previewBusinesses,
      businessSourceRows,
      carRows,
      shipmentRows,
      transportRows,
      parkedRows,
      purchaseRows,
      pricingRows,
      destinationRows,
      applicationRows,
      notificationRows,
      supportRequestRows,
    ],
  );
  const businessNames = useMemo(() => {
    const names: Record<string, string> = {};
    for (const row of businessRows) names[String(row.id)] = text(row.name, "");
    return names;
  }, [businessRows]);

  // One timer for the one toast: a second notify() replaces the first toast,
  // and must not be cleared early by the first toast's leftover timer.
  const toastTimerRef = useRef<number | null>(null);
  const notify = useCallback((type: Toast["type"], message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 4200);
  }, []);
  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    const localPreview =
      url.searchParams.get("preview") === "1" &&
      ["localhost", "127.0.0.1"].includes(window.location.hostname);
    setPreviewMode(localPreview);
    if (localPreview) {
      setAdminEmailVerified(
        url.searchParams.get("unverifiedAdmin") !== "1",
      );
      setBooting(false);
      return undefined;
    }
    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAdminEmailVerified(user?.emailVerified === true);
      setProfile(null);
      setAuthError("");
      if (!user) {
        setBooting(false);
        return;
      }

      try {
        const profileSnapshot = await getDoc(doc(db, "users", user.uid));
        const userProfile = profileSnapshot.exists()
          ? ({
              id: profileSnapshot.id,
              ...profileSnapshot.data(),
            } as UserProfile)
          : null;
        setProfile(userProfile);
        if (userProfile?.role !== "admin") {
          setAuthError(
            "This console is restricted to platform administrators.",
          );
        }
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : String(error));
      } finally {
        setBooting(false);
      }
    });
  }, []);

  const sendAdminVerification = useCallback(async () => {
    if (previewMode) {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      return;
    }
    const user = auth.currentUser ?? firebaseUser;
    if (!user) throw new Error("admin-email-verification-signed-out");
    await sendEmailVerification(user);
  }, [firebaseUser, previewMode]);

  const reloadAdminVerification = useCallback(async () => {
    if (previewMode) {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      return adminEmailVerified;
    }
    const user = auth.currentUser ?? firebaseUser;
    if (!user) throw new Error("admin-email-verification-signed-out");
    await user.reload();
    const refreshedUser = auth.currentUser ?? user;
    const verified = refreshedUser.emailVerified === true;
    if (verified) await refreshedUser.getIdToken(true);
    setAdminEmailVerified(verified);
    return verified;
  }, [adminEmailVerified, firebaseUser, previewMode]);

  // Safety net: never let the console hang on the boot spinner. If auth/profile
  // resolution stalls for any reason, stop booting so the user sees either the
  // console or the sign-in screen instead of an endless loader.
  useEffect(() => {
    const timer = setTimeout(() => setBooting(false), 12000);
    return () => clearTimeout(timer);
  }, []);

  const runAction = useCallback(
    async (
      label: string,
      action: () => Promise<unknown>,
      options: ActionConfirmationOptions = {},
    ) => {
      // Resolve the trigger before confirming: the confirmation dialog takes
      // focus while it is open, so reading document.activeElement afterwards
      // would find the dialog's own button instead of the control the user
      // pressed.
      //
      // Enter-to-submit from a text field leaves document.activeElement on
      // the input, not the button - fall back to the submit button inside
      // that same form so loading/disabled state doesn't silently no-op for
      // the (very common) case of submitting via Enter rather than a click.
      const activeElement = document.activeElement;
      const trigger =
        activeElement instanceof HTMLElement ?
          ((activeElement.closest("button") as HTMLButtonElement | null) ??
            (activeElement
                .closest("form")
                ?.querySelector('button[type="submit"]') as
              | HTMLButtonElement
              | null)) :
          null;
      if (
        options.confirm &&
        !(await confirmImportantAction(options.confirm, options.confirmFr))
      ) {
        return;
      }
      const id = actionSequence.current + 1;
      actionSequence.current = id;
      const triggerWasDisabled = trigger?.disabled ?? false;
      if (trigger) {
        trigger.dataset.loading = "true";
        trigger.disabled = true;
        trigger.setAttribute("aria-busy", "true");
        trigger.setAttribute("aria-disabled", "true");
      }
      setBusyAction({id, label: loadingActionLabel(label)});
      try {
        if (previewMode) {
          await new Promise((resolve) => window.setTimeout(resolve, 900));
          notify("success", `${label} (preview only)`);
          return;
        }
        await action();
        notify("success", label);
      } catch (error) {
        notify("error", error instanceof Error ? error.message : String(error));
      } finally {
        if (trigger) {
          delete trigger.dataset.loading;
          trigger.disabled = triggerWasDisabled;
          trigger.removeAttribute("aria-busy");
          trigger.removeAttribute("aria-disabled");
        }
        if (actionSequence.current === id) {
          setBusyAction(null);
        }
      }
    },
    [notify, previewMode],
  );

  const handleSignOut = useCallback(async () => {
    if (previewMode) {
      setPreviewMode(false);
      return;
    }
    if (
      await confirmImportantAction(
        "Sign out? You will need to sign in again to continue.",
        "Se déconnecter ? Vous devrez vous reconnecter pour continuer.",
      )
    ) {
      await signOut(auth);
    }
  }, [previewMode]);

  if (booting) {
    return (
      <Shell>
        <div className="center-panel">
          <RefreshCw className="spin" size={28} />
          <p>Opening admin console...</p>
        </div>
      </Shell>
    );
  }

  if ((!firebaseUser || !isAdmin) && !previewMode) {
    return (
      <Shell>
        <SignInCard authError={authError} />
      </Shell>
    );
  }

  return (
    <Shell busyAction={busyAction} toast={toast}>
      <header className="topbar">
        <div className="topbar-title">
          <button
            className="sidebar-toggle topbar-menu"
            onClick={() => setSidebarCollapsed((value) => !value)}
            title={
              sidebarCollapsed ? "Expand navigation" : "Collapse navigation"
            }
            type="button"
          >
            <Menu size={20} />
          </button>
          <div className="brand-badge">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Laawol"
              width={20}
              height={20}
              style={{ borderRadius: 5, display: "block" }}
            />
            <span>Laawol Digital</span>
          </div>
          <div className="topbar-heading">
            <h1>{tabLabel(activeTab)}</h1>
            <p>{tabHint(activeTab)}</p>
          </div>
        </div>
        <div className="topbar-actions">
          {previewMode && <span className="preview-flag">Preview data</span>}
          <button
            className="admin-chip"
            onClick={() => setAccountOpen(true)}
            title="Open account settings"
            type="button"
          >
            <Shield size={18} />
            <span className="admin-chip-name">
              {previewMode
                ? "Preview Administrator"
                : text(
                    profile?.fullName ?? firebaseUser?.email,
                    "Administrator",
                  )}
            </span>
            <span className="admin-role-tag">{perms.label}</span>
          </button>
          <NotificationBell
            enabled={Boolean(firebaseUser?.uid) && !previewMode}
            onSelect={(data) => {
              const target = adminTargetForNotification(data);
              setActiveTab(target.tab);
              setNotificationCaseId(target.caseId ?? "");
              setNotificationSupportView(target.supportView ?? "cases");
              setNotificationBusinessId(target.businessId ?? "");
              setNotificationAskId(target.askId ?? "");
            }}
            uid={firebaseUser?.uid ?? ""}
          />
          <button
            className="icon-button"
            onClick={handleSignOut}
            title="Sign out"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main
        className={`workspace ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
      >
        <nav className="sidebar" aria-label="Admin sections">
          {navGroups
            .map((group) => ({
              ...group,
              tabs: group.tabs.filter((tab) => perms.tabs.includes(tab)),
            }))
            .filter((group) => group.tabs.length > 0)
            .map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-group-label">{group.label}</span>
              {group.tabs.map((tab) => (
                <button
                  key={tab}
                  className={activeTab === tab ? "active" : ""}
                  onClick={() => setActiveTab(tab)}
                  title={tabLabel(tab)}
                >
                  {tabIcon(tab)}
                  <span className="nav-text">
                    <b>{tabLabel(tab)}</b>
                    <small>{tabHint(tab)}</small>
                  </span>
                  {tab === "support" && waitingBadge(laawolWaiting.laawolWaiting) && (
                    <span
                      aria-label="WhatsApp waiting for Laawol"
                      className="admin-nav-badge"
                      data-no-translate
                      title="WhatsApp waiting for Laawol"
                    >
                      {waitingBadge(laawolWaiting.laawolWaiting)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <section className="content">
          {activeTab === "today" && !previewMode && perms.tabs.includes("requests") && (
            <>
              <AdminDashboard
                businessNames={businessNames}
                firstName={text(profile?.fullName, "").trim().split(/\s+/)[0]}
                metrics={todayMetrics}
                navigate={(tab, view) => {
                  if (tab === "support") setNotificationSupportView(view ?? "cases");
                  setActiveTab(tab);
                }}
                waiting={laawolWaiting}
              />
              <h2 className="dash-records-title">Approvals and records</h2>
            </>
          )}
          {activeTab === "today" && (
            <Today
              metrics={todayMetrics}
              totals={
                previewMode
                  ? null
                  : {
                      computedAtMs: overview.data?.computedAtMs ?? null,
                      loading: overview.loading,
                      error: overview.error,
                      onRefresh: () => overview.refresh(true),
                    }
              }
              businesses={
                previewMode ? previewBusinesses : recentBusinesses.rows
              }
              barrelShipments={
                previewMode
                  ? previewData.barrelShipments
                  : recentShipments.rows
              }
              freightShipments={
                previewMode
                  ? previewData.freightShipments
                  : recentFreight.rows
              }
              purchases={
                previewMode ? previewData.purchases : recentPurchases.rows
              }
              applications={
                previewMode
                  ? previewData.applications
                  : recentApplications.rows
              }
              queueError={[
                recentBusinesses.error,
                recentApplications.error,
                recentPurchases.error,
                recentShipments.error,
                recentFreight.error,
              ]
                .filter(Boolean)
                .join(" ")}
              navigate={setActiveTab}
              urgentCard={previewMode ? null : <NobodyAnswered rows={waitingRequests.rows} />}
              waitingCard={
                // The dashboard above has it: To do, and WhatsApp to hand over.
                previewMode || !perms.can("support") || perms.tabs.includes("requests") ? null : (
                  <LaawolWaitingCard
                    businessNames={businessNames}
                    onOpen={() => {
                      setNotificationSupportView("whatsapp");
                      setActiveTab("support");
                    }}
                    waiting={laawolWaiting}
                  />
                )
              }
            />
          )}
          {activeTab === "today" && !previewMode && (
            <WaitingTooLong rows={waitingRequests.rows} error={waitingRequests.error} />
          )}
          {activeTab === "people" && (
            <UsersView
              adminEmail={text(
                firebaseUser?.email ?? profile?.email,
                previewMode ? "preview.admin@laawoldigital.com" : "",
              )}
              adminEmailVerified={adminEmailVerified}
              users={userRows}
              loading={userProfiles.loading || authUsers.loading}
              loadingMore={authUsers.loadingMore}
              hasMore={authUsers.hasMore}
              error={[userProfiles.error, authUsers.error]
                .filter(Boolean)
                .join(" ")}
              currentUserId={firebaseUser?.uid ?? ""}
              refreshUsers={authUsers.refresh}
              loadMoreUsers={authUsers.loadMore}
              searchAllUsers={authUsers.searchAll}
              signInState={peopleSignInState}
              onSignInStateChange={setPeopleSignInState}
              addedBy={peopleAddedBy}
              onAddedByChange={(value) => {
                setPeopleAddedBy(value);
                setPeopleSignInState((current) =>
                  signInStateForAddedBy(value, current),
                );
              }}
              runAction={runAction}
              canManage={perms.can("users")}
              canManageBusinesses={perms.can("businesses")}
              isSuperAdmin={
                resolveAdminRoleKey(profile?.adminRole, previewMode) ===
                "superAdmin"
              }
              permsConfig={rolePermsConfig}
              businesses={businessRows}
              reloadAdminVerification={reloadAdminVerification}
              sendAdminVerification={sendAdminVerification}
            />
          )}
          {activeTab === "businesses" && (
            <BusinessesView
              businesses={businessRows}
              users={userRows}
              cars={carRows}
              shipments={shipmentRows}
              transports={transportRows}
              parkedCars={parkedRows}
              purchases={purchaseRows}
              destinations={destinationRows}
              contactReferences={userRows.filter(isContactReference)}
              applications={applicationRows}
              notifications={notificationRows}
              supportRequests={supportRequestRows}
              runAction={runAction}
              focusBusinessId={notificationBusinessId}
              isSuperAdmin={
                resolveAdminRoleKey(profile?.adminRole, previewMode) ===
                "superAdmin"
              }
            />
          )}
          {activeTab === "operations" && (
            <OperationsView
              shipments={shipmentRows}
              freightShipments={freightRows}
              transports={transportRows}
              parkedCars={parkedRows}
              purchases={purchaseRows}
              runAction={runAction}
              canService={perms.canService}
            />
          )}
          {activeTab === "marketplace" && (
            <MarketplaceView
              cars={carRows}
              businesses={businessRows}
              pricing={pricingRows}
              destinations={destinationRows}
              flaggedReviews={flaggedReviewRows}
              flaggedReviewsPaging={{
                hasMore: !previewMode && flaggedReviews.hasMore,
                loading: flaggedReviews.loadingMore,
                onLoadMore: flaggedReviews.loadMore,
              }}
              errors={[cars.error, pricing.error, destinations.error].filter(
                Boolean,
              )}
              loading={cars.loading || pricing.loading || destinations.loading}
              refreshDestinations={destinations.refresh}
              runAction={runAction}
            />
          )}
          {activeTab === "finance" && (
            <FinanceView
              barrelPoolBalances={barrelPoolBalanceRows}
              businesses={businessRows}
              cars={carRows}
              shipments={shipmentRows}
              freightShipments={freightRows}
              transports={transportRows}
              parkedCars={parkedRows}
              purchases={purchaseRows}
              supportRequests={supportRequestRows}
              runAction={runAction}
              canManage={perms.can("finance")}
              canSendSupport={perms.can("support")}
              previewMode={previewMode}
            />
          )}
          {activeTab === "volume" && (
            <AdminVolumeView
              businesses={businessRows}
              canRebuild={perms.can("finance")}
              previewMode={previewMode}
            />
          )}
          {activeTab === "bills" && <AdminBillsView canPayOut={perms.can("finance")} previewMode={previewMode} />}
          {activeTab === "insights" && <AdminInsightsView previewMode={previewMode} />}
          {activeTab === "requests" && <AdminRequestsView initialSearch={requestSearch} previewMode={previewMode} />}
          {activeTab === "handles" && <AdminHandlesView focusAskId={notificationAskId} previewMode={previewMode} />}
          {activeTab === "calls" && <AdminCallsView onOpenRequest={(code) => { setRequestSearch(code); setActiveTab("requests"); }} previewMode={previewMode} />}
          {activeTab === "waiting" && <AdminCountryWaitlistView previewMode={previewMode} />}
          {activeTab === "support" && (
            <SupportCasesPanel
              scope="admin"
              caseId={notificationCaseId}
              initialView={notificationSupportView}
              currentUid={firebaseUser?.uid ?? ""}
              currentName={text(
                profile?.fullName ?? firebaseUser?.email,
                "Platform",
              )}
              canReply={perms.can("support")}
              runAction={runAction}
              chatName={chatDisplayName(profile)}
              previewMode={previewMode}
            />
          )}
          {activeTab === "website" && (
            <WebsiteView
              businesses={businessRows}
              currentUserId={firebaseUser?.uid ?? ""}
              featuredBusinesses={featuredBusinessRows}
              previewMode={previewMode}
              runAction={runAction}
            />
          )}
          {activeTab === "tools" && (
            <ToolsView businesses={businessRows} runAction={runAction} />
          )}
          {activeTab === "settings" && (
            <SettingsView
              businesses={businessRows}
              config={rolePermsConfig}
              currentUserId={firebaseUser?.uid ?? ""}
              notificationDeliveries={notificationDeliveryRows}
              notificationDeliveriesError={notificationDeliveries.error}
              notificationDeliveriesLoading={notificationDeliveries.loading}
              pricing={pricingRows}
              previewMode={previewMode}
              profile={profile}
              onProfileUpdated={setProfile}
              runAction={runAction}
            />
          )}
          {olderRecordLists.length > 0 && (
            <div className="info-band">
              <span>
                Not every record is loaded yet. Load more to include the rest.
              </span>
              <LoadMoreButton
                hasMore
                loading={loadingOlderRecords}
                onLoadMore={loadOlderRecords}
              />
            </div>
          )}
        </section>
      </main>
      <AdminAccountPanel
        firebaseUser={firebaseUser}
        onClose={() => setAccountOpen(false)}
        onProfileUpdated={setProfile}
        open={accountOpen}
        perms={perms}
        profile={profile}
        runAction={runAction}
      />
    </Shell>
  );
}

function Shell({
  busyAction,
  children,
  toast,
}: {
  busyAction?: BusyAction | null;
  children: ReactNode;
  toast?: Toast | null;
}) {
  return (
    <div className="app-shell">
      {children}
      {busyAction && (
        <div className="action-progress" role="status" aria-live="polite">
          <RefreshCw className="spin" size={16} />
          <span>{busyAction.label}</span>
        </div>
      )}
      {toast && <div className={`toast ${toast.type}`}>{toast.message}</div>}
    </div>
  );
}

function SignInCard({ authError }: { authError: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setSubmitting(true);
    setError("");
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (signInError) {
      setError(readableAuthError(signInError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-header">
        <div className="brand-mark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Laawol"
            width={34}
            height={34}
            style={{ borderRadius: 8, display: "block" }}
          />
        </div>
        <div>
          <h1>Laawol Digital Admin</h1>
          <p>Production console for platform administrators.</p>
        </div>
      </div>
      <form className="login-card" onSubmit={submit}>
        <h2>Sign in</h2>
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
        <label>
          Password
          <input
            autoComplete="current-password"
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {(error || authError) && (
          <div className="error-box">{error || authError}</div>
        )}
        <button
          className="primary-button"
          data-loading={submitting ? "true" : undefined}
          disabled={submitting}
        >
          {submitting ? "Signing in..." : "Open console"}
        </button>
      </form>
    </div>
  );
}

function readableAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (
    message.includes("auth/invalid-credential") ||
    message.includes("auth/wrong-password") ||
    message.includes("auth/user-not-found")
  ) {
    return "Invalid email or password.";
  }
  if (message.includes("auth/too-many-requests")) {
    return "Too many failed attempts. Try again later.";
  }
  if (message.includes("auth/network-request-failed")) {
    return "Network error. Check your connection and try again.";
  }
  return "Sign in failed. Try again or contact support.";
}

/** Console copy inside a queue line - translated, unlike typed values. */
type QueueCopy = { copy: string };

function isQueueCopy(part: unknown): part is QueueCopy {
  return (
    typeof part === "object" &&
    part !== null &&
    typeof (part as QueueCopy).copy === "string"
  );
}

/** The typed value, or console copy when there is none. */
function orCopy(value: unknown, copy: string): unknown {
  return text(value, "") ? value : { copy };
}

/**
 * One line of a Today queue row: typed values (names, emails, tracking
 * codes) render untranslated, console copy is translated as usual.
 */
function QueueLine({
  parts,
  empty = "",
}: {
  parts: unknown[];
  empty?: string;
}) {
  const shown = parts.filter((part) =>
    isQueueCopy(part) ? Boolean(part.copy) : Boolean(text(part, "")),
  );
  if (shown.length === 0) return <>{empty}</>;
  return (
    <>
      {shown.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && " • "}
          {isQueueCopy(part) ? (
            part.copy
          ) : (
            <span data-no-translate>{text(part, "")}</span>
          )}
        </Fragment>
      ))}
    </>
  );
}

function Today(props: {
  /** Counted by the server over every record (getAdminOverview). */
  metrics: AdminTodayMetrics;
  /** When the figures were counted, and a way to count again; null in
   * preview mode, whose figures come from its own sample data. */
  totals: {
    computedAtMs: number | null;
    loading: boolean;
    error: string;
    onRefresh: () => void;
  } | null;
  /** The newest open records of each kind - the queue, not the counts. */
  businesses: FirestoreRow[];
  barrelShipments: FirestoreRow[];
  freightShipments: FirestoreRow[];
  purchases: FirestoreRow[];
  applications: FirestoreRow[];
  queueError: string;
  navigate: (tab: Tab) => void;
  /** WhatsApp waiting for Laawol (docs/WHATSAPP_WAITING.md); null without the support capability. */
  /** Customers nobody answered: first, above everything else. */
  urgentCard?: ReactNode;
  waitingCard?: ReactNode;
}) {
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, []);

  const {
    pendingBusinesses,
    approvedBusinesses,
    missingProfiles,
    activeListings,
    pendingShipments,
    pendingFreight,
    pendingPurchases,
    roles,
  } = props.metrics;
  const queue = [
    ...props.businesses
      .filter((item) => item.status === "pending")
      .map((item) => ({
        id: item.id,
        kind: "business" as const,
        target: "businesses" as Tab,
        label: <QueueLine parts={[orCopy(item.name, "Business application")]} />,
        meta: (
          <QueueLine
            empty="Awaiting partner approval"
            parts={[item.phone, item.email, item.ownerName]}
          />
        ),
        status: text(item.status, "pending"),
        cta: "Review business",
      })),
    ...props.applications
      .filter((item) => rowStatus(item) === "pending")
      .map((item) => ({
        id: item.id,
        kind: "business" as const,
        target: "businesses" as Tab,
        label: (
          <QueueLine
            parts={[
              orCopy(item.businessName ?? item.name, "Business application"),
            ]}
          />
        ),
        meta: (
          <QueueLine
            parts={[orCopy(item.type, "application"), item.applicantEmail]}
          />
        ),
        status: text(item.status, "pending"),
        cta: "Open application",
      })),
    ...props.purchases
      .filter((item) => item.purchaseStatus === "pending")
      .map((item) => ({
        id: item.id,
        kind: "purchase" as const,
        target: "operations" as Tab,
        label: <QueueLine parts={[orCopy(item.carTitle, "Car purchase")]} />,
        meta: (
          <QueueLine
            parts={[
              orCopy(item.buyerName ?? item.buyerEmail, "Buyer"),
              item.businessName,
            ]}
          />
        ),
        status: "pending",
        cta: "Open purchase",
      })),
    ...props.barrelShipments
      .filter((item) => item.status === "pending")
      .map((item) => ({
        id: item.id,
        kind: "shipment" as const,
        target: "operations" as Tab,
        label: (
          <QueueLine
            parts={[
              text(item.trackingCode, item.id),
              orCopy(item.receiverName, "Receiver"),
            ]}
          />
        ),
        meta: (
          <QueueLine
            parts={[
              orCopy(item.businessName, "Business"),
              item.destinationCountryName,
            ]}
          />
        ),
        status: "pending",
        cta: "Open shipment",
      })),
    ...props.freightShipments
      .filter((item) => item.status === "pending")
      .map((item) => ({
        id: item.id,
        kind: "shipment" as const,
        target: "operations" as Tab,
        label: (
          <QueueLine
            parts={[
              text(item.trackingCode, item.id),
              orCopy(item.receiverName, "Receiver"),
            ]}
          />
        ),
        meta: (
          <QueueLine
            parts={[
              orCopy(item.businessName, "Business"),
              { copy: "Freight" },
              item.destinationCountryName,
            ]}
          />
        ),
        status: "pending",
        cta: "Open shipment",
      })),
  ].sort((a, b) => urgencyRank(a) - urgencyRank(b));

  // The queue shows the newest few of each kind; the count is every open
  // item the server found.
  const totalOpen = Math.max(props.metrics.totalOpen, queue.length);
  const visibleQueue = queue.slice(0, 12);

  const businessSegments = Object.entries(props.metrics.businessStatuses)
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => ({
      label: statusLabel(key),
      value,
      color: statusColor(key),
    }));
  const listingSegments = Object.entries(props.metrics.carStatuses)
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => ({
      label: statusLabel(key),
      value,
      color: statusColor(key),
    }));
  const accountBars = [
    { label: "Admins", value: roles.admin, color: "#032346" },
    { label: "Owners", value: roles.businessOwner, color: "#3c6aa3" },
    { label: "Staff", value: roles.staff, color: "#f59e0b" },
    { label: "Customers", value: roles.customer, color: "#2563eb" },
  ];

  const { listingTotal, shipmentTotal, freightTotal, purchaseTotal } =
    props.metrics;
  const serviceLoads = [
    {
      label: "Marketplace",
      value: activeListings,
      total: Math.max(listingTotal, 1),
      meta: `Active listings: ${activeListings} of ${listingTotal}`,
    },
    {
      label: "Barrel shipments",
      value: pendingShipments,
      total: Math.max(shipmentTotal, 1),
      meta: `Open records: ${pendingShipments} of ${shipmentTotal}`,
    },
    {
      label: "Freight shipments",
      value: pendingFreight,
      total: Math.max(freightTotal, 1),
      meta: `Open records: ${pendingFreight} of ${freightTotal}`,
    },
    {
      label: "Car purchases",
      value: pendingPurchases,
      total: Math.max(purchaseTotal, 1),
      meta: `Open records: ${pendingPurchases} of ${purchaseTotal}`,
    },
  ];

  const kpis = [
    {
      label: "Needs review",
      value: props.metrics.needsReview,
      tone: "attention" as const,
      meta: "Businesses & applications",
      target: "businesses" as Tab,
    },
    {
      label: "Open shipments",
      value: pendingShipments + pendingFreight,
      tone: "neutral" as const,
      meta: `Barrel records: ${shipmentTotal} · Freight records: ${freightTotal}`,
      target: "operations" as Tab,
    },
    {
      label: "Pending purchases",
      value: pendingPurchases,
      tone: "neutral" as const,
      meta: `Purchase records: ${purchaseTotal}`,
      target: "operations" as Tab,
    },
  ];

  return (
    <div className="stack today-dashboard">
      <section className="page-hero">
        <div>
          <h2>What needs you now</h2>
          <p>
            {totalOpen > 0
              ? `${totalOpen} ${totalOpen === 1 ? "item is" : "items are"} waiting across approvals, logistics, and finance.`
              : "Every queue is clear. Browse a business workspace to review activity."}
          </p>
        </div>
        <div className="page-hero-stats">
          <span>
            Approved partners <b>{approvedBusinesses}</b>
          </span>
          <span>
            Active listings <b>{activeListings}</b>
          </span>
          {missingProfiles > 0 && (
            <span className="warn">
              Missing profiles <b>{missingProfiles}</b>
            </span>
          )}
        </div>
      </section>

      {props.urgentCard}
      {props.waitingCard}

      <section className="kpi-grid">
        {kpis.map((kpi) => (
          <button
            className={`kpi ${kpi.tone}`}
            key={kpi.label}
            onClick={() => props.navigate(kpi.target)}
            type="button"
          >
            <span className="kpi-label">{kpi.label}</span>
            <strong>{kpi.value.toLocaleString()}</strong>
            <small>{kpi.meta}</small>
            <ArrowUpRight className="kpi-go" size={16} />
          </button>
        ))}
      </section>
      {props.totals && (
        <TotalsStatus
          computedAtMs={props.totals.computedAtMs}
          error={props.totals.error}
          loading={props.totals.loading}
          onRefresh={props.totals.onRefresh}
        />
      )}

      <div className="today-layout">
        <div className="today-attention">
          <Panel
            title="Needs your attention"
            icon={<ClipboardList size={18} />}
            action={<span className="panel-count">{totalOpen}</span>}
          >
            {visibleQueue.length ? (
              <div className="worklist">
                {visibleQueue.map((item) => (
                  <article
                    className={`worklist-row ${item.kind}`}
                    key={`${item.kind}-${item.id}`}
                  >
                    <span className={`work-tag ${item.kind}`}>{item.kind}</span>
                    <div className="worklist-main">
                      <strong>{item.label}</strong>
                      <small>{item.meta}</small>
                    </div>
                    <button
                      className="link-button"
                      onClick={() => props.navigate(item.target)}
                      type="button"
                    >
                      {item.cta}
                      <ArrowUpRight size={15} />
                    </button>
                  </article>
                ))}
                {totalOpen > visibleQueue.length && (
                  <div className="worklist-more">
                    {totalOpen - visibleQueue.length} more open items across the
                    queues.
                  </div>
                )}
              </div>
            ) : (
              <EmptyState text="No open approvals, shipments, or purchases are currently loaded." />
            )}
            {props.queueError && (
              <div className="info-band">{props.queueError}</div>
            )}
          </Panel>
        </div>

        <div className="today-health">
          <Panel title="Network health" icon={<Users size={18} />}>
            <div className="insight-grid">
              <Insight label="Admins" value={roles.admin} />
              <Insight label="Owners" value={roles.businessOwner} />
              <Insight label="Staff" value={roles.staff} />
              <Insight label="Customers" value={roles.customer} />
            </div>
            <div className="status-strip">
              <span>
                Pending <b>{pendingBusinesses}</b>
              </span>
              <span>
                Approved <b>{approvedBusinesses}</b>
              </span>
              <span>
                Applications <b>{props.metrics.applicationTotal}</b>
              </span>
            </div>
          </Panel>
        </div>

        <div className="today-service">
          <Panel title="Service load" icon={<Activity size={18} />}>
            <div className="meter-list">
              {serviceLoads.map((item) => (
                <StatusMeter key={item.label} {...item} />
              ))}
            </div>
          </Panel>
        </div>

        <div className="today-status">
          <Panel title="Open by status" icon={<DatabaseZap size={18} />}>
            <div className="distribution-grid">
              <Distribution
                title="Shipments"
                counts={props.metrics.shipmentStatuses}
              />
              <Distribution
                title="Purchases"
                counts={props.metrics.purchaseStatuses}
              />
            </div>
          </Panel>
        </div>
      </div>

      <section className="chart-grid" aria-label="Analytics">
        <DonutChart
          title="Businesses"
          total={props.metrics.businessTotal}
          segments={businessSegments}
        />
        <BarChart title="Accounts by role" bars={accountBars} />
        <DonutChart
          title="Listings"
          total={listingTotal}
          segments={listingSegments}
        />
      </section>
    </div>
  );
}

function StatusMeter({
  label,
  value,
  total,
  meta,
}: {
  label: string;
  value: number;
  total: number;
  meta: string;
}) {
  return (
    <div className="meter-row">
      <div>
        <strong>{label}</strong>
        <span>{meta}</span>
      </div>
      <b>{value.toLocaleString()}</b>
    </div>
  );
}

function Insight({ label, value }: { label: string; value: number }) {
  return (
    <div className="insight">
      <span>{label}</span>
      <strong>{value.toLocaleString()}</strong>
    </div>
  );
}

function Distribution({
  title,
  counts,
}: {
  title: string;
  counts: Record<string, number>;
}) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return (
    <div className="distribution">
      <h3>{title}</h3>
      {entries.length ? (
        entries.slice(0, 5).map(([status, value]) => (
          <div className="distribution-row" key={status}>
            <span>{statusLabel(status)}</span>
            <b>{value}</b>
          </div>
        ))
      ) : (
        <small>No records</small>
      )}
    </div>
  );
}

function statusColor(status: string) {
  const map: Record<string, string> = {
    approved: "#059669",
    active: "#032346",
    completed: "#059669",
    pending: "#f59e0b",
    scheduled: "#0ea5e9",
    in_progress: "#0ea5e9",
    viewing_scheduled: "#0ea5e9",
    reserved: "#2563eb",
    sold: "#7c3aed",
    inactive: "#94a3b8",
    changes_requested: "#d97706",
    suspended: "#dc2626",
    rejected: "#dc2626",
    cancelled: "#94a3b8",
    no_show: "#dc2626",
    refunded: "#7c3aed",
    forfeited: "#b45309",
    missing_profile: "#94a3b8",
  };
  return map[status.toLowerCase()] ?? "#3c6aa3";
}

type ChartSegment = { label: string; value: number; color: string };

function DonutChart({
  title,
  total,
  segments,
}: {
  title: string;
  total: number;
  segments: ChartSegment[];
}) {
  const sum = segments.reduce((acc, seg) => acc + seg.value, 0);
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <article className="chart-card">
      <div className="chart-head">
        <h3>{title}</h3>
        <span className="chart-total">{total.toLocaleString()}</span>
      </div>
      <div className="donut-wrap">
        <svg
          className="donut"
          viewBox="0 0 100 100"
          width="128"
          height="128"
          role="img"
          aria-label={`${title} by status`}
        >
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="var(--paper-soft)"
            strokeWidth="15"
          />
          {sum > 0 &&
            segments.map((seg, index) => {
              const length = (seg.value / sum) * circumference;
              const dash = (
                <circle
                  key={index}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="15"
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 50 50)"
                />
              );
              offset += length;
              return dash;
            })}
        </svg>
        <ul className="chart-legend">
          {segments.length ? (
            segments.map((seg) => (
              <li key={seg.label}>
                <span className="dot" style={{ background: seg.color }} />
                {seg.label}
                <b>{seg.value}</b>
              </li>
            ))
          ) : (
            <li className="legend-empty">No records yet</li>
          )}
        </ul>
      </div>
    </article>
  );
}

function BarChart({ title, bars }: { title: string; bars: ChartSegment[] }) {
  const max = Math.max(...bars.map((bar) => bar.value), 1);
  const total = bars.reduce((acc, bar) => acc + bar.value, 0);
  return (
    <article className="chart-card">
      <div className="chart-head">
        <h3>{title}</h3>
        <span className="chart-total">{total.toLocaleString()}</span>
      </div>
      <div className="bar-rows">
        {bars.map((bar) => (
          <div className="bar-row" key={bar.label}>
            <span className="bar-label">{bar.label}</span>
            <div className="bar-track">
              <span
                className="bar-fill"
                style={{
                  width: `${Math.round((bar.value / max) * 100)}%`,
                  background: bar.color,
                }}
              />
            </div>
            <b>{bar.value}</b>
          </div>
        ))}
      </div>
    </article>
  );
}

function SectionIntro({
  title,
  description,
  stats,
}: {
  title: string;
  description: string;
  stats: Array<[string, string]>;
}) {
  return (
    <section className="section-intro">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="section-stats">
        {stats.map(([label, value]) => (
          <span key={label}>
            {label}
            <b>{value}</b>
          </span>
        ))}
      </div>
    </section>
  );
}

function UsersView({
  adminEmail,
  adminEmailVerified,
  users,
  businesses,
  loading,
  loadingMore,
  hasMore,
  error,
  currentUserId,
  refreshUsers,
  loadMoreUsers,
  searchAllUsers,
  signInState,
  onSignInStateChange,
  addedBy,
  onAddedByChange,
  runAction,
  canManage,
  canManageBusinesses,
  isSuperAdmin,
  permsConfig,
  reloadAdminVerification,
  sendAdminVerification,
}: {
  adminEmail: string;
  adminEmailVerified: boolean;
  users: FirestoreRow[];
  businesses: FirestoreRow[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string;
  currentUserId: string;
  refreshUsers: () => void;
  loadMoreUsers: () => void;
  searchAllUsers: (search: string) => void;
  signInState: PeopleSignInState;
  onSignInStateChange: (state: PeopleSignInState) => void;
  addedBy: PeopleAddedBy;
  onAddedByChange: (addedBy: PeopleAddedBy) => void;
  runAction: ActionRunner;
  canManage: boolean;
  canManageBusinesses: boolean;
  isSuperAdmin: boolean;
  permsConfig: PermissionsConfig | null;
  reloadAdminVerification: () => Promise<boolean>;
  sendAdminVerification: () => Promise<void>;
}) {
  const roleOptions = roleOptionList(permsConfig);
  const [search, setSearch] = useState("");
  const [personType, setPersonType] = useState("all");
  const [personStatus, setPersonStatus] = useState("all");
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [personDetail, setPersonDetail] = useState<FirestoreRow | null>(null);
  const [personDetailLoading, setPersonDetailLoading] = useState(false);
  const [personDetailError, setPersonDetailError] = useState("");
  const [verificationBusy, setVerificationBusy] = useState<
    "" | "sending" | "checking"
  >("");
  const [verificationFeedback, setVerificationFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const searching = needle.length > 0;
    return filterPeopleByAddedBy(
      filterPeopleBySignIn(users, signInState, searching),
      addedBy,
      searching,
    ).filter((item) => {
      const kind = peoplePersonKind(item);
      const status = peoplePersonStatus(item);
      if (
        personType !== "all" &&
        !(
          kind === personType ||
          (personType === "businessOwner" &&
            text(item.role, "") === "businessOwner") ||
          (personType === "businessStaff" && text(item.role, "") === "staff") ||
          (personType === "missingProfile" && isContactReference(item))
        )
      ) {
        return false;
      }
      if (personStatus !== "all" && status !== personStatus) return false;
      if (!needle) return true;
      return [
        item.email,
        item.fullName,
        item.phone,
        item.role,
        item.adminRole,
        item.businessName,
        item._sourceCode,
      ]
        .map((value) => String(value ?? "").toLowerCase())
        .join(" ")
        .includes(needle);
    });
  }, [addedBy, personStatus, personType, search, signInState, users]);
  const selectedPerson =
    filtered.find((item) => peoplePersonId(item) === selectedPersonId) ??
    filtered[0] ??
    null;
  const selectedPersonKey = selectedPerson
    ? peoplePersonId(selectedPerson)
    : "";
  const selectedPersonUserId = selectedPerson
    ? text(selectedPerson.uid ?? selectedPerson.id, "")
    : "";
  const displayedPerson =
    personDetail && peoplePersonId(personDetail) === selectedPersonKey
      ? personDetail
      : selectedPerson;
  const attentionCount = countWhere(users, (item) =>
    ["unverified", "suspended", "invited", "pendingDeletion"].includes(
      peoplePersonStatus(item),
    ),
  );

  useEffect(() => {
    if (
      !adminEmailVerified ||
      !selectedPersonKey ||
      peoplePersonKind(selectedPerson as FirestoreRow) === "invitation"
    ) {
      setPersonDetail(null);
      setPersonDetailLoading(false);
      setPersonDetailError("");
      return;
    }
    let active = true;
    setPersonDetailLoading(true);
    setPersonDetailError("");
    const safetyTimeout = window.setTimeout(() => {
      if (!active) return;
      active = false;
      setPersonDetailLoading(false);
      setPersonDetailError(
        "Person details are taking too long to load. Try again.",
      );
    }, 12000);
    httpsCallable(functions, "getMarketplacePerson")({
      userId: selectedPersonUserId,
    })
      .then((result) => {
        if (!active) return;
        const data = result.data as {person?: FirestoreRow};
        setPersonDetail(data.person ?? null);
      })
      .catch((detailError) => {
        if (!active) return;
        setPersonDetail(null);
        setPersonDetailError(
          detailError instanceof Error
            ? detailError.message
            : "Person details could not be loaded.",
        );
      })
      .finally(() => {
        window.clearTimeout(safetyTimeout);
        if (active) setPersonDetailLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(safetyTimeout);
    };
  }, [
    adminEmailVerified,
    selectedPerson,
    selectedPersonKey,
    selectedPersonUserId,
  ]);

  async function updateRole(userId: string, newRole: Role) {
    await httpsCallable(functions, "updateUserRole")({ userId, newRole });
  }

  async function createMissingProfile(userId: string) {
    await httpsCallable(functions, "createMissingUserProfile")({ userId });
  }

  async function setAdminRole(userId: string, adminRole: string) {
    await httpsCallable(
      functions,
      "setPlatformAdminRole",
    )({ userId, adminRole });
  }

  async function sendVerification() {
    if (verificationBusy) return;
    setVerificationBusy("sending");
    setVerificationFeedback(null);
    try {
      await withAdminVerificationTimeout(sendAdminVerification());
      setVerificationFeedback({
        type: "success",
        message:
          "Verification email sent. Open the link, then check again here.",
      });
    } catch (verificationError) {
      setVerificationFeedback({
        type: "error",
        message: adminVerificationErrorMessage(verificationError),
      });
    } finally {
      setVerificationBusy("");
    }
  }

  async function checkVerification() {
    if (verificationBusy) return;
    setVerificationBusy("checking");
    setVerificationFeedback(null);
    try {
      const verified = await withAdminVerificationTimeout(
        reloadAdminVerification(),
      );
      setVerificationFeedback(
        verified
          ? {
              type: "success",
              message: "Email verified. People & access is now unlocked.",
            }
          : {
              type: "info",
              message:
                "We still can’t confirm verification. Open the email link, then try again.",
            },
      );
    } catch (verificationError) {
      setVerificationFeedback({
        type: "error",
        message: adminVerificationErrorMessage(verificationError),
      });
    } finally {
      setVerificationBusy("");
    }
  }

  const sectionStats: Array<[string, string]> = adminEmailVerified
    ? [
        ["Admins", String(countWhere(users, isPlatformAdmin))],
        ["Business people", String(countWhere(users, isBusinessMember))],
        ["Customers", String(countWhere(users, isCustomerAccount))],
        ["Needs attention", String(attentionCount)],
      ]
    : [
        ["Directory", "Locked"],
        ["Invitations", "Locked"],
        ["Roles & security", "Locked"],
      ];
  const sectionIntro = (
    <SectionIntro
      title="People & access"
      description="Search every account, business membership, invitation, and deletion request from one directory."
      stats={sectionStats}
    />
  );

  if (!adminEmailVerified) {
    const busy = verificationBusy.length > 0;
    return (
      <div className="stack people-directory">
        {sectionIntro}
        <section
          aria-labelledby="people-verification-title"
          className="people-verification-gate"
        >
          <div className="people-verification-banner">
            <span className="people-verification-icon" aria-hidden="true">
              <ShieldOff size={22} />
            </span>
            <div className="people-verification-copy">
              <span className="eyebrow">Security check required</span>
              <h3 id="people-verification-title">
                Verify your admin email to manage people
              </h3>
              <p>
                The directory, invitations, roles, and account security stay
                locked until Firebase confirms the email for this signed-in
                administrator.
              </p>
              {adminEmail && (
                <span className="people-verification-email">{adminEmail}</span>
              )}
            </div>
            <div
              aria-busy={busy}
              aria-label="Admin email verification actions"
              className="people-verification-actions"
            >
              <button
                className="primary-button"
                disabled={busy}
                onClick={sendVerification}
                type="button"
              >
                {verificationBusy === "sending" ? (
                  <RefreshCw className="spin" size={16} />
                ) : (
                  <Send size={16} />
                )}
                {verificationBusy === "sending"
                  ? "Sending verification email..."
                  : "Send verification email"}
              </button>
              <button
                className="secondary-button"
                disabled={busy}
                onClick={checkVerification}
                type="button"
              >
                <RefreshCw
                  className={verificationBusy === "checking" ? "spin" : ""}
                  size={16}
                />
                {verificationBusy === "checking"
                  ? "Checking verification..."
                  : "I verified — check again"}
              </button>
            </div>
          </div>
          {verificationFeedback && (
            <div
              className={`people-verification-feedback ${verificationFeedback.type}`}
              role={
                verificationFeedback.type === "error" ? "alert" : "status"
              }
            >
              {verificationFeedback.message}
            </div>
          )}
          <div className="people-verification-locked">
            <div className="people-verification-locked-copy">
              <span className="people-verification-icon muted" aria-hidden="true">
                <Users size={21} />
              </span>
              <div>
                <strong>People management is locked</strong>
                <span>
                  Verify once to safely open the directory and all access
                  controls.
                </span>
              </div>
            </div>
            <div className="people-verification-features">
              <span>
                <Users size={16} />
                Directory
              </span>
              <span>
                <Send size={16} />
                Invitations
              </span>
              <span>
                <UserCog size={16} />
                Roles & security
              </span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="stack people-directory">
      {sectionIntro}
      {verificationFeedback?.type === "success" && (
        <div className="people-verification-feedback success" role="status">
          {verificationFeedback.message}
        </div>
      )}
      <div className="people-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          onSubmit={searchAllUsers}
          placeholder="Search people, email, phone, or business"
        />
        <label>
          <span>Person type</span>
          <select
            aria-label="Filter by person type"
            value={personType}
            onChange={(event) => setPersonType(event.target.value)}
          >
            <option value="all">All people</option>
            <option value="admin">Platform administrators</option>
            <option value="businessOwner">Business owners</option>
            <option value="businessStaff">Business staff</option>
            <option value="customer">Customers</option>
            <option value="invitation">Pending invitations</option>
            <option value="missingProfile">Missing profiles</option>
          </select>
        </label>
        <label>
          <span>How they joined</span>
          <select
            aria-label="Filter by how they joined"
            value={addedBy}
            onChange={(event) =>
              onAddedByChange(event.target.value as PeopleAddedBy)
            }
          >
            {PEOPLE_ADDED_BY.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Sign-in</span>
          <select
            aria-label="Filter by sign-in"
            value={signInState}
            onChange={(event) =>
              onSignInStateChange(event.target.value as PeopleSignInState)
            }
          >
            {PEOPLE_SIGN_IN_STATES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Account status</span>
          <select
            aria-label="Filter by account status"
            value={personStatus}
            onChange={(event) => setPersonStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="unverified">Unverified</option>
            <option value="suspended">Suspended</option>
            <option value="invited">Invited</option>
            <option value="pendingDeletion">Pending deletion</option>
            <option value="reference">Reference only</option>
          </select>
        </label>
        <button
          className="secondary-button"
          disabled={loading}
          onClick={refreshUsers}
          type="button"
        >
          <RefreshCw className={loading ? "spin" : ""} size={15} />
          Refresh
        </button>
        {canManage && (isSuperAdmin || canManageBusinesses) && (
          <CreatePersonForms
            businesses={businesses}
            canInviteAdmins={isSuperAdmin}
            canInviteBusiness={canManageBusinesses}
            refreshPeople={refreshUsers}
            runAction={runAction}
            roleOptions={roleOptions.filter(
              (option) => option.key !== "superAdmin",
            )}
          />
        )}
      </div>
      {!canManage && (
        <div className="info-band">
          You have view access to people. Managing invitations, roles, account
          security, and deletion requests requires the Super admin or
          User-management privilege.
        </div>
      )}
      {error && (
        <div className="people-error">
          <div>
            <strong>People could not be loaded.</strong>
            <span>{error}</span>
          </div>
          <button
            className="secondary-button"
            disabled={loading}
            onClick={refreshUsers}
            type="button"
          >
            <RefreshCw className={loading ? "spin" : ""} size={15} />
            Try again
          </button>
        </div>
      )}
      <section className="people-workspace" aria-label="People directory">
        <div className="people-master">
          <div className="people-master-head">
            <div>
              <strong>Directory</strong>
              <span>
                <span>{filtered.length} people</span>
                {hasMore && (
                  <>
                    {" · "}
                    <span>more to load</span>
                  </>
                )}
              </span>
            </div>
            <span className="status-pill compact">All account types</span>
          </div>
          {loading && (
            <div className="people-loading" role="status">
              <RefreshCw className="spin" size={18} />
              Loading people and access...
            </div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="people-empty">
              <Users size={24} />
              <strong>No people match these filters</strong>
              <span>Clear a filter or search for another email or phone.</span>
            </div>
          )}
          <div className="people-list">
            {filtered.map((user) => {
              const personId = peoplePersonId(user);
              const status = peoplePersonStatus(user);
              return (
                <button
                  aria-current={
                    selectedPerson &&
                    peoplePersonId(selectedPerson) === personId
                      ? "true"
                      : undefined
                  }
                  className={
                    selectedPerson &&
                    peoplePersonId(selectedPerson) === personId
                      ? "people-list-row selected"
                      : "people-list-row"
                  }
                  key={personId}
                  onClick={() => setSelectedPersonId(personId)}
                  type="button"
                >
                  <span className="people-avatar">
                    {peopleInitials(userDisplayName(user))}
                  </span>
                  <span className="people-list-copy">
                    <strong data-no-translate>{userDisplayName(user)}</strong>
                    <span><UserText value={personContact(user)} fallback="No contact information" /></span>
                    <small>
                      {peoplePersonKindLabel(user)}
                      {personNotSignedInYet(user) && (
                        <>
                          {" · "}
                          <span className="people-not-signed-in">Not signed in yet</span>
                        </>
                      )}
                    </small>
                  </span>
                  <span
                    className={`people-state people-state-${status}`}
                  >
                    {peoplePersonStatusLabel(user)}
                  </span>
                </button>
              );
            })}
            {hasMore && (
              <button
                className="secondary-button people-load-more"
                disabled={loadingMore}
                onClick={loadMoreUsers}
                type="button"
              >
                <RefreshCw
                  className={loadingMore ? "spin" : ""}
                  size={15}
                />
                {loadingMore ? "Loading more..." : "Load more people"}
              </button>
            )}
          </div>
        </div>
        <div className="people-detail">
          {displayedPerson ? (
            <>
              {personDetailLoading && (
                <div className="people-detail-progress" role="status">
                  <RefreshCw className="spin" size={14} />
                  Loading complete person details...
                </div>
              )}
              {personDetailError && (
                <div className="people-detail-progress error">
                  {personDetailError}
                </div>
              )}
              <PersonDetailWorkspace
                canManage={canManage}
                canManageBusinesses={canManageBusinesses}
                createMissingProfile={createMissingProfile}
                currentUserId={currentUserId}
                isSuperAdmin={isSuperAdmin}
                permsConfig={permsConfig}
                roleOptions={roleOptions}
                runAction={runAction}
                setAdminRole={setAdminRole}
                refreshPeople={refreshUsers}
                updateRole={updateRole}
                user={displayedPerson}
              />
            </>
          ) : (
            <div className="people-empty people-detail-empty">
              <UserCog size={28} />
              <strong>Select a person</strong>
              <span>Identity, access, security, and activity will appear here.</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function PersonDetailWorkspace({
  user,
  currentUserId,
  canManage,
  canManageBusinesses,
  isSuperAdmin,
  roleOptions,
  permsConfig,
  runAction,
  updateRole,
  createMissingProfile,
  setAdminRole,
  refreshPeople,
}: {
  user: FirestoreRow;
  currentUserId: string;
  canManage: boolean;
  canManageBusinesses: boolean;
  isSuperAdmin: boolean;
  roleOptions: Array<{ key: string; label: string }>;
  permsConfig: PermissionsConfig | null;
  runAction: ActionRunner;
  updateRole: (userId: string, newRole: Role) => Promise<void>;
  createMissingProfile: (userId: string) => Promise<void>;
  setAdminRole: (userId: string, adminRole: string) => Promise<void>;
  /** Reloads the directory so the panel shows what an action just changed. */
  refreshPeople?: () => void | Promise<void>;
}) {
  const userId = text(user.uid ?? user.id, "");
  const invitationId = text(user.invitationId ?? user.id, "");
  const phoneInvitation = text(user.invitationChannel, "") === "phone";
  // A resent phone invitation answers with its WhatsApp outcome and link.
  const [resendOutcome, setResendOutcome] = useState<StaffInviteResult | null>(null);
  useEffect(() => setResendOutcome(null), [invitationId]);
  const isCurrentUser = userId === currentUserId;
  const testRecords = useTestRecords();
  const personIsTest = isTestRecord(testRecords, "person", userId);
  const status = peoplePersonStatus(user);
  const kind = peoplePersonKind(user);
  const memberships = peopleMemberships(user);
  const activityReferences = peopleActivityReferences(user);
  const adminRole = resolveAssignableAdminRole(
    user.adminRole,
    roleOptions.map((option) => option.key),
  );
  const canActOnAccount =
    canManage &&
    !isCurrentUser &&
    kind !== "contact" &&
    kind !== "invitation" &&
    (kind !== "admin" || isSuperAdmin);
  const canManageInvitation =
    canManage &&
    (text(user.invitationKind, "") === "platform"
      ? isSuperAdmin
      : canManageBusinesses);

  async function updateMembership(
    businessId: string,
    businessRole: string,
  ) {
    const payload = {
      userId,
      businessId,
      role: businessRole,
      businessPermissions: user.businessPermissions,
    };
    if (businessRole === "businessOwner") {
      await transferMarketplaceOwnership(payload);
      return;
    }
    await updateMarketplaceMembership(payload);
  }

  return (
    <>
      <header className="people-detail-head">
        <div className="people-detail-identity">
          <span className="people-avatar large">
            {peopleInitials(userDisplayName(user))}
          </span>
          <div>
            <div className="people-detail-title">
              <h3 data-no-translate>{userDisplayName(user)}</h3>
              {isCurrentUser && (
                <span className="status-pill compact">Signed in</span>
              )}
            </div>
            <p><UserText value={personContact(user)} fallback="No contact information" /></p>
            <div className="people-detail-badges">
              <span className="status-pill compact">
                {peoplePersonKindLabel(user)}
              </span>
              {personNotSignedInYet(user) && (
                <span className="status-pill compact people-not-signed-in">
                  Not signed in yet
                </span>
              )}
              <span className={`people-state people-state-${status}`}>
                {peoplePersonStatusLabel(user)}
              </span>
              {personIsTest && (
                <span className="status-pill compact warning">Test account</span>
              )}
            </div>
            {isSuperAdmin && userId && (
              <button
                className="ghost-button compact"
                onClick={() =>
                  runAction(
                    personIsTest ? "No longer marked as test" : "Marked as test",
                    () =>
                      saveTestMark(testRecords, {
                        kind: "person",
                        id: userId,
                        label: userDisplayName(user),
                        test: !personIsTest,
                      }),
                    personIsTest ?
                      {
                        confirm: `Count ${userDisplayName(user)} in reports again?`,
                        confirmFr: `Compter de nouveau ${userDisplayName(user)} dans les rapports ?`,
                      } :
                      {
                        confirm: `Mark ${userDisplayName(user)} as a test account? It will be left out of reports and counts. Nothing is deleted, and you can undo this.`,
                        confirmFr: `Marquer ${userDisplayName(user)} comme compte de test ? Il ne sera plus compté dans les rapports. Rien n’est supprimé et vous pouvez annuler.`,
                      },
                  )
                }
                type="button"
              >
                {personIsTest ? "Count in reports" : "Mark as test"}
              </button>
            )}
          </div>
        </div>
        <span className="people-record-id">ID {userId || "Not available"}</span>
      </header>

      {status === "pendingDeletion" && (
        <div className="people-attention-band">
          <div>
            <strong>Deletion request needs review</strong>
            <span>
              Confirm any required record retention before completing this
              request.
            </span>
          </div>
          {canManage && !isCurrentUser && (
            <div>
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(
                    "Deletion request reviewed",
                    () => reviewMarketplaceDeletion({userId}),
                    {
                      confirm: `Review account dependencies for ${userDisplayName(user)} before deletion?`,
                      confirmFr: `Examiner les dépendances du compte de ${userDisplayName(user)} avant sa suppression ?`,
                    },
                  )
                }
                type="button"
              >
                Review deletion request
              </button>
              {isSuperAdmin && (
                <button
                  className="danger-button"
                  onClick={() =>
                    runAction(
                      "Account deletion finalized",
                      () =>
                        finalizeMarketplaceDeletion({
                          userId,
                          confirmation: userId,
                        }),
                      {
                        confirm: `Finalize account deletion for ${userDisplayName(user)}? This permanently removes access and cannot be undone from the console.`,
                        confirmFr: `Finaliser la suppression du compte de ${userDisplayName(user)} ? Cette action retire définitivement l’accès et ne peut pas être annulée depuis la console.`,
                      },
                    )
                  }
                  type="button"
                >
                  Finalize account deletion
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {status === "suspended" && (
        <div className="people-attention-band danger">
          <div>
            <strong>Account access is suspended</strong>
            <span>
              The person cannot sign in until an authorized admin restores
              access.
            </span>
          </div>
        </div>
      )}

      <div className="people-detail-sections">
        <section className="people-detail-section">
          <div className="people-detail-section-head">
            <Shield size={17} />
            <div>
              <h4>Identity & security</h4>
              <span>Authentication and verification state</span>
            </div>
          </div>
          <dl className="people-facts">
            <div>
              <dt>Email</dt>
              <dd><UserText value={user.email} fallback="Not provided" /></dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd><UserText value={user.phone} fallback="Not provided" /></dd>
            </div>
            <div>
              <dt>Email verification</dt>
              <dd>
                {!personHasEmail(user)
                  ? "No email"
                  : user.emailVerified === false
                    ? "Not verified"
                    : "Verified"}
              </dd>
            </div>
            <div>
              <dt>Authentication</dt>
              <dd>
                {user.hasAuth === false
                  ? "Profile only"
                  : user.hasAuth === true
                    ? "Firebase Auth"
                    : "Not reported"}
              </dd>
            </div>
            <div>
              <dt>How they joined</dt>
              <dd>
                {text(user.addedByBusinessName, "") ? (
                  <>
                    <span>Added by</span>{" "}
                    <span data-no-translate>{text(user.addedByBusinessName, "")}</span>
                  </>
                ) : (
                  personAddedByLabel(user) || "Not reported"
                )}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{user.createdAt ? formatDate(user.createdAt) : "Not reported"}</dd>
            </div>
            <div>
              <dt>Last sign-in</dt>
              <dd>
                {user.lastSignInAt
                  ? formatDate(user.lastSignInAt)
                  : "Not reported"}
              </dd>
            </div>
          </dl>
          {canManage &&
            kind !== "contact" &&
            kind !== "invitation" &&
            (kind !== "admin" || isSuperAdmin) && (
            <div className="people-action-row">
              {!personHasEmail(user) && (
                <p className="people-action-note">
                  No email on this account: the person signs in with a code
                  sent to their phone, so there is no password to reset.
                </p>
              )}
              <button
                className="secondary-button"
                disabled={!personHasEmail(user)}
                onClick={() =>
                  runAction(
                    "Password reset sent",
                    () =>
                      sendMarketplaceRecoveryEmail({
                        userId,
                        action: "password_reset",
                      }),
                    {
                      confirm: `Send a password reset email to ${userDisplayName(user)}?`,
                      confirmFr: `Envoyer un courriel de réinitialisation du mot de passe à ${userDisplayName(user)} ?`,
                    },
                  )
                }
                type="button"
              >
                Send password reset
              </button>
              {status === "unverified" && (
                <button
                  className="secondary-button"
                  onClick={() =>
                    runAction(
                      "Verification email sent",
                      () =>
                        sendMarketplaceRecoveryEmail({
                          userId,
                          action: "verify_email",
                        }),
                      {
                        confirm: `Resend verification to ${userDisplayName(user)}?`,
                        confirmFr: `Renvoyer la vérification à ${userDisplayName(user)} ?`,
                      },
                    )
                  }
                  type="button"
                >
                  Send verification email
                </button>
              )}
            </div>
          )}
        </section>

        <section className="people-detail-section">
          <div className="people-detail-section-head">
            <UserCog size={17} />
            <div>
              <h4>Roles & memberships</h4>
              <span>Platform and business access</span>
            </div>
          </div>
          {kind === "admin" && (
            <label className="people-control">
              <span>Platform admin role</span>
              {isSuperAdmin ? (
                <select
                  aria-label="Admin access role"
                  disabled={isCurrentUser}
                  value={adminRole}
                  onChange={({ target: { value: picked } }) =>
                    runAction(
                      "Admin role updated",
                      () => setAdminRole(userId, picked),
                      {
                        confirm: `Change admin access for ${userDisplayName(user)}?`,
                        confirmFr: `Modifier l’accès admin de ${userDisplayName(user)} ?`,
                      },
                    )
                  }
                >
                  {!adminRole && (
                    <option disabled value="">
                      Access not configured
                    </option>
                  )}
                  {roleOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <strong>
                  {roleLabel(adminRole, permsConfig) || "Access not configured"}
                </strong>
              )}
              {isCurrentUser && (
                <small>Your own admin role cannot be changed here.</small>
              )}
              <small>
                The last super admin cannot be suspended or demoted.
              </small>
            </label>
          )}
          {kind === "customer" && (
            <label className="people-control">
              <span>Account role</span>
              {isSuperAdmin ? (
                <select
                  value={text(user.role, "customer")}
                  onChange={({ target: { value: picked } }) =>
                    runAction(
                      "User role updated",
                      () => updateRole(userId, picked as Role),
                      {
                        confirm: `Change account role for ${userDisplayName(user)}?`,
                        confirmFr: `Modifier le rôle du compte de ${userDisplayName(user)} ?`,
                      },
                    )
                  }
                >
                  {accountRoleOptions.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              ) : (
                <strong>{text(user.role, "customer")}</strong>
              )}
            </label>
          )}
          {memberships.map((membership) => (
            <div
              className="people-membership"
              key={`${membership.businessId}-${membership.businessName}`}
            >
              <span className="people-membership-icon">
                <Building2 size={17} />
              </span>
              <div>
                <strong>{membership.businessName}</strong>
                <span>Business membership</span>
              </div>
              {canManage ? (
                <select
                  aria-label="Business membership role"
                  value={membership.role}
                  onChange={({ target: { value: picked } }) =>
                    runAction(
                      "Business membership updated",
                      () =>
                        updateMembership(
                          membership.businessId,
                          picked,
                        ),
                      {
                        confirm: `Change this membership for ${userDisplayName(user)}?`,
                        confirmFr: `Modifier cette adhésion pour ${userDisplayName(user)} ?`,
                      },
                    )
                  }
                >
                  {businessRoleOptions.map((role) => (
                    <option key={role} value={role}>
                      {role === "businessOwner" ? "Business owner" : "Staff"}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="status-pill compact">
                  {membership.role === "businessOwner"
                    ? "Business owner"
                    : "Staff"}
                </span>
              )}
            </div>
          ))}
          {isSuperAdmin &&
            text(user.role, "") === "staff" &&
            memberships[0]?.businessId && (
              <div className="people-ownership-action">
                <div>
                  <strong>Full access</strong>
                  <span>{FULL_ACCESS_EXPLAINED}</span>
                </div>
                <button
                  className={user.fullAccess === true ? "secondary-button" : "primary-button"}
                  onClick={() =>
                    runAction(
                      user.fullAccess === true ? "Full access removed" : "Full access given",
                      async () => {
                        await httpsCallable(functions, "updateBusinessStaffPermissions")(
                          fullAccessRequest(
                            String(memberships[0]?.businessId ?? ""),
                            userId,
                            Array.isArray(user.businessPermissions) ? (user.businessPermissions as string[]) : [],
                            user.fullAccess !== true,
                          ),
                        );
                        // The directory row carries fullAccess: reload it so the
                        // button flips without a manual Refresh.
                        await refreshPeople?.();
                      },
                      user.fullAccess === true
                        ? {
                            confirm: `Remove full access from ${userDisplayName(user)} at ${memberships[0]?.businessName}?`,
                            confirmFr: `Retirer l’accès complet à ${userDisplayName(user)} chez ${memberships[0]?.businessName} ?`,
                          }
                        : {
                            confirm: `Give ${userDisplayName(user)} full access at ${memberships[0]?.businessName}? They can then do everything the owner can there, except transferring the business and its Stripe and bank.`,
                            confirmFr: `Donner l’accès complet à ${userDisplayName(user)} chez ${memberships[0]?.businessName} ? Cette personne pourra tout faire comme le propriétaire, sauf transférer l’entreprise, Stripe et la banque.`,
                          },
                    )
                  }
                  type="button"
                >
                  {user.fullAccess === true ? "Remove full access" : "Give full access"}
                </button>
              </div>
            )}
          {isSuperAdmin &&
            text(user.role, "") === "staff" &&
            memberships[0]?.businessId && (
              <div className="people-ownership-action">
                <div>
                  <strong>Business ownership</strong>
                  <span>
                    This makes the selected person the business owner and moves
                    the current owner to staff. A last business owner cannot be
                    removed without a transfer.
                  </span>
                </div>
                <button
                  className="warning-button"
                  onClick={() =>
                    runAction(
                      "Business ownership transferred",
                      () =>
                        transferMarketplaceOwnership({
                          userId,
                          businessId: memberships[0]?.businessId,
                          businessPermissions: user.businessPermissions,
                        }),
                      {
                        confirm: `Transfer ownership of ${memberships[0]?.businessName} to ${userDisplayName(user)}? The current owner will become staff.`,
                        confirmFr: `Transférer la propriété de ${memberships[0]?.businessName} à ${userDisplayName(user)} ? Le propriétaire actuel deviendra membre du personnel.`,
                      },
                    )
                  }
                  type="button"
                >
                  Transfer ownership
                </button>
              </div>
            )}
          {kind !== "admin" &&
            kind !== "customer" &&
            memberships.length === 0 && (
              <div className="people-section-empty">
                No platform or business access is assigned.
              </div>
            )}
          {kind === "invitation" && (
            <div className="people-invitation-access">
              <strong>
                {text(user.invitationStatus, "") === "expired"
                  ? "Invitation expired"
                  : "Invitation awaiting acceptance"}
              </strong>
              <span>
                {text(user.invitationStatus, "") === "expired"
                  ? "The link no longer works. Resend it to issue a new one."
                  : "Access starts only after the recipient accepts the invitation."}
              </span>
              {phoneInvitation && (
                <span>Invited by WhatsApp: the person signs in with a code sent to their number.</span>
              )}
              {resendOutcome && (inviteNeedsSharing(resendOutcome) ? (
                <InviteLinkShare id={`people-resend-link-${invitationId}`} link={resendOutcome.inviteLink} />
              ) : (
                <span>
                  {STAFF_INVITE_COPY.sentOnWhatsApp}{" "}
                  <span data-no-translate>{resendOutcome.phoneMasked}</span>
                </span>
              ))}
              {/* An operator chasing an unanswered invitation needs to know
                  when it went out and when the link dies, not just that one
                  exists. */}
              <span>
                {user.createdAt
                  ? `Sent ${formatDate(user.createdAt)}`
                  : "Send date not reported"}
                {text(user.invitedByName, "") &&
                  ` by ${text(user.invitedByName, "")}`}
              </span>
              <span>
                {user.expiresAt
                  ? `Link expires ${formatDate(user.expiresAt)}`
                  : "No expiry recorded"}
              </span>
            </div>
          )}
        </section>

        <section className="people-detail-section people-detail-activity">
          <div className="people-detail-section-head">
            <Activity size={17} />
            <div>
              <h4>Marketplace activity</h4>
              <span>Linked orders, requests, and support records</span>
            </div>
          </div>
          {activityReferences.length > 0 ? (
            <div className="people-activity-list">
              {activityReferences.map((reference) => (
                <div key={reference.id}>
                  <span className="people-membership-icon">
                    <ClipboardList size={16} />
                  </span>
                  <div>
                    <strong>{reference.label}</strong>
                    <span>{reference.meta || "Marketplace record"}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="people-section-empty">
              No marketplace activity is linked to this person.
            </div>
          )}
          <dl className="people-audit">
            <div>
              <dt>Profile updated</dt>
              <dd>
                {user.updatedAt ? formatDate(user.updatedAt) : "Not reported"}
              </dd>
            </div>
            <div>
              <dt>Deletion requested</dt>
              <dd>
                {user.deletionRequestedAt
                  ? formatDate(user.deletionRequestedAt)
                  : status === "pendingDeletion"
                    ? "Date not reported"
                    : "No"}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {canManage && (
        <footer className="people-detail-actions">
          {kind === "contact" ? (
            user.hasAuth === true && user.hasProfile === false ? (
              <button
                className="primary-button"
                onClick={() =>
                  runAction(
                    "User profile created",
                    () => createMissingProfile(userId),
                    {
                      confirm: `Create a user profile for ${userDisplayName(user)}?`,
                      confirmFr: `Créer un profil utilisateur pour ${userDisplayName(user)} ?`,
                    },
                  )
                }
                type="button"
              >
                <Check size={15} />
                Create profile
              </button>
            ) : (
              <span className="muted-action">
                A matching Auth account is required before access can be assigned.
              </span>
            )
          ) : kind === "invitation" && canManageInvitation ? (
            <>
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(
                    "Invitation resent",
                    async () => {
                      setResendOutcome(null);
                      const answer = await resendMarketplaceInvitation({invitationId});
                      const result = staffInviteResultFrom(answer.data);
                      if (result.channel === "phone") setResendOutcome(result);
                    },
                    phoneInvitation
                      ? {
                          confirm: `Send the WhatsApp invitation to ${userDisplayName(user)} again? The link stays the same.`,
                          confirmFr: `Renvoyer l’invitation WhatsApp à ${userDisplayName(user)} ? Le lien reste le même.`,
                        }
                      : undefined,
                  )
                }
                type="button"
              >
                <Send size={15} />
                Resend invitation
              </button>
              <button
                className="danger-button"
                onClick={() =>
                  runAction(
                    "Invitation revoked",
                    () =>
                      cancelMarketplaceInvitation({invitationId}),
                    {
                      confirm: `Revoke the invitation for ${userDisplayName(user)}?`,
                      confirmFr: `Révoquer l’invitation de ${userDisplayName(user)} ?`,
                    },
                  )
                }
                type="button"
              >
                Cancel invitation
              </button>
            </>
          ) : (
            <>
              {canActOnAccount && (
                <>
                  <button
                    className={
                      status === "suspended"
                        ? "primary-button"
                        : "warning-button"
                    }
                    onClick={() =>
                      runAction(
                        status === "suspended"
                          ? "Account restored"
                          : "Account suspended",
                        () =>
                          setMarketplacePersonStatus({
                            userId,
                            action:
                              status === "suspended" ? "restore" : "suspend",
                          }),
                        {
                          confirm:
                            status === "suspended"
                              ? `Restore sign-in access for ${userDisplayName(user)}?`
                              : `Suspend ${userDisplayName(user)}? They will lose sign-in access until restored.`,
                          confirmFr:
                            status === "suspended"
                              ? `Rétablir l’accès de connexion de ${userDisplayName(user)} ?`
                              : `Suspendre ${userDisplayName(user)} ? Cette personne perdra l’accès jusqu’à son rétablissement.`,
                        },
                      )
                    }
                    type="button"
                  >
                    {status === "suspended" ? (
                      <Check size={15} />
                    ) : (
                      <ShieldOff size={15} />
                    )}
                    {status === "suspended" ? "Restore account" : "Suspend account"}
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() =>
                      runAction(
                        "Sessions revoked",
                        () => revokeMarketplacePersonSessions({userId}),
                        {
                          confirm: `Sign ${userDisplayName(user)} out on all devices?`,
                          confirmFr: `Déconnecter ${userDisplayName(user)} de tous les appareils ?`,
                        },
                      )
                    }
                    type="button"
                  >
                    Revoke sessions
                  </button>
                </>
              )}
              {kind === "admin" && !isCurrentUser && isSuperAdmin && (
                <button
                  className="warning-button"
                  onClick={() =>
                    runAction(
                      "Admin access removed",
                      () => updateRole(userId, "customer"),
                      {
                        confirm: `Remove admin access for ${userDisplayName(user)}? This account will become a customer account and immediately lose access to the admin console. The account and its history will not be deleted.`,
                        confirmFr: `Retirer l’accès administrateur de ${userDisplayName(user)} ? Ce compte deviendra un compte client et perdra immédiatement l’accès à la console d’administration. Le compte et son historique ne seront pas supprimés.`,
                      },
                    )
                  }
                  type="button"
                >
                  Remove admin access
                </button>
              )}
              {canActOnAccount && status !== "pendingDeletion" && (
                <button
                  className="warning-button people-delete-action"
                  onClick={() =>
                    runAction("Deletion request reviewed", () =>
                      reviewMarketplaceDeletion({userId}), {
                      confirm: `Review account dependencies for ${userDisplayName(user)} before deletion? No account will be deleted during this review.`,
                      confirmFr: `Examiner les dépendances du compte de ${userDisplayName(user)} avant sa suppression ? Aucun compte ne sera supprimé pendant cet examen.`,
                    })
                  }
                  type="button"
                >
                  <ClipboardList size={15} />
                  Review deletion request
                </button>
              )}
              {isCurrentUser && (
                <span className="muted-action">
                  Sign in as another authorized admin to change your own access.
                </span>
              )}
            </>
          )}
        </footer>
      )}
    </>
  );
}

function buildRolesDraft(
  config: PermissionsConfig | null,
): Record<string, RoleConfig> {
  const roles = mergedRoles(config);
  const draft: Record<string, RoleConfig> = {};
  for (const [key, value] of Object.entries(roles)) {
    draft[key] = {
      label: value.label,
      builtIn: value.builtIn,
      sections: { ...value.sections },
      services: [...value.services],
    };
  }
  return draft;
}

const SETTINGS_SECTION_ROWS: Array<{
  key: string;
  label: string;
  levels: AccessLevel[];
}> = [
  ...EDITABLE_SECTIONS.map((section) => ({
    key: section.key,
    label: section.label,
    levels: ACCESS_LEVELS,
  })),
  ...EDITABLE_CAPS.map((extra) => ({
    key: extra.key,
    label: extra.label,
    levels: ["none", "manage"] as AccessLevel[],
  })),
];

function SettingsView({
  businesses,
  config,
  currentUserId,
  notificationDeliveries,
  notificationDeliveriesError,
  notificationDeliveriesLoading,
  pricing,
  previewMode,
  profile,
  onProfileUpdated,
  runAction,
}: {
  businesses: FirestoreRow[];
  config: PermissionsConfig | null;
  currentUserId: string;
  notificationDeliveries: FirestoreRow[];
  notificationDeliveriesError: string;
  notificationDeliveriesLoading: boolean;
  pricing: FirestoreRow[];
  previewMode: boolean;
  profile: UserProfile | null;
  onProfileUpdated: (profile: UserProfile | null) => void;
  runAction: ActionRunner;
}) {
  const [draft, setDraft] = useState<Record<string, RoleConfig>>(() =>
    buildRolesDraft(config),
  );
  const [saved, setSaved] = useState(true);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const newRoleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(buildRolesDraft(config));
    setSaved(true);
  }, [config]);

  // Focus & select the name field of a freshly added role.
  useEffect(() => {
    if (focusKey && newRoleInputRef.current) {
      newRoleInputRef.current.focus();
      newRoleInputRef.current.select();
      newRoleInputRef.current.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
      setFocusKey(null);
    }
  }, [focusKey]);

  function update(roleKey: string, mutate: (role: RoleConfig) => void) {
    setDraft((current) => {
      const next = {
        ...current,
        [roleKey]: {
          ...current[roleKey],
          sections: { ...current[roleKey].sections },
          services: [...current[roleKey].services],
        },
      };
      mutate(next[roleKey]);
      return next;
    });
    setSaved(false);
  }

  function setSection(roleKey: string, sectionKey: string, level: AccessLevel) {
    update(roleKey, (role) => {
      role.sections[sectionKey] = level;
    });
  }
  function toggleService(roleKey: string, serviceId: string) {
    update(roleKey, (role) => {
      role.services = role.services.includes(serviceId)
        ? role.services.filter((id) => id !== serviceId)
        : [...role.services, serviceId];
    });
  }
  function setLabel(roleKey: string, label: string) {
    update(roleKey, (role) => {
      role.label = label;
    });
  }
  function addRole() {
    const key = `role_${Date.now().toString(36)}`;
    setDraft((current) => ({
      ...current,
      [key]: {
        label: "New role",
        builtIn: false,
        sections: {
          people: "none",
          businesses: "none",
          marketplace: "none",
          operations: "none",
          finance: "none",
          website: "none",
          support: "none",
        },
        services: [],
      },
    }));
    setFocusKey(key);
    setSaved(false);
  }
  function confirmDelete(roleKey: string) {
    setDraft((current) => {
      const next = { ...current };
      delete next[roleKey];
      return next;
    });
    setPendingDelete(null);
    setSaved(false);
  }
  function resetDefaults() {
    setDraft(buildRolesDraft({}));
    setSaved(false);
  }
  async function save() {
    const cleaned: Record<string, RoleConfig> = {};
    for (const [key, role] of Object.entries(draft)) {
      cleaned[key] = { ...role, label: role.label.trim() || "Untitled role" };
    }
    if (previewMode) {
      setDraft(cleaned);
      setSaved(true);
      return;
    }
    await setDoc(doc(db, "platformConfig", "permissions"), {
      roles: cleaned,
      updatedAt: serverTimestamp(),
      updatedBy: currentUserId,
    });
    setSaved(true);
  }

  const roleKeys = Object.keys(draft);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("access");

  return (
    <div className="stack">
      <SectionIntro
        title="Settings"
        description="Configure how the console works. Pick a group below - each one holds the settings that answer the same question."
        stats={[
          ["Roles", String(roleKeys.length + 1)],
          ["Services", String(PLATFORM_SERVICES.length)],
          ["Status", saved ? "Saved" : "Unsaved"],
        ]}
      />

      <div
        className="service-segments"
        role="tablist"
        aria-label="Settings groups"
      >
        {settingsSections.map((entry) => (
          <button
            key={entry.id}
            aria-selected={settingsSection === entry.id}
            className={`segment ${settingsSection === entry.id ? "active" : ""}`}
            onClick={() => setSettingsSection(entry.id)}
            role="tab"
            type="button"
          >
            <span>{entry.label}</span>
            <small>{entry.hint}</small>
          </button>
        ))}
      </div>

      {settingsSection === "access" && (
      <Panel
        title="Roles & permissions"
        icon={<Shield size={18} />}
        action={
          <div className="panel-tools">
            <button
              className="secondary-button"
              type="button"
              onClick={addRole}
            >
              <Check size={15} />
              Add role
            </button>
            <button
              className="ghost-button"
              type="button"
              onClick={resetDefaults}
            >
              <RefreshCw size={15} />
              Reset
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={saved}
              onClick={() =>
                runAction("Roles & permissions saved", save, {
                  confirm:
                    "Save role and permission changes? Admin access may change immediately.",
                  confirmFr:
                    "Enregistrer les changements de rôles et d’autorisations ? L’accès admin peut changer immédiatement.",
                })
              }
            >
              {saved ? "Saved" : "Save changes"}
            </button>
          </div>
        }
      >
        <div className="info-band">
          <strong>Super admin</strong> always has full access. For every other
          role, set each section to <b>None</b>, <b>View</b>, or <b>Manage</b>,
          and optionally limit it to specific services. Add as many roles as you
          need.
        </div>
        <div className="role-card-grid">
          {roleKeys.map((roleKey) => {
            const role = draft[roleKey];
            if (pendingDelete === roleKey) {
              return (
                <article className="role-card confirming" key={roleKey}>
                  <div className="role-delete-confirm">
                    <strong>Delete “{role.label || "this role"}”?</strong>
                    <p>
                      Admins assigned to it keep dashboard-only access until you
                      reassign them.
                    </p>
                    <div className="role-delete-actions">
                      <button
                        className="ghost-button"
                        type="button"
                        onClick={() => setPendingDelete(null)}
                      >
                        Cancel
                      </button>
                      <button
                        className="danger-button"
                        type="button"
                        onClick={() => confirmDelete(roleKey)}
                      >
                        <X size={15} />
                        Delete role
                      </button>
                    </div>
                  </div>
                </article>
              );
            }
            return (
              <article className="role-card" key={roleKey}>
                <header className="role-card-head">
                  {role.builtIn ? (
                    <div className="role-title">
                      <strong>{role.label}</strong>
                      <span className="builtin-badge">Built-in</span>
                    </div>
                  ) : (
                    <input
                      ref={roleKey === focusKey ? newRoleInputRef : undefined}
                      className="role-name-input"
                      value={role.label}
                      placeholder="Role name"
                      onChange={(event) =>
                        setLabel(roleKey, event.target.value)
                      }
                      onFocus={(event) => event.target.select()}
                      aria-label="Role name"
                    />
                  )}
                  {!role.builtIn && (
                    <button
                      className="icon-danger"
                      type="button"
                      title="Delete role"
                      onClick={() => setPendingDelete(roleKey)}
                    >
                      <X size={15} />
                    </button>
                  )}
                </header>

                <div className="role-sections">
                  {SETTINGS_SECTION_ROWS.map((row) => (
                    <div className="role-section-row" key={row.key}>
                      <span>{row.label}</span>
                      <div className="level-toggle">
                        {row.levels.map((level) => (
                          <button
                            key={level}
                            type="button"
                            className={`level-${level} ${(role.sections[row.key] ?? "none") === level ? "active" : ""}`}
                            onClick={() => setSection(roleKey, row.key, level)}
                          >
                            {level === "none"
                              ? "None"
                              : level === "view"
                                ? "View"
                                : "Manage"}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="role-services">
                  <span className="role-services-label">
                    Limited to services{" "}
                    <small>
                      {role.services.length ? "" : "(all services)"}
                    </small>
                  </span>
                  <div className="service-checks">
                    {[
                      ...PLATFORM_SERVICES,
                      ...(role.services.includes(RETIRED_PLATFORM_SERVICE.id)
                        ? [RETIRED_PLATFORM_SERVICE]
                        : []),
                    ].map((service) => (
                      <label
                        key={service.id}
                        className={
                          role.services.includes(service.id) ? "on" : ""
                        }
                      >
                        <input
                          type="checkbox"
                          checked={role.services.includes(service.id)}
                          onChange={() => toggleService(roleKey, service.id)}
                        />
                        {service.label}
                      </label>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </Panel>
      )}

      <MoreSettings
        section={settingsSection}
        businesses={businesses}
        currentUserId={currentUserId}
        notificationDeliveries={notificationDeliveries}
        notificationDeliveriesError={notificationDeliveriesError}
        notificationDeliveriesLoading={notificationDeliveriesLoading}
        pricing={pricing}
        previewMode={previewMode}
        profile={profile}
        onProfileUpdated={onProfileUpdated}
        runAction={runAction}
      />
    </div>
  );
}

const GENERAL_DEFAULTS = {
  features: {
    sharedBarrelsEnabled: false,
  },
  branding: {
    platformName: "Laawol Digital",
    tagline: "Trusted services from registered businesses",
    supportEmail: "legal@laawoldigital.com",
    supportPhone: "",
    whatsapp: "",
    address: "",
  },
  applications: {
    requireDocuments: true,
    requirePhone: true,
    requireAddress: false,
    requireService: true,
    autoApprove: false,
  },
  notifications: {
    pushEnabled: true,
    emailEnabled: true,
    smsEnabled: false,
    emailProvider: "none",
    smsProvider: "none",
    purchaseStatus: true,
    shipmentStatus: true,
    refundDecision: true,
    newApplication: true,
    businessLifecycle: true,
    verificationDocuments: true,
    supportMessages: true,
    supportEscalations: true,
    supportCaseUpdates: true,
    notifyAdmins: true,
  },
};

type GeneralSettings = typeof GENERAL_DEFAULTS;

const PLATFORM_FEE_KEYS = [
  "platformFeePct",
  "barrelPlatformFeePct",
  "sharedBarrelPlatformFeePct",
  "freightPlatformFeePct",
  "parkingPlatformFeePct",
  "carDepositPlatformFeePct",
  "carPurchasePlatformFeePct",
  "holdExtensionPlatformFeePct",
];

function percentInputFromRate(value: unknown) {
  const rate = Number(value ?? 0.1);
  const percent = Number.isFinite(rate) && rate >= 0 ? rate * 100 : 10;
  return String(Math.round(percent * 100) / 100);
}

function rateFromPercentInput(value: string) {
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent <= 0 || percent >= 100) {
    throw new Error("Enter a platform fee greater than 0 and less than 100.");
  }
  return Math.round(percent * 10000) / 1000000;
}

function percentLabelFromRate(value: unknown) {
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0) return "";
  return `${Math.round(rate * 10000) / 100}%`;
}

// Which of the three levels in functions/platform_fees.js decided a rate. An
// admin who cannot see the level will "fix" a rate at the wrong one, so the
// per-service editor labels every row with it.
const PLATFORM_FEE_SOURCE_LABELS: Record<PlatformFeeSource, string> = {
  business_service: "Service override",
  business: "Business rate",
  platform: "Platform default",
};

const PLATFORM_FEE_SOURCE_CLASSES: Record<PlatformFeeSource, string> = {
  business_service: "commission-override",
  business: "commission-status",
  platform: "commission-default",
};

function businessCommissionRate(business: FirestoreRow) {
  const rate = Number(
    business.platformFeePct ?? business.platformCommissionPct,
  );
  return Number.isFinite(rate) && rate >= 0 && rate < 1 ? rate : null;
}

// Must match functions/index.js's STRIPE_FEE_MODE_BUSINESS_ABSORBS /
// STRIPE_FEE_MODE_PLATFORM_ABSORBS exactly - this is the same
// businesses/{id}.stripeFeeMode field the backend reads to decide whether a
// payment is a plain platform-owned charge (platform absorbs Stripe's own
// processing fee, then transfers the business its net payout) or a direct
// charge on the business's own connected account (the business absorbs
// Stripe's fee; only the platform's cut is auto-routed to the platform).
const STRIPE_FEE_MODE_BUSINESS_ABSORBS = "business_absorbs_processing_fee";
const STRIPE_FEE_MODE_PLATFORM_ABSORBS = "platform_absorbs_processing_fee";

function businessStripeFeeMode(business: FirestoreRow) {
  return business.stripeFeeMode === STRIPE_FEE_MODE_BUSINESS_ABSORBS ?
    STRIPE_FEE_MODE_BUSINESS_ABSORBS :
    STRIPE_FEE_MODE_PLATFORM_ABSORBS;
}

function businessSearchText(business: FirestoreRow) {
  return [
    business.id,
    business.name,
    business.businessName,
    business.email,
    business.phone,
    business.city,
    business.state,
  ]
    .map((value) => text(value, "").toLowerCase())
    .join(" ");
}

function mergeGeneral(
  data: Record<string, unknown> | undefined,
): GeneralSettings {
  const d = data ?? {};
  return {
    features: {
      ...GENERAL_DEFAULTS.features,
      ...((d.features as object) ?? {}),
    },
    branding: {
      ...GENERAL_DEFAULTS.branding,
      ...((d.branding as object) ?? {}),
    },
    applications: {
      ...GENERAL_DEFAULTS.applications,
      ...((d.applications as object) ?? {}),
    },
    notifications: {
      ...GENERAL_DEFAULTS.notifications,
      ...((d.notifications as object) ?? {}),
    },
  };
}

/**
 * Settings used to be one continuous scroll of eleven unrelated panels -
 * roles, rates, branding, notifications - about 1,700 lines of it, with the
 * permissions matrix alone tall enough that everything after it was below a
 * wall. Nothing here changes what any setting does; it groups them by the
 * question being answered so one is in view at a time and new settings have an
 * obvious home instead of the bottom of the page.
 */
type SettingsSection = "access" | "money" | "platform" | "notifications";

const settingsSections: Array<{
  id: SettingsSection;
  label: string;
  hint: string;
}> = [
  {id: "access", label: "Roles & access", hint: "Who can do what"},
  {id: "money", label: "Fees & commission", hint: "What the platform takes"},
  {id: "platform", label: "Platform", hint: "Branding, features, applications"},
  {id: "notifications", label: "Notifications", hint: "Delivery and preferences"},
];

// One switch for every business (docs/HIDE_BARREL_PRICES.md): super admins
// only, here and in the rules.
function BarrelPricesSetting({
  previewMode,
  runAction,
}: {
  previewMode: boolean;
  runAction: ActionRunner;
}) {
  const { barrels, names } = useBarrelPriceSwitch(previewMode);
  return (
    <Panel title="What customers see before they send" icon={<Package size={18} />}>
      <div className="hidden-switches">
        <h3>Barrel prices</h3>
        <p className="panel-lede">
          When hidden, customers still choose a barrel. They see the price after
          they send the request, and accept it. This is for all businesses.
        </p>
        <HiddenSwitch
          label="Barrel prices"
          onSave={previewMode ? undefined : saveBarrelPricesHidden}
          runAction={runAction}
          state={barrels}
          words={barrelPriceSwitchWords(barrels === "hidden")}
        />
        <h3>Company names</h3>
        <p className="panel-lede">
          When hidden, guests do not choose a company. Their request goes to
          every company that can take it, and they see the ones that send a
          price. Customers signed in to an account still see the companies and
          choose.
        </p>
        <HiddenSwitch
          label="Company names"
          onSave={previewMode ? undefined : saveBusinessNamesHidden}
          runAction={runAction}
          state={names}
          words={businessNameSwitchWords(names === "hidden")}
        />
      </div>
    </Panel>
  );
}

/** One of the two switches: what it says now, and its one button. */
function HiddenSwitch({
  label,
  onSave,
  runAction,
  state,
  words,
}: {
  label: string;
  onSave?: (hidden: boolean) => Promise<void>;
  runAction: ActionRunner;
  state: BarrelPriceSwitchState;
  words: BarrelPriceSwitchWords;
}) {
  const known = state === "hidden" || state === "shown";
  return (
    <div className="inventory-service-switch" role="group" aria-label={label}>
      <span
        className={`status-pill compact ${state === "failed" ? "warning" : state === "shown" ? "ok" : "muted"}`}
        role="status"
      >
        {known
          ? words.state
          : state === "failed"
            ? "Could not load this setting. Reload the page."
            : "Loading settings…"}
      </span>
      <button
        className="secondary-button"
        disabled={!known}
        onClick={() =>
          runAction(words.done, async () => onSave?.(state !== "hidden"), {
            confirm: words.confirm,
            confirmFr: words.confirmFr,
          })
        }
        type="button"
      >
        {words.button}
      </button>
    </div>
  );
}

function MoreSettings({
  businesses,
  currentUserId,
  notificationDeliveries,
  notificationDeliveriesError,
  notificationDeliveriesLoading,
  pricing,
  previewMode,
  profile,
  onProfileUpdated,
  runAction,
  section,
}: {
  businesses: FirestoreRow[];
  currentUserId: string;
  notificationDeliveries: FirestoreRow[];
  notificationDeliveriesError: string;
  notificationDeliveriesLoading: boolean;
  pricing: FirestoreRow[];
  previewMode: boolean;
  profile: UserProfile | null;
  onProfileUpdated: (profile: UserProfile | null) => void;
  runAction: ActionRunner;
  section: SettingsSection;
}) {
  const [draft, setDraft] = useState<GeneralSettings>(() =>
    mergeGeneral(undefined),
  );
  const [platformFeeDraft, setPlatformFeeDraft] = useState("10");
  const [businessFeeDraft, setBusinessFeeDraft] = useState("10");
  const [feeModeDraft, setFeeModeDraft] = useState(
    STRIPE_FEE_MODE_PLATFORM_ABSORBS,
  );
  const [businessFeeSearch, setBusinessFeeSearch] = useState("");
  // Subscription billing plan (flat monthly fee vs per-transaction commission).
  const [billingModeDraft, setBillingModeDraft] =
    useState<BillingMode>("commission");
  const [billingFeeDraft, setBillingFeeDraft] = useState("");
  const [serviceFeeBusinessId, setServiceFeeBusinessId] = useState("");
  const [serviceFeeDrafts, setServiceFeeDrafts] = useState<
    Record<string, string>
  >({});
  const [deliverySearch, setDeliverySearch] = useState("");
  const [deliveryStatusFilter, setDeliveryStatusFilter] =
    useState("action_needed");
  const [selectedBusinessIds, setSelectedBusinessIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const serviceFees = useMemo(
    () => pricing.find((row) => row.id === "serviceFees") ?? null,
    [pricing],
  );
  const defaultPlatformFeeLabel =
    percentLabelFromRate(serviceFees?.platformFeePct) || "10%";
  const eligibleBusinesses = useMemo(
    () => businesses.filter((business) => business._inferred !== true),
    [businesses],
  );
  const filteredBusinesses = useMemo(() => {
    const needle = businessFeeSearch.trim().toLowerCase();
    if (!needle) return eligibleBusinesses;
    return eligibleBusinesses.filter((business) =>
      businessSearchText(business).includes(needle),
    );
  }, [businessFeeSearch, eligibleBusinesses]);
  const selectedSet = useMemo(
    () => new Set(selectedBusinessIds),
    [selectedBusinessIds],
  );
  const selectedBusinesses = useMemo(
    () => eligibleBusinesses.filter((business) => selectedSet.has(business.id)),
    [eligibleBusinesses, selectedSet],
  );
  const serviceFeeBusiness = useMemo(
    () =>
      eligibleBusinesses.find(
        (business) => business.id === serviceFeeBusinessId,
      ) ?? null,
    [eligibleBusinesses, serviceFeeBusinessId],
  );
  const serviceFeeBusinessOptions = useMemo(
    () =>
      eligibleBusinesses.map((business) => ({
        value: business.id,
        label: text(business.name ?? business.businessName, business.id),
        keywords: businessSearchText(business),
      })),
    [eligibleBusinesses],
  );
  const sortedDeliveryRows = useMemo(
    () =>
      [...notificationDeliveries].sort(
        (a, b) =>
      (asDate(b.createdAt)?.getTime() ?? 0) -
        (asDate(a.createdAt)?.getTime() ?? 0),
    ),
    [notificationDeliveries],
  );
  const filteredDeliveryRows = useMemo(() => {
    const needle = deliverySearch.trim().toLowerCase();
    return sortedDeliveryRows.filter((row) => {
      const status = rowStatus(row);
      const statusMatches =
        deliveryStatusFilter === "all" ||
        (deliveryStatusFilter === "action_needed"
          ? deliveryNeedsAttention(row)
          : status === deliveryStatusFilter);
      const searchMatches = !needle || deliverySearchText(row).includes(needle);
      return statusMatches && searchMatches;
    });
  }, [deliverySearch, deliveryStatusFilter, sortedDeliveryRows]);
  const attentionDeliveryCount = useMemo(
    () => sortedDeliveryRows.filter(deliveryNeedsAttention).length,
    [sortedDeliveryRows],
  );
  const emailProviderReady =
    draft.notifications.emailEnabled &&
    draft.notifications.emailProvider === "firebaseTriggerEmail";
  const smsProviderReady =
    draft.notifications.smsEnabled &&
    draft.notifications.smsProvider === "firestoreSmsQueue";

  useEffect(() => {
    let active = true;
    if (previewMode) {
      setDraft(mergeGeneral(undefined));
      setLoaded(true);
      return () => {
        active = false;
      };
    }
    Promise.all([
      getDoc(doc(db, "platformConfig", "general")),
      getDoc(doc(db, "appConfig", "client")),
    ])
      .then(([generalSnap, featuresSnap]) => {
        if (active) {
          setDraft(
            mergeGeneral({
              ...(generalSnap.exists() ? generalSnap.data() : {}),
              features: featuresSnap.exists() ? featuresSnap.data() : {},
            }),
          );
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [previewMode]);

  useEffect(() => {
    setPlatformFeeDraft(percentInputFromRate(serviceFees?.platformFeePct));
  }, [serviceFees]);

  // What is STORED for each service on the selected business, as percent-input
  // strings ("" when the business has no override of its own). It is joined
  // into one signature rather than depended on as an object so that a live
  // snapshot touching an unrelated field on the business does not wipe what
  // the admin is halfway through typing; the values are decimal strings or
  // empty, so "|" can never appear inside one.
  const serviceFeeStoredSignature = useMemo(
    () =>
      SERVICE_FEE_KEYS.map((key) => {
        const stored = storedServiceFeeRate(serviceFeeBusiness, key);
        return stored === null ? "" : percentInputFromRate(stored);
      }).join("|"),
    [serviceFeeBusiness],
  );

  useEffect(() => {
    const values = serviceFeeStoredSignature.split("|");
    setServiceFeeDrafts(
      Object.fromEntries(
        SERVICE_FEE_KEYS.map((key, index) => [key, values[index] ?? ""]),
      ),
    );
  }, [serviceFeeBusinessId, serviceFeeStoredSignature]);

  useEffect(() => {
    setSelectedBusinessIds((current) => {
      const valid = new Set(eligibleBusinesses.map((business) => business.id));
      return current.filter((id) => valid.has(id));
    });
  }, [eligibleBusinesses]);

  function setFeatures(key: string, value: boolean) {
    setDraft((d) => ({ ...d, features: { ...d.features, [key]: value } }));
  }
  function setBranding(key: string, value: string) {
    setDraft((d) => ({ ...d, branding: { ...d.branding, [key]: value } }));
  }
  function setApplications(key: string, value: boolean) {
    setDraft((d) => ({
      ...d,
      applications: { ...d.applications, [key]: value },
    }));
  }
  function setNotifications(key: string, value: unknown) {
    setDraft((d) => ({
      ...d,
      notifications: { ...d.notifications, [key]: value },
    }));
  }

  async function saveSection(section: keyof GeneralSettings) {
    if (previewMode) return;
    // Feature flags are written to appConfig/client (not platformConfig/general)
    // because that document already has a public "allow read: if true" rule
    // (firestore.rules) and is already fetched at startup by the Flutter app's
    // AppGateProvider — reusing it means customer/business web and the mobile
    // app can all read the flag with no rules change and no auth requirement.
    if (section === "features") {
      await setDoc(
        doc(db, "appConfig", "client"),
        {
          ...draft.features,
          updatedAt: serverTimestamp(),
          updatedBy: currentUserId,
        },
        { merge: true },
      );
      return;
    }
    await setDoc(
      doc(db, "platformConfig", "general"),
      {
        [section]: draft[section],
        updatedAt: serverTimestamp(),
        updatedBy: currentUserId,
      },
      { merge: true },
    );
  }

  async function savePlatformFee() {
    const rate = rateFromPercentInput(platformFeeDraft);
    if (previewMode) return;
    await setDoc(
      doc(db, "shipmentPricing", "serviceFees"),
      {
        ...Object.fromEntries(PLATFORM_FEE_KEYS.map((key) => [key, rate])),
        updatedAt: serverTimestamp(),
        updatedBy: currentUserId,
      },
      {merge: true},
    );
  }

  function toggleBusinessSelection(businessId: string) {
    setSelectedBusinessIds((current) =>
      current.includes(businessId)
        ? current.filter((id) => id !== businessId)
        : [...current, businessId],
    );
  }

  function selectBusinessRows(rows: FirestoreRow[]) {
    const ids = rows.map((business) => business.id);
    setSelectedBusinessIds((current) =>
      Array.from(new Set([...current, ...ids])),
    );
  }

  async function saveBusinessCommission(targets: FirestoreRow[]) {
    if (targets.length === 0) throw new Error("Select at least one business.");
    const rate = rateFromPercentInput(businessFeeDraft);
    if (previewMode) return;
    await Promise.all(
      targets.map((business) =>
      setDoc(
        doc(db, "businesses", business.id),
        {
          platformFeePct: rate,
          stripeFeeMode: feeModeDraft,
          platformFeeUpdatedAt: serverTimestamp(),
          platformFeeUpdatedBy: currentUserId,
        },
        {merge: true},
      ),
    ));
  }

  async function resetBusinessCommission(targets: FirestoreRow[]) {
    if (targets.length === 0) throw new Error("Select at least one business.");
    if (previewMode) return;
    await Promise.all(targets.map((business) =>
      updateDoc(doc(db, "businesses", business.id), {
        platformFeePct: deleteField(),
        platformCommissionPct: deleteField(),
        stripeFeeMode: deleteField(),
        platformFeeUpdatedAt: serverTimestamp(),
        platformFeeUpdatedBy: currentUserId,
      }),
    ));
  }

  // Business-wide billing plan: switch the business between per-transaction
  // commission and a flat monthly fee (whichever is smaller at month end).
  // Writes businesses/{id}.billingPlan and applies immediately (the payout
  // path reads it on the next charge).
  async function saveBusinessBillingPlan(targets: FirestoreRow[]) {
    if (targets.length === 0) throw new Error("Select at least one business.");
    const errors = validateBillingPlanDraft(billingModeDraft, billingFeeDraft);
    if (errors.length > 0) {
      throw new Error("Enter a monthly fee greater than $0.");
    }
    const plan = billingPlanPayload(billingModeDraft, billingFeeDraft);
    if (previewMode) return;
    await Promise.all(targets.map((business) =>
      setDoc(
        doc(db, "businesses", business.id),
        {
          billingPlan: plan,
          billingPlanUpdatedAt: serverTimestamp(),
          billingPlanUpdatedBy: currentUserId,
        },
        {merge: true},
      ),
    ));
  }

  async function resetBusinessBillingPlan(targets: FirestoreRow[]) {
    if (targets.length === 0) throw new Error("Select at least one business.");
    if (previewMode) return;
    await Promise.all(targets.map((business) =>
      updateDoc(doc(db, "businesses", business.id), {
        billingPlan: deleteField(),
        billingPlanUpdatedAt: serverTimestamp(),
        billingPlanUpdatedBy: currentUserId,
      }),
    ));
  }

  function setServiceFeeDraft(key: ServiceFeeKey, value: string) {
    setServiceFeeDrafts((current) => ({ ...current, [key]: value }));
  }

  // "Inherit" has to REMOVE the field. Writing 0 would not mean "inherit" - 0
  // is a real rate meaning the platform takes nothing - so this mirrors the
  // blanket-rate reset above and deletes it.
  async function clearBusinessServiceFee(
    business: FirestoreRow,
    key: ServiceFeeKey,
  ) {
    if (previewMode) return;
    await updateDoc(doc(db, "businesses", business.id), {
      [`${SERVICE_PLATFORM_FEE_FIELD}.${key}`]: deleteField(),
      platformFeeUpdatedAt: serverTimestamp(),
      platformFeeUpdatedBy: currentUserId,
    });
  }

  async function clearAllBusinessServiceFees(business: FirestoreRow) {
    if (previewMode) return;
    await updateDoc(doc(db, "businesses", business.id), {
      [SERVICE_PLATFORM_FEE_FIELD]: deleteField(),
      platformFeeUpdatedAt: serverTimestamp(),
      platformFeeUpdatedBy: currentUserId,
    });
  }

  async function saveBusinessServiceFee(
    business: FirestoreRow,
    key: ServiceFeeKey,
  ) {
    const edit = parseServiceFeePercent(serviceFeeDrafts[key] ?? "");
    // Refuse rather than store: the backend IGNORES an out-of-range rate and
    // falls through to the next level, so a silent save would look like it
    // worked and change nothing.
    if (!edit.ok) throw new Error(edit.error);
    if (edit.action === "clear") {
      await clearBusinessServiceFee(business, key);
      return;
    }
    if (previewMode) return;
    await setDoc(
      doc(db, "businesses", business.id),
      {
        [SERVICE_PLATFORM_FEE_FIELD]: { [key]: edit.rate },
        platformFeeUpdatedAt: serverTimestamp(),
        platformFeeUpdatedBy: currentUserId,
      },
      { merge: true },
    );
  }

  async function retryDelivery(row: FirestoreRow) {
    if (previewMode) return;
    await httpsCallable(functions, "retryNotificationDelivery")({
      deliveryId: row.id,
    });
  }

  async function sendNotificationTest(channel: "email" | "sms" | "push") {
    if (previewMode) return;
    await httpsCallable(functions, "sendTestNotificationDelivery")({
      channel,
    });
  }

  if (!loaded) {
    return (
      <Panel title="More settings" icon={<SlidersHorizontal size={18} />}>
        <EmptyState text="Loading settings…" />
      </Panel>
    );
  }

  return (
    <>
      {section === "platform" &&
        resolveAdminRoleKey(profile?.adminRole, previewMode) ===
          "superAdmin" && (
          <BarrelPricesSetting previewMode={previewMode} runAction={runAction} />
        )}

      {section === "platform" && (
      <Panel
        title="Feature availability"
        icon={<SlidersHorizontal size={18} />}
        action={
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction(
              "Feature availability saved",
              () => saveSection("features"),
              {
                confirm: "Save feature availability changes?",
                confirmFr:
                  "Enregistrer les changements de disponibilité des fonctionnalités ?",
              },
              )
            }
          >
            Save
          </button>
        }
      >
        <div className="toggle-list">
          <ToggleRow
            label="Shared barrel pools"
            hint="Lets customers post/join shared barrels and businesses manage pools, on web and mobile. Off hides the feature everywhere without removing any code or data."
            checked={draft.features.sharedBarrelsEnabled}
            onChange={(v) => setFeatures("sharedBarrelsEnabled", v)}
          />
        </div>
      </Panel>
      )}

      {section === "money" && (
      <Panel
        title="Platform transaction fee"
        icon={<BadgeDollarSign size={18} />}
        action={
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction("Platform fee saved", savePlatformFee, {
                confirm:
                  "Save the platform transaction fee? New checkout calculations may use this value.",
                confirmFr:
                  "Enregistrer les frais de transaction plateforme ? Les nouveaux paiements peuvent utiliser cette valeur.",
              })
            }
          >
            Save
          </button>
        }
      >
        <div className="settings-form narrow">
          <label>
            <span className="label-with-info">
              Platform fee (%)
              <FieldInfo label="what the platform fee does">
              <p>
                Your cut of every customer payment. A 10% fee on a $200 job
                keeps $20 and pays the business $180.
              </p>
              <p>
                Applies to every service unless a business or a service has its
                own rate. Changing it affects payments from now on, not ones
                already taken.
              </p>
              </FieldInfo>
            </span>
            <input
              inputMode="decimal"
              min="0.01"
              max="99.99"
              step="0.01"
              type="number"
              value={platformFeeDraft}
              onChange={(event) => setPlatformFeeDraft(event.target.value)}
              placeholder="10"
            />
          </label>
        </div>
      </Panel>
      )}

      {section === "money" && (
      <Panel
        title="Business commission overrides"
        icon={<Building2 size={18} />}
        action={
          <div className="panel-tools">
            <button
              className="secondary-button"
              type="button"
              onClick={() => selectBusinessRows(filteredBusinesses)}
            >
              Select results
            </button>
            <button
              className="ghost-button"
              type="button"
              onClick={() => setSelectedBusinessIds([])}
            >
              Clear
            </button>
          </div>
        }
      >
        <p className="panel-lede">
          Charge one business a different rate from everyone else. Default
          today is <b>{defaultPlatformFeeLabel}</b>.
          <FieldInfo label="how a business rate is chosen">
            <p>
              A business with its own rate uses it. Everyone else uses the
              platform default.
            </p>
            <p>
              A per-service rate, set below, beats both - so a business could
              pay 8% on most work and 5% on parking.
            </p>
          </FieldInfo>
        </p>
        <div className="commission-toolbar">
          <SearchBox
            value={businessFeeSearch}
            onChange={setBusinessFeeSearch}
            placeholder="Search businesses"
          />
          <label className="commission-rate-input">
            Commission (%)
            <input
              inputMode="decimal"
              min="0.01"
              max="99.99"
              step="0.01"
              type="number"
              value={businessFeeDraft}
              onChange={(event) => setBusinessFeeDraft(event.target.value)}
              placeholder="10"
            />
          </label>
          <label className="commission-rate-input">
            Who pays Stripe&apos;s fee?
            <select
              value={feeModeDraft}
              onChange={(event) => setFeeModeDraft(event.target.value)}
            >
              <option value={STRIPE_FEE_MODE_PLATFORM_ABSORBS}>
                Platform (default)
              </option>
              <option value={STRIPE_FEE_MODE_BUSINESS_ABSORBS}>
                Business
              </option>
            </select>
          </label>
        </div>
        <div className="info-band">
          <p>
            Platform (default): the business is paid net of the platform fee
            only. Stripe&apos;s own processing fee comes out of the
            platform&apos;s cut, not the business&apos;s payout.
          </p>
          <p>
            Business: the customer&apos;s payment goes directly to the
            business&apos;s own Stripe account. Stripe&apos;s processing fee
            is deducted from their balance, and only the platform fee is
            automatically routed to the platform. Requires the business to
            have finished Stripe Connect onboarding, otherwise this falls
            back to Platform automatically.
          </p>
        </div>
        <div className="info-band">
          <h4>Billing plan</h4>
          <div className="commission-rate-controls">
            <label className="commission-rate-input">
              Plan
              <select
                value={billingModeDraft}
                onChange={(event) =>
                  setBillingModeDraft(event.target.value as BillingMode)
                }
              >
                <option value="commission">
                  Per-transaction commission (default)
                </option>
                <option value="subscription">
                  Flat monthly fee — whichever is smaller
                </option>
              </select>
            </label>
            {billingModeDraft === "subscription" && (
              <label className="commission-rate-input">
                Monthly fee ($)
                <input
                  inputMode="decimal"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={billingFeeDraft}
                  onChange={(event) => setBillingFeeDraft(event.target.value)}
                  placeholder="50"
                />
              </label>
            )}
          </div>
          <p>
            On a flat monthly fee, Laawol absorbs Stripe&apos;s per-transaction
            fee and the business keeps 100% of every payout during the month.
            At month end the business is charged the smaller of its accrued
            cost (commission it would have paid + the Stripe fees Laawol
            absorbed) or the flat monthly fee, on its saved card. Applies to
            the whole business immediately.
          </p>
          <div className="commission-actions">
            <button
              className="primary-button"
              type="button"
              disabled={selectedBusinesses.length === 0}
              onClick={() =>
                runAction(
                  "Billing plan saved",
                  () => saveBusinessBillingPlan(selectedBusinesses),
                  {
                    confirm: `Set the billing plan for ${selectedBusinesses.length} selected business${selectedBusinesses.length === 1 ? "" : "es"}? It applies immediately.`,
                  },
                )
              }
            >
              <span>Set plan</span>
              <span>({selectedBusinesses.length})</span>
            </button>
            <button
              className="ghost-button"
              type="button"
              disabled={selectedBusinesses.length === 0}
              onClick={() =>
                runAction(
                  "Billing plan reset to commission",
                  () => resetBusinessBillingPlan(selectedBusinesses),
                  {
                    confirm: `Reset ${selectedBusinesses.length} business${selectedBusinesses.length === 1 ? "" : "es"} to per-transaction commission?`,
                  },
                )
              }
            >
              Reset to commission
            </button>
          </div>
        </div>
        <div className="commission-actions">
          <button
            className="primary-button"
            type="button"
            disabled={selectedBusinesses.length === 0}
            onClick={() =>
              runAction(
                "Business commissions saved",
                () => saveBusinessCommission(selectedBusinesses),
                {
                  confirm: `Set commission override for ${selectedBusinesses.length} selected business${selectedBusinesses.length === 1 ? "" : "es"}?`,
                  confirmFr: `Définir la commission spécifique pour ${selectedBusinesses.length} entreprise${selectedBusinesses.length === 1 ? "" : "s"} sélectionnée${selectedBusinesses.length === 1 ? "" : "s"} ?`,
                },
              )
            }
          >
            <span>Set selected</span>
            <span>({selectedBusinesses.length})</span>
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={eligibleBusinesses.length === 0}
            onClick={() =>
              runAction(
                "All business commissions saved",
                () => saveBusinessCommission(eligibleBusinesses),
                {
                  confirm: `Set commission override for all ${eligibleBusinesses.length} eligible businesses?`,
                  confirmFr: `Définir la commission spécifique pour les ${eligibleBusinesses.length} entreprises admissibles ?`,
                },
              )
            }
          >
            Set all businesses
          </button>
          <button
            className="ghost-button"
            type="button"
            disabled={selectedBusinesses.length === 0}
            onClick={() =>
              runAction(
                "Business commissions reset",
                () => resetBusinessCommission(selectedBusinesses),
                {
                  confirm: `Reset commission override for ${selectedBusinesses.length} selected business${selectedBusinesses.length === 1 ? "" : "es"}?`,
                  confirmFr: `Réinitialiser la commission spécifique pour ${selectedBusinesses.length} entreprise${selectedBusinesses.length === 1 ? "" : "s"} sélectionnée${selectedBusinesses.length === 1 ? "" : "s"} ?`,
                },
              )
            }
          >
            Use default for selected
          </button>
        </div>
        <div className="commission-list">
          {filteredBusinesses.slice(0, 80).map((business) => {
            const overrideRate = businessCommissionRate(business);
            const checked = selectedSet.has(business.id);
            return (
              <label
                className={`commission-row ${checked ? "selected" : ""}`}
                key={business.id}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleBusinessSelection(business.id)}
                />
                <span className="commission-business">
                  <b>
                    {text(business.name ?? business.businessName, business.id)}
                  </b>
                  <small>{text(business.email, business.id)}</small>
                </span>
                <span className="commission-status">
                  {statusLabels[
                    rowStatus(business) as keyof typeof statusLabels
                  ] ?? rowStatus(business)}
                </span>
                <span
                  className={
                    overrideRate === null
                      ? "commission-default"
                      : "commission-override"
                  }
                >
                  {overrideRate === null ? (
                        <>
                          <span>Default</span> {defaultPlatformFeeLabel}
                        </>
                  ) : (
                    percentLabelFromRate(overrideRate)
                  )}
                </span>
                <span
                  className={
                    businessStripeFeeMode(business) ===
                    STRIPE_FEE_MODE_BUSINESS_ABSORBS
                      ? "commission-override"
                      : "commission-default"
                  }
                >
                  {businessStripeFeeMode(business) ===
                  STRIPE_FEE_MODE_BUSINESS_ABSORBS ? (
                    "Business pays Stripe fee"
                  ) : (
                    <>
                      <span>Default</span> Platform pays Stripe fee
                    </>
                  )}
                </span>
              </label>
            );
          })}
          {filteredBusinesses.length > 80 && (
            <div className="commission-more">
              <span>Showing</span> <b>80</b>/<b>{filteredBusinesses.length}</b>.{" "}
              <span>Search to narrow the list.</span>
            </div>
          )}
          {filteredBusinesses.length === 0 && (
            <EmptyState
              text={
                eligibleBusinesses.length === 0
                  ? "No businesses loaded"
                  : "No businesses match this search."
              }
            />
          )}
        </div>
      </Panel>
      )}

      {section === "money" && (
      <Panel
        title="Per-service commission overrides"
        icon={<BadgeDollarSign size={18} />}
        action={
          <button
            className="ghost-button"
            type="button"
            disabled={!serviceFeeBusiness}
            onClick={() =>
              serviceFeeBusiness &&
              runAction(
                "Per-service commissions cleared",
                () => clearAllBusinessServiceFees(serviceFeeBusiness),
                {
                  confirm: `Remove every per-service commission for ${text(serviceFeeBusiness.name ?? serviceFeeBusiness.businessName, serviceFeeBusiness.id)}?`,
                  confirmFr: `Supprimer toutes les commissions par service pour ${text(serviceFeeBusiness.name ?? serviceFeeBusiness.businessName, serviceFeeBusiness.id)} ?`,
                },
              )
            }
          >
            Inherit every service
          </button>
        }
      >
        <p className="panel-lede">
          Charge a different rate for one service. Leave a box empty to use the
          business&apos;s usual rate. Default today is{" "}
          <b>{defaultPlatformFeeLabel}</b>.
          <FieldInfo label="how per-service rates work">
            <p>
              A rate here applies to that service only. Everything else keeps
              the business&apos;s usual rate.
            </p>
            <p>
              Empty is not the same as zero. Empty means &quot;use the usual
              rate&quot;; <b>0% means you take nothing</b> on that service.
            </p>
          </FieldInfo>
        </p>
        <div className="commission-toolbar">
          <SearchableSelect
            emptyMessage="No businesses match your search."
            label="Business"
            listLabel="Business options"
            onChange={setServiceFeeBusinessId}
            options={serviceFeeBusinessOptions}
            placeholder="Search or choose a business"
            value={serviceFeeBusinessId}
          />
        </div>
        {!serviceFeeBusiness ? (
          <EmptyState text="Select a business to review and edit its per-service commissions." />
        ) : (
          <div className="service-fee-list">
            <div className="service-fee-head">
              <span>Service</span>
              <span>Effective rate</span>
              <span>In force</span>
              <span>Override (%)</span>
              <span />
            </div>
            {SERVICE_FEE_KEYS.map((key) => {
              // Exactly what functions/platform_fees.js will decide for this
              // business and service, and which of the three levels decided
              // it.
              const resolved = resolveServiceFeeForKey(
                serviceFees,
                serviceFeeBusiness,
                key,
              );
              const inheritedFrom =
                resolved.source === "business_service" && resolved.key !== key
                  ? SERVICE_FEE_LABELS[resolved.key as ServiceFeeKey]
                  : "";
              const hasOverride = hasStoredServiceFeeOverride(
                serviceFeeBusiness,
                key,
              );
              const serviceLabel = SERVICE_FEE_LABELS[key];
              return (
                <div className="service-fee-row" key={key}>
                  <span className="service-fee-name">
                    <b>{serviceLabel}</b>
                    {inheritedFrom ? (
                      <small>
                        <span>Inherited from</span> {inheritedFrom}
                      </small>
                    ) : null}
                  </span>
                  <b className="service-fee-rate">
                    {percentLabelFromRate(resolved.pct)}
                  </b>
                  <span className={PLATFORM_FEE_SOURCE_CLASSES[resolved.source]}>
                    {PLATFORM_FEE_SOURCE_LABELS[resolved.source]}
                  </span>
                  <input
                    aria-label={`${serviceLabel} commission override percent`}
                    className="service-fee-input"
                    inputMode="decimal"
                    min="0"
                    max="99.99"
                    step="0.01"
                    type="number"
                    value={serviceFeeDrafts[key] ?? ""}
                    onChange={(event) =>
                      setServiceFeeDraft(key, event.target.value)
                    }
                    placeholder="Inherit"
                  />
                  <span className="service-fee-actions">
                    <button
                      className="primary-button compact"
                      type="button"
                      onClick={() =>
                        runAction(
                          "Service commission saved",
                          () => saveBusinessServiceFee(serviceFeeBusiness, key),
                          {
                            confirm: `Save the ${serviceLabel} commission for ${text(serviceFeeBusiness.name ?? serviceFeeBusiness.businessName, serviceFeeBusiness.id)}?`,
                            confirmFr: `Enregistrer la commission ${serviceLabel} pour ${text(serviceFeeBusiness.name ?? serviceFeeBusiness.businessName, serviceFeeBusiness.id)} ?`,
                          },
                        )
                      }
                    >
                      Save
                    </button>
                    <button
                      className="ghost-button compact"
                      type="button"
                      disabled={!hasOverride}
                      onClick={() =>
                        runAction(
                          "Service commission cleared",
                          () => clearBusinessServiceFee(serviceFeeBusiness, key),
                          {
                            confirm: `Remove the ${serviceLabel} commission override for ${text(serviceFeeBusiness.name ?? serviceFeeBusiness.businessName, serviceFeeBusiness.id)}?`,
                            confirmFr: `Supprimer la commission spécifique ${serviceLabel} pour ${text(serviceFeeBusiness.name ?? serviceFeeBusiness.businessName, serviceFeeBusiness.id)} ?`,
                          },
                        )
                      }
                    >
                      Inherit
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      )}

      {section === "platform" && (
      <Panel
        title="Internal platform branding"
        icon={<Store size={18} />}
        action={
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction("Branding saved", () => saveSection("branding"), {
                confirm: "Save internal platform branding changes?",
                confirmFr:
                  "Enregistrer les changements d’image de marque interne ?",
              })
            }
          >
            Save
          </button>
        }
      >
        <div className="info-band">
          These settings stay in the admin and app configuration. Public website
          copy and marketing contact details are managed from Website.
        </div>
        <div className="settings-form">
          <label>
            Platform name
            <input
              value={draft.branding.platformName}
              onChange={(e) => setBranding("platformName", e.target.value)}
            />
          </label>
          <label>
            Tagline
            <input
              value={draft.branding.tagline}
              onChange={(e) => setBranding("tagline", e.target.value)}
            />
          </label>
          <label>
            Support email
            <input
              type="email"
              value={draft.branding.supportEmail}
              onChange={(e) => setBranding("supportEmail", e.target.value)}
            />
          </label>
          <label>
            Support phone
            <input
              value={draft.branding.supportPhone}
              onChange={(e) => setBranding("supportPhone", e.target.value)}
            />
          </label>
          <label>
            WhatsApp
            <input
              value={draft.branding.whatsapp}
              onChange={(e) => setBranding("whatsapp", e.target.value)}
            />
          </label>
          <label>
            Address
            <input
              value={draft.branding.address}
              onChange={(e) => setBranding("address", e.target.value)}
            />
          </label>
        </div>
      </Panel>
      )}

      {section === "platform" && (
      <Panel
        title="Business application requirements"
        icon={<Building2 size={18} />}
        action={
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction(
              "Application rules saved",
              () => saveSection("applications"),
              {
                  confirm: "Save business application rule changes?",
                confirmFr:
                  "Enregistrer les changements des règles de candidature entreprise ?",
              },
              )
            }
          >
            Save
          </button>
        }
      >
        <div className="toggle-list">
          <ToggleRow
            label="Require business documents"
            hint="Applicants must upload verification documents"
            checked={draft.applications.requireDocuments}
            onChange={(v) => setApplications("requireDocuments", v)}
          />
          <ToggleRow
            label="Require phone number"
            checked={draft.applications.requirePhone}
            onChange={(v) => setApplications("requirePhone", v)}
          />
          <ToggleRow
            label="Require business address"
            checked={draft.applications.requireAddress}
            onChange={(v) => setApplications("requireAddress", v)}
          />
          <ToggleRow
            label="Require at least one service"
            checked={draft.applications.requireService}
            onChange={(v) => setApplications("requireService", v)}
          />
          <ToggleRow
            label="Auto-approve new businesses"
            hint="Skip manual review (not recommended)"
            checked={draft.applications.autoApprove}
            onChange={(v) => setApplications("autoApprove", v)}
          />
        </div>
      </Panel>
      )}

      {section === "notifications" && (
        <MyAlertsPanel
          profile={profile}
          previewMode={previewMode}
          onProfileUpdated={onProfileUpdated}
          runAction={runAction}
          // Settings is the super admin's, who answers support.
          canSupport
        />
      )}

      {section === "notifications" && (
      <Panel
        title="Notifications & email preferences"
        icon={<Send size={18} />}
        action={
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction(
              "Notification preferences saved",
              () => saveSection("notifications"),
              {
                confirm:
                  "Save platform notification settings? Email and SMS routing may change.",
                confirmFr:
                  "Enregistrer les paramètres de notification plateforme ? L’acheminement email et SMS peut changer.",
              },
              )
            }
          >
            Save
          </button>
        }
      >
        <div className="settings-form narrow">
          <label>
            Email sender provider
            <select
              value={draft.notifications.emailProvider}
              onChange={(e) =>
                setNotifications("emailProvider", e.target.value)
              }
            >
              <option value="none">No email sender connected</option>
              <option value="firebaseTriggerEmail">
                Firebase Trigger Email extension
              </option>
            </select>
            <small>
              Use the Firebase provider only after the extension is installed
              and configured.
            </small>
          </label>
          <label>
            SMS sender provider
            <select
              value={draft.notifications.smsProvider}
              onChange={(e) => setNotifications("smsProvider", e.target.value)}
            >
              <option value="none">No SMS sender connected</option>
              <option value="firestoreSmsQueue">Firestore SMS queue</option>
            </select>
            <small>
              Use the queue provider only after an SMS worker or extension is
              connected.
            </small>
          </label>
        </div>
        <div className="provider-setup-grid">
          <article className="provider-setup-card">
            <header>
              <span
                className={`status-pill compact ${emailProviderReady ? "good" : "warning"}`}
              >
                {emailProviderReady ? "Ready to test" : "Setup needed"}
              </span>
              <strong>Email provider</strong>
            </header>
            <p>
              Firebase Trigger Email must be installed with the Firestore
              collection set to mail and valid SMTP credentials.
            </p>
            <div className="provider-setup-actions">
              <a
                className="secondary-button compact"
                href={firebaseConsoleUrl("extensions")}
                rel="noreferrer"
                target="_blank"
              >
                <ArrowUpRight size={15} />
                Open Firebase Extensions
              </a>
              <a
                className="ghost-button compact"
                href="https://firebase.google.com/docs/extensions/official/firestore-send-email"
                rel="noreferrer"
                target="_blank"
              >
                Setup guide
              </a>
              <button
                className="primary-button compact"
                disabled={!emailProviderReady}
                type="button"
                onClick={() =>
                  runAction("Email test queued", () =>
                    sendNotificationTest("email"),
                  )
                }
              >
                <Send size={15} />
                Send email test
              </button>
            </div>
          </article>
          <article className="provider-setup-card">
            <header>
              <span
                className={`status-pill compact ${smsProviderReady ? "good" : "warning"}`}
              >
                {smsProviderReady ? "Ready to test" : "Setup needed"}
              </span>
              <strong>SMS provider</strong>
            </header>
            <p>
              A Firestore SMS worker must process smsMessages records and write
              delivery status back to each record.
            </p>
            <div className="provider-setup-actions">
              <button
                className="primary-button compact"
                disabled={!smsProviderReady}
                type="button"
                onClick={() =>
                  runAction("SMS test queued", () =>
                    sendNotificationTest("sms"),
                  )
                }
              >
                <Send size={15} />
                Send SMS test
              </button>
            </div>
          </article>
          <article className="provider-setup-card">
            <header>
              <span className="status-pill compact good">Ready to test</span>
              <strong>Push to your phone</strong>
            </header>
            <p>
              Sends a test notification to every phone signed in to your
              account in the Laawol app.
            </p>
            <div className="provider-setup-actions">
              <button
                className="primary-button compact"
                type="button"
                onClick={() =>
                  runAction("Test push sent to your phone", () =>
                    sendNotificationTest("push"),
                  )
                }
              >
                <Send size={15} />
                Send a test push
              </button>
            </div>
          </article>
        </div>
        <div className="toggle-list">
          <ToggleRow
            label="Push notifications"
            checked={draft.notifications.pushEnabled}
            onChange={(v) => setNotifications("pushEnabled", v)}
          />
          <ToggleRow
            label="Email notifications"
            hint="Records email deliveries; provider selection controls actual sending."
            checked={draft.notifications.emailEnabled}
            onChange={(v) => setNotifications("emailEnabled", v)}
          />
          <ToggleRow
            label="SMS notifications"
            hint="Records phone deliveries only for users who opt in; provider selection controls actual sending."
            checked={draft.notifications.smsEnabled}
            onChange={(v) => setNotifications("smsEnabled", v)}
          />
          <ToggleRow
            label="Car purchase status emails"
            checked={draft.notifications.purchaseStatus}
            onChange={(v) => setNotifications("purchaseStatus", v)}
          />
          <ToggleRow
            label="Barrel shipment status emails"
            checked={draft.notifications.shipmentStatus}
            onChange={(v) => setNotifications("shipmentStatus", v)}
          />
          <ToggleRow
            label="Refund decision emails"
            checked={draft.notifications.refundDecision}
            onChange={(v) => setNotifications("refundDecision", v)}
          />
          <ToggleRow
            label="New business application emails"
            checked={draft.notifications.newApplication}
            onChange={(v) => setNotifications("newApplication", v)}
          />
          <ToggleRow
            label="Business lifecycle emails"
            checked={draft.notifications.businessLifecycle}
            onChange={(v) => setNotifications("businessLifecycle", v)}
          />
          <ToggleRow
            label="Verification document emails"
            checked={draft.notifications.verificationDocuments}
            onChange={(v) => setNotifications("verificationDocuments", v)}
          />
          <ToggleRow
            label="Support message emails"
            checked={draft.notifications.supportMessages}
            onChange={(v) => setNotifications("supportMessages", v)}
          />
          <ToggleRow
            label="Support escalation emails"
            checked={draft.notifications.supportEscalations}
            onChange={(v) => setNotifications("supportEscalations", v)}
          />
          <ToggleRow
            label="Support case status emails"
            checked={draft.notifications.supportCaseUpdates}
            onChange={(v) => setNotifications("supportCaseUpdates", v)}
          />
          <ToggleRow
            label="Notify admins of new applications"
            checked={draft.notifications.notifyAdmins}
            onChange={(v) => setNotifications("notifyAdmins", v)}
          />
        </div>
      </Panel>
      )}

      {section === "notifications" && (
      <Panel
        title="Notification delivery audit"
        icon={<ClipboardList size={18} />}
        action={
          <div className="panel-tools notification-delivery-tools">
            <select
              aria-label="Delivery status"
              value={deliveryStatusFilter}
              onChange={(event) => setDeliveryStatusFilter(event.target.value)}
            >
              {deliveryStatusFilters.map((filter) => (
                <option key={filter.id} value={filter.id}>
                  {filter.label}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <div className="info-band">
          Track queued, sent, failed, and provider setup states for email and
          SMS notifications. Retry only after the matching provider is
          connected.
        </div>
        {notificationDeliveriesError && (
          <div className="info-band warning">
            <strong>Delivery audit could not load</strong>{" "}
            <span>{notificationDeliveriesError}</span>
          </div>
        )}
        <div className="notification-delivery-toolbar">
          <SearchBox
            value={deliverySearch}
            onChange={setDeliverySearch}
            placeholder="Search deliveries"
          />
          <div className="compact-stats notification-delivery-stats">
            <span>
              Total <b>{sortedDeliveryRows.length}</b>
            </span>
            <span>
              Needs attention <b>{attentionDeliveryCount}</b>
            </span>
            <span>
              Showing <b>{filteredDeliveryRows.length}</b>
            </span>
          </div>
        </div>
        <div className="notification-delivery-list">
          {notificationDeliveriesLoading && (
            <EmptyState text="Loading delivery records…" />
          )}
          {!notificationDeliveriesLoading &&
            filteredDeliveryRows.slice(0, 80).map((row) => {
              const status = rowStatus(row);
              const canRetry = deliveryCanRetry(row);
              return (
                <article className="notification-delivery-row" key={row.id}>
                  <div className="notification-delivery-main">
                    <div className="notification-delivery-title">
                      <span
                        className={`status-pill compact ${deliveryStatusClass(status)}`}
                      >
                        {statusLabel(status)}
                      </span>
                      <strong>{text(row.title, "Notification")}</strong>
                    </div>
                    <small>{text(row.body, row.id)}</small>
                    {Boolean(row.lastError) && (
                      <p className="notification-delivery-error">
                        {text(row.lastError, "")}
                      </p>
                    )}
                    <dl className="notification-delivery-meta">
                      <div>
                        <dt>Channel</dt>
                        <dd>{text(row.channel, "Unknown")}</dd>
                      </div>
                      <div>
                        <dt>Provider</dt>
                        <dd>{text(row.provider, "none")}</dd>
                      </div>
                      <div>
                        <dt>Recipient</dt>
                        <dd>{text(row.to, "No recipient")}</dd>
                      </div>
                      <div>
                        <dt>Created</dt>
                        <dd>{formatDate(row.createdAt)}</dd>
                      </div>
                      <div>
                        <dt>Provider status</dt>
                        <dd>{text(row.providerStatus, statusLabel(status))}</dd>
                      </div>
                      <div>
                        <dt>Event</dt>
                        <dd>{text(row.preferenceKey, "General")}</dd>
                      </div>
                    </dl>
                  </div>
                  <div className="notification-delivery-actions">
                    <button
                      className="secondary-button compact"
                      disabled={!canRetry}
                      type="button"
                      onClick={() =>
                        runAction("Delivery retry queued", () =>
                          retryDelivery(row),
                        )
                      }
                    >
                      <RefreshCw size={15} />
                      Retry delivery
                    </button>
                  </div>
                </article>
              );
            })}
          {!notificationDeliveriesLoading &&
            filteredDeliveryRows.length > 80 && (
            <div className="commission-more">
                <span>Showing</span> <b>80</b>/
                <b>{filteredDeliveryRows.length}</b>.{" "}
              <span>Search to narrow the list.</span>
            </div>
          )}
          {!notificationDeliveriesLoading &&
            filteredDeliveryRows.length === 0 && (
            <EmptyState
              text={
                sortedDeliveryRows.length === 0
                  ? "No delivery records yet"
                  : "No delivery records match this search."
              }
            />
          )}
        </div>
      </Panel>
      )}
    </>
  );
}

const WEBSITE_HOME_DEFAULTS = {
  hero: {
    eyebrow: "Marketplace de services de confiance",
    headline: "Trouvez la bonne entreprise pour la route vers le pays.",
    subheadline:
      "Laawol Digital est une plateforme où des entreprises inscrites proposent des services pour la diaspora : expédition, voitures, approvisionnement, restauration et aide professionnelle. Nous rassemblons les prix, le suivi, l’assistance et la responsabilité au même endroit pour que les clients choisissent en confiance.",
    primaryCtaLabel: "Télécharger l’application",
    primaryCtaHref: "app.html",
    secondaryCtaLabel: "Découvrir les services",
    secondaryCtaHref: "services.html",
  },
  featured: {
    enabled: true,
    heading: "Entreprises mises en avant",
    subheading:
      "Une sélection de partenaires approuvés avec des profils publics validés.",
    maxToShow: 6,
  },
  sections: {
    servicesIntro:
      "Les entreprises s’inscrivent sur Laawol pour proposer les services qu’elles maîtrisent. Vous voyez leurs trajets, leurs prix, leurs détails de service et leurs statuts au même endroit, avec l’assistance de la plateforme si un point demande de l’attention.",
  },
};

const WEBSITE_CONTACT_DEFAULTS = {
  supportEmail: "legal@laawoldigital.com",
  supportPhone: "",
  whatsapp: "",
  address: "",
};

type WebsiteHomeDraft = typeof WEBSITE_HOME_DEFAULTS;
type WebsiteContactDraft = typeof WEBSITE_CONTACT_DEFAULTS;

type FeaturedDraft = {
  businessId: string;
  displayName: string;
  logoUrl: string;
  blurb: string;
  servicesText: string;
  city: string;
  country: string;
  websiteUrl: string;
  order: string;
  active: boolean;
  featureConsent: boolean;
};

function mergeWebsiteHome(
  data: Record<string, unknown> | undefined,
): WebsiteHomeDraft {
  const d = data ?? {};
  return {
    hero: { ...WEBSITE_HOME_DEFAULTS.hero, ...((d.hero as object) ?? {}) },
    featured: {
      ...WEBSITE_HOME_DEFAULTS.featured,
      ...((d.featured as object) ?? {}),
    },
    sections: {
      ...WEBSITE_HOME_DEFAULTS.sections,
      ...((d.sections as object) ?? {}),
    },
  };
}

function mergeWebsiteContact(
  data: Record<string, unknown> | undefined,
): WebsiteContactDraft {
  return {
    ...WEBSITE_CONTACT_DEFAULTS,
    ...((data as object) ?? {}),
  };
}

function serviceDisplay(value: unknown) {
  const id = text(value, "");
  return (
    [...businessServices, ...retiredBusinessServices].find(
      (service) => service.id === id,
    )?.label ?? id
  );
}

function featuredServices(row: FirestoreRow) {
  return Array.isArray(row.services)
    ? row.services.map((service) => text(service, "")).filter(Boolean)
    : [];
}

function servicesFromText(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function toggleStringValue(values: string[], value: string, enabled: boolean) {
  if (enabled) return Array.from(new Set([...values, value]));
  return values.filter((item) => item !== value);
}

function locationCountry(row: FirestoreRow | undefined) {
  return text(
    row?.country ?? row?.countryName ?? row?.locationCountry,
    "",
  ).trim();
}

function locationCity(row: FirestoreRow | undefined) {
  return text(row?.city ?? row?.locationCity, "").trim();
}

function sortedLocationValues(values: string[], currentValue: string) {
  const seen = new Set<string>();
  const options = values
      .map((value) => value.trim())
      .filter(Boolean)
      .filter((value) => {
        const key = value.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.localeCompare(b));
  const current = currentValue.trim();
  if (current && !seen.has(current.toLowerCase())) {
    options.unshift(current);
  }
  return options;
}

function draftFromBusiness(
  business: FirestoreRow | undefined,
  featured: FirestoreRow | undefined,
  nextOrder: number,
): FeaturedDraft {
  const services = featuredServices(featured ?? {id: ""});
  const fallbackServices = Array.isArray(business?.enabledServices)
    ? (business?.enabledServices as unknown[]).map((service) => text(service, "")).filter(Boolean)
    : [];
  return {
    businessId: text(featured?.businessId ?? business?.id, ""),
    displayName: text(featured?.displayName ?? business?.name ?? business?.businessName, ""),
    logoUrl: text(featured?.logoUrl ?? business?.logoUrl ?? business?.profileImageUrl, ""),
    blurb: text(featured?.blurb ?? business?.marketingBlurb, ""),
    servicesText: (services.length ? services : fallbackServices).join(", "),
    city: text(featured?.city ?? locationCity(business), ""),
    country: text(featured?.country ?? locationCountry(business), ""),
    websiteUrl: text(featured?.websiteUrl ?? business?.website, ""),
    order: String(featured?.order ?? business?.featureOrder ?? nextOrder),
    active: featured?.active !== false,
    featureConsent:
      featured?.featureConsent === true || business?.featureConsent === true,
  };
}

function emptyFeaturedDraft(nextOrder = 1): FeaturedDraft {
  return draftFromBusiness(undefined, undefined, nextOrder);
}

function missingFeatureItems(
  business: FirestoreRow | undefined,
  draft: FeaturedDraft,
) {
  const services = draft.servicesText
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const missing = [];
  if (text(business?.status, "") !== "approved")
    missing.push("approved business status");
  if (!draft.displayName.trim()) missing.push("display name");
  if (!draft.logoUrl.trim()) missing.push("logo");
  if (!draft.blurb.trim()) missing.push("short blurb");
  if (draft.blurb.trim().length > 140)
    missing.push("blurb under 140 characters");
  if (services.length === 0) missing.push("at least one service");
  if (!draft.featureConsent) missing.push("feature consent");
  return missing;
}

function WebsiteView({
  businesses,
  currentUserId,
  featuredBusinesses,
  previewMode,
  runAction,
}: {
  businesses: FirestoreRow[];
  currentUserId: string;
  featuredBusinesses: FirestoreRow[];
  previewMode: boolean;
  runAction: ActionRunner;
}) {
  const [homeDraft, setHomeDraft] = useState<WebsiteHomeDraft>(() =>
    mergeWebsiteHome(undefined),
  );
  const [contactDraft, setContactDraft] = useState<WebsiteContactDraft>(() =>
    mergeWebsiteContact(undefined),
  );
  const [loaded, setLoaded] = useState(false);
  const [featureDraft, setFeatureDraft] = useState<FeaturedDraft>(() =>
    emptyFeaturedDraft(),
  );
  const [editingId, setEditingId] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const sortedFeatured = useMemo(() => {
    return [...featuredBusinesses].sort((a, b) => {
      const byOrder = numberValue(a.order) - numberValue(b.order);
      if (byOrder !== 0) return byOrder;
      return text(a.displayName, a.id).localeCompare(text(b.displayName, b.id));
    });
  }, [featuredBusinesses]);
  const nextOrder = sortedFeatured.length + 1;
  const selectedBusiness = businesses.find(
    (business) => business.id === featureDraft.businessId,
  );
  const requests = businesses.filter(
    (business) => text(business.featureStatus, "") === "requested",
  );
  const eligibleBusinesses = businesses.filter(
    (business) => business._inferred !== true,
  );
  const locationOptions = useMemo(() => {
    const countryValues = [
      ...eligibleBusinesses.map(locationCountry),
      ...sortedFeatured.map(locationCountry),
    ];
    const selectedCountry = featureDraft.country.trim();
    const cityValues = [
      ...eligibleBusinesses
        .filter(
          (business) =>
            !selectedCountry || locationCountry(business) === selectedCountry,
        )
          .map(locationCity),
      ...sortedFeatured
        .filter(
          (row) => !selectedCountry || locationCountry(row) === selectedCountry,
        )
          .map(locationCity),
    ];
    return {
      countries: sortedLocationValues(countryValues, featureDraft.country),
      cities: sortedLocationValues(cityValues, featureDraft.city),
    };
  }, [
    eligibleBusinesses,
    sortedFeatured,
    featureDraft.country,
    featureDraft.city,
  ]);

  useEffect(() => {
    let active = true;
    if (previewMode) {
      setHomeDraft(mergeWebsiteHome(undefined));
      setContactDraft(mergeWebsiteContact(undefined));
      setLoaded(true);
      return () => {
        active = false;
      };
    }
    Promise.all([
      getDoc(doc(db, "websiteContent", "home")),
      getDoc(doc(db, "websiteContent", "contact")),
    ])
        .then(([homeSnap, contactSnap]) => {
          if (!active) return;
          setHomeDraft(mergeWebsiteHome(homeSnap.exists() ? homeSnap.data() : undefined));
          setContactDraft(mergeWebsiteContact(contactSnap.exists() ? contactSnap.data() : undefined));
          setLoaded(true);
        })
        .catch(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [previewMode]);

  useEffect(() => {
    if (!featureDraft.businessId) {
      setFeatureDraft((current) => ({...current, order: current.order || String(nextOrder)}));
    }
  }, [featureDraft.businessId, nextOrder]);

  function setHero(key: keyof WebsiteHomeDraft["hero"], value: string) {
    setHomeDraft((draft) => ({...draft, hero: {...draft.hero, [key]: value}}));
  }
  function setFeatured(key: keyof WebsiteHomeDraft["featured"], value: boolean | number | string) {
    setHomeDraft((draft) => ({...draft, featured: {...draft.featured, [key]: value}}));
  }
  function setSection(key: keyof WebsiteHomeDraft["sections"], value: string) {
    setHomeDraft((draft) => ({...draft, sections: {...draft.sections, [key]: value}}));
  }
  function setContact(key: keyof WebsiteContactDraft, value: string) {
    setContactDraft((draft) => ({...draft, [key]: value}));
  }
  function setFeatureField(key: keyof FeaturedDraft, value: string | boolean) {
    setFeatureDraft((draft) => ({...draft, [key]: value}));
  }
  function setFeatureCountry(country: string) {
    setFeatureDraft((draft) => ({
      ...draft,
      country,
      city: country === draft.country ? draft.city : "",
    }));
  }
  function setFeatureService(serviceId: string, enabled: boolean) {
    setFeatureDraft((draft) => ({
      ...draft,
      servicesText: toggleStringValue(
          servicesFromText(draft.servicesText),
          serviceId,
          enabled,
      ).join(", "),
    }));
  }
  function selectBusiness(businessId: string) {
    const business = businesses.find((row) => row.id === businessId);
    const featured = sortedFeatured.find(
      (row) => text(row.businessId ?? row.id, "") === businessId,
    );
    setFeatureDraft(draftFromBusiness(business, featured, nextOrder));
    setEditingId(featured ? text(featured.businessId ?? featured.id, "") : "");
  }
  function editFeatured(row: FirestoreRow) {
    const businessId = text(row.businessId ?? row.id, "");
    const business = businesses.find((item) => item.id === businessId);
    setFeatureDraft(draftFromBusiness(business, row, nextOrder));
    setEditingId(businessId);
  }
  function clearFeatureForm() {
    setFeatureDraft(emptyFeaturedDraft(nextOrder));
    setEditingId("");
  }
  async function saveHome() {
    if (previewMode) return;
    await setDoc(
      doc(db, "websiteContent", "home"),
      {
      ...homeDraft,
      featured: {
        ...homeDraft.featured,
          maxToShow: Math.max(
            1,
            Math.min(8, Number(homeDraft.featured.maxToShow) || 6),
          ),
      },
      updatedAt: serverTimestamp(),
      updatedBy: currentUserId,
      },
      { merge: true },
    );
  }
  async function saveContact() {
    if (previewMode) return;
    await setDoc(
      doc(db, "websiteContent", "contact"),
      {
      ...contactDraft,
      updatedAt: serverTimestamp(),
      updatedBy: currentUserId,
      },
      { merge: true },
    );
  }
  async function uploadLogo(rawFile: File) {
    if (!featureDraft.businessId)
      throw new Error("Choose a business before uploading a logo.");
    const file = await ensureBrowserDisplayableImage(rawFile);
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `businessLogos/${featureDraft.businessId}/logo_${Date.now()}.${extension}`;
    const target = storageRef(storage, path);
    setUploadingLogo(true);
    try {
      await uploadBytes(target, file, {
        contentType: file.type || "image/jpeg",
      });
      const url = await getDownloadURL(target);
      setFeatureField("logoUrl", url);
    } finally {
      setUploadingLogo(false);
    }
  }
  async function publishDraft(overrides: Partial<FeaturedDraft> = {}) {
    const next = {...featureDraft, ...overrides};
    const business = businesses.find((row) => row.id === next.businessId);
    const missing = missingFeatureItems(business, next);
    if (missing.length > 0) throw new Error(`Missing: ${missing.join(", ")}`);
    await httpsCallable(
      functions,
      "publishFeaturedBusiness",
    )({
      businessId: next.businessId,
      displayName: next.displayName.trim(),
      logoUrl: next.logoUrl.trim(),
      blurb: next.blurb.trim(),
      services: servicesFromText(next.servicesText),
      city: next.city.trim(),
      country: next.country.trim(),
      websiteUrl: next.websiteUrl.trim(),
      order: Number(next.order) || 0,
      active: next.active,
      featureConsent: next.featureConsent,
    });
    clearFeatureForm();
  }
  async function publishExisting(
    row: FirestoreRow,
    patch: Partial<FeaturedDraft>,
  ) {
    const businessId = text(row.businessId ?? row.id, "");
    const business = businesses.find((item) => item.id === businessId);
    const draft = {
      ...draftFromBusiness(business, row, nextOrder),
      ...patch,
    };
    const services = servicesFromText(draft.servicesText);
    await httpsCallable(
      functions,
      "publishFeaturedBusiness",
    )({
      businessId,
      displayName: draft.displayName.trim(),
      logoUrl: draft.logoUrl.trim(),
      blurb: draft.blurb.trim(),
      services,
      city: draft.city.trim(),
      country: draft.country.trim(),
      websiteUrl: draft.websiteUrl.trim(),
      order: Number(draft.order) || 0,
      active: draft.active,
      featureConsent: draft.featureConsent,
    });
  }
  async function moveFeatured(row: FirestoreRow, direction: -1 | 1) {
    const index = sortedFeatured.findIndex((item) => item.id === row.id);
    const target = sortedFeatured[index + direction];
    if (index < 0 || !target) return;
    const currentOrder = numberValue(row.order) || index + 1;
    const targetOrder = numberValue(target.order) || index + direction + 1;
    await Promise.all([
      publishExisting(row, {order: String(targetOrder)}),
      publishExisting(target, {order: String(currentOrder)}),
    ]);
  }
  async function unpublish(row: FirestoreRow) {
    await httpsCallable(
      functions,
      "unpublishFeaturedBusiness",
    )({
      businessId: text(row.businessId ?? row.id, ""),
    });
  }

  if (!loaded) {
    return (
      <div className="stack">
        <Panel title="Website" icon={<Store size={18} />}>
          <EmptyState text="Loading website content..." />
        </Panel>
      </div>
    );
  }

  return (
    <div className="stack">
      <SectionIntro
        title="Website"
        description="Edit public site copy and curate the small approved set of businesses shown on the marketing homepage."
        stats={[
          ["Featured", String(sortedFeatured.length)],
          ["Requests", String(requests.length)],
          ["Homepage cap", String(homeDraft.featured.maxToShow)],
        ]}
      />

      <Panel
        title="Homepage content"
        icon={<Store size={18} />}
        action={
          <a
            className="secondary-button compact"
            href="https://laawoldigital.com"
            target="_blank"
            rel="noreferrer"
          >
            <ArrowUpRight size={15} />
            View site
          </a>
        }
      >
        <div className="settings-form">
          <label>
            Hero eyebrow
            <input
              value={homeDraft.hero.eyebrow}
              onChange={(e) => setHero("eyebrow", e.target.value)}
            />
          </label>
          <label>
            Headline
            <input
              value={homeDraft.hero.headline}
              onChange={(e) => setHero("headline", e.target.value)}
            />
          </label>
          <label className="wide-field">
            Subheadline
            <textarea
              value={homeDraft.hero.subheadline}
              onChange={(e) => setHero("subheadline", e.target.value)}
              rows={4}
            />
          </label>
          <label>
            Primary CTA label
            <input
              value={homeDraft.hero.primaryCtaLabel}
              onChange={(e) => setHero("primaryCtaLabel", e.target.value)}
            />
          </label>
          <label>
            Primary CTA href
            <input
              value={homeDraft.hero.primaryCtaHref}
              onChange={(e) => setHero("primaryCtaHref", e.target.value)}
            />
          </label>
          <label>
            Secondary CTA label
            <input
              value={homeDraft.hero.secondaryCtaLabel}
              onChange={(e) => setHero("secondaryCtaLabel", e.target.value)}
            />
          </label>
          <label>
            Secondary CTA href
            <input
              value={homeDraft.hero.secondaryCtaHref}
              onChange={(e) => setHero("secondaryCtaHref", e.target.value)}
            />
          </label>
          <label>
            Featured heading
            <input
              value={homeDraft.featured.heading}
              onChange={(e) => setFeatured("heading", e.target.value)}
            />
          </label>
          <label>
            Featured max
            <input
              type="number"
              min="1"
              max="8"
              value={String(homeDraft.featured.maxToShow)}
              onChange={(e) => setFeatured("maxToShow", Number(e.target.value))}
            />
          </label>
          <label className="wide-field">
            Featured subheading
            <textarea
              value={homeDraft.featured.subheading}
              onChange={(e) => setFeatured("subheading", e.target.value)}
              rows={3}
            />
          </label>
          <label className="wide-field">
            Services intro
            <textarea
              value={homeDraft.sections.servicesIntro}
              onChange={(e) => setSection("servicesIntro", e.target.value)}
              rows={3}
            />
          </label>
        </div>
        <div className="website-panel-footer">
          <ToggleRow
            label="Show featured businesses"
            checked={homeDraft.featured.enabled}
            onChange={(value) => setFeatured("enabled", value)}
          />
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction("Website content saved", saveHome, {
                confirm: "Save homepage content changes to the public website?",
                confirmFr:
                  "Enregistrer les changements de la page d’accueil sur le site public ?",
              })
            }
          >
            Save content
          </button>
        </div>
      </Panel>

      <Panel
        title="Public website contact"
        icon={<Send size={18} />}
        action={
          <button
            className="primary-button compact"
            type="button"
            onClick={() =>
              runAction("Website contact saved", saveContact, {
                confirm: "Save public website contact changes?",
                confirmFr:
                  "Enregistrer les changements des contacts publics du site ?",
              })
            }
          >
            Save
          </button>
        }
      >
        <div className="info-band">
          These fields are public. Keep private platform settings in Settings;
          only marketing-safe contact details belong here.
        </div>
        <div className="settings-form">
          <label>
            Support email
            <input
              type="email"
              value={contactDraft.supportEmail}
              onChange={(e) => setContact("supportEmail", e.target.value)}
            />
          </label>
          <label>
            Support phone
            <input
              value={contactDraft.supportPhone}
              onChange={(e) => setContact("supportPhone", e.target.value)}
            />
          </label>
          <label>
            WhatsApp
            <input
              value={contactDraft.whatsapp}
              onChange={(e) => setContact("whatsapp", e.target.value)}
            />
          </label>
          <label>
            Address
            <input
              value={contactDraft.address}
              onChange={(e) => setContact("address", e.target.value)}
            />
          </label>
        </div>
      </Panel>

      <div className="split-grid">
        <Panel title="Featuring requests" icon={<ClipboardList size={18} />}>
          <div className="website-request-list">
            {requests.map((business) => {
              const draft = draftFromBusiness(business, undefined, nextOrder);
              const missing = missingFeatureItems(business, draft);
              return (
                <article className="website-request-row" key={business.id}>
                  <div>
                    <strong data-no-translate>{text(business.name, business.id)}</strong>
                    <small>
                      {missing.length
                        ? `Missing: ${missing.join(", ")}`
                        : "Ready to review"}
                    </small>
                  </div>
                  <button
                    className="secondary-button compact"
                    type="button"
                    onClick={() => selectBusiness(business.id)}
                  >
                    Review
                  </button>
                </article>
              );
            })}
            {requests.length === 0 && (
              <EmptyState text="No featuring requests yet." />
            )}
          </div>
        </Panel>

        <Panel
          title={editingId ? "Edit featured business" : "Add featured business"}
          icon={<Building2 size={18} />}
        >
          <div className="settings-form website-feature-form">
            <label className="wide-field">
              Business
              <select
                value={featureDraft.businessId}
                onChange={(event) => selectBusiness(event.target.value)}
              >
                <option value="">Choose a business</option>
                {eligibleBusinesses.map((business) => (
                  <option key={business.id} value={business.id}>
                    {text(business.name, business.id)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Display name
              <input
                value={featureDraft.displayName}
                onChange={(e) => setFeatureField("displayName", e.target.value)}
              />
            </label>
            <label>
              Order
              <input
                inputMode="numeric"
                value={featureDraft.order}
                onChange={(e) => setFeatureField("order", e.target.value)}
              />
            </label>
            <label className="wide-field">
              Logo URL
              <input
                value={featureDraft.logoUrl}
                onChange={(e) => setFeatureField("logoUrl", e.target.value)}
              />
            </label>
            <label className="wide-field">
              Upload logo
              <input
                type="file"
                accept="image/*,.heic,.heif"
                disabled={!featureDraft.businessId || uploadingLogo}
                onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                runAction("Logo uploaded", () => uploadLogo(file));
                event.target.value = "";
                }}
              />
            </label>
            <label className="wide-field">
              Short blurb ({featureDraft.blurb.length}/140)
              <textarea
                value={featureDraft.blurb}
                onChange={(e) => setFeatureField("blurb", e.target.value)}
                maxLength={140}
                rows={3}
              />
            </label>
            <fieldset className="wide-field service-checks">
              <legend>Services</legend>
              {businessServices.filter((service) => service.id !== "inventory").map((service) => (
                <label className="switch-line" key={service.id}>
                  <input
                    checked={servicesFromText(
                      featureDraft.servicesText,
                    ).includes(service.id)}
                    type="checkbox"
                    onChange={(event) =>
                      setFeatureService(service.id, event.target.checked)
                    }
                  />
                  <span>{service.label}</span>
                </label>
              ))}
            </fieldset>
            <SearchableSelect
              disabled={!featureDraft.businessId}
              emptyMessage="No countries match your search."
              label="Country"
              listLabel="Country options"
              onChange={setFeatureCountry}
              options={locationOptions.countries.map((country) => ({
                label: country,
                value: country,
              }))}
              placeholder="Search or choose a country"
              value={featureDraft.country}
            />
            <label>
              City
              <select
                value={featureDraft.city}
                disabled={!featureDraft.businessId || !featureDraft.country}
                onChange={(e) => setFeatureField("city", e.target.value)}
              >
                <option value="">Select city</option>
                {locationOptions.cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide-field">
              Website URL
              <input
                value={featureDraft.websiteUrl}
                onChange={(e) => setFeatureField("websiteUrl", e.target.value)}
              />
            </label>
          </div>
          <div className="website-panel-footer stacked">
            <ToggleRow
              label="Business has consented to being featured"
              checked={featureDraft.featureConsent}
              onChange={(value) => setFeatureField("featureConsent", value)}
            />
            <ToggleRow
              label="Active on public site"
              checked={featureDraft.active}
              onChange={(value) => setFeatureField("active", value)}
            />
            {featureDraft.businessId && (
              <div className="info-band">
                {missingFeatureItems(selectedBusiness, featureDraft).length
                  ? `Gate: ${missingFeatureItems(selectedBusiness, featureDraft).join(", ")}`
                  : "Ready to publish."}
              </div>
            )}
            <div className="panel-tools">
              <button
                className="ghost-button"
                type="button"
                onClick={clearFeatureForm}
              >
                Clear
              </button>
              <button
                className="primary-button compact"
                type="button"
                disabled={!featureDraft.businessId}
                onClick={() =>
                  runAction(
                  "Featured business published",
                  () => publishDraft(),
                  {
                    confirm:
                      "Publish these featured business changes on the public website?",
                    confirmFr:
                      "Publier ces changements d’entreprise mise en avant sur le site public ?",
                  },
                  )
                }
              >
                {editingId ? "Save featured" : "Publish"}
              </button>
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="Approved featured businesses" icon={<Check size={18} />}>
        <div className="featured-admin-list">
          {sortedFeatured.map((row, index) => (
            <article className="featured-admin-row" key={row.id}>
              <img src={text(row.logoUrl, "")} alt="" />
              <div>
                <strong>{text(row.displayName, row.id)}</strong>
                <small>{text(row.blurb, "")}</small>
                <div className="service-checks compact">
                  {featuredServices(row).map((service) => (
                    <span key={service}>{serviceDisplay(service)}</span>
                  ))}
                </div>
              </div>
              <div className="featured-admin-actions">
                <span
                  className={`status-pill compact ${row.active === false ? "warning" : ""}`}
                >
                  {row.active === false ? "Hidden" : "Active"}
                </span>
                <button
                  className="ghost-button compact"
                  type="button"
                  disabled={index === 0}
                  onClick={() =>
                    runAction("Featured order updated", () =>
                    moveFeatured(row, -1),
                    )
                  }
                >
                  Up
                </button>
                <button
                  className="ghost-button compact"
                  type="button"
                  disabled={index === sortedFeatured.length - 1}
                  onClick={() =>
                    runAction("Featured order updated", () =>
                    moveFeatured(row, 1),
                    )
                  }
                >
                  Down
                </button>
                <button
                  className="secondary-button compact"
                  type="button"
                  onClick={() => editFeatured(row)}
                >
                  Edit
                </button>
                <button
                  className="secondary-button compact"
                  type="button"
                  onClick={() =>
                    runAction(
                    "Featured business updated",
                      () =>
                        publishExisting(row, { active: row.active === false }),
                    {
                        confirm: `${row.active === false ? "Show" : "Hide"} ${text(row.displayName, row.id)} on the public website?`,
                        confirmFr: `${row.active === false ? "Afficher" : "Masquer"} ${text(row.displayName, row.id)} sur le site public ?`,
                    },
                    )
                  }
                >
                  {row.active === false ? "Show" : "Hide"}
                </button>
                <button
                  className="danger-button compact"
                  type="button"
                  onClick={() =>
                    runAction(
                    "Featured business removed",
                    () => unpublish(row),
                    {
                        confirm: `Remove ${text(row.displayName, row.id)} from the public site?`,
                        confirmFr: `Retirer ${text(row.displayName, row.id)} du site public ?`,
                    },
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
          {sortedFeatured.length === 0 && (
            <EmptyState text="No public featured businesses have been approved yet." />
          )}
        </div>
      </Panel>
    </div>
  );
}

/**
 * "My alerts": the signed-in admin's own switches. Platform activity shows
 * only to the admins the server tells (functions platform_activity_alerts.js:
 * role admin, adminRole superAdmin or operationsManager); WhatsApp messages to
 * the admins who answer support (functions notifyWhatsAppConversation pushes
 * Laawol's own WhatsApp inbox to them, on unless switched off). Saves on
 * toggle through the same updateNotificationPreferences callable the business
 * and customer consoles use - with the whole merged set, WhatsApp included,
 * since the server normalizes it and would reset any key left out.
 */
function MyAlertsPanel({
  profile,
  previewMode,
  onProfileUpdated,
  runAction,
  canSupport = false,
}: {
  profile: UserProfile | null;
  previewMode: boolean;
  onProfileUpdated: (profile: UserProfile | null) => void;
  runAction: ActionRunner;
  canSupport?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const prefs = mergeNotificationPreferences(profile?.notificationPreferences);
  const whatsappOn = whatsappMessagesOn(profile?.role, profile?.notificationPreferences);
  if (!profile) return null;
  const showPlatform = previewMode || receivesPlatformActivityAlerts(profile.role, profile.adminRole);
  const showWhatsApp = previewMode || canSupport;
  if (!showPlatform && !showWhatsApp) return null;

  async function save(key: string, value: boolean) {
    if (!profile || previewMode) return;
    const next = { ...prefs, whatsappMessages: whatsappOn, [key]: value };
    const result = await httpsCallable(
      functions,
      "updateNotificationPreferences",
    )({ notificationPreferences: next });
    const saved = (result.data as { notificationPreferences?: Record<string, boolean> })
      ?.notificationPreferences;
    onProfileUpdated({ ...profile, notificationPreferences: saved ?? next });
  }

  function toggle(key: string, value: boolean, label: string) {
    if (saving) return;
    setSaving(true);
    void Promise.resolve(runAction(label, () => save(key, value))).finally(() => setSaving(false));
  }

  return (
    <Panel title="My alerts" icon={<Activity size={18} />}>
      <div className="toggle-list">
        {showPlatform && platformActivityNotificationPreferenceFields.map((field) => (
          <ToggleRow
            key={field.key}
            label={field.label}
            hint={field.hint}
            checked={prefs[field.key]}
            onChange={(value) => toggle(
              field.key,
              value,
              value ? "Platform activity alerts on" : "Platform activity alerts off",
            )}
          />
        ))}
        {showWhatsApp && (
          <ToggleRow
            label="WhatsApp messages"
            hint="A notification when a customer writes to Laawol's WhatsApp inbox. On unless you turn it off."
            checked={whatsappOn}
            onChange={(value) => toggle(
              "whatsappMessages",
              value,
              value ? "WhatsApp message alerts on" : "WhatsApp message alerts off",
            )}
          />
        )}
      </div>
    </Panel>
  );
}

function AdminAccountPanel({
  firebaseUser,
  open,
  onClose,
  perms,
  profile,
  onProfileUpdated,
  runAction,
}: {
  firebaseUser: User | null;
  open: boolean;
  onClose: () => void;
  perms: Perms;
  profile: UserProfile | null;
  onProfileUpdated: (profile: UserProfile | null) => void;
  runAction: ActionRunner;
}) {
  const [fullName, setFullName] = useState(text(profile?.fullName, ""));
  const [phone, setPhone] = useState(
    text(profile?.phone ?? firebaseUser?.phoneNumber, ""),
  );
  const [photoUrl, setPhotoUrl] = useState(text(profile?.profileImageUrl, ""));
  const [photoPath, setPhotoPath] = useState(
    text(profile?.profileImagePath, ""),
  );
  const [verificationId, setVerificationId] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [uploading, setUploading] = useState(false);
  const recaptchaVerifier = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    setFullName(text(profile?.fullName, ""));
    setPhone(text(profile?.phone ?? firebaseUser?.phoneNumber, ""));
    setPhotoUrl(text(profile?.profileImageUrl, ""));
    setPhotoPath(text(profile?.profileImagePath, ""));
  }, [profile, firebaseUser]);

  async function updateProfile(payload: Record<string, unknown>) {
    const result = await httpsCallable(functions, "updateCurrentAdminProfile")(payload);
    const data = result.data as {profile?: UserProfile};
    if (data.profile) {
      onProfileUpdated({
        ...(profile ?? {id: firebaseUser?.uid ?? ""}),
        ...data.profile,
      });
    }
  }

  async function saveProfile(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    await updateProfile({
      fullName: fullName.trim(),
      phone: phone.trim(),
      profileImageUrl: photoUrl.trim(),
      profileImagePath: photoPath.trim(),
    });
  }

  async function uploadPhoto(rawFile: File) {
    if (!firebaseUser)
      throw new Error("Sign in before uploading a profile photo.");
    const file = await ensureBrowserDisplayableImage(rawFile);
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `users/${firebaseUser.uid}/admin_profile_${Date.now()}.${extension}`;
    const target = storageRef(storage, path);
    setUploading(true);
    try {
      await uploadBytes(target, file, {
        contentType: file.type || "image/jpeg",
      });
      const url = await getDownloadURL(target);
      setPhotoUrl(url);
      setPhotoPath(path);
      await updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        profileImageUrl: url,
        profileImagePath: path,
      });
    } finally {
      setUploading(false);
    }
  }

  async function sendPhoneCode() {
    if (!phone.trim()) throw new Error("Enter a phone number first.");
    if (!firebaseUser) throw new Error("Sign in before confirming your phone.");
    if (!recaptchaVerifier.current) {
      recaptchaVerifier.current = new RecaptchaVerifier(
        auth,
        "admin-phone-recaptcha",
        {
        size: "invisible",
        },
      );
    }
    const provider = new PhoneAuthProvider(auth);
    const id = await provider.verifyPhoneNumber(
      phone.trim(),
      recaptchaVerifier.current,
    );
    setVerificationId(id);
  }

  async function confirmPhoneCode() {
    if (!firebaseUser) throw new Error("Sign in before confirming your phone.");
    if (!verificationId || !verificationCode.trim()) {
      throw new Error("Send a code and enter it before confirming.");
    }
    const credential = PhoneAuthProvider.credential(
      verificationId,
      verificationCode.trim(),
    );
    await updatePhoneNumber(firebaseUser, credential);
    await updateProfile({
      fullName: fullName.trim(),
      phone: phone.trim(),
      profileImageUrl: photoUrl.trim(),
      profileImagePath: photoPath.trim(),
      phoneVerified: true,
    });
    setVerificationCode("");
    setVerificationId("");
  }

  const phoneVerified =
    profile?.phoneVerified === true ||
    (firebaseUser?.phoneNumber && firebaseUser.phoneNumber === phone.trim());
  const displayName =
    fullName ||
    text(
      profile?.fullName ?? firebaseUser?.displayName,
      "Platform Administrator",
    );
  const email = firebaseUser?.email ?? text(profile?.email, "");
  const initials = businessInitials(displayName || email || "Admin");

  if (!open) return null;

  return (
    <div className="account-overlay" role="presentation">
      <button
        className="account-backdrop"
        onClick={onClose}
        type="button"
        aria-label="Dismiss account settings"
      />
      <aside aria-modal="true" className="account-drawer" role="dialog">
        <div className="account-drawer-head">
          <div className="account-id">
            <div className="account-avatar">
              {photoUrl ? (
                <img alt="Admin profile" src={photoUrl} />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div>
              <h2>Account settings</h2>
              <p>
                {[perms.label, email].filter(Boolean).join(" • ") ||
                  displayName}
              </p>
            </div>
          </div>
          <button
            className="icon-button subtle"
            onClick={onClose}
            title="Close account settings"
            type="button"
          >
            <X size={18} />
          </button>
        </div>
        <form
          className="account-form"
          onSubmit={(event) => {
            event.preventDefault();
            runAction("Profile updated", () => saveProfile(), {
              confirm: "Save your admin profile changes?",
              confirmFr: "Enregistrer les changements de votre profil admin ?",
            });
          }}
        >
          <section className="account-photo-row">
            <div className="account-avatar large">
              {photoUrl ? (
                <img alt="Admin profile" src={photoUrl} />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div>
              <strong>Profile photo</strong>
              <small>Used in the admin header and audit/account context.</small>
            </div>
            <label className="secondary-button account-upload">
              {uploading ? "Uploading..." : "Upload photo"}
              <input
                accept="image/*,.heic,.heif"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    runAction("Profile photo uploaded", () =>
                      uploadPhoto(file),
                    );
                  }
                }}
                type="file"
              />
            </label>
          </section>
          <div className="account-fields">
            <label>
              <span>Name</span>
              <input
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Full name"
              />
            </label>
            <label>
              <span>Email</span>
              <input disabled value={email} />
            </label>
            <label className="account-phone-field">
              <span className="field-label-row">
                <span>Phone</span>
                <span
                  className={`status-pill compact ${phoneVerified ? "" : "warning"}`}
                >
                  {phoneVerified ? "Confirmed" : "Not confirmed"}
                </span>
              </span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+15551234567"
              />
            </label>
            <label>
              <span>Photo URL</span>
              <input
                value={photoUrl}
                onChange={(event) => setPhotoUrl(event.target.value)}
                placeholder="https://..."
              />
            </label>
          </div>
          <section className="account-phone-card">
            <div>
              <strong>Phone confirmation</strong>
              <small>
                Firebase SMS confirms this phone on the signed-in admin account.
              </small>
            </div>
            <div className="phone-confirm-actions">
              <button
                className="secondary-button"
                onClick={() =>
                  runAction("Phone verification code sent", sendPhoneCode)
                }
                type="button"
              >
                Send code
              </button>
              <input
                inputMode="numeric"
                onChange={(event) => setVerificationCode(event.target.value)}
                placeholder="SMS code"
                value={verificationCode}
              />
              <button
                className="primary-button"
                disabled={!verificationId}
                onClick={() => runAction("Phone confirmed", confirmPhoneCode)}
                type="button"
              >
                Confirm
              </button>
            </div>
            <div id="admin-phone-recaptcha" />
          </section>
          <div className="account-drawer-actions">
            <button
              className="secondary-button"
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button className="primary-button" type="submit">
              Save changes
            </button>
          </div>
        </form>
        {/* Settings is super-admin only, so operations managers switch their
            platform activity alerts here. */}
        <div className="account-alerts">
          <MyAlertsPanel
            profile={profile}
            previewMode={false}
            onProfileUpdated={onProfileUpdated}
            runAction={runAction}
            canSupport={perms.can("support")}
          />
        </div>
      </aside>
    </div>
  );
}

function CreatePersonForms({
  runAction,
  roleOptions,
  businesses,
  canInviteAdmins,
  canInviteBusiness,
  refreshPeople,
}: {
  runAction: ActionRunner;
  roleOptions: Array<{ key: string; label: string }>;
  businesses: FirestoreRow[];
  canInviteAdmins: boolean;
  canInviteBusiness: boolean;
  refreshPeople: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [personType, setPersonType] = useState<"platformAdmin" | "businessPerson">(
    "platformAdmin",
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  // Business staff may be invited by phone (WhatsApp, the default) or email;
  // platform admins stay email-only (docs/STAFF_PHONE_INVITES.md).
  const [method, setMethod] = useState<InviteMethod>("phone");
  const [phone, setPhone] = useState("");
  const [inviteOutcome, setInviteOutcome] = useState<StaffInviteResult | null>(null);
  const [platformAdminRole, setPlatformAdminRole] =
    useState<string>("operationsManager");
  const [businessId, setBusinessId] = useState("");
  const [businessPermissions, setBusinessPermissions] = useState<string[]>([
    "profile",
    "people",
  ]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setPersonType("platformAdmin");
    setFullName("");
    setEmail("");
    setMethod("phone");
    setPhone("");
    setPlatformAdminRole("operationsManager");
    setBusinessId("");
    setBusinessPermissions(["profile", "people"]);
    setError("");
  }

  const byPhone = personType === "businessPerson" && method === "phone";

  async function submit() {
    if (byPhone && !isValidE164(phone)) {
      const problem = "Enter the person's WhatsApp number with its country code.";
      setError(problem);
      throw new Error(problem);
    }
    const payload = {
      fullName: fullName.trim(),
      ...(byPhone
        ? { method: "phone", phone: normalizePhone(phone) }
        : { method: "email", email: email.trim().toLowerCase() }),
      personType,
      adminRole:
        personType === "platformAdmin" ? platformAdminRole : undefined,
      businessId: personType === "businessPerson" ? businessId : undefined,
      businessPermissions:
        personType === "businessPerson"
          ? businessPermissions
          : undefined,
      locale: currentInterfaceLocale(),
    };
    setSubmitting(true);
    setError("");
    let outcome: StaffInviteResult | null = null;
    try {
      if (personType === "platformAdmin") {
        await inviteMarketplaceAdmin(payload);
      } else {
        const answer = await inviteMarketplaceBusinessMember(payload);
        outcome = staffInviteResultFrom(answer.data);
      }
    } catch (submitError) {
      const friendly = inviteErrorMessage(submitError);
      setError(friendly);
      // Re-thrown so the shared runAction still records this as a failed
      // action (it would otherwise show a false "success" toast) - the
      // inline message above is the one actually visible to the user,
      // since this dialog stays open and sits on top of the toast corner.
      throw new Error(friendly);
    } finally {
      setSubmitting(false);
    }
    await refreshPeople();
    reset();
    // WhatsApp could not carry it: keep the drawer open on the link to share.
    if (outcome && inviteNeedsSharing(outcome)) {
      setInviteOutcome(outcome);
      return;
    }
    setOpen(false);
  }

  return (
    <>
      <button
        className="primary-button people-invite-button"
        onClick={() => {
          setPersonType(
            canInviteAdmins ? "platformAdmin" : "businessPerson",
          );
          setError("");
          setInviteOutcome(null);
          setOpen(true);
        }}
        type="button"
      >
        <Send size={15} />
        Invite person
      </button>
      {open && (
        <div className="account-overlay people-invite-overlay">
          <button
            aria-label="Close invitation"
            className="account-backdrop"
            onClick={() => setOpen(false)}
            type="button"
          />
          <aside
            aria-label="Invite a person"
            aria-modal="true"
            className="account-drawer people-invite-drawer"
            role="dialog"
          >
            <header className="account-drawer-head">
              <div className="account-id">
                <span className="account-avatar">
                  <Send size={19} />
                </span>
                <div>
                  <h2>Invite a person</h2>
                  <p>
                    Business staff accept by phone with a WhatsApp code, or by
                    email with their own password. Platform admins use email.
                  </p>
                </div>
              </div>
              <button
                aria-label="Close invitation"
                className="icon-button subtle"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </header>
            {inviteOutcome ? (
              <div className="people-invite-form">
                <InviteLinkShare id="people-invite-link" link={inviteOutcome.inviteLink} />
                <div className="account-drawer-actions">
                  <button
                    className="primary-button"
                    onClick={() => {
                      setInviteOutcome(null);
                      setOpen(false);
                    }}
                    type="button"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
            <form
              className="people-invite-form"
              onSubmit={(event) => {
                event.preventDefault();
                void runAction("Invitation sent", submit, {
                  confirm: `Send this ${personType === "platformAdmin" ? "platform admin" : "business personnel"} invitation?`,
                  confirmFr: `Envoyer cette invitation ${personType === "platformAdmin" ? "d’administrateur de plateforme" : "de membre d’entreprise"} ?`,
                });
              }}
            >
              {error && <div className="error-box">{error}</div>}
              <fieldset className="people-invite-type">
                <legend>Access type</legend>
                {canInviteAdmins && (
                  <label>
                    <input
                      checked={personType === "platformAdmin"}
                      name="personType"
                      onChange={() => setPersonType("platformAdmin")}
                      type="radio"
                    />
                    <span>
                      <strong>Platform admin</strong>
                      <small>Access to authorized admin console sections</small>
                    </span>
                  </label>
                )}
                {canInviteBusiness && (
                  <label>
                    <input
                      checked={personType === "businessPerson"}
                      name="personType"
                      onChange={() => setPersonType("businessPerson")}
                      type="radio"
                    />
                    <span>
                      <strong>Business person</strong>
                      <small>Staff access for one business</small>
                    </span>
                  </label>
                )}
              </fieldset>
              <div className="people-invite-fields">
                {personType === "businessPerson" && (
                  <InviteMethodSwitch
                    disabled={submitting}
                    method={method}
                    onChange={setMethod}
                  />
                )}
                <label>
                  <span>Full name</span>
                  <input
                    autoComplete="name"
                    name="fullName"
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Full name"
                    required
                    value={fullName}
                  />
                </label>
                {byPhone ? (
                  <CustomerPhoneField
                    disabled={submitting}
                    id="people-invite-phone"
                    initialCountryCode={phoneCountryForBusiness(
                      businesses.find((candidate) => candidate.id === businessId),
                    )}
                    label="WhatsApp number"
                    onChange={setPhone}
                    required
                    value={phone}
                  />
                ) : (
                <label>
                  <span>Email address</span>
                  <input
                    autoComplete="email"
                    name="email"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="Email address"
                    required
                    type="email"
                    value={email}
                  />
                </label>
                )}
                {personType === "platformAdmin" ? (
                  <label>
                    <span>Platform admin role</span>
                    <select
                      value={platformAdminRole}
                      onChange={(event) =>
                        setPlatformAdminRole(event.target.value)
                      }
                    >
                      {roleOptions.map((option) => (
                        <option key={option.key} value={option.key}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label>
                      <span>Business</span>
                      <select
                        onChange={(event) => setBusinessId(event.target.value)}
                        required
                        value={businessId}
                      >
                        <option disabled value="">
                          Select a business
                        </option>
                        {businesses.map((business) => (
                          <option key={business.id} value={business.id}>
                            {text(business.name, business.id)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="people-invite-role-note">
                      <strong>Business staff</strong>
                      <span>
                        Ownership can be transferred after the invitation is
                        accepted.
                      </span>
                    </div>
                    <fieldset className="people-permission-picker">
                      <legend>Business permissions</legend>
                      <p>
                        Grant only the tools this person needs. Access can be
                        adjusted later.
                      </p>
                      <div>
                        {businessStaffPermissionOptions.map((permission) => {
                          const requiredService =
                            businessPermissionRequiredService[permission];
                          const selectedBusiness = businesses.find(
                            (candidate) => candidate.id === businessId,
                          );
                          const notYetOffered = Boolean(
                            requiredService &&
                              !businessOffersService(
                                  selectedBusiness,
                                  requiredService,
                              ),
                          );
                          return (
                            <label key={permission}>
                              <input
                                checked={businessPermissions.includes(
                                  permission,
                                )}
                                onChange={(event) =>
                                  setBusinessPermissions((current) =>
                                    event.target.checked
                                      ? [...current, permission]
                                      : current.filter(
                                          (item) => item !== permission,
                                        ),
                                  )
                                }
                                type="checkbox"
                              />
                              <span>
                                {businessPermissionLabel(permission)}
                                {notYetOffered && (
                                  <small className="permission-note"> · not yet offered</small>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  </>
                )}
              </div>
              <div className="people-invite-note">
                <Shield size={17} />
                <span>
                  {byPhone
                    ? "No password is needed. The person gets a WhatsApp message with an Accept button and signs in with a code sent to that number. The invitation expires and access remains inactive until it is accepted."
                    : "No password is collected here. The invitation expires and access remains inactive until it is accepted."}
                </span>
              </div>
              <div className="account-drawer-actions">
                <button
                  className="secondary-button"
                  disabled={submitting}
                  onClick={() => setOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  aria-busy={submitting}
                  className="primary-button"
                  data-loading={submitting || undefined}
                  disabled={submitting}
                  type="submit"
                >
                  <Send size={15} />
                  {submitting ? "Sending..." : "Send invitation"}
                </button>
              </div>
            </form>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

function relatedRecordTitle(item: FirestoreRow, fallback: string) {
  return text(
      item.trackingCode ??
      item.purchaseCode ??
      item.title ??
      item.carTitle ??
      item.id,
      fallback,
  );
}

function relatedContactSummary(item: FirestoreRow) {
  return [
    item.senderName ? `Sender ${text(item.senderName, "")}` : null,
    item.receiverName ? `Receiver ${text(item.receiverName, "")}` : null,
    item.buyerName ? `Buyer ${text(item.buyerName, "")}` : null,
    item.customerName ? `Customer ${text(item.customerName, "")}` : null,
    item.ownerName ? `Owner ${text(item.ownerName, "")}` : null,
    item.customerEmail ??
      item.buyerEmail ??
      item.ownerEmail ??
      item.senderEmail,
    item.customerPhone ??
      item.buyerPhone ??
      item.ownerPhone ??
      item.senderPhone ??
      item.receiverPhone,
  ]
    .filter(Boolean)
    .join(" • ");
}

function relatedRecordMeta(item: FirestoreRow, statusField = "status") {
  return [
    statusLabel(item[statusField]),
    item.destinationCountryName,
    item.paymentStatus,
    optionalMoney(
      item.price ?? item.totalCost ?? item.depositAmount,
      text(item.depositCurrency, "USD"),
    ),
    relatedContactSummary(item),
  ]
    .filter(Boolean)
    .join(" • ");
}

function BusinessesView({
  businesses,
  users,
  cars,
  shipments,
  transports,
  parkedCars,
  purchases,
  destinations,
  contactReferences,
  applications,
  notifications,
  supportRequests,
  runAction,
  focusBusinessId = "",
  isSuperAdmin = false,
}: {
  businesses: FirestoreRow[];
  users: FirestoreRow[];
  cars: FirestoreRow[];
  shipments: FirestoreRow[];
  transports: FirestoreRow[];
  parkedCars: FirestoreRow[];
  purchases: FirestoreRow[];
  destinations: FirestoreRow[];
  contactReferences: FirestoreRow[];
  applications: FirestoreRow[];
  notifications: FirestoreRow[];
  supportRequests: FirestoreRow[];
  runAction: ActionRunner;
  /** A bell click (platform activity alert): open this business. */
  focusBusinessId?: string;
  /** Only a super admin may approve a business without Stripe. */
  isSuperAdmin?: boolean;
}) {
  const testRecords = useTestRecords();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [serviceNote, setServiceNote] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [enabledServices, setEnabledServices] = useState<string[]>(
    defaultBusinessServiceIds,
  );
  const [search, setSearch] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(
    focusBusinessId,
  );
  // A bell click while this tab is already open: show that business, clearing
  // a search that would hide it.
  useEffect(() => {
    if (!focusBusinessId) return;
    setSearch("");
    setSelectedBusinessId(focusBusinessId);
  }, [focusBusinessId]);
  const assignableUsers = useMemo(() => {
    return users
        .filter((user) => user._inferred !== true)
        .filter((user) => user.hasProfile !== false)
        .filter((user) => user.hasAuth !== false)
        .filter((user) => text(user.role, "customer") !== "admin")
        .sort((a, b) => userDisplayName(a).localeCompare(userDisplayName(b)));
  }, [users]);

  function toggleService(serviceId: string) {
    setEnabledServices((current) =>
      current.includes(serviceId)
        ? current.filter((item) => item !== serviceId)
        : [...current, serviceId],
    );
  }

  async function saveBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabledServices.length) {
      throw new Error("Choose at least one service for this business.");
    }
    if (!addressLine1.trim() || !city.trim() || !country.trim()) {
      throw new Error(
        "A complete headquarters address is required (street, city, and country).",
      );
    }
    if (country.trim() === "United States" && !state.trim()) {
      throw new Error(
        "A US state is required for a United States headquarters address.",
      );
    }
    await httpsCallable(
      functions,
      "createAdminBusiness",
    )({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      enabledServices,
      serviceNote: serviceNote.trim(),
      addressLine1: addressLine1.trim(),
      city: city.trim(),
      country: country.trim(),
      state: country.trim() === "United States" ? state.trim() : state.trim(),
      postalCode: postalCode.trim(),
      status: "pending",
    });
    setName("");
    setPhone("");
    setEmail("");
    setServiceNote("");
    setAddressLine1("");
    setCity("");
    setCountry("");
    setState("");
    setPostalCode("");
    setEnabledServices(defaultBusinessServiceIds);
  }

  async function updateMembership({
    userId,
    role,
    businessId,
  }: {
    userId: string;
    role: "businessOwner" | "staff" | "customer";
    businessId?: string;
  }) {
    await httpsCallable(
      functions,
      "updateBusinessMembership",
    )({
      userId,
      role,
      businessId: role === "customer" ? "" : businessId,
    });
  }

  async function createMissingBusinessProfile(business: FirestoreRow) {
    await httpsCallable(
      functions,
      "createMissingBusinessProfile",
    )({
      businessId: business.id,
      name: text(business.name, business.id),
      phone: text(business.phone, ""),
      email: text(business.email, ""),
      serviceNote: "Created from existing marketplace or operations records.",
      status: text(business.businessStatus, "approved"),
      enabledServices: Array.isArray(business.enabledServices)
        ? business.enabledServices
        : defaultBusinessServiceIds,
    });
  }

  const needle = search.trim().toLowerCase();
  const filteredBusinesses = needle
    ? businesses.filter((business) =>
        [
          business.name,
          business.id,
          business.email,
          business.phone,
          business.serviceNote,
        ]
          .map((value) => String(value ?? "").toLowerCase())
          .join(" ")
          .includes(needle),
      )
    : businesses;
  const activeBusiness =
    filteredBusinesses.find((business) => business.id === selectedBusinessId) ??
    filteredBusinesses[0] ??
    null;

  function slicesFor(business: FirestoreRow) {
    return {
      members: users.filter(
        (user) => belongsToBusiness(user, business) && isBusinessMember(user),
      ),
      cars: cars.filter((item) => belongsToBusiness(item, business)),
      shipments: shipments.filter((item) => belongsToBusiness(item, business)),
      transports: transports.filter((item) =>
        belongsToBusiness(item, business),
      ),
      parkedCars: parkedCars.filter((item) =>
        belongsToBusiness(item, business),
      ),
      purchases: purchases.filter((item) => belongsToBusiness(item, business)),
      destinations: destinations.filter((item) =>
        belongsToBusiness(item, business),
      ),
      contactReferences: contactReferences.filter((item) =>
        belongsToBusiness(item, business),
      ),
      applications: applications.filter((item) =>
        belongsToBusiness(item, business),
      ),
      notifications: notifications.filter((item) =>
        belongsToBusiness(item, business),
      ),
      supportRequests: supportRequests.filter((item) =>
        belongsToBusiness(item, business),
      ),
    };
  }

  function openWorkCount(business: FirestoreRow) {
    const slices = slicesFor(business);
    return (
      countWhere(slices.shipments, (item) => rowStatus(item) === "pending") +
      countWhere(
        slices.purchases,
        (item) => rowStatus(item, "purchaseStatus") === "pending",
      ) +
      slices.applications.length +
      businessVerificationActionCount(business) +
      countWhere(
        slices.supportRequests,
        (item) => rowStatus(item, "status") !== "closed",
      )
    );
  }

  return (
    <div className="stack">
      <section className="page-hero">
        <div>
          <h2>Business network</h2>
          <p>
            Pick a partner to manage its people, listings, services, payments,
            and support history in one place.
          </p>
        </div>
        <div className="page-hero-stats">
          <span>
            Pending{" "}
            <b>
              {countWhere(businesses, (item) => rowStatus(item) === "pending")}
            </b>
          </span>
          <span>
            Approved{" "}
            <b>
              {countWhere(businesses, (item) => rowStatus(item) === "approved")}
            </b>
          </span>
          {countWhere(businesses, (item) => item._inferred === true) > 0 && (
            <span className="warn">
              Missing profiles{" "}
              <b>{countWhere(businesses, (item) => item._inferred === true)}</b>
            </span>
          )}
        </div>
      </section>

      {showAddForm && (
        <form
          className="add-business-form"
          onSubmit={(event) =>
            runAction(
            "Business saved",
            async () => {
              await saveBusiness(event);
              setShowAddForm(false);
            },
            {
                confirm: "Save this business record?",
                confirmFr: "Enregistrer ce dossier entreprise ?",
            },
            )
          }
        >
          <div className="add-business-grid">
            <input
              required
              placeholder="Business name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <input
              placeholder="Phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
            <input
              autoComplete="email"
              placeholder="Email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <input
              placeholder="Review note"
              value={serviceNote}
              onChange={(event) => setServiceNote(event.target.value)}
            />
            <input
              required
              autoComplete="street-address"
              placeholder="Street address"
              value={addressLine1}
              onChange={(event) => setAddressLine1(event.target.value)}
            />
            <SearchableSelect
              emptyMessage="No countries match your search."
              label="Country"
              listLabel="Business country options"
              onChange={(value) => {
                setCountry(value);
                setState("");
                setCity("");
              }}
              options={COUNTRY_CATALOG.map((item) => ({
                label: item.name,
                keywords: `${item.code} ${item.name}`,
                value: item.name,
              }))}
              placeholder="Search or choose a country"
              value={country}
            />
            {country === "United States" ? (
              <SearchableSelect
                emptyMessage="No states match your search."
                label="State"
                listLabel="Business state options"
                onChange={(value) => {
                  setState(value);
                  setCity("");
                }}
                options={Object.entries(US_STATE_NAMES).map(([code, name]) => ({
                  label: name,
                  keywords: `${code} ${name}`,
                  value: code,
                }))}
                placeholder="Search or choose a state"
                value={state}
              />
            ) : (
              <input
                placeholder="State or region (optional)"
                value={state}
                onChange={(event) => setState(event.target.value)}
              />
            )}
            {country === "United States" && state ? (
              <SearchableSelect
                emptyMessage="No cities match your search."
                label="City"
                listLabel="Business city options"
                onChange={setCity}
                options={[
                  ...(CITIES_BY_STATE[state] ?? []),
                  ...(city && !(CITIES_BY_STATE[state] ?? []).includes(city)
                    ? [city]
                    : []),
                ].map((item) => ({label: item, value: item}))}
                placeholder="Search or choose a city"
                value={city}
              />
            ) : (
              <input
                required
                placeholder="City"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            )}
            <input
              autoComplete="postal-code"
              placeholder={
                country === "United States" ? "Postal code" : "Postal code (optional)"
              }
              required={country === "United States"}
              value={postalCode}
              onChange={(event) => setPostalCode(event.target.value)}
            />
          </div>
          <div className="checkbox-group" aria-label="Business services">
            {businessServices.map((service) => (
              <label key={service.id}>
                <input
                  checked={enabledServices.includes(service.id)}
                  onChange={() => toggleService(service.id)}
                  type="checkbox"
                />
                {service.label}
              </label>
            ))}
          </div>
          <div className="add-business-actions">
            <button
              className="ghost-button"
              type="button"
              onClick={() => setShowAddForm(false)}
            >
              Cancel
            </button>
            <button className="primary-button" type="submit">
              Create business
            </button>
          </div>
        </form>
      )}

      <div className="master-detail">
        <aside className="master-list">
          <div className="master-list-head">
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="Search businesses"
            />
            <button
              className="primary-button compact"
              type="button"
              onClick={() => setShowAddForm((value) => !value)}
            >
              {showAddForm ? "Close" : "Add"}
            </button>
          </div>
          <div className="master-list-scroll">
            {filteredBusinesses.map((business) => {
              const open = openWorkCount(business);
              const active = activeBusiness?.id === business.id;
              return (
                <button
                  key={business.id}
                  className={`master-row ${active ? "active" : ""}`}
                  onClick={() => setSelectedBusinessId(business.id)}
                  type="button"
                >
                  <span className="master-avatar">
                    {businessInitials(text(business.name, business.id))}
                  </span>
                  <span className="master-row-main">
                    <strong data-no-translate>{text(business.name, business.id)}</strong>
                    <small>{businessStatusLabel(business)}</small>
                    {businessRequestedInventory(business) && (
                      <span className="status-pill compact warning">
                        Requested Inventory
                      </span>
                    )}
                    {isTestRecord(testRecords, "business", business.id) && (
                      <span className="status-pill compact muted">Test</span>
                    )}
                  </span>
                  {open > 0 && <span className="master-badge">{open}</span>}
                </button>
              );
            })}
            {filteredBusinesses.length === 0 && (
              <EmptyState
                text={
                  businesses.length === 0
                    ? "No business profiles are currently loaded."
                    : "No businesses match this search."
                }
              />
            )}
          </div>
        </aside>

        <div className="detail-pane">
          {activeBusiness ? (
            <BusinessWorkspace
              key={activeBusiness.id}
              business={activeBusiness}
              assignableUsers={assignableUsers}
              {...slicesFor(activeBusiness)}
              createMissingBusinessProfile={createMissingBusinessProfile}
              updateMembership={updateMembership}
              runAction={runAction}
              isSuperAdmin={isSuperAdmin}
            />
          ) : (
            <div className="detail-empty">
              <Building2 size={36} />
              <p>Select a business to open its workspace.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function businessInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function businessStatusLabel(business: FirestoreRow) {
  if (business._inferred === true) return "Missing profile";
  return statusLabel(business.status);
}

function CreateBusinessStaffForm({
  business,
  runAction,
}: {
  business: FirestoreRow;
  runAction: ActionRunner;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<InviteMethod>("phone");
  const [phone, setPhone] = useState("");
  const [inviteOutcome, setInviteOutcome] = useState<StaffInviteResult | null>(null);
  const [businessPermissions, setBusinessPermissions] = useState<string[]>([
    "profile",
    "people",
  ]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setFullName("");
    setEmail("");
    setPhone("");
    setBusinessPermissions(["profile", "people"]);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (method === "phone" && !isValidE164(phone)) {
      const problem = "Enter the person's WhatsApp number with its country code.";
      setError(problem);
      throw new Error(problem);
    }
    setSubmitting(true);
    setError("");
    setInviteOutcome(null);
    let outcome: StaffInviteResult | null = null;
    try {
      const answer = await inviteMarketplaceBusinessMember({
        fullName: fullName.trim(),
        ...(method === "phone"
          ? { method: "phone", phone: normalizePhone(phone) }
          : { method: "email", email: email.trim().toLowerCase() }),
        businessId: business.id,
        businessPermissions,
        locale: currentInterfaceLocale(),
      });
      outcome = staffInviteResultFrom(answer.data);
    } catch (submitError) {
      const friendly = inviteErrorMessage(submitError);
      setError(friendly);
      throw new Error(friendly);
    } finally {
      setSubmitting(false);
    }
    reset();
    if (outcome?.channel === "phone") setInviteOutcome(outcome);
  }

  return (
    <form
      className="membership-form staff-create-form"
      onSubmit={(event) => {
        // Before the confirmation: the browser must not submit the form
        // natively while the dialog is open.
        event.preventDefault();
        void runAction("Business staff invitation sent", () => submit(event), {
          confirm: `Send this staff invitation for ${text(business.name, business.id)}?`,
          confirmFr: `Envoyer cette invitation de membre de l’équipe pour ${text(business.name, business.id)} ?`,
        });
      }}
    >
      <span className="form-note strong">
        Invite staff to {text(business.name, business.id)}
      </span>
      {error && <div className="error-box">{error}</div>}
      {inviteOutcome && (inviteNeedsSharing(inviteOutcome) ? (
        <InviteLinkShare id={`staff-invite-link-${business.id}`} link={inviteOutcome.inviteLink} />
      ) : (
        <div className="info-band" role="status">
          {STAFF_INVITE_COPY.sentOnWhatsApp}{" "}
          <span data-no-translate>{inviteOutcome.phoneMasked}</span>
        </div>
      ))}
      <InviteMethodSwitch disabled={submitting} method={method} onChange={setMethod} />
      <input
        required
        autoComplete="name"
        name={`staff-name-${business.id}`}
        placeholder="Name"
        value={fullName}
        onChange={(event) => setFullName(event.target.value)}
      />
      {method === "phone" ? (
        <CustomerPhoneField
          disabled={submitting}
          id={`staff-phone-${business.id}`}
          initialCountryCode={phoneCountryForBusiness(business)}
          label="WhatsApp number"
          onChange={setPhone}
          required
          value={phone}
        />
      ) : (
      <input
        required
        autoComplete="username"
        name={`staff-email-${business.id}`}
        placeholder="Email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      )}
      <fieldset className="people-permission-picker compact">
        <legend>Business permissions</legend>
        <div>
          {businessStaffPermissionOptions.map((permission) => {
            const requiredService =
              businessPermissionRequiredService[permission];
            const notYetOffered = Boolean(
              requiredService &&
                !businessOffersService(business, requiredService),
            );
            return (
              <label key={permission}>
                <input
                  checked={businessPermissions.includes(permission)}
                  onChange={(event) =>
                    setBusinessPermissions((current) =>
                      event.target.checked
                        ? [...current, permission]
                        : current.filter((item) => item !== permission),
                    )
                  }
                  type="checkbox"
                />
                <span>
                  {businessPermissionLabel(permission)}
                  {notYetOffered && (
                    <small className="permission-note"> · not yet offered</small>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="form-note">
        {method === "phone"
          ? "No password is needed. The person gets a WhatsApp message with an Accept button and signs in with a code sent to that number."
          : "No password is collected. The person will set one from the expiring email invitation."}
      </p>
      <button
        aria-busy={submitting}
        className="primary-button"
        data-loading={submitting || undefined}
        disabled={submitting}
      >
        {submitting ? "Sending..." : "Send invitation"}
      </button>
    </form>
  );
}

function BusinessSupportRequestForm({
  businesses,
  draft,
  onDraftChange,
  runAction,
}: {
  businesses: FirestoreRow[];
  draft: SupportDraft;
  onDraftChange: (draft: SupportDraft) => void;
  runAction: ActionRunner;
}) {
  const businessOptions = businesses.filter(
    (business) => business._inferred !== true,
  );
  const selectedBusiness = businessOptions.find(
    (business) => business.id === draft.businessId,
  );
  const canSend = Boolean(
    draft.businessId &&
    draft.subject.trim() &&
    draft.message.trim() &&
    businessOptions.length > 0,
  );

  function update(patch: Partial<SupportDraft>) {
    onDraftChange({...draft, ...patch});
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.businessId) throw new Error("Choose a business.");
    if (!draft.subject.trim()) throw new Error("Enter a request subject.");
    if (!draft.message.trim()) throw new Error("Enter a request message.");
    await sendBusinessSupportRequest(draft);
    onDraftChange(emptySupportDraft(draft.businessId));
  }

  return (
    <form
      className="support-request-form"
      onSubmit={(event) =>
        runAction("Support request sent", () => submit(event), {
          confirm: "Send this support request?",
          confirmFr: "Envoyer cette demande de support ?",
        })
      }
    >
      <div className="support-request-grid">
        <label>
          Business
          <select
            required
            value={draft.businessId}
            onChange={(event) => update({businessId: event.target.value})}
          >
            <option value="">Choose business</option>
            {businessOptions.map((business) => (
              <option key={business.id} value={business.id}>
                {text(business.name, business.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            value={draft.priority}
            onChange={(event) => update({ priority: event.target.value })}
          >
            {supportPriorities.map((priority) => (
              <option key={priority} value={priority}>
                {priority === "normal"
                  ? "Normal"
                  : priority === "urgent"
                    ? "Urgent"
                    : "Blocked"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Customer name
          <input
            placeholder="Customer name"
            value={draft.customerName}
            onChange={(event) => update({customerName: event.target.value})}
          />
        </label>
        <label>
          Customer email
          <input
            inputMode="email"
            placeholder="Customer email"
            type="email"
            value={draft.customerEmail}
            onChange={(event) => update({customerEmail: event.target.value})}
          />
        </label>
        <label>
          Customer phone
          <input
            inputMode="tel"
            placeholder="Customer phone"
            value={draft.customerPhone}
            onChange={(event) => update({customerPhone: event.target.value})}
          />
        </label>
        <label className="wide">
          Subject
          <input
            required
            placeholder="What should the business handle?"
            value={draft.subject}
            onChange={(event) => update({subject: event.target.value})}
          />
        </label>
        <label className="wide support-message-field">
          Message
          <textarea
            required
            placeholder="Describe the request, what the customer needs, and any deadline."
            value={draft.message}
            onChange={(event) => update({message: event.target.value})}
          />
        </label>
      </div>
      {draft.relatedId && (
        <div className="support-related-record">
          <span>
            Related: <b>{draft.relatedLabel || draft.relatedId}</b>
            {draft.relatedCollection ? ` (${draft.relatedCollection})` : ""}
          </span>
          <button
            className="ghost-button"
            onClick={() =>
              update({ relatedCollection: "", relatedId: "", relatedLabel: "" })
            }
            type="button"
          >
            Clear
          </button>
        </div>
      )}
      <div className="support-request-actions">
        <span>
          {selectedBusiness
            ? `Sends to ${text(selectedBusiness.name, selectedBusiness.id)} and records an audit log.`
            : "Choose a business before sending."}
        </span>
        <button className="primary-button" disabled={!canSend} type="submit">
          <Send size={16} />
          Send request
        </button>
      </div>
    </form>
  );
}

const workspaceSections = [
  "overview",
  "verification",
  "people",
  "listings",
  "services",
  "payments",
  "support",
  "reviews",
] as const;

type WorkspaceSection = (typeof workspaceSections)[number];

function workspaceSectionLabel(section: WorkspaceSection) {
  return {
    overview: "Overview",
    verification: "Verification",
    people: "People",
    listings: "Listings",
    services: "Services",
    payments: "Payments",
    support: "Support",
    reviews: "Reviews",
  }[section];
}

function optionalVerificationText(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function businessVerificationReviewNote(business: FirestoreRow) {
  const review = business.verificationReview;
  if (review && typeof review === "object" && !Array.isArray(review)) {
    return (
      optionalVerificationText((review as Record<string, unknown>).note) ||
      optionalVerificationText(business.reviewNote)
    );
  }
  return optionalVerificationText(business.reviewNote);
}

function verificationAppliesTo(item: BusinessVerificationItem) {
  return item.services.length === 0
    ? "All businesses"
    : item.services.map(businessServiceLabel).join(", ");
}

function stripeVerificationStateLabel(
  state: BusinessStripeVerification["state"],
) {
  if (state === "ready") return "Complete";
  if (state === "pending") return "Pending";
  if (state === "action_required") return "Action required";
  return "Not started";
}

function BusinessVerificationPanel({
  business,
  items,
  summary,
  stripe,
  reviewNote,
  onReviewNoteChange,
  onStatusChange,
  onVerifySubmitted,
  onRefreshStripe,
  onSave,
  onApprove,
  onApproveWithBypass,
  canApproveWithoutStripe: superAdminMayApproveWithoutStripe = false,
  onApproveWithoutStripe,
  onRequestChanges,
  runAction,
}: {
  business: FirestoreRow;
  items: BusinessVerificationItem[];
  summary: BusinessVerificationSummary;
  stripe: BusinessStripeVerification;
  reviewNote: string;
  onReviewNoteChange: (value: string) => void;
  onStatusChange: (documentId: string, status: VerificationStatus) => void;
  onVerifySubmitted: () => void;
  onRefreshStripe: () => Promise<void>;
  onSave: () => Promise<void>;
  onApprove: () => Promise<void>;
  onApproveWithBypass: () => Promise<void>;
  /** A super admin may approve before Stripe is set up (owner, 2026-11-12). */
  canApproveWithoutStripe?: boolean;
  onApproveWithoutStripe?: () => Promise<void>;
  onRequestChanges: () => Promise<void>;
  runAction: ActionRunner;
}) {
  const platformBlockers =
    summary.missing + summary.submitted + summary.needsChanges;
  const blockers = platformBlockers + (stripe.ready ? 0 : 1);
  const approvalReady = stripe.ready && summary.approvalReady;
  const approved = rowStatus(business) === "approved";
  const canApproveWithBypass =
    !approved && stripe.ready && !summary.approvalReady;
  const canApproveWithoutStripe =
    !approved && !stripe.ready && superAdminMayApproveWithoutStripe && Boolean(onApproveWithoutStripe);
  const canVerifySubmitted = items.some((item) => item.status === "submitted");
  const stripeDueCount = stripe.currentlyDue.length + stripe.pastDue.length;

  return (
    <div className="workspace-section">
      <div
        className={`verification-readiness ${approvalReady ? "ready" : "blocked"}`}
      >
        <div>
          <strong>
            {approvalReady
              ? "Ready to approve"
              : "Stripe setup or platform documents still need review"}
          </strong>
          <span>
            {approvalReady
              ? "Stripe and required Laawol service documents are complete."
              : `${blockers} approval item${blockers === 1 ? "" : "s"} must be completed before approval.`}
          </span>
        </div>
        <span className="status-pill">
          {stripe.ready ? "Stripe complete" : "Stripe blocked"}
        </span>
      </div>

      {canApproveWithoutStripe && (
        <div className="info-band">
          Stripe is not set up yet. As a super admin you can approve this
          business now: card payments are kept by Laawol and paid out once
          the business connects Stripe. Missing Laawol documents are bypassed
          too, and the override is saved on the verification review.
        </div>
      )}

      {canApproveWithBypass && (
        <div className="info-band">
          Stripe is complete. If the remaining Laawol documents are not needed
          for this business, use the bypass approval action so the override is
          recorded on the verification review.
        </div>
      )}

      <div className="verification-summary-grid">
        <div>
          <b>{summary.total}</b>
          <span>Platform docs</span>
        </div>
        <div>
          <b>{summary.verified}</b>
          <span>Verified</span>
        </div>
        <div>
          <b>{summary.submitted + summary.needsChanges}</b>
          <span>Needs review</span>
        </div>
        <div>
          <b>{summary.missing}</b>
          <span>Missing</span>
        </div>
      </div>

      <article
        className={`verification-card stripe-card status-${stripe.state}`}
      >
        <header>
          <div>
            <strong>Stripe verification</strong>
            <small>Identity, legal, tax, and bank details</small>
          </div>
          <span
            className={`status-pill compact ${stripe.ready ? "" : "warning"}`}
          >
            {stripeVerificationStateLabel(stripe.state)}
          </span>
        </header>
        <p>{stripe.helperText}</p>
        <div className="verification-evidence">
          <span>
            {stripe.stripeAccountId
              ? `Account: ${stripe.stripeAccountId}`
              : "No Stripe account connected yet"}
          </span>
          {stripeDueCount > 0 && (
            <span>
              <strong>{stripeDueCount}</strong>{" "}
              {stripeDueCount === 1
                ? "Stripe requirement due"
                : "Stripe requirements due"}
            </span>
          )}
          {stripe.pendingVerification.length > 0 && (
            <span>
              <strong>{stripe.pendingVerification.length}</strong> pending with
              Stripe
            </span>
          )}
          <button
            className="secondary-button"
            disabled={!stripe.stripeAccountId}
            onClick={() =>
              runAction("Stripe status refreshed", onRefreshStripe)
            }
            type="button"
          >
            Refresh Stripe status
          </button>
        </div>
      </article>

      <div className="verification-list">
        {items.length === 0 && (
          <article className="verification-card status-verified">
            <header>
              <div>
                <strong>No Laawol service documents required</strong>
                <small>
                  Stripe still handles identity, tax, legal, and bank checks.
                </small>
              </div>
              <span className="status-pill compact">Complete</span>
            </header>
            <p>
              The selected services do not require extra Laawol licenses or
              authority documents.
            </p>
          </article>
        )}
        {items.map((item) => (
          <article
            className={`verification-card status-${item.status}`}
            key={item.id}
          >
            <header>
              <div>
                <strong>{item.label}</strong>
                <small>{verificationAppliesTo(item)}</small>
              </div>
              <span className="status-pill compact">
                {statusLabel(item.status)}
              </span>
            </header>
            <p>{item.description}</p>
            <div className="verification-evidence">
              {item.evidence.present ? (
                item.evidence.url ? (
                  <a
                    className="link-button"
                    href={item.evidence.url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open document
                    <ArrowUpRight size={14} />
                  </a>
                ) : (
                  <span>Uploaded: {item.evidence.label}</span>
                )
              ) : (
                <span className="verification-missing">
                  No file uploaded yet
                </span>
              )}
              <label>
                Review status
                <select
                  value={item.status}
                  onChange={(event) =>
                    onStatusChange(
                      item.id,
                      event.target.value as VerificationStatus,
                    )
                  }
                >
                  {VERIFICATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {statusLabel(status)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {item.reviewNote && (
              <small className="verification-note">{item.reviewNote}</small>
            )}
          </article>
        ))}
      </div>

      <label className="review-note-field">
        Review note
        <textarea
          placeholder="Explain missing documents, expiry issues, or why a document is not applicable."
          value={reviewNote}
          onChange={(event) => onReviewNoteChange(event.target.value)}
        />
      </label>

      <div className="verification-actions">
        <button
          className="ghost-button"
          disabled={!canVerifySubmitted}
          type="button"
          onClick={onVerifySubmitted}
        >
          Verify submitted
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={() =>
            runAction("Business verification saved", onSave, {
              confirm: "Save this business verification checklist?",
              confirmFr: "Enregistrer cette liste de vérification entreprise ?",
            })
          }
        >
          Save checklist
        </button>
        <button
          className="secondary-button"
          disabled={approved}
          type="button"
          onClick={() =>
            runAction("Business changes requested", onRequestChanges, {
              confirm:
                "Request changes from this business? They will need to respond before approval.",
              confirmFr:
                "Demander des modifications à cette entreprise ? Elle devra répondre avant l’approbation.",
            })
          }
        >
          Request changes
        </button>
        <button
          className="primary-button"
          disabled={approved || !approvalReady}
          type="button"
          onClick={() =>
            runAction("Business approved", onApprove, {
              confirm:
                "Approve this business? Customers will be able to see and use this business after approval.",
              confirmFr:
                "Approuver cette entreprise ? Les clients pourront voir et utiliser cette entreprise après approbation.",
            })
          }
        >
          Approve business
        </button>
        {canApproveWithBypass && (
          <button
            className="primary-button warning"
            type="button"
            onClick={() =>
              runAction(
                "Business approved with document bypass",
                onApproveWithBypass,
                {
                  confirm:
                    "Bypass Laawol documents and approve this business? Stripe is complete, and this override will be saved on the verification review.",
                  confirmFr:
                    "Contourner les documents Laawol et approuver cette entreprise ? Stripe est terminé, et cette exception sera enregistrée dans l’examen de vérification.",
                },
              )
            }
          >
            Bypass platform docs and approve
          </button>
        )}
        {canApproveWithoutStripe && onApproveWithoutStripe && (
          <button
            className="primary-button warning"
            type="button"
            onClick={() =>
              runAction(
                "Business approved without Stripe",
                onApproveWithoutStripe,
                {
                  confirm:
                    "Approve this business without Stripe? Customers can see and use it now. Card payments are kept by Laawol and paid out once the business connects Stripe. Missing Laawol documents are bypassed too.",
                  confirmFr:
                    "Approuver cette entreprise sans Stripe ? Les clients peuvent la voir et l’utiliser dès maintenant. Les paiements par carte sont gardés par Laawol et versés quand l’entreprise connecte Stripe. Les documents Laawol manquants sont aussi contournés.",
                },
              )
            }
          >
            Approve without Stripe
          </button>
        )}
      </div>
    </div>
  );
}

function BusinessWorkspace({
  business,
  members,
  assignableUsers,
  cars,
  shipments,
  transports,
  parkedCars,
  purchases,
  destinations,
  contactReferences,
  applications,
  notifications,
  supportRequests,
  createMissingBusinessProfile,
  updateMembership,
  runAction,
  isSuperAdmin = false,
}: {
  business: FirestoreRow;
  members: FirestoreRow[];
  assignableUsers: FirestoreRow[];
  cars: FirestoreRow[];
  shipments: FirestoreRow[];
  transports: FirestoreRow[];
  parkedCars: FirestoreRow[];
  purchases: FirestoreRow[];
  destinations: FirestoreRow[];
  contactReferences: FirestoreRow[];
  applications: FirestoreRow[];
  notifications: FirestoreRow[];
  supportRequests: FirestoreRow[];
  createMissingBusinessProfile: (business: FirestoreRow) => Promise<void>;
  updateMembership: (payload: {
    userId: string;
    role: "businessOwner" | "staff" | "customer";
    businessId?: string;
  }) => Promise<void>;
  runAction: ActionRunner;
  isSuperAdmin?: boolean;
}) {
  const [section, setSection] = useState<WorkspaceSection>("overview");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedRole, setSelectedRole] =
    useState<(typeof businessRoleOptions)[number]>("staff");
  const [supportDraft, setSupportDraft] = useState<SupportDraft>(() =>
    emptySupportDraft(text(business.id, "")),
  );
  const baseVerification = useMemo(
    () => buildBusinessVerificationChecklist(business),
    [business],
  );
  const [documentStatusDraft, setDocumentStatusDraft] = useState<
    Record<string, VerificationStatus>
  >(
    () =>
      Object.fromEntries(
        baseVerification.items.map((item) => [item.id, item.status]),
      ) as Record<string, VerificationStatus>,
  );
  const persistedReviewNote = businessVerificationReviewNote(business);
  const [reviewNote, setReviewNote] = useState(() => persistedReviewNote);

  useEffect(() => {
    setSupportDraft((current) => ({
      ...current,
      businessId: text(business.id, ""),
    }));
  }, [business.id]);

  const verificationVersion = baseVerification.items
    .map((item) => `${item.id}:${item.status}:${item.reviewNote}`)
    .join("|");

  useEffect(() => {
    setDocumentStatusDraft(
      Object.fromEntries(
        baseVerification.items.map((item) => [item.id, item.status]),
      ) as Record<string, VerificationStatus>,
    );
    setReviewNote(persistedReviewNote);
  }, [business.id, persistedReviewNote, verificationVersion]);

  const owner = members.find((user) => text(user.role, "") === "businessOwner");
  const staff = members.filter((user) => text(user.role, "") === "staff");
  const inferred = business._inferred === true;
  const testRecords = useTestRecords();
  const businessIsTest = isTestRecord(testRecords, "business", business.id);
  const verificationItems: BusinessVerificationItem[] =
    baseVerification.items.map((item) => ({
      ...item,
      status: documentStatusDraft[item.id] ?? item.status,
    }));
  const verificationSummary = summarizeVerificationItems(verificationItems);
  const stripeVerification = resolveBusinessStripeVerification(business);
  const businessApprovalReady =
    stripeVerification.ready && verificationSummary.approvalReady;

  const openShipments = countWhere(
    shipments,
    (item) => rowStatus(item) === "pending",
  );
  const openPurchases = countWhere(
    purchases,
    (item) => rowStatus(item, "purchaseStatus") === "pending",
  );
  const activeListings = countWhere(
    cars,
    (item) => rowStatus(item) === "active",
  );

  const counts: Array<[string, number]> = [
    ["Listings", cars.length],
    ["Barrels", shipments.length],
    ["Transport", transports.length],
    ["Parking", parkedCars.length],
    ["Purchases", purchases.length],
    [
      "Destinations",
      destinations.filter((item) => item.isActive === true).length,
    ],
    ["Contacts", contactReferences.length],
    [
      "Requests",
      applications.length + notifications.length + supportRequests.length,
    ],
  ];

  const openWork = [
    ...shipments.map((item) => ({
      id: `shipment-${item.id}`,
      title: relatedRecordTitle(item, "Barrel shipment"),
      subtitle: relatedRecordMeta(item),
      badge: statusLabel(item.status),
    })),
    ...purchases.map((item) => ({
      id: `purchase-${item.id}`,
      title: relatedRecordTitle(item, "Car purchase"),
      subtitle: relatedRecordMeta(item, "purchaseStatus"),
      badge: statusLabel(item.purchaseStatus),
    })),
    ...transports.map((item) => ({
      id: `transport-${item.id}`,
      title: relatedRecordTitle(item, "Transport request"),
      subtitle: relatedRecordMeta(item),
      badge: statusLabel(item.status),
    })),
    ...parkedCars.map((item) => ({
      id: `parking-${item.id}`,
      title: relatedRecordTitle(item, "Parked car"),
      subtitle: relatedRecordMeta(item),
      badge: statusLabel(item.status),
    })),
    ...applications.map((item) => ({
      id: `application-${item.id}`,
      title: text(item.businessName ?? item.name, "Business application"),
      subtitle: [item.type, item.applicantEmail, item.message]
        .filter(Boolean)
        .join(" • "),
      badge: statusLabel(item.status),
    })),
    ...notifications.map((item) => ({
      id: `notification-${item.id}`,
      title: text(item.businessName ?? item.title, "Business notification"),
      subtitle: [item.type, item.message].filter(Boolean).join(" • "),
      badge: statusLabel(item.status),
    })),
    ...supportRequests.map((item) => ({
      id: `support-${item.id}`,
      title: text(item.subject, "Support request"),
      subtitle: [
        item.priority ? `Priority ${text(item.priority, "")}` : "",
        item.customerEmail ?? item.customerName ?? item.customerPhone,
        item.relatedLabel,
        formatDate(item.createdAt),
      ]
        .filter(Boolean)
        .join(" • "),
      badge: statusLabel(item.status),
    })),
  ];

  const availableUsers = assignableUsers.filter((user) => {
    return (
      text(user.id, "") !== text(owner?.id, "") ||
      selectedRole !== "businessOwner"
    );
  });

  function assignSelectedUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedUserId) return;
    const selectedUser = assignableUsers.find(
      (user) => user.id === selectedUserId,
    );
    return runAction(
      "Business membership updated",
      async () => {
        await updateMembership({
          userId: selectedUserId,
          role: selectedRole,
          businessId: business.id,
        });
        setSelectedUserId("");
        setSelectedRole("staff");
      },
      {
        confirm:
          `Assign ${selectedUser ? userDisplayName(selectedUser) : selectedUserId} to ${text(business.name, business.id)} as ${selectedRole === "businessOwner" ? "business head" : "staff"}?`,
        confirmFr:
          `Assigner ${selectedUser ? userDisplayName(selectedUser) : selectedUserId} à ${text(business.name, business.id)} comme ${selectedRole === "businessOwner" ? "responsable entreprise" : "employé"} ?`,
      },
    );
  }

  function setVerificationStatus(documentId: string, status: VerificationStatus) {
    setDocumentStatusDraft((current) => ({...current, [documentId]: status}));
  }

  function verifySubmittedDocuments() {
    setDocumentStatusDraft((current) => {
      const next = {...current};
      for (const item of verificationItems) {
        if (item.status === "submitted") next[item.id] = "verified";
      }
      return next;
    });
  }

  async function saveVerificationReview() {
    await httpsCallable(
      functions,
      "updateBusinessVerificationReview",
    )({
      businessId: business.id,
      documents: verificationItems.map((item) => ({
        id: item.id,
        status: item.status,
        note: item.reviewNote,
      })),
      note: reviewNote.trim(),
    });
  }

  async function refreshStripeVerification() {
    await httpsCallable(
      functions,
      "refreshBusinessStripeAccountStatus",
    )({
      businessId: business.id,
    });
  }

  // Platform-admin only on the server (businesses capability). The row this
  // reads from is the live business snapshot, so the pill follows the write.
  const inventoryOn = businessHasInventory(business);
  async function switchInventoryService(enabled: boolean) {
    await httpsCallable(
      functions,
      "setBusinessInventoryService",
    )(setBusinessInventoryRequest(business.id, enabled));
  }

  // Air: customers sending by air are offered this business for every country
  // it has on. It also turns on by itself with its first flight or its first
  // air price. The rules let only a super admin write the business record.
  const airOn = shipsByAirOf(business);
  async function switchAirShipping(enabled: boolean) {
    await updateDoc(doc(db, "businesses", business.id), {
      shipsByAir: enabled,
      airCountryIds: deleteField(),
      updatedAt: serverTimestamp(),
    });
  }
  // One country at a time, when it ships to several (owner 2026-12-21).
  const airCountries = destinations.filter((item) => item.isActive === true);
  async function switchAirCountry(countryId: string) {
    await updateDoc(doc(db, "businesses", business.id), {
      ...airAfterCountrySwitch(business, airCountries.map((item) => item.id), countryId),
      updatedAt: serverTimestamp(),
    });
  }

  // Fleet (TLC plate leasing, docs/FLEET.md): platform admins only, on the server too.
  const fleetOn = fleetEnabled(business);
  async function switchFleetService(enabled: boolean) {
    await httpsCallable(
      functions,
      "fleetAction",
    )({action: "fleet_enable", businessId: business.id, enabled});
  }

  async function reviewBusiness(
    action: "approve" | "request_changes",
    options: { platformDocumentBypass?: boolean; platformStripeBypass?: boolean } = {},
  ) {
    // Without Stripe: a super admin's call, and it bypasses the documents too.
    const approveWithoutStripe =
      action === "approve" &&
      options.platformStripeBypass === true &&
      isSuperAdmin &&
      !stripeVerification.ready;
    const approveWithBypass =
      action === "approve" &&
      options.platformDocumentBypass === true &&
      (stripeVerification.ready || approveWithoutStripe);
    if (action === "approve" && !businessApprovalReady && !approveWithBypass) {
      throw new Error(
        "Complete Stripe verification and required platform documents before approval.",
      );
    }
    await saveVerificationReview();
    await httpsCallable(
      functions,
      "reviewBusinessApplication",
    )({
      businessId: business.id,
      action,
      name: text(business.name, business.id),
      phone: text(business.phone, ""),
      email: text(business.email, ""),
      website: text(business.website, ""),
      profileImageUrl: text(business.profileImageUrl, ""),
      profileImagePath: text(business.profileImagePath, ""),
      enabledServices: businessServicesFromRow(business),
      serviceNote: text(business.serviceNote, ""),
      ownerUid: text(business.ownerUid, ""),
      reviewNote: reviewNote.trim(),
      platformDocumentBypass: approveWithBypass,
      platformDocumentBypassNote: reviewNote.trim(),
      platformStripeBypass: approveWithoutStripe,
    });
  }

  return (
    <div className="workspace-detail">
      <header className="workspace-head">
        <div className="workspace-id">
          <span className="workspace-avatar">
            {businessInitials(text(business.name, business.id))}
          </span>
          <div>
            <h2 data-no-translate>{text(business.name, business.id)}</h2>
            <p>
              {[
                text(business.phone, "No phone"),
                text(business.email, "No email"),
              ].join(" • ")}
            </p>
          </div>
        </div>
        <div className="workspace-head-actions">
          {inferred ? (
            <span className="status-pill warning">Missing profile</span>
          ) : (
            <label className="field-inline">
              <span>Status</span>
              <select
                value={text(business.status, "pending")}
                onChange={({ target: { value: picked } }) =>
                  runAction(
                    "Business status updated",
                    () =>
                      commitStatusChange({
                        collectionName: "businesses",
                        targetId: business.id,
                        nextStatus: picked,
                      }),
                    {
                      confirm: `Change ${text(business.name, business.id)} status to ${statusLabel(picked)}?`,
                      confirmFr: `Changer le statut de ${text(business.name, business.id)} en ${statusLabel(picked)} ?`,
                    },
                  )
                }
              >
                {businessStatuses.map((status) => (
                  <option
                    disabled={
                      status === "approved" &&
                      !businessApprovalReady &&
                      text(business.status, "pending") !== "approved"
                    }
                    key={status}
                    value={status}
                  >
                    {statusLabel(status)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!inferred && (
            <div
              className="inventory-service-switch"
              role="group"
              aria-label="Inventory service"
            >
              <span>Inventory service</span>
              <span
                className={`status-pill compact ${inventoryOn ? "ok" : "muted"}`}
              >
                {inventoryOn ? "Inventory is on" : "Inventory is off"}
              </span>
              {businessRequestedInventory(business) && (
                <span className="status-pill compact warning">
                  Requested Inventory
                </span>
              )}
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(
                    inventoryOn ? "Inventory switched off" : "Inventory switched on",
                    () => switchInventoryService(!inventoryOn),
                    inventoryOn ?
                      {
                        confirm: `Switch Inventory off for ${text(business.name, business.id)}? Its owner and staff will lose the Inventory tab. Products and sales are kept.`,
                        confirmFr: `Désactiver l’inventaire pour ${text(business.name, business.id)} ? Son propriétaire et son personnel perdront l’onglet Inventaire. Les produits et les ventes sont conservés.`,
                      } :
                      {
                        confirm: `Switch Inventory on for ${text(business.name, business.id)}? Its owner and staff with the Inventory permission can then sell and track stock.`,
                        confirmFr: `Activer l’inventaire pour ${text(business.name, business.id)} ? Son propriétaire et le personnel ayant l’autorisation Inventaire pourront alors vendre et suivre le stock.`,
                      },
                  )
                }
                type="button"
              >
                {inventoryOn ? "Switch Inventory off" : "Switch Inventory on"}
              </button>
            </div>
          )}
          {!inferred && (
            <div
              className="inventory-service-switch"
              role="group"
              aria-label="Fleet service"
            >
              <span>Fleet service</span>
              <span
                className={`status-pill compact ${fleetOn ? "ok" : "muted"}`}
              >
                {fleetOn ? "Fleet is on" : "Fleet is off"}
              </span>
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(
                    fleetOn ? "Fleet switched off" : "Fleet switched on",
                    () => switchFleetService(!fleetOn),
                    fleetOn ?
                      {
                        confirm: `Switch Fleet off for ${text(business.name, business.id)}? Its owner and staff will lose the Fleet pages. Drivers, cars and payments are kept.`,
                        confirmFr: `Désactiver Fleet pour ${text(business.name, business.id)} ? Son propriétaire et son personnel perdront les pages Fleet. Les chauffeurs, voitures et paiements sont conservés.`,
                      } :
                      {
                        confirm: `Switch Fleet on for ${text(business.name, business.id)}? Its owner and staff with the Fleet permission can then manage drivers, cars and payments.`,
                        confirmFr: `Activer Fleet pour ${text(business.name, business.id)} ? Son propriétaire et le personnel ayant l’autorisation Fleet pourront alors gérer les chauffeurs, les voitures et les paiements.`,
                      },
                  )
                }
                type="button"
              >
                {fleetOn ? "Switch Fleet off" : "Switch Fleet on"}
              </button>
            </div>
          )}
          {!inferred && isSuperAdmin && (
            <div
              className="inventory-service-switch"
              role="group"
              aria-label="Air shipping"
            >
              <span>Air shipping</span>
              <span
                className={`status-pill compact ${airOn ? "ok" : "muted"}`}
              >
                {!airOn ? "Air is off" : airCountryIdsOf(business) ? "Air for some countries" : "Air is on"}
              </span>
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(
                    airOn ? "Air switched off" : "Air switched on",
                    () => switchAirShipping(!airOn),
                    airOn ?
                      {
                        confirm: `Switch Air off for ${text(business.name, business.id)}? Customers sending by air will no longer be offered this business, unless its price list has air prices. Nothing is deleted.`,
                        confirmFr: `Désactiver l’avion pour ${text(business.name, business.id)} ? Les clients qui envoient par avion ne verront plus cette entreprise, sauf si sa liste de prix contient des prix par avion. Rien n’est supprimé.`,
                      } :
                      {
                        confirm: `Switch Air on for ${text(business.name, business.id)}? Customers sending by air can choose it for every country it ships to. Without air prices, it answers each request with its price.`,
                        confirmFr: `Activer l’avion pour ${text(business.name, business.id)} ? Les clients qui envoient par avion pourront la choisir pour chaque pays qu’elle dessert. Sans prix par avion, elle répond à chaque demande avec son prix.`,
                      },
                  )
                }
                type="button"
              >
                {airOn ? "Switch Air off" : "Switch Air on"}
              </button>
              {airCountries.length > 1 && (
                <>
                  <span>By air to</span>
                  {airCountries.map((item) => {
                    const flies = fliesTo(business, item.id);
                    const country = text(item.name, item.id);
                    const name = text(business.name, business.id);
                    return (
                      <button
                        aria-pressed={flies}
                        className={flies ? "primary-button" : "secondary-button"}
                        key={item.id}
                        onClick={() =>
                          runAction(
                            flies ? "Air switched off" : "Air switched on",
                            () => switchAirCountry(item.id),
                            flies ?
                              {
                                confirm: `Switch Air off for ${name} to ${country}? Customers sending there by air will no longer be offered this business, unless its price list has air prices. Nothing is deleted.`,
                                confirmFr: `Désactiver l’avion pour ${name} vers ce pays (${country}) ? Les clients qui y envoient par avion ne verront plus cette entreprise, sauf si sa liste de prix contient des prix par avion. Rien n’est supprimé.`,
                              } :
                              {
                                confirm: `Switch Air on for ${name} to ${country}? Customers sending there by air can choose it. Without air prices, it answers each request with its price.`,
                                confirmFr: `Activer l’avion pour ${name} vers ce pays (${country}) ? Les clients qui y envoient par avion pourront la choisir. Sans prix par avion, elle répond à chaque demande avec son prix.`,
                              },
                          )
                        }
                        type="button"
                      >
                        {flies && <Check aria-hidden="true" size={16} />}
                        <span>{country}</span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
          {isSuperAdmin && (
            <div
              className="inventory-service-switch"
              role="group"
              aria-label="Test business"
            >
              <span>Test business</span>
              <span
                className={`status-pill compact ${businessIsTest ? "warning" : "muted"}`}
              >
                {businessIsTest ? "Left out of reports" : "Counted in reports"}
              </span>
              <button
                className="secondary-button"
                onClick={() =>
                  runAction(
                    businessIsTest ? "No longer marked as test" : "Marked as test",
                    () =>
                      saveTestMark(testRecords, {
                        kind: "business",
                        id: business.id,
                        label: text(business.name, business.id),
                        test: !businessIsTest,
                      }),
                    businessIsTest ?
                      {
                        confirm: `Count ${text(business.name, business.id)} in reports again?`,
                        confirmFr: `Compter de nouveau ${text(business.name, business.id)} dans les rapports ?`,
                      } :
                      {
                        confirm: `Mark ${text(business.name, business.id)} as a test business? It will be left out of reports and counts. Nothing is deleted, and you can undo this.`,
                        confirmFr: `Marquer ${text(business.name, business.id)} comme entreprise de test ? Elle ne sera plus comptée dans les rapports. Rien n’est supprimé et vous pouvez annuler.`,
                      },
                  )
                }
                type="button"
              >
                {businessIsTest ? "Count in reports" : "Mark as test"}
              </button>
            </div>
          )}
        </div>
      </header>

      {!inferred && fleetOn && (
        <div className="workspace-section">
          <FleetImportSheet businessId={business.id} />
        </div>
      )}

      <div className="workspace-kpis">
        <span>
          <b>{activeListings}</b> active listings
        </span>
        <span>
          <b>{openShipments}</b> open shipments
        </span>
        <span>
          <b>{openPurchases}</b> open purchases
        </span>
        <span>
          <b>{members.length}</b> people
        </span>
        <span className={!businessApprovalReady ? "warn" : ""}>
          <b>{stripeVerification.ready ? "Ready" : "Blocked"}</b> verification
        </span>
        <span className={!verificationSummary.approvalReady ? "warn" : ""}>
          <b>
            {verificationSummary.verified + verificationSummary.notApplicable}/
            {verificationSummary.total}
          </b>{" "}
          service docs
        </span>
      </div>

      {inferred ? (
        <div className="repair-card">
          <p>
            This business was inferred from existing marketplace or operations
            records. Create a profile document before assigning people or
            editing status.
          </p>
          <button
            className="primary-button"
            onClick={() =>
              runAction(
              "Business profile created",
              () => createMissingBusinessProfile(business),
              {
                  confirm: `Create a business profile for ${text(business.name, business.id)}?`,
                  confirmFr: `Créer un profil entreprise pour ${text(business.name, business.id)} ?`,
              },
              )
            }
          >
            <Building2 size={16} />
            Create business profile
          </button>
          {openWork.length > 0 && (
            <div className="row-list compact">
              {openWork.slice(0, 8).map((item) => (
                <DataRow
                  key={item.id}
                  title={item.title}
                  subtitle={item.subtitle}
                  badge={item.badge}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <nav className="sub-tabs" aria-label="Business sections">
            {workspaceSections.map((value) => (
              <button
                key={value}
                className={section === value ? "active" : ""}
                onClick={() => setSection(value)}
                type="button"
              >
                {workspaceSectionLabel(value)}
              </button>
            ))}
          </nav>

          <div className="workspace-body">
            {section === "overview" && (
              <div className="workspace-section">
                <div className="people-summary">
                  <div className="person-block owner-block">
                    <span>Business head</span>
                    <strong>
                      {owner ? userDisplayName(owner) : "No owner assigned"}
                    </strong>
                    <small>
                      {owner
                        ? userMeta(owner)
                        : "Assign one owner for accountability."}
                    </small>
                  </div>
                  <div className="person-block">
                    <span>Staff</span>
                    <strong>{staff.length}</strong>
                    <small>
                      {staff.map(userDisplayName).join(", ") ||
                        "No staff assigned."}
                    </small>
                  </div>
                </div>
                <div className="count-grid">
                  {counts.map(([label, value]) => (
                    <div className="count-cell" key={label}>
                      <strong>{value}</strong>
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
                <div className="subsection">
                  <h3>Recent activity</h3>
                  <div className="row-list compact">
                    {openWork.slice(0, 6).map((item) => (
                      <DataRow
                        key={item.id}
                        title={item.title}
                        subtitle={item.subtitle}
                        badge={item.badge}
                      />
                    ))}
                    {openWork.length === 0 && (
                      <EmptyState text="No related business records are currently loaded." />
                    )}
                  </div>
                </div>
              </div>
            )}

            {section === "overview" && (
              <div className="workspace-section">
                <WhatsAppNumberLine sender={business.whatsappSender} />
                <LabelLogoCard businessId={business.id} saved={business.labelLogo} canEdit={isSuperAdmin} />
              </div>
            )}

            {section === "verification" && (
              <BusinessVerificationPanel
                business={business}
                items={verificationItems}
                summary={verificationSummary}
                stripe={stripeVerification}
                reviewNote={reviewNote}
                onReviewNoteChange={setReviewNote}
                onStatusChange={setVerificationStatus}
                onVerifySubmitted={verifySubmittedDocuments}
                onRefreshStripe={refreshStripeVerification}
                onSave={saveVerificationReview}
                onApprove={() => reviewBusiness("approve")}
                onApproveWithBypass={() =>
                  reviewBusiness("approve", { platformDocumentBypass: true })
                }
                canApproveWithoutStripe={isSuperAdmin}
                onApproveWithoutStripe={() =>
                  reviewBusiness("approve", { platformDocumentBypass: true, platformStripeBypass: true })
                }
                onRequestChanges={() => reviewBusiness("request_changes")}
                runAction={runAction}
              />
            )}

            {section === "people" && (
              <div className="workspace-section">
                <div className="subsection">
                  <h3>Add people</h3>
                  <form className="assign-form" onSubmit={assignSelectedUser}>
                    <select
                      required
                      value={selectedUserId}
                      onChange={(event) =>
                        setSelectedUserId(event.target.value)
                      }
                    >
                      <option value="">Assign existing account…</option>
                      {availableUsers.map((user) => (
                        <option key={user.id} value={user.id}>
                          {userDisplayName(user)}{" "}
                          {user.businessName
                            ? `(${text(user.businessName, "")})`
                            : ""}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selectedRole}
                      onChange={(event) =>
                        setSelectedRole(
                          event.target
                            .value as (typeof businessRoleOptions)[number],
                        )
                      }
                    >
                      {businessRoleOptions.map((role) => (
                        <option key={role} value={role}>
                          {role === "businessOwner" ? "Business head" : "Staff"}
                        </option>
                      ))}
                    </select>
                    <button
                      className="primary-button"
                      disabled={assignableUsers.length === 0}
                    >
                      Assign
                    </button>
                  </form>
                  <CreateBusinessStaffForm
                    business={business}
                    runAction={runAction}
                  />
                </div>
                <div className="subsection">
                  <h3>Team</h3>
                  <div className="membership-list">
                    {members.map((user) => (
                      <div className="membership-row" key={user.id}>
                        <div>
                          <strong data-no-translate>{userDisplayName(user)}</strong>
                          <small>{userMeta(user)}</small>
                        </div>
                        <select
                          value={text(user.role, "staff")}
                          onChange={({ target: { value: picked } }) =>
                            runAction(
                              "Business membership updated",
                              () =>
                                updateMembership({
                                  userId: user.id,
                                  role: picked as
                                    "businessOwner" | "staff" | "customer",
                                  businessId: business.id,
                                }),
                              {
                                confirm: `Change ${userDisplayName(user)} to ${picked === "customer" ? "customer" : picked === "businessOwner" ? "business head" : "staff"}?`,
                                confirmFr: `Changer ${userDisplayName(user)} en ${picked === "customer" ? "client" : picked === "businessOwner" ? "responsable entreprise" : "employé"} ?`,
                              },
                            )
                          }
                        >
                          <option value="businessOwner">Business head</option>
                          <option value="staff">Staff</option>
                          <option value="customer">Remove to customer</option>
                        </select>
                      </div>
                    ))}
                    {members.length === 0 && (
                      <EmptyState text="No business people assigned yet." />
                    )}
                  </div>
                </div>
                {contactReferences.length > 0 && (
                  <div className="subsection">
                    <h3>Support contacts</h3>
                    <div className="row-list compact">
                      {contactReferences.map((contact) => (
                        <div className="support-contact-row" key={contact.id}>
                          <strong data-no-translate>{userDisplayName(contact)}</strong>
                          <span>{userMeta(contact)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {section === "listings" && (
              <div className="workspace-section">
                <div className="listing-list">
                  {cars.map((listing) => {
                    const imageUrl = listingImageUrl(listing);
                    return (
                      <article className="listing-card" key={listing.id}>
                        <div
                          className="listing-thumb"
                          aria-label={`${listingTitle(listing)} photo`}
                        >
                          {imageUrl ? (
                            <img
                              alt={`${listingTitle(listing)} photo`}
                              loading="lazy"
                              src={imageUrl}
                            />
                          ) : (
                            <div className="listing-thumb-empty">
                              <Car size={26} />
                              <span>No photo</span>
                            </div>
                          )}
                        </div>
                        <div className="listing-card-main">
                          <strong>{listingTitle(listing)}</strong>
                          <small>
                            {[
                              formatMoney(listing.price),
                              text(listing.mileage, ""),
                              listingLocation(listing),
                            ]
                              .filter(Boolean)
                              .join(" • ")}
                          </small>
                        </div>
                        <select
                          value={text(listing.status, "active")}
                          onChange={({ target: { value: picked } }) =>
                            runAction(
                              "Listing status updated",
                              () =>
                                commitStatusChange({
                                  collectionName: "cars",
                                  targetId: listing.id,
                                  nextStatus: picked,
                                }),
                              {
                                confirm: `Change ${listingTitle(listing)} status to ${statusLabel(picked)}?`,
                                confirmFr: `Changer le statut de ${listingTitle(listing)} en ${statusLabel(picked)} ?`,
                              },
                            )
                          }
                        >
                          {listingStatuses.map((status) => (
                            <option key={status} value={status}>
                              {statusLabel(status)}
                            </option>
                          ))}
                        </select>
                        <button
                          className="danger-button"
                          onClick={() =>
                            runAction(
                            "Listing deleted",
                            () => deleteAdminRecord("cars", listing.id),
                            {
                                confirm: `Delete ${listingTitle(listing)}? This cannot be undone from the console.`,
                                confirmFr: `Supprimer ${listingTitle(listing)} ? Cette action ne peut pas être annulée depuis la console.`,
                            },
                            )
                          }
                        >
                          <X size={15} />
                        </button>
                      </article>
                    );
                  })}
                  {cars.length === 0 && (
                    <EmptyState text="This business has no marketplace listings loaded." />
                  )}
                </div>
              </div>
            )}

            {section === "services" && (
              <div className="workspace-section">
                <BusinessDestinationsPanel
                  business={business}
                  destinations={destinations}
                  runAction={runAction}
                />
                {/* Laawol sets up (or fixes) a business's package prices; the
                    business is asked to check them (needsCheck). */}
                <PriceListPanel businessId={business.id} canEdit byLaawol />
                {/* Laawol can set up a business's Guinea -> USA route ("Set up by Laawol"). */}
                <ToUsRoutePanel businessId={business.id} canEdit byLaawol />
                <ServiceGroup
                  title="Barrel shipments"
                  icon={<Package size={16} />}
                  rows={shipments}
                  statusField="status"
                />
                <ServiceGroup
                  title="Transport requests"
                  icon={<Truck size={16} />}
                  rows={transports}
                  statusField="status"
                />
                <ServiceGroup
                  title="Parked cars"
                  icon={<Car size={16} />}
                  rows={parkedCars}
                  statusField="status"
                />
              </div>
            )}

            {section === "payments" && (
              <div className="workspace-section">
                <ServiceGroup
                  title="Car purchases"
                  icon={<BadgeDollarSign size={16} />}
                  rows={purchases}
                  statusField="purchaseStatus"
                />
              </div>
            )}

            {section === "support" && (
              <div className="workspace-section">
                <div className="subsection">
                  <h3>
                    <Send size={16} />
                    Message business
                  </h3>
                  <BusinessSupportRequestForm
                    businesses={[business]}
                    draft={supportDraft}
                    onDraftChange={setSupportDraft}
                    runAction={runAction}
                  />
                </div>
                <div className="subsection">
                  <h3>Activity & requests</h3>
                  <div className="row-list compact">
                    {openWork.map((item) => (
                      <DataRow
                        key={item.id}
                        title={item.title}
                        subtitle={item.subtitle}
                        badge={item.badge}
                      />
                    ))}
                    {openWork.length === 0 && (
                      <EmptyState text="No related business records are currently loaded." />
                    )}
                  </div>
                </div>
                {contactReferences.length > 0 && (
                  <div className="subsection">
                    <h3>Support contacts</h3>
                    <div className="row-list compact">
                      {contactReferences.map((contact) => (
                        <div className="support-contact-row" key={contact.id}>
                          <strong data-no-translate>{userDisplayName(contact)}</strong>
                          <span>{userMeta(contact)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {section === "reviews" && (
              <div className="workspace-section">
                <ReviewsPanel businessId={business.id} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function BusinessDestinationsPanel({
  business,
  destinations,
  runAction,
}: {
  business: FirestoreRow;
  destinations: FirestoreRow[];
  runAction: ActionRunner;
}) {
  const [search, setSearch] = useState("");
  const activeCount = countWhere(
    destinations,
    (item) => item.isActive === true,
  );
  const inactiveCount = destinations.length - activeCount;
  const needle = search.trim().toLowerCase();
  const filteredDestinations = needle
    ? destinations.filter((item) =>
        [
          item.name,
          item.code,
          item.destinationNote,
          item.details,
          item.barrelShippingPrice,
        ]
          .map((value) => String(value ?? "").toLowerCase())
          .join(" ")
          .includes(needle),
      )
    : destinations;

  return (
    <div className="subsection">
      <h3>
        <DatabaseZap size={16} />
        Shipping destinations
        <span className="subsection-count">{activeCount} active</span>
      </h3>
      <div className="destination-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Find destination"
        />
        <span>
          {destinations.length} business countries • {inactiveCount} inactive
        </span>
        <button
          className="secondary-button"
          onClick={() =>
            runAction(
              "Business destination list seeded",
              () =>
                httpsCallable(
                  functions,
                  "seedDestinationCountries",
                )({
                  businessId: business.id,
                }),
              {
                confirm: `Seed destination countries for ${text(business.name, business.id)}?`,
                confirmFr: `Ajouter les pays de destination pour ${text(business.name, business.id)} ?`,
              },
            )
          }
          type="button"
        >
          <RefreshCw size={15} />
          Add country list
        </button>
      </div>
      <div className="row-list business-destination-list">
        {filteredDestinations.map((destination) => (
          <DestinationCoverageRow
            key={text(destination._path, `${business.id}-${destination.id}`)}
            destination={destination}
            enabledServices={businessServicesFromRow(business)}
            runAction={runAction}
          />
        ))}
        {destinations.length === 0 && (
          <EmptyState text="This business has no destination list yet. Add the country list, then activate only the countries this business ships to." />
        )}
        {destinations.length > 0 && filteredDestinations.length === 0 && (
          <EmptyState text="No destinations match this search." />
        )}
      </div>
    </div>
  );
}

function ServiceGroup({
  title,
  icon,
  rows,
  statusField,
}: {
  title: string;
  icon: ReactNode;
  rows: FirestoreRow[];
  statusField: string;
}) {
  return (
    <div className="subsection">
      <h3>
        {icon}
        {title}
        <span className="subsection-count">{rows.length}</span>
      </h3>
      <div className="row-list compact">
        {rows.map((item) => (
          <DataRow
            key={item.id}
            title={relatedRecordTitle(item, title)}
            subtitle={relatedRecordMeta(item, statusField)}
            badge={statusLabel(item[statusField])}
          />
        ))}
        {rows.length === 0 && (
          <EmptyState text={`No ${title.toLowerCase()} for this business.`} />
        )}
      </div>
    </div>
  );
}

type ServiceModule = {
  id: string;
  label: string;
  service: string;
  icon: ReactNode;
  collectionName: string;
  rows: FirestoreRow[];
  statusField: string;
  statusOptions: readonly string[];
  title: (item: FirestoreRow) => string;
  subtitle: (item: FirestoreRow) => string;
  details?: (item: FirestoreRow) => Array<[string, string]>;
  readOnlyReason?: string;
};

// To add a new service in the future, append one entry to this list — the
// segmented selector, counts, search, filtering, and rows all derive from it.
function buildServiceModules(data: {
  shipments: FirestoreRow[];
  freightShipments: FirestoreRow[];
  transports: FirestoreRow[];
  parkedCars: FirestoreRow[];
  purchases: FirestoreRow[];
}): ServiceModule[] {
  return [
    {
      id: "barrels",
      label: "Barrel shipping",
      service: "barrelShipping",
      icon: <Package size={16} />,
      collectionName: "barrelShipments",
      rows: data.shipments,
      statusField: "status",
      statusOptions: freightStatuses,
      title: (item) =>
        `${text(item.trackingCode, item.id)} • ${text(item.receiverName, "Receiver")}`,
      subtitle: (item) =>
        `${text(item.businessName, "Business")} • ${text(item.destinationCountryName, "Destination")} • ${formatMoney(item.price)}`,
      details: barrelShipmentDetails,
    },
    {
      id: "freight",
      label: "Freight",
      service: "freight",
      icon: <Package size={16} />,
      collectionName: "freightShipments",
      rows: data.freightShipments,
      statusField: "status",
      statusOptions: freightStatuses,
      title: (item) =>
        `${text(item.trackingCode, item.id)} • ${text(item.receiverName, "Receiver")}`,
      subtitle: (item) =>
        `${text(item.businessName, "Business")} • ${statusLabel(text(item.mode ?? item.freightMode, "freight"))} • Estimated weight: ${Number(item.estimatedWeightKg ?? item.weightKg ?? 0).toLocaleString()} kg • ${formatMoney(item.estimatedTotal ?? item.price ?? item.total)}`,
      details: (item) =>
        detailRows([
          ["Business", item.businessName],
          ["Sender", item.senderName],
          ["Sender phone", item.senderPhone],
          ["Receiver phone", item.receiverPhone],
          ["Destination", item.destinationCountryName],
          [
            "Mode",
            item.mode || item.freightMode
              ? statusLabel(item.mode ?? item.freightMode)
              : "",
          ],
          ["Estimated weight", optionalWeightKg(item.estimatedWeightKg ?? item.weightKg)],
          ["Verified weight", optionalWeightKg(item.verifiedWeightKg)],
          [
            "Weight verification",
            item.weightVerificationStatus
              ? statusLabel(item.weightVerificationStatus)
              : "",
          ],
          [
            "Payment",
            item.paymentStatus ? statusLabel(item.paymentStatus) : "",
          ],
          ["Rate", optionalMoney(item.pricePerKg ?? item.ratePerKg)],
          ["Estimated total", optionalMoney(item.estimatedTotal ?? item.price)],
          ["Final total", optionalMoney(item.finalTotal)],
          ["Balance due", optionalMoney(item.balanceDue)],
          ["Refund due", optionalMoney(item.refundDue)],
          [
            "Price settlement",
            item.priceSettlementStatus
              ? statusLabel(item.priceSettlementStatus)
              : "",
          ],
          ["Payout", item.payoutStatus ? statusLabel(item.payoutStatus) : ""],
          ["Weight confirmed", optionalDate(item.weightConfirmedAt)],
          ["Weight confirmed by", item.weightConfirmedByUid],
          ["Settled", optionalDate(item.settledAt)],
          ["Updated", optionalDate(item.statusUpdatedAt ?? item.updatedAt)],
          ["Updated by", item.statusUpdatedBy ?? item.updatedBy],
        ]),
      readOnlyReason:
        "Freight status and settlement are controlled by the verified business workflow. Admins can review and escalate exceptions here.",
    },
    {
      id: "transport",
      label: "Car transport",
      service: "carTransport",
      icon: <Truck size={16} />,
      collectionName: "transportRequests",
      rows: data.transports,
      statusField: "status",
      statusOptions: operationalStatuses,
      title: (item) =>
        `${text(item.trackingCode, item.id)} • ${text(item.ownerName, "Owner")}`,
      subtitle: (item) =>
        `${text(item.carYear, "")} ${text(item.carMake, "")} ${text(item.carModel, "")} • ${formatDate(item.transportDate)}`,
      details: (item) =>
        detailRows([
        ["Business", item.businessName],
        ["Owner email", item.ownerEmail],
        ["Owner phone", item.ownerPhone],
          [
            "Pickup",
            [item.pickupAddress, item.pickupCity, item.pickupState]
              .filter(Boolean)
              .join(", "),
          ],
          [
            "Drop-off",
            [item.dropoffAddress, item.dropoffCity, item.dropoffState]
              .filter(Boolean)
              .join(", "),
          ],
        ["Price", optionalMoney(item.price)],
        ["Updated", optionalDate(item.statusUpdatedAt ?? item.updatedAt)],
        ["Updated by", item.statusUpdatedBy ?? item.updatedBy],
      ]),
    },
    {
      id: "parking",
      label: "Car parking",
      service: "carParking",
      icon: <Car size={16} />,
      collectionName: "parkedCars",
      rows: data.parkedCars,
      statusField: "status",
      statusOptions: operationalStatuses,
      title: (item) =>
        `${text(item.trackingCode, item.id)} • ${text(item.ownerName, "Owner")}`,
      subtitle: (item) =>
        `${text(item.carYear, "")} ${text(item.carMake, "")} ${text(item.carModel, "")} • parked ${formatDate(item.parkingDate)}`,
      details: (item) =>
        detailRows([
        ["Business", item.businessName],
        ["Owner email", item.ownerEmail],
        ["Owner phone", item.ownerPhone],
          [
            "Location",
            [item.parkingAddress, item.parkingCity, item.parkingState]
              .filter(Boolean)
              .join(", "),
          ],
        ["Total", optionalMoney(item.totalCost)],
        ["Updated", optionalDate(item.statusUpdatedAt ?? item.updatedAt)],
        ["Updated by", item.statusUpdatedBy ?? item.updatedBy],
      ]),
    },
    {
      id: "purchases",
      label: "Car purchases",
      service: "carSales",
      icon: <BadgeDollarSign size={16} />,
      collectionName: "carPurchases",
      rows: data.purchases,
      statusField: "purchaseStatus",
      statusOptions: purchaseStatuses,
      title: (item) =>
        `${text(item.carTitle, "Car purchase")} • ${text(item.buyerName, "Buyer")}`,
      subtitle: (item) =>
        `${text(item.buyerEmail, "")} • ${formatMoney(item.depositAmount, text(item.depositCurrency, "USD"))} • ${text(item.paymentStatus, "payment")}`,
      details: (item) =>
        detailRows([
        ["Business", item.businessName],
        ["Buyer phone", item.buyerPhone],
        ["Payment", item.paymentStatus],
        ["Hold until", optionalDate(item.holdUntilDate)],
        ["Appointment", optionalDate(item.appointmentStart)],
          [
            "Updated",
            optionalDate(item.purchaseStatusUpdatedAt ?? item.updatedAt),
          ],
        ["Updated by", item.purchaseStatusUpdatedBy ?? item.updatedBy],
      ]),
    },
  ];
}

function OperationsView({
  shipments,
  freightShipments,
  transports,
  parkedCars,
  purchases,
  runAction,
  canService,
}: {
  shipments: FirestoreRow[];
  freightShipments: FirestoreRow[];
  transports: FirestoreRow[];
  parkedCars: FirestoreRow[];
  purchases: FirestoreRow[];
  runAction: ActionRunner;
  canService: (serviceId: string) => boolean;
}) {
  const modules = useMemo(
    () =>
      buildServiceModules({
        shipments,
        freightShipments,
        transports,
        parkedCars,
        purchases,
      }).filter((mod) => canService(mod.service)),
    [
      shipments,
      freightShipments,
      transports,
      parkedCars,
      purchases,
      canService,
    ],
  );
  const [active, setActive] = useState("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const total = modules.reduce((sum, mod) => sum + mod.rows.length, 0);
  const scope =
    active === "all" ? modules : modules.filter((mod) => mod.id === active);
  const scopeItems = scope.flatMap((mod) =>
    mod.rows.map((item) => ({ mod, item })),
  );
  const statusSet = Array.from(
    new Set(
      scopeItems.map(({ mod, item }) =>
        text(item[mod.statusField], "pending").toLowerCase(),
      ),
    ),
  ).sort();

  const needle = search.trim().toLowerCase();
  const items = scopeItems.filter(({ mod, item }) => {
    const status = text(item[mod.statusField], "pending").toLowerCase();
    if (statusFilter !== "all" && status !== statusFilter) return false;
    if (!needle) return true;
    const detailsText =
      mod
        .details?.(item)
        .map(([, value]) => value)
        .join(" ") ?? "";
    return [mod.title(item), mod.subtitle(item), status, detailsText]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  const activeLabel =
    active === "all"
    ? "All service records"
      : (modules.find((mod) => mod.id === active)?.label ?? "Records");

  function selectService(id: string) {
    setActive(id);
    setStatusFilter("all");
  }

  return (
    <div className="stack">
      <SectionIntro
        title="Service operations"
        description="Every service request across all businesses, in one place. Pick a service to focus, or browse them all."
        stats={[
          ["Total records", String(total)],
          ["Services", String(modules.length)],
          ["Showing", String(items.length)],
        ]}
      />

      <div
        className="service-segments"
        role="tablist"
        aria-label="Service types"
      >
        <button
          className={`segment ${active === "all" ? "active" : ""}`}
          onClick={() => selectService("all")}
          type="button"
        >
          <Activity size={16} />
          <span>All services</span>
          <b>{total}</b>
        </button>
        {modules.map((mod) => (
          <button
            key={mod.id}
            className={`segment ${active === mod.id ? "active" : ""}`}
            onClick={() => selectService(mod.id)}
            type="button"
          >
            {mod.icon}
            <span>{mod.label}</span>
            <b>{mod.rows.length}</b>
          </button>
        ))}
      </div>

      <Panel
        title={activeLabel}
        icon={<ClipboardList size={18} />}
        action={
          <div className="panel-tools">
            <label className="compact-search">
              <Search size={15} />
              <input
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search records"
                value={search}
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All statuses</option>
              {statusSet.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status)}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <div className="table">
          {items.map(({ mod, item }) => (
            <CollectionRow
              key={`${mod.id}-${item.id}`}
              item={item}
              label={mod.title}
              subtitle={mod.subtitle}
              statusField={mod.statusField}
              statusOptions={mod.statusOptions}
              collectionName={mod.collectionName}
              title={mod.label}
              details={mod.details}
              readOnlyReason={mod.readOnlyReason}
              runAction={runAction}
              typeBadge={active === "all" ? mod.label : undefined}
            />
          ))}
          {total === 0 ? (
            <EmptyState text="No service records are currently loaded." />
          ) : (
            items.length === 0 && (
            <EmptyState text="No records match the current filters." />
            )
          )}
        </div>
      </Panel>
    </div>
  );
}

function barrelShipmentDetails(item: FirestoreRow) {
  return detailRows([
    ["Business", item.businessName],
    ["Sender", item.senderName],
    ["Sender phone", item.senderPhone],
    ["Sender email", item.senderEmail ?? item.customerEmail],
    ["Sender address", item.senderAddress],
    ["Pickup", item.pickupRequested === true ? "Requested" : "Not requested"],
    ["Pickup borough", item.pickupBorough],
    ["Pickup address", item.pickupAddress],
    ["Pickup time", optionalDate(item.pickupDateTime)],
    ["Receiver", item.receiverName],
    ["Receiver phone", item.receiverPhone],
    ["Destination", item.destinationCountryName],
    ["Delivery estimate", item.deliveryEstimateLabel],
    ["Shipping fee", optionalMoney(item.shippingFee)],
    ["Pickup fee", optionalMoney(item.pickupFee)],
    ["Total", optionalMoney(item.price)],
    ["Payment", item.paymentStatus],
    ["Created", optionalDate(item.createdAt)],
    ["Updated", optionalDate(item.statusUpdatedAt ?? item.updatedAt)],
    ["Updated by", item.statusUpdatedBy ?? item.updatedBy],
  ]);
}

function carListingDetails(item: FirestoreRow) {
  const soldInfo =
    item.soldInfo && typeof item.soldInfo === "object"
      ? (item.soldInfo as Record<string, unknown>)
      : {};
  return detailRows([
    ["Business status", item.businessStatus],
    ["VIN", item.vin],
    ["Stock", item.stockNumber],
    ["Mileage", item.mileage],
    ["Condition", item.condition],
    [
      "Rebuilt title",
      typeof item.isRebuiltTitle === "boolean"
        ? item.isRebuiltTitle
          ? "Yes"
          : "No"
        : "Not provided",
    ],
    ["Body", item.bodyType],
    ["Transmission", item.transmission],
    ["Fuel", item.fuelType],
    ["Drivetrain", item.drivetrain],
    ["Exterior", item.exteriorColor],
    ["Interior", item.interiorColor],
    ["Contact", item.contactName],
    ["Contact phone", item.contactPhone],
    ["Contact email", item.contactEmail],
    [
      "Address",
      [
        item.locationAddressLine1,
        item.locationCity,
        item.locationState,
        item.locationPostalCode,
      ]
        .filter(Boolean)
        .join(", "),
    ],
    ["Sold to", soldInfo.customerName],
    ["Sold phone", soldInfo.customerPhone],
    ["Sold email", soldInfo.customerEmail],
    ["Sold amount", optionalMoney(soldInfo.amount)],
    ["Sold date", optionalDate(soldInfo.soldDate)],
    ["Sold notes", soldInfo.notes],
    ["Created", optionalDate(item.createdAt)],
    ["Updated", optionalDate(item.statusUpdatedAt ?? item.updatedAt)],
    ["Updated by", item.statusUpdatedBy ?? item.updatedBy],
  ]);
}

function listingTitle(item: FirestoreRow) {
  return text(
      item.title,
    `${text(item.year, "")} ${text(item.make, "")} ${text(item.model, "")}`.trim() ||
      item.id,
  );
}

function listingLocation(item: FirestoreRow) {
  return [item.locationCity, item.locationState, item.locationPostalCode]
    .filter(Boolean)
    .join(" ");
}

function imageCandidate(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  const objectValue = value as Record<string, unknown>;
  return text(
      objectValue.url ??
      objectValue.imageUrl ??
      objectValue.downloadUrl ??
      objectValue.src ??
      objectValue.path,
      "",
  ).trim();
}

function listingImageUrl(item: FirestoreRow) {
  const directFields = [
    item.mainImageUrl,
    item.primaryImageUrl,
    item.coverImageUrl,
    item.thumbnailUrl,
    item.imageUrl,
    item.photoUrl,
  ];
  for (const candidate of directFields) {
    const url = imageCandidate(candidate);
    if (url) return url;
  }

  const listFields = [
    item.imageUrls,
    item.photoUrls,
    item.images,
    item.photos,
    item.carImages,
    item.listingImages,
  ];
  for (const field of listFields) {
    if (!Array.isArray(field)) continue;
    for (const candidate of field) {
      const url = imageCandidate(candidate);
      if (url) return url;
    }
  }

  return "";
}

/** "Load more" state for a list paged from the server. */
type ListPaging = {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
};

function FlaggedReviewsPanel({
  reviews,
  businesses,
  paging,
  runAction,
}: {
  reviews: FirestoreRow[];
  businesses: FirestoreRow[];
  /** The flags are read newest first, a page at a time. */
  paging: ListPaging;
  runAction: ActionRunner;
}) {
  const flagged = reviews.filter(
    (row) => text(row.moderationStatus, "") === "flagged",
  );
  if (flagged.length === 0) return null;

  function businessName(businessId: string) {
    const business = businesses.find((item) => item.id === businessId);
    return text(business?.name, businessId);
  }

  function resolve(
    businessId: string,
    reviewId: string,
    action: "dismiss" | "remove",
  ) {
    return runAction(
      action === "remove" ? "Review removed" : "Flag dismissed",
      () =>
        httpsCallable(functions, "resolveFlaggedReview")({
          businessId,
          reviewId,
          action,
        }),
      action === "remove"
        ? {
            confirm: "Remove this review? This cannot be undone.",
            confirmFr: "Supprimer cet avis ? Cette action est irréversible.",
          }
        : undefined,
    );
  }

  return (
    <Panel
      title={`Flagged reviews (${flagged.length})`}
      icon={<Flag size={18} />}
    >
      <div className="pur-grid">
        {flagged.map((row) => {
          const businessId = text(row._parentId, "");
          const rating = Number(row.rating) || 0;
          const flagCount = Number(row.flagCount) || 0;
          return (
            <article className="pur-card alert" key={String(row._path ?? row.id)}>
              <div className="pur-head">
                <div className="pur-title">
                  <strong>{businessName(businessId)}</strong>
                  <span className="pur-kind">{text(row.orderType, "")}</span>
                </div>
                <span className="lst-badge warn">
                  {flagCount} flag{flagCount === 1 ? "" : "s"}
                </span>
              </div>
              <div style={{ display: "flex", gap: 2 }}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <Star
                    key={value}
                    size={14}
                    fill={value <= rating ? "#f59e0b" : "none"}
                    color="#f59e0b"
                  />
                ))}
              </div>
              {text(row.comment) && (
                <p data-no-translate>{text(row.comment)}</p>
              )}
              <p style={{ color: "var(--muted)", fontSize: 13 }}>
                <UserText
                  fallback="Customer"
                  value={row.customerDisplayName}
                />{" "}
                · {formatDate(row.createdAt)}
              </p>
              <div className="pur-actions">
                <button
                  className="lst-btn ghost"
                  onClick={() => resolve(businessId, row.id, "dismiss")}
                  type="button"
                >
                  Dismiss
                </button>
                <button
                  className="lst-btn danger"
                  onClick={() => resolve(businessId, row.id, "remove")}
                  type="button"
                >
                  Remove review
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <LoadMoreButton
        hasMore={paging.hasMore}
        loading={paging.loading}
        onLoadMore={paging.onLoadMore}
      />
    </Panel>
  );
}

function MarketplaceView({
  cars,
  businesses,
  pricing,
  destinations,
  flaggedReviews,
  flaggedReviewsPaging,
  errors,
  loading,
  refreshDestinations,
  runAction,
}: {
  cars: FirestoreRow[];
  businesses: FirestoreRow[];
  pricing: FirestoreRow[];
  destinations: FirestoreRow[];
  flaggedReviews: FirestoreRow[];
  flaggedReviewsPaging: ListPaging;
  errors: string[];
  loading: boolean;
  refreshDestinations: () => void;
  runAction: ActionRunner;
}) {
  const [destinationSearch, setDestinationSearch] = useState("");
  const [listingSearch, setListingSearch] = useState("");
  const [listingStatus, setListingStatus] = useState("all");
  const [listingRebuiltTitle, setListingRebuiltTitle] = useState("all");
  const [listingBusinessId, setListingBusinessId] = useState("all");
  const [listingLocation, setListingLocation] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const filteredDestinations = useMemo(() => {
    const needle = destinationSearch.trim().toLowerCase();
    if (!needle) return destinations;
    return destinations.filter((item) =>
      [item.name, item.code, item.businessName, item.businessStatus]
        .map((value) => String(value ?? "").toLowerCase())
        .join(" ")
        .includes(needle),
    );
  }, [destinationSearch, destinations]);
  const filteredCars = useMemo(() => {
    const needle = listingSearch.trim().toLowerCase();
    const locationNeedle = listingLocation.trim().toLowerCase();
    const min = minPrice.trim() ? moneyDollars(minPrice) : null;
    const max = maxPrice.trim() ? moneyDollars(maxPrice) : null;
    const selectedBusiness = businesses.find((business) => {
      return text(business.id, "") === listingBusinessId;
    });
    return cars.filter((item) => {
      const status = rowStatus(item);
      if (listingStatus !== "all" && status !== listingStatus) return false;
      const rebuiltTitle = typeof item.isRebuiltTitle === "boolean"
        ? item.isRebuiltTitle
          ? "yes"
          : "no"
        : "unknown";
      if (listingRebuiltTitle !== "all" && rebuiltTitle !== listingRebuiltTitle) {
        return false;
      }
      if (
        listingBusinessId !== "all" &&
        (!selectedBusiness || !belongsToBusiness(item, selectedBusiness))
      ) {
        return false;
      }
      const price = numberValue(item.price);
      if (min !== null && Number.isFinite(min) && price < min) return false;
      if (max !== null && Number.isFinite(max) && price > max) return false;
      const location = [
        item.locationCity,
        item.locationState,
        item.locationPostalCode,
      ]
        .map((value) => String(value ?? "").toLowerCase())
        .join(" ");
      if (locationNeedle && !location.includes(locationNeedle)) return false;
      if (!needle) return true;
      return [
        listingTitle(item),
        item.make,
        item.model,
        item.year,
        item.vin,
        item.stockNumber,
        item.businessName,
        item.contactName,
        item.contactPhone,
        item.contactEmail,
        status,
        location,
      ]
        .map((value) => String(value ?? "").toLowerCase())
          .join(" ")
          .includes(needle);
    });
  }, [
    businesses,
    cars,
    listingBusinessId,
    listingLocation,
    listingRebuiltTitle,
    listingSearch,
    listingStatus,
    maxPrice,
    minPrice,
  ]);
  const businessesWithListings = useMemo(() => {
    return businesses
        .filter((business) => business._inferred !== true)
        .map((business) => ({
          business,
        listings: filteredCars.filter((item) =>
          belongsToBusiness(item, business),
        ),
        totalListings: cars.filter((item) => belongsToBusiness(item, business))
          .length,
        }))
        .filter((entry) => {
          if (listingBusinessId !== "all") {
            return text(entry.business.id, "") === listingBusinessId;
          }
          return entry.totalListings > 0 || entry.listings.length > 0;
        });
  }, [businesses, cars, filteredCars, listingBusinessId]);
  const groupedListingIds = new Set(
    businessesWithListings.flatMap((entry) =>
      entry.listings.map((item) => item.id),
    ),
  );
  const unassignedListings = filteredCars.filter(
    (item) => !groupedListingIds.has(item.id),
  );
  const activeFilters = [
    listingSearch ? `Search "${listingSearch}"` : "",
    listingStatus !== "all" ? statusLabel(listingStatus) : "",
    listingRebuiltTitle !== "all"
      ? `Rebuilt title ${listingRebuiltTitle === "unknown" ? "Not provided" : listingRebuiltTitle}`
      : "",
    listingBusinessId !== "all"
      ? `Business ${text(businesses.find((item) => item.id === listingBusinessId)?.name, listingBusinessId)}`
      : "",
    listingLocation ? `Location "${listingLocation}"` : "",
    minPrice ? `Min ${formatMoney(minPrice)}` : "",
    maxPrice ? `Max ${formatMoney(maxPrice)}` : "",
  ].filter(Boolean);

  return (
    <div className="stack">
      <SectionIntro
        title="Marketplace controls"
        description="Review each business first, then inspect and control the listings that business published."
        stats={[
          ["Businesses", String(businessesWithListings.length)],
          ["Listings", String(cars.length)],
          ["Filtered", String(filteredCars.length)],
          ["Pricing rows", String(pricing.length)],
        ]}
      />
      {errors.map((error) => (
        <div className="inline-error" key={error}>
          {error}
        </div>
      ))}
      {loading && (
        <div className="empty-state">Loading marketplace records...</div>
      )}
      <FlaggedReviewsPanel
        reviews={flaggedReviews}
        businesses={businesses}
        paging={flaggedReviewsPaging}
        runAction={runAction}
      />
      <Panel title="Business listings" icon={<Store size={18} />}>
        <div className="marketplace-filter-grid">
          <label className="compact-search wide">
            <Search size={15} />
            <input
              onChange={(event) => setListingSearch(event.target.value)}
              placeholder="Search title, VIN, stock, make, contact"
              value={listingSearch}
            />
          </label>
          <select
            value={listingBusinessId}
            onChange={(event) => setListingBusinessId(event.target.value)}
          >
            <option value="all">All businesses</option>
            {businesses
                .filter((business) => business._inferred !== true)
                .map((business) => (
                  <option key={business.id} value={business.id}>
                    {text(business.name, business.id)}
                  </option>
                ))}
          </select>
          <select
            value={listingStatus}
            onChange={(event) => setListingStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            {listingStatuses.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
          <select
            value={listingRebuiltTitle}
            onChange={(event) => setListingRebuiltTitle(event.target.value)}
          >
            <option value="all">All title disclosures</option>
            <option value="yes">Rebuilt title: Yes</option>
            <option value="no">Rebuilt title: No</option>
            <option value="unknown">Rebuilt title: Not provided</option>
          </select>
          <input
            onChange={(event) => setListingLocation(event.target.value)}
            placeholder="City, state, ZIP"
            value={listingLocation}
          />
          <input
            inputMode="decimal"
            min="0"
            onChange={(event) => setMinPrice(event.target.value)}
            placeholder="Min price"
            type="number"
            value={minPrice}
          />
          <input
            inputMode="decimal"
            min="0"
            onChange={(event) => setMaxPrice(event.target.value)}
            placeholder="Max price"
            type="number"
            value={maxPrice}
          />
          <button
            className="secondary-button"
            onClick={() => {
              setListingSearch("");
              setListingBusinessId("all");
              setListingStatus("all");
              setListingRebuiltTitle("all");
              setListingLocation("");
              setMinPrice("");
              setMaxPrice("");
            }}
            type="button"
          >
            Clear filters
          </button>
        </div>
        {activeFilters.length > 0 && (
          <div className="list-summary">
            {filteredCars.length.toLocaleString()} of{" "}
            {cars.length.toLocaleString()} listings match{" "}
            {activeFilters.join(" • ")}
          </div>
        )}
        <div className="marketplace-business-list">
          {businessesWithListings.map((entry) => (
            <MarketplaceBusinessCard
              key={entry.business.id}
              business={entry.business}
              listings={entry.listings}
              totalListings={entry.totalListings}
              runAction={runAction}
            />
          ))}
          {unassignedListings.length > 0 && (
            <MarketplaceBusinessCard
              business={{
                id: "unassigned",
                name: "Unassigned listings",
                status: "missing_profile",
              }}
              listings={unassignedListings}
              totalListings={unassignedListings.length}
              runAction={runAction}
            />
          )}
          {cars.length === 0 ? (
            <EmptyState text="No car listings are currently loaded." />
          ) : filteredCars.length === 0 ? (
            <EmptyState text="No listings match the current marketplace filters." />
          ) : null}
        </div>
      </Panel>
      <div className="split-grid">
        <Panel title="Shipment pricing" icon={<BadgeDollarSign size={18} />}>
          <div className="row-list">
            {pricing.map((item) => (
              <DataRow
                key={item.id}
                title={text(
                  item.destinationCountryName ?? item.countryName,
                  item.id,
                )}
                subtitle={`${text(item.businessName, "Business")} • ${formatMoney(item.price ?? item.barrelShippingPrice)}`}
                badge={text(item.status ?? item.isActive, "pricing")}
              />
            ))}
            {pricing.length === 0 && (
              <EmptyState text="No legacy shipment pricing rows are loaded. Destination country coverage is shown on the right." />
            )}
          </div>
        </Panel>
        <Panel
          title="Destination countries"
          icon={<DatabaseZap size={18} />}
          action={
            <div className="panel-tools">
              <label className="compact-search">
                <Search size={15} />
                <input
                  onChange={(event) => setDestinationSearch(event.target.value)}
                  placeholder="Find country"
                  value={destinationSearch}
                />
              </label>
              <button
                className="secondary-button"
                disabled={loading}
                onClick={refreshDestinations}
              >
                <RefreshCw className={loading ? "spin" : ""} size={15} />
                Refresh
              </button>
            </div>
          }
        >
          <div className="row-list">
            {destinationSearch.trim() && (
              <div className="list-summary">
                {filteredDestinations.length.toLocaleString()} of{" "}
                {destinations.length.toLocaleString()} destinations
              </div>
            )}
            {filteredDestinations.map((item) => (
              <DestinationCoverageRow
                key={text(item._path, item.id)}
                destination={item}
                enabledServices={
                  Array.isArray(item.enabledServices)
                    ? item.enabledServices.map(String)
                    : []
                }
                runAction={runAction}
              />
            ))}
            {destinations.length === 0 && (
              <div className="empty-state">
                No business destination rows are loaded. Use Production tools to
                seed destinations for a business.
              </div>
            )}
            {destinations.length > 0 && filteredDestinations.length === 0 && (
              <div className="empty-state">
                No destinations match this search.
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function MarketplaceBusinessCard({
  business,
  listings,
  totalListings,
  runAction,
}: {
  business: FirestoreRow;
  listings: FirestoreRow[];
  totalListings: number;
  runAction: ActionRunner;
}) {
  const statusCounts = countBy(listings, "status");
  const [showReviews, setShowReviews] = useState(false);
  return (
    <section className="marketplace-business-card">
      <div className="marketplace-business-head">
        <div>
          <strong data-no-translate>{text(business.name, business.id)}</strong>
          <small>
            {[
              statusLabel(business.status),
              business.phone,
              business.email,
              `${listings.length} shown`,
              `${totalListings} total`,
            ]
              .filter(Boolean)
              .join(" • ")}
          </small>
        </div>
        <div className="marketplace-status-strip">
          {listingStatuses.map((status) => (
            <span key={status}>
              {statusLabel(status)}
              <b>{statusCounts[status] ?? 0}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="marketplace-listing-list">
        {listings.map((listing) => (
          <MarketplaceListingRow
            key={listing.id}
            listing={listing}
            runAction={runAction}
          />
        ))}
        {listings.length === 0 && (
          <EmptyState text="No listings from this business match the current filters." />
        )}
      </div>
      <button
        className="secondary-button"
        onClick={() => setShowReviews((current) => !current)}
        style={{ marginTop: 10 }}
        type="button"
      >
        {showReviews ? "Hide reviews" : "Show reviews"}
      </button>
      {showReviews && <ReviewsPanel businessId={business.id} />}
    </section>
  );
}

function MarketplaceListingRow({
  listing,
  runAction,
}: {
  listing: FirestoreRow;
  runAction: ActionRunner;
}) {
  const [open, setOpen] = useState(false);
  const details = carListingDetails(listing);
  const imageUrl = listingImageUrl(listing);
  const rebuiltTitle = typeof listing.isRebuiltTitle === "boolean"
    ? listing.isRebuiltTitle
    : null;
  return (
    <article className="marketplace-listing-row">
      <div
        className="listing-photo"
        aria-label={`${listingTitle(listing)} photo`}
      >
        {imageUrl ? (
          <img
            alt={`${listingTitle(listing)} photo`}
            loading="lazy"
            src={imageUrl}
          />
        ) : (
          <div className="listing-photo-placeholder">
            <Car size={30} />
            <span>No photo</span>
          </div>
        )}
      </div>
      <div className="listing-main">
        <strong>{listingTitle(listing)}</strong>
        <small>
          {[
            text(listing.make, ""),
            text(listing.model, ""),
            text(listing.year, ""),
            formatMoney(listing.price),
            listingLocation(listing),
          ]
            .filter(Boolean)
            .join(" • ")}
        </small>
        <span className={`status-pill compact ${rebuiltTitle === false ? "" : "warning"}`}>
          Rebuilt title: {rebuiltTitle === null ? "Not provided" : rebuiltTitle ? "Yes" : "No"}
        </span>
        {details.length > 0 && (
          <button
            className="details-toggle"
            type="button"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Hide details" : "Details"}
            <span className={`chev ${open ? "up" : ""}`}>▾</span>
          </button>
        )}
        {open && details.length > 0 && (
          <dl className="row-detail-grid">
            {details.map(([detailLabel, detailValue]) => (
              <div key={detailLabel}>
                <dt>{detailLabel}</dt>
                <dd>{detailValue}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <select
        value={text(listing.status, "active")}
        onChange={({ target: { value: picked } }) =>
          runAction(
            "Listing status updated",
            () =>
              commitStatusChange({
                collectionName: "cars",
                targetId: listing.id,
                nextStatus: picked,
              }),
            {
              confirm: `Change ${listingTitle(listing)} status to ${statusLabel(picked)}?`,
              confirmFr: `Changer le statut de ${listingTitle(listing)} en ${statusLabel(picked)} ?`,
            },
          )
        }
      >
        {listingStatuses.map((status) => (
          <option key={status} value={status}>
            {statusLabel(status)}
          </option>
        ))}
      </select>
      <button
        className="danger-button"
        onClick={() =>
          runAction(
          "Listing deleted",
          () => deleteAdminRecord("cars", listing.id),
          {
              confirm: `Delete ${listingTitle(listing)}? This cannot be undone from the console.`,
              confirmFr: `Supprimer ${listingTitle(listing)} ? Cette action ne peut pas être annulée depuis la console.`,
          },
          )
        }
      >
        <X size={15} />
        Delete
      </button>
    </article>
  );
}

function DestinationCoverageRow({
  destination,
  enabledServices,
  runAction,
}: {
  destination: FirestoreRow;
  enabledServices: string[];
  runAction: ActionRunner;
}) {
  const [price, setPrice] = useState(
    String(destination.barrelShippingPrice ?? ""),
  );
  const [freightAirPrice, setFreightAirPrice] = useState(
    String(destination.freightAirPricePerKg ?? ""),
  );
  const [freightSeaPrice, setFreightSeaPrice] = useState(
    String(destination.freightSeaPricePerKg ?? ""),
  );
  // Each service has its own real-world transit time, so barrel/air/sea
  // each get an independent min/max pair instead of one shared estimate.
  const [barrelMinDays, setBarrelMinDays] = useState(
    String(destination.barrelShippingDeliveryEstimateMinDays ?? ""),
  );
  const [barrelMaxDays, setBarrelMaxDays] = useState(
    String(destination.barrelShippingDeliveryEstimateMaxDays ?? ""),
  );
  const [airMinDays, setAirMinDays] = useState(
    String(destination.freightAirDeliveryEstimateMinDays ?? ""),
  );
  const [airMaxDays, setAirMaxDays] = useState(
    String(destination.freightAirDeliveryEstimateMaxDays ?? ""),
  );
  const [seaMinDays, setSeaMinDays] = useState(
    String(destination.freightSeaDeliveryEstimateMinDays ?? ""),
  );
  const [seaMaxDays, setSeaMaxDays] = useState(
    String(destination.freightSeaDeliveryEstimateMaxDays ?? ""),
  );
  const [destinationNote, setDestinationNote] = useState(
    text(destination.destinationNote ?? destination.details, ""),
  );
  const [availability, setAvailability] =
    useState<DestinationServiceAvailability>(
      destinationServiceAvailability(destination),
    );

  useEffect(() => {
    setPrice(String(destination.barrelShippingPrice ?? ""));
    setFreightAirPrice(String(destination.freightAirPricePerKg ?? ""));
    setFreightSeaPrice(String(destination.freightSeaPricePerKg ?? ""));
    setBarrelMinDays(
      String(destination.barrelShippingDeliveryEstimateMinDays ?? ""),
    );
    setBarrelMaxDays(
      String(destination.barrelShippingDeliveryEstimateMaxDays ?? ""),
    );
    setAirMinDays(String(destination.freightAirDeliveryEstimateMinDays ?? ""));
    setAirMaxDays(String(destination.freightAirDeliveryEstimateMaxDays ?? ""));
    setSeaMinDays(String(destination.freightSeaDeliveryEstimateMinDays ?? ""));
    setSeaMaxDays(String(destination.freightSeaDeliveryEstimateMaxDays ?? ""));
    setDestinationNote(
      text(destination.destinationNote ?? destination.details, ""),
    );
    setAvailability(destinationServiceAvailability(destination));
  }, [destination]);

  async function save() {
    const nextPrice = moneyDollars(price, 0);
    const nextAirPrice = moneyDollars(freightAirPrice, 0);
    const nextSeaPrice = moneyDollars(freightSeaPrice, 0);
    const canonicalAvailability =
      canonicalDestinationServiceAvailability(enabledServices, availability);
    const rates = {
      barrelShippingPrice:
        canonicalAvailability.barrelShipping ? nextPrice : 0,
      freightAirPricePerKg:
        canonicalAvailability.freightAir ? nextAirPrice : 0,
      freightSeaPricePerKg:
        canonicalAvailability.freightSea ? nextSeaPrice : 0,
    };
    const rateError = destinationRateError(
      enabledServices,
      canonicalAvailability,
      rates,
    );
    if (rateError) throw new Error(rateError);

    function parsedEstimate(
      min: string,
      max: string,
      messages: { incomplete: string; invalid: string },
    ) {
      const hasMin = min.trim() !== "";
      const hasMax = max.trim() !== "";
      const nextMin = Number(min);
      const nextMax = Number(max);
      if (hasMin !== hasMax) {
        throw new Error(messages.incomplete);
      }
      if (
        hasMin &&
        (!Number.isInteger(nextMin) ||
          !Number.isInteger(nextMax) ||
          nextMin <= 0 ||
          nextMax < nextMin)
      ) {
        throw new Error(messages.invalid);
      }
      return hasMin ? {minDays: nextMin, maxDays: nextMax} : null;
    }
    const barrelEstimate = parsedEstimate(barrelMinDays, barrelMaxDays, {
      incomplete: "Enter both min and max barrel delivery days, or leave both empty.",
      invalid: "Barrel delivery days must be positive whole numbers, with max greater than or equal to min.",
    });
    const airEstimate = parsedEstimate(airMinDays, airMaxDays, {
      incomplete: "Enter both min and max air freight delivery days, or leave both empty.",
      invalid: "Air freight delivery days must be positive whole numbers, with max greater than or equal to min.",
    });
    const seaEstimate = parsedEstimate(seaMinDays, seaMaxDays, {
      incomplete: "Enter both min and max sea freight delivery days, or leave both empty.",
      invalid: "Sea freight delivery days must be positive whole numbers, with max greater than or equal to min.",
    });

    const businessId = text(destination.businessId, "");
    const countryId = text(destination.id, "");
    if (!businessId || !countryId) {
      throw new Error("Destination business or country ID is missing.");
    }
    await httpsCallable(
      functions,
      "updateDestinationCoverage",
    )({
      businessId,
      countryId,
      barrelShippingPrice: rates.barrelShippingPrice,
      freightAirPricePerKg: rates.freightAirPricePerKg,
      freightSeaPricePerKg: rates.freightSeaPricePerKg,
      freightAirDepartureDays: destinationDepartureDays(
        destination.freightAirDepartureDays,
      ),
      freightSeaDepartureDays: destinationDepartureDays(
        destination.freightSeaDepartureDays,
      ),
      serviceAvailability: canonicalAvailability,
      carTransportAvailable: canonicalAvailability.carTransport,
      barrelShippingDeliveryEstimateMinDays: barrelEstimate?.minDays,
      barrelShippingDeliveryEstimateMaxDays: barrelEstimate?.maxDays,
      freightAirDeliveryEstimateMinDays: airEstimate?.minDays,
      freightAirDeliveryEstimateMaxDays: airEstimate?.maxDays,
      freightSeaDeliveryEstimateMinDays: seaEstimate?.minDays,
      freightSeaDeliveryEstimateMaxDays: seaEstimate?.maxDays,
      destinationNote: destinationNote.trim(),
      isActive: Object.values(canonicalAvailability).some(Boolean),
    });
  }

  function toggleService(
    service: keyof DestinationServiceAvailability,
    checked: boolean,
  ) {
    setAvailability((current) => ({...current, [service]: checked}));
  }

  return (
    <div className="data-row destination-row">
      <div className="destination-title">
        <span className="country-flag" aria-hidden="true">
          {countryFlag(destination.code)}
        </span>
        <strong>{text(destination.name, destination.id)}</strong>
        <small>
          {[
            destination.businessName,
            destination.code,
            destination.businessStatus,
          ]
            .filter(Boolean)
            .join(" • ")}
        </small>
      </div>
      <div className="destination-controls">
        {enabledServices.includes("barrelShipping") && (
          <>
            <label className="switch-line destination-active">
              <input
                checked={availability.barrelShipping}
                onChange={(event) =>
                  toggleService("barrelShipping", event.target.checked)
                }
                type="checkbox"
              />
              Barrel
            </label>
            {availability.barrelShipping && (
              <>
                <label className="destination-control">
                  <span>Barrel fee</span>
                  <input
                    aria-label={`${text(destination.name, destination.id)} barrel shipping fee`}
                    className="small-input"
                    inputMode="decimal"
                    min="0"
                    onChange={(event) => setPrice(event.target.value)}
                    placeholder="Fee"
                    type="number"
                    value={price}
                  />
                </label>
                <label className="destination-control">
                  <span>Barrel min</span>
                  <input
                    aria-label={`${text(destination.name, destination.id)} barrel minimum delivery days`}
                    className="small-input"
                    inputMode="numeric"
                    min="1"
                    onChange={(event) => setBarrelMinDays(event.target.value)}
                    placeholder="Days"
                    type="number"
                    value={barrelMinDays}
                  />
                </label>
                <label className="destination-control">
                  <span>Barrel max</span>
                  <input
                    aria-label={`${text(destination.name, destination.id)} barrel maximum delivery days`}
                    className="small-input"
                    inputMode="numeric"
                    min="1"
                    onChange={(event) => setBarrelMaxDays(event.target.value)}
                    placeholder="Days"
                    type="number"
                    value={barrelMaxDays}
                  />
                </label>
              </>
            )}
          </>
        )}
        {/* Freight (Air/Sea) is retired - it folded into Send a package - so
            it is no longer offered here. A destination that already has it
            keeps every freight value: the state above holds them and save()
            writes them back unchanged. */}
        {enabledServices.includes("carTransport") && (
          <label className="switch-line destination-active">
            <input
              checked={availability.carTransport}
              onChange={(event) =>
                toggleService("carTransport", event.target.checked)
              }
              type="checkbox"
            />
            Car quotes
          </label>
        )}
        <label className="destination-control destination-note-control">
          <span>Details</span>
          <input
            aria-label={`${text(destination.name, destination.id)} destination details`}
            className="destination-note-input"
            onChange={(event) => setDestinationNote(event.target.value)}
            placeholder="Destination details"
            value={destinationNote}
          />
        </label>
      </div>
      <button
        aria-label={`Save ${text(destination.name, destination.id)} destination`}
        className="secondary-button"
        onClick={() =>
          runAction("Destination updated", save, {
            confirm: `Save destination changes for ${text(destination.name, destination.id)}?`,
            confirmFr: `Enregistrer les changements de destination pour ${text(destination.name, destination.id)} ?`,
          })
        }
      >
        <Check size={15} />
        Save
      </button>
    </div>
  );
}

function amountFromRecord(
  row: FirestoreRow,
  centsFields: string[],
  amountFields: string[],
) {
  for (const field of centsFields) {
    const cents = Number(row[field]);
    if (Number.isFinite(cents) && cents !== 0) return cents / 100;
  }
  for (const field of amountFields) {
    const amount = Number(row[field]);
    if (Number.isFinite(amount) && amount !== 0) return amount;
  }
  return 0;
}

function firstText(row: FirestoreRow, fields: string[], fallback = "") {
  for (const field of fields) {
    const value = optionalText(row[field]);
    if (value) return value;
  }
  return fallback;
}

function firstDateValue(row: FirestoreRow) {
  const fields = [
    "createdAt",
    "paidAt",
    "completedAt",
    "requestedAt",
    "submittedAt",
    "updatedAt",
  ];
  for (const field of fields) {
    const date = asDate(row[field]);
    if (date) return row[field];
  }
  return row.createdAt ?? row.updatedAt ?? null;
}

function dateMs(value: unknown) {
  return asDate(value)?.getTime() ?? 0;
}

function businessIdentityForRow(row: FirestoreRow, businesses: FirestoreRow[]) {
  const match = businesses.find((business) => belongsToBusiness(row, business));
  return {
    id: optionalText(row.businessId) || optionalText(match?.id),
    name:
      optionalText(row.businessName) ||
      optionalText(match?.name) ||
      "Unassigned business",
  };
}

function customerNameForRow(row: FirestoreRow) {
  return firstText(row, [
    "customerName",
    "buyerName",
    "ownerName",
    "senderName",
    "receiverName",
    "fullName",
  ]);
}

function customerEmailForRow(row: FirestoreRow) {
  return firstText(row, [
    "customerEmail",
    "buyerEmail",
    "ownerEmail",
    "senderEmail",
    "receiverEmail",
    "email",
  ]);
}

function customerPhoneForRow(row: FirestoreRow) {
  return firstText(row, [
    "customerPhone",
    "buyerPhone",
    "ownerPhone",
    "senderPhone",
    "receiverPhone",
    "phone",
  ]);
}

function financeLedgerRow({
  row,
  source,
  sourceLabel,
  sourceCollection,
  title,
  statusField = "status",
  amount,
  businesses,
}: {
  row: FirestoreRow;
  source: string;
  sourceLabel: string;
  sourceCollection: string;
  title: string;
  statusField?: string;
  amount: number;
  businesses: FirestoreRow[];
}): FinanceLedgerRow {
  const occurredAt = firstDateValue(row);
  const business = businessIdentityForRow(row, businesses);
  const currency = firstText(row, ["currency", "depositCurrency"], "USD");
  const status = rowStatus(row, statusField);
  const customerName = customerNameForRow(row);
  const customerEmail = customerEmailForRow(row);
  const customerPhone = customerPhoneForRow(row);
  const sourceId = optionalText(row.id);
  const relatedLabel = `${sourceLabel} ${sourceId || title}`.trim();
  const searchText = [
    source,
    sourceLabel,
    title,
    sourceId,
    business.id,
    business.name,
    customerName,
    customerEmail,
    customerPhone,
    row.trackingCode,
    row.purchaseCode,
    row.paymentStatus,
    status,
    amount,
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");

  return {
    id: `${sourceCollection}:${sourceId || title}`,
    source,
    sourceLabel,
    sourceCollection,
    sourceId,
    title,
    businessId: business.id,
    businessName: business.name,
    customerName,
    customerEmail,
    customerPhone,
    amount,
    currency,
    status,
    occurredAt,
    occurredAtMs: dateMs(occurredAt),
    relatedLabel,
    searchText,
    record: row,
  };
}

function buildFinanceLedgerRows({
  barrelPoolBalances,
  shipments,
  transports,
  parkedCars,
  purchases,
  cars,
  businesses,
}: {
  barrelPoolBalances: FirestoreRow[];
  shipments: FirestoreRow[];
  transports: FirestoreRow[];
  parkedCars: FirestoreRow[];
  purchases: FirestoreRow[];
  cars: FirestoreRow[];
  businesses: FirestoreRow[];
}) {
  const rows: FinanceLedgerRow[] = [];

  barrelPoolBalances.forEach((balance) => {
    const amount = amountFromRecord(balance, ["amountCents"], ["amount"]);
    rows.push(
      financeLedgerRow({
      row: balance,
      source: "barrel_balance",
      sourceLabel: "Shared barrel balance",
      sourceCollection: "barrelPoolBalanceRequests",
      title: firstText(
        balance,
        ["customerEmail", "customerName", "trackingCode"],
        "Shared barrel balance due",
      ),
      amount,
      businesses,
      }),
    );
  });

  shipments.forEach((shipment) => {
    const amount = amountFromRecord(
      shipment,
      ["totalCents", "priceCents", "amountCents"],
      ["total", "price", "amount"],
    );
    rows.push(
      financeLedgerRow({
      row: shipment,
      source: "barrel",
      sourceLabel: "Barrel shipment",
      sourceCollection: "barrelShipments",
      title: relatedRecordTitle(shipment, "Barrel shipment"),
      amount,
      businesses,
      }),
    );
  });

  transports.forEach((transport) => {
    const amount = amountFromRecord(
      transport,
      ["totalCents", "priceCents", "amountCents"],
      ["totalCost", "price", "quoteAmount", "amount"],
    );
    rows.push(
      financeLedgerRow({
      row: transport,
      source: "transport",
      sourceLabel: "Transport",
      sourceCollection: "transportRequests",
      title: relatedRecordTitle(transport, "Transport request"),
      amount,
      businesses,
      }),
    );
  });

  parkedCars.forEach((parking) => {
    const amount = amountFromRecord(
      parking,
      ["totalCents", "amountCents"],
      ["totalCost", "price", "amount"],
    );
    rows.push(
      financeLedgerRow({
      row: parking,
      source: "parking",
      sourceLabel: "Parking",
      sourceCollection: "parkedCars",
      title: relatedRecordTitle(parking, "Parked car"),
      amount,
      businesses,
      }),
    );
  });

  purchases.forEach((purchase) => {
    const amount = amountFromRecord(
      purchase,
      ["depositAmountCents", "amountCents"],
      ["depositAmount", "amount", "price", "listingPrice"],
    );
    rows.push(
      financeLedgerRow({
      row: purchase,
      source: "purchase",
      sourceLabel: "Car purchase",
      sourceCollection: "carPurchases",
      statusField: "purchaseStatus",
      title: relatedRecordTitle(purchase, "Car purchase"),
      amount,
      businesses,
      }),
    );
  });

  cars
      .filter((car) => ["sold", "reserved"].includes(rowStatus(car)))
      .forEach((car) => {
        const amount = amountFromRecord(car, ["priceCents"], ["price"]);
      rows.push(
        financeLedgerRow({
          row: car,
          source: "listing",
          sourceLabel: "Listing sale state",
          sourceCollection: "cars",
          title: listingTitle(car),
          amount,
          businesses,
        }),
      );
      });

  return rows.sort((a, b) => b.occurredAtMs - a.occurredAtMs);
}

function supportDraftFromLedgerRow(row: FinanceLedgerRow): SupportDraft {
  return {
    businessId: row.businessId,
    priority: row.status === "pending" ? "urgent" : "normal",
    subject: `${row.sourceLabel}: ${row.title}`.slice(0, 120),
    message: [
      `Please review ${row.relatedLabel}.`,
      `Status: ${statusLabel(row.status)}.`,
      `Amount: ${formatMoney(row.amount, row.currency)}.`,
      row.customerName ? `Customer: ${row.customerName}.` : "",
      row.customerEmail ? `Email: ${row.customerEmail}.` : "",
      row.customerPhone ? `Phone: ${row.customerPhone}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    customerPhone: row.customerPhone,
    relatedCollection: row.sourceCollection,
    relatedId: row.sourceId,
    relatedLabel: row.relatedLabel,
  };
}

const COMMISSION_EARNED_COLOR = "var(--money)";
const COMMISSION_PENDING_COLOR = "var(--accent)";

/** One breakdown line: a named thing and what it has produced for the platform. */
type CommissionBreakdownRow = {
  key: string;
  name: string;
  earnedCents: number;
  pendingCents: number;
  records: number;
};

function commissionMoney(cents: number) {
  return formatMoney(centsToDollars(cents));
}

/**
 * Commission over time as an inline SVG column chart, with the same numbers in
 * a table underneath. A chart on its own says nothing to a screen reader and
 * nothing at all when the data is empty, so the table is not optional decoration
 * — it is the accessible copy of the picture.
 */
function CommissionTrendChart({ series }: { series: PlatformEarningsSeries }) {
  const points = series.points;
  const width = 720;
  const height = 170;
  const paddingBottom = 22;
  const plotHeight = height - paddingBottom;
  const step = points.length > 0 ? width / points.length : width;
  const barWidth = Math.max(1, Math.min(46, step - 3));
  const max = Math.max(
    1,
    ...points.map((point) => point.earnedCents + point.pendingCents),
  );
  const totalEarned = points.reduce((sum, point) => sum + point.earnedCents, 0);
  const totalPending = points.reduce((sum, point) => sum + point.pendingCents, 0);
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const periodLabel = series.granularity === "day" ? "Per day" : "Per month";

  return (
    <article className="commission-chart-card">
      <div className="chart-head">
        <h3>Commission over time</h3>
        <span className="chart-total">{commissionMoney(totalEarned)}</span>
      </div>
      <ul className="commission-legend">
        <li>
          <span className="dot" style={{ background: COMMISSION_EARNED_COLOR }} />
          Earned<b>{commissionMoney(totalEarned)}</b>
        </li>
        <li>
          <span className="dot" style={{ background: COMMISSION_PENDING_COLOR }} />
          Pending<b>{commissionMoney(totalPending)}</b>
        </li>
      </ul>
      {points.length === 0 ? (
        <EmptyState text="No dated records yet, so there is nothing to chart." />
      ) : (
        <svg
          aria-hidden="true"
          className="commission-chart"
          focusable="false"
          viewBox={`0 0 ${width} ${height}`}
        >
          <line
            stroke="var(--rule)"
            strokeWidth="1"
            x1="0"
            x2={width}
            y1={plotHeight}
            y2={plotHeight}
          />
          {points.map((point, index) => {
            const x = index * step + (step - barWidth) / 2;
            const earnedHeight = (point.earnedCents / max) * (plotHeight - 6);
            const pendingHeight = (point.pendingCents / max) * (plotHeight - 6);
            return (
              <g key={point.key}>
                <rect
                  fill={COMMISSION_PENDING_COLOR}
                  height={pendingHeight}
                  opacity="0.75"
                  width={barWidth}
                  x={x}
                  y={plotHeight - earnedHeight - pendingHeight}
                />
                <rect
                  fill={COMMISSION_EARNED_COLOR}
                  height={earnedHeight}
                  width={barWidth}
                  x={x}
                  y={plotHeight - earnedHeight}
                />
                {index % labelEvery === 0 && (
                  <text
                    fill="var(--muted)"
                    fontSize="11"
                    textAnchor="middle"
                    x={x + barWidth / 2}
                    y={height - 6}
                  >
                    {point.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      <details className="commission-data">
        <summary>Show these numbers as a table</summary>
        <table className="commission-table">
          <caption className="sr-only">Commission earned and pending per period</caption>
          <thead>
            <tr>
              <th scope="col">{periodLabel}</th>
              <th scope="col">Earned</th>
              <th scope="col">Pending</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row">{point.label}</th>
                <td>{commissionMoney(point.earnedCents)}</td>
                <td>{commissionMoney(point.pendingCents)}</td>
              </tr>
            ))}
            {points.length === 0 && (
              <tr>
                <th scope="row">No periods</th>
                <td>{commissionMoney(0)}</td>
                <td>{commissionMoney(0)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </details>
      {series.undatedRecords > 0 && (
        <small className="commission-note">
          {series.undatedRecords.toLocaleString()} records carry no usable date, so
          they are in the totals above but not in this chart.
        </small>
      )}
    </article>
  );
}

/**
 * A horizontal bar per row, drawn inside the table that carries the numbers.
 * The bar and the figures are the same element, so there is no chart a screen
 * reader can miss and no table that can drift out of step with the picture.
 */
function CommissionBreakdown({
  title,
  unitLabel,
  rows,
  emptyText,
  selectedKey,
  onSelect,
  selectHint,
}: {
  title: string;
  unitLabel: string;
  rows: CommissionBreakdownRow[];
  emptyText: string;
  selectedKey: string;
  onSelect: (key: string) => void;
  selectHint: string;
}) {
  const max = Math.max(
    1,
    ...rows.map((row) => row.earnedCents + row.pendingCents),
  );
  const totalEarned = rows.reduce((sum, row) => sum + row.earnedCents, 0);

  return (
    <article className="commission-chart-card">
      <div className="chart-head">
        <h3>{title}</h3>
        <span className="chart-total">{commissionMoney(totalEarned)}</span>
      </div>
      {rows.length === 0 ? (
        <EmptyState text={emptyText} />
      ) : (
        <table className="commission-table commission-bar-table">
          <thead>
            <tr>
              <th scope="col">{unitLabel}</th>
              <th scope="col">Commission share</th>
              <th scope="col">Earned</th>
              <th scope="col">Pending</th>
              <th scope="col">Records</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const earnedWidth = (row.earnedCents / max) * 100;
              const pendingWidth = (row.pendingCents / max) * 100;
              const selected = selectedKey === row.key;
              return (
                <tr
                  className={selected ? "is-selected" : undefined}
                  key={row.key}
                >
                  <th scope="row">
                    <button
                      aria-pressed={selected}
                      className="commission-pick"
                      onClick={() => onSelect(selected ? "" : row.key)}
                      title={selected ? selectHint : row.name}
                      type="button"
                    >
                      {row.name}
                    </button>
                  </th>
                  <td className="commission-bar-cell">
                    <svg
                      aria-hidden="true"
                      className="commission-bar"
                      focusable="false"
                      preserveAspectRatio="none"
                      viewBox="0 0 100 10"
                    >
                      <rect
                        fill={COMMISSION_EARNED_COLOR}
                        height="10"
                        rx="2"
                        width={Math.max(earnedWidth, earnedWidth > 0 ? 0.6 : 0)}
                        x="0"
                        y="0"
                      />
                      <rect
                        fill={COMMISSION_PENDING_COLOR}
                        height="10"
                        opacity="0.75"
                        rx="2"
                        width={Math.max(pendingWidth, pendingWidth > 0 ? 0.6 : 0)}
                        x={earnedWidth}
                        y="0"
                      />
                    </svg>
                  </td>
                  <td>{commissionMoney(row.earnedCents)}</td>
                  <td>{commissionMoney(row.pendingCents)}</td>
                  <td>{row.records.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </article>
  );
}

/**
 * What the platform itself has made, above the transaction list.
 *
 * The list below shows gross, customer-facing amounts. This section answers the
 * questions that number cannot: what has actually been collected, what is still
 * expected, and which businesses and services it came from.
 */
function PlatformCommissionSummary({
  summary,
  businessRows,
  serviceRows,
  focus,
  onFocusChange,
  focusLabel,
  hasRecords,
  ready = true,
  status = null,
}: {
  summary: PlatformEarningsSummary;
  businessRows: PlatformEarningsBusinessRow[];
  serviceRows: PlatformEarningsServiceRow[];
  focus: PlatformEarningsFocus;
  onFocusChange: (next: PlatformEarningsFocus) => void;
  focusLabel: string;
  hasRecords: boolean;
  /** False until the first answer arrives: say nothing rather than zero. */
  ready?: boolean;
  /** When the figures were worked out, and a way to ask again. */
  status?: ReactNode;
}) {
  const { totals, series } = summary;
  const focused = Boolean(focus.businessKey || focus.serviceId);

  return (
    <Panel title="Platform commission" icon={<TrendingUp size={18} />}>
      {status}
      {!ready ? null : !hasRecords ? (
        <EmptyState text="No commission has been recorded yet. Once a business takes a paid order, what the platform earned appears here." />
      ) : (
        <div className="commission-summary">
          <div className="metric-grid commission-headline">
            <article className="metric good">
              <span>Commission earned</span>
              <strong>{commissionMoney(totals.earnedCents)}</strong>
              <small>Collected from orders the customer has paid</small>
            </article>
            <article className="metric attention">
              <span>Commission pending</span>
              <strong>{commissionMoney(totals.pendingCents)}</strong>
              <small>Expected once these customers pay</small>
            </article>
            <article className="metric neutral">
              <span>Gross volume</span>
              <strong>{commissionMoney(totals.grossCents)}</strong>
              <small>What customers were charged, not platform income</small>
            </article>
            <article className="metric neutral">
              <span>Not commissionable</span>
              <strong>{commissionMoney(totals.notCommissionableCents)}</strong>
              <small>Direct and Zelle payments the platform never bills</small>
            </article>
          </div>
          {focused ? (
            <div className="commission-focus-bar">
              <span className="commission-focus-label">{focusLabel}</span>
              <button
                className="ghost-button"
                onClick={() => onFocusChange({})}
                type="button"
              >
                Show everything again
              </button>
            </div>
          ) : (
            <div className="info-band commission-explainer">
              Direct and Zelle payments are recorded so the business has paper, but the
              platform never bills them and takes no cut, so they are counted here and
              nowhere else.
            </div>
          )}
          <CommissionTrendChart series={series} />
          <div className="commission-breakdown-grid">
            <CommissionBreakdown
              emptyText="No business has produced a commissionable record yet."
              onSelect={(key) =>
                onFocusChange({ ...focus, businessKey: key })
              }
              rows={businessRows.map((row) => ({
                key: row.key,
                name: row.name,
                earnedCents: row.earnedCents,
                pendingCents: row.pendingCents,
                records: row.records,
              }))}
              selectHint="Show every business again"
              selectedKey={focus.businessKey ?? ""}
              title="Commission by business"
              unitLabel="Business"
            />
            <CommissionBreakdown
              emptyText="No service has produced a commissionable record yet."
              onSelect={(key) => onFocusChange({ ...focus, serviceId: key })}
              rows={serviceRows.map((row) => ({
                key: row.serviceId,
                name: row.label,
                earnedCents: row.earnedCents,
                pendingCents: row.pendingCents,
                records: row.records,
              }))}
              selectHint="Show every service again"
              selectedKey={focus.serviceId ?? ""}
              title="Commission by service"
              unitLabel="Service"
            />
          </div>
        </div>
      )}
    </Panel>
  );
}

function FinanceView({
  barrelPoolBalances,
  businesses,
  cars,
  shipments,
  freightShipments,
  transports,
  parkedCars,
  purchases,
  supportRequests,
  runAction,
  canManage,
  canSendSupport,
  previewMode,
}: {
  barrelPoolBalances: FirestoreRow[];
  businesses: FirestoreRow[];
  cars: FirestoreRow[];
  shipments: FirestoreRow[];
  freightShipments: FirestoreRow[];
  transports: FirestoreRow[];
  parkedCars: FirestoreRow[];
  purchases: FirestoreRow[];
  supportRequests: FirestoreRow[];
  runAction: ActionRunner;
  canManage: boolean;
  canSendSupport: boolean;
  previewMode: boolean;
}) {
  const [commissionFocus, setCommissionFocus] = useState<PlatformEarningsFocus>(
    {},
  );
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [businessFilter, setBusinessFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [supportDraft, setSupportDraft] = useState<SupportDraft>(() =>
    emptySupportDraft(),
  );
  const pendingBarrelBalanceCount = barrelPoolBalances.filter(
    (item) => item.status === "pending",
  ).length;
  const pendingBarrelBalanceTotal = barrelPoolBalances
    .filter((item) => item.status === "pending")
    .reduce(
      (sum, item) => sum + amountFromRecord(item, ["amountCents"], ["amount"]),
      0,
    );
  const ledgerRows = useMemo(
    () =>
      buildFinanceLedgerRows({
    barrelPoolBalances,
    shipments,
    transports,
    parkedCars,
    purchases,
    cars,
    businesses,
      }),
    [
    barrelPoolBalances,
    shipments,
    transports,
    parkedCars,
    purchases,
    cars,
    businesses,
    ],
  );
  // The platform's own books, worked out by the server over every record
  // (getPlatformEarnings): the lists on this page are paged, so a sum of
  // the loaded rows would only cover the newest pages. The two breakdowns
  // cross-filter each other - picking a service re-ranks the businesses by
  // what they earned on it, picking a business re-ranks its services - and
  // the server answers each focus the same way.
  const earningsAnswer = useServerTotals<PlatformEarningsResponse>(
    "getPlatformEarnings",
    previewMode ? null : platformEarningsPayload(commissionFocus),
  );
  // Preview mode has no server; its sample records are few and complete.
  const previewEarnings = useMemo(
    () =>
      previewMode
        ? localPlatformEarnings(
            {
              shipments,
              freightShipments,
              transports,
              parkedCars,
              purchases,
              businesses,
            },
            commissionFocus,
          )
        : null,
    [
      previewMode,
      shipments,
      freightShipments,
      transports,
      parkedCars,
      purchases,
      businesses,
      commissionFocus,
    ],
  );
  const earnings =
    previewEarnings ?? earningsAnswer.data ?? emptyPlatformEarnings();
  const earningsReady = Boolean(previewEarnings ?? earningsAnswer.data);
  const platformEarnings = earnings.summary;
  const commissionFocused = earnings.focused;
  const commissionBusinessRows = earnings.businessRows;
  const commissionServiceRows = earnings.serviceRows;
  const commissionFocusLabel = useMemo(() => {
    const parts: string[] = [];
    if (commissionFocus.businessKey) {
      parts.push(
        platformEarnings.byBusiness.find(
          (row) => row.key === commissionFocus.businessKey,
        )?.name ?? "",
      );
    }
    if (commissionFocus.serviceId) {
      parts.push(
        platformEarnings.byService.find(
          (row) => row.serviceId === commissionFocus.serviceId,
        )?.label ?? "",
      );
    }
    return parts.filter(Boolean).join(" - ");
  }, [platformEarnings, commissionFocus]);
  const sourceOptions = useMemo(() => {
    const options = new Map<string, string>();
    ledgerRows.forEach((row) => options.set(row.source, row.sourceLabel));
    return Array.from(options.entries()).sort((a, b) =>
      a[1].localeCompare(b[1]),
    );
  }, [ledgerRows]);
  const statusOptions = useMemo(() => {
    return Array.from(
      new Set(ledgerRows.map((row) => row.status).filter(Boolean)),
    ).sort();
  }, [ledgerRows]);
  const filteredLedgerRows = useMemo(() => {
    const needle = ledgerSearch.trim().toLowerCase();
    const selectedBusiness = businesses.find(
      (business) => business.id === businessFilter,
    );
    const selectedBusinessName = optionalText(
      selectedBusiness?.name,
    ).toLowerCase();
    return ledgerRows.filter((row) => {
      const matchesSearch = !needle || row.searchText.includes(needle);
      const matchesBusiness =
        businessFilter === "all" ||
        row.businessId === businessFilter ||
        row.businessName.toLowerCase() === selectedBusinessName;
      const matchesSource =
        sourceFilter === "all" || row.source === sourceFilter;
      const matchesStatus =
        statusFilter === "all" || row.status === statusFilter;
      return matchesSearch && matchesBusiness && matchesSource && matchesStatus;
    });
  }, [
    businessFilter,
    businesses,
    ledgerRows,
    ledgerSearch,
    sourceFilter,
    statusFilter,
  ]);
  const ledgerAmountTotal = filteredLedgerRows.reduce(
    (sum, row) => sum + row.amount,
    0,
  );
  // The ledger grows without bound; render 50 rows at a time.
  const ledgerPage = useShowMore(
    filteredLedgerRows,
    `${ledgerSearch}|${businessFilter}|${sourceFilter}|${statusFilter}`,
  );
  const businessOptions = businesses.filter(
    (business) => business._inferred !== true,
  );

  async function markBalanceCollected(requestId: string, note: string) {
    await httpsCallable(
      functions,
      "markBarrelPoolBalanceCollected",
    )({
      requestId,
      note: note.trim(),
    });
  }

  // An empty queue carries no information, so it stays out of the header until
  // there is something to act on. The page used to open with eight figures of
  // which six were permanently zero, which buried the two that move.
  const financeHeadlineStats = useMemo(() => {
    const stats: Array<[string, string]> = [
      [
        "Commission earned",
        commissionMoney(platformEarnings.totals.earnedCents),
      ],
      [
        "Commission pending",
        commissionMoney(platformEarnings.totals.pendingCents),
      ],
      ["Businesses earning", String(platformEarnings.byBusiness.length)],
    ];
    if (pendingBarrelBalanceCount > 0) {
      stats.push([
        "Shared balances due",
        formatMoney(pendingBarrelBalanceTotal),
      ]);
    }
    return stats;
  }, [
    platformEarnings,
    pendingBarrelBalanceCount,
    pendingBarrelBalanceTotal,
  ]);

  return (
    <div className="stack">
      <SectionIntro
        title="Finance"
        description="What the platform has earned, and anything waiting on a decision."
        stats={financeHeadlineStats}
      />
      <PlatformCommissionSummary
        businessRows={commissionBusinessRows}
        focus={commissionFocus}
        focusLabel={commissionFocusLabel}
        hasRecords={platformEarnings.totals.records > 0}
        onFocusChange={setCommissionFocus}
        ready={earningsReady}
        serviceRows={commissionServiceRows}
        status={
          previewMode ? null : (
            <TotalsStatus
              complete={earningsAnswer.data?.complete !== false}
              computedAtMs={earningsAnswer.data?.computedAtMs ?? null}
              error={earningsAnswer.error}
              loading={earningsAnswer.loading}
              onRefresh={() => earningsAnswer.refresh(true)}
            />
          )
        }
        summary={commissionFocused}
      />
      <Panel
        title="All business transactions"
        icon={<BadgeDollarSign size={18} />}
      >
        <div className="marketplace-filter-grid finance-filter-grid">
          <label className="compact-search wide">
            <Search size={15} />
            <input
              onChange={(event) => setLedgerSearch(event.target.value)}
              placeholder="Search customer, business, phone, tracking, status"
              value={ledgerSearch}
            />
          </label>
          <select
            value={businessFilter}
            onChange={(event) => setBusinessFilter(event.target.value)}
          >
            <option value="all">All businesses</option>
            {businessOptions.map((business) => (
              <option key={business.id} value={business.id}>
                {text(business.name, business.id)}
              </option>
            ))}
          </select>
          <select
            value={sourceFilter}
            onChange={(event) => setSourceFilter(event.target.value)}
          >
            <option value="all">All sources</option>
            {sourceOptions.map(([source, label]) => (
              <option key={source} value={source}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">All statuses</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
          <button
            className="secondary-button"
            onClick={() => {
              setLedgerSearch("");
              setBusinessFilter("all");
              setSourceFilter("all");
              setStatusFilter("all");
            }}
            type="button"
          >
            Clear filters
          </button>
        </div>
        <div className="list-summary">
          Showing {filteredLedgerRows.length.toLocaleString()} of{" "}
          {ledgerRows.length.toLocaleString()} finance rows • visible amount{" "}
          {formatMoney(ledgerAmountTotal)}
        </div>
        <div className="row-list finance-ledger-list">
          {ledgerPage.shown.map((row) => (
            <FinanceLedgerRecordRow
              key={row.id}
              row={row}
              canManage={canManage}
              canSendSupport={canSendSupport}
              markBalanceCollected={markBalanceCollected}
              runAction={runAction}
              onMessageBusiness={() =>
                setSupportDraft(supportDraftFromLedgerRow(row))
              }
            />
          ))}
          {ledgerRows.length === 0 && (
            <EmptyState text="No finance records are loaded yet." />
          )}
          {ledgerRows.length > 0 && filteredLedgerRows.length === 0 && (
            <EmptyState text="No finance rows match the current filters." />
          )}
        </div>
        <ShowMoreButton remaining={ledgerPage.remaining} onClick={ledgerPage.showMore} />
      </Panel>
      <Panel title="Business support request" icon={<Send size={18} />}>
        {canSendSupport ? (
          <BusinessSupportRequestForm
            businesses={businessOptions}
            draft={supportDraft}
            onDraftChange={setSupportDraft}
            runAction={runAction}
          />
        ) : (
          <div className="info-band">
            This role can view finance records but cannot send business support
            requests.
          </div>
        )}
      </Panel>
      <Panel
        title="Recent business support requests"
        icon={<ClipboardList size={18} />}
      >
        <div className="row-list compact">
          {supportRequests.map((request) => (
            <DataRow
              key={request.id}
              title={text(request.subject, "Support request")}
              subtitle={[
                request.businessName,
                request.customerEmail ??
                  request.customerName ??
                  request.customerPhone,
                request.relatedLabel,
                formatDate(request.createdAt),
              ]
                .filter(Boolean)
                .join(" • ")}
              badge={`${statusLabel(request.status)} • ${text(request.priority, "normal")}`}
            />
          ))}
          {supportRequests.length === 0 && (
            <EmptyState text="No business support requests have been sent yet." />
          )}
        </div>
      </Panel>
    </div>
  );
}

function FinanceLedgerRecordRow({
  row,
  canManage,
  canSendSupport,
  markBalanceCollected,
  runAction,
  onMessageBusiness,
}: {
  row: FinanceLedgerRow;
  canManage: boolean;
  canSendSupport: boolean;
  markBalanceCollected: (requestId: string, note: string) => Promise<void>;
  runAction: ActionRunner;
  onMessageBusiness: () => void;
}) {
  const canCollectBalance =
    canManage &&
    row.source === "barrel_balance" &&
    row.status === "pending" &&
    Boolean(row.sourceId);
  return (
    <div className="data-row finance-row finance-ledger-row">
      <div className="finance-account-main">
        <strong>{row.title}</strong>
        <small>
          {[
            row.sourceLabel,
            row.businessName,
            row.customerName ||
              row.customerEmail ||
              row.customerPhone ||
              "No customer contact",
            formatDate(row.occurredAt),
          ]
            .filter(Boolean)
            .join(" • ")}
        </small>
        <div className="finance-account-grid">
          <span>
            Amount <b>{formatMoney(row.amount, row.currency)}</b>
          </span>
          <span>
            Business <b>{row.businessName}</b>
          </span>
          <span>
            Customer{" "}
            <b>
              {row.customerName ||
                row.customerEmail ||
                row.customerPhone ||
                "Unknown"}
            </b>
          </span>
          <span>
            Record <b>{row.sourceId || row.relatedLabel}</b>
          </span>
          <span>
            Status <b>{statusLabel(row.status)}</b>
          </span>
          <span>
            Contact{" "}
            <b>
              {[row.customerEmail, row.customerPhone]
                .filter(Boolean)
                .join(" • ") || "Not set"}
            </b>
          </span>
        </div>
      </div>
      <span
        className={`status-pill ${row.status === "pending" ? "warning" : ""}`}
      >
        {statusLabel(row.status)}
      </span>
      <div className="finance-review-tools">
        {canCollectBalance && (
          <button
            className="secondary-button"
            onClick={() => {
              const note = window.prompt("Collection note (optional)") || "";
              runAction(
                "Shared barrel balance collected",
                () => markBalanceCollected(row.sourceId, note),
                {
                  confirm: "Mark this shared barrel balance as collected?",
                  confirmFr:
                    "Marquer ce solde de baril partagé comme encaissé ?",
                },
              );
            }}
            type="button"
          >
            <Check size={15} />
            Mark collected
          </button>
        )}
        <button
          className="secondary-button"
          disabled={!canSendSupport || !row.businessId}
          onClick={onMessageBusiness}
          type="button"
        >
          <Send size={15} />
          Message business
        </button>
      </div>
    </div>
  );
}

function ToolsView({
  businesses,
  runAction,
}: {
  businesses: FirestoreRow[];
  runAction: ActionRunner;
}) {
  const [destinationBusinessId, setDestinationBusinessId] = useState("");
  const [legacyBusinessName, setLegacyBusinessName] = useState("");
  const [backfillCarIds, setBackfillCarIds] = useState("");
  const [reassignExplicitCarIds, setReassignExplicitCarIds] = useState(false);
  const [backfillResult, setBackfillResult] = useState<Record<
    string,
    unknown
  > | null>(null);
  const selectedBusinessId =
    destinationBusinessId || text(businesses[0]?.id, "");
  const reviewedBackfillCarIds = useMemo(() => {
    const typedIds = parseDelimitedIds(backfillCarIds);
    if (typedIds.length) return typedIds;
    return Array.isArray(backfillResult?.carIds)
      ? backfillResult.carIds.map((item) => text(item, "")).filter(Boolean)
      : [];
  }, [backfillCarIds, backfillResult]);

  async function runCarBackfillDryRun() {
    if (!selectedBusinessId) throw new Error("Select a business first.");
    const carIds = parseDelimitedIds(backfillCarIds);
    if (reassignExplicitCarIds && carIds.length === 0) {
      throw new Error(
        "Wrong/default ownership fixes require explicit car IDs.",
      );
    }
    const result = await httpsCallable(
      functions,
      "backfillBusinessCarListings",
    )({
      businessId: selectedBusinessId,
      legacyBusinessName: legacyBusinessName.trim(),
      carIds,
      reassignExplicitCarIds,
      dryRun: true,
    });
    setBackfillResult((result.data || {}) as Record<string, unknown>);
  }

  async function applyReviewedCarBackfill() {
    if (!selectedBusinessId) throw new Error("Select a business first.");
    if (reviewedBackfillCarIds.length === 0) {
      throw new Error(
        "Run a dry run or enter explicit car IDs before applying.",
      );
    }
    const result = await httpsCallable(
      functions,
      "backfillBusinessCarListings",
    )({
      businessId: selectedBusinessId,
      carIds: reviewedBackfillCarIds,
      reassignExplicitCarIds,
      dryRun: false,
    });
    setBackfillResult((result.data || {}) as Record<string, unknown>);
  }

  return (
    <div className="stack">
      <SectionIntro
        title="Production tools"
        description="Run setup utilities that already exist in the Firebase backend."
        stats={[
          ["Businesses", String(businesses.length)],
          [
            "Approved",
            String(
              countWhere(businesses, (item) => rowStatus(item) === "approved"),
            ),
          ],
        ]}
      />
      <Panel title="Production setup tools" icon={<DatabaseZap size={18} />}>
        <div className="tool-list">
          <button
            className="secondary-button"
            onClick={() =>
              runAction(
                "Destination country seed complete",
                () =>
                  httpsCallable(
                    functions,
                    "seedDestinationCountries",
                  )({
                    businessId: selectedBusinessId,
                  }),
                {
                  confirm:
                    "Seed destination countries for the selected business?",
                  confirmFr:
                    "Ajouter les pays de destination pour l’entreprise sélectionnée ?",
                },
              )
            }
            disabled={!selectedBusinessId}
          >
            <DatabaseZap size={16} />
            Seed selected business destinations
          </button>
          <select
            aria-label="Business for destination seed"
            value={selectedBusinessId}
            onChange={(event) => setDestinationBusinessId(event.target.value)}
          >
            {businesses.length === 0 && (
              <option value="">No businesses loaded</option>
            )}
            {businesses.map((business) => (
              <option key={business.id} value={business.id}>
                {text(business.name, business.id)}
              </option>
            ))}
          </select>
        </div>
      </Panel>
      <Panel title="Legacy car listing backfill" icon={<Car size={18} />}>
        <div className="settings-form">
          <label>
            Business
            <select
              value={selectedBusinessId}
              onChange={(event) => setDestinationBusinessId(event.target.value)}
            >
              {businesses.length === 0 && (
                <option value="">No businesses loaded</option>
              )}
              {businesses.map((business) => (
                <option key={business.id} value={business.id}>
                  {text(business.name, business.id)} ({business.id})
                </option>
              ))}
            </select>
          </label>
          <label>
            Legacy business name
            <input
              value={legacyBusinessName}
              onChange={(event) => setLegacyBusinessName(event.target.value)}
              placeholder="Optional old display name"
            />
          </label>
          <label className="wide-field">
            Explicit car IDs
            <textarea
              value={backfillCarIds}
              onChange={(event) => setBackfillCarIds(event.target.value)}
              placeholder="car_1, car_2, car_3"
              rows={3}
            />
          </label>
          <div className="switch-line wide-field">
            <input
              checked={reassignExplicitCarIds}
              onChange={(event) =>
                setReassignExplicitCarIds(event.target.checked)
              }
              type="checkbox"
            />
            <span>
              Allow reassignment of explicit IDs that already have a
              wrong/default businessId
            </span>
          </div>
        </div>
        <div className="tool-list">
          <button
            className="secondary-button"
            disabled={!selectedBusinessId}
            onClick={() =>
              runAction(
                "Legacy car backfill dry run complete",
                runCarBackfillDryRun,
                {
                  confirm: "Run a dry run for the legacy car backfill?",
                  confirmFr:
                    "Lancer une simulation du rattachement des anciennes voitures ?",
                },
              )
            }
            type="button"
          >
            <Search size={16} />
            Dry run
          </button>
          <button
            className="primary-button"
            disabled={
              !selectedBusinessId || reviewedBackfillCarIds.length === 0
            }
            onClick={() =>
              runAction(
                "Legacy car backfill applied",
                applyReviewedCarBackfill,
                {
                  confirm: `Apply legacy car backfill to ${reviewedBackfillCarIds.length} reviewed car ID${reviewedBackfillCarIds.length === 1 ? "" : "s"}?`,
                  confirmFr: `Appliquer le rattachement des anciennes voitures à ${reviewedBackfillCarIds.length} identifiant${reviewedBackfillCarIds.length === 1 ? "" : "s"} vérifié${reviewedBackfillCarIds.length === 1 ? "" : "s"} ?`,
                },
              )
            }
            type="button"
          >
            <Check size={16} />
            Apply reviewed car IDs
          </button>
        </div>
        {backfillResult && (
          <pre className="code-block">
            {JSON.stringify(backfillResult, null, 2)}
          </pre>
        )}
      </Panel>
      <Panel title="Business inventory" icon={<Building2 size={18} />}>
        <div className="compact-stats">
          {businesses.map((business) => (
            <span key={business.id}>
              {text(business.name, business.id)}{" "}
              <b>{text(business.status, "pending")}</b>
            </span>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function parseDelimitedIds(value: string) {
  return Array.from(
    new Set(
    value
      .split(/[\s,]+/)
      .map((item) => item.trim())
      .filter(Boolean),
    ),
  ).slice(0, 200);
}

function CollectionRow({
  item,
  label,
  subtitle,
  statusField,
  statusOptions,
  collectionName,
  title,
  details,
  readOnlyReason,
  runAction,
  typeBadge,
}: {
  item: FirestoreRow;
  label: (item: FirestoreRow) => string;
  subtitle: (item: FirestoreRow) => string;
  statusField: string;
  statusOptions: readonly string[];
  collectionName: string;
  title: string;
  details?: (item: FirestoreRow) => Array<[string, string]>;
  readOnlyReason?: string;
  runAction: ActionRunner;
  typeBadge?: string;
}) {
  const [open, setOpen] = useState(false);
  const rowDetails = details?.(item) ?? [];
  return (
    <div className="table-row">
      <div>
        {typeBadge && <span className="type-badge">{typeBadge}</span>}
        <strong>{label(item)}</strong>
        <small>{subtitle(item)}</small>
        {readOnlyReason && (
          <small className="inline-note">{readOnlyReason}</small>
        )}
        {rowDetails.length > 0 && (
          <button
            className="details-toggle"
            type="button"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Hide details" : "Details"}
            <span className={`chev ${open ? "up" : ""}`}>▾</span>
          </button>
        )}
        {open && rowDetails.length > 0 && (
          <dl className="row-detail-grid">
            {rowDetails.map(([detailLabel, detailValue]) => (
              <div key={detailLabel}>
                <dt>{detailLabel}</dt>
                <dd>{detailValue}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {readOnlyReason ? (
        <span className="status-pill compact warning">
          {statusLabel(item[statusField])}
        </span>
      ) : (
        <>
          <select
            value={text(item[statusField], "pending")}
            onChange={({ target: { value: picked } }) =>
              runAction(
                `${title} updated`,
                () =>
                  commitStatusChange({
                    collectionName,
                    targetId: item.id,
                    nextStatus: picked,
                  }),
                {
                  confirm: `Change ${label(item)} status to ${statusLabel(picked)}?`,
                  confirmFr: `Changer le statut de ${label(item)} en ${statusLabel(picked)} ?`,
                },
              )
            }
          >
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
          <button
            className="danger-button"
            onClick={() =>
              runAction(
              `${title} item deleted`,
              () => deleteAdminRecord(collectionName, item.id),
              {
                  confirm: `Delete ${label(item)}? This cannot be undone from the console.`,
                  confirmFr: `Supprimer ${label(item)} ? Cette action ne peut pas être annulée depuis la console.`,
              },
              )
            }
          >
            <X size={15} />
            Delete
          </button>
        </>
      )}
    </div>
  );
}

function SearchBox({
  value,
  onChange,
  onSubmit,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !onSubmit) return;
          event.preventDefault();
          onSubmit(value);
        }}
        placeholder={placeholder}
      />
    </label>
  );
}

function Panel({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          {icon}
          <h2>{title}</h2>
        </div>
        {action && <div className="panel-action">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function DataRow({
  title,
  subtitle,
  badge,
}: {
  title: string;
  subtitle: string;
  badge: string;
}) {
  return (
    <div className="data-row">
      <div>
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </div>
      <span className="status-pill">{badge}</span>
    </div>
  );
}

function EmptyState({ text: message }: { text: string }) {
  return <div className="empty-state">{message}</div>;
}

function tabLabel(tab: Tab) {
  return {
    today: "Today",
    businesses: "Businesses",
    people: "People & access",
    operations: "Operations",
    marketplace: "Marketplace",
    finance: "Finance",
    volume: "Volume",
    bills: "Bills",
    insights: "Insights",
    requests: "Requests",
    handles: "Laawol handles it",
    calls: "Calls",
    waiting: "Waiting for a country",
    support: "Support",
    website: "Website",
    tools: "Tools",
    settings: "Settings",
  }[tab];
}

function tabHint(tab: Tab) {
  return {
    today: "What needs you now",
    businesses: "Partner workspaces",
    people: "Admins & customers",
    operations: "Barrels, freight, transport, parking",
    marketplace: "Listings by business",
    finance: "Commission & returns",
    volume: "Pieces and containers by month",
    bills: "What businesses owe Laawol",
    insights: "What works, worked out nightly",
    requests: "Who asked, and what happened",
    handles: "Prices Laawol collects",
    calls: "Every call through Laawol",
    waiting: "Asked to be told when we ship there",
    support: "Escalated cases",
    website: "Site content",
    tools: "Setup utilities",
    settings: "Roles & configuration",
  }[tab];
}

function tabIcon(tab: Tab) {
  const props = { size: 19 };
  return {
    today: <Activity {...props} />,
    people: <UserCog {...props} />,
    businesses: <Building2 {...props} />,
    operations: <Truck {...props} />,
    marketplace: <Car {...props} />,
    finance: <BadgeDollarSign {...props} />,
    volume: <BarChart3 {...props} />,
    bills: <Receipt {...props} />,
    insights: <Lightbulb {...props} />,
    requests: <Package {...props} />,
    handles: <HandCoins {...props} />,
    calls: <PhoneCall {...props} />,
    waiting: <Globe2 {...props} />,
    support: <LifeBuoy {...props} />,
    website: <Store {...props} />,
    tools: <DatabaseZap {...props} />,
    settings: <SlidersHorizontal {...props} />,
  }[tab];
}
