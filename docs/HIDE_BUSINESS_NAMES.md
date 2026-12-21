# Companies hidden until they answer

Owner, 12/20/2026 (screenshot of step 5 showing "KEETAH WAYZ LLC"): "I want
the companies to be hidden. Only the ones that answer afterwards will be shown
to the customer." Approved the same morning, with automatic answers.
Builds on docs/ASK_BUSINESSES.md and docs/HIDE_BARREL_PRICES.md.

## Rules

1. Before Send, no company name, logo, area, address, rating, price or COUNT,
   with one company or many. The compare / tick step is gone for a customer who
   did not come through a company's own link.
2. The request is always an ask, sent to every company that can take it (the
   rules that make a row sendable today: country, sea/air, hand-off, cars,
   hours, accepting). Minimum 1 company (was 2). The server chooses the
   companies: new clients send `askAll: true` and no business ids; a list from
   an older client still works exactly as today.
3. Day, time and drop-off address come after the customer accepts a price (as
   asks do today).
4. After Send, the customer sees only companies that ANSWERED WITH A PRICE
   (name, rating, area, price). Never who was asked, who is silent, who said
   no, or how many. This is enforced in the server's answer (`askView` omits
   the others and the counts for such an ask), not only on screen. A question
   from a company shows as "A company asks" until it has sent a price.
   WhatsApp / push / email texts of such an ask carry no count either
   ("3 of 5 businesses answered" is not allowed).
5. Automatic answer: a company whose saved prices cover the whole request
   (barrel price included, even while barrel prices are hidden before Send)
   answers at once, with its name. Nothing new to switch on. Part covered =
   the company finishes it. So at submission the server keeps pricing from the
   company's own saved prices; HIDE_BARREL_PRICES.md's "stored without a price
   snapshot" is REPLACED by this line. A customer is never confirmed on a price
   they did not see and accept.
6. A company's own link / QR keeps its name and stays a request to that one
   company. With barrel prices hidden, the barrel price comes right after Send
   and the customer accepts it.
7. Nobody answered after 1 hour (9 PM-8 AM waits for 8 AM): push to Laawol's
   admins, once per ask, with
   the code, country and sea/air, and the ask listed in the admin console.
   Use the existing hourly/minute sweep and the existing waiting-requests
   alerts (docs/WAITING_REQUESTS.md): no new function export. Not for test
   businesses.
8. Nobody can take it: today's "We're working on it" screen.

9. A customer WITH AN ACCOUNT sees the companies before Send and chooses who
   gets the request (owner, 12/20/2026: "give customers that already have an
   account with us to see list of companies before sending a request and gets
   to choose which companies to send the request to"). So rules 1-4 are for
   guests only. The compare / tick step is docs/ASK_BUSINESSES.md's as it is:
   every company that is not slow starts ticked. Barrel prices stay hidden for
   everyone while that switch is on. "Account" = signed in and not an anonymous
   session; on WhatsApp, a number that has an account (looked up once per
   form). The SERVER decides, from who is signed in: a client sends the same
   `hidesBusinessNames: true` and follows `namesHidden` in the answer. A client
   that keeps the answer on the device keeps the two apart and asks again when
   someone signs in or out. On a guest's last step: "Have an account? Sign in
   to choose the companies."

## Words (simple; the French is the owner's customers' first language)

- On the last step, instead of the companies: "Laawol sends your request to
  approved shipping companies. They answer with a price. You see their name
  with their price." / « Laawol envoie votre demande à des entreprises
  d'envoi approuvées. Elles répondent avec un prix. Vous voyez leur nom avec
  leur prix. »
- Waiting page: "We are asking for your prices. You will get a WhatsApp
  message as soon as one arrives." (app: notification) and the French twin.
- No promise of a time, no number of companies.

## Switch and old apps

- Same admin doc: `platformConfig/packagePricing.businessNamesHidden`
  (missing = off = today). Its own button, in the same card as barrel prices.
- The server tells clients in `listPackageRequestOptions`:
  `namesHidden: true`. A client that sent `hidesBusinessNames: true` gets
  options WITHOUT names, phones, logos, addresses, ids it does not need and
  without a way to count companies: merge what the form needs (sendable
  kinds, countries, modes, hand-offs, catalog, takesCars, takesBarrels).
  Installed apps do not send it and keep working as today.
- WhatsApp form: server side, follows the switch; no names, asks all.

## What a client sends and reads (as built, 12/20/2026)

1. `listPackageRequestOptions {hidesBarrelPrice: true, hidesBusinessNames: true}`.
   With `namesHidden: true` in the answer, `business` is null and every option
   names nobody: one row per country, Sea or Air, and bring in or collect (and
   separate `carsOnly: true` rows). Read `country`, `shipsBySea`, `shipsByAir`,
   `bringIn.available`, `collect.available`, `takesBarrels`, `takesCars` (never
   true on an air row) and `routes.<mode>.items` (`id`, `label`, `categoryId`,
   `includedLb`; `priceCents` is null) and `routes.<mode>.weightCategories`.
2. `submitPackageRequest {ask: true, askAll: true, pieces: [...], ...}`: the
   ask's other fields as today, without `businessIds` or `piecesByBusiness`.
   An item of the list goes as `{priceItemId: <item id>, label, quantity}`.
   Photos are uploaded to `packageRequestPhotos/all/<uid>/`. The answer has
   `namesHidden: true` and no `count`. Refusals: `ask_nobody` (nobody takes it),
   `pickup_out_of_area` (nobody picks up there).
3. `getPackageRequestByToken {askToken}`: `ask.namesHidden: true`, no `count`,
   no `answeredCount`. `offers` holds only companies with a price, and
   `anonymous: true` ones (blank `businessId` and `businessName`) that only
   asked something. `leftOut: "cars" | "packages"` on an offer: its price does
   not cover that part.
4. The stored `packageAsks` document says nothing either: `businessIds` and
   `children` are empty and `count` is 0.
