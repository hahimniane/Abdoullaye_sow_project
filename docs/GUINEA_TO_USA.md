# Guinea → USA by air — contract

Owner decisions of 2026-12-19. Server: `my_flutter_app/functions/to_us_route.js`
(pure rules) + wiring in `index.js`. This file is the contract the website and
app helpers build from. Server built on `feature/guinea-usa`, **not deployed**.

## 1. What the route is

- A new **direction**: `to_us` (packages start in Africa, land in the USA).
  Every existing request is `from_us` (the field is simply absent on them).
- **Air only.** No sea, no cars, no "ask several businesses".
- Start country: **Guinea only** today. Start countries live in one list,
  `ORIGINS` in `to_us_route.js` (id, code, EN/FR name, city, calling code).
  Adding Sierra Leone later = one entry there; nothing else assumes Guinea.
- **Either side starts it**: the sender in Guinea, or the receiver (family)
  in the USA. The request records who started it and **who pays** (sender or
  receiver). They settle with the business. **Laawol takes no money** on this
  route (Pay now is refused, §6).
- The package is **dropped off at the business's office in Conakry** and
  **arrives in the business's US arrival city** (Keetah Wayz: New York). The
  customer never picks pickup or delivery. The business decides per package:
  the receiver picks it up in the arrival city, or the business **mails it on**
  (receiver lives elsewhere, e.g. Arizona) and **the receiver pays the
  mailing**, priced later like any price reply.
- Prices work like today's **air** prices: a per-lb list and fixed items;
  electronics priced on what the customer paid ("What is inside"); the rest
  weighed at the counter; no list price → the business sends a price reply.
- A business switches the route on in its settings ("We ship from Guinea to
  the USA by air") with its Conakry drop-off office, its US arrival city and
  its air prices for the route. A Laawol admin can switch it on for them.
  Only Keetah Wayz today.

## 2. Data model

### 2.1 Business route settings — `businesses/{businessId}`

```
toUsRoutes: {
  guinea: {                       // key = start country id (ORIGINS)
    on: true,
    dropoff: {
      id: "to_us_guinea",         // the request's location id
      label: "Conakry office",    // ≤ 80
      address: "Kaloum, …",       // ≤ 200, required when on
      phoneE164: "+224…",         // optional; E.164 when given
      hours: {mon: {open, from, to}, …} | null   // same week shape as openingHours
    },
    arrival: {city: "New York", state: "NY"},     // city required when on; state = US code
    weightUnit: "lb" | "kg",
    air: {items: [...], perLbCents: {...}, boxPricesCents: {}, departure: {...}|null, unit?: "kg"},
                                  // exactly the price-list air route shape
                                  // (package_price_list.validateRoute "air")
    updatedAtMs, updatedByUid, updatedByName,
    updatedByLaawol: bool         // a platform admin saved it
  }
}
toUsRouteOrigins: ["guinea"]      // denormalized: complete routes that are on
                                  // (array-contains-any query, no composite index)
```

A route that is **on** needs: drop-off address, arrival city and a valid
state. Air prices are optional (owner 2026-12-20: Keetah Wayz prices each
package itself); without them every request waits for the business's price. An **off** route may be
saved half done. The US→Africa switch (`packageRequestSettings.acceptRequests`)
does **not** affect this route; the route has its own `on`.

### 2.2 Request — `packageRequests/{id}` (new fields; everything else as today)

```
direction: "to_us"
originCountryId: "guinea", originCountryName: "Guinea"
destinationCountryId: "united-states", destinationCountryName: "United States"
handoff: "bring_in", handoffToArrange: true     // no day/time; business contacts them
shipMode: "air"
location: {id: "to_us_guinea", label, address}  // the Conakry office
startedBy: "sender" | "receiver"
payer: "sender" | "receiver"
sender:   {name, phoneE164}                     // person in Guinea. NEVER sender.uid
receiver: {name, phoneE164, address: {street, apartment, city, state, zip}}
                                                // person in the USA; city+state required,
                                                // street optional (≤200), apartment optional (≤60,
                                                // "Apt, suite, floor"), zip optional (5 or 5-4)
ownerUid: "<uid>"                               // signed-in (non-anonymous) starter, either side
toUs: {
  originId: "guinea",
  dropoff: {id, label, address, phoneE164, hours},
  arrival: {city, state},
  receiverOutsideArrivalState: bool,            // hint for staff: probably "mail it on"
  handover: {mode: "undecided"|"pickup"|"mail", mailCents: int|null, note,
             byUid, byName, atMs},
  handoverWish: ""|"pickup"|"mail",            // what the person in the USA asked for on the
                                                // form (owner 2026-12-19); staff's choice starts
                                                // from it and may change it; "" = not asked
  dropoffMessage: {status, atMs}                // §5.2
}
```

Why no `sender.uid`: today's app reads "My requests" with
`where sender.uid == me`. A to_us request must never appear in an app that
cannot show it, so its starter owns it as `ownerUid` instead (new rule +
index, §8).

### 2.3 Received line — `containerLines/{id}`

A line made by Received from a to_us request also carries
`direction: "to_us"`, `originCountryId`, `originCountryName`, `payer`, and is
always `shipMode: "air"`. `customerName/customerPhone` = the sender in Guinea
(who hands it over), `receiverName/receiverPhone` = the person in the USA, as
on every line. `destinationCountryId: "united-states"`.

## 3. Gate: old clients never see the route

- Every call that can return to_us data needs the client to say it knows the
  route: `direction: "to_us"` on list/submit, `directions: ["to_us"]` on reads.
  Old apps and the current website never send either.
- `listPackageRequestOptions` without `direction` → exactly today's rows (a
  to_us row is never in them).
