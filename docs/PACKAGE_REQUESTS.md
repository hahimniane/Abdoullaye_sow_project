# Package requests, pieces and monthly volume

Owner decisions from the 2026-10-18 design interview. Screens:
https://claude.ai/artifact/QaVWBW2HvVzhsWSJQgxC6A (12 artboards, Laawol's
current look). This document is the contract; build against it.

Laawol charges shipping businesses per piece handled, not a cut of payments,
so customer requests never require online payment, and every physical piece
is counted.

## 1. Pieces on lines (the foundation)

- A **line** (`containerLines`) is one customer's load: one sender, one
  receiver, one destination country, **one tracking code** (`CL-…`).
- A line holds **pieces**: each physical thing handed over (a barrel, a box,
  a loose TV). Several things packed in one box are ONE piece.
- Each piece: `kind` (`barrel` | `box` | `other`; cars stay their own line
  kind `car`, always 1 piece), `description` (optional for barrels),
  optional size, `priceCents` (per piece, optional until staff set it).
- The line total = sum of piece prices, plus the line's own pickup fee
  when it came from a "Collect from me" request (`pickupFeeCents`, never
  spread into the pieces; Integration below). Payments stay per line (existing
  `containerLinePayments`, partial payments, received-by, methods).
- Labels: one per piece, "CL-K7M4P2 · 1 of 3", "2 of 3"… (thermal 4×6 and
  Letter sheets). One set of WhatsApp messages per line.
- **Existing data**: a legacy line `{kind:"barrels", quantity:4}` reads as 4
  barrel pieces; `{kind:"other", quantity:2, description}` as 2 `other`
  pieces with that description; `car` as 1 car piece. Read-compat in every
  reader; no bulk migration needed. New writes store `pieces[]` (and keep
  `kind`/`quantity` summary fields filled for old app versions:
  `kind` = "barrels" if all pieces are barrels, else "other"; `quantity` =
  piece count).
- **Counter form** (console + app): "+ Add another piece", price per piece,
  total; "Save & add another" is only for a different receiver/country.
- **Split across containers**: when adding a line to a container staff pick
  how many pieces go ("2 of 4"). The rest stay waiting as a linked part
  with the same code + "-2" (`CL-K7M4P2-2`, then -3…), same customer,
  receiver, payments stay on the original line (balance shown on both),
  new labels for the part that stays. Each part gets its own
  departed / ready-for-pickup messages; the "what" variable reads
  "2 of your 4 pieces" / "2 de vos 4 colis". The tracking page for either
  code shows all parts.
- **receivedAt**: set when the pieces are physically received (counter
  registration = now; a request = when staff tap Received). Monthly counts
  use it (§5). Legacy lines: `createdAt`.

## 2. Customer requests

- Two kinds, named "Bring it in" (FR "Je l'apporte") and "Collect from me"
  (FR "Venez le chercher"). Page/app text is in ONE language chosen by the
  existing language picker; only WhatsApp messages are bilingual.
- Where: website `customer.laawoldigital.com` (no account; name + WhatsApp
  number) and the Laawol app (signed-in customers also see their requests).
  Per-business link `laawoldigital.com/r/<slug>` (+ printable QR) opens the
  form with that business chosen.
- Flow: country first → businesses that ship there and accept requests →
  bring/collect → sender (name, WhatsApp) → receiver (name, phone) →
  pieces (kind, description, optional photos up to 5) → send.
- Bring it in: choose the business location (if several) and a planned day
  (a plan, not an appointment; any time in opening hours).
- Collect from me: pickup address, preferred day, time window
  (morning / afternoon / evening), optional note. The business sets the real
  time and any pickup fee in its estimate. Only businesses with "We pick
  up" on (with the areas they cover) offer it.
- A request goes ONLY to the chosen business.
- Which businesses appear: "Accept package requests" ON, destination
  country active, and opening hours set (bring) or "We pick up" ON (collect).

### Estimates
- Barrels: the business's per-barrel price for that destination is the
  estimate (no quote step needed, but staff may still edit it).
- Other pieces: staff write an estimate per piece in the business app or
  console. All staff with the Containers permission are alerted (push + bell).
- Lock: one person writes an estimate at a time ("Mariama is writing the
  estimate"); the lock expires after 15 minutes of inactivity or on send.
- History records who sent each estimate version.
- Estimates are editable any time. If the total goes UP after the customer
  confirmed, the request returns to "waiting for your confirmation" and the
  customer must confirm again; if it goes down, the customer is only told.
- The final price is set by staff at the counter (or at pickup); the
  estimate never binds the business.

### Confirmation
- New WhatsApp template (bilingual, UTILITY, URL button
  `https://customer.laawoldigital.com/e/{{1}}` with a request token):
  "your estimate is ready". The page shows pieces, prices, total, where to
  bring it / pickup time, phone, and a Confirm button (+ "No thanks").
- Reminder WhatsApp after 24 h unconfirmed (same template or a reminder
  template), once.
- Staff can confirm on the customer's behalf ("Customer agreed by phone",
  recorded in History with who).
- Confirmed requests appear in the Waiting list as **Expected**
  (bring: "planned Sat, Oct 24"; collect: "Tue morning, address").
- One WhatsApp reminder 3 days after the planned day if not received; the
  request **expires after 30 days**. Staff can cancel any time. Expired /
  cancelled / declined requests are never counted.

### Payment
- The customer pays at drop-off or when the business collects; staff record
  it on the line as today. No online payment in this flow.
- Exception: a business that keeps card booking for barrels (setting) lets
  the customer choose pay-now-by-card for barrels; those orders also land
  in the Waiting list as "Expected — paid online" (today's barrelOrders
  flow feeds the same list instead of its separate one).
- The tracking page shows final price, paid and balance.

### Photos
- Optional, up to 5 per piece (images only, compressed client-side, max
  ~1.5 MB each after compression), visible only to that business's staff,
  deleted 90 days after the line is ready for pickup or the request is
  cancelled/expired/declined.

### Received
- Staff tap "Received" on an Expected request: they confirm the final price
  per piece (prefilled from the estimate) and, for a collected request, the
  pickup fee in its own field (prefilled from the estimate), optionally
  record payment; this
  creates/updates the line with `receivedAt`, prints labels, and sends the
  bilingual "received" WhatsApp.

## 3. Business settings
- "Accept package requests" on/off.
- Opening hours per location (days + from/to; closed days).
- "We pick up" on/off + areas covered (free text or borough/city list).
- Card payment for barrels on/off (default off).
- Request link slug (auto from business name, unique, editable once).

## 4. Edge cases (must be handled and tested)
- Two staff estimate at once → second sees the lock; lock steals after 15
  min idle; sending re-checks the lock in a transaction.
- Customer confirms an estimate that was just changed → confirm applies
  only to the version shown (version id in the confirm link/request);
  a stale version shows "This estimate changed — see the new one".
- Customer confirms twice / after expiry / after cancel → idempotent; clear
  message on the page.
- Price goes up after confirm → back to awaiting confirmation; down → stays
  confirmed, customer told.
- Customer's WhatsApp number not on WhatsApp / message fails → request
  still visible to staff with "Customer not reachable on WhatsApp"; staff
  can call and confirm by phone.
- Business turns off "Accept requests" or deactivates the destination while
  requests are open → existing requests continue; no new ones.
- Business has no opening hours → not listed for "Bring it in".
- Spam / abuse: rate limit per phone and per IP (e.g. 5 requests/hour/phone),
  App Check, max 20 pieces per request, text length limits, photo type/size
  checks; unconfirmed requests expire.
