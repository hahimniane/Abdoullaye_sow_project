"use strict";

/**
 * Asking several businesses for a price (docs/ASK_BUSINESSES.md §4).
 *
 * One customer request goes to several businesses: an ask (parent) with one
 * ordinary package request per business (child). Everything here is pure: no
 * Firestore, no network, no clock except the `nowMs` the caller passes. A
 * child is a plain stored request object with its id: `{id, ...fields}`.
 *
 * This module is required by package_requests.js (it contributes
 * ASK_MESSAGES), so it must not require that module at load time: the rules
 * that need it load it inside the function.
 */

const requests = () => require("./package_requests");
const requestMessages = require("./request_messages");
const packageBargain = require("./package_bargain");
const packagePerKg = require("./package_per_kg");
const arriveBy = require("./arrive_by");
const {estimateClarityView, withoutSavings} =
  require("./estimate_display");
const {businessPhoneE164} = require("./business_phone");
// Loaded when used: laawol_handles.js loads this module itself.
const handles = () => require("./laawol_handles");

/**
 * "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §2 "Held = not
 * shown"): whether the customer may see the prices of a handled ask yet.
 *
 * @param {object} ask The ask.
 * @return {boolean} True for an ask Laawol does not handle, or once the
 *   result was sent (or a company chosen).
 */
function handledPricesShown(ask) {
  if (!handles().isHandled(ask)) return true;
  const h = ask.handling || {};
  return h.state === "sent" || h.state === "chosen" ||
    Number(h.sentAtMs) > 0 || ask.status === ASK_STATUS.CHOSEN;
}

const HOUR_MS = 60 * 60 * 1000;

const ASK_STATUS = Object.freeze({
  OPEN: "open",
  CHOSEN: "chosen",
  ENDED: "ended",
  CANCELLED: "cancelled",
});

const ASK_STATE = Object.freeze({
  OPEN: "open",
  CHOSEN: "chosen",
  LOST: "lost",
  NO_CHOICE: "no_choice",
  NO_ANSWER: "no_answer",
  DECLINED: "declined",
  CANCELLED: "cancelled",
});

const ASK_TIMER = Object.freeze({
  ANSWER_MS: 24 * HOUR_MS,
  HOLD_MS: 48 * HOUR_MS,
  REMIND_BEFORE_MS: 6 * HOUR_MS,
  // A question is about one item now (owner, 2026-12-18): one open question
  // per item, 6 in all per business.
  QUESTIONS_PER_BUSINESS: 6,
  QUESTION_MAX: 300,
  ANSWER_MAX: 500,
  MAX_BUSINESSES: 20,
  MIN_BUSINESSES: 2,
  // Company names hidden (docs/HIDE_BUSINESS_NAMES.md): Laawol's admins
  // hear of an ask nobody priced after this long.
  ADMIN_ALERT_MS: HOUR_MS,
  SLOW_STREAK: 5,
  RANGE_DAYS: 90,
  RANGE_MIN_ROWS: 5,
  RANGE_MIN_BUSINESSES: 3,
  RANGE_ROUND_CENTS: 500,
  RATE_MIN_CLOSED: 3,
});

// What a refusal says, in English (merged into REQUEST_MESSAGES). Clients
// show their own copy per code.
const ASK_MESSAGES = Object.freeze({
  ask_unavailable: "Asking several businesses is not available yet.",
  ask_too_few: "Choose at least 2 businesses that can take this.",
  ask_nobody: "No company can take this yet.",
  ask_too_many: "You can ask up to 20 businesses at once.",
  ask_open: "You already asked businesses for a price to this country. " +
    "Your prices and the link to choose come on WhatsApp.",
  ask_not_found: "We could not find that request.",
  ask_closed: "This request is closed.",
  ask_offer_unavailable: "That price is no longer available.",
  ask_switch_closed: "It is too late to change: your package is already " +
    "with the business, or the prices ended.",
  ask_paid: "This request was paid by card, so it cannot be changed here.",
  ask_answer_late: "The time to answer this request is over.",
  ask_price_higher: "A new price cannot be higher than the one you sent.",
  ask_no_contact: "Do not write phone numbers, links or emails. " +
    "The customer sees your name once they choose you.",
  ask_question_limit: "You can ask the customer 6 questions at most.",
  ask_question_open: "You already asked about this item. Wait for the " +
    "customer's answer.",
  question_piece_unknown: "That item is not on the request.",
  question_required: "Choose what you need to know, or write your question.",
  ask_not_chosen: "The customer has not chosen this business yet.",
});

// ---------------------------------------------------------------------------
// Words about a child.
// ---------------------------------------------------------------------------

/**
 * @param {object} child A stored child request.
 * @return {boolean} Whether the business sent a price (any estimate with a
 *   total) and did not decline or miss the ask.
 */
function hasPrice(child) {
  const total = Number(child?.estimate?.totalCents);
  const state = child?.ask?.state;
  return Number.isFinite(total) && total > 0 &&
    state !== ASK_STATE.DECLINED && state !== ASK_STATE.NO_ANSWER;
}

/**
 * @param {object} child A stored child request.
 * @return {string} "waiting"|"priced"|"declined"|"no_answer"|"chosen"|
 *   "not_chosen"|"closed".
 */
function offerState(child) {
  const state = child?.ask?.state;
  if (state === ASK_STATE.CHOSEN) return "chosen";
  if (state === ASK_STATE.LOST) return "not_chosen";
  if (state === ASK_STATE.DECLINED) return "declined";
  if (state === ASK_STATE.NO_ANSWER) return "no_answer";
  if (state === ASK_STATE.NO_CHOICE || state === ASK_STATE.CANCELLED) {
    return "closed";
  }
  return hasPrice(child) ? "priced" : "waiting";
}

/**
 * @param {object} child A stored child request.
 * @return {boolean} Whether the business has answered (a price or "Not for
 *   us"): a miss is not an answer.
 */
function isAnswered(child) {
  const state = offerState(child);
  if (state === "waiting" || state === "no_answer") return false;
  if (state === "declined") return true;
  // Closed by the customer's choice, a cancel or the end of the ask before
  // it sent anything: it never answered.
  return hasPrice(child);
}

/**
 * @param {*} value Any text.
 * @return {string} Trimmed text.
 */
function plain(value) {
  return String(value ?? "").trim();
}

/**
 * Whether the customer may not know yet which company this is: names are
 * hidden on its ask and it has not sent a price
 * (docs/HIDE_BUSINESS_NAMES.md, rule 4).
 *
 * @param {object} child A stored child request.
 * @return {boolean} Whether its name stays hidden.
 */
function nameHidden(child) {
  // Guinea -> USA is one request to one company, not an ask: a guest's
  // keeps the name hidden the same way (docs/GUINEA_TO_USA.md section 13).
  if (child?.toUs?.namesHidden === true) return !hasPrice(child);
  return child?.ask?.namesHidden === true && !hasPrice(child) &&
    child.ask.state !== ASK_STATE.CHOSEN;
}

/**
 * The name a customer reads for a request's company.
 *
 * @param {object} child A stored request (of an ask or not).
 * @param {"en"|"fr"} language The reader's language.
 * @param {boolean} [inside] Inside a sentence: "a company".
 * @return {string} The company's name, or "A company" / "Une entreprise"
 *   while it is hidden.
 */
function shownBusinessName(child, language, inside = false) {
  if (!nameHidden(child)) return plain(child?.businessName);
  const words = language === "fr" ? "Une entreprise" : "A company";
  return inside ? words.charAt(0).toLowerCase() + words.slice(1) : words;
}

/**
 * @param {object} ask An ask.
 * @param {object[]} [children] Its children.
 * @return {boolean} Whether its companies are hidden until they answer.
 */
function namesHiddenOn(ask, children = []) {
  return ask?.namesHidden === true ||
    children.some((child) => child?.ask?.namesHidden === true);
}

