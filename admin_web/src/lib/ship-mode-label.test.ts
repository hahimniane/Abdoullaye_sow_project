import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { parseAdminRequests } from "./admin-requests.ts";
import { translateValue } from "./french-dom.ts";
import { REQUEST_SOUND_URL, requestNotificationTag } from "./request-ring.ts";
import { requestTravelMode, SHIP_MODE_LABEL, SHIP_MODE_LABEL_FR, shipModeWords } from "./ship-mode-label.ts";
import { waitingItems } from "./waiting-requests.ts";

// docs/REQUEST_REMINDERS.md §1 and §3 (owner 12/30/2026): a big SEA / AIR
// label on every request a business sees, and a short ding, not a ring.

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("how a request travels", () => {
  it("air is air, sea is sea", () => {
    assert.equal(requestTravelMode({ shipMode: "air" }), "air");
    assert.equal(requestTravelMode({ shipMode: "sea" }), "sea");
  });
  it("missing or junk is sea", () => {
    assert.equal(requestTravelMode({}), "sea");
    assert.equal(requestTravelMode(null), "sea");
    assert.equal(requestTravelMode({ shipMode: "AIR " }), "sea");
    assert.equal(requestTravelMode({ shipMode: 3 }), "sea");
  });
  it("a Guinea -> USA request always flies", () => {
    assert.equal(requestTravelMode({ direction: "to_us" }), "air");
    assert.equal(requestTravelMode({ direction: "to_us", shipMode: "sea" }), "air");
    assert.equal(requestTravelMode({ direction: "to_africa" }), "sea");
  });
  it("says SEA / AIR, in French MER / AVION", () => {
    assert.equal(SHIP_MODE_LABEL.sea.text, "SEA");
    assert.equal(SHIP_MODE_LABEL.air.text, "AIR");
    assert.equal(translateValue("SEA", "fr"), "MER");
    assert.equal(translateValue("AIR", "fr"), "AVION");
    assert.equal(translateValue(SHIP_MODE_LABEL.sea.aria, "fr"), "Voyage par bateau");
    assert.equal(translateValue(SHIP_MODE_LABEL.air.aria, "fr"), "Voyage par avion");
    // And back, for a page switched to English again.
    assert.equal(translateValue("MER", "en"), "SEA");
    assert.equal(translateValue("AVION", "en"), "AIR");
  });
});

describe("the label component", () => {
  const shipsBy = read("../components/business/ships-by.tsx");
  it("uses the ship and plane icons, the colors and the words", () => {
    assert.match(shipsBy, /export function ShipModeLabel\(/);
    assert.match(shipsBy, /travel === "air" \? <Plane [^>]*\/> : <Ship [^>]*\/>/);
    assert.match(shipsBy, /aria-label=\{words\.aria\}/);
    const css = read("../app/globals.css");
    assert.match(css, /\.smode-sea \{ background: #DBEAFE; color: #1D4ED8; \}/);
    assert.match(css, /\.smode-air \{ background: #FFEDD5; color: #C2410C; \}/);
    assert.match(css, /\.smode-label \{[^}]*font-weight: 700;[^}]*text-transform: uppercase;/);
  });
});

describe("where the label shows", () => {
  const panel = read("../components/business/package-requests-panel.tsx");
  it("leads every request row (RequestTitle), before the title and the customer", () => {
    assert.match(panel, /function RequestTitle\([\s\S]{0,400}<span className="smode-row">\s*<ShipModeLabel row=\{row\} \/>\s*<span className="pkq-title">/);
  });
  it("tops the estimate, request and receive windows", () => {
    // docs/BUSINESS_REQUEST_SIMPLE.md: the price window says what it is now (send / sent / closed).
    assert.match(panel, /<ShipModeLabel row=\{row\} \/>\s*<h3>\{closedView \? "Closed" : sentView \? "Your price" : "Send your price"\}<\/h3>/);
    assert.match(panel, /<ShipModeLabel row=\{row\} \/>\s*<h3>Request<\/h3>/);
    assert.match(panel, /<ShipModeLabel mode=\{shipMode\} \/>\s*<h3>\{kgCame/);
  });
  it("is on the waiting pop-up rows", () => {
    const popup = read("../components/business/waiting-requests.tsx");
    assert.match(popup, /<ShipModeLabel mode=\{item\.shipMode\} \/>\s*<span className="wr-item-main"/);
    const items = waitingItems(
      [
        { id: "a", status: "new", createdAtMs: 1, shipMode: "air" },
        { id: "b", status: "new", createdAtMs: 2 },
        { id: "c", status: "new", createdAtMs: 3, direction: "to_us" },
      ],
      "en",
    );
    assert.deepEqual(items.map((item) => [item.id, item.shipMode]), [["a", "air"], ["b", "sea"], ["c", "air"]]);
  });
  it("is on the Laawol admin Requests rows, left of the name", () => {
    const admin = read("../components/admin-requests-view.tsx");
    assert.match(admin, /<div className="arq-head">[\s\S]{0,200}<ShipModeLabel mode=\{request\.shipMode\} \/>\s*<strong className="arq-name">/);
    assert.doesNotMatch(admin, /"By air" : "By sea"/);
    const page = parseAdminRequests({ requests: [{ id: "1", shipMode: "air" }, { id: "2" }, { id: "3", direction: "to_us" }] });
    assert.deepEqual(page.requests.map((r) => r.shipMode), ["air", "sea", "air"]);
  });
  it("never on customer screens", () => {
    for (const path of ["../components/package-estimate-page.tsx", "../components/package-request-form.tsx", "../components/customer-console.tsx"]) {
      assert.doesNotMatch(read(path), /ShipModeLabel/, path);
    }
  });
});

describe("the new-request sound", () => {
  it("is the short ding, played once, with the push's tag", () => {
    assert.equal(REQUEST_SOUND_URL, "/sounds/request_ding.mp3");
    assert.equal(requestNotificationTag("abc"), "request-abc");
    const ring = read("../components/business/request-ring-web.tsx");
    assert.match(ring, /new Audio\(REQUEST_SOUND_URL\);\s*audio\.current\.loop = false;/);
    assert.doesNotMatch(ring, /new_request\.mp3/);
    assert.match(ring, /tag: requestNotificationTag\(fresh\[0\]\)/);
  });
  it("keeps the old chime on the server for old cached pages", () => {
    assert.ok(existsSync(new URL("../../public/sounds/request_ding.mp3", import.meta.url)));
    assert.ok(existsSync(new URL("../../public/sounds/new_request.mp3", import.meta.url)));
  });
});

// E2E 01/02/2027: on a data-no-translate page (Laawol handles it) the label
// stayed "SEA" in French. The French words must match french-dom.ts.
describe("the label's own French words", () => {
  it("match the french-dom.ts words and fall back to English", () => {
    for (const mode of ["sea", "air"] as const) {
      assert.equal(SHIP_MODE_LABEL_FR[mode].text, translateValue(SHIP_MODE_LABEL[mode].text, "fr"));
      assert.equal(SHIP_MODE_LABEL_FR[mode].aria, translateValue(SHIP_MODE_LABEL[mode].aria, "fr"));
      assert.deepEqual(shipModeWords(mode, "fr"), SHIP_MODE_LABEL_FR[mode]);
      assert.deepEqual(shipModeWords(mode, "en"), SHIP_MODE_LABEL[mode]);
      assert.deepEqual(shipModeWords(mode), SHIP_MODE_LABEL[mode]);
    }
  });
});