- Phone numbers: E.164 via the shared country-code picker (sender usually
  +1, receiver the destination's code); the picker bug fix applies.
- Split line: payments and balance stay on the original line; cancelling a
  part; a part shipped while the original still waits; tracking page shows
  all parts; counts count pieces once.
- Line edited after receipt (pieces added/removed): counts follow current
  pieces; History records the change.
- Legacy lines without pieces[] everywhere (labels, counts, tracking page,
  WhatsApp "what").
- Request for a destination the business no longer ships to at estimate
  time → staff can decline with a reason.
- Time zones: planned days and reminders use the business's local time
  (America/New_York default); display dates month-first, 12-hour (US).
- Language: page language from the picker; WhatsApp always bilingual.
- Barrel price missing for a destination → treat barrel like other (needs
  estimate).
- Deleted business / staff → History keeps names.

## 5. Monthly volume
- Counted unit: **pieces** (all kinds), split barrels / packages (box +
  other) / cars, plus customer lines as a secondary number.
- A piece counts in the month its line was **received** (`receivedAt`,
  business time zone). Containers count in the month they **shipped**
  (`sailedAt`).
- Admin console: month picker, totals, per-business table (barrels,
  packages, cars, pieces, containers shipped, avg pieces/container),
  click a business → its containers that month with pieces by kind,
  12-month trend, CSV download.
- Each business console (and app summary) shows its own monthly numbers.
- Implementation: server-side callable(s) with count/aggregate queries or a
  per-business monthly counter doc maintained transactionally on
  receive/ship/edit (preferred for cost); new indexes as needed.

## 6. Build phases
1. Pieces on lines: model + read-compat, counter form (console + app),
   labels "1 of N", split across containers, `receivedAt`, WhatsApp "what"
   for pieces/parts, tracking page. **Built 2026-10-18** (branch
   `feat/pieces`; contract and fields in docs/WAITING_PACKAGES.md "Pieces"
   and "Split across containers"; pure rules `functions/line_pieces.js`
   with console and app mirrors over one shared case file). Not yet
   deployed.
2. Requests: business settings, customer request page + app, photos,
   estimates + lock + history, estimate template + confirm page + reminders
   + expiry, Expected in Waiting list + Received, request link + QR, card
   barrels into the Waiting list. **Built 2026-10-18** (branches
   `feat/requests` - server, customer website, business console - and
   `feat/requests-app`; API contract §8). Not yet deployed.
3. Monthly volume: counters + admin view + business view + CSV. **Built
   2026-10-18** (branch `feat/monthly-volume`; §9). Not yet deployed.

### Integration (release/1.0.17, 2026-10-18)
All three phases are merged on `release/1.0.17`. What the merge settled:
- **Received writes the counter's line.** `request_receive.js` builds the
  line with phase 1's writer (`containerLineRecord` in pieces mode →
  `piecesLineFields`) and the shared `lineReceiptFields` the counter uses
  too, so a received request and a counter registration holding the same
  pieces are the same document but for `source` / `requestId` (tests
  compare them field by field, print their labels "1 of N", split the
  received line, and recount the month). The line carries no
  `receivedAtMs` (the request document keeps its own).
- **Pickup fee (owner decision 2026-10-18).** A collected request's pickup
  fee is NOT spread into the piece prices: it is the line's own amount,
  `pickupFeeCents`, beside the pieces, and the bill reads "Barrel $90 · Box
  $40 · Pickup fee $20 · Total $150". The line total is pieces + fee
  (`lineTotalCents` in `line_pieces.js`, mirrored in the console and the
  app over the shared cases) wherever it is computed: the writer, edits,
  payments and their "below paid" checks, group money. Received opens the
  pieces on the estimate's own prices (`receivePrefillCents`) and a separate
  "Pickup fee" field on the estimate's fee (`receivePrefillPickupFeeCents`,
  collect only; none for bring-in) - the same rule and the same test
  numbers (15000 + 4500, fee 2501, total 22001) in all three suites. Only
  that line carries the field (`lineHasPickupFee`): counter lines, bring-in
  requests and split parts have none. A split leaves the fee on the root;
  an edit keeps it unless the line edit form (console and app, shown only
  for such a line) changes it; `setContainerLinePrice` spreads only what is
  above it and refuses a total below it (`price_below_pickup_fee`). The
  waiting list row and payment dialog, the Received total, the package view
  and the public tracking page (`payment.pickupFeeCents`) show it as its
  own row. Volume counts pieces only (a test pins that the fee changes
  none).
- **Received uses phase 1's pieces editor** in the console and the app:
  staff confirm prices, correct what a request piece is (kind, description,
  size), add pieces brought on top and drop ones that did not come (§8.6).
- **Requests read like lines.** Request cards and Expected rows say what a
  request holds with phase 1's summary (`pieceSummaryText` /
  `containerPiecesSummary`: "1 barrel, 1 box", "1 barrel, Flat-screen TV"),
  and the kind labels are phase 1's ("Baril" in French).
