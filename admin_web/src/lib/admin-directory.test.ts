import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildBusinessDirectory,
  buildUserDirectory,
  collectPeoplePages,
  filterPeopleBySignIn,
  personContact,
  personDisplayName,
  personHasEmail,
  personNotSignedInYet,
  userContactsFromRow,
  PEOPLE_ADDED_BY,
  filterPeopleByAddedBy,
  personAddedBy,
  personAddedByLabel,
  signInStateForAddedBy,
} from "./admin-directory.ts";
import { translateValue } from "./french-dom.ts";

const profile = (id: string, fullName: string, extra: Record<string, unknown> = {}) => ({
  id,
  uid: id,
  fullName,
  role: "customer",
  ...extra,
});

// Regression: the People list keyed rows by `name:<slug>` as well as uid, so
// two different accounts called "Mamadou Diallo" collapsed into one row and
// one person's admin actions landed on the other.
test("two real profiles with the same name stay two people", () => {
  const rows = buildUserDirectory(
    [
      profile("uid-a", "Mamadou Diallo", { email: "a@example.com" }),
      profile("uid-b", "Mamadou Diallo", { email: "b@example.com" }),
    ],
    [],
    [],
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => row.uid).sort(), ["uid-a", "uid-b"]);
});

test("real profiles never merge on a shared email or phone either", () => {
  const rows = buildUserDirectory(
    [
      profile("uid-a", "Awa Ba", { email: "family@example.com", phone: "+12015550100" }),
      profile("uid-b", "Ousmane Ba", { email: "family@example.com", phone: "+12015550100" }),
    ],
    [{ id: "uid-c", uid: "uid-c", email: "family@example.com", hasAuth: true }],
    [],
  );
  assert.equal(rows.length, 3);
});

test("an auth user and its profile are one row, profile fields on top", () => {
  const rows = buildUserDirectory(
    [profile("uid-a", "Fatou Sow", { email: "fatou@example.com" })],
    [{ id: "uid-a", uid: "uid-a", email: "fatou@example.com", fullName: "", hasAuth: true }],
    [],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fullName, "Fatou Sow");
  assert.equal(rows[0].hasAuth, true);
  assert.equal(rows[0].hasProfile, true);
  assert.equal(rows[0]._inferred, false);
});

test("an inferred contact attaches to the one profile that owns its email", () => {
  const rows = buildUserDirectory(
    [profile("uid-a", "Fatou Sow", { email: "fatou@example.com" })],
    [],
    [[{ id: "ship-1", customerName: "F. Sow", customerEmail: "Fatou@Example.com", customerPhone: "+1 201 555 0100" }]],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].uid, "uid-a");
  assert.equal(rows[0].phone, "+1 201 555 0100");
  assert.equal(rows[0]._inferred, false);
});

test("an inferred contact attaches by uid even when its name differs", () => {
  const rows = buildUserDirectory(
    [profile("uid-a", "Fatou Sow")],
    [],
    [[{ id: "ship-1", customerUid: "uid-a", customerName: "Someone else" }]],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fullName, "Fatou Sow");
});

test("a name shared by two profiles identifies neither", () => {
  const rows = buildUserDirectory(
    [profile("uid-a", "Mamadou Diallo"), profile("uid-b", "Mamadou Diallo")],
    [],
    [[{ id: "ship-1", customerName: "Mamadou Diallo", customerPhone: "+221770000000" }]],
  );
  assert.equal(rows.length, 3);
  const a = rows.find((row) => row.uid === "uid-a");
  const b = rows.find((row) => row.uid === "uid-b");
  assert.equal(a?.phone, undefined);
  assert.equal(b?.phone, undefined);
  assert.equal(rows.filter((row) => row._inferred === true).length, 1);
});

test("a unique name still attaches an inferred contact to its profile", () => {
  const rows = buildUserDirectory(
    [profile("uid-a", "Aissatou Bah")],
    [],
    [[{ id: "ship-1", receiverName: "Aissatou Bah", receiverPhone: "+224620000000" }]],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, "+224620000000");
});

test("inferred contacts with different uids never merge, even by name", () => {
  const rows = buildUserDirectory(
    [],
    [],
    [[
      { id: "ship-1", customerUid: "gone-1", customerName: "Mamadou Diallo" },
      { id: "ship-2", customerUid: "gone-2", customerName: "Mamadou Diallo" },
    ]],
  );
  assert.equal(rows.length, 2);
});

test("inferred contacts without a uid merge with each other by email", () => {
  const rows = buildUserDirectory(
    [],
    [],
    [[
      { id: "ship-1", customerName: "Binta", customerEmail: "binta@example.com" },
      { id: "buy-1", buyerName: "Binta Camara", buyerEmail: "binta@example.com", buyerPhone: "+1 646 555 0101" },
    ]],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, "+1 646 555 0101");
  assert.equal(rows[0]._inferred, true);
});

