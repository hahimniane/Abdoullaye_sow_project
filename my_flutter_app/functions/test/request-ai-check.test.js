"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");

const check = require("../request_ai_check");
const cases = require("./fixtures/request-ai-check-cases.json");

// The check before Send (docs/AI_REQUEST_CHECK.md). The fixture is shared
// with admin_web/src/lib/request-check.test.ts: the website keeps its own
// copy of the word list and the validation, and both must answer the same.

describe("the word list (no AI)", () => {
  for (const c of cases.wordList) {
    it(c.name, () => {
      assert.deepEqual(
          check.wordListQuestions(check.cleanInput(c.input)), c.expected);
    });
  }
});

describe("validating questions", () => {
  for (const c of cases.validate) {
    it(c.name, () => {
      assert.deepEqual(
          check.validateQuestions(c.raw, check.cleanInput(c.input),
              c.options),
          c.expected);
    });
  }
});

describe("the input keeps only item facts", () => {
  it("drops names, phones, addresses and photos sent by mistake", () => {
    const input = check.cleanInput({
      lang: "fr", mode: "air", country: "GN", direction: "to_africa",
      draftId: "d-1",
      sender: {name: "Fatou", phoneE164: "+19175177935"},
      address: "12 Main St",
      items: [{id: "l1", kind: "package", description: "", count: 1,
        photoPaths: ["a.jpg"], name: "Awa",
        inside: {picks: ["other", "nope"], otherText: "Un téléphone",
          electronics: []}}],
    });
    assert.deepEqual(input, {
      lang: "fr", stage: "send", mode: "air", country: "gn",
      direction: "to_africa", draftId: "d-1", kinds: null,
      items: [{id: "l1", kind: "package", description: "", count: 1,
        inside: {picks: ["other"], otherText: "Un téléphone",
          electronics: []}}],
    });
  });

  it("answers null when there is nothing to check", () => {
    assert.equal(check.cleanInput(null), null);
    assert.equal(check.cleanInput({items: []}), null);
    assert.equal(check.cleanInput({items: [{id: "x", kind: "rocket"}]}),
        null);
  });

  it("keeps a car's year, make and model, never its VIN", () => {
    const input = check.cleanInput({mode: "sea", items: [{id: "c", kind: "car",
      car: {year: 2015, make: "Toyota", model: "Camry", vin: "1HGCM82633A0",
        runs: true}}]});
    assert.deepEqual(input.items[0].car,
        {year: "2015", make: "Toyota", model: "Camry", runs: true});
  });

  it("masks a phone number or an email typed as an item", () => {
    assert.equal(check.redact("call +1 (917) 517-7935 please"),
        "call [number] please");
    assert.equal(check.redact("awa@example.com"), "[email]");
    assert.equal(check.redact("2015 Toyota, 2 boxes 18x18x24"),
        "2015 Toyota, 2 boxes 18x18x24");
  });
});

describe("the model request", () => {
  const input = check.cleanInput({lang: "fr", mode: "sea", country: "gn",
    items: [
      {id: "s1", kind: "other", description: "Mariama 917 517 7935"},
      {id: "s2", kind: "other", description: "box"},
    ]});

  it("is Opus 5.5 at low effort with a JSON schema and a small budget", () => {
    const params = check.buildModelRequest(input, ["s2"]);
    assert.equal(params.model, "claude-opus-5-5");
    assert.equal(params.max_tokens, 1000);
    assert.equal(params.output_config.effort, "low");
    assert.equal(params.output_config.format.type, "json_schema");
    assert.deepEqual(params.output_config.format.schema, check.OUTPUT_SCHEMA);
    assert.equal(params.thinking, undefined);
    assert.equal(params.fallbacks, undefined);
  });

  it("sends only unasked items, masked, with what each may be asked", () => {
    const params = check.buildModelRequest(input, ["s2"]);
    const body = params.messages[0].content;
    assert.match(body, /Answer in French/);
    const draft = JSON.parse(body.slice(body.indexOf("{")));
    assert.deepEqual(draft.items, [{id: "s1", kind: "other", count: 1,
      words: "Mariama [number]",
      allowed: {set_kind: ["barrel", "box", "car"],
        focus_field: ["description", "mode"]}}]);
    assert.doesNotMatch(body, /7935/);
  });
});