- **One French word per piece kind (1.0.17)**, on every surface (app,
  console, website, tracking, WhatsApp words): barrel **baril**, box
  **carton**, other **autre** (counted as "article(s)"), and a piece in
  general **colis** ("Colis 1", "Ajouter un autre colis", "3 colis"). French
  money reads "190,00 $" (`moneyText(cents, "fr")` on the web,
  `formatLotCents` in the app's French).
- **Android app links** claim `/e/` and `/r/` on customer.laawoldigital.com
  beside `/t/` and `/i/` (iOS already did).
- **Instance budget.** 309 functions reserve 995 of the 1,000 CPUs the
  scaling contract allows: request settings, the request QR, the hourly
  request sweep and the admin volume view run on one instance each.
- Card barrel orders still show both in the Barrels tab and as Expected in
  the Waiting list (§2 Payment); left as is on purpose.

## 7. Addenda (2026-10-18, after the screens were approved)

Where this section and the sections above disagree, the sections above win
(cars are their own line kind; lock 15 min; ≤20 pieces; photos ≤5 per piece).

### Line fields (phase 1)
- `pieces[] {id, kind: barrel|box|other, description, sizeIn?: {l,w,h}, priceCents|null}`;
  cars keep `kind: car` lines with one implicit piece.
- Denormalized counts for cheap counting: `pieceCount`, `barrelPieces`,
  `packagePieces` (box + other), `carPieces`.
- `source: counter | request | card_order`, `requestId`, `receivedAt`.
- `pickupFeeCents` (int >= 0): only on the line received from a collected
  request; inside `priceCents` (= pieces + fee), never in the piece prices;
  stays on the root when the line is split.
- Split groups: `rootLineId` (root: its own id), `partIndex` (root 1).
  Payments stay on the ROOT line; paid/balance are shown for the whole group.
  A part can be split again (`-3`…); moving a part back to waiting never
  re-merges. Container tallies count the pieces actually in that container.

### Request document (`packageRequests/{id}`, server-only writes)
`businessId`, `code` (R-XXXXX, unique), `token` (≥128-bit; the `/e/<token>`
link — never the code alone), `handoff: bring_in|collect`, `locationId` +
`plannedDate` | `pickup {address, date, window, note}`,
`sender {name, phoneE164, uid?}`, `receiver {name, phoneE164}`,
`destinationCountryId`, `pieces[] {id, kind, description, sizeIn?, photoPaths[], estimateCents|null}`,
`status: new | estimate_sent | confirmed | received | declined | customer_declined | cancelled | expired`,
`estimate {version, totalCents, pieces[{id,cents}], pickupFeeCents?, note, sentByUid, sentByName, sentAt}`,
`estimateHistory[]`, `confirmedVersion`, `confirmedAt`,
`confirmedVia: link | staff_phone | card`, `lock {uid, name, until}`,
`reminders {estimate24hAt?, dropoff3dAt?}`, `expiresAt`, `lineId`,
`payment {timing: at_handoff | card, paidCents?}`, `language`,
`idempotencyKey` (same key within 10 min returns the first request),
`declineReason`, `createdAt`, `updatedAt`.

### Timers
- Unconfirmed estimate: one reminder at 24 h; expires 14 days after the last
  version was sent.
- Never estimated (`new`): staff alert at 3 days; expires at 30 days.
- Confirmed bring_in: one drop-off reminder 3 days after `plannedDate`;
  expires 30 days after `plannedDate` (or confirmation, whichever later).
- Collect: no customer reminder (the business owes the pickup).
- Decline/cancel: reason required; no WhatsApp (no template) — shown on the
  `/e/` page and in the app.
- Card barrel orders: Stripe refund/cancel → request `cancelled`.
- Anonymous web requests are not merged into an app account by phone.
- `requestSlug`: unique, `[a-z0-9-]{3,40}`.

### WhatsApp templates (submitted 2026-10-18, pending review)
- `package_estimate_2lang`: 1 name, 2 business, 3 total EN, 4 pieces EN,
  5 destination EN, 6 business, 7 total FR, 8 pieces FR, 9 destination FR,
  10 request code; button `https://customer.laawoldigital.com/e/{{1}}`
  (token). Used for the first estimate, every new version, and the 24 h
  reminder.
- `package_dropoff_reminder_2lang`: 1 name, 2 business, 3 pieces EN,
  4 hours EN, 5 business, 6 pieces FR, 7 hours FR, 8 request code; button
  `/e/{{1}}`.
- `package_request_received_2lang` (2026-11-07, written, **not
  submitted**; `~/laawol-deploy-logs/create_request_received_template.py`):
  "We got your request". 1 name, 2 business, 3 pieces EN, 4 destination EN,
  5 business, 6 pieces FR, 7 destination FR, 8 request code; button
  `https://customer.laawoldigital.com/e/{{1}}` (token, the same link as the
  estimate). Utility, language `en`:

  ```
  Hello / Bonjour {{1}} 👋

  *ENGLISH*
  {{2}} received your request to ship {{3}} to {{4}}. They will send you the price and the next step soon. Tap the button to follow your request.

  —————
  *FRANÇAIS*
  {{5}} a bien reçu votre demande d'envoi de {{6}} vers {{7}}. Ils vous enverront bientôt le prix et la suite à donner. Appuyez sur le bouton pour suivre votre demande.

  🔎 Request / Demande : {{8}}

  Thank you. / Merci.
  ```

  Button text `Follow · Suivre`. Queued by `createPackageRequest` (so the web
  form, the app and the WhatsApp Flow alike) when the request is created
  with **no estimate** (`status: new`): row `req_{requestId}_request_received`
  (a fixed id: one per request, never twice), `update: "request_received"`.
  A request created `estimate_sent` (automatic barrel estimate: its estimate
  message already tells them) or already `confirmed` in the price-list form
  (they saw and agreed the price) gets none. It waits for its template
  (`waiting_for_template`) like the others, STOP is honoured, and a row whose
  request has an estimate (or has closed) by the time it is sent is marked
  `skipped` instead (`requestMessageSkipReason`): "the price will come" is
  stale by then.
- Sends wait (waiting_for_template on Meta 132001) until approved.

## 8. API contract (phase 2)

The contract every client (customer website, business console, Flutter app)
builds against. Server: `my_flutter_app/functions` — pure rules in
`package_requests.js`, the line the "Received" tap writes in
`request_receive.js`, callables and the sweep in `index.js`. If this section
and the code disagree, the code is wrong: fix it, or change both together.

### 8.1 Conventions

- Every callable is an `onCall` with `{enforceAppCheck, cors: true,
  invoker: "public"}` (App Check enforced in production; the emulator skips
  it). `listPackageRequestOptions`, `getPackageRequestByToken`,
  `confirmPackageEstimate` and `declinePackageEstimate` need no sign-in (the
  token is the capability; they are rate-limited per address). Every other
  callable needs a signed-in caller (`unauthenticated` otherwise); a web
  customer with no account signs in **anonymously** before uploading photos
  and submitting (`signInAnonymously`), exactly as guest checkout does.
- Money is US dollars in **whole cents** (int). Dates a person picks are
  `"YYYY-MM-DD"` strings in the **business's time zone**
  (`America/New_York` unless the business's settings say otherwise).
  Timestamps in callable responses are ISO-8601 strings; in Firestore they
  are Timestamps.
- Phones are E.164 (`^\+[1-9]\d{7,14}$`), entered with the shared country
  picker (`customer-phone-field.tsx` / `country_phone_field.dart`).
- Refusals are `HttpsError`s with an English `message` and
  `details.reason` (one code). Validation failures are `invalid-argument`
  with `details.reasons: string[]` (every problem at once) and
  `details.reason` = the first one. Clients map the code to their own copy
  (both languages); never show `message` raw to a French reader.
- Staff callables take `{businessId, requestId, ...}` and need the
  **containers** section (`requireBusinessPermission`; owners and admins
  hold every section). `permission-denied` otherwise; a request of another
  business is `not-found` `request_not_found`.

### 8.2 Statuses

| status | meaning | open? |
| --- | --- | --- |
| `new` | sent by the customer, no estimate yet (some piece has no price) | yes |
| `estimate_sent` | an estimate version is waiting for the customer | yes |
| `confirmed` | the customer (or staff by phone, or a card payment) agreed: **Expected** in the Waiting list | yes |
| `received` | staff tapped Received; `lineId` names the `containerLines` line | no |
| `declined` | the business declined (`declineReason`) | no |
| `customer_declined` | the customer said "No thanks" | no |
| `cancelled` | staff cancelled (`declineReason`), or the card order was refunded/cancelled | no |
| `expired` | a timer ran out (§7 Timers) | no |

A request whose pieces are **all barrels with a barrel price** for the
destination is created already `estimate_sent` with an automatic version 1
(`estimate.auto: true`, `sentByName: ""`), and its estimate WhatsApp is
queued at once. Any other request is created `new` and the customer gets
"We got your request" (`package_request_received_2lang`, §7) at once. A barrel with no price for the destination is a piece that
needs an estimate (`estimateCents: null`).

### 8.3 Firestore

`packageRequests/{requestId}` — **server writes only** (`allow write: if
false`). Read by: the business's people with the containers section
(`canManageBusinessSection(uid, businessId, 'containers')`, so a staff query
must filter `where businessId == b`), platform admins, and the signed-in
customer who sent it (`sender.uid == auth.uid`; anonymous web senders have
no `sender.uid` and read through `getPackageRequestByToken`). Fields:

| field | type | notes |
| --- | --- | --- |
| `businessId`, `businessName` | string | name is a snapshot for lists |
| `code` | string | `R-XXXXX` (5 of `23456789BCDFGHJKMNPQRSTVWXYZ`), unique |
| `token` | string | 43-char base64url (256 bits); the `/e/<token>` link |
| `handoff` | `bring_in` \| `collect` | |
| `locationId`, `location` | string, `{id, label, address}` | bring_in only; snapshot of the drop-off |
| `plannedDate` | `"YYYY-MM-DD"` \| `""` | bring_in only |
| `pickup` | `{address, date, window, note}` \| null | collect only; `window`: `morning` \| `afternoon` \| `evening` |
| `sender` | `{name, phoneE164, uid?}` | `uid` only for a non-anonymous caller |
| `receiver` | `{name, phoneE164}` | |
| `submittedByUid` | string | the session that sent it (owner of its photo uploads) |
| `destinationCountryId`, `destinationCountryName` | string | |
| `pieces[]` | `{id, kind, description, sizeIn, photoPaths[], estimateCents}` | `id` `p1`…`p20`; `kind` `barrel` \| `box` \| `other`; `sizeIn` `{l,w,h}` inches or null; `estimateCents` int \| null (prefill: barrel price) |
| `pieceCount`, `barrelPieces`, `packagePieces` | int | box + other = packages |
| `status` | §8.2 | |
| `estimate` | `{version, totalCents, pieces[{id,cents}], pickupFeeCents, pickupSchedule, note, sentByUid, sentByName, sentAt, sentAtMs, auto}` \| null | latest version; `pickupSchedule` `{date, window}` \| null (collect) |
| `estimateHistory[]` | same shape | every version ever sent, oldest first |
| `confirmedVersion`, `confirmedAt`, `confirmedVia` | int \| null, Timestamp \| null, `link` \| `staff_phone` \| `card` \| "" | |
| `confirmedTotalCents` | int \| null | total of the confirmed version |
| `priceDropped` | bool | a version at or below the confirmed total was sent after confirmation (request stayed confirmed; the `/e/` page says so) |
| `lock` | `{uid, name, untilMs}` \| null | estimate lock; live while `untilMs > now` |
| `reminders` | `{estimate24hAt?, dropoff3dAt?, staffAlert3dAt?}` | each sent at most once |
| `expiresAt` | Timestamp \| null | when an open request expires (§7 Timers) |
| `nextAction`, `nextActionAt` | string, Timestamp \| null | server timer bookkeeping (ignore in clients) |
| `lineId`, `trackingCode`, `receivedAt` | string, string, Timestamp | set by Received |
| `payment` | `{timing: at_handoff \| card, paidCents}` | card = paid online (card barrel order) |
| `cardOrder` | `{orderId, shipmentId}` \| null | card barrel orders only |
| `language` | `en` \| `fr` | the page language the customer used |
| `customerLanguage` | `en` \| `fr` | what staff are told ("Writes in French"): `language`, or `fr` when what the customer typed is French on an English page (`customer_language.js`). Only a label: messages to the customer follow `language` |
| `idempotencyKey` | string | |
| `declineReason` | string | decline / cancel / customer's "No thanks" note |
| `whatsapp` | `{update, status, error, atMs}` \| null | the last request message's state (`containerUpdates` statuses) |
| `whatsappUnreachable` | bool | the last request message failed for good: show "Customer not reachable on WhatsApp" |
| `history[]` | `{atMs, action, byUid, byName, version?, totalCents?, reason?, piecesAdded?, piecesRemoved?}` | newest last, capped at 100; `action`: `submitted`, `estimate_sent`, `confirmed_link`, `confirmed_phone`, `confirmed_card`, `customer_declined`, `declined`, `cancelled`, `expired`, `pieces_changed`, `received`, `lock_taken_over`, `reminder_sent` |
| `closedAt` | Timestamp \| null | when it left the open statuses |
| `createdAtMs`, `confirmedAtMs`, `receivedAtMs`, `closedAtMs`, `expiresAtMs` | int | epoch ms twins of the Timestamps (0 when unset), so pure code and clients can compare without a Timestamp |
| `timeZone` | string | the business's zone when the request was sent |
| `photosDeletedAt` | Timestamp \| null | |
| `createdAt`, `updatedAt` | Timestamp | |

Queries the clients run (indexes in `firestore.indexes.json`):
- Console/app Requests and Expected: `packageRequests where businessId == b and status in ["new","estimate_sent","confirmed"] orderBy createdAt desc` (index `businessId, status, createdAt desc`).
- App "My requests": `packageRequests where sender.uid == uid orderBy createdAt desc` (index `sender.uid, createdAt desc`).

Business settings live on `businesses/{id}` (already server-write only;
read by the business's people) and are written only by
`setPackageRequestSettings`:

| field | type |
| --- | --- |
| `requestSlug` | string, `[a-z0-9-]{3,40}`, unique (claim doc `packageRequestSlugs/{slug}` = `{businessId}`) |
| `requestSlugEdits` | int, 0 or 1 (the owner may change the slug once) |
| `packageRequestSettings.acceptRequests` | bool |
| `packageRequestSettings.openingHours` | `{[locationId]: {mon..sun: {open: bool, from: "HH:MM", to: "HH:MM"}}}`; location ids are active `officeLocations` ids, or `default` for the headquarters address when the business has none |
| `packageRequestSettings.pickup` | `{enabled: bool, areas: string}` (areas ≤ 300 chars, required when enabled) |
| `packageRequestSettings.cardBarrelBooking` | bool, default false |
| `packageRequestSettings.timeZone` | IANA zone, default `America/New_York` |

Server-only bookkeeping (no client access): `packageRequestSlugs/{slug}`,
`packageRequestCodes/{code}`, `packageRequestKeys/{hash}` (idempotency).

WhatsApp rows for requests use the existing queue,
`containerUpdates/req_{requestId}_{update}`, with `requestId`, `lineId: ""`,
`role: "sender"`, `update` = `request_received` | `estimate_v{n}` |
`estimate_reminder` | `dropoff_reminder`, and the same statuses (`queued` → `sent`,
`waiting_for_whatsapp`, `waiting_for_template` until Meta approves, …).
Readable by the business's people as today.

### 8.4 Storage (photos)

Path: `packageRequestPhotos/{businessId}/{uploaderUid}/{fileId}` where
`fileId` is `[A-Za-z0-9_-]{8,64}` plus `.jpg`/`.jpeg`/`.png`/`.webp`.
- **Upload** (before submitting): the customer's own session — an anonymous
  one on the website, the account on the app — uploads each compressed
  image (≤ 1.5 MB target; the rule refuses ≥ 2 MB; `image/jpeg`,
  `image/png` or `image/webp` only) to its own `uploaderUid` folder.
  `create` only (no overwrite, no delete).
- **Submit** passes the paths per piece (`photoPaths`, ≤ 5 per piece). The
  server refuses (`photo_invalid`) a path outside
  `packageRequestPhotos/{businessId}/{callerUid}/`, a missing file, or a
  wrong type/size, then tags each file with `metadata.requestId`.
- **Read**: the uploader, the business's owner and staff with the
  containers section (token claims), operations admins.
- **Deleted** by the server 90 days after the line is ready for pickup, or
  after the request was declined / customer-declined / cancelled / expired.

### 8.5 Customer callables

#### `listPackageRequestOptions`
`{slug?: string}` → `{business: Business | null, options: Option[]}`.
Without `slug`: every eligible business × destination. With `slug`: only
that business (`business` filled for the preselected header; `not-found`
`business_not_found` for an unknown slug; a business that stopped accepting
returns `business` with `options: []` and `business.acceptRequests: false`).
Eligible: business `approved`, `acceptRequests` on, destination
`isActive == true`, and at least one handoff available.
```
Business = {businessId, name, phone, profileImageUrl, slug, acceptRequests}
Option = {businessId, businessName, businessPhone, profileImageUrl, slug,
  country: {id, name},
  barrelPriceCents: int | null,          // null: barrels need an estimate
  cardBarrelBooking: bool,               // offer "pay now by card" (barrels only)
  bringIn: {available: bool, locations: [{id, label, address,
    hours: {mon..sun: {open, from, to}}}]},   // only locations with hours
  collect: {available: bool, areas: string},
  timeZone: string}
```

#### `submitPackageRequest`
```
{businessId, destinationCountryId, handoff: "bring_in"|"collect",
 locationId?, plannedDate?,                       // bring_in
 pickup?: {address, date, window, note?},         // collect
 sender: {name, phoneE164}, receiver: {name, phoneE164},
 pieces: [{kind: "barrel"|"box"|"other", description?, sizeIn?: {l,w,h},
           photoPaths?: string[]}],               // 1..20
 language: "en"|"fr", idempotencyKey: string}     // key: 8..80 [A-Za-z0-9_-]
```
→ `{success, requestId, code, token, status, totalCents | null, replayed}`.
The same `idempotencyKey` from the same session within 10 minutes returns
the first request (`replayed: true`) and writes nothing. Limits: 5 requests
per hour per sender phone, 20 per hour per address (IP), App Check.
Refusals:
- `failed-precondition`: `business_unavailable` (missing / not approved),
  `requests_off`, `destination_unavailable`, `bring_in_unavailable` (no
  location with hours), `collect_unavailable`.
- `invalid-argument` (`details.reasons`): `handoff_invalid`,
  `location_invalid`, `planned_date_invalid` (not today..+60 days in the
  business's zone), `planned_day_closed` (the location is closed that
  weekday), `pickup_address_required`, `pickup_date_invalid`,
  `pickup_window_invalid`, `sender_name_required`, `sender_phone_invalid`,
  `receiver_name_required`, `receiver_phone_invalid`, `pieces_required`,
  `too_many_pieces` (> 20), `piece_kind_invalid`,
  `piece_description_required` (box/other), `text_too_long` (name 80,
  description 120, address 200, note 300), `size_invalid` (0 < n ≤ 600, all
  three or none), `too_many_photos` (> 5 per piece), `photo_invalid`,
  `language_invalid`, `idempotency_key_invalid`.
- `resource-exhausted` `rate_limited`.

#### `getPackageRequestByToken`
`{token}` → `{request: PublicRequest}`; `not-found` `request_not_found`.
Rate-limited per address. The projection holds no phone numbers of the
customer:
```
PublicRequest = {id, code, status, handoff, language,
  business: {id, name, phone},
  destination: {id, name},
  location: {id, label, address, hours} | null, plannedDate,
  pickup: {address, date, window, note} | null,
  sender: {name}, receiver: {name},
  pieces: [{id, kind, description, sizeIn, photoCount}],
  estimate: {version, totalCents, pieces: [{id, cents}], pickupFeeCents,
    pickupSchedule, note, sentAt} | null,
  confirmedVersion, confirmedAt, confirmedVia, priceDropped,
  declineReason, expiresAt,
  payment: {timing, paidCents}, trackingCode, receivedAt, timeZone}
```
Page states: `estimate_sent` (Confirm / No thanks), `new` (waiting for the
estimate), `confirmed` (+ `priceDropped` info), `received` (tracking code
link `/t/<code>`), `declined` / `cancelled` (+ reason), `customer_declined`,
`expired`.

#### `confirmPackageEstimate`
`{token, version: int}` → `{success, status: "confirmed", confirmedVersion,
alreadyConfirmed: bool}`. `version` is the version the page showed.
- Already `confirmed` → success with `alreadyConfirmed: true` (nothing is
  written).
- `estimate_sent` and `version != estimate.version` → `failed-precondition`
  `estimate_changed` with `details.currentVersion` ("This estimate changed —
  see the new one").
- `new` (nothing to confirm) → `failed-precondition` `estimate_missing`.
- Closed → `failed-precondition` `request_closed` with `details.status`.

#### `declinePackageEstimate`
`{token, reason?}` (reason ≤ 300) → `{success, status: "customer_declined"}`.
Open requests only (`request_closed` otherwise; idempotent when already
`customer_declined`). Card-paid requests: `card_order` (cancel the card
order instead).

`confirmPackageEstimate` also takes `action: "send_less"` (the customer
sends fewer items than a discount "for everything" covered): see
`docs/DISCOUNT_FOR_EVERYTHING.md`.

Accepting the price is also what gives the business the customer's number
on a request found on Laawol: see `docs/REQUEST_CONTACT.md`. Until then
`sender.phoneE164` and `receiver.phoneE164` are empty and the request has
`contactSealed: true`; `confirmPackageRequestByPhone` answers
`contact_hidden`.

### 8.6 Business callables

#### `setPackageRequestSettings` (owner or admin only)
`{businessId, acceptRequests: bool, openingHours, pickup: {enabled, areas},
cardBarrelBooking: bool, requestSlug?: string}` → `{success, requestSlug,
requestLink, settings}`. The slug is assigned from the business name on the
first save when none exists; sending a different `requestSlug` changes it
once. `permission-denied` for staff. Reasons (`invalid-argument` unless
noted): `slug_invalid`, `slug_taken` (`already-exists`), `slug_locked`
(`failed-precondition`, already changed once), `hours_invalid`,
`location_unknown`, `pickup_areas_required`, `text_too_long`.
Turning `acceptRequests` off (or deactivating a destination) never touches
open requests: they continue; only new submissions are refused.
`requestLink` = `https://laawoldigital.com/r/<slug>` (redirects to
`https://customer.laawoldigital.com/r/<slug>`).

#### `getPackageRequestLinkQr`
`{businessId}` → `{url, pngDataUrl}` (a 1024 px PNG QR of the link). Needs
the containers section. `failed-precondition` `slug_missing` before the
first settings save.

#### `startPackageEstimate`
`{businessId, requestId, takeover?: bool}` → `{success, lock: {uid, name,
untilMs}, version}` (current estimate version, 0 when none). Takes or
extends the lock for 15 minutes; call again (heartbeat, e.g. every 5
minutes while the editor is open) to keep it. Another person's live lock:
`failed-precondition` `estimate_locked` with `details.lockedByName`,
`details.untilMs`. An expired lock (15 minutes idle) is simply taken, and
the takeover is recorded in History. Closed requests: `request_closed`;
card-paid: `card_order`.

#### `releasePackageEstimate`
`{businessId, requestId}` → `{success}`. Drops the caller's own lock (no-op
otherwise).

#### `sendPackageEstimate`
`{businessId, requestId, baseVersion: int, pieces: [{id, cents: int}],
pickupFeeCents?: int, pickupSchedule?: {date, window}, note?: string}` →
`{success, version, status, totalCents, reconfirmRequired, priceDropped}`.
One transaction: nobody else may hold a live lock (`estimate_locked`);
`baseVersion` must equal the current version (`estimate_stale`,
`details.currentVersion`); status must be open and not card-paid
(`request_closed`, `card_order`). Every piece needs a price
(`estimate_piece_missing`; unknown ids `estimate_piece_unknown`; cents 0 ..
10,000,000 `amount_invalid`; `pickup_fee_invalid` (collect only);
`pickup_schedule_invalid`; note ≤ 300 `text_too_long`). Writes version + 1,
appends `estimateHistory` and History, releases the lock, and queues
`package_estimate_2lang`. Status after: `estimate_sent`, except a
`confirmed` request whose new total is **≤ the confirmed total** stays
`confirmed` (`priceDropped: true`; the message still goes so the customer
is told); a higher total sends it back to `estimate_sent`
(`reconfirmRequired: true`).

#### `confirmPackageRequestByPhone`
`{businessId, requestId, version: int}` → `{success, status: "confirmed",
alreadyConfirmed}`. "Customer agreed by phone": `estimate_sent` with
`version == estimate.version` (`estimate_changed` otherwise,
`estimate_missing` for `new`). `confirmedVia: "staff_phone"`, History names
who.

#### `declinePackageRequest` / `cancelPackageRequest`
`{businessId, requestId, reason}` (1..300 chars, `reason_required`) →
`{success, status}`. Decline: `new` / `estimate_sent` → `declined`
(`request_closed` for others). Cancel: any open status → `cancelled`.
Card-paid requests: `card_order` (refund the barrel order instead; that
cancels the request). No WhatsApp; the reason shows on the `/e/` page and
in the app.

#### `receivePackageRequest`
`{businessId, requestId, pieces: [{id, priceCents?: int | null} |
{kind, description?, priceCents: int | null}], payOnArrival?: bool,
payment?: {amountCents, method, receivedByStaffId, note?}}` → `{success,
lineId, trackingCode, paidCents, paymentId, alreadyReceived}`. Any open
status (a customer may walk in before confirming).
`pieces` is the load as it arrived: the request's pieces by `id` (a missing
`priceCents` keeps the prefilled price; `kind`, `description` and `sizeIn`
may be sent to correct what the piece turned out to be, else the
request's are kept), pieces brought on top without an id (`{kind:
barrel|box|other, description, sizeIn?, priceCents}`; the server gives
them the next ids, `p3`, `p4`, …), and request pieces left out did not come.
An absent or empty `pieces` keeps every request piece at its prefilled
price. The prefill is the estimate's price per piece (`receivePrefillCents`;
clients open the form on the same numbers). `pickupFeeCents?: int` (collect
only) is the line's own pickup fee, beside the pieces and never spread into
them (owner decision 2026-10-18): absent keeps the estimate's fee
(`receivePrefillPickupFeeCents`); whole cents >= 0, else
`pickup_fee_invalid`; a bring-in request takes none (any fee above 0 is
`pickup_fee_invalid`). At
least one piece, at most 20. Refusals: `estimate_piece_unknown` (an id not
on the request, or twice), `price_invalid`, `piece_kind_invalid`,
`piece_description_required`, `text_too_long`, `size_invalid`,
`too_many_pieces`, `price_required`. Any change is written to History as `pieces_changed`
with `piecesAdded` / `piecesRemoved`, before the `received` entry. One transaction creates ONE `containerLines` line, waiting
(`containerId: ""`, `containerStatus: "waiting"`), with the counter's
fields plus `pieces[] {id, kind, description, sizeIn, priceCents}`,
`pieceCount`, `barrelPieces`, `packagePieces`, `carPieces: 0`,
`source: "request"` (`"card_order"` for card-paid), `requestId`,
`receivedAt`, `rootLineId` = its own id, `partIndex: 1`, and for a
collected request `pickupFeeCents` (0 allowed; bring-in lines have no such
field); `priceCents` = sum of the piece prices + `pickupFeeCents` (null when
no piece is priced; `price_required` when some but not all are); an
optional payment is judged against that total; summary `kind` `barrels` when every piece is a barrel,
else `other`, `quantity` = piece count, `description` phase 1's
("Barrel, Clothes, TV"). Built by the counter's own writer
(`containerLineRecord` + `lineReceiptFields`), so it is the same document
as a counter line with those pieces. The optional payment follows
`addWaitingPackage`'s rules and reasons. A card-paid request records its
online payment as a `containerLinePayments` row (`method: "other"`, note
"Paid online by card") and cannot also take `payment`. A second tap returns
the same line (`alreadyReceived: true`). Then the bilingual `received`
WhatsApp is queued for sender and receiver as for any new package (the
sender's carries the package receipt PDF: docs/WHATSAPP_CONTAINER_UPDATES.md
"Package receipt for the sender").

### 8.7 Notifications (bell + push)

To the business owner (`ownerUid`) and every staff member of the business
with the containers section, through `sendPreferenceNotification`
(`preferenceKey: "businessActivity"`, push + inbox, no email/SMS):
`users/{uid}/notifications/{id}` = `{title, body, read: false, createdAt,
data}` with
```
data = {type: "package_request", event, requestId, businessId, code,
        relatedCollection: "packageRequests", relatedId: requestId}
event = "new" | "confirmed" | "customer_declined" | "stale_new" | "card_paid"
```
Title/body in the recipient's language (`recipientLanguage`). A tap opens
the Requests view (console: Containers → Requests) on that request.

### 8.8 Links and pages

- `https://laawoldigital.com/r/<slug>` → 302 to
  `https://customer.laawoldigital.com/r/<slug>` (public_site/.htaccess).
  The customer host rewrites `/r/<slug>` to `/?service=package-request&r=<slug>`
  and `/e/<token>` to `/?service=package-estimate&t=<token>`
  (admin_web/public/.htaccess, like `/t/`), and the iOS app claims `/e/*`
  and `/r/*` (admin_web/public/.well-known/apple-app-site-association).
- `https://customer.laawoldigital.com/r/<slug>`: the request form with that
  business chosen (also `?service=package-request&r=<slug>`).
- `https://customer.laawoldigital.com/?service=package-request`: the form
  from the country step.
- `https://customer.laawoldigital.com/e/<token>`: the estimate page (also
  `?service=package-estimate&t=<token>`); the WhatsApp button's URL.
- The web router reads both the path forms and the query forms; the
  not-found page also forwards `/r/<slug>` and `/e/<token>` to the query
  forms, for a host without the rewrite.
- Clients read the estimate page's data (business phone, opening hours of
  the drop-off location) through `getPackageRequestByToken`: the request
  document itself carries neither.

### 8.9 Scheduled work

`sweepPackageRequests` (every 60 minutes, America/New_York) processes
requests whose `nextActionAt` has passed (ordered, paged, under a deadline):
the 24 h estimate reminder (once), expiry 14 days after the last version,
the 3-day staff alert for `new` (once), expiry 30 days after creation for
`new`, the drop-off reminder (`package_dropoff_reminder_2lang`, bring_in,
3 days after `plannedDate` in the business zone, once), expiry of
`confirmed` 30 days after `plannedDate` / pickup date or confirmation,
whichever is later (card-paid requests do not expire), and photo deletion
(§8.4). Expiry writes `status: "expired"`, `closedAt`, History.

### 8.10 Card barrel orders

For a business with `cardBarrelBooking` on, the customer may pay barrels by
card through the existing barrel order (`createBarrelOrderPaymentIntent`).
When a `barrelShipments` record of that business becomes paid
(`paymentStatus` → `succeeded`), the server creates
`packageRequests/card_{shipmentId}`: `status: "confirmed"`,
`confirmedVia: "card"`, `payment {timing: "card", paidCents}`, the barrels
as pieces priced at the paid unit price, `cardOrder {orderId, shipmentId}`
— it shows in Expected as "Paid online". When that shipment is cancelled or
refunded (`status` or `paymentStatus` `cancelled`/`refunded`), the request
(if still open) becomes `cancelled`.

## 9. Monthly volume — as built (phase 3, branch feat/monthly-volume)

Pure rules: `functions/volume_counts.js` (unit tests
`test/volume-counts.test.js`); Firestore glue: `functions/volume_rollup.js`
(emulator tests `test/volume-callables.test.js`, `npm run test:volume`).

### What counts
- **Pieces** of a line: `barrelPieces` / `packagePieces` / `carPieces` when
  present, else `pieces[]` (barrel → barrel, box/other → package), else the
  legacy reading (`car` → 1 car, `barrels` → `quantity` barrels, anything
  else → `quantity` packages, at least 1). A `car` line is always 1 car piece.
- **Month of a line**: `receivedAt` in America/New_York; legacy lines (no
  `receivedAt`) use `createdAt`; a split part with no `receivedAt` inherits
  its root's (`rootLineId`). Oct 31 11:30 PM New York is October.
- **Customer lines**: root lines (`rootLineId` empty or its own id) that are
  not the business's own stock (`ownerKind: "stock"`).
- **Containers**: count in the New York month of `sailedAt` while `status`
  is `shipped` or `arrived`. What one carried = the pieces of the lines whose
  `containerId` is that container, whenever they were received.

### Rollup document — `volumeMonthly/{businessId}_{yyyy-mm}` (server-only)
`businessId`, `month`, `timeZone`, `pieces`, `barrels`, `packages`, `cars`,
`lineCount`, `customerLines`, `containersShipped`, `containerPieces`,
`avgPerContainer` (null when nothing sailed),
`containers[] {id, number, destination, destinationCountryId, status,
sailedAtMs, lineCount, pieces, barrels, packages, cars}` (first 200 by
sailing date; `containersTruncated` when more), `complete` (false if a read
hit its deadline), `requestSeq`, `computedAtMs`, `updatedAt`. Rules deny
every client read and write.

### How it stays right
- `rollupVolumeOnLineWrite` (`containerLines/{lineId}`) and
  `rollupVolumeOnContainerWrite` (`containers/{containerId}`), maxInstances 2,
  work out which months a write touched (`lineWriteTargets`,
  `containerWriteTargets`) and **recount** each month from the records:
  lines by `receivedAt` range + by `createdAt` range (only those without
  `receivedAt`) + split parts of the month's roots, deduped by id; containers
  by `sailedAt` range; each sailed container's lines by `containerId`.
  Writes that change nothing counted (payments, contacts, a status catching
  up on lines) recount nothing.
- Recounts are idempotent. A turn number (`requestSeq`) claimed before
  reading means only the latest recount of a month writes; triggers wait
  1.5 s after claiming and step aside for a newer turn, so a burst (fifty
  lines assigned at once) costs one recount.
- Indexes: `containerLines (businessId, receivedAt)`,
  `containerLines (businessId, createdAt)`, `containers (businessId, sailedAt)`.
  `receivedAt` and `sailedAt` must be Firestore Timestamps for the range
  queries to find them.

### Callables
- `getPlatformVolume {month}` — finance capability or Finance view. Totals,
  per-business rows (current business name, else the id), the previous
  month's pieces and % change (null when the previous month is 0), and a
  12-month pieces trend (aggregate sums over the rollups only).
- `getBusinessVolume {businessId, month}` — the owner, staff holding
  `containers`, or a finance admin. Tiles + the container list.
- `rebuildVolumeMonths {fromMonth, toMonth, businessId?,
  startAfterBusinessId?}` — finance managers; up to 24 months; without a
  business, 50 businesses per call (`nextBusinessId` resumes; `done`). Run
  once after deploy for history: the admin Volume page's "Recount the last
  12 months" does it.

### Screens
- Admin console → Volume (opens with Finance access): month picker, four
  tiles, By business table → side panel of that business's containers, the
  12-month bars, CSV (one row per business + totals, built in the browser).
- Business console → Volume (owner + `containers` staff, shipping services):
  three tiles and the containers shipped that month.
- App → Containers: a "This month" card (pieces received, containers shipped).

## Form clarity in the app (1.0.41)

The Flutter request form follows the website's form-clarity rules: no count of businesses anywhere a customer sees (checkmarks, not numbers; five rows then "Show more"), one payment sentence (`pfcPaymentNote`), a trust line above Send, "Step N of M" progress from the real path, a device-only draft (7 days, never photos, `laawol.pkr.draft.v1.<uid>.<slug>`), and the "Add a photo first?" sheet. Pure logic lives in `lib/services/package_form_clarity.dart`, `package_request_draft.dart` and `car_form_lists.dart`.

Payload fields the app sends beyond the older contract: top-level `photoLater: true` on both `submitPackageRequest` payloads (single and `ask: true`) when the customer picks "Send now, add the photo later" (the server stores `photoAsk.source = "customer"`), and car `make` / `model` as trimmed free text of 1 to 40 characters when the customer picks "Other (type it)". A national leading 0 is dropped once a calling code is chosen (not for +1, +39, +378).

## 10. Ask for a photo

The business can ask the customer for a photo of the pieces that have none,
while the request waits for its price. Server + website only (the Flutter
app does not show it yet; an old app keeps working because no status is
added).

**Data.** No new status. The request gets
`photoAsk: {askedAtMs, askedByUid, askedByName, note, pieceIds, count,
doneAtMs | null}`. "Waiting for photo" is derived, never stored: `photoAsk`
exists, `doneAtMs` is empty, status is `new`. History gets `photo_asked` and,
per photo, `photo_added_by_customer`. `publicRequestView` exposes only
`photoAsk: {note, pieceIds, done, askedAt}` (open requests). All writes are
server-side (admin SDK); `firestore.rules` and `storage.rules` are untouched
(request writes are `allow write: if false`; staff already read
`packageRequestPhotos/{businessId}/**` through `canReadBusinessContainers`).

**Callables** (pure rules in `package_requests.js`: `photoAskDecision`,
`addPhotoDecision`, `cleanPhotoUpload`):

- `askPackageRequestPhoto` (staff, containers section, same checks as
  `startPackageEstimate`): `{businessId, requestId, pieceIds?, note?}`.
  Status must be `new`; note at most 200 characters; at most one ask per 30
  minutes per request (server enforced, `photo_ask_too_soon` with
  `retryAtMs`); default pieces = every piece with no photo. Writes `photoAsk`
  and history in a transaction, then tells the customer. Returns
  `{success, whatsapp: "sent" | "not_sent", reason, push: "sent" |
  "not_sent", pieceIds, askedAtMs, retryAtMs}`. The push never fails the ask
  (see "App push" below).
- `addPackageRequestPhotoByToken` (public, by the /e/ token, 20 an hour):
  `{token, pieceId, imageBase64}`. The link, the app and WhatsApp all end in
  one internal body, `storePackageRequestPhoto` (index.js), so the rules
  below are the same on all three. The bytes must be a real JPEG, PNG or WebP
  (magic bytes), under 2 MB decoded (the ceiling of every request photo); the request must be `new` or
  `estimate_sent`; the piece must be one that was asked for and hold fewer
  than 5 photos. The file is stored at
  `packageRequestPhotos/{businessId}/link/{fileId}.{ext}`, its path is added to
  the piece, `doneAtMs` is set when every asked piece has a photo, history is
  appended, and the first photo of a piece alerts the staff (push + bell,
  event `photo_added`, "<customer> added the photo you asked for — request
  <code>", English or French by recipient).
- `addPackageRequestPhoto` (the app's request page, 20 an hour):
  `{requestId, pieceId, imageBase64}`, same answer `{success, pieceId, done,
  photoCount}`. No sign-in is needed (changed 2026-12-16): the app opens the
  WhatsApp button `/e/<token>`, reads the request through the token and sends
  back only the id it was given there, and that customer is usually not
  signed in. The id is handed out only by `getPackageRequestByToken` and to
  the business, so holding it is holding the link. The customer who owns the
  request (`packageRequestOwnerUid`: the signed-in sender `sender.uid`, else
  the account of the sender's verified phone) has the file stored at
  `packageRequestPhotos/{businessId}/{uid}/{fileId}.{ext}`; anyone else
  holding the id has it stored as the link does, under `link/`. An unknown
  id gets `request_not_found`. Every other rule is the link's (only asked
  pieces, only while the request is open, 5 photos a piece).

**App push.** When the business asks, the customer's account (owner above)
gets a push + bell through `sendPreferenceNotification` (category
`shipmentActivity`), in the language saved on the account (else the
request's): "<Business> asked for a photo" / "Add a photo of <pieces> so they
can send your price." (French: "<Business> demande une photo" / "Ajoutez une
photo de <pièces> pour recevoir votre prix."; pieces = the template's text
without the note, `photoAskPushText`). Data (all strings): `type:
"package_photo_ask"`, `event: "photo_ask"`, `requestId`, `businessId`,
`code`, `relatedCollection: "packageRequests"`, `relatedId`. `push` is
"not_sent" when the sender has no account (anonymous web sender) or the
person switched the category off. The app opens the request and its photo
picker from `requestId`, then calls `addPackageRequestPhoto`.

**By WhatsApp.** A customer who answers the ask by replying with a picture
(`whatsapp_conversations.js`, `photoAskStep`, after the message is stored in
the inbox): an `image` message (not a sticker or a file) from a phone that has
an open ask is attached, through the same body, with uploader folder
`whatsapp`. Matching (`photoAskTargetForPhone`): requests whose sender phone
is the inbound phone, status `new` or `estimate_sent`, `photoAsk` present and
not done; the most recently asked wins; inside it the first asked piece (in
`photoAsk.pieceIds` order) with no photo, else the first asked piece under 5
photos; none means no target. No target: nothing changes (the message goes to
the two-way inbox exactly as before, with its usual automatic reply). With a
target the message still appears in the inbox, a system note "Photo filed on
request <code>" is added, and the customer gets one free-form answer (it
replaces the usual automatic reply, `photoAskReplyText`): "Got your photo of
<piece>. Please also send a photo of: <remaining>." or "Got your photo.
<Business> will send your price." (French "Merci ! Photo reçue ..."), in the
request's language. A picture over 2 MB is never attached and never dropped
silently: the answer asks the customer to use the "Add a photo" button or a
smaller picture (no resize library is installed); a file that is not a
JPEG, PNG or WebP (by magic bytes) gets the same kind of answer. The picture
stays in the inbox either way. Redelivery: the webhook's
`whatsappInbound/{wamid}` claim stops a repeated message first, and the stored
file's name is the hash of the message id, so `addPhotoDecision` refuses the
same path twice (`photo_duplicate`). The session message gains one line,
"You can also reply to this message with the photo." / "Vous pouvez aussi
répondre à ce message avec la photo."; the approved template body is
untouched.

**Redeploy** (functions): `askPackageRequestPhoto`,
`addPackageRequestPhotoByToken`, `addPackageRequestPhoto` (new),
`whatsappWebhook`. `getPackageRequestByToken` is unchanged by this part.
Emulator suites: `test:requests`, `test:whatsapp`.

**Telling the customer.** Inside the customer's 24-hour WhatsApp window
(`whatsappContacts/{phone}.lastInboundAtMs`): a session message with an "Add a
photo" button to `https://customer.laawoldigital.com/e/<token>`. Otherwise the
approved template, only while the gate is on:

- Gate: Firestore `appConfig/packagePhotoAsk` `{templateEnabled: true}`
  (default off; read on each ask). Turn it on once Meta approves the template.
- When nothing could be sent the answer is `whatsapp: "not_sent"` and the
  console shows the customer link with "Copy link" and an "Open WhatsApp"
  (wa.me) button with the message filled in.

**Template** `package_photo_request_2lang` (language `en`, category UTILITY,
one bilingual body, one URL button "Add photo · Ajouter photo" to
`https://customer.laawoldigital.com/e/{{1}}`, the request token):

```
Hello / Bonjour {{1}},

{{2}} needs a photo of your package to prepare your estimate: {{3}}

{{4}} a besoin d'une photo de votre colis pour préparer votre devis : {{5}}

Tap below to add it. / Touchez ci-dessous pour l'ajouter.
```

Variables: 1 customer name, 2 business, 3 asked pieces (titles joined with
", ") and, when there is a note, ". " + the note, 4 business, 5 the same in
French. Whitespace is collapsed, each of 3 and 5 is capped at 300 characters,
and "your package" / "votre colis" fills in when no title exists.

**Pages.** Console: the "Photo asked for" box in the estimate window (pieces
with no photo, optional note, Ask / Ask again, "Asked <date>"), and a
"Waiting for photo" tag on the request card. Customer: a block at the top of
the /e/ page, "<Business> asked for a photo of: ...", the note, and an "Add a
photo" control per asked piece; after the upload it shows the thumbnail and
"Sent. The business will send your price."

## 11. Form clarity (2026-12-15)

The customer's "Send a package or a car" form (`package-request-form.tsx`).
Website only; the Flutter app is untouched.

**No counts, ever.** Nothing a customer reads may say or imply how many
shipping businesses Laawol has (owner: "people shouldn't be able to tell how
many shipping businesses we have"). Rules, all pure in `lib/` and tested:

- The compare step names who is taking requests, never how many:
  `acceptingText` ("<Name> is accepting requests for <Country> right now." for
  one row; "These businesses are accepting requests for <Country> right now."
  for several). With exactly one row the heading is `acceptingHeading`
  ("Accepting requests for <Country>"), the sort / "Show only" tools and
  "Select all" are hidden, and that business is the chosen one (derived, so
  Continue just works) unless it is blocked.
- No digit about businesses in any heading, button, helper or status:
  `askHeading` "Ask these businesses", `askSendLabel` "Send my request",
  `sentHeading` "Request sent", `selectedCountText` "3 selected" (the
  customer's own count, never "of N"), `compareButton` ("Ask these businesses
  for their price" / "Ask the selected businesses for their price"),
  `sentPricesText` "2 have a price", the ask page's `answeredText`
  ("3 businesses have answered") and `othersToldText` ("The other businesses
  are told for you"). `ask_too_many` no longer states the cap of 20.
- More than 5 businesses (non-blocked rows): the first 5 in the current sort,
  then a "Show more" button with no count (`limitedRows`, `showMoreText`).
  A business that is chosen or ticked is never hidden. In ask mode "Select
  all" (and the default ticks) cover only what is on screen until expanded
  (`scope` argument of `selectAllIds` / `effectiveTicks` / `toggleAllTicks`).
- Public site: the barrel pages said "published by 3 companies" and, for
  Sierra Leone, "published by the company shipping to Sierra Leone" (a
  one-company statement). Both now read "Barrel price(s) published on Laawol"
  (`public_site/seo-routes.mjs`; regenerate with `node public_site/build-seo.mjs`).
- The business console and admin console may count; this rule is for what
  customers see.

**Where each business is.** `listPackageRequestOptions` rows carry
`area: {city, state}` (`areaOf` in `package_requests.js`): the main drop-off
location's own structured `city`/`state` when it has them, else the business
document's `city`/`state`; `state` is the 2-letter code (a full US state name
is mapped, anything else is ""); never a street or postal code. The web shows
it under the business name (`areaText` -> "Bronx, NY", "Atlanta" when only a
city is known, nothing when unknown), on compare rows, the header of the
when / people steps and the sent screen. An older server sends no `area`: no
place shows.

**Photo reminder (only when a photo changes the price).** A piece needs a photo
for its price when it is a `box` or `other` line with no photo AND the chosen
business (in an ask: at least one ticked business) has no listed price for it:
`lineWaitsForPrice` (the rule behind each row's "waiting for a price" list and
`piecesToQuote`) in `package-compare.ts`, applied by `linesNeedingPhoto` in
`package-photo-reminder.ts`. Barrels, weighed lines and cars never count. Where
no business is known (items step) any box / other line with no photo counts.
- Items step: those lines show "Add a photo. The business can price it right
  away when it can see it." above the strip, "Only the business sees them."
  below; the photo stays optional (no validation error).
- On Send (single or ask) with any such piece, a dialog (`photo-reminder-dialog.tsx`,
  in the look of the confirmation dialog: focus trapped and returned, Escape
  closes, `aria-modal`, page scroll locked) asks "Add a photo first?". "Add a
  photo" returns to the items step on the first such piece with its button
  focused (one piece: its picker opens from that very tap, see below); "Send
  without a photo" sends as today and the request never blocks again; the third,
  tertiary action is "Send now, add the photo later" (below).
- One piece: the dialog's primary button itself calls `click()` on one hidden
  file input that lives at the form root (not in the dialog, not in an effect:
  iOS Safari opens a picker only from the tap itself); the chosen file is added
  to that piece. Several pieces: back to the items step on the first one.

**The form survives a reload (device only).** `lib/package-draft-store.ts`
keeps the draft in `localStorage` under `laawol.pkr.draft.v1.<business id | all>`:
everything but photos, the step, `savedAtMs`. Saved ~500 ms after a change and
when the tab is hidden; never when the form is empty (no country, no lines);
cleared on a successful send and on "Start over". Ignored and deleted when
older than 7 days, of another version or scope, or when any field fails
validation; every storage call is in try/catch. On load, a kept draft is
offered, never restored silently: "Continue where you left off?" with
"Continue" / "Start over"; not offered when the URL carries another intent (a
different `to=` country, or the car link when the draft has no car). The
customer's own new work while the offer shows replaces the kept draft.
"Continue" re-validates against what is offered now (`restoreDraft`): a
country no longer offered starts over; lines no longer priced are dropped;
a business that no longer takes it and days already past are cleared; the step
is the saved one or the earliest step before it that needs an answer (a pickup
comes back at the hand-off step to fetch its fees again). When the draft had
photos, "Add your photos again." shows. An ask's ticks are not kept: a draft
saved on the ask's last step comes back at "compare".

### 11.1 Send now, add the photo later (owner, 2026-12-15)

"When a customer has no photo yet, the request goes to the business right
away, marked Photo coming." It reuses section 10 (no parallel machinery).

- **Dialog.** Under "Add a photo" (primary) and "Send without a photo"
  (secondary): "Send now, add the photo later" / "Envoyer maintenant, ajouter la
  photo plus tard". Sends with `photoLater: true` (single and ask). The flag
  counts only while a piece still needs a photo (`photoLaterLines`).
- **Server** (`createPackageRequest`, `createPackageAsk`; pure
  `photoLaterAsk(pieces, nowMs)`). The pieces asked for are the `box` / `other`
  pieces with no photo and no price of their own (`estimateCents`). With none,
  the flag is ignored. Each created request (each child of an ask) gets
  `photoAsk = {askedAtMs: now, askedByUid: "", askedByName: "", note: "",
  pieceIds, count: 0, doneAtMs: null, source: "customer", reminders: 0,
  nextReminderAtMs: now + 3 h}` and a history line `photo_later`. Nothing is
  pushed or messaged at creation. `source` is "customer" here and "business"
  for a business's ask (or absent on older asks = business).
- **The 30-minute wait** (`photoAskDecision`) applies only after a business's
  own ask. A business may ask at once over a customer's "later"; its ask
  overwrites `source` with "business" and counts from 1.
- **Business console.** A waiting request with `source: "customer"` wears the
  tag "Photo coming" / "Photo à venir" instead of "Waiting for photo"; its
  photo box says "The customer said they will add a photo." and "Ask for a
  photo" stays (a normal ask, no "You can ask again in").
- **Customer.** The sent screen (single and ask) shows "Add the photo when you
  have it": for a single request the same upload control as /e/ (`PhotoAskBlock`
  after `getPackageRequestByToken`; if that cannot load, "Add it from your
  request page" -> /e/<token>), and for both "Send the photo on WhatsApp" ->
  `wa.me/<Laawol number>?text=Photo for my request R-XXXXX` (no code for an
  ask). The number is `LAAWOL_WHATSAPP_DIGITS` in `package-photo-ask.ts`, the
  one the public site's "Send a package on WhatsApp" button opens. /e/ for a
  customer ask: "Add your photo" and "<Business> can send your price as soon as
  it sees it." instead of "<Business> asked for a photo of...".
- **WhatsApp.** `photoAskTargetForPhone` already matches any open ask, so a
  picture from the customer's phone lands on the right piece. The session text
  for a customer ask reads "<Business> can send your price ... as soon as it
  sees your photo", never "asked".
- **An ask (several businesses).** The photo added to one request is stored
  for every sibling request of the same ask that waits for it, the same piece
  by position and kind (`sharePhotoWithAskSiblings`, `siblingPieceId`), each
  in its own business's folder. It never fails the photo just stored.

**Reminders (both sources).** `photoReminderDecision(request, nowMs)` is pure;
the hourly `sweepPackageRequests` runs `sweepPhotoReminders`: a bounded query
(50 a run) on `photoAsk.nextReminderAtMs <= now` (a single-field index, no
composite). Each due request is decided and bumped in a transaction BEFORE
anything is sent, so a re-run never sends twice. At most 2: #1 at ask + 3 h,
#2 the next day at 10:00 in the business's time zone (`timeZone`, default
America/New_York), and at least 12 h after #1. Never between 9 PM and 9 AM
local (moved to 9 AM). Stops (`nextReminderAtMs = null`) when the photo is
done, when the request leaves new / estimate_sent, and after #2. Channels: an
app push ("Add your photo to get your price" / "Ajoutez votre photo pour
recevoir votre prix", data type `package_photo_ask`) and, only inside the
customer's open 24-hour window, the free WhatsApp session message; never a
template. History: `photo_reminder` "#1" / "#2". Asks made before this shipped
have no `nextReminderAtMs` and get no reminders.

**WhatsApp flow wording.** `whatsapp_package_flow.js` no longer says how many:
"Ask these businesses for a price" (the 35-character footer limit; "Demander
un prix à ces entreprises"), "Your request was sent" and "Not enough of these
businesses can take it right now."

Redeploy: `submitPackageRequest`, `listPackageRequestOptions`,
`addPackageRequestPhotoByToken`, `addPackageRequestPhoto`,
`askPackageRequestPhoto`, `sweepPackageRequests`, `whatsappWebhook` (it also serves the
WhatsApp form). Emulator suites: `test:requests`, `test:asks`,
`test:whatsapp`, `test:pay-now`.
