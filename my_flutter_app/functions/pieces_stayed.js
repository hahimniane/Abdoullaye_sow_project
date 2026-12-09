"use strict";

/**
 * Boxes that stayed (owner, 12/09/2026; docs/PIECES_STAYED.md).
 *
 * A container fills up: of Ibrahima Barry's 7 boxes, 5 go in and boxes 3
 * and 5 stay at the shop, but the package was put on whole. Staff open the
 * package on the container (still loading, or already shipped) and tick the
 * box numbers that stayed. Those pieces leave the container as a waiting
 * part of the same package (the split of line_pieces.js), the customer is
 * told which boxes left and which follow, and the labels already stuck on
 * boxes 3 and 5 keep working: scanning them on the next container loads
 * the part (index.js scanToLoad).
 *
 * Box numbers are the ones printed on the labels ("3 of 7"). A line keeps
 * them once it has been split this way: `pieceNumbers` (one per piece, in
 * piece order) and `pieceNumbersOf` (the 7), so a label reprinted later
 * still says "4 of 7" and the messages can name the boxes. A line without
 * them is numbered 1..n of n, as its labels always were.
 *
 * Pure: no Firestore, no clock.
 */

const {linePieces} = require("./line_pieces");

const STAYED_CONTAINER_STATUSES = Object.freeze(["loading", "shipped"]);
const STAYED_REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);
const asRow = (value) => value && typeof value === "object" &&
  !Array.isArray(value) ? value : {};

/**
 * @param {*} value Anything.
 * @return {number} A whole number above 0, or 0.
 */
function positiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/**
 * The stored box numbers of a line, when they are usable: one whole number
 * per piece, all different, none above `pieceNumbersOf`.
 *
 * @param {object} line A stored line.
 * @param {number} count How many pieces it has.
 * @return {{numbers: number[], of: number}|null} The numbers, or null.
 */
function storedNumbers(line, count) {
  const row = asRow(line);
  const raw = row.pieceNumbers;
  const of = positiveInt(row.pieceNumbersOf);
  if (!Array.isArray(raw) || raw.length !== count || count === 0 || !of) {
    return null;
  }
  const numbers = raw.map(positiveInt);
  if (numbers.some((n) => n === 0 || n > of)) return null;
  if (new Set(numbers).size !== numbers.length) return null;
  return {numbers, of};
}

/**
 * The box number of each piece of a line, as its labels print them, and
 * the total they are "of".
 *
 * @param {object} line A stored line.
 * @return {{numbers: number[], of: number, kept: boolean}} `kept` when the
 *   line remembers numbers from a split (else 1..n of n).
 */
function pieceNumbersOf(line) {
  const count = linePieces(line).length;
  const stored = storedNumbers(line, count);
  if (stored) return {...stored, kept: true};
  return {numbers: Array.from({length: count}, (_, i) => i + 1), of: count,
    kept: false};
}

/**
 * The numbers a caller ticked: whole numbers, each once, in order.
 *
 * @param {*} raw What the caller sent.
 * @return {number[]|null} The numbers, or null when the list is not one.
 */
function requestedNumbers(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 200) {
    return null;
  }
  const numbers = raw.map(positiveInt);
  if (numbers.some((n) => n === 0)) return null;
  if (new Set(numbers).size !== numbers.length) return null;
  return [...numbers].sort((a, b) => a - b);
}

/**
 * @param {*} value A request id.
 * @return {string} It, when it is one; else "".
 */
function stayedRequestIdOf(value) {
  const id = text(value, 64);
  return STAYED_REQUEST_ID.test(id) ? id : "";
}

/**
 * Whether the boxes ticked may be left behind, and how the line splits.
 *
 * @param {object} args {line (stored, or null), lineId, businessId,
 *   container (stored), containerId, numbers (what the caller ticked),
 *   requestId}.
 * @return {object} {refusal} | {change: "none", partId} (a retried
 *   request) | {change: "split", going, staying, goingNumbers,
 *   stayingNumbers, of}.
 */
function piecesStayedDecision(args) {
  const line = args.line && typeof args.line === "object" ? args.line : null;
  const box = asRow(args.container);
  if (!line || text(line.businessId) !== text(args.businessId) ||
      text(line.containerId) !== text(args.containerId)) {
    return {refusal: "line_not_found"};
  }
  const requestId = text(args.requestId, 64);
  if (requestId && text(line.lastStayedRequestId, 64) === requestId &&
      text(line.lastStayedPartId)) {
    return {change: "none", partId: text(line.lastStayedPartId)};
  }
  if (!STAYED_CONTAINER_STATUSES.includes(text(box.status, 20) ||
      "loading")) {
    return {refusal: "stayed_container_arrived"};
  }
  if (text(line.kind, 20) === "car") return {refusal: "stayed_car"};
  const numbers = requestedNumbers(args.numbers);
  if (!numbers) return {refusal: "stayed_numbers_invalid"};
  const pieces = linePieces(line);
  const own = pieceNumbersOf(line);
  const known = new Set(own.numbers);
  if (numbers.some((n) => !known.has(n))) {
    return {refusal: "stayed_numbers_invalid"};
  }
  if (numbers.length >= pieces.length) return {refusal: "stayed_all"};
  const stays = new Set(numbers);
  const going = [];
  const staying = [];
  const goingNumbers = [];
  const stayingNumbers = [];
  pieces.forEach((piece, i) => {
    const n = own.numbers[i];
    if (stays.has(n)) {
      staying.push(piece);
      stayingNumbers.push(n);
    } else {
      going.push(piece);
      goingNumbers.push(n);
    }
  });
  return {change: "split", going, staying, goingNumbers, stayingNumbers,
    of: own.of};
}

