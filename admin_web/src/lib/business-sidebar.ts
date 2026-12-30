export type BusinessTab =
  | "today"
  | "profile"
  | "listings"
  | "purchases"
  | "viewings"
  | "barrels"
  | "freight"
  | "transport"
  | "parking"
  | "ledger"
  | "containers"
  | "deliveries"
  | "volume"
  | "invoices"
  | "inventory"
  | "destinations"
  | "people"
  | "reviews"
  | "cases"
  | "growth"
  | "staffBalances"
  | "shipping"
  | "calls"
  | "cards"
  | "fleet"
  // The five Fleet menu items before they became tabs of Fleet (fleetViewForTab):
  // links and pins may still name them.
  | "fleetPayments"
  | "fleetDrivers"
  | "fleetCars"
  | "fleetPaperwork"
  | "fleetSettings";

/**
 * The steps of the Shipping page, in the order a package moves: asked for,
 * dropped off, loaded, handed over - then the online orders and the month.
 * Each was its own sidebar tab before; they are one page now so a package's
 * whole trip is in one place.
 */
export type ShippingStep =
  | "requests"
  | "waiting"
  | "containers"
  | "deliveries"
  | "barrels"
  | "freight"
  | "priceList"
  | "volume";

export type BusinessSidebarGroupId =
  | "overview"
  | "cars"
  | "money"
  | "fleet"
  | "business";

export type BusinessSidebarTab = {
  id: BusinessTab;
  label: string;
  description: string;
  group: BusinessSidebarGroupId;
  service?: string;
  /** Shown when the business offers ANY of these (use `service` for a single one). */
  services?: string[];
  permission?: string;
  /** Old names the sidebar search still finds this section by. */
  keywords?: string[];
};

/**
 * The services that put goods on a container: a business that ships barrels,
 * parcels or vehicles, or stores cars for loading, has loading lists. A shop
 * that only sells at the counter has none, so it never sees the Containers tab
 * (or a Containers permission chip that does nothing).
 */
export const shippingServiceIds = ["barrelShipping", "freight", "carTransport", "carParking"];

/**
 * Permissions that also grant another one. Staff who could work the lot ledger
 * could always open Invoices (it used to be gated on "ledger"), so holding
 * "ledger" keeps that access now that Invoices has a permission of its own.
 */
export const businessPermissionImplies: Readonly<Record<string, readonly string[]>> = {
  invoices: ["ledger"],
  // Whoever manages containers may hand packages over too (the server lets
  // "containers" deliver), so the Deliveries tab is theirs as well.
  deliveries: ["containers"],
  // A Fleet admin works everything Fleet staff do (docs/FLEET.md Q6).
  fleet: ["fleet_admin"],
};

/** Whether a team member's permission list grants `permission`, directly or through another. */
export function businessPermissionHeld(held: readonly string[], permission: string) {
  return (
    held.includes(permission) ||
    (businessPermissionImplies[permission] ?? []).some((other) => held.includes(other))
  );
}

/** Whether the business offers what the tab needs: nothing, one service, or any of several. */
export function businessTabServiceAllowed(
  tab: Pick<BusinessSidebarTab, "service" | "services">,
  offers: (serviceId: string) => boolean,
) {
  if (!tab.service && !tab.services) return true;
  return (
    (tab.service !== undefined && offers(tab.service)) ||
    (tab.services ?? []).some(offers)
  );
}

export type BusinessSidebarGroup = {
  id: BusinessSidebarGroupId | "pinned";
  label: string;
  tabs: BusinessSidebarTab[];
};