test("missing profiles sort first, then by name", () => {
  const rows = buildUserDirectory(
    [profile("uid-b", "Zeynab"), profile("uid-a", "Aminata")],
    [],
    [[{ id: "ship-1", customerName: "Moussa", customerEmail: "moussa@example.com" }]],
  );
  assert.deepEqual(rows.map((row) => row.fullName), ["Moussa", "Aminata", "Zeynab"]);
});

test("contacts from one record cover customer, buyer, owner and receiver", () => {
  const contacts = userContactsFromRow({
    id: "row",
    customerName: "A",
    buyerName: "B",
    ownerName: "C",
    receiverName: "D",
  });
  assert.deepEqual(contacts.map((row) => row.fullName), ["A", "B", "C", "D"]);
});

test("inferred business ids are stable across rebuilds", () => {
  const sources = [[{ id: "s1", businessName: "Société Générale d’Envoi" }, { id: "s2", businessName: "日本" }]];
  const first = buildBusinessDirectory([], sources).map((row) => row.id);
  const second = buildBusinessDirectory([], sources).map((row) => row.id);
  assert.deepEqual(first, second);
  assert.equal(first.length, 2);
});

test("operational records of a known business do not invent a second one", () => {
  const rows = buildBusinessDirectory(
    [{ id: "atlantic_exports", name: "Atlantic Exports" }],
    [[{ id: "s1", businessName: "Atlantic Exports" }, { id: "s2", businessId: "atlantic_exports", businessName: "Atlantic" }]],
  );
  assert.equal(rows.length, 1);
});

