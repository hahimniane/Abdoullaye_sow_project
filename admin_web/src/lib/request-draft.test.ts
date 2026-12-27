import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { emptySendDraft } from "./package-compare.ts";
import { createDraftSaver, phoneDraftFields, SAVE_DRAFT_ACTION, SAVE_DRAFT_CALLABLE, toAfricaDraftFields, toUsDraftFields, type DraftSaveRequest } from "./request-draft.ts";
import { emptyToUsDraft } from "./to-us-route.ts";

function setup(send?: (request: DraftSaveRequest) => unknown) {
  const sent: DraftSaveRequest[] = [];
  const timers = new Map<number, { run: () => void; ms: number }>();
  let next = 0;
  let ids = 0;
  const saver = createDraftSaver({
    form: "to_us",
    lang: "fr",
    firstStep: "who",
    send: (request) => {
      sent.push(request);
      return send?.(request);
    },
    newId: () => `draft-${(ids += 1)}-abcdefghijkl`,
    setTimer: (run, ms) => {
      timers.set((next += 1), { run, ms });
      return next;
    },
    clearTimer: (timer) => timers.delete(timer as number),
  });
  const tick = () => {
    const due = [...timers.values()];
    timers.clear();
    for (const timer of due) timer.run();
  };
  return { saver, sent, timers, tick };
}

describe("unsent request draft saver", () => {
  it("is folded into the options callable", () => {
    assert.equal(SAVE_DRAFT_CALLABLE, "listPackageRequestOptions");
    assert.equal(SAVE_DRAFT_ACTION, "saveDraft");
  });

  it("saves nothing on the first screen, whatever changes there", () => {
    const { saver, sent, timers } = setup();
    saver.update("who", {});
    saver.update("who", { senderName: "Prefilled" });
    saver.flush();
    assert.equal(sent.length, 0);
    assert.equal(timers.size, 0);
  });

  it("saves at once when the screen changes, forward and back", () => {
    const { saver, sent } = setup();
    saver.update("who", {});
    saver.update("guinea", { startedBy: "sender" });
    saver.update("who", { startedBy: "sender" });
    assert.deepEqual(sent.map((r) => r.step), ["guinea", "who"]);
    assert.deepEqual(
      { ...sent[0] },
      { action: "saveDraft", draftId: "draft-1-abcdefghijkl", form: "to_us", source: "web", platform: "web", appVersion: "", lang: "fr", step: "guinea", fields: { startedBy: "sender" }, errors: [] },
    );
  });

  it("waits 4 seconds after the last keystroke", () => {
    const { saver, sent, timers, tick } = setup();
    saver.update("guinea", {});
    saver.update("guinea", { senderName: "A" });
    saver.update("guinea", { senderName: "Al" });
    assert.equal(sent.length, 1);
    assert.deepEqual([...timers.values()].map((t) => t.ms), [4000]);
    tick();
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1].fields, { senderName: "Al" });
  });

  it("clears a box that was emptied", () => {
    const { saver, sent, tick } = setup();
    saver.update("guinea", { senderName: "Al" });
    saver.update("guinea", {});
    tick();
    assert.deepEqual(sent[1].fields, { senderName: "" });
  });

  it("sends each refusal once, with its codes", () => {
    const { saver, sent } = setup();
    saver.update("guinea", {});
    saver.refused("guinea", ["sender_phone_invalid"]);
    saver.refused("guinea", []);
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1].errors, [{ step: "guinea", codes: ["sender_phone_invalid"] }]);
    saver.update("usa", {});
    assert.deepEqual(sent[2].errors, []);
  });

  it("saves once when the page is hidden, only if something changed", () => {
    const { saver, sent, timers } = setup();
    saver.update("guinea", {});
    saver.flush();
    assert.equal(sent.length, 1);
    saver.update("guinea", { senderName: "Al" });
    saver.flush();
    saver.flush();
    assert.equal(sent.length, 2);
    assert.equal(timers.size, 0);
  });

  it("swallows a failed save and keeps the refusal for the next one", async () => {
    let fail = true;
    const { saver, sent } = setup(() => (fail ? Promise.reject(new Error("offline")) : undefined));
    saver.update("guinea", {});
    saver.refused("guinea", ["sender_name_required"]);
    await new Promise((resolve) => setImmediate(resolve));
    fail = false;
    saver.flush();
    assert.deepEqual(sent.at(-1)?.errors, [{ step: "guinea", codes: ["sender_name_required"] }]);
  });

  it("starts a new draft after a send, and the same answers shown again are not one", () => {
    const { saver, sent } = setup();
    saver.update("review", { senderName: "Al" });
    saver.sent();
    assert.equal(saver.draftId(), "draft-2-abcdefghijkl");
    saver.update("review", { senderName: "Al" });
    saver.flush();
    assert.equal(sent.length, 1);
    saver.update("guinea", { senderName: "Bo" });
    assert.equal(sent[1].draftId, "draft-2-abcdefghijkl");
    assert.deepEqual(sent[1].fields, { senderName: "Bo" });
  });
});

