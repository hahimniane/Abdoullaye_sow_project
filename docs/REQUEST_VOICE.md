# Voice and typed messages on a request (contract)

Owner decisions 2026-12-18 (canvas boards 35-40, "Laawol: Sea or Air, prices
and discounts"). Branch `feature/request-voice` (server + web, based on
`feature/ask-discount`); app on `feature/app-1.0.44`. Nothing ships before the
owner OKs boards 35-40.

## Rules

1. One conversation per request DOC. A single request = one business. An ask
   to several businesses has one child request per business, so each business
   has its own private conversation with the customer. Nobody else sees it
   (except Laawol super admin, read + listen only).
2. Messages are voice or typed text. Voice: 1 s to 5 min, `audio/*`
   (app records AAC `.m4a`, web records what MediaRecorder gives:
   `audio/webm` or `audio/mp4`), at most 10 MB. Text: 1..1000 chars.
3. Who can write: the customer (signed in owner of the request, OR anyone
   holding the request/ask link token - guests need no sign-in), and staff of
   that business who can answer requests (same permission that lets them send
   a price). Laawol super admin reads only.
4. Open while the request is open (sent, priced, bargaining, accepted,
   on the way) and until 7 days after it is delivered / cancelled / expired.
   For an ask child: once the customer chose ANOTHER business, that child's
   conversation is closed (read-only). Closed = `messagesClosedReason`:
   `"chosen_other" | "done" | ""`.
5. Typed phone numbers are refused until the customer has chosen THIS
   business (or this is a single request already accepted). Detection: 7+
   digits after removing spaces, dots, dashes, parentheses and a leading +.
   Refusal code `message_has_number`. Voice is not checked.
6. Voice files are deleted 12 months after they were sent; the message stays
   with `expired: true` (shows "Voice message (expired)"). Text is kept.
7. Phone number of the customer stays hidden from the business before
   choosing (unchanged rule).

## Storage

- Firestore: `<request doc path>/messages/{msgId}` (the same collection the
  request docs live in; find it in functions/package_requests.js):
  ```
  {from: "customer"|"business", byUid: string|"" , byName: string (staff
   display name for business; "" for customer),
   kind: "voice"|"text", text?: string,
   audioPath?: string, mime?: string, durationMs?: int, sizeBytes?: int,
   expired?: true, createdAtMs: int}
  ```
  Request doc gets a summary (for lists, waiting bar, badges):
  `messages: {count, lastAtMs, lastFrom, unreadForBusiness: int,
   unreadForCustomer: int}`.
- Storage: `requestMessages/{businessId}/{requestId}/{msgId}.{ext}`. Clients
  never read Storage directly: the server returns short-lived signed URLs
  (`audioUrl`, 1 hour).

## Server (one new callable, inside the reserved-CPU budget)

`requestMessages` (onCall, maxInstances 2; lower other functions so
test/scaling-contract.test.js stays at <= 1013; add new tests to
`test:unit`). Input `{action, requestId, businessId?, token?, askId?, ...}`;
auth = customer uid owner, OR a valid request/ask token (same checks the
existing customer request/ask view callables use), OR business staff, OR
super admin (list only).

- `action: "list"` -> `{messages: [{id, from, byName, kind, text?,
   durationMs?, audioUrl?, expired?, createdAtMs}], open: bool,
   closedReason, canSend: bool}` (oldest first, at most 200). Marks the
   caller side's unread as 0.
- `action: "send"`, `{kind:"text", text}` or `{kind:"voice", audioBase64,
   mime, durationMs}` -> `{message}`. Errors (HttpsError failed-precondition,
   `details.reason`): `message_closed`, `message_has_number`,
   `message_too_long` (text > 1000), `message_empty`, `voice_too_long`
   (> 300000 ms or > 10 MB), `voice_too_short` (< 1000 ms),
   `message_not_allowed`. Rate limit 60 sends / hour per caller.
- `action: "adminList"` (super admin): all conversations of one request /
   ask: per business `{businessId, businessName, chosen, closedReason,
   count, messages}`.

Notifications on send:
- Customer -> business: push to staff who can answer requests (same audience
  as the new-request push, NOT ringing), and the request counts as waiting
  (waitingRequests: unreadForBusiness > 0 makes it "Waiting for you").
  EN "New voice message from a customer" / "New message from a customer";
  FR "Nouveau message vocal d'un client" / "Nouveau message d'un client".
- Business -> customer: app push to the customer account if it has a device.
  Else WhatsApp (to the request phone) "{business} sent you a voice message
  about your request. Tap to listen." + link to the request page. The
  WhatsApp send is BUILT DARK: only when `platformConfig/requestVoice.
  whatsapp == true` (default false; the owner OKs the Meta cost first).
  Within the customer's open 24 h window a free-form message is fine; outside
  it needs a template (template not created yet - leave a TODO naming it
  `request_voice_message`).
- Sweep: extend the existing scheduled sweep (sweepPackageRequests /
  sweepMedia) to delete voice files older than 365 days and set
  `expired: true`, `audioPath` removed.
- Request views (customer view, ask offers, business view) add
  `messages` summary + `messagesOpen` + `messagesClosedReason`.

## Customer screens (web request/ask pages + app request/ask screens)

- On each business's price card (and on a single request page): a
  "Talk with {business}" button with an unread dot; opens the conversation
  (board 35): bubbles (theirs left, mine right), voice = play button + bar +
  length, dates US style `12/18, 3:05 PM`. Note: "Only you and {business}
  see this. Your phone number stays hidden until you choose a business."
  (second sentence only before choosing). Bottom: text box "Type a message"
  + big microphone (64 px): hold to talk, slide to cancel, let go to send,
  timer with "Up to 5:00" (board 36). Web: click mic to start, click again
  to send, Cancel button (hold is awkward with a mouse). If the mic is
  blocked: "Allow the microphone to send a voice message."
- Closed (board 39): read-only with "You chose {business}. This conversation
  is closed. You can still read it." or "This conversation is closed. A
  problem? Contact Laawol Support" (button to existing Support).
- Expired voice: "Voice message (expired)".
- While the conversation is open on screen, refresh every 15 s.

## Business screens (console request panel + app request detail)

- "Messages with the customer" block on the request (board 37), same
  bubbles; business bubbles show the staff name ("Sent by Fatou").
  Record (web: click to start/stop; app: hold) + text + Send. Refusal
  text for numbers: "Numbers are shared once the customer chooses a
  business. Remove the number to send."
- Waiting bar / list: a request with an unread customer message shows
  "New message from the customer".
- Reuse the recorder/player: app `PackageVoiceNoteRecorder` + player in
  lib/widgets/whatsapp_widgets.dart; web recorder in
  admin_web/src/components/support/whatsapp-thread.tsx. Extract a shared
  component instead of copying.

## Admin (board 40)

Super-admin request detail (admin console): "Conversations" section,
read + listen only, per business.

## Strings

All new strings in EN + FR (web french-dom.ts; app both ARBs with @ blocks,
then gen-l10n). French: "Parler avec {business}", "Tapez un message",
"Maintenez pour parler", "Glissez pour annuler", "Relâchez pour envoyer",
"Jusqu'à 5:00", "Message vocal (expiré)", "Seuls vous et {business} voyez
ceci.", "Votre numéro reste caché jusqu'à ce que vous choisissiez une
entreprise.", "Vous avez choisi {business}. Cette conversation est fermée.
Vous pouvez toujours la lire.", "Les numéros sont partagés une fois que le
client a choisi une entreprise. Retirez le numéro pour envoyer.",
"Autorisez le micro pour envoyer un message vocal."
