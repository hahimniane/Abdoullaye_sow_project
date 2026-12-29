import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  PAGE_VIDEO_BASE,
  PAGE_VIDEO_COPY,
  PAGE_VIDEO_IDS,
  PAGE_VIDEO_MANIFEST_URL,
  PAGE_VIDEO_SEEN_KEY,
  PAGE_VIDEO_START_TIMEOUT_MS,
  clipFor,
  formatClock,
  isSafeClipPath,
  packageStepPageId,
  pageVideoCloseProps,
  pageVideoLang,
  pageVideoOpenProps,
  pageVideosAllowedFor,
  parseManifest,
  parseSeen,
  progressFraction,
  readSeen,
  shouldAutoOpen,
  withSeen,
  writeSeen,
} from "./page-videos.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const SAMPLE = {
  version: 1,
  clips: {
    send_where: {
      v: 1,
      app: { en: "app/send_where-en.mp4", fr: "app/send_where-fr.mp4" },
      web: { en: "web/send_where-en.mp4", fr: "web/send_where-fr.mp4" },
      seconds: 9,
    },
    tracking: { v: 2, web: { en: "web/tracking-en.mp4" } },
  },
};

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const blockedStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("SecurityError");
  },
};

test("the contract's twelve page ids, in its order", () => {
  assert.deepEqual([...PAGE_VIDEO_IDS], [
    "home", "send_where", "send_items", "send_handoff", "send_compare", "send_when",
    "send_people", "to_us", "prices", "messages", "tracking", "activity",
  ]);
  assert.equal(PAGE_VIDEO_SEEN_KEY, "laawol.pageVideo.seen");
  assert.equal(PAGE_VIDEO_MANIFEST_URL, "/page-videos/manifest.json");
  assert.equal(PAGE_VIDEO_START_TIMEOUT_MS, 6_000);
});

test("the contract's sample manifest parses as written", () => {
  const manifest = parseManifest(SAMPLE);
  assert.ok(manifest);
  assert.equal(manifest.version, 1);
  assert.deepEqual(manifest.clips.send_where, SAMPLE.clips.send_where);
  assert.deepEqual(manifest.clips.tracking, { v: 2, web: { en: "web/tracking-en.mp4" } });
});

test("anything that is not {version, clips} is no videos at all", () => {
  for (const raw of [null, undefined, "x", 3, [], {}, { version: 1 }, { clips: {} }, { version: 0, clips: {} }, { version: "1", clips: {} }, { version: 1, clips: [] }]) {
    assert.equal(parseManifest(raw), null, JSON.stringify(raw));
  }
});

test("a bad clip is dropped on its own; the rest of the list still works", () => {
  const manifest = parseManifest({
    version: 1,
    clips: {
      home: { v: 0, web: { en: "web/home-en.mp4" } },
      send_items: { v: 1.5, web: { en: "web/items-en.mp4" } },
      not_a_page: { v: 1, web: { en: "web/x-en.mp4" } },
      messages: { v: 1, web: { en: "../secret.mp4", fr: "https://evil.example/x.mp4" } },
      prices: { v: 3, web: { en: "/abs/path.mp4", fr: "web/prices-fr.mp4" } },
      activity: "nope",
    },
  });
  assert.ok(manifest);
  assert.deepEqual(Object.keys(manifest.clips), ["prices"]);
  assert.deepEqual(manifest.clips.prices, { v: 3, web: { fr: "web/prices-fr.mp4" } });
});

test("clip paths stay inside /page-videos/", () => {
  assert.equal(isSafeClipPath("web/send_where-en.mp4"), true);
  assert.equal(isSafeClipPath("app/v2/home-fr.webm"), true);
  for (const bad of ["", "/web/a.mp4", "../a.mp4", "web/../a.mp4", "web/./a.mp4", "https://x.com/a.mp4", "web/a.mp4?x=1", "web/a.mov", "web\\a.mp4", 5, null]) {
    assert.equal(isSafeClipPath(bad), false, String(bad));
  }
});

test("the clip for a page, platform and language; a missing language is no clip (no fallback)", () => {
  const manifest = parseManifest(SAMPLE);
  assert.deepEqual(clipFor(manifest, "send_where", "web", "fr"), {
    pageId: "send_where", url: "/page-videos/web/send_where-fr.mp4", v: 1, seconds: 9,
  });
  assert.equal(clipFor(manifest, "send_where", "app", "en")?.url, "/page-videos/app/send_where-en.mp4");
  assert.equal(clipFor(manifest, "tracking", "web", "en")?.seconds, null);
  assert.equal(clipFor(manifest, "tracking", "web", "fr"), null);
  assert.equal(clipFor(manifest, "tracking", "app", "en"), null);
  assert.equal(clipFor(manifest, "home", "web", "en"), null);
  assert.equal(clipFor(null, "home", "web", "en"), null);
});

