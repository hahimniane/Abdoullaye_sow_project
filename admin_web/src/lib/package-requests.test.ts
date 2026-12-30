import { PAY_NOW_MESSAGES, PAYOUT_MESSAGES } from "./pay-now.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { customerServiceFromLocation } from "./customer-service-intent.ts";
import { serviceEntryApplies } from "./console-routing.ts";
import { translateValue } from "./french-dom.ts";
import { areaText } from "./package-requests.ts";
import { businessTargetForNotification } from "./notification-routing.ts";
import { containerLineTitle } from "./container-manifest.ts";
import { newPieceDraft as newLinePieceDraft } from "./piece-drafts.ts";
import { labelsPieceCount } from "./waiting-packages.ts";
import {
  REQUEST_ERROR_MESSAGES,
  REQUEST_STATUS_LABELS,
  HISTORY_ACTION_LABELS,
  dayIsOpen,
  draftTotalCents,
  estimateDraftExtras,
  isPriceRaise,
  raiseProblem,
  RAISE_REASONS,
  RAISE_REASON_LABELS,
  RAISE_TEXT_MAX,
  e164,
  emptyWeek,
  estimateDraftPrices,
  estimatePageState,
  estimateRows,
  estimateTokenFromLocation,
  expectedRequests,
  filterRequests,
  hoursLines,
  lockView,
  moneyText,
  pieceSummaryText,
  pieceKindLabel,
  plannedDayText,
  readDollars,
  receiveDraftsFrom,
  receivedLineStub,
  receivedLineStubs,
  receiveCarDraftsFrom,
  receiveCarProblems,
  receivePrefillOnePrice,
  receivePayload,
  receivePrefillCents,
  receivePrefillPickupFeeCents,
  receiveTakesPickupFee,
  receiveTotalCents,
  receivedFlash,
  requestCountries,
  requestFailure,
  requestFilterCounts,
  requestHistory,
  requestLocationsFor,
  requestPathRedirect,
  requestSettingsDraft,
  normalizeRequestCode,
  lookupRequestCodePayload,
  proofSettingsOf,
  PROOF_SETTING_COPY,
  PROOF_SETTING_KEYS,
  requestSettingsPayload,
  requestSettingsProblems,
  requestSlugFromLocation,
  sendEstimatePayload,
  confirmedBannerText,
  estimateScheduleDraft,
  estimateScheduleProblem,
  pickupWhen,
  requestEstimate,
  slugEditable,
  todayKeyIn,
  compressedSize,
  linkedCountryId,
  type RequestOption,
  type WeekHours,
} from "./package-requests.ts";

const WEEK: WeekHours = {
  mon: { open: true, from: "09:00", to: "18:00" },
  tue: { open: true, from: "09:00", to: "18:00" },
  wed: { open: true, from: "09:00", to: "18:00" },
  thu: { open: true, from: "09:00", to: "18:00" },
  fri: { open: true, from: "09:00", to: "18:00" },
  sat: { open: true, from: "10:00", to: "14:00" },
  sun: { open: false, from: "09:00", to: "18:00" },
};

const OPTION: RequestOption = {
  businessId: "dala",
  businessName: "Dala Shipping",
  businessPhone: "+16465550199",
  profileImageUrl: "",
  slug: "dala-shipping",
  country: { id: "guinea", name: "Guinea" },
  barrelPriceCents: 15000,
  cardBarrelBooking: false,
  bringIn: { available: true, locations: [{ id: "bronx", label: "Bronx", address: "410 E 138th St", hours: WEEK }] },
  collect: { available: true, areas: "Bronx" },
  timeZone: "America/New_York",
};

// Tuesday, Oct 20 2026, 3 PM in New York.
const NOW = Date.UTC(2026, 9, 20, 19, 0, 0);

test("request and estimate links open the right page", () => {
  assert.equal(customerServiceFromLocation("/r/dala-shipping", ""), "package-request");
  assert.equal(customerServiceFromLocation("/r/dala-shipping/", ""), "package-request");
  assert.equal(customerServiceFromLocation(`/e/${"a".repeat(43)}`, ""), "package-estimate");
  assert.equal(customerServiceFromLocation("/e/short", ""), null);
  assert.equal(customerServiceFromLocation("/", "?service=package-request&r=dala"), "package-request");
  assert.equal(requestSlugFromLocation("/r/Dala-Shipping", ""), "dala-shipping");
  assert.equal(requestSlugFromLocation("/", "?service=package-request&r=dala-ny"), "dala-ny");
  assert.equal(requestSlugFromLocation("/", ""), "");
  assert.equal(estimateTokenFromLocation(`/e/${"b".repeat(43)}`, ""), "b".repeat(43));
  assert.equal(estimateTokenFromLocation("/", `?t=${"c".repeat(43)}`), "c".repeat(43));
  assert.equal(requestPathRedirect("/r/Dala-Shipping/"), "/?service=package-request&r=dala-shipping");
  assert.equal(requestPathRedirect(`/e/${"d".repeat(43)}`), `/?service=package-estimate&t=${"d".repeat(43)}`);
  assert.equal(requestPathRedirect("/nothing"), "");
  // The estimate page is the customer's link: everyone with a console gets it too.
  for (const kind of [null, "customer", "business", "admin"] as const) {
    assert.equal(serviceEntryApplies("package-estimate", kind), true);
  }
  assert.equal(serviceEntryApplies("package-request", "business"), false);
  assert.equal(serviceEntryApplies("package-request", null), true);
});

test("a request notification opens Containers on the Requests list", () => {
  assert.deepEqual(
    businessTargetForNotification({ type: "package_request", requestId: "r1", relatedId: "r1" }),
    { tab: "containers", focusId: "r1", panelView: "requests" },
  );
});

