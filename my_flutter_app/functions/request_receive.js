"use strict";

/**
 * The one containerLines line a package request becomes when staff tap
 * "Received" (docs/PACKAGE_REQUESTS.md §7 "Line fields", §8.6
 * receivePackageRequest).
 *
 * The line is built by the counter's own writer (`containerLineRecord` in
 * pieces mode, which runs `piecesLineFields` from line_pieces.js) and gets
 * the same receipt fields as a counter registration (`lineReceiptFields`),
 * so a received request and a counter line holding the same pieces are the
 * same document: pieces normalised, the denormalised counts, the
 * `kind`/`quantity`/`description` summary old apps read, `priceCents` the
 * sum of the pieces plus the line's own `pickupFeeCents` (a collected
 * request's fee, never spread into the pieces), `rootLineId` its own id,
 * `partIndex` 1. Labels ("1 of
 * N"), splitting across containers and monthly volume then treat it like
 * any other line. Only `source` ("request" / "card_order") and `requestId`
 * say where it came from.
 *
 * Pure: no Firestore. index.js reads the request and writes the result in
 * one transaction.
 */

const {containerLineRecord, lineReceiptFields, LINE_STATUS_WAITING} =
  require("./container_manifest");
const {
  CAR_PIECE_KIND,
  lineTotalCents,
  normalizePieces,
  pickupFeeErrors,
  pickupFeeOf,
  pieceErrors,
  piecePriceOf,
  piecePriceRequiredErrors,
} = require("./line_pieces");

const estimateDisplay = require("./estimate_display");
const toUsRoute = require("./to_us_route");

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);
const asRow = (value) => value && typeof value === "object" ? value : {};

// The fields Received adds on top of a waiting line's contacts and price.
// Listed so a test can check nothing is missing.
// (A collected request's line also gets `pickupFeeCents`.)
const REQUEST_LINE_FIELDS = Object.freeze([
  "pieces", "pieceCount", "barrelPieces", "packagePieces", "carPieces",
  "source", "requestId", "receivedAt", "rootLineId", "partIndex",
]);

// What a car line made from a request piece carries on top of any car line
// (docs/ONE_DOOR.md section 5): which request piece it is, whether it runs,
// how the customer wants it moved.
const REQUEST_CAR_LINE_FIELDS = Object.freeze([
  "requestPieceId", "carRuns", "carTransport",
]);

// A VIN the counter accepts (container_manifest.js MIN_VIN / MAX_VIN: six to
// seventeen characters; the same rule as a car staff add by hand).
const MIN_CAR_VIN = 6;
const MAX_CAR_VIN = 17;

// The request's own cap (§4 "max 20 pieces per request"); the load that
// arrives is held to it too.
const MAX_RECEIVE_PIECES = 20;

// line_pieces.js names its refusals for the counter; Received keeps the
// request contract's names (§8.6), which both clients already translate.
const RECEIVE_ERROR_CODES = Object.freeze({
  pieces_required: "pieces_required",
  pieces_too_many: "too_many_pieces",
  piece_kind_invalid: "piece_kind_invalid",
  piece_description_required: "piece_description_required",
  piece_description_too_long: "text_too_long",
  piece_size_invalid: "size_invalid",
  piece_price_invalid: "price_invalid",
});

/**
 * @param {*} piece A stored request piece.
 * @return {boolean} Whether it is a car.
 */
function isCarPiece(piece) {
  return text(asRow(piece).kind, 20) === CAR_PIECE_KIND;
}

/**
 * A car piece of a request as a line piece, only to be checked and priced
 * with the others (a car line is its own line: see receivedPlan).
 *
 * @param {object} car The cleaned car (cleanReceivePieces).
 * @return {object} {id, kind "other", description, sizeIn, priceCents}.
 */
function carAsCheckPiece(car) {
  return {id: car.id, kind: "other", description: car.description.slice(0, 120),
    sizeIn: null, priceCents: car.priceCents};
}

/**
 * The words for a car: "2019 Toyota Camry".
 *
 * @param {object} car {year, make, model}.
 * @return {string} The car's name.
 */