/**
 * A company that asked the customer something and has no price yet: the
 * customer sees "A company asks", never who.
 *
 * @param {object} child A stored child request.
 * @return {boolean} Whether there is something to answer.
 */
function asksUnseen(child) {
  return child?.ask?.state === ASK_STATE.OPEN &&
    ((child.ask.questions || []).length > 0 ||
    requestMessages.viewFields(child, 0).messages.count > 0);
}

// ---------------------------------------------------------------------------
// Privacy of what a business writes or sees.
// ---------------------------------------------------------------------------

const US_STATES = /^[A-Za-z]{2}$/;
// ", City, ST 12345" at the end of an address.
const TAIL_PATTERN = new RegExp(
    ",\\s*([^,\\d][^,]{0,58}),\\s*([A-Za-z]{2})\\.?" +
    "(?:\\s+(\\d{5})(?:-\\d{4})?)?\\s*$");

/**
 * The part of an address a business may see before it is chosen: city,
 * state and ZIP, never the street.
 *
 * @param {string} address What the customer typed.
 * @param {object} [quote] The server's geocoded measurement: {city,
 *   borough, state, zip}. Wins over parsing the text.
 * @return {string} "Bronx, NY 10456", "" when nothing is safe to show.
 */
function areaLabel(address, quote) {
  const q = quote && typeof quote === "object" ? quote : {};
  const place = plain(q.city || q.borough).slice(0, 60);
  const state = plain(q.state).toUpperCase();
  const zip = plain(q.zip || q.postalCode).match(/^\d{5}/)?.[0] || "";
  if (place && US_STATES.test(state)) {
    return `${place}, ${state}${zip ? ` ${zip}` : ""}`;
  }
  const text = plain(address).replace(/,?\s*(USA|US|United States)\.?$/i, "");
  const match = TAIL_PATTERN.exec(text);
  if (!match) return "";
  const city = match[1].trim();
  if (!city || /\d/.test(city)) return "";
  return `${city}, ${match[2].toUpperCase()}${match[3] ? ` ${match[3]}` : ""}`;
}

const LINK_PATTERN = new RegExp(
    "(https?:|www\\.|wa\\.me|t\\.me|" +
    "\\b[a-z0-9-]+\\.(com|net|org|io|co|me|app|info|biz|us|fr|gn|sn)\\b)",
    "i");

/**
 * Whether a note carries a way to reach the person outside Laawol.
 *
 * @param {string} value A note or question.
 * @return {boolean} A phone number (7 or more digits, even spaced or dashed),
 *   a link, an email or an "@". "2 boxes 24x18x18" and "$175.00" are not.
 */
function hasContact(value) {
  const textValue = String(value ?? "");
  if (textValue.includes("@")) return true;
  if (LINK_PATTERN.test(textValue)) return true;
  const runs = textValue.match(/\+?\d(?:[\s().-]?\d)*/g) || [];
  return runs.some((run) => run.replace(/\D/g, "").length >= 7);
}

/**
 * The price-history key of a set of pieces: kind or box size with a count,
 * sorted, so the same load always gives the same key.
 *
 * @param {object[]} pieces Stored pieces.
 * @return {string} e.g. "barrel*2|box:M*1".
 */
function askSignature(pieces) {
  const counts = new Map();
  for (const piece of Array.isArray(pieces) ? pieces : []) {
    let key = "other";
    if (piece?.kind === "barrel") {
      key = "barrel";
    } else if (piece?.kind === "car") {
      key = "car";
    } else if (piece?.kind === "box") {
      key = `box:${plain(piece.boxSize) || "custom"}`;
    } else if (plain(piece?.price?.label)) {
      key = `item:${plain(piece.price.label).toLowerCase().slice(0, 40)}`;
    }
    const quantity = Number(piece?.price?.quantity);
    const n = Number.isInteger(quantity) && quantity > 0 ? quantity : 1;
    counts.set(key, (counts.get(key) || 0) + n);
  }
  return Array.from(counts.entries())
      .map(([key, n]) => `${key}*${n}`).sort().join("|");
}

// ---------------------------------------------------------------------------
// The ask over time.
// ---------------------------------------------------------------------------

/**
 * @param {object} ask A chosen ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @return {boolean} Whether the business the customer chose has closed
 *   (cancelled, declined, expired) or is gone.
 */
function chosenClosed(ask, children) {
  const chosen = (children || []).find((c) => c.id === ask.chosenRequestId);
  return !chosen || ["cancelled", "declined", "customer_declined",
    "expired"].includes(chosen.status);
}

/**
 * The ask's phase as of now: a chosen business that closed (cancelled,
 * declined, expired) reopens choosing while the hold lasts; an open ask past
 * its end is ended.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @param {number} nowMs Now.
 * @return {string} "open"|"chosen"|"ended"|"cancelled".
 */
function askPhase(ask, children, nowMs) {
  const status = ask?.status;
  if (status === ASK_STATUS.CANCELLED) return ASK_STATUS.CANCELLED;
  if (status === ASK_STATUS.ENDED) return ASK_STATUS.ENDED;
  const ends = Number(ask?.endsAtMs) || 0;
  if (status === ASK_STATUS.OPEN) {
    return ends && nowMs >= ends ? ASK_STATUS.ENDED : ASK_STATUS.OPEN;
  }
  if (status !== ASK_STATUS.CHOSEN) return ASK_STATUS.ENDED;
  if (!chosenClosed(ask, children)) return ASK_STATUS.CHOSEN;
  return ends && nowMs < ends ? ASK_STATUS.OPEN : ASK_STATUS.ENDED;
}

/**
 * What is due now for an ask, and when the next thing is due.
 *
 * Expects on the ask: status, answerByMs, endsAtMs, remindAtMs, messages
 * {firstAtMs, summaryAtMs, endingAtMs}, chosenRequestId. On a child: id,
 * status, estimate {totalCents, sentAtMs}, ask.state, closedAtMs.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @param {number} nowMs Now.
 * @return {{expireChildren: {id: string, state: string}[], end: ?string,
 *   messages: string[], nextAction: string, nextActionAtMs: ?number}}
 *   `expireChildren`: children to close (`no_answer` for a business that
 *   never answered, `no_choice` for a price nobody chose). `end`: null, or
 *   "no_choice" / "no_prices" (the ask ends). `messages`: some of "first",
 *   "summary", "no_prices", "ending". `nextAction`: "expire_unanswered" |
 *   "remind" | "end" | "".
 */
