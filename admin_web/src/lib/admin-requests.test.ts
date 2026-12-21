import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { pieceLines,
  COMPANY_STATUS_LABELS,
  companyStatusText,
  joinPages,
  parseAdminRequests,
  REQUEST_STAGE_LABELS,
  requestPhotoPaths,
  shownRequests,
  telHref,
  whatsappHref,
  whatText,
} from "./admin-requests.ts";
import { translateValue } from "./french-dom.ts";

const inFrench = (value: string) => translateValue(value, "fr");

const page = parseAdminRequests({
  nextBeforeMs: 5,
  requests: [
    { id: "a", requestId: "R1", name: "Aïssatou", phone: "+1 (212) 555-0101", stage: "waiting", pieces: [{ kind: "barrel" }], companies: [{ code: "R-AAAA", businessName: "Keren", status: "new" }] },
    { id: "b", requestId: "R2", name: "Issa", phone: "+12125550102", stage: "priced", companies: [{ code: "R-BBBB", businessName: "Nensona", status: "estimate_sent", totalCents: 12000 }] },
    { id: "c", requestId: "R3", name: "Test", test: true, stage: "waiting", companies: [] },
  ],
});

test("junk becomes an empty page", () => {
  assert.deepEqual(parseAdminRequests(null), { requests: [], nextBeforeMs: 0 });
  assert.equal(parseAdminRequests({ requests: [{ stage: "??" }] }).requests[0].stage, "ended");
});

test("stage, tests and search decide the rows", () => {
  const ids = (stage: "all" | "waiting" | "priced", search = "", withTests = false) =>
    shownRequests(page.requests, { stage, search, withTests }).map((row) => row.id);
  assert.deepEqual(ids("all"), ["a", "b"]);
  assert.deepEqual(ids("all", "", true), ["a", "b", "c"]);
  assert.deepEqual(ids("waiting"), ["a"]);
  assert.deepEqual(ids("all", "aissatou"), ["a"]);
  assert.deepEqual(ids("all", "555-0102"), ["b"]);
  assert.deepEqual(ids("all", "r-bbbb"), ["b"]);
  assert.deepEqual(ids("all", "keren"), ["a"]);
  assert.deepEqual(ids("priced", "keren"), []);
});

test("pages join without doubles", () => {
  assert.deepEqual(joinPages(page.requests.slice(0, 2), page.requests.slice(1)).map((row) => row.id), ["a", "b", "c"]);
});

test("call and WhatsApp links need a real number", () => {
  assert.equal(telHref("+1 (212) 555-0101"), "tel:+12125550101");
  assert.equal(whatsappHref("+1 (212) 555-0101"), "https://wa.me/12125550101");
  assert.equal(telHref(""), "");
  assert.equal(whatsappHref("?"), "");
});

test("what is sent reads in both languages", () => {
  assert.match(whatText(page.requests[0], "en"), /barrel/i);
  assert.match(whatText(page.requests[0], "fr"), /baril|fût/i);
});

test("every label has its French", () => {
  for (const label of [...Object.values(REQUEST_STAGE_LABELS), ...Object.values(COMPANY_STATUS_LABELS), companyStatusText("odd")]) {
    assert.notEqual(inFrench(label), label, `${label} has no French`);
  }
});

test("the view's own words have their French", () => {
  const source = readFileSync(new URL("../components/admin-requests-view.tsx", import.meta.url), "utf8");
  const block = source.slice(source.indexOf("return ("));
  const words = [...block.matchAll(/>([A-Z][^<>{}]{2,})</g)].map((m) => m[1].trim());
  assert.ok(words.length >= 8, "found no words to check");
  for (const word of words.filter((w) => !["WhatsApp", "Test"].includes(w))) assert.notEqual(inFrench(word), word, `${word} has no French`);
});

test("each piece says what it is, and nothing is said twice", () => {
  const car = { kind: "car", description: "2005 Toyota Corolla", car: { year: 2005, make: "Toyota", model: "Corolla", runs: true } };
  assert.deepEqual(pieceLines({ pieces: [car] }, "en"), ["2005 Toyota Corolla · Runs: Yes"]);
  assert.deepEqual(pieceLines({ pieces: [car] }, "fr"), ["2005 Toyota Corolla · Roule : oui"]);
  assert.deepEqual(pieceLines({ pieces: [{ kind: "other", description: "iPhone 13 Pro Max 256 GB" }] }, "en"), []);
  assert.deepEqual(pieceLines({ pieces: [car, { kind: "other", description: "iPhone 13" }] }, "en"), ["2005 Toyota Corolla · Runs: Yes", "iPhone 13"]);
  assert.deepEqual(pieceLines({ pieces: [{ kind: "barrel", description: "Barrel" }, null, 3] }, "en"), []);
  const [boxes] = pieceLines({ pieces: [{ kind: "box", boxSize: "small", price: { quantity: 50 }, description: "Gloves" }] }, "en");
  assert.match(boxes, /50 × .*Gloves/);
});

test("the customer's photos are listed once each, in order, and junk is dropped", () => {
  assert.deepEqual(
    requestPhotoPaths({ pieces: [
      { kind: "box", photoPaths: ["packageRequestPhotos/b/u/one.jpg", "packageRequestPhotos/b/u/two.jpg"] },
      { kind: "other", photoPaths: ["packageRequestPhotos/b/u/one.jpg", "", 7, null] },
      { kind: "barrel" }, null,
    ] }),
    ["packageRequestPhotos/b/u/one.jpg", "packageRequestPhotos/b/u/two.jpg"],
  );
  assert.deepEqual(requestPhotoPaths({ pieces: [] }), []);
});

test("the Requests page shows the photos", () => {
  const view = readFileSync(new URL("../components/admin-requests-view.tsx", import.meta.url), "utf8");
  assert.match(view, /<RequestPhotos paths={photos} \/>/);
  assert.notEqual(inFrench("Photo from the customer"), "Photo from the customer");
  assert.notEqual(inFrench("This photo could not be opened"), "This photo could not be opened");
});
