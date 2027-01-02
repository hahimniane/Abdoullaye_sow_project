/**
 * Website notification click routing.
 *
 * Mirrors the mobile contract in
 * `my_flutter_app/lib/services/notification_routing.dart`, then lands on the
 * matching console tab and record. Live payloads often carry only a typed id
 * (`shipmentId`, `requestId`, …) and no `relatedCollection`; this module
 * infers the collection from `type` so an already-sent notification still
 * opens the right inner tab.
 */

import type { BusinessTab } from "@/lib/business-sidebar";

export type NotificationData = Record<string, string>;

export type NotificationFocus = {
  collection: string;
  id: string;
};

export type CustomerNotificationTab =
  | "home"
  | "services"
  | "parkingPools"
  | "cars"
  | "viewings"
  | "orders"
  | "support"
  | "profile";

export type CustomerNotificationTarget = {
  tab: CustomerNotificationTab;
  focus?: NotificationFocus;
  caseId?: string;
  openReview?: boolean;
};

export type BusinessPanelView =
  | "opportunities"
  | "jobs"
  | "requests"
  | "shipments"
  // Inventory: the Sales tab, with one sale focused.
  | "sales"
  // Inventory: the Transfers view, with one transfer open.
  | "transfers"
  // Containers: one container line, found wherever it is (on a container,
  // or still in the waiting list).
  | "line"
  // Shipping: the Price list step ("Laawol set up your prices").
  | "priceList"
  // Parking's month-end bills for one month, e.g. "month_end:2026-09".
  | `month_end:${string}`
  // Settings: the "Bank for Zelle checks" card (the owner's Check bank limit notice).
  | "bank";

export type BusinessNotificationTarget = {
  tab: BusinessTab;
  focusId?: string;
  panelView?: BusinessPanelView;
  caseId?: string;
  /** Inventory sale alerts: the store the sale was rung up in ("" = single-store business). */
  storeId?: string;
};

export type AdminNotificationTarget = {
  tab: string;
  caseId?: string;
  /** Support tab: the WhatsApp view instead of the escalated cases. */
  supportView?: "whatsapp";
  /** Businesses tab: the business to open ("" or absent = the list as it is). */
  businessId?: string;
  /** "Laawol handles it": the ask the alert names. */
  askId?: string;
};

const ORDER_TYPE_COLLECTIONS: Record<string, string> = {
  barrelShipment: "barrelShipments",
  barrelOrder: "barrelOrders",
  barrelDestinationChange: "barrelShipments",
  freightShipment: "freightShipments",
  freightSettlement: "freightShipments",
  transportJob: "transportRequests",
  transport_job: "transportRequests",
  parking: "parkedCars",
  parking_deposit: "parkedCars",
  carDeposit: "carPurchases",
  carPurchase: "carPurchases",
  holdExtension: "carPurchases",
  reservation_deposit: "carPurchases",
  full_purchase: "carPurchases",
};

const TYPE_COLLECTIONS: Record<string, string> = {
  barrel_shipment_status: "barrelShipments",
  freight_shipment_status: "freightShipments",
  freight_balance_due: "freightShipments",
  freight_refund_issued: "freightShipments",
  freight_quote_received: "freightQuoteRequests",
  freight_quote_request: "freightQuoteRequests",
  freight_quote_won: "freightQuoteRequests",
  freight_quote_lost: "freightQuoteRequests",
  transport_request_status: "transportRequests",
  transport_opportunity: "transportRequests",
  transport_quote_won: "transportRequests",
  transport_quote_lost: "transportRequests",
  transport_job_paid: "transportRequests",
  parking_reservation_status: "parkedCars",
  parking_month_end: "",
  car_purchase_status: "carPurchases",
  car_viewing_status: "carPurchases",
  review_request: "",
  shipment_tracking_update: "",
  payment_hold_capture_notice: "",
  secured_order_cancelled_by_business: "",
  barrel_pool_deposit: "barrelPools",
  barrel_pool_join: "barrelPools",
  barrel_pool_balance_due: "barrelPools",
  deposit_refund_due: "barrelPools",
  inventory_sale: "inventorySales",
  parked_car: "parkedCars",
  container_line: "containerLines",
  inventory_transfer: "inventoryTransfers",
  lot_activity_repeat: "lotActivities",
};

