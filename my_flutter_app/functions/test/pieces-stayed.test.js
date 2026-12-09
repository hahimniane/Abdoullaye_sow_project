"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {
  numbersText,
  pieceNumbersOf,
  piecesStayedDecision,
  requestedNumbers,
  splitNumbersInOrder,
  stayedAlertCopy,
  stayedAuditSummary,
  stayedRequestIdOf,
  stayedWhatSuffix,
} = require("../pieces_stayed");
const {containerLabelsModel} = require("../container_labels");
const {describeLine} = require("../container_updates");
const {lineGroupSummary} = require("../line_pieces");

const box = (n) => Array.from({length: n}, (_, i) =>
  ({id: `b${i + 1}`, kind: "box", priceCents: 1000 + i}));
// Ibrahima Barry's 7 boxes, on a container (the owner's case, 12/09/2026).
const line = (extra = {}) => ({businessId: "biz", containerId: "c1",
  kind: "other", pieces: box(7), trackingCode: "CL-K7M4P2",
  customerName: "Ibrahima Barry", receiverName: "Mariama Bah", ...extra});
const decide = (extra = {}) => piecesStayedDecision({line: line(),
  lineId: "l1", businessId: "biz", container: {status: "shipped"},
  containerId: "c1", numbers: [3, 5], requestId: "req-00001", ...extra});

describe("box numbers", () => {
  it("are 1..n of n for a line that never kept any", () => {
    assert.deepEqual(pieceNumbersOf(line()),
        {numbers: [1, 2, 3, 4, 5, 6, 7], of: 7, kept: false});
  });

  it("are the kept ones after boxes stayed", () => {
    assert.deepEqual(pieceNumbersOf(line({pieces: box(5),
      pieceNumbers: [1, 2, 4, 6, 7], pieceNumbersOf: 7})),
    {numbers: [1, 2, 4, 6, 7], of: 7, kept: true});
  });

  it("fall back when what is kept does not fit the pieces", () => {
    for (const bad of [
      {pieceNumbers: [1, 2], pieceNumbersOf: 7},
      {pieceNumbers: [1, 2, 4, 6, 9], pieceNumbersOf: 7},
      {pieceNumbers: [1, 1, 4, 6, 7], pieceNumbersOf: 7},
      {pieceNumbers: [1, 2, 4, 6, 7]},
      {pieceNumbers: "1,2,4,6,7", pieceNumbersOf: 7},
    ]) {
      assert.equal(pieceNumbersOf(line({pieces: box(5), ...bad})).kept,
          false, JSON.stringify(bad));
    }
  });

  it("follow the pieces when a numbered line is split in order", () => {
    const kept = line({pieces: box(5), pieceNumbers: [1, 2, 4, 6, 7],
      pieceNumbersOf: 7});
    assert.deepEqual(splitNumbersInOrder(kept, 3),
        {going: [1, 2, 4], staying: [6, 7], of: 7});
    assert.equal(splitNumbersInOrder(line(), 3), null);
  });

  it("read as runs", () => {
    assert.equal(numbersText([7, 1, 2, 4, 6]), "1, 2, 4, 6, 7");
    assert.equal(numbersText([1, 2, 3, 5, 6, 7, 8]), "1–3, 5–8");
    assert.equal(numbersText([]), "");
  });
});

describe("piecesStayedDecision", () => {
  it("splits the ticked boxes off, the rest stay on", () => {
    const d = decide();
    assert.equal(d.change, "split");
    assert.deepEqual(d.goingNumbers, [1, 2, 4, 6, 7]);
    assert.deepEqual(d.stayingNumbers, [3, 5]);
    assert.deepEqual(d.staying.map((p) => p.id), ["b3", "b5"]);
    assert.deepEqual(d.going.map((p) => p.id), ["b1", "b2", "b4", "b6", "b7"]);
    assert.equal(d.of, 7);
  });

  it("works on a loading container too, ticks in any order", () => {
    const d = decide({container: {status: "loading"}, numbers: [5, 3]});
    assert.deepEqual(d.stayingNumbers, [3, 5]);
  });

  it("ticks the numbers on the labels of a line split before", () => {
    const d = decide({line: line({pieces: box(5),
      pieceNumbers: [1, 2, 4, 6, 7], pieceNumbersOf: 7}), numbers: [6]});
    assert.deepEqual(d.stayingNumbers, [6]);
    assert.deepEqual(d.staying.map((p) => p.id), ["b4"]);
    assert.equal(decide({line: line({pieces: box(5),
      pieceNumbers: [1, 2, 4, 6, 7], pieceNumbersOf: 7}), numbers: [3]})
        .refusal, "stayed_numbers_invalid");
  });

  it("refuses what cannot stay", () => {
    assert.equal(decide({container: {status: "arrived"}}).refusal,
        "stayed_container_arrived");
    assert.equal(decide({line: line({kind: "car"})}).refusal, "stayed_car");
    for (const numbers of [[], [0], [8], [3, 3], "3", null, [2.5]]) {
      assert.equal(decide({numbers}).refusal, "stayed_numbers_invalid",
          JSON.stringify(numbers));
    }
    assert.equal(decide({numbers: [1, 2, 3, 4, 5, 6, 7]}).refusal,
        "stayed_all");
    assert.equal(decide({line: null}).refusal, "line_not_found");
    assert.equal(decide({containerId: "c2"}).refusal, "line_not_found");
    assert.equal(decide({businessId: "other"}).refusal, "line_not_found");
  });

  it("answers a retried request with the part it made", () => {
    const d = decide({line: line({lastStayedRequestId: "req-00001",
      lastStayedPartId: "part1"})});
    assert.deepEqual(d, {change: "none", partId: "part1"});
    // Even when the container has arrived since.
    assert.equal(decide({container: {status: "arrived"},
      line: line({lastStayedRequestId: "req-00001",
        lastStayedPartId: "part1"})}).change, "none");
  });

  it("takes request ids and ticks only of a sane shape", () => {
    assert.equal(stayedRequestIdOf("req-00001"), "req-00001");
    assert.equal(stayedRequestIdOf("x"), "");
    assert.equal(stayedRequestIdOf("a/b/c/d/e/f"), "");
    assert.deepEqual(requestedNumbers([5, 3]), [3, 5]);
    assert.equal(requestedNumbers([3, -1]), null);
  });
});