- `getPackageRequestByToken` on a to_us request without
  `directions: ["to_us"]` → `failed-precondition`, reason `update_required`
  ("Update the Laawol app to see this request.").
- `phoneAccount` `getMyShipments` hides to_us **requests** unless
  `directions: ["to_us"]`; when shown, the item has `direction: "to_us"` and
  `originCountryId`. Received lines (shipments) from a to_us request are
  ordinary air shipments and are listed for everyone (an old app shows them as
  "to United States").
- **Cannot be gated:** the business console/app reads requests straight from
  Firestore (`where businessId == mine`). An old business app will show a
  to_us request as a bring-in request to "United States" at the "Conakry
  office" location, by air, with no day. It works (Received, price reply,
  decline all work); it just doesn't say "Guinea → USA". Only Keetah Wayz has
  the route, so only its staff see this until their app updates.

## 4. Callables (no new exports — actions on existing ones)

All errors are `HttpsError` with `details.reason` (= the code below) and an
English message; clients show their own localized copy per code (§9.6).

### 4.1 `listPackageRequestOptions({direction: "to_us", originCountryId?, slug?})`

Response:
```
{direction: "to_us",
 business: null | {businessId, name, phone, profileImageUrl, slug, acceptRequests},
           // by slug only; acceptRequests = the route is on for a start country
 origins: [{id: "guinea", name: "Guinea", nameFr: "Guinée", city: "Conakry"}],
           // start countries some business offers
 options: [{
   direction: "to_us", businessId, businessName, businessPhone, profileImageUrl, slug,
   origin: {id, name, nameFr, city},
   country: {id: "united-states", name: "United States"},
   dropoff: {id, label, address, phoneE164, hours},
   arrival: {city, state},
   routes: {sea: null, air: {items, perLbCents, boxPricesCents: {}, unit?}},
   departures: {sea: null, air: {dateKey, source, approximate} | null},
   shipsByAir: true, shipsBySea: false, takesCars: false,
   rating, reviewCount, coversLoss, timeZone
 }]}
```
Only approved businesses with a complete, switched-on route. Errors:
`direction_invalid` (unknown direction), `origin_invalid`,
`business_not_found` (bad slug).

