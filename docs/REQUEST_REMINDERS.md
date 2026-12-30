# Request reminders every 20 minutes + big Sea / Air labels

Owner, 12/30/2026: "the request should just be like a normal notification
that can repeat itself after every maybe like 20 minutes to tell the person,
to remind the person to give the price", and the ring for a request must be
different from a phone call. Also: businesses that do both sea and air must
see at once which one a request is. He said "Yes" to this plan.

Builds on docs/WAITING_REQUESTS.md (1 h / 4 h / "2 hours left" reminders,
quiet hours, the photo rule) and the request ring (request_ring.js,
soft ring since 12/26). Read both first.

## 1. A new request is a normal notification

- The new-request push no longer rings. It plays a short, normal
  notification sound once (about 1 second, original, soft "ding"), like any
  message. Phone calls through Laawol ring the company's own phone with its
  own ringtone, so the two never sound alike.
- Android: a NEW channel `package_requests` (normal importance, sound
  `res/raw/request_ding.ogg`, not insistent, no looping). Channel sounds can't
  change after a channel exists, so the old `new_request_ring` channel stays
  for old app versions; the new app stops using it.
- iOS: sound `request_ding.caf` (about 1 s). Interruption level stays
  time-sensitive for the new request, `active` for reminders.
- The app's in-app looping ring and the "New request" bar: the bar stays
  (tap to open), the sound plays the short ding once.
- Website console: the new request plays `/sounds/request_ding.mp3` once (the
  6.9 s chime file stays on the server for old cached pages). The navy bar,
  tab title and computer notification stay as they are.
- Old installed apps keep their old sound until the next store build; the
  server must keep sending the fields old apps need (sound names they have)
  only where the new ones are missing - simplest: send `request_ding` and
  let an old app fall back to its default sound. Never break old apps.

## 2. Reminders every 20 minutes until a price is sent

Replaces the single 1 h reminder (`staff1hAt`).

- While a request is waiting for the business's price (status `new`, and
  NOT while the business waits for the customer's photo - same rule as
  today, `businessWaitsForPhoto`), the business's people who can answer
  requests get a reminder at 20, 40, 60, 80, 100 and 120 minutes after the
  wait started (`waitingSinceMs` - the photo's arrival restarts it, as
  today). Then the existing 4 h reminder and the "2 hours left" reminder of
  a comparison, unchanged.
- Reminder keys in `request.reminders`: `staff20mAt`, `staff40mAt`,
  `staff60mAt`, `staff80mAt`, `staff100mAt`, `staff120mAt` (+ the existing
  `staff4hAt`, `staffAskEndingAt`). A request that already has `staff1hAt`
  (sent before this release) does not get `staff20mAt`..`staff60mAt`.
- Stops as soon as a price is sent (status leaves `new`) or the request
  closes. Opening it does NOT stop them - the point is the price.
- Quiet hours 9 PM - 8 AM in the business's zone, exactly as today: nothing
  at night; in the morning ONE reminder for all that came due (never a
  burst of six). The run is every 10 minutes (flushStaffActivityAlerts), so
  a reminder can be up to 10 minutes late - fine.
- Each reminder REPLACES the last one on the phone, never piles up:
  Android notification `tag` and iOS `apns-collapse-id` = `request-<id>`
  (the same on the new-request push, so a reminder replaces it too). Web
  computer notifications use the same `tag`.
- Normal notification sound (`request_ding`), not a ring. No WhatsApp.
- Words (EN / FR), the minutes counted from the wait's start:
  - title: "Waiting {minutes} min for your price" /
    "En attente de votre prix depuis {minutes} min"
  - 120 min: "Waiting 2 hours for your price" /
    "En attente de votre prix depuis 2 heures"
  - body: as today (`who · what · code`).
- No new Cloud Function (the reserved CPU budget is full): all of this runs
  inside flushStaffActivityAlerts' existing waiting-reminder sweep.

## 3. Big Sea / Air label for the business

Every request a business sees says how it travels, big, with a picture, so
a company that does both never misreads it. `request.shipMode` is `"sea"` or
`"air"` (missing = sea).

- Label: SEA = ship icon, deep blue (#1D4ED8 on #DBEAFE), "SEA" / "MER";
  AIR = plane icon, orange (#C2410C on #FFEDD5), "AIR" / "AVION". Bold,
  uppercase, at least as big as the request's code.
- Where:
  - website business console: every row of the requests list (left of the
    customer name), the top of the request page / slide-in, the waiting
    pop-up rows; the Laawol admin Requests page too.
  - app (business side): the requests list rows, the request screen header,
    the waiting bar/pop-up rows.
  - every push and bell entry about a request: the title starts with the
    mode: "✈️ AIR · New package request" / "✈️ AVION · Nouvelle demande
    d'envoi", "🚢 SEA · Waiting 20 min for your price" / "🚢 MER · …".
    A Guinea -> USA request (direction `to_us`, always air) keeps its route
    title and gets "✈️ AIR · " in front too.
  - WhatsApp alerts to businesses ONLY if the words go in a free parameter of
    an existing template. Never a new or changed template (owner rule). If no
    free parameter fits, leave WhatsApp alone and say so.
- Customers' screens are not changed by this.

## 4. Tests

- Server: the 20-minute schedule (each step, photo restart, priced stops,
  night -> one at 8 AM, a request with old `staff1hAt`), the push tag /
  collapse id, the titles EN+FR with the mode, to_us route title.
- Website: the label in the list row, the request page and the pop-up, EN +
  FR (french-dom.ts entries for "SEA", "AIR" if they're text), the ding plays
  once.
- App: the label widget (sea/air/missing), EN + FR, the new channel + sound
  names, the ding plays once (no looping).
