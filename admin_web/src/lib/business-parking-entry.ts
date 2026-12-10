/**
 * Business-entered parking, console side (docs/PLAN-2026-08-backlog.md item 5).
 *
 * The rules here are a deliberate mirror of the server's pure module,
 * `my_flutter_app/functions/business_parking_entry.js`. The callable is still
 * the authority — this exists so the form can refuse a bad entry before it
 * costs a round trip, and so the refusal reads as a sentence next to the field
 * rather than a raw error code.
 *
 * Nothing in this file imports Firebase or React: it is validated by
 * `business-parking-entry.test.ts` without a browser.
 */

export const BUSINESS_PARKING_PAYMENT_METHODS = ["direct", "payment_link"] as const;

export type BusinessParkingPaymentMethod =
  (typeof BUSINESS_PARKING_PAYMENT_METHODS)[number];

/**
 * How a business says it was paid off-platform. The server normalizes an
 * unknown value to "other", so these are a picker rather than free text —
 * "Zelle", "zelle " and "ZELLE" must not become three ways a lot was paid.
 */
export const BUSINESS_PARKING_RECEIVED_VIA_OPTIONS = [
  { value: "zelle", label: "Zelle transfer" },
  { value: "cash", label: "Cash payment" },
  { value: "cashapp", label: "Cash App" },
  { value: "venmo", label: "Venmo" },
  { value: "check", label: "Paper check" },
  { value: "card_in_person", label: "Card in person" },
  { value: "other", label: "Another method" },
] as const;

export type BusinessParkingEntryDraft = {
  /** Which of the lot's price cards this stay is quoted on. "" = the lot's
   *  standard rate, which is what the server reads as "no card chosen". */
  parkingRateId?: string;
  /** A team member's own car (docs/PARKING_TEAM_CARS.md): their uid. "" or
   *  absent = someone else's car. On an edit, "" unties the car (the server
   *  then needs a customer name and phone); absent leaves the tie alone. */
  forStaffId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  carMake: string;
  carModel: string;
  carYear: string;
  vinNumber: string;
  /** `yyyy-mm-dd`, straight from an `<input type="date">`. */
  startDate: string;
  endDate: string;
  paymentMethod: BusinessParkingPaymentMethod;
};

export const emptyBusinessParkingEntryDraft: BusinessParkingEntryDraft = {
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  carMake: "",
  carModel: "",
  carYear: "",
  vinNumber: "",
  startDate: "",
  endDate: "",
  paymentMethod: "direct",
  parkingRateId: "",
};

/** Error codes, in the server's own vocabulary so the two never drift. */
export type BusinessParkingEntryError =
  | "business_required"
  | "customer_name_required"
  | "customer_phone_required"
  | "customer_email_invalid"
  | "payment_link_contact_required"
  | "payment_method_invalid"
  | "car_make_required"
  | "car_model_required"
  | "car_year_required"
  | "car_year_invalid"
  | "start_date_required"
  | "end_date_required"
  | "end_date_before_start_date";

/**
 * English copy for every refusal. French comes from the runtime DOM pass
 * (`french-dom.ts`), which is why these are plain English sentences and not
 * a second translation table.
 */
export const BUSINESS_PARKING_ENTRY_MESSAGES: Record<BusinessParkingEntryError, string> = {
  business_required: "Choose a business before recording a car.",
  customer_name_required: "Enter the customer's name.",
  customer_phone_required: "Enter the customer's phone number.",
  customer_email_invalid: "Enter a valid email address.",
  payment_link_contact_required:
    "A payment link needs a phone number or an email address.",
  payment_method_invalid: "Choose how this parking gets paid.",
  car_make_required: "Select the car make.",
  car_model_required: "Select the car model.",
  car_year_required: "Select the car year.",
  car_year_invalid: "Select a valid car year.",
  start_date_required: "Choose the day the car arrives.",
  end_date_required: "Choose the day the car leaves.",
  end_date_before_start_date: "The end date cannot be before the start date.",
};

function trimmed(value: unknown, max = 200) {
  return String(value ?? "").trim().slice(0, max);
}

