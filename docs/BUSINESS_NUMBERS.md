# Company phone numbers for signed-in customers

Owner, 12/28/2026: "We need to show people business numbers so that they can
contact them" → "Let allow only people that are signed in".

## Rule

A customer **signed in with a real account** (not a guest, not Firebase
anonymous auth) sees each company's phone number with two buttons, **Call** and
**WhatsApp**, wherever the sending flow shows them that company by name. Guests
never receive a company phone from the server before they choose that company;
on the prices page a guest sees a "Sign in to see their phone number" line with
a Sign in button instead.

Unchanged on purpose:
- The chosen company card keeps showing the chosen company's number to whoever
  holds the link (that is the existing hand-off after Choose). It only gains a
  WhatsApp button next to Call.
- The single-request page (`publicRequestView`) keeps its current rule.
- Hidden names for guests (namesHidden) stay exactly as they are.

"Signed in" on the server = `request.auth?.uid && !isAnonymousCaller(request.auth)`
(`guest_contact.js`). On the prices page the viewer must also own the ask:
`request.auth.uid === ask.sender?.uid` (the same check the Firestore rule for
`packageAsks` uses).

## Phone format

New pure helper (server, `functions/business_phone.js`):
`businessPhoneE164(raw)` →
- already a valid `+E.164` → itself;
- 10 digits (US, the businesses are in the US) → `+1` + digits;
- 11 digits starting with `1` → `+` + digits;
- anything else → `""`.
Spaces, dashes, dots and brackets are ignored. Unit-tested.

## Server payloads

1. `getPackageRequestByToken({askToken})` → prices page:
   - every offer row gains `businessPhone` (as saved, for display) and
     `businessPhoneE164` (may be `""`) **only** when the viewer is the
     signed-in owner of the ask; otherwise both fields are absent.
   - the page gains `phonesForAccount: true | false` (true = the viewer is the
     signed-in owner, phones included where the company has one).
   - `chosen` gains `businessPhoneE164` next to the existing `businessPhone`.
2. `listPackageRequestOptions` (compare step, incl. the Guinea→USA route):
   - rows gain `businessPhoneE164` next to `businessPhone`;
   - for a guest / anonymous / no-auth caller both are `""` on every row, even
     when names are shown (today the raw data could carry it).

## Screens (website and app, same round)

- Compare / choose-the-companies rows: when the row has a phone, a small line
  with the number and two compact buttons Call (`tel:`) and WhatsApp
  (`https://wa.me/<digits>`, only when `businessPhoneE164` is set). Tapping a
  button must not tick/untick the row.
- Price cards (open offers): same line + buttons under the company name. For a
  guest (`phonesForAccount === false`): one muted line "Sign in to see their
  phone number" + a Sign in button that returns to the same page.
- Chosen card: Call + WhatsApp buttons (app currently shows no phone at all —
  add it).
- Numbers are shown in US style, e.g. (914) 677-4969 for +1 numbers; others as
  saved. Mark the number `data-no-translate` on the web.

## Words

| English | French |
| --- | --- |
| Call | Appeler |
| WhatsApp | WhatsApp |
| Sign in to see their phone number | Connectez-vous pour voir leur numéro |
| Sign in | Se connecter |

Web: entries in `french-dom.ts` (incl. `aria-label`s, e.g. "Call {company}"
→ "Appeler {company}" if used). App: keys in `app_en.arb` + `app_fr.arb`, then
`flutter gen-l10n`.

## Tests

Server: helper cases; prices page owner vs guest vs anonymous vs other account;
options rows stripped for guests. Web: pure link/format helpers + French.
App: widget tests for compare card, offer card (owner and guest) and chosen
view, EN + FR.
