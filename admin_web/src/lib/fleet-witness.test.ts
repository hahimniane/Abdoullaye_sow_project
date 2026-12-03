/**
 * The console's witness rule against the shared cases the server also runs
 * (docs/FLEET.md section 19).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  WITNESS_ID_TYPES,
  WITNESS_ID_TYPE_LABELS,
  WITNESS_PART_MESSAGES,
  WITNESS_RELATIONS,
  WITNESS_RELATION_LABELS,
  WITNESS_SAME_MESSAGE,
  witnessDecision,
  witnessRefusalMessage,
  witnessSummary,
} from "./fleet-witness.ts";
import { FLEET_REFUSALS } from "./fleet.ts";
import { translateValue } from "./french-dom.ts";

const fixtureUrl = new URL("../../../my_flutter_app/functions/test/fixtures/fleet-witness-cases.json", import.meta.url);
const fixture = JSON.parse(readFileSync(fixtureUrl, "utf8")) as {
  relations: string[];
  idTypes: string[];
  cases: { name: string; raw?: unknown; ctx: { adding: boolean; driverPhone: string; hasWitness: boolean }; expect: unknown }[];
};

describe("a driver's witness", () => {
  it("offers the server's pick lists", () => {
    assert.deepEqual([...WITNESS_RELATIONS], fixture.relations);
    assert.deepEqual([...WITNESS_ID_TYPES], fixture.idTypes);
  });

  for (const c of fixture.cases) {
    it(c.name, () => {
      assert.deepEqual(witnessDecision(c.raw, c.ctx), c.expect);
    });
  }

  it("says which part is missing, the first one in form order", () => {
    const ctx = { adding: true, driverPhone: "", hasWitness: false };
    assert.equal(witnessRefusalMessage(witnessDecision({}, ctx)), WITNESS_PART_MESSAGES.name);
    assert.equal(
      witnessRefusalMessage(witnessDecision({ name: "Mariama Diallo", phone: "3475550142" }, ctx)),
      WITNESS_PART_MESSAGES.relation,
    );
    assert.equal(
      witnessRefusalMessage(witnessDecision({ name: "A", phone: "9175550100", relation: "friend",
        address: { line1: "1 St", city: "Bronx", state: "NY" }, idType: "passport", idNumber: "X1" },
      { ...ctx, driverPhone: "+19175550100" })),
      WITNESS_SAME_MESSAGE,
    );
  });

  it("has a sentence for the server's two refusals", () => {
    assert.ok(FLEET_REFUSALS.fleet_witness_required);
    assert.equal(FLEET_REFUSALS.fleet_witness_same, WITNESS_SAME_MESSAGE);
  });

  it("writes the driver page's witness lines, or nothing for a driver without one", () => {
    assert.equal(witnessSummary(undefined), null);
    assert.equal(witnessSummary({ name: "" }), null);
    assert.deepEqual(
      witnessSummary({ name: "Mariama Diallo", phone: "+13475550142", relation: "family",
        address: { line1: "1200 Grand Concourse", city: "Bronx", state: "NY", zip: "10456" },
        idType: "state_id", idNumber: "123 456 789" }),
      { name: "Mariama Diallo", relation: "Family member", phone: "+13475550142",
        address: "1200 Grand Concourse, Bronx, NY, 10456", idLabel: "State ID", idNumber: "123 456 789" },
    );
  });

  it("has French for every sentence and label a person sees", () => {
    const shown = [
      ...Object.values(WITNESS_RELATION_LABELS),
      ...Object.values(WITNESS_ID_TYPE_LABELS),
      ...Object.values(WITNESS_PART_MESSAGES),
      WITNESS_SAME_MESSAGE,
      FLEET_REFUSALS.fleet_witness_required,
      "Witness",
      "The person who came with the driver. Check their ID and write down what it says.",
      "Witness's full name",
      "Witness's phone",
      "How the witness knows the driver",
      "Kind of ID shown",
      "ID number",
      "Choose",
      "No witness on file",
      "Add the witness",
      "After saving, add a photo of the witness's ID under Office notes and files.",
    ];
    for (const sentence of shown) {
      assert.notEqual(translateValue(sentence, "fr"), sentence, sentence);
    }
  });
});
