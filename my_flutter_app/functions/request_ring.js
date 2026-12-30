"use strict";

/**
 * Alerts for package requests on the business's phones.
 *
 * Since 12/30/2026 (docs/REQUEST_REMINDERS.md §1) a new request is a normal
 * notification: one short, soft "ding" (about 1 second) on its own Android
 * channel, never a ringtone, so it never sounds like a phone call. The
 * reminders every 20 minutes use the same ding, and every push about one
 * request carries the same Android tag / iOS collapse id
 * (`request-<id>`), so each one replaces the last on the phone.
 * (Until 12/26/2026 a 28-second ringtone rang twice; until 12/30/2026 a
 * 7-second ringtone rang once.) The "ring" names below are kept: the ring
 * record (packageRequestRings) still lets "open it on one phone" clear it
 * on every phone.
 *
 * Old installed apps: an Android app without the `package_requests`
 * channel shows the push on its default channel, and an iPhone app without
 * `request_ding.caf` plays the default sound. Nothing breaks.
 *
 * Pure helpers only: index.js does the Firestore and FCM work.
 */

/** Request events that "ring" (the ding + the ring record). */
const RING_EVENTS = Object.freeze(["new", "ask_new", "card_paid"]);

/** Android notification channel the app creates (sound res/raw). */
const ANDROID_CHANNEL = "package_requests";
/** Android sound name (res/raw/request_ding.ogg, no extension). */
const ANDROID_SOUND = "request_ding";
/** iOS sound in the app bundle (about 1 second). */
const IOS_SOUND = "request_ding.caf";
/** The channel of app versions before 12/30/2026 (kept on those phones). */
const OLD_ANDROID_CHANNEL = "new_request_ring";
/** Seconds between the first ring and the second (only if MAX_RINGS > 1). */
const SECOND_RING_DELAY_S = 30;
/** How many rings in all: one (owner 12/26/2026). */
const MAX_RINGS = 1;

/** Collection holding one ring state per request. */
const RINGS = "packageRequestRings";

/**
 * @param {string} event A request notification event.
 * @return {boolean} Whether it rings.
 */
function eventRings(event) {
  return RING_EVENTS.includes(String(event || ""));
}

/**
 * The tag both platforms use, on the new-request push and on every
 * reminder, so each one replaces the last and the stop signal can remove
 * it (docs/REQUEST_REMINDERS.md §2).
 *
 * @param {string} requestId The request.
 * @return {string} The tag: `request-<id>`.
 */
function ringTag(requestId) {
  return `request-${String(requestId || "")
      .replace(/[^A-Za-z0-9_-]/g, "")}`.slice(0, 64);
}

/**
 * Request events that are reminders: the 20-minute steps, 4 hours, "2
 * hours left" and the 3-day alert. They use the ding and the request's
 * tag, at the "active" iOS level, and never ring.
 *
 * @param {string} event A request notification event.
 * @return {boolean} Whether it is a reminder.
 */
function eventIsReminder(event) {
  const e = String(event || "");
  return /^waiting_\d{1,4}[mh]$/.test(e) || e === "ask_ending" ||
    e === "stale_new";
}

/**
 * Splits a person's push tokens into ringing ones and plain ones. A phone
 * where the person turned ringing off (fcmTokens/{id}.ringRequests === false)
 * gets the normal push.
 *
 * @param {Array<object>} tokenDocs Tokens ({token, ringRequests}).
 * @return {{ring: string[], plain: string[]}} The split.
 */
function splitRingTokens(tokenDocs) {
  const ring = [];
  const plain = [];
  for (const item of tokenDocs || []) {
    const token = String(item?.token || "").trim();
    if (!token) continue;
    if (item.ringRequests === false) plain.push(token);
    else ring.push(token);
  }
  return {ring, plain};
}

/**
 * The FCM platform options of a push about one request.
 *
 * @param {string} requestId The request.
 * @param {object} [options] {reminder: true for a reminder ("active" on
 *   iPhone, default priority), sound: false for a phone whose ringing is
 *   off (the phone's default sound and channel, still the tag)}.
 * @return {{android: object, apns: object}} Options for an FCM message.
 */
function requestPlatformOptions(requestId, {reminder = false,
  sound = true} = {}) {
  const tag = ringTag(requestId);
  return {
    android: {
      priority: "high",
      notification: {
        ...(sound ? {channelId: ANDROID_CHANNEL, sound: ANDROID_SOUND,
          defaultSound: false} : {defaultSound: true}),
        tag,
        notificationPriority: reminder ? "PRIORITY_DEFAULT" :
          "PRIORITY_HIGH",
        visibility: "PUBLIC",
      },
    },
    apns: {
      headers: {
        "apns-priority": "10",
        "apns-push-type": "alert",
        "apns-collapse-id": tag,
      },
      payload: {
        aps: {
          "sound": sound ? IOS_SOUND : "default",
          "interruption-level": reminder ? "active" : "time-sensitive",
          "thread-id": tag,
        },
      },
    },
  };
}