describe("messages and labels after boxes stayed", () => {
  const root = line({pieces: box(5), pieceNumbers: [1, 2, 4, 6, 7],
    pieceNumbersOf: 7, piecesStayedNumbers: [3, 5], rootLineId: "l1",
    partIndex: 1, lastPartIndex: 2});
  const part = line({pieces: [box(7)[2], box(7)[4]], pieceNumbers: [3, 5],
    pieceNumbersOf: 7, containerId: "", rootLineId: "l1", partIndex: 2,
    trackingCode: "CL-K7M4P2-2"});
  const group = lineGroupSummary(
      [{id: "l1", line: root}, {id: "p2", line: part}], "l1");

  it("names which boxes left and which follow", () => {
    assert.equal(describeLine(root, "en", group),
        "5 of your 7 pieces (nos. 1, 2, 4, 6, 7; nos. 3, 5 follow on " +
        "another container)");
    assert.equal(describeLine(root, "fr", group),
        "5 de vos 7 colis (n° 1, 2, 4, 6, 7 ; les n° 3, 5 suivent dans un " +
        "autre conteneur)");
    assert.equal(describeLine(part, "en", group),
        "2 of your 7 pieces (nos. 3, 5)");
    assert.ok(describeLine(root, "en", group).length <= 160);
  });

  it("says nothing more for a line that never kept numbers", () => {
    assert.equal(stayedWhatSuffix(line(), "en"), "");
  });

  it("labels keep the numbers already on the boxes", () => {
    const model = containerLabelsModel({container: {containerNumber: "X"},
      lines: [root, part], business: {}, consoleUrl: "https://c", copies: 1});
    assert.deepEqual(model.labels.map((l) =>
      `${l.code} ${l.packageNumber}/${l.packageCount}`), [
      "CL-K7M4P2 1/7", "CL-K7M4P2 2/7", "CL-K7M4P2 4/7", "CL-K7M4P2 6/7",
      "CL-K7M4P2 7/7", "CL-K7M4P2-2 3/7", "CL-K7M4P2-2 5/7"]);
    // An ordinary line still prints 1..n of n.
    const plain = containerLabelsModel({container: null, lines: [line()],
      business: {}, consoleUrl: "https://c", copies: 1});
    assert.deepEqual(plain.labels.map((l) => l.packageNumber),
        [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(plain.labels[0].packageCount, 7);
  });

  it("writes a history line and an alert in both languages", () => {
    assert.equal(stayedAuditSummary({numbers: [3, 5], of: 7,
      customer: "Ibrahima Barry", partCode: "CL-K7M4P2-2", going: 5,
      label: "MRSU9490055"}),
    "Stayed at the shop: boxes 3, 5 / 7 (Ibrahima Barry). Now waiting as " +
      "CL-K7M4P2-2. 5 stay on MRSU9490055.");
    const copy = stayedAlertCopy({business: "Nensona", customer:
      "Ibrahima Barry", numbers: [3, 5], of: 7, label: "MRSU9490055",
    actor: "Sona"});
    assert.equal(copy.title, "2 boxes stayed · Nensona");
    assert.match(copy.body, /^Sona: boxes 3, 5 of 7 for Ibrahima Barry/);
    assert.equal(copy.titleFr, "2 colis restés · Nensona");
    assert.match(copy.bodyFr, /^Sona : n° 3, 5 sur 7 de Ibrahima Barry/);
  });
});
