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

describe("ready: can a company price this? (§10, owner 12/30)", () => {
  // A tiny "JPEG": only the first bytes are read.
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(60, 7)]).toString("base64");
  const BIG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.alloc(260 * 1024, 7)]).toString("base64");
  const TEXT = Buffer.from("not a photo at all").toString("base64");
  const shoesPhone = {id: "l1", kind: "package", inside: {picks: ["phone"],
    electronics: [{id: "phone", quantity: 1, paidCents: 45000,
      model: "iPhone 13"}]}};
  const raw = (over = {}) => ({lang: "en", mode: "air", country: "gn",
    direction: "to_africa", draftId: "d-1", round: 1,
    receiver: {dial: "224", digits: 9},
    photos: [{itemId: "l1", data: JPEG}],
    items: [shoesPhone], ...over});
  const reply = (questions, fixes = []) => ({stop_reason: "end_turn",
    content: [{type: "text", text: JSON.stringify({fixes, questions})}],
    usage: {input_tokens: 2000, output_tokens: 90}});
  const photoQ = {itemId: "l1", text: "The photo shows shoes. Add them?",
    blocking: true, photoIndex: 0, choices: [
      {label: "Add it", action: {type: "focus_field", kind: "",
        field: "contents", country: ""}},
      {label: "Keep", action: {type: "keep", kind: "", field: "",
        country: ""}}]};
  const deps = (callModel, over = {}) => {
    const seen = {calls: [], logs: []};
    return {seen, deps: {
      gate: async () => ({enabled: true, ai: true, ready: true}),
      aiAllowed: async () => true,
      callModel: async (params) => {
        seen.calls.push(params);
        return callModel ? callModel(params) : reply([]);
      },
      log: async (entry) => seen.logs.push(entry),
      now: () => 1000,
      ...over,
    }};
  };
  const rulesOf = (over) => {
    const input = check.cleanInput(raw(over));
    return check.readyRuleQuestions(input, check.cleanReadyInput(raw(over),
        input));
  };

  it("ready off answers exactly what it answered before", async () => {
    const phone = {lang: "fr", mode: "air", country: "gn", items: [
      {id: "l1", kind: "package", inside: {picks: ["other"],
        otherText: "Un téléphone"}}]};
    for (const gate of [{enabled: true}, {enabled: true, ready: false}]) {
      const {seen, deps: d} = deps(null, {gate: async () => gate});
      const extras = {...phone, round: 2, kinds: ["phone"],
        photos: [{itemId: "l1", data: JPEG}],
        receiver: {dial: "232", digits: 8}};
      const before = await check.runCheck(phone, d);
      const after = await check.runCheck(extras, d);
      assert.deepEqual(after, before);
      assert.deepEqual(Object.keys(after), ["questions", "source"]);
      assert.equal("blocking" in after.questions[0], false);
      for (const call of seen.calls) {
        assert.equal(typeof call.messages[0].content, "string");
      }
    }
  });

  it("Guinea with a +232 receiver asks about Sierra Leone", async () => {
    const {deps: d} = deps(null, {gate: async () => ({enabled: true,
      ai: false, ready: true})});
    const out = await check.runCheck(raw({receiver: {dial: "232",
      digits: 8}}), d);
    assert.deepEqual(out, {source: "rules", checked: false, fixes: [],
      questions: [{
        id: "rule-receiver", itemId: null,
        text: "The receiver's number is from Sierra Leone. " +
          "Is it going to Sierra Leone?",
        choices: [
          {label: "Yes, Sierra Leone",
            action: {type: "set_country", country: "sl"}},
          {label: "No, Guinea",
            action: {type: "focus_field", field: "receiverPhone"}},
        ],
        blocking: true}]});
  });

  it("moves to the form's own id for that country, in French", () => {
    const [q] = rulesOf({lang: "fr", receiver: {dial: "+221", digits: 9},
      countries: ["guinea", "senegal", "sierra-leone"]});
    assert.equal(q.text,
        "Le numéro du destinataire est du Sénégal. Le colis va au Sénégal ?");
    assert.deepEqual(q.choices.map((c) => [c.label, c.action]), [
      ["Oui, Sénégal", {type: "set_country", country: "senegal"}],
      ["Non, Guinée", {type: "focus_field", field: "receiverPhone"}],
    ]);
  });

  it("does not ask for +1, the same country, a country the form does not " +
    "offer, or a request to the USA", () => {
    for (const over of [
      {receiver: {dial: "1", digits: 10}},
      {receiver: {dial: "224", digits: 9}},
      {receiver: {dial: "232", digits: 8}, countries: ["gn", "sn"]},
      {receiver: {dial: "224", digits: 9}, direction: "to_usa",
        country: "us"},
      {receiver: {dial: "232", digits: 3}},
      {receiver: null},
    ]) {
      assert.deepEqual(rulesOf(over), [], JSON.stringify(over));
    }
  });

  it("a phone 'bought for $1' must be fixed", () => {
    assert.deepEqual(rulesOf({items: [{...shoesPhone, inside: {
      picks: ["phone"], electronics: [{id: "phone", quantity: 1,
        paidCents: 100}]}}]}), [{id: "rule-paid-l1", itemId: "l1",
      text: "Did you really pay $1 for this phone?",
      choices: [{label: "Change the price",
        action: {type: "focus_field", field: "paid"}}],
      blocking: true}]);
    assert.deepEqual(rulesOf({}), []);
  });

  it("nothing to price: an empty package, a box with no size, 'ab'", () => {
    assert.deepEqual(rulesOf({items: [{id: "p1", kind: "package",
      inside: {picks: [], electronics: []}},
    {id: "p2", kind: "package", inside: {picks: ["other"], otherText: "",
      electronics: []}}]}).map((q) =>
      [q.id, q.text, q.choices[0].action.field, q.blocking]), [
      ["rule-contents-p1", "What is in this package?", "contents", true],
      ["rule-contents-p2", "What is in this package?", "contents", true],
    ]);
    assert.deepEqual(rulesOf({mode: "sea", items: [
      {id: "b1", kind: "box", description: "1 box", count: 1},
      {id: "o1", kind: "other", description: "ab"},
      {id: "o2", kind: "other", description: "TV 55 inch"},
      {id: "b2", kind: "box", box: {size: "medium"}},
    ]}).map((q) => [q.id, q.choices[0].action.field]), [
      ["rule-size-b1", "size"],
      ["rule-contents-o1", "contents"],
    ]);
  });

  it("rule questions still block when the model is down", async () => {
    const over = {receiver: {dial: "232", digits: 8}};
    for (const extra of [
      {callModel: async () => {
        throw Object.assign(new Error("down"), {status: 503});
      }},
      {aiAllowed: async () => false},
      {callModel: null},
    ]) {
      const {deps: d} = deps(null, extra);
      const out = await check.runCheck(raw(over), d);
      assert.deepEqual(out.questions.map((q) => [q.id, q.blocking]),
          [["rule-receiver", true]]);
      assert.equal(out.checked, false);
      assert.equal(out.source, "rules");
    }
  });

  it("sends the photos to the model as images, numbered", async () => {
    const {seen, deps: d} = deps(() => reply([photoQ]));
    const out = await check.runCheck(raw(), d);
    const params = seen.calls[0];
    assert.equal(params.output_config.format.schema, check.READY_SCHEMA);
    assert.equal(params.system[0].text, check.READY_PROMPT);
    const content = params.messages[0].content;
    assert.equal(content[0].type, "text");
    const draft = JSON.parse(content[0].text.slice(
        content[0].text.indexOf("{")));
    assert.deepEqual(draft.photos, [{photo: 0, itemId: "l1"}]);
    assert.ok(draft.items[0].allowed.focus_field.includes("photo"));
    assert.deepEqual(content.slice(1), [
      {type: "text", text: "Photo 0 (item l1):"},
      {type: "image", source: {type: "base64", media_type: "image/jpeg",
        data: JPEG}},
    ]);
    assert.doesNotMatch(content[0].text, /224|d-1/);
    assert.equal(out.source, "ai");
    assert.equal(out.checked, true);
    assert.deepEqual(out.questions, [{id: "ai-1", itemId: "l1",
      text: "The photo shows shoes. Add them?", blocking: true,
      photoIndex: 0, choices: [
        {label: "Add it", action: {type: "focus_field", field: "contents"}},
        {label: "This photo is right", action: {type: "keep"}}]}]);
  });

  it("DeepSeek gets the photos as image_url parts", async () => {
    let body = null;
    const call = check.deepseekCaller({apiKey: "sk-test",
      fetch: async (url, init) => {
        body = JSON.parse(init.body);
        return {ok: true, status: 200, json: async () => ({choices: [
          {finish_reason: "stop", message: {content:
            "{\"fixes\":[],\"questions\":[]}"}}],
        usage: {prompt_tokens: 1500, completion_tokens: 9}})};
      }});
    const {deps: d} = deps(null, {callModel: call});
    const out = await check.runCheck(raw(), d);
    assert.deepEqual(out, {questions: [], fixes: [], source: "none",
      checked: true});
    assert.equal(body.model, "deepseek-v4-flash");
    const user = body.messages[1].content;
    assert.ok(Array.isArray(user));
    assert.equal(user[0].type, "text");
    assert.deepEqual(user[2], {type: "image_url",
      image_url: {url: `data:image/jpeg;base64,${JPEG}`}});
    assert.ok(body.messages[0].content.includes("photoIndex"));
  });

  it("the longer ready caller is used when given", async () => {
    let used = "";
    const {deps: d} = deps(null, {
      callModel: async () => {
        used = "short";
        return reply([]);
      },
      callModelReady: async () => {
        used = "ready";
        return reply([]);
      }});
    await check.runCheck(raw(), d);
    assert.equal(used, "ready");
    assert.ok(check.READY_MODEL_TIMEOUT_MS > check.MODEL_TIMEOUT_MS);
    assert.ok(check.READY_MODEL_TIMEOUT_MS <= 10000);
  });

  it("logs round, photos, blocking and fixes counts - never the photos",
      async () => {
        const {seen, deps: d} = deps(() => reply([photoQ],
            [{itemId: "l3", kind: "phone"}]));
        await check.runCheck(raw({round: 1, kinds: ["phone"],
          receiver: {dial: "232", digits: 8}, items: [shoesPhone,
            {id: "l2", kind: "package", inside: {picks: ["clothes"]}},
            {id: "l3", kind: "package", inside: {picks: ["other"],
              otherText: "aifone"}}]}), d);
        assert.equal(seen.logs.length, 1);
        const log = seen.logs[0];
        assert.equal(log.round, 1);
        assert.equal(log.photoCount, 1);
        assert.equal(log.blocking, 2);
        assert.equal(log.fixes, 1);
        assert.equal(log.ready, true);
        const text = JSON.stringify(log);
        assert.equal(text.includes(JPEG.slice(0, 12)), false);
        assert.doesNotMatch(text, /shoes|base64|aifone/);
      });

  it("from round 2 only a photo question still blocks", async () => {
    const {deps: d} = deps(() => reply([{...photoQ}, {itemId: "l2",
      text: "Which phone is it?", blocking: true, photoIndex: -1,
      choices: [{label: "Write it", action: {type: "focus_field", kind: "",
        field: "model", country: ""}}]}]));
    const out = await check.runCheck(raw({round: 2, items: [shoesPhone,
      {id: "l2", kind: "package", inside: {picks: ["phone"],
        electronics: [{id: "phone", quantity: 1, paidCents: 30000}]}}]}), d);
    // Regression 12/30 (live test): a photo added again after a language
    // switch was checked in round 2 and its question stopped blocking. A photo
    // question always offers "This photo is right", so it can block safely.
    assert.deepEqual(out.questions.map((q) => [q.itemId, q.blocking]),
        [["l1", true], ["l2", false]]);
    assert.equal(out.questions[0].choices[1].label, "This photo is right");
  });

  it("a blocking photo question always offers This photo is right",
      async () => {
        const onlyFix = {...photoQ, choices: [photoQ.choices[0]]};
        const {deps: d} = deps(() => reply([onlyFix]));
        const out = await check.runCheck(raw({round: 3}), d);
        assert.equal(out.questions[0].blocking, true);
        assert.deepEqual(out.questions[0].choices.map((c) =>
          [c.label, c.action.type]), [["Add it", "focus_field"],
          ["This photo is right", "keep"]]);
      });

  it("keep stays in a blocking question only when it is about a photo",
      async () => {
        const vague = {itemId: "l2", text: "What is in this box?",
          blocking: true, photoIndex: -1, choices: [
            {label: "Add what is inside", action: {type: "focus_field",
              kind: "", field: "contents", country: ""}},
            {label: "No", action: {type: "keep", kind: "", field: "",
              country: ""}}]};
        const {deps: d} = deps(() => reply([photoQ, vague]));
        const out = await check.runCheck(raw({mode: "sea", items: [
          {id: "l1", kind: "other", description: "shoes and bags"},
          {id: "l2", kind: "box", description: "1 box",
            box: {size: "large"}}]}), d);
        assert.deepEqual(out.questions.map((q) =>
          [q.itemId, q.blocking, q.photoIndex,
            q.choices.map((c) => c.action.type)]), [
          ["l1", true, 0, ["focus_field", "keep"]],
          ["l2", true, undefined, ["focus_field"]],
        ]);
      });

  it("drops an oversized or non-image photo, keeps the others' numbers",
      () => {
        const over = {photos: [{itemId: "l1", data: BIG},
          {itemId: "l1", data: TEXT}, {itemId: "nope", data: JPEG},
          {itemId: "l1", data: `data:image/jpeg;base64,${JPEG}`},
          {itemId: "l1", data: JPEG}]};
        const input = check.cleanInput(raw(over));
        const ready = check.cleanReadyInput(raw(over), input);
        assert.deepEqual(ready.photos.map((p) => [p.index, p.itemId]),
            [[2, null], [3, "l1"]]);
        assert.equal(ready.photos[1].data, JPEG);
      });

  it("a line the word list moved still gets its photo checked", async () => {
    // Regression 12/30: "carton de vêtements" was moved to Boxes by the word
    // list and the model was never asked, so an ad photo went through.
    const over = {mode: "sea", kinds: ["barrel", "box", "car"],
      items: [{id: "l1", kind: "other", description: "carton de vêtements"}]};
    const flyer = {...photoQ, text: "This photo does not show the items.",
      choices: [{label: "Change the photo", action: {type: "focus_field",
        kind: "", field: "photo", country: ""}}, photoQ.choices[1]]};
    const {seen, deps: d} = deps(() => reply([flyer]));
    const out = await check.runCheck(raw(over), d);
    assert.equal(seen.calls.length, 1);
    assert.deepEqual(out.fixes.map((f) => f.action.kind), ["box"]);
    assert.equal(out.questions.length, 1);
    assert.equal(out.questions[0].photoIndex, 0);
    assert.equal(out.questions[0].blocking, true);
  });

  it("a moved line without a photo is not asked about by the model",
      async () => {
        const over = {mode: "sea", kinds: ["barrel", "box", "car"], photos: [],
          items: [{id: "l1", kind: "other",
            description: "carton de vêtements"}]};
        const {seen, deps: d} = deps(() => reply([photoQ]));
        const out = await check.runCheck(raw(over), d);
        assert.equal(seen.calls.length, 0);
        assert.equal(out.questions.length, 0);
      });

  it("a photoIndex that was not sent is not kept", async () => {
    const {deps: d} = deps(() => reply([{...photoQ, photoIndex: 3}]));
    const out = await check.runCheck(raw(), d);
    assert.equal(out.questions[0].photoIndex, undefined);
    assert.deepEqual(out.questions[0].choices.map((c) => c.action.type),
        ["focus_field"]);
  });

  it("set_country only to a destination the form offers", async () => {
    const move = (country) => ({itemId: "", text: "Is it going to Senegal?",
      blocking: false, photoIndex: -1, choices: [
        {label: "Yes", action: {type: "set_country", kind: "", field: "",
          country}},
        {label: "No", action: {type: "keep", kind: "", field: "",
          country: ""}}]});
    for (const [country, expected] of [["sn", "senegal"],
      ["senegal", "senegal"], ["ml", null], ["gn", null]]) {
      const {deps: d} = deps(() => reply([move(country)]));
      const out = await check.runCheck(raw({countries: ["guinea",
        "senegal"]}), d);
      assert.deepEqual(out.questions.map((q) => q.choices[0].action.country),
          expected ? [expected] : [], country);
    }
  });

  it("at most 3 questions, rules first", async () => {
    const cheap = (id) => ({id, kind: "package", inside: {picks: ["phone"],
      electronics: [{id: "phone", quantity: 1, paidCents: 500}]}});
    const {seen, deps: d} = deps(() => reply([photoQ]));
    const out = await check.runCheck(raw({receiver: {dial: "232",
      digits: 8}, items: [cheap("a"), cheap("b"), cheap("c")]}), d);
    assert.deepEqual(out.questions.map((q) => q.id),
        ["rule-receiver", "rule-paid-a", "rule-paid-b"]);
    assert.equal(seen.calls.length, 0);
    assert.equal(out.checked, false);
  });

  it("the BANNED filter still drops prices and days", async () => {
    const {deps: d} = deps(() => reply([{...photoQ,
      text: "Shoes cost $20 more, add them?"}]));
    assert.deepEqual((await check.runCheck(raw(), d)).questions, []);
  });
});

