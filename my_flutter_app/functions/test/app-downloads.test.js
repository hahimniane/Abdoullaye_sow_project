"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const {describe, it} = require("node:test");
const d = require("../app_downloads");
const {createAppDownloads} = require("../app_downloads_handlers");

const HEAD = ["Provider", "Title", "Units", "Product Type Identifier",
  "Apple Identifier", "Device", "Country Code"];
const report = (...rows) => [HEAD, ...rows.map(
    ([units, type, app, device, country]) => ["APPLE", "x", units, type,
      app || d.APPLE_APP_ID, device || "iPhone", country || "US"])]
    .map((row) => row.join("\t")).join("\n");
const play = (...rows) => "Date,Package Name,Daily Device Installs," +
  "Daily User Installs\n" + rows.map(([day, n, app]) =>
  `${day},${app || d.PLAY_PACKAGE},9,${n}`).join("\n");
const playCountry = (...rows) => "Date,Package Name,Country," +
  "Daily Device Installs,Daily User Installs\n" + rows.map(
    ([day, country, n, app]) =>
      `${day},${app || d.PLAY_PACKAGE},${country},9,${n}`).join("\n");
const utf16 = (value) => Buffer.concat([Buffer.from([0xff, 0xfe]),
  Buffer.from(value, "utf16le")]);
const PEM = crypto.generateKeyPairSync("ec", {namedCurve: "P-256",
  privateKeyEncoding: {type: "pkcs8", format: "pem"},
  publicKeyEncoding: {type: "spki", format: "pem"}});
const SECRET = JSON.stringify({issuer: "i-1", keyId: "K1", vendor: "123",
  key: PEM.privateKey});

describe("New York's clock", () => {
  it("is right in winter and in summer", () => {
    assert.deepEqual(d.newYorkTime(Date.UTC(2026, 11, 1, 14, 0)),
        {day: "2026-12-01", hour: 9});
    assert.deepEqual(d.newYorkTime(Date.UTC(2026, 6, 1, 13, 0)),
        {day: "2026-07-01", hour: 9});
    assert.deepEqual(d.newYorkTime(Date.UTC(2026, 11, 2, 5, 0)),
        {day: "2026-12-02", hour: 0});
  });
  it("shows dates month first", () => {
    assert.equal(d.dayText("2026-12-01"), "Dec 1");
    assert.equal(d.addDays("2026-12-31", 1), "2027-01-01");
  });
});

describe("Apple's report", () => {
  it("counts Laawol's phones, and not the account's other apps", () => {
    assert.deepEqual(d.appleDay(report(["2", "1F"], ["1", "3F"], ["5", "7F"],
        ["40", "1F", "999"], ["6", "1F", "", "Desktop"])),
    {first: 2, again: 1, countries: {US: 2}});
    assert.deepEqual(d.appleDay(report()),
        {first: 0, again: 0, countries: {}});
    assert.deepEqual(d.appleDay(report(["2", "1F"], ["1", "1F", "", "", "GN"],
        ["1", "3F", "", "", "FR"], ["3", "1F", "", "iPad"])).countries,
    {US: 5, GN: 1});
  });
  it("says so when its shape changes", () => {
    assert.throws(() => d.appleDay("a\tb\n1\t2"), /changed shape/);
  });
  it("tells a day with no sales from a day not published yet", () => {
    assert.equal(d.appleMiss(404, "There were no sales for the date " +
      "specified."), "none");
    assert.equal(d.appleMiss(404, "Report is not available yet."), "not_yet");
    assert.equal(d.appleMiss(401, ""), "error");
  });
  it("takes only a real reports key, and signs for ten minutes", () => {
    for (const wrong of ["", "placeholder", "{}", JSON.stringify({issuer: "i",
      keyId: "k", vendor: "x", key: PEM.privateKey})]) {
      assert.equal(d.appleKeyOf(wrong), null);
    }
    const key = d.appleKeyOf(SECRET);
    const [head, body, signature] = d.appleToken(key, 1000000).split(".");
    const claims = JSON.parse(Buffer.from(body, "base64url"));
    assert.equal(claims.exp - claims.iat, 600);
    assert.ok(crypto.verify("sha256", Buffer.from(`${head}.${body}`),
        {key: PEM.publicKey, dsaEncoding: "ieee-p1363"},
        Buffer.from(signature, "base64url")));
    assert.match(d.appleReportUrl(key, "2026-12-01"),
        /^https:\/\/api\.appstoreconnect\.apple\.com\/v1\/salesReports\?/);
  });
});

