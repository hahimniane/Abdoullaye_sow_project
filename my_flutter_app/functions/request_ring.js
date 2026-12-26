"use strict";

/**
 * Ringing alerts for new package requests (DoorDash-style).
 *
 * A new request rings on the phones of everyone at the business who can
 * answer requests: one short, soft ringtone (about 7 seconds), once.
 * (Until 12/26/2026 a 28-second ringtone rang twice, 30 seconds apart; the
 * owner found it too loud and too long.) Opening it on any phone stops the
 * ringing on every phone; the 1-hour and 4-hour reminders still follow.
 *
 * Pure helpers only: index.js does the Firestore and FCM work.
 */

/** Request events that ring. Everything else stays a plain push. */
const RING_EVENTS = Object.freeze(["new", "ask_new", "card_paid"]);

/** Android notification channel created by the app (sound res/raw). */
const ANDROID_CHANNEL = "new_request_ring";
/** Android sound name (res/raw/new_request.ogg, no extension). */
const ANDROID_SOUND = "new_request";
/** iOS sound in the app bundle. Apple plays at most 30 seconds. */
const IOS_SOUND = "new_request.caf";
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
 * The tag both platforms use so the second ring replaces the first and the
 * stop signal can remove it.
 *
 * @param {string} requestId The request.
 * @return {string} The tag.
 */
function ringTag(requestId) {
  return `req_${String(requestId || "").replace(/[^A-Za-z0-9_-]/g, "")}`
      .slice(0, 60);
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
 * The FCM platform options that make a push ring.
 *
 * @param {string} requestId The request.
 * @return {{android: object, apns: object}} Options for an FCM message.
 */
function ringPlatformOptions(requestId) {
  const tag = ringTag(requestId);
  return {
    android: {
      priority: "high",
      notification: {
        channelId: ANDROID_CHANNEL,
        sound: ANDROID_SOUND,
        tag,
        defaultSound: false,
        notificationPriority: "PRIORITY_MAX",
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
          "sound": IOS_SOUND,
          "interruption-level": "time-sensitive",
          "thread-id": tag,
        },
      },
    },
  };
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
  SECOND_RING_DELAY_S,
  MAX_RINGS,
  RINGS,
  eventRings,
  ringTag,
  splitRingTokens,
  ringPlatformOptions,
  ringStopMessage,
  secondRingDue,
};
