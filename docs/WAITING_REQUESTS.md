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
