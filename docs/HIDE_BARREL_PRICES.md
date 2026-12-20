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
- A basket with only barrels is a request the business prices, exactly like a
  box: no "known total", no pay-by-card before the business has answered.
- Prices the business SENT (estimate, receipts, tracking) always show.
- Items, boxes and per-pound prices are unchanged.

## Contract (installed apps must keep working)

Installed apps (1.0.46 and older) show the Barrel button only when
`barrelPriceCents` is a number. So hiding is by client capability:

- New clients send `hidesBarrelPrice: true` on every callable that lists
  options, checks, or submits a request. Without it the server answers and
  prices exactly as today.
- Every option always carries `takesBarrels: boolean` (true when it has a
  barrel price above $0 on an active country today). New clients offer the
  Barrel button from `takesBarrels`, falling back to `barrelPriceCents > 0`.
- Switch on AND capability sent: `barrelPriceCents: null`, and the submitted
  barrel piece is stored without a price snapshot (quoted). The server
  decides; a price sent by the client is never trusted.
- `shipsBySea` is computed BEFORE the price is removed.
- WhatsApp flow: server side, follows the switch; barrel stays offered.
- Public read of `destinationCountries` is unchanged (legacy screens need it);
  no new customer screen may print `barrelShippingPrice` when hidden.

## The business

- Sees and edits its own barrel price as before.
- Pricing a request with a quoted barrel: the price box starts filled with its
  own barrel price for that country (per piece x how many, as the row asks),
  editable, with "Your usual price". Nothing is sent until it presses Send.

## Tests

Switch off = byte-for-byte today's answers. Switch on with and without the
capability. Submit cannot smuggle a price. Barrel button with price hidden.
EN + FR.
