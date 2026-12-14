import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build, TWINS } from "../../public_site/build-seo.mjs";
import { ROUTES } from "../../public_site/seo-routes.mjs";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public_site");
const pages = build();

/** The words a reader (or Google) sees in the HTML as it arrives. */
function words(html) {
  const body = html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g, "");
  return [
    ...Array.from(body.matchAll(/>([^<]+)</g), (m) => m[1].trim()),
    ...Array.from(body.matchAll(/(?:alt|title|placeholder|aria-label|content)="([^"]+)"/g), (m) => m[1]),
  ].filter(Boolean);
}

test("every generated page is committed as the script makes it", () => {
  for (const [file, text] of Object.entries(pages)) {
    assert.ok(existsSync(path.join(site, file)), `${file} is missing`);
    assert.equal(readFileSync(path.join(site, file), "utf8"), text, `${file}: run node public_site/build-seo.mjs`);
  }
});

test("no French is left on an English page", () => {
  const french = /[éèàçêô]|\b(les|des|vous|votre|une|pour|avec|est)\b/i;
  const allowed = /^(Français|Guinée)$/;
  for (const file of [...TWINS.map((n) => `${n}-en.html`), ...ROUTES.map((r) => r.files.en)]) {
    const left = words(pages[file]).filter((w) => french.test(w) && !allowed.test(w));
    assert.deepEqual(left, [], file);
  }
});

test("both languages point at each other and at themselves", () => {
  for (const [file, html] of Object.entries(pages)) {
    if (!file.endsWith(".html")) continue;
    const href = (rel) => new RegExp(`<link ${rel} href="([^"]+)"`).exec(html)?.[1];
    const self = href('rel="canonical"');
    const en = href('rel="alternate" hreflang="en"');
    const fr = href('rel="alternate" hreflang="fr"');
    assert.ok(self === en || self === fr, file);
    assert.notEqual(en, fr, file);
    assert.equal(self, `https://laawoldigital.com/${file === "index.html" ? "" : file}`);
    assert.ok(pages["sitemap.xml"].includes(`<loc>${self}</loc>`), `${file} is not in the sitemap`);
  }
});

test("links inside a page reach files that exist, in the same language", () => {
  for (const [file, html] of Object.entries(pages)) {
    if (!file.endsWith(".html")) continue;
    for (const [, target] of html.matchAll(/ href="([a-z0-9-]+\.html)/g)) {
      assert.ok(existsSync(path.join(site, target)), `${file} -> ${target}`);
    }
  }
  const home = pages["index-en.html"];
  assert.ok(home.includes('href="services-en.html"') && !home.includes('href="services.html"'));
  assert.ok(home.includes('href="ship-barrel-to-guinea.html"'));
});

test("building twice changes nothing", () => {
  assert.deepEqual(build(), pages);
});

test("a route page shows exactly the prices in its data", () => {
  for (const route of ROUTES) {
    const low = Math.min(...route.barrelUsd); const high = Math.max(...route.barrelUsd);
    const allowed = new Set([low, high]);
    for (const lang of ["en", "fr"]) {
      const text = words(pages[route.files[lang]]).join(" ").replace(/&nbsp;/g, " ");
      const found = Array.from(text.matchAll(lang === "en" ? /\$(\d+)/g : /(\d+) \$/g), (m) => Number(m[1]));
      assert.ok(found.length >= 2);
      for (const n of found) assert.ok(allowed.has(n), `${route.files[lang]} shows ${n}`);
      assert.ok(!/\{\w+\}|undefined/.test(text));
    }
  }
});