test("dates are the business's and read month first in English", () => {
  assert.equal(todayKeyIn("America/New_York", Date.UTC(2026, 9, 21, 3, 30)), "2026-10-20");
  assert.equal(plannedDayText("2026-10-24", "en"), "Sat, Oct 24");
  assert.equal(plannedDayText("2026-10-24", "fr"), "sam. 24 oct.");
  assert.equal(dayIsOpen(WEEK, "2026-10-25"), false);
  assert.equal(dayIsOpen(WEEK, "2026-10-24"), true);
  assert.deepEqual(hoursLines(WEEK, "en"), ["Mon–Fri 9:00 AM–6:00 PM", "Sat 10:00 AM–2:00 PM"]);
  assert.deepEqual(hoursLines(WEEK, "fr"), ["lun.–ven. 9 h 00–18 h 00", "sam. 10 h 00–14 h 00"]);
  assert.deepEqual(hoursLines(emptyWeek(), "en"), []);
});

test("money and pieces are worded in the page's language", () => {
  assert.equal(moneyText(125000, "en"), "$1,250.00");
  assert.equal(moneyText(125000, "fr"), "1 250,00 $");
  // A request's pieces read as phase 1 reads a line's (pieceSummaryText).
  assert.equal(pieceSummaryText([{ kind: "barrel" }, { kind: "barrel" }, { kind: "box" }], "en"), "2 barrels, 1 box");
  assert.equal(pieceSummaryText([{ kind: "barrel" }, { kind: "box", description: "Clothes and shoes" }, { kind: "other", description: "Shoes" }], "en"), "1 barrel, 1 box, Shoes");
  assert.equal(pieceSummaryText([{ kind: "other", description: "TV" }, { kind: "other", description: "Fan" }], "fr"), "TV, Fan");
  assert.equal(pieceKindLabel("barrel", "fr"), "Baril");
  assert.equal(readDollars("45"), 4500);
  assert.equal(readDollars("45,50"), 4550);
  assert.equal(readDollars("1,250.00"), 125000);
  assert.equal(readDollars("12,5,0"), null);
  assert.equal(readDollars("abc"), null);
  assert.equal(readDollars(""), null);
  assert.equal(receivedFlash("CL-K7M4P2", false, "fr"), "Reçu : CL-K7M4P2. Le colis est dans la liste d’attente.");
});

test("phones must be E.164", () => {
  assert.equal(e164("+1 (646) 555-0100"), "+16465550100");
  assert.equal(e164("6465550100"), "");
  assert.equal(e164("+224"), "");
});

test("countries list once each, in the page's language", () => {
  const options = [OPTION, { ...OPTION, businessId: "b2", businessName: "B2" }, { ...OPTION, country: { id: "senegal", name: "Senegal" } }];
  assert.deepEqual(requestCountries(options, "en").map((c) => c.id), ["guinea", "senegal"]);
  assert.deepEqual(requestCountries(options, "fr").map((c) => c.name), ["Guinée", "Sénégal"]);
});

test("photos are drawn at most 1600 px on the long side, never enlarged", () => {
  assert.deepEqual(compressedSize(4032, 3024), { width: 1600, height: 1200 });
  assert.deepEqual(compressedSize(800, 600), { width: 800, height: 600 });
});

test("a refusal reads its reason and every reason", () => {
  const failure = requestFailure({ code: "functions/invalid-argument", details: { reason: "sender_phone_invalid", reasons: ["sender_phone_invalid", "receiver_phone_invalid"] } });
  assert.deepEqual(failure.reasons, ["sender_phone_invalid", "receiver_phone_invalid"]);
  assert.equal(failure.message, REQUEST_ERROR_MESSAGES.sender_phone_invalid);
  assert.equal(requestFailure({ code: "functions/resource-exhausted" }).message, REQUEST_ERROR_MESSAGES.rate_limited);
});

const row = (extra: Record<string, unknown> = {}) => ({
  id: "req1",
  status: "new",
  handoff: "bring_in",
  pieces: [
    { id: "p1", kind: "barrel", description: "", estimateCents: 15000, photoPaths: [] },
    { id: "p2", kind: "box", description: "TV", estimateCents: null, photoPaths: ["x"] },
  ],
  ...extra,
});

test("the console's lists: chips, Expected, and the lock", () => {
  const rows = [row(), row({ id: "r2", status: "estimate_sent" }), row({ id: "r3", status: "confirmed", plannedDate: "2026-10-30" }),
    row({ id: "r4", status: "confirmed", plannedDate: "2026-10-22" })];
  assert.deepEqual(requestFilterCounts(rows), { needs_estimate: 1, waiting_customer: 1 });
  assert.deepEqual(filterRequests(rows, "waiting_customer").map((r) => r.id), ["r2"]);
  assert.deepEqual(expectedRequests(rows).map((r) => r.id), ["r4", "r3"]);
  const locked = row({ lock: { uid: "mariama", name: "Mariama", untilMs: NOW + 60_000 } });
  assert.deepEqual(lockView(locked, "awa", NOW), { lockedByOther: true, mine: false, name: "Mariama" });
  assert.equal(lockView(locked, "mariama", NOW).mine, true);
  assert.equal(lockView(locked, "awa", NOW + 120_000).lockedByOther, false);
  assert.equal(REQUEST_STATUS_LABELS.new, "Needs estimate");
});

test("the estimate editor prefills the barrel price and checks every price", () => {
  const r = row();
  assert.deepEqual(estimateDraftPrices(r, "en"), { p1: "150.00", p2: "" });
  assert.deepEqual(estimateDraftPrices(r, "fr"), { p1: "150,00", p2: "" });
  assert.equal(sendEstimatePayload("dala", r, { p1: "150", p2: "" }, { pickupFee: "", note: "" }).error, "estimate_piece_missing");
  assert.equal(sendEstimatePayload("dala", r, { p1: "150", p2: "x" }, { pickupFee: "", note: "" }).error, "amount_invalid");
  assert.deepEqual(sendEstimatePayload("dala", r, { p1: "150", p2: "45,50" }, { pickupFee: "", note: "Heavy" }).payload, {
    businessId: "dala", requestId: "req1", baseVersion: 0,
    pieces: [{ id: "p1", cents: 15000 }, { id: "p2", cents: 4550 }], note: "Heavy",
  });
  const sent = row({ estimate: { version: 2, totalCents: 20000, pieces: [{ id: "p1", cents: 15000 }, { id: "p2", cents: 5000 }] } });
  assert.equal(sendEstimatePayload("dala", sent, { p1: "150", p2: "50" }, { pickupFee: "", note: "" }).payload?.baseVersion, 2);
  assert.deepEqual(estimateDraftPrices(sent, "en"), { p1: "150.00", p2: "50.00" });
  const collect = row({ handoff: "collect" });
  assert.equal(draftTotalCents(collect, { p1: "150", p2: "50" }, "25"), 22500);
  assert.equal(draftTotalCents(collect, { p1: "150", p2: "" }, "25"), null);
});