describe("ready: the wrong picture is fixed, not asked (§10.8)", () => {
  const KINDS = ["phone", "laptop", "tablet", "electronics", "clothes",
    "shoes", "food", "beauty", "medicine", "barrel", "box", "car"];
  const reply = (fixes, questions = []) => async () => ({
    stop_reason: "end_turn",
    content: [{type: "text", text: JSON.stringify({fixes, questions})}]});
  const deps = (callModel, over = {}) => ({
    gate: async () => ({enabled: true, ai: true, ready: true}),
    aiAllowed: async () => true, log: async () => {}, callModel, ...over});
  const air = (items, over = {}) => ({lang: "en", mode: "air", country: "gn",
    direction: "to_africa", kinds: KINDS, items, ...over});
  const other = (id, otherText) => ({id, kind: "package",
    inside: {picks: ["other"], otherText}});

  it("the model moves 'aifone' under Other to Phones", async () => {
    const askToo = {itemId: "l1", text: "Is this a phone?", blocking: false,
      photoIndex: -1, choices: [{label: "Yes, a phone", action: {
        type: "set_kind", kind: "phone", field: "", country: ""}}]};
    const out = await check.runCheck(air([other("l1", "aifone")]),
        deps(reply([{itemId: "l1", kind: "phone"}], [askToo])));
    assert.deepEqual(out, {questions: [], source: "ai", checked: true,
      fixes: [{itemId: "l1", action: {type: "set_kind", kind: "phone"},
        text: "We moved \"aifone\" to Phones."}]});
  });

  it("the word list moves 'Un téléphone' without the model", async () => {
    const out = await check.runCheck(air([other("l1", "Un téléphone")],
        {lang: "fr"}), deps(async () => assert.fail("called")));
    assert.deepEqual(out, {questions: [], source: "rules", checked: false,
      fixes: [{itemId: "l1", action: {type: "set_kind", kind: "phone"},
        text: "Nous avons mis « Un téléphone » dans Téléphones."}]});
  });

  it("a sea box 'Pick up' becomes a car; its size question goes", async () => {
    const sea = {lang: "en", mode: "sea", country: "gn", kinds: KINDS,
      items: [{id: "b1", kind: "box", description: "Pick up"},
        {id: "b2", kind: "box", description: "Toyota Camry 2012",
          box: {size: "large"}}]};
    let sent = null;
    const out = await check.runCheck(sea, deps(async (params) => {
      sent = params;
      return reply([{itemId: "b1", kind: "car"}])();
    }));
    assert.deepEqual(out.fixes.map((f) => [f.itemId, f.action.kind]),
        [["b2", "car"], ["b1", "car"]]);
    assert.deepEqual(out.questions, []);
    // The size-question line was still offered to the model to move.
    const draft = JSON.parse(sent.messages[0].content[0].text.slice(
        sent.messages[0].content[0].text.indexOf("{")));
    const b1 = draft.items.find((i) => i.id === "b1");
    assert.equal(b1.alreadyAsked, undefined);
    assert.deepEqual(b1.allowed.fix, ["car", "barrel"]);
  });

  it("only to a kind the form offers, never on a price to fix", async () => {
    const out = await check.runCheck(air([other("l1", "aifone"),
      other("l2", "samsoung"), {id: "l3", kind: "package", inside: {
        picks: ["phone", "other"], otherText: "shoes", electronics: [
          {id: "phone", quantity: 1, paidCents: 100}]}}],
    {kinds: ["laptop"]}), deps(reply([{itemId: "l1", kind: "phone"},
      {itemId: "l2", kind: "laptop"}, {itemId: "l3", kind: "laptop"},
      {itemId: "l9", kind: "laptop"}])));
    assert.deepEqual(out.fixes.map((f) => [f.itemId, f.action.kind]),
        [["l2", "laptop"]]);
    assert.deepEqual(out.questions.map((q) => q.id), ["rule-paid-l3"]);
  });

  it("no kinds sent = no fixes: the word list asks as before", async () => {
    const out = await check.runCheck(air([other("l1", "telephone")],
        {kinds: undefined}), deps(null));
    assert.deepEqual(out.fixes, []);
    assert.deepEqual(out.questions.map((q) => [q.id, q.blocking]),
        [["wl-l1", false]]);
  });

  it("a submitted request keeps a small, clean autoFixed", () => {
    assert.deepEqual(check.cleanAutoFixed([
      {itemId: "l1", from: "other", to: "phone", text: "x"},
      {itemId: "b1", from: "box", to: "car"},
      {itemId: "l2", from: "other", to: "rocket"},
      {itemId: "bad id/", from: "other", to: "phone"},
      {itemId: "l3", from: "box", to: "box"},
      "nope",
    ]), [{itemId: "l1", from: "other", to: "phone"},
      {itemId: "b1", from: "box", to: "car"}]);
    assert.deepEqual(check.cleanAutoFixed("x"), []);
    assert.equal(check.cleanAutoFixed(Array.from({length: 20}, (_, i) =>
      ({itemId: `l${i}`, from: "other", to: "phone"}))).length, 5);
  });
});
