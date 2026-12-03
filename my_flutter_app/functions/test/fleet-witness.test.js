"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const {
  WITNESS_RELATIONS,
  WITNESS_ID_TYPES,
  normalizeWitness,
  witnessDecision,
  witnessIsBlank,
} = require("../fleet_witness");
const fixture = require("./fixtures/fleet-witness-cases.json");

describe("a driver's witness (docs/FLEET.md section 19)", () => {
  it("offers the pick lists of the shared fixture", () => {
    assert.deepEqual([...WITNESS_RELATIONS], fixture.relations);
    assert.deepEqual([...WITNESS_ID_TYPES], fixture.idTypes);
  });

  for (const c of fixture.cases) {
    it(c.name, () => {
      assert.deepEqual(witnessDecision(c.raw, c.ctx), c.expect);
    });
  }

  it("reads anything that is not an object as an empty witness", () => {
    for (const raw of ["x", 7, [], true]) {
      assert.equal(witnessIsBlank(normalizeWitness(raw)), true);
    }
  });

  it("cuts each part to its size", () => {
    const w = normalizeWitness({name: "n".repeat(300),
      idNumber: "9".repeat(90), address: {line1: "a".repeat(400)}});
    assert.equal(w.name.length, 120);
    assert.equal(w.idNumber.length, 40);
    assert.equal(w.address.line1.length, 160);
  });
});
