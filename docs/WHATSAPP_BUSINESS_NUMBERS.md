# Per-business WhatsApp numbers

Decided with the owner on 2026-12-19; built on branch
`feature/business-wa-numbers` (from live `6e40f2bf`).

Shipments a business saved itself (its own customers) must not look like
Laawol's and must never be steered to other businesses. So each chosen
business gets its own WhatsApp number on Laawol's WhatsApp Business Account,
with its own name and logo ("Nensona Shipping by Laawol", "Keren Auto Sales
by Laawol"). Laawol's main number stays for everything that is Laawol's
marketplace.

First businesses: Nensona and Keren. **Everything is OFF until a business has
an enabled sender**: with no sender configured, every message goes from the
main number and every inbound message is routed exactly as before.

## Data (server-written only)

- `businesses/{id}.whatsappSender = {phoneNumberId, displayPhone, displayName,
  enabled}`. `phoneNumberId` is Meta's id of the number (digits), not the
  phone number. Business documents are client-writable only by a super admin,
  and `firestore.rules` now refuse any client create/update that adds,
  changes or removes `whatsappSender`.
- `appConfig/whatsappSenders = {byPhoneNumberId: {<phoneNumberId>: businessId}}`
  the map the webhook trusts. No client can read or write it (rules).
  Written together with the business field by the owner script.
- `whatsappContacts/{e164}.inboundByNumber.{phoneNumberId}`: when the customer
  last wrote to that business number (ms). `lastInboundAtMs` is now **only**
  the main number's.
- `supportCases/{id}.viaPhoneNumberId`: the number the customer last wrote
  to on that conversation ("" = main). Replies go out from it.
- `containerUpdates/{id}.sentFromPhoneNumberId`,
  `parkingMessages/{id}.sentFromPhoneNumberId`: set only when a business
  number sent the message.

Both are read through `whatsapp_senders.js` with a 5-minute in-memory cache
(`CACHE_MS`), so a change made with the script is live in at most 5 minutes
per function instance.

## Which number sends (`senderFor({businessId, kind, business?})`)

Returns the phone number id, or `""` for the main number. A business number is
used only when: the kind is a business kind, the business is in the map, its
`whatsappSender.enabled === true`, and the map lists that number for that
business. Anything else, including a failed or disabled sender, is the main
number. (If the sender lookup itself errors, `sendWhatsAppAs` returns a
transient failure; it never falls back to the main number for a business that
has a sender.)

Business kinds (from the business's number): `container_update`,
`shipment_update`, `parking`, `parking_invoice`, `package_delivery`,
`conversation_reply`, `conversation_template`, `business_photo_ask`.

Marketplace kinds (always the main number): `package_request`,
`request_message`, `photo_ask`, `sign_in_code`, `staff_invite`, `support`,
`waitlist`, `points`, `package_flow`, `fleet`.

Templates are account-level: the same template names work from any number.

### Send sites

| Site (index.js) | Kind | From |
|---|---|---|
| `deliverContainerCustomerUpdate` (line updates, receipts, arrival, delivery, barrel/freight updates, package delivery, photo/receipt fallbacks) | `container_update` | business number |
| `deliverParkingMessage` (parked, left, welcome, receipts, monthly invoices, bill receipts) | `parking` / `parking_invoice` | business number |
| Conversations, staff reply (free-form) | `conversation_reply` | the number the customer last wrote to (`viaPhoneNumberId`) |
| Conversations, `message_waiting_2lang` template | `conversation_template` | business number |
| Conversations, automatic replies (received, closed hours, STOP/START, confirm OK/problem) | with the conversation | `viaPhoneNumberId` |
| Fleet timers and payment claims, `sayInThread` | `fleet` | main (unchanged) |
| Sign-in codes (`phoneAccounts`) | `sign_in_code` | main |
| Staff invites | `staff_invite` | main |
| Country waitlist | `waitlist` | main |
| Package requests: request messages, estimates, asks, better price, voice announce, pay-now links, photo ask | `package_request` etc. | main |
| Send a package form, thank-yous (`openPackageFlow`, `packageFlowCompleted`) | `package_flow` | main |
| Welcome / Send a package button | `package_flow` | main |

## The 24-hour window is per business number

Meta's customer-service window belongs to the pair (customer, our number).
`lastInboundAtMs({contact, conv, phoneNumberId})` reads the main number's time
from `contact.lastInboundAtMs`, a business number's from
`contact.inboundByNumber[id]`, and the conversation's own
`lastCustomerMessageAtMs` only for the number the conversation lives on.
A held message is released only when the customer writes to the number the
thread answers from. A 131047 answer from Meta now forces the "held" path
once instead of recursing.

A handed-over conversation (`moveMessages`) starts with no window and
`viaPhoneNumberId: ""` when the source came in on a business number.

## Inbound

`parseWebhook` already reads `metadata.phone_number_id` into
`event.phoneNumberId`. If it is in the map, the message:

- goes straight into that business's conversation (`inbox = businessId`), in
  any inbox mode, ignoring "which business?" questions and the customer's
  other businesses;
- records `viaPhoneNumberId` on the conversation and
  `inboundByNumber.{id}` on the contact;
- never gets the Send a package button, the package form, the first-open
  welcome, the Fleet payment step, or the photo-ask attach;
- keeps STOP/START (global), the sender's OK / Something's wrong tap, the
  business's closed-hours and "received" automatic replies, notifications,
  and filing a photo that names a package code;
- is answered from the same number.

A number that is not in the map (including Laawol's main) behaves as before.
Status callbacks are keyed by wamid and need no change.

## Console

Admin Businesses page (workspace Overview) and the business's own profile show
read-only: `WhatsApp number: +1 (914) … · Nensona Shipping by Laawol · On`
(or `Switched off`) when set. French entries are in `french-dom.ts`.

## Rollout

1. Register each number on the WABA in Meta; give it its display name and
   logo. Note its **phone number id**.
2. Deploy the functions listed below and the Firestore rules. Nothing changes
   yet.
3. Dry run, then apply, with the sender off:
   ```
   cd my_flutter_app/functions
   node scripts/set-business-whatsapp-sender.js --project laawol-a855a \
     --business <businessId> --phone-number-id <id> \
     --display-phone "+1 (914) 555-0100" \
     --display-name "Nensona Shipping by Laawol"        # dry run
   ... add --apply
   ```
4. Check the console line shows "Switched off". Send a test from the Meta
   dashboard and confirm the webhook (the app is subscribed to the WABA, so
   no new callback is needed) routes it: the message appears in that
   business's WhatsApp inbox.
5. Switch on: same command with `--enabled --apply`. Functions pick it up
   within 5 minutes.
6. Roll back: `--disabled --apply` (messages return to the main number; the
   number still routes inbound to the business) or `--clear --apply`.

Note: until step 5, a message to a registered-but-off number still goes to
the business's inbox (inbound routing depends on the map, sending on
`enabled`).

## Exported functions whose code changed (deploy these)

The change is in `index.js` (`sendWhatsAppMessage`, `sendWhatsAppAs`,
`whatsappSenders`, `deliverParkingMessage`, the container update sender and
the conversations wiring) plus the new/changed `whatsapp_senders.js` and
`whatsapp_conversations.js`. Functions that run the changed paths:

- `whatsappWebhook` (inbound routing, flush, automatic replies)
- `deliverContainerCustomerUpdate` (container, barrel, freight, delivery
  messages)
- `sendSupportMessage`, `uploadSupportAttachmentMetadata` (staff replies)
- `whatsappConversation` (hand-over)
- `syncParkedCarOccupancy` (parked / receipt / left messages)
- `updateBusinessParkingEntry` (welcome, manual sends, invoices, bill
  receipts, team settlement receipts)
- `sweepPackageRequests` (the scheduled run that also sends monthly parking
  invoices)

All other WhatsApp-sending functions only gain an ignored second argument;
deploy them in the usual full deploy if you prefer (deploying everything is
safe). Rules: deploy `firestore.rules` (`firebase deploy --only
firestore:rules`).

## Tests

`test/whatsapp-senders.test.js` (in `npm run test:unit`): `senderFor`, the
per-number window, inbound routing by `phoneNumberId` against an in-memory
Firestore, "nothing changes with no senders", and the owner script's plan.
`test/firestore-rules.test.js` has a new server-owned `whatsappSender` case
(needs `npm run test:rules`). `admin_web/src/lib/whatsapp-sender.test.ts`
covers the console line and its French.

## Not in scope / notes

- Fleet (Landa Shipping) drivers stay on the main number.
- A business-saved shipment's "ask for a photo" does not exist yet; the
  `business_photo_ask` kind is reserved.
- Customer-facing package tracking links and receipts are unchanged.
