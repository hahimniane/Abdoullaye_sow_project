# Admin: every request, with names and numbers

Owner, 2026-12-20: "The admin should have full access to these things. I mean
Laawol admin. No restrictions."

**Admin > Requests** (super admins only) lists every request customers sent,
newest first: name, number (call or WhatsApp in one tap), what they send,
where, the person receiving it, each company asked with its answer and price,
and the conversations.

- A number the companies cannot see yet (docs/REQUEST_CONTACT.md) is shown
  here. That rule is for companies, never for Laawol. Businesses see no more
  than before.
- One ask sent to several companies is one entry.
- Records marked as test are left out until "Show our tests" is ticked.
- Look only, but for "Send to another company" (below).

Server: `requestMessages {action: "adminRequests", beforeMs}`, checked with
`requireSuperAdmin`; `packageRequestContacts` still has no Firestore rule, so
no client reads it directly. Pure rules in `functions/admin_requests.js`.
Console: `components/admin-requests-view.tsx`, `lib/admin-requests.ts`.

## Photos (2026-12-20)

Each request shows the customer's photos under the items (96 px, a tap opens the full picture). The paths already come with `pieces[].photoPaths`; Storage lets super admins read `packageRequestPhotos`. A photo that cannot be opened shows the "could not be opened" mark, never an endless spinner.

## Send to another company (2026-12-21)

Owner: "I want this request to go to Keren as well". On a request sent to
companies that the customer has not chosen from yet, a super admin adds one
company: `requestMessages {action: "adminAddCompany", requestId}` lists who
can take it (same rules as sending: country, Sea or Air, hand-off, items), and
with `businessId` sends it. The company gets what the others have, answers and
photos added since included, and the same time to answer; the customer's
number stays hidden and only sees a new price arrive. Written to the admin
audit log (`package_request_company_added`).
