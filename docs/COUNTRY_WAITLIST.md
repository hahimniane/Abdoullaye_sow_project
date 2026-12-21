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

## The screen, since 12/19/2026 ("We're working on it")

Owner's pick: a screen of its own in place of the form, with the box that opens on a ringing bell.
Same words and order on the website and in the app:

1. Picture, edge to edge: `card-art/country-soon.avif` (website), `country-soon.webp` (app and older phones),
   `country-soon-still.webp` for people who turned motion off and for the "Done!" state.
2. 🇺🇸 USA → flag + country.
3. "We're working on it" · "Sorry, shipping isn't available yet." · **"Your request counts."** "We focus on the
   countries people ask for most."
4. ONE field: the WhatsApp number (a number already known is filled in).
5. "Notify me when it opens", then "By tapping, you agree to get a WhatsApp message when shipping opens."
6. "Choose another destination" goes back to the country list.
7. After it: "Done!" · "We'll message you on WhatsApp as soon as shipping to Mali opens."

`joinCountryWaitlist` no longer needs `name` or `itemKind` (both optional; a wrong `itemKind` is still refused).
A repeat with them empty never wipes what was given before. Older apps still send them.
Changing the language keeps the country.


## One missing way (12/21/2026)

Owner: a country open by sea but not by air (Côte d'Ivoire) must get this same screen, not a gray box. The same
for a country open by air only.

- Screen: the same, with a plane or a boat between the two flags, "Sorry, sending by plane isn't available there
  yet.", then under the button "You can send it another way today:" with the other way first (it reaches the country
  they asked for), then the nearby countries that have the way they picked. They stay after "Done!".
- `joinCountryWaitlist` takes an optional `shipMode: "air" | "sea"`. It answers `country_served` only when that way
  is open. Its document is `{phoneDigits}_{countryId}_{air|sea}`.
- That document holds `routeWaiting: "c-te-d-ivoire_air"` until the person is told, and NO `notifiedAt` field, so
  the country line (`notifiedAt == null`) can never tell them the country is open when only the other way is.
- The console list, the dashboard and the morning push count each way on its own ("Côte d'Ivoire by air").
- App twin: owed in the next app build.
