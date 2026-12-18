# Price clarity: known vs quoted, one total, discounts, Send a package on WhatsApp

Decided by the owner on 2026-12-06 (from R-5Q589 at Keren: barrels prefilled
$100, a box at 0.00, customers reading a partial total as the full price).

## 1. What the business sees (Send your price / Estimate window)

- Each line is tagged **From your price list · $X** (prefilled, editable) or
  **Needs your price** (highlighted).
- Sending is blocked while any line is 0 or empty
  (`piece_price_required`). A line given away needs the explicit **Free**
  tick. Free forces the line to $0 and the customer sees "Free", never $0.
- Quoted lines get an optional **Normal price**. It may not be below the
  price (`normal_price_below`).
- **One price for everything**: shown when there is more than one line. It
  starts from the business's Package price setting
  (`packagePriceSettings.mode`, see PACKAGE_PRICE_LIST.md) and can be
  flipped for each request.
  - The business types one **Price for everything** (`total_required` when
    it is empty or $0).
  - The server shares it equally across the lines for receipts and
    containers.
  - When the pieces and the total are unchanged, the earlier shares are
    kept.
- A live preview shows what the customer will see: "The customer sees a
  discount: ~~$550.00~~ $505.00 (saves $45.00)".

## 2. Stored shape

`request.estimate`:

```
{version, totalCents, pickupFeeCents, auto?, oneTotal?: true,
 pieces: [{id, cents, listCents?, normalCents?, free?: true}]}
```

- `listCents` is the price-list price of the line. Pieces keep their own
  `listCents` too, because `sendPackageEstimate` overwrites
  `pieces[].estimateCents`.
- Older requests read the list price from the first automatic estimate:
  `listCentsOf()` in `my_flutter_app/functions/estimate_display.js`.
- `normalCents` is only kept on quoted lines.

## 3. What the customer sees (`estimateSavings`, shared pure module)

- **Server:** `my_flutter_app/functions/estimate_display.js`.
- **Web mirror:** `admin_web/src/lib/estimate-display.ts`.
- **Shared fixture:** `my_flutter_app/functions/test/fixtures/estimate-display-cases.json`.

The rules:

- **Item by item:** a line below its normal price (the list price, or the
  typed Normal price) shows the normal price crossed out. The saving is the
  sum over those lines.
- **One total:**
  - Every line reads "In the total".
  - A "Price for everything" line shows the total.
  - A discount shows only when **every** line has a real normal price.
- **Free** lines show "Free" (with the crossed-out normal price when there
  is one).
- A "You save $X" line sits under the total when the saving is above $0.
- Automatic estimates show as plain list prices.

### Where it shows

- The estimate page (`package-estimate-page.tsx`) gets
  `publicRequestView().estimate.clarity`.
- The ask prices page (`package-ask-page.tsx`) gets
  `askView().offers[].clarity`. It shows the crossed-out normal total and
  "You save" under each price.
- The WhatsApp estimate message's TOTAL variable carries the saving:
  `"$130.00 (you save $10.00)"` / `"130,00 $ (économie 10,00 $)"`. The
  variable stays within Meta's 40-character cap.

### A discount for the whole list

A discount can be marked "Only if they send everything"
(`estimate.forAll`): when the customer sends less, what is left goes back to
the normal price. See `docs/DISCOUNT_FOR_EVERYTHING.md`.

## 4. Before the customer sends

These places say **Known so far** instead of "Total" while some items are
still unpriced:

- the compare cards,
- the request summary,
- the WhatsApp form's REVIEW screen (`reviewTotalText`).

They also add "This is not the full price yet. The business will price the
rest and send you the full price on WhatsApp before you bring anything."

**Not built yet:** the "Usually $X–$Y" hint for a quoted item. It needs at
least 3 real chosen prices for that item in 90 days, and that data feed does
not exist. The existing `usualRange` in package_asks.js is business-facing,
for whole loads.

## 5. Laawol's bill share

Laawol's bill share is counted on the price after the discount: the
estimate's `totalCents`.

## 6. Send a package on WhatsApp: findability

- **Ice breakers** "Send a package" / "Envoyer un colis" on +1
  347-559-6214, LIVE since 2026-12-06. Set them with
  `ops/whatsapp/ice_breakers.py set`; a person must tap-test them on a real
  phone. They open the Flow like the keyword does. No emoji: Meta stored
  "📦" as "�".
- **Welcome reply** (`whatsapp_welcome.js`): a welcome with a Send a package
  button, sent in reply to any message.
  - Never sent when the phone dealt with a business in the last 7 days:
    support threads, requests, asks, container lines.
  - At most once a day per phone, tracked in `whatsappWelcomeSent` (a TTL
    policy on `expiresAt`).
  - Needs the index `packageRequests(sender.phoneE164 ASC, createdAt
    DESC)`.
- **Floating button** "Send a package on WhatsApp" on laawoldigital.com
  (`public_site/assets/site.js`). It links to wa.me with prefilled text. On
  phones it is a round icon, so it never covers the booking form.

## 7. Rollout

1. Server, console, customer pages, WhatsApp, ice breakers and the site
   button ship together.
2. The Flutter app follows in the next store build.

Until that build:

- An old staff app that sends a $0 line gets `piece_price_required`.
- Old app customers see equal-share line prices for one-total estimates.

## A quoted line of several: "Each" or "All N together" (2026-12-18)

A box line can hold several boxes ("3 × Large box"). When the size is on the
business's price list the system multiplies. When the business types the
price itself, the price form used to show one "Price ($)" field that meant
the whole line, with nothing saying so - a business thinking per box sent a
price three times too low.

The form now shows two choices on such a line: **Each** (default) and
**All N together**, the field is labelled "Price for 1 ($)" or "Price for
all N ($)", and under a per-box price the line says what it comes to
("3 × $40.00 = $120.00"). The optional normal price follows the same choice.

Rules (pure, `admin_web/src/lib/estimate-row-price.ts`, tested):

- Only a line the business prices itself with a quantity above one gets the
  choice. List-priced lines and single pieces are unchanged.
- Flipping the choice keeps the typed number.
- Nothing is stored about how a line was typed: the server still receives
  the line's total. A saved total that divides evenly reopens as "Each",
  any other as "All N together".

The app's price screen owes the same choice (next store build).

## A request's card counts boxes, not lines (2026-12-18)

A request's box line stands for several boxes ("50 × Large box" is one piece row with
`price.quantity` 50). The card, the waiting pop-up and the customer's prices page used
`pieceSummaryText`, which counts rows, and said "1 box". A business priced 50 boxes as one
(R-WB2SJ). They now use `requestSummaryText` (`admin_web/src/lib/package-box.ts`; the app:
`requestSummaryPieces` in `package_requests.dart`), which counts each box line for what it
holds. Packages and containers keep `pieceSummaryText`: there every piece is one physical thing.
