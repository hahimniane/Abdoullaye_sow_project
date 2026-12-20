// Gives Google something to list: an English address for every French page, the
// route pages, the sitemap, and the canonical/hreflang tags.
//
//   node public_site/build-seo.mjs          write the files
//   node public_site/build-seo.mjs --check  fail when a file is out of date
//
// The French page is the source. Its English twin (<name>-en.html) is made from
// it with the same dictionary the language button uses (assets/i18n.js), so the
// words are written once. Never edit a *-en.html listed in TWINS by hand.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { ROUTES, WORDS, PRICES_AS_OF, priceRange } from "./seo-routes.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const SITE = "https://laawoldigital.com";
const read = (f) => readFileSync(path.join(root, f), "utf8");

/** French pages whose English twin is generated. */
export const TWINS = ["index", "services", "about", "app", "contact", "partner", "partners", "tracking"];
/** Pages written by hand in both languages. */
const LEGAL = ["privacy", "terms", "sms"];
const START = "<!-- seo:start (build-seo.mjs) -->";
const END = "<!-- seo:end -->";

export const url = (f) => `${SITE}/${f === "index.html" ? "" : f}`;

function dictionary() {
  const window = {};
  vm.runInNewContext(read("assets/i18n.js"), {
    window, document: { addEventListener() {}, documentElement: { getAttribute: () => null } },
    localStorage: { getItem: () => "en", setItem() {} },
  });
  return window.LaawolI18n.localize;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: "\u00a0" };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|nbsp);/g, (_, e) => ENTITIES[e]);
const escText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/(\d) \$/g, "$1\u00a0$$").replace(/\u00a0/g, "&nbsp;");
const escAttr = (s) => escText(s).replace(/"/g, "&quot;");

/** Splits HTML so scripts, styles and comments are never touched. */
function translateHtml(html, localize) {
  return html.split(/(<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]+>)/).map((part) => {
    if (!part) return part;
    if (/^<(!--|script|style)/.test(part)) return part;
    if (part.startsWith("<")) {
      return part.replace(/ (aria-label|alt|placeholder|title|content)="([^"]*)"/g, (all, name, value) => {
        const plain = decode(value);
        const out = localize(plain);
        return out === plain ? all : ` ${name}="${escAttr(out)}"`;
      });
    }
    const trimmed = part.trim();
    if (!trimmed) return part;
    const plain = decode(trimmed);
    const out = localize(plain);
    return out === plain ? part : part.replace(trimmed, () => escText(out));
  }).join("");
}

/** Links between pages stay in the reader's language. */
function localLinks(html, lang) {
  const map = {};
  for (const name of [...TWINS, ...LEGAL]) map[`${name}.html`] = `${name}-en.html`;
  for (const r of ROUTES) map[r.files.fr] = r.files.en;
  const table = lang === "en" ? map : Object.fromEntries(Object.entries(map).map(([a, b]) => [b, a]));
  const out = html.replace(/ href="([a-z0-9-]+\.html)([#?][^"]*)?"/g, (all, file, rest = "") =>
    table[file] ? ` href="${table[file]}${rest}"` : all);
  return lang === "en" ? out.replace(/ href="\/"/g, ' href="index-en.html"') : out;
}

/**
 * The app opens in the language of the page the visitor came from: every link
 * to the customer site gets lang=en / lang=fr. Done here, so the sources stay
 * single (assets/story.js, chat.js and script.js add it to the links they make).
 */
export function withLang(html, lang) {
  // A form that GETs the customer site carries the language as a hidden field.
  const forms = html.replace(/<input type="hidden" name="lang" value="[a-z]{2}" \/>/g, "")
    .replace(/(<form\b[^>]*action="https:\/\/customer\.laawoldigital\.com[^"]*"[^>]*>)/g, `$1<input type="hidden" name="lang" value="${lang}" />`);
  return forms.replace(/ href="(https:\/\/customer\.laawoldigital\.com)([^"]*)"/g, (all, host, rest) => {
    // The French source files are also build outputs: drop the tag a previous build added.
    const plain = rest.replace(/&(?:amp;)?lang=[a-z]{2}/g, "").replace(/\?lang=[a-z]{2}$/, "");
    const r = plain.startsWith("/") ? plain : `/${plain}`;
    return ` href="${host}${r}${r.includes("?") ? "&amp;" : "?"}lang=${lang}"`;
  });
}