function isEmailish(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

/**
 * Every problem at once, not the first one — a form that reveals its
 * objections one reload at a time is how a walk-up gets left standing there.
 *
 * @param draft What the staff member typed.
 * @param businessId The console's scoped business, "" when it has none yet.
 * @return Error codes, in a stable order.
 */
export function validateBusinessParkingEntryDraft(
  draft: BusinessParkingEntryDraft,
  businessId = "unscoped",
): BusinessParkingEntryError[] {
  const errors: BusinessParkingEntryError[] = [];

  if (!trimmed(businessId, 180)) errors.push("business_required");

  const paymentMethod = trimmed(draft.paymentMethod, 40);
  if (!(BUSINESS_PARKING_PAYMENT_METHODS as readonly string[]).includes(paymentMethod)) {
    errors.push("payment_method_invalid");
  }

  // A team member's car is picked, not typed: the server fills the name and
  // number from the person (docs/PARKING_TEAM_CARS.md).
  const forStaffId = trimmed(draft.forStaffId, 128);
  if (!trimmed(draft.customerName) && !forStaffId) errors.push("customer_name_required");

  const phone = trimmed(draft.customerPhone, 40);
  if (!phone && !forStaffId) errors.push("customer_phone_required");

  const email = trimmed(draft.customerEmail, 180).toLowerCase();
  if (email && !isEmailish(email)) errors.push("customer_email_invalid");
  // Email is optional — until the money has to reach someone. A payment link
  // nobody receives is a charge that never happens and a space that never
  // frees up.
  if (paymentMethod === "payment_link" && !phone && !email) {
    errors.push("payment_link_contact_required");
  }

  if (!trimmed(draft.carMake, 80)) errors.push("car_make_required");
  if (!trimmed(draft.carModel, 80)) errors.push("car_model_required");
  const year = trimmed(draft.carYear, 8);
  if (!year) {
    errors.push("car_year_required");
  } else if (!/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > 2100) {
    errors.push("car_year_invalid");
  }

  const start = trimmed(draft.startDate, 60);
  const end = trimmed(draft.endDate, 60);
  if (!start) errors.push("start_date_required");
  // The leave date is optional now: a stay with no end is open-ended and
  // keeps accruing at the daily rate until staff bill or close it. Only an
  // end that predates the start is still wrong.
  if (start && end && end < start) errors.push("end_date_before_start_date");

  return errors;
}

/**
 * One sentence for a status line, every sentence for the form.
 *
 * @param errors Codes from validateBusinessParkingEntryDraft.
 * @return A human sentence, or "" when there is nothing wrong.
 */
export function businessParkingEntryMessage(errors: readonly BusinessParkingEntryError[]) {
  return errors.map((code) => BUSINESS_PARKING_ENTRY_MESSAGES[code]).join(" ");
}

/**
 * The callable payload. Dates go as `yyyy-mm-dd` plus a midday clock so a
 * timezone west of UTC cannot roll the parking window back a day — the server
 * parses with `new Date(...)` and charges from what it gets.
 *
 * @param draft The validated draft.
 * @param businessId The scoped business.
 * @return The exact object `createBusinessParkingEntry` expects.
 */
export function businessParkingEntryPayload(
  draft: BusinessParkingEntryDraft,
  businessId: string,
) {
  const rateId = trimmed(draft.parkingRateId, 60);
  return {
    businessId: trimmed(businessId, 180),
    // Only sent when a card was actually chosen. An empty id means the lot's
    // standard rate, and the server reads an absent field as exactly that.
    ...(rateId ? {parkingRateId: rateId} : {}),
    // A new car has nothing to untie: forStaffId only goes when a team
    // member was picked.
    ...businessParkingUpdateChanges({...draft, forStaffId: trimmed(draft.forStaffId, 128) || undefined}),
  };
}

/**
 * The `changes` object for `updateBusinessParkingEntry`.
 *
 * Deliberately the same field shapes and the same midday clock as creation —
 * one convention, one place, so an edit cannot roll a parking window back a
 * day that creation would have kept. The amount is deliberately absent: the
 * server recomputes it from the business's parking rates, and a client that
 * could send one could rewrite the price of a stay it had already quoted.
 *
 * @param draft The validated draft.
 * @return The `changes` object `updateBusinessParkingEntry` expects.
 */
export function businessParkingUpdateChanges(draft: BusinessParkingEntryDraft) {
  const forStaffId = trimmed(draft.forStaffId, 128);
  // A tied car carries no typed customer: the server fills it from the
  // member. Untying ("" sent) needs the typed customer, so it goes along.
  const customer = forStaffId
    ? {}
    : {
        customerName: trimmed(draft.customerName),
        customerPhone: trimmed(draft.customerPhone, 40),
        customerEmail: trimmed(draft.customerEmail, 180).toLowerCase(),
      };
  return {
    ...(draft.forStaffId !== undefined ? {forStaffId} : {}),
    ...customer,
    carMake: trimmed(draft.carMake, 80),
    carModel: trimmed(draft.carModel, 80),
    carYear: trimmed(draft.carYear, 8),
    vinNumber: trimmed(draft.vinNumber, 17).toUpperCase(),
    startDate: `${trimmed(draft.startDate, 60)}T12:00:00`,
    endDate: `${trimmed(draft.endDate, 60)}T12:00:00`,
    paymentMethod: trimmed(draft.paymentMethod, 40),
  };
}

/** What `updateBusinessParkingEntry` answers with. */
export type BusinessParkingUpdateResult = {
  entryId: string;
  paymentMethod: string;
  amountDueCents: number;
  /** The link was reissued at a new amount and re-sent to the customer. */
  relinked: boolean;
  paymentLinkUrl: string;
  emailed: boolean;
  texted: boolean;
};

/**
 * Reads the update callable's response defensively. `relinked` is the one
 * flag staff must never miss: it means the customer is now holding a link for
 * a different amount than the one they were quoted.
 *
 * @param data The callable's `.data`.
 * @return A fully-populated result.
 */
export function businessParkingUpdateResult(data: unknown): BusinessParkingUpdateResult {
  const row = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return {
    entryId: trimmed(row.entryId, 180),
    paymentMethod: trimmed(row.paymentMethod, 40),
    amountDueCents: Math.max(0, Math.round(Number(row.amountDueCents ?? 0) || 0)),
    relinked: row.relinked === true,
    paymentLinkUrl: trimmed(row.paymentLinkUrl, 2048),
    emailed: row.emailed === true,
    texted: row.texted === true,
  };
}

/**
 * What to tell the staff member after a re-send. The channels matter: a lot
 * that reads "re-sent" and assumes a text went out will stop chasing a
 * customer who only has an email on file — and the callable reports exactly
 * which ones it reached.
 *
 * @param emailed Whether the link went out by email.
 * @param texted Whether the link went out by SMS.
 * @return A sentence for the row message.
 */
export function businessParkingResendMessage(emailed: boolean, texted: boolean) {
  if (emailed && texted) return "Payment link re-sent by email and text.";
  if (emailed) return "Payment link re-sent by email.";
  if (texted) return "Payment link re-sent by text.";
  // Neither channel went out. This used to report "Payment link re-sent.",
  // which sent staff away believing the customer was holding a link nobody had
  // sent them - the one case where saying nothing would have been safer than
  // what it said. A customer with no email and no phone on file lands here.
  return "Nobody was contacted: this customer has no email address or phone " +
    "number on file. Add one, then re-send.";
}

/**
 * Whether a record may still have its link re-sent or cancelled. Paid money
 * has nothing left to collect, and a cancelled link must not quietly come
 * back to life through a re-send.
 *
 * @param row A parkedCars document.
 * @return True when the link is still live.
 */
export function canResendBusinessParkingLink(row: ParkingRowLike) {
  if (isBusinessParkingVoided(row)) return false;
  if (businessParkingPaymentTone(row) === "paid") return false;
  return !row?.paymentLinkCancelledAt;
}

/** What the callable answers with. */
export type BusinessParkingEntryResult = {
  entryId: string;
  trackingCode: string;
  paymentMethod: string;
  amountDue: number;
  amountDueCents: number;
  platformFeeCents: number;
  paymentStatus: string;
  checkoutUrl: string;
  checkoutSessionId: string;
};

/**
 * Reads the callable's response defensively: a missing checkoutUrl on the
 * payment-link path must surface as "no link" in the UI, never as `undefined`
 * rendered into a copy button.
 *
 * @param data The callable's `.data`.
 * @return A fully-populated result.
 */
export function businessParkingEntryResult(data: unknown): BusinessParkingEntryResult {
  const row = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const cents = Math.max(0, Math.round(Number(row.amountDueCents ?? 0) || 0));
  return {
    entryId: trimmed(row.entryId ?? row.reservationId, 180),
    trackingCode: trimmed(row.trackingCode, 60),
    paymentMethod: trimmed(row.paymentMethod, 40),
    amountDue: Number.isFinite(Number(row.amountDue)) ? Number(row.amountDue) : cents / 100,
    amountDueCents: cents,
    platformFeeCents: Math.max(0, Math.round(Number(row.platformFeeCents ?? 0) || 0)),
    paymentStatus: trimmed(row.paymentStatus, 40),
    checkoutUrl: trimmed(row.checkoutUrl, 2048),
    checkoutSessionId: trimmed(row.checkoutSessionId, 180),
  };
}

type ParkingRowLike = Record<string, unknown>;

/**
 * Is this a walk-up the lot entered itself, rather than a customer booking?
 *
 * @param row A parkedCars document.
 * @return True when the business created it.
 */
export function isBusinessEnteredParking(row: ParkingRowLike) {
  return trimmed(row?.source, 40) === "business" || row?.enteredByBusiness === true;
}

/**
 * A parked car the lot voided (entered twice, wrong customer, a test). It is
 * never deleted: it stays on the list struck through, keeps any payment it
 * recorded, and counts in no total, no bill and no space. The server refuses
 * every edit, payment and link action on it (`car_voided`).
 *
 * @param row A parkedCars document.
 * @return True once `updateBusinessParkingEntry` action "void" ran.
 */
export function isBusinessParkingVoided(row: ParkingRowLike) {
  return (row as { voided?: unknown } | null | undefined)?.voided === true;
}

/**
 * Whether the Void action is offered: any car not already voided. The
 * server decides permission (`parking`), like every other parking action.
 */
export function canVoidBusinessParking(row: ParkingRowLike) {
  return Boolean(row) && !isBusinessParkingVoided(row);
}

/**
 * Whether "Mark payment received" applies. Mirrors the server's refusals so
 * the button is absent rather than present-and-rejected: a payment_link entry
 * is Stripe's to settle, and a paid entry must not invite a second marking.
 *
 * @param row A parkedCars document.
 * @return True when the action is available.
 */
export function canMarkBusinessParkingPaid(row: ParkingRowLike) {
  if (!isBusinessEnteredParking(row)) return false;
  if (isBusinessParkingVoided(row)) return false;
  if (trimmed(row?.paymentMethod, 40) !== "direct") return false;
  if (trimmed(row?.status, 40) === "cancelled") return false;
  return trimmed(row?.paymentStatus, 40) === "awaiting_direct_payment";
}

/**
 * The amount a business-entered row recorded, in dollars. Direct entries are
 * recorded and never billed, so this is what the lot is owed — not what the
 * platform collected.
 *
 * @param row A parkedCars document.
 * @return Dollars.
 */
export function businessParkingAmountDue(row: ParkingRowLike) {
  const cents = Number(row?.amountDueCents ?? row?.totalCostCents);
  if (Number.isFinite(cents) && cents > 0) return Math.round(cents) / 100;
  const dollars = Number(row?.amountDue ?? row?.totalCost);
  return Number.isFinite(dollars) ? dollars : 0;
}

/**
 * Whether a business-entered row has been paid, is still owed, or has
 * nothing to collect. The long label reads the same weight as every other
 * field on the card, so a lot scanning a wall of parked cars could not tell
 * paid from unpaid at a glance - this drives a coloured badge instead.
 *
 * @param row A parkedCars document.
 * @return "paid", "awaiting", or "none".
 */
/**
 * Has the lot already nullified this payment link?
 *
 * The server stamps `paymentLinkCancelledAt`; the field's presence is the
 * whole signal, so a timestamp, a string or a sentinel written by an
 * optimistic client all read the same. Mirrors the app's
 * `isBusinessParkingPaymentLinkCancelled`.
 */
export function isBusinessParkingPaymentLinkCancelled(
  row: ParkingRowLike,
): boolean {
  return (row as { paymentLinkCancelledAt?: unknown })
    ?.paymentLinkCancelledAt != null;
}

export function businessParkingPaymentTone(
  row: ParkingRowLike,
): "paid" | "awaiting" | "none" {
  if (!isBusinessEnteredParking(row)) return "none";
  // A voided car is collected from by nobody: it is no longer chased.
  if (isBusinessParkingVoided(row)) return "none";
  const paymentStatus = trimmed(row?.paymentStatus, 40);
  if (paymentStatus === "succeeded" || paymentStatus === "paid") return "paid";
  if (paymentStatus === "not_required") return "none";
  if (trimmed(row?.status, 40) === "cancelled") return "none";
  return "awaiting";
}

/**
 * What has actually been handed over so far, in dollars. A stay paid in
 * instalments carries a running amountPaidCents; a stay paid in one go carries
 * the whole amount once it settles.
 *
 * That second sentence was the intent and not the behaviour. Settling by hand
 * - `markBusinessParkingPaid`, `recordParkingPaymentReceived` - moves
 * `paymentStatus` to succeeded and never writes `amountPaidCents`, so a car
 * the lot had been paid for reported nothing collected and its whole amount
 * still owed. KEREN's board read "Collected $528 / Owed $108" with the $108
 * sitting on a row badged PAID.
 *
 * A settled record has been paid for everything it has run up: that is what
 * settled means. Reading it as accrued keeps Collected + Owed = Generated.
 */
export function businessParkingAmountPaid(
  row: ParkingRowLike,
  now: Date = new Date(),
) {
  const cents = Number((row as { amountPaidCents?: unknown })?.amountPaidCents);
  if (Number.isFinite(cents) && cents > 0) return Math.round(cents) / 100;
  const status = trimmed(row?.paymentStatus, 40);
  if (status === "succeeded" || status === "paid") {
    const net = businessParkingAccrued(row, now) - businessParkingDiscount(row);
    return net > 0 ? Math.round(net * 100) / 100 : 0;
  }
  return 0;
}

/**
 * The live agreed discount on a car, in dollars (docs/PARKING_DISCOUNT.md):
 * taken off what is owed, never counted as money in. Mirrors the server's
 * console_summaries.js.
 */
export function businessParkingDiscount(row: ParkingRowLike): number {
  const cents = Number((row as { parkingDiscountCents?: unknown })?.parkingDiscountCents);
  return Number.isFinite(cents) && cents > 0 ? Math.round(cents) / 100 : 0;
}

/**
 * True when money has come in but the record is not settled - a part payment
 * against a balance still owed. Tone stays "awaiting" for this (it is still an
 * invoice, still chaseable), so this is asked separately.
 */
export function businessParkingIsPartlyPaid(row: ParkingRowLike) {
  return businessParkingPaymentTone(row) === "awaiting" &&
    businessParkingAmountPaid(row) > 0;
}

/** Two-word badge text for the payment state: what a lot scans for. */
export function businessParkingPaymentBadge(row: ParkingRowLike) {
  const tone = businessParkingPaymentTone(row);
  if (tone === "paid") return "Paid";
  if (tone === "awaiting") {
    return businessParkingAmountPaid(row) > 0 ? "Part paid" : "Not paid";
  }
  return "";
}

/** English label for a business-entered row's payment state. */
export function businessParkingPaymentLabel(row: ParkingRowLike) {
  if (!isBusinessEnteredParking(row)) return "";
  const method = trimmed(row?.paymentMethod, 40);
  const paymentStatus = trimmed(row?.paymentStatus, 40);
  if (method === "payment_link") {
    if (paymentStatus === "succeeded" || paymentStatus === "paid") return "Payment link paid";
    return "Payment link sent";
  }
  if (paymentStatus === "paid") return "Paid to the business";
  if (paymentStatus === "not_required") return "Nothing to collect";
  return "Awaiting payment to the business";
}

/**
 * Which printable document a record produces. Mirrors the server rule in
 * functions/parking_document.js: the document follows the MONEY, not the
 * badge. The badge tone reports "none" for a cancelled record even when it
 * was paid, so keying the label off the tone would print "Invoice" on a card
 * whose served document is headed "Receipt".
 *
 * @param row A parkedCars document.
 * @return "receipt" when the money arrived, otherwise "invoice".
 */
export function businessParkingDocumentType(row: ParkingRowLike): "receipt" | "invoice" {
  const paymentStatus = trimmed(row?.paymentStatus, 40);
  return paymentStatus === "succeeded" || paymentStatus === "paid" ? "receipt" : "invoice";
}

/**
 * "Ends" while the car is still due to sit there, "Ended" once the date has
 * passed. A future date labelled "Ended" reads as though the parking is over
 * when the car is still in the lot.
 *
 * @param row A parkedCars document.
 * @param now Injected so the boundary is testable.
 * @return The label for the end-date field.
 */
export function businessParkingEndLabel(row: ParkingRowLike, now: Date = new Date()) {
  const raw = (row as { parkingEndDate?: unknown })?.parkingEndDate;
  const end = toDateOrNull(raw);
  // A null end is a deliberate open-ended stay, not a missing field.
  if (!end) return "Open-ended";
  // Compare whole days: a parking that ends today has not ended yet.
  const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return endDay < today ? "Ended" : "Ends";
}

/**
 * Parked-car money by the month it actually arrived, in cents, one figure per
 * month asked for.
 *
 * A stay accrues and is paid across months, so it has no natural month - which
 * is why the reports only ever showed parked-car money as a standing total
 * and left it off the month-by-month chart. What a stay does have is payment
 * dates. Each instalment in `parkingPayments` carries the day it was taken,
 * and a stay settled in one go carries when: `directPaymentReceivedAt` for
 * cash, `paidAt` for a card, and for records written before either was
 * stamped, `updatedAt`. Money counts in the month it came in - the same rule
 * the activity scoreboard follows - so the chart shows what the lot actually
 * had that month rather than a running balance smeared across the year.
 *
 * Money the record says arrived that no instalment explains (a one-shot
 * settlement, or a running total written before the per-payment array
 * existed) is added once, to the settlement month; a stay with both is never
 * counted twice.
 */
export function businessParkingCollectedByMonth(
  rows: ParkingRowLike[],
  months: readonly string[],
  now: Date = new Date(),
): number[] {
  const index = new Map(months.map((m, i) => [m, i] as const));
  const out = months.map(() => 0);
  for (const row of rows) {
    // A voided car's money stays on its record but out of the chart.
    if (isBusinessParkingVoided(row)) continue;
    // What the record says was collected is the ceiling. Reverting a payment
    // zeroes the running total but leaves the instalment list in place, so
    // counting every listed instalment would put money on the chart that the
    // standing total - correctly - no longer shows. Instalments are counted
    // oldest first up to that ceiling; anything beyond it is history, not
    // income.
    const collected = Math.round(businessParkingAmountPaid(row, now) * 100);
    if (collected <= 0) continue;
    const payments = (Array.isArray(row?.parkingPayments) ?
      (row.parkingPayments as unknown[]) : [])
        .map((item) => (item ?? {}) as Record<string, unknown>)
        .map((entry) => ({ cents: parkingPaymentCents(entry), at: toDateOrNull(entry.at) }))
        .filter((entry) => entry.cents > 0)
        .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
    let documented = 0;
    for (const entry of payments) {
      const cents = Math.min(entry.cents, collected - documented);
      if (cents <= 0) break;
      documented += cents;
      const slot = index.get(businessParkingMonthKey(entry.at));
      if (slot !== undefined) out[slot] += cents;
    }
    const remainder = collected - documented;
    if (remainder <= 0) continue;
    const settledOn =
      toDateOrNull(row?.directPaymentReceivedAt) ??
      toDateOrNull(row?.paidAt) ??
      toDateOrNull(row?.updatedAt) ??
      toDateOrNull(row?.createdAt);
    const slot = index.get(businessParkingMonthKey(settledOn));
    if (slot !== undefined) out[slot] += remainder;
  }
  return out;
}

function parkingPaymentCents(entry: Record<string, unknown>): number {
  const cents = Number(entry.amountCents);
  if (Number.isFinite(cents) && cents > 0) return Math.round(cents);
  const dollars = Number(entry.amount);
  return Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : 0;
}

/** Local "yyyy-mm", the same key the ledger's month filter uses. */
function businessParkingMonthKey(date: Date | null): string {
  if (!date) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  const candidate = value as { toDate?: () => Date; seconds?: number };
  if (typeof candidate.toDate === "function") {
    try {
      return candidate.toDate();
    } catch {
      return null;
    }
  }
  if (value instanceof Date) return value;
  if (typeof candidate.seconds === "number") return new Date(candidate.seconds * 1000);
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/**
 * Whether a parking OVERLAPS a date window.
 *
 * "Cars parked between the 10th and the 15th" means every car sitting in the
 * lot during that window - including one that arrived on the 5th and leaves
 * on the 20th. Matching only parkings fully contained in the range would hide
 * exactly the long stays a lot most needs to see.
 *
 * An open-ended bound is treated as "no bound on that side", so a business can
 * ask "everything from the 10th onwards" by filling one field.
 *
 * @param row A parkedCars document.
 * @param from Inclusive start, "yyyy-mm-dd" or "" for none.
 * @param to Inclusive end, "yyyy-mm-dd" or "" for none.
 * @return True when the parking is present at any point in the window.
 */
export function businessParkingWithinRange(
  row: ParkingRowLike,
  from: string,
  to: string,
): boolean {
  const fromDay = trimmed(from, 10);
  const toDay = trimmed(to, 10);
  if (!fromDay && !toDay) return true;

  const start = toDayString(toDateOrNull((row as { parkingDate?: unknown })?.parkingDate));
  const end = toDayString(toDateOrNull((row as { parkingEndDate?: unknown })?.parkingEndDate));
  // A record with no dates at all cannot be placed in time; excluding it is
  // the honest answer to "what was parked that week".
  if (!start && !end) return false;

  // A missing bound is genuinely unbounded on that side. No end recorded
  // means the car has not left, so it is still in the lot today and must
  // show up in a window after its arrival - collapsing it onto its start day
  // would hide exactly the car a lot is most likely to be looking for.
  if (toDay && start && start > toDay) return false;
  if (fromDay && end && end < fromDay) return false;
  return true;
}

function toDayString(date: Date | null): string {
  if (!date) return "";
  return date.toISOString().slice(0, 10);
}

/**
 * How many days a stay covers, the way the lot counts them.
 *
 * A fixed stay is billed for its whole window, so it counts start to end. An
 * open-ended stay has not finished, so it counts start to today - the same
 * figure the card accrues against. Never negative, and a stay recorded today
 * counts as its minimum of one day rather than zero.
 */
export function businessParkingStayDays(
  row: ParkingRowLike,
  now: Date = new Date(),
): number {
  const record = row as { parkingDate?: unknown; parkingEndDate?: unknown; minimumDays?: unknown };
  const start = toDateOrNull(record.parkingDate);
  if (!start) return 0;
  const end = toDateOrNull(record.parkingEndDate) ?? now;
  const dayMs = 24 * 60 * 60 * 1000;
  const startDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  // Inclusive: the arrival day and the leave day both count, the way the
  // lot's own sheet bills. A car in and out the same day is one day; in on
  // the 1st and out on the 5th is five.
  const days = Math.round((endDay - startDay) / dayMs) + 1;
  const minimum = Number(record.minimumDays) > 0 ? Number(record.minimumDays) : 1;
  return Math.max(minimum, days);
}

/**
 * What a car has run up so far, in dollars - what the lot is owed before any
 * payment. A fixed stay is its recorded total; an open-ended stay is the days
 * it has sat times the daily rate (never below the minimum), which is the same
 * figure the card accrues against.
 */
export function businessParkingAccrued(
  row: ParkingRowLike,
  now: Date = new Date(),
): number {
  const openEnded = !(row as { parkingEndDate?: unknown })?.parkingEndDate;
  if (!openEnded) return businessParkingAmountDue(row);
  const changed = openStayCentsWithRateChanges(row, now);
  if (changed !== null) return changed / 100;
  const daily = Number((row as { dailyRate?: unknown })?.dailyRate) || 0;
  return daily > 0 ? businessParkingStayDays(row, now) * daily : 0;
}

type RateChangeLike = { fromDayKey?: unknown; dailyRateCents?: unknown };
const utcDay = (d: Date) => Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000);
const keyDay = (key: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key ?? ""));
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86_400_000) : null;
};

