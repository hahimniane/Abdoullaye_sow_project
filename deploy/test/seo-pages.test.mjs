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

// 2026-12-20: companies send their price after the request. A price on a page,
// or a promise to see one before sending, is untrue (docs/HIDE_BARREL_PRICES.md).
test("no public page shows a shipping price or promises one before the request", () => {
  const amount = /\$\s?\d|\d[\s\u00a0]?(?:\$|USD|dollars)/i;
  const promise = /before you send your request|avant d’envoyer votre demande|see today’s price|prix du jour|before you request|avant toute demande|total right away|total tout de suite|See prices and companies|list, with prices|liste complète, avec les prix/i;
  for (const route of ROUTES) for (const lang of ["en", "fr"]) {
    const html = pages[route.files[lang]];
    const text = words(html).join(" ").replace(/&nbsp;/g, " ");
    assert.ok(!amount.test(text), `${route.files[lang]} shows ${amount.exec(text)?.[0]}`);
    assert.ok(!/AggregateOffer|lowPrice|"price"/.test(html), `${route.files[lang]} gives Google a price`);
    assert.ok(!/\{[\w:-]+\}|undefined/.test(text), `${route.files[lang]} has an unfilled word`);
  }
  for (const file of Object.keys(pages).filter((f) => f.endsWith(".html"))) {
    const text = words(pages[file]).join(" ");
    assert.ok(!promise.test(text), `${file}: ${promise.exec(text)?.[0]}`);
  }
  const chat = readFileSync(path.join(site, "assets/chat.js"), "utf8");
  assert.ok(!promise.test(chat), `chat.js: ${promise.exec(chat)?.[0]}`);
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
  // One primary button in the phone menu: the duplicate "Use Laawol online" is gone.
  for (const html of Object.values(pages)) assert.ok(!/>(Utiliser Laawol en ligne|Use Laawol online)</.test(html));
  assert.ok(pages["index.html"].includes('href="https://customer.laawoldigital.com/?lang=fr">Se connecter<'));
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

test("the address decides: a saved English choice on a French address goes to the English twin",() => {
  assert.deepEqual(firstVisit({ saved: "en" }), { went: "https://laawoldigital.com/index-en.html", saved: "en" });
  assert.equal(firstVisit({ saved: "en", search: "?utm_source=x", hash: "#a" }).went, "https://laawoldigital.com/index-en.html?utm_source=x#a");
});

test("a French phone, a chosen language, a search engine and blocked storage stay put", () => {
  assert.equal(firstVisit({ language: "fr-FR" }).went, null);
  assert.equal(firstVisit({ language: "fr" }).went, null);
  assert.equal(firstVisit({ saved: "fr" }).went, null);
  assert.equal(firstVisit({ saved: "en", agent: "facebookexternalhit/1.1" }).went, null);
  assert.equal(firstVisit({ saved: "en", language: "fr-FR" }).went, "https://laawoldigital.com/index-en.html");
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

// ---- 2026-12-15 audit: rules that must not regress ----
const htmlFiles = Object.keys(pages).filter((f) => f.endsWith(".html"));
const jsonLd = (html) => Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => m[1]);
const COUNT = /\b(\d+|one|two|three|four|five|un|deux|trois|quatre|cinq)\s+(compan(y|ies)|business(es)?|entreprises?|partners?|partenaires?|shippers?)\b|\b(the company shipping|l.entreprise qui|a company on laawol|une entreprise sur laawol|our \d+ partners)\b|offerCount/i;

test("no page reveals how many businesses Laawol has", () => {
  for (const file of htmlFiles) {
    const seen = words(pages[file]).join(" | ") + " " + jsonLd(pages[file]).join(" ");
    assert.ok(!COUNT.test(seen), `${file}: ${COUNT.exec(seen)?.[0]}`);
  }
});

test("every link to the customer site carries the page's language", () => {
  for (const file of htmlFiles) {
    const lang = /<html lang="(\w+)"/.exec(pages[file])[1];
    for (const [, url] of pages[file].matchAll(/ href="(https:\/\/customer\.laawoldigital\.com[^"]*)"/g)) {
      assert.ok(url.endsWith(`lang=${lang}`), `${file}: ${url}`);
    }
    for (const [form] of pages[file].matchAll(/<form\b[^>]*action="https:\/\/customer\.laawoldigital\.com[^>]*>[^<]*<input[^>]*>/g)) {
      assert.ok(form.includes(`name="lang" value="${lang}"`), file);
    }
  }
});

test("every page has the share image (1200x630), a twitter card, icons, one theme color and one h1", () => {
  for (const file of htmlFiles) {
    const h = pages[file];
    assert.ok(h.includes('og:image" content="https://laawoldigital.com/assets/home/share-1200x630.jpg"'), file);
    assert.ok(h.includes('og:image:width" content="1200"') && h.includes('og:image:height" content="630"'), file);
    assert.ok(h.includes('og:image:alt"') && h.includes('og:locale"') && h.includes('twitter:card" content="summary_large_image"'), file);
    assert.ok(h.includes('rel="apple-touch-icon"') && h.includes('href="favicon-32.png"') && !/rel="icon"[^>]*logo\.png/.test(h), file);
    assert.equal((h.match(/name="theme-color" content="#032346"/g) || []).length, 1, file);
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, `${file} must have exactly one h1`);
    assert.equal((h.match(/<link rel="alternate" hreflang="en"/g) || []).length, 1, `${file}: duplicated hreflang`);
  }
  for (const f of ["favicon.ico", "favicon-32.png", "favicon-48.png", "apple-touch-icon.png", "assets/home/share-1200x630.jpg"]) assert.ok(existsSync(path.join(site, f)), f);
});

test("the English legal pages and app page are English before any script runs", () => {
  for (const file of ["privacy-en.html", "terms-en.html", "sms-en.html"]) {
    assert.ok(!/Tous droits réservés|Confidentialité|Télécharger l’application/.test(pages[file]), file);
    assert.ok(!pages[file].includes('href="services.html"'), file);
  }
  assert.ok(/<img[^>]*src="assets\/app-home-en\.png/.test(pages["app-en.html"]));
});

test("no public page links to the admin console, and none keeps dead markup", () => {
  for (const file of htmlFiles) {
    assert.ok(!/admin\.laawoldigital\.com|Admin console|Console admin/.test(pages[file]), file);
    const body = pages[file].replace(/<!-- (seo:start|seo:end)[^>]*-->/g, "");
    assert.ok(!/<!--(?:(?!-->)[\s\S])*?<(a|div|section|img)\b/.test(body), `${file} has commented-out markup`);
  }
  assert.ok(pages["partner.html"].includes("business.laawoldigital.com"));
});

test("the French logo and Accueil point at the canonical /", () => {
  assert.ok(pages["index.html"].includes('class="brand" href="/"') && !pages["about.html"].includes('href="index.html"'));
  assert.ok(pages["about-en.html"].includes('class="brand" href="index-en.html"'));
});

test("the contact page: WhatsApp first, no dead links, no paused service", () => {
  const fr = pages["contact.html"]; const en = pages["contact-en.html"];
  assert.ok(fr.includes('href="https://wa.me/13475596214"') && fr.includes("Envoyer sur WhatsApp") && fr.includes("Envoyer par e-mail"));
  assert.ok(en.includes("Send on WhatsApp") && en.includes("Send by email") && en.includes("you@email.com"));
  assert.ok(fr.includes("vous@email.com") && !fr.includes("you@email.com"));
  assert.ok(!/partiel|partial/i.test(fr + en));
  assert.ok(/<li hidden data-cms-contact-item="supportPhone">/.test(fr));
  assert.ok(!/href="contact\.html" data-cms-contact="whatsapp"/.test(fr));
});

test("the home page says what Laawol is on its first screen", () => {
  for (const [file, h1] of [["index.html", "Expédiez vers l’Afrique de l’Ouest"], ["index-en.html", "Ship to West Africa with verified businesses"]]) {
    const intro = /<div class="story-step story-intro">([\s\S]*?)<\/div>/.exec(pages[file])[1];
    assert.ok(intro.includes("<h1") && intro.includes(h1) && intro.includes("story-cta") && intro.includes("story-cue"), file);
  }
  assert.ok(!/story-num|01 \/ 06/.test(readFileSync(path.join(site, "assets/story.js"), "utf8")));
});

test("the 404 page exists and is the host's error document", () => {
  assert.ok(readFileSync(path.join(site, "404.html"), "utf8").includes("Cette page n’existe pas."));
  assert.ok(/^ErrorDocument 404 \/404\.html$/m.test(readFileSync(path.join(site, ".htaccess"), "utf8")));
});

test("analytics records JavaScript errors and web vitals", () => {
  const a = readFileSync(path.join(site, "assets/analytics.js"), "utf8");
  assert.ok(a.includes("capture_exceptions: true") && /capture_performance:\s*\{web_vitals: true\}/.test(a));
  assert.ok(a.includes("session_recording") && a.includes("persistence"));
});

test("the floating buttons, the video and the reveal fail safe", () => {
  const site_js = readFileSync(path.join(site, "assets/site.js"), "utf8");
  assert.ok(site_js.includes("fab-hide") && site_js.includes("IntersectionObserver") && !/addEventListener\("scroll"/.test(site_js));
  assert.ok(/max-width: 767px/.test(site_js) && site_js.includes("saveData"));
  assert.ok(site_js.includes("setTimeout(revealAll, 1500)") && site_js.includes("visibilitychange"));
  assert.ok(!/<source src="assets\/home\/at-sea\.mp4/.test(pages["index.html"]));
});