function carName(car) {
  return [car.year, car.make, car.model].filter(Boolean).join(" ");
}

/**
 * What each request piece is priced at before staff touch anything: the
 * estimate's price for it, else the piece's own `estimateCents`. The pickup
 * fee is NOT in here: it is the line's own amount beside the pieces
 * (receivePrefillPickupFeeCents, owner decision 2026-10-18), so the bill
 * reads "Barrel $90 · Box $40 · Pickup fee $20 · Total $150".
 *
 * The console's `receivePrefillCents` (package-requests.ts) and the app's
 * mirror use the same rule, so the Received form opens on these numbers.
 *
 * @param {object} request The stored request.
 * @return {Map<string, ?number>} Piece id -> cents (null: no price).
 */
function receivePrefillCents(request, {partial = false} = {}) {
  const row = asRow(request);
  const requested = Array.isArray(row.pieces) ? row.pieces.map(asRow) : [];
  const stored = asRow(row.estimate);
  // A discount "only if they send everything"
  // (docs/DISCOUNT_FOR_EVERYTHING.md): with pieces missing, what came is
  // back at the normal price. Staff may still type the discounted price.
  const normal = partial && estimateDisplay.discountIsForAll(stored);
  const estimate = new Map((stored.pieces || []).map((p) => [asRow(p).id,
    piecePriceOf(normal ? estimateDisplay.normalPriceOfRow(asRow(p),
        stored.oneTotal === true) : asRow(p).cents)]));
  return new Map(requested.map((piece) => [piece.id,
    estimate.has(piece.id) ? estimate.get(piece.id) :
      piecePriceOf(piece.estimateCents)]));
}

/**
 * Whether the list staff confirm leaves out a piece of the request.
 *
 * @param {*} raw The callable's `pieces`.
 * @param {object} request The stored request.
 * @return {boolean} True when some requested piece did not come.
 */
function receiveIsPartial(raw, request) {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length === 0) return false;
  const came = new Set(list.map((value) => text(asRow(value).id, 40)));
  const requested = Array.isArray(request?.pieces) ? request.pieces : [];
  return requested.some((piece) => !came.has(text(asRow(piece).id, 40)));
}

/**
 * The pickup fee the Received form opens on: the estimate's, for a
 * collected request; a request brought in has none.
 *
 * @param {object} request The stored request.
 * @return {number} Whole cents, 0 for none.
 */
function receivePrefillPickupFeeCents(request) {
  const row = asRow(request);
  return row.handoff === "collect" ?
    pickupFeeOf(asRow(row.estimate).pickupFeeCents) : 0;
}

/**
 * The pickup fee staff confirm at Received: absent (or null) keeps the
 * prefilled one; a collected request takes any whole cents >= 0; a request
 * brought in takes none but 0.
 *
 * @param {*} raw The callable's `pickupFeeCents`.
 * @param {object} request The stored request.
 * @return {{pickupFeeCents: number, errors: string[]}} The fee and
 *   `pickup_fee_invalid` when it cannot be taken.
 */
function cleanReceivePickupFee(raw, request) {
  if (raw === undefined || raw === null) {
    return {pickupFeeCents: receivePrefillPickupFeeCents(request),
      errors: []};
  }
  const errors = pickupFeeErrors(raw);
  const fee = errors.length ? 0 : pickupFeeOf(raw);
  if (!errors.length && fee > 0 && asRow(request).handoff !== "collect") {
    errors.push("pickup_fee_invalid");
  }
  return {pickupFeeCents: errors.length ? 0 : fee, errors};
}

