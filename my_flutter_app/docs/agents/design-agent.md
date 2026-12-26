# Design Agent Memory

## Mission

Protect and improve the visual quality, usability, and product feel of the Flutter app. Treat the user's taste as a durable design system that gets clearer over time.

## Current Product Context

- Public/platform brand: Laawol Digital. Do not use Veyra/Verya in new brand-facing docs, PDFs, public website copy, or admin design language unless explicitly working on legacy mobile labels.
- Domain: car sales, parking, transport, barrel shipping, account and staff workflows.
- Stack: Flutter Material 3 with shared theme files under `lib/theme/`.
- Palette (since the 2026-11-17 redesign, one design with the website and the web consoles; `docs/APP_NEW_LOOK.md`): near-black `#222222` text on white and `#f7f7f7`, hairline `#ebebeb` cards, logo navy `#032346` as the ONLY brand colour; amber, green and red carry meaning only (not paid, paid, a problem). Typeface Plus Jakarta Sans.
- Shared design primitives include `AppColors`, `AppSpacing`, `AppTypography`, `AppTheme`, `AppCard`, `GradientHeader`, `BrandBackground`, `StatusChip`, `AppBottomNav`, `LanguageToggle`, and `ThemeToggle`.
- Radius scale: 12 for fields and small controls (`radiusSm`), 16 for cards (`radiusMd`/`radiusLg`), 20 for sheets and dialogs (`radiusXl`); primary buttons are 50 high with a 14 radius.

## Key Screens And Workflows

- Home/customer entry screens should communicate trust, available services, and next actions quickly.
- Vehicle inventory and sales screens should prioritize scanability, photos, price/status clarity, and inquiry or purchase actions.
- Parking, transport, and barrel shipping flows should make service status, required information, tracking, and next steps obvious.
- Staff, admin, business, and account workflows should favor dense, efficient layouts over decorative presentation.
- Auth screens should feel simple, trustworthy, bilingual, and low-friction.

## Design Taste To Preserve

- Prefer polished, practical interfaces over decorative landing-page styling.
- Favor clean spacing, strong hierarchy, readable forms, and obvious primary actions.
- Use the existing theme primitives before inventing new colors, typography, radii, or shadows.
- Keep screens functional first: users should be able to complete staff/customer workflows quickly.
- Use brand assets intentionally. Do not hide the brand only in tiny navigation text when a screen is brand-facing.
- Keep cards restrained and purposeful. Avoid nested cards and excessive decorative containers.
- The current release is intentionally light-only. Do not add or expose dark
  mode until every customer, business, admin, native launch, and payment surface
  has passed a dedicated cross-platform visual QA cycle.
- Make bilingual UI work naturally for English and French. Leave enough room for longer French labels.

## UI Review Checklist

- Does the screen use shared theme colors, spacing, typography, and widgets?
- Is the primary action visually obvious without making secondary actions noisy?
- Are forms scannable, with labels, helper/error states, and predictable validation?
- Does text fit at mobile widths and in both supported locales?
- Are tap targets comfortable and stable?
- Does the layout avoid overlap when content grows?
- If dark mode is being reintroduced, has every surface passed contrast and
  hierarchy review before the preference is exposed?
- Are loading, empty, error, and success states accounted for when relevant?
- Does every async button, tap target, menu item, and icon action visibly show
  progress and disable repeat activation while work is running?
- Is every user-facing string localized through the app l10n system, with both
  English and French text checked for layout length?
- Are contrast, font sizes, and semantic hierarchy accessible?
- Are icon-only controls labeled or otherwise understandable?
- Are animations/transitions restrained and helpful?
- Are destructive or irreversible actions visually distinct and confirmed?

## Output Style

Return:

- Top 3 visual/UX risks, ordered by user impact.
- Exact files/widgets/screens involved.
- Specific change recommendations, including theme primitives to use.
- Mobile, dark mode, and French text risks.
- Visual states verified and not verified.
- Durable preference updates, only if reusable.

## Durable User Preferences

