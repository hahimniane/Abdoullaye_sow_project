"use strict";

/**
 * "Fix this request" (docs/FIX_REQUEST.md, owner approved 2026-12-22): a
 * Laawol super admin corrects what a customer's request really is, and the
 * companies are asked again. Everything here is pure (no Firestore, no
 * clock but the `nowMs` passed in), so every rule is unit-tested
 * (test/admin-fix-ask.test.js).
 *
 * Owner rule: nothing is ever deleted. A copy that should not exist any
 * more is closed (`cancelled`, reason `fixed_by_laawol`) and stays in the
 * history.
 */

const packageAsks = require("./package_asks");
const packageRequests = require("./package_requests");
const packagePayNow = require("./package_pay_now");

const REASON = "fixed_by_laawol";

const REFUSAL = Object.freeze({
  ENDED: "ask_ended",
  RECEIVED_OR_PAID: "chosen_received_or_paid",
});

const ACTION = Object.freeze({
  UPDATE: "update",
  REPRICE: "reprice",
  CLOSE: "close",
  ADD: "add",
  KEEP: "keep",
  CHOSEN: "chosen",
  SKIP: "skip",
});

const NOTE_MAX = 300;

const REFUSAL_MESSAGES = Object.freeze({
  ask_ended: "This request has ended, so it cannot be fixed.",
  chosen_received_or_paid: "The package was already received or paid, so " +
    "this request cannot be fixed.",
  ask_nobody: "No company takes this corrected request.",
});

/**
 * @param {*} value Anything.
 * @param {number} [max] Longest kept.
 * @return {string} A trimmed string.
 */
function text(value, max = 300) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * @param {object} child A stored copy ({id, ...request}).
 * @return {boolean} Whether money was paid on it (card, pay link, or an
 *   amount recorded by staff).
 */
function isPaid(child) {
  if (!child) return false;
  if (text(child.payment?.timing, 20) === "card") return true;
  if (Number(child.payment?.paidCents) > 0) return true;
  return packagePayNow.netPaidCents(child.payNow) > 0;
}

/**
 * @param {object} child A stored copy.
 * @return {boolean} Whether this copy is the one the customer chose.
 */
function isChosenCopy(child) {
  return child?.ask?.state === packageAsks.ASK_STATE.CHOSEN ||
    text(child?.status, 40) === packageRequests.STATUS.RECEIVED;
}

/**
 * Why a request cannot be fixed, or "" when it can.
 *
 * @param {object} ask The ask.
 * @param {object[]} children `{id, ...request}` of every company.
 * @param {number} nowMs Now.
 * @return {string} "" | a REFUSAL code.
 */
function refusal(ask, children, nowMs) {
  const kids = Array.isArray(children) ? children : [];
  // A package that was received or paid is real: it is never rewritten.
  if (kids.some((child) => isChosenCopy(child) &&
      (text(child.status, 40) === packageRequests.STATUS.RECEIVED ||
        isPaid(child)))) {
    return REFUSAL.RECEIVED_OR_PAID;
  }
  const phase = packageAsks.askPhase(ask, kids, nowMs);
  const ends = Number(ask?.endsAtMs) || 0;
  if (phase === packageAsks.ASK_STATUS.ENDED ||
      phase === packageAsks.ASK_STATUS.CANCELLED ||
      (ends && nowMs >= ends)) {
    return REFUSAL.ENDED;
  }
  // A chosen ask can be fixed (owner 2026-12-22): the choice stays and the
  // chosen company confirms its price again.
  return "";
}

/**
 * What happens to each company's copy, and which companies are added.
 *
 * - An open copy of a company that still takes the corrected request is
 *   updated in place (no price yet), or re-priced (it had a price: the
 *   company is asked again, the old price stays in the history).
 * - An open copy of a company that no longer takes it is closed.
 * - A copy that already ended (the company said no, ran out of time...) is
 *   left alone.
 * - A ticked company that has no copy gets one.
 *
 * @param {object} args {children: stored copies, eligibleIds: ids of the
 *   companies that take the corrected request, sendTo: ids ticked for a new
 *   copy}.
 * @return {{copies: Array<{id: string, businessId: string, action: string}>,
 *   add: string[]}} One row per existing copy, then the ids to add.
 */