describe("Google's report", () => {
  it("reads its UTF-16 file, Laawol's rows only", () => {
    assert.deepEqual(d.playDays(utf16(play(["2026-11-19", 2],
        ["2026-11-20", 1], ["2026-11-20", 7, "com.other"]))),
    {"2026-11-19": {first: 2}, "2026-11-20": {first: 1}});
    assert.throws(() => d.playDays(Buffer.from("a,b\n1,2")), /changed shape/);
  });
  it("reads the file by country, and leaves out what Google cannot place",
      () => {
        assert.deepEqual(d.playCountryDays(utf16(playCountry(
            ["2026-11-19", "us", 2], ["2026-11-19", "GN", 1],
            ["2026-11-19", "ZZ", 3], ["2026-11-20", "", 1],
            ["2026-11-19", "US", 5, "com.other"]))),
        {"2026-11-19": {countries: {US: 2, GN: 1}},
          "2026-11-20": {countries: {}}});
        assert.throws(() => d.playCountryDays(utf16(play(["2026-11-19", 2]))),
            /changed shape/);
        assert.match(d.playReportPath("202611", "country"),
            /_202611_country\.csv$/);
      });
  it("asks for each month that is still missing", () => {
    assert.deepEqual(d.playMonths("2026-11-30", "2027-01-02"),
        ["202611", "202612", "202701"]);
    assert.equal(d.playReportPath("202611"), "stats/installs/installs_" +
      "com.laawoldigital.app_202611_overview.csv");
  });
});

describe("when the morning message goes", () => {
  const at = (hour, minute = 0) => Date.UTC(2026, 11, 2, hour + 5, minute);
  it("is once a day, from 9:00 AM", () => {
    assert.equal(d.summaryDue(null, at(8, 59)).due, false);
    const first = d.summaryDue(null, at(9));
    assert.deepEqual(first, {due: true, day: "2026-12-02",
      next: {tryDay: "2026-12-02", tries: 1, triedAtMs: at(9)}});
    assert.equal(d.summaryDue({sentDay: "2026-12-02"}, at(10)).due, false);
    assert.equal(d.summaryDue({sentDay: "2026-12-01"}, at(10)).due, true);
  });
  it("waits half an hour between tries, and gives up after six", () => {
    const state = d.summaryDue(null, at(9)).next;
    assert.equal(d.summaryDue(state, at(9, 20)).due, false);
    assert.equal(d.summaryDue(state, at(9, 30)).next.tries, 2);
    assert.equal(d.summaryDue({...state, tries: 6}, at(15)).due, false);
  });
});

describe("the morning message", () => {
  const store = (first, fresh) => ({through: "2026-12-01", first, again: 0,
    since: "2026-11-30", added: [], fresh});
  it("says what is new and the totals", () => {
    const args = {apple: store(18, 3), play: store(9, 1)};
    assert.deepEqual(d.summaryMessage("en", args), {
      title: "Laawol: 4 new downloads",
      body: "iPhone: +3. Total 18.\nAndroid: +1. Total 9."});
    assert.equal(d.summaryMessage("fr", args).title,
        "Laawol : 4 nouveaux téléchargements");
    assert.deepEqual(d.summaryMessage("en", {apple: store(16, 1),
      play: store(8, 0)}), {title: "Laawol: 1 new download",
      body: "iPhone: +1. Total 16."});
  });
  // "only when there are new downloads that's all"
  it("says nothing at all when nothing is new", () => {
    for (const args of [{apple: store(15, 0), play: store(8, 0)},
      {apple: null, play: store(8, 0)}, {apple: null, play: null}]) {
      assert.equal(d.summaryMessage("en", args), null);
      assert.equal(d.summaryMessage("fr", args), null);
    }
  });
  it("adds each day once, in order", () => {
    const merged = d.mergeStore({through: "2026-11-19", first: 7, again: 2,
      since: "2026-11-01"}, {"2026-11-20": {first: 1, again: 1},
      "2026-11-19": {first: 9}}, "2026-11-21");
    assert.deepEqual(merged, {through: "2026-11-20", first: 8, again: 3,
      since: "2026-11-01", added: [{day: "2026-11-20", first: 1, again: 1}],
      fresh: 1});
  });
  it("never announces history, even when it takes two mornings to read",
      () => {
        const day = (n) => ({first: n, again: 0});
        const one = d.mergeStore(null, {"2026-09-04": day(3)}, "2026-12-03");
        assert.equal(one.since, "2026-12-02");
        assert.equal(one.fresh, 0);
        const two = d.mergeStore(one, {"2026-10-08": day(2),
          "2026-12-02": day(1)}, "2026-12-04");
        assert.deepEqual([two.first, two.fresh], [6, 1]);
      });
  it("does not take a refund for a download", () => {
    const back = d.mergeStore({through: "2026-12-01", first: 5,
      since: "2026-12-01"}, {"2026-12-02": {first: -1},
      "2026-12-03": {first: 1}}, "2026-12-04");
    assert.deepEqual([back.first, back.fresh], [5, 1]);
  });
});