/**
 * The daily rate on a given moment, in cents, for a car whose rate changed
 * from a date (docs/PARKING_RATE_CHANGE.md): the last change on or before that
 * day, else the car's base rate. Same rule as parking-month-statement.ts
 * (kept here to avoid an import cycle).
 */
export function businessParkingRateOnCents(row: ParkingRowLike, at: Date = new Date()): number {
  const r = row as { dailyRate?: unknown; rateChanges?: unknown };
  const base = Math.round((Number(r.dailyRate) || 0) * 100);
  const day = utcDay(at);
  let cents = base;
  let best = -Infinity;
  for (const c of Array.isArray(r.rateChanges) ? (r.rateChanges as RateChangeLike[]) : []) {
    const from = keyDay(c?.fromDayKey);
    const rate = Math.round(Number(c?.dailyRateCents) || 0);
    if (from === null || rate <= 0 || from > day || from < best) continue;
    best = from; cents = rate;
  }
  return cents;
}

/** An open stay with rate changes, priced day by day through `now`; null otherwise. */
function openStayCentsWithRateChanges(row: ParkingRowLike, now: Date): number | null {
  const r = row as { parkingDate?: unknown; rateChanges?: unknown; minimumDays?: unknown };
  if (!Array.isArray(r.rateChanges) || r.rateChanges.length === 0) return null;
  const start = toDateOrNull(r.parkingDate);
  if (!start) return 0;
  const first = utcDay(start);
  const last = utcDay(now);
  if (last < first) return 0;
  let total = 0;
  for (let d = first; d <= last; d += 1) total += businessParkingRateOnCents(row, new Date(d * 86_400_000));
  const minimum = Number(r.minimumDays) > 0 ? Math.floor(Number(r.minimumDays)) : 1;
  const missing = minimum - (last - first + 1);
  if (missing > 0) total += missing * businessParkingRateOnCents(row, new Date(last * 86_400_000));
  return total;
}

