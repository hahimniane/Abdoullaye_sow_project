import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parkedVinNotice, parkedVinRefusal } from "./parked-vin.ts";

const error = {
  code: "functions/already-exists",
  message: "This car is already parked (PK-XZHX99).",
  details: {
    reason: "vin_already_parked",
    existingEntryId: "abc",
    existingTrackingCode: "PK-XZHX99",
    existingParkingDate: "2026-12-04",
    existingCustomerName: "Abdoulaye Sow",
  },
};
const day = (key: string, lang: "en" | "fr") => (lang === "fr" ? `fr:${key}` : `en:${key}`);

describe("parked VIN refusal", () => {
  it("reads the refusal and ignores every other error", () => {
    assert.deepEqual(parkedVinRefusal(error), {
      entryId: "abc", trackingCode: "PK-XZHX99", parkingDate: "2026-12-04", customerName: "Abdoulaye Sow",
    });
    assert.equal(parkedVinRefusal(new Error("boom")), null);
    assert.equal(parkedVinRefusal({ details: { reason: "vin_job_duplicate" } }), null);
    assert.equal(parkedVinRefusal(null), null);
  });

  it("words it in English and French with the record to open", () => {
    const found = parkedVinRefusal(error)!;
    assert.equal(parkedVinNotice(found, day, "en"),
      "This car is already parked: PK-XZHX99 (Abdoulaye Sow, since en:2026-12-04). Open that record instead of parking it again.");
    assert.equal(parkedVinNotice(found, day, "fr"),
      "Cette voiture est déjà garée : PK-XZHX99 (Abdoulaye Sow, depuis le fr:2026-12-04). Ouvrez ce dossier au lieu de la garer une deuxième fois.");
  });

  it("leaves out what the record does not have", () => {
    assert.equal(parkedVinNotice({ entryId: "", trackingCode: "", parkingDate: "", customerName: "" }, day, "en"),
      "This car is already parked: no code. Open that record instead of parking it again.");
  });
});
