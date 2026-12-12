"use strict";

/**
 * Hourly limits on package requests (and asks).
 *
 * The limit used to be keyed on the typed sender phone alone, so anyone
 * could use up a stranger's five requests an hour by typing that number
 * into the form. Every bucket now carries the SUBMITTER (a signed-in uid,
 * or the caller's address for a guest session, whose uid costs nothing to
 * change): typing someone else's number can only fill the typist's own
 * bucket for that number, never the owner's.
 */

/** Requests one submitter may send in an hour, whatever the phones. */
const SUBMITTER_LIMIT = 20;
/** Requests one submitter may send in an hour for one typed phone. */
const PHONE_LIMIT = 5;
const WINDOW_SECONDS = 60 * 60;

/**
 * @param {object} args {identity: the submitter (rateLimitIdentity),
 *   phoneE164: the typed sender phone}.
 * @return {Array<{identity: string, name: string, limit: number,
 *   windowSeconds: number}>} The buckets to count this request against.
 */
function packageRequestLimits({identity, phoneE164}) {
  const who = String(identity || "").trim() || "unknown";
  const digits = String(phoneE164 || "").replace(/\D/g, "");
  const limits = [{identity: `submitter:${who}`,
    name: "packageRequestSubmitter", limit: SUBMITTER_LIMIT,
    windowSeconds: WINDOW_SECONDS}];
  if (digits) {
    limits.push({identity: `submitter:${who}|phone:${digits}`,
      name: "packageRequestSubmitterPhone", limit: PHONE_LIMIT,
      windowSeconds: WINDOW_SECONDS});
  }
  return limits;
}

module.exports = {SUBMITTER_LIMIT, PHONE_LIMIT, WINDOW_SECONDS,
  packageRequestLimits};
