import assert from "node:assert/strict";
import test from "node:test";

import { LANGUAGE_BOOT_SCRIPT, currentWebLanguage, langFromSearch, readStoredLanguage, resolveLang, storeLanguage } from "./language.ts";

function withWindow(storage: Partial<Storage>, run: () => void) {
  const scope = globalThis as unknown as { window?: unknown };
  const previous = scope.window;
  scope.window = { localStorage: storage };
  try {
    run();
  } finally {
    scope.window = previous;
  }
}

// Regression: with site data blocked, `localStorage.getItem` throws a
// SecurityError. currentWebLanguage() runs during render, so the throw blanked
// the whole console instead of falling back to the device language.
test("blocked storage falls back instead of throwing", () => {
  const blocked = {
    getItem() {
      throw new Error("SecurityError: The operation is insecure.");
    },
    setItem() {
      throw new Error("SecurityError: The operation is insecure.");
    },
  };
  withWindow(blocked, () => {
    assert.equal(readStoredLanguage(), null);
    assert.doesNotThrow(() => currentWebLanguage());
    assert.ok(["en", "fr"].includes(currentWebLanguage()));
    assert.equal(storeLanguage("fr"), false);
  });
});

test("a saved choice is read and written through storage", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  withWindow(storage, () => {
    assert.equal(storeLanguage("fr"), true);
    assert.equal(readStoredLanguage(), "fr");
    assert.equal(currentWebLanguage(), "fr");
  });
});

test("?lang= wins for the visit and is saved; other values are ignored", () => {
  assert.equal(langFromSearch("?service=barrel&to=GN&lang=en"), "en");
  assert.equal(langFromSearch("?lang=fr"), "fr");
  assert.equal(langFromSearch("?lang=xx"), null);
  assert.equal(langFromSearch("?lang=EN"), null);
  assert.equal(langFromSearch(""), null);
  // lang=en beats a saved French choice; lang=fr beats an English phone; lang=xx and no lang: as before.
  assert.equal(resolveLang("fr", ["fr-FR"], "en"), "en");
  assert.equal(resolveLang(null, ["en-US"], "fr"), "fr");
  assert.equal(resolveLang("fr", ["en-US"], langFromSearch("?lang=xx")), "fr");
  assert.equal(resolveLang(null, ["fr-CA"], langFromSearch("")), "fr");
  assert.equal(resolveLang(null, ["en-US"]), "en");

  const values = new Map<string, string>([["laawol:lang", "fr"]]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const scope = globalThis as unknown as { window?: unknown };
  const previous = scope.window;
  scope.window = { localStorage: storage, location: { search: "?service=barrel&lang=en" } };
  try {
    assert.equal(currentWebLanguage(), "en");
    assert.equal(values.get("laawol:lang"), "en", "saved as the choice");
  } finally {
    scope.window = previous;
  }
});

test("the boot script mirrors it before first paint", () => {
  function boot(search: string, stored: string | null, device: string[]) {
    const values = new Map<string, string>(stored ? [["laawol:lang", stored]] : []);
    const attrs = new Map<string, string>();
    const doc = { lang: "", setAttribute: (k: string, v: string) => void attrs.set(k, v), removeAttribute: () => undefined };
    const win = { localStorage: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v) }, location: { search } };
    new Function("window", "document", "navigator", "setTimeout", LANGUAGE_BOOT_SCRIPT)(win, { documentElement: doc }, { languages: device, language: device[0] }, () => 0);
    return { lang: doc.lang, pending: attrs.has("data-lang-pending"), saved: values.get("laawol:lang") };
  }
  assert.deepEqual(boot("?lang=en", "fr", ["fr-FR"]), { lang: "en", pending: false, saved: "en" });
  assert.deepEqual(boot("?service=barrel&lang=fr&to=GN", null, ["en-US"]), { lang: "fr", pending: true, saved: "fr" });
  assert.equal(boot("?lang=xx", "fr", ["en-US"]).lang, "fr");
  assert.equal(boot("", null, ["en-US"]).lang, "en");
  assert.equal(boot("?lang=fr", null, ["en-US"]).lang, resolveLang(null, ["en-US"], "fr"));
});