describe("unsent request box keys", () => {
  it("keeps the phone as typed and as composed", () => {
    assert.deepEqual(phoneDraftFields("sender", "+22462340800", "GN", { raw: "062 34 08 00", country: "GN" }), {
      senderPhone: "+22462340800",
      senderPhoneRaw: "062 34 08 00",
      senderCountry: "GN",
    });
    // A prefill or a restore: what was typed before no longer makes this number.
    assert.equal(phoneDraftFields("sender", "+19175550000", "US", { raw: "62", country: "GN" }).senderPhoneRaw, "9175550000");
    assert.deepEqual(phoneDraftFields("receiver", "", "US"), {});
  });

  it("names the boxes of both forms, leaving empty ones out", () => {
    const toUs = toUsDraftFields({
      draft: { ...emptyToUsDraft("guinea"), startedBy: "sender", senderName: "Al", contents: { ...emptyToUsDraft().contents, counts: { phone: 2 }, model: { phone: "Galaxy Note 8" } } },
      originName: "Guinea",
      originCallingCountry: "GN",
      businessName: "",
    });
    assert.deepEqual(toUs, { startedBy: "sender", fromCountry: "Guinea", toCountry: "USA", shipMode: "air", senderName: "Al", items: "phone x 2", deviceModel: "phone: Galaxy Note 8" });
    const africa = toAfricaDraftFields({
      draft: { ...emptySendDraft(), countryId: "gn", lines: [{ key: "1", type: "barrel", quantity: 2 }], pickupNote: "x".repeat(600) },
      countryName: "Guinea",
      businessName: "",
      shipMode: "sea",
      receiverCountry: "GN",
    });
    assert.equal(africa.items, "barrel x 2");
    assert.equal(africa.note.length, 500);
    assert.equal("senderName" in africa, false);
    for (const key of Object.keys({ ...toUs, ...africa })) assert.match(key, /^[A-Za-z][A-Za-z0-9_]{0,59}$/);
  });
});

describe("both request forms save what is typed", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  for (const [file, submits, form] of [["package-request-form.tsx", 2, "to_africa"], ["to-us-request-form.tsx", 1, "to_us"]] as const) {
    it(file, () => {
      const source = read(`../components/${file}`);
      assert.ok(source.includes(`form: "${form}"`));
      assert.equal(source.split("draftId: unsent.draftId()").length - 1, submits);
      assert.ok(source.split("unsent.sent();").length - 1 >= submits);
      assert.ok(source.includes("unsent.refused(step, failure.reasons)"));
      assert.ok(source.includes("We keep what you type so we can help you if you don't finish."));
    });
  }
  it("the wrapper calls with a session and saves when the page is hidden", () => {
    const source = read("./use-request-draft.ts");
    assert.match(source, /await ensureRequestSession\(\);\s+await httpsCallable.*SAVE_DRAFT_CALLABLE/);
    assert.ok(source.includes('"visibilitychange"'));
  });
});