test("a collect request's note and pickup time reach staff (1.0.17 click-through)", () => {
  // The customer's pickup.note was never shown; the estimate's real day and
  // window (pickupSchedule) win over what the customer asked for.
  const asked = row({ handoff: "collect", timeZone: "America/New_York",
    pickup: { address: "12 Grand Concourse", date: "2026-10-22", window: "morning", note: "Ring twice, 3rd floor" } });
  assert.deepEqual(pickupWhen(asked), { date: "2026-10-22", window: "morning", scheduled: false, address: "12 Grand Concourse", note: "Ring twice, 3rd floor" });
  assert.equal(pickupWhen(row()), null);
  const set = { ...asked, estimate: { version: 1, totalCents: 15000, pieces: [], pickupSchedule: { date: "2026-10-24", window: "evening" } } };
  assert.deepEqual(pickupWhen(set), { date: "2026-10-24", window: "evening", scheduled: true, address: "12 Grand Concourse", note: "Ring twice, 3rd floor" });
  assert.deepEqual(requestEstimate(set)?.pickupSchedule, { date: "2026-10-24", window: "evening" });
  assert.equal(requestEstimate({ estimate: { version: 1, pickupSchedule: { date: "nope", window: "noon" } } })?.pickupSchedule, null);
  // The console's editor opens on the last estimate's schedule, else the ask.
  assert.deepEqual(estimateScheduleDraft(asked), { date: "2026-10-22", window: "morning" });
  assert.deepEqual(estimateScheduleDraft(set), { date: "2026-10-24", window: "evening" });
  assert.deepEqual(estimateScheduleDraft(row()), { date: "", window: "" });
  // Every card that shows a pickup shows the note, labelled, as user text.
  const panel = readFileSync("src/components/business/package-requests-panel.tsx", "utf8");
  assert.match(panel, /<span>Note:<\/span> <span data-no-translate>\{when\.note\}<\/span>/);
  assert.match(panel, /<div className="pkq-detail"><PersonLines row=\{row\} \/><WhenLine row=\{row\} \/><\/div>/);
  assert.equal(translateValue("Note:", "fr"), "Note :");
});

// docs/REQUEST_FIXES.md (owner, 2026-12-18): "the business should be able to
// say they can deliver the first item and not the second", and "when a
// business raises the price they should tell a reason".
test("a line the business cannot take is sent as refused and left out of the total", () => {
  const draft = { oneTotal: false, totalText: "", free: {}, normals: {}, declined: { p2: true } };
  const sent = sendEstimatePayload("dala", row(), { p1: "150", p2: "" }, { pickupFee: "", note: "", draft });
  assert.equal(sent.error, "");
  assert.deepEqual(sent.payload?.pieces, [{ id: "p1", cents: 15000 }, { id: "p2", declined: true }]);
  assert.equal(draftTotalCents(row(), { p1: "150", p2: "" }, "", draft), 15000);
  // One price for the items taken.
  const one = sendEstimatePayload("dala", row(), {}, { pickupFee: "", note: "", draft: { ...draft, oneTotal: true, totalText: "90" } });
  assert.deepEqual([one.payload?.pieces, one.payload?.itemsCents], [[{ id: "p1" }, { id: "p2", declined: true }], 9000]);
  // Every line refused is "Not for us".
  assert.equal(sendEstimatePayload("dala", row(), {}, { pickupFee: "", note: "", draft: { ...draft, declined: { p1: true, p2: true } } }).error, "estimate_all_declined");
  // The editor opens with what was refused last time.
  const before = row({ status: "estimate_sent", estimate: { version: 2, totalCents: 15000, pieces: [{ id: "p1", cents: 15000 }, { id: "p2", cents: 0, declined: true }] } });
  assert.deepEqual(estimateDraftExtras(before, false, "en").declined, { p2: true });
  assert.deepEqual([...(requestEstimate(before)?.declined ?? [])], ["p2"]);
  const editor = readFileSync("src/components/business/package-requests-panel.tsx", "utf8");
  assert.match(editor, /mayDecline = pieces\.length > 1 && status !== "confirmed"/, "never the only line, never after the customer agreed");
});