export const businessSidebarTabs: BusinessSidebarTab[] = [
  {id: "today", label: "Today", description: "Needs attention", group: "overview"},
  // Every shipping step in one page (shippingSteps below): it shows when the
  // viewer can open at least one of them (visibleShippingSteps).
  {id: "shipping", label: "Shipping", description: "Requests, waiting list, containers, deliveries", group: "overview", services: shippingServiceIds, keywords: ["Barrels", "Barrel orders", "Freight", "Volume", "Waiting list", "Packages"]},
  // Calls through Laawol (docs/LAAWOL_CALLS.md): customers who called free from a request, next to Shipping's
  // Requests. Everyone at a shipping business sees it (the server checks membership), so no permission.
  {id: "calls", label: "Calls", description: "Customers who called you", group: "overview", services: shippingServiceIds, keywords: ["Phone", "Missed calls", "Call back", "Voice message"]},
  {id: "parking", label: "Parking", description: "Stored cars", group: "cars", service: "carParking", permission: "parking"},
  {id: "ledger", label: "Lot ledger", description: "Activity, expenses, reports", group: "cars", service: "carParking", permission: "ledger"},
  {id: "transport", label: "Transport jobs", description: "Vehicle moves", group: "cars", service: "carTransport", permission: "transport", keywords: ["Transport"]},
  {id: "listings", label: "Listings", description: "Vehicles for sale", group: "cars", service: "carSales", permission: "listings"},
  {id: "purchases", label: "Purchases", description: "Holds and buyers", group: "cars", service: "carSales", permission: "purchases"},
  // A viewing is an appointment, not a sale: no money moves and nothing is
  // bought. It shares the purchases permission because it is the same record
  // and the same staff work it, but it gets its own queue so "someone wants to
  // see a car" is not buried among holds and deposits.
  {id: "viewings", label: "Viewings", description: "Appointment requests", group: "cars", service: "carSales", permission: "purchases"},
  // Invoices are written by hand for anything the business sold, on the
  // platform or off it, so no service gate. Its own "invoices" permission;
  // "ledger" implies it (businessPermissionImplies), so the people who work
  // the lot's money keep this tab.
  {id: "invoices", label: "Invoices", description: "Receipts and what is owed", group: "money", permission: "invoices"},
  // Inventory is the shop's own goods, sold at the counter in the app and
  // recorded here. Its own service (admin switches it on per business, no
  // charge) and its own permission. It sits with Invoices - both are what the
  // business sold.
  {id: "inventory", label: "Inventory", description: "Products, stock and counter sales", group: "money", service: "inventory", permission: "inventory"},
  // Everyone on the team sees every balance (docs/STAFF_BALANCES.md decision 6),
  // so no service gate and no permission.
  {id: "staffBalances", label: "Staff balances", description: "Who holds or owes what", group: "money", keywords: ["Hand over", "Cash", "Handover", "Owes", "Expenses"]},
  // Fleet (docs/FLEET.md sections 6 and 15): TLC plate leasing, one page with
  // tabs (Needs you, Drivers, Plates, Payments, Paperwork) and the settings
  // gear. Shown only when the business has Fleet on and the person holds
  // "fleet" or "fleet_admin"; the old item names still find it.
  {id: "fleet", label: "Fleet", description: "Drivers, plates and payments", group: "overview", service: "fleet", permission: "fleet", keywords: ["Fleet payments", "Drivers", "Plates", "Paperwork", "Fleet settings", "Leasing", "TLC", "Diamond", "Registration", "Insurance", "Late fee", "Import", "Zelle"]},
  {id: "profile", label: "Profile", description: "Identity and verification", group: "business", permission: "profile", keywords: ["Business"]},
  {id: "destinations", label: "Services & coverage", description: "Availability, pickup, rates, and routes", group: "business", permission: "destinations"},
  {id: "people", label: "People", description: "Owners and staff", group: "business", permission: "people"},
  // A card for everyone on the team (docs/BUSINESS_CARDS.md): no service
  // gate and no permission. What each person sees there is decided by the
  // server (their own card, or every card with People).
  {id: "cards", label: "Business cards", description: "A card for each person, to share or print", group: "business", keywords: ["QR", "Contact", "Print"]},
  {id: "reviews", label: "Reviews", description: "Ratings and customer feedback", group: "business", permission: "reviews"},
  // Everyone at the business answers WhatsApp (docs/WHATSAPP_CONVERSATIONS.md
  // decision 6), so Support has no permission gate: staff without "support"
  // see only the WhatsApp conversations there (whatsapp-conversations.ts
  // businessSupportAccess); with it, every case as before.
  {id: "cases", label: "Support", description: "Customers and help", group: "business", keywords: ["WhatsApp"]},
  {id: "growth", label: "Growth", description: "Plan and advisor", group: "business", permission: "growth"},
];

