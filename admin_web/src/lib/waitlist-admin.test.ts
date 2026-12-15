import assert from "node:assert/strict";
import { test } from "node:test";
import { kindText, parseWaitingList, peopleFor, totalWaiting } from "./waitlist-admin.ts";

test("junk becomes an empty list", () => {
  for (const junk of [null, undefined, "x", 3, { countries: "no", people: [null, 4] }]) {
    const list = parseWaitingList(junk);
    assert.deepEqual(list.countries, []);
    assert.deepEqual(list.people.filter((p) => p.id), []);
    assert.equal(list.truncated, false);
  }
});

test("countries and people keep their numbers; one country's people, newest first", () => {
  const list = parseWaitingList({
    countries: [{ countryId: "mali", countryName: "Mali", count: 2, notified: 1, latestMs: 9 }, { countryId: "ghana", countryName: "Ghana", count: 1 }],
    people: [
      { id: "a", countryId: "mali", name: "Awa", phone: "+22370123456", itemKind: "car", createdAtMs: 5, notified: true, notifiedAtMs: 8 },
      { id: "b", countryId: "mali", name: "Bo", itemKind: "barrel", createdAtMs: 9 },
      { id: "c", countryId: "ghana", name: "Cy", createdAtMs: 1 },
    ],
    truncated: true,
  });
  assert.equal(totalWaiting(list), 3);
  assert.deepEqual(peopleFor(list, "mali").map((p) => p.id), ["b", "a"]);
  assert.equal(list.people[0].notified, true);
  assert.equal(list.people[1].notified, false);
  assert.equal(list.truncated, true);
  assert.equal(kindText("packages"), "Boxes or packages");
  assert.equal(kindText("zzz"), "Something else");
});