test("a higher price needs a reason; a lower one and a first one do not", () => {
  const sentAt = (totalCents: number, pieces: unknown[] = [{ id: "p1", cents: totalCents - 4000 }, { id: "p2", cents: 4000 }]) =>
    row({ status: "estimate_sent", estimate: { version: 1, totalCents, pieces } });
  assert.equal(isPriceRaise(row(), 99900), false, "a first price is no raise");
  assert.equal(isPriceRaise(sentAt(19000), 19000), false);
  assert.equal(isPriceRaise(sentAt(19000), 18000), false);
  assert.equal(isPriceRaise(sentAt(19000), null), false);
  assert.equal(isPriceRaise(sentAt(19000), 101500), true);
  // Taking a line that was refused before makes the total higher: no reason asked.
  const refused = sentAt(15000, [{ id: "p1", cents: 15000 }, { id: "p2", cents: 0, declined: true }]);
  assert.equal(isPriceRaise(refused, 19000, {}), false);
  assert.equal(isPriceRaise(refused, 19000, { p2: true }), true);
  assert.equal(raiseProblem({ reason: "", text: "" }), "raise_reason_required");
  assert.equal(raiseProblem({ reason: "other", text: "  " }), "raise_reason_invalid");
  assert.equal(raiseProblem({ reason: "typo", text: "x".repeat(RAISE_TEXT_MAX + 1) }), "raise_reason_invalid");
  assert.equal(raiseProblem({ reason: "more_items", text: "" }), "");
  const prices = { p1: "975", p2: "40" };
  assert.equal(sendEstimatePayload("dala", sentAt(19000), prices, { pickupFee: "", note: "", raise: { reason: "", text: "" } }).error, "raise_reason_required");
  assert.deepEqual(sendEstimatePayload("dala", sentAt(19000), prices, { pickupFee: "", note: "", raise: { reason: "more_items", text: " 50 boxes, not 1 " } }).payload?.raise, { reason: "more_items", text: "50 boxes, not 1" });
  assert.equal("raise" in (sendEstimatePayload("dala", sentAt(19000), prices, { pickupFee: "", note: "" }).payload ?? {}), false);
  for (const reason of RAISE_REASONS) assert.notEqual(translateValue(RAISE_REASON_LABELS[reason], "fr"), RAISE_REASON_LABELS[reason], reason);
});