function askStep(ask, children, nowMs) {
  const none = {expireChildren: [], end: null, messages: [],
    nextAction: "", nextActionAtMs: null};
  const reopened = ask?.status === ASK_STATUS.CHOSEN &&
    chosenClosed(ask, children);
  if (ask?.status !== ASK_STATUS.OPEN && !reopened) return none;
  const sent = ask.messages || {};
  const answerBy = Number(ask.answerByMs) || 0;
  const remindAt = Number(ask.remindAtMs) || 0;
  const endsAt = Number(ask.endsAtMs) || 0;
  const open = (children || []).filter((c) =>
    c.ask?.state === ASK_STATE.OPEN);
  const expire = [];
  const out = {...none, expireChildren: expire, messages: []};
  const lateSilent = open.filter((c) => !isAnswered(c));
  if (answerBy && nowMs >= answerBy) {
    lateSilent.forEach((c) => expire.push({id: c.id,
      state: ASK_STATE.NO_ANSWER}));
  }
  const silentLeft = lateSilent.length - expire.length;
  // After a switch away from a business that closed, the prices the customer
  // passed over are still in play (state lost).
  const priced = (children || []).filter((c) => hasPrice(c) &&
    (c.ask?.state === ASK_STATE.OPEN || (reopened &&
      c.ask?.state === ASK_STATE.LOST)));
  const settled = silentLeft === 0;
  const ended = endsAt && nowMs >= endsAt;
  if (ended) {
    out.end = priced.length > 0 ? "no_choice" : "no_prices";
    priced.forEach((c) => expire.push({id: c.id,
      state: ASK_STATE.NO_CHOICE}));
    // A late sweep may still owe the customer the news that no price came.
    if (priced.length === 0 && !sent.summaryAtMs && settled) {
      out.messages.push("no_prices");
    }
    return out;
  }
  let firstAt = Number(sent.firstAtMs) || 0;
  if (priced.length > 0 && !firstAt) {
    out.messages.push("first");
    firstAt = nowMs;
  }
  if (settled && !sent.summaryAtMs) {
    if (priced.length === 0) {
      out.messages.push("no_prices");
      out.end = "no_prices";
    } else {
      // The first message already said everything when every business had
      // answered before it went out.
      const lastAnswerMs = Math.max(0, ...open.map((c) => {
        const own = Number(c.estimate?.sentAtMs) ||
          requests().toMillis(c.estimate?.sentAt);
        return Math.max(own || 0, Number(c.closedAtMs) || 0);
      }));
      const complete = expire.length === 0 && firstAt > 0 &&
        firstAt >= lastAnswerMs;
      if (!complete) out.messages.push("summary");
    }
  }
  if (out.end === null && !sent.endingAtMs && remindAt &&
      nowMs >= remindAt && priced.length > 0) {
    out.messages.push("ending");
  }
  if (out.end !== null) return out;
  const due = [];
  if (!settled && answerBy && nowMs < answerBy) {
    due.push({action: "expire_unanswered", at: answerBy});
  }
  if (!sent.endingAtMs && remindAt && nowMs < remindAt) {
    due.push({action: "remind", at: remindAt});
  }
  if (endsAt && nowMs < endsAt) due.push({action: "end", at: endsAt});
  due.sort((a, b) => a.at - b.at);
  if (due.length > 0) {
    out.nextAction = due[0].action;
    out.nextActionAtMs = due[0].at;
  }
  return out;
}

/**
 * Whether the customer may choose (or switch to) a business now.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @param {string} requestId The child chosen.
 * @param {number} version The estimate version the customer saw.
 * @param {number} nowMs Now.
 * @return {{action: string, code: string, from: string}} action "choose" |
 *   "switch" | "already" | "refuse"; `code` the refusal; `from` the chosen
 *   child a switch leaves.
 */
function chooseDecision(ask, children, requestId, version, nowMs) {
  const refuse = (code) => ({action: "refuse", code, from: ""});
  const phase = askPhase(ask, children, nowMs);
  if (phase === ASK_STATUS.CANCELLED || phase === ASK_STATUS.ENDED) {
    return refuse(ask?.status === ASK_STATUS.CHOSEN ? "ask_switch_closed" :
      "ask_closed");
  }
  const list = children || [];
  // Laawol gets the price: nothing to choose before it is sent.
  if (!handledPricesShown(ask)) return refuse("handled_not_ready");
  const child = list.find((c) => c.id === requestId);
  if (!child) return refuse("ask_offer_unavailable");
  if (phase === ASK_STATUS.CHOSEN && ask.chosenRequestId === requestId) {
    return {action: "already", code: "", from: ""};
  }
  if (phase === ASK_STATUS.CHOSEN && Number(ask.endsAtMs) <= nowMs) {
    return refuse("ask_switch_closed");
  }
  const state = child.ask?.state;
  if (!hasPrice(child) || (state !== ASK_STATE.OPEN &&
      state !== ASK_STATE.LOST)) {
    return refuse("ask_offer_unavailable");
  }
  if (requests().estimateVersion(child) !== Number(version)) {
    return refuse("estimate_changed");
  }
  if (phase === ASK_STATUS.OPEN) {
    return {action: "choose", code: "", from: ""};
  }
  const from = list.find((c) => c.id === ask.chosenRequestId);
  if (!from || from.status === "received") return refuse("ask_switch_closed");
  if (requests().isCardPaid(from)) return refuse("ask_paid");
  return {action: "switch", code: "", from: from.id};
}

/**
 * Whether a business may send (or change) a price on a child of an ask.
 *
 * @param {object} child The child request.
 * @param {number} totalCents The new total.
 * @param {number} nowMs Now.
 * @return {?string} ask_closed | ask_answer_late | null.
 */
function priceSendRefusal(child, totalCents, nowMs) {
  if (child?.ask?.state !== ASK_STATE.OPEN) return "ask_closed";
  const ends = Number(child.ask.endsAtMs) || 0;
  if (ends && nowMs >= ends) return "ask_closed";
  const answerBy = Number(child.ask.answerByMs) || 0;
  const sentBefore = Number(child.estimate?.totalCents) > 0;
  // Laawol keeps a silent company open past its deadline only while no
  // price came: a late price is welcome then (docs/LAAWOL_HANDLES.md §2).
  if (!sentBefore && answerBy && nowMs >= answerBy &&
      !handles().isHandled(child)) {
    return "ask_answer_late";
  }
  // A higher price is allowed until the customer chooses, with a reason
  // (owner, 2026-12-18; packageRequests.raiseDecision). `ask_price_higher`
  // is no longer returned.
  return null;
}

// What a business may ask about one item with a tap, and its words.
const QUESTION_ASKS = Object.freeze(["what", "photo", "count", "size"]);
const QUESTION_WORDS = Object.freeze({
  en: {what: "What is it?", photo: "Please send a photo.",
    count: "How many are there?", size: "What size is it?"},
  fr: {what: "C'est quoi ?", photo: "Merci d'envoyer une photo.",
    count: "Combien y en a-t-il ?", size: "Quelle est sa taille ?"},
});

/**
 * @param {*} value What the caller sent as `asks`.
 * @return {string[]} The known ready questions, in their fixed order.
 */
function cleanQuestionAsks(value) {
  const given = Array.isArray(value) ? value.map((v) => plain(v)) : [];
  return QUESTION_ASKS.filter((code) => given.includes(code));
}

/**
 * @param {object} question A stored question.
 * @return {boolean} Whether the customer answered it (words or a photo).
 */
function questionAnswered(question) {
  return Boolean(plain(question?.answer)) ||
    Number(question?.answeredAtMs) > 0;
}

/**
 * Whether a business may ask the customer a question, about the whole
 * request or about one item.
 *
 * @param {object} child The child request.
 * @param {string} value The business's own words.
 * @param {object} [about] {pieceId, asks}: the item and the ready questions.
 * @return {?string} ask_closed | ask_question_limit | question_piece_unknown
 *   | ask_question_open | question_required | text_too_long |
 *   ask_no_contact | null.
 */
function questionRefusal(child, value, about = {}) {
  if (child?.ask?.state !== ASK_STATE.OPEN) return "ask_closed";
  const questions = Array.isArray(child.ask.questions) ?
    child.ask.questions : [];
  if (questions.length >= ASK_TIMER.QUESTIONS_PER_BUSINESS) {
    return "ask_question_limit";
  }
  const pieceId = plain(about?.pieceId).slice(0, 10);
  if (pieceId) {
    if (!(child.pieces || []).some((p) => plain(p?.id) === pieceId)) {
      return "question_piece_unknown";
    }
    if (questions.some((q) => plain(q.pieceId) === pieceId &&
        !questionAnswered(q))) {
      return "ask_question_open";
    }
  }
  const body = plain(value);
  if (!body && cleanQuestionAsks(about?.asks).length === 0) {
    return "question_required";
  }
  if (body.length > ASK_TIMER.QUESTION_MAX) return "text_too_long";
  if (hasContact(body)) return "ask_no_contact";
  return null;
}

/**
 * The words of a question in one language: the item it is about, the ready
 * questions, then the business's own words. One line, 300 characters at
 * most (the WhatsApp template's limit).
 *
 * @param {object} args {pieceTitle, asks, text}.
 * @param {"en"|"fr"} language The language.
 * @return {string} "Glove: What is it? Please send a photo."
 */