test("the admin console builds its directories once per data change", () => {
  const source = readFileSync("src/components/admin-console.tsx", "utf8");
  assert.match(source, /const userRows = useMemo\(/);
  assert.match(source, /const businessRows = useMemo\(/);
  assert.doesNotMatch(source, /`name:\$\{slugify/);
});

test("an account a shipment made is 'not signed in yet' until its first sign-in", () => {
  assert.equal(personNotSignedInYet({ id: "a", notSignedInYet: true }), true);
  assert.equal(personNotSignedInYet({ id: "a", notSignedInYet: false, accountOrigin: "shipment" }), false);
  // A raw profile row (no DTO flag): its origin and first sign-in decide.
  assert.equal(personNotSignedInYet({ id: "a", accountOrigin: "shipment", firstSignInAt: null }), true);
  assert.equal(personNotSignedInYet({ id: "a", accountOrigin: "shipment", firstSignInAt: { seconds: 1 } }), false);
  assert.equal(personNotSignedInYet({ id: "a", accountOrigin: "phone_sign_in" }), false);
  assert.equal(personNotSignedInYet({ id: "a" }), false);
});

test("the directory hides not-signed-in accounts by default, shows only them on request, and a search finds all", () => {
  const rows = [
    { id: "real", fullName: "Real" },
    { id: "ghost", fullName: "Ghost", notSignedInYet: true },
  ];
  assert.deepEqual(filterPeopleBySignIn(rows, "signed_in").map((row) => row.id), ["real"]);
  assert.deepEqual(filterPeopleBySignIn(rows, "not_signed_in").map((row) => row.id), ["ghost"]);
  assert.deepEqual(filterPeopleBySignIn(rows, "all").map((row) => row.id), ["real", "ghost"]);
  assert.deepEqual(filterPeopleBySignIn(rows, "signed_in", true).map((row) => row.id), ["real", "ghost"]);
});

test("a row with no email shows its phone, and email-only actions know it has none", () => {
  const phoneOnly = { id: "u1", fullName: "", email: "", phone: "+224620123456" };
  assert.equal(personHasEmail(phoneOnly), false);
  assert.equal(personContact(phoneOnly), "+224620123456");
  assert.equal(personDisplayName(phoneOnly), "+224620123456");
  assert.equal(personDisplayName({ id: "u2", fullName: "Aissatou", email: "" }), "Aissatou");
  assert.equal(personDisplayName({ id: "u3" }), "u3");
  assert.equal(personHasEmail({ id: "u4", email: "a@b.co" }), true);
  assert.equal(personContact({ id: "u4", email: "a@b.co", phone: "+1" }), "a@b.co");
});

test("the People view asks the server for the sign-in state and labels the rows", () => {
  const source = readFileSync("src/components/admin-console.tsx", "utf8");
  assert.match(source, /useState<PeopleSignInState>\("signed_in"\)/);
  // Both the first page and Load more go through collectPeoplePages, so a
  // filtered page is never handed over empty while more pages remain.
  assert.match(source, /pageToken: token,\s*signInState,/);
  assert.match(source, /includeInvitations: false,\s*signInState,/);
  assert.equal((source.match(/collectPeoplePages\(/g) || []).length, 2);
  assert.match(source, /filterPeopleBySignIn\(users, signInState, searching\)/);
  assert.match(source, /signInState,\s*addedBy,/);
  assert.match(source, /<UserText value=\{personContact\(user\)\} fallback="No contact information" \/>/);
  assert.match(source, /disabled=\{!personHasEmail\(user\)\}/);
  assert.match(source, /personNotSignedInYet\(user\) && \(/);
});

// Regression (review, phone accounts): with the "Not signed in yet" filter a
// page could come back empty while more pages remained, showing nothing but
// "Load more".
test("collectPeoplePages keeps reading until a page is full or none remain", async () => {
  const pages: Record<string, { rows: { id: string }[]; nextPageToken: string }> = {
    "": { rows: [], nextPageToken: "t1" },
    t1: { rows: [{ id: "a" }], nextPageToken: "t2" },
    t2: { rows: [{ id: "b" }, { id: "c" }], nextPageToken: "t3" },
    t3: { rows: [{ id: "d" }], nextPageToken: "" },
  };
  const asked: string[] = [];
  const fetchPage = async (token: string) => {
    asked.push(token);
    return pages[token];
  };
  const full = await collectPeoplePages(fetchPage, "", { pageSize: 2 });
  assert.deepEqual(full.rows.map((row) => row.id), ["a", "b", "c"]);
  assert.equal(full.nextPageToken, "t3");
  assert.deepEqual(asked, ["", "t1", "t2"]);
  const rest = await collectPeoplePages(fetchPage, "t3", { pageSize: 2 });
  assert.deepEqual(rest, { rows: [{ id: "d" }], nextPageToken: "" });
  // Bounded: an all-empty directory stops after maxCalls.
  let calls = 0;
  const empty = await collectPeoplePages(async () => {
    calls += 1;
    return { rows: [], nextPageToken: "more" };
  }, "", { pageSize: 2, maxCalls: 3 });
  assert.equal(calls, 3);
  assert.deepEqual(empty, { rows: [], nextPageToken: "more" });
});

test("who added a customer: the server's answer, else the same rule on the raw row", () => {
  const made = (collection: string, field: string) => ({
    id: "a", role: "customer", accountOrigin: "shipment", createdFrom: { collection, field },
  });
  assert.equal(personAddedBy({ id: "a", role: "customer", addedBy: "business" }), "business");
  assert.equal(personAddedBy(made("parkedCars", "customerPhone")), "business");
  assert.equal(personAddedBy(made("packageRequests", "sender.phoneE164")), "self");
  assert.equal(personAddedBy(made("packageRequests", "receiver.phoneE164")), "customer");
  assert.equal(personAddedBy({ id: "a", role: "customer" }), "self");
  assert.equal(personAddedBy({ id: "a", role: "staff" }), "");
  assert.equal(personAddedBy({ id: "a", role: "missing_profile" }), "");
  assert.equal(personAddedByLabel(made("parkedCars", "customerPhone")), "Added by a business");
  assert.equal(personAddedByLabel({ id: "a", role: "admin" }), "");
});

test("the added-by filter, and a search that shows everyone", () => {
  const rows = [
    { id: "b", role: "customer", addedBy: "business" },
    { id: "s", role: "customer", addedBy: "self" },
    { id: "o", role: "businessOwner", addedBy: "" },
  ];
  assert.deepEqual(filterPeopleByAddedBy(rows, "business").map((row) => row.id), ["b"]);
  assert.deepEqual(filterPeopleByAddedBy(rows, "self").map((row) => row.id), ["s"]);
  assert.equal(filterPeopleByAddedBy(rows, "all").length, 3);
  assert.equal(filterPeopleByAddedBy(rows, "business", true).length, 3);
});

test("picking people someone else added stops hiding those who never signed in", () => {
  assert.equal(signInStateForAddedBy("business", "signed_in"), "all");
  assert.equal(signInStateForAddedBy("customer", "signed_in"), "all");
  assert.equal(signInStateForAddedBy("business", "not_signed_in"), "not_signed_in");
  assert.equal(signInStateForAddedBy("self", "signed_in"), "signed_in");
  assert.equal(signInStateForAddedBy("all", "signed_in"), "signed_in");
});

test("every added-by choice has French", () => {
  for (const { label } of PEOPLE_ADDED_BY) {
    assert.notEqual(translateValue(label, "fr"), label, label);
  }
  for (const label of ["How they joined", "Filter by how they joined", "more to load", "Added by"]) {
    assert.notEqual(translateValue(label, "fr"), label, label);
  }
});
