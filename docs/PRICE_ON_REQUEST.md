# A country with no fixed price ("price on request")

Owner, 12/07/2026: approve Keetah Wayz so she shows for Air on WhatsApp.
She has no rates yet. Every way to switch a country on (admin console,
business console, Firestore rules, `updateDestinationCoverage`) required a
barrel fee above $0, so a business without a price could never appear.

## Rule

- A destination can be active for barrel/packages with `barrelShippingPrice: 0`.
  $0 means **the business quotes each request**.
- Customers see it in the request form and the WhatsApp form. Without a price
  list route the item shows "The business quotes it", and the request waits
  for the business's price (price clarity: quoted, not known).
- **Card barrel booking still needs a real fee.** `barrelDestinationAvailable`
  (server) and the web/app booking pickers filter `barrelShippingPrice > 0`,
  so nothing is ever charged at $0.
- Freight-per-kg rates keep their "above 0 when on" rule (freight is retired;
  packages are priced by the price list).

## Where

| Layer | File |
| --- | --- |
| Web check (admin + business consoles) | `admin_web/src/lib/destination-pricing.ts` |
| Server | `updateDestinationCoverage` in `my_flutter_app/functions/index.js` |
| Rules | `validDestinationServiceRates` in `my_flutter_app/firestore.rules` |
| App | `activeDestinationsNeedFee` still blocks $0 in the app until the next store build changes it |

## Tests

`admin_web/src/lib/destination-pricing.test.ts` ($0 allowed, NaN refused);
`my_flutter_app/functions/test/firestore-rules.test.js` (barrel_zero succeeds).