function questionWords({pieceTitle, asks, text}, language) {
  const fr = language === "fr";
  const words = QUESTION_WORDS[fr ? "fr" : "en"];
  const ready = cleanQuestionAsks(asks).map((code) => words[code]);
  const own = plain(text).replace(/\s+/g, " ");
  const title = plain(pieceTitle).replace(/\s+/g, " ").slice(0, 60);
  const body = [...ready, own].filter(Boolean).join(" ");
  const line = title ? (fr ? `« ${title} » : ${body}` :
    `"${title}": ${body}`) : body;
  return line.slice(0, ASK_TIMER.QUESTION_MAX);
}

/**
 * A photo came in for an item: the open question about that item that asked
 * for one is answered by it.
 *
 * @param {object} child The child request.
 * @param {string} pieceId The item that got the photo.
 * @param {number} nowMs Now.
 * @return {?object} The child's `ask` with the question marked, or null.
 */
function questionPhotoPatch(child, pieceId, nowMs) {
  const questions = Array.isArray(child?.ask?.questions) ?
    child.ask.questions : [];
  const id = plain(pieceId);
  const hit = questions.find((q) => plain(q.pieceId) === id &&
    cleanQuestionAsks(q.asks).includes("photo") && !(Number(q.photoAtMs) > 0));
  if (!id || !hit) return null;
  return {...child.ask, questions: questions.map((q) => q === hit ?
    {...q, photoAtMs: nowMs,
      answeredAtMs: Number(q.answeredAtMs) || nowMs} : q)};
}

/**
 * The customer's words about an item reach every business still in the ask:
 * the item says them ("said"), and an open question a business had about
 * the same item is answered by them.
 *
 * @param {object} child A child request of the ask.
 * @param {string} pieceId The item in THIS child ("" for a question about
 *   the whole request: nothing is shared).
 * @param {string} answer The customer's words.
 * @param {number} nowMs Now.
 * @return {?{pieces: object[], ask: object, answered: boolean}} What to
 *   write on the child, null when nothing changes. `answered`: one of its
 *   own open questions was answered by this.
 */
function shareAnswerPatch(child, pieceId, answer, nowMs) {
  const id = plain(pieceId);
  const words = plain(answer).slice(0, ASK_TIMER.ANSWER_MAX);
  const pieces = Array.isArray(child?.pieces) ? child.pieces : [];
  if (!id || !words || !pieces.some((p) => plain(p?.id) === id)) return null;
  const questions = Array.isArray(child.ask?.questions) ?
    child.ask.questions : [];
  let answered = false;
  const nextQuestions = questions.map((q) => {
    if (plain(q.pieceId) !== id || plain(q.answer)) return q;
    answered = true;
    return {...q, answer: words,
      answeredAtMs: Number(q.answeredAtMs) || nowMs};
  });
  return {
    pieces: pieces.map((p) => plain(p?.id) === id ? {...p, said: words} : p),
    ask: {...child.ask, questions: nextQuestions},
    answered,
  };
}

/**
 * The question to store: its words in both languages (old apps and the
 * WhatsApp message show them as they are), the item and the ready
 * questions.
 *
 * @param {object} child The child request.
 * @param {object} data {text, pieceId, asks}.
 * @param {object} meta {id, byName, nowMs}.
 * @return {object} The stored question.
 */
function newQuestion(child, data, meta) {
  const pr = requests();
  const pieceId = plain(data?.pieceId).slice(0, 10);
  const piece = pieceId ? (child.pieces || []).find((p) =>
    plain(p?.id) === pieceId) : null;
  const asks = piece ? cleanQuestionAsks(data?.asks) : [];
  const own = plain(data?.text);
  // An item with no description is called by its kind ("Barrel").
  const cap = (word) => word.charAt(0).toUpperCase() + word.slice(1);
  const title = (language) => plain(piece.description) ?
    pr.pieceTitle(piece, language) : cap(pr.pieceTitle(piece, language));
  const words = (language) => questionWords({
    pieceTitle: piece ? title(language) : "", asks, text: own}, language);
  return {
    id: plain(meta.id),
    text: words("en"),
    textFr: words("fr"),
    words: own,
    pieceId: piece ? pieceId : "",
    asks,
    byName: plain(meta.byName),
    askedAtMs: Number(meta.nowMs) || 0,
    answer: "",
    answeredAtMs: 0,
    photoAtMs: 0,
  };
}

/**
 * The rank of every price once the ask is over.
 *
 * @param {object[]} children `{id, ...request}` of every business.
 * @return {object} `{<id>: {position, of}}` among the children with a price,
 *   lowest first; equal prices share a position (1, 1, 3).
 */
function ranks(children) {
  const priced = (children || []).filter(hasPrice)
      .map((c) => ({id: c.id, cents: Number(c.estimate.totalCents)}))
      .sort((a, b) => a.cents - b.cents);
  const result = {};
  priced.forEach((row, index) => {
    const same = index > 0 && priced[index - 1].cents === row.cents;
    result[row.id] = {position: same ? result[priced[index - 1].id].position :
      index + 1, of: priced.length};
  });
  return result;
}

/**
 * The ranks to write on the children when an ask ends or is chosen: none on
 * an ask Laawol handles (a company never learns where its price stood).
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @return {object} As ranks(), or {}.
 */
function ranksFor(ask, children) {
  return handles().isHandled(ask) ? {} : ranks(children);
}

/**
 * The usual price range of a load, from what customers chose.
 *
 * @param {object[]} rows `{itemsCents, businessId, void?}` of one country,
 *   mode and signature in the last 90 days (the caller filters).
 * @return {?{lowCents: number, highCents: number}} The 10th and 90th
 *   percentiles to the nearest $5, null with fewer than 5 rows or 3
 *   businesses.
 */
function usualRange(rows) {
  const live = (rows || []).filter((r) => r && r.void !== true &&
    Number.isInteger(r.itemsCents) && r.itemsCents > 0);
  const businesses = new Set(live.map((r) => r.businessId));
  if (live.length < ASK_TIMER.RANGE_MIN_ROWS ||
      businesses.size < ASK_TIMER.RANGE_MIN_BUSINESSES) {
    return null;
  }
  const sorted = live.map((r) => r.itemsCents).sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1,
      Math.max(0, Math.ceil(p * sorted.length) - 1))];
  const round = (v) => Math.round(v / ASK_TIMER.RANGE_ROUND_CENTS) *
    ASK_TIMER.RANGE_ROUND_CENTS;
  return {lowCents: round(at(0.1)), highCents: round(at(0.9))};
}

// ---------------------------------------------------------------------------
// Counters per business.
// ---------------------------------------------------------------------------

const STAT_FIELD = Object.freeze({asked: "asked", priced: "priced",
  declined: "declined", missed: "missed", won: "won"});

/**
 * What one event adds to a business's packageAskStats document.
 *
 * @param {string} event asked | priced | declined | missed | won | unwon.
 * @param {string} monthKey "YYYY-MM" in the business's zone.
 * @return {?{increments: object, missStreak: ?object}}
 *   `increments` by field path ("months.2026-12.priced": 1); `missStreak`
 *   sets 0 after an answer (priced, declined), adds 1 after a miss; null
 *   for an unknown event or month.
 */
function statsPatch(event, monthKey) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(monthKey))) return null;
  const field = event === "unwon" ? "won" : STAT_FIELD[event];
  if (!field) return null;
  let missStreak = null;
  if (event === "priced" || event === "declined") missStreak = {set: 0};
  if (event === "missed") missStreak = {inc: 1};
  return {increments: {[`months.${monthKey}.${field}`]:
    event === "unwon" ? -1 : 1}, missStreak};
}