function firstText(...values: Array<string | undefined>): string {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
}

export function collectionForOrderType(orderType: string): string {
  return ORDER_TYPE_COLLECTIONS[orderType] ?? "";
}

export function collectionForNotificationType(type: string): string {
  return TYPE_COLLECTIONS[type] ?? "";
}

export function recordIdFromNotification(data: NotificationData): string {
  return firstText(
    data.relatedId,
    data.saleId,
    data.transferId,
    data.shipmentId,
    data.requestId,
    data.reservationId,
    data.purchaseId,
    data.recordId,
  );
}

export function collectionFromNotification(data: NotificationData): string {
  const stamped = firstText(data.relatedCollection);
  if (stamped) return stamped;
  const fromType = collectionForNotificationType(data.type ?? "");
  if (fromType) return fromType;
  return collectionForOrderType(firstText(data.orderType, data.service));
}

export function focusFromNotification(
  data: NotificationData,
): NotificationFocus | undefined {
  const id = recordIdFromNotification(data);
  if (!id) return undefined;
  return {collection: collectionFromNotification(data), id};
}

export function caseIdFromNotification(data: NotificationData): string {
  return firstText(data.caseId);
}

/**
 * Where a customer notification click should land.
 *
 * Live shipment/status payloads often have `shipmentId` and no
 * `relatedCollection`. Collection is inferred from `type` so Orders opens
 * Barrels/Freight instead of the leftover Cars tab.
 */
export function customerTargetForNotification(
  data: NotificationData,
): CustomerNotificationTarget {
  const type = data.type ?? "";
  const focus = focusFromNotification(data);
  const caseId = caseIdFromNotification(data);

  switch (type) {
    case "support_message":
    case "support_escalated":
    case "support_case_update":
      return caseId ? {tab: "support", caseId} : {tab: "support"};
    case "car_viewing_status":
      return {tab: "viewings", focus};
    case "car_purchase_status":
    case "barrel_shipment_status":
    case "freight_shipment_status":
    case "freight_balance_due":
    case "freight_refund_issued":
    case "freight_quote_received":
    case "parking_reservation_status":
    case "transport_request_status":
    case "shipment_tracking_update":
    case "deposit_refund_due":
    case "payment_hold_capture_notice":
    case "secured_order_cancelled_by_business":
      return {tab: "orders", focus};
    case "review_request":
      return {tab: "orders", focus, openReview: true};
    case "barrel_pool_deposit":
    case "barrel_pool_join":
    case "barrel_pool_balance_due":
      return {tab: "parkingPools", focus};
    case "business_application_status":
      return {tab: "profile"};
    default:
      return {tab: "home"};
  }
}

function businessPaidTab(service: string): BusinessTab {
  switch (service) {
    case "barrels":
      return "barrels";
    case "freight":
      return "freight";
    case "transport":
      return "transport";
    case "parking":
      return "parking";
    case "purchases":
      return "purchases";
    default:
      return "today";
  }
}

/**
 * Where a business notification click should land, including the inner
 * panel view (Accepted jobs vs Opportunities, price-requests vs shipments).
 */
