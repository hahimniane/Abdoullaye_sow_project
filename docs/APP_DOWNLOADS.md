# App downloads

Owner, 2026-12-01: "I need to know the number of downloads we have for
Laawol, I want to be informed or get a notification anytime someone downloads
our app." Then: "yes build both."

Neither store says anything about one download; both publish totals a day or
more late. Two ways were offered (an alert on the app's first open, or the
stores' official figures); the owner chose **A, the stores' figures** ("Let's
do A"): no app change, no release, every real download counted. One message,
a push and an inbox entry to the **super admins** (preference
`platformActivity`), in their language, `data.type: "app_downloads"`.

## The stores' figures, every morning

- `flushStaffActivityAlerts` (every 10 minutes) sends it on its first run from
  9:00 AM New York time. A store that fails is tried again every half hour,
  six times, then left for the next morning.
- **Only when there are new downloads** (owner, the same day: "i just want to
  know only when there are new downloads that's all"): no message on a quiet
  day, for people coming back, for history read when a store is connected, or
  for a store that could not be read.
- **Apple:** `salesReports` (daily), with `APPLE_SALES_KEY`: one JSON value
  `{"issuer","keyId","vendor","key"}` of a key limited to **Sales and
  Reports**. Never the release key. Only Laawol's rows (the account has other
  apps); "Desktop" units are left out, as Apple's Analytics does. A day Apple
  has not published stops the read: no day is ever skipped.
- **Google:** the monthly installs file in `PLAY_REPORTS_BUCKET`
  (`pubsite_prod_5931337341513544148`), read as the server's own identity.
- `appDownloadDays/{store}_{date}` and the totals in
  `appDownloadState/summary`. The history since September 2026 (the
  stores' first recorded downloads) is kept silently.
- Nothing connected: nothing is read, nothing is sent.
- **A message no phone took is held** (2026-12-16; the owner's phone was
  signed out of the super admin account and two mornings were pushed to
  nobody). The push goes only to phones signed in to a super admin account.
  When there is none, the message is still written to the console's bell and
  is kept in `appDownloadState/held` (`items`, the newest 6, each
  `{type, atMs, en, fr}`); every run of `flushStaffActivityAlerts` sends what
  is held, push only, as soon as a super admin's phone is signed in again
  (`sendHeldAlerts`). The same for the new-accounts message. The log says
  `Owner alert reached no phone: held`, then `Held owner alerts sent`.
- Each morning the log line `Store figures` says what each store answered
  (`through`, `fresh`, `days`), so a store that is silently never read shows.

## Before it goes live

1. Owner: create the reports-only key in App Store Connect and save
   `APPLE_SALES_KEY` (the deploy refuses a missing secret).
2. Owner: in Play Console, give the functions' service account read-only
   access to app information and bulk reports.
3. Set `PLAY_REPORTS_BUCKET` in `.env.laawol-a855a`; deploy
   `flushStaffActivityAlerts` and the rules.
