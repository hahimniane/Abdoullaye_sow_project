import assert from "node:assert/strict";
import test from "node:test";

import {
  canMarkStayed,
  newStayedRequestId,
  numbersText,
  partlyScannedLines,
  pieceNumbersOf,
  stayedChoices,
  stayedDoneText,
  stayedNoteText,
  stayedSelectionProblem,
} from "./pieces-stayed.ts";

const boxes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, kind: "box", priceCents: 1000 }));
const line = (extra: Record<string, unknown> = {}) => ({ kind: "other", pieces: boxes(7), containerId: "c1", ...extra });

test("box numbers: 1..n unless kept from boxes that stayed", () => {
  assert.deepEqual(pieceNumbersOf(line()), { numbers: [1, 2, 3, 4, 5, 6, 7], of: 7, kept: false });
  assert.deepEqual(pieceNumbersOf(line({ pieces: boxes(5), pieceNumbers: [1, 2, 4, 6, 7], pieceNumbersOf: 7 })), {
    numbers: [1, 2, 4, 6, 7],
    of: 7,
    kept: true,
  });
  // Does not fit the pieces: ignored.
  assert.equal(pieceNumbersOf(line({ pieceNumbers: [1, 2], pieceNumbersOf: 7 })).kept, false);
  assert.equal(numbersText([7, 1, 2, 4, 6]), "1, 2, 4, 6, 7");
  assert.equal(numbersText([1, 2, 3, 5]), "1–3, 5");
});

test("offered on a package of 2+ pieces, loading or shipped", () => {
  assert.equal(canMarkStayed(line(), "loading"), true);
  assert.equal(canMarkStayed(line(), "shipped"), true);
  assert.equal(canMarkStayed(line(), "arrived"), false);
  assert.equal(canMarkStayed(line({ pieces: boxes(1) }), "loading"), false);
  assert.equal(canMarkStayed({ kind: "car" }, "loading"), false);
});

test("choices carry the label numbers; ticking none or all is refused", () => {
  const kept = line({ pieces: [{ kind: "barrel" }, { kind: "box" }, { kind: "other", description: "TV" }], pieceNumbers: [2, 4, 6], pieceNumbersOf: 6 });
  assert.deepEqual(stayedChoices(kept), [
    { number: 2, name: "Barrel" },
    { number: 4, name: "Box" },
    { number: 6, name: "TV" },
  ]);
  assert.equal(stayedSelectionProblem([], 7), "none");
  assert.equal(stayedSelectionProblem([1, 2, 3, 4, 5, 6, 7], 7), "all");
  assert.equal(stayedSelectionProblem([3, 5], 7), null);
});

test("notes in English and French", () => {
  const root = line({ pieces: boxes(5), pieceNumbers: [1, 2, 4, 6, 7], pieceNumbersOf: 7, piecesStayedNumbers: [3, 5] });
  assert.equal(stayedNoteText(root), "Boxes 1, 2, 4, 6, 7 of 7 · 3, 5 stayed");
  assert.equal(stayedNoteText(root, "fr"), "Colis n° 1, 2, 4, 6, 7 sur 7 · n° 3, 5 restés");
  const part = line({ pieces: boxes(2), pieceNumbers: [3, 5], pieceNumbersOf: 7, containerId: "", stayedFromContainerId: "c1" });
  assert.equal(stayedNoteText(part), "Boxes 3, 5 of 7 · stayed behind");
  assert.equal(stayedNoteText(part, "fr"), "Colis n° 3, 5 sur 7 · restés au magasin");
  assert.equal(stayedNoteText(line()), "");
});

test("request ids are of the shape the server takes", () => {
  const id = newStayedRequestId(() => 0.5, 1765300000000);
  assert.match(id, /^[A-Za-z0-9_-]{8,64}$/);
  assert.notEqual(newStayedRequestId(() => 0.1, 1), newStayedRequestId(() => 0.2, 1));
});

test("the ship warning lists packages scanned in part", () => {
  const rows: Array<Record<string, unknown>> = [line({ loadScannedPieces: 5 }), line({ loadScannedPieces: 7 }), line(), line({ kind: "car", loadScannedPieces: 0 })];
  assert.deepEqual(partlyScannedLines(rows).map((r) => r.loadScannedPieces), [5]);
});

test("the saved message names the boxes, in both languages", () => {
  assert.equal(stayedDoneText([3, 5], "CL-K7M4P2-2", true), "Boxes 3, 5 are back in Waiting as CL-K7M4P2-2. The sender and receiver were told on WhatsApp.");
  assert.equal(stayedDoneText([3, 5], "CL-K7M4P2-2", false, "fr"), "Colis n° 3, 5 remis en attente sous CL-K7M4P2-2.");
});