export type ShippingStepSpec = {
  id: ShippingStep;
  label: string;
  /** Part of the package's trip (shown with arrows between), or an extra list. */
  flow: boolean;
  service?: string;
  services?: string[];
  permission: string;
};

/**
 * The Shipping page's steps. Requests, Waiting and Containers are the lists
 * of one loading-list workspace (the "containers" permission, as before);
 * Deliveries keeps its own permission, which "containers" implies.
 */
export const shippingSteps: ShippingStepSpec[] = [
  {id: "requests", label: "Requests", flow: true, services: shippingServiceIds, permission: "containers"},
  {id: "waiting", label: "Waiting", flow: true, services: shippingServiceIds, permission: "containers"},
  {id: "containers", label: "Containers", flow: true, services: shippingServiceIds, permission: "containers"},
  {id: "deliveries", label: "Deliveries", flow: true, services: shippingServiceIds, permission: "deliveries"},
  // What the business charges to send a package, per country, sea and air
  // (docs/PACKAGE_PRICE_LIST.md). The owner edits it; staff with the
  // Containers section read it.
  {id: "priceList", label: "Price list", flow: false, services: shippingServiceIds, permission: "containers"},
  {id: "barrels", label: "Barrel orders", flow: false, service: "barrelShipping", permission: "barrels"},
  // Retired: old freight records only (visibleShippingSteps hides it when
  // there are none). Reached by notifications about an old freight booking.
  {id: "freight", label: "Freight", flow: false, service: "freight", permission: "freight"},
  {id: "volume", label: "This month", flow: false, services: shippingServiceIds, permission: "containers"},
];

/**
 * The Shipping steps this viewer may open: the business offers it and the
 * person holds its permission.
 *
 * Freight is retired (it folded into Send a package, docs/PACKAGE_PRICE_LIST.md
 * decision 12): its step shows only while the business has old freight
 * shipments or price requests to read (`hasFreightRecords`), never as a
 * service to turn on. The records stay reachable; nothing new can start there.
 */
export function visibleShippingSteps(
  offers: (serviceId: string) => boolean,
  holds: (permission: string) => boolean,
  {hasFreightRecords = false}: {hasFreightRecords?: boolean} = {},
): ShippingStepSpec[] {
  return shippingSteps.filter((step) =>
    (step.id !== "freight" || hasFreightRecords) &&
    businessTabServiceAllowed(step, offers) &&
    holds(step.permission),
  );
}

/**
 * The sidebar sections this viewer sees. Shipping shows when at least one
 * of its steps does; a business that stopped offering car sales keeps
 * Listings while it still has listings (`hasListings`).
 */
export function visibleBusinessTabs(
  offers: (serviceId: string) => boolean,
  holds: (permission: string) => boolean,
  {hasListings = false}: {hasListings?: boolean} = {},
): BusinessSidebarTab[] {
  const shippingOpen = visibleShippingSteps(offers, holds).length > 0;
  return businessSidebarTabs.filter((tab) => {
    if (tab.id === "shipping") return shippingOpen;
    const serviceAllowed =
      businessTabServiceAllowed(tab, offers) ||
      (tab.id === "listings" && hasListings);
    return serviceAllowed && (!tab.permission || holds(tab.permission));
  });
}

/**
 * Fleet leads (docs/FLEET.md section 17): a business whose main work is plate
 * leasing (Landa) works Fleet all day and takes shipping only as requests
 * from Laawol customers. When this viewer may open Fleet, it heads the menu,
 * Shipping (which opens on Requests) and Calls come next, and Today follows; every
 * other section keeps its place. Nothing is hidden.
 */
export function fleetLeads(tabs: readonly Pick<BusinessSidebarTab, "id">[]): boolean {
  return tabs.some((tab) => tab.id === "fleet");
}

