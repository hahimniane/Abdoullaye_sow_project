import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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

test("a route page shows only the barrel prices of the routes it names", () => {
  for (const route of ROUTES) {
    const allowed = new Set(route.showsPrices.flatMap((id) => ROUTES.find((r) => r.id === id).barrelUsd));
    for (const lang of ["en", "fr"]) {
      const text = words(pages[route.files[lang]]).join(" ").replace(/&nbsp;/g, " ");
      const found = Array.from(text.matchAll(lang === "en" ? /\$(\d+)/g : /(\d+) \$/g), (m) => Number(m[1]));
      assert.ok(allowed.size === 0 || found.length >= 2, route.files[lang]);
      for (const n of found) assert.ok(allowed.has(n), `${route.files[lang]} shows ${n}`);
      assert.ok(!/\{[\w:-]+\}|undefined/.test(text), `${route.files[lang]} has an unfilled word`);
    }
  }
});

test("the general pages copy the barrel prices of their country instead of repeating them", () => {
  for (const route of ROUTES.filter((r) => r.barrelFrom)) {
    assert.deepEqual(route.barrelUsd, ROUTES.find((r) => r.id === route.barrelFrom).barrelUsd);
  }
});

test("the Google landing pages exist in both languages and are all in the sitemap", () => {
  const expected = [
    ["shipping-to-guinea-from-usa.html", "expedition-guinee-depuis-usa.html"],
    ["shipping-to-sierra-leone-from-usa.html", "expedition-sierra-leone-depuis-usa.html"],
    ["ship-car-to-guinea.html", "envoyer-voiture-guinee.html"],
    ["shipping-to-africa-from-bronx.html", "expedition-afrique-depuis-bronx.html"],
    ["ship-barrel-to-guinea.html", "envoyer-baril-guinee.html"],
    ["ship-barrel-to-sierra-leone.html", "envoyer-baril-sierra-leone.html"],
  ];
  assert.deepEqual(ROUTES.map((r) => [r.files.en, r.files.fr]).sort(), expected.slice().sort());
  const sitemap = pages["sitemap.xml"];
  assert.equal((sitemap.match(/<loc>/g) || []).length, 2 * (ROUTES.length + TWINS.length + 3));
  for (const [en, fr] of expected) {
    assert.ok(sitemap.includes(`<loc>https://laawoldigital.com/${en}</loc>`) && sitemap.includes(`<loc>https://laawoldigital.com/${fr}</loc>`));
    assert.ok(pages[en].includes(`hreflang="fr" href="https://laawoldigital.com/${fr}"`));
    assert.ok(pages[fr].includes(`hreflang="en" href="https://laawoldigital.com/${en}"`));
  }
});

test("route pages: one h1, distinct titles and h1s, sensible lengths, FAQ, structured data", () => {
  const titles = new Set(); const h1s = new Set();
  for (const route of ROUTES) for (const lang of ["en", "fr"]) {
    const file = route.files[lang]; const html = pages[file];
    assert.equal((html.match(/<h1>/g) || []).length, 1, file);
    const title = /<title>([^<]*)<\/title>/.exec(html)[1].replace(/&nbsp;/g, " ");
    const desc = /name="description" content="([^"]*)"/.exec(html)[1].replace(/&nbsp;/g, " ");
    const h1 = /<h1>([^<]*)<\/h1>/.exec(html)[1];
    assert.ok(!titles.has(title) && !h1s.has(h1), `${file} repeats a title or h1`);
    titles.add(title); h1s.add(h1);
    if (!ROUTES.slice(0, 2).includes(route)) {
      assert.ok(title.length <= 60, `${file} title is ${title.length}`);
      assert.ok(desc.length <= 155, `${file} description is ${desc.length}`);
    }
    assert.ok((html.match(/<details/g) || []).length >= 5, `${file} FAQ`);
    assert.ok(html.includes('"@type":"Service"'), file);
    assert.equal(html.includes('"@type":"AggregateOffer"'), route.barrelUsd.length > 0, file);
  }
});

test("every route page links to every other route page", () => {
  for (const route of ROUTES) for (const lang of ["en", "fr"]) {
    for (const other of ROUTES.filter((r) => r !== route)) {
      assert.ok(pages[route.files[lang]].includes(`<a href="${other.files[lang]}">`), `${route.files[lang]} -> ${other.files[lang]}`);
    }
  }
  for (const file of ["index.html", "services.html", "index-en.html"]) {
    for (const route of ROUTES) assert.ok(pages[file].includes(`href="${route.files[file.endsWith("-en.html") ? "en" : "fr"]}"`), `${file} -> ${route.id}`);
  }
});