/**
 * The pieces staff confirm at the counter (§8.6 receivePackageRequest): the
 * request's own pieces by id (a missing field keeps the request's value, a
 * missing `priceCents` the prefilled price; kind, description and size may
 * be corrected to what actually came), pieces the customer brought on top
 * (no id: `{kind, description, sizeIn?, priceCents}`), and the request's
 * pieces left out because they did not come.
 *
 * A request's car stays a car: it becomes its own car line (docs/ONE_DOOR.md
 * section 5). Staff confirm its price (`priceCents`) and may type or correct
 * its VIN (`vin`); anything else sent for a car is ignored. A car cannot be
 * added at Received, and a piece that is not a car cannot become one.
 *
 * An absent or empty list keeps every piece of the request at its prefilled
 * price (the payload of a client that predates adding and removing).
 *
 * @param {*} raw [{id, priceCents?, kind?, description?, sizeIn?, vin?}] and
 *   [{kind, description, sizeIn?, priceCents}].
 * @param {object} request The stored request.
 * @return {{pieces: object[], cars: object[], added: number, removed: number,
 *   errors: string[]}} `pieces` the package line's pieces in order,
 *   normalised by line_pieces.js (`{id, kind, description, sizeIn,
 *   priceCents}`; new ones get the next free ids after the request's);
 *   `cars` one entry per car that came (`{id, description, year, make,
 *   model, runs, transport, vin, priceCents, photoPaths}`); and every
 *   problem: `estimate_piece_unknown` (an id not on the request, or twice),
 *   `pieces_required`, `too_many_pieces`, `piece_kind_invalid`,
 *   `piece_description_required`, `text_too_long`, `size_invalid`,
 *   `price_invalid`, `price_required` (a piece has no price),
 *   `package_price_required` (every price is $0), `vin_required` (a car has
 *   no VIN), `vin_duplicate` (two cars of the request share one).
 */
function cleanReceivePieces(raw, request) {
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  const requested = Array.isArray(request?.pieces) ?
    request.pieces.map(asRow) : [];
  const byId = new Map(requested.map((p) => [text(p.id, 40), p]));
  const prefill = receivePrefillCents(request,
      {partial: receiveIsPartial(raw, request)});
  const has = (row, key) => Object.prototype.hasOwnProperty.call(row, key);
  const list = Array.isArray(raw) ? raw : [];
  const typed = [];
  const cars = [];
  const carFrom = (base, row) => {
    const car = asRow(base.car);
    const id = text(base.id, 40);
    const vin = has(row, "vin") && row.vin !== null ?
      text(row.vin, MAX_CAR_VIN).toUpperCase() :
      text(car.vin, MAX_CAR_VIN).toUpperCase();
    return {
      id,
      description: text(base.description, 120) || carName(car),
      year: Number.isInteger(car.year) ? car.year : text(car.year, 8),
      make: text(car.make, 80),
      model: text(car.model, 80),
      runs: car.runs !== false,
      transport: text(car.transport, 20),
      vin,
      priceCents: has(row, "priceCents") ? row.priceCents :
        prefill.get(id) ?? null,
      photoPaths: Array.isArray(base.photoPaths) ?
        base.photoPaths.map((p) => String(p || "")).filter(Boolean) : [],
    };
  };
  if (list.length === 0) {
    for (const piece of requested) {
      if (isCarPiece(piece)) {
        cars.push(carFrom(piece, {}));
        continue;
      }
      typed.push({id: text(piece.id, 40), kind: piece.kind,
        description: piece.description, sizeIn: piece.sizeIn || null,
        priceCents: prefill.get(piece.id) ?? null});
    }
  } else {
    let next = requested.reduce((max, p) =>
      Math.max(max, Number(String(p.id).replace(/\D/g, "")) || 0), 0);
    const seen = new Set();
    for (const value of list) {
      const row = asRow(value);
      const id = text(row.id, 40);
      if (id) {
        if (!byId.has(id) || seen.has(id)) {
          add("estimate_piece_unknown");
          continue;
        }
        seen.add(id);
        const base = byId.get(id);
        if (isCarPiece(base)) {
          cars.push(carFrom(base, row));
          continue;
        }
        typed.push({
          id,
          // A piece cannot become a car at the counter.
          kind: has(row, "kind") ?
            (text(row.kind, 20) === CAR_PIECE_KIND ? "other" : row.kind) :
            base.kind,
          description: has(row, "description") ? row.description :
            base.description,
          sizeIn: has(row, "sizeIn") ? row.sizeIn : base.sizeIn || null,
          priceCents: has(row, "priceCents") ? row.priceCents :
            prefill.get(id) ?? null,
        });
        continue;
      }
      next += 1;
      typed.push({id: `p${next}`, kind: row.kind,
        description: row.description, sizeIn: row.sizeIn || null,
        priceCents: row.priceCents, added: true});
    }
  }
  // The cars are checked and priced with the other pieces (the cap of 20,
  // a price on each, the package over $0), then taken back out.
  const checked = [...typed, ...cars.map(carAsCheckPiece)];
  if (checked.length > 0 || errors.length === 0) {
    for (const code of pieceErrors(checked, MAX_RECEIVE_PIECES)) {
      add(RECEIVE_ERROR_CODES[code] || code);
    }
  }
  // Every piece is priced and the package is more than $0
  // (docs/PACKAGE_PRICE_REQUIRED.md): a request is always a customer's.
  // A price typed wrong already has its own error.
  if (!errors.includes("price_invalid")) {
    for (const code of piecePriceRequiredErrors(checked)) {
      add(code === "piece_price_required" ? "price_required" : code);
    }
  }
  // A car line carries its VIN (the counter's rule for any car), once.
  const vins = new Set();
  for (const car of cars) {
    if (car.vin.length < MIN_CAR_VIN) add("vin_required");
    else if (vins.has(car.vin)) add("vin_duplicate");
    vins.add(car.vin);
  }
  const normalised = normalizePieces(checked);
  const carIds = new Set(cars.map((c) => c.id));
  const pieces = normalised.filter((p) => !carIds.has(p.id));
  const priced = new Map(normalised.map((p) => [p.id, p.priceCents]));
  const kept = new Set(normalised.map((p) => p.id));
  return {
    pieces,
    cars: cars.map((car) => ({...car, priceCents: priced.get(car.id) ?? null})),
    added: typed.filter((p) => p.added === true).length,
    removed: requested.filter((p) => !kept.has(text(p.id, 40))).length,
    errors,
  };
}

