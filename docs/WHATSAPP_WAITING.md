# WhatsApp "waiting for your reply" — badges, Today cards, reminders

Owner decisions, 2026-12-19:

- A customer who wrote on WhatsApp and is waiting must never be missed.
- A business sees how many of ITS customers wait for its reply: red number on
  Support (web console sidebar + app tab/menu) and a Today card.
- Reminder to the business after 2 hours with no reply.
- Laawol (super admin / admins with the support capability) is alerted ONLY for
  things that came through Laawol: conversations in Laawol's own inbox (no
  business) and conversations about a Laawol package request (marketplace).
  NEVER for shipments a business saved itself (container lines, barrels,
  freight, parked cars of that business) — those are the business's own.

## 1. Definition of "waiting"

A WhatsApp conversation is **waiting** when the console's existing
"Needs reply" filter would show it (reuse that exact predicate; do not invent a
second one). `waitingSinceMs` = time of the customer's oldest unanswered message
in the current stretch (reset when the business/Laawol replies or marks done).

`origin` of a conversation:
- `laawol` — inbox is Laawol's (no businessId), OR the conversation is about a
  package request created through the Laawol marketplace (app/website/WhatsApp
  form) — use whatever link the conversation already records (requestId /
  record type); if none, it is not `laawol`.
- `business` — everything else in a business inbox.

## 2. Server (my_flutter_app/functions)

- **Counts, precomputed** (no O(N) per render): keep
  `businesses/{businessId}/supportCounters/whatsapp = {waiting: n, oldestWaitingAtMs, updatedAt}`
  and `appConfig/whatsappWaiting = {laawolWaiting: n, byBusiness: {<id>: n}, oldestLaawolWaitingAtMs, updatedAt}`
  (`byBusiness` counts only `origin == laawol` conversations per business, for
  the admin Today page). Recompute for the affected inbox in the same code paths
  that change a conversation's status (inbound message, reply, mark done,
  hand-over, mode change) — recount that inbox with an aggregate count query,
  idempotent, never a client-side scan. Plus the reminder job (below) recounts as
  a safety net.
