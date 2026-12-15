# One door: a car is a piece of a package request

Status: server built 2026-12-15 on `feature/one-door` (not deployed). The
website builds against the contract below. Code: `my_flutter_app/functions/`
`car_offer.js` (who takes cars), `package_requests.js` (the piece, the
words), `request_receive.js` (Received), `package_asks.js` (ask views).
Tests: `functions/test/one-door.test.js`.

A customer sends one request: where is it going, what (barrel, boxes, car,
several), which companies and prices. One request, one code. The old
transport flow (`transportRequests`, `createTransportRequest`, quotes,
Stripe) is **unchanged** and keeps serving every existing request.

## 1. The car piece

```
{ kind: "car",
  car: { year: int 1950..(current UTC year + 1),
         make: string 1-40, model: string 1-40, runs: boolean,
         vin?: 17 chars A-HJ-NPR-Z0-9 (trimmed, uppercased),
         transport?: "open" | "enclosed" },
  photoPaths?: [...] }          // as any piece
```

- `year` may also be sent as four digits in a string ("2019"); it is stored
  as an integer. `runs` must be a real boolean. `vin` / `transport` may be
  absent, `null` or `""` (stored without them). Spaces inside make/model
  collapse to one.
- Stored piece: `{id, kind: "car", description: "<year> <make> <model>",
  sizeIn: null, photoPaths, estimateCents: null, car: {...}}`. The client's
  `description`, `sizeIn`, `price`, `priceItemId`, `categoryId`, `weightLb`,
  `quantity` are ignored for a car. There is never a `price` or `listCents`.
- A car is always price-on-request. The business prices it with the normal
  `sendPackageEstimate` (an estimate must give every piece a price, so the
  car gets one; `free: true` or "one total" work as for any piece).
- Up to 3 cars per request (the 20-piece cap still applies). A request may
  be cars only.
- Refusals (`HttpsError` `invalid-argument`, `details.reason` is the first of
  `details.reasons`):
  - `car_invalid`: the car object is missing or a field is bad.
  - `car_not_offered`: the request has a car and the business does not take
    cars to that country.
  - `too_many_cars`: more than 3 cars.
  Each has an English message in `REQUEST_MESSAGES`; clients show their own.
- Counts on the request: `pieceCount`, `barrelPieces`, `carPieces` (new),
  `packagePieces` (now excludes cars).
- The customer's `/e/<token>` page and the ask page get the car on each
  piece: `pieces[i].car = {year, make, model, runs, vin, transport}`
  (`vin`/`transport` are `""` when not given).

## 2. Who takes cars

A business takes cars to a country when it is **approved**, its
`enabledServices` includes `carTransport` (a business that never chose its
services has the default list, which includes it), and that destination
country doc is **active with car transport available** (the per-service map
`serviceAvailability.carTransport` when present, else `isActive` +
`carTransportAvailable`). This is one function, `car_offer.takesCars`, and
the old marketplace now calls the same pieces (`businessHasCarService`,
`carTransportDestinationAvailable`) from `listTransportBusinessOptions` and
`eligibleTransportProviders`, so the two flows cannot drift.

### Where the form reads it

Callable **`listPackageRequestOptions`**, field **`options[i].takesCars`**
(boolean, one per business x country row). It is present in both answers:
the all-businesses list (`{business: null, askEnabled, options}`) and the
single-business list by `slug` (`{askEnabled, business, options}`). The
multi-business ask uses the same rows (the ask form picks businesses from
this list); `getPackageAsk` shows only the businesses already asked, so it
needs no flag. The WhatsApp form loads the same rows and ignores the field.
No other callable lists request options.

### Who is NOT offered (decision 3)

`takesCars` lives on the existing package-request option rows, so a car can
only be sent to a business that already appears there: approved, requests
switched on (`packageRequestSettings.acceptRequests`), a request link
(`requestSlug`), the destination active, and at least one of drop-off hours
or pickup. An approved `carTransport` business that is missing any of those
(for example one that only uses the old marketplace and never opened the
"Send a package" settings) does **not** show as a car option. Not changed,
because making such a business reachable needs more than an eligibility
tweak: a car-only request still has a hand-off (bring-in needs a location
and hours, collect needs a pickup plan), the business needs a request link
and its console Requests page opened, and the new-request ring goes to staff
who may never have set it up. Those businesses stay reachable through the old
transport flow. No existing eligibility rule for other pieces was weakened.

## 3. Submitting

- Single request (`submitPackageRequest`, `ask` absent): a car piece to a
  business whose option has `takesCars: false` is refused `car_not_offered`
  (barrels/boxes alone to the same business still go).
- Multi-business ask (`ask: true`, `piecesByBusiness`): each business is
  checked on its own pieces. The client must put the car only in the lists of
  businesses with `takesCars: true`; a car in the list of a business that
  does not take cars refuses the whole ask `car_not_offered`. A business with
  no option for the country at all is skipped, as before (`skipped`).
- Cars-only and mixed requests work in both. Because a car has no list
  price, a request with a car never gets an automatic estimate: it opens as
  `new` (waiting for the business's price) and the business is alerted.
- The WhatsApp Flow (`whatsapp_package_flow.js`) is **not** changed; it sends
  no cars and its submissions validate as before (suite passes).

## 4. Prices

- A car is an unpriced "ask me" piece until the business prices it: no
  per-pound, box-size, barrel or list path can price it; `repricePieces`
  leaves it alone; `priceBasket` counts it unpriced (`allPriced: false`).
- Package price required (`PACKAGE_PRICE_REQUIRED.md`) and "one price for
  the whole package": the car takes part in the estimate like any piece (its
  share of one total, or its own price; `free` for $0).

## 5. Received: a car becomes a waiting-package piece

A container line is either one car (`kind: "car"`, VIN fields) or pieces
(`kind` barrel/box/other); `line_pieces.js` never writes a car as a piece and
Received writes one line. So a car on a received request becomes an `other`
piece described `"<year> <make> <model> · VIN <vin> · not running"` (VIN and
"not running" only when they apply), priced at its estimate, like any other
piece. Staff may edit it at Received; asking for `kind: "car"` there is
turned into `other` rather than refused. The line then travels like any
waiting package (labels, containers, volume count it as a package piece).
It is **not** a car line (no VIN field, not in the car "already on a
container" VIN check, `carPieces` 0).

## 6. Words and alerts

- `describePieces` (new-request / reminder / ask alerts, WhatsApp variables
  `piecesEn`/`piecesFr`) names cars first: "1 car, 2 barrels" / "1 voiture,
  2 barils".
- The ask price-history signature counts a car as `car`.

## 7. The old flow

`createTransportRequest`, `listTransportBusinessOptions`, quotes, payments
and `transportRequests` are untouched in behaviour (only the three shared
availability helpers moved from `index.js` to `car_offer.js`, same logic).

## 8. Open questions

1. Should Received create a real car line (VIN, kind `car`) for a car piece,
   splitting the request into several lines? Today it is a described piece.
2. Make car-only businesses (no price list, requests off) reachable? See §2.
3. Should `transport` (open/enclosed) and `runs` be shown on the staff
   estimate form? They are stored on the piece.
4. A car with a VIN already parked or loading: no duplicate check at request
   time (only at Received into a container, as a piece it is not checked).
5. WhatsApp Flow: add "Car" when the new Flow version is republished.