/**
 * Still owed on a car, in dollars: what it has run up, minus what has been
 * paid, never negative. A cancelled car owes nothing.
 */
export function businessParkingBalance(
  row: ParkingRowLike,
  now: Date = new Date(),
): number {
  if (trimmed((row as { status?: unknown })?.status, 40) === "cancelled") return 0;
  if (isBusinessParkingVoided(row)) return 0;
  const owed = businessParkingAccrued(row, now) -
    businessParkingAmountPaid(row, now) - businessParkingDiscount(row);
  return owed > 0 ? Math.round(owed * 100) / 100 : 0;
}

export type ParkingTotals = {
  inLot: number;
  reserved: number;
  left: number;
  collected: number;
  owed: number;
  spacesTotal: number;
  spacesUsed: number;
};

/**
 * The scoreboard over a set of parking rows - the live version of the totals
 * the lot's own spreadsheet kept in the margin, computed from the records
 * rather than from a formula that can rot. `spacesTotal` comes from the
 * business, so it is passed in.
 */
export function businessParkingTotals(
  rows: ParkingRowLike[],
  spacesTotal = 0,
  now: Date = new Date(),
): ParkingTotals {
  let inLot = 0;
  let reserved = 0;
  let left = 0;
  let collected = 0;
  let owed = 0;
  for (const row of rows) {
    // Voided: on the record, in no figure (not in the lot, not collected).
    if (isBusinessParkingVoided(row)) continue;
    const cancelled = trimmed((row as { status?: unknown })?.status, 40) === "cancelled";
    const ended = businessParkingEndLabel(row, now) === "Ended";
    // A staff walk-up stands in the yard the moment it is recorded; a customer
    // booking holds a space but the car has not arrived. Both are active, so
    // both use up a space - but only one is actually "in the lot".
    if (!cancelled && !ended) {
      if (isBusinessEnteredParking(row)) {
        inLot += 1;
      } else {
        reserved += 1;
      }
    }
    if (ended) left += 1;
    collected += businessParkingAmountPaid(row, now);
    owed += businessParkingBalance(row, now);
  }
  return {
    inLot,
    reserved,
    left,
    collected: Math.round(collected * 100) / 100,
    owed: Math.round(owed * 100) / 100,
    spacesTotal: Math.max(0, Math.trunc(spacesTotal)),
    spacesUsed: inLot + reserved,
  };
}