- Rules: business members (anyone who can open the business's Support) may read
  their own `supportCounters/whatsapp`; admins with support capability may read
  `appConfig/whatsappWaiting`; no client writes. Add rules tests.
- **Reminder job** (scheduled every 15 min, small batches):
  - business conversation waiting ≥ 2 h, no reminder sent in this stretch →
    push + bell to the business owner AND staff who can answer WhatsApp
    (same audience as today's push, but staff included even if their
    `whatsappMessages` toggle is off — this is a reminder of a waiting
    customer). Mark `reminders.businessAt` so it is sent once per stretch.
  - `origin == laawol` conversation waiting ≥ 6 h → push + bell to admins with
    the support capability (super admin included). Once per stretch.
  - Copy EN + FR per user language (existing push localization), e.g.
    EN "A customer has been waiting 2 hours for your reply on WhatsApp" /
    FR "Un client attend votre réponse sur WhatsApp depuis 2 heures".
    Tap opens the conversation (existing routing).
  - No personal data in logs (no numbers, no message text).
- Tests (node --test, add to test:unit): waiting predicate, origin, counter
  recount, reminder once-per-stretch, 2 h / 6 h thresholds, business-saved
  conversations never alert Laawol.

## 3. Web console (admin_web)

- Business console sidebar "Support": red number badge = `waiting` (hidden at 0;
  "9+" above 9). Live via onSnapshot of the counter doc.
- Business Today page: card "N customers waiting for your reply" (FR "N clients
  attendent votre réponse") → opens Support, WhatsApp, Needs reply filter. Shown
  to everyone who can open Support (not only the "support" permission). Hidden
  at 0? Show a calm "No one is waiting" state instead.
- Admin console: Support sidebar badge = `laawolWaiting`; Today page card
  "WhatsApp waiting for Laawol: N" with a per-business list of `byBusiness`
  (only Laawol-origin) and the oldest wait ("waiting 3 h").
- Every string in french-dom.ts. US dates month-first, 12-hour. 44px taps,
  16px+ padding.

## 4. Flutter app (my_flutter_app/lib)

- Business staff/owner: red number on the Support bottom tab and on the Support
  entry of the home menu, from the same counter doc (live stream). Hidden at 0.
- Business home/Today area (if the app has a business overview): same card as
  the web.
- Admin role in the app: Support tab badge = `laawolWaiting`.
- Strings in app_en.arb + app_fr.arb, `flutter gen-l10n`; widget tests.

## 5. Built (server + web console), 2026-12-19

Branch `feature/whatsapp-waiting`. Sections 1-3 are in; section 4 (app) is
the other helper's.

**Server (`my_flutter_app/functions`)**
- `whatsapp_waiting.js` (new): the predicate (`isWaiting`, a port of the
  console's `whatsappStateOf` - keep the two in step), `originOf`, thresholds
  (business 2 h, Laawol 6 h), `countersFor`, `reminderText` (EN + FR), and the
  service: `stretchFields`, `recount(inbox)` (aggregate `count()` + one
  ordered read for the oldest; never throws), `sweepReminders`.
- `whatsapp_conversations.js`: every path that changes a conversation's state
  now stamps the stretch and recounts its inbox: inbound message
  (`appendInbound`), staff reply (`relayStaffMessage`), Done / Reopen
  (`setState`), hand-over (`moveMessages`, both inboxes).
- Conversation fields: `waitingSinceMs` (oldest unanswered customer message of
  the stretch, 0 when nobody waits), `reminderDueAtMs` (next reminder, 0 =
  none), `reminders.{businessAt|laawolAt}` (once per stretch; cleared when a
  new stretch starts).
- Counters: `businesses/{id}/supportCounters/whatsapp` and
  `appConfig/whatsappWaiting` (`byBusiness` groups Laawol-inbox conversations
  by `suggestedBusinessId`, key `unassigned` when none; read from at most 500
  waiting conversations, the totals are exact aggregates).
- `index.js`: the push audience is now `whatsappConversationPeople` (shared by
  the new-message push and the reminder; behaviour of the former unchanged);
  new scheduled `remindWhatsAppWaiting` (every 15 min, maxInstances 1).
  Reminder = push + bell (`pushOnly`, preference key `businessActivity`, so a
  staff member's "WhatsApp messages" toggle does not silence it; the owner's
  toggle off still does). Business reminder: owner + all staff of the
  business; Laawol reminder: support admins. Language per person
  (`recipientLanguage`). Tap opens the conversation (`type: whatsapp_message`).
  No numbers or text in logs. The sweep also recounts the inboxes it saw.
- `firestore.rules`: business members (and support admins) read
  `businesses/{id}/supportCounters/*`; support admins read
  `appConfig/whatsappWaiting`; no client writes. Rules tests added
  (`firestore-rules.test.js`; need the emulator, not run offline).
- `firestore.indexes.json`: supportCases (caseType, inbox, whatsappState,
  waitingSinceMs) for the oldest-wait read. Deploy indexes before functions.
- `scripts/backfill-whatsapp-waiting.js`: dry run by default, `--apply` writes;
  stamps `waitingSinceMs` / `reminderDueAtMs` on conversations already waiting
  and writes every inbox's counter plus Laawol's. Conversations already late
  get their first reminder an hour after the run, not in a burst.

**Web (`admin_web`)**
- Business console: red badge on Support (hidden at 0, "9+"), "N customers
  waiting for your reply" card at the top of Today (calm "No one is waiting"
  at 0; opens Support on WhatsApp, Needs reply), for everyone who can open
  Support. Admin console: red badge on Support (`laawolWaiting`) and the
  "WhatsApp waiting for Laawol" Today card with the per-business list and the
  oldest wait. French entries in `french-dom.ts`.

**Known limits**
- No conversation records a Laawol marketplace request today, so "origin =
  laawol" means Laawol's own inbox. `laawolOrigin: true` on a conversation is
  honored by the predicate and reminders (not by the counters, which count
  inboxes) if a link is added later.
- A counter that a missed write path leaves stale is fixed by the next event
  in that inbox or by the sweep when the inbox has due/waiting reminders.

**Deploy list** (functions whose code changed; deploy indexes and rules first,
then run the backfill dry-run, then `--apply`, so badges are right at once):
`whatsappWebhook`, `whatsappConversation`, `sendSupportMessage`,
`uploadSupportAttachmentMetadata`, and the NEW scheduled `remindWhatsAppWaiting`.
Also `firestore:rules`, `firestore:indexes`, and the website (admin_web).
Reserved-CPU budget in `scaling-contract.test.js` raised 1013 -> 1014 for the
new function.

## 5. Business customers still in Laawol's inbox (owner rule, 2026-12-19)

A conversation in Laawol's inbox with a `suggestedBusinessId` ("Belongs to …",
from before the switch to Businesses mode) is that business's customer:
`belongsToBusiness()` → origin `business`, **no reminder at all** (it waits to
be handed over), and it is **not** in `laawolWaiting`. `appConfig/whatsappWaiting`
keeps it apart as `belongingWaiting` with `byBusiness` + `names` so the admin
Today card lists "Customers of a business, still in Laawol's inbox. Hand them
over:" by business name, and the headline/badge count only Laawol's own
("New people, no business yet").

## 6. Meta's own account is a system sender (owner rule, 2026-12-19)

Meta's official "WhatsApp Business" account (seen as +1 646-589-4168)
writes to our numbers about the account itself. Its messages landed in
Laawol's inbox as "Needs reply", counted as waiting and could fire the
6-hour reminder. Now:

- **One list:** `SYSTEM_SENDER_PHONES` in `functions/whatsapp_inbox.js`
  (`isSystemSender(phone)`, any number format), pinned by
  `test/whatsapp-inbox.test.js`. The webhook has no documented marker for an
  official account and a profile name proves nothing, so the number decides.
  Add a number there if Meta writes from another one.
- **Webhook** (`whatsapp_conversations.js` `handleInbound`): a message from a
  system sender is stored in the thread of the number it wrote to (Laawol's
  inbox, or the business whose own number it reached), with
  `whatsappState: "done"`, `status: "resolved"`, `systemSender: true` and no
  waiting stretch. No auto-reply, no welcome, no STOP handling, no alert.
- **Never waiting:** `whatsapp_waiting.js` `isWaiting` is false for a system
  conversation (`isSystemConversation`: the flag or the number), so it is
  never counted by `countersFor` and never reminded.
- **Old records:** every reminder sweep first runs `settleSystemSenders()`
  (query `whatsappPhone == n, caseType == "whatsapp"`, the webhook's own
  shape, so no new index) and marks any still-open system conversation done;
  `scripts/backfill-whatsapp-waiting.js` does the same in its plan.
- The console shows such a conversation under Done (it reads
  `whatsappState`). A "System" label in the console and the app is left for
  the client helpers (`systemSender: true`).