describe("reading the model's answer", () => {
  const text = (value) => ({type: "text", text: value});

  it("reads a finished answer", () => {
    assert.deepEqual(check.readModelAnswer({stop_reason: "end_turn",
      content: [{type: "thinking", thinking: ""}, text("{\"questions\":[]}")]}),
    {ok: true, value: {questions: []}});
  });

  it("checks stop_reason before reading content", () => {
    for (const stop of ["refusal", "max_tokens", "pause_turn"]) {
      assert.deepEqual(check.readModelAnswer({stop_reason: stop,
        content: [text("{\"questions\":[]}")]}), {ok: false, reason: stop});
    }
    assert.equal(check.readModelAnswer({stop_reason: "end_turn",
      content: [text("{nope")]}).reason, "bad_json");
    assert.equal(check.readModelAnswer(null).ok, false);
  });
});

describe("the rate limits", () => {
  it("counts the caller's address and the session's draft", () => {
    assert.deepEqual(check.aiCheckLimits({uid: "u1", draftId: "d9"}), [
      {kind: "address", name: "requestAiCheckAddress", limit: 30,
        windowSeconds: 3600},
      {kind: "identity", identity: "u1|d9", name: "requestAiCheckDraft",
        limit: 6, windowSeconds: 3600},
    ]);
  });
});