export type ParkingOverdue = {
  /** How many cars are past their end date and still owe money. */
  count: number;
  /** The balance still owed across those cars, in dollars. */
  amount: number;
};

/**
 * The cars whose deadline has passed but that have not settled — end date in
 * the past, still owing money, not cancelled. This is the lot's collection
 * risk: a car that was due to leave and has not paid what it ran up. An
 * open-ended stay has no deadline to pass, so it is "still owed", not overdue.
 *
 * @param rows parkedCars documents.
 * @param now Injected so the boundary is testable.
 * @return The count and the dollars still owed on overdue cars.
 */
export function businessParkingOverdue(
  rows: ParkingRowLike[],
  now: Date = new Date(),
): ParkingOverdue {
  let count = 0;
  let amount = 0;
  for (const row of rows) {
    if (trimmed((row as { status?: unknown })?.status, 40) === "cancelled") continue;
    if (isBusinessParkingVoided(row)) continue;
    if (businessParkingEndLabel(row, now) !== "Ended") continue;
    const balance = businessParkingBalance(row, now);
    if (balance > 0) {
      count += 1;
      amount += balance;
    }
  }
  return { count, amount: Math.round(amount * 100) / 100 };
}

// The facets a parking row can be filtered on. Each row has exactly one status
// kind and one payment class, so a filter is "which kinds AND which payment
// classes to keep" - that is what lets a lot ask a compound question like
// "cars in the lot that have not paid yet".
export type ParkingKind =
  | "in_lot"
  | "reserved"
  | "pending"
  | "left"
  | "cancelled"
  | "voided";