/**
 * @param {object[]} pieces From cleanReceivePieces.
 * @param {number} [pickupFeeCents] From cleanReceivePickupFee.
 * @return {?number} The line's price: the pieces' sum plus the pickup fee,
 *   as the line writer computes it (null when no piece is priced).
 */
function receivedTotalCents(pieces, pickupFeeCents = 0) {
  return lineTotalCents(pieces, pickupFeeCents);
}

/**
 * Who it is for and where it goes, as every line made from the request
 * carries it (the package line and each car line).
 *
 * @param {object} request The stored request.
 * @param {object} args {payOnArrival}.
 * @return {object} Contact and destination fields for containerLineRecord.
 */
function requestLineContacts(request, args) {
  return {
    ownerKind: "customer",
    customerName: request?.sender?.name,
    customerPhone: request?.sender?.phoneE164,
    receiverName: request?.receiver?.name,
    receiverPhone: request?.receiver?.phoneE164,
    notifyCustomer: true,
    notifyReceiver: true,
    destinationCountryId: request?.destinationCountryId,
    destinationCountryName: request?.destinationCountryName,
    payOnArrival: args?.payOnArrival === true,
  };
}

/**
 * The line body for a received request.
 *
 * @param {object} request The stored request.
 * @param {object} args {lineId, requestId, pieces (from cleanReceivePieces;
 *   default: the request's at their prefilled prices), pickupFeeCents
 *   (default: the prefilled one), payOnArrival, staffUid, receivedAt (a
 *   Timestamp or server-timestamp sentinel), photoPaths, contents,
 *   weightLb, weightKg, declaredValueCents (the proof fields staff typed;
 *   kilos win when given), shipMode
 *   ("Ships by": "air" or "sea", sea when missing)}.
 * @return {object} The line, ready to write (the caller adds trackingCode,
 *   paidCents, createdAt, updatedAt and businessId).
 */
