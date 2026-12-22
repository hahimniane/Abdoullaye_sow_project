# When do you need it? + "Arrives in about" (owner approved 12/22/2026)

Why: Djamilatou (R-TZGQJ, 12/22) wanted to know if her phone reaches Guinea before the year ends.
Companies cannot promise a date, but they can estimate. Owner approved the design: every price
carries an "arrives in about" range; the customer may say when she needs it.

## 1. Customer side (website form, app form, both directions incl. Guinea -> USA)

- One optional question near the end of the form (before the last look): **"When do you need it?"**
  Picture buttons, few words (most customers read poorly):
  - **No rush** (default, preselected)
  - **By a date** -> date picker (US format MM/DD/YYYY when shown)
  - Quick chips under "By a date": **Before New Year** (12/31 of this year; next year's if past),
    **Before Korité** and **Before Tabaski** (dates from one table in code, marked "about").
    2027 table: Korité 03/09/2027, Tabaski 05/16/2027. A past holiday is not offered.
- Too-soon warning (shown, never blocks):
  - Sea and the date is less than 42 days away -> "Sea usually takes 4 to 8 weeks. Air is faster."
    with a button **Switch to Air** (only where air exists for the route).
  - Air and the date is less than 5 days away -> "This is very soon. The companies will tell you if they can."
- The last look shows "Needed by 12/31/2026" (or nothing for No rush).

Stored as `neededBy` on the ask input and copied to every company's `packageRequests` doc:

```
neededBy: { date: "YYYY-MM-DD", reason: "date" | "new_year" | "korite" | "tabaski" }   // or absent / null
```

Server: optional; when present `date` must be a real date, >= today (America/New_York) and
<= today + 365 days; `reason` must be one of the four (default "date"). Anything else -> drop it
(do not fail the request; old apps never send it).

## 2. Company side (website console price form, app business screen)

- Request card + request detail show, when `neededBy` is set, a strong line:
  **"Needs it by 12/31 (9 days)"** (days counted from today, ET). "Today" / "1 day" / "Late" wording.
- New-request push / in-app alert text for businesses appends " · needs it by 12/31" when set
  (push text only; WhatsApp templates are NOT changed: they need the owner's yes and cost).
- Price form gets a required drop-down **"Arrives in about"** ("counting from drop-off"):
  - Air: 3–5 days, 5–7 days, 7–10 days, 10–14 days, 14–21 days
  - Sea: 3–4 weeks, 4–6 weeks, 6–8 weeks, 8–10 weeks, 10–12 weeks (stored in days: ×7)
  - Mode = the request's ship mode (air / sea). Car requests use sea options.
  - Prefilled from the business's saved default for that destination country + mode (see 3).
- When the request has `neededBy`, the form also asks **"Can it arrive by 12/31?"**
  Yes / Maybe / Too late, preselected from math (start = planned drop-off date if any, else today;
  start + maxDays <= needed -> Yes; start + minDays <= needed -> Maybe; else Too late). Company can change it.

Sent with the price (sendPackageEstimate and any other "send a price" path, incl. a price change):

```
transit: { minDays: int, maxDays: int }      // 1 <= minDays <= maxDays <= 120
canMeet: "yes" | "maybe" | "no"              // only when the request has neededBy
```

Server: optional (old business apps 1.0.49 and older do not send it). Bad values -> 400
`invalid-argument` with a clear message. Stored on the request doc top level as `transit` and
`canMeet` (overwritten by each new price; also written into the price history entry).

## 3. Saved default per business

When a price with `transit` is sent, the server saves it to
`businesses/{businessId}.transitDefaults["<CC>_<mode>"] = { minDays, maxDays }`
(CC = destination country ISO2, e.g. GN; mode = air | sea; for Guinea -> USA use "US_air").
Exposed to the price form as `transitDefault` on whatever the staff request view returns
(or read from the business doc the console already loads — document which in §6).

## 4. Customer price cards (request page /e/..., My activity, app)

Every offer with `transit` shows:
- **"Arrives about 12/28 – 01/02"** (start = planned drop-off date if known, else today; MM/DD,
  with the year only when it differs from this year) and a small grey line **"Estimate, not a promise"**.
- When the customer gave `neededBy` and the offer has `canMeet`:
  ✅ "Can arrive by 12/31" / 🟡 "Maybe by 12/31" / 🔴 "Too late for 12/31" (icon + words, never colour alone).
- Offers without `transit` (old apps) show nothing new.
- The customer-facing view (askView / request page data) must carry `transit` + `canMeet` per offer.

Never show or say the day a container LEAVES (owner rule). Only arrival estimates.

## 5. Rules

- English + French for every string (ARB both + gen-l10n; web french-dom.ts entry).
- US dates (MM/DD/YYYY, month first) everywhere shown.
- Unit tests for: neededBy validation, transit/canMeet validation, default save, canMeet math,
  arrival range text, holiday table. Regression test that a price WITHOUT transit still works.

## 6. As built (helpers fill this in: exact functions, files, view field names)

- Server + website (functions/arrive_by.js = all pure rules; tests test/arrive-by.test.js):
  - **Customer input** (submitPackageRequest, single AND ask, both directions incl. Guinea -> USA):
    `neededBy: {date: "YYYY-MM-DD", reason: "date"|"new_year"|"korite"|"tabaski"}` optional; a bad one
    is dropped silently. Stored on the packageRequests doc as `neededBy` and on the ask doc as `neededBy`.
  - **Price input** (sendPackageEstimate, same call as before): optional `transit: {minDays, maxDays}`
    (ints, 1 <= min <= max <= 120, DAYS, sea weeks x7) and `canMeet: "yes"|"maybe"|"no"` (kept only when
    the request has `neededBy`). Bad -> `invalid-argument` reason `transit_invalid` / `can_meet_invalid`.
    A price with neither still works (old apps). A bargain "yes/counter" price keeps the old transit/canMeet.
  - **Stored**: request doc top level `transit`, `canMeet` (null when the last price had none) AND the same
    two keys inside `estimate` and every `estimateHistory` entry.
  - **Staff request object** (the packageRequests doc the consoles already read): `neededBy`, `transit`,
    `canMeet`, `shipMode`, `plannedDate`, `destinationCountryId`. **transitDefault** is NOT in the request:
    read it from the business doc the console already has: `businesses/{id}.transitDefaults["GN_air"]`
    = `{minDays, maxDays}` (key = destinationCountryId upper-case + "_" + shipMode; Guinea -> USA = "US_air").
    Saved by the server when a price with transit is sent. ALSO returned as `transitDefault` ({minDays,maxDays}|null)
    by `startPackageEstimate` (the call the price form already makes on open) - the app should read it there.
  - **Customer offer object** (askView `offers[]`, and publicRequestView `estimate`): `transit`
    `{minDays,maxDays}|null`, `canMeet` `"yes"|"maybe"|"no"|null` (null when she gave no date),
    `arrival` `{from: "YYYY-MM-DD", to: "YYYY-MM-DD", text: "12/28 - 01/02"}|null` (start = planned drop-off day
    if known else today in New York; year added to the text only when it is not this year). Show `arrival.text`
    or format from/from-to yourself. All null/absent for a price without transit.
  - **Customer request object**: askView and publicRequestView carry `neededBy` `{date, reason}|null`.
  - Holiday table (2027: Korite 03/09, Tabaski 05/16; 2028: 02/26, 05/05), too-soon (sea < 42 days, air < 5)
    and the "Needs it by" line: in functions/arrive_by.js; web twin in admin_web/src/lib/arrive-by.ts.
  - Push text for businesses: " · needs it by 12/31" appended (see index.js notifyPackageRequestStaff words).
- Website (done): customer picker admin_web/src/components/needed-by-picker.tsx (both forms, last look row), console price form
  + "Needs it by" line in package-requests-panel.tsx, customer offers via components/offer-arrival.tsx (ask page + /e/ page),
  words in admin_web/src/lib/arrive-by.ts (EN+FR, tested). WhatsApp templates untouched.
- App: _to fill_