export function businessTargetForNotification(
  data: NotificationData,
): BusinessNotificationTarget {
  const type = data.type ?? "";
  const service = data.service ?? "";
  const focusId = recordIdFromNotification(data);
  const caseId = caseIdFromNotification(data);

  if (type === "business_order_paid") {
    const tab = businessPaidTab(service);
    return {
      tab,
      focusId,
      panelView:
        service === "transport"
          ? "jobs"
          : service === "freight"
            ? "shipments"
            : undefined,
    };
  }

  switch (type) {
    case "support_message":
    case "support_escalated":
    case "support_case_update":
      return {tab: "cases", caseId, focusId: caseId};
    // A customer wrote on WhatsApp (functions notifyWhatsAppConversation):
    // the conversation is a Support case, open on Support for everyone.
    case "whatsapp_message":
      return {tab: "cases", caseId, focusId: caseId};
    case "business_verification_review":
    case "business_verification_document":
    case "business_application_status":
      return {tab: "profile"};
    // This month's limit of paid bank refreshes is reached
    // (docs/ZELLE_BANK_CHECK.md): the bank card, where the owner raises it.
    case "bank_check_limit":
      return {tab: "profile", panelView: "bank"};
    case "barrel_shipment_status":
      return {tab: "barrels", focusId};
    // A customer's package request: Containers, the Requests list, that one.
    case "package_request":
      return {tab: "containers", focusId, panelView: "requests"};
    // Calls through Laawol (docs/LAAWOL_CALLS.md): a call, a missed call or a voice message opens Calls.
    case "laawol_call":
    case "laawol_call_missed":
    case "laawol_call_voice":
      return {tab: "calls"};
    // "Laawol set up your prices": Shipping, Price list.
    case "package_price_list":
      return {tab: "containers", panelView: "priceList"};
    case "freight_shipment_status":
    case "freight_balance_due":
    case "freight_refund_issued":
      return {tab: "freight", focusId, panelView: "shipments"};
    case "freight_quote_request":
    case "freight_quote_won":
    case "freight_quote_lost":
      return {tab: "freight", focusId, panelView: "requests"};
    case "parking_reservation_status":
      return {tab: "parking", focusId};
    // Fleet alerts to admins (docs/FLEET.md section 18).
    case "fleet_alert":
      return fleetAlertTarget(data);
    // "Car parked" by someone else of the business: that car. A summary
    // ("Mamadou parked 4 more cars") names none: the parking list.
    case "parked_car":
      return {tab: "parking", focusId: firstText(data.parkedCarId, focusId)};
    // "Package saved": that package, wherever it is (on a container or
    // waiting). A summary opens Containers.
    case "container_line": {
      const lineId = firstText(data.lineId, focusId);
      return lineId ? {tab: "containers", focusId: lineId, panelView: "line"} : {tab: "containers"};
    }
    // The 1st of the month: the month just ended, its bills ready to send.
    case "parking_month_end":
      return {tab: "parking", panelView: `month_end:${data.monthKey ?? ""}`};
    case "car_viewing_status":
      return {tab: "viewings", focusId};
    case "car_purchase_status":
      return {tab: "purchases", focusId};
    // A sale rung up in the app: the Inventory sales tab with that sale open.
    case "inventory_sale":
      return {
        tab: "inventory",
        focusId,
        panelView: "sales",
        storeId: firstText(data.storeId),
      };
    // "A second Dispatch was recorded for …" (the lot ledger's VIN rule,
    // a repeat for another customer confirmed): the ledger, that record open.
    case "lot_activity_repeat":
      return {tab: "ledger", focusId: firstText(data.activityId, focusId)};
    // A store transfer (sent, cancelled, differences, reminders): Inventory → Transfers with it open.
    case "inventory_transfer":
      return {tab: "inventory", panelView: "transfers", focusId};
    // "This isn't mine" on a record (docs/PHONE_ACCOUNTS.md §6.1): the
    // record itself, so staff can check the number.
    case "phone_number_reported":
      return phoneReportTarget(firstText(data.relatedCollection), focusId);
    case "transport_opportunity":
    case "transport_quote_lost":
      return {tab: "transport", focusId, panelView: "opportunities"};
    case "transport_request_status":
    case "transport_quote_won":
    case "transport_job_paid":
      return {tab: "transport", focusId, panelView: "jobs"};
    default:
      return {tab: "today"};
  }
}

