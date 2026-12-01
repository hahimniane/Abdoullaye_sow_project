# App downloads

Owner, 2026-12-01: "I need to know the number of downloads we have for
Laawol, I want to be informed or get a notification anytime someone downloads
our app." Then: "yes build both."

Neither store says anything about one download; both publish totals a day or
more late. So there are two messages, each a push and an inbox entry to the
**super admins** (preference `platformActivity`), in their language,
`data.type: "app_downloads"`.

## 1. A first open, at once

- App: `FirstOpenService` (`first_open_service.dart`), started unawaited from
  `main()` after App Check. Once per install; kept as `first_open_v1`
  (`pending:<number>` until the server has it, so a phone with no connection
  tries again with the same number).
- **New, not updated:** nothing saved by an earlier version, installed less
  than three days ago, and not updated since. A phone restored from a backup
  brings its saved data, so it is not new.
- **From the stores only** (`installerStore`): no TestFlight, cable,
  simulator or web.
- Sent: a random number, iPhone/Android, the version, the build, the
  language. No name, phone, account or location.
- Server: `resolveSignInIdentifier {action: "first_open"}` (a callable a phone
  may reach before sign-in; no CPU for a function of its own), App Check, 6
  an hour per address. `appInstalls/{number}` and the counter
  `appDownloadState/firstOpens` in one transaction. More than 50 in a day are
  counted, not announced.
- It counts **first opens**: an install never opened is not counted, a
  reinstall or a new phone can be counted again, and downloads from before
  this version are not in it.

## 2. The stores' figures, every morning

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

## Before it goes live

1. Owner: create the reports-only key in App Store Connect and save
   `APPLE_SALES_KEY` (the deploy refuses a missing secret).
2. Owner: in Play Console, give the functions' service account read-only
   access to app information and bulk reports.
3. Set `PLAY_REPORTS_BUCKET` in `.env.laawol-a855a`; deploy
   `flushStaffActivityAlerts`, `resolveSignInIdentifier` and the rules.
4. App release for the first open. Check the privacy forms first: App Privacy
   (usage data, not linked to the person) and Play Data safety (app
   interactions).