describe("one check end to end (model stubbed)", () => {
  const phone = {lang: "fr", mode: "air", country: "gn", items: [
    {id: "l1", kind: "package", inside: {picks: ["other"],
      otherText: "Un téléphone"}},
    {id: "l2", kind: "package", inside: {picks: ["other"],
      otherText: "asdf"}},
  ]};
  const answer = (questions, stop = "end_turn") => ({
    stop_reason: stop,
    content: [{type: "text", text: JSON.stringify({questions})}],
    usage: {input_tokens: 1200, output_tokens: 150,
      cache_read_input_tokens: 0, cache_creation_input_tokens: 0},
  });
  const what = {itemId: "l2", text: "Qu'y a-t-il dans ce colis ?",
    choices: [{label: "Écrire", action: {type: "focus_field", kind: "",
      field: "description"}}, {label: "Non", action: {type: "keep",
      kind: "", field: ""}}]};
  const deps = (over = {}) => {
    const seen = {calls: [], logs: []};
    return {seen, deps: {
      gate: async () => ({enabled: true}),
      aiAllowed: async () => true,
      callModel: async (params) => {
        seen.calls.push(params);
        return answer([what]);
      },
      log: async (entry) => seen.logs.push(entry),
      now: () => 1000,
      ...over,
    }};
  };

  it("answers nothing and calls nobody when the switch is off", async () => {
    const {seen, deps: d} = deps({gate: async () => ({enabled: false})});
    assert.deepEqual(await check.runCheck(phone, d),
        {questions: [], source: "none"});
    assert.equal(seen.calls.length, 0);
  });

  it("asks the word list first, then the model about the rest", async () => {
    const {seen, deps: d} = deps();
    const result = await check.runCheck(phone, d);
    assert.equal(result.source, "ai");
    assert.deepEqual(result.questions.map((q) => [q.id, q.itemId, q.text]), [
      ["wl-l1", "l1", "Est-ce un téléphone ?"],
      ["ai-1", "l2", "Qu'y a-t-il dans ce colis ?"],
    ]);
    assert.equal(seen.calls.length, 1);
    assert.doesNotMatch(seen.calls[0].messages[0].content, /"id":"l1"/);
  });

  it("logs tokens and counts, never the words", async () => {
    const {seen, deps: d} = deps();
    await check.runCheck(phone, d);
    assert.equal(seen.logs.length, 1);
    const log = seen.logs[0];
    assert.equal(log.inputTokens, 1200);
    assert.equal(log.outputTokens, 150);
    assert.equal(log.aiQuestions, 1);
    assert.equal(log.ruleQuestions, 1);
    assert.doesNotMatch(JSON.stringify(log), /asdf|téléphone|Qu'y/);
  });

  it("skips the model when the word list already has 2", async () => {
    const {seen, deps: d} = deps();
    const result = await check.runCheck({...phone, items: [
      phone.items[0], {...phone.items[0], id: "l3"}, phone.items[1]]}, d);
    assert.equal(result.source, "rules");
    assert.equal(result.questions.length, 2);
    assert.equal(seen.calls.length, 0);
  });

  it("skips the model when ai is off or over the limit", async () => {
    for (const over of [{gate: async () => ({enabled: true, ai: false})},
      {aiAllowed: async () => false},
      {aiAllowed: async () => {
        throw new Error("limits store down");
      }},
      {callModel: null}]) {
      const {seen, deps: d} = deps(over);
      const result = await check.runCheck(phone, d);
      assert.deepEqual(result.questions.map((q) => q.id), ["wl-l1"]);
      assert.equal(result.source, "rules");
      assert.equal(seen.calls.length, 0);
    }
  });

  it("a refusal, a cut answer or an error asks nothing more", async () => {
    for (const callModel of [
      async () => answer([what], "refusal"),
      async () => answer([what], "max_tokens"),
      async () => {
        throw Object.assign(new Error("slow"), {status: 529});
      },
    ]) {
      const {seen, deps: d} = deps({callModel});
      const result = await check.runCheck(phone, d);
      assert.deepEqual(result.questions.map((q) => q.id), ["wl-l1"]);
      assert.equal(seen.logs.length, 1);
      assert.equal(seen.logs[0].ok, false);
    }
  });

  it("drops what the model made up", async () => {
    const {deps: d} = deps({callModel: async () => answer([
      {...what, itemId: "l9"},
      {...what, text: "Ça coûte 50 $"},
    ])});
    const result = await check.runCheck(phone, d);
    assert.deepEqual(result.questions.map((q) => q.id), ["wl-l1"]);
  });

  it("answers nothing for a bad shape", async () => {
    const {seen, deps: d} = deps();
    assert.deepEqual(await check.runCheck({items: "x"}, d),
        {questions: [], source: "none"});
    assert.equal(seen.calls.length, 0);
  });
});

describe("deepseekCaller (owner 12/19: the support chat's key)", () => {
  const params = () => check.buildModelRequest(check.cleanInput({lang: "fr",
    mode: "air", country: "GN", direction: "to_africa",
    items: [{id: "p1", kind: "other", description: "Un téléphone",
      count: 1}]}));
  const reply = (body, ok = true, status = 200) => async () => ({ok, status,
    json: async () => body});

  it("sends JSON mode with the schema, answers a Messages shape", async () => {
    let sent = null;
    const call = check.deepseekCaller({apiKey: "sk-test",
      fetch: async (url, init) => {
        sent = {url, body: JSON.parse(init.body),
          auth: init.headers.authorization};
        return reply({model: "deepseek-v4-flash",
          choices: [{finish_reason: "stop",
            message: {content: "{\"questions\":[]}"}}],
          usage: {prompt_tokens: 900, completion_tokens: 12}})();
      }});
    const res = await call(params());
    assert.equal(sent.url, "https://api.deepseek.com/chat/completions");
    assert.equal(sent.auth, "Bearer sk-test");
    assert.deepEqual(sent.body.response_format, {type: "json_object"});
    assert.ok(sent.body.messages[0].content.includes("JSON schema"));
    assert.equal(res.stop_reason, "end_turn");
    assert.deepEqual(check.readModelAnswer(res),
        {ok: true, value: {questions: []}});
    assert.equal(res.usage.input_tokens, 900);
  });

  it("drops a cut-off answer; an HTTP error keeps its status", async () => {
    const cut = check.deepseekCaller({apiKey: "sk-test", fetch: reply(
        {choices: [{finish_reason: "length", message: {content: "{"}}]})});
    assert.equal(check.readModelAnswer(await cut(params())).ok, false);
    const bad = check.deepseekCaller({apiKey: "sk-test",
      fetch: reply({error: {message: "bad key"}}, false, 401)});
    await assert.rejects(bad(params()), (e) => e.status === 401);
  });

  it("gives up after the timeout", async () => {
    const slow = check.deepseekCaller({apiKey: "sk-test", timeoutMs: 30,
      fetch: (url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          const e = new Error("aborted");
          e.name = "AbortError";
          reject(e);
        });
      })});
    await assert.rejects(slow(params()), (e) => e.name === "TimeoutError");
  });
});