/**
 * A Fleet alert opens Fleet on the right tab, then the driver or plate it
 * names (the Fleet page takes the id in `focusId`): what needs the person ->
 * Needs you; a new plate -> that plate; a new driver, or a payment that names
 * one -> that driver (Payments when no driver); a bank check -> Payments.
 * The tab ids are the old Fleet menu ids, which setActiveTab maps onto the
 * tabs of the Fleet page.
 */
function fleetAlertTarget(data: NotificationData): BusinessNotificationTarget {
  const driverId = firstText(data.driverId);
  const carId = firstText(data.carId);
  switch (firstText(data.fleetKind)) {
    case "deposit_waiting":
    case "claim_needs_office":
    case "bank_took_back":
      return {tab: "fleet"};
    case "plate_added":
      return carId ? {tab: "fleetCars", focusId: carId} : {tab: "fleetCars"};
    case "driver_added":
      return driverId ? {tab: "fleetDrivers", focusId: driverId} : {tab: "fleetDrivers"};
    case "payment_recorded":
      return driverId ? {tab: "fleetDrivers", focusId: driverId} : {tab: "fleetPayments"};
    case "bank_matched":
      return {tab: "fleetPayments"};
    default:
      switch (firstText(data.fleetTab)) {
        case "drivers":
          return {tab: "fleetDrivers"};
        case "plates":
          return {tab: "fleetCars"};
        case "payments":
          return {tab: "fleetPayments"};
        case "paperwork":
          return {tab: "fleetPaperwork"};
        default:
          return {tab: "fleet"};
      }
  }
}

/** Where a reported number's record is worked on, per collection. */
function phoneReportTarget(
  collection: string,
  focusId: string,
): BusinessNotificationTarget {
  switch (collection) {
    case "containerLines":
      return {tab: "containers", focusId, panelView: "line"};
    case "packageRequests":
      return {tab: "containers", focusId, panelView: "requests"};
    case "barrelShipments":
      return {tab: "barrels", focusId};
    case "freightShipments":
      return {tab: "freight", focusId, panelView: "shipments"};
    case "freightQuoteRequests":
      return {tab: "freight", focusId, panelView: "requests"};
    case "transportRequests":
      return {tab: "transport", focusId, panelView: "jobs"};
    case "parkedCars":
      return {tab: "parking", focusId};
    default:
      return {tab: "today"};
  }
}

export function adminTargetForNotification(
  data: NotificationData,
): AdminNotificationTarget {
  const type = data.type ?? "";
  const caseId = caseIdFromNotification(data);
  switch (type) {
    case "support_message":
    case "support_escalated":
    case "support_case_update":
      return {tab: "support", caseId};
    // Laawol's WhatsApp view holds every conversation, its own inbox and
    // every business's.
    case "whatsapp_message":
      return {tab: "support", caseId, supportView: "whatsapp"};
    // Laawol handles it: ready to check, needs a call, companies to call.
    case "laawol_handles":
      return {tab: "handles", askId: firstText(data.askId)};
    case "business_application":
    case "business_application_status":
    case "business_verification_document":
    case "business_verification_review":
      return {tab: "businesses"};
    // Platform activity (functions platform_activity_alerts.js): cars parked,
    // packages saved and shop sales in a business - a single event or a
    // 10-minute summary - and someone joining a business as staff. Both open
    // that business on the Businesses tab.
    case "platform_activity":
    case "business_member_joined":
      return {tab: "businesses", businessId: firstText(data.businessId)};
    default:
      return {tab: "today"};
  }
}

/** Orders inner-tab for a focused customer record. */
export function customerOrdersInnerTab(
  collection: string,
): "barrels" | "freight" | "transport" | "cars" {
  switch (collection) {
    case "barrelShipments":
      return "barrels";
    case "freightShipments":
    case "freightQuoteRequests":
      return "freight";
    case "transportRequests":
      return "transport";
    default:
      return "cars";
  }
}
