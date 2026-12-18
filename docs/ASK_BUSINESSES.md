# Ask several businesses for a price

One customer request goes to several businesses at once. Each business sends
a price. The customer picks one. Built on package requests
(docs/PACKAGE_REQUESTS.md §8) and price lists (docs/PACKAGE_PRICE_LIST.md):
an **ask** is a parent record; each asked business gets its own ordinary
`packageRequests` document (a **child**).

Design canvas (demo names only): https://claude.ai/artifact/6LoMRpA7sX1mdDxdcXZVNV

## 1. Owner decisions (2026-12-03)

1. The customer ticks the businesses they want, or "Select all".
2. A business with a price list has its list price sent automatically. It is
   told, and may lower its price for that customer ("Change my price").
3. A business sees only how many businesses were asked ("Open to 4
   businesses"), never their names or prices.
4. The customer's name, phone and street stay hidden until the customer
   chooses that business. Before that the business sees items, sizes, photos
   and the area. Questions go through Laawol ("Ask the customer a question").
5. A business has 24 hours to answer. Every price is held 48 hours from the
   moment the customer asked.
6. Not chosen at 48 hours: one WhatsApp reminder about 6 hours before the
   end, then the ask closes, businesses see "Customer did not choose", and
   the customer's page offers "Ask again" (nothing retyped).
7. The customer can change to another business until the package is picked
   up or dropped off, to any price still inside its 48 hours. The first
   business is told at once.
8. No live average. A business sees the usual price range from prices
   customers chose in the last 90 days (only with enough history) and, after
   an ask closes, its rank ("2nd lowest of 3").
9. No extra charge. A won request is billed like any shipment. Prices sent
   and chosen are counted per business from day one.
10. Silent businesses: each sees its own answer rate; slow businesses rank
    last in "Best match"; after 5 unanswered asks in a row "Select all"
    skips the business (the customer can still tick it; it shows "Often
    slow to answer"); one answer restores it; "Not for us" is an answer.
11. Website, business console, app and WhatsApp form ship together.

Defaults approved with the summary: at most three WhatsApp messages to the
customer per ask (first price; all answered or 24 h; reminder 6 h before the
end), questions aside. One open ask per phone number per destination.

## 2. Build choices

- **An ask needs 2 or more businesses.** One ticked business is today's
  single request, unchanged (contact visible, confirmed in the form when
  priced in full). A business's own link `/r/<slug>` stays single-business.
- **No new request statuses** (apps in the wild keep working). A child uses
  the existing statuses plus `ask.state`:

  | `ask.state` | `status` | Meaning |
  | --- | --- | --- |
  | `open` | `new` | asked, no price yet |
  | `open` | `estimate_sent` | price sent, customer has not chosen |
  | `chosen` | `confirmed` then `received` | the customer chose this business |
  | `lost` | `customer_declined` | the customer chose another business |
  | `no_choice` | `expired` | the ask ended, nobody chosen |
  | `no_answer` | `expired` | the business did not answer in 24 h |
  | `declined` | `declined` | "Not for us" |
  | `cancelled` | `cancelled` | the customer cancelled the ask |

- **Day and time come after choosing.** The customer flow is: where, items,
  handoff (+ address for pickup), compare with tick boxes, people (sender
  and receiver), send. After choosing a business: its day and time (bring
  in: place, day, window; pickup: day, window, note), then done.
- **Hidden contact is not stored on the child** until chosen (staff read
  `packageRequests` straight from Firestore). The ask holds it.
- **The ask link is `/a/<token>`**, not `/e/`: older app versions claim
  `/e/` and cannot show an ask. `/a/*` is NOT added to
  `apple-app-site-association` until every allowed app version can show an
  ask (the file applies to every installed version); the Android manifest
  of the new build may claim it. Until then the link opens the website.
- **Gate:** `appConfig/packageAsks {enabled: true}` turns the feature on.
  Missing or false: clients never show tick boxes and the server refuses
  `ask_unavailable`. Turn on only after Meta approves the templates (§7).
- **No new function exports** (CPU budget, `test/scaling-contract.test.js`):
  everything is an action on an existing callable.
- Business alerts are bell + push (as every request alert today). The
  customer is reached on WhatsApp.

## 3. Data (server writes only)

### `packageAsks/{askId}`

```
token            43-char base64url (crypto.randomBytes(32))
status           "open" | "chosen" | "ended" | "cancelled"
endReason        "" | "no_choice" | "no_prices"
sender           {name, phoneE164, uid?}      uid only for a signed-in account
receiver         {name, phoneE164}
submittedByUid   the session ("whatsapp:<digits>" for WhatsApp)
language, channel ("web"|"app"|"whatsapp"), foundVia "laawol"
destinationCountryId, destinationCountryName, shipMode, handoff
pickup           {address, areaLabel} | null         collect only
input            {piecesByBusiness, photoBusinessId}   as the client sent them (replayed by "Ask again")
businessIds      string[]     asked, in the order shown
children         {<businessId>: {requestId, businessName}}
count            number asked
phoneKey         "<digits>|<countryId>"
createdAtMs, answerByMs (+24 h), endsAtMs (+48 h), remindAtMs (endsAtMs - 6 h)
messages         {firstAtMs, summaryAtMs, endingAtMs, resendAtMs}
chosenRequestId, chosenBusinessId, chosenAtMs
switches         [{fromRequestId, toRequestId, atMs}]   last 20
previousAskId, nextAskId
nextAction, nextActionAt (Timestamp|null)     for the hourly sweep
closedAtMs, createdAt, updatedAt
```

Rules: read when `resource.data.sender.uid == request.auth.uid`; no client
write. Query used by the app: `where("sender.uid","==",uid)
.orderBy("createdAtMs","desc")` (composite index).

### Child `packageRequests/{id}` (extra fields)

```
askId            the parent
ask              {count, answerByMs, endsAtMs, state, listPriceAuto,
                  areaLabel, rank: null | {position, of},
                  questions: [{id, text, byName, askedAtMs, answer, answeredAtMs}],
                  closedAtMs}
sender           {name: "", phoneE164: ""} until chosen
receiver         {name: "", phoneE164: ""} until chosen
pickup           collect: {address: <areaLabel>, date: "", window: "", note: "",
                  feeCents?, quote? (no address), hidden: true} until chosen
plannedDate "", plannedWindow null, locationId "", location null until chosen
```

Everything else is an ordinary request (code, token, pieces priced with this
business's list, estimate, history, timers). Photos are copied into each
business's own folder (`packageRequestPhotos/{businessId}/{uid}/{file}`).

When the customer leaves a chosen business (switch), that child's contact,
street and day are blanked again.

### `packageAskStats/{businessId}`

```
missStreak       unanswered asks in a row (0 after any answer)
months           {"YYYY-MM": {asked, priced, declined, missed, won}}   business zone
updatedAt
```

Rules: read by admins and by people of that business with the containers
section; no client write.
- `answerRate` = (priced + declined) / (priced + declined + missed) over the
  current and two previous months; null under 3 closed asks.
- `slow` = `missStreak >= 5`.

### `packageAskPrices/{autoId}` (no client access)

`{countryId, shipMode, signature, itemsCents, businessId, askId, requestId,
chosenAtMs, void}` written when a customer chooses; `void: true` when they
switch away. `signature` = the pieces reduced to kind/size and count, sorted
(`askSignature`). Usual range: non-void rows of the same country, mode and
signature from the last 90 days; needs 5 or more rows from 3 or more
businesses; low = 10th percentile, high = 90th, each rounded to the nearest
500 cents; null otherwise.

### Indexes

- `packageAsks`: `phoneKey ASC, status ASC`; `sender.uid ASC, createdAtMs DESC`.
- `packageAskPrices`: `countryId ASC, shipMode ASC, signature ASC, chosenAtMs DESC`.
- `packageRequests`: `businessId ASC, ask.state ASC, closedAtMs DESC`
  (recent outcomes on the business side).

## 4. Pure rules: `functions/package_asks.js`

No Firebase imports. Tested in `test/package-asks.test.js` (added to
`test:unit`).

```
ASK_STATUS, ASK_STATE, ASK_TIMER {ANSWER_MS: 24h, HOLD_MS: 48h, REMIND_BEFORE_MS: 6h,
  QUESTIONS_PER_BUSINESS: 2, QUESTION_MAX: 300, MAX_BUSINESSES: 20, MIN_BUSINESSES: 2,
  SLOW_STREAK: 5, RANGE_DAYS: 90, RANGE_MIN_ROWS: 5, RANGE_MIN_BUSINESSES: 3}
ASK_MESSAGES                       reason code -> English sentence (merged into REQUEST_MESSAGES)
areaLabel(address, quote)          "Bronx, NY 10456": drops the street; "" when nothing is safe
hasContact(text)                   true for a phone number (7+ digits), a link, an email, "@"
askSignature(pieces)               the price-history key
offerState(child)                  "waiting"|"priced"|"declined"|"no_answer"|"chosen"|"not_chosen"|"closed"
askPhase(ask, children, nowMs)     the effective status: a chosen child that closed
                                   reopens choosing while the hold lasts
askStep(ask, children, nowMs)      what is due now: {expireChildren[], end: null|reason,
                                   messages: ["first"|"summary"|"no_prices"|"ending"], nextAction, nextActionAtMs}
chooseDecision(ask, children, requestId, version, nowMs)
                                   {action: "choose"|"switch"|"already"|"refuse", code, from}
priceSendRefusal(child, totalCents, nowMs)    ask_closed | ask_answer_late | null
questionRefusal(child, text)       ask_closed | ask_question_limit | question_required | text_too_long | ask_no_contact | null
ranks(children)                    {requestId: {position, of}} among children with a price, lowest first, ties share
usualRange(rows)                   {lowCents, highCents} | null
statsPatch(event, monthKey)        increments for asked|priced|declined|missed|won|unwon
answerRate(stats, monthKey), isSlow(stats)
askView(ask, children, extras, nowMs)         the customer's page (§5.3)
askMessageValues(ask, children, update, nowMs)  template values, EN + FR
askNotificationText(event, child, language, extra)   {title, body}, EN + FR
```

`askStep` rules:
- A child `new` at `answerByMs`: expire it (`no_answer`, a miss).
- `first`: once, as soon as one price exists (at creation when list prices
  were sent).
- `summary`: once, when every asked business has answered or at
  `answerByMs`, with at least one price, unless `first` already reported the
  same complete picture.
- `no_prices`: at that same moment with zero prices; the ask ends
  (`endReason: "no_prices"`).
- `ending`: once, at `remindAtMs`, ask still open with a price.
- At `endsAtMs` and still open: the ask ends (`no_choice`); children with a
  price close `expired` / `no_choice`; ranks are written.

Existing rules touched in `package_requests.js`:
- `cleanWhen(input, {option, handoff, nowMs})` extracted from
  `validateSubmission` (same checks, same codes): the bring-in place, day
  and window, or the pickup day, window and note.
- `expiryMs` / `nextTimer`: a child with `ask.state === "open"` has no
  expiry, staff alert or estimate reminder of its own (the ask drives it).
- `rankOptions` (three mirrors + fixture `rankSlow`): in the `best` sort a
  row with `slow: true` comes after every row that is not slow. Other sorts
  unchanged.

## 5. API (actions on existing callables)

Refusals follow the request convention: `details.reason`, and
`details.reasons[]` for invalid-argument.

### 5.1 `listPackageRequestOptions`

Response gains `askEnabled: boolean` (the gate, cached 60 s). Each option
row gains `ask: {answerRate: number|null, slow: boolean}`.

### 5.2 `submitPackageRequest` with `ask: true`

```
{ask: true, businessIds: string[2..20], destinationCountryId, handoff, shipMode,
 channel, pickup?: {address}, sender: {name, phoneE164}, receiver: {name, phoneE164},
 piecesByBusiness: {<businessId>: [...pieces as today, built for that business]},
 photoBusinessId,   // the one folder the photos were uploaded to (one of businessIds)
 language, idempotencyKey}
```

Pieces: the client builds the pieces once per ticked business with the same
function it uses today for one business (`piecesFor` on the website,
`basketDrafts` in the app, `piecesFor` in the WhatsApp form), so each child
is checked and priced by `cleanPieces` against its own business's list,
exactly as a single request is. Photo paths all point into
`photoBusinessId`'s folder; the server copies each photo into every other
business's folder and stores the copied paths on that child.

Answer:
```
{success, ask: true, askId, token, count, pricedCount, lowestCents|null,
 answerByMs, endsAtMs, skipped: [{businessId, reason}], replayed}
```

Refusals: `ask_unavailable` (gate), `ask_too_few` (fewer than 2 businesses
can take it after skips), `ask_too_many`, `ask_open` (one open ask per phone
per destination; the server re-sends the link on WhatsApp at most once an
hour and never returns the token), plus today's validation codes
(`sender_*`, `receiver_*`, pieces, `pickup_address_required`,
`rate_limited`, ...).

A business is skipped (not an error) when it stopped accepting requests,
does not offer the handoff or the mode, or cannot pick up at the address.

### 5.3 `getPackageRequestByToken` with `{askToken}`

Brings the ask up to date first (`askStep`), then answers `{ask: view}`:

```
{id, token, status, endReason, language, shipMode, handoff,
 destination {id, name}, sender {name}, receiver {name}, pickupAddress,
 pieces [...public piece view, no price],
 count, answeredCount, pricedCount, lowestCents,
 createdAt, answerBy, endsAt, now,                       ISO strings
 offers [{requestId, businessId, businessName, profileImageUrl, rating,
   reviewCount, coversLoss, departureKey, slow,
   state, auto, version, totalCents, itemsCents, pickupFeeCents,
   pieces [{id, cents}], note, sentAt, choosable,
   questions [{id, text, askedAt, answer, answeredAt}],
   when {timeZone, locations [{id, label, address, hours}]}}],
 chosen: null | {requestId, businessId, businessName, businessPhone, token, code,
   status, totalCents, plannedDate, plannedWindow, pickup {date, window},
   location {label, address}},
 canChoose, canSwitch, canAskAgain, canCancel, nextAskToken}
```

Offers come sorted: prices lowest first, then waiting, then the rest.
`now` lets the page show time left without trusting the device clock.

### 5.4 `confirmPackageEstimate` with `{askToken, action}`

- `choose`: `{requestId, version, when: {locationId, plannedDate,
  plannedWindow: {from, to}} | {pickup: {date, window, note}}}`. Also the
  switch when another business was already chosen. Answer `{success,
  status: "chosen", requestId, token, code, switched}`. The child becomes
  `confirmed` (`confirmedVia: "link"`), gets the contact, street, receiver,
  day and time; the other open children close as `lost`; ranks, stats and
  the price-history row are written; the business is told.
  Refusals: `ask_not_found`, `ask_closed`, `ask_offer_unavailable`,
  `estimate_changed` (version), `ask_switch_closed` (already picked up or
  dropped off, or the hold is over), `ask_paid` (the chosen request was paid
  by card), and the day/time codes of `cleanWhen`.
- `ask_again`: on an ended or cancelled ask: a new ask with the same
  content and businesses. Answer as §5.2. The old ask keeps `nextAskId`.
- `cancel`: while nobody is chosen: every open child closes `cancelled`.
- `answer`: `{requestId, questionId, text}`: the customer's answer to a
  business's question (max 500 characters). The business is told.

### 5.5 Business side (existing staff callables)

- `sendPackageEstimate` on a child with `ask.state === "open"`: refusals
  `ask_closed`, `ask_answer_late`, `ask_no_contact` (a note with a phone
  number, link or email). No WhatsApp per price: the ask's own messages (§7)
  cover it. First price: stats `priced`, streak 0.
  **Since 2026-12-18 (docs/REQUEST_FIXES.md)** a higher price is no longer
  refused (`ask_price_higher` is gone): it needs `raise: {reason, text}`
  (`raise_reason_required`, `raise_reason_invalid`), and a line can be sent
  `declined: true`.
- `sendPackageEstimate` with `action: "question"`: `{businessId, requestId,
  text}`, and since 2026-12-18 `pieceId` + `asks` for a question about one
  item (docs/REQUEST_FIXES.md §1): at most 6 per business per ask, one open
  question per item, 300 characters, no contact details. The customer gets
  the WhatsApp question with a button to the ask page, where they answer.
- `declinePackageRequest` on an open child is "Not for us": the reason is
  optional; stats `declined`, streak 0.
- `startPackageEstimate` answers `usualRange: {lowCents, highCents}|null`
  for a child of an ask.
- `confirmPackageRequestByPhone`, `receivePackageRequest`, receive by code
  and the pay actions refuse `ask_not_chosen` on an open child.
- Changing the price list never reprices a child of an ask (the price is
  held).

## 6. Timers

`sweepPackageRequests` (hourly) also reads `packageAsks` whose
`nextActionAt` has passed and runs `processPackageAsk` on each. The same
function runs when the customer opens the ask and inside every ask action,
so deadlines are exact where it matters.

## 7. Messages

Customer, on WhatsApp, both languages in one message, one button
`https://customer.laawoldigital.com/a/{{1}}` (the ask token). Queue rows are
`containerUpdates/ask_{askId}_{update}` (`askId` set, `requestId` ""),
delivered by the existing trigger.

| Template | Updates | Body variables |
| --- | --- | --- |
| `package_ask_prices_v2_2lang` | `ask_first`, `ask_summary`, `ask_resend` | name, pricesEn, destEn, lowestEn, endsEn, pricesFr, destFr, lowestFr, endsFr |
| `package_ask_no_price_v2_2lang` | `ask_no_prices` | name, countEn, destEn, countFr, destFr |
| `package_ask_ending_v2_2lang` | `ask_ending` | name, pricesEn, destEn, endsEn, pricesFr, destFr, endsFr |
| `package_ask_question_2lang` | `ask_question_<id>` | name, business, question |

Each needs Meta approval before the gate is turned on.

Business, bell + push through `notifyPackageRequestStaff` (`data.type:
"package_request"`, so every app version opens the request):
`ask_new`, `ask_list_price`, `ask_won`, `ask_lost`, `ask_no_choice`,
`ask_switched_away`, `ask_answer`, `ask_missed`.

## 8. Screens

Customer (website `PackageRequestForm` + new ask page at
`?service=package-ask&a=<token>`; app `PackageRequestFormScreen` + new ask
screen; WhatsApp Flow PICK screen):
1. **Compare**: a tick box per business, "Select all" (skips slow
   businesses) and "N of M selected". The button reads "Ask all 4 for their
   price", "Ask 3 businesses for their price", "Ask Company C for its
   price" (one, price on request: today's flow), "Continue with Company B"
   (one, priced: today's flow) or "Select a business first". A slow
   business shows "Often slow to answer".
2. **People**: as today, plus what the businesses will and will not see.
3. **Sent**: who was asked, what happens next, the link to the ask page.
4. **Your prices** (the ask page): time left, one card per business
   (price and breakdown, rating, next departure, note, or "Waiting for
   their price", "Did not answer", "Not for them", "No price sent"), sort by price / rating
   / soonest, "Choose", a business's question with an answer box.
5. **Choose**: the business's day and time, then "You chose Company C":
   total, request code, what happens next, "See your request" (the
   request's own page `/e/<token>`), "Choose another business" while
   allowed.
6. **Not chosen in time**: "Ask again". No prices: "Ask again" or start a
   new request.

Business (console `PackageRequestsPanel` + `ExpectedRequestsSection`; app
`BusinessRequestsScreen` + `PackageEstimateScreen`):
- A child card: "Open to 4 businesses", "Answer by Fri, Dec 4, 6:00 PM",
  area instead of the address, a lock line "Name and number appear when the
  customer chooses you", "Send price", "Not for us", "Ask the customer a
  question". No call or message button while hidden.
- **Send price**: the estimate editor with the usual range box, "Other
  businesses never see your price", "Your price is held for 48 hours".
- **List price sent for you**: the breakdown and "Change my price" (lower
  only).
- **Won**: "The customer chose you" on the Expected card with the contact.
- **Closed**: the last 14 days of asks that ended for this business
  ("Customer chose another business", "Customer did not choose", "You did
  not answer in time") with "Your price was 2nd lowest of 3".
- Counters: prices sent this month, chosen, answer rate.

## 9. Refusal codes (new)

`ask_unavailable`, `ask_too_few`, `ask_too_many`, `ask_open`,
`ask_not_found`, `ask_closed`, `ask_offer_unavailable`, `ask_switch_closed`,
`ask_paid`, `ask_answer_late`, `ask_no_contact`, `ask_question_limit`,
`question_required`, `ask_not_chosen`. Added 2026-12-18
(docs/REQUEST_FIXES.md): `ask_question_open`, `question_piece_unknown`,
`estimate_all_declined`, `decline_after_agreed`, `raise_reason_required`,
`raise_reason_invalid`; `ask_price_higher` was removed.

Each has an English sentence in `ASK_MESSAGES`, a French entry on the
website (`french-dom.ts`) and both ARB files in the app.

### 9.1 Settled in the server wiring (2026-12-03)

- `validateSubmission` takes `ctx.deferWhen`: an ask checks only the pickup
  address (no day, time or place); a plain request is unchanged.
- Codes: `ask_too_many` is invalid-argument; `ask_too_few`, `ask_open`,
  `ask_unavailable` are failed-precondition. `ask_answer_late` is hardly
  reachable: `processPackageAsk` runs first, so a late price gets
  `request_closed`. An unknown `confirmPackageEstimate` action is
  `action_invalid`.
- `sendPackageEstimate` still needs `baseVersion` (an auto list price is
  version 1). `action: "question"` takes `text` and returns `questionId`.
- `ask_open` is thrown whether or not a resend went: the link is queued
  (`ask_resend_<ms>`, at most hourly) only when at least one price exists.
- A business never sees the customer's name, even in history: the entries of
  a lost, cancelled or switched-away child carry no `byName`.
- Extra ask fields: `skipped`, `timeZone`, `whatsapp`, `input.businessIds`,
  `submittedByUid`. Idempotency docs hold `{askId, createdAtMs, expiresAt}`.
- A chosen ask clears `nextAction`; a reopened-late edge case is handled only
  when the page or an action opens. No new Firestore index was needed.
- Tests: `npm run test:asks` (`test/package-ask-callables.test.js`).

### 9.2 Settled in the first run in a browser (2026-12-03)

- **Answered** means a price or "Not for us". A business closed before it
  sent anything (the customer chose, cancelled, or the ask ended) did not
  answer: it is left out of `answeredCount`, and its card reads "No price
  sent" (web `offerLabel` -> `no_price`, app `askOfferClosed`).
- The switch list marks the current choice ("Your choice") and draws a
  price the customer can still take as a normal card, not a quiet one.
- The business a customer leaves keeps a `customer_declined` history entry
  (the close patch's history wins over the name-blanked copy).
- The switch note reads "until the business has your package", so it fits
  drop-off and pickup.
- French times are 24-hour with their zero ("02:08"). The choose button is
  `data-no-translate`: its label carries the business's own name.
- A refusal in the price dialog and the cancel question scroll into view.

### 9.3 Settled in the app run on the simulator (2026-12-03)

Run by hand on the iPhone simulator against the local emulators, in French,
with a glance in English: send to four businesses, compare prices,
question and answer, choose, switch, the reminder window, the end at 48 h,
Ask again, cancel; and as a business: the open request, a price by hand,
"Change my price" (a higher price is refused, a lower one goes through),
"Not for us", the closed list with its rank line.

- **Pickup has no opening hours.** The choose sheet reads a shop's hours
  only when the customer brings the package in (`askChooseHours` in
  `lib/services/package_asks.dart`). For a pickup it shows the time
  windows alone.
- **A returning guest is not held on the opening screen.** Sending as a
  guest signs the phone in without an account, and that session has no
  `users/{uid}` profile by design. `profileGapStopsStartup` in
  `lib/providers/auth_profile_gate.dart` keeps the "profile missing" stop
  for real accounts only. This bug is older than this feature and is in
  the store build; only an app update fixes it.
- **French wording.** A date never sits right before a full stop ("déc.."):
  `askPriceHeldUntil` and `askListPriceHint` put the date first. The app
  says "prix de liste", like the server and the website.
- A business that said "Not for us" does not get a card in the closed list:
  that list holds outcomes it did not decide (not chosen, customer did not
  choose, no answer).
- Known, left as they are: a guest cannot open "My requests" without
  signing in, so a guest reaches the prices page from the confirmation page
  or the WhatsApp link; on a switch the choose sheet starts empty; request
  cards print the country name as it was stored ("Guinea" in French too);
  the first tap on a price field claims the request and the second opens
  the keyboard; the business screen keeps the older titles "Collect from
  me" and "What are you sending?".
- Not testable locally: the WhatsApp form and the four templates (they
  need Meta).

## 10. Template wording (for Meta)

Four bilingual templates, language `en`, category Utility, one URL button
`https://customer.laawoldigital.com/a/{{1}}` (the ask token; the button's
own `{{1}}` is separate from the body's). Variables are numbered in the
order of §7 and of `ASK_TEMPLATE_VARIABLES`
(`functions/whatsapp_templates.js`). Submitted with
`~/laawol-deploy-logs/create_ask_templates.py` (`--status` shows what Meta
says).

**The category decides whether a customer gets the message.** WhatsApp does
not deliver Marketing templates to US numbers. The first wording of prices,
no price and ending (2026-12-03, names without `_v2`) spoke of "prices",
"lowest price", "compare and choose": Meta approved them but filed them as
Marketing. The `_v2` wording follows the approved `package_estimate_2lang`
("your request", "estimate", "confirm", the ENGLISH / FRANÇAIS blocks) and
keeps the same variables in the same order. The three first names stay on
Meta, unused. A new ask template is not usable until `--status` shows it
APPROVED **and** UTILITY.

Every body opens with `Hello / Bonjour {{1}} 👋`, then `*ENGLISH*`, a rule,
`*FRANÇAIS*`, and closes with `Thank you. / Merci.` One button label holds
both languages (25 characters at most): "My request · Ma demande".

### `package_ask_prices_v2_2lang` (id 1018560597341036)

Updates `ask_first`, `ask_summary`, `ask_resend`. Variables: 1 name,
2 prices EN, 3 destination EN, 4 lowest EN, 5 ends EN, 6 prices FR,
7 destination FR, 8 lowest FR, 9 ends FR.

```
An update on your request to ship a package to {{3}}: {{2}}. The lowest
estimate is {{4}} and the estimates stay valid until {{5}}. Tap the button
to see the details and confirm the business you want.

Du nouveau pour votre demande d'envoi vers {{7}} : {{6}}. Le devis le plus
bas est de {{8}} et les devis restent valables jusqu'au {{9}}. Appuyez sur
le bouton pour voir le détail et confirmer l'entreprise de votre choix.
```

### `package_ask_no_price_v2_2lang` (id 1838835947449331)

Update `ask_no_prices`. Variables: 1 name, 2 count EN ("4 businesses"),
3 destination EN, 4 count FR ("4 entreprises"), 5 destination FR.

```
About your request to ship a package to {{3}}: none of the {{2}} you asked
sent an estimate in time, so the request is closed. Tap the button to send
it again or to start a new one.

Au sujet de votre demande d'envoi vers {{5}} : aucune des {{4}} sollicitées
n'a envoyé de devis à temps, la demande est donc close. Appuyez sur le
bouton pour la renvoyer ou en faire une nouvelle.
```

### `package_ask_ending_v2_2lang` (id 1190123777030985)

Update `ask_ending`. Variables: 1 name, 2 prices EN, 3 destination EN,
4 ends EN, 5 prices FR, 6 destination FR, 7 ends FR.

```
A reminder about your request to ship a package to {{3}}: {{2}}, and no
business is confirmed yet. The request closes on {{4}}. Tap the button to
see the estimates and confirm one.

Petit rappel pour votre demande d'envoi vers {{6}} : {{5}}, et aucune
entreprise n'est encore confirmée. La demande se termine le {{7}}. Appuyez
sur le bouton pour voir les devis et en confirmer un.
```

### `package_ask_question_2lang` (id 1095997493491257, button "Answer · Répondre")

Approved as Utility on 2026-12-03 in its first wording. Updates
`ask_question_<id>`. Variables: 1 name, 2 business, 3 question, 4 business,
5 question (the French half repeats them; the question is the business's
own words, at most 300 characters, no contact details).

```
Hello / Bonjour {{1}},

{{2}} has a question about your package: {{3}}

{{4}} a une question sur votre colis : {{5}}

Tap below to answer. / Touchez ci-dessous pour répondre.
```