test("route pages make no claim the data does not back", () => {
  const forbidden = /Keren|Nensona|Keetah|Landa|L&amp;A|L&A|guarantee|garanti|review|avis clients|best price|meilleur prix/i;
  for (const route of ROUTES) for (const lang of ["en", "fr"]) {
    const text = words(pages[route.files[lang]]).join(" ");
    assert.ok(!forbidden.test(text), `${route.files[lang]}: ${forbidden.exec(text)?.[0]}`);
  }
  for (const file of ["shipping-to-sierra-leone-from-usa.html", "expedition-sierra-leone-depuis-usa.html"]) {
    const main = /<main>[\s\S]*<\/main>/.exec(pages[file])[0].replace(/<p class="r-other">[\s\S]*?<\/p>/, "");
    assert.ok(!/\bcars?\b|voiture|\bair\b|avion/i.test(words(main).join(" ")), `${file} must not offer cars or air`);
  }
});

test("Use Laawol online opens the guest send-a-package flow, not the sign-in wall", () => {
  for (const file of readdirSync(site).filter((f) => f.endsWith(".html") && f !== "google64961fc389348368.html")) {
    const html = existsSync(path.join(site, file)) ? readFileSync(path.join(site, file), "utf8") : "";
    assert.ok(!/href="https:\/\/customer\.laawoldigital\.com">(Use Laawol online|Utiliser Laawol en ligne)</.test(html), file);
  }
  assert.ok(pages["index.html"].includes('href="https://customer.laawoldigital.com/?service=barrel">Utiliser Laawol en ligne<'));
  assert.ok(pages["index.html"].includes('href="https://customer.laawoldigital.com">Se connecter<'));
});

// 2026-12-15: 50 of 55 visitors had an English phone and got the French home
// page; most left within seconds. A first visit follows the phone's language.
import { FIRST_VISIT_LANGUAGE } from "../../public_site/build-seo.mjs";

function firstVisit({ saved = null, language = "en-US", agent = "Mozilla/5.0 (iPhone)", storageThrows = false, search = "", hash = "" } = {}) {
  const store = { "laawol:lang": saved };
  let went = null;
  const localStorage = {
    getItem: (k) => { if (storageThrows) throw new Error("blocked"); return store[k] ?? null; },
    setItem: (k, v) => { store[k] = v; },
  };
  const document = { querySelector: () => ({ href: "https://laawoldigital.com/index-en.html" }) };
  const location = { search, hash, replace: (to) => { went = to; } };
  new Function("localStorage", "navigator", "document", "location", FIRST_VISIT_LANGUAGE)(
    localStorage, { language, userAgent: agent }, document, location);
  return { went, saved: store["laawol:lang"] };
}

test("a first visit with an English phone opens the English address, once", () => {
  assert.deepEqual(firstVisit(), { went: "https://laawoldigital.com/index-en.html", saved: "en" });
  // The ad tags and the place on the page are kept.
  assert.equal(firstVisit({ search: "?utm_source=facebook", hash: "#prices" }).went,
    "https://laawoldigital.com/index-en.html?utm_source=facebook#prices");
  // Any language that is not French reads English.
  assert.equal(firstVisit({ language: "es-MX" }).went, "https://laawoldigital.com/index-en.html");
});

test("a French phone, a chosen language, a search engine and blocked storage stay put", () => {
  assert.equal(firstVisit({ language: "fr-FR" }).went, null);
  assert.equal(firstVisit({ language: "fr" }).went, null);
  assert.equal(firstVisit({ saved: "fr" }).went, null);
  assert.equal(firstVisit({ saved: "en" }).went, null);
  assert.equal(firstVisit({ agent: "Mozilla/5.0 (compatible; Googlebot/2.1)" }).went, null);
  assert.equal(firstVisit({ agent: "facebookexternalhit/1.1" }).went, null);
  assert.equal(firstVisit({ storageThrows: true }).went, null);
});

test("only the plain French addresses carry the first-visit script", () => {
  const out = build();
  for (const name of TWINS) {
    assert.ok(out[`${name}.html`].includes(FIRST_VISIT_LANGUAGE), `${name}.html`);
    assert.ok(!out[`${name}-en.html`].includes(FIRST_VISIT_LANGUAGE), `${name}-en.html`);
    // After the alternate link it reads, before the page's own scripts.
    assert.ok(out[`${name}.html`].indexOf('hreflang="en"') < out[`${name}.html`].indexOf(FIRST_VISIT_LANGUAGE));
  }
  // A page someone searched for in French stays French.
  for (const route of ROUTES) {
    assert.ok(!out[route.files.fr].includes(FIRST_VISIT_LANGUAGE), route.files.fr);
    assert.ok(!out[route.files.en].includes(FIRST_VISIT_LANGUAGE), route.files.en);
  }
});
