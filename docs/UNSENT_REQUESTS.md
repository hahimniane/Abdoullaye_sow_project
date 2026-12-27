# Unsent requests ("Didn't send")

Owner, 12/27/2026: "we need to see exactly what people are typing in these boxes, and record
phone number of people that didn't send so that we can reach out to them."

Why: on 12/26 five customers started a package request in the app and none sent it. One (Galaxy
Note 8 in Guinea, Guinea to USA form) went back and forth between "Who sends" and the sender's
name + WhatsApp step five times. Nothing reached the server before Send, so we cannot see what
was typed or call them. PostHog replays mask every text box (and must stay masked: no customer
text goes to a third party). So the answers are saved on OUR server, as people go.

## 1. What is saved

Firestore `requestDrafts/{draftId}`. Server-only: no client read or write in `firestore.rules`.

| Field | Type | Notes |
| --- | --- | --- |
| `draftId` | string | Client-made, `^[A-Za-z0-9_-]{16,80}$`, one per opening of a form (a new one after a send). |
| `form` | `"to_africa"` \| `"to_us"` | `to_africa` = the normal Send a package form (barrels, boxes, cars, by sea/air). `to_us` = Guinea to USA (air). |
| `source` | `"app"` \| `"web"` | |
| `platform` | `"ios"` \| `"android"` \| `"web"` | |
| `appVersion` | string | App: `1.0.53+91` style; web: `""`. |
| `lang` | `"en"` \| `"fr"` | |
| `uid` | string | Caller's uid (anonymous sessions included). Server-filled from auth, never from the payload. |
| `accountPhone` | string | Server-filled: the caller's proven phone (auth `phone_number`, else `users/{uid}.phone`/`phoneNumber`). `""` if none. |
| `accountName` | string | Server-filled from `users/{uid}` (displayName/name), `""` if none. |
| `accountRole` | string | Server-filled `users/{uid}.role` (`customer`/`staff`/`admin`/…). Staff/admin drafts are hidden by default in the list. |
| `step` | string | The step on screen at the last save (the form's own step names, e.g. `who`, `guinea`, `usa`, `items`, `where`, `people`, `review`). |
| `stepsSeen` | array of `{step, at}` | Appended when `step` changes. Max 60 (oldest dropped). |
| `fields` | map string -> string | EVERY box as typed, keyed by a stable box key (below). Raw text, trimmed to 500 chars; max 80 keys. Phones are saved exactly as typed AND as the composed value (see keys). |
| `errors` | array of `{step, codes: string[], at}` | Appended each time Continue/Send was refused on the device (`_problemsOf` codes) or by the server (`refusal.reasons`). Max 40. |
| `phones` | array of string | Server-computed from `fields` keys ending in `Phone` / `PhoneRaw` + `accountPhone`: E.164 when valid, else digits as typed; unique; max 6. This is the call list. |
| `names` | array of string | Server-computed from `fields` keys ending in `Name` + `accountName`; unique; max 4. |
| `status` | `"open"` \| `"sent"` | `sent` once `submitPackageRequest` succeeded with this `draftId`. |
| `sentRequestId` | string | |
| `called` | `{at, by, note}` \| null | Set from the console ("Mark called"). |
| `createdAt`, `updatedAt` | Timestamp | Server time. |
| `expiresAt` | Timestamp | `createdAt + 90 days`. Deleted by the nightly cleanup (an existing scheduled function) - this is the one kind of record that is meant to be deleted: it is not a customer record, it is a half-typed form. |

### Box keys (use exactly these where the box exists; any other box: lowerCamel of what it asks)

Sender: `senderName`, `senderPhone` (composed `+224…`), `senderPhoneRaw` (the digits as typed in
the box), `senderCountry` (calling-country ISO, e.g. `GN`), `senderEmail`, `senderAddress`,
`senderCity`. Receiver: `receiverName`, `receiverPhone`, `receiverPhoneRaw`, `receiverCountry`,
`receiverState`, `receiverCity`, `receiverStreet`, `receiverApartment`, `receiverZip`,
`receiverAddress`. Route/choices: `startedBy`, `payer`, `fromCountry`, `toCountry`, `toCity`,
`shipMode` (`sea`/`air`), `handoff` (drop off / pickup), `pickupAddress`, `arriveBy`.
Contents: `items` (one line per item: `kind x count - what they typed`), `itemsOther`,
`carYear`, `carMake`, `carModel`, `carVin`, `weight`, `pricePaid`, `deviceBrand`, `deviceModel`,
`note`, `photos` (count only, as text), `voice` (`"yes"`/`""`, never the audio).

Never saved: photos or audio themselves, payment card data, sign-in codes, passwords.

## 2. Server

### `savePackageRequestDraft` (callable)

Guest-callable exactly like `submitPackageRequest` (anonymous Firebase session + App Check, same
CORS/region). If `test/scaling-contract.test.js` has no budget for a new export, fold it in as an
`action: "saveDraft"` of an existing guest callable instead and say which in the PR notes;
clients call it through a single wrapper so the name lives in one place.

Request:
```json
{ "draftId": "...", "form": "to_us", "source": "app", "platform": "android",
  "appVersion": "1.0.53+91", "lang": "fr", "step": "guinea",
  "fields": { "senderName": "...", "senderPhoneRaw": "62340800", "senderPhone": "+22462340800" },
  "errors": [ { "step": "guinea", "codes": ["sender_phone_invalid"] } ] }
```
- `fields` overwrite per key (a key sent as `""` clears it); unknown keys allowed within limits.
- `errors` are NEW refusals since the last save; the server appends with server time.
- `step` appends to `stepsSeen` when different from the stored `step`.
- Refuses only bad shape: `details.reason` = `draft_id_invalid` | `form_invalid` | `too_big`
  (payload over 32 KB). A `sent` draft is never reopened (returns `{success:true, sent:true}`).
- Rate: at most one write per draft per 2 s (later calls inside the window merge into the next;
  simplest: just accept, Firestore merge is cheap - but cap 300 writes per draft and 40 drafts
  per uid per day; beyond the cap return `{success:true, skipped:true}` - never an error the
  user sees).
- Response `{ success: true }`.

### `submitPackageRequest` (existing) accepts optional `draftId`

On success, if the draft exists for the same uid: `status: "sent"`, `sentRequestId`. Never fails
the send because of the draft. The Guinea-to-USA path and the normal path both.

### Admin (super admin only), in `admin_requests.js`'s existing callable as new actions

- `listDrafts {days?: 30, show?: "open"|"called"|"all", includeStaff?: false}` -> newest first,
  max 200: `{draftId, form, source, platform, lang, createdAt, updatedAt, step, stepsSeen,
  fields, errors, phones, names, accountPhone, accountRole, status, called, sentLater}`.
  `sentLater` = true when the same uid or any of `phones` sent a package request after the
  draft's `createdAt` (check `packageRequests` by uid / sender phone; cheap query, limit 1).
  Drafts with `status: "sent"` are left out unless `show: "all"`. Drafts with no typed field
  and no account phone (opened and left at once) are left out (counted in `emptyCount`).
  Staff/admin/test drafts (role staff/admin/business owner, or a uid/phone on the
  `platformConfig/testRecords` list) are left out unless `includeStaff`.
- `markDraftCalled {draftId, note?}` -> sets `called {at, by: caller uid, note}`;
  `markDraftCalled {draftId, undo: true}` clears it.

### Morning summary

The existing 9 AM super-admin push (flushStaffActivityAlerts "New accounts" summary) adds one
line when > 0: EN "3 people didn't send a request yesterday" / FR "3 personnes n'ont pas envoyé
leur demande hier" (customers only, at least one phone).

### Cleanup

Nightly (fold into an existing scheduled function): delete `requestDrafts` with
`expiresAt < now`, 400 per run.

## 3. Clients (app and website, same behaviour)

Both forms: the normal Send a package form and Guinea to USA.

- Make a `draftId` when the form opens (reuse `newRequestIdempotencyKey()` style), keep it until
  a successful Send; then a new one.
- Save (fire and forget, errors ignored, never blocks or slows the form):
  1. on every step change (Continue and Back), with the new `step`;
  2. when Continue/Send is refused on the device, with the codes shown (`errors`);
  3. when the server refuses Send, with `refusal.reasons`;
  4. 4 s after the last keystroke in any box (debounced);
  5. app goes to background / web page hidden (`visibilitychange`) - one save if anything changed.
  Nothing is saved until the person typed something or passed the first step.
- Send passes `draftId` to `submitPackageRequest`.
- A small notice line under the first step of each form, muted text:
  EN "We keep what you type so we can help you if you don't finish."
  FR "Nous gardons ce que vous écrivez pour vous aider si vous ne terminez pas."
  (App: ARB keys in both `app_en.arb` and `app_fr.arb`; web: English in the component +
  entry in `french-dom.ts`.)
- Privacy page (public site, EN + FR): one paragraph saying request answers are kept on our
  servers from the moment they are typed, used only to help finish the request, deleted after
  90 days.

## 4. Console: Requests page, tab "Didn't send"

`admin_web/src/components/admin-requests-view.tsx` (super admin). Next to the existing views,
a tab "Didn't send (N)". Newest first, last 30 days, filter Open / Called / All, toggle
"Show staff and tests".

Each row (US dates, 12-hour times, New York):
- When (e.g. "Sat 12/26, 12:30 AM"), app/website + phone kind, language.
- Name(s) and phone(s): each phone has **Call** (`tel:`) and **WhatsApp** (`https://wa.me/<digits>`)
  buttons. The account phone is marked "Account".
- Route: from -> to, sea/air (from `fields`).
- Where they stopped: the step in words ("Sender's name and WhatsApp"), and what went wrong in
  words (reuse the existing request error text for the codes), e.g. "Tapped Continue 5 times:
  WhatsApp number not accepted".
- "Sent a request later" tag when `sentLater`.
- Expand: every box as typed (label: value), steps seen with times.
- **Mark called** (+ optional note), Undo.

French: every new string in `french-dom.ts`. Empty state: "Nobody left a request unsent in the
last 30 days."

## 5. Tests

- Server: save merge (fields overwrite, errors append, stepsSeen), shape refusals, caps, server
  fills uid/accountPhone (payload cannot set them), submit with draftId marks sent, listDrafts
  filters (sent, empty, staff, test, sentLater), markDraftCalled + undo, super-admin only,
  rules deny client access.
- Web: draft saver (debounce, step change, refusal codes, visibility, no save before typing,
  new id after send), the "Didn't send" view (rows, Call/WhatsApp links, filters, FR).
- App: draft saver unit tests (same cases), both forms pass draftId and save on step change and
  refusal, ARB keys EN+FR.
