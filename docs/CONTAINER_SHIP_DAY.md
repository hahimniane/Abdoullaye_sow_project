# Container shipped date and mattresses

Owner request (2026-12-04). Before a container is shipped, businesses put
mattresses in it to protect the cars. When they mark it shipped we ask how many
King and Queen mattresses went in. Those counts show at the top of the
container's list, followed by the cars. The person marking it shipped also
picks the date it shipped.

## Decisions

- **Mattresses are the business's own packing.** Each container gets two
  counts, King and Queen, and the numbers change from container to container
  (for example 10 king and 15 queen). Mattresses have no customer, no price
  and no WhatsApp message. They never count as a customer line, a charge or a
  piece.
- **Mark shipped opens a form** with the shipped date, Kings and Queens.
  - The shipped date defaults to today (the New York day). It cannot be a
    future day and cannot be more than 366 days back.
  - Each count is a whole number from 0 to 999 and starts at 0.
- **Flights (air)** ask for the date only. Mattresses are always 0/0 there.
- **List order** on screen and on the printed loading list:
  1. Mattress rows
  2. Cars
  3. Everything else, in its usual order
- **Corrections after shipping:** Edit on a shipped container changes the date
  and the counts. While the container is still loading, a shipped date is
  refused (`ship_day_not_shipped`).

## One rule, three copies

| Where | File |
| --- | --- |
| Server | `my_flutter_app/functions/container_ship.js` |
| Website | `admin_web/src/lib/container-ship.ts` |
| App | `my_flutter_app/lib/services/container_ship.dart` |

All three run the shared cases in
`my_flutter_app/functions/test/fixtures/container-ship-cases.json`. Change the
rule in all three files and in the fixture together.

`shipRequest({shippedOn, mattresses}, {todayKey, air})` returns either
`{ok, dayKey, isToday, mattresses}` or `{ok: false, reason}`. The reasons are:

| Reason | Message |
| --- | --- |
| `ship_day_invalid` | Pick the day it was shipped. |
| `ship_day_future` | The shipped date cannot be after today. |
| `ship_day_too_early` | The shipped date cannot be more than a year ago. |
| `ship_day_not_shipped` | Mark it shipped first; the shipped date can be changed after that. |
| `mattress_count_invalid` | Enter the king and queen mattresses as whole numbers from 0 to 999. |

## Storage (container document)

- `sailedAt`
  - Today: the server timestamp, as before.
  - A past day that was picked: 16:00 UTC on that day. That moment falls on the
    same calendar day across the Americas and West Africa.
- `sailedOnDayKey`: `YYYY-MM-DD`. Screens prefer this over `sailedAt`.
- `mattresses: {king, queen}`: always written on mark shipped. A flight gets
  `{0, 0}`.

## Server behavior

- `setContainerStatus` (shipped) checks `data.shippedOn` and `data.mattresses`.
  App builds from before this change send neither, so the server uses today
  and 0/0. A repeated "shipped" call is a no-op.
- `updateContainer` accepts `changes.shippedOn` and `changes.mattresses`. It
  writes only values that changed. The audit line reads "Changed shipped date,
  mattresses".
- History on mark shipped: "Shipped with 4 lines, sailed Nov 28, 2026,
  mattresses 10 king 15 queen" (the date month-first; the sailed part only when
  it was not today). The app and the console show it in French from the shared
  audit translator (`audit-summary-cases.json`).
- Monthly volume rollups recompute from `sailedAt` on every container write,
  so moving the date moves the container to the right month.
- The printed loading list (`container_document.js`) prints the mattress rows
  first, then the cars, then everything else.

## Tests

- Server
  - `test/container-ship.test.js`
  - `test/container-document.test.js` (mattress rows and order)
  - `test/container-callables.test.js`, "the shipped date and the
    mattresses" (emulator)
- Website
  - `src/lib/container-ship.test.ts`
  - `src/lib/container-loading-lists.test.ts` (cars first)
- App
  - `test/container_ship_test.dart`