### 4.2 `submitPackageRequest({direction: "to_us", …})`

```
{direction: "to_us", businessId, originCountryId: "guinea",
 startedBy: "sender"|"receiver", payer: "sender"|"receiver",
 sender:   {name, phoneE164},                 // Guinea number, +224…
 receiver: {name, phoneE164, address: {street?, apartment?, city, state, zip?}},
 handoverWish?: "pickup"|"mail",              // far from the arrival city: the receiver's choice
 pieces: [...],                               // as any AIR request: priceItemId/quantity,
                                              // categoryId/weightLb, kind box + inside {…}
 language, channel, foundVia, idempotencyKey, photoPaths?, photoLater?}
```
No `handoff`, `locationId`, `plannedDate`, `plannedWindow`, `shipMode`
(forced: bring_in, the Conakry office, to arrange, air). `ask: true` refused.

Response: as today `{success, requestId, code, token, status, totalCents, replayed}`.

Validation (all at once, `invalid-argument`, `details.reasons`):
`origin_invalid`, `started_by_invalid`, `payer_invalid`,
`receiver_city_required`, `receiver_state_invalid`, `receiver_zip_invalid`,
`handover_wish_invalid`,
`handoff_invalid` (a handoff other than bring_in sent),
`ship_mode_invalid` (sea sent), plus every existing code
(`sender_name_required`, `sender_phone_invalid`, `receiver_name_required`,
`receiver_phone_invalid`, piece codes, inside codes, …).
Preconditions (`failed-precondition`): `to_us_route_unavailable` (business
has no live route for that start country), `to_us_ask_unavailable`,
`business_unavailable`. Spam limits count the **starter's** number.

Who can submit: signed-in or anonymous, like today. A signed-in non-anonymous
starter becomes `ownerUid`.

### 4.3 `getPackageRequestByToken({token, directions: ["to_us"]})`

`request` gains (to_us only):
```
direction: "to_us", origin: {id, name}, startedBy, payer,
receiverCity, receiverState,
toUs: {dropoff: {label, address, phoneE164, hours},
       arrival: {city, state},
       handover: {mode, mailCents},
       handoverWish,                     // "" | "pickup" | "mail"

       dropoffMessageSent: bool}
```
No street, no ZIP, no numbers beyond the office phone. Without `directions`
→ `update_required` (§3). Pay now is never offered (`payNow` state reason
`to_us_route`).

### 4.4 Route settings — `setPackageRequestSettings`

- Save: `{action: "to_us_route", businessId, originCountryId: "guinea", on,
  dropoff: {label, address, phoneE164, hours?}, arrival: {city, state},
  weightUnit: "lb"|"kg", air: {items, perLbCents, departure?}}`
  → `{success, routes: {guinea: {…}}}`.
- Read: `{action: "to_us_route_get", businessId}` → `{success, routes}`
  (the console can also read `businesses/{id}.toUsRoutes` directly).
- Who: the business owner, a full-access staff member, or a Laawol admin
  (platform `admin` role, verified email) for any business. Other staff:
  `permission-denied`.
- Errors: `origin_invalid`, `dropoff_address_required`,
  `dropoff_phone_invalid`, `arrival_city_required`, `arrival_state_invalid`,
  `hours_invalid`, `unit_invalid`, and the price-list
  codes for the `air` object (`box_sizes_sea_only`, item/rate codes).