/**
 * A first visit to a page at its plain address (laawoldigital.com/, about.html…)
 * reads in the phone's language. Those addresses are written in French, and on
 * 2026-12-15 50 of 55 visitors had an English phone: they got French, and most
 * left within seconds. The address decides the language, so the address must
 * match what is shown: on a plain French address, a visitor whose saved choice
 * is English, or who has no choice yet and a phone that is not in French, is
 * sent to the English address of the same page before anything is drawn,
 * keeping the query (the ad tags) and the hash. A saved French choice, or a
 * French phone with no choice, stays. Search engines and link previews are
 * left on the address they asked for. No loop: the English page has no such
 * script, and the French page never writes "en".
 */
export const FIRST_VISIT_LANGUAGE = `(function(){try{var k="laawol:lang",s=localStorage.getItem(k);if(s==="fr")return;if(!s&&String(navigator.language||"").toLowerCase().indexOf("fr")===0)return;if(/bot|crawl|spider|slurp|facebookexternalhit|whatsapp|preview|lighthouse/i.test(navigator.userAgent))return;var a=document.querySelector('link[rel="alternate"][hreflang="en"]');if(!a)return;try{localStorage.setItem(k,"en")}catch(e){}location.replace(a.href+location.search+location.hash)}catch(e){}})();`;

/** Icons for every page: the 1 MB logo is never the favicon. */
const ICONS = [
  `  <link rel="icon" href="favicon.ico" sizes="48x48" />`,
  `  <link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png" />`,
  `  <link rel="icon" type="image/png" sizes="48x48" href="favicon-48.png" />`,
  `  <link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png" />`,
].join("\n");

function seoBlock({ fr, en, self, extra = "", firstVisit = false }) {
  const html = self === "en" ? en : fr;
  return [START,
    `  <link rel="canonical" href="${url(html)}" />`,
    `  <link rel="alternate" hreflang="en" href="${url(en)}" />`,
    `  <link rel="alternate" hreflang="fr" href="${url(fr)}" />`,
    `  <link rel="alternate" hreflang="x-default" href="${url(en)}" />`,
    ICONS,
    firstVisit && self === "fr" ? `  <script>${FIRST_VISIT_LANGUAGE}</script>` : "",
    `  <script src="assets/analytics.js?v=6" defer></script>`,
    extra, `  ${END}`].filter(Boolean).join("\n");
}

/** The share picture: 1200x630, the size link previews expect. */
export const SHARE_IMAGE = { src: `${SITE}/assets/home/share-1200x630.jpg`, width: 1200, height: 630,
  alt: { fr: "Un livreur remet un baril bleu à une cliente devant sa maison à Conakry.", en: "A delivery person hands a blue barrel to a customer at her house in Conakry." } };

