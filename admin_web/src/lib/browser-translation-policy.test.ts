import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const layoutSource = readFileSync("src/app/layout.tsx", "utf8");
const frenchDomRuntimeSource = readFileSync("src/lib/french-dom-runtime.ts", "utf8");

test("web consoles opt out of browser auto-translation", () => {
  assert.match(layoutSource, /google:\s*"notranslate"/);
  assert.match(layoutSource, /<html[^>]*className="notranslate"/);
  assert.match(layoutSource, /<html[^>]*translate="no"/);
});

test("web consoles still expose their selected language to the browser", () => {
  assert.match(layoutSource, /<html[^>]*lang="en"/);
  // The runtime sets it for every visitor; the dictionary module only loads
  // for French ones.
  assert.match(
    frenchDomRuntimeSource,
    /const lang = currentWebLanguage\(\);\s*document\.documentElement\.lang = lang;/,
  );
});

test("every public website page opts out of browser auto-translation", () => {
  const publicPages = readdirSync("../public_site")
    .filter((name) => name.endsWith(".html"))
    // Google Search Console's one-line ownership file is not a page.
    .filter((name) => !/^google[0-9a-f]{16}\.html$/.test(name))
    .sort();

  assert.ok(publicPages.length > 0);
  for (const page of publicPages) {
    const source = readFileSync(`../public_site/${page}`, "utf8");
    assert.match(
      source,
      /<html[^>]*class="notranslate"/,
      `${page} must use the notranslate class`,
    );
    assert.match(
      source,
      /<html[^>]*translate="no"/,
      `${page} must disable browser translation`,
    );
    assert.match(
      source,
      /<meta\s+name="google"\s+content="notranslate"\s*\/?>/,
      `${page} must declare the Google notranslate policy`,
    );
  }
});
