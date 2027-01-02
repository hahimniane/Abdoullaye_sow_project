# Laawol gets my best price (+ Part B: Call log for Laawol)

A customer who comes through Laawol (website, app, WhatsApp form) can let
Laawol collect the prices and get back ONE price. Built on top of asks
(docs/ASK_BUSINESSES.md): a **handled ask** is an ordinary ask sent to every
company that can take it (docs/HIDE_BUSINESS_NAMES.md "ask all"), with a
`handling` block. The companies answer as today; their answers are held; one
price is chosen by a pure rule and sent to the customer when a Laawol person
presses Send (later: by itself).

Part B (§10–§14) is a second owner request in the same build: a super-admin
log of every call through Laawol, with follow-ups.

Read first: ASK_BUSINESSES.md, HIDE_BUSINESS_NAMES.md, ASK_DISCOUNT.md,
ARRIVE_BY.md, REQUEST_CONTACT.md, REQUEST_REMINDERS.md,
WHATSAPP_SMS_FALLBACK.md, LAAWOL_CALLS.md, CALL_CUSTOMER.md.

## 1. Owner decisions (2027-01-02, final)

1. Before Send the customer picks, on picture buttons (one tap moves on):
   - **"Laawol gets my best price"** (pre-selected, "One price. We do the
     work.") or **"I compare myself"** ("See every price and pick.", today's
     flow, unchanged).
   - If Laawol: **"What matters most?"** Both (pre-selected, "Good price, on
     time") / Lowest price ("Cheapest") / Fastest ("Arrives soonest").
   - **"Are your things ready to send?"** "Yes, ready" ("I can bring them
     now") / "Just the price" ("Not ready yet"). Then Send.
   - When the answer time crosses a weekend or holiday: "Weekend: your price
     by Monday 6:00 PM." (real computed time), before Send.
2. Sent to EVERY company that can take it (same rule as "ask all"), names
   hidden. Cars, barrels, boxes, Sea and Air; guests and signed-in; website,
   app, WhatsApp form. Not on a company's own link or QR.
3. Companies: "Ready" requests carry the tag "Ready to send now". After a
   company's price it gets ONE best-price ask ("Send your best price —
   Laawol is collecting prices from several companies.", a price box, "Send
   this price" or "This is my best price"). It never sees other prices. Its
   own bargaining floor (ASK_DISCOUNT.md) still applies. Fastest requests
   also say "Customer needs it fast". "Just the price": normal prices, no
   best-price ask, no calls. Answers are held: nothing reaches the customer
   piece by piece. The 20-min / 1 h / 4 h reminders keep running.
4. Answer time 24 h (Fastest 6 h), New York time, the clock paused on
   Saturdays, Sundays and US federal holidays. Deliver as soon as every asked
   company has a FINAL price, at the latest at the deadline. No price at the
   deadline: one extension (same length), customer told "Your price will come
   by <time>"; still none: Laawol calls the customer. One price in: it is the
   result.
5. Choosing: the need-by date first (can meet yes, then maybe, then the
   rest). Lowest = cheapest. Fastest = soonest "arrives in about" (minDays,
   then maxDays), price breaks ties. Both = cheapest, unless another price
   arrives at least N = 7 days sooner for at most P = 10 % more (N, P in
   Admin settings). Tag to the customer: "Lowest price" / "Fastest" / "Best
   of both".
6. Customer while waiting: a live countdown (h : min : s), "By <day, date,
   time>", Call Laawol, WhatsApp Laawol, the request code. No early prices,
   no company counts. Result: one price card (tag, company name, price,
   "Arrives in about X to Y days", "Arrives by <date>" when it can meet the
   date), Accept, a small "See the other N prices" (the normal compare list).
7. Accept = choose that company (the ask choose path). A Laawol person can
   press "Customer agreed on the phone" (who and when logged): same effect.
   The company then gets "You got this customer" and the number.
8. Customer messages: app push + text (Twilio) + a NEW WhatsApp template,
   the template OFF behind a switch until the owner approves Meta's wording
   and price. Two messages only: result ready; taking longer (new time).
   1–3 short lines, nothing about how Laawol works inside.
9. Laawol (super admins, website Admin and app admin): a "Laawol handles it"
   list, tabs Needs a call / Ready to check / Waiting / Sent. Halfway
   through the window (business clock) a company that has not answered gets
   a "Call <Company>" row. Detail: customer name + number + Call customer,
   each company's final price, arrives in about, can meet, the winner with a
   one-line why; Send to customer, Hold, Customer agreed on the phone. At
   launch a person presses Send for every result; switch "Send results by
   themselves" (default off).
10. Free now. Every deal closed this way is tagged so billing can charge
    later without a rebuild.

## 2. Build choices

- **A handled ask is an "ask all" ask** (`createPackageAsk` with
  `askAll: true`, functions/index.js:53711, branch 53756) plus `handling`.
  Why: the server already picks every company that can take it
  (`hiddenBusinesses.companiesFor`, hidden_businesses.js:202), hides names
  until a price, keeps the customer's contact off the children, and accepts
  ONE company (askAll has no 2-company minimum, index.js:53855). So the
  "only one company can take it" case needs nothing new: its price is the
  result. A signed-in customer who picks Laawol also goes down this path
  (the server picks, not the customer).
- **Pieces:** the client sends the ask-all basket (`pieces`, each list item
  as `{priceItemId: itemKey(categoryId, label), label, quantity}`,
  hidden_businesses.js:31 / :251). Guests already build this
  (`askAllPayload`, admin_web/src/lib/package-ask-form.ts:285;
  `submitAskAllPayload`, lib/services/package_asks.dart:1094). A signed-in
  form whose lines point at one company's item ids maps them to the merged
  key (an `itemKey` twin on each client).
- **Not offered:** a company's own link / QR (`foundVia: "business"`), and
  Guinea -> USA (`direction: "to_us"`: one request to one company, not an
  ask). The choice also needs `appConfig/packageAsks.enabled` (a handled ask
  is an ask).
- **Gate:** `platformConfig/laawolHandles.enabled` (missing = off). Off:
  clients never show the choice; the server refuses `handling_off`. The
  server tells clients in `listPackageRequestOptions` (cached 60 s, like
  `askEnabled`).
- **Config doc** `platformConfig/laawolHandles` — the same folder as
  `packagePricing` and `calls` (super admins write, admins read:
  firestore.rules:478). Written through a server action (validated + admin
  audit log), read by the admin settings screens directly.
- **No new function exports.** The reserved-CPU budget is full
  (`RESERVED_CPU_BUDGET = 1027`, functions/test/scaling-contract.test.js:218).
  Everything is an action on an existing callable (§4) or a step of an
  existing schedule:
  - `flushStaffActivityAlerts` (every 10 min, index.js:60001) gets a new
    step `sweepHandledAsks` next to `alertUnansweredAsks` (index.js:59429,
    called ~60117): deadlines, halfway, extension, auto-send, customer and
    admin messages. It gains the three Twilio secrets (texts). 10 minutes
    is the worst lateness, acceptable for a 6 h window.
  - `sweepPackageRequests` (hourly, index.js:59245 -> `sweepPackageAsks`
    54722) keeps running `processPackageAsk` on `nextActionAt` as today.
- **`processPackageAsk` (index.js:53414) branches:** `ask.handling?.by ===
  "laawol"` -> `laawolHandles.handledStep` instead of `packageAsks.askStep`
  (package_asks.js:341). It only changes state and sets `handlingDueAtMs`;
  it never messages the customer (most of its callers have no Twilio
  secrets). Customer messages go out only from `sweepHandledAsks` and from
  `adminHandledSend`.
- **Held = not shown.** While a handled ask has no sent result, `askView`
  (package_asks.js:854) gives no priced offer, `pricedCount: 0`,
  `lowestCents: null`, no counts; choose is refused. The ask's own WhatsApp
  messages (`first`, `summary`, `no_prices`, `ending`, `ask_changed`,
  `ask_resend`) NEVER go for a handled ask, before or after the result (they
  carry counts and several prices): `tellPackageAskOfferChanged`
  (index.js:54619) and `resendPackageAskLink` (index.js:53534) skip handled
  asks. Company questions ("A company asks", `package_ask_question_2lang`)
  still go: a company may need an answer to price.
- **Business clock** = pure module `functions/business_clock.js`, New York
  time, whole calendar days closed (Sat, Sun, the observed day of each US
  federal holiday), computed per year (no table to keep). Clients never
  compute holidays: `listPackageRequestOptions` gives them the closed days
  of the next 30 days; their twin only adds hours across those days.
- **Finality.** A company's price is FINAL when: it declined ("Not for us");
  or it missed the deadline; or it has a price and (the request is "Just the
  price", or only one company was asked, or it answered the best-price ask);
  or the deadline passed. A final price can no longer be changed by the
  company (`handled_price_final`); Laawol's "Fix this request"
  (admin_fix_ask.js) still can.
- **One company asked:** no best-price ask (its line "collecting prices from
  several companies" would be untrue); its price is final at once.
- **Floor for "Send this price":** `packageBargain.floorCents(fromCents,
  maxPercent, pickupFeeCents)` (package_bargain.js:104) with the company's
  `packageRequestSettings.bargain.maxPercent` (default 10), even when its
  customer-bargaining switch is off (that switch only hides the customer's
  button). The lowered price is applied with `loweredEstimate`
  (package_bargain.js:244), exactly like a bargain "yes" (new estimate
  version, `transit`/`canMeet` kept). The same price as now = "best".
- **No customer bargaining on a handled ask.** `bargainView`
  (package_bargain.js:377) closes with reason `laawol`; `askBetterPrice`
  refuses `bargain_laawol`. Cancel stays.
- **All companies said no before the deadline, zero prices:** straight to
  Needs a call; no extension (nobody is left to answer).
- **After the extension with no price:** Needs a call; the children stay
  open (a late price is welcome and makes it Ready to check) until the hold
  ends (deadline + 48 h), then the ask ends `no_prices` with no message.
- **Hold of the price for the customer:** 48 h from the moment the result is
  SENT (`endsAtMs = sentAtMs + 48 h`, written on the ask and every open
  child). Before that `endsAtMs = deadlineMs + 48 h`, moved on extension.
  No "ending" reminder for handled asks.
- **Accept** opens the usual day/time sheet, then `confirmPackageEstimate
  {askToken, action: "choose"}` (choosePackageAskOffer, index.js:54149).
  **"Customer agreed on the phone"** may give the day/time; without one the
  child is confirmed with `handoffToArrange: true` (the existing "company
  arranges the hand-over" state, package_requests.js:1276) and the company
  calls the customer with the number it now has. New
  `CONFIRMED_VIA.LAAWOL_PHONE = "laawol_phone"` (package_requests.js:64).
- **Texts (SMS)** follow the existing texting rules exactly
  (WHATSAPP_SMS_FALLBACK.md): `SMS_LIVE` on, US/Canada number, a recorded
  yes in `smsConsents` (`textConsentGiven`, index.js:27921), one sender
  `sendTwilioSms` (index.js:18567), `Laawol Digital:` prefix, STOP/HELP
  line. The two new texts go on `public_site/sms.html` + `sms-en.html` (the
  sms-fallback test compares page and code). Most online customers have no
  recorded yes, so at launch the result reaches many of them by app push or
  not at all: the admin list shows "Not reached" so Laawol calls.
- **Call Laawol** rings `laawolHandles.callPhoneE164` (a setting; empty =
  button hidden; no number is guessed) through the free in-app call, the
  same one used to call a company (§16); `tel:` only as the fallback. **WhatsApp Laawol** opens the
  existing Laawol chat `+1 347-559-6214` (`LAAWOL_WHATSAPP_DIGITS`,
  admin_web/src/lib/package-photo-ask.ts:202; `laawolHelpWhatsApp`,
  lib/services/package_form_clarity.dart:331).
- **Laawol's own calls** (Call customer, Call <Company>) are `tel:` links on
  the super admin's phone: super admins may see numbers
  (ADMIN_REQUESTS.md); Twilio's to-customer call is for companies.
- **Admin alerts**: push (no email) to the platform-activity recipients, as
  `alertUnansweredAsks` does: once when an ask is Ready to check, once at
  Needs a call, once at halfway when a company is still to call.
- **The customer's request code** is the ask's own `handling.code`
  ("L-" + 6 characters of `newRequestCode`'s alphabet, from a hash of the
  ask id; display and search only, never a lookup key).
- **Names:** the result company has a price, so its name shows
  (`nameHidden`, package_asks.js:155). Nothing new.
- **Tag** always follows the priority (one price too): price -> "Lowest
  price", fast -> "Fastest", both -> "Best of both".
- **Flow position:** three new screens after the hand-off (and pickup
  address), before the comparison. They count as ONE progress step; Laawol
  skips "compare" and "when" with their numbers kept (the total never
  shrinks, admin_web/src/lib/package-progress.ts:21). The WhatsApp form
  cannot move on a tap: one screen with the three choices pre-set.

## 3. Data (server writes only)

### `packageAsks/{askId}` (extra fields)

```
handledBy        "laawol"                top level: admin query + billing
handlingDueAtMs  number (0 = nothing due)   the 10-minute sweep
handling {
  by             "laawol"
  priority       "both" | "price" | "fast"
  ready          boolean                   "Yes, ready"
  code           "L-7K3QXA"
  windowHours    24 | 6 (as set at submit: later setting changes never move it)
  firstDeadlineMs  business-clock deadline at submit
  deadlineMs     current deadline (moved once by the extension)
  halfwayAtMs    addBusinessHours(createdAtMs, windowHours / 2)
  extendedAtMs   0 | when the extension was made
  state          "waiting" | "needs_call" | "ready" | "sent" | "chosen" | "closed"
  readyAtMs, needsCallAtMs, sentAtMs     0 until then
  result         null | {requestId, tag: "price"|"fast"|"both", computedAtMs}
  sentBy         null | {uid, name} | {auto: true}
  held           null | {byUid, byName, atMs}
  agreed         null | {byUid, byName, atMs, requestId}
  chosenVia      "" | "customer" | "phone"
  outbox         string[]  due: "later" | "result" | "admin_ready" |
                           "admin_needs_call" | "admin_halfway"
  told           {laterAtMs, resultAtMs,
                  result: {push, sms, whatsapp} booleans (what reached them),
                  adminReadyAtMs, adminNeedsCallAtMs, adminHalfwayAtMs}
}
input.handling   {priority, ready}         replayed by "Ask again"
answerByMs       = handling.deadlineMs     (existing field, kept in step)
endsAtMs         deadlineMs + 48 h, then sentAtMs + 48 h
remindAtMs       0                          (no ending reminder)
```

The customer can read this doc (rule `sender.uid`, firestore.rules:923), so
it holds no price, no company name and no count. The "why" line is computed
on the fly for admins only (§5 `whyOf`).

### Child `packageRequests/{id}` (extra fields; the company reads these)

```
handledBy   "laawol"
handling {
  by            "laawol"
  ready         boolean       -> "Ready to send now"
  fast          boolean       priority "fast" -> "Customer needs it fast"
  bestPriceAsk  null | {askedAtMs, fromCents, floorCents,
                        answer: "" | "lowered" | "best",
                        priceCents (the total after the answer), answeredAtMs,
                        answeredByUid, answeredByName}
  final         boolean
  finalAtMs     number
}
ask.answerByMs, ask.endsAtMs    follow the ask (extension, send)
```

Never on the child: the priority "price"/"both", the customer's contact
(unchanged rule), other companies, the result. `bestPriceAsk` opens (in the
same write) at the child's first price when `ready && ask.count > 1`: at
creation for an automatic list price, else in `sendPackageEstimate`. A later
price change through the normal editor while it is open moves
`fromCents`/`floorCents` with it.

On the chosen child (choose or agreed): `confirmedVia` "link" or
`"laawol_phone"`; `handledBy` stays — billing counts chosen children with
`handledBy == "laawol"`.

### `platformConfig/laawolHandles`

```
enabled           boolean  false   show the choice / accept handled asks
autoSend          boolean  false   "Send results by themselves"
bothDays          int 1..60    7   N
bothPercent       int 0..50   10   P
windowHours       int 1..72   24
fastWindowHours   int 1..24    6   (<= windowHours)
whatsappOn        boolean  false   the two new templates may be queued
callPhoneE164     string   ""      "Call Laawol" (E.164, "" = hidden)
updatedAtMs, updatedByUid
```

Server reads with `laawolHandles.settingsOf(raw)` (defaults + clamps),
cached 60 s (always fresh in emulator tests, like the pricing switch).

### Rules and indexes

- firestore.rules: **no change** (platformConfig, packageAsks and
  packageRequests rules already fit).
- firestore.indexes.json: `packageAsks`: `handledBy ASC, createdAtMs DESC`
  (admin list). `handlingDueAtMs` is a single-field range + orderBy
  (automatic).

## 4. Server API (actions on existing callables)

Refusals follow the request convention (`details.reason`; `reasons[]` for
invalid-argument). Each new code gets an English sentence in the server
messages map, a French entry on the website and both ARB files.

### 4.1 `listPackageRequestOptions` (index.js:54915)

Answer gains:
```
laawolHandles: {enabled, windowHours, fastWindowHours,
                closedDays: ["2027-01-02", ...]   // NY dates, next 30 days
                callPhoneE164, whatsappE164: "+13475596214"}
```
`enabled` is false unless both gates are on.

### 4.2 `submitPackageRequest` (index.js:55018) with `handling`

```
{ask: true, askAll: true, pieces: [...], handling: {priority, ready}, ...the askAll fields}
```
- `priority` in both|price|fast; `ready` boolean. Bad -> invalid-argument
  `handling_invalid`; `handling` without `askAll: true` or with
  `direction: "to_us"` -> `handling_invalid`; gate off -> failed-precondition
  `handling_off`. Other codes as askAll (`ask_nobody`, `pickup_out_of_area`,
  `ask_open`, ...).
- Creates the ask with §3 fields (deadline from `addBusinessHours`), every
  child with `handling`; an auto-priced ready child opens its best-price ask
  and its company gets `best_price_asked` instead of `ask_list_price`.
- `adminAlertDueAtMs` (1 h "nobody answered") stays.
- Answer: as askAll, with `pricedCount: 0`, `lowestCents: null`, and
  `handling: {code, priority, ready, deadline (ISO), pausedKind: "" |
  "weekend" | "holiday"}`.

### 4.3 `getPackageRequestByToken {askToken}` (index.js:55462)

`packageAskPage` (index.js:54085) runs `processPackageAsk` first, then
`askView` adds, for a handled ask:
```
handling: {
  priority, ready, code,
  phase: "waiting" | "result" | "closed",   // result = sent (or chosen after)
  deadline: ISO, extended: boolean,
  pausedKind: "" | "weekend" | "holiday",   // the clock is paused right now
  callPhoneE164, whatsappE164,
  result: null | {requestId, tag: "price"|"fast"|"both", otherCount}
}
```
- `waiting`: `offers` = only anonymous rows that asked something
  (`asksUnseen`); `pricedCount` 0; `lowestCents` null; `canChoose` false.
- `result`: `offers` = every priced offer as today (the result among them,
  found by `result.requestId`); `otherCount` = priced offers minus one.
- Every offer: `bargainOpen: false`, `bargainClosedReason: "laawol"`.

### 4.4 `confirmPackageEstimate {askToken, action: "choose"}` (index.js:55670)

Unchanged input/answer. Handled ask without a sent result ->
failed-precondition `handled_not_ready` (`chooseDecision`,
package_asks.js:433). On choose: `handling.state "chosen"`, `chosenVia
"customer"`; the company event is `handled_won` ("You got this customer")
instead of `ask_won`. `ask_again` (index.js:54368) copies `input.handling`.
`cancel` sets `handling.state "closed"`.

### 4.5 `askBetterPrice` (index.js:56571)

Handled ask child -> failed-precondition `bargain_laawol`.

### 4.6 `sendPackageEstimate` (index.js:56366) on a handled child

- Final price -> failed-precondition `handled_price_final`.
- First price on a ready child of a 2+ company ask: opens
  `handling.bestPriceAsk`; the answer gains `bestPriceAsk` so the screen
  opens the sheet at once.
- No customer message.

`declinePackageRequest` (index.js:58354) unchanged: a decline is final.

### 4.7 `answerBetterPrice {action: "best_price"}` (index.js:56663) — the company

```
{action: "best_price", businessId, requestId, answer: "lower" | "best", cents?}
-> {ok: true, handling: {bestPriceAsk, final: true}, totalCents}
```
Who: staff who may send prices on that business (the callable's existing
`loadStaffPackageRequest`). Refusals:

| Case | code | reason |
|---|---|---|
| not a handled child / no open best-price ask | failed-precondition | `best_price_not_asked` |
| already answered | failed-precondition | `best_price_answered` |
| ask or child closed, or past the deadline | failed-precondition | `best_price_closed` |
| `lower` and `cents > fromCents` (equal = `best`, not refused) | invalid-argument | `best_price_not_lower` |
| `lower` and `cents < floorCents` | invalid-argument | `best_price_too_low`, `details.floorCents` |
| estimate locked by another person | failed-precondition | `estimate_locked` (existing) |

`lower`: `loweredEstimate`, version + 1, history `best_price_lowered`;
`best`: total unchanged, history `best_price_kept`. Both set `final: true`
and run `processPackageAsk`. Without `action` the callable is the customer
bargain answer as today.

### 4.8 `requestMessages` admin actions (index.js:57644) — super admins only

Each: `requireAuth` + `requireSuperAdmin` (index.js:2446); writes go to the
admin audit log. `requestMessages` gains the three Twilio secrets.

| action | input | answer | refusals |
|---|---|---|---|
| `adminHandledList` | `{}` | `{asks: [row], nowMs}` | — |
| `adminHandledDetail` | `{askId}` | `{ask, companies, result}` | `handled_not_found` |
| `adminHandledSend` | `{askId}` | `{success, sentAtMs, told: {push, sms, whatsapp}}` | `handled_not_found`, `handled_not_ready` (no result), `handled_already_sent` |
| `adminHandledHold` | `{askId, hold: boolean}` | `{success, held}` | `handled_not_found`, `handled_already_sent` |
| `adminHandledAgreed` | `{askId, requestId?, when?}` | `{success, requestId, code}` | `handled_not_found`, `handled_not_ready` (that company has no final price), `chooseDecision` codes, `cleanWhen` codes when `when` given |
| `adminHandledSettings` | `{settings: {...§3 fields}}` | `{success, settings}` | invalid-argument `handled_settings_invalid` + `reasons[]` |

List `row` (last 30 days + every ask not yet sent, newest first, at most 300;
children read only for asks not yet sent):
```
{askId, code, createdAtMs, tab: "needs_call"|"ready"|"waiting"|"sent",
 state, priority, ready, shipMode, destination {id, name}, handoff,
 customerName, customerPhoneE164, deadlineMs, extended, held: boolean,
 result: null | {businessName, totalCents, tag},
 sentAtMs, sentAuto, chosen: boolean, agreed: boolean,
 reached: null | {push, sms, whatsapp},         // after send
 companyCalls: [{requestId, businessName, businessPhoneE164,
                 reason: "no_price" | "best_price"}],
 counts: {asked, priced, final}}                // admins only
```
Detail: `ask` = the row + `receiver {name, phoneE164}`, `pieces` (as
`adminRequests` shows them), `neededBy`, `pickupAddress`, `token`,
`sentBy`, `held`, `agreed`; `companies` = `[{requestId, code, businessId,
businessName, businessPhoneE164, status, state: "waiting"|"priced"|
"declined"|"no_answer", firstCents, totalCents, bestPrice: null |
{answer, priceCents, answeredAtMs}, final, transit, canMeet, arrival,
partial, isResult}]`; `result` = `{requestId, tag, why: {code, of, days,
percent, date}}` (`whyOf`, §5) computed with the current settings.

Send: `state "sent"`, `sentAtMs`, `sentBy`, `endsAtMs = now + 48 h` (ask and
children), clears `held`, delivers "result" at once (§4.10). Agreed: runs the
choose transaction for `requestId` (default `result.requestId`; any child
with a final price), `confirmedVia "laawol_phone"`, `agreed`, `chosenVia
"phone"`, `handling.state "chosen"` (marks sent too when it was not).

`adminRequests` rows (admin_requests.js) gain `handledBy` so the Requests
page can badge them.

### 4.9 `handledStep` rules (the timers)

| When | What |
|---|---|
| a ready child gets its first price, 2+ asked | open `bestPriceAsk` (in the price write) |
| every child final, 1+ price | `result = pickBestPrice(...)`, `state "ready"`, outbox `admin_ready`; `autoSend && !held` -> also sent (outbox `result`, `sentBy {auto}`) |
| every child final, 0 prices | `state "needs_call"`, outbox `admin_needs_call` |
| `halfwayAtMs` reached, `ready`, state waiting, a child with no price or an open best-price ask | outbox `admin_halfway` (once); the list shows its `Call <Company>` rows |
| `deadlineMs`, 1+ price | children with no answer close `no_answer` (a miss, as today); every priced child final; then the "every child final" row |
| `deadlineMs`, 0 prices, not extended | `deadlineMs = addBusinessHours(deadlineMs, windowHours)`, `extendedAtMs`, children's `ask.answerByMs`/`endsAtMs` move, outbox `later` |
| `deadlineMs`, 0 prices, extended | `state "needs_call"`, outbox `admin_needs_call`; children stay open |
| a price arrives in `needs_call` | final at once -> "ready" |
| `endsAtMs` | ask ends as today (`no_choice` / `no_prices`), `state "closed"`; no customer message |

`handlingDueAtMs` = the earliest of: now (outbox not empty), `halfwayAtMs`
(not yet told), `deadlineMs` (state waiting/needs_call), `endsAtMs`; 0 when
closed. The ask's `nextAction`/`nextActionAt` keep working for `end`.

### 4.10 Messages

Customer (only from `sweepHandledAsks` and `adminHandledSend`), in the ask's
language, at most once each (`told.*`):

- **App push** (`sendPreferenceNotification`, key `shipmentActivity`, to
  `packageRequestOwnerUid`), `data: {type: "package_ask", event:
  "handled_result" | "handled_later", askToken}` (every app version opens
  the ask screen).
- **Text**: the §2 rules; bodies in `sms_fallback.js`.
- **WhatsApp** only when `whatsappOn === true`: a `containerUpdates` row
  `ask_{askId}_handled_result` / `_handled_later` (the existing queue and
  sender, `queuePackageAskMessage`, index.js:53239). Off: no row at all.

| Event | Push title / body | Text | WhatsApp template |
|---|---|---|---|
| result | "Your price is ready" / "{price} to {country}. Tap to accept." | `Laawol Digital: your price is ready / votre prix est pret. {link} Reply STOP to opt out, HELP for help.` | `laawol_price_ready_2lang` |
| later | "Your price will come by {time}" / (none) | `Laawol Digital: your price will come by {Mon 6:00 PM} / votre prix arrivera {lun. 18:00}. {link} Reply STOP to opt out, HELP for help.` | `laawol_price_later_2lang` |

`{link}` = `https://customer.laawoldigital.com/a/{token}`. US dates and
12-hour time in English; French 24-hour.

Templates for Meta (Utility wording per ASK_BUSINESSES.md §10; language
`en`; button "My request · Ma demande" ->
`https://customer.laawoldigital.com/a/{{1}}`, the ask token):

`laawol_price_ready_2lang` — 1 name, 2 price EN, 3 destination EN,
4 price FR, 5 destination FR:
```
Hello / Bonjour {{1}} 👋

*ENGLISH*
The estimate for your request to {{3}} is ready: {{2}}. Tap the button to see it and confirm.
───
*FRANÇAIS*
Le devis pour votre demande vers {{5}} est prêt : {{4}}. Appuyez sur le bouton pour le voir et confirmer.

Thank you. / Merci.
```
`laawol_price_later_2lang` — 1 name, 2 time EN, 3 time FR:
```
Hello / Bonjour {{1}} 👋

*ENGLISH*
An update on your request: your estimate will be ready by {{2}}.
───
*FRANÇAIS*
Du nouveau pour votre demande : votre devis sera prêt d'ici le {{3}}.

Thank you. / Merci.
```

Company (bell + push through `notifyPackageAskBusiness`, index.js:53221,
words in `askNotificationText`, package_asks.js:1322):
- `best_price_asked`: "Send your best price" / "{code}: Laawol is
  collecting prices." (auto list price case; after a manual price the sheet
  opens on screen instead).
- `handled_won`: "You got this customer" / "{name} · {code}. Their number
  is on the request."

Admin (platform-activity push, `data: {type: "laawol_handles", askId}`):
- `admin_ready`: "Ready to check · {code}" / "{country} · {Sea|Air}".
- `admin_needs_call`: "Call the customer · {code}" / "No price yet."
- `admin_halfway`: "Call companies · {code}" / "{n} have not answered."

## 5. Pure functions

### `functions/business_clock.js` (test/business-clock.test.js)

```
ZONE = "America/New_York"
federalHolidays(year) -> [{name, date: "YYYY-MM-DD", observed: "YYYY-MM-DD"}]
   New Year, MLK (3rd Mon Jan), Presidents (3rd Mon Feb), Memorial (last Mon May),
   Juneteenth, Independence, Labor (1st Mon Sep), Columbus (2nd Mon Oct),
   Veterans, Thanksgiving (4th Thu Nov), Christmas. Sat -> Fri before, Sun -> Mon after.
closedKind(dateKey) -> "" | "weekend" | "holiday"
isClockPaused(ms) -> boolean
nextOpenTime(ms) -> ms            ms itself when open, else NY midnight of the next open day
addBusinessHours(startMs, hours) -> ms
windowDeadline(startMs, hours, fast) -> ms   the deadline of a handled ask (owner 2027-01-02):
   a window that STARTS on a closed day ends the next open day at 6:00 PM NY
   (Fastest: 12:00 PM), plus any hours beyond 24 (6); one that starts on an
   open day is addBusinessHours. Twins: admin_web/src/lib/business-clock.ts,
   lib/services/business_clock.dart (same cases in all three tests).
windowHalfway(startMs, hours, fast) -> ms    half the open hours from where the clock runs
pausedKindBetween(startMs, endMs) -> "" | "weekend" | "holiday"   (holiday only when no weekend day is crossed)
closedDays(fromMs, days) -> ["YYYY-MM-DD", ...]
```
Cases:
- 2027 observed list: 01-01, 01-18, 02-15, 05-31, 06-18 (Jun 19 Sat),
  07-05 (Jul 4 Sun), 09-06, 10-11, 11-11, 11-25, 12-24 (Dec 25 Sat), and
  12-31-2027 (Jan 1 2028 Sat).
- Mon 01/04/2027 10:00 + 24 h = Tue 01/05 10:00.
- Fri 01/08/2027 18:00 + 24 h = Mon 01/11 18:00 (the "Monday 6:00 PM" line).
- Sat 01/02/2027 11:00 + 24 h = Tue 01/05 00:00; + 6 h = Mon 01/04 06:00.
- Fri 01/15/2027 18:00 + 24 h = Tue 01/19 18:00 (weekend + MLK).
- Fri 21:00 + 6 h = Mon 03:00.
- DST: Fri 03/12/2027 20:00 EST + 24 h = Mon 03/15 20:00 EDT (the jump is on
  the closed Sunday). Same for Fri 11/05/2027.
- Thu 12/23/2027 12:00 + 24 h = Mon 12/27 12:00 (Fri 12/24 closed).
- `isClockPaused` true on Sat/Sun/observed holiday, false Fri 23:59.
- `windowDeadline`: Sat 01/02/2027 11:00 -> Mon 01/04 18:00 (Fastest Mon
  12:00); MLK Mon 01/18/2027 09:00 -> Tue 01/19 18:00 (Fastest 12:00); Fri
  01/08 21:00 (open start) -> Mon 01/11 21:00 (Fastest Mon 03:00).
- `closedDays` from Sat 01/02/2027, 30 days: 01-02, 01-03, 01-09, 01-10,
  01-16, 01-17, 01-18, 01-23, 01-24, 01-30, 01-31.

### `functions/laawol_handles.js` (test/laawol-handles.test.js)

```
HANDLES {PRIORITIES, DEFAULTS {windowHours: 24, fastWindowHours: 6, bothDays: 7,
  bothPercent: 10}, HOLD_AFTER_SEND_MS: 48 h, CODE_PREFIX: "L-"}
HANDLES_MESSAGES                      refusal code -> English sentence
settingsOf(raw) -> settings           defaults + clamps
validateSettings(input) -> {settings, errors[]}
cleanHandling(input) -> {priority, ready} | null
handlingCode(askId) -> "L-XXXXXX"
newHandling({priority, ready, nowMs, settings, askId}) -> handling    (deadlines via business clock)
childHandling({ready, priority}) -> child handling
openBestPriceAsk(child, {count, maxPercent, nowMs}) -> bestPriceAsk | null
bestPriceDecision(child, input, nowMs) -> {code | null, answer, cents}
finalState(child, ask, nowMs) -> {final: boolean, kind: "declined"|"no_answer"|"priced"|"waiting"|"best_price_open"}
pickBestPrice(offers, {priority, neededBy, bothDays, bothPercent}) -> null | {requestId, tag}
   offers: [{requestId, totalCents, transit: {minDays, maxDays}|null, canMeet, partial}]
whyOf(result, offers, settings) -> {code: "cheapest"|"fastest"|"faster_for_more"|"only_price"|"meets_date", of, days, percent, date}
handledStep(ask, children, settings, nowMs) -> {expireChildren, childPatches, askPatch,
   handlingPatch, outbox[], dueAtMs, end}
customerHandlingView(ask, children, settings, nowMs) -> the §4.3 block
handledTab(ask, children, nowMs) -> "needs_call"|"ready"|"waiting"|"sent"
companyCallsDue(ask, children, nowMs) -> [{requestId, reason}]
pushText(event, ask, language, extra) -> {title, body}           EN + FR
```

`pickBestPrice` order: (1) full prices before `partial` ones (a price that
leaves items out wins only when no full price exists); (2) with `neededBy`:
`canMeet` yes, else maybe, else the rest (no `canMeet` = rest); (3) within
that group, by priority. Arrival for Both = midpoint `(minDays + maxDays) /
2`; no `transit` never counts as sooner (and goes last for Fastest). Ties:
lower price, then sooner, then `requestId`. "More" is integer-exact:
`other * 100 <= cheapest * (100 + P)`.

Cases:
- No offers -> null. One offer -> it, tag by priority (`only_price`).
- price: $500 vs $450 -> $450 (`cheapest`, of 2); equal price -> sooner.
- fast: 3–5 $900 vs 5–7 $600 -> 3–5; 3–5 vs 3–7 -> 3–5; same range ->
  cheaper; no transit last.
- both: A $500 28–42 (35) vs B $540 14–21 (17.5): 8 % more, 17.5 days
  sooner -> B (`faster_for_more`, days 17, percent 8). B $560 (12 %) -> A.
  B 5 days sooner -> A. Exactly 10 % and exactly 7 days -> B (inclusive).
  Two qualifying -> the sooner one. N = 3 / P = 20 from settings change it.
- neededBy: A cheapest `no`, B `yes` -> B for every priority (`meets_date`);
  no `yes`, a `maybe` -> among maybes.
- partial $300 vs full $500 -> full.

`handledStep` cases: every row of §4.9; a child priced after
`needs_call`; all declined -> needs_call without extension; hold blocks
auto-send but not the ready state; a sent ask only ends at `endsAtMs`;
idempotent (running twice adds nothing to the outbox).
`bestPriceDecision`: each refusal of §4.7; equal price = best.
`finalState`: not ready priced = final; ready priced with open ask = not
final until the deadline; one company asked = final.

## 6. Website (admin_web/src only)

Files:
- `lib/business-clock.ts` (+ test): `addBusinessHours(startMs, hours,
  closedDays)`, `pausedKindBetween`, NY midnight via `Intl`; the §5 clock
  cases fed with `closedDays`.
- `lib/laawol-handles.ts` (+ test): the payload (`handlingPayload`,
  merged-key pieces for signed-in lines), the view parse, the tag and
  countdown text (`h:mm:ss`, hours may pass 24), the weekend/holiday line,
  all EN/FR words, the refusal sentences.
- `lib/laawol-handles-admin.ts` (+ test): tab grouping, why-line words,
  settings validation mirror.
- `components/laawol-handles-choice.tsx`: the three picture-button screens.
- `components/package-request-form.tsx`, `lib/request-step-screens.ts`
  (`REQUEST_SCREENS`, line 23), `lib/package-progress.ts`: new screens
  `how`, `priority`, `ready` (§2 "Flow position"). Laawol ->
  `askAllPayload` + `handling`; the weekend line on the last screen above
  Send; the Sent screen shows the countdown block and the link.
- `components/handled-countdown.tsx`, `components/handled-result.tsx`;
  `components/package-ask-page.tsx` shows them when `ask.handling` is there.
- `components/my-packages.tsx`: a handled ask row "Laawol is getting your
  price · By {time}" / the result.
- `components/business/package-requests-panel.tsx` + new
  `components/business/best-price-dialog.tsx`: the tags, the sheet after
  Send price (and from the card while open), the answered line.
- `components/admin-handles-view.tsx`: list with tabs, detail, settings card;
  `lib/admin-areas.ts` (area `handles`, governance `superAdmin`, next to
  `requests`, line 68), `components/admin-console.tsx` (Overview group
  line 254 + render near 2877); `lib/notification-routing.ts`
  (`laawol_handles` -> that area); `components/admin-requests-view.tsx`
  (badge "Laawol handles it").
- `lib/french-dom.ts`: every string below. Typed names, codes and prices
  stay in `data-no-translate`.

### Words (website and app)

Customer — form

| English | French |
|---|---|
| How do you want your price? | Comment voulez-vous votre prix ? |
| Laawol gets my best price | Laawol trouve mon meilleur prix |
| One price. We do the work. | Un seul prix. On s'occupe de tout. |
| I compare myself | Je compare moi-même |
| See every price and pick. | Voyez tous les prix et choisissez. |
| What matters most? | Qu'est-ce qui compte le plus ? |
| Both | Les deux |
| Good price, on time | Bon prix, à temps |
| Lowest price | Prix le plus bas |
| Cheapest | Le moins cher |
| Fastest | Le plus rapide |
| Arrives soonest | Arrive le plus tôt |
| Are your things ready to send? | Vos affaires sont-elles prêtes à partir ? |
| Yes, ready | Oui, prêtes |
| I can bring them now | Je peux les apporter maintenant |
| Just the price | Juste le prix |
| Not ready yet | Pas encore prêtes |
| Weekend: your price by {time}. | Week-end : votre prix d'ici {time}. |
| Holiday: your price by {time}. | Jour férié : votre prix d'ici {time}. |

Customer — waiting and result

| English | French |
|---|---|
| Laawol is getting your price | Laawol cherche votre prix |
| Time left | Temps restant |
| By {time} | D'ici {time} |
| Your price will come by {time} | Votre prix arrivera d'ici {time} |
| Your price is coming. | Votre prix arrive. |
| Call Laawol | Appeler Laawol |
| WhatsApp Laawol | WhatsApp Laawol |
| Request code | Code de la demande |
| Your price | Votre prix |
| Best of both | Le meilleur des deux |
| Arrives in about {min} to {max} days | Arrive dans environ {min} à {max} jours |
| Arrives by {date} | Arrive d'ici le {date} |
| Accept | Accepter |
| See the other {n} prices | Voir les {n} autres prix |
| See the other price | Voir l'autre prix |
| Hide the other prices | Masquer les autres prix |
| Your price is ready | Votre prix est prêt |
| {price} to {country}. Tap to accept. | {price} pour {country}. Touchez pour accepter. |

Company

| English | French |
|---|---|
| Ready to send now | Prêt à partir maintenant |
| Customer needs it fast | Le client est pressé |
| Send your best price | Envoyez votre meilleur prix |
| Laawol is collecting prices from several companies. | Laawol réunit les prix de plusieurs entreprises. |
| Your price | Votre prix |
| Send this price | Envoyer ce prix |
| This is my best price | C'est mon meilleur prix |
| Enter a lower price, or tap This is my best price. | Entrez un prix plus bas, ou touchez C'est mon meilleur prix. |
| That is below your lowest price ({price}). | C'est sous votre prix le plus bas ({price}). |
| Best price sent: {price} | Meilleur prix envoyé : {price} |
| Your price is final for this request. | Votre prix est définitif pour cette demande. |
| You got this customer | Vous avez ce client |
| {name} · {code}. Their number is on the request. | {name} · {code}. Son numéro est sur la demande. |
| {code}: Laawol is collecting prices. | {code} : Laawol réunit les prix. |

Laawol admin

| English | French |
|---|---|
| Laawol handles it | Laawol s'en occupe |
| Needs a call | À appeler |
| Ready to check | À vérifier |
| Waiting | En attente |
| Sent | Envoyé |
| Call {company} | Appeler {company} |
| No price yet | Pas encore de prix |
| Best price not answered | Meilleur prix sans réponse |
| Declined | Refusé |
| Did not answer | N'a pas répondu |
| Lowered to {price} | Baissé à {price} |
| Kept {price} as best price | {price} gardé comme meilleur prix |
| Chosen | Choisi |
| Cheapest of {n} | Le moins cher sur {n} |
| {days} days sooner for {percent}% more | {days} jours plus tôt pour {percent} % de plus |
| Only price | Seul prix |
| Can arrive by {date} | Peut arriver d'ici le {date} |
| Priority | Priorité |
| Ready now | Prêt maintenant |
| Deadline {time} | Limite {time} |
| Extended to {time} | Prolongé jusqu'à {time} |
| No price after the extra time. Call the customer. | Aucun prix après le délai en plus. Appelez le client. |
| Send to customer | Envoyer au client |
| Hold | Retenir |
| Release | Libérer |
| Held by {name} | Retenu par {name} |
| Customer agreed on the phone | Le client a accepté au téléphone |
| Choose {company} for this customer? | Choisir {company} pour ce client ? |
| Agreed on the phone by {name}, {time} | Accepté au téléphone par {name}, {time} |
| Sent by {name}, {time} | Envoyé par {name}, {time} |
| Sent automatically, {time} | Envoyé automatiquement, {time} |
| Reached by: {channels} | Prévenu par : {channels} |
| app | appli |
| text | texto |
| Not reached. Call them. | Pas joint. Appelez-le. |
| Nothing here. | Rien ici. |
| Show the choice to customers | Montrer le choix aux clients |
| Send results by themselves | Envoyer les résultats tout seuls |
| Faster price wins if it arrives {n} days sooner | Le prix plus rapide gagne s'il arrive {n} jours plus tôt |
| for at most {p}% more | pour au plus {p} % de plus |
| Time to answer (hours) | Temps pour répondre (heures) |
| Time to answer when fast (hours) | Temps pour répondre si pressé (heures) |
| WhatsApp messages (after Meta approves) | Messages WhatsApp (après accord de Meta) |
| Laawol number for "Call Laawol" | Numéro de Laawol pour « Appeler Laawol » |
| Save | Enregistrer |
| Saved | Enregistré |
| Ready to check · {code} | À vérifier · {code} |
| Call the customer · {code} | Appeler le client · {code} |
| Call companies · {code} | Appeler les entreprises · {code} |
| {n} have not answered. | {n} n'ont pas répondu. |

Refusals

| code | English | French |
|---|---|---|
| `handling_off` | This is not available right now. Compare the prices yourself. | Ce n'est pas disponible pour le moment. Comparez les prix vous-même. |
| `handling_invalid` | Choose how you want your price. | Choisissez comment vous voulez votre prix. |
| `handled_not_ready` | Your price is not ready yet. | Votre prix n'est pas encore prêt. |
| `bargain_laawol` | Laawol already asked for the best price. | Laawol a déjà demandé le meilleur prix. |
| `best_price_not_asked` | There is no best-price question on this request. | Il n'y a pas de demande de meilleur prix sur cette demande. |
| `best_price_answered` | You already sent your best price. | Vous avez déjà envoyé votre meilleur prix. |
| `best_price_closed` | This request is closed. | Cette demande est fermée. |
| `best_price_not_lower` | Enter a lower price, or tap This is my best price. | Entrez un prix plus bas, ou touchez C'est mon meilleur prix. |
| `best_price_too_low` | That is below your lowest price ({price}). | C'est sous votre prix le plus bas ({price}). |
| `handled_price_final` | Your price is final for this request. | Votre prix est définitif pour cette demande. |
| `handled_not_found` | This request was not found. | Cette demande est introuvable. |
| `handled_already_sent` | The price was already sent to the customer. | Le prix a déjà été envoyé au client. |
| `handled_settings_invalid` | Check the settings. | Vérifiez les réglages. |

## 7. App (my_flutter_app/lib, test, l10n)

Files:
- `lib/services/business_clock.dart` (new, pure, on `eastern_clock.dart`):
  `addBusinessHours(start, hours, closedDays)`, `pausedKindBetween`.
- `lib/services/laawol_handles.dart` (new, pure): `HandledAskView` parse of
  `ask.handling`, `handlingPayload`, merged-key pieces for signed-in drafts,
  countdown parts, tag keys, weekend line, refusal -> ARB key.
- `lib/services/laawol_handles_admin.dart` (new): the six `requestMessages`
  admin calls, row/detail models, tab grouping.
- `lib/services/package_form_clarity.dart`: `RequestPage` (line 155) gains
  `how`, `priority`, `ready` (after `handoff`/`pickup`, before `compare`).
- `lib/screens/package_request_form_screen.dart` + new
  `lib/widgets/laawol_handles_choice.dart` (picture buttons, the
  `ship_mode_choice.dart` pattern): the three screens, Laawol ->
  `submitAskAllPayload` + `handling`, weekend line above Send, Sent page
  countdown.
- `lib/services/package_asks.dart`: `AskView.handling`; choose unchanged.
- `lib/screens/package_ask_screen.dart` + new
  `lib/widgets/handled_countdown.dart` (1 s ticker, disposed; offset from
  the server's `now`) and `lib/widgets/handled_result_card.dart`.
- `lib/screens/my_package_requests_screen.dart`: the handled ask row.
- `lib/services/package_requests.dart`: child `handling` parse,
  `answerBestPrice(...)` (`answerBetterPrice {action: "best_price"}`).
- `lib/screens/business_requests_screen.dart` (tags),
  `lib/screens/package_estimate_screen.dart` + new
  `lib/widgets/best_price_sheet.dart`.
- Admin: new `lib/screens/laawol_handles_admin_screen.dart` (tabs),
  `lib/screens/laawol_handles_detail_screen.dart`,
  `lib/screens/laawol_handles_settings_screen.dart`;
  `lib/screens/platform_admin_dashboard_screen.dart`
  (`_DashboardHeaderActions`, line 286: buttons for `superAdmin` only — this
  one and Part B's Calls); `lib/main.dart` push routing `laawol_handles`.
- Calls: `url_launcher` `tel:` / `https://wa.me/13475596214`.
- Tests: `test/business_clock_test.dart`, `test/laawol_handles_test.dart`,
  `test/laawol_handles_admin_test.dart`, widget tests for the choice
  screens, countdown (fake clock), result card, best-price sheet; EN + FR.

ARB keys (EN in app_en.arb, FR in app_fr.arb, @metadata with placeholders;
words = §6 tables): `lhHowTitle`, `lhLaawol`, `lhLaawolLine`, `lhCompare`,
`lhCompareLine`, `lhPriorityTitle`, `lhBoth`, `lhBothLine`, `lhPrice`,
`lhPriceLine`, `lhFast`, `lhFastLine`, `lhReadyTitle`, `lhReadyYes`,
`lhReadyYesLine`, `lhReadyNo`, `lhReadyNoLine`, `lhWeekendBy(time)`,
`lhHolidayBy(time)`, `lhWaitingTitle`, `lhTimeLeft`, `lhBy(time)`,
`lhLaterBy(time)`, `lhComing`, `lhCallLaawol`, `lhWhatsAppLaawol`,
`lhCode`, `lhYourPrice`, `lhTagPrice`, `lhTagFast`, `lhTagBoth`,
`lhArrivesAbout(min, max)`, `lhArrivesBy(date)`, `lhAccept`,
`lhSeeOthers(n)` (plural one/other), `lhHideOthers`, `lhReadyToSend`,
`lhNeedsFast`, `lhBestTitle`, `lhBestLine`, `lhBestSend`, `lhBestKeep`,
`lhBestSent(price)`, `lhAdminTitle`, `lhTabCall`, `lhTabReady`,
`lhTabWaiting`, `lhTabSent`, `lhCallCompany(company)`, `lhNoPriceYet`,
`lhBestUnanswered`, `lhDeclined`, `lhNoAnswer`, `lhLowered(price)`,
`lhKept(price)`, `lhChosen`, `lhWhyCheapest(n)`, `lhWhyFaster(days,
percent)`, `lhWhyOnly`, `lhWhyMeets(date)`, `lhPriority`, `lhReadyNow`,
`lhDeadline(time)`, `lhExtended(time)`, `lhNoPriceCall`, `lhSend`,
`lhHold`, `lhRelease`, `lhHeldBy(name)`, `lhAgreed`,
`lhAgreedConfirm(company)`, `lhAgreedBy(name, time)`, `lhSentBy(name,
time)`, `lhSentAuto(time)`, `lhReachedBy(channels)`, `lhChannelApp`,
`lhChannelText`, `lhNotReached`, `lhEmpty`, `lhSetEnabled`, `lhSetAuto`,
`lhSetDays(n)`, `lhSetPercent(p)`, `lhSetWindow`, `lhSetFastWindow`,
`lhSetWhatsApp`, `lhSetPhone`, `lhSave`, `lhSaved`, and one key per
refusal code (`lhErr` + code in camel case, e.g.
`lhErrBestPriceTooLow(price)`). Existing keys reused: Call customer,
Cancel, Close, Try again.

## 8. Split of work (three helpers at once; Part A + Part B)

**SERVER** — owns: `my_flutter_app/functions/business_clock.js` (new),
`laawol_handles.js` (new), `call_log.js` (new, Part B), `laawol_calls.js`
(Part B), `index.js`, `package_asks.js`, `package_requests.js`,
`package_bargain.js`, `admin_fix_ask.js` (a fix on a handled ask clears a
result not yet sent and reopens each repriced child's best-price ask; a
sent result stays), `admin_requests.js`, `whatsapp_package_flow.js` (screen
`LAAWOL` after `HOW`: three radio groups pre-set to Laawol / Both / Yes,
ready; `PICK` skipped for Laawol; the weekend line on `REVIEW`;
`FLOW_REVISION` 6, line 42, published as a new Flow version with
`ops/whatsapp/package_flow.py`), `whatsapp_templates.js` (the two templates'
variables), `sms_fallback.js` (the two texts), `functions/test/*` (new
`business-clock.test.js`, `laawol-handles.test.js`, `call-log.test.js`,
emulator `laawol-handles-callables.test.js`; `laawol-calls.test.js`
extended; existing ask/bargain tests kept green; scaling-contract untouched
and green), `functions/package.json` (`test:unit` + `test:handles`),
`my_flutter_app/firestore.indexes.json`, `public_site/sms.html`,
`public_site/sms-en.html`, `ops/whatsapp/*`.

**WEBSITE** — owns `admin_web/src/**` only (§6, §13).

**APP** — owns `my_flutter_app/lib/**`, `my_flutter_app/test/**`,
`lib/l10n/app_en.arb`, `lib/l10n/app_fr.arb` (+ `flutter gen-l10n` output)
(§7, §13).

This doc is edited only by the coordinator; helpers report their "as built"
notes back.

What the clients code against before the server is done (all fixed here):
- `listPackageRequestOptions` -> `laawolHandles {enabled, windowHours,
  fastWindowHours, closedDays, callPhoneE164, whatsappE164}` (§4.1).
- submit: `handling {priority: "both"|"price"|"fast", ready}` with
  `ask: true, askAll: true`; answer `handling {code, priority, ready,
  deadline, pausedKind}` (§4.2).
- ask view `handling {priority, ready, code, phase, deadline, extended,
  pausedKind, callPhoneE164, whatsappE164, result {requestId, tag,
  otherCount}}`, offers `bargainClosedReason: "laawol"` (§4.3).
- child doc `handledBy`, `handling {ready, fast, bestPriceAsk {askedAtMs,
  fromCents, floorCents, answer, priceCents, answeredAtMs}, final}` (§3);
  `sendPackageEstimate` answer `bestPriceAsk`; `answerBetterPrice {action:
  "best_price", answer: "lower"|"best", cents}` (§4.7).
- admin actions and shapes (§4.8); push `data.type "laawol_handles"` and
  customer `event "handled_result" | "handled_later"` (§4.10).
- Part B: `listLaawolCalls {scope: "all", ...}` and `{action: "follow_up"}`
  shapes (§12).
- config doc fields (§3); every refusal code (§6, §13 tables).
- Emulator fixtures: the server helper seeds one handled ask in each state
  and a few call rows for the emulator tests; the clients fake the same JSON
  in unit tests.

Definition of done per ENGINEERING_GUARDRAILS.md: typecheck, tests and build
green; run on the website (EN + FR) and the simulator (EN + FR) against the
emulators; website and app ship in the same round.

## 9. Risks and what is left out (Part A)

Risks:
- **Reaching the customer at launch.** The WhatsApp template is off and
  texts need a recorded yes, so many customers (guests, WhatsApp-form
  users) get no message when the result is sent. "Not reached" in the list
  is the fallback: Laawol calls. Turning `whatsappOn` on after Meta approves
  (Utility, not Marketing) fixes it; so would a text-consent line in the
  form (not in this build).
- **10-minute lateness** of deadlines and auto-send (the flush runs every
  10 minutes); deadlines shown to customers are exact, the sending is not.
- **Old apps and cached consoles** see handled children as plain ask
  children: no tags, no best-price sheet (their price turns final at the
  deadline), a generic error on `handled_price_final`. Old customer apps open
  a handled ask as an ordinary ask page (waiting, then the normal list).
- **Night hours count.** Weekday nights are open clock time (owner's rule),
  so a Fastest request sent Monday 11 PM is due Tuesday 5 AM; company
  reminders still respect quiet hours.
- **Counts on the admin side only**; any new customer-facing field must go
  through `customerHandlingView`, never straight from the ask doc.
- Ask-id-derived codes can repeat in theory; they are never used to look
  anything up.

Left out on purpose:
- Laawol choosing a different winner than the rule (staff can only send the
  computed one, or record "agreed on the phone" for any final price).
- Charging: only the `handledBy` tag.
- Reminders to companies about an unanswered best-price ask (the halfway
  call row covers it); "ready"/"fast" in company push titles.
- Customer bargaining on handled asks; the "ending" reminder; a WhatsApp
  message for the weekend note.
- Guinea -> USA and a company's own link.
- Text consent in the request form.

---

# Part B: Call log for Laawol

## 10. Owner decision (2027-01-02)

"I want tracking for when customers call businesses: metadata, how long the
call lasted, who called whom and how long they talked, so we can follow up
with the customer later." Super admins only, website Admin AND the app
admin. Built on Calls through Laawol (LAAWOL_CALLS.md) and Call customer
(CALL_CUSTOMER.md).

## 11. Build choices and data

- **No new function exports.** The list is a new scope of the existing
  `listLaawolCalls` (index.js:54892 -> `laawol_calls.js` `listLaawolCalls`,
  line ~1310); follow-up is an action on the same callable. Pure rules in
  new `functions/call_log.js` (test/call-log.test.js).
- **The Twilio status callback already has what we need**
  (`laawolCallStatus`, laawol_calls.js ~1525): it writes `status`,
  `seconds`, `dialCallStatus`, `endedAtMs`, and the fallback leg's outcome.
  `laawolCallTwiml` writes `ringingAt` (Timestamp). We add the fields below
  at the same writes; nothing else changes in the call flow.
- **Old records:** readers go through `callLogRow(call)`, which derives
  every field from the old ones when missing (`customerUid/Name/Phone`,
  `businessId/Name`, `callerUid/Name`, `status`, `seconds`,
  `dialCallStatus`, `createdAtMs`, `ringingAt`, `endedAtMs`, `fallback`).
- **Ring time** = `(endedAtMs - ringingAtMs) / 1000 - talkSeconds` (>= 0);
  null when a time is missing. **answeredAtMs** = `endedAtMs - talkSeconds *
  1000` when answered. (Twilio's Dial action gives the talk length only.)
- **Outcome** from `dialCallStatus` + seconds + fallback: `answered`,
  `fallback_answered` (the company missed it, Laawol's phone took it:
  `fallback.outcome === "answered"`), `busy`, `failed`, `missed` (no-answer,
  canceled, completed with 0 s). A call with no end yet: `ringing`.
- **Contact taps** (`businessContactTaps`, `{businessId, uid, kind, source,
  askId, at}`) are separate rows "Tapped WhatsApp" / "Tapped number" /
  "Tapped call", no duration (the call leaves Laawol). The tapper's name and
  phone come from `users/{uid}` (read once per page).
- **Test calls** (`test: true`) are left out unless "Show our tests".
- **Follow-ups** live in `laawolCallFollowups/{rowId}` (`rowId` = callId,
  or `tap_<tapId>`), server-only: no rule, so no client reads it
  (firestore.rules denies by default).
- **"Needs follow-up"** = a customer -> company call or tap, answered or
  missed, not a test, at least 24 h old and at most 14 days old, whose
  customer sent NO request to that company from the call until 24 h after,
  and not followed up. "Sent a request" = a `packageRequests` doc with that
  `businessId` and `submittedByUid` (or `sender.uid`) = the customer's uid,
  `createdAtMs` in [call, call + 24 h] (ask children carry `submittedByUid`
  and `businessId`, so asks count). A company's call to a customer
  (`to_customer`) never needs follow-up.
- **Lists are small**: one `createdAtMs` range query on `laawolCalls` (and
  `at` on `businessContactTaps`), at most 31 days and 1,000 rows each,
  filtered in memory by `filterRows` (pure). Only the request check needs a
  new index.

### `laawolCalls/{callId}` (extra fields, server-written)

```
direction      "to_business" | "to_customer"     (missing = "to_business")
caller         {kind: "customer" | "business_staff", uid, name, phoneE164, businessId?}
callee         {kind: "business" | "customer", id, name, phoneE164}
placedByUid, placedByName     staff who placed a to_customer call
requestId, askId, requestCode "" when unknown (the ask's chosen child's code,
                              else the handled code, else "")
ringingAtMs    laawolCallTwiml
answeredAtMs, endedAtMs       laawolCallStatus
ringSeconds, talkSeconds      talkSeconds = seconds
outcome        "answered" | "fallback_answered" | "busy" | "failed" | "missed"
fallback       existing {to (last 4), outcome, seconds, startedAtMs, endedAtMs}
```
Written by `startLaawolCall` / `startCustomerCall` (caller, callee,
request fields), `laawolCallTwiml` (`ringingAtMs`), `laawolCallStatus`
(end fields; the fallback stage updates `outcome` to `fallback_answered`
and adds its seconds to `talkSeconds`).

### `laawolCallFollowups/{rowId}`

```
rowId, kind: "call" | "tap", callId | tapId,
byUid, byName, note (<= 300 chars), atMs, createdAt
```
A second "Mark followed up" replaces it (the last one counts; history in the
admin audit log).

### Index

`packageRequests`: `submittedByUid ASC, createdAtMs ASC` (the 24 h check).

## 12. Server API

### `listLaawolCalls {scope: "all", fromMs, toMs, businessId?, direction?, outcome?, needsFollowUp?, showTests?, cursor?}`

Super admins only (`requireSuperAdmin`), else `permission-denied`. Without
`scope` the callable is the business list, unchanged. `fromMs..toMs` at most
31 days (default: the last 7 days, NY); `needsFollowUp: true` ignores the
dates and looks at the last 14 days.

```
-> {rows: [row], totals, nextCursor: null | number, nowMs}
row = {rowId, kind: "call" | "tap", atMs,
       direction: "to_business" | "to_customer",
       from {kind, name, staffName?, businessId?},      // "Mariama D." / "Keren (Yao)"
       to   {kind, name, businessId?},
       customer {uid, name, phoneE164},                  // super admin sees it
       businessId, businessName,
       outcome: "answered"|"fallback_answered"|"busy"|"failed"|"missed"|"ringing"|"" (tap),
       tapKind: "" | "number" | "whatsapp" | "tel",
       talkSeconds: number|null, ringSeconds: number|null,
       requestId, requestCode, askToken,
       voiceMessage: boolean,
       requestAfter: boolean,                           // a request to that company within 24 h
       needsFollowUp: boolean,
       followUp: null | {byName, note, atMs}}
totals = {today, week, answeredPercent: number|null, talkMinutes}   // calls only, NY day / Mon-Sun week, test calls out
```

### `listLaawolCalls {action: "follow_up", rowId, note?}`

Super admins only. `note` trimmed, <= 300 (`note_too_long`, invalid-argument).
Unknown row -> `not-found` `call_not_found`. -> `{success, followUp}`.
Audit log `call_followed_up`.

### Pure `functions/call_log.js` (test/call-log.test.js)

```
outcomeOf(call) -> outcome
timesOf(call) -> {ringingAtMs, answeredAtMs, endedAtMs, ringSeconds, talkSeconds}
callLogRow(call, {followUp, requestAfter, nowMs}) -> row       (old records too)
tapLogRow(tap, {user, followUp, requestAfter, nowMs}) -> row
shortName(name) -> "Mariama D."
whoText(row, language) -> "Mariama D. → Keren" | "Keren (Yao) → Mariama D."
needsFollowUp(row, nowMs) -> boolean
filterRows(rows, {businessId, direction, outcome, needsFollowUp}) -> rows
totalsOf(rows, nowMs) -> totals
cleanFollowUpNote(value) -> {note, error}
```
Cases: every outcome (answered, busy, no-answer, failed, canceled,
completed 0 s, fallback answered, no end yet); ring/talk math and a missing
time -> null; an old record with only `status`/`seconds`/`customerName`;
`to_customer` with `callerName` -> "Keren (Yao) → Mariama D."; a tap row;
needs follow-up: 23 h old no request -> false, 25 h no request -> true, a
request at +3 h -> false, followed up -> false, `to_customer` -> false, test
-> out; totals across NY midnight and Monday; note limits.

## 13. Screens (website Admin + app admin, same round)

Super admins only. Website: `components/admin-calls-view.tsx` + 
`lib/admin-calls.ts` (+ test: who text, m:ss, filters, totals words EN/FR),
area `calls` (governance `superAdmin`) in `lib/admin-areas.ts`, wired in
`components/admin-console.tsx`; words in `lib/french-dom.ts` (names, phones,
notes, codes in `data-no-translate`). App: new
`lib/screens/laawol_call_log_screen.dart` + `lib/services/laawol_call_log.dart`
(models, pure who/m:ss/filters, calls), entry on
`platform_admin_dashboard_screen.dart` (superAdmin only), ARB keys `clXxx`,
tests `test/laawol_call_log_test.dart` + a widget test; EN + FR.

- Top: totals — "Calls today {n}", "This week {n}", "Answered {p}%",
  "Talk time {n} min".
- Filters: company (drop-down of companies in the rows), direction (All /
  Customer called / Company called), outcome (All / Answered / Missed), date
  range (Today / 7 days / 30 days / custom, US dates), a "Needs follow-up"
  switch; "Show our tests".
- Row (newest first): time (MM/DD/YYYY, 12-hour), who called whom, talk time
  `m:ss` or "Missed" (busy/failed read "Busy"/"Failed"; fallback reads
  "Answered by Laawol · m:ss"), "Rang {s} s", request code (opens Admin >
  Requests at that request), the customer's number with Call (`tel:`), a
  voice-message mark, "Needs follow-up" badge; "Mark followed up" opens a
  short note box (optional) + Save; after: "Followed up by {name}, {time}"
  and the note. Tap rows: "Tapped WhatsApp" / "Tapped number" / "Tapped
  call", no duration.
- Empty: "No calls here." Loading always resolves (timeout -> "Could not
  load. Try again.").

| English | French |
|---|---|
| Calls | Appels |
| Calls today {n} | Appels aujourd'hui {n} |
| This week {n} | Cette semaine {n} |
| Answered {p}% | Répondus {p} % |
| Talk time {n} min | Temps de parole {n} min |
| Customer called | Appel du client |
| Company called | Appel de l'entreprise |
| All | Tous |
| Answered | Répondu |
| Missed | Manqué |
| Busy | Occupé |
| Failed | Échoué |
| Answered by Laawol | Répondu par Laawol |
| Rang {s} s | A sonné {s} s |
| Needs follow-up | À relancer |
| Mark followed up | Marquer comme relancé |
| Note (optional) | Note (facultatif) |
| Followed up by {name}, {time} | Relancé par {name}, {time} |
| Tapped WhatsApp | A touché WhatsApp |
| Tapped number | A touché le numéro |
| Tapped call | A touché Appeler |
| Voice message | Message vocal |
| Today | Aujourd'hui |
| 7 days | 7 jours |
| 30 days | 30 jours |
| Custom | Personnalisé |
| Company | Entreprise |
| Show our tests | Voir nos tests |
| No calls here. | Aucun appel ici. |
| Could not load. Try again. | Chargement impossible. Réessayez. |
| The note is too long. | La note est trop longue. |
| This call was not found. | Cet appel est introuvable. |

Reused: Call, Save, Cancel, Try again.

## 14. Risks and what is left out (Part B)

- Ring time is derived (Twilio's Dial action reports talk time only); it is
  null on records without `ringingAt`.
- Taps have no duration and may not be calls at all (someone opened
  WhatsApp and wrote nothing).
- A sealed request's customer is matched by uid, not phone: a guest who
  called signed in and then sent a request as another guest session reads
  as "no request" (follow-up by mistake is harmless).
- Left out: calls outside Laawol (the company's own phone), recordings (no
  recording, owner rule), companies seeing the follow-ups, exports.

## 15. Decisions made here (not by the owner)

Part A: ask-all path for everyone who picks Laawol; not on own links or
Guinea -> USA; where the screens sit and how progress counts them; the
weekend line shows whenever the window crosses a closed day; closed = whole
NY days, observed federal holidays (incl. Dec 31 for a Saturday New Year);
"sooner" for Both = range midpoint, no range never sooner; full prices beat
partial ones; the tag always follows the priority; no best-price ask when one
company was asked; the floor applies even with customer bargaining off;
final prices are locked; all-declined goes straight to Needs a call; late
prices after Needs a call are accepted; no customer bargaining; company
questions still reach the customer; the 48 h hold restarts at send; agreed
on the phone may leave day/time to the company (`laawol_phone`); texts only
with a recorded yes; Call Laawol number is a setting; Laawol calls are
`tel:`; admin pushes for ready / needs a call / halfway; the 10-minute sweep
sends; an `L-` code per handled ask; settings written through a server
action. Part B: new data on call records plus server-only follow-up docs;
the 24 h / 14-day follow-up rule matched by uid; totals over calls only;
lists capped at 31 days / 1,000 rows.

## 16. Call Laawol is the free in-app call (owner, 2027-01-02)

"Why would you not make it the same in-app call? Why would somebody call me
internationally?" Customers are often abroad (Guinea...): a `tel:` call to
Laawol's US number is an international call. So the waiting screen's **Call
Laawol** is the same free call as calling a company (LAAWOL_CALLS.md): same
token, TwiML, status callback, minutes, calling screen (Mute, Speaker on the
app, End call, voice message after a miss), call log. No new export.

- **Server** (`laawol_calls.js`): `startLaawolCall({target: "laawol",
  askToken})`. Same checks as a company call first (signed-in non-anonymous
  account, the calls switch / test uids, Twilio set up, rate limit). Then:
  the token must be the caller's own ask (`ownAskByToken`) with
  `handling.by === "laawol"` (else `not-found` `ask_not_found`);
  `platformConfig/laawolHandles.callPhoneE164` must be set (else
  `failed-precondition` `no_laawol_phone`, which the clients read as
  calls_off -> `tel:`); the customer's own daily minutes
  (`minutes_used`) and `maxCallMinutes`. Test mode rings `testRingTo`.
  Saved as `laawolCalls/{id}`: `direction: "to_laawol"`, `caller` the
  customer, `callee {kind: "laawol", id: "laawol", name: "Laawol",
  phoneE164}`, `businessId: ""`, `businessName: "Laawol"`, `askId`,
  `requestCode` = the handled `L-` code, `source: "handled"`.
- **TwiML**: placed only by the customer's identity; rings Laawol 30 s with
  the generic whisper clip ("Hi, you have a call from a Laawol customer in
  <country>"; no per-request clip exists). **Status**: outcome + the
  customer's minutes; no company push, no fallback leg (Laawol's phone was
  the one rung). A voice message after a miss is kept (Admin > Calls marks
  it), no push. `getLaawolCall` answers the customer only; no company list
  ever shows it (`businessId` empty).
- **Call log** (`call_log.js`): listed as "Customer called" (`direction`
  row value `to_business`), `to {kind: "laawol", name: "Laawol"}`, so who
  reads "Mariama D. → Laawol"; not in the company drop-down. A missed /
  busy / failed call to Laawol needs a follow-up at once (up to 14 days),
  whatever requests exist; answered never.
- **Website** (`components/handled-countdown.tsx`): with `callsEnabled`
  (switch on + signed in), the ask token and a Laawol number, Call Laawol
  opens the company-call controller + `LaawolCallOverlay` titled Laawol
  (`liveLaawolLineDeps`); WhatsApp on the after-call screens is Laawol's
  chat. Otherwise, or after calls_off, today's `tel:` link. Both handled
  waiting screens pass `askToken` + `callsEnabled` (ask page, form's sent
  step).
- **App** (`widgets/handled_countdown.dart` `LaawolReachButtons`):
  the same rule plus `LaawolCallSupport.deviceCanCall`; opens
  `openLaawolCall(LaawolCallTarget.toLaawol(askToken))` (the existing call
  screen; `LaawolCallsApi.startToLaawol`); calls_off -> `tel:`. No contact
  tap is logged for Laawol's own WhatsApp.
- **Words**: none new (Call Laawol, the call screen's words and "Laawol"
  are reused in both languages).
- **Left open**: guests (not signed in) keep the `tel:` link, as company
  calls need an account; the result card has no Call Laawol button (§1.6).