/** The sections in menu order: Fleet, Shipping, then the rest as before, when Fleet leads. */
export function fleetFirstTabs<T extends Pick<BusinessSidebarTab, "id">>(tabs: readonly T[]): T[] {
  if (!fleetLeads(tabs)) return [...tabs];
  const lead: BusinessTab[] = ["fleet", "shipping", "calls"];
  return [
    ...lead.flatMap((id) => tabs.filter((tab) => tab.id === id)),
    ...tabs.filter((tab) => !lead.includes(tab.id)),
  ];
}

/** Where the console opens: Fleet when it leads, otherwise Today. */
export function landingBusinessTab(tabs: readonly Pick<BusinessSidebarTab, "id">[]): BusinessTab {
  return fleetLeads(tabs) ? "fleet" : "today";
}

/** The steps that are lists of the loading-list workspace (one ContainersPanel). */
export const containerListSteps: readonly ShippingStep[] = ["requests", "waiting", "containers"];

/**
 * Where an old tab id lands now. Notifications, Today's rows and the
 * tracking page's deep link still name "containers", "barrels" and the
 * rest; each opens the matching Shipping step. `view` is the list a
 * notification or Today row asks for ("requests", "waiting").
 */
export function shippingStepForTab(tab: string, view = ""): ShippingStep | null {
  switch (tab) {
    case "containers":
      // "priceList": the "Laawol set up your prices" notification.
      return view === "requests" || view === "waiting" || view === "priceList" ? view : "containers";
    case "deliveries":
    case "barrels":
    case "freight":
    case "volume":
      return tab;
    case "priceList":
      return "priceList";
    default:
      return null;
  }
}

/** The five Fleet menu items that are tabs of Fleet now; a pin on any of them is a pin on Fleet. */
export const FLEET_MENU_IDS: readonly string[] = ["fleetPayments", "fleetDrivers", "fleetCars", "fleetPaperwork", "fleetSettings"];

const groupLabels: Record<BusinessSidebarGroupId, string> = {
  overview: "Overview",
  cars: "Cars",
  money: "Money",
  fleet: "Fleet",
  business: "Business",
};

const groupOrder: BusinessSidebarGroupId[] = [
  "overview",
  "cars",
  "money",
  "fleet",
  "business",
];

export function normalizePinnedTabs(
  pinnedTabs: readonly string[],
  availableTabs: readonly BusinessSidebarTab[],
) {
  const available = new Set(availableTabs.map((tab) => tab.id));
  // A pin saved on an old shipping tab (Containers, Barrels...) is a pin on
  // Shipping now; several of them are one pin.
  const mapped = pinnedTabs.map((id) => (shippingStepForTab(id) ? "shipping" : FLEET_MENU_IDS.includes(id) ? "fleet" : id));
  return mapped.filter((id, index): id is BusinessTab =>
    available.has(id as BusinessTab) && mapped.indexOf(id) === index,
  );
}

export function buildBusinessSidebarGroups(
  tabs: readonly BusinessSidebarTab[],
  pinnedTabs: readonly string[],
  filter: string,
): BusinessSidebarGroup[] {
  const needle = filter.trim().toLowerCase();
  const pinned = new Set(normalizePinnedTabs(pinnedTabs, tabs));
  const matchingTabs = needle
    ? tabs.filter((tab) =>
        [tab.label, tab.description, groupLabels[tab.group], tab.service, ...(tab.keywords ?? [])]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle)),
      )
    : [...tabs];
  const groups: BusinessSidebarGroup[] = [];
  const pinnedGroup = matchingTabs.filter((tab) => pinned.has(tab.id));

  if (pinnedGroup.length > 0) {
    groups.push({id: "pinned", label: "Pinned", tabs: pinnedGroup});
  }

  groupOrder.forEach((groupId) => {
    const groupTabs = matchingTabs.filter((tab) =>
      tab.group === groupId && !pinned.has(tab.id),
    );
    if (groupTabs.length > 0) {
      groups.push({id: groupId, label: groupLabels[groupId], tabs: groupTabs});
    }
  });

  return groups;
}
