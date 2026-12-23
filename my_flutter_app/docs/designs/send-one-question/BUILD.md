# Send a package: one question per screen (app 1.0.51)

Owner approved 12/22/2026 (design canvas "Send a package: one question per screen").
The four `.dc.html` files next to this note are the approved screens (HTML mock-ups:
read them for layout, sizes, colors and words).

## Why

PostHog 12/22: of 13 customer phones, 3 got stuck at the drop-off/pickup step and
others never got past the items. The form is one long scrolling page: after adding
a box the next question is below the fold; the handoff choice is two text cards;
an unavailable card is grayed and does nothing when tapped (rage taps); pickup opens
a full address form mid-page. Most customers read poorly: pictures first, few words.

## What changes (package request form, `lib/screens/package_request_form_screen.dart`)

1. **One question per screen** for the steps items -> handoff -> pickup address
   (only for pickup). Each screen: back button, "Step N of M" + progress bar
   (reuse `RequestProgress` / `requestProgressOf`, `RequestStep`), big title,
   one short line, content, a bottom bar. Later steps (prices/compare, when,
   people, send) keep working as today; it is fine for them to stay as they are
   on one screen after the handoff, as long as the three steps above each get
   their own screen. Back goes to the previous step without losing answers.
2. **Items screen**: 2-column grid of big picture tiles (existing catalog items).
   Tap a tile = add one. A picked tile shows `− count +` (minus to 0 removes it).
   Bottom bar: "You are sending: 2 boxes" + full-width **Next** (disabled until
   at least one piece). Keep every existing item rule (barrel price hidden, air
   devices with price paid / new-second-hand / brand-model, cars, per-lb, etc.):
   those detail fields still appear after picking, exactly as today.
3. **Handoff screen** "How does it get to the company?": two big PHOTO buttons like
   the Sea/Air ones (`TravelModeQuestion`): `assets/images/handoff-dropoff.jpg`
   "I drop it off / I bring it to the company's office" and
   `assets/images/handoff-pickup.jpg` "They pick it up / The company comes to my
   home", a chevron, one tap moves on (keep `handoffTap` logic). An option nobody
   offers is **hidden, not grayed**; if only drop-off is offered, show one button and
   a short gray note ("Here, no company picks up yet."). If neither, today's message.
4. **Pickup address screen** (only after "They pick it up"): big
   **"Use where I am now"** button (geolocator + geocoding, already in pubspec;
   ask permission only on tap; on failure say so and leave typing), "or type it"
   divider, the existing address search (`StructuredAddressFields` with its
   suggestions), apartment field. Bottom **See prices** enabled once an address is
   chosen; it does what reaching the prices does today (`_seePrices`).
5. **Listen button** on each of these screens (top right): reads the screen's
   question and the choices aloud in the app language (EN `en-US`, FR `fr-FR`)
   with `flutter_tts` (new dependency; pin a current stable version). Tap again =
   stop. Shared widget, e.g. `lib/widgets/request_listen_button.dart`.
6. **WhatsApp help line** at the bottom of each of these screens: "Need help?
   Message us on WhatsApp" opening the existing Laawol support WhatsApp link
   (reuse whatever the app already uses; search `wa.me` in lib/services).
7. **Analytics**: one `$screen` per step, not two (fix the duplicate where+handoff
   logging); a named event `handoff_tapped {choice}`; keep `_trackScreen`.

## Rules

- Every new string in BOTH `app_en.arb` and `app_fr.arb` (+ `@` descriptions in fr
  too: there is a key-parity test), then `flutter gen-l10n`.
- Read first: `docs/agents/design-agent.md`, `flutter-architecture-agent.md`,
  `testing-agent.md`, and `/Users/hashimniane/Downloads/Abdoullaye_sow_project/docs/ENGINEERING_GUARDRAILS.md`.
- Touch targets ≥ 44 pt; 16 px+ panel padding; US dates; no emoji.
- Do not break: guest (names hidden) flow `_namesHidden`/`_askEveryone`, business
  link flow `_fromBusinessLink`, Guinea→USA form (separate screen, leave alone),
  saved drafts restore, language switch keeps answers.
- Tests: update existing widget tests that assume one long page; add tests for:
  stepper −/+, Next disabled with no items, hidden (not grayed) handoff option,
  pickup screen only after pickup, back keeps answers, listen button calls TTS
  (fake), help line present, l10n parity. `flutter analyze` clean, full
  `flutter test` green.