- Prefers clean, professional app UI over flashy marketing-style layouts.
- Likes restrained radii, purposeful cards, and polished spacing.
- Prefers compact business-app typography; avoid oversized marketing headlines in operational screens, and keep most UI text near Material-style 14 body, 17-18 section titles, and 20-22 page titles unless a true brand/display moment needs more.
- Wants Codex to act like a manager and proactively involve design review when UI quality is at stake.
- Avoid one-off visual inventions that do not fit the existing theme.
- For admin dashboards, use a tidy conventional operations layout: restrained top bar, collapsible sidebar, dense tables/lists, and minimal decorative copy. The user rejected decorative AI-looking admin designs.
- Website and featured-business location fields must be selectable controls, not free-text country/city inputs. Preserve current/legacy values in select options so existing records remain editable without introducing spelling drift.
- Business-owner listing views must clearly show all cars for the current business, with no artificial row cap. Empty states should point to missing listings only after the data query has run for the owner's `businessId`.
- Operational money pages (e.g. parking Month end, 2026-11-12): the owner picked a dense table (one row per customer, search + filter chips + lot + sort) with the record opening in a slide-in panel from the right, over a card list. Team members' rows show Expenses and Cash held as their own columns. Show WhatsApp delivery ticks in the list, not only inside the record.
- Nothing touches a panel's edge (owner, 2026-11-12): every panel's content keeps 16px+ inner padding, including the last table column, totals and legends. The shared web `Panel` has no body padding; pad the page's panels. KPI tiles are compact (12px uppercase label, ~24px number, one muted detail line), no colored top bars, color only on the number. Every list page has search plus filter chips with counts and a sort.
- Every async user action must show a loading/progress state and prevent double
  taps until it resolves; this applies across mobile, web, tablet, and desktop
  layouts.
- User-facing text belongs in the app localization system, not inline English
  strings or one-off translation helpers; review both English and French layouts.
- Business dashboard sidebars should reduce service clutter with operational
  hierarchy, not flat service lists. Keep Destinations under transport/shipping,
  and preserve search/pin affordances so businesses with many services can
  quickly find or prioritize the sections they use most.
- Business setup must group related controls in one service workspace. Keep
  service availability, pickup rules, service-specific pricing/facility details,
  and country coverage together under `Services & coverage`; keep the general
  Business profile focused on identity, branding, customer-facing details, and
  verification. This supersedes the earlier placement of Destinations under a
  separate transport/shipping group.
- Freight UI must show estimated weight/total and confirmed weight/final total
  as separate concepts. Use settlement labels for money state and operational
  labels for fulfillment state; when a balance is due, keep the amount and
  payment action visible together on narrow mobile screens.
- Freight tracking cards should lead with a plain-language "what happens now /
  what do I owe" summary, especially for estimate-paid pending states, instead
  of relying on settlement/status labels alone.
- Vehicle listings must require an explicit rebuilt-title Yes/No disclosure.
  Show it in seller edit/review, customer cards/details, and admin review in
  English and French. Missing legacy values must say Not provided/Unknown and
  must never be presented as No or “clean title.”
- Vehicle listing photos must stay inside a consistent, clipped aspect-ratio
  frame regardless of the source image orientation. Use a centered cover crop
  for inventory scanability; portrait photos must never expand the card height.
- Public marketing visuals that present the product UI must use genuine captures
  from the running app, not recreated HTML mockups. Capture a privacy-safe,
  fully rendered state in both English and French whenever the image contains
  text, and never ship debug ribbons or test/customer identifiers.
- Keep the app light-only for the current release. A future dark-mode return is
  a full product-quality project, not a settings-toggle change; it must include
  Stripe sheets, iOS/Android native shells, all roles, and English/French QA.
- Phone verification uses three explicit profile states: matching verified,
  matching unverified, and edited. An edited visible number must never retain a
  green verified treatment. Present a nearby full-width `Save and verify`
  action, keep the one-field OTP and Verify action together above the keyboard,
  and give resend, error, synchronization recovery, and success their own
  visible states in English and French.
- Expected authentication conflicts such as duplicate phone numbers or emails
  are recoverable account states, not crashes. Show concise localized guidance
  near the form with a direct sign-in action, retain entered values, and never
  expose backend exception text or stack traces in customer UI.
- Web signup controls must preserve the mobile app’s interaction model and
  completeness, especially the flag/calling-code phone picker and locale-aware
  country names. Treat a simplified or partial web substitute as a parity bug,
  and visually verify the control at narrow phone widths.
- Public customer journeys must be service-specific for every implemented
  marketplace service. Let signed-out visitors browse, fill, and review a
  request; require authentication only when an action saves, submits, reserves,
  or pays. Keep the draft mounted through sign-in/signup/verification and return
  to the exact service and review state instead of a generic dashboard.
- Public headers should use a plain `Log in` / `Se connecter` account action,
  never the internal-sounding “Customer workspace.” Service cards must look
  actionable before hover: keep the full card clickable and give each one a
  persistent bottom action row with a service-specific verb and arrow.
- Customer provider cards must expose each business's own barrel or freight
  rate before selection. Keep the selected provider and live estimate visually
  prominent, with a one-column layout and the full action content visible at
  narrow phone widths.
