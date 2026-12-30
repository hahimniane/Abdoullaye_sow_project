"use strict";

const assert = require("node:assert/strict");
const {after, before, beforeEach, describe, it} = require("node:test");
const admin = require("firebase-admin");

// The check before Send (docs/AI_REQUEST_CHECK.md), run through the real
// callable against the Firestore emulator. The Anthropic API is never
// called: global.fetch stands in for api.anthropic.com, so the official SDK
// path (request shape, stop_reason, usage) is exercised end to end.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error(
      "Run this through `npm run test:ai-check` (firebase emulators:exec). " +
      "A direct node --test run would write into the real project.");
}

process.env.FUNCTIONS_EMULATOR = "true";
process.env.ANTHROPIC_API_KEY = "sk-ant-test-stub-never-sent";

const functions = require("../index");
const db = admin.firestore();

const GUEST = {firebase: {sign_in_provider: "anonymous"}};
const call = (name, data, auth = {uid: "ai-check-guest", token: GUEST}) =>
  functions[name].run({auth, data, rawRequest: {}});

const realFetch = global.fetch;
let sent = [];
let reply = null;

function modelReply(questions, stop = "end_turn") {
  return {
    id: "msg_stub",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    stop_reason: stop,
    stop_sequence: null,
    content: [{type: "thinking", thinking: "", signature: "x"},
      {type: "text", text: JSON.stringify({questions})}],
    usage: {input_tokens: 1400, output_tokens: 120,
      cache_creation_input_tokens: 0, cache_read_input_tokens: 0},
  };
}

const ASDF = {itemId: "l2", text: "Qu'y a-t-il dans ce colis ?", choices: [
  {label: "Écrire", action: {type: "focus_field", kind: "",
    field: "description"}},
  {label: "Non", action: {type: "keep", kind: "", field: ""}},
]};

const draft = (items) => ({
  lang: "fr", mode: "air", country: "gn", direction: "to_africa",
  draftId: "draft-1",
  kinds: ["phone", "laptop", "tablet", "electronics", "clothes", "shoes",
    "food", "beauty", "medicine"],
  // Sent by mistake: must never reach the model.
  sender: {name: "Fatou Diallo", phoneE164: "+19175177935"},
  items,
});
const PHONE = {id: "l1", kind: "package", description: "", count: 1,
  inside: {picks: ["other"], otherText: "Un téléphone", electronics: []}};
const GIBBERISH = {id: "l2", kind: "package", description: "", count: 1,
  inside: {picks: ["other"], otherText: "asdf", electronics: []}};

async function setSwitch(value) {
  const ref = db.collection("platformConfig").doc("requestAiCheck");
  if (value === null) await ref.delete();
  else await ref.set(value);
}

async function logs() {
  const snap = await db.collection("aiCheckLog").get();
  return snap.docs.map((doc) => doc.data());
}