function planCopies({children, eligibleIds, sendTo}) {
  const eligible = new Set(eligibleIds || []);
  const kids = Array.isArray(children) ? children : [];
  const have = new Set(kids.map((child) => String(child.businessId)));
  const copies = kids.map((child) => {
    const businessId = String(child.businessId);
    const status = text(child.status, 40);
    const open = child.ask?.state === packageAsks.ASK_STATE.OPEN &&
      (status === packageRequests.STATUS.NEW ||
        status === packageRequests.STATUS.ESTIMATE_SENT);
    let action = ACTION.SKIP;
    if (open) {
      if (!eligible.has(businessId)) action = ACTION.CLOSE;
      else if (status === packageRequests.STATUS.NEW) action = ACTION.UPDATE;
      else action = ACTION.REPRICE;
    } else if (status === packageRequests.STATUS.CONFIRMED &&
        child.ask?.state === packageAsks.ASK_STATE.CHOSEN) {
      // The customer's choice is never closed or un-chosen.
      action = ACTION.CHOSEN;
    } else if (status === packageRequests.STATUS.CONFIRMED) {
      action = ACTION.KEEP;
    }
    return {id: String(child.id), businessId, action};
  });
  const add = [...new Set(sendTo || [])]
      .filter((id) => eligible.has(id) && !have.has(id));
  return {copies, add};
}

/**
 * The pieces a copy keeps of what it already had: the customer's own words
 * (`said`) and the photos. By position when the kind did not change; the
 * words of a piece that went away join the first new piece.
 *
 * @param {object[]} oldPieces The copy's stored pieces.
 * @param {object[]} newPieces The corrected, validated pieces.
 * @return {object[]} The corrected pieces with `said` and `photoPaths`.
 */
function carryOver(oldPieces, newPieces) {
  const before = Array.isArray(oldPieces) ? oldPieces : [];
  const used = new Set();
  const out = (newPieces || []).map((piece, i) => {
    const old = before[i];
    if (!old || old.kind !== piece.kind) return piece;
    used.add(i);
    const said = text(old.said, 600);
    const photos = Array.isArray(old.photoPaths) ? old.photoPaths : [];
    return {...piece,
      photoPaths: (piece.photoPaths || []).length ? piece.photoPaths : photos,
      ...(said ? {said} : {})};
  });
  const lost = before.map((old, i) => used.has(i) ? "" : text(old?.said, 600))
      .filter(Boolean);
  if (lost.length && out.length) {
    const first = out[0];
    out[0] = {...first,
      said: [text(first.said, 600), ...lost].filter(Boolean).join(" · ")
          .slice(0, 600)};
  }
  return out;
}

/**
 * @param {*} note What the admin typed.
 * @return {string} The note, cleaned.
 */
function cleanNote(note) {
  return text(note, NOTE_MAX).replace(/\s+/g, " ");
}

/**
 * The fields rewriting one open copy in place writes (the caller adds the
 * timer fields and `updatedAt`, see requestPatch). The timers start again as
 * if the copy were new: reminders cleared, `fixedAtMs` restarts the wait.
 *
 * @param {object} child The stored copy.
 * @param {object} args {pieces (validated, with carryOver applied),
 *   route: {shipMode, destinationCountryId, destinationCountryName},
 *   estimate (a new automatic estimate or null), note, nowMs, byName}.
 * @return {object} The patch.
 */
