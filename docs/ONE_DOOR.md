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
  - `car_photo_required` (2026-12-17): a car with no photo, on a channel in
    `CAR_PHOTO_CHANNELS` (today `["web"]`). See "A car needs a photo" below.
  Each has an English message in `REQUEST_MESSAGES`; clients show their own.
- **A car needs a photo** (owner, 2026-12-17). A request for a car that did
  not exist ("a Ferrari") rang three businesses; year, make, model and
  "does it run" take ten seconds to invent. So each car carries at least one
  photo (up to 5), from the camera or the saved pictures: the seller's or the
  auction's picture counts, since many customers ship a car they are buying.
  The VIN stays optional (17 letters is too hard for most customers).
  - Website: `CarLine.photos`, a needed field on the car card
    (`carLineProblems` -> `car_photo_required`); the files upload at Send
    with every other piece's photos and travel as `photoPaths`.
  - Server: `cleanPieces` refuses a car with no `photoPaths` when the
    request's `channel` is in `CAR_PHOTO_CHANNELS`. The app's form cannot
    attach a car photo yet, so `"app"` is added there only once the store
    build that can is the minimum version; `"whatsapp"` makes no cars.
  - "Ask again" (`createPackageAsk` with a `previousAskId`) waives it
    (`carPhotoWaived`): that request was accepted when first sent, and its
    page has nowhere to add a photo.
  - The business's request card names each car ("2019 Toyota Camry · Runs:
    Yes · VIN ...", `carPieceLine`) and shows its photos before it is opened.
  - Packages do not get this rule: the barrel or box often does not exist
    yet when the customer asks for prices. Their guard is on the person (a
    new number confirmed on WhatsApp), still being designed on 2026-12-17.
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
"Send a package" settings) does **not** show as a *package* option. Cars-only access is now section 9. (Old reasoning:
because making such a business reachable needs more than an eligibility
tweak: a car-only request still has a hand-off (bring-in needs a location
and hours, collect needs a pickup plan), the business needs a request link
and its console Requests page opened, and the new-request ring goes to staff
who may never have set it up. Those businesses stay reachable through the old
transport flow.) No existing eligibility rule for other pieces was weakened.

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

## 5. Received: every car becomes its own car line

Received (`request_receive.js` `receivedPlan`, `index.js`
`receivePackageRequest`) splits the request into lines inside ONE
transaction:

- one **package line** for everything that is not a car (only when there is
  at least one such piece), and
- one **car line** per car piece: a normal waiting car line
  (`containerLineRecord` kind `car`, `containerId: ""`, `containerStatus:
  "waiting"`, shipMode sea) with `vinNumber`, `carYear` (string), `carMake`,
  `carModel`, the request's customer / sender / receiver / destination, the
  car's price (estimate, or what staff typed), `foundVia`, plus
  `requestPieceId`, `carRuns` and `carTransport` (lines have no notes field).
  A cars-only request makes only car lines. A collect fee on a cars-only
  request is added to the first car's price and stored as `pickupFeeCents`.

Rules:

- **VIN.** Each car needs a VIN of 6 to 17 characters (the counter rule).
  The customer's VIN prefills; staff type it when missing
  (`vin_required`). Two cars of one request with the same VIN:
  `vin_duplicate`. A VIN already waiting or on a container refuses the whole
  Received with `vin_already_loaded` (`details.pieceId`, `details.vin`).
- **Codes.** Every line gets its own tracking code and pickup code.
  The request keeps `lineId` / `trackingCode` = the package line, else the
  first car (older readers keep working) and adds `lineIds` and
  `receivedLines: [{lineId, trackingCode, kind, label, pieceIds}]`.
  The callable answers `lines` as well; the public request view has `lines`.
- **Money.** Pay now, counter money and card money are spread over the lines
  in order, each capped at its price (`payNow.linePayments` when more than
  one line). A refund takes the last lines back first
  (`lineCreditsAfterRefund`).
- **WhatsApp.** One "received" message per line, each with its own code.
  (Owner may prefer one combined message.)
- **Photos.** Request photos are copied per line (a car's own photos to its
  line); the photo wait in `runPackageRequestTimer` waits for all lines.
- **Points / insights.** Each line earns points on its own; the funnel counts
  a request delivered/paid only when ALL its lines are.
- **Guard.** `request_changed` if the lines or prices move between the
  pre-read and the transaction (retry opens it again).
- **Web.** The Received dialog has a Cars section (VIN + price per car), the
  pieces editor holds the other pieces and is hidden for a cars-only request;
  the labels dialog opens on every new line; the flash lists every code; the
  customer request page lists every code.

## 6. Words and alerts

- `describePieces` (new-request / reminder / ask alerts, WhatsApp variables
  `piecesEn`/`piecesFr`) names cars first: "1 car, 2 barrels" / "1 voiture,
  2 barils".
- The ask price-history signature counts a car as `car`.

## 7. The old flow

`createTransportRequest`, `listTransportBusinessOptions`, quotes, payments
and `transportRequests` are untouched in behaviour (only the three shared
availability helpers moved from `index.js` to `car_offer.js`, same logic).

## 9. Cars-only businesses (a business that never set up "Send a package")

A business that is approved, has `carTransport` enabled and an active
destination with car transport, but never turned on "Send a package", now
appears as an option **for cars only**:

- Option row (`package_requests.js` `carsOnlyOption`): `takesCars: true`,
  `carsOnly: true`, `bringIn: {available: true, locations, mainLocation}`,
  `collect: {available: false}`, no barrel price, sea only,
  `handoffToArrange: true` when it has no saved hours, `slug: ""` when it has
  no request link (a read never writes to a business document; links go by
  request token only).
- Who is listed: `listPackageRequestOptions` (all list and slug path) and
  `loadPackageRequestOption` pass `allowCarsOnly: true`; the WhatsApp Flow and
  the country waitlist do not (a cars-only row never reaches them). The scan
  of approved businesses is cached 60 s outside the emulator.
- Submitting: a non-car piece is refused with `packages_not_offered` ("This
  business ships cars only. Remove the other items or choose another
  business."). The `requests_off` precondition is skipped for these rows.
- Hand-off: bring-in at the main address with saved hours. With none, the
  request is created without day or time (`handoffToArrange: true`, also
  shown on the public view): "The business will contact you to arrange the
  hand-over".
- Alerts: owner + staff with the `transport` permission as well as the usual
  recipients (`requestAlertSections`); the ring follows the same rule.
  Answering a request still needs the `containers` section (callables,
  Firestore rules and the Requests step are unchanged), so a transport-only
  staff member gets the alert but cannot open Requests: follow-up.
- Website (`package-cars.ts`, `package-compare.ts`,
  `package-request-form.tsx`): a cars-only row shows only when the basket has
  a car; its card says "Ships cars only" when the basket also has packages
  and it is priced and sent the car alone (`piecesByBusiness` omits the rest);
  a single pick with packages in the basket is blocked with the one notice;
  the day/time step is skipped for `handoffToArrange`. French entries are in
  `french-dom.ts`.
- Console: Shipping > Requests already shows for a business offering
  `carTransport` with the `containers` permission; the "not taking requests"
  banner says cars still arrive.

## 8. Open questions

1. (Resolved: section 5.) 2. (Resolved: section 9.)
   Open: one combined WhatsApp "received" message instead of one per line?
3. Should `transport` (open/enclosed) and `runs` be shown on the staff
   estimate form? They are stored on the piece.
4. A car with a VIN already parked or loading: no duplicate check at request
   time; it is checked at Received (section 5).
5. WhatsApp Flow: add "Car" when the new Flow version is republished.
