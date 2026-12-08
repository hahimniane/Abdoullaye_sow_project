# Logo on package labels

Owner, 12/08/2026, for Keetah Wayz: "When printing the label ... can we add
her logo there to make it more beautiful?" He saw three designs and sent her
logo; layout B was built (logo on top, QR beside the code).

## What a business does

Business profile → **Logo on package labels**: choose a logo, see it exactly
as the black-only label printer prints it, save. Laawol admins can do the
same on the business's page in the admin console (Overview). Remove takes it
off again. A business without one keeps the plain label.

## Data

- `businesses/{id}.labelLogo`: a PNG data URI, black and white, at most
  640 x 320 (server accepts up to 1200 x 800 and 150 KB). Plus
  `labelLogoUpdatedAt`, `labelLogoUpdatedBy`.
- Separate from `logoUrl` / `profileImageUrl` (the colour logo receipts use,
  cropped square): a label logo is wide and black.
- Stored on the record, not in Storage, so the label drawers never fetch an
  image from another host (that would block reading the canvas back).

## Server

- `businessCards({action: "saveLabelLogo", businessId, labelLogo})`
  (`business_cards_handlers.js`): an action of the existing callable, not a
  new function, because the project's CPU budget is full
  (test/scaling-contract.test.js). Owners, staff with the Business section,
  Laawol admins. `""` removes. Checks it is a real PNG (`label_logo.js`
  `checkLabelLogo`). A public card scan never carries it.
- `getPackageLabels` answers `labelLogo` ("" when none, or when what is
  saved is broken).

## Making the picture (console, `admin_web/src/lib/label-logo.ts`)

Transparent counts as white paper; anything darker than 160 (of 255) prints
black; the white around the logo is cut off; then it is fitted into
640 x 320 and saved as a PNG.

## The label (`layoutPackageLabelWithLogo`)

4 x 6 only. Logo centred across the top (at most 24 mm tall and 80 % of the
width), a thick line, the QR (46 mm, error correction H) on the left with
the code, "what · 1 of 2", VIN and place beside it, TO / POUR and FROM / DE
centred, the usual footer. The code and phones are never cut; a long item
name is shortened but "1 of 2" never is.

## App

The Flutter app's label printer (`package_label_bitmap.dart`) does not draw
the logo yet: it prints the plain label until the next store build carries
the same layout.

## Tests

`functions/test/label-logo.test.js`, `functions/test/container-labels.test.js`,
`functions/test/business-cards-callables.test.js` (emulator),
`admin_web/src/lib/label-logo.test.ts`, `package-labels.test.ts`,
`package-label-canvas.test.ts`.