test("the console's estimate sends the real pickup day and window, as the app does", () => {
  const collect = row({ handoff: "collect", timeZone: "America/New_York",
    pickup: { address: "12 Grand Concourse", date: "2026-10-22", window: "morning", note: "" } });
  const prices = { p1: "150", p2: "40" };
  const sent = sendEstimatePayload("dala", collect, prices, { pickupFee: "20", note: "", schedule: { date: "2026-10-23", window: "afternoon" }, nowMs: NOW });
  assert.deepEqual(sent.payload?.pickupSchedule, { date: "2026-10-23", window: "afternoon" });
  assert.equal(sent.payload?.pickupFeeCents, 2000);
  // An empty day sends no schedule (the server keeps null).
  assert.equal("pickupSchedule" in (sendEstimatePayload("dala", collect, prices, { pickupFee: "", note: "", schedule: { date: "", window: "" }, nowMs: NOW }).payload ?? {}), false);
  // The server's pickup_schedule_invalid: today .. +60 in the business's zone, with a window.
  assert.equal(estimateScheduleProblem({ date: "2026-10-20", window: "evening" }, "America/New_York", NOW), "");
  assert.equal(estimateScheduleProblem({ date: "2026-10-19", window: "evening" }, "America/New_York", NOW), "pickup_schedule_invalid");
  assert.equal(estimateScheduleProblem({ date: "2026-12-19", window: "morning" }, "America/New_York", NOW), "");
  assert.equal(estimateScheduleProblem({ date: "2026-12-20", window: "morning" }, "America/New_York", NOW), "pickup_schedule_invalid");
  assert.equal(estimateScheduleProblem({ date: "2026-10-23", window: "" }, "America/New_York", NOW), "pickup_schedule_invalid");
  assert.equal(sendEstimatePayload("dala", collect, prices, { pickupFee: "", note: "", schedule: { date: "2026-10-01", window: "morning" }, nowMs: NOW }).error, "pickup_schedule_invalid");
  // A bring-in request never carries one.
  assert.equal("pickupSchedule" in (sendEstimatePayload("dala", row(), prices, { pickupFee: "", note: "", schedule: { date: "2026-10-23", window: "morning" }, nowMs: NOW }).payload ?? {}), false);
  assert.equal(REQUEST_ERROR_MESSAGES.pickup_schedule_invalid, "Choose a valid pickup day and time.");
  const panel = readFileSync("src/components/business/package-requests-panel.tsx", "utf8");
  assert.match(panel, /sendEstimatePayload\(businessId, restRow, linePrices, \{ pickupFee, note, schedule, draft: restDraft, \.\.\.\(raising \? \{ raise \} : \{\}\), /);
  assert.match(panel, /type="date"/);
});

test("collect wording: the /e/ page and WhatsApp-not-connected (1.0.17 click-through)", () => {
  assert.equal(confirmedBannerText({ handoff: "bring_in", payment: { timing: "" } }), "You confirmed this estimate. The business is expecting you.");
  assert.equal(confirmedBannerText({ handoff: "collect", payment: { timing: "" } }), "You confirmed this estimate. The business will come to collect it.");
  assert.equal(confirmedBannerText({ handoff: "collect", payment: { timing: "card" } }), "Paid online. The business will come to collect it.");
  // Priced in full in the form: the customer agreed there, nothing was confirmed on a link.
  assert.equal(confirmedBannerText({ handoff: "bring_in", confirmedVia: "form", payment: { timing: "at_handoff" } }), "You are all set. The business is expecting you.");
  assert.equal(confirmedBannerText({ handoff: "collect", confirmedVia: "form", payment: { timing: "at_handoff" } }), "You are all set. The business will come to collect it.");
  for (const value of ["You confirmed this estimate. The business will come to collect it.", "Paid online. The business will come to collect it."]) {
    assert.notEqual(translateValue(value, "fr"), value);
  }
  const panel = readFileSync("src/components/business/package-requests-panel.tsx", "utf8");
  const line = panel.slice(panel.indexOf("function WhatsAppLine"), panel.indexOf("function PersonLines"));
  // waiting_for_whatsapp = no WhatsApp connected, not "waiting for approval".
  assert.match(line, /status === "waiting_for_whatsapp"\) \{\s*return <small className="pkq-muted">WhatsApp is not connected yet\./);
});

test("Received sends final prices: every piece priced, the package over $0", () => {
  const priced = receiveDraftsFrom(row()).map((d, i) => ({ ...d, price: ["150", "40"][i] }));
  assert.deepEqual(receivePayload(priced), { error: "", pieces: [
    { id: "p1", kind: "barrel", description: "", sizeIn: null, priceCents: 15000 },
    { id: "p2", kind: "box", description: "TV", sizeIn: null, priceCents: 4000 }] });
  assert.equal(receiveTotalCents(priced), 19000);
  assert.equal(receivePayload(priced.map((d, i) => (i === 1 ? { ...d, price: "" } : d))).error, "price_required");
  // No price at all is no longer fine (docs/PACKAGE_PRICE_REQUIRED.md).
  const none = receivePayload(priced.map((d) => ({ ...d, price: "" })));
  assert.equal(none.error, "price_required");
  assert.deepEqual(none.pieces, []);
  // $0 on a piece is a price (a bundle can be priced on one piece), but all $0 is no package price.
  assert.equal(receivePayload(priced.map((d, i) => ({ ...d, price: i === 0 ? "150" : "0" }))).error, "");
  assert.equal(receivePayload(priced.map((d) => ({ ...d, price: "0" }))).error, "package_price_required");
  // A price typed wrong keeps its own error, with no "required" on top.
  assert.equal(receivePayload(priced.map((d, i) => (i === 0 ? { ...d, price: "abc" } : { ...d, price: "" }))).error, "piece_price_invalid");
  // The pickup fee is not a package price.
  const collectDrafts = priced.map((d) => ({ ...d, price: "0" }));
  assert.equal(receivePayload(collectDrafts, "25").error, "package_price_required");
  assert.equal(REQUEST_ERROR_MESSAGES.price_required, "Enter a price for every piece.");
  assert.equal(REQUEST_ERROR_MESSAGES.package_price_required, "Enter the package's price: more than $0.");
  for (const message of [REQUEST_ERROR_MESSAGES.price_required, REQUEST_ERROR_MESSAGES.package_price_required]) {
    assert.notEqual(translateValue(message, "fr"), message);
  }
});

test("Received opens in phase 1's pieces editor, the pickup fee beside the prices", () => {
  // The same rule and numbers as functions/request_receive.js
  // (receivePrefillCents / receivePrefillPickupFeeCents) and the app's
  // mirror. Owner decision 2026-10-18: the fee is never spread into pieces.
  const estimate = { version: 1, totalCents: 22001, pieces: [{ id: "p1", cents: 15000 }, { id: "p2", cents: 4500 }], pickupFeeCents: 2501 };
  assert.deepEqual([...receivePrefillCents(row({ estimate }))], [["p1", 15000], ["p2", 4500]]);
  assert.deepEqual([...receivePrefillCents(row({ estimate, handoff: "collect" }))], [["p1", 15000], ["p2", 4500]]);
  assert.deepEqual([...receivePrefillCents(row())], [["p1", 15000], ["p2", null]]);
  assert.equal(receivePrefillPickupFeeCents(row({ estimate, handoff: "collect" })), 2501);
  assert.equal(receivePrefillPickupFeeCents(row({ estimate })), 0);
  assert.equal(receiveTakesPickupFee(row({ estimate })), false);
  assert.equal(receiveTakesPickupFee(row({ estimate, handoff: "collect" })), true);
  const collect = row({ estimate, handoff: "collect", pieces: [
    { id: "p1", kind: "barrel", description: "", estimateCents: 15000 },
    { id: "p2", kind: "box", description: "TV", sizeIn: { l: 30, w: 20, h: 10 }, estimateCents: null }] });
  const drafts = receiveDraftsFrom(collect);
  assert.deepEqual(drafts.map((d) => [d.id, d.kind, d.description, d.lengthIn, d.price]),
    [["p1", "barrel", "", "", "150"], ["p2", "box", "TV", "30", "45"]]);
  assert.equal(receiveTotalCents(drafts), 19500);
  assert.equal(receiveTotalCents(drafts, receivePrefillPickupFeeCents(collect)), 22001);
  // The payload sends the fee as typed, on its own; a bad one is refused.
  const sent = receivePayload(drafts, "25.01");
  assert.equal(sent.error, "");
  assert.equal(sent.pickupFeeCents, 2501);
  assert.deepEqual(sent.pieces.map((p) => p.priceCents), [15000, 4500]);
  assert.equal(receivePayload(drafts, "").pickupFeeCents, 0);
  assert.equal(receivePayload(drafts, "-5").error, "pickup_fee_invalid");
  assert.equal("pickupFeeCents" in receivePayload(drafts), false, "a request brought in sends none");
  // The labels stub carries it as the line will: own field, inside the total.
  const stub = receivedLineStub({ lineId: "l1", trackingCode: "CL-DCZDPT" }, sent.pieces, 2501);
  assert.equal(stub.pickupFeeCents, 2501);
  assert.equal(stub.priceCents, 22001);
  assert.equal(stub.pieceCount, 2);
});

test("Received can add a piece the customer brought and drop one that did not come", () => {
  const drafts = receiveDraftsFrom(row());
  const extra = { ...newLinePieceDraft("box"), description: "Shoes", price: "30" };
  const payload = receivePayload([{ ...drafts[0] }, extra]);
  assert.deepEqual(payload, { error: "", pieces: [
    { id: "p1", kind: "barrel", description: "", sizeIn: null, priceCents: 15000 },
    { id: "", kind: "box", description: "Shoes", sizeIn: null, priceCents: 3000 }] });
  assert.equal(receivePayload([]).error, "pieces_required");
  assert.equal(receivePayload([{ ...newLinePieceDraft("box"), price: "1" }]).error, "piece_description_required");
  assert.equal(receivePayload(drafts).error, "price_required");
  const many = Array.from({ length: 21 }, () => ({ ...newLinePieceDraft("barrel"), price: "1" }));
  assert.equal(receivePayload(many).error, "too_many_pieces");
  // Regression (browser check): the labels dialog after Received was handed
  // a line with no pieces, so it read "Prints 2 labels: 1 piece × 2" for a
  // three-piece load. The stub carries the pieces as they arrived.
  const arrived = receivePayload([{ ...drafts[0] }, { ...drafts[1], price: "45" }, extra]).pieces;
  const stub = receivedLineStub({ lineId: "l1", trackingCode: "CL-DCZDPT" }, arrived);
  assert.equal(stub.pieceCount, 3);
  assert.equal(stub.containerStatus, "waiting");
  assert.equal(labelsPieceCount([stub]), 3);
  assert.equal(containerLineTitle(stub), "1 barrel, 2 boxes");
  const history = requestHistory(row({ history: [{ atMs: 1, action: "pieces_changed", byName: "Awa", piecesAdded: 1, piecesRemoved: 2 }] }));
  assert.equal(history[0].label, "Pieces changed at Received");
  assert.equal(history[0].change, "+1 / −2");
});

test("History of a chosen ask reads in words, not the raw action", () => {
  // Regression: the line read "chosen" in the console (and "Updated" in the app).
  const history = requestHistory(row({ history: [{ atMs: 1, action: "chosen", byName: "Fatou", version: 1, totalCents: 10000 }] }));
  assert.equal(history[0].label, "The customer chose you");
});

test("History reads structured rows, newest first", () => {
  const history = requestHistory(row({ history: [
    { atMs: 1, action: "submitted", byName: "Fatou" },
    { atMs: 2, action: "estimate_sent", byName: "Mariama", version: 1, totalCents: 19500 },
    { atMs: 3, action: "confirmed_phone", byName: "Awa", version: 1 },
  ] }));
  assert.deepEqual(history.map((h) => [h.label, h.byName]), [
    ["Customer agreed by phone", "Awa"], ["Estimate sent", "Mariama"], ["Request sent by the customer", "Fatou"],
  ]);
  assert.equal(history[1].totalCents, 19500);
});

test("the estimate page shows every state", () => {
  const base = { priceDropped: false, estimate: { version: 1, totalCents: 1, pieces: [], pickupFeeCents: 0, pickupSchedule: null, note: "", sentAt: "" } };
  assert.equal(estimatePageState({ ...base, status: "estimate_sent" }), "confirm");
  assert.equal(estimatePageState({ ...base, status: "new", estimate: null }), "waiting_estimate");
  assert.equal(estimatePageState({ ...base, status: "confirmed" }), "confirmed");
  assert.equal(estimatePageState({ ...base, status: "confirmed", priceDropped: true }), "price_dropped");
  for (const status of ["received", "declined", "customer_declined", "cancelled", "expired"] as const) {
    assert.equal(estimatePageState({ ...base, status }), status);
  }
  assert.deepEqual(estimateRows({
    pieces: [{ id: "p1", kind: "barrel", description: "", sizeIn: null, photoCount: 0, price: null }, { id: "p2", kind: "box", description: "TV", sizeIn: null, photoCount: 1, price: null }],
    estimate: { ...base.estimate, pieces: [{ id: "p1", cents: 15000 }] },
  }).map((r) => r.cents), [15000, null]);
});

test("request settings: hours per location, slug once, areas when picking up", () => {
  const business = {
    name: "Dala", addressLine1: "410 East 138th Street", city: "Bronx", state: "NY",
    requestSlug: "dala", requestSlugEdits: 0,
    packageRequestSettings: { acceptRequests: true, openingHours: { default: WEEK }, pickup: { enabled: true, areas: "Bronx" }, cardBarrelBooking: true },
  };
  // No office locations: the headquarters is "default", as on the server.
  const locations = requestLocationsFor([], business);
  assert.deepEqual(locations.map((l) => l.id), ["default"]);
  assert.deepEqual(requestLocationsFor([{ id: "a", label: "A", address: "x", isActive: true }, { id: "b", isActive: false }], business).map((l) => l.id), ["a"]);
  const draft = requestSettingsDraft(business, locations);
  assert.equal(draft.hours.default.sat.from, "10:00");
  assert.equal(draft.payNow, true, "the old card switch is the one Pay now switch");
  assert.equal(requestSettingsDraft({ ...business, packageRequestSettings: { ...business.packageRequestSettings, payNow: false } }, locations).payNow, false, "payNow wins over the old name");
  const saved = requestSettingsPayload("dala", { ...draft, payNow: true }, "dala");
  assert.equal(saved.payNow, true);
  assert.equal(saved.cardBarrelBooking, true, "a save writes both names to the same value");
  assert.deepEqual(requestSettingsProblems({ ...draft, pickupAreas: " " }), ["pickup_areas_required"]);
  assert.deepEqual(requestSettingsProblems({ ...draft, slug: "Bad Slug" }), ["slug_invalid"]);
  const badHours = { ...draft, hours: { default: { ...WEEK, mon: { open: true, from: "18:00", to: "09:00" } } } };
  assert.deepEqual(requestSettingsProblems(badHours), ["hours_invalid"]);
  const payload = requestSettingsPayload("dala", { ...draft, slug: "dala" }, "dala");
  assert.equal("requestSlug" in payload, false, "an unchanged slug is not sent");
  assert.equal(requestSettingsPayload("dala", { ...draft, slug: "dala-ny" }, "dala").requestSlug, "dala-ny");
  assert.equal(slugEditable(business), true);
  assert.equal(slugEditable({ ...business, requestSlugEdits: 1 }), false);
  assert.equal(slugEditable({}), true);
});

test("proof settings: three switches, off unless stored true, always sent as `proof`", () => {
  const business = { packageProofSettings: { photosRequired: true, senderConfirm: "yes", pickupCode: false } };
  assert.deepEqual(proofSettingsOf(business), { photosRequired: true, senderConfirm: false, pickupCode: false });
  assert.deepEqual(proofSettingsOf({}), { photosRequired: false, senderConfirm: false, pickupCode: false });
  assert.deepEqual(PROOF_SETTING_KEYS, ["photosRequired", "senderConfirm", "pickupCode"]);
  const draft = requestSettingsDraft(business, []);
  assert.deepEqual(draft.proof, { photosRequired: true, senderConfirm: false, pickupCode: false });
  assert.deepEqual(requestSettingsProblems(draft), []);
  assert.deepEqual(requestSettingsProblems({ ...draft, proof: { ...draft.proof, pickupCode: "on" as unknown as boolean } }), ["proof_settings_invalid"]);
  const payload = requestSettingsPayload("dala", { ...draft, proof: { ...draft.proof, pickupCode: true } }, "");
  assert.deepEqual(payload.proof, { photosRequired: true, senderConfirm: false, pickupCode: true });
  // The server's keys, verbatim (package_proof.PROOF_SETTING_KEYS).
  const server = readFileSync("../my_flutter_app/functions/package_proof.js", "utf8");
  assert.match(server, /\["photosRequired", "senderConfirm", "pickupCode"\]/);
  assert.match(readFileSync("../my_flutter_app/functions/index.js", "utf8"), /packageProof\.validateProofSettings\(data\.proof\)/);
  for (const key of PROOF_SETTING_KEYS) {
    assert.ok(PROOF_SETTING_COPY[key].label && PROOF_SETTING_COPY[key].hint, key);
  }
});

test("the counter's request code is normalised as on the server, and looked up by action", () => {
  for (const typed of ["R-K7M4P", "r-k7m4p", "RK7M4P", " k7 m4p ", "K7M4P", "r k7m4p"]) {
    assert.equal(normalizeRequestCode(typed), "R-K7M4P", typed);
  }
  assert.equal(normalizeRequestCode("K7M4"), "");
  // R is a code letter too: a code starting with R typed without its prefix stays itself.
  for (const typed of ["RK7M4", "rk7m4", "R-RK7M4", "rrk7m4"]) {
    assert.equal(normalizeRequestCode(typed), "R-RK7M4", typed);
  }
  assert.equal(normalizeRequestCode("CL-K7M4P2"), "");
  assert.equal(normalizeRequestCode(""), "");
  assert.deepEqual(lookupRequestCodePayload("dala", "k7m4p"), { businessId: "dala", action: "lookup_code", code: "R-K7M4P" });
  const server = readFileSync("../my_flutter_app/functions/package_requests.js", "utf8");
  assert.match(server, /\.toUpperCase\(\)\.replace\(\/\[\\s-\]\+\/g, ""\)/);
  assert.match(server, /typed\.length === 6 && typed\.startsWith\("R"\)/);
  assert.match(server, /\/\^\[A-Z0-9\]\{5\}\$\/\.test\(body\)/);
  assert.match(readFileSync("../my_flutter_app/functions/index.js", "utf8"), /String\(data\.action \|\| ""\) === "lookup_code"/);
  assert.equal(requestFailure({ code: "functions/not-found", details: { reason: "not_found" } }).message, "No request with that code for this business.");
});

// Every English string the request screens render must have a French entry
// (guardrails §5). Pulled from the source, so a new string fails here.
test("every request screen string has a French translation", () => {
  const files = [
    "src/components/package-request-form.tsx",
    "src/components/package-items.tsx",
    "src/components/to-us-request-form.tsx",
    "src/components/package-estimate-page.tsx",
    "src/components/business/package-requests-panel.tsx",
    // Box sizes, the box designer and Pay now (docs/PACKAGE_BOX_SIZES_PAY_NOW.md).
    "src/components/box-designer/box-designer.tsx",
    "src/components/box-designer/box-size-cards.tsx",
    "src/components/box-designer/box-line-card.tsx",
    "src/components/request-photo-strip.tsx",
    // The check before Send (docs/AI_REQUEST_CHECK.md).
    "src/components/request-check-panel.tsx",
    "src/components/business/request-box-and-pay.tsx",
    "src/components/business/pay-now-payouts.tsx",
  ];
  const strings = new Set<string>();
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)) {
      const value = match[1].trim().replace(/&apos;/g, "'").replace(/&amp;/g, "&");
      if (value && !value.includes("=") && !value.includes("&&") && !value.startsWith("//") && !value.startsWith(")")) strings.add(value);
    }
    for (const match of source.matchAll(/(?:placeholder|aria-label|title|alt|label)="([^"]*[A-Za-z][^"]*)"/g)) strings.add(match[1]);
    for (const match of source.matchAll(/\? "([A-Z][^"\n]{3,})"\s*:\s*"([A-Z][^"\n]{3,})"/g)) {
      strings.add(match[1]);
      strings.add(match[2]);
    }
  }
  for (const table of [REQUEST_ERROR_MESSAGES, REQUEST_STATUS_LABELS, HISTORY_ACTION_LABELS, PAY_NOW_MESSAGES, PAYOUT_MESSAGES]) {
    for (const value of Object.values(table)) strings.add(value);
  }
  // Names, codes and units that read the same in both languages.
  const same = new Set(["Total", "Message", "Containers", "History", "Pickup", "Estimate", "Expected", "Received", "Box", "Other", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "PM", "UTC", "your-business", "R-K7M4P", "Reçu", "Saving...", "Sending...", "Loading…", "Kilos (kg)", "GNF", "USD ($)",
    // Written in both languages in code (data-no-translate), chosen by the page language.
    "Boîtes", "Choisissez un créneau de 2 heures pendant les heures d’ouverture.", "Pick a 2-hour window during opening hours.", "Envoyer ma demande", "Rue, ville, État, code postal", "Street, city, state, ZIP",
    "Indiquez l’adresse de collecte : rue, ville, État et code postal.", "Enter the pickup address: street, city, state and ZIP.",
    // Hand-off photo titles: the app's own French (sqsDropOffTitle / sqsPickupTitle).
    "Je le dépose", "Ils viennent le chercher"]);
  const missing = [...strings].filter((value) => !same.has(value) && translateValue(value, "fr") === value);
  assert.deepEqual(missing, []);
});