- Saving bumps the public catalog version (the website's option cache).

### 4.5 Hand-over — `setPackageRequestSettings({action: "to_us_handover", …})`

`{businessId, requestId, mode: "pickup"|"mail"|"undecided", mailCents?, note?}`
→ `{success, handover}`. Who: staff with the **containers** section (like every
request action). `mailCents` only with `mail` (0…1,000,000; optional — the
price can come later). Writes `toUs.handover` + a history row
`action: "to_us_handover"`. Errors: `handover_invalid`,
`mail_price_invalid`, `not_to_us`, `request_closed`.

The mailing price is shown to staff; **it is not sent to the customer
automatically** (open question 3).

### 4.6 Everything else

Price reply (`startPackageEstimate`/`sendPackageEstimate`), confirm, decline,
cancel, photo asks, Received, the sweep, ringing: unchanged calls; they work on
to_us requests as on any request.

## 5. Messages

### 5.1 Request messages (request received, price reply, reminders, photo ask)

Go to the **person who started it** (`startedBy`): the receiver in the USA or
the sender in Guinea. Same approved templates as today
(`package_request_received_2lang`, `package_estimate_2lang`, …). The name is
the starter's; the destination reads "New York, United States" /
"New York, États-Unis". The queue row (`containerUpdates/req_{id}_{update}`)
keeps `role: "sender"` (it is the request's customer row) and adds
`customerSide: "sender"|"receiver"`. Hidden numbers (found on Laawol) work as
today: the row has no number and the sender looks it up at send time.

### 5.2 Drop-off place for the sender in Guinea — NEW TEMPLATE, switch OFF

When the **receiver** started it, the sender in Guinea must learn where to
bring the package. No approved template says that, so a new one is needed
(owner + Meta approval, cost). It is built behind `TO_US_DROPOFF_TEMPLATE`
(deploy env; anything but `on` = off). **It is off.**

`toUs.dropoffMessage.status` on every to_us request:
- `not_needed` — the sender started it.
- `switched_off` — needed, switch off: **nothing is sent**. The console
  should show "Tell [sender] where to bring it" with the office address and a
  WhatsApp share button (free: opens the staff member's own WhatsApp with the
  text; §9.4).
- `queued` — switch on: row `req_{id}_to_us_dropoff` to the sender's number.
- `no_phone`, `closed` — nothing sent.

A row queued while on and delivered after the switch went off is `skipped`,
never sent. While Meta has not approved the name, the existing
"waiting for template" hold applies too.

### 5.3 Shipping updates (both sides)

After Received the package is an ordinary **air line** with sender and
receiver numbers, so the existing line messages go to **both** people with
the approved templates: received at the counter (dropped off in Conakry),
flying (`shipment_departed_2lang`), arrived + ready for pickup
(`shipment_ready_pickup_2lang`; arrival means ready — existing rule).
The arrival city is the container's destination: the business makes its Guinea
→ USA flight a container whose destination is "United States" (open question 1).

## 6. Places that assumed "starts in the USA"

| Place | What it does for to_us |
| --- | --- |
| Options / compare rows | Separate list (`direction: "to_us"`); never mixed into today's rows. |
| Prices | The route's own air list (`toUsRoutes.guinea.air`), same rules as an air price list. |
| Hours / day pickers | None: `handoffToArrange`, the business contacts the customer. Office hours shown if set. |
| Pickup in the USA (collect) | Not offered; refused. |
| Request messages | To the starter, "New York, United States" (§5.1). |
| Staff push "New package request" | Title "New request Guinea → USA" / "Nouvelle demande Guinée → USA"; same ringing and staff. |
| Pay now / card | Refused, reason `to_us_route`. |
| Receipts / labels | The line prints like any air line; customer = sender in Guinea, destination United States. |
| Tracking (`/t/`, shipments) | Ordinary air line; updates to both sides. |
| My requests (app) | Not shown in old apps (no `sender.uid`); new app reads `ownerUid == me`. |
| getMyShipments | Requests hidden unless `directions: ["to_us"]`. |
| Business request card (console/app) | Must show route, who started, who pays, receiver city/state, hand-over choice (§9.3). Old builds show a bring-in to United States. |
| Ready-for-pickup address | The business's own address (the US business is not "abroad"); open question 2. |
| Points / reviews | Unchanged (they follow lines). |

## 7. Templates the owner must approve

**`package_to_us_dropoff_2lang`** — Utility, language `en`, body 10 variables,
one URL button `https://laawoldigital.com/e/{{1}}` (request token).
Why: the receiver in the USA started the request; the sender in Guinea has
never talked to the business or Laawol, so outside the 24-hour window only an
approved template can reach them. No approved template means "bring your
package to this office". Cost: one marketing/utility conversation per such
request to a Guinea number (Meta's rate for Guinea; owner to confirm).

Text (variables: 1 sender name, 2 who asked, 3 business, 4 pieces EN, 5 who
asked, 6 business, 7 pieces FR, 8 office label + address, 9 office phone,
10 request code):

```
Hello / Bonjour {{1}} 👋

*ENGLISH*
{{2}} asked {{3}} to fly a package from you to the USA. Please bring {{4}} to their office in Conakry.

—————

*FRANÇAIS*
{{5}} a demandé à {{6}} d'envoyer un colis de votre part vers les USA par avion. Merci d'apporter {{7}} à leur bureau de Conakry.

📍 Address / Adresse : {{8}}
📞 Phone / Téléphone : {{9}}
🔎 Request / Demande : {{10}}
```
Button: "See the request / Voir la demande" → `/e/{{1}}`.

To turn it on after Meta approves: set `TO_US_DROPOFF_TEMPLATE=on` on the
functions env and deploy `submitPackageRequest` + `deliverContainerCustomerUpdate`.
Free alternative meanwhile: the staff share button (§9.4).

## 8. Rules and indexes

- `firestore.rules` `packageRequests`: read also when
  `resource.data.ownerUid == request.auth.uid`.
- `firestore.indexes.json`: `packageRequests (ownerUid ASC, createdAt DESC)`
  for the new app's "My requests".
- No new collections. `businesses` is already readable as today; `toUsRoutes`
  holds no private data (office address/phone are public by design).

## 9. Screens (website first; app later) — exact copy

Customers read poorly: big pictures, few words, one question per screen.
Every string below is EN / FR; web adds each to `french-dom.ts`, the app to
both ARB files.

### 9.1 Direction choice (first screen of "Send a package")

Two big picture buttons (flag → flag, plane):
- "From the USA to Africa" / "Des USA vers l'Afrique"
- "From Guinea to the USA" / "De la Guinée vers les USA"
- Under the second: "By plane only" / "Par avion seulement"

Shown only when the to_us options list is not empty.

### 9.2 Reverse form (to_us)

1. Who are you? (two picture buttons)
   - "I am in Guinea. I send." / "Je suis en Guinée. J'envoie."
   - "I am in the USA. I receive." / "Je suis aux USA. Je reçois."
2. Who pays? (two buttons)
   - "I pay" / "Je paie"
   - "The other person pays" / "L'autre personne paie"
   - Small line: "You pay the business, not Laawol." / "Vous payez l'entreprise, pas Laawol."
3. Business (cards: logo, name, arrival city)
   - "Arrives in {city}" / "Arrive à {city}"
   - "Drop off in Conakry" / "Dépôt à Conakry"
4. Sender in Guinea
   - "Name of the person in Guinea" / "Nom de la personne en Guinée"
   - "Their WhatsApp number" / "Son numéro WhatsApp" (default +224)
5. Receiver in the USA
   - "Name of the person in the USA" / "Nom de la personne aux USA"
   - "Their phone number" / "Son numéro de téléphone" (default +1)
   - "City" / "Ville", "State" / "État" (US state drop-down, all 50 + DC
     from `us-locations.ts`), "Street (optional)" / "Rue (facultatif)",
     "ZIP code (optional)" / "Code postal (facultatif)"
6. What is inside — the existing AIR "What is inside" screen, unchanged.
7. Last look:
   - "Drop off: {office}, Conakry" / "Dépôt : {office}, Conakry"
   - "Arrives in: {city}" / "Arrive à : {city}"
   - "If you live far from {city}, the business can mail it to you. You pay the mailing." /
     "Si vous habitez loin de {city}, l'entreprise peut vous l'envoyer par la poste. Vous payez l'envoi."
   - Button "Send" / "Envoyer"
8. Done:
   - Receiver started: "Tell {sender} to bring the package to {office}, Conakry." /
     "Dites à {sender} d'apporter le colis à {office}, Conakry."
     + button "Send the address on WhatsApp" / "Envoyer l'adresse sur WhatsApp"
     (wa.me link to the sender's number with: "Bring the package to {office}, {address}, Conakry. Request {code}." /
     "Apportez le colis à {office}, {address}, Conakry. Demande {code}.")
   - Sender started: "Bring the package to {office}, Conakry. They will call you." /
     "Apportez le colis à {office}, Conakry. Ils vont vous appeler."

Errors (per reason code):
- `started_by_invalid`: "Say who you are." / "Dites qui vous êtes."
- `payer_invalid`: "Say who pays." / "Dites qui paie."
- `receiver_city_required`: "Enter the city." / "Entrez la ville."
- `receiver_state_invalid`: "Choose the state." / "Choisissez l'État."
- `receiver_zip_invalid`: "Enter 5 numbers." / "Entrez 5 chiffres."
- `to_us_route_unavailable`: "This business does not fly from Guinea now." /
  "Cette entreprise ne fait pas Guinée → USA en ce moment."
- `update_required`: "Update the app to see this." / "Mettez l'app à jour pour voir ceci."

### 9.3 Business request card (console + business app)

- Badge: "Guinea → USA" / "Guinée → USA" (plane icon)
- "Started by: sender" / "Demandé par : l'expéditeur";
  "Started by: receiver" / "Demandé par : le destinataire"
- "Pays: sender" / "Paie : l'expéditeur"; "Pays: receiver" / "Paie : le destinataire"
- "Lives in {city}, {state}" / "Habite à {city}, {state}"
- When `receiverOutsideArrivalState`: "Lives far from {arrival}" / "Habite loin de {arrival}"
- Hand-over: "Pick up in {arrival}" / "Retrait à {arrival}";
  "Mail it on" / "Envoyer par la poste"; "Mailing price (receiver pays)" /
  "Prix de l'envoi (payé par le destinataire)"; "Save" / "Enregistrer"
- When `dropoffMessage.status == "switched_off"`: "Tell {sender} where to bring it" /
  "Dites à {sender} où l'apporter" + "Share on WhatsApp" / "Partager sur WhatsApp"

### 9.4 Business settings card

- Title: "We ship from Guinea to the USA by air" /
  "Nous expédions de la Guinée vers les USA par avion" (on/off switch)
- "Drop-off office in Conakry" / "Bureau de dépôt à Conakry":
  "Name" / "Nom", "Address" / "Adresse", "Phone" / "Téléphone", "Hours" / "Horaires"
- "Packages arrive in" / "Les colis arrivent à": "City" / "Ville", "State" / "État"
- "Air prices for this route" / "Prix avion pour ce trajet" — the existing
  air price-list editor, reused.
- Admin view note: "Set up by Laawol" / "Configuré par Laawol" when `updatedByLaawol`.

### 9.5 Customer request page (`/e/`)

Adds: route badge, "Drop off: {office}, Conakry", "Arrives in: {city}",
"Pays: …", hand-over line once decided ("Pick up in {arrival}" /
"Mailed to {city}, {state}" — "Envoyé à {city}, {state}"). No Pay now button.

### 9.6 Server message map for errors

`to_us_route.TO_US_MESSAGES` holds the English server message per code;
clients map `details.reason` to their own EN/FR copy (above).

## 10. Deploy (when the owner says go)

Functions (explicit; never all) — every export whose code reaches the changed
request code (computed from index.js), plus `phoneAccount`:

`listPackageRequestOptions`, `submitPackageRequest`, `getPackageRequestByToken`,
`setPackageRequestSettings`, `receivePackageRequest`,
`deliverContainerCustomerUpdate`, `phoneAccount`, `sweepPackageRequests`,
`confirmPackageEstimate`, `declinePackageEstimate`, `startPackageEstimate`,
`releasePackageEstimate`, `sendPackageEstimate`, `confirmPackageRequestByPhone`,
`declinePackageRequest`, `cancelPackageRequest`, `askPackageRequestPhoto`,
`addPackageRequestPhotoByToken`, `addPackageRequestPhoto`, `askBetterPrice`,
`answerBetterPrice`, `requestMessages`, `stopPackageRequestRing`,
`ringPackageRequestAgain`, `getPackageRequestLinkQr`,
`flushStaffActivityAlerts`, `settleLinePoints`, `submitBusinessReview`,
`notifyBarrelShipmentStatus`, `whatsappWebhook` — plus Firestore rules and
indexes. The first seven carry the feature; the rest share the changed
message / owner / points code and must not keep older copies.

Points (Laawol points) on a to_us request go to its signed-in starter
(`ownerUid`) only — never to a phone account found from the sender's number.

`TO_US_DROPOFF_TEMPLATE` stays unset (off).

## 11. Open questions

1. Flights Guinea → USA: the business makes a container (Air) with
   destination "United States". The container destination picker may not
   offer the USA today — check in the console before launch.
2. "Ready for pickup" uses the business's main US address; Keetah Wayz's
   New York pickup address may differ.
3. Mailing price: staff record it; should the receiver get a price message
   for it (reuse the estimate template, or a line extra)?
4. Mailed packages: "ready for pickup" wording is wrong for them; a "mailed"
   update would need another template.
5. The drop-off template (§7): approve text + cost, or keep the free share
   button only.

## 12. Additions of 2026-12-19 (website redesign)

- **Apartment**: `receiver.address.apartment` (optional, ≤60, whitespace
  collapsed). Shown to staff with the street (`composeAddressLine` order);
  never on `/e/` (no street there either).
- **Receiver's wish**: `handoverWish` on submit → `toUs.handoverWish`. The
  form asks only when the receiver lives in another state than the arrival
  city ("I pick it up in New York" / "Mail it to me"); near it sends
  `pickup`. Staff's hand-over editor starts from it while undecided.
- **Price paid in GNF**: an `inside.electronics` row may carry
  `currency: "GNF"` (absent = USD, as before). `paidCents` is then the francs
  ×100, up to 1,000,000,000 GNF. Descriptions read "8,000,000 GNF" /
  "8 000 000 GNF". Any other currency → `inside_invalid`. The app's
  `package_inside.dart` must learn the field before it reads to_us pieces.

## 13. Company hidden from guests (2026-12-20)

Same rule as docs/HIDE_BUSINESS_NAMES.md. While the switch is on, a guest who
did not come from a company's own link gets one option per start country with
`companyHidden: true` and no name, phone, logo, rating or office. The request
stores `toUs.namesHidden: true`; `nameHidden()` keeps the name, the office
(`location`, `toUs.dropoff`) and the business phone out of `/e/` and the
messages until the company sends a price. "Request sent" then says what
happens next instead of where to go. Signed-in customers see everything.

## 14. Weight is a required question (owner 2026-12-20)

"What's inside?" asks "How heavy is it all together?" as soon as anything
weighed is picked (box, bag, clothes, food, documents, other), never for
electronics alone (priced on what they cost). Small bag 5 kg / Suitcase 23 kg
/ Big box 32 kg, typed kilos, or "I don't know". Client code
`weight_required`. The weight rides in `inside.weight` as before; "I don't
know" sends none and puts "Weight not known" first in the piece's words. Staff
read "The customer did not give the weight." The server is unchanged: old
clients may still send no weight.
