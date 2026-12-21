# What is inside? (air packages)

Owner, 2026-12-18: air prices two ways. Phones and other electronics are
priced on the price the customer paid; everything else is weighed. Sea needs
no contents: a box size or inches, a photo; a sea "something else" says what
it is, with a photo if possible. Approved on the design canvas, boards 18-22.

## Customer (website form, air)

The air "something else" line is now **Package**. It asks **What is inside?**
as pictures to tap (more than one allowed):

- **Phones and electronics** (priced on the price paid): Phone, Laptop,
  Tablet, Other electronics. Each pick asks **How many?** (1-50) and
  **What price did you buy it for?** (one item, in dollars). Required.
  **Which one?** (e.g. iPhone 13), optional, up to 40 characters (owner
  2026-12-18, after an Android air request said only "Telephone").
  **New or second hand?** (owner 2026-12-19): two buttons, required like the
  price. The price and weight boxes take figures only: letters never appear.
  Continue goes to the first thing missing.
- **Everything else** (weighed at drop-off): Clothes, Shoes, Food, Beauty
  products, Medicine, Other. **Other** asks for a few words (required).
  **Do you know the weight?** lb/kg, optional: with it the business can
  price before the customer comes.
- Photos stay optional (up to 5).

At least one picture is required on air. The box/other radio is gone: an air
package is stored as kind `box`.

## Stored on the piece

```
inside: {
  electronics: [{id: "phone"|"laptop"|"tablet"|"electronics", quantity, paidCents, model?, condition?: "new"|"used"}],
  goods: ["clothes"|"shoes"|"food"|"beauty"|"medicine"|"other"],
  otherText?: string,            // only with "other"
  weight?: {value, unit: "lb"|"kg"}
}
```

The server (`functions/package_inside.js`, called from `cleanPieces` only
when `shipMode === "air"`) checks it and, when the customer typed no
description, writes one in the request language ("2 × Phone (iPhone 13), bought for
$900 each · Clothes · about 40 lb"), so every older screen, message and label
still reads something true. Codes: `inside_invalid`, `inside_empty`,
`inside_quantity_invalid`, `inside_paid_required`, `inside_paid_invalid`,
`inside_other_required`, `weight_invalid`, `weight_kg_invalid`.

That line is at most 120 characters: too long, it drops the last items ("…"),
never the weight or its unit (R-7GHKT lost "kg", 2026-12-21). A phone, laptop
or tablet without a model says "model not given" / "modèle non précisé", and a
model that is only the price typed again ("1300" for $1,300, from app 1.0.45
and older) is not kept as a model; the console reads old requests the same way.

`condition` is checked only when sent (app 1.0.45 and older do not send it):
`inside_condition_invalid`; the form's own code is `inside_condition_required`.

A client that sends no `inside` (app 1.0.43) still works with its typed
description. A sea piece that sends `inside` keeps only its description.

## Business

The request (list detail and the price sheet) shows an **Inside** block:
each electronic item with the price paid and "Price it on the value.", then
the weighed things with the weight the customer said and "Weigh it at
drop-off." The generated description is hidden there (it says the same).

## Mirrors

- Website: `admin_web/src/lib/package-inside.ts`,
  `components/package-inside-picker.tsx`,
  `components/business/request-inside-detail.tsx`.
- App: `lib/services/package_inside.dart` (to build, 1.0.44 branch).
- WhatsApp "Send a package" Flow: not yet; it still asks for words.

## Which phone (owner 2026-12-19)

Under "Phone", "Which one?" is two drop-downs: the brand, then the model
(`admin_web/src/lib/phone-catalog.ts`, `components/phone-picker.tsx`). What is
sent is unchanged: `inside.model.phone`, as words ("Samsung Galaxy S24").
"I don't know the model" sends the brand alone; "Not in the list" and "Another
brand" open a box to type in. Optional. New phones go at the top of their group.

## The real price (owner 2026-12-19)

Some customers write $200 for a $400 phone to pay less. Under the price box:
"If it gets lost, you cannot get back more than this price." That is a limit, not
a promise: no business has agreed to pay a lost item back, so never word it as
one. Staff get "See today's price", a search on the model only (`marketPriceUrl`).

## Model required (2026-12-21, R-XNVZF)

A phone, tablet or laptop must name its brand or model before the request is sent. The server refuses `inside_model_required` ("Write the brand and model of each phone, tablet or laptop."), so older apps show that message too. A brand alone ("Samsung") is enough; the price typed again ("1300", "$1,300") is not a model. The generic "Other electronics" stays optional. Website: `modelGiven` in `admin_web/src/lib/package-inside.ts`, error under the model field in both forms. App: same rule in `package_inside.dart` / `to_us_route.dart` (1.0.49).
