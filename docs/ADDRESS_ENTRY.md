# Address entry (pickup / any US address)

Owner 2026-12-18. He sent a screenshot of the app's request form ("Collect from
me"): a typed address with no suggestions, City/ZIP/Country left empty, mixed
field styles. His words: "This here needs a rework on the address. The ui for
the address is not following good standards. No auto fill adress or anything".

Measured: on his test (2:29 PM), `suggestPickupAddresses` answered 200, but in
0.9–5.7 s. It does a Places Autocomplete and then **up to 8 Place Details
calls on every keystroke**, before showing anything. On a phone that is too
slow, so the list appears late or never.

## 1. Server (functions/index.js `suggestPickupAddresses`)

### Fast mode

The request is `{input, sessionToken, fast: true}`.

- It makes one Places Autocomplete call: `types=address`,
  `components=country:us`, and `sessiontoken` passed through.
- It returns predictions only, at most 6:
  `[{placeId, description, mainText, secondaryText}]`, where `mainText` and
  `secondaryText` come from `structured_formatting`.
- It makes no Details calls.

### Old mode

Without `fast`, the callable behaves exactly as today, because app 1.0.43 is in
the stores.

### Details on pick: `suggestPickupAddresses({placeId, sessionToken})`

The request is `{placeId, sessionToken}` to the same callable (a new function would break the reserved-CPU budget in test/scaling-contract.test.js).

- It makes one Details call with the same `sessiontoken`, so Google bills one
  session.
- It returns the same object as today's suggestions
  (`pickupSuggestionFromPlace`): description, placeId, borough, postalCode,
  lat/lng, streetNumber, route, streetLine, apartment, city, state,
  stateCode, country…
- Refusals:
  - an unknown or bad `placeId` gives `address_not_found`;
  - an address with no street number gives `address_needs_number`, with the
    words "Add the building number.".

## 2. Screen (same on app and website)

### Search (one field first)

- The field is labeled "Pickup address" (the caller passes the label). It
  has a search icon and the placeholder "Start typing your address".
- Suggestions start after 3 characters, with a 250 ms pause.
  - A small spinner shows in the field while it searches.
  - Each row has a pin icon, the **mainText** in bold, and the
    secondaryText under it (e.g. "3184 Webster Ave" / "Bronx, NY, USA").
- The first row is "Use my current location", using the existing locate-me
  logic.
- The last row is "Enter the address yourself", which opens the manual
  fields.
- One session token is used per search, and a new one starts after a pick.

### Picked

- Tapping a row calls `suggestPickupAddresses({placeId, sessionToken})` and fills street, city, state
  and ZIP.
- The field turns into a confirmed card:
  - a pin, "3184 Webster Ave" (bold) and "Bronx, NY 10467";
  - a "Change" button, which goes back to search with the text kept.
- Under the card: "Apt, suite, floor (optional)".

### Manual

- The fields are Street address, City, State (drop-down of every US state,
  from the canonical `us_locations` / `us-locations`), and ZIP (5 digits).
- There is **no Country field**: pickups are in the United States, so show
  the text "United States".
  - Exception: if the caller needs a non-US address, keep the existing
    country behaviour behind a parameter. Default: US only.

### Style and behaviour

- Every field has one style: the app theme's normal filled input (no white
  boxes mixed with grey).
- Tap targets are at least 44 px and text at least 14 px. Nothing touches
  a panel's edge.
- Phone autofill: wrap the fields in an `AutofillGroup` with
  `autofillHints`:
  - app: streetAddressLine1, streetAddressLine2, addressCity,
    addressState, postalCode;
  - web: `autocomplete` street-address/address-line1, address-line2,
    address-level2, address-level1, postal-code.

  This lets iOS/Android offer the customer's saved address.
- If the network fails, typing still works and a quiet line says "No
  suggestions right now. You can type the address."
- The address value the callers receive stays the same model
  (StructuredAddress on the app, the existing type on the web), so the
  callers (request form, send barrel, send freight, console pickers) keep
  working.

### Words

- Every new string is in English and French:
  - app: both ARB files with @blocks, then gen-l10n;
  - web: french-dom.ts.
- The French strings:
  - "Start typing your address": "Commencez à taper votre adresse"
  - "Use my current location": "Utiliser ma position actuelle"
  - "Enter the address yourself": "Saisir l’adresse moi-même"
  - "Change": "Modifier"
  - "Apt, suite, floor (optional)": "Appartement, étage (facultatif)"
  - "United States": "États-Unis"
  - "No suggestions right now. You can type the address.": "Pas de
    suggestions pour l’instant. Vous pouvez taper l’adresse."
  - "Add the building number.": "Ajoutez le numéro de l’immeuble."