test("language: French is fr, anything else en", () => {
  assert.equal(pageVideoLang("fr"), "fr");
  assert.equal(pageVideoLang("fr-CA"), "fr");
  assert.equal(pageVideoLang("en"), "en");
  assert.equal(pageVideoLang("es"), "en");
  assert.equal(pageVideoLang(""), "en");
  assert.equal(pageVideoLang(null), "en");
});

test("opens by itself the first time, never twice, and once more for a higher version", () => {
  const manifest = parseManifest(SAMPLE);
  assert.equal(shouldAutoOpen("send_where", manifest, {}, "en"), true);
  const seen = withSeen({}, "send_where", 1);
  assert.equal(shouldAutoOpen("send_where", manifest, seen, "en"), false);
  // Seen in English counts for French too: it is the page that was seen.
  assert.equal(shouldAutoOpen("send_where", manifest, seen, "fr"), false);
  assert.equal(shouldAutoOpen("tracking", manifest, { tracking: 1 }, "en"), true);
  assert.equal(shouldAutoOpen("tracking", manifest, { tracking: 2 }, "en"), false);
});

test("no clip, no manifest, or blocked storage: never opens by itself", () => {
  const manifest = parseManifest(SAMPLE);
  assert.equal(shouldAutoOpen("tracking", manifest, {}, "fr"), false);
  assert.equal(shouldAutoOpen("home", manifest, {}, "en"), false);
  assert.equal(shouldAutoOpen("home", null, {}, "en"), false);
  assert.equal(shouldAutoOpen("send_where", manifest, null, "en"), false);
});

test("the manifest that ships in public/ lists only real, short web clips in both languages", () => {
  const raw = JSON.parse(read("../../public/page-videos/manifest.json"));
  const manifest = parseManifest(raw);
  assert.ok(manifest, "manifest parses");
  // Every entry in the file survives parsing (no typo'd page ids or bad shapes).
  assert.deepEqual(Object.keys(manifest.clips).sort(), Object.keys(raw.clips).sort());
  for (const id of PAGE_VIDEO_IDS) {
    const en = clipFor(manifest, id, "web", "en");
    const fr = clipFor(manifest, id, "web", "fr");
    // A page has both languages or neither: never English-only.
    assert.equal(en === null, fr === null, `${id}: both languages or neither`);
    for (const src of [en, fr]) {
      if (!src) continue;
      assert.ok(src.url.startsWith(PAGE_VIDEO_BASE), src.url);
      const file = new URL(`../../public/${src.url.slice(1)}`, import.meta.url);
      assert.ok(existsSync(file), `${src.url} exists in public/`);
      assert.ok(src.seconds !== null && src.seconds < 10, `${id} is under 10 s`);
    }
  }
});

test("seen state: JSON {pageId: v}, unreadable is empty, never goes down", () => {
  assert.deepEqual(parseSeen(null), {});
  assert.deepEqual(parseSeen("not json"), {});
  assert.deepEqual(parseSeen("[1,2]"), {});
  assert.deepEqual(parseSeen('{"home":2,"x":"3","y":0,"z":1.5}'), { home: 2 });
  assert.deepEqual(withSeen({ home: 3 }, "home", 2), { home: 3 });
  assert.deepEqual(withSeen({ home: 1 }, "home", 2), { home: 2 });
});

test("seen state is read from and written to localStorage under laawol.pageVideo.seen", () => {
  const storage = memoryStorage();
  assert.deepEqual(readSeen(storage), {});
  assert.equal(writeSeen(storage, "send_items", 1), true);
  assert.equal(writeSeen(storage, "home", 2), true);
  assert.deepEqual(JSON.parse(storage.data.get(PAGE_VIDEO_SEEN_KEY) ?? ""), { send_items: 1, home: 2 });
  assert.deepEqual(readSeen(storage), { send_items: 1, home: 2 });
});

test("blocked storage never throws: read is null (no auto-open), write is false", () => {
  assert.equal(readSeen(blockedStorage), null);
  assert.equal(writeSeen(blockedStorage, "home", 1), false);
  assert.equal(readSeen(null), null);
  assert.equal(writeSeen(undefined, "home", 1), false);
});

test("times read 0:04 / 0:09; the bar stays between 0 and 1", () => {
  assert.equal(formatClock(4.7), "0:04");
  assert.equal(formatClock(9), "0:09");
  assert.equal(formatClock(65), "1:05");
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(Number.NaN), "0:00");
  assert.equal(formatClock(null), "0:00");
  assert.equal(progressFraction(4.5, 9), 0.5);
  assert.equal(progressFraction(12, 9), 1);
  assert.equal(progressFraction(3, 0), 0);
  assert.equal(progressFraction(Number.NaN, 9), 0);
});