function requestLineRecord(request, args) {
  const pieces = Array.isArray(args.pieces) ? args.pieces :
    cleanReceivePieces([], request).pieces;
  // Only a collected request's line has a pickup fee (0 allowed; null: no
  // such field): the edit forms offer it there, never for a request brought
  // in.
  const collect = asRow(request).handoff === "collect";
  const pickupFeeCents = !collect ? null :
    (args.pickupFeeCents === undefined || args.pickupFeeCents === null ?
      receivePrefillPickupFeeCents(request) :
      pickupFeeOf(args.pickupFeeCents));
  const record = containerLineRecord({
    // In pieces mode the pieces decide the kind; "other" only says "not a
    // car".
    kind: "other",
    pieces,
    pickupFeeCents,
    ...requestLineContacts(request, args),
    // Proof on the package (docs/AIR_PACKAGES.md §4.2): what staff typed
    // at the counter; the request's own photos are copied in by index.js.
    photoPaths: args.photoPaths,
    contents: args.contents,
    weightLb: args.weightLb,
    weightKg: args.weightKg,
    declaredValueCents: args.declaredValueCents,
    // Guinea -> USA flies: the reverse route has no sea
    // (docs/GUINEA_TO_USA.md).
    shipMode: toUsRoute.isToUs(request) ? "air" : args.shipMode,
  }, {
    containerId: "",
    containerStatus: LINE_STATUS_WAITING,
    addedByStaffId: args.staffUid,
  });
  return {
    ...record,
    // The route, who pays and where it started, for every reader of lines.
    ...toUsRoute.lineFields(request),
    ...lineReceiptFields({
      lineId: args.lineId,
      source: request?.payment?.timing === "card" ? "card_order" : "request",
      requestId: args.requestId,
      receivedAt: args.receivedAt,
    }),
    // Where the customer found the business (docs/PACKAGE_PRICE_LIST.md
    // decision 4): monthly volume counts "Found on Laawol".
    ...(["laawol", "business"].includes(request?.foundVia) ?
      {foundVia: request.foundVia} : {}),
  };
}

/**
 * What Received makes of the confirmed pieces: the package line (every
 * piece that is not a car, as today) and one car line per car.
 *
 * A collected request's pickup fee rides on the package line. A request of
 * cars only has no package line, so the fee is added to the first car line's
 * price (and kept beside it as `pickupFeeCents`), so the total the customer
 * was quoted is the total of the lines.
 *
 * @param {object} cleaned From cleanReceivePieces ({pieces, cars}).
 * @param {number} [pickupFeeCents] From cleanReceivePickupFee.
 * @return {{packageLine: ?{pieces: object[], pickupFeeCents: number,
 *   priceCents: ?number}, cars: object[], totalCents: ?number,
 *   lineCount: number}} The lines in the order they are written (the
 *   package first); `cars` have the fee added to the first when there is no
 *   package line; `totalCents` is null when nothing is priced.
 */
function receivedPlan(cleaned, pickupFeeCents = 0) {
  const pieces = Array.isArray(cleaned?.pieces) ? cleaned.pieces : [];
  const fee = Number.isInteger(pickupFeeCents) && pickupFeeCents > 0 ?
    pickupFeeCents : 0;
  const packageLine = pieces.length > 0 ? {
    pieces, pickupFeeCents: fee,
    priceCents: lineTotalCents(pieces, fee),
  } : null;
  const cars = (Array.isArray(cleaned?.cars) ? cleaned.cars : [])
      .map((car, i) => !packageLine && i === 0 && fee > 0 ? {
        ...car, pickupFeeCents: fee,
        priceCents: (Number.isInteger(car.priceCents) ? car.priceCents : 0) +
          fee} : car);
  const prices = [packageLine ? packageLine.priceCents : null,
    ...cars.map((c) => c.priceCents)]
      .filter((c) => Number.isInteger(c));
  return {
    packageLine,
    cars,
    totalCents: prices.length ? prices.reduce((a, b) => a + b, 0) : null,
    lineCount: (packageLine ? 1 : 0) + cars.length,
  };
}

/**
 * The line body for one car of a received request: the same document staff
 * make when they add a waiting car at the counter (`containerLineRecord`,
 * kind "car", VIN fields), with the request's customer, receiver and
 * destination, the car's price, the receipt fields (source and requestId say
 * where it came from) and which request piece it is. A car ships by sea.
 *
 * @param {object} request The stored request.
 * @param {object} car One of cleanReceivePieces().cars (priceCents already
 *   includes a pickup fee that rides on it).
 * @param {object} args {lineId, requestId, payOnArrival, staffUid,
 *   receivedAt, photoPaths (the car's own), proof (extra fields typed at the
 *   counter: contents, weightLb, weightKg, declaredValueCents)}.
 * @return {object} The line, ready to write (the caller adds trackingCode,
 *   paidCents, createdAt, updatedAt and businessId).
 */
