# "Fix this request" (Laawol admin) — owner approved 12/22/2026

Why: a customer's request can be wrong (R-Z3H7S said "1 box" but is a Toyota Corolla 2027;
Djamilatou's "iphone 17 pro max" went in as a box). Today Laawol fixes these by hand with owner
scripts (tools-owner/set-request-phone.mjs, fix-request-models.mjs, close-request.mjs). Drawing the
owner approved: `/Users/hashimniane/Downloads/Abdoullaye_sow_project/fix-request-screens/fix-this-request.png`
(look at it).

## Who

Laawol super admin only (the platform admin role the admin Requests page already checks;
also staff with platform "Full access" if that role exists for the admin console). Never businesses.

## Screen (admin console > Requests > a request)

Button **"Fix this request"** on the request detail. Opens a panel:
1. **What is it really?** Same item editor the customer form uses (barrel / box sizes / car / other with
   "What is inside" electronics rows: phone/tablet/laptop + model + price paid + new/used; weight for air).
   Reuse the existing components/libs; do not fork a partial copy. Prefilled from the current request.
2. Route + ship mode (prefilled, can change), receiver/sender unchanged (shown read-only).
3. **"Send to"**: the list of companies that take this corrected request (same eligibility rules as a new
   customer request: route, service, air per country, accepting requests), all ticked. The companies that
   already have it are marked "has it already".