export type ParkingPaymentClass = "paid" | "part" | "unpaid" | "none";
export type ParkingFacets = {
  kinds: ParkingKind[];
  payments: ParkingPaymentClass[];
};

/**
 * The one status kind a row belongs to, in precedence order: a cancelled or
 * departed record is that first (whatever it once was), then a booking still
 * in checkout, then the live split - a staff walk-up stands in the lot, a
 * customer booking is reserved.
 */
export function parkingRowKind(
  row: ParkingRowLike,
  now: Date = new Date(),
): ParkingKind {
  if (isBusinessParkingVoided(row)) return "voided";
  if (trimmed((row as { status?: unknown })?.status, 40) === "cancelled") return "cancelled";
  if (businessParkingEndLabel(row, now) === "Ended") return "left";
  if (trimmed((row as { status?: unknown })?.status, 40) === "pending_payment") return "pending";
  return isBusinessEnteredParking(row) ? "in_lot" : "reserved";
}

/**
 * How a row sits on money: paid in full, part paid, still owed, or nothing to
 * collect (a customer's prepaid booking, a cancelled record, a record with no
 * charge). Keyed off the same tone the badge uses so the filter and the badge
 * never disagree.
 */
export function parkingRowPayment(row: ParkingRowLike): ParkingPaymentClass {
  const tone = businessParkingPaymentTone(row);
  if (tone === "paid") return "paid";
  if (tone === "awaiting") return businessParkingAmountPaid(row) > 0 ? "part" : "unpaid";
  return "none";
}

/**
 * Whether a row survives a set of facets. Within a facet the choices are OR
 * (any listed kind), across facets they are AND (a listed kind AND a listed
 * payment class). An empty facet does not narrow, so no selection shows
 * everything and the two facets compose - "in the lot" plus "not paid" keeps
 * only unpaid walk-ups.
 */
export function businessParkingMatchesFacets(
  row: ParkingRowLike,
  facets: ParkingFacets,
  now: Date = new Date(),
): boolean {
  const kindOk =
    facets.kinds.length === 0 || facets.kinds.includes(parkingRowKind(row, now));
  const payOk =
    facets.payments.length === 0 ||
    facets.payments.includes(parkingRowPayment(row));
  return kindOk && payOk;
}
