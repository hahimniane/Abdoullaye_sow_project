# Barrel prices hidden from customers

Owner, 12/20/2026: "hide the prices for barrels. Let people send the request
like any other box. Give the admin an option to hide it or make it open."

## Switch

- `platformConfig/packagePricing` `{barrelPricesHidden: boolean, updatedAt,
  updatedBy}`. Missing = shown (today's behavior). Super admin only.
- One switch for all businesses, so no business shows a price beside one that
  hides it. Admin console, Settings: "Barrel prices" with the state and one
  button ("Hide barrel prices" / "Show barrel prices"), with a confirm.

## What a customer sees when hidden

- The Barrel button stays, for every business that has it today. No barrel
  price anywhere before the business answers: form, compare cards, summary,
  sent page, request page, WhatsApp flow. The existing words for a piece
  without a price are used ("The business quotes it").
- The price comes right after Send (HIDE_BUSINESS_NAMES.md rule 5): the server
  prices the request from the company's own saved prices, barrel price
  included. On a request to one business the customer then accepts the price
  (`estimate_sent`); it is never confirmed for them. No "known total" and no
  pay-by-card before Send.
- Prices the business SENT (estimate, receipts, tracking) always show.
- Items, boxes and per-pound prices are unchanged.

## Contract (installed apps must keep working)

Installed apps (1.0.46 and older) show the Barrel button only when
`barrelPriceCents` is a number. So hiding is by client capability:

- New clients send `hidesBarrelPrice: true` when they list the options
  (`listPackageRequestOptions`) and when they submit to ONE business
  (`submitPackageRequest`). Without it the server answers and prices exactly
  as today. Asks need no flag: the customer always chooses a price they see.
- A new client that showed a barrel WITHOUT its price also sends
  `barrelPriceUnseen: true` with the submission, so a form opened before the
  switch changed back is not confirmed on a price nobody saw.
- Every option always carries `takesBarrels: boolean` (true when it has a
  barrel price above $0 on an active country today). New clients offer the
  Barrel button from `takesBarrels`, falling back to `barrelPriceCents > 0`.
- Switch on AND capability sent: `barrelPriceCents: null` in the options. The
  submitted barrel is priced by the server from the saved price, with its
  snapshot, and the request answers `status: "estimate_sent"` with
  `totalCents` instead of `confirmed`. A price sent by the client is never
  trusted.
- `shipsBySea` is computed BEFORE the price is removed.
- WhatsApp flow: server side, follows the switch; barrel stays offered.
- Public read of `destinationCountries` is unchanged (legacy screens need it);
  no new customer screen may print `barrelShippingPrice` when hidden.

## The business

- Sees and edits its own barrel price as before.
- A barrel keeps the list price in the request ("From your price list"), so a
  request with other things to price opens with the barrel already filled in.

## Tests

Switch off = byte-for-byte today's answers. Switch on with and without the
capability. Submit cannot smuggle a price. Barrel button with price hidden.
EN + FR.

## Public pages (2026-12-20)

The Google pages, the Services page, the home questions and the chat bubble show no
shipping price and never promise one before the request. `public_site/seo-routes.mjs`
holds no number; `deploy/test/seo-pages.test.mjs` fails if one comes back.
