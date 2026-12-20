# Request fixes: ask about one item, refuse one item, raise a price with a reason

Owner, 2026-12-18, after two real requests (a customer typed "Glove" and
"Price" as items; a business typed $75 for 50 boxes):

> "the business should be able to send questions directly about the one they
> didn't understand. and if they have made a mistake on giving a price, they
> should be able to rectify it. I think also the business should be able to
> say they can deliver like the first item, and not the second item and the
> customer should be notified about it as well as when the business also
> changes their prices."

> "when a business raises the price they should tell a reason why they are
> raising the price."

Raising is allowed **until the customer chooses** (his answer "a"). Designs:
canvas "Laawol: Sea or Air, prices and discounts", boards 23-28.

Builds on docs/ASK_BUSINESSES.md (a request open to several businesses, an
"ask") and docs/PACKAGE_REQUESTS.md (a request to one business).

## 1. A question about one item

- The price form has **Ask about this item** on every line. A sheet offers
  four ready questions to tap (`what`, `photo`, `count`, `size`) and
  optional own words. Payload: `sendPackageEstimate {action: "question",
  businessId, requestId, pieceId, asks, text?}`.
- The server writes the question in both languages (`text`, `textFr`) with
  the item named first: `"Glove": What is it? Please send a photo.` /
  `« Glove » : C'est quoi ? Merci d'envoyer une photo.` The existing template
  `package_ask_question_2lang` carries it (the French half reads `textFr`);
  no new Meta template.
- Limits: 6 questions per business per ask (`ask_question_limit`), one open
  question per item (`ask_question_open`), the item must be on the request
  (`question_piece_unknown`), a question needs a ready question or words
  (`question_required`), no contact details (`ask_no_contact`).
- A question that asks for a photo opens (or joins) the request's
  `photoAsk` for that item, so the photo can also come by WhatsApp reply.
- **The answer is shared.** The customer's words are written as
  `piece.said` on the same item (same position and kind) of **every
  business still asked**, and answer an open question about that item for
  each of them. The photo lands on that item for all of them too. Nobody
  has to ask twice.
- A question is answered by words, or by the photo it asked for.
- Only on a request open to several businesses: there the customer's number
  is hidden, so the question is the only way to ask. On a request to one
  business the number shows and "Ask for a photo" already exists.

## 2. A higher price says why

- A new total above the last one sent is a raise. It needs
  `raise: {reason, text}`: reason one of `more_items`, `bigger`, `typo`,
  `other`; `text` up to 120 characters, required for `other`
  (`raise_reason_required`, `raise_reason_invalid`).
- Lowering stays free. A first price is no raise. A total that is higher
  only because a line refused before is now taken is no raise.
- **Server**: the reason is required on an ask. On a request to one business
  it is kept when given and not required, so app 1.0.43 can still correct a
  price. **Screens** (website now, app from 1.0.44) require it everywhere.
- Until the customer chooses, the raise goes through. After they chose, the
  request follows the single-request rule: a higher total asks them to
  confirm again (`reconfirmRequired`).
- The raise is stored on the estimate (`estimate.raise = {fromCents, reason,
  text}`) and in `estimateHistory`. The customer sees "Price corrected: was
  $75.00, now $1,015.00." and the reason, for the latest raise the price
  still stands above.
- A customer choosing while the price changes is refused
  (`estimate_changed`) and shown the new price.

## 3. A line the business cannot take

- **We cannot take this** on a line sends it `{id, declined: true}`; it is
  stored `{id, cents: 0, declined: true}` and left out of the total, the
  saving and "one price for everything".
- Refusing every line is "Not for us" (`estimate_all_declined`). The only
  line of a request has no such button.
- The customer sees "Takes 2 of 3 items. Not: Price." on that business's
  card. A price for everything ranks before a price for some of it, and
  "Lowest price" goes to a price for everything when there is one.
- Before confirming, the customer is told which items stay behind. When
  they accept, the refused pieces go off the request into `removedPieces`
  (`removedBy: "business"`), never deleted; the estimate keeps its rows so
  the page still says what was not taken.
- After the customer agreed, a new price cannot refuse a line
  (`decline_after_agreed`): an item that does not come is taken off when
  the package is received.
- An older page or app that does not know refused lines reads "Cannot take:
  X." at the start of the note (the page sends `partialAware: true` to keep
  it out of the note).

## 4. Telling the customer

- A changed offer (total or refused lines differ from the last one sent)
  sends an app notification every time (`type: "package_ask"`, `event:
  "ask_changed"`) and the prices WhatsApp message (`ask_changed`, template
  `package_ask_prices_v2_2lang`) at most once an hour per ask, and only
  after the first prices message went out.

## 5. Where it lives

| What | Where |
| --- | --- |
| Rules for declined lines, raises, taken plan | `functions/package_requests.js` (`cleanEstimateInput`, `raiseDecision`, `raisesOf`, `takenPlan`, `declinedView`, `questionPhotoAsk`) |
| Questions, shared answers, customer view | `functions/package_asks.js` (`questionRefusal`, `newQuestion`, `shareAnswerPatch`, `questionPhotoPatch`, `askView`, `offerNote`) |
| Callables | `functions/index.js` (`sendPackageEstimate`, `confirmPackageEstimate`, `addPackageRequestPhotoByToken`) |
| Console price form | `admin_web/src/components/business/package-requests-panel.tsx` (`EstimateDialog`, `ItemQuestionDialog`) |
| Customer pages | `admin_web/src/components/package-ask-page.tsx`, `package-estimate-page.tsx`, `price-clarity.tsx` (`PriceRaiseNote`) |
| Pure web helpers | `admin_web/src/lib/package-requests.ts`, `package-ask.ts`, `package-ask-console.ts` |

## 6. Checked

- Unit: `test/package-requests.test.js`, `test/package-asks.test.js`,
  web `package-requests.test.ts`, `package-ask.test.ts`,
  `package-ask-console.test.ts`.
- Emulator: `npm run test:asks` ("asks about one item; the answer and the
  photo reach every business", "prices some items and says which it cannot
  take; choosing it takes them off", raise with a reason) and
  `npm run test:requests`.
- Browser, local emulators, Company A/B, English and French, 2026-12-18:
  question about "Glove" -> answer + photo show on the line; refuse "Price"
  -> "Takes 2 of 3 items"; $75 -> $1,015 refused without a reason, sent
  with one, shown to the customer; choose -> refused item off the request.

## 7. Still to build

- The app twins (business price screen, customer compare screen) on
  1.0.44.