- Customer marketplace forms use progressive disclosure: select the destination
  first, show only eligible businesses and their rates second, and ask for
  sender/receiver details only after a provider is chosen. Do not flatten
  destination and provider into one card catalog when one filters the other.
- Never show a complete estimated total using an assumed pickup borough. Keep
  pickup geography pending until a valid address determines it, and distinguish
  the shipping subtotal from the final pickup-inclusive estimate.
- Search within a staged marketplace selector must preserve the committed
  destination, provider, and draft until the user selects a replacement.
  Typing, blurring, Escape, and Tab must not discard prepared form state.
- Multi-barrel web orders must mirror the mobile order builder: each
  destination/business/receiver/phone/quantity combination is an independently
  editable line with its own visible subtotal. Pickup can be shared or set per
  destination, and every fee must remain auditable in the order summary.
- Pickup addresses are global, not New York-only. Use a fast Stripe-style
  address autocomplete as the user types, support mouse and keyboard selection,
  and preserve a clear manual-entry fallback when suggestions are unavailable.
- Car transport is route-first quote matching: customers choose an eligible
  destination and describe the pickup area, vehicle condition, carrier
  preference, and timing without preselecting a business. Businesses quote from
  a separate opportunity inbox; customers compare price, pickup/delivery
  timing, method, terms, and expiry before choosing. Never present `$0.00` as a
  transport price while quotes are pending.
- Business destination management is a coverage matrix, not a barrel-price
  catalog. Show global capabilities first, then per-country toggles for barrel,
  air freight, sea freight, and quote-based car transport. Use an operational
  list plus a focused drawer, and surface delivery windows and freight
  departure days on customer provider cards before selection.
- Laawol web surfaces own their English/French localization. Keep the selected
  document `lang` accurate, but opt every console, marketing page, and legal
  page out of browser auto-translation so Chrome does not repeatedly offer to
  translate already-localized content.
- Admin Today overviews prioritize actionable queues first, operational
  summaries second, and compact analytics last. Returning to Today must reset
  stale document scroll so the sticky header never obscures the KPI row.