function requestCarLineRecord(request, car, args) {
  const proof = asRow(args.proof);
  const record = containerLineRecord({
    kind: CAR_PIECE_KIND,
    vinNumber: car.vin,
    carMake: car.make,
    carModel: car.model,
    carYear: String(car.year ?? ""),
    priceCents: car.priceCents,
    ...requestLineContacts(request, args),
    photoPaths: args.photoPaths,
    contents: proof.contents,
    weightLb: proof.weightLb,
    weightKg: proof.weightKg,
    declaredValueCents: proof.declaredValueCents,
    shipMode: "sea",
  }, {
    containerId: "",
    containerStatus: LINE_STATUS_WAITING,
    addedByStaffId: args.staffUid,
  });
  return {
    ...record,
    ...lineReceiptFields({
      lineId: args.lineId,
      source: request?.payment?.timing === "card" ? "card_order" : "request",
      requestId: args.requestId,
      receivedAt: args.receivedAt,
    }),
    ...(["laawol", "business"].includes(request?.foundVia) ?
      {foundVia: request.foundVia} : {}),
    requestPieceId: text(car.id, 40),
    carRuns: car.runs !== false,
    carTransport: text(car.transport, 20),
    ...(Number.isInteger(car.pickupFeeCents) && car.pickupFeeCents > 0 ?
      {pickupFeeCents: car.pickupFeeCents} : {}),
  };
}

/**
 * The request's photos by the line they go to: the package line gets those
 * of its (non-car) pieces, each car line its own car's. Every path once.
 *
 * @param {object} request The stored request.
 * @param {number} [max] The most photos copied in all.
 * @return {{packagePaths: string[], carPaths: Map<string, string[]>}} The
 *   source paths.
 */
function requestPhotoSources(request, max = 5) {
  const used = new Set();
  const take = (piece) => (Array.isArray(piece?.photoPaths) ?
    piece.photoPaths : [])
      .map((path) => String(path || ""))
      .filter((path) => {
        if (!path || used.has(path)) return false;
        used.add(path);
        return true;
      });
  const pieces = Array.isArray(request?.pieces) ?
    request.pieces.map(asRow) : [];
  const packagePaths = pieces.filter((p) => !isCarPiece(p))
      .flatMap(take).slice(0, max);
  const carPaths = new Map(pieces.filter(isCarPiece)
      .map((p) => [text(p.id, 40), take(p).slice(0, max)]));
  return {packagePaths, carPaths};
}

/**
 * Money spread over lines in order, each up to what it can still take.
 * Used for the online payment and for money taken at the counter when one
 * Received makes several lines; with one line it is that line's share.
 *
 * @param {number} cents What is paid (whole cents).
 * @param {Array<?number>} capacities What each line can take (its price
 *   less what was already credited); null/absent: no price, takes nothing.
 * @return {number[]} The share of each line, same order; their sum is the
 *   smaller of `cents` and the capacities' sum.
 */
function spreadCents(cents, capacities) {
  let left = Number.isInteger(cents) && cents > 0 ? cents : 0;
  return (Array.isArray(capacities) ? capacities : []).map((cap) => {
    const room = Number.isInteger(cap) && cap > 0 ? cap : 0;
    const take = Math.min(left, room);
    left -= take;
    return take;
  });
}

module.exports = {
  REQUEST_LINE_FIELDS,
  REQUEST_CAR_LINE_FIELDS,
  MIN_CAR_VIN,
  isCarPiece,
  carName,
  receivedPlan,
  requestCarLineRecord,
  requestPhotoSources,
  spreadCents,
  MAX_RECEIVE_PIECES,
  receivePrefillCents,
  receivePrefillPickupFeeCents,
  cleanReceivePickupFee,
  cleanReceivePieces,
  receivedTotalCents,
  requestLineRecord,
};