test("the homepage link opens Send a package on its destination (?to=GN)", () => {
  const option = (id: string, name: string) => ({ country: { id, name } }) as unknown as RequestOption;
  const options = [option("senegal", "Senegal"), option("guinea", "Guinea")];
  assert.equal(linkedCountryId("?service=barrel&to=GN", options), "guinea");
  assert.equal(linkedCountryId("?to=sn", options), "senegal");
  assert.equal(linkedCountryId("?to=LR", options), "", "no business ships there yet");
  assert.equal(linkedCountryId("?to=guinea", options), "", "codes only");
  assert.equal(linkedCountryId("?service=barrel", options), "");
});

// ---------------------------------------------------------------------------
// A car at Received is its own car line (docs/ONE_DOOR.md section 5).
// ---------------------------------------------------------------------------

const MIXED = {
  id: "r1",
  handoff: "bring_in",
  pieces: [
    { id: "p1", kind: "barrel", description: "Barrel", estimateCents: 9000 },
    { id: "p2", kind: "car", description: "2015 Toyota Camry", estimateCents: 50000, car: { year: 2015, make: "Toyota", model: "Camry", runs: true, vin: "", transport: "" } },
    { id: "p3", kind: "car", description: "2012 Honda Civic", estimateCents: 40000, car: { year: 2012, make: "Honda", model: "Civic", runs: false, vin: "1HGCM82633A004352", transport: "open" } },
  ],
};