/**
 * @param {string} monthKey "YYYY-MM".
 * @param {number} back Months back.
 * @return {string} The month key `back` months earlier.
 */
function monthBack(monthKey, back) {
  const [y, m] = monthKey.split("-").map(Number);
  const index = y * 12 + (m - 1) - back;
  return `${Math.floor(index / 12)}-${String(index % 12 + 1)
      .padStart(2, "0")}`;
}

/**
 * @param {object} stats A packageAskStats document.
 * @param {string} monthKey The current "YYYY-MM".
 * @return {?number} (priced + declined) / (priced + declined + missed) over
 *   this and the two previous months, 0 to 1 with two decimals; null under
 *   3 closed asks.
 */
function answerRate(stats, monthKey) {
  if (!/^\d{4}-\d{2}$/.test(String(monthKey))) return null;
  let answered = 0;
  let missed = 0;
  for (let back = 0; back < 3; back += 1) {
    const month = stats?.months?.[monthBack(monthKey, back)] || {};
    answered += (Number(month.priced) || 0) + (Number(month.declined) || 0);
    missed += Number(month.missed) || 0;
  }
  const total = answered + missed;
  if (total < ASK_TIMER.RATE_MIN_CLOSED) return null;
  return Math.round(answered / total * 100) / 100;
}

/**
 * @param {object} stats A packageAskStats document.
 * @return {boolean} Whether the business missed 5 asks in a row.
 */
function isSlow(stats) {
  return (Number(stats?.missStreak) || 0) >= ASK_TIMER.SLOW_STREAK;
}

// ---------------------------------------------------------------------------
// The customer's page.
// ---------------------------------------------------------------------------

const iso = (ms) => Number(ms) > 0 ? new Date(Number(ms)).toISOString() : "";

/**
 * A business's note as the customer reads it. A page or app that does not
 * know about refused lines yet (it did not say `partialAware`) gets them as
 * a first sentence of the note, so no version shows a price that leaves
 * items out without saying so.
 *
 * @param {string} note The business's note.
 * @param {object[]} declined declinedView rows.
 * @param {boolean} aware Whether the reader shows refused lines itself.
 * @param {string} language The ask's language.
 * @return {string} The note, 300 characters at most.
 */
function offerNote(note, declined, aware, language) {
  const own = plain(note);
  if (aware || !declined || declined.length === 0) return own.slice(0, 300);
  const fr = language === "fr";
  const names = declined.map((d) => plain(d.description) ||
    (fr ? "un article" : "one item")).join(", ");
  const lead = fr ? `Ne prend pas : ${names}.` : `Cannot take: ${names}.`;
  return `${lead} ${own}`.trim().slice(0, 300);
}

/**
 * The app notification a customer gets when a business changes an offer
 * they may already have looked at (a new price, or an item it cannot take).
 *
 * @param {object} ask The ask.
 * @param {"en"|"fr"} language The reader's language.
 * @param {string} [destinationFr] The destination's French name.
 * @return {{title: string, body: string}}
 */
function askChangedPushText(ask, language, destinationFr = "") {
  const fr = language === "fr";
  const to = fr ? plain(destinationFr || ask?.destinationCountryName) :
    plain(ask?.destinationCountryName);
  return fr ? {
    title: "Une offre a changé",
    body: `Une entreprise a modifié son offre pour votre envoi` +
      `${to ? ` vers ${to}` : ""}. Touchez pour voir le nouveau prix.`,
  } : {
    title: "An offer changed",
    body: `A business changed its offer for your package` +
      `${to ? ` to ${to}` : ""}. Tap to see the new price.`,
  };
}

/**
 * The customer's view of an ask (the token is the capability). A business's
 * price, rating and answers only; never another customer's data. A
 * business's phone before it is chosen only for the ask's signed-in owner
 * (docs/BUSINESS_NUMBERS.md): `phonesForAccount: true` and each named offer
 * carries `businessPhone` + `businessPhoneE164`; for anyone else both are
 * absent. The chosen business's phone goes to whoever holds the link.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @param {object} extras {options: {<businessId>: {profileImageUrl, rating,
 *   reviewCount, coversLoss, departureKey, slow, timeZone, locations}},
 *   chosenBusinessPhone, nextAskToken, phonesForAccount, phones:
 *   {<businessId>: phone as saved}}.
 * @param {number} nowMs Now.
 * @return {object} The view of §5.3. With the company names hidden
 *   (docs/HIDE_BUSINESS_NAMES.md): `namesHidden: true`, only the offers with
 *   a price, plus an `anonymous: true` one for a company that asked
 *   something, and no `count` or `answeredCount`.
 */
