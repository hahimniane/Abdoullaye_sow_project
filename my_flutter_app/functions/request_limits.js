"use strict";

/**
 * Hourly limits on package requests (owner audit 2026-12-12).
 *
 * The request form itself already has a per-caller limit
 * (submitPackageRequestAddress: 20 an hour per signed-in account, per
 * address for a guest). On top of it:
 * - per submitter and typed number: 5 an hour - one person cannot hammer one
 *   number;
 * - per typed number, everyone together: 10 an hour - nobody can flood a
 *   stranger with WhatsApp messages - except for the number's own verified
 *   owner, who is never counted here, so typing someone's number can never
 *   lock that person out of sending their own packages.
 */

const PHONE_LIMIT = 5;
const PHONE_ANY_LIMIT = 10;
const WINDOW_SECONDS = 60 * 60;

/**
 * @param {object} args {identity (the submitter), phoneE164 (the typed
 *   sender number), ownsPhone (the submitter is that number's verified
 *   owner)}.
 * @return {Array<object>} {identity, name, limit, windowSeconds} buckets.
 */
function packageRequestLimits({identity, phoneE164, ownsPhone = false}) {
  const who = String(identity || "").trim() || "unknown";
  const digits = String(phoneE164 || "").replace(/\D/g, "");
  if (!digits) return [];
  const limits = [{identity: `submitter:${who}|phone:${digits}`,
    name: "packageRequestSubmitterPhone", limit: PHONE_LIMIT,
    windowSeconds: WINDOW_SECONDS}];
  if (!ownsPhone) {
    limits.push({identity: `phone:${digits}`,
      name: "packageRequestPhoneAny", limit: PHONE_ANY_LIMIT,
      windowSeconds: WINDOW_SECONDS});
  }
  return limits;
}

/**
 * Whether the submitter is the typed number's owner: a WhatsApp session of
 * that number, or a signed-in profile whose verified phone it is.
 *
 * @param {object} args {uid, phoneE164, profile (users/{uid} data or null)}.
 * @return {boolean} True for the owner.
 */
function submitterOwnsPhone({uid, phoneE164, profile}) {
  const digits = String(phoneE164 || "").replace(/\D/g, "");
  if (!digits) return false;
  const id = String(uid || "");
  if (id.startsWith("whatsapp:")) return id.slice(9) === digits;
  if (!profile || profile.phoneVerified !== true) return false;
  const own = String(profile.normalizedPhone || profile.phone || "")
      .replace(/\D/g, "");
  return own.length > 0 && own === digits;
}

module.exports = {PHONE_LIMIT, PHONE_ANY_LIMIT, WINDOW_SECONDS,
  packageRequestLimits, submitterOwnsPhone};