describe("checkPackageRequestDraft", () => {
  before(() => {
    global.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!String(url).startsWith("https://api.anthropic.com/")) {
        return realFetch(input, init);
      }
      sent.push({url: String(url), headers: init?.headers,
        body: JSON.parse(init.body)});
      return new Response(JSON.stringify(reply), {status: 200,
        headers: {"content-type": "application/json"}});
    };
  });

  after(async () => {
    global.fetch = realFetch;
    await setSwitch(null);
  });

  beforeEach(async () => {
    sent = [];
    reply = modelReply([ASDF]);
    const old = await db.collection("aiCheckLog").get();
    await Promise.all(old.docs.map((doc) => doc.ref.delete()));
  });

  it("is off by default: the form is told, the check answers nothing",
      async () => {
        await setSwitch(null);
        const options = await call("listPackageRequestOptions", {});
        assert.equal(options.aiCheck, false);
        const result = await call("checkPackageRequestDraft",
            draft([PHONE, GIBBERISH]));
        assert.deepEqual(result, {questions: [], source: "none"});
        assert.equal(sent.length, 0);
      });

  it("needs a session (a guest's anonymous one is enough)", async () => {
    await setSwitch({enabled: true});
    await assert.rejects(call("checkPackageRequestDraft", draft([PHONE]),
        null), {code: "unauthenticated"});
  });

  it("asks 'Is this a phone?' from the word list, without the model",
      async () => {
        await setSwitch({enabled: true});
        const options = await call("listPackageRequestOptions", {});
        assert.equal(options.aiCheck, true);
        const result = await call("checkPackageRequestDraft",
            draft([PHONE]));
        assert.equal(result.source, "rules");
        assert.deepEqual(result.questions, [{id: "wl-l1", itemId: "l1",
          text: "Est-ce un téléphone ?", choices: [
            {label: "Oui, un téléphone",
              action: {type: "set_kind", kind: "phone"}},
            {label: "Non", action: {type: "keep"}},
          ]}]);
        assert.equal(sent.length, 0);
      });

  it("asks the model about the rest, item facts only, and logs the cost",
      async () => {
        await setSwitch({enabled: true});
        const result = await call("checkPackageRequestDraft",
            draft([PHONE, GIBBERISH]));
        assert.equal(result.source, "ai");
        assert.deepEqual(result.questions.map((q) => [q.itemId, q.text]), [
          ["l1", "Est-ce un téléphone ?"],
          ["l2", "Qu'y a-t-il dans ce colis ?"],
        ]);
        assert.equal(sent.length, 1);
        const body = sent[0].body;
        assert.equal(sent[0].url, "https://api.anthropic.com/v1/messages");
        assert.equal(body.model, "claude-opus-5-5");
        assert.equal(body.max_tokens, 1000);
        assert.equal(body.output_config.effort, "low");
        assert.equal(body.output_config.format.type, "json_schema");
        const text = JSON.stringify(body);
        assert.doesNotMatch(text, /Fatou|Diallo|9175177935|draft-1/);
        assert.match(text, /asdf/);

        const entries = await logs();
        assert.equal(entries.length, 1);
        assert.equal(entries[0].inputTokens, 1400);
        assert.equal(entries[0].outputTokens, 120);
        assert.equal(entries[0].aiQuestions, 1);
        assert.equal(entries[0].ok, true);
        assert.doesNotMatch(JSON.stringify(entries[0]), /asdf|téléphone/);
      });

  it("a refusal keeps the word-list question and logs why", async () => {
    await setSwitch({enabled: true});
    reply = modelReply([ASDF], "refusal");
    const result = await call("checkPackageRequestDraft",
        draft([PHONE, GIBBERISH]));
    assert.deepEqual(result.questions.map((q) => q.id), ["wl-l1"]);
    assert.equal(result.source, "rules");
    const entries = await logs();
    assert.equal(entries[0].ok, false);
    assert.equal(entries[0].reason, "refusal");
  });

  it("a model question about an item that is not there is dropped",
      async () => {
        await setSwitch({enabled: true});
        reply = modelReply([{...ASDF, itemId: "l7"}]);
        const result = await call("checkPackageRequestDraft",
            draft([GIBBERISH]));
        assert.deepEqual(result, {questions: [], source: "none"});
      });

  it("ai: false keeps the word list and never calls the model",
      async () => {
        await setSwitch({enabled: true, ai: false});
        const result = await call("checkPackageRequestDraft",
            draft([PHONE, GIBBERISH]));
        assert.deepEqual(result.questions.map((q) => q.id), ["wl-l1"]);
        assert.equal(sent.length, 0);
        assert.equal((await logs()).length, 0);
      });

  it("ready (§10): the form is told, rules block, photos never logged",
      async () => {
        await setSwitch({enabled: true});
        assert.equal((await call("listPackageRequestOptions", {})).aiReady,
            false);
        await setSwitch({enabled: true, ai: false, ready: true});
        const options = await call("listPackageRequestOptions", {});
        assert.equal(options.aiCheck, true);
        assert.equal(options.aiReady, true);
        const result = await call("checkPackageRequestDraft", {
          ...draft([PHONE]), round: 1,
          receiver: {dial: "232", digits: 8}});
        assert.deepEqual(result.questions.map((q) => [q.id, q.blocking]),
            [["rule-receiver", true]]);
        assert.deepEqual(result.fixes.map((f) => f.action.kind), ["phone"]);
        assert.equal(result.checked, false);
        assert.equal(sent.length, 0);
      });

  it("a bad shape answers nothing", async () => {
    await setSwitch({enabled: true});
    assert.deepEqual(await call("checkPackageRequestDraft", {items: 3}),
        {questions: [], source: "none"});
  });
});