function askView(ask, children, extras, nowMs) {
  const list = children || [];
  const namesHidden = namesHiddenOn(ask, list);
  // Laawol handles it: until the result is sent, only the companies'
  // questions, never a price or a name (docs/LAAWOL_HANDLES.md §4.3).
  const handled = handles().isHandled(ask);
  const held = handled && !handledPricesShown(ask);
  const options = extras?.options || {};
  const phonesForAccount = extras?.phonesForAccount === true;
  const phones = extras?.phones || {};
  const phase = askPhase(ask, list, nowMs);
  const order = Array.isArray(ask.businessIds) ? ask.businessIds : [];
  const position = (child) => {
    const index = order.indexOf(child.businessId);
    return index < 0 ? order.length : index;
  };
  const decisionFor = (child) => chooseDecision(ask, list, child.id,
      requests().estimateVersion(child), nowMs);
  const shown = held ? list.filter(asksUnseen) : namesHidden ?
    list.filter((child) => !nameHidden(child) || asksUnseen(child)) : list;
  const rows = shown.map((child) => {
    const anonymous = held || nameHidden(child);
    const option = anonymous ? {} : options[child.businessId] || {};
    const state = held ? "waiting" : offerState(child);
    const estimate = state === "waiting" || !child.estimate ? null :
      child.estimate;
    const total = estimate ? Number(estimate.totalCents) || 0 : null;
    const fee = estimate ? Number(estimate.pickupFeeCents) || 0 : null;
    const action = decisionFor(child).action;
    const rating = Number(option.rating);
    // "We cannot take this": the lines this business leaves out, so its
    // price is never compared with one for everything as if they were equal.
    const declined = estimate ? requests().declinedView(child) : [];
    const lines = estimate ? (estimate.pieces || []).filter((row) =>
      row?.declined !== true) : [];
    return {
      sortCents: !held && hasPrice(child) ?
        Number(child.estimate.totalCents) : null,
      partial: declined.length > 0,
      order: position(child),
      offer: {
        requestId: child.id,
        // The conversation with this business (docs/REQUEST_VOICE.md).
        ...requestMessages.viewFields(child, nowMs),
        businessId: anonymous ? "" : plain(child.businessId),
        businessName: anonymous ? "" : plain(child.businessName ||
          ask.children?.[child.businessId]?.businessName).slice(0, 120),
        ...(anonymous ? {anonymous: true} : {}),
        // Call / WhatsApp for the signed-in owner (docs/BUSINESS_NUMBERS.md).
        ...(phonesForAccount && !anonymous ? phoneFields(
            phones[child.businessId]) : {}),
        // Nobody takes the whole basket: what this price does not cover.
        ...(child.ask?.leftOut ? {leftOut: child.ask.leftOut} : {}),
        profileImageUrl: plain(option.profileImageUrl),
        rating: Number.isFinite(rating) && Number(option.reviewCount) > 0 ?
          rating : null,
        reviewCount: Number(option.reviewCount) || 0,
        coversLoss: option.coversLoss === true,
        departureKey: plain(option.departureKey),
        slow: option.slow === true,
        state,
        auto: child.ask?.listPriceAuto === true,
        version: estimate ? requests().estimateVersion(child) : 0,
        totalCents: total,
        itemsCents: estimate ? Math.max(0, total - fee) : null,
        pickupFeeCents: fee,
        pieces: lines.map((row) => ({
          id: plain(row.id).slice(0, 10), cents: Number(row.cents) || 0})),
        declined,
        takes: estimate ? {count: lines.length,
          of: lines.length + declined.length} : null,
        // A price that went up: old price, new price and the reason.
        raises: estimate ? requests().raisesOf(child).map((r) => ({
          fromCents: r.fromCents, toCents: r.toCents, reason: r.reason,
          text: r.text, at: iso(r.atMs)})) : [],
        // docs/PRICE_CLARITY.md: Free / quoted lines, normal price, saving.
        // Laawol handles it: the final price only, no "was" / "you save".
        clarity: estimate ? (handled ?
          withoutSavings(estimateClarityView(estimate)) :
          estimateClarityView(estimate)) : null,
        perKg: packagePerKg.perKgView(estimate),
        note: estimate ? [estimate.perKg && extras?.perKgAware !== true ?
          packagePerKg.plainNote(estimate, ask.language) : "",
        offerNote(estimate.note, declined, extras?.partialAware === true,
            ask.language)].filter(Boolean).join(" ") : "",
        sentAt: estimate ? iso(estimate.sentAtMs ||
          requests().toMillis(estimate.sentAt)) : "",
        // "Arrives in about" (docs/ARRIVE_BY.md): transit, canMeet and
        // arrival {from, to, text}; all null on a price without a range.
        ...arriveBy.offerFields({...child, neededBy: ask.neededBy || null},
            estimate, nowMs),
        choosable: !held && (action === "choose" || action === "switch"),
        // "Ask for a better price" (docs/ASK_DISCOUNT.md).
        ...packageBargain.bargainView(child, option.bargain, nowMs),
        questions: (child.ask?.questions || []).map((q) => ({
          id: plain(q.id).slice(0, 40),
          text: plain(q.text).slice(0, ASK_TIMER.QUESTION_MAX),
          textFr: plain(q.textFr || q.text).slice(0,
              ASK_TIMER.QUESTION_MAX),
          words: plain(q.words).slice(0, ASK_TIMER.QUESTION_MAX),
          pieceId: plain(q.pieceId).slice(0, 10),
          asks: cleanQuestionAsks(q.asks),
          askedAt: iso(q.askedAtMs),
          answer: plain(q.answer).slice(0, ASK_TIMER.ANSWER_MAX),
          answeredAt: iso(q.answeredAtMs),
          photo: Number(q.photoAtMs) > 0,
          answered: questionAnswered(q),
        })),
        when: {
          timeZone: requests().businessTimeZone(option.timeZone),
          locations: (option.locations || []).map((l) => ({
            id: plain(l.id), label: plain(l.label),
            address: plain(l.address), hours: l.hours || null})),
        },
      },
    };
  });
  // Prices for everything first (lowest first), then prices that leave
  // items out, then the businesses still to answer.
  const rank = (row) => row.sortCents !== null ? (row.partial ? 1 : 0) :
    (row.offer.state === "waiting" ? 2 : 3);
  rows.sort((a, b) => rank(a) - rank(b) ||
    (rank(a) <= 1 ? a.sortCents - b.sortCents : 0) || a.order - b.order ||
    a.offer.requestId.localeCompare(b.offer.requestId));
  const offers = rows.map((row) => row.offer);
  const pricedRows = rows.filter((row) => row.sortCents !== null);
  const chosenChild = phase === ASK_STATUS.CHOSEN ?
    list.find((c) => c.id === ask.chosenRequestId) : null;
  // Every company has the same pieces; with names hidden one may hold a part
  // of the basket, so the fullest one says what was sent.
  const first = (namesHidden ? [...list].sort((a, b) =>
    (b.pieces || []).length - (a.pieces || []).length)[0] : list[0]) || {};
  const canSwitch = phase === ASK_STATUS.CHOSEN &&
    offers.some((o) => o.choosable);
  return {
    id: plain(ask.id),
    token: plain(ask.token),
    status: phase,
    endReason: phase === ASK_STATUS.ENDED ? plain(ask.endReason) : "",
    language: plain(ask.language) === "fr" ? "fr" : "en",
    shipMode: ask.shipMode === "air" ? "air" : "sea",
    // "When do you need it?" (docs/ARRIVE_BY.md); null without one.
    neededBy: ask.neededBy && arriveBy.keyValid(ask.neededBy.date) ?
      {date: ask.neededBy.date, reason: ask.neededBy.reason || "date"} : null,
    handoff: plain(ask.handoff),
    destination: {id: plain(ask.destinationCountryId),
      name: plain(ask.destinationCountryName)},
    sender: {name: plain(ask.sender?.name).slice(0, 80)},
    receiver: {name: plain(ask.receiver?.name).slice(0, 80)},
    pickupAddress: plain(ask.pickup?.address).slice(0, 200),
    pieces: (first.pieces || []).map((p) => ({
      id: plain(p.id).slice(0, 10),
      kind: plain(p.kind).slice(0, 20),
      description: plain(p.description).slice(0, 120),
      sizeIn: p.sizeIn || null,
      boxSize: plain(p.boxSize).slice(0, 10),
      dimsIn: p.dimsIn || null,
      photoCount: Array.isArray(p.photoPaths) ? p.photoPaths.length : 0,
      // What the customer answered about this item (every business sees it).
      said: plain(p.said).slice(0, ASK_TIMER.ANSWER_MAX),
      ...requests().carView(p.car),
    })),
    ...(namesHidden ? {namesHidden: true} : {
      count: Number(ask.count) || list.length,
      answeredCount: list.filter(isAnswered).length,
    }),
    pricedCount: pricedRows.length,
    lowestCents: pricedRows.length ? pricedRows[0].sortCents : null,
    createdAt: iso(ask.createdAtMs),
    answerBy: iso(ask.answerByMs),
    endsAt: iso(ask.endsAtMs),
    now: new Date(nowMs).toISOString(),
    offers,
    chosen: chosenChild ? {
      requestId: chosenChild.id,
      businessId: plain(chosenChild.businessId),
      businessName: plain(chosenChild.businessName).slice(0, 120),
      businessPhone: plain(extras?.chosenBusinessPhone).slice(0, 40),
      businessPhoneE164: businessPhoneE164(plain(
          extras?.chosenBusinessPhone).slice(0, 40)),
      token: plain(chosenChild.token),
      // Laawol handles it: the customer knows the request by its L- code.
      code: handles().customerCode(chosenChild).slice(0, 20),
      status: plain(chosenChild.status),
      totalCents: Number(chosenChild.estimate?.totalCents) || 0,
      perKg: packagePerKg.perKgView(chosenChild.estimate),
      plannedDate: plain(chosenChild.plannedDate).slice(0, 10),
      plannedWindow: chosenChild.plannedWindow?.from ? {
        from: plain(chosenChild.plannedWindow.from).slice(0, 5),
        to: plain(chosenChild.plannedWindow.to).slice(0, 5)} : null,
      pickup: chosenChild.handoff === "collect" && chosenChild.pickup ? {
        date: plain(chosenChild.pickup.date).slice(0, 10),
        window: plain(chosenChild.pickup.window).slice(0, 20)} : null,
      location: chosenChild.location ? {
        label: plain(chosenChild.location.label).slice(0, 120),
        address: plain(chosenChild.location.address).slice(0, 300)} : null,
    } : null,
    // The customer said "add the photo later" and no photo has been given
    // yet for some business of the ask: the page offers the upload.
    // ... or a business asked for a photo of an item in a question.
    photoAskOpen: phase === ASK_STATUS.OPEN && list.some((c) =>
      c.photoAsk && !c.photoAsk.doneAtMs && (c.photoAsk.source === "customer" ||
        c.ask?.state === ASK_STATE.OPEN)),
    canChoose: phase === ASK_STATUS.OPEN && offers.some((o) => o.choosable),
    canSwitch,
    canAskAgain: (phase === ASK_STATUS.ENDED ||
      phase === ASK_STATUS.CANCELLED) && !plain(ask.nextAskId),
    canCancel: phase === ASK_STATUS.OPEN,
    nextAskToken: plain(extras?.nextAskToken),
    phonesForAccount,
    ...(handled ? {handling: handles().customerHandlingView(ask, list,
        extras?.handlesSettings, nowMs)} : {}),
  };
}