test("Received keeps cars out of the pieces editor and lists each car with its VIN and estimate", () => {
  assert.deepEqual(receiveDraftsFrom(MIXED).map((draft) => draft.id), ["p1"]);
  const cars = receiveCarDraftsFrom(MIXED);
  assert.deepEqual(cars.map((car) => [car.id, car.name, car.vin, car.price]), [
    ["p2", "2015 Toyota Camry", "", "500"],
    ["p3", "2012 Honda Civic", "1HGCM82633A004352", "400"],
  ]);
});

test("a car needs a VIN of 6 or more characters, no repeat, and a price", () => {
  const cars = receiveCarDraftsFrom(MIXED);
  assert.deepEqual(receiveCarProblems(cars), ["vin_required"]);
  const filled = cars.map((car) => (car.vin ? car : { ...car, vin: "abc123" }));
  assert.deepEqual(receiveCarProblems(filled), []);
  assert.deepEqual(receiveCarProblems(filled.map((car) => ({ ...car, vin: "ABC123" }))), ["vin_duplicate"]);
  assert.deepEqual(receiveCarProblems([{ ...filled[0], price: "" }]), ["price_required"]);
});

test("the receive payload carries each car by id with its VIN and price beside the pieces", () => {
  const cars = receiveCarDraftsFrom(MIXED).map((car) => (car.vin ? car : { ...car, vin: "abc123" }));
  const payload = receivePayload(receiveDraftsFrom(MIXED), null, undefined, cars);
  assert.equal(payload.error, "");
  assert.deepEqual(payload.pieces.filter((piece) => (piece as { kind: string }).kind === "car"), [
    { id: "p2", kind: "car", vin: "ABC123", priceCents: 50000 },
    { id: "p3", kind: "car", vin: "1HGCM82633A004352", priceCents: 40000 },
  ]);
  // Cars only: no pieces editor, still sent.
  const only = receivePayload([], null, undefined, cars);
  assert.equal(only.error, "");
  assert.equal(only.pieces.length, 2);
  // A car without a VIN stops Received.
  assert.equal(receivePayload(receiveDraftsFrom(MIXED), null, undefined, receiveCarDraftsFrom(MIXED)).error, "vin_required");
  assert.equal(receivePayload([], null, undefined, []).error, "pieces_required");
});