function social(html, file, lang) {
  const title = /<title>([\s\S]*?)<\/title>/.exec(html)[1].trim();
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] || "";
  return [
    `  <meta property="og:site_name" content="Laawol" />`,
    `  <meta property="og:type" content="website" />`,
    `  <meta property="og:locale" content="${lang === "en" ? "en_US" : "fr_FR"}" />`,
    `  <meta property="og:title" content="${title}" />`,
    `  <meta property="og:description" content="${description}" />`,
    `  <meta property="og:url" content="${url(file)}" />`,
    `  <meta property="og:image" content="${SHARE_IMAGE.src}" />`,
    `  <meta property="og:image:width" content="${SHARE_IMAGE.width}" />`,
    `  <meta property="og:image:height" content="${SHARE_IMAGE.height}" />`,
    `  <meta property="og:image:alt" content="${SHARE_IMAGE.alt[lang]}" />`,
    `  <meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n");
}

const jsonLd = (data) => `  <script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

function organization(lang) {
  return jsonLd({
    "@context": "https://schema.org", "@type": "Organization", name: "Laawol", legalName: "Laawol Digital LLC",
    url: `${SITE}/`, logo: `${SITE}/assets/logo.png`,
    description: lang === "en" ? "Compare companies that ship barrels, packages and cars from the United States to West Africa."
      : "Comparez les entreprises qui envoient barils, colis et voitures des États-Unis vers l’Afrique de l’Ouest.",
    sameAs: ["https://apps.apple.com/app/laawol/id6791795025", "https://play.google.com/store/apps/details?id=com.laawoldigital.app"],
  });
}

/** The page without the tags this script adds. */
function bare(html) {
  const a = html.indexOf(`\n  ${START}`);
  return a === -1 ? html : html.slice(0, a) + html.slice(html.indexOf(END) + END.length);
}

function withBlock(html, block) {
  const clean = bare(html);
  const at = clean.indexOf("\n  <link ", clean.indexOf("</title>"));
  return `${clean.slice(0, at)}\n  ${block}${clean.slice(at)}`;
}

const money = (n, lang) => (lang === "en" ? `$${n}` : `${n} $`);

function routePage(route, lang, shell) {
  const t = route[lang];
  const priced = route.barrelUsd.length > 0;
  const w = { ...WORDS[lang], ...(priced && route.barrelUsd.length === 1 ? WORDS[lang].single : {}), ...(t.words || {}) };
  const low = Math.min(...route.barrelUsd); const high = Math.max(...route.barrelUsd);
  const fill = (s) => s
    .replace(/\{range(?::([\w-]+))?\}/g, (_, id) => priceRange(id ? ROUTES.find((r) => r.id === id) : route, lang))
    .replace("{asOf}", PRICES_AS_OF[lang]);
  const e = (s) => escText(fill(s));
  const file = route.files[lang];
  const bookUrl = route.book || `https://customer.laawoldigital.com/?service=barrel&to=${route.to ?? route.id}`;
  const book = bookUrl.replace(/&/g, "&amp;");
  const compare = t.compare || w.compare;
  const price = t.panelPrice ? t.panelPrice[0] : low === high ? money(low, lang) : w.from.replace("{price}", money(low, lang));
  const priceNoun = t.panelPrice ? t.panelPrice[1] : w.each;
  const others = ROUTES.filter((r) => r.id !== route.id);
  const areas = (route.areas || []).map((id) => ROUTES.find((r) => r.id === id).country[lang]);
  const main = `
  <main>
  <section class="a-hero r-hero" id="top"><div class="a-wrap">
    <div class="a-hero-grid">
      <div class="a-hero-head">
        <h1>${e(t.h1)}</h1>
        <p>${e(t.lead)}</p>
      </div>
      <div class="a-book">
        <div class="a-book-head">${e(t.panel)}</div>
        <div class="a-book-pane">
          <p class="r-price"><strong>${e(price)}</strong>${priceNoun ? ` <span>${e(priceNoun)}</span>` : ""}</p>
          <a class="a-book-btn" href="${book}">${e(compare)}</a>
          <p class="a-book-note">${e(t.panelNote)}</p>
        </div>
      </div>
    </div>
    <div class="r-photos">
${route.photos.map((p) => `      <figure class="a-photo"><img src="${p.src}" width="${p.w}" height="${p.h}" decoding="async" alt="${escAttr(p[lang])}" /></figure>`).join("\n")}
    </div>
  </div></section>

  <section class="a-section" id="prices"><div class="a-wrap">
    <div class="a-row-head"><h2>${e(w.prices)}</h2></div>
    <table class="r-table">
      <thead><tr><th scope="col">${e(w.what)}</th><th scope="col">${e(w.price)}</th><th scope="col">${e(w.time)}</th></tr></thead>
      <tbody>
${t.rows.map(([a, b, c]) => `        <tr><th scope="row">${e(a)}</th><td data-label="${escAttr(w.price)}">${e(b)}</td><td data-label="${escAttr(w.time)}">${e(c)}</td></tr>`).join("\n")}
      </tbody>
    </table>
    <p class="r-note">${e(t.priceNote)}</p>
  </div></section>

  <section class="a-section" id="how"><div class="a-wrap">
    <div class="a-row-head"><h2>${e(w.how)}</h2></div>
    <ol class="a-steps">
${w.steps.map(([a, b], i) => `      <li><span class="a-step-num">${i + 1}</span><h3>${e(a)}</h3><p>${e(b)}</p></li>`).join("\n")}
    </ol>
    <p class="r-note">${e(t.handover)}</p>
  </div></section>

  <section class="a-section"><div class="a-wrap">
    <div class="a-panel r-ready">
      <h2>${e(w.ready)}</h2>
      <ul class="a-checks">
${w.checks.map((c) => `        <li>${e(c)}</li>`).join("\n")}
      </ul>
    </div>
  </div></section>

  <section class="a-section" id="faq"><div class="a-wrap a-faq-grid">
    <h2>${e(w.faq)}</h2>
    <div class="a-faq">
${t.faq.map(([q, a], i) => `      <details${i === 0 ? " open" : ""}><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join("\n")}
    </div>
  </div></section>

  <section class="a-section a-closing-sec"><div class="a-wrap">
    <div class="a-closing">
      <h2>${e(w.closing)}</h2>
      <p>${e(w.closingText)}</p>
      <a class="a-btn a-btn-light" href="${book}">${e(compare)}</a>
    </div>
    <p class="r-other"><strong>${e(w.otherTitle)}</strong> ${others.map((r) => `<a href="${r.files[lang]}">${e(r.label[lang])}</a>`).join(" ")}${route.kind === "car" ? "" : ` <a href="https://customer.laawoldigital.com/?service=car-transport">${e(w.cars)}</a>`}</p>
  </div></section>
  </main>

  `;
  const service = jsonLd({
    "@context": "https://schema.org", "@type": "Service", name: t.h1, url: url(file),
    serviceType: t.serviceType || (lang === "en" ? "Barrel shipping" : "Expédition de barils"),
    provider: { "@type": "Organization", name: "Laawol", url: `${SITE}/` },
    areaServed: areas.length ? areas.map((name) => ({ "@type": "Country", name })) : { "@type": "Country", name: route.country[lang] },
    ...(priced ? { offers: { "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: low, highPrice: high, url: bookUrl } } : {}),
  });
  let html = shell
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escText(t.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*"/, (_, a) => `${a}${escAttr(t.description)}"`)
    .replace(/<body class="[^"]*">/, '<body class="lw route">')
    .replace(/(<\/header>)[\s\S]*?(<footer class="site-footer">)/, (_, a, b) => `${a}${main}${b}`)
    .replace(/(assets\/theme\.css\?v=[^"]*" \/>)/, (m) => `${m}\n  <link rel="stylesheet" href="assets/route.css?v=1" />`);
  return withLang(withBlock(html, seoBlock({ ...route.files, self: lang, extra: `${social(html, file, lang)}\n${service}` })), lang);
}

const pageLang = (html, lang) => html.replace(/<html lang="[a-z]+"( data-page-lang="[a-z]+")?/, `<html lang="${lang}" data-page-lang="${lang}"`);

/** Every file this script owns, name -> contents. */
export function build() {
  const localize = dictionary();
  const out = {};
  for (const name of TWINS) {
    const fr = `${name}.html`; const en = `${name}-en.html`;
    const source = bare(read(fr));
    const org = (l) => (name === "index" ? `\n${organization(l)}` : "");
    const twin = pageLang(localLinks(translateHtml(source, localize), "en"), "en")
      .replace(/ src="[^"]*"(\s+data-src-fr="[^"]*"\s+data-src-en=")([^"]*)"/g, (_, mid, src) => ` src="${src}"${mid}${src}"`);
    const frPage = pageLang(source, "fr");
    out[fr] = withLang(withBlock(frPage, seoBlock({ fr, en, self: "fr", firstVisit: true, extra: social(source, fr, "fr") + org("fr") })), "fr");
    out[en] = withLang(withBlock(twin, seoBlock({ fr, en, self: "en", extra: social(twin, en, "en") + org("en") })), "en");
  }
  for (const name of LEGAL) {
    const fr = `${name}.html`; const en = `${name}-en.html`;
    // Hand-written in both languages. The English page's shared footer is French
    // in the source: it goes through the same dictionary as the other twins.
    out[fr] = withLang(withBlock(pageLang(read(fr), "fr"), seoBlock({ fr, en, self: "fr", firstVisit: true, extra: social(read(fr), fr, "fr") })), "fr");
    const enSource = bare(read(en));
    const enPage = localLinks(enSource.replace(/<footer[\s\S]*?<\/footer>/, (footer) => translateHtml(footer, localize)), "en");
    out[en] = withLang(withBlock(pageLang(enPage, "en"), seoBlock({ fr, en, self: "en", extra: social(enSource, en, "en") })), "en");
  }
  const frShell = bare(read("about.html"));
  const shells = { fr: pageLang(frShell, "fr"), en: pageLang(localLinks(translateHtml(frShell, localize), "en"), "en") };
  for (const route of ROUTES) for (const lang of ["en", "fr"]) out[route.files[lang]] = routePage(route, lang, shells[lang]);

  const pairs = [...ROUTES.map((r) => r.files), ...[...TWINS, ...LEGAL].map((n) => ({ fr: `${n}.html`, en: `${n}-en.html` }))];
  out["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${
    pairs.flatMap((p) => [p.en, p.fr].map((f) => `  <url><loc>${url(f)}</loc><xhtml:link rel="alternate" hreflang="en" href="${url(p.en)}"/><xhtml:link rel="alternate" hreflang="fr" href="${url(p.fr)}"/></url>`)).join("\n")}\n</urlset>\n`;
  out["robots.txt"] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const stale = [];
  for (const [file, text] of Object.entries(build())) {
    if (existsSync(path.join(root, file)) && read(file) === text) continue;
    stale.push(file);
    if (!check) writeFileSync(path.join(root, file), text);
  }
  if (check && stale.length) {
    console.error(`Out of date: ${stale.join(", ")}. Run: node public_site/build-seo.mjs`);
    process.exit(1);
  }
  console.log(check ? "SEO pages are up to date." : `Wrote ${stale.length} file(s): ${stale.join(", ")}`);
}
