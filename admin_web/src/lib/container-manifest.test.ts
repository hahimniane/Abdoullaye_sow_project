import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  containerLineTitleIsCopy,
  CONTAINER_LINE_KINDS,
  CONTAINER_LABEL_CHOICE_KEY,
  CONTAINER_MESSAGES,
  CONTAINER_OWNER_KINDS,
  DEFAULT_CONTAINER_LABEL_CHOICE,
  CONTAINER_STATUSES,
  ISO_CONTAINER_NUMBER,
  buildVinPlacementIndex,
  cleanVin,
  cleanContainerPhone,
  contactPhoneReach,
  containerCallableFailure,
  containerCounts,
  containerLineContactsDraftFromRow,
  containerLineContactsPayload,
  containerLineDraftFromRow,
  containerLineWhatsApp,
  containerLineWhatsAppText,
  containerDeleteRefusal,
  containerUndoShipRefusal,
  mayUndoShipped,
  containerDraftFromRow,
  containerCarrierNeedsChoice,
  containerCarrierScac,
  containerLabelChoice,
  containerLabelsRequest,
  containerIsOpen,
  containerLinePayload,
  joinPhones,
  containerLineTitle,
  containerMessage,
  containerPayload,
  containerRowCounts,
  containerTitle,
  containerTransitionRefusal,
  containerKindWord,
  emptyContainerDraft,
  isAirContainer,
  shipModeOf,
  airWaybillOf,
  AIR_WAYBILL,
  emptyContainerLineDraft,
  filterContainers,
  filterParkedCarPicks,
  INTERNATIONAL_PHONE,
  isInternationalPhone,
  lineDraftFromParkedCar,
  nextContainerStatus,
  openContainerHoldingVin,
  parkedCarPick,
  parkedCarsInLot,
  phoneCountryForBusiness,
  phoneCountryForDestination,
  readContainerLabelChoice,
  searchContainerLines,
  updateContainerLineContactsRequest,
  updateContainerLineRequest,
  shortDayMonth,
  validateContainerDraft,
  validateContainerLineContactsDraft,
  validateContainerLineDraft,
  vinPlacementText,
  writeContainerLabelChoice,
  containerLineFromRow,
  containerLineIsWaiting,
  LINE_STAGE_LABELS,
  LINE_STAGE_TONES,
  MAX_ASSIGN_LINES,
  WAITING_STATUS,
  type ContainerRefusal,
  editedLinePayload,
  containerCounts as manifestCounts,
  lineContactsEdited,
  lineCustomer,
  lineCustomerIsReceiver,
  lineCustomerName,
  lineCustomerPhone,
  withSenderIsReceiver,
} from "./container-manifest.ts";
import { newPieceDraft } from "./piece-drafts.ts";

// ---------------------------------------------------------------------------
// Mirror discipline: the server module is the authority.
// ---------------------------------------------------------------------------

const serverSource = readFileSync(
  new URL("../../../my_flutter_app/functions/container_manifest.js", import.meta.url),
  "utf8",
);

