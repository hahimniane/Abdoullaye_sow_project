# Admin dashboard (the Today tab)

Owner, 2026-12-20: "let's make the admin dashboard very rich", then, on the
drawing (Claude Design canvas "Laawol admin dashboard"): "Build a
sophisticated one and very complete."

The dashboard sits at the top of **Admin > Today** for **super admins**. Other
admin roles keep the page they had. Everything the old page showed stays
(queue, network health, service load, open by status, the three charts).

Rules:

- Real numbers only. Something Laawol cannot measure yet is left out, never
  guessed.
- "Requests" and "accounts" mean what **customers** did themselves. Packages
  and accounts saved by companies are counted apart.
- Test records are left out everywhere (`testSets`, `namedTest`).
- **Two sources, never one number** (owner, 2026-12-20: "data that came
  through laawol requests to be different from things that were added by the
  business"). `asked…`: packages that began as a customer's request (the
  line keeps its `requestId`, a split half too); `saved…`: the company typed
  them in. The two add up to `packages`, `billedCents`, `paidCents`.
  Accounts: `accounts` the customer made, `accountsAdded` a company did,
  `accountsNamed` a receiver another customer named. Shown side by side in
  "Where it comes from", and stacked apart in the day-by-day chart.
- One ask to several companies is one request (`buildRequests`).
- Days are New York days.

## Server: `getAdminOverview {view: "dashboard", days, refresh}`

No new function (the CPU budget is full): an extra `view` on
`getAdminOverview`. Without `view`, the answer is unchanged. `days` is 7, 30
(default) or 90. Super admins only. Cached 5 minutes per `days` with the
existing `consoleSummaryCache` helper; `refresh: true` is honoured as the
other totals do. Pure math in `functions/admin_dashboard.js` (unit-tested);
reads in `console_totals.js`, bounded and paged.

Window: from the start of the New York day `days - 1` days ago until now.
Compared with the window of the same length just before, **ended at the same
time of day**, so a morning is never compared with a full day.

```
{
  days, fromMs, toMs, prevFromMs, prevToMs, computedAtMs,
  complete,                       // false when a read hit its limit
  kpis: {                         // each {value, prev}
    requests, people,             // requests sent; different customers
    priced, accepted,             // of the requests sent in the window
    dealsCents,                   // accepted prices, same requests
    accounts, accountsAdded,      // made by customers / made by companies
    accountsNamed,                // receivers a customer named
    packages, billedCents, paidCents, // containerLines created in window
    askedPackages, askedBilledCents, askedPaidCents, // began as a request
    savedPackages, savedBilledCents, savedPaidCents, // typed by a company
    downloads                     // both stores, days that are known
  },
  today: {                        // {value, prev}: prev = yesterday to the
    requests, accounts, packages, billedCents  // same time
  },
  series: [{day: "2026-12-20", requests, accepted, accounts, packages,
    billedCents, paidCents, apple, google}],   // one per day, oldest first;
                                  // apple/google null = not published yet;
                                  // accepted on the day it was accepted
  funnel: {sent, priced, accepted, received},  // of requests in the window
  speed: {medianMinutes, answered, automatic, withinHourPct}, // null median
                                  // when nobody answered by hand
  companies: [{businessId, name, status, asked, answered, waiting, declined,
    replied, accepted, automatic, medianMinutes, packages, billedCents, paidCents,
    unpaidCents}],                // approved ones always listed; unpaidCents =
                                  // closed months owed to Laawol, null when
                                  // not read. Sorted billedCents, then asked
  routes: [{countryId, countryName, requests, packages, billedCents}],
  mix: {
    ship: {sea, air}, kinds: {barrel, box, car, other}, // requests holding
    language: {fr, en, unknown}, channel: {web, app, whatsapp, other}
  },
  whenSent: {days: 90, cells: [[24 numbers] x 7], total}, // Sunday first
  lost: {total, byStatus: {declined, customerDeclined, cancelled, expired},
    byReason: [{reason, count}]},
  repeat: {windowDays: 90, customers, repeatCustomers, sharePct},
  downloads: {apple, google, allTime: {apple, google},
    throughApple, throughGoogle}, // days "YYYY-MM-DD" or ""
  waitlist: [{countryId, countryName, count}],  // most people first, max 12
  bills: {unpaidCents, byBusiness: [{businessId, name, unpaidCents}]},
  activity: [{id, atMs, kind, name, businessName, countryId, countryName,
    cents, count, what: [pieces], requestId}]   // newest 40
}
```

