# Ask for a better price (bargaining)

Owner decisions 2026-12-18 (Q1–Q6, confirmed "go ahead"); canvas boards 29–34
("Laawol: Sea or Air, prices and discounts", row y=7100). Built behind no flag;
**not deployed until the owner OKs boards 29–34.**

## 1. Rules

- A customer may ask **one business at a time** for a lower price, on any
  price they have **not agreed to yet**. This covers the compare page (a child
  of a multi-business ask), a single-business request (own link / WhatsApp)
  and cars. The other businesses are not told.
- **Once per business per request.** A second ask on the same request is
  refused (`bargain_used`).
- The customer **must type the price they want** ("What price would work for
  you?"). It must be:
  - below the business's current total (`bargain_not_lower`);
  - at least the floor (`bargain_too_low`);
  - above $0.
- The floor is `ceil(totalCents * (100 - maxPercent) / 100)`, shown as
  "Lowest you can ask: $X".
- **Business setting** `businesses/{id}.packageRequestSettings.bargain =
  {on: boolean, maxPercent: integer 5..50}`.
  - A business that never set it gets `{on: true, maxPercent: 10}`.
  - `on: false` means "No bargaining": the button never shows
    (`bargain_off`).
  - It is set through the existing `setPackageRequestSettings` callable
    (field `bargain`); an invalid value is refused with `bargain_setting_invalid`.
- **Too late:** on a child of an ask, the button hides in the last 2 hours
  before `child.ask.endsAtMs` (`bargain_late`). The screen then says "Too
  late to bargain. You can still choose this price."
  - A single request has no deadline: only "agreed" hides it.
  - The choose-until deadline never moves.
- **Other refusals:**
  - no price yet: `bargain_no_price`;
  - the customer already chose or agreed: `bargain_agreed`;
  - request closed: `ask_closed` / the existing codes.
- **The business answers** with one of:
  - `yes`: the new total becomes the customer's price;
  - `counter`: `cents` strictly between the customer's price and the
    current total, else `bargain_counter_invalid`;
  - `best`: "This is my best price"; the total is unchanged.

  Only one answer is accepted (`bargain_answered`). The answer must come
  while the customer can still choose.
- A lower total from `yes`/`counter` is applied as a **discount on the whole
  price**. Reuse docs/DISCOUNT_FOR_EVERYTHING.md / the existing "lower my
  price" path so line prices, "normal price / you save" and the choose
  version (`estimateVersion`) all stay right. The customer sees "Was $1,000,
  now $900".
- The old price stays choosable while the business has not answered.
- Choosing while the price changes still gets `estimate_changed`.

## 2. Data (on the business's request doc `packageRequests/{id}`)

```
bargain: {
  askedCents: int,        // what the customer typed
  fromCents: int,         // the total when they asked
  floorCents: int,        // the floor at that time
  askedAtMs: int,
  state: "waiting" | "yes" | "counter" | "best",
  answeredCents?: int,    // the new total for yes/counter
  answeredAtMs?: int,
  answeredByUid?: string
}
```

Never deleted. `estimateHistory` gets the change like any other price change.

## 3. Callables (functions/index.js, rules in functions/package_bargain.js)

- `askBetterPrice({requestId, cents, token?, askId?})`
  - The customer is authorised exactly as they are for choosing that price:
    the same auth/token checks as the choose/confirm callables for a single
    request or an ask child.
  - Returns `{ok: true, bargain}`.
- `answerBetterPrice({businessId, requestId, answer: "yes"|"counter"|"best",
  cents?})`
  - Staff who may send prices on that business, the same check as
    `sendPackageEstimate`.
  - Returns `{ok: true, bargain, totalCents}`.

## 4. Views

The customer views (`publicRequestView`, `askView` per offer) add:

- `bargain` (the object above, without `answeredByUid`);
- `bargainOpen` (boolean: may the customer ask now);
- `bargainFloorCents` (only when open);
- `bargainClosedReason` (`late` | `off` | `used` | `agreed` | `` — so the
  screen can say "Too late to bargain…");
- `bargainMaxPercent`.

The business console reads the request doc (`bargain`).

## 5. Telling people

- **Business:** at once, the existing "new request needs you" alert path
  (push to everyone who can answer, red waiting bar / waiting list count).
  Push words: "A customer asks for a better price: $900 instead of $1,000."
  / "Un client demande un meilleur prix : 900 $ au lieu de 1 000 $." (US
  money format in both, as elsewhere). The red bar counts a waiting
  bargain as a request waiting for an answer.
- **Customer:**
  - `yes`/`counter` change the total, so the existing changed-offer
    notifications fire (app push `ask_changed` + the hourly-capped prices
    WhatsApp).
  - `best` sends an app push only: "Dala Shipping says $1,000 is its best
    price. You can still choose it."
  - No new paid WhatsApp template.

## 6. Screens

- **Customer (web `package-ask-page.tsx` / `package-estimate-page.tsx`; app
  same screens):**
  - an "Ask for a better price" button under each unagreed price when
    `bargainOpen`;
  - a sheet with a money field "What price would work for you?", the line
    "Lowest you can ask: $X", and a Send button;
  - then the price card says "You asked for $900. Waiting for the business."
    and then the answer ("Was $1,000, now $900" / "This is their best
    price.").
- **Business (console request panel; app business request screen):**
  - a card on the request: "The customer asks for $900 (your price $1,000)";
  - three buttons: "Yes, $900" / "I can do $___" / "This is my best price".
- **Settings (console Request settings; app request settings):**
  - "Bargaining": on/off plus "Customers may ask for up to N% off"
    (drop-down 5, 10, 15, 20, 25, 30, 40, 50);
  - a launch notice in the console and the app: "Customers can now ask you
    for up to 10% off. Change it or switch it off here." It is dismissible,
    and remembered on the device.
- Every string is in English and French (web `french-dom.ts`; app both ARB
  files with @metadata).
- US dates.
- Pictures and few words; 44px taps; 16px padding.

## Change 2026-12-18 evening (owner): the limit is never shown to the customer

The owner: "we don't have to show this to the customer". The customer never
sees the business's percent, the floor, or "Lowest you can ask". They see the
price and type what they want.

- Server views for the CUSTOMER (request view, ask offers, `publicBargain`)
  drop `floorCents`, `bargainFloorCents` and `bargainMaxPercent`. The stored
  `bargain.floorCents` stays (server-only). Business/staff views may keep the
  business's own setting.
- A typed price below the floor: instant refusal `bargain_too_low` with
  `details: {triesLeft}` and NO floor. It does NOT use up the one ask.
  The request counts it: `bargainTooLowCount` (int, written in the same
  transaction, then the callable throws after commit).
- 3 too-low tries per business per request (`BARGAIN.MAX_TOO_LOW = 3`). After
  the 3rd, bargaining on that price is closed: `bargainState` gives
  `open:false, code:"bargain_no_tries", reason:"tries"`. The third refusal
  carries `triesLeft: 0`.
- Customer words (EN / FR):
  - too low, tries left: "That is too low for {business}. Try a higher price."
    / "C'est trop bas pour {business}. Essayez un prix plus haut."
    plus "{n} tries left" / "Encore {n} essais" (1: "1 try left" / "Encore 1 essai").
  - no tries left (reason tries): "That is too low for {business}. You can
    still choose their price of {price}." / "C'est trop bas pour {business}.
    Vous pouvez toujours choisir leur prix de {price}."
  - The ask sheet shows "Their price: $X" and the money box only: no
    "Lowest you can ask", no percent. Note under it: "You can ask {business}
    once. If they do not answer, their price stays and you can still choose it."
  - Client-side checks keep only: a number > 0 and below their price
    (`bargain_not_lower`). The floor check is server-only.
- Business side unchanged (alert, three answers, settings switch + percent).
