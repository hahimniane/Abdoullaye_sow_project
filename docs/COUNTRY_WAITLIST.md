# Country waiting list ("Tell me when you ship to my country")

Owner approved 2026-12-15. Someone sending to a country no business serves
leaves a WhatsApp number; once a company ships there they get one message.

## Pieces

- Website: `admin_web/src/components/package-request-form.tsx` offers every
  country (served first, then "Other countries"). An unserved country shows
  `country-waitlist-form.tsx`. Logic: `admin_web/src/lib/country-waitlist.ts`.
  `?country=XX` or `?to=XX` (ISO code) preselects any country.
- Server: `my_flutter_app/functions/country_waitlist.js` (pure),
  `country_waitlist_handlers.js` (Firestore + WhatsApp), callables
  `joinCountryWaitlist` (guest or signed in, App Check, same address and
  per-number hourly limits as `submitPackageRequest`) and
  `listCountryWaitlist` (super admins).
- Data: `countryWaitlist/{phoneDigits}_{countryId}`, server-written only;
  admins may read (rules). One document per number and country.
- WhatsApp form: WHERE ends with "My country is not listed" -> WAITLIST
  screen (African countries without a company, plus "Other country" typed).
- Console: "Waiting for a country" (super admins).
- Daily 9 AM super-admin push gets a second sentence
  ("2 people are waiting for Mali, 1 for Ghana.").

## Telling people (OFF by default)

`notifyCountryWaitlist` is `countryWaitlistService().notify()`, run by the
10-minute `flushStaffActivityAlerts`. It does nothing, and marks nobody, until
the Firestore document `appConfig/countryWaitlist` has `notifyEnabled: true`.
Turn it on only after Meta approves the template `country_available` (en_US
and fr; see `COUNTRY_AVAILABLE_*` in `whatsapp_templates.js` for the wording).
Each person is claimed in a transaction (`notifiedAt`) before the send, so
nobody is messaged twice; a passing failure puts them back in line (3 tries).

## Publishing the WhatsApp Flow

The Flow JSON changed (revision 5, new WAITLIST screen). Meta must get a new
Flow version: `python3 ops/whatsapp/package_flow.py new-version` (read the
script first; it is the owner's step, not run by the build).