// A small in-memory Firestore: what the handlers use, and no more.
function fakeDb() {
  const store = new Map();
  const ref = (path) => ({path, get: async () => snap(path),
    set: async (value, options) => write(path, value, options?.merge)});
  const snap = (path) => ({exists: store.has(path),
    data: () => store.get(path)});
  const write = (path, value, merge) => store.set(path,
      merge ? {...store.get(path), ...value} : value);
  return {store,
    collection: (name) => ({doc: (id) => ref(`${name}/${id}`)}),
    runTransaction: (work) => work({get: async (r) => snap(r.path),
      set: (r, value, options) => write(r.path, value, options?.merge)}),
    batch: () => {
      const all = [];
      return {set: (r, value, options) => all.push([r.path, value,
        options?.merge]), commit: async () => all.forEach((one) =>
        write(...one))};
    }};
}

function setup(options = {}) {
  const db = fakeDb();
  const told = [];
  const asked = [];
  const clock = {ms: Date.UTC(2026, 11, 3, 14, 5)};
  const apple = options.apple || {};
  const handlers = createAppDownloads({db, now: () => clock.ms,
    admins: async () => [
      {id: "boss", role: "admin", adminRole: "superAdmin"},
      {id: "patron", role: "admin", adminRole: "superAdmin",
        preferredLanguage: "fr", language: "fr"},
      {id: "ops", role: "admin", adminRole: "operationsManager"},
      {id: "quiet", role: "admin", adminRole: "superAdmin",
        notificationPreferences: {platformActivity: false}},
      {id: "out", role: "admin", adminRole: "superAdmin", blocked: true}],
    isBlocked: (user) => user.blocked === true,
    logger: {warn: () => {}, info: () => {}},
    notify: async (message) => told.push(message),
    fetch: async (url) => {
      const day = new URL(url).searchParams.get("filter[reportDate]");
      asked.push(day);
      const answer = typeof apple === "function" ? apple(day) : apple[day];
      if (answer === "broken") return new Response("", {status: 500});
      if (answer === "late") {
        return new Response("Report is not available yet.", {status: 404});
      }
      return answer ? new Response(zlib.gzipSync(answer)) :
        new Response("There were no sales", {status: 404});
    },
    readPlayFile: async (path) => options.play ? options.play(path) : null});
  return {db, told, asked, clock, handlers};
}

describe("the morning message, end to end", () => {
  const both = {appleKey: SECRET, playBucket: "b"};
  it("is off while nothing is connected", async () => {
    const {db, told, handlers} = setup();
    assert.equal(await handlers.sendMorningSummary(
        {appleKey: "placeholder", playBucket: ""}), "off");
    assert.equal(told.length, 0);
    assert.equal(db.store.size, 0);
  });
  it("starts silently, then speaks only when there are new downloads",
      async () => {
        const apple = {"2026-09-07": report(["2", "1F"]),
          "2026-11-20": report(["1", "1F"], ["1", "3F"])};
        const files = {"202609": play(["2026-09-03", 1]),
          "202612": play(["2026-12-01", 2])};
        const {db, told, asked, clock, handlers} = setup({apple,
          play: (path) => files[path.match(/_(\d{6})_/)[1]] ?
            utf16(files[path.match(/_(\d{6})_/)[1]]) : null});
        const DAY = 24 * 60 * 60 * 1000;
        assert.equal(await handlers.sendMorningSummary(both), "quiet");
        assert.equal(asked[0], "2026-09-01");
        assert.equal(db.store.get("appDownloadState/summary").apple.first, 3);
        assert.equal(db.store.get("appDownloadState/summary").play.first, 3);
        assert.equal(db.store.get("appDownloadDays/apple_2026-11-20").again, 1);
        assert.equal(await handlers.sendMorningSummary(both), "not_due");
        // A day with nothing new, and one where people only came back.
        clock.ms += DAY;
        assert.equal(await handlers.sendMorningSummary(both), "quiet");
        apple["2026-12-04"] = report(["5", "3F"], ["9", "7F"]);
        clock.ms += DAY;
        assert.equal(await handlers.sendMorningSummary(both), "quiet");
        assert.equal(told.length, 0);
        apple["2026-12-05"] = report(["4", "1F"]);
        clock.ms += DAY;
        asked.length = 0;
        assert.equal(await handlers.sendMorningSummary(both), "sent");
        assert.deepEqual(asked, ["2026-12-05"]);
        assert.deepEqual(told.map((t) => t.uid), ["boss", "patron"]);
        assert.equal(told[0].title, "Laawol: 4 new downloads");
        assert.equal(told[0].body, "iPhone: +4. Total 7.");
      });
  it("never skips a day Apple has not published", async () => {
    const {db, handlers} = setup({apple: (day) => day >= "2026-12-01" ?
      "late" : report(["1", "1F"])});
    await handlers.sendMorningSummary({appleKey: SECRET, playBucket: ""});
    assert.equal(db.store.get("appDownloadState/summary").apple.through,
        "2026-11-30");
  });
  it("tries a broken store again, loses neither its days nor the other's",
      async () => {
        let broken = true;
        const {db, told, clock, handlers} = setup({
          apple: (day) => broken ? "broken" :
            (day === "2026-12-02" ? report(["1", "1F"]) : ""),
          play: () => utf16(play(["2026-12-02", 2]))});
        for (let i = 1; i < 6; i++) {
          assert.equal(await handlers.sendMorningSummary(both), "retry");
          assert.equal(await handlers.sendMorningSummary(both), "not_due");
          clock.ms += 30 * 60 * 1000;
        }
        assert.equal(told.length, 0);
        assert.equal(await handlers.sendMorningSummary(both), "sent");
        assert.equal(told[0].body, "Android: +2. Total 2.");
        assert.equal(db.store.get("appDownloadState/summary").apple,
            undefined);
        broken = false;
        clock.ms += 24 * 60 * 60 * 1000;
        await handlers.sendMorningSummary(both);
        assert.equal(db.store.get("appDownloadState/summary").apple.first, 1);
      });
});