describe("is it electronic? (while filling in, owner 12/19)", () => {
  const raw = (...words) => ({stage: "electronics", lang: "fr", mode: "air",
    country: "gn", items: words.map((otherText, i) => ({id: `l${i + 1}`,
      kind: "package", inside: {picks: ["other"], otherText}}))});
  const reply = (value, stop = "end_turn") => async () => ({
    stop_reason: stop, content: [{type: "text",
      text: JSON.stringify(value)}]});
  const deps = (callModel, over = {}) => ({
    gate: async () => ({enabled: true, ai: true}),
    aiAllowed: async () => true, log: async () => {}, callModel, ...over});

  it("takes the model's word for a misspelled device", async () => {
    let sent = null;
    const logs = [];
    const out = await check.runCheck(raw("aifone", "bazin"), deps(
        async (params) => {
          sent = params;
          return reply({items: [{id: "l1", kind: "phone"},
            {id: "l2", kind: "none"}]})();
        }, {log: async (row) => logs.push(row)}));
    assert.deepEqual(out, {questions: [], source: "ai", checked: true,
      electronics: [{id: "l1", kind: "phone"}]});
    assert.deepEqual(JSON.parse(sent.messages[0].content), {items: [
      {id: "l1", words: "aifone"}, {id: "l2", words: "bazin"}]});
    assert.equal(sent.output_config.format.schema, check.ELECTRONICS_SCHEMA);
    assert.equal(logs[0].stage, "electronics");
    assert.equal(JSON.stringify(logs).includes("aifone"), false);
  });

  it("masks a phone number typed as the item", async () => {
    let sent = "";
    await check.runCheck(raw("appelez +1 917 555 0100"), deps(
        async (params) => {
          sent = params.messages[0].content;
          return reply({items: [{id: "l1", kind: "none"}]})();
        }));
    assert.equal(sent.includes("917"), false);
  });

  it("falls back to the word list when the model fails", async () => {
    const expected = {questions: [], source: "rules", checked: false,
      electronics: [{id: "l1", kind: "phone"}]};
    const bad = [
      async () => {
        throw new Error("down");
      },
      reply({items: [{id: "l1", kind: "phone"}]}, "max_tokens"),
      reply({items: []}),
      reply({items: [{id: "l1", kind: "car"}]}),
      null,
    ];
    for (const call of bad) {
      assert.deepEqual(await check.runCheck(raw("telephone"), deps(call)),
          expected);
    }
    assert.deepEqual(await check.runCheck(raw("telephone"), deps(
        reply({items: []}), {aiAllowed: async () => false})), expected);
  });

  it("a phone already ticked does not hide a second one", async () => {
    const two = raw("telephone samsung");
    two.items[0].inside.picks = ["phone", "other"];
    assert.deepEqual((await check.runCheck(two, deps(null))).electronics,
        [{id: "l1", kind: "phone"}]);
  });

  it("never calls the model by sea, without words or switched off",
      async () => {
        const never = async () => assert.fail("called");
        assert.deepEqual((await check.runCheck({...raw("phone"), mode: "sea"},
            deps(never))).electronics, []);
        assert.deepEqual((await check.runCheck(raw(""), deps(never)))
            .electronics, []);
        assert.deepEqual(await check.runCheck(raw("phone"), deps(never,
            {gate: async () => ({enabled: false})})),
        {questions: [], source: "none"});
      });

  it("has its own, larger limits", () => {
    assert.deepEqual(check.aiCheckLimits({uid: "u1", draftId: "d9",
      stage: "electronics"}), [
      {kind: "address", name: "requestElectronicsAddress", limit: 90,
        windowSeconds: 3600},
      {kind: "identity", identity: "u1|d9", name: "requestElectronicsDraft",
        limit: 20, windowSeconds: 3600},
    ]);
  });

  it("DeepSeek gets this check's schema, thinking off", async () => {
    let body = null;
    const call = check.deepseekCaller({apiKey: "sk-test",
      fetch: async (url, init) => {
        body = JSON.parse(init.body);
        return {ok: true, status: 200, json: async () => ({choices: [
          {finish_reason: "stop", message: {content:
            "{\"items\":[{\"id\":\"l1\",\"kind\":\"laptop\"}]}"}}]})};
      }});
    const out = await check.runCheck(raw("labtop"), deps(call));
    assert.deepEqual(out.electronics, [{id: "l1", kind: "laptop"}]);
    assert.deepEqual(body.thinking, {type: "disabled"});
    assert.ok(body.messages[0].content.includes("\"none\""));
    assert.equal(body.messages[0].content.includes("\"questions\""), false);
  });
});
