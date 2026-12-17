# Discount only if they send everything

Owner, 2026-12-16: "businesses might give discount because the person is
sending a lot of stuff, so if they send their estimate, and the user decides
to send some things and leave others, how should we handle that situation."
Designs: Claude Design canvas boards 12–17, approved 2026-12-16 ("ok build it").

## The rule

A discount given because the customer sends a lot belongs to the **whole
list**. When the list gets smaller, the price of what is left goes back to
the **normal price**, and the business alone decides whether to give a
discount again. A price a person typed is never changed by the system.

"Discount" is the one from `docs/PRICE_CLARITY.md`: a price below the list
price or the typed normal price, or one total below the normal prices.
Nothing here adds a new way to give money off.

## 1. The business: one tick

In the Estimate / Send your price window, under "The customer sees a
discount", a tick appears **only when there is a discount**:

> **Only if they send everything** — If they bring less, the price goes back
> to normal. You can still keep the discount.

It is on by default. It stays off only when the business already sent a
discounted price with the tick off.

Stored as `estimate.forAll: true`. The server keeps it only when the customer
is really shown a saving (`estimateSavings(...).savedCents > 0`), so the flag
can never sit on a price with no discount. `discountIsForAll(estimate)` in
`functions/estimate_display.js` (mirrored in `admin_web/src/lib/estimate-display.ts`)
is the one test everything else uses.

## 2. The customer: one line, one button

Most customers do not read well, so the estimate page (`/e/<token>`) says it
in one short line under "You save":

> **This price is for everything on your list.** Sending less? The price can
> change. **[ I will send less ]**

The words say "everything on your list" and never a count: one row can be
"3 × Suitcase" or "5 laptops", so a count could be wrong.

"I will send less" opens **What will you send?**: each row with a big minus
and plus (48px), "Not sending" on a row at zero, and the **New price** shown
before anything is sent. "Send only these" sends it.

The several-businesses page shows the same one line under an offer that
carries the tick.

### What the server does (`confirmPackageEstimate`, `action: "send_less"`)

Payload: `{token, action: "send_less", version, pieces: [{id, quantity}], expectTotalCents}`.

- Offered (`sendLessOptions`) only when the estimate is for everything, the
  request is `estimate_sent` or `confirmed`, it is not paid by card, it is
  not an open ask, and every piece has a price row. The page gets it as
  `estimate.sendLess = {pickupFeeCents, savedCents, rows: [{id, max, normalCents}]}`.
- A row can go down in number only when it was priced as `quantity × unit`
  from the price list (`item` or `box_size` with a whole unit price);
  otherwise it is all or nothing.
- `sendLessPlan` drops the removed pieces, scales the smaller rows, and
  prices what is left at `normalPriceOfRow` (list or typed normal price; a
  row with no discount keeps its price; a free row stays free).
- It writes a **new estimate version at once** (not waiting for the
  business), with `listChange: {fromVersion, fromTotalCents, savedCents, removed, reduced}`
  and no `forAll`. The removed pieces are kept in `removedPieces`
  (`removedBy: "customer"`), never deleted from history.
- A confirmed request stays confirmed at the new total: the customer saw
  that exact number first (`expectTotalCents` must match, else `price_changed`).
- History: `customer_sent_less`, then `estimate_normal_price`.
- The business gets a bell + push: "The customer is sending less · normal
  price $X" (`sent_less`). No WhatsApp goes to the customer: they are on the
  page and see the new price.
- Refusals: `send_less_unavailable`, `estimate_changed`, `price_changed`,
  `nothing_changed`, `pieces_required`, `quantity_invalid`.

The request then shows "The customer is sending less. The price is back to
normal. You can still send a discount." on its card; the business sends a
new price the normal way if it wants to.

## 3. At the counter: Received

When staff take a requested piece off in the Received window and the
estimate was for everything, the prices of what came open at the normal
price, with a notice and one button:

> **The discount was only for everything on the list.** Some items did not
> come, so the price is back to normal. **[ Keep the discount ]**

"Keep the discount" puts the estimate's prices back; a price staff typed is
left alone either way. The server does the same when the app sends no price
(`receivePrefillCents(request, {partial: true})` in `request_receive.js`),
and a typed price always wins.

## 4. Not in this build

- A WhatsApp sentence about the dropped discount (needs a Meta-approved
  template change).
- A "money off the whole request" field (canvas boards 5–7, not approved).
- The Flutter app screens (next store build). Older apps keep working: the
  tick is only ever set from the website console for now, and Received in
  the app sends its own typed prices.

## Tests

`functions/test/discount-for-everything.test.js` and
`admin_web/src/lib/discount-for-everything.test.ts`, both on the shared
cases in `functions/test/fixtures/discount-for-everything-cases.json`.
