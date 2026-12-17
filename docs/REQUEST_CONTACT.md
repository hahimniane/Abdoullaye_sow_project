# The customer's number stays hidden until they accept

Owner decision, 2026-12-17: "hide the number until the customer accepts".

A customer who finds a business **on Laawol** and sends it a request has not
agreed to anything yet. Until they accept the price, the business does not
get their number (or the receiver's): it answers through Laawol. This is the
same idea as an ask sent to several businesses (docs/ASK_BUSINESSES.md
decision 4), applied to a request sent to one business.

## The rule

| Request | Numbers |
|---|---|
| Found on Laawol (`foundVia: "laawol"`), not accepted yet | hidden |
| Sent through the business's own link or QR code (`foundVia: "business"`) | shown, as always: its own customer |
| Priced in full from the price list and agreed in the form (`confirmedVia: "form"`) | shown: already accepted |
| From a client older than price lists (`foundVia: ""`) | shown, as always |
| A business's part of an ask (`askId`) | its own rule (docs/ASK_BUSINESSES.md) |

The numbers appear on the request when:

- the customer accepts the price on their link (`confirmPackageEstimate`), or
- staff press **Received**: the package is at the counter.

They never appear when the request is declined, cancelled or runs out.

**Names are not hidden**, only the two numbers.

"Customer agreed by phone" is refused (`contact_hidden`) while the number is
hidden: it would hand the number over on staff's word alone. The console
does not show the button.

## Data

Staff read `packageRequests` straight from Firestore, and rules cannot hide
one field, so a hidden number is **not on the request at all**.

```
packageRequests/{id}
  contactSealed     true while hidden; false once shown; missing = never hidden
  contactShownAtMs  when the numbers were put back
  sender.phoneE164  "" while hidden
  receiver.phoneE164 "" while hidden

packageRequestContacts/{id}        server only: no rule, so no client reads it
  requestId, businessId
  sender   {phoneE164}
  receiver {phoneE164}
  createdAtMs, createdAt
```

The contact document is kept after the numbers are shown (a record of what
was hidden, and when).

`containerUpdates` rows queued for a sealed request carry `phone: ""` and
`contactSealed: true`: the business reads its rows. The sender reads the
number at send time.

## Server

Pure rules: `functions/request_contact.js` (`shouldSeal`, `seal`,
`withContact`, `unsealPatch`, `senderPhone`), unit-tested in
`test/request-contact.test.js`. In `index.js`:

- `createPackageRequest` seals in the creating transaction.
- `loadRequestContact(db, requestId, request)` reads the contact outside a
  transaction; `showRequestContactIn(tx, db, ref, row, nowMs)` inside one,
  returning the row with its numbers and the patch that shows them.
- Readers that need the customer's number while it is hidden:
  `queuePackageRequestMessage`, `deliverPackageRequestMessage`,
  `sendPackagePhotoAsk`, `attachWhatsAppPhotoToAsk` (finds sealed requests by
  their contact document), `packageRequestOwnerUid`.
- `confirmPackageEstimate` and `receivePackageRequest` show the numbers;
  after an accept, `phoneAccounts.afterRecordWrite` runs again (the accounts
  of the two numbers are made then, not at creation).

**Any new code that reads `request.sender.phoneE164` or
`request.receiver.phoneE164` on a request that may not be accepted yet must
go through `requestContact.withContact` / `loadRequestContact`.** A sealed
request reads as "no number" otherwise.

## What follows from it

- **WhatsApp replies before accepting go to Laawol's inbox.** A reply is
  routed to the business that has the customer's number
  (docs/WHATSAPP_CONVERSATIONS.md decision 2). A sealed request does not
  give the business the number, so a new customer's reply lands with Laawol,
  as an unmatched number does. A customer the business already knows still
  reaches it.
- **"Message customer" does not show** on a sealed request: there is no
  number to open a conversation with. The business can still send its
  price, ask for a photo, or decline.
- **A customer signed in by phone code only** sees the request in the app
  from the moment it is accepted (it is found by number). A customer signed
  in when they sent it sees it at once (`sender.uid`).
- **Requests sent before this shipped are not changed.**

## Console

`requestContactSealed(row)` (`admin_web/src/lib/package-requests.ts`). The
request card and the estimate window show, in place of the number:
"The number appears when the customer accepts the price".

## App

The staff screens read the same documents, so the number is blank there
from the day the server shipped. The lock line itself is owed in the next
store build (`askLockLine` is the model).

## Deploy order

Readers first, creators last: a creator that seals while a reader still
runs the old code would queue a message with no number. Creators are
`submitPackageRequest` and the WhatsApp webhook (it is also a reader).
