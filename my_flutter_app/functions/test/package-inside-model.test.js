/* eslint-disable require-jsdoc */
"use strict";

const assert = require("node:assert/strict");
const {it} = require("node:test");
const inside = require("../package_inside");
const pr = require("../package_requests");

const phone = (extra) => ({electronics: [{id: "phone", quantity: 1,
  paidCents: 20000, condition: "used", ...extra}], goods: []});

it("a phone, tablet or laptop needs its brand or model (R-XNVZF)", () => {
  assert.deepEqual(inside.cleanInside(phone({})).errors,
      ["inside_model_required"]);
  assert.deepEqual(inside.cleanInside(phone({model: "  "})).errors,
      ["inside_model_required"]);
  assert.deepEqual(inside.cleanInside(phone({model: "200"})).errors,
      ["inside_model_required"]);
  assert.deepEqual(inside.cleanInside({electronics: [{id: "tablet",
    quantity: 1, paidCents: 30000, model: "$300"}], goods: []}).errors,
  ["inside_model_required"]);
  assert.deepEqual(inside.cleanInside(phone({model: "Samsung"})).errors, []);
  assert.deepEqual(inside.cleanInside(phone({model: "iPhone 13"})).errors,
      []);
  assert.deepEqual(inside.cleanInside({electronics: [{id: "electronics",
    quantity: 1, paidCents: 5000}], goods: []}).errors, []);
  assert.equal(pr.REQUEST_MESSAGES.inside_model_required,
      "Write the brand and model of each phone, tablet or laptop.");
});
