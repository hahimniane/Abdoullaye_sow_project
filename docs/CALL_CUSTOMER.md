# Business calls the customer through Laawol

Owner, 01/01/2027, looking at a request whose number is hidden ("The number
appears when the customer accepts the price"): "They should be able to call
the customer".

The number stays hidden (docs/REQUEST_CONTACT.md, docs/ASK_BUSINESSES.md).
Staff tap **Call customer**. Their call runs over the internet, exactly like
the customer's "Call free in the app" (docs/LAAWOL_CALLS.md), and Laawol's
Twilio number rings the customer's normal phone. Neither side sees the
other's number. Laawol pays (about 1.8 cents a minute to a US phone).

## When the button shows

On a business request (web console and app, every screen that shows the lock
line `ContactLockLine` / `rctLockLine`) when ALL of these hold:

- the customer's number is hidden on this request: `contactSealed === true`,
  or it is an ask child (`askId` set) with no `sender.phoneE164`;
- the request is still open: not declined, cancelled, expired or received
  (use the screen's existing "open" test);
- the platform supports calls on this device (web: always; app: the existing
  `LaawolCallSupport.canCall`).

A request whose number is visible keeps today's number + tel: link; no new
button there.

Not on an **open ask** card (sent to several companies, customer has not
picked one; its lock line is `AskLockLine` / `askLockLine`): the customer
could get a call from every company before choosing (decided 01/01/2027,
web and app the same).

## Server (`my_flutter_app/functions/laawol_calls.js`, same module)

### Callable `startCustomerCall({businessId, requestId})`

Refusals (HttpsError code, message = the reason key):

| Case | code | reason |
|---|---|---|
| no auth / anonymous | `unauthenticated` | |
| caller not staff of `businessId` (`requireBusinessPermission(uid, businessId, "containers")`) | `permission-denied` | |
| request missing or `businessId` differs | `not-found` | |
| switch off (`callsSwitchOf`: not `enabled` and caller not in `testUids`) | `failed-precondition` | `calls_off` |
| request not open | `failed-precondition` | `request_closed` |
| no customer number found | `failed-precondition` | `no_customer_phone` |
| number is not `+1` (US/Canada) | `failed-precondition` | `international_number` |
| the business used today's minutes | `resource-exhausted` | `minutes_used` |

The customer's number (`customerPhoneForCall`, pure + loader, unit-tested):
1. `request.sender.phoneE164` when present;
2. else `packageRequestContacts/{requestId}.sender.phoneE164` (sealed request);
3. else for an ask child: the parent ask's customer number (where
   docs/ASK_BUSINESSES.md keeps it);
4. else the customer's verified profile phone (`customerUid`).

Daily cap per business: `platformConfig/calls.dailyMinutesPerBusiness`
(default 120) counted in `laawolCallUsage/b_{businessId}_{yyyy-mm-dd ET}`.
One call is at most `maxCallMinutes` (default 15) and never more than the
minutes left today.

Test mode: a caller in `testUids` rings `testRingTo` instead of the customer;
the call is saved `test: true`.

Creates `laawolCalls/{callId}`:
```
direction: "to_customer"
callerUid, callerName          staff who calls
businessId, businessName
requestId, askId|null
customerUid|null, customerName
customerPhoneE164              server only (no client reads laawolCalls)
status: "starting", seconds: 0, createdAt, createdAtMs, test
```
Returns `{callId, token, identity, maxSeconds}` (same token builder, identity
`callIdentity(staffUid)`, token 600 s).

### `laawolCallTwiml` (existing HTTP function)

If the call has `direction: "to_customer"`: the `From` identity must equal
`"c_" + callerUid` (not `customerUid`), status must be `"starting"`; set
`"ringing"` + `twilioCallSid`; answer

`<Dial callerId={voice caller id} timeLimit={maxSeconds} timeout="30"
answerOnBridge="true" action={laawolCallStatus?callId=…} method="POST">
<Number>{customer or testRingTo}</Number></Dial>`

No whisper, no fallback leg. Existing customer->business calls unchanged.

### `laawolCallStatus` (existing)

For `to_customer`: set `status` (answered|missed via `callOutcome`),
`seconds`, `endedAt`; add seconds to the business usage doc; **no push, no
fallback**; answer `<Hangup/>`.

### `getLaawolCall` (existing)

Staff of the call's business may read a `to_customer` call:
`{status, seconds, businessName, customerName}`. Never the phone.

### `listLaawolCalls` (existing)

Skips `direction: "to_customer"` rows (they carry a hidden phone).

### Tests (`test/laawol-calls.test.js`)

`customerPhoneForCall` order; the refusal table (auth, staff, not found,
off, closed, no phone, international, cap); test mode rings `testRingTo`;
TwiML identity check uses `callerUid`; status sets outcome, adds business
usage, sends no push; list skips `to_customer`; get returns no phone.

## Screens (web console + app, same round)

Under the lock line:

- Button **Call customer** (phone icon, secondary style, full width on phone).
- One small line under it: "Through Laawol. The number stays hidden."

Tap → microphone permission → `startCustomerCall` → the existing call screen
(web: the Call free calling overlay; app: the existing Laawol call screen),
with:

- title = the customer's name, state "Connecting…" / "Ringing…" / mm:ss;
- badge "Call through Laawol";
- Mute, Speaker (app), End call;
- hint line: "Say: Hello, this is {company}."

After hang-up, `getLaawolCall` (poll as the customer screen does):
- answered → "Call ended · {mm:ss}" + Close;
- missed → "{name} did not answer" + **Send a message** (opens "Messages
  with the customer" on this request) + **Try again** + Close.

Errors:
- `calls_off` → "Calls are not available right now. Send a message instead."
- `international_number` → "Their number is outside the US. Send a message instead."
- `no_customer_phone` → "We don't have a number for this customer. Send a message instead."
- `request_closed` → "This request is closed."
- `minutes_used` → "You used today's call minutes. Send a message or call tomorrow."
- other / no connection → "The call could not connect" + Try again.

Each error offers **Send a message** when the request has a Messages thread.

## Words (EN → FR)

| English | French |
| --- | --- |
| Call customer | Appeler le client |
| Through Laawol. The number stays hidden. | Par Laawol. Le numéro reste caché. |
| Call through Laawol | Appel par Laawol |
| Say: Hello, this is {company}. | Dites : Bonjour, c'est {company}. |
| {name} did not answer | {name} n'a pas répondu |
| Send a message | Envoyer un message |
| Calls are not available right now. Send a message instead. | Les appels ne sont pas disponibles pour le moment. Envoyez plutôt un message. |
| Their number is outside the US. Send a message instead. | Son numéro est hors des États-Unis. Envoyez plutôt un message. |
| We don't have a number for this customer. Send a message instead. | Nous n'avons pas de numéro pour ce client. Envoyez plutôt un message. |
| This request is closed. | Cette demande est fermée. |
| You used today's call minutes. Send a message or call tomorrow. | Vous avez utilisé les minutes d'appel du jour. Envoyez un message ou appelez demain. |

Existing words reused: Connecting…, Ringing…, Mute, Speaker, End call, Call
ended, Close, Try again, The call could not connect.

## Known limits (told the owner)

- The customer's phone shows Laawol's toll-free number; some carriers label
  unknown toll-free numbers "Scam Likely". The hint line has staff say who
  they are.
- US/Canada numbers only for now (calling Guinea mobiles is ~93 c/min).
- Website + server go live first; the app button ships in the next store
  build (1.0.54).