describe("which countries the downloads are from", () => {
  const both = {appleKey: SECRET, playBucket: "b"};
  const HOUR = 60 * 60 * 1000;
  const files = (country) => (path) => path.endsWith("_country.csv") ?
    country(path) : path.includes("202611") ?
      utf16(play(["2026-11-19", 2], ["2026-11-20", 1])) : null;

  it("reads the history behind the totals, each day once", async () => {
    const {db, asked, handlers, told} = setup({
      apple: {"2026-11-20": report(["2", "1F"], ["1", "1F", "", "", "GN"]),
        "2026-12-01": report(["4", "1F", "", "", "GN"])},
      play: files((path) => path.includes("202611") ? utf16(playCountry(
          ["2026-11-19", "US", 2], ["2026-11-20", "FR", 1],
          // Not in the totals yet: left for another day.
          ["2026-11-21", "FR", 8])) : null)});
    assert.equal(await handlers.syncCountries(both), "done");
    await handlers.sendMorningSummary(both);
    assert.equal(await handlers.syncCountries(both), "read");
    const kept = db.store.get("appDownloadState/countries");
    assert.deepEqual(kept.apple.byCountry, {US: 2, GN: 5});
    assert.equal(kept.apple.through,
        db.store.get("appDownloadState/summary").apple.through);
    assert.deepEqual(kept.play,
        {through: "2026-11-20", byCountry: {US: 2, FR: 1}});
    const day = db.store.get("appDownloadDays/apple_2026-11-20");
    assert.deepEqual([day.first, day.countries], [3, {US: 2, GN: 1}]);
    const before = asked.length;
    assert.equal(await handlers.syncCountries(both), "done");
    assert.equal(asked.length, before);
    assert.equal(told.length, 0);
  });

  it("a file that is late is asked for again two hours later", async () => {
    let there = false;
    const {db, clock, handlers} = setup({play: files(() => there ?
      utf16(playCountry(["2026-11-20", "US", 1])) : null)});
    const config = {appleKey: "", playBucket: "b"};
    await handlers.sendMorningSummary(config);
    assert.equal(await handlers.syncCountries(config), "late");
    there = true;
    assert.equal(await handlers.syncCountries(config), "wait");
    clock.ms += 2 * HOUR;
    assert.equal(await handlers.syncCountries(config), "read");
    assert.deepEqual(db.store.get("appDownloadState/countries").play.byCountry,
        {US: 1});
  });

  it("one store failing does not lose the other", async () => {
    const {db, handlers} = setup({apple: {"2026-12-01": report(["4", "1F"])},
      play: files(() => Buffer.from("a,b\n1,2"))});
    await handlers.sendMorningSummary(both);
    assert.equal(await handlers.syncCountries(both), "read");
    const kept = db.store.get("appDownloadState/countries");
    assert.deepEqual([kept.apple.byCountry, kept.play], [{US: 4}, undefined]);
    assert.equal(await setup().handlers.syncCountries(
        {appleKey: "", playBucket: ""}), "off");
  });
});
