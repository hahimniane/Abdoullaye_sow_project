/**
 * The numbers of a request found on Laawol stay off the request until the
 * customer accepts (docs/REQUEST_CONTACT.md): the pure rules.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const contact = require("../request_contact");

const record = (extra = {}) => ({
  businessId: "biz-1", foundVia: "laawol", channel: "web",
  sender: {name: "Fatou Diallo", phoneE164: "+16465550001", uid: "u1"},
  receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
  ...extra,
});

test("only a request that came through Laawol is sealed", () => {
  assert.equal(contact.shouldSeal(record()), true);
  assert.equal(contact.shouldSeal(record({foundVia: "business"})), false,
      "the business's own link or QR: its own customer");
  assert.equal(contact.shouldSeal(record({foundVia: ""})), false,
      "a client from before price lists");
  assert.equal(contact.shouldSeal(record({foundVia: undefined})), false);
  assert.equal(contact.shouldSeal(null), false);
});

test("a price agreed in the form is already accepted: nothing hidden", () => {
  assert.equal(contact.shouldSeal(record(), {confirmedByForm: true}), false);
});

test("an ask to several businesses keeps its own way of hiding", () => {
  assert.equal(contact.shouldSeal(record({askId: "ask-1"})), false);
});

test("nothing to hide when there is no number", () => {
  assert.equal(contact.shouldSeal(record({
    sender: {name: "A", phoneE164: ""},
    receiver: {name: "B", phoneE164: ""}})), false);
});

test("sealing takes both numbers off and keeps everything else", () => {
  const input = record();
  const {record: sealed, contact: aside} = contact.seal(input);
  assert.equal(sealed.contactSealed, true);
  assert.deepEqual(sealed.sender,
      {name: "Fatou Diallo", phoneE164: "", uid: "u1"});
  assert.deepEqual(sealed.receiver, {name: "Mariama Bah", phoneE164: ""});
  assert.equal(sealed.businessId, "biz-1");
  assert.deepEqual(aside, {businessId: "biz-1",
    sender: {phoneE164: "+16465550001"},
    receiver: {phoneE164: "+224620000000"}});
  assert.ok(!JSON.stringify(sealed).includes("6465550001"));
  // The input is not changed.
  assert.equal(input.sender.phoneE164, "+16465550001");
  assert.equal(input.contactSealed, undefined);
});

test("the server reads a sealed request with its numbers", () => {
  const {record: sealed, contact: aside} = contact.seal(record());
  const shown = contact.withContact(sealed, aside);
  assert.equal(shown.sender.phoneE164, "+16465550001");
  assert.equal(shown.receiver.phoneE164, "+224620000000");
  assert.equal(shown.sender.uid, "u1");
  assert.equal(contact.senderPhone(sealed, aside), "+16465550001");
  // A lost contact document reads as no number, never a crash.
  assert.equal(contact.senderPhone(sealed, null), "");
  assert.equal(contact.withContact(sealed, undefined).receiver.phoneE164, "");
});

test("a request that is not sealed is read as it is", () => {
  const open = record();
  assert.equal(contact.withContact(open, {sender: {phoneE164: "+1999"}}),
      open);
  assert.equal(contact.senderPhone(open, null), "+16465550001");
  assert.deepEqual(contact.unsealPatch(open, null, 5), {});
  assert.equal(contact.isSealed(open), false);
  assert.equal(contact.isSealed({contactSealed: "true"}), false);
});

test("unsealing writes the numbers back, once", () => {
  const {record: sealed, contact: aside} = contact.seal(record());
  const patch = contact.unsealPatch(sealed, aside, 1700000000000);
  assert.deepEqual(patch, {
    sender: {name: "Fatou Diallo", phoneE164: "+16465550001", uid: "u1"},
    receiver: {name: "Mariama Bah", phoneE164: "+224620000000"},
    contactSealed: false, contactShownAtMs: 1700000000000});
  const after = {...sealed, ...patch};
  assert.deepEqual(contact.unsealPatch(after, aside, 1700000000001), {});
  assert.equal(contact.senderPhone(after, null), "+16465550001");
});