/**
 * The FCM platform options of a new request (the ding, time-sensitive).
 *
 * @param {string} requestId The request.
 * @return {{android: object, apns: object}} Options for an FCM message.
 */
function ringPlatformOptions(requestId) {
  return requestPlatformOptions(requestId);
}

/**
 * The FCM multicast messages of one push about a
 * request: the phones that allow it get the ding on the request channel
 * (a new request also carries `ring: "1"`, which shows the app's bar);
 * phones with ringing off get their default sound. Both carry the
 * request's tag / collapse id, so the push replaces the last one.
 *
 * @param {object} args {tokenDocs ({token, ringRequests}), base
 *   ({notification, data}), requestId, reminder}.
 * @return {Array<{tokens: string[], message: object}>} The two batches
 *   (ding, plain); a batch may have no tokens.
 */
function requestPushBatches({tokenDocs, base, requestId, reminder = false}) {
  const split = splitRingTokens(tokenDocs);
  const data = base?.data || {};
  return [
    {tokens: split.ring, message: {...base,
      ...requestPlatformOptions(requestId, {reminder}),
      data: reminder ? data : {...data, ring: "1"}}},
    {tokens: split.plain, message: {...base,
      ...requestPlatformOptions(requestId, {reminder, sound: false})}},
  ];
}

/**
 * A data-only message telling the app to stop ringing for a request.
 *
 * @param {string} requestId The request.
 * @return {object} FCM message fields (without tokens).
 */
function ringStopMessage(requestId) {
  return {
    data: {type: "ring_stop", requestId: String(requestId || ""),
      tag: ringTag(requestId)},
    android: {priority: "high"},
    apns: {
      headers: {"apns-priority": "5", "apns-push-type": "background"},
      payload: {aps: {"content-available": 1}},
    },
  };
}

/**
 * Whether the second ring should go.
 *
 * @param {object|null} ring The ring state (packageRequestRings doc).
 * @param {object|null} request The request as it is now.
 * @return {boolean} True to ring again.
 */
function secondRingDue(ring, request) {
  if (!ring || !request) return false;
  if (ring.stoppedAt) return false;
  if ((Number(ring.rings) || 0) >= MAX_RINGS) return false;
  // Somebody moved the request on (priced it, closed it, the customer left):
  // no more ringing. The status is compared with the one it had at the
  // first ring, so a paid-barrels request (already confirmed) still rings.
  return String(request.status || "") === String(ring.statusAtRing || "");
}

/**
 * The people a ring state may ring and stop. `uids` is who may ring NOW
 * (recomputed from the business's current staff and permissions each time a
 * ringing event arrives); `rungUids` is everyone a phone has ever rung for
 * this request, so a stop still reaches the phone of someone who was
 * removed after the first ring.
 *
 * @param {object|null} ring The ring state.
 * @param {Iterable<string>} currentUids Who may answer right now.
 * @return {{uids: string[], rungUids: string[]}} Fields for the re-armed
 *   state.
 */
function rearmUids(ring, currentUids) {
  const current = [...new Set([...(currentUids || [])]
      .map((u) => String(u || "")).filter(Boolean))];
  const rung = new Set([...(ring?.rungUids || ring?.uids || []), ...current]
      .map((u) => String(u || "")).filter(Boolean));
  return {uids: current, rungUids: [...rung]};
}

/**
 * @param {object|null} ring The ring state.
 * @return {string[]} Everyone whose phone must get the stop signal.
 */
function stopTargets(ring) {
  return [...new Set([...(ring?.uids || []), ...(ring?.rungUids || [])]
      .map((u) => String(u || "")).filter(Boolean))];
}

/**
 * The second ring goes only to people who may still answer: someone
 * removed from the business, blocked, or without the permission since the
 * first ring is dropped.
 *
 * @param {Iterable<string>} stored The ring state's uids.
 * @param {Iterable<string>} eligible Who may answer right now.
 * @return {string[]} Who to ring again.
 */
function stillEligible(stored, eligible) {
  const ok = new Set([...(eligible || [])].map(String));
  return [...new Set([...(stored || [])].map(String))].filter((u) =>
    ok.has(u));
}

module.exports = {
  rearmUids,
  stopTargets,
  stillEligible,
  RING_EVENTS,
  ANDROID_CHANNEL,
  ANDROID_SOUND,
  IOS_SOUND,
  OLD_ANDROID_CHANNEL,
  SECOND_RING_DELAY_S,
  MAX_RINGS,
  RINGS,
  eventRings,
  ringTag,
  splitRingTokens,
  ringPlatformOptions,
  requestPlatformOptions,
  requestPushBatches,
  eventIsReminder,
  ringStopMessage,
  secondRingDue,
};