/**
 * @param {*} raw A business's phone as saved.
 * @return {object} {businessPhone, businessPhoneE164} of an offer.
 */
function phoneFields(raw) {
  const phone = plain(raw).slice(0, 40);
  return {businessPhone: phone, businessPhoneE164: businessPhoneE164(phone)};
}

// ---------------------------------------------------------------------------
// Words: WhatsApp values and business alerts, English and French.
// ---------------------------------------------------------------------------

const WEEKDAY_WORDS = Object.freeze({
  en: {mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri",
    sat: "Sat", sun: "Sun"},
  fr: {mon: "lun.", tue: "mar.", wed: "mer.", thu: "jeu.", fri: "ven.",
    sat: "sam.", sun: "dim."},
});
const MONTH_WORDS = Object.freeze({
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep",
    "Oct", "Nov", "Dec"],
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août",
    "sept.", "oct.", "nov.", "déc."],
});

/**
 * A moment as a US-style date and time in a zone.
 *
 * @param {number} ms The instant.
 * @param {string} zone A time zone (America/New_York when blank).
 * @param {"en"|"fr"} language The language.
 * @return {string} "Fri, Dec 4, 6:00 PM" / "ven. 4 déc., 18:00".
 */
function askTimeText(ms, zone, language) {
  const pr = requests();
  const tz = pr.businessTimeZone(zone);
  const key = pr.dateKeyIn(ms, tz);
  const parts = new Intl.DateTimeFormat("en-US", {timeZone: tz,
    hourCycle: "h23", hour: "numeric", minute: "numeric"})
      .formatToParts(new Date(ms));
  const pick = (type) => Number(parts.find((p) => p.type === type).value);
  const hour = pick("hour") % 24;
  const minute = String(pick("minute")).padStart(2, "0");
  const [, month, day] = key.split("-").map(Number);
  const weekday = pr.weekdayOf(key);
  if (language === "fr") {
    return `${WEEKDAY_WORDS.fr[weekday]} ${day} ${MONTH_WORDS.fr[month - 1]}` +
      `, ${String(hour).padStart(2, "0")}:${minute}`;
  }
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${WEEKDAY_WORDS.en[weekday]}, ${MONTH_WORDS.en[month - 1]} ` +
    `${day}, ${h12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * @param {number} n A positive count.
 * @param {"en"|"fr"} language The language.
 * @return {string} "2nd" / "2e" (1st / 1er).
 */
function ordinal(n, language) {
  if (language === "fr") return n === 1 ? "1er" : `${n}e`;
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({1: "st", 2: "nd", 3: "rd"})[n % 10] || "th"}`;
}

/**
 * @param {?{position: number, of: number}} rank A child's rank.
 * @param {"en"|"fr"} language The language.
 * @return {string} "Your price was the lowest of 3." / "Your price was 2nd
 *   lowest of 3."; "" without a rank or with a single price.
 */
function rankText(rank, language) {
  const position = Number(rank?.position);
  const of = Number(rank?.of);
  if (!Number.isInteger(position) || !Number.isInteger(of) || of < 2 ||
      position < 1 || position > of) {
    return "";
  }
  if (language === "fr") {
    return position === 1 ? `Votre prix était le plus bas sur ${of}.` :
      `Votre prix était le ${ordinal(position, "fr")} plus bas sur ${of}.`;
  }
  return position === 1 ? `Your price was the lowest of ${of}.` :
    `Your price was ${ordinal(position, "en")} lowest of ${of}.`;
}

/**
 * @param {number} priced Prices received.
 * @param {number} asked Businesses asked.
 * @param {number} answered Businesses that answered.
 * @param {string} update The ask update.
 * @param {"en"|"fr"} language The language.
 * @param {boolean} [namesHidden] The companies are hidden: never how many.
 * @return {string} "2 prices are ready" / "All 4 businesses answered: 3
 *   prices" and their French.
 */
function pricesText(priced, asked, answered, update, language,
    namesHidden = false) {
  const fr = language === "fr";
  if (namesHidden) {
    const ready = priced === 1 ? (fr ? "un prix est prêt" :
      "a price is ready") : (fr ? "vos prix sont prêts" :
      "your prices are ready");
    if (update !== "ask_changed") return ready;
    return fr ? `une entreprise a modifié son offre (${ready})` :
      `a company changed its offer (${ready})`;
  }
  if (update === "ask_changed") {
    const ready = fr ? (priced === 1 ? "1 prix est prêt" :
      `${priced} prix sont prêts`) : (priced === 1 ? "1 price is ready" :
      `${priced} prices are ready`);
    return fr ? `une entreprise a modifié son offre (${ready})` :
      `a business changed its offer (${ready})`;
  }
  if (update === "ask_summary") {
    const prices = fr ? `${priced} prix` :
      `${priced} price${priced === 1 ? "" : "s"}`;
    if (answered >= asked) {
      return fr ? `Les ${asked} entreprises ont répondu : ${prices}` :
        `All ${asked} businesses answered: ${prices}`;
    }
    return fr ? `${answered} entreprises sur ${asked} ont répondu : ${prices}` :
      `${answered} of ${asked} businesses answered: ${prices}`;
  }
  if (fr) {
    return priced === 1 ? "1 prix est prêt" : `${priced} prix sont prêts`;
  }
  return priced === 1 ? "1 price is ready" : `${priced} prices are ready`;
}

/**
 * The values of an ask message (whatsapp_templates.js ASK_TEMPLATE_VARIABLES)
 * in both languages.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @param {string} update ask_first | ask_summary | ask_resend |
 *   ask_no_prices | ask_ending | ask_question_<id>.
 * @param {number} nowMs Now (kept for symmetry with the other builders).
 * @param {object} [args] {destinationFr}.
 * @return {object} By VARIABLE name, `token` for the button.
 */
function askMessageValues(ask, children, update, nowMs, args = {}) {
  const pr = requests();
  const list = children || [];
  const priced = list.filter(hasPrice);
  // "The lowest estimate" is a price for everything when there is one: a
  // business that leaves items out is not the cheapest for the same load.
  const whole = priced.filter((c) =>
    pr.declinedPieceIds(c.estimate).length === 0);
  const lowest = priced.length ? Math.min(...(whole.length ? whole : priced)
      .map((c) => Number(c.estimate.totalCents))) : 0;
  // Without a weight, a price per kg is said as one (docs/PRICE_PER_KG.md).
  const lowestPerKg = (whole.length ? whole : priced).find((c) =>
    Number(c.estimate.totalCents) === lowest &&
      packagePerKg.weightUnknown(c.estimate))?.estimate.perKg || null;
  const lowestText = (lang) => lowestPerKg ?
    packagePerKg.perKgShort(lowestPerKg, lang) :
    (lowest ? pr.moneyText(lowest, lang) : "");
  const asked = Number(ask.count) || list.length;
  const answered = list.filter(isAnswered).length;
  const namesHidden = namesHiddenOn(ask, list);
  const zone = ask.timeZone || pr.DEFAULT_TIME_ZONE;
  const questionId = String(update).startsWith("ask_question_") ?
    String(update).slice("ask_question_".length) : "";
  let question = "";
  let questionFr = "";
  let business = "";
  let businessFr = "";
  if (questionId) {
    for (const child of list) {
      const found = (child.ask?.questions || [])
          .find((q) => q.id === questionId);
      if (found) {
        question = plain(found.text);
        questionFr = plain(found.textFr || found.text);
        business = shownBusinessName(child, "en");
        businessFr = shownBusinessName(child, "fr");
        break;
      }
    }
  }
  const destinationEn = plain(ask.destinationCountryName).slice(0, 80);
  return {
    name: plain(ask.sender?.name).slice(0, 60),
    business,
    businessFr,
    question,
    questionFr,
    pricesEn: pricesText(priced.length, asked, answered, update, "en",
        namesHidden),
    pricesFr: pricesText(priced.length, asked, answered, update, "fr",
        namesHidden),
    countEn: namesHidden ? "companies" : `${asked} businesses`,
    countFr: namesHidden ? "entreprises" : `${asked} entreprises`,
    destinationEn,
    destinationFr: plain(args.destinationFr || destinationEn).slice(0, 80),
    lowestEn: lowestText("en"),
    lowestFr: lowestText("fr"),
    endsEn: askTimeText(Number(ask.endsAtMs) || nowMs, zone, "en"),
    endsFr: askTimeText(Number(ask.endsAtMs) || nowMs, zone, "fr"),
    token: plain(ask.token),
  };
}

/**
 * Whether Laawol's admins hear about an ask an hour after it was sent
 * (docs/HIDE_BUSINESS_NAMES.md, rule 7): nobody sent a price, the customer
 * did not cancel, and it was not a test.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every business.
 * @param {Set<string>} testBusinesses The businesses marked as tests.
 * @param {number} nowMs Now.
 * @return {boolean} Whether to tell them.
 */
function unansweredAlertDue(ask, children, testBusinesses, nowMs) {
  const due = Number(ask?.adminAlertDueAtMs) || 0;
  const list = children || [];
  return due > 0 && nowMs >= due && list.length > 0 &&
    ask.status !== ASK_STATUS.CANCELLED &&
    ask.status !== ASK_STATUS.CHOSEN &&
    !list.some(hasPrice) &&
    !list.every((child) => testBusinesses?.has(child.businessId));
}

/**
 * @param {object} ask The ask nobody priced.
 * @param {object[]} children Its requests.
 * @param {"en"|"fr"} language The admin's language.
 * @param {string} [destinationFr] The destination's French name.
 * @return {{title: string, body: string}} The push.
 */
function unansweredAlertText(ask, children, language, destinationFr = "") {
  const fr = language === "fr";
  const code = (children || []).map((child) => plain(child.code))
      .filter(Boolean).sort()[0] || "";
  const to = fr ? plain(destinationFr || ask?.destinationCountryName) :
    plain(ask?.destinationCountryName);
  const air = ask?.shipMode === "air";
  const by = fr ? (air ? "par avion" : "par bateau") :
    (air ? "by air" : "by sea");
  return fr ? {
    title: "Personne n'a répondu depuis 1 heure",
    body: [`Demande ${code}`.trim(), to, by].filter(Boolean).join(" · "),
  } : {
    title: "Nobody answered for 1 hour",
    body: [`Request ${code}`.trim(), to, by].filter(Boolean).join(" · "),
  };
}

/**
 * A business's bell and push text for an ask event.
 *
 * @param {string} event ask_new | ask_list_price | ask_won | ask_lost |
 *   ask_no_choice | ask_switched_away | ask_answer | ask_missed |
 *   best_price_asked | handled_won.
 * @param {object} child The business's child request.
 * @param {"en"|"fr"} language The reader's language.
 * @param {object} [extra] {answer: the customer's answer text}.
 * @return {{title: string, body: string}}
 */
function askNotificationText(event, child, language, extra = {}) {
  const pr = requests();
  const fr = language === "fr";
  const lang = fr ? "fr" : "en";
  const what = pr.describePieces(child?.pieces, lang);
  const code = plain(child?.code).slice(0, 20);
  const count = Number(child?.ask?.count) || 0;
  const area = plain(child?.ask?.areaLabel);
  const who = plain(child?.sender?.name).slice(0, 60) ||
    (fr ? "Un client" : "A customer");
  // Laawol handles it: never where the price ranked.
  const rank = handles().isHandled(child) ? "" :
    rankText(extra?.rank || child?.ask?.rank, lang);
  const join = (...parts) => parts.filter(Boolean).join(" · ");
  const zone = child?.timeZone;
  const by = Number(child?.ask?.answerByMs) > 0 ?
    askTimeText(Number(child.ask.answerByMs), zone, lang) : "";
  switch (event) {
    case "ask_new":
      return {
        // One company alone, or Laawol handles it: no count.
        title: count === 1 || handles().isHandled(child) ?
          (fr ? "Nouvelle demande de prix" :
          "New price request") :
          fr ? `Nouvelle demande ouverte à ${count} entreprises` :
          `New request open to ${count} businesses`,
        body: join(what, area, by &&
          (fr ? `Répondez avant ${by}` : `Answer by ${by}`)),
      };
    case "ask_list_price":
      return {
        title: fr ? "Votre prix de liste a été envoyé" :
          "Your list price was sent",
        body: join(what, area, pr.moneyText(child?.estimate?.totalCents,
            lang), by && (fr ? `Modifiez-le avant ${by}` :
          `You can change it until ${by}`)),
      };
    case "ask_won":
      return {title: fr ? "Le client vous a choisi" :
        "The customer chose you", body: join(who, what, code)};
    // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.10).
    case "best_price_asked":
      return fr ? {title: "Envoyez votre meilleur prix",
        body: `${code ? `${code} : ` : ""}Laawol rassemble les prix.`} :
        {title: "Send your best price",
          body: `${code ? `${code}: ` : ""}Laawol is collecting prices.`};
    case "handled_won":
      return {title: fr ? "Vous avez ce client" : "You got this customer",
        body: `${join(who, code)}. ${fr ? "Son numéro est sur la demande." :
          "Their number is on the request."}`};
    case "ask_lost":
      return {title: fr ? "Le client a choisi une autre entreprise" :
        "The customer chose another business", body: join(what, rank)};
    case "ask_no_choice":
      return {title: fr ? "Le client n'a pas choisi" :
        "Customer did not choose", body: join(what, rank)};
    case "ask_switched_away":
      return {title: fr ? "Le client a changé d'entreprise" :
        "The customer changed to another business", body: join(what, code)};
    case "ask_answer":
      return {title: fr ? "Le client a répondu à votre question" :
        "The customer answered your question",
      body: join(extra?.photo ? (fr ? "Photo ajoutée" : "Photo added") :
        plain(extra?.answer).slice(0, 120), what)};
    case "ask_missed":
      return {title: fr ? "Vous n'avez pas répondu à temps" :
        "You did not answer in time",
      body: join(what, count === 1 ? "" :
        fr ? `Demande envoyée à ${count} entreprises` :
        `Asked to ${count} businesses`)};
    default:
      return {title: fr ? "Demande de prix" : "Price request",
        body: join(what, area)};
  }
}

module.exports = {
  ASK_STATUS,
  ASK_STATE,
  ASK_TIMER,
  ASK_MESSAGES,
  areaLabel,
  hasContact,
  hasPrice,
  nameHidden,
  shownBusinessName,
  namesHiddenOn,
  isAnswered,
  askSignature,
  offerState,
  askPhase,
  askStep,
  chooseDecision,
  handledPricesShown,
  ranksFor,
  priceSendRefusal,
  questionRefusal,
  QUESTION_ASKS,
  cleanQuestionAsks,
  questionAnswered,
  questionWords,
  newQuestion,
  questionPhotoPatch,
  shareAnswerPatch,
  askChangedPushText,
  ranks,
  usualRange,
  statsPatch,
  answerRate,
  isSlow,
  askView,
  askTimeText,
  rankText,
  askMessageValues,
  unansweredAlertDue,
  unansweredAlertText,
  askNotificationText,
};