test("every refusal message is the server's sentence, verbatim", () => {
  const block = serverSource.match(/const CONTAINER_MESSAGES = Object\.freeze\(\{([\s\S]*?)\}\);/);
  assert.ok(block, "server CONTAINER_MESSAGES not found");
  // Keys and their (possibly concatenated) string values.
  const entries = [...block![1].matchAll(/(\w+):\s*((?:"[^"]*"\s*\+?\s*)+),/g)];
  assert.ok(entries.length >= 18, "expected the full server vocabulary");
  for (const [, key, raw] of entries) {
    const sentence = [...raw.matchAll(/"([^"]*)"/g)].map((m) => m[1]).join("");
    assert.equal(
      CONTAINER_MESSAGES[key as ContainerRefusal],
      sentence,
      `message for ${key} drifted from the server`,
    );
  }
  assert.equal(Object.keys(CONTAINER_MESSAGES).length, entries.length);
});

test("statuses, kinds, owners and the ISO shape match the server", () => {
  assert.deepEqual([...CONTAINER_STATUSES], ["loading", "shipped", "arrived"]);
  assert.deepEqual([...CONTAINER_LINE_KINDS], ["car", "barrels", "other"]);
  assert.deepEqual([...CONTAINER_OWNER_KINDS], ["customer", "stock"]);
  assert.match(serverSource, /const ISO_CONTAINER_NUMBER = \/\^\[A-Z\]\{4\}\\d\{7\}\$\/;/);
  assert.equal(ISO_CONTAINER_NUMBER.source, "^[A-Z]{4}\\d{7}$");
});

// ---------------------------------------------------------------------------
// The container.
// ---------------------------------------------------------------------------

test("a container needs a name; the number is optional but must be ISO 6346", () => {
  assert.deepEqual(validateContainerDraft(emptyContainerDraft), ["container_label_required"]);
  // A number or a booking reference is a name enough.
  assert.deepEqual(validateContainerDraft({ ...emptyContainerDraft, containerNumber: "MSKU1234567" }), []);
  assert.deepEqual(validateContainerDraft({ ...emptyContainerDraft, bookingReference: "CMA-77120" }), []);
  assert.equal(containerTitle({ bookingReference: "CMA-77120" }), "CMA-77120");
  assert.deepEqual(validateContainerDraft({ ...emptyContainerDraft, label: "Box 2" }), []);
  assert.deepEqual(
    validateContainerDraft({ ...emptyContainerDraft, label: "Box 2", containerNumber: "msku1234567" }),
    [],
    "lower case is upper-cased before the check",
  );
  assert.deepEqual(
    validateContainerDraft({ ...emptyContainerDraft, label: "Box 2", containerNumber: "MSKU123456" }),
    ["container_number_invalid"],
  );
  assert.deepEqual(
    validateContainerDraft({ ...emptyContainerDraft, containerNumber: "BL-99" }),
    ["container_number_invalid"],
    "a number that needs fixing is still the name; one problem to solve, not two",
  );
});

test("the payload trims, upper-cases the number and the reference, and caps the note", () => {
  const payload = containerPayload({
    ...emptyContainerDraft,
    label: "  Sailing 3 Oct, box 2  ",
    containerNumber: " msku1234567 ",
    bookingReference: " bl-778 ",
    destinationCountryId: "guinea",
    destinationCountryName: "Guinea",
    notes: "x".repeat(600),
    carrierScac: " mscu ",
  });
  assert.equal(payload.label, "Sailing 3 Oct, box 2");
  assert.equal(payload.containerNumber, "MSKU1234567");
  assert.equal(payload.bookingReference, "BL-778");
  assert.equal(payload.destinationCountryId, "guinea");
  assert.equal(payload.notes.length, 500);
  assert.equal(payload.carrierScac, "MSCU");
  // No line chosen: "" asks the server to guess it from the number.
  assert.equal(containerPayload(emptyContainerDraft).carrierScac, "");
});

test("a stored row round-trips into the edit form", () => {
  const draft = containerDraftFromRow({
    label: "Box 2",
    containerNumber: "MSKU1234567",
    bookingReference: "BL-1",
    destinationCountryId: "guinea",
    destinationCountryName: "Guinea",
    notes: "n",
    status: "shipped",
    carrierScac: "CMDU",
  });
  assert.deepEqual(draft, {
    label: "Box 2",
    shipMode: "sea",
    containerNumber: "MSKU1234567",
    airWaybill: "",
    airline: "",
    bookingReference: "BL-1",
    destinationCountryId: "guinea",
    destinationCountryName: "Guinea",
    notes: "n",
    carrierScac: "CMDU",
    plannedDepartureDate: "",
  });
  assert.equal(containerDraftFromRow({}).carrierScac, "");
  // The planned departure (docs/PACKAGE_PRICE_LIST.md §3) goes both ways, and a made-up day is refused.
  assert.equal(containerDraftFromRow({ plannedDepartureDate: "2026-11-14" }).plannedDepartureDate, "2026-11-14");
  assert.equal(containerPayload({ ...emptyContainerDraft, plannedDepartureDate: " 2026-11-14 " }).plannedDepartureDate, "2026-11-14");
  assert.equal(containerPayload(emptyContainerDraft).plannedDepartureDate, "");
  assert.deepEqual(
    validateContainerDraft({ ...emptyContainerDraft, label: "Box 2", plannedDepartureDate: "2026-02-30" }),
    ["planned_departure_invalid"],
  );
  assert.deepEqual(validateContainerDraft({ ...emptyContainerDraft, label: "Box 2", plannedDepartureDate: "2026-11-14" }), []);
});

// Real container TCKU6418832: tracking could not tell its line from the
// leasing prefix, and nothing on screen said so or let anyone choose it.
test("a container whose line could not be guessed asks for it until one is chosen", () => {
  const failed = {
    containerNumber: "TCKU6418832",
    status: "shipped",
    carrierTrackingError: "carrier_unknown",
    carrierTrackingFailedFor: "TCKU6418832",
  };
  assert.equal(containerCarrierNeedsChoice(failed), true);
  assert.equal(containerCarrierNeedsChoice({ ...failed, status: "loading" }), true);
  // Chosen: the server tries again, so the notice goes.
  assert.equal(containerCarrierNeedsChoice({ ...failed, carrierScac: "MSCU" }), false);
  // A different number gets its own try; the old failure is not about it.
  assert.equal(containerCarrierNeedsChoice({ ...failed, containerNumber: "MSKU1234565" }), false);
  // Another kind of failure, an arrived box, or one already followed.
  assert.equal(containerCarrierNeedsChoice({ ...failed, carrierTrackingError: "Not found" }), false);
  assert.equal(containerCarrierNeedsChoice({ ...failed, status: "arrived" }), false);
  assert.equal(
    containerCarrierNeedsChoice({ ...failed, trackingProvider: "carrier_api", trackedContainerNumber: "TCKU6418832" }),
    false,
  );
  assert.equal(containerCarrierNeedsChoice({}), false);
  assert.equal(containerCarrierNeedsChoice(null), false);
});

test("a shipping line is stored the way the server stores it", () => {
  assert.equal(containerCarrierScac(" msc-u "), "MSCU");
  assert.equal(containerCarrierScac(undefined), "");
  assert.match(serverSource, /function containerCarrierScac\(value\)/);
  assert.match(serverSource, /\.replace\(\/\[\^A-Z0-9\]\/g, ""\)\.slice\(0, 10\)/);
});

test("a container only moves forward, and ships only with a destination and cargo", () => {
  const loading = { status: "loading", destinationCountryId: "guinea" };
  assert.equal(containerTransitionRefusal(loading, "shipped", 1), null);
  assert.equal(containerTransitionRefusal(loading, "shipped", 0), "container_empty");
  assert.equal(
    containerTransitionRefusal({ status: "loading" }, "shipped", 3),
    "destination_required",
  );
  assert.equal(containerTransitionRefusal(loading, "arrived", 3), "container_transition_invalid");
  assert.equal(containerTransitionRefusal({ status: "shipped" }, "arrived", 0), null);
  assert.equal(containerTransitionRefusal({ status: "shipped" }, "loading", 0), "container_transition_invalid");
  assert.equal(containerTransitionRefusal({ status: "arrived" }, "shipped", 0), "container_transition_invalid");
  assert.equal(containerTransitionRefusal(loading, "lost", 1), "container_status_invalid");
  // A row with no status yet is loading, as the server reads it.
  assert.equal(containerTransitionRefusal({ destinationCountryId: "guinea" }, "shipped", 1), null);
});

test("the next step is shipped, then arrived, then nothing", () => {
  assert.equal(nextContainerStatus({ status: "loading" }), "shipped");
  assert.equal(nextContainerStatus({}), "shipped");
  assert.equal(nextContainerStatus({ status: "shipped" }), "arrived");
  assert.equal(nextContainerStatus({ status: "arrived" }), null);
});

test("only a loading container is open; only an empty one can be deleted", () => {
  assert.equal(containerIsOpen({ status: "loading" }), true);
  assert.equal(containerIsOpen({}), true);
  assert.equal(containerIsOpen({ status: "shipped" }), false);
  assert.equal(containerDeleteRefusal({ status: "loading" }, 0), null);
  assert.equal(containerDeleteRefusal({ status: "loading" }, 2), "container_has_lines");
  assert.equal(containerDeleteRefusal({ status: "shipped" }, 0), "container_locked");
});

// A test container marked shipped by mistake held real packages (11/10/2026):
// the owner brings it back to loading to free them.
test("the owner can undo a container shipped by mistake", () => {
  const packages = [{ kind: "other" }, { kind: "barrels" }];
  assert.equal(containerUndoShipRefusal({ status: "shipped" }, packages), null);
  assert.equal(containerUndoShipRefusal({ status: "arrived" }, packages), null);
  assert.equal(containerUndoShipRefusal({ status: "shipped" }, [{ kind: "car" }]), null);
  assert.equal(containerUndoShipRefusal({ status: "loading" }, packages), "container_undo_not_shipped");
  assert.equal(containerUndoShipRefusal({ status: "arrived" }, [{ kind: "car" }]), "container_undo_has_cars");
  assert.equal(mayUndoShipped({ role: "businessOwner" }), true);
  assert.equal(mayUndoShipped({ role: "admin" }), true);
  assert.equal(mayUndoShipped({ role: "staff" }), false);
  assert.equal(mayUndoShipped(null), false);
  const panel = readFileSync(new URL("../components/business/containers-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /canUndoShipped && !selectedOpen/);
  assert.match(panel, /"undoContainerShipped"/);
  for (const copy of [
    "Undo shipped",
    "Back to loading.",
    "This container is still loading.",
    "This container arrived with cars on it, so it can't go back to loading.",
    "Only the owner can put a shipped container back to loading.",
  ]) {
    assert.notEqual(translateValue(copy, "fr"), copy, copy);
  }
});

// ---------------------------------------------------------------------------
// Lines.
// ---------------------------------------------------------------------------

test("a car line needs a VIN of at least six characters", () => {
  assert.deepEqual(
    validateContainerLineDraft({ ...emptyContainerLineDraft, customerName: "Aissatou", receiverName: "Mariama" }),
    ["vin_required"],
  );
  assert.deepEqual(
    validateContainerLineDraft({ ...emptyContainerLineDraft, vinNumber: "1hg-cm", customerName: "Aissatou", receiverName: "Mariama" }),
    ["vin_required"],
    "punctuation does not count toward the six",
  );
  assert.deepEqual(
    validateContainerLineDraft({ ...emptyContainerLineDraft, vinNumber: "1HGCM82633A004352", customerName: "Aissatou", receiverName: "Mariama" }),
    [],
  );
});

test("a line that is not a car is judged by its pieces, as the server judges them", () => {
  const stock = { ...emptyContainerLineDraft, ownerKind: "stock" as const };
  // One barrel, nothing else said: a barrel is a barrel.
  assert.deepEqual(validateContainerLineDraft({ ...stock, kind: "barrels" }), []);
  assert.deepEqual(validateContainerLineDraft({ ...stock, kind: "barrels", pieces: [] }), ["pieces_required"]);
  assert.deepEqual(
    validateContainerLineDraft({ ...stock, kind: "other", pieces: [newPieceDraft("box"), newPieceDraft("other")] }),
    ["piece_description_required"],
    "each code once",
  );
  assert.deepEqual(
    validateContainerLineDraft({ ...stock, kind: "other", pieces: [{ ...newPieceDraft("other"), description: "tires", price: "45" }] }),
    [],
  );
  const sixtyOne = Array.from({ length: 61 }, () => newPieceDraft("barrel"));
  assert.deepEqual(validateContainerLineDraft({ ...stock, kind: "barrels", pieces: sixtyOne }), ["pieces_too_many"]);
  // The count and description of the old form no longer decide anything.
  assert.deepEqual(validateContainerLineDraft({ ...stock, kind: "other", quantity: "", description: "" }), []);
});

test("a customer's line names its receiver, the sender is optional; stock names no one", () => {
  const car = { ...emptyContainerLineDraft, vinNumber: "1HGCM82633A004352" };
  assert.deepEqual(validateContainerLineDraft(car), ["receiver_name_required"]);
  assert.deepEqual(validateContainerLineDraft({ ...car, customerName: "Fatou" }), ["receiver_name_required"]);
  assert.deepEqual(validateContainerLineDraft({ ...car, receiverName: "Mariama" }), [], "no sender is fine");
  assert.deepEqual(validateContainerLineDraft({ ...car, ownerKind: "stock" }), []);
  assert.equal(CONTAINER_MESSAGES.receiver_name_required, "Enter the receiver's name.");
  assert.deepEqual(
    validateContainerLineDraft({ ...car, kind: "boat" as never, ownerKind: "nobody" as never }),
    ["line_kind_invalid", "owner_kind_invalid"],
  );
});

test("the line payload keeps only the fields its kind and owner use", () => {
  const car = containerLinePayload({
    ...emptyContainerLineDraft,
    kind: "car",
    // The form's own bookkeeping — the in-the-lot answer and which parked
    // car was picked — never reaches the server.
    inLot: "yes",
    parkedCarId: "ignored",
    vinNumber: " 1hgcm82633a004352 ",
    carMake: "Honda",
    carModel: "Accord",
    carYear: "2003",
    quantity: "5",
    description: "ignored",
    ownerKind: "stock",
    customerName: "ignored",
    customerPhone: "ignored",
  });
  assert.deepEqual(car, {
    kind: "car",
    vinNumber: "1HGCM82633A004352",
    carMake: "Honda",
    carModel: "Accord",
    carYear: "2003",
    quantity: 1,
    description: "",
    ownerKind: "stock",
    customerName: "",
    customerPhone: "",
    receiverName: "",
    receiverPhone: "",
    // Nobody to message without a number, so both switches are off.
    notifyCustomer: false,
    notifyReceiver: false,
    customerPhone2: "", receiverPhone2: "", senderIsReceiver: false,
  });
  const barrels = containerLinePayload({
    ...emptyContainerLineDraft,
    kind: "barrels",
    quantity: "1200",
    pieces: [newPieceDraft("barrel"), newPieceDraft("barrel"), { ...newPieceDraft("box"), description: "Clothes", price: "45" }],
    carMake: "ignored",
    customerName: " Aissatou Bah ",
    customerPhone: "+1 646 555 0100",
  });
  // The summary older apps read is the server's piecesSummaryFields.
  assert.equal(barrels.quantity, 3, "the piece count, not what was typed in the old field");
  assert.equal(barrels.kind, "other");
  assert.equal(barrels.description, "Barrel, Clothes");
  assert.deepEqual(barrels.pieces, [
    { id: "", kind: "barrel", description: "", sizeIn: null, priceCents: null },
    { id: "", kind: "barrel", description: "", sizeIn: null, priceCents: null },
    { id: "", kind: "box", description: "Clothes", sizeIn: null, priceCents: 4500 },
  ]);
  assert.equal(barrels.carMake, "");
  assert.equal(barrels.customerName, "Aissatou Bah");
  assert.equal(barrels.customerPhone, "+16465550100", "formatting dropped like the server");
  assert.equal(barrels.notifyCustomer, true, "on by default once there is a number");
  assert.equal(barrels.receiverName, "", "no receiver until one is named");
  // The name on the barrel is the receiver's; stock names one too (the
  // business's agent), so it never depends on the owner kind.
  const toAgent = containerLinePayload({
    ...emptyContainerLineDraft,
    kind: "barrels",
    quantity: "3",
    ownerKind: "stock",
    receiverName: " Mariama Bah ",
    receiverPhone: "+224 620 00 00 00",
  });
  assert.equal(toAgent.receiverName, "Mariama Bah");
  assert.equal(toAgent.receiverPhone, "+224620000000");
  assert.equal(toAgent.notifyReceiver, true);
  assert.equal(toAgent.notifyCustomer, false, "stock has no customer to message");
  assert.equal(toAgent.customerName, "");
  // Items that say the same thing: the summary names them once.
  const tires = { ...newPieceDraft("other"), description: " tires " };
  const other = containerLinePayload({
    ...emptyContainerLineDraft,
    kind: "other",
    description: "ignored",
    quantity: "4.4",
    pieces: [tires, tires, tires, tires],
    ownerKind: "stock",
  });
  assert.equal(other.description, "tires");
  assert.equal(other.quantity, 4);
  assert.equal(containerLineTitle({ ...other, kind: "other" }), "4 × tires");
});

test("a VIN on another open container is a conflict; arrived ones are not", () => {
  const lines = [
    { kind: "car", containerId: "A", containerStatus: "arrived" },
    { kind: "barrels", containerId: "B", containerStatus: "loading" },
    { kind: "car", containerId: "C", containerStatus: "shipped" },
  ];
  assert.equal(openContainerHoldingVin(lines), "C");
  assert.equal(openContainerHoldingVin(lines, "C"), "", "the container being added to is fine");
  assert.equal(openContainerHoldingVin([lines[0]]), "");
  assert.equal(openContainerHoldingVin([]), "");
});

test("counts tally pieces: barrel pieces, box and other pieces, cars; a legacy line by its quantity", () => {
  assert.deepEqual(
    manifestCounts([
      { kind: "other", pieces: [{ kind: "barrel" }, { kind: "barrel" }, { kind: "box", description: "TV" }, { kind: "other", description: "Bike" }] },
      { kind: "car", pieces: [{ kind: "barrel" }] },
      // A part of a split package counts only its own pieces.
      { kind: "barrels", rootLineId: "r", partIndex: 2, pieces: [{ kind: "barrel" }] },
    ]),
    { lineCount: 3, carCount: 1, barrelCount: 3, otherCount: 2 },
  );
});

test("counts tally barrels by quantity and cars and other by line", () => {
  const counts = containerCounts([
    { kind: "car", quantity: 1 },
    { kind: "car", quantity: 1 },
    { kind: "barrels", quantity: 12 },
    { kind: "barrels", quantity: 3 },
    { kind: "other", quantity: 4 },
    { kind: "other" },
  ]);
  assert.deepEqual(counts, { lineCount: 6, carCount: 2, barrelCount: 15, otherCount: 5 });
  assert.deepEqual(containerCounts([]), { lineCount: 0, carCount: 0, barrelCount: 0, otherCount: 0 });
});

test("a container's stored tallies win; absent ones come from its lines", () => {
  assert.deepEqual(
    containerRowCounts({ lineCount: 2, carCount: 1, barrelCount: 10, otherCount: 0 }, []),
    { lineCount: 2, carCount: 1, barrelCount: 10, otherCount: 0 },
  );
  assert.deepEqual(
    containerRowCounts({}, [{ kind: "car" }]),
    { lineCount: 1, carCount: 1, barrelCount: 0, otherCount: 0 },
  );
});

// ---------------------------------------------------------------------------
// Reading rows.
// ---------------------------------------------------------------------------

test("titles: the number when known, else the working name", () => {
  assert.equal(containerTitle({ label: "Box 2", containerNumber: "MSKU1234567" }), "MSKU1234567");
  assert.equal(containerTitle({ label: "Box 2", containerNumber: "" }), "Box 2");
  assert.equal(containerTitle({}), "Container");
  assert.equal(containerLineTitle({ kind: "car", carYear: "2019", carMake: "Toyota", carModel: "Camry" }), "2019 Toyota Camry");
  assert.equal(containerLineTitle({ kind: "car", vinNumber: "1HGCM82633A004352" }), "1HGCM82633A004352");
  assert.equal(containerLineTitle({ kind: "barrels", quantity: 12 }), "12 barrels");
  assert.equal(containerLineTitle({ kind: "barrels", quantity: 1 }), "1 barrel");
  assert.equal(containerLineTitle({ kind: "other", description: "tires", quantity: 4 }), "4 × tires");
  assert.equal(containerLineTitle({ kind: "other", description: "generator", quantity: 1 }), "generator");
  assert.equal(cleanVin(" 1hg-cm82633a004352xx "), "1HGCM82633A004352");
});

test("a barrel count is copy that reads in French; a typed title is not", () => {
  // Regression: "1 barrel" / "2 barrels" sat inside data-no-translate and stayed English.
  assert.equal(containerLineTitleIsCopy({ kind: "barrels", quantity: 1 }), true);
  assert.equal(translateValue(containerLineTitle({ kind: "barrels", quantity: 1 }), "fr"), "1 baril");
  assert.equal(translateValue(containerLineTitle({ kind: "barrels", quantity: 3 }), "fr"), "3 barils");
  assert.equal(containerLineTitleIsCopy({ kind: "car" }), true, "the bare 'Car' fallback");
  assert.equal(containerLineTitleIsCopy({ kind: "car", carMake: "Toyota" }), false);
  assert.equal(containerLineTitleIsCopy({ kind: "car", vinNumber: "1HGCM82633A004352" }), false);
  assert.equal(containerLineTitleIsCopy({ kind: "other", description: "Shipping boxes" }), false);
  for (const file of [
    "../components/business/waiting-packages-panel.tsx",
    "../components/business/containers-panel.tsx",
    "../components/business/add-waiting-packages-dialog.tsx",
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /<strong data-no-translate=\{containerLineTitleIsCopy\(/, file);
  }
});

// Regression: the "Added so far" tally built `${quantity} barrels` by hand
// and read "1 barrels"; it uses the line title like the list does.
test("the added-so-far tally names a line the way the list does", () => {
  const panel = readFileSync(new URL("../components/business/containers-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(panel, /\$\{[^}]*quantity\} barrels/);
  assert.match(panel, /const what = containerLineTitle\(line, lang\);/);
});

test("the VIN index joins lines to containers once, skipping arrived boxes", () => {
  const containers = [
    { id: "L", label: "Box 2", status: "loading" },
    { id: "S", label: "Box 1", containerNumber: "MSKU1234567", status: "shipped", sailedAt: new Date("2026-10-03T12:00:00Z") },
    { id: "A", label: "Old", status: "arrived" },
  ];
  const lines = [
    { kind: "car", vinNumber: "vin000loading", containerId: "L" },
    { kind: "car", vinNumber: "VIN000SHIPPED", containerId: "S" },
    { kind: "car", vinNumber: "VIN000ARRIVED", containerId: "A" },
    { kind: "barrels", quantity: 3, containerId: "S" },
    { kind: "car", vinNumber: "VIN000ORPHAN", containerId: "missing" },
  ];
  const index = buildVinPlacementIndex(lines, containers);
  assert.deepEqual([...index.keys()].sort(), ["VIN000LOADING", "VIN000SHIPPED"]);
  assert.equal(index.get("VIN000LOADING")?.title, "Box 2");
  assert.equal(index.get("VIN000SHIPPED")?.title, "MSKU1234567");
  assert.equal(index.get("VIN000SHIPPED")?.status, "shipped");
  assert.equal(vinPlacementText(index.get("VIN000LOADING")), "Loading in Box 2");
  assert.equal(vinPlacementText(index.get("VIN000SHIPPED")), "In MSKU1234567 · sailed Oct 3");
  assert.equal(vinPlacementText(index.get("VIN000ARRIVED")), "");
  assert.equal(vinPlacementText(undefined), "");
});

test("the cross-link reads in French too, so the DOM translator can leave it alone", () => {
  const shipped = { containerId: "S", title: "MSKU1234567", status: "shipped" as const, sailedAt: new Date("2026-10-03T12:00:00Z") };
  assert.equal(vinPlacementText(shipped, "fr"), "Dans MSKU1234567 · parti le 3 oct.");
  assert.equal(
    vinPlacementText({ ...shipped, sailedAt: null }, "fr"),
    "Dans MSKU1234567 · expédié",
  );
  assert.equal(vinPlacementText({ ...shipped, sailedAt: null }), "In MSKU1234567 · shipped");
  assert.equal(
    vinPlacementText({ containerId: "L", title: "Box 2", status: "loading", sailedAt: null }, "fr"),
    "En chargement dans Box 2",
  );
  // The French sentence must survive the English→French pass untouched.
  for (const sentence of [
    vinPlacementText(shipped, "fr"),
    "En chargement dans Box 2",
  ]) {
    assert.equal(translateValue(sentence, "fr"), sentence);
  }
  assert.equal(shortDayMonth({ seconds: 1791028800 }, "en"), "Oct 3");
  assert.equal(shortDayMonth("not a date"), "");
});

test("filters narrow by state and by destination", () => {
  const rows = [
    { id: "1", status: "loading", destinationCountryId: "guinea" },
    { id: "2", status: "shipped", destinationCountryId: "guinea" },
    { id: "3", status: "shipped", destinationCountryId: "senegal" },
    { id: "4", destinationCountryId: "" },
  ];
  const ids = (list: Record<string, unknown>[]) => list.map((r) => r.id);
  assert.deepEqual(ids(filterContainers(rows, { status: "", destinationCountryId: "" })), ["1", "2", "3", "4"]);
  assert.deepEqual(ids(filterContainers(rows, { status: "shipped", destinationCountryId: "" })), ["2", "3"]);
  assert.deepEqual(ids(filterContainers(rows, { status: "loading", destinationCountryId: "" })), ["1", "4"], "no status reads as loading");
  assert.deepEqual(ids(filterContainers(rows, { status: "", destinationCountryId: "guinea" })), ["1", "2"]);
  assert.deepEqual(ids(filterContainers(rows, { status: "loading", destinationCountryId: "senegal" })), []);
});

test("search finds lines by VIN, customer name or phone digits, with their container", () => {
  const containers = [
    { id: "S", label: "Box 1", containerNumber: "MSKU1234567", status: "shipped", sailedAt: "2026-10-03" },
    { id: "L", label: "Box 2", status: "loading" },
  ];
  const lines = [
    { id: "a", kind: "car", vinNumber: "1HGCM82633A004352", customerName: "Aissatou Bah", customerPhone: "+1 (646) 555-0100", containerId: "S" },
    { id: "b", kind: "barrels", quantity: 4, customerName: "Mamadou Diallo", customerPhone: "6465550199", containerId: "L" },
    { id: "c", kind: "other", quantity: 1, description: "generator", ownerKind: "stock", containerId: "L", receiverName: "Ousmane Camara", receiverPhone: "+224 620 11 22 33" },
  ];
  const ids = (hits: ReturnType<typeof searchContainerLines>) => hits.map((h) => h.line.id);
  // "Is there anything for Ousmane?" is the port's question; the receiver
  // answers it even on a stock line that names no customer.
  assert.deepEqual(ids(searchContainerLines(lines, containers, "ousmane")), ["c"]);
  assert.deepEqual(ids(searchContainerLines(lines, containers, "620 11")), ["c"]);
  assert.deepEqual(ids(searchContainerLines(lines, containers, "a")), [], "one character is too little");
  assert.deepEqual(ids(searchContainerLines(lines, containers, "4352")), ["a"]);
  assert.deepEqual(ids(searchContainerLines(lines, containers, "1hgcm8")), ["a"], "VIN search is case-insensitive");
  assert.deepEqual(ids(searchContainerLines(lines, containers, "diallo")), ["b"]);
  assert.deepEqual(ids(searchContainerLines(lines, containers, "646 555 01")), ["a", "b"], "phone digits ignore punctuation");
  assert.deepEqual(ids(searchContainerLines(lines, containers, "555-0199")), ["b"]);
  const [hit] = searchContainerLines(lines, containers, "aissatou");
  assert.equal(hit.container?.id, "S");
  assert.equal(hit.status, "shipped");
  assert.equal(hit.sailedAt, "2026-10-03");
  // A line whose container is gone still reports the state stamped on it.
  const orphan = searchContainerLines(
    [{ id: "z", kind: "car", vinNumber: "VIN000ORPHAN", containerId: "gone", containerStatus: "shipped" }],
    containers,
    "orphan",
  );
  assert.equal(orphan[0]?.status, "shipped");
  assert.equal(orphan[0]?.container, undefined);
});

// ---------------------------------------------------------------------------
// What the server said.
// ---------------------------------------------------------------------------

test("a callable failure yields the sentence and the conflicting container", () => {
  const conflict = containerCallableFailure({
    code: "functions/failed-precondition",
    message: CONTAINER_MESSAGES.vin_already_loaded,
    details: { reason: "vin_already_loaded", conflictContainerId: "S" },
  });
  assert.equal(conflict.message, CONTAINER_MESSAGES.vin_already_loaded);
  assert.equal(conflict.conflictContainerId, "S");
  const plain = containerCallableFailure(new Error("Container not found."));
  assert.equal(plain.message, "Container not found.");
  assert.equal(plain.conflictContainerId, "");
  const bare = containerCallableFailure({ details: { reason: "container_empty" } });
  assert.equal(bare.message, CONTAINER_MESSAGES.container_empty);
  assert.equal(containerCallableFailure(null).message, "The change did not save.");
  // Regression: runPanelAction passes its onError the message string, not the
  // error. The server's sentence must survive that, not collapse into the
  // generic fallback.
  assert.equal(
    containerCallableFailure(CONTAINER_MESSAGES.customer_phone_invalid).message,
    CONTAINER_MESSAGES.customer_phone_invalid,
  );
  assert.equal(containerCallableFailure("").message, "The change did not save.");
  assert.equal(containerMessage(["vin_required", "customer_name_required"]), "Enter the VIN. Enter the customer's name.");
});

test("every refusal sentence has a French translation", () => {
  for (const [code, english] of Object.entries(CONTAINER_MESSAGES)) {
    const french = translateValue(english, "fr");
    assert.notEqual(french, english, `no French for ${code}: "${english}"`);
  }
});

// ---------------------------------------------------------------------------
// Picking a car that is already in the lot.
// ---------------------------------------------------------------------------

test("the car form opens with the in-the-lot question unanswered", () => {
  assert.equal(emptyContainerLineDraft.inLot, "");
  assert.equal(emptyContainerLineDraft.parkedCarId, "");
});

test("the pick list is the parked cars not cancelled and not past their end date", () => {
  const now = new Date("2026-09-18T12:00:00Z");
  const rows = [
    { id: "open", vinNumber: "A", status: "reserved" },
    { id: "ends-later", vinNumber: "B", status: "reserved", parkingEndDate: "2026-10-01" },
    { id: "ends-today", vinNumber: "C", status: "reserved", parkingEndDate: "2026-09-18" },
    { id: "left", vinNumber: "D", status: "reserved", parkingEndDate: "2026-09-01" },
    { id: "cancelled", vinNumber: "E", status: "cancelled" },
    { id: "walk-up", vinNumber: "F", source: "business" },
  ];
  assert.deepEqual(
    parkedCarsInLot(rows, now).map((row) => row.id),
    ["open", "ends-later", "ends-today", "walk-up"],
  );
  assert.deepEqual(parkedCarsInLot(undefined as never), []);
});

test("a parked car is offered as its car, VIN and owner, and marked taken from the placement index", () => {
  const placements = buildVinPlacementIndex(
    [{ kind: "car", vinNumber: "1HGCM82633A004352", containerId: "box2" }],
    [{ id: "box2", label: "Box 2", status: "loading" }],
  );
  const known = parkedCarPick(
    {
      id: "p1",
      vinNumber: " 1hgcm-82633a004352 ",
      carMake: "Honda",
      carModel: "Accord",
      carYear: "2003",
      customerName: "Aissatou Bah",
      ownerName: "ignored when customerName is set",
      customerPhone: "+1 646 555 0100",
    },
    placements,
  );
  assert.equal(known.id, "p1");
  assert.equal(known.vin, "1HGCM82633A004352");
  assert.equal(known.car, "2003 Honda Accord");
  assert.equal(known.owner, "Aissatou Bah");
  assert.equal(known.phone, "+1 646 555 0100");
  assert.equal(known.takenBy?.title, "Box 2", "the container holding the car is named");

  const bare = parkedCarPick({ id: "p2", vinNumber: "WBA12345", ownerName: "Mamadou" }, placements);
  assert.equal(bare.car, "Car", "nothing known about the car reads as a car, not a blank");
  assert.equal(bare.owner, "Mamadou", "ownerName stands in when customerName is absent");
  assert.equal(bare.takenBy, undefined);
});

test("the pick list narrows by VIN, owner or make and ignores VIN punctuation", () => {
  const picks = [
    parkedCarPick({ id: "1", vinNumber: "1HGCM82633A004352", carMake: "Honda", carModel: "Accord", carYear: "2003", customerName: "Aissatou Bah" }, new Map()),
    parkedCarPick({ id: "2", vinNumber: "JTDKB20U", carMake: "Toyota", carModel: "Prius", customerName: "Mamadou Diallo" }, new Map()),
  ];
  const ids = (query: string) => filterParkedCarPicks(picks, query).map((p) => p.id);
  assert.deepEqual(ids(""), ["1", "2"]);
  assert.deepEqual(ids("  "), ["1", "2"]);
  assert.deepEqual(ids("1hgcm-826"), ["1"]);
  assert.deepEqual(ids("diallo"), ["2"]);
  assert.deepEqual(ids("toyota"), ["2"]);
  assert.deepEqual(ids("2003"), ["1"]);
  assert.deepEqual(ids("nissan"), []);
});

test("picking a parked car fills the car and the owner and keeps the answer at yes", () => {
  const pick = parkedCarPick(
    { id: "p1", vinNumber: "1HGCM82633A004352", carMake: "Honda", carModel: "Accord", carYear: "2003", customerName: "Aissatou Bah", customerPhone: "+1 646 555 0100" },
    new Map(),
  );
  const typed = { ...emptyContainerLineDraft, inLot: "yes" as const, ownerKind: "stock" as const, customerName: "", customerPhone: "", receiverName: "Mariama" };
  const filled = lineDraftFromParkedCar(typed, pick);
  assert.equal(filled.inLot, "yes");
  assert.equal(filled.parkedCarId, "p1");
  assert.equal(filled.vinNumber, "1HGCM82633A004352");
  assert.equal(filled.carMake, "Honda");
  assert.equal(filled.carModel, "Accord");
  assert.equal(filled.carYear, "2003");
  assert.equal(filled.ownerKind, "customer", "a named owner makes it a customer's line");
  assert.equal(filled.customerName, "Aissatou Bah");
  assert.equal(filled.customerPhone, "+1 646 555 0100");
  assert.deepEqual(validateContainerLineDraft(filled), [], "what a pick fills is enough to save");

  // A record naming nobody leaves the owner fields alone so the form still asks.
  const nameless = parkedCarPick({ id: "p2", vinNumber: "WBA12345" }, new Map());
  const kept = lineDraftFromParkedCar({ ...emptyContainerLineDraft, customerName: "Typed", customerPhone: "555" }, nameless);
  assert.equal(kept.ownerKind, "customer");
  assert.equal(kept.customerName, "Typed");
  assert.equal(kept.customerPhone, "555");
  assert.equal(kept.parkedCarId, "p2");
});

// A booking whose checkout never completed has no car in the yard; the app's
// picker excludes it, and the console must offer the same cars.
test("a pending-payment booking is not a car in the lot", () => {
  const rows = [
    { id: "a", status: "reserved", vinNumber: "1HGCM82633A004352" },
    { id: "b", status: "pending_payment", vinNumber: "2HGCM82633A004352" },
    { id: "c", status: "cancelled", vinNumber: "3HGCM82633A004352" },
  ];
  assert.deepEqual(parkedCarsInLot(rows).map((r) => r.id), ["a"]);
});

// ---------------------------------------------------------------------------
// Phones and WhatsApp switches: the server's `phone`, `isInternationalPhone`,
// `contactPhoneErrors` and `containerLineContacts`, mirrored.
// ---------------------------------------------------------------------------

test("the international pattern is the server's", () => {
  assert.match(serverSource, /const INTERNATIONAL_PHONE = \/\^\\\+\[1-9\]\\d\{7,14\}\$\/;/);
  assert.equal(INTERNATIONAL_PHONE.source, "^\\+[1-9]\\d{7,14}$");
  // The formatting the server strips, character for character.
  assert.match(serverSource, /const PHONE_FORMATTING = \/\[\\s\(\)\.-\]\/g;/);
});

test("a phone is stored with its formatting dropped and the plus kept", () => {
  assert.equal(cleanContainerPhone(" +1 (646) 555-0100 "), "+16465550100");
  assert.equal(cleanContainerPhone("+224.620.00.00.00"), "+224620000000");
  assert.equal(cleanContainerPhone("622 11 22 33"), "622112233", "a local number stays local");
  assert.equal(cleanContainerPhone("call me"), "call me", "not a phone: returned as typed for the validator");
  assert.equal(cleanContainerPhone("12 34"), "12 34", "too short: returned as typed");
  assert.equal(cleanContainerPhone(undefined), "");
});

test("only a + international number can receive WhatsApp", () => {
  assert.equal(isInternationalPhone("+1 646 555 0100"), true);
  assert.equal(isInternationalPhone("+224 620 00 00 00"), true);
  assert.equal(isInternationalPhone("622112233"), false, "local");
  assert.equal(isInternationalPhone("+0123456789"), false, "no country code starts with 0");
  assert.equal(isInternationalPhone("+1234567"), false, "seven digits is not enough");
  assert.equal(isInternationalPhone(""), false);
  assert.equal(contactPhoneReach(""), "empty");
  assert.equal(contactPhoneReach("+16465550100"), "international");
  assert.equal(contactPhoneReach("622 11 22 33"), "local");
  assert.equal(contactPhoneReach("+1646"), "incomplete");
  assert.equal(contactPhoneReach("not a phone"), "incomplete");
});

test("a phone that is there must look like one; a local number is still accepted", () => {
  const barrels = { ...emptyContainerLineDraft, kind: "barrels" as const, quantity: "2", customerName: "Aissatou", receiverName: "Mariama", pieces: [{ ...newPieceDraft("barrel"), price: "150" }] };
  assert.deepEqual(validateContainerLineDraft(barrels), []);
  assert.deepEqual(validateContainerLineDraft({ ...barrels, customerPhone: "622 11 22 33" }), []);
  assert.deepEqual(validateContainerLineDraft({ ...barrels, customerPhone: "+1 646 555 0100" }), []);
  assert.deepEqual(validateContainerLineDraft({ ...barrels, customerPhone: "12345" }), ["customer_phone_invalid"]);
  assert.deepEqual(
    validateContainerLineDraft({ ...barrels, customerPhone: "abc", receiverPhone: "+1 2" }),
    ["customer_phone_invalid", "receiver_phone_invalid"],
  );
  // Stock has no customer phone to check, but its receiver's is checked.
  assert.deepEqual(
    validateContainerLineDraft({ ...barrels, ownerKind: "stock", customerPhone: "abc", receiverPhone: "abc" }),
    ["receiver_phone_invalid"],
  );
});

test("the WhatsApp switches default on and follow the number", () => {
  assert.equal(emptyContainerLineDraft.notifyCustomer, true);
  assert.equal(emptyContainerLineDraft.notifyReceiver, true);
  const base = { ...emptyContainerLineDraft, kind: "barrels" as const, quantity: "1", customerName: "A" };
  const both = containerLinePayload({ ...base, customerPhone: "+16465550100", receiverPhone: "+224620000000" });
  assert.equal(both.notifyCustomer, true);
  assert.equal(both.notifyReceiver, true);
  const off = containerLinePayload({
    ...base,
    customerPhone: "+16465550100",
    receiverPhone: "+224620000000",
    notifyCustomer: false,
    notifyReceiver: false,
  });
  assert.equal(off.notifyCustomer, false);
  assert.equal(off.notifyReceiver, false);
  const noPhones = containerLinePayload(base);
  assert.equal(noPhones.notifyCustomer, false, "forced off without a number, as the server does");
  assert.equal(noPhones.notifyReceiver, false);
});

test("a contacts correction reads the stored line, and a missing switch reads as on", () => {
  const legacy = {
    id: "L1",
    ownerKind: "customer",
    customerName: "Aissatou Bah",
    customerPhone: "6465550100",
    receiverName: "Mariama",
    receiverPhone: "+224620000000",
  };
  const draft = containerLineContactsDraftFromRow(legacy);
  assert.deepEqual(draft, {
    customerName: "Aissatou Bah",
    customerPhone: "6465550100",
    receiverName: "Mariama",
    receiverPhone: "+224620000000",
    notifyCustomer: true,
    notifyReceiver: true,
    customerPhone2: "", receiverPhone2: "", senderIsReceiver: false,
  });
  assert.equal(containerLineContactsDraftFromRow({ notifyCustomer: false }).notifyCustomer, false);
});

test("a contacts correction is validated and shaped like the server's update", () => {
  const customerLine = { id: "L1", ownerKind: "customer" };
  const stockLine = { id: "L2", ownerKind: "stock" };
  const draft = {
    customerName: " Aissatou Bah ",
    customerPhone: "+1 646 555 0100",
    receiverName: " Mariama ",
    receiverPhone: "",
    notifyCustomer: true,
    notifyReceiver: true,
    customerPhone2: "", receiverPhone2: "", senderIsReceiver: false,
  };
  assert.deepEqual(validateContainerLineContactsDraft(draft, customerLine), []);
  // The sender may be taken away; the receiver may not.
  assert.deepEqual(validateContainerLineContactsDraft({ ...draft, customerName: "" }, customerLine), []);
  assert.deepEqual(
    validateContainerLineContactsDraft({ ...draft, receiverName: " " }, customerLine),
    ["receiver_name_required"],
  );
  assert.deepEqual(
    validateContainerLineContactsDraft({ ...draft, customerName: "", receiverPhone: "x" }, stockLine),
    ["receiver_phone_invalid"],
    "stock names no customer",
  );
  assert.deepEqual(containerLineContactsPayload(draft, customerLine), {
    customerName: "Aissatou Bah",
    customerPhone: "+16465550100",
    receiverName: "Mariama",
    receiverPhone: "",
    notifyCustomer: true,
    notifyReceiver: false,
    customerPhone2: "", receiverPhone2: "", senderIsReceiver: false,
  });
  assert.deepEqual(updateContainerLineContactsRequest("biz", customerLine, draft), {
    businessId: "biz",
    lineId: "L1",
    contacts: containerLineContactsPayload(draft, customerLine),
  });
  const stock = containerLineContactsPayload({ ...draft, receiverPhone: "+224 620 00 00 00" }, stockLine);
  assert.equal(stock.customerName, "");
  assert.equal(stock.customerPhone, "");
  assert.equal(stock.notifyCustomer, false);
  assert.equal(stock.notifyReceiver, true);
});

test("a stored line opens the add-line form pre-filled for editing", () => {
  const car = {
    id: "L1", containerId: "C1", kind: "car", vinNumber: "1hgcm82633a004352",
    carMake: "Honda", carModel: "Accord", carYear: "2003", quantity: 1,
    ownerKind: "customer", customerName: "Fatou", customerPhone: "+16465550100",
    receiverName: "Mariama", receiverPhone: "+224620000000",
    notifyCustomer: false, notifyReceiver: true, trackingCode: "CL-K7M4P2",
  };
  const { pieces: carPieces, ...draft } = containerLineDraftFromRow(car);
  assert.equal(carPieces.length, 1, "a car keeps a blank piece ready, should it become pieces");
  assert.deepEqual(draft, {
    kind: "car",
    // The typed-VIN branch, so the car fields show at once.
    inLot: "no",
    parkedCarId: "",
    vinNumber: "1HGCM82633A004352",
    carMake: "Honda",
    carModel: "Accord",
    carYear: "2003",
    quantity: "",
    description: "",
    ownerKind: "customer",
    customerName: "Fatou",
    customerPhone: "+16465550100",
    receiverName: "Mariama",
    receiverPhone: "+224620000000",
    notifyCustomer: false,
    notifyReceiver: true,
    customerPhone2: "", receiverPhone2: "", senderIsReceiver: false,
    pickupFee: null,
  });
  assert.deepEqual(validateContainerLineDraft({ ...draft, pieces: carPieces }), []);
  // Saved unchanged, the request is the line as stored: nothing to change.
  const request = updateContainerLineRequest("biz", car, { ...draft, pieces: carPieces });
  assert.equal(request.lineId, "L1");
  assert.equal(request.containerId, "C1");
  assert.equal(request.businessId, "biz");
  assert.deepEqual(request.line, {
    kind: "car",
    vinNumber: "1HGCM82633A004352",
    carMake: "Honda",
    carModel: "Accord",
    carYear: "2003",
    quantity: 1,
    description: "",
    ownerKind: "customer",
    customerName: "Fatou",
    customerPhone: "+16465550100",
    receiverName: "Mariama",
    receiverPhone: "+224620000000",
    notifyCustomer: false,
    notifyReceiver: true,
    customerPhone2: "", receiverPhone2: "", senderIsReceiver: false,
  });
  assert.ok(!("trackingCode" in request.line), "the code is never sent");

  const barrels = containerLineDraftFromRow({ kind: "barrels", quantity: 3, ownerKind: "stock", customerName: "ghost", receiverPhone: "" });
  assert.equal(barrels.quantity, "3");
  assert.equal(barrels.inLot, "");
  assert.equal(barrels.ownerKind, "stock");
  assert.equal(barrels.customerName, "");
  // No number yet: the switch starts on, as on a new line.
  assert.equal(barrels.notifyReceiver, true);
  const other = containerLineDraftFromRow({ kind: "other", quantity: 2, description: "Tires", ownerKind: "customer", customerName: "Awa" });
  assert.equal(other.description, "Tires");
  assert.equal(other.quantity, "2");
  // A legacy line opens as its pieces: 2 "Tires", ids p1 and p2, on one row ("How many" 2).
  assert.deepEqual(other.pieces.map((p) => [p.id, p.moreIds, p.count, p.kind, p.description]), [["p1", ["p2"], "2", "other", "Tires"]]);
  assert.deepEqual(barrels.pieces.map((p) => p.count), ["3"]);
  assert.deepEqual(containerLinePayload(other), containerLinePayload({ ...emptyContainerLineDraft, ...other }));
  // Saved without touching its pieces, a legacy line keeps its old form;
  // changed pieces are written as pieces, ids kept.
  const legacyRow = { id: "L2", kind: "other", quantity: 2, description: "Tires", ownerKind: "customer", customerName: "Awa" };
  const kept = editedLinePayload(legacyRow, { ...other, receiverName: "Moussa" });
  assert.equal("pieces" in kept, false);
  assert.equal(kept.quantity, 2);
  assert.equal(kept.description, "Tires");
  assert.equal(kept.receiverName, "Moussa");
  const grown = editedLinePayload(legacyRow, { ...other, pieces: [...other.pieces, { ...newPieceDraft("barrel") }] });
  assert.deepEqual(grown.pieces?.map((p) => p.id), ["p1", "p2", ""]);
  // A line with pieces always sends them.
  const pieced = { id: "L3", kind: "other", ownerKind: "stock", pieces: [{ id: "p1", kind: "box", description: "TV", sizeIn: null, priceCents: 2000 }] };
  assert.deepEqual(updateContainerLineRequest("biz", pieced, containerLineDraftFromRow(pieced)).line.pieces, [
    { id: "p1", kind: "box", description: "TV", sizeIn: null, priceCents: 2000 },
  ]);
  // An unknown kind falls back to a car rather than an impossible form.
  assert.equal(containerLineDraftFromRow({}).kind, "car");
});

test("the list says who gets WhatsApp updates and which number needs a country code", () => {
  assert.deepEqual(
    containerLineWhatsApp({ ownerKind: "customer", customerPhone: "+16465550100", receiverPhone: "+224620000000" }),
    { customer: "on", receiver: "on" },
  );
  assert.deepEqual(
    containerLineWhatsApp({ ownerKind: "customer", customerPhone: "6465550100", notifyCustomer: true, receiverPhone: "+224620000000", notifyReceiver: false }),
    { customer: "needs_code", receiver: "off" },
  );
  assert.deepEqual(
    containerLineWhatsApp({ ownerKind: "stock", customerPhone: "+16465550100" }),
    { customer: "none", receiver: "none" },
  );
  assert.deepEqual(containerLineWhatsAppText({ customer: "on", receiver: "on" }), {
    summary: "WhatsApp updates: customer and receiver",
    warnings: [],
  });
  assert.equal(containerLineWhatsAppText({ customer: "on", receiver: "off" }).summary, "WhatsApp updates: customer");
  assert.equal(containerLineWhatsAppText({ customer: "none", receiver: "on" }).summary, "WhatsApp updates: receiver");
  assert.deepEqual(containerLineWhatsAppText({ customer: "needs_code", receiver: "needs_code" }), {
    summary: "No WhatsApp updates",
    warnings: ["Customer's phone needs a country code", "Receiver's phone needs a country code"],
  });
});

test("every WhatsApp sentence the list shows has French", () => {
  const sentences = [
    "WhatsApp updates: customer and receiver",
    "WhatsApp updates: customer",
    "WhatsApp updates: receiver",
    "No WhatsApp updates",
    "Customer's phone needs a country code",
    "Receiver's phone needs a country code",
  ];
  for (const english of sentences) {
    const french = translateValue(english, "fr");
    assert.notEqual(french, english, `no French for "${english}"`);
    assert.equal(translateValue(french, "en"), english, `"${english}" does not round-trip`);
  }
});

test("the phone pickers open on the business's country and the container's destination", () => {
  assert.equal(phoneCountryForBusiness({ country: "United States" }), "US");
  assert.equal(phoneCountryForBusiness({ country: "Guinea" }), "GN");
  assert.equal(phoneCountryForBusiness({ countryCode: "sn" }), "SN");
  assert.equal(phoneCountryForBusiness({}), "US");
  assert.equal(phoneCountryForBusiness(null), "US");
  assert.equal(phoneCountryForBusiness({ country: "Atlantis" }), "US");
  // destinationCountryId is a catalog slug, not an ISO code.
  assert.equal(phoneCountryForDestination({ destinationCountryId: "guinea" }), "GN");
  assert.equal(phoneCountryForDestination({ destinationCountryId: "senegal", destinationCountryName: "Senegal" }), "SN");
  assert.equal(phoneCountryForDestination({ destinationCountryId: "", destinationCountryName: "Mali" }), "ML");
  assert.equal(phoneCountryForDestination({}, "GN"), "GN", "no destination yet: the fallback");
  assert.equal(phoneCountryForDestination({ destinationCountryId: "nowhere_land" }, "US"), "US");
  // A business destination document whose id is not a catalog slug.
  const own = [{ id: "dest_8f2k", name: "Guinée", code: "GN" }];
  assert.equal(phoneCountryForDestination({ destinationCountryId: "dest_8f2k", destinationCountryName: "Guinée" }, "US", own), "GN");
  assert.equal(phoneCountryForDestination({ destinationCountryId: "dest_8f2k" }, "US", []), "US");
});

test("search finds a line by its tracking code, with or without the dash", () => {
  const lines = [
    { id: "a", containerId: "C", kind: "barrels", quantity: 2, customerName: "X", trackingCode: "CL-K7M4P2" },
    { id: "b", containerId: "C", kind: "barrels", quantity: 1, customerName: "Y" },
  ];
  const containers = [{ id: "C", status: "shipped" }];
  assert.deepEqual(searchContainerLines(lines, containers, "cl-k7m4p2").map((h) => h.line.id), ["a"]);
  assert.deepEqual(searchContainerLines(lines, containers, "K7M4").map((h) => h.line.id), ["a"]);
});

// ---------------------------------------------------------------------------
// Package labels: the callable request and the remembered choice.
// ---------------------------------------------------------------------------

test("a labels request asks for view \"labels\" with the format and count, for the whole container", () => {
  assert.deepEqual(
    containerLabelsRequest(" biz1 ", "ctn1", { format: "thermal", copies: 1 }),
    { businessId: "biz1", containerId: "ctn1", view: "labels", format: "thermal", copies: 1 },
  );
  // No lineId key at all for the whole box, not an empty one.
  assert.equal("lineId" in containerLabelsRequest("biz1", "ctn1", DEFAULT_CONTAINER_LABEL_CHOICE, ""), false);
});

test("a line's labels carry its lineId so the server prints only that line", () => {
  assert.deepEqual(
    containerLabelsRequest("biz1", "ctn1", { format: "sheet", copies: 2 }, "line9"),
    { businessId: "biz1", containerId: "ctn1", view: "labels", format: "sheet", copies: 2, lineId: "line9" },
  );
});

test("a label choice normalizes the way the server does: sheet unless thermal, two unless one", () => {
  assert.deepEqual(DEFAULT_CONTAINER_LABEL_CHOICE, { format: "sheet", copies: 2 });
  assert.deepEqual(containerLabelChoice({ format: "thermal", copies: 1 }), { format: "thermal", copies: 1 });
  assert.deepEqual(containerLabelChoice({ format: "a4", copies: 7 }), { format: "sheet", copies: 2 });
  assert.deepEqual(containerLabelChoice('{"format":"thermal","copies":"1"}'), { format: "thermal", copies: 1 });
  assert.deepEqual(containerLabelChoice("not json"), { format: "sheet", copies: 2 });
  assert.deepEqual(containerLabelChoice(null), { format: "sheet", copies: 2 });
  // A tampered stored value never reaches the server as anything else.
  assert.deepEqual(
    containerLabelsRequest("b", "c", { format: "x", copies: 3 } as never),
    { businessId: "b", containerId: "c", view: "labels", format: "sheet", copies: 2 },
  );
});

test("the last label choice is remembered per browser and survives blocked storage", () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  };
  assert.deepEqual(readContainerLabelChoice(storage), { format: "sheet", copies: 2 });
  writeContainerLabelChoice(storage, { format: "thermal", copies: 1 });
  assert.equal(store.get(CONTAINER_LABEL_CHOICE_KEY), '{"format":"thermal","copies":1}');
  assert.deepEqual(readContainerLabelChoice(storage), { format: "thermal", copies: 1 });

  const blocked = {
    getItem: () => { throw new Error("SecurityError"); },
    setItem: () => { throw new Error("QuotaExceededError"); },
  };
  assert.deepEqual(readContainerLabelChoice(blocked), { format: "sheet", copies: 2 });
  assert.doesNotThrow(() => writeContainerLabelChoice(blocked, { format: "thermal", copies: 1 }));
  assert.deepEqual(readContainerLabelChoice(null), { format: "sheet", copies: 2 });
  // The default is a copy: changing what one caller got never changes the next.
  const first = readContainerLabelChoice(null);
  first.copies = 1;
  assert.deepEqual(readContainerLabelChoice(null), { format: "sheet", copies: 2 });
});

test("the label request mirrors what the server's callable and label page read", () => {
  const labels = readFileSync(new URL("../../../my_flutter_app/functions/container_labels.js", import.meta.url), "utf8");
  const index = readFileSync(new URL("../../../my_flutter_app/functions/index.js", import.meta.url), "utf8");
  assert.match(labels, /=== "thermal" \? "thermal" : "sheet"/);
  assert.match(labels, /Number\(value\) === 1 \? 1 : LABELS_PER_PACKAGE/);
  const callable = index.slice(index.indexOf("exports.getContainerDocumentUrl"));
  assert.match(callable, /String\(data\.view \|\| ""\) !== "labels"/);
  assert.match(callable, /labelFormat\(data\.format\)/);
  assert.match(callable, /labelCopies\(data\.copies\)/);
  assert.match(callable, /const lineId = String\(data\.lineId \|\| ""\);/);
});

// ---------------------------------------------------------------------------
// Waiting packages: a line with no container yet.
// ---------------------------------------------------------------------------

test("a waiting package is a line with no container and the waiting state", () => {
  assert.equal(WAITING_STATUS, "waiting");
  assert.equal(containerLineIsWaiting({ containerId: "", containerStatus: "waiting" }), true);
  assert.equal(containerLineIsWaiting({ containerId: "box1", containerStatus: "loading" }), false);
  // The state is not a container's: nothing may ship "waiting".
  assert.deepEqual([...CONTAINER_STATUSES], ["loading", "shipped", "arrived"]);
  assert.equal(LINE_STAGE_LABELS.waiting, "Waiting list");
  assert.equal(LINE_STAGE_LABELS.loading, "Loading");
  assert.equal(LINE_STAGE_TONES.waiting, "muted");
  assert.equal(MAX_ASSIGN_LINES, 100);
});

test("a stored line reads with the waiting-package fields defaulted for older lines", () => {
  const older = containerLineFromRow({ id: "l1", kind: "barrels", quantity: 3, containerId: "box1", containerStatus: "loading" });
  assert.equal(older.priceCents, null);
  assert.equal(older.paidCents, 0);
  assert.equal(older.payOnArrival, false);
  assert.equal(older.lengthIn, null);
  assert.equal(older.destinationCountryId, "");
  const waiting = containerLineFromRow({
    id: "l2", businessId: "biz", kind: "other", description: "tires", quantity: 4,
    containerId: "", containerStatus: "waiting",
    destinationCountryId: "guinea", destinationCountryName: "Guinea",
    lengthIn: 40, widthIn: "30", heightIn: 20.5,
    priceCents: 4550, paidCents: 1000, payOnArrival: true, trackingCode: "CL-K7M4P2",
  });
  assert.equal(waiting.containerStatus, "waiting");
  assert.equal(waiting.containerId, "");
  assert.deepEqual([waiting.lengthIn, waiting.widthIn, waiting.heightIn], [40, 30, 20.5]);
  assert.equal(waiting.priceCents, 4550);
  assert.equal(waiting.paidCents, 1000);
  assert.equal(waiting.payOnArrival, true);
  assert.equal(waiting.destinationCountryId, "guinea");
  // Rubbish never becomes a size or a price.
  const bad = containerLineFromRow({ lengthIn: -4, widthIn: "abc", priceCents: -1, paidCents: "x", payOnArrival: "yes" });
  assert.deepEqual([bad.lengthIn, bad.widthIn, bad.priceCents, bad.paidCents, bad.payOnArrival], [null, null, null, 0, false]);
});

test("search finds waiting packages and says they are waiting rather than on a container", () => {
  const waiting = [
    { id: "w1", kind: "barrels", quantity: 2, customerName: "Fatou Diallo", customerPhone: "+12075550101", receiverPhone: "+224620111222", trackingCode: "CL-W7M4P2", containerId: "", containerStatus: "waiting" },
  ];
  const onBox = [
    { id: "b1", kind: "barrels", quantity: 1, customerName: "Fatou Camara", containerId: "box1", containerStatus: "loading" },
  ];
  const containers = [{ id: "box1", status: "loading" }];
  const hits = searchContainerLines([...onBox, ...waiting], containers, "fatou");
  assert.deepEqual(hits.map((h) => [h.line.id, h.status, h.waiting]), [["b1", "loading", false], ["w1", "waiting", true]]);
  assert.equal(hits[1].container, undefined);
  // By phone (either person's), and by the code on the label.
  assert.deepEqual(searchContainerLines(waiting, [], "207 555 0101").map((h) => h.line.id), ["w1"]);
  assert.deepEqual(searchContainerLines(waiting, [], "620 111").map((h) => h.line.id), ["w1"]);
  assert.deepEqual(searchContainerLines(waiting, [], "cl-w7m4").map((h) => h.line.id), ["w1"]);
});

test("labels for waiting packages are asked for by line id, with no container", () => {
  assert.deepEqual(
    containerLabelsRequest("biz1", "", { format: "sheet", copies: 2 }, "w1"),
    { businessId: "biz1", view: "labels", format: "sheet", copies: 2, lineIds: ["w1"] },
  );
  assert.deepEqual(
    containerLabelsRequest("biz1", "", { format: "thermal", copies: 1 }, [" w1 ", "w2", ""]),
    { businessId: "biz1", view: "labels", format: "thermal", copies: 1, lineIds: ["w1", "w2"] },
  );
  // With a container the request is unchanged (a single lineId, no lineIds).
  const withBox = containerLabelsRequest("biz1", "ctn1", DEFAULT_CONTAINER_LABEL_CHOICE, "w1");
  assert.equal("lineIds" in withBox, false);
  assert.equal((withBox as { lineId?: string }).lineId, "w1");
});

test("a destination mismatch names the packages that did not fit", () => {
  const failure = containerCallableFailure({
    code: "functions/failed-precondition",
    message: CONTAINER_MESSAGES.destination_mismatch,
    details: { reason: "destination_mismatch", lineIds: ["w1", " w2 "] },
  });
  assert.equal(failure.message, CONTAINER_MESSAGES.destination_mismatch);
  assert.deepEqual(failure.offendingLineIds, ["w1", "w2"]);
  // Another refusal never claims offending packages.
  assert.deepEqual(containerCallableFailure({ details: { reason: "line_not_waiting", lineIds: ["w1"] } }).offendingLineIds, []);
  // With no server sentence the reason's own is shown.
  assert.equal(containerCallableFailure({ details: { reason: "payment_exceeds_balance" } }).message, CONTAINER_MESSAGES.payment_exceeds_balance);
  assert.deepEqual(containerCallableFailure(null).offendingLineIds, []);
  // A car held by a waiting package has no container to jump to.
  const held = containerCallableFailure({
    message: CONTAINER_MESSAGES.vin_already_waiting,
    details: { reason: "vin_already_loaded", conflictContainerId: "waiting", conflictWaiting: true },
  });
  assert.equal(held.message, CONTAINER_MESSAGES.vin_already_waiting);
  assert.equal(held.conflictContainerId, "");
  assert.equal(held.conflictWaiting, true);
  assert.equal(containerCallableFailure({ details: { reason: "vin_already_loaded", conflictContainerId: "S" } }).conflictWaiting, false);
});

// ---------------------------------------------------------------------------
// Owner, 2026-10-21: the sender is optional, the receiver required, and
// "Sender is the receiver" stores one person on both sides.
// ---------------------------------------------------------------------------

test("sender is the receiver stores the receiver as the sender, off by default", () => {
  assert.equal(emptyContainerLineDraft.senderIsReceiver, false);
  const draft = {
    ...emptyContainerLineDraft,
    kind: "barrels" as const,
    pieces: [{ ...newPieceDraft("barrel"), price: "150" }],
    customerName: "stale",
    customerPhone: "not a phone",
    receiverName: " Mariama Bah ",
    receiverPhone: "+224 620 00 00 00",
    senderIsReceiver: true,
  };
  // The hidden sender fields are not checked: the receiver's are.
  assert.deepEqual(validateContainerLineDraft(draft), []);
  const payload = containerLinePayload(draft);
  assert.equal(payload.senderIsReceiver, true);
  assert.equal(payload.customerName, "Mariama Bah");
  assert.equal(payload.customerPhone, "+224620000000");
  assert.equal(payload.notifyCustomer, true);
  assert.equal(containerLinePayload({ ...draft, notifyReceiver: false }).notifyCustomer, false, "one person, one switch");
  // Never on stock.
  assert.equal(containerLinePayload({ ...draft, ownerKind: "stock" }).senderIsReceiver, false);
  // Ticking or unticking empties the sender's own fields.
  const ticked = withSenderIsReceiver({ ...draft, senderIsReceiver: false, customerName: "Fatou", customerPhone: "+1" }, true);
  assert.equal(ticked.senderIsReceiver, true);
  assert.equal(ticked.customerName, "");
  assert.equal(withSenderIsReceiver(ticked, false).customerPhone, "");
});

test("a stored line with sender is the receiver opens ticked, its sender fields blank", () => {
  const row = {
    id: "L9", kind: "barrels", quantity: 1, ownerKind: "customer",
    customerName: "Mariama", customerPhone: "+224620000000",
    receiverName: "Mariama", receiverPhone: "+224620000000",
    notifyCustomer: true, notifyReceiver: true, customerPhone2: "", receiverPhone2: "", senderIsReceiver: true,
  };
  const draft = containerLineDraftFromRow(row);
  assert.equal(draft.senderIsReceiver, true);
  assert.equal(draft.customerName, "");
  assert.equal(draft.customerPhone, "");
  // Saved as it opened, nothing about its people changed.
  assert.equal(lineContactsEdited(row, draft), false);
  const contacts = containerLineContactsDraftFromRow(row);
  assert.equal(contacts.senderIsReceiver, true);
  assert.equal(contacts.customerName, "");
  assert.deepEqual(containerLineContactsPayload(contacts, row), {
    customerName: "Mariama", customerPhone: "+224620000000",
    receiverName: "Mariama", receiverPhone: "+224620000000",
    notifyCustomer: true, notifyReceiver: true, customerPhone2: "", receiverPhone2: "", senderIsReceiver: true,
  });
  assert.equal(containerLineFromRow(row).senderIsReceiver, true);
});

test("an old line with no receiver takes an edit that leaves its people alone", () => {
  const old = {
    id: "L3", containerId: "C1", kind: "car", vinNumber: "1HGCM82633A004352",
    ownerKind: "customer", customerName: "Fatou", customerPhone: "+16465550100",
    receiverName: "", receiverPhone: "",
  };
  const draft = containerLineDraftFromRow(old);
  assert.deepEqual(validateContainerLineDraft({ ...draft, carMake: "Toyota" }, old), []);
  assert.deepEqual(validateContainerLineDraft({ ...draft, customerPhone: "+16465550199" }, old), ["receiver_name_required"]);
  assert.deepEqual(validateContainerLineDraft({ ...draft, carMake: "Toyota" }), ["receiver_name_required"], "a new line always names its receiver");
  const contacts = containerLineContactsDraftFromRow(old);
  assert.deepEqual(validateContainerLineContactsDraft(contacts, old), []);
  assert.deepEqual(validateContainerLineContactsDraft({ ...contacts, customerName: "Fatou B" }, old), ["receiver_name_required"]);
});

test("with no sender the receiver is the customer, name and phone from one person", () => {
  const line = { ownerKind: "customer", customerName: "", customerPhone: "", receiverName: "Mariama", receiverPhone: "+224620000000" };
  assert.deepEqual(lineCustomer(line), { name: "Mariama", phone: "+224620000000" });
  assert.equal(lineCustomerName(line), "Mariama");
  assert.equal(lineCustomerPhone(line), "+224620000000");
  assert.equal(lineCustomerIsReceiver(line), true);
  assert.deepEqual(lineCustomer({ ...line, customerName: "Fatou" }), { name: "Fatou", phone: "" });
  assert.equal(lineCustomerIsReceiver({ ...line, customerName: "Fatou" }), false);
  assert.deepEqual(lineCustomer({ ...line, customerPhone: "+16465550100" }), { name: "", phone: "+16465550100" });
  assert.equal(lineCustomerIsReceiver({ ...line, customerName: "Mariama", senderIsReceiver: true }), true);
  assert.deepEqual(lineCustomer({ ...line, ownerKind: "stock" }), { name: "", phone: "" });
  assert.equal(lineCustomerIsReceiver({ ...line, ownerKind: "stock" }), false);
});

// ---------------------------------------------------------------------------
// Air shipments (docs/AIR_PACKAGES.md): a container marked air, named by its
// waybill, with no container number and no shipping line.
// ---------------------------------------------------------------------------

test("a container is sea unless marked air, and is called a Shipment when it flies", () => {
  assert.equal(shipModeOf(undefined), "sea");
  assert.equal(shipModeOf("AIR"), "air");
  assert.equal(isAirContainer({ shipMode: "air" }), true);
  assert.equal(isAirContainer({}), false);
  assert.equal(containerKindWord({ shipMode: "air" }), "Shipment");
  assert.equal(containerKindWord({}), "Container");
  assert.equal(containerKindWord({ shipMode: "air" }, "fr"), "Envoi");
  assert.equal(containerKindWord({}, "fr"), "Conteneur");
  assert.match(serverSource, /const AIR_WAYBILL = \/\^\[A-Z0-9-\]\{6,20\}\$\/;/);
  assert.equal(AIR_WAYBILL.source, "^[A-Z0-9-]{6,20}$");
});

test("an air shipment needs a waybill or a name; the waybill is 6-20 letters, digits or dashes", () => {
  const air = { ...emptyContainerDraft, shipMode: "air" as const };
  assert.deepEqual(validateContainerDraft(air), ["container_label_required"]);
  assert.deepEqual(validateContainerDraft({ ...air, airWaybill: "176-12345678" }), []);
  assert.deepEqual(validateContainerDraft({ ...air, airWaybill: "176 1234 5678" }), [], "spaces people type are dropped");
  assert.deepEqual(validateContainerDraft({ ...air, label: "Flight Friday" }), []);
  assert.deepEqual(validateContainerDraft({ ...air, label: "Flight Friday", airWaybill: "12" }), ["air_waybill_invalid"]);
  assert.deepEqual(validateContainerDraft({ ...air, airWaybill: "176/12345678" }), ["air_waybill_invalid"]);
  // A container number typed before switching to air is ignored, never checked.
  assert.deepEqual(validateContainerDraft({ ...air, label: "F", containerNumber: "BAD" }), []);
  assert.equal(containerMessage(["air_waybill_invalid"]), "An air waybill is 6 to 20 letters, digits or dashes, like 176-12345678.");
  assert.equal(airWaybillOf(" 176 1234 5678 "), "17612345678");
  assert.equal(airWaybillOf("ab-123456"), "AB-123456");
});

test("the payload carries the mode: a flight sends its waybill and airline, no number or line; a box the reverse", () => {
  const flight = containerPayload({
    ...emptyContainerDraft,
    shipMode: "air",
    label: "Friday flight",
    containerNumber: "MSKU1234567",
    airWaybill: " 176-1234 5678 ",
    airline: "  Air France  ",
    carrierScac: "MSCU",
  });
  assert.equal(flight.shipMode, "air");
  assert.equal(flight.airWaybill, "176-12345678");
  assert.equal(flight.airline, "Air France");
  assert.equal(flight.containerNumber, "");
  assert.equal(flight.carrierScac, "");
  const box = containerPayload({ ...emptyContainerDraft, containerNumber: "msku1234567", airWaybill: "176-12345678", airline: "AF" });
  assert.equal(box.shipMode, "sea");
  assert.equal(box.containerNumber, "MSKU1234567");
  assert.equal(box.airWaybill, "");
  assert.equal(box.airline, "");
});

test("a stored flight round-trips into the form and is titled by its waybill", () => {
  const row = { shipMode: "air", airWaybill: "176-12345678", airline: "Air France", label: "Friday", containerNumber: "", status: "loading" };
  const draft = containerDraftFromRow(row);
  assert.equal(draft.shipMode, "air");
  assert.equal(draft.airWaybill, "176-12345678");
  assert.equal(draft.airline, "Air France");
  assert.equal(containerTitle(row), "176-12345678");
  assert.equal(containerTitle({ shipMode: "air", label: "Friday" }), "Friday");
  assert.equal(containerTitle({ shipMode: "air" }), "Shipment");
  // Never on the ocean feed: nothing to choose, however the number reads.
  assert.equal(containerCarrierNeedsChoice({ ...row, containerNumber: "TCKU6418832", carrierTrackingError: "carrier_unknown", carrierTrackingFailedFor: "TCKU6418832" }), false);
});

test("a customer's package line needs every piece priced and the pieces over $0; stock and cars are exempt", () => {
  const base = { ...emptyContainerLineDraft, kind: "barrels" as const, receiverName: "Mariama", ownerKind: "customer" as const };
  const barrel = (price: string) => ({ ...newPieceDraft("barrel"), price });
  assert.deepEqual(validateContainerLineDraft({ ...base, pieces: [barrel("150")] }), []);
  assert.deepEqual(validateContainerLineDraft({ ...base, pieces: [barrel("")] }), ["piece_price_required"]);
  assert.deepEqual(validateContainerLineDraft({ ...base, pieces: [barrel("150"), barrel("")] }), ["piece_price_required"]);
  assert.deepEqual(validateContainerLineDraft({ ...base, pieces: [barrel("150"), barrel("0")] }), [], "$0 on a piece is a price");
  assert.deepEqual(validateContainerLineDraft({ ...base, pieces: [barrel("0"), barrel("0")] }), ["package_price_required"]);
  assert.deepEqual(validateContainerLineDraft({ ...base, pieces: [barrel("x"), barrel("")] }), ["piece_price_invalid"]);
  // A pickup fee is not a package price.
  assert.deepEqual(validateContainerLineDraft({ ...base, pickupFee: "25", pieces: [barrel("0")] }), ["package_price_required"]);
  // The business's own stock sells nothing, and a car is priced elsewhere.
  assert.deepEqual(validateContainerLineDraft({ ...base, ownerKind: "stock", pieces: [barrel("")] }), []);
  assert.deepEqual(validateContainerLineDraft({ ...emptyContainerLineDraft, vinNumber: "1HGCM82633A004352", receiverName: "Mariama" }), []);
  // The server's own messages, in both languages.
  assert.equal(CONTAINER_MESSAGES.piece_price_required, "Enter a price for every piece.");
  assert.equal(CONTAINER_MESSAGES.package_price_required, "Enter the package's price: more than $0.");
  assert.equal(containerMessage(["piece_price_required"]), "Enter a price for every piece.");
  assert.equal(translateValue(CONTAINER_MESSAGES.piece_price_required, "fr"), "Indiquez un prix pour chaque colis.");
  assert.equal(translateValue(CONTAINER_MESSAGES.package_price_required, "fr"), "Indiquez le prix du colis : plus de 0 $.");
});

// Owner, 2026-12-01: "the option to add additional number for both the sender
// and the receiver ... just going to be optional". Kept for staff; never messaged.
test("another number for each person is optional, cleaned, checked, and never messaged", () => {
  const draft = {
    ...emptyContainerLineDraft,
    kind: "barrels" as const,
    pieces: [{ ...emptyContainerLineDraft.pieces[0], kind: "barrel" as const, price: "100" }],
    customerName: "Fatou",
    customerPhone: "+16465550100",
    receiverName: "Mariama",
    receiverPhone: "+224620000000",
  };
  assert.deepEqual(validateContainerLineDraft(draft), []);
  const payload = containerLinePayload({ ...draft, customerPhone2: "+1 (718) 555-0101", receiverPhone2: "+224 621 00 00 01" });
  assert.equal(payload.customerPhone2, "+17185550101");
  assert.equal(payload.receiverPhone2, "+224621000001");
  assert.equal(containerLinePayload(draft).customerPhone2, "");
  assert.deepEqual(validateContainerLineDraft({ ...draft, customerPhone2: "call me", receiverPhone2: "12" }), [
    "customer_phone2_invalid",
    "receiver_phone2_invalid",
  ]);
  // One person on both sides has one other number; a WhatsApp switch never follows it.
  const same = containerLinePayload({ ...draft, senderIsReceiver: true, customerPhone2: "junk", receiverPhone2: "+224621000001" });
  assert.equal(same.customerPhone2, "+224621000001");
  assert.equal(containerLinePayload({ ...draft, customerPhone: "", customerPhone2: "+17185550101" }).notifyCustomer, false);
  for (const code of ["customer_phone2_invalid", "receiver_phone2_invalid"] as const) {
    assert.ok(CONTAINER_MESSAGES[code], code);
  }
  assert.equal(joinPhones("+16465550100", "", "+17185550101"), "+16465550100 · +17185550101");
  assert.equal(joinPhones("", undefined), "");
});

test("the other numbers come back into the edit forms and the contacts form", () => {
  const row = { id: "l1", ownerKind: "customer", kind: "barrels", customerPhone2: "+17185550101", receiverPhone2: "+224621000001", customerPhone: "+16465550100", receiverName: "M", receiverPhone: "+224620000000" };
  assert.equal(containerLineDraftFromRow(row).customerPhone2, "+17185550101");
  assert.equal(containerLineContactsDraftFromRow(row).receiverPhone2, "+224621000001");
  assert.equal(containerLineFromRow(row).customerPhone2, "+17185550101");
});