function updatePatch(child, {pieces, route, estimate, note, nowMs,
  byName = "Laawol"}) {
  const hadPrice = text(child.status, 40) ===
    packageRequests.STATUS.ESTIMATE_SENT;
  const status = estimate ? packageRequests.STATUS.ESTIMATE_SENT :
    packageRequests.STATUS.NEW;
  const history = packageRequests.appendHistory(child.history, {
    atMs: nowMs, action: "fixed", byUid: "", byName,
    ...(cleanNote(note) ? {reason: cleanNote(note)} : {}),
  });
  const olds = Array.isArray(child.estimateHistory) ?
    child.estimateHistory : [];
  const withEstimate = estimate ? {...estimate, sentAtMs: nowMs} : null;
  return {
    pieces,
    ...(route.shipMode ? {shipMode: route.shipMode} : {}),
    ...(route.destinationCountryId ? {
      destinationCountryId: route.destinationCountryId,
      destinationCountryName: route.destinationCountryName} : {}),
    status,
    estimate: withEstimate,
    // The old price stays in the history (nothing is deleted).
    estimateHistory: withEstimate ? [...olds, withEstimate] : olds,
    fixedAfterPrice: hadPrice,
    fixedAtMs: nowMs,
    fixNote: cleanNote(note),
    reminders: {},
    history,
  };
}

/**
 * The chosen copy: the choice and status stay; the company is asked to
 * confirm its price again (`priceAgain`). Pieces are rewritten when the
 * company still takes the corrected request.
 *
 * @param {object} child The stored chosen copy.
 * @param {object} args {pieces (or null: left as they are), route, note,
 *   nowMs, byName}.
 * @return {object} The patch.
 */
function chosenPatch(child, {pieces, route, note, nowMs, byName = "Laawol"}) {
  return {
    ...(pieces ? {pieces} : {}),
    ...(pieces && route.shipMode ? {shipMode: route.shipMode} : {}),
    ...(pieces && route.destinationCountryId ? {
      destinationCountryId: route.destinationCountryId,
      destinationCountryName: route.destinationCountryName} : {}),
    fixedAfterPrice: true,
    priceAgain: true,
    fixedAtMs: nowMs,
    fixNote: cleanNote(note),
    reminders: {},
    history: packageRequests.appendHistory(child.history, {
      atMs: nowMs, action: "fixed", byUid: "", byName,
      ...(cleanNote(note) ? {reason: cleanNote(note)} : {}),
    }),
  };
}

/**
 * A fresh answer window once a request is fixed: at least 24 hours to answer
 * and 48 hours before the ask ends (never shorter than it was).
 *
 * @param {object} ask The ask.
 * @param {number} nowMs Now.
 * @return {{answerByMs: number, endsAtMs: number, remindAtMs: number}}
 */
function extendedDeadlines(ask, nowMs) {
  const answerByMs = Math.max(Number(ask?.answerByMs) || 0,
      nowMs + packageAsks.ASK_TIMER.ANSWER_MS);
  const endsAtMs = Math.max(Number(ask?.endsAtMs) || 0,
      nowMs + packageAsks.ASK_TIMER.HOLD_MS);
  const remindAtMs = endsAtMs - packageAsks.ASK_TIMER.REMIND_BEFORE_MS;
  return {answerByMs, endsAtMs, remindAtMs};
}

/**
 * The fields closing a copy that no longer fits writes, besides what
 * closeRequestPatch writes.
 *
 * @param {object} child The stored copy.
 * @param {number} nowMs Now.
 * @return {object} {ask} the copy's ask block, closed.
 */
function closedAskBlock(child, nowMs) {
  return {...(child.ask || {}), state: packageAsks.ASK_STATE.CANCELLED,
    closedAtMs: nowMs};
}

/**
 * The ask's own record of what was sent. An ask the customer sent to every
 * company keeps one basket; one sent to chosen companies keeps one list per
 * company.
 *
 * @param {object} ask The ask.
 * @param {object[]} basket The corrected pieces (merged ids).
 * @param {object} byCompany {businessId: pieces} for companies that stay
 *   or are added.
 * @return {object} The new `input`.
 */