test("one price for the package leaves the cars out", () => {
  assert.equal(receivePrefillOnePrice(MIXED), "90");
});

test("Received answers several lines: a stub for each and every code in the flash", () => {
  const result = {
    lineId: "l1",
    trackingCode: "LAA-1",
    lines: [
      { lineId: "l1", trackingCode: "LAA-1", kind: "package", label: "Barrel", pieceIds: ["p1"] },
      { lineId: "l2", trackingCode: "LAA-2", kind: "car", label: "2015 Toyota Camry", pieceIds: ["p2"] },
      { lineId: "l3", trackingCode: "LAA-3", kind: "car", label: "2012 Honda Civic", pieceIds: ["p3"] },
    ],
  };
  const stubs = receivedLineStubs(result, [{ id: "p1", kind: "barrel" } as never], null);
  assert.deepEqual(stubs.map((stub) => stub.id), ["l1", "l2", "l3"]);
  assert.equal(stubs[1].kind, "car");
  assert.match(receivedFlash("LAA-1", false, "en", ["LAA-1", "LAA-2", "LAA-3"]), /LAA-1, LAA-2, LAA-3/);
  assert.match(receivedFlash("LAA-1", false, "fr", ["LAA-1", "LAA-2"]), /Reçu : LAA-1, LAA-2/);
  // An older server: one line, today's wording.
  assert.equal(receivedFlash("LAA-1", false, "en"), "Received: LAA-1. It is in the Waiting list.");
  assert.equal(receivedLineStubs({ lineId: "l1", trackingCode: "LAA-1" }, [], null).length, 1);
});

test("where a business is: city and 2-letter state, nothing when unknown, never a street", () => {
  assert.equal(areaText({ area: { city: "Bronx", state: "NY" } }), "Bronx, NY");
  assert.equal(areaText({ area: { city: " Atlanta ", state: "ga" } }), "Atlanta, GA");
  assert.equal(areaText({ area: { city: "Dallas", state: "" } }), "Dallas");
  assert.equal(areaText({ area: { city: "Dallas", state: "Texas" } }), "Dallas");
  assert.equal(areaText({ area: { city: "", state: "TX" } }), "");
  assert.equal(areaText({ area: { city: "", state: "" } }), "");
  assert.equal(areaText({}), "");
  assert.equal(areaText(null), "");
  assert.equal(areaText(undefined), "");
  assert.equal(areaText({ area: { city: 7, state: null } }), "");
});

test("an older server's option (no area) still reads: the row shows no place", () => {
  const stored = JSON.parse(JSON.stringify({ businessId: "a", businessName: "A", country: { id: "gn", name: "Guinea" } }));
  assert.equal(areaText(stored), "");
});
