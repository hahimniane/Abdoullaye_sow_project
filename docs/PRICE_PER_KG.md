# Price per kg — contract

Owner, 2026-12-21: "the company should be able to tell them how much to charge
per kg, and if there's a discount for more kilos", whether or not the customer
knows the weight. Approved drawing: 5 phone screens (company price, weight not
known / known; customer's prices; weighing; "Your bag was weighed").

## Rules

- **Air requests only**, for the pieces the scale prices: not a car, not a
  piece the price list already priced, not a piece that is only electronics.
- The company gives a price per kg and, if it wants, a lower price from N kg.
- **Never more than the lower price would cost at its first kilo.** $12, and
  $10 from 20 kg: 19 kg costs $200, not $228. `costCents` is the only place
  that computes it (server `package_per_kg.js`, web `lib/package-per-kg.ts`,
  same fixture `test/fixtures/per-kg-cases.json`).
- Each kind of electronics gets its own fixed price beside it (owner
  2026-12-21, R-3DXQF: a phone and a tablet do not cost the same): `perKg.devices`
  `[{pieceId, id, quantity, cents}]`, the price for all of that kind.
  `devicesCents` stays their sum. A client that sends only `devicesCents` is
  accepted and the price reads "Phone or device".
- The customer's weight stays optional from the USA. Pounds become kilos.
- The price is never final before the scale: no Pay now, no bargaining on a
  total, no "send less".

## Data: `estimate.perKg`

`{cents, lower: {fromTenths, cents} | null, tenths | null, weighedIds,
deviceIds, devicesCents}` (weights in tenths of a kilo). `tenths` null = the
customer did not give the weight. Then `estimate.totalCents` is **the total if
it is 10 kg** (so companies can be ranked), the weighed rows have `cents: null,
byWeight: true`, and no screen may show the total as a price: use the
price-per-kg words. Known weight: rows carry their share, the total is for the
weight the customer gave.

## Clients that do not know it

Views get `perKg` always. A client that does not send `perKgAware: true` gets
the words in the note ("$12 per kg. From 20 kg: $10 per kg. The total shown is
for 10 kg.") and its weighed lines read "In the total". An older staff app
finds no prefilled price for the weighed pieces, so staff must type one.

## Callables (no new function)

- `sendPackageEstimate` takes `perKg: {cents, lower?: {fromTenths, cents},
  devicesCents?, remember?}`; `pieces` then only prices the pieces that are
  neither weighed nor electronics.
- `startPackageEstimate` returns `perKgPrice` (last remembered for that
  direction and country, server-only collection `packagePerKgPrices`).
- `receivePackageRequest` takes `scaleTenths` and `scalePhotoPath` (one of
  `photoPaths`). The request keeps `weighed` `{tenths, kgCents, rateCents,
  lowerUsed, devicesCents, totalCents, photoPath, atMs}`.
- `getPackageRequestByToken {token, action: "scale_photo"}` returns that
  photo to the customer holding the link.
