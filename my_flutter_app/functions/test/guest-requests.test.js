"use strict";
const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const {adoptionUpdate, adoptGuestRequests, adoptRequestsByPhone} =
  require("../guest_requests");

/**
 * A tiny Firestore stand-in: where(field == value).limit().get().
 *
 * @param {object} docs {collection: [{id, data}]}.
 * @param {Array} writes Where updates are recorded.
 * @return {object} The fake db.
 */
function fakeDb(docs, writes) {
  const at = (data, path) => path.split(".")
      .reduce((v, key) => (v == null ? v : v[key]), data);
  const row = (d) => ({id: d.id, data: () => d.data,
    ref: {update: async (u) => writes.push([d.id, u])}});
  const get = (name, f, v) => async () => ({
    docs: (docs[name] || []).filter((d) => at(d.data, f) === v).map(row)});
  return {collection: (name) => ({
    where: (f, op, v) => ({limit: () => ({get: get(name, f, v)})})})};
}

describe("guest requests follow the account (owner report 12/21)", () => {
  it("ties a guest request by sender.uid", () => {
    assert.deepEqual(adoptionUpdate({sender: {phoneE164: "+1"}}, "U1"),
        {"sender.uid": "U1"});
  });
  it("ties a Guinea->USA request by ownerUid, never sender.uid", () => {
    assert.deepEqual(adoptionUpdate({direction: "to_us", sender: {}}, "U1"),
        {ownerUid: "U1"});
  });
  it("leaves a request that is already someone's", () => {
    assert.equal(adoptionUpdate({sender: {uid: "OTHER"}}, "U1"), null);
    assert.equal(adoptionUpdate({ownerUid: "OTHER"}, "U1"), null);
    assert.equal(adoptionUpdate({sender: {}}, ""), null);
  });
  it("updates only untied docs of the given guests", async () => {
    const writes = [];
    const db = fakeDb({
      packageRequests: [
        {id: "a", data: {submittedByUid: "G", sender: {}}},
        {id: "b", data: {submittedByUid: "G", sender: {uid: "X"}}},
        {id: "d", data: {submittedByUid: "OTHER", sender: {}}},
      ],
      packageAsks: [{id: "c", data: {submittedByUid: "G", sender: {}}}],
    }, writes);
    const n = await adoptGuestRequests(db,
        {fromUids: ["G", "G", ""], toUid: "U1"});
    assert.equal(n, 2);
    assert.deepEqual(writes,
        [["a", {"sender.uid": "U1"}], ["c", {"sender.uid": "U1"}]]);
  });
  it("never throws (a sign-in must not fail)", async () => {
    const broken = {collection: () => {
      throw new Error("down");
    }};
    assert.equal(
        await adoptGuestRequests(broken, {fromUids: ["G"], toUid: "U1"}), 0);
  });
  it("by phone: ties an untied ask and its requests, not others", async () => {
    const writes = [];
    const db = fakeDb({
      packageAsks: [
        {id: "A", data: {sender: {phoneE164: "+12025550101"}}},
        {id: "B", data: {sender: {phoneE164: "+12025550101", uid: "X"}}},
      ],
      packageRequests: [
        {id: "r1", data: {askId: "A", sender: {}}},
        {id: "r2", data: {askId: "A", direction: "to_us", sender: {}}},
        {id: "r3", data: {askId: "B", sender: {}}},
      ],
    }, writes);
    const n = await adoptRequestsByPhone(db,
        {e164: "+12025550101", toUid: "U1"});
    assert.equal(n, 3);
    assert.deepEqual(writes, [["A", {"sender.uid": "U1"}],
      ["r1", {"sender.uid": "U1"}], ["r2", {ownerUid: "U1"}]]);
    assert.equal(await adoptRequestsByPhone(db,
        {e164: "not a phone", toUid: "U1"}), 0);
  });
});
