/**
 * Unsent requests (docs/UNSENT_REQUESTS.md, owner 2026-12-27): what people
 * type in the package forms is kept as they go, so Laawol can call the ones
 * who never pressed Send. requestDrafts/{draftId}, server only.
 *
 * The rules are pure; createRequestDrafts takes Firestore from outside so
 * test/request-drafts.test.js runs without an emulator.
 */

const {namedTest} = require("./admin_requests");
const {testSets} = require("./new_accounts");
const phoneE164 = require("./phone_e164");
const requestContact = require("./request_contact");

const COLLECTION = "requestDrafts";
const DAY_MS = 24 * 60 * 60 * 1000;
const LIMIT = Object.freeze({
  PAYLOAD_BYTES: 32 * 1024,
  FIELDS: 80,
  VALUE: 500,
  STEPS: 60,
  ERRORS: 40,
  CODES: 20,
  WRITES: 300,
  NEW_PER_UID_DAY: 40,
  PHONES: 6,
  NAMES: 4,
  KEEP_DAYS: 90,
  LIST: 200,
  SCAN: 600,
  CLEANUP: 400,
});
const DRAFT_ID = /^[A-Za-z0-9_-]{16,80}$/;
const BOX_KEY = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;
// Never kept, whatever a client sends.
const SECRET_KEY = new RegExp("password|passcode|otp|cvv|cvc|cardnumber|" +
  "smscode|signincode|verificationcode|^code$|^pin$", "i");
const STAFF_ROLES = new Set(["staff", "admin", "businessOwner"]);

const text = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

/**
 * @param {*} value A Timestamp, or milliseconds.
 * @return {number} Milliseconds, 0 when neither.
 */
function ms(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  return Number(value) || 0;
}

/**
 * @param {*} data The payload.
 * @return {string} "" when its shape is fine, else the refusal reason.
 */
function shapeProblem(data) {
  if (Buffer.byteLength(JSON.stringify(data || {})) > LIMIT.PAYLOAD_BYTES) {
    return "too_big";
  }
  if (typeof data?.draftId !== "string" || !DRAFT_ID.test(data.draftId)) {
    return "draft_id_invalid";
  }
  if (data.form !== "to_africa" && data.form !== "to_us") {
    return "form_invalid";
  }
  return "";
}

/**
 * A key sent as "" clears it; keys past the limit are left out.
 *
 * @param {object} stored The kept boxes.
 * @param {*} sent The boxes of this save.
 * @return {object} The boxes to keep.
 */
function mergeFields(stored, sent) {
  const fields = {...(stored || {})};
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return fields;
  for (const [key, raw] of Object.entries(sent)) {
    if (!BOX_KEY.test(key) || SECRET_KEY.test(key)) continue;
    if (!["string", "number", "boolean"].includes(typeof raw)) continue;
    const value = String(raw).slice(0, LIMIT.VALUE);
    if (value === "") {
      delete fields[key];
    } else if (Object.prototype.hasOwnProperty.call(fields, key) ||
        Object.keys(fields).length < LIMIT.FIELDS) {
      fields[key] = value;
    }
  }
  return fields;
}

/**
 * The call list: the account's proven number first, then the composed
 * numbers, then what was typed when it adds another number.
 *
 * @param {object} fields The boxes.
 * @param {string} accountPhone The proven number, or "".
 * @return {string[]} E.164 when valid, else the digits as typed.
 */