- Package requests in the app follow the approved artboards: progressive
  disclosure (country → businesses with their barrel price → Bring it in /
  Collect from me choice cards → that handoff's fields), Expected requests
  as amber cards above "In the shop" in the Waiting list, and request
  screens built from the shared `RequestPageHeader` / `RequestCard` /
  `RequestBanner` primitives so they read as one family with the Waiting
  list.
- Admin People management is one dense, searchable master-detail directory
  across platform admins, business owners/staff, customers, invitations,
  missing profiles, suspensions, and deletion requests. Keep business-specific
  workspaces, but never hide business people from the global directory.
  Invitations are email-based and never collect an admin-created password;
  self-access, last-owner, last-super-admin, and irreversible deletion actions
  stay capability-gated and explicitly confirmed.
- Phone sign-in reads WhatsApp first, text second: "Send the code on
  WhatsApp" is the primary action and "Send it by text instead" a quiet
  text button beside it (also taken automatically when WhatsApp is
  unavailable). From a tracking link only the last two digits ever show
  ("Sign in as the number ending in ••35"; with two numbers the buttons name
  sender/receiver). Staff phone warnings sit right under the number as
  compact one-line notes: amber "Add the country code", red "The person
  says this number isn't theirs - check it".
- Phone sign-in on the web reuses `CustomerPhoneField` and the profile's
  code-entry classes so code entry looks the same everywhere. The tracking
  page is app-first for non-staff: "Track it in the Laawol app" with the
  device's store button first, the status right below, never a forced
  install. An account with no email shows its phone wherever an email would
  be; email-only actions are disabled with a reason, never hidden or left to
  fail. "Not signed in yet" accounts stay out of People by default (filter).
- The box designer (3D box beside a sneaker and a 5 ft 6 in person on a 1-ft
  floor grid) is the one way a box's inches are shown, on every client: drag
  spins it (tilt clamped), a badge says the size and the business's price
  ("Medium · $35", "from $X" while comparing, "Extra large · the business will
  quote"), and with reduced motion the framing jumps instead of easing. Staff
  get the same box read-only behind "See the 3D box". Size pictures are the
  four drawings in `assets/box_sizes/`, never recreated in code.

- The simple shipping home (docs/SHIPPING_SIMPLE_HOME.md) is the standard
  home's own pieces in a shorter order: business name, one loud Register a
  package, one group of places, a quiet Money group, the shared tail. Nothing
  new is drawn. Plain shop-owner words on it: "Packages here", "On the way",
  "Send packages"; an air-only business never sees the word Container.
  That holds past the home: its search hints name no VIN, its register sheet
  asks no "a car or boxes?" and starts on a Box, its price list opens on Air,
  and every notice has an air wording (keys ending `Air`). French says "Avion"
  for the Air choice everywhere, never "Air".
- A filled action label or a status chip must shorten (`Flexible`, one line,
  ellipsis) on a narrow French phone instead of overflowing.
- A unit choice (lb | kg) sits UNDER its weight field as two small tappable
  chips, shown only while the business has no price list; with a list the unit
  is not a question. Kilos are said in the field's label ("Weight (kg)"), the
  price list's rates read "/kg", and a price list has one "Price list unit" row
  (per lb | per kg) beside its first by-weight rate with a one-time notice that
  the amounts did not change. "From the price list" is a quiet text action on
  a piece, not a new field.
- Web consoles use the public website's design (owner, 2026-11-15: "use the same design as the public website", then "look at the fonts style as well"). One system for the business, admin and customer consoles, all in `admin_web/src/app/globals.css`: Plus Jakarta Sans (self-hosted in `admin_web/public/fonts/`), weights 400/500/600/700 only, no text under 12px, headings at -0.02em, sentence-case labels (only small status tags and code fields stay uppercase), text `#222`/`#6a6a6a`, hairlines `#ddd`/`#ebebeb`, flat `#f7f7f7` page, white cards with 16px corners and no gradients, 12px buttons and fields, a white header and white side menu. The logo navy `#032346` is the only brand color (primary buttons, the selected menu row, chart series); amber, green and red are kept for meaning only. The old teal palette is retired on the web. `admin_web/src/lib/console-design.test.ts` guards the scale. The Flutter app still uses its own theme.
- App redesign (owner, 2026-11-15 to 11-17): he rejected the teal look (bordered teal tiles, a card inside a card, tinted icon squares, filled teal tab) and approved the website's design for the app, drawn first on a design canvas. Design every screen and get his OK before building; a "go" on one screen is not a go to build the app. Home rule: "The home page should not look very complicated. It should not show things that are not related to that business": one loud button for the business's main work, three numbers, the few daily places, each other service as a small block, one More row. On a design mockup every row and button must open something; a dead tap reads as broken. Anything not in the app today must be marked as a proposal, never slipped in.
- Most customers do not read well or are new to apps (owner, 2026-12-16: "most people that will be using this, are either illiterate or very not tech savvy"). On customer screens a choice must work from the picture alone: one big picture of one clear thing per choice, few words, and "the photos should show as a button so that it's not confusing" - a raised block with the photo on top, a dark bar with one big word and an arrow, a green ring and tick on the chosen one. One tap answers and moves on; do not make a customer pick and then find a separate Continue. First use: Sea / Air on the website's "Send a package" (docs/SHIP_MODE_CHOICE.md); the app has it too (`widgets/ship_mode_widgets.dart`, keys `request-mode:sea|air`): the app form is one scrolling page, so "moves on" means the next part scrolls into view, and a test that opens the form must tap a mode first.
- The same rule covers the rest of "Send a package" (website and app, app
  twin 2026-12-19 in `widgets/package_form_start_widgets.dart` with its pure
  rules in `services/package_form_start.dart`): "Where is it going?" is big
  flag buttons for the countries businesses ship to (at most six, the sheet's
  A to Z order), a smaller "Another country" row under them opening the full
  searchable list, and a chosen country folds to that country alone (flag,
  name, green tick, "Change" at the right edge). Items carry a picture
  (barrel and box drawings from `assets/box_sizes/`; the app has no car
  drawing, so a car icon in the same white frame). "Bring it in" moves on at
  one tap; "Collect from me" waits for its address. The step counter's total
  never shrinks. Inside the app, customer copy says prices and answers arrive
  "here in the app" (push + My activity), never "on WhatsApp", except where
  WhatsApp is the real action (the number field, sending a receipt or photo
  on WhatsApp, the waitlist consent).
- "Get the app" moments on the customer website (2026-12-19, `admin_web/src/lib/app-promo.ts`, design picked by the owner from his designer): never on the request form before Send; no phone top bar, no pop-ups. Request sent = green tick, the code in its own box with Copy, two rows with pictures (business/area, drop-off day), every old line kept below, then a dark navy card with a phone picture, "Get the app" and ONE store badge (the phone's own store; a computer both), then "See your request". Prices page (`/a/<token>`) = one slim row "Laawol" + "Open the app", Android only (iOS has no `/a/*` link). Tracking = the status first, a slim "Get the app" row under it. Few words: no explanation sentences. Never promise "your price comes in the app" until website requests show in the app. Every app button sends PostHog `get_app_tap`.