test("Send a package screens map to their page ids; pickup and sent have none", () => {
  assert.equal(packageStepPageId("where"), "send_where");
  assert.equal(packageStepPageId("items"), "send_items");
  assert.equal(packageStepPageId("handoff"), "send_handoff");
  assert.equal(packageStepPageId("compare"), "send_compare");
  assert.equal(packageStepPageId("when"), "send_when");
  assert.equal(packageStepPageId("people"), "send_people");
  assert.equal(packageStepPageId("pickup"), null);
  assert.equal(packageStepPageId("sent"), null);
});

test("customers and guests only: never staff, owners or admins", () => {
  assert.equal(pageVideosAllowedFor("customer"), true);
  for (const role of ["staff", "businessOwner", "admin", "", null, undefined]) {
    assert.equal(pageVideosAllowedFor(role), false, String(role));
  }
});

test("analytics props as the contract names them", () => {
  assert.deepEqual(pageVideoOpenProps("send_where", "auto", "fr-FR"), { page: "send_where", how: "auto", lang: "fr" });
  assert.deepEqual(pageVideoOpenProps("home", "button", "en"), { page: "home", how: "button", lang: "en" });
  assert.deepEqual(pageVideoCloseProps("home", 4.26, false), { page: "home", seconds: 4.3, finished: false });
  assert.deepEqual(pageVideoCloseProps("home", Number.NaN, true), { page: "home", seconds: 0, finished: true });
});

test("the words match the contract in both languages, and the French dictionary agrees", () => {
  assert.deepEqual(PAGE_VIDEO_COPY.en, {
    title: "How this page works", watch: "Watch how", gotIt: "Got it", sound: "Tap for sound", close: "Close",
  });
  assert.deepEqual(PAGE_VIDEO_COPY.fr, {
    title: "Comment marche cette page", watch: "Voir comment", gotIt: "J'ai compris", sound: "Touchez pour le son", close: "Fermer",
  });
  for (const key of ["title", "watch", "sound", "close"] as const) {
    assert.equal(translateValue(PAGE_VIDEO_COPY.en[key], "fr"), PAGE_VIDEO_COPY.fr[key], key);
  }
});

// ---- Wiring (the component and the pages) -------------------------------------

test("the component: one no-cache fetch, failures are no videos, a safety timeout, muted autoplay, portal + focus trap", () => {
  const src = read("../components/page-video.tsx");
  assert.match(src, /cache: "no-store"/);
  assert.match(src, /if \(manifestOnce\) return manifestOnce;/);
  assert.match(src, /PAGE_VIDEO_MANIFEST_TIMEOUT_MS/);
  assert.match(src, /PAGE_VIDEO_START_TIMEOUT_MS/);
  assert.match(src, /if \(!started\.current\) finish\(false\)/);
  assert.match(src, /element\.muted = how === "auto"/);
  assert.match(src, /aria-modal="true"/);
  assert.match(src, /aria-label=\{copy\.close\}/);
  assert.match(src, /event\.key === "Escape"/);
  assert.match(src, /event\.key !== "Tab"/);
  assert.match(src, /document\.body\.style\.overflow = "hidden"/);
  assert.match(src, /pill\.current\?\.focus\(\)/);
  assert.match(src, /PAGE_VIDEO_OPEN_EVENT/);
  assert.match(src, /PAGE_VIDEO_CLOSE_EVENT/);
  // Without a provider (the business and admin consoles) nothing shows.
  assert.match(src, /createContext\(false\)/);
});

test("every website page in the contract carries its pill", () => {
  const pages: Array<[string, RegExp]> = [
    ["../components/customer-console.tsx", /<PageVideo pageId="home" \/>/],
    ["../components/customer-console.tsx", /<PageVideo pageId="activity" row \/>/],
    ["../components/package-request-form.tsx", /<PageVideo key=\{step\} pageId=\{packageStepPageId\(step\)\} \/>/],
    ["../components/to-us-request-form.tsx", /step="who" \/>\n\s*<PageVideo pageId="to_us" row \/>/],
    ["../components/package-estimate-page.tsx", /<PageVideo pageId="prices" row \/>/],
    ["../components/package-ask-page.tsx", /<PageVideo pageId="prices" row \/>/],
    ["../components/request-messages.tsx", /<PageVideo pageId="messages" \/>/],
    ["../components/guest-tracking.tsx", /<PageVideo pageId="tracking" row \/>/],
    ["../components/customer-tracking.tsx", /<PageVideo autoOpen=\{false\} pageId="tracking" \/>/],
  ];
  for (const [path, pattern] of pages) assert.match(read(path), pattern, path);
});

test("turned on only for customers and guests, never in the business or admin consoles", () => {
  assert.match(read("../components/customer-console.tsx"), /<PageVideosProvider enabled=\{pageVideosAllowedFor\(profile\?\.role\)\}>/);
  assert.match(read("../components/customer-service-entry.tsx"), /<PageVideosProvider enabled=\{pageVideosAllowedFor\(profile\.role\)\}>/);
  for (const path of ["../components/business-console.tsx", "../components/admin-console.tsx"]) {
    assert.doesNotMatch(read(path), /PageVideosProvider/, path);
  }
});