4. Note to companies (optional, goes in as "The customer says" text if the customer wrote one; keep the
   customer's original words as `said`).
5. **Fix and send** -> confirmation -> done screen with the new request numbers.

## Server: callable `adminFixPackageAsk`

Input `{ askId, input, sendTo?: [businessId], note?: string }` where `input` has the same shape a new
ask uses (pieces/inside/shipMode/route...). Behaviour:

- Validate with the same validators a new customer request uses (cleanInside, model required, price
  required, etc.).
- Simplest correct model: **edit in place when possible**, otherwise new copies:
  - Every OPEN copy (no price yet, ask.state open) of a company that still takes the corrected request:
    rewrite `pieces`/description/inside/shipMode in place (keep `said`), add history
    `{action:"fixed", byName:"Laawol"}`, reset its reminder timers as if new, and send that company the
    normal "new request" alert again (push/in-app) marked "corrected".
  - A copy that already has a PRICE: keep it but mark `fixedAfterPrice: true` and ask the company to
    price again (status back to new, previous estimate kept in history). Owner rule: never delete records.
  - Companies newly eligible (in `sendTo`, not in the ask yet): create a new copy exactly as the
    normal fan-out does (same fields, codes, timers, hidden-number rules, names-hidden rules).
  - Companies no longer eligible: close their copy with status `cancelled`, reason `fixed_by_laawol`.
- Refuse (failed-precondition) when the ask is chosen and the chosen copy is received / paid, or the
  ask has ended.
- Update the ask's `input` + `fixedAtMs` + `fixedBy`; write an audit entry.
- Customer: their request page shows the corrected items at once. If a normal "request sent" customer
  notification exists for new copies, do not send it twice; at most one push "We corrected your request"
  (EN/FR by the customer's language). No new WhatsApp template (needs owner yes + cost).

Return `{ askId, updated: [code], added: [code], closed: [code] }`.

## Rules

- English + French for every string (web french-dom.ts entry for each new string incl. placeholder/title/aria-label).
- US dates. No O(N) work per render. Unit tests for the pure part (who is eligible, what happens to
  each copy) + a regression test that a chosen+received ask is refused.

## As built (helper fills in)

Built 12/22/2026 on `feature/fix-request` (not deployed).

**Callable `adminFixPackageAsk`** (`my_flutter_app/functions/index.js`; pure rules in `admin_fix_ask.js`,
tests `test/admin-fix-ask.test.js`). Super admin only (`requireSuperAdmin`, same check as the Requests page).

Three modes, one name:
- `{askId}` -> reads the request for the panel: `{askId, shipMode, destinationCountryId,
  destinationCountryName, handoff, pieces (what the customer sent, as the ask holds it), companies:
  [{businessId, businessName, code, status}]}`.
- `{askId, input, sendTo?, dryRun: true}` -> says what would happen, writes nothing: `{askId, dryRun: true,
  companies: [{businessId, businessName, hasIt, willAdd, action}], closes: [{businessId, businessName}]}`.
- `{askId, input, sendTo?, note?}` -> does it. `input = {pieces, shipMode?, destinationCountryId?}` (pieces in
  the shape a new request sends; photos are never taken from the admin, the customer's photos and words stay).
  Returns `{askId, updated: [code], added: [code], closed: [code], failed: [{businessId, reason}]}`.

What happens to each company's copy:
- open copy, no price, company still takes it -> pieces/route rewritten in place, `said` and photos kept,
  history `fixed` (note in `reason`), reminders cleared and the wait restarts from `fixedAtMs`
  (`waitingSinceMs`), a list price is recomputed when the pieces have one; the company gets the normal
  new-request alert (rings) worded "Request corrected by Laawol".
- open copy with a price -> same, status back to `new` (or a fresh list price), `fixedAfterPrice: true`; the old
  price stays in `estimateHistory`.
- open copy of a company that no longer takes it -> closed `cancelled`, reason `fixed_by_laawol`, copy's
  `ask.state` `cancelled`. Never deleted.
- copies that already ended (said no, ran out of time) -> left alone.
- ticked companies with no copy -> created by the existing "Send to another company" code (`adminAddCompany`)
  from the corrected `ask.input`, so codes, timers, hidden-number and hidden-name rules are identical.
- the ask: `input`, `shipMode`, destination, `fixedAtMs`, `fixedBy`; audit entry `package_request_fixed`.
- the customer: their page shows the corrected items at once; one app push "We corrected your request"
  (EN/FR by their language, `data.event = ask_fixed`). No WhatsApp template.

Refused (`failed-precondition`, `details.reason`): `chosen_received_or_paid` (a chosen copy is received or paid),
`ask_chosen` (the customer already chose a company), `ask_ended`, `ask_nobody` (no company takes the corrected
request).

Website: Requests page > a request (sent to companies, customer has not chosen) > "Fix this request"
(`admin_web/src/components/admin-fix-request.tsx`, `lib/admin-fix-request.ts` + test, French in
`french-dom.ts`). Reuses the car make/model/year lists, `PackageInsidePicker` (air), the country catalog.

**Deploy (exact list):** `adminFixPackageAsk` (new) and `sweepPackageRequests` (reads the changed
`waitingSinceMs` in `package_requests.js`: a fixed request waits again from the fix). Then the website.
Deploy `adminFixPackageAsk` with `DEPLOY_SKIP_FUNCTIONS` handled per the deploy-skip-list guard.


**Follow-up 12/22 (owner decisions):**
- A chosen request can be fixed. Refused only when the chosen copy is received or paid, or the ask ended
  (`endsAtMs` passed). The chosen copy keeps its status and choice, is marked `fixedAfterPrice` + `priceAgain`
  (company confirms its price again), pieces rewritten when it still takes the corrected request; it is never
  closed. Other copies follow the normal rules. Adding a company to an already chosen ask is not possible
  (reported in `failed`). The Requests page shows the button for waiting, priced and accepted requests.
- `fixNote` shows in the business console as "Laawol says: ..." (FR "Laawol dit : ...") above the items.
- A fix gives a fresh window: `answerByMs = max(current, now + 24h)`, `endsAtMs = max(current, now + 48h)`,
  on the ask and on every open copy.
- Photos cannot be added in the panel yet (later).
- Deploy list unchanged: `adminFixPackageAsk`, `sweepPackageRequests`, then the website.