/**
 * The numbers of a split that is not by box number (the first n go): the
 * box numbers a line remembers follow its pieces; a line that remembers
 * none keeps none.
 *
 * @param {object} line The stored line.
 * @param {number} goingCount How many of its pieces go.
 * @return {{going: number[], staying: number[], of: number}|null} Null when
 *   the line has no box numbers of its own.
 */
function splitNumbersInOrder(line, goingCount) {
  const own = pieceNumbersOf(line);
  if (!own.kept) return null;
  return {going: own.numbers.slice(0, goingCount),
    staying: own.numbers.slice(goingCount), of: own.of};
}

/**
 * "1–2, 4, 6–7": runs of three or more as a range, others listed.
 *
 * @param {number[]} numbers Box numbers.
 * @return {string} The list.
 */
function numbersText(numbers) {
  const list = [...new Set((Array.isArray(numbers) ? numbers : [])
      .map(positiveInt).filter(Boolean))].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < list.length;) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    if (j - i >= 2) out.push(`${list[i]}–${list[j]}`);
    else for (let k = i; k <= j; k++) out.push(String(list[k]));
    i = j + 1;
  }
  return out.join(", ");
}

/** Past this, a message names no box numbers (WhatsApp keeps 160). */
const MAX_NUMBERS_TEXT = 60;

/**
 * What a message adds after "5 of your 7 pieces": which boxes these are,
 * and on the line that left first, which follow. "" for a line that
 * remembers no box numbers.
 *
 * @param {object} line A stored line.
 * @param {"en"|"fr"} language The language.
 * @return {string} e.g. " (nos. 1, 2, 4, 6, 7; nos. 3, 5 follow on another
 *   container)".
 */
function stayedWhatSuffix(line, language = "en") {
  const own = pieceNumbersOf(line);
  if (!own.kept) return "";
  const fr = language === "fr";
  const these = numbersText(own.numbers);
  if (!these || these.length > MAX_NUMBERS_TEXT) return "";
  const stayed = (Array.isArray(asRow(line).piecesStayedNumbers) ?
    asRow(line).piecesStayedNumbers : []).map(positiveInt).filter(Boolean)
      .filter((n) => !own.numbers.includes(n));
  const follow = numbersText(stayed);
  const tail = follow && follow.length <= MAX_NUMBERS_TEXT ?
    (fr ? ` ; les n° ${follow} suivent dans un autre conteneur` :
      `; nos. ${follow} follow on another container`) : "";
  return fr ? ` (n° ${these}${tail})` : ` (nos. ${these}${tail})`;
}

/**
 * A history line, built from fixed phrases the console translates
 * (french-dom.ts): "Stayed at the shop: boxes 3, 5 / 7 (Ibrahima Barry).
 * Now waiting as CL-K7M4P2-2. 5 stay on MRSU9490055."
 *
 * @param {object} args {numbers, of, customer, partCode, going, label}.
 * @return {string} The summary.
 */
function stayedAuditSummary(args) {
  const list = numbersText(args.numbers);
  const who = text(args.customer, 120);
  return `Stayed at the shop: boxes ${list} / ${args.of}` +
    `${who ? ` (${who})` : ""}. Now waiting as ${text(args.partCode, 40)}. ` +
    `${args.going} stay on ${text(args.label, 120)}.`;
}

/**
 * The owner's and the platform admins' alert.
 *
 * @param {object} args {business, customer, numbers, of, label, actor}.
 * @return {object} {title, body, titleFr, bodyFr}.
 */
function stayedAlertCopy(args) {
  const list = numbersText(args.numbers);
  const n = args.numbers.length;
  const who = text(args.customer, 120) || "a customer";
  const whoFr = text(args.customer, 120) || "un client";
  const by = text(args.actor, 80);
  const label = text(args.label, 120);
  const business = text(args.business, 120);
  return {
    title: `${n} box${n === 1 ? "" : "es"} stayed${business ?
      ` · ${business}` : ""}`,
    body: `${by ? `${by}: ` : ""}box${n === 1 ? "" : "es"} ${list} of ` +
      `${args.of} for ${who} did not go on ${label}. They are back in ` +
      "Waiting.",
    titleFr: `${n} colis resté${n === 1 ? "" : "s"}${business ?
      ` · ${business}` : ""}`,
    bodyFr: `${by ? `${by} : ` : ""}n° ${list} sur ${args.of} de ` +
      `${whoFr} ne sont pas partis dans ${label}. Ils sont de retour en ` +
      "attente.",
  };
}

const STAYED_MESSAGES = Object.freeze({
  stayed_container_arrived: "This container has arrived. Boxes can only be " +
    "marked as stayed while it is loading or shipped.",
  stayed_car: "A car cannot be split.",
  stayed_numbers_invalid: "Tick the box numbers that stayed at the shop.",
  stayed_all: "Every box stayed. While the container is loading, take " +
    "the package off instead; once it has shipped, the owner can put the " +
    "container back to loading first.",
  stayed_request_invalid: "Something went wrong. Refresh the page and try " +
    "again.",
});

module.exports = {
  STAYED_CONTAINER_STATUSES,
  STAYED_MESSAGES,
  numbersText,
  pieceNumbersOf,
  piecesStayedDecision,
  requestedNumbers,
  splitNumbersInOrder,
  stayedAlertCopy,
  stayedAuditSummary,
  stayedRequestIdOf,
  stayedWhatSuffix,
};