function phonesOf(fields, accountPhone) {
  // The sender's number before the receiver's: staff call whoever is first.
  const rank = (key) => key.startsWith("sender") ? 0 :
    key.startsWith("receiver") ? 2 : 1;
  const keys = Object.keys(fields || {}).sort((a, b) =>
    rank(a) - rank(b) || a.localeCompare(b));
  const sources = [
    {value: accountPhone, iso: ""},
    ...keys.filter((key) => key.endsWith("Phone"))
        .map((key) => ({value: fields[key],
          iso: fields[`${key.slice(0, -5)}Country`]})),
    ...keys.filter((key) => key.endsWith("PhoneRaw"))
        .map((key) => ({value: fields[key], raw: true,
          iso: fields[`${key.slice(0, -8)}Country`]})),
  ];
  const found = [];
  for (const {value, iso, raw} of sources) {
    const digits = phoneE164.digitsOf(value);
    // Two or three digits are a number still being typed.
    if (digits.length < 6 || digits.length > 15) continue;
    const parsed = phoneE164.toE164(value, {regionIso: iso});
    const number = parsed.status === phoneE164.STATUS.OK ? parsed.e164 :
      digits;
    if (found.includes(number)) continue;
    const tail = digits.replace(/^0+/, "");
    if (raw && tail.length >= 6 && found.some((other) =>
      phoneE164.digitsOf(other).endsWith(tail))) continue;
    found.push(number);
  }
  return found.slice(0, LIMIT.PHONES);
}

/**
 * The numbers of the person who filled the form: every saved number but the
 * receiver's (unless it is the account's own).
 *
 * @param {object} draft The draft.
 * @return {string[]} Numbers, account and sender first.
 */
function contactPhones(draft) {
  const fields = draft.fields || {};
  const receiver = [fields.receiverPhone, fields.receiverPhoneRaw]
      .map((value) => phoneE164.digitsOf(value).replace(/^0+/, ""))
      .filter((tail) => tail.length >= 6);
  const account = phoneE164.digitsOf(draft.accountPhone);
  return (draft.phones || []).filter((phone) => {
    const digits = phoneE164.digitsOf(phone);
    if (account && digits === account) return true;
    return !receiver.some((tail) => digits.endsWith(tail));
  });
}

/**
 * @param {object} fields The boxes.
 * @param {string} accountName The account's name, or "".
 * @return {string[]} Unique names, sender first.
 */
function namesOf(fields, accountName) {
  const first = ["senderName", "receiverName"];
  const keys = [...first, ...Object.keys(fields || {}).sort()
      .filter((key) => key.endsWith("Name") && !first.includes(key))];
  const names = [...keys.map((key) => text(fields?.[key], 120)),
    text(accountName, 120)].filter(Boolean);
  return [...new Set(names)].slice(0, LIMIT.NAMES);
}

/**
 * The draft as it is after one save.
 *
 * @param {?object} stored The kept draft, null for a new one.
 * @param {object} data The payload, shape already checked.
 * @param {object} server {uid, anonymous, accountPhone, accountName,
 *   accountRole}: from auth and users/{uid}, never from the payload.
 * @param {number} nowMs Now.
 * @param {function(number): *} stamp Milliseconds to a Timestamp.
 * @return {object} The whole document.
 */
function mergeDraft(stored, data, server, nowMs, stamp) {
  const fields = mergeFields(stored?.fields, data.fields);
  const step = text(data.step, 40) || stored?.step || "";
  const stepsSeen = [...(stored?.stepsSeen || [])];
  if (step && step !== stored?.step) stepsSeen.push({step, at: stamp(nowMs)});
  const errors = [...(stored?.errors || [])];
  for (const error of Array.isArray(data.errors) ? data.errors : []) {
    const codes = (Array.isArray(error?.codes) ? error.codes : [])
        .map((code) => text(code, 60)).filter(Boolean).slice(0, LIMIT.CODES);
    if (!codes.length) continue;
    errors.push({step: text(error.step, 40) || step, codes, at: stamp(nowMs)});
  }
  const accountPhone = server.accountPhone || stored?.accountPhone || "";
  const accountName = server.accountName || stored?.accountName || "";
  const createdAt = stored?.createdAt || stamp(nowMs);
  return {
    draftId: data.draftId,
    form: data.form,
    source: data.source === "web" ? "web" : "app",
    platform: ["ios", "android", "web"].includes(data.platform) ?
      data.platform : "",
    appVersion: text(data.appVersion, 40),
    lang: data.lang === "fr" ? "fr" : "en",
    uid: server.uid,
    anonymous: server.anonymous === true,
    accountPhone,
    accountName,
    accountRole: server.accountRole || stored?.accountRole || "",
    step,
    stepsSeen: stepsSeen.slice(-LIMIT.STEPS),
    fields,
    errors: errors.slice(-LIMIT.ERRORS),
    phones: phonesOf(fields, accountPhone),
    names: namesOf(fields, accountName),
    status: "open",
    sentRequestId: "",
    called: stored?.called || null,
    writes: (Number(stored?.writes) || 0) + 1,
    createdAt,
    updatedAt: stamp(nowMs),
    expiresAt: stored?.expiresAt ||
      stamp(ms(createdAt) + LIMIT.KEEP_DAYS * DAY_MS),
  };
}

