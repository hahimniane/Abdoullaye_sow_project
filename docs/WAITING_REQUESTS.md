# Waiting requests: keep the business reminded

Decided by the owner on 2026-12-06. A request that waits for a business's
price loses Laawol the customer, so the business is reminded until it
answers.

## What counts as waiting

- A package request with `status == "new"`: no price sent yet. This includes
  a price comparison ("ask") still open.
- A request waiting on the customer (`estimate_sent`, a business question to
  the customer) never counts. Customers do not send questions to the
  business; questions only go from the business to the customer.
- **A photo the business asked for** (owner, 12/16/2026: Nensona asked at
  1:45 PM and was still told "1 customer is waiting for your price"). While
  `photoAsk` is open and the business made it (`source` is not `customer`),
  the request waits on the customer: no pop-up, no red bar, no 1 h or 4 h
  push, not on Laawol's "Waiting too long". The request list still shows it
  with "Waiting for photo".
  - When the photo comes (`photoAsk.doneAtMs`), it waits for the business
    again and the wait counts **from the photo's arrival**: "Waiting 2 h",
    and new 1 h and 4 h pushes from then (one sent before the ask does not
    use up the one after).
  - The customer's own "Send now, add the photo later" (`source: customer`)
    holds nothing back: it counts from the request's arrival, as before.
  - A price comparison's "2 hours left" push is still sent: that deadline is
    real with or without the photo.
  - A customer who never sends the photo: they get the photo reminders, and
    the business still gets the 3-day alert before the request expires.
  - One rule, three places: `businessWaitsForPhoto` + `waitingSinceMs` in
    `package_requests.js`, `isWaitingForBusiness` in
    `admin_web/src/lib/waiting-requests.ts`, `waitingForBusiness` in the
    app's `lib/services/waiting_requests.dart`.

## 1. Business console (website)

Shown to the owner and to staff with the requests (containers) permission.
Parking-only staff and Laawol previews never see it.

- **Pop-up** on every open or reload while anything is waiting. It shows:
  - "N customers are waiting for your price" and the oldest wait.
  - Up to 6 requests, oldest first, each with name, items, code, the wait,
    and for a price comparison a "Comparing prices" tag and the time left.
  - The line: Customers see "Often slow to answer" when requests go
    unanswered.
  - **Answer now** opens the oldest request: the price window for a plain
    request, or the comparison card for an ask. Tapping a row opens that
    one.
  - **Later** hides it until the next reload, or until a request arrives
    that was not there when Later was pressed. Kept in memory only.
- **Red bar** at the top of every page while anything is waiting, with Answer
  now. It cannot be closed.
- Live: the list follows Firestore (`usePackageRequestsWaiting`, status ==
  "new"). The times refresh every minute.

Code:

- `admin_web/src/lib/waiting-requests.ts` (pure, tested).
- `admin_web/src/components/business/waiting-requests.tsx`.
- Mounted in `business-console.tsx`.

## 2. Push reminders

Sent to the owner and staff with the requests permission. Push only, no
WhatsApp. They use the business-activity preference.

- 1 hour after the request arrives (`waiting_1h`).
- 4 hours after it arrives (`waiting_4h`).
- 2 hours before a price comparison ends (`ask_ending`).
- Each one is sent once: stamped in `reminders.staff1hAt`,
  `reminders.staff4hAt` and `reminders.staffAskEndingAt`.
- **Quiet hours** 9 PM–8 AM in the business's time zone. A reminder due at
  night moves to 8 AM. The rule is checked again at send time: a reminder
  found overdue at night (say 11:45 PM) also waits for 8 AM, and a comparison
  reminder is dropped when 8 AM would already be past the comparison's end.
- **Live:** server 12:36 AM and website 12:41 AM on 12/07/2026 (d312e715).
  The app's red bar and pop-up ship in the next store build.
  - The comparison reminder moves to 8:45 PM the evening before when 8 AM
    would be after the comparison ends.
  - A 1 h or 4 h reminder that would land after a comparison ends is dropped.
- The existing 3-day staff alert stays.

They run in two places:

- the request timer (`nextTimer`, `runPackageRequestTimer`, hourly sweep);
- a pass at the end of `flushStaffActivityAlerts` (every 10 minutes) over
  up to 500 requests with status "new". This pass also covers requests made
  before this change.

No new function was added: the CPU budget guard is full.

Code:

- `staffReminderPlan`, `dueStaffReminders`, `quietAdjustedMs` in
  `my_flutter_app/functions/package_requests.js`.
- `sweepWaitingRequestReminders` in `index.js`.

### Reminders every 20 min (12/30/2026)

docs/REQUEST_REMINDERS.md §2 replaces the single 1 h reminder: pushes at
20, 40, 60, 80, 100 and 120 minutes after the wait started
(`waitingSinceMs`), keys `reminders.staff20mAt` .. `staff120mAt`, events
`waiting_20m` .. `waiting_120m` ("Waiting 20 min for your price", 120 ->
"Waiting 2 hours ..."), then `waiting_4h` and `ask_ending` as before. Same
photo rule, photo restart, quiet hours (several due after the night = one
push, the 4 h one wins) and comparison-end drop. A request that already has
`staff1hAt` skips 20-60 min; one that already has `staff4hAt` gets no step.
Every request push carries the tag / collapse id `request-<id>` (each
replaces the last), the `request_ding` sound, and a title starting with
"🚢 SEA · " / "✈️ AIR · " (FR "MER" / "AVION"). `waiting_1h` stays only
for the super admin's "Remind the companies".

## 3. Laawol admin: "Waiting too long"

On the admin Today tab. It lists every request still unanswered after
4 hours, across businesses, oldest first. Each line shows:

- the business name and phone,
- the items,
- the wait,
- the time left on a comparison.

It reads the first 100 waiting requests. It needs the index
`packageRequests(status ASC, createdAt ASC)`.

## 4. Rollout

1. Index first, then the functions, then the website.
2. The Flutter app gets the same pop-up and bar in the next store build.
   Until then, app users get the push reminders only.
