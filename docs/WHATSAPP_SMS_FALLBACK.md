# A text when WhatsApp fails

Owner, 2026-11-23: "sending the text to WhatsApp, immediately if the
WhatsApp fails we should send the text through Twilio." He chose scope **a**:
messages to the **sender**, **US numbers only**. Receivers stay WhatsApp-only.

Builds on the package messages (`containerUpdates` rows, sent by
`deliverContainerCustomerUpdate`, delivery reports written by
`whatsappWebhook`: docs/WHATSAPP_CONTAINER_UPDATES.md) and on the receipt by
text (docs/PACKAGE_RECEIPT_SEND.md, `sendTwilioSms`, `smsConfigured`).

## Rule

A `containerUpdates` row gets ONE text, through Twilio, when all of these hold:

1. `role` is `sender`.
2. The row's phone is a US or Canada number (`+1` and ten digits).
3. Its `update` is `received`, `confirm`, `shipped`, `arrived`, `delivered`
   or `receipt`. (`confirm` cannot ask for a reply by text: it is texted as
   `received`.) A row with `channel: "sms"` is already a text: never.
4. WhatsApp failed for good, one of:
   - the send was refused and the row's status is `failed` (not
     `waiting_for_template`, not a try that will be retried);
   - Meta's delivery report says `failed` (`deliveryStatus: "failed"`), any
     error code (131026 "not on WhatsApp" is the usual one).
5. Texting is on: Twilio is really configured (`smsConfigured`) AND the
   deploy-time switch `SMS_FALLBACK` is `on` (functions `.env`, default off:
   the code ships dark until Twilio approves the number).
6. The business has not switched it off:
   `businesses/{id}.packageTextFallback !== false` (missing = on).
7. The row has no text yet (`smsFallback` unset). One text per row, ever:
   a later "Send again" on WhatsApp does not text again.

The text is sent at once, in the same function run that learns of the
failure. Nothing waits for a person.

## Laawol is the sender (2026-12-01)

Twilio refused the first registration: 30474 (a platform registers each
business with its own number; a shared number must carry one brand) and 30499
(the content must match the use case and name the brand). The owner chose to
make **Laawol** the sender, not only in the registration but in fact:

- every text opens with `Laawol Digital:`; the business is only where the package was
  dropped off, cut at a word so the text fits one segment (160, no accents);
- **no text without a recorded yes**: the counter question is read from the
  Send receipt dialog, the answer is kept per number in `smsConsents/{+1…}`
  (`updateContainerLine {action: "text_consent"}`), and the first yes sends
  one confirmation text (`CONSENT_CONFIRMATION`). A no stops everything, a
  later yes is confirmed again. The receipt by text and the fallback both
  check it, and only US/Canada numbers are texted;
- the public page (`public_site/sms*.html`) prints the question, the
  confirmation and every text; tests compare the page with the code;
- parking texts are written in the lot's name and are NOT in the
  registration: their own switch, `SMS_PARKING`, off.

**Second refusal (2026-12-08).** 30488 (the texts said "Laawol", the company is
Laawol Digital LLC, and the form's DBA box was empty) and 30511 (verbal consent
needs the script, a sample conversation, how the yes is recorded, STOP). The
owner confirmed the registered name, so every text, the question and the HELP
reply say **Laawol Digital**, and the page shows the conversation and the record.

**Delivery reports.** Twilio accepts a text and a carrier refuses it seconds
later (30032), so every text carries a status callback to `whatsappWebhook`
(`?twilio=1&kind=row|consent&id=…`; no new function, the CPU budget is full;
no phone number in the address). Signed by Twilio, refused with placeholder
keys. `recordTwilioStatus` writes `smsFallback.status` / the line's `sms`
(`delivered` | `failed`), the receipt row's `deliveryStatus`, or the
confirmation on `smsConsents`. A final answer is never overwritten, and a
report that beats our own write wins. Error 21610 (replied STOP) takes the yes
back; the screens say the customer must text START.

**The question after a save.** `addWaitingPackage` and `addContainerLine`
answer `textAsk: true` when texting is on, the sender's number is US/Canada
and has no answer yet (a no is an answer). The console shows
`TextConsentAsk` (Waiting list, its form, the containers) until yes / no /
Ask later. A yes also texts the sender's latest message on that package when
WhatsApp failed it in the last day (`textLastFailedUpdate`). While `SMS_LIVE`
is off nothing is read and nothing shows.