/**
 * Whether this session may write the draft: its own, or the guest session it
 * had before signing in (the draft id is a secret only that form holds).
 *
 * @param {object} stored The draft.
 * @param {string} uid The caller.
 * @param {boolean} anonymous A guest session.
 * @return {boolean} Whether it is theirs.
 */
function mayWrite(stored, uid, anonymous) {
  return stored.uid === uid || (stored.anonymous === true && !anonymous);
}

/**
 * @param {object} draft A draft.
 * @param {{people: Set<string>}} tests testSets' answer.
 * @return {boolean} Staff, owners, admins and marked tests.
 */
function isStaffOrTest(draft, tests) {
  return STAFF_ROLES.has(draft.accountRole) ||
    [draft.uid, ...(draft.phones || [])].some((id) => tests.people.has(id)) ||
    (draft.names || []).some(namedTest);
}

/**
 * @param {object} draft A draft.
 * @return {boolean} Opened and left at once: nothing to show or call.
 */
function isEmpty(draft) {
  return !draft.accountPhone &&
    !Object.values(draft.fields || {}).some((value) => String(value).trim());
}

/**
 * @param {Array<object>} drafts Newest first.
 * @param {object} options {show, includeStaff, tests}.
 * @return {{drafts: Array<object>, emptyCount: number}} The rows to show.
 */
function filterDrafts(drafts, {show, includeStaff, tests}) {
  let emptyCount = 0;
  const kept = drafts.filter((draft) => {
    if (show !== "all" && draft.status === "sent") return false;
    if (show === "open" && draft.called) return false;
    if (show === "called" && !draft.called) return false;
    if (!includeStaff && isStaffOrTest(draft, tests)) return false;
    if (isEmpty(draft)) {
      emptyCount += 1;
      return false;
    }
    return true;
  });
  return {drafts: kept.slice(0, LIMIT.LIST), emptyCount};
}

/**
 * @param {object} draft A stored draft.
 * @param {boolean} sentLater Whether they sent one afterwards.
 * @return {object} The console's row, times in milliseconds.
 */
function draftView(draft, sentLater) {
  const at = (list) => (list || []).map((row) => ({...row, at: ms(row.at)}));
  return {
    draftId: draft.draftId,
    form: draft.form,
    source: draft.source,
    platform: draft.platform,
    lang: draft.lang,
    createdAt: ms(draft.createdAt),
    updatedAt: ms(draft.updatedAt),
    step: draft.step || "",
    stepsSeen: at(draft.stepsSeen),
    fields: draft.fields || {},
    errors: at(draft.errors),
    phones: draft.phones || [],
    names: draft.names || [],
    accountPhone: draft.accountPhone || "",
    accountRole: draft.accountRole || "",
    status: draft.status,
    called: draft.called ? {...draft.called, at: ms(draft.called.at)} : null,
    sentLater,
  };
}

/**
 * The line of the 9 AM summary, added to whatever else it says.
 *
 * @param {string} language en | fr.
 * @param {?{title: string, body: string}} message The summary so far.
 * @param {number} count People who did not send.
 * @return {?{title: string, body: string}} Null when there is no news.
 */