Activity kinds: `request_sent`, `price_sent`, `accepted`, `refused` (the
company said no), `customer_refused`, `account` (made by the customer),
`packages` (one line per company per day, `count`), `application`,
`waitlist`. Unused fields are "" / 0 / [].

How the figures are decided (`functions/admin_dashboard.js`):

- `days` other than 7, 30 or 90 answers the 30 days; read `days` back.
- **Accepted** is a price the customer accepted and that still stands: a deal
  called off later is not one. The window before counts only what was priced
  or accepted by its own end.
- **A package split over two containers** is one package; its money stays on
  the day it came in.
- **Paid** is what was paid so far on the window's packages. The console shows
  no comparison: older packages have had longer to be paid.
- `replied` counts a request once, even when its price was taken back.
- **Accounts** follow the People page (`people_origin.js`). A receiver named
  by another customer is in neither `accounts` nor `accountsAdded`.
- **Downloads** are first-time downloads. `kpis.downloads.prev` covers only
  the days whose counterpart is already published (never 5 days against 7).
- **Companies**: approved ones, and any other that was asked, saved a package
  or owes Laawol in the window. `medianMinutes` is null when the company
  answered nothing by hand. When the bills could not be read, `unpaidCents`
  and `bills.unpaidCents` are null.
- **Lost** requests are those that ended in the window, whenever they were
  sent.
- **Waiting list**: people already told "we ship there now" are left out.
- **Activity** goes no further back than the window before. A price the server
  sent at once is not told (`price_sent` is a person's answer), nor are the
  companies closed because the customer chose another. `request_sent` carries
  the company's name when one was asked, else `count` = how many. `what`
  holds light pieces: `kind`, `description`, `boxSize`, `price.quantity`,
  `car {year, make, model}`.
- Phone numbers typed inside names, reasons or descriptions are taken out.
- `mix.found`: the customer found the company on Laawol, or came by the
  company's own link (`foundVia`); older requests did not say.
- `downloads.countries` `[{code, apple, google, allTime}]`, null until the
  stores' country figures were read once; `downloads.noCountry {period,
  allTime}` is what no store placed (docs/APP_DOWNLOADS.md).
- `complete: false` also when a side read failed (its part is empty); such an
  answer is not cached.

## Server: `requestMessages {action: "adminRemind", requestId}`

Super admins only. Pushes "A customer is waiting for your price" (the
`waiting_1h` words) to the owner and staff of every company of that request
(every company of the ask) that still has to answer (`businessWaitsForPhoto`
respected). Not rung. Once an hour per request
(`reminders.adminRemindAt` on each reminded row), never 9 PM to 8 AM in the
company's time zone (the same quiet hours as the automatic reminders).
Written to the admin audit log.

Answer: `{success: true, reminded: [{businessId, businessName, people}],
skipped: [{businessId, businessName, why: "quiet" | "recent" | "answered" |
"photo" | "nobody"}]}`.

"answered" also means closed or out of time: the company can no longer send a
first price. "nobody": no one who may answer has a phone that gets our alerts
(alerts off, or never signed in on the app), so nothing is sent and the admin
calls. `people` counts those who do. The stamp is taken back when the push
reached nobody, so the button can be pressed again.

## Console

`lib/admin-dashboard.ts` (pure: parsing, words, chart geometry, tested),
`components/dashboard/*`. Latest requests come from
`requestMessages {action: "adminRequests"}` (names and numbers), live
WhatsApp counters from `useLaawolWaiting`.