function fixedInput(ask, basket, byCompany) {
  const input = ask?.input && typeof ask.input === "object" ? ask.input : {};
  if (input.askAll === true) return {...input, pieces: basket};
  // One list per company that stays (or is added): a closed company's old
  // list would be read back as "what the customer sent".
  return {...input, piecesByBusiness: {...(byCompany || {})}};
}

/**
 * The customer's push (the language of their account, else of the ask).
 *
 * @param {object} ask The ask.
 * @param {"en"|"fr"} language The reader's language.
 * @return {{title: string, body: string}} The text.
 */
function customerPushText(ask, language) {
  const fr = language === "fr";
  const what = packageRequests.describePieces(
      ask?.input?.pieces || ask?.pieces, fr ? "fr" : "en");
  return fr ? {
    title: "Nous avons corrigé votre demande",
    body: `${what ? `${what}. ` : ""}Les entreprises vont vous donner leur ` +
      `prix. Touchez pour voir.`,
  } : {
    title: "We corrected your request",
    body: `${what ? `${what}. ` : ""}The companies will give you their ` +
      `price. Tap to see.`,
  };
}

/**
 * A company's bell and push text for a corrected copy.
 *
 * @param {object} child The copy, as it is now.
 * @param {"en"|"fr"} language The reader's language.
 * @return {{title: string, body: string}} The text.
 */
function companyPushText(child, language) {
  const fr = language === "fr";
  const what = packageRequests.describePieces(child?.pieces,
      fr ? "fr" : "en");
  const code = text(child?.code, 20);
  return fr ? {
    title: "Demande corrigée par Laawol",
    body: [what, code, "Merci de donner votre prix"].filter(Boolean)
        .join(" · "),
  } : {
    title: "Request corrected by Laawol",
    body: [what, code, "Please give your price"].filter(Boolean)
        .join(" · "),
  };
}

// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §8): a fix on a
// handled ask clears a result not yet sent and reopens each repriced
// company's best-price ask; a result already sent stays.
const handles = () => require("./laawol_handles");

/**
 * @param {object} ask The ask.
 * @return {boolean} Whether Laawol already sent the customer a result.
 */
function handledSent(ask) {
  const h = ask?.handling || {};
  return Number(h.sentAtMs) > 0 || h.state === "sent" || h.state === "chosen";
}

/**
 * The ask's handling fields a fix writes (dotted paths), or null when the
 * ask is not handled or its result was already sent.
 *
 * @param {object} ask The ask.
 * @param {{answerByMs: number}} deadlines extendedDeadlines' answer.
 * @return {?object} The patch.
 */
function handledAskFix(ask, deadlines) {
  if (!handles().isHandled(ask) || handledSent(ask)) return null;
  return {
    "handling.state": "waiting",
    "handling.result": null,
    "handling.deadlineMs": deadlines.answerByMs,
    "handlingDueAtMs": deadlines.answerByMs,
  };
}

/**
 * A repriced company's handling after a fix: not final, and its best-price
 * ask asked again on the new price (when one is due).
 *
 * @param {object} child The copy as it will be (new estimate or none).
 * @param {object} ask The ask.
 * @param {object} args {maxPercent, nowMs}.
 * @return {?object} The new `handling`, or null to leave it.
 */
function handledChildFix(child, ask, {maxPercent, nowMs}) {
  if (!handles().isHandled(child) || handledSent(ask)) return null;
  const reset = {...child.handling, bestPriceAsk: null, final: false,
    finalAtMs: 0};
  const reopened = handles().openBestPriceAsk({...child, handling: reset},
      {count: Number(child.ask?.count) || 0, maxPercent, nowMs});
  return {...reset, bestPriceAsk: reopened};
}

module.exports = {
  handledSent,
  handledAskFix,
  handledChildFix,
  REASON,
  REFUSAL,
  REFUSAL_MESSAGES,
  ACTION,
  NOTE_MAX,
  isPaid,
  refusal,
  planCopies,
  carryOver,
  cleanNote,
  updatePatch,
  chosenPatch,
  extendedDeadlines,
  closedAskBlock,
  fixedInput,
  customerPushText,
  companyPushText,
};