function withUnsent(language, message, count) {
  if (!(count > 0)) return message;
  const fr = language === "fr";
  let sentence;
  if (count === 1) {
    sentence = fr ? "1 personne n'a pas envoyé sa demande hier" :
      "1 person didn't send a request yesterday";
  } else {
    sentence = fr ? `${count} personnes n'ont pas envoyé leur demande hier` :
      `${count} people didn't send a request yesterday`;
  }
  if (message) {
    return {title: message.title, body: `${message.body} ${sentence}.`};
  }
  return {
    title: fr ? "Laawol : demandes non envoyées" :
      "Laawol: requests not sent",
    body: `${sentence}.`,
  };
}

/**
 * @param {object} deps {db, stamp(ms) -> Timestamp, getProfile(uid) ->
 *   users/{uid} data, newDraftAllowed(uid) -> boolean, requestsCollection,
 *   now()}.
 * @return {object} {save, markSent, list, markCalled, unsentCount, cleanup}.
 */
function createRequestDrafts(deps) {
  const {db, stamp} = deps;
  const now = deps.now || Date.now;
  const requestsName = deps.requestsCollection || "packageRequests";
  const refOf = (draftId) => db.collection(COLLECTION).doc(draftId);

  /**
   * One save from a form. Over a cap it says so quietly: the person filling
   * the form never sees an error for it.
   *
   * @param {object} data The payload.
   * @param {object} caller {uid, anonymous, tokenPhone}.
   * @return {Promise<object>} {success, sent?, skipped?}, or {problem} for a
   *   bad shape.
   */
  async function save(data, {uid, anonymous, tokenPhone}) {
    const problem = shapeProblem(data);
    if (problem) return {problem};
    const ref = refOf(data.draftId);
    const before = await ref.get();
    if (!before.exists && !(await deps.newDraftAllowed(uid))) {
      return {success: true, skipped: true};
    }
    const profile = (await deps.getProfile(uid)) || {};
    const server = {
      uid,
      anonymous,
      accountPhone: text(tokenPhone || profile.phone || profile.phoneNumber,
          40),
      accountName: text(profile.displayName || profile.fullName ||
        profile.name, 120),
      accountRole: text(profile.role, 40),
    };
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const stored = snap.exists ? snap.data() : null;
      if (stored && !mayWrite(stored, uid, anonymous)) {
        return {success: true, skipped: true};
      }
      // A sent form is never reopened.
      if (stored?.status === "sent") return {success: true, sent: true};
      if (Number(stored?.writes) >= LIMIT.WRITES) {
        return {success: true, skipped: true};
      }
      tx.set(ref, mergeDraft(stored, data, server, now(), stamp));
      return {success: true};
    });
  }

  /**
   * @param {object} args {draftId, uid, anonymous, requestId}.
   * @return {Promise<boolean>} Whether a draft was marked.
   */
  async function markSent({draftId, uid, anonymous, requestId}) {
    if (typeof draftId !== "string" || !DRAFT_ID.test(draftId)) return false;
    return db.runTransaction(async (tx) => {
      const ref = refOf(draftId);
      const snap = await tx.get(ref);
      if (!snap.exists || !mayWrite(snap.data(), uid, anonymous)) return false;
      tx.update(ref, {status: "sent",
        sentRequestId: String(requestId || ""), updatedAt: stamp(now())});
      return true;
    });
  }

  /**
   * Whether this person sent a package request after starting the draft.
   * Single-field and already indexed queries only.
   *
   * @param {object} draft The draft.
   * @return {Promise<boolean>} True when they did.
   */
  async function sentLater(draft) {
    // Its own send is "Sent", not "sent later".
    if (draft.status === "sent") return false;
    const after = ms(draft.createdAt);
    const newer = async (query) => (await query.get()).docs
        .some((doc) => doc.id !== draft.sentRequestId &&
          Number(doc.data()?.createdAtMs) > after);
    const requests = db.collection(requestsName);
    if (draft.uid && await newer(requests
        .where("submittedByUid", "==", draft.uid).limit(50))) return true;
    for (const phone of contactPhones(draft)) {
      if (!phone.startsWith("+")) continue;
      if (await newer(requests.where("sender.phoneE164", "==", phone)
          .orderBy("createdAt", "desc").limit(1))) return true;
      // Numbers hidden from the business are kept aside.
      if (await newer(db.collection(requestContact.COLLECTION)
          .where("sender.phoneE164", "==", phone).limit(20))) return true;
    }
    return false;
  }

  /**
   * @param {number} fromMs Saved at or after.
   * @return {Promise<object[]>} Drafts, newest first.
   */
  async function since(fromMs) {
    const snap = await db.collection(COLLECTION)
        .where("updatedAt", ">=", stamp(fromMs))
        .orderBy("updatedAt", "desc").limit(LIMIT.SCAN).get();
    return snap.docs.map((doc) => ({...doc.data(), draftId: doc.id}));
  }

  const tests = async () => testSets((await db.collection("platformConfig")
      .doc("testRecords").get()).data()?.entries);

  /**
   * @param {object} data {days?, show?, includeStaff?}.
   * @return {Promise<object>} {drafts, emptyCount}.
   */
  async function list(data) {
    const days = Math.min(LIMIT.KEEP_DAYS,
        Math.max(1, Math.floor(Number(data?.days)) || 30));
    const show = ["open", "called", "all"].includes(data?.show) ?
      data.show : "open";
    const kept = filterDrafts(await since(now() - days * DAY_MS), {show,
      includeStaff: data?.includeStaff === true, tests: await tests()});
    const rows = [];
    for (let i = 0; i < kept.drafts.length; i += 10) {
      rows.push(...await Promise.all(kept.drafts.slice(i, i + 10)
          .map(async (draft) =>
            draftView(draft, await sentLater(draft)))));
    }
    return {drafts: rows, emptyCount: kept.emptyCount};
  }

  /**
   * @param {object} data {draftId, note?, undo?}.
   * @param {string} uid The super admin.
   * @return {Promise<?object>} {called}, or null when there is no such draft.
   */
  async function markCalled(data, uid) {
    const draftId = typeof data?.draftId === "string" ? data.draftId : "";
    if (!DRAFT_ID.test(draftId)) return null;
    const ref = refOf(draftId);
    if (!(await ref.get()).exists) return null;
    const called = data.undo === true ? null :
      {at: stamp(now()), by: uid, note: text(data.note, 500)};
    // Not updatedAt: that is when the person last typed.
    await ref.update({called});
    return {called: called ? {...called, at: ms(called.at)} : null};
  }

  /**
   * Customers with a number who left a form unsent in the window.
   *
   * @param {number} fromMs Start.
   * @param {number} toMs End, not included.
   * @return {Promise<number>} People.
   */
  async function unsentCount(fromMs, toMs) {
    const marked = await tests();
    const people = new Set();
    for (const draft of await since(fromMs)) {
      const phone = contactPhones(draft)[0];
      if (!phone || people.has(phone) || draft.status === "sent" ||
          ms(draft.updatedAt) >= toMs || isStaffOrTest(draft, marked) ||
          await sentLater(draft)) continue;
      people.add(phone);
    }
    return people.size;
  }

  /**
   * Half-typed forms past their 90 days: the one kind of record meant to be
   * deleted.
   *
   * @return {Promise<number>} How many went.
   */
  async function cleanup() {
    const snap = await db.collection(COLLECTION)
        .where("expiresAt", "<", stamp(now())).limit(LIMIT.CLEANUP).get();
    if (!snap.docs.length) return 0;
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    return snap.docs.length;
  }

  return {save, markSent, list, markCalled, unsentCount, cleanup};
}

module.exports = {
  COLLECTION, LIMIT, shapeProblem, mergeFields, phonesOf, contactPhones,
  namesOf,
  mergeDraft, mayWrite, isStaffOrTest, isEmpty, filterDrafts, draftView,
  withUnsent, createRequestDrafts,
};