**Before `SMS_LIVE` / `SMS_FALLBACK` go on** (after Twilio approves): deploy
`updateContainerLine`, `addWaitingPackage`, `addContainerLine`,
`deliverContainerCustomerUpdate`, `whatsappWebhook` and the parking functions
that hold the Twilio keys (for `SMS_PARKING`); set the HELP reply in Twilio to
the page's words; give the Flutter app the same question (until then its text
send is refused with `receipt_text_consent`); one real text to the owner's
phone, watching its report come back.

**Approved and switched on (2026-12-21).** Twilio approved the number at 10:27
AM and the owner said yes to about 1.3 cents a text. `SMS_LIVE` and
`SMS_FALLBACK` are `on` in `functions/.env.laawol-a855a`; `SMS_PARKING` stays
off. The Flutter app does not ask the question yet.

## The texts

`{biz}` the business name, `{link}` = `https://customer.laawoldigital.com/t/{code}`,
each ending `Reply STOP to opt out, HELP for help.`

- received / confirm: `Laawol Digital: package {code} received at {biz} / colis recu. {link}`
- shipped: `Laawol Digital: package {code} from {biz} has left / colis parti. {link}`
- arrived: `Laawol Digital: package {code} from {biz} is ready / colis pret. {link}`
- delivered: `Laawol Digital: package {code} from {biz} delivered / colis remis. {link}`
- receipt: `Laawol Digital: receipt for package {code} dropped off at {biz} / recu du colis: {receipt link}`

## What is recorded

On the row (`containerUpdates/{id}`), in the same write that follows the
attempt:

`smsFallback: {status: "sent" | "failed" | "skipped", reason, twilioSid,
atMs}`. `reason` for `skipped`/`failed`: `not_us_number`, `not_configured`,
`switched_off`, `business_off`, `opted_out` (Twilio error 21610), `twilio_error`.
A `skipped` for `not_configured` / `switched_off` is NOT written (so the text
can still go once texting is on and the row fails again); the others are.

On the line's `lastCustomerUpdate` result for that role: `sms: "sent"` (or
`"failed"`), so the lists can say "Sent by text" instead of only
"failed to send". The WhatsApp failure itself stays recorded as it is.

## Where

- Pure rules in `functions/sms_fallback.js` (which rows qualify, the bodies,
  the US-number test, the record), with `test/sms-fallback.test.js`.
- `deliverContainerCustomerUpdate`: after a terminal WhatsApp failure.
- `whatsappWebhook`: when a delivery report marks a package row failed.
- Both functions take the three Twilio secrets.
- `sendTwilioSms` stays the one sender.

## Screens (console, then app)

Where a package shows "Customer: failed to send · {reason}" it also shows,
when the row was texted, **"Sent by text"** / **"Envoyé par texto"** (a
failed text: "The text could not be sent either" / "Le texto n'a pas pu être
envoyé non plus"). "Send again" stays. A business switch
"Text customers when WhatsApp fails" in Request settings (owner), on by
default.

## As built (2026-11-23, not deployed, switched off)

- `functions/sms_fallback.js` (rules, bodies, record) and one helper in
  `index.js`, `textAfterWhatsAppFailure`, called from
  `deliverContainerCustomerUpdate` (a terminal refusal, and the give-up after
  repeated failures) and from `recordWhatsAppUpdateDelivery` (Meta's `failed`
  report, via `whatsappWebhook`). Both functions list the Twilio secrets.
- While `SMS_FALLBACK` is not `on`, or Twilio is not configured, the helper
  returns at once: no read, no write, nothing recorded.
- One text per row: a transaction claims the row (`smsFallback.status:
  "sending"`) before anything is sent; a run that dies after the claim never
  sends a second text (the row then needs a manual clear).
- Extra recorded reason: `receipt_unavailable` (the receipt's PDF could not
  be made). The business name in a text is 40 characters without accents.
- Console: "Sent by text" / "The text could not be sent either" next to the
  failed WhatsApp mark (`package-staff.ts` `sms`, `line-update-failures.tsx`).
- Not built yet: the per-business switch in Request settings (the server
  already honours `packageTextFallback === false`), the app's mark, and the
  new counter wording / public page / Twilio registration text (see the
  order of steps in the owner's notes: the registration can only be changed
  after Twilio's first decision).
