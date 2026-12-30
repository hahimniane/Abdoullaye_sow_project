# Flutter Architecture Agent Memory

## Mission

Keep the Flutter codebase coherent as features grow. Protect navigation, state management, localization, Firebase integration, shared widgets, and module boundaries.

## Current App Shape

- Entry point: `lib/main.dart`.
- App shell: `MaterialApp` wrapped in `MultiProvider`.
- Providers currently include `LanguageProvider`, `AuthProvider`, and `ThemeProvider`.
- Themes live in `lib/theme/`.
- Localization lives in `lib/l10n/` with English and French ARB files.
- Screens live in `lib/screens/`.
- Shared widgets live in `lib/widgets/`.
- Services live in `lib/services/`.
- Models live in `lib/models/`.
- Data catalogs live in `lib/data/`.
- Firebase options are in `lib/firebase_options.dart`.

## Current Routing Notes

The app uses named routes in `MaterialApp.routes`, including:

- `/splash`
- `/`
- `/login`
- `/signup`
- `/forgot-password`
- `/customer_home`
- `/park`
- `/barrel`
- `/transport`
- `/sell`
- `/tracking`
- `/my-purchases`
- `/purchase-management`
- `/destination-countries`
- detail routes that expect typed `ModalRoute` arguments
- staff and user-management routes

When adding routes, update route names consistently and verify argument types at navigation call sites.

Route audit command:

```sh
rg -n "pushNamed|pushReplacementNamed|pushNamedAndRemoveUntil|routes:" lib
```

When changing navigation, compare every named route call against `MaterialApp.routes` in `lib/main.dart`. Flag any route string used by screens but missing from the route table. Current route-sensitive areas include account profile, wallet, business management, destination countries, staff management, purchase management, and detail pages.

**Business accounts never stay on the customer side** (owner report 2026-12-26). Sign-in screens opened from customer pages (My activity, tracking, the login screen with `returnToPrevious`) go back where they started, so they never route a business account themselves. The one place that does is the root `BusinessAccessRouter`: every profile lookup that newly gives business access after the app opened bumps `businessAccessGainedCount` (`lookupOpensBusinessSide` in `auth_profile_gate.dart`), and the router opens `/staff-home` unless that route is already anywhere in the stack (`rootRouteNames` observer). A new sign-in path needs no routing of its own; do not add a second bump. A failed lookup for a signed-in account retries at 5/15/30/60 s and when the app comes back to the front (`profileRetryDelay`, `retryProfileIfMissing`), so customer screens are never final for it.

**Page videos ("How this page works", docs/PAGE_VIDEOS.md, 2026-12-28).** A customer page gets its clip by dropping `PageVideoButton(pageId: PageVideoIds.x)` near its title (`lib/widgets/page_video.dart`); it shows the Watch how pill only when the manifest lists an app clip in the app's language and opens it by itself once per clip version. Anything else that takes the whole screen by itself must call `PageVideoService.shared.hold(owner)` / `release(owner)` (the customer home holds from the tour check until the tour closes), or a clip can open on top of it. Routes and sheets need no hold: the button checks that its route and every enclosing route are current and its tab is showing (`TickerMode`). It reads `AuthProvider` only once a clip exists, so screen tests with a partial fake auth are unaffected; tests inject `service`, `controllerFactory` and `audience`.

## High-Risk Domains

- Auth roles and staff/admin/business permissions.
- Stripe purchase, deposit, and full-payment flows.
- Firestore document fields used by models and services.
- Destination country catalogs and fallback behavior.
- Barrel, transport, purchase tracking, and receipt generation.
- Generated localization and bilingual route/screen copy.

## Architecture Preferences

- Follow existing Provider and service patterns unless a change clearly requires a larger migration.
- Keep shared UI in `lib/widgets/` when multiple screens use it.
- Keep business logic out of widget build methods when it can live in services, models, or small helpers.
- Do not duplicate localization strings across screens; add keys to ARB files and regenerate when needed.
- Prefer explicit model methods for serialization/deserialization rather than ad hoc map access in screens.
- Keep Firebase calls behind services where practical.
- Be careful with dirty worktrees. Many files may already contain user or generated changes.

## Review Checklist

- Are imports organized and unused imports removed?
- Does the change respect existing provider ownership?
- Are async calls handled with mounted checks where UI state may update after awaits?
- Do async user actions expose a loading state, disable repeat activation, and
  reset in `finally`?
- Are route arguments typed and validated at both sender and receiver?
- Are localization keys present in English and French, generated files updated,
  and dynamic values represented with ARB placeholders?
- Did the change accidentally create a second source of truth?
- Are shared widgets still reusable and not overloaded with screen-specific logic?

## Output Style

Return file-specific findings or changes, with attention to cross-screen effects. When proposing refactors, separate required fixes from optional cleanup.

## Durable Architecture Lessons

Add future project conventions and repeated architectural decisions here.

- For public marketing business features, audit every existing public business
  surface before claiming business counts are private. Use curated public
  collections or callables for marketing-safe records, and avoid reading the
  private `businesses` collection from public website code.
- Admin website curation has two authorization planes: direct client
  Firestore/Storage writes and Cloud Functions callables. Keep WebsiteView
  manage gating, Firestore/Storage rules, and
  `requireAdminCapability("website")` in sync; prefer callables for privileged
  featured-business publishing and deploy rules from
  `my_flutter_app/firebase.json`, not the admin web hosting config.
- Website and featured-business location entry must use selectable country/city
  controls instead of free text. Derive admin options from registered business
  data plus legacy featured records unless a dedicated catalog is introduced.
- Business dashboard car visibility depends on `cars/{id}.businessId`.
  Business-owner listing queries must stay uncapped and scoped to the owner's
  `businessId`; legacy/default migrations should only fill missing
  `businessId` values and must not overwrite cars already assigned to another
  business.
- Laawol collects customer payments on the platform account, but business-owned
  service revenue should be paid directly to the responsible business through
  Stripe Connect transfers after payment success. Do not design escrow or
  delivery-gated payout flows unless the user explicitly changes this rule.
- Treat Laawol as a marketplace/payment facilitator and each registered
  business as the independent provider responsible for listings, goods,
  fulfillment, delivery timing, and performance. Account creation, business
  applications, and every paid customer flow must use versioned bilingual
  acceptance contracts. Production payment callables must reject missing or
  stale acceptance and store canonical user/action/locale/timestamp evidence.
- Async button/tap actions must use shared loading-state patterns where
  practical, show visible progress on all platforms, prevent double submits,
  and clear the loading flag on success, error, and cancellation.
- New or changed user-facing strings must use `AppLocalizations` and ARB
  placeholders. Do not add hardcoded English UI text or local `copy(en, fr)`
  helpers when an ARB key is the right source of truth.
- Destination availability is service-specific. Freight requires an air or sea
  per-kg rate, barrels/shared barrels require a barrel rate, and quoted car
  transport requires only an approved active destination. Do not reuse the
  barrel-only `isAvailable` predicate for another service.
- Business destination docs now use `destinationCoverageVersion: 2` and a
  `serviceAvailability` map with `barrelShipping`, `freightAir`, `freightSea`,
  and `carTransport`. `isActive` is the aggregate query flag for "at least one
  service is enabled." Explicit `false` entries override legacy rate inference;
  keep old-doc fallbacks only at model/callable boundaries.
- Every `CustomerOrder` marked trackable must have a registered source/parser in
  `CustomerTrackingRepository` and an appropriate tracking card/action before
  Orders routes it to `/tracking`.
- Freight pricing is a two-stage contract: the booking charge is a provisional
  estimate, a business-only weight confirmation creates one deterministic
  versioned settlement, and fulfillment/payout stays locked until that
  settlement is complete — except pay-on-arrival, which is secured by a
  saved card (`card_saved`) and progresses unpaid (`due_on_arrival`) until
  the business marks arrived. Preserve estimated and final amounts separately;
  never overwrite the estimate or treat operational status as payment status.
- Stripe payment-sheet flows must separate three phases: create a pending
  server record, present the sheet, then confirm completion. Cancel the pending
  record only when sheet presentation fails; never cancel after presentation
  succeeds merely because the confirmation request failed. The webhook and
  stale-payment reconciler must be able to finish that charged transaction.
- Car deposits and full purchases must lock the car document in the same
  Firestore transaction that creates the pending purchase. Completion and
  cancellation may update the car only when `reservedPurchaseId` still matches.
- A paid barrel destination increase is its own Stripe payment type with a
  stable request ID and reconciliation route. Compute the new shipping total as
  the per-barrel rate multiplied by shipment quantity; preserve the old
  destination until the adjustment payment succeeds.
- Store rebuilt-title disclosure as nullable `isRebuiltTitle` for legacy
  compatibility, require a real boolean on new vehicle listings, and preserve
  null as an explicit unknown display state. Never default missing values to
  false or infer a clean title.
- The current release is light-only: lock Flutter, Stripe PaymentSheet, iOS
  `UIUserInterfaceStyle`, and Android night resources to light, and do not read
  the legacy `theme_mode` preference. Reintroducing dark mode requires an
  explicitly versioned preference and complete UI/native/payment QA.
- `CustomerHomeScreen` owns nested tab navigators that deliberately absorb
  unknown routes by returning the tab root. Full-screen global flows such as
  business onboarding must navigate with `rootNavigator: true`; a route merely
  existing in `MaterialApp.routes` does not prove a nested call can reach it.
  Cover global navigation helpers with a nested-navigator widget regression.
- Customer attachment flows must follow select → validate → review → commit.
  Images need a local preview plus Cancel, Replace, and explicit Upload;
  videos/documents need filename and size review without buffering the full
  native file. Preserve the draft caption on cancel or upload failure, retain
  the pending attachment for retry, and keep picker/review/upload actions
  guarded against duplicate activation.
- Support thread escalation must be visible where users are actively chatting,
  not only in the scrollback. Keep the ask-admin action or already-escalated
  state persistent near the composer. Normal unresolved escalation obeys the
  response window, but urgent backend-supported reasons can be submitted before
  that window unlocks.
- Optional/domain normalization must preserve absence as absence. Display
  sentinels such as `Unknown` must never enter typed identifiers such as
  currency codes, roles, collection names, or business IDs; apply display copy
  only after typed fallbacks and validation have run.
- Business profile parking location is address-first. Manual latitude/longitude
  entry should stay hidden from business users; nullable coordinate fields are
  backend metadata only. Preserve them when the saved address is unchanged, and
  clear them only through an explicit stale-coordinate path when the address is
  edited.
- Customer web pricing must display the server-projected provider rates already
  returned by the destination callable: barrel per-unit rates and freight
  air/sea per-kilogram rates. Keep checkout payloads price-free so the backend
  remains authoritative. Car transport stays quote-only, and freight pickup
  keeps the final total pending until an authoritative quote exists.
- Hosted Stripe Checkout must have both a same-mode registered webhook and an
  authenticated return-session recovery path. Recovery retrieves the Session
  from Stripe, validates its user/type/record metadata and attached Firestore
  record, binds the Checkout-created PaymentIntent, and reuses the idempotent
  reconciliation path. Redirect only after persisted payment success.
- Shared destination projections can contain prices for more than one service,
  so web eligibility must mirror `BusinessDestinationOption.isAvailableFor`:
  approved/active business, exact enabled service, destination availability,
  and a positive finite service/mode rate. A price alone never proves that the
  business offers that service. When one customer service exposes this class of
  mismatch, audit every service selector rather than waiting for separate user
  reports.
- Car transport `flowVersion: 2` is an unassigned quote marketplace, not a
  first-provider booking. The server derives eligible businesses and creates
  deterministic top-level `transportOpportunities` and `transportQuotes`
  documents. Opportunities expose only tracking, destination, coarse pickup
  area, vehicle, and schedule preferences; exact contact/address/owner/VIN/
  notes remain private until the customer transactionally selects one quote.
  All v2 quote, cancellation, selection, and fulfillment mutations stay behind
  permission-checked callables. Preserve assigned `flowVersion: 1` records.
- Destination coverage v2 uses an exact four-key `serviceAvailability` map
  (`barrelShipping`, `freightAir`, `freightSea`, `carTransport`) gated by the
  parent business services. Legacy active/rate fields may infer barrel or
  freight only; generic activity must never infer car transport. Preserve
  optional delivery min/max days and normalized air/sea departure weekday
  arrays, and snapshot the chosen freight schedule on booking.
- Marketplace personnel administration has one server-owned access model across
  Flutter and web. Platform sections resolve from the configured admin role and
  fail closed; `role == admin` is never blanket authorization. Personnel reads
  use the redacted, paginated `listMarketplacePeople` /
  `getMarketplacePerson` callables instead of direct `users` collection
  listeners. Create access with expiring invitations only—administrators and
  business owners must never choose or share another person's password.
- Invitation acceptance may omit an invitation ID only when the server can
  resolve exactly one unexpired pending invitation for the verified caller UID
  or email. Zero or ambiguous matches fail closed. Preserve last-super-admin and
  last-business-owner protections across suspension, demotion, ownership
  transfer, and account-deletion workflows.
- Guest checkout on the customer web console uses an anonymous Firebase session
  plus a contact block, not a `users/{uid}` profile. The console router must
  not treat that sign-in as account boot (`getIdToken(true)` + profile spinner):
  that races `signInAnonymously` and unmounts the guest panel. After Continue
  as guest, resolve the submit that opened the sheet so Stripe starts; do not
  dump the customer back on Review & pay. A signed-in customer never carries
  the guest block.
- Guest `/pay/return` must confirm from the Stripe Checkout Session id in the
  URL. Do not require a still-alive anonymous Firebase user, and do not
  `location.replace("/")` on success for anyone without a customer workspace
  — that is the sign-in screen. Resume the same `barrelOrder` id; the Session
  id is the capability. Signed-in customers still auto-return to the console.
- Business headquarters lives on the business document (`addressLine1`, city,
  country, US state, optional postal). Extra `officeLocations` stay optional.
  Never auto-write HQ into the `officeLocations` subcollection. Customer
  drop-off synthesizes a default office from HQ only when `addressLine1` is a
  real street; city-only leftovers must not become a drop-off address.
  Every "bring to office" flow uses `OfficeLocationPicker` (inject
  `service:` in tests): HQ appears only after the active-locations read
  returns empty. Loading shows a spinner and a failed read shows Retry -
  falling back to HQ there told customers it was the only drop-off.
- Barrel `in_transit` needs a container / booking / BOL number (≥ 4 chars) on
  the merged document. A business may write `containerNumber` from the Barrels
  console without Terminal49. Do not require `trackingProvider: carrier_api`
  for that move; automated tracking stays optional. Freight still cannot
  client-write `containerNumber`. A Terminal49-owned number
  (`trackingProvider == carrier_api`) stays server-owned.
- Customer destination catalogs come from
  `listActiveBarrelDestinationOptions`, not a customer `businesses` list or
  `destinationCountries` collectionGroup (those are staff/admin). A failed
  callable must surface Retry, not an empty “No freight businesses yet”
  state. Decode HTTPS-callable payloads with `callableMap` —
  iOS returns nested `Map<Object?, Object?>`.
- Resume an unpaid barrel with `createCustomerCheckoutSession` +
  `resumeRecordId` (or `barrelOrder` when `orderId` is set). Do not mint a
  second `barrelOrder` via `createBarrelShipmentPaymentIntent`.
- Customer inbox bell belongs on Home, Shipping, Activity, and Settings.
  Bell taps use `routeForNotificationData`: barrel/freight/parking/transport
  status → `/orders` with inner tab + record; `shipment_tracking_update`
  still → `/tracking`. Register `/orders` and `/freight-quote` on the
  nested customer tab navigator, not only `MaterialApp.routes`.
- Anything that opens a screen at launch (notification tap, tracking link)
  parks itself and waits on `AppLaunchGate` (`lib/navigation/`); the splash
  calls `markReady()` after replacing itself. Push taps also wait for the
  role (`PushNotificationService.setAudience`, null while it loads); the
  decision is the pure `decideNotificationTap`. Never push from a service
  before the gate opens - the splash's pushReplacementNamed replaces it.
- AuthProvider role lookups take an `AuthLookupGuard` ticket and re-check it
  after every await; logout goes through `_clearProfileState` (admin role and
  platform access included). Provider errors are codes (`AuthFailure`,
  `SignUpFailure`) that screens localize with `authFailureMessage` - never
  `'$error'` or Firebase's English message in a snackbar.
- Firestore streams/futures belong in State (initState/didUpdateWidget, or a
  cache keyed by their inputs), never in build: a rebuild re-subscribes and
  swaps the content for a spinner. Show a spinner only when there is no data
  yet.
- Listeners on ever-growing sets are bounded, never whole: open work live
  and whole, history as an ordered growing page with "Load more", counts from
  `count()` (never a page's length), a link to an old record read by id. The
  containers screen's `ContainerFeed` is the reference: open boxes + waiting
  lines whole, arrived boxes paged by `arrivedAt` with their lines by
  `containerId in` (`planIdChunks` keeps unchanged groups open), `focus()` for
  a detail opened from a link, and the rest of every split package read by
  `rootLineId in` so group money stays exact. Business-owned lists a business
  must see whole (its own car listings) stay whole; the admin's cross-business
  copy pages.
- Records written for a business query by that `businessId`: rules prove
  `canManageBusiness` from the equality filter. An unscoped query works for
  admins only and fails permission-denied for staff.
- AppGate must probe `appConfig` before treating connectivity_plus `none`
  as offline. iOS Simulator 26.x reports `none` on cold start while the
  network works. `AppGateProvider.localEmulator()` stays a full bypass for
  Maestro only — do not disable the gate for a physically offline device.
- Bluetooth LE goes through `flutter_blue_plus` pinned to 1.36.8, the last
  BSD-3 release: 2.x needs a paid commercial licence for for-profit use and
  pings a licence server at build time. Do not bump it without the owner's
  decision. Keep radio code behind `PrinterTransport` (`label_printer.dart`)
  so everything else is testable with `test/fixtures/fake_printer.dart`.
- The app language lives on the phone (`LanguageProvider`) AND on the
  profile as `users/{uid}.preferredLanguage` ("en" | "fr"), saved by
  `ProfileLanguageSync` (`lib/services/`, run by `ProfileLanguageSyncHost`
  in `main.dart`) on start, sign-in and every switch, through
  `updateCustomerProfile` with only `{preferredLanguage}`. Server-written
  pushes pick their language with functions `notification_settings.js`
  `recipientLanguage(user)` - the one helper; never re-derive it. The
  inventory sale push and the staff activity alerts (functions
  `staff_activity_alerts.js`: "Car parked" `parked_car`, "Package saved"
  `container_line`, grouped per person in 10-minute windows) have French
  copy; `sendPreferenceNotification` itself takes one title/body. A
  deliveries-only person's copy never carries a package's price.
- Platform activity alerts (functions `platform_activity_alerts.js`) tell
  platform admins (`superAdmin`, `operationsManager`) about cars, packages
  and shop sales in every business: type `platform_activity`, preference
  `platformActivity`, one 10-minute window per business, flushed by the same
  `flushStaffActivityAlerts`. Never a business's own owner (they get the
  staff alert). Someone joining a business as staff is
  `business_member_joined`, sent at once through
  `notifyAdminsForPlatformEvent` (preference `businessActivity`). A new
  event kind for admins goes through `platformEventFor` + the tally; do not
  add a second admin feed.
- "Received by" pickers list everyone the server accepts: `users` whose
  `businessId` is the business plus the business's `ownerUid`
  (`withBusinessOwner` in `lot_ledger.dart`). A users query alone can miss an
  owner whose profile never got `businessId`.
- Package labels printed from the phone (M221 or the 4 x 6 system dialog)
  read `getPackageLabels` and draw `layoutPackageLabel`; never re-derive the
  label from Firestore lines on the phone. The dart:ui bitmap renderer is
  injected into `LabelPrintSheet` so widget tests (fake async) pass a fake.
- `SnackBar` with an `action` persists until tapped (Flutter's `persist`
  defaults to true then); `showSuccessSnackBar(actionLabel:, onAction:)`
  passes `persist: false` and a longer duration.
- Zelle bank checks (docs/ZELLE_BANK_CHECK.md): pure logic in
  `lib/services/zelle_check.dart`, callables in `zelle_check_service.dart`
  through `callContainerCallable`, so each sheet hands its own (test) caller
  to `ZelleCheckService(caller: ...)`. Plaid Link stays behind
  `BankLinkLauncher`; only the owner opens `BankZelleSettingsScreen`. A new
  Zelle payment surface uses `offersZelleCheck` / `showsBankConfirmedChip`
  and `showZelleCheckSheet` with its `ZelleCheckKind`, never its own rules.
- Package requests (docs/PACKAGE_REQUESTS.md §8): pure rules in
  `lib/services/package_requests.dart` (one `PackageRequest` reads both the
  Firestore doc and the `getPackageRequestByToken` projection), calls behind
  `PackageRequestService` (fake: `test/fixtures/fake_package_requests.dart`),
  refusals mapped by `details.reason` in `requestRefusalText` - never the
  server's English `message`. The containers screen owns one
  `PackageRequestFeed` shared by Requests and the Waiting list's Expected
  section (like `ContainerFeed`). Only the token projection carries the
  business phone and hours, so the customer estimate page reads by token
  and uses the sender's own doc as a change trigger. `/e/` and `/r/` links
  ride `PackageLinkService` (parked until `AppLaunchGate`). Received takes
  exactly the request's pieces by id (the server refuses an unknown id), so
  the counter edits prices, not the piece list.
- Calendar-day windows ("today .. +60 days") are counted with
  `DateTime(y, m, d + n)`, never `add(Duration(days: n))`: across the end of
  daylight time the Duration lands on the evening before and a day-picker's
  `day()` drops the last day.

- French money on screen is `formatLotCents` ("190,00 $"), following the
  app language set by the shell (`setMoneyDisplayLanguage` in main.dart);
  freight keeps its deliberate en_US `freightMoney`. Piece words in French:
  baril / carton / autre, a piece in general "colis" (all clients and the
  server's WhatsApp words). Nobody is shown by uid: `personDisplayName`
  (fullName, displayName, name, email), then "Team member" / "Business owner".
- Store transfers (docs/INVENTORY.md v5): pure rules in
  `lib/services/inventory_transfers.dart` (model, tabs and counts, card
  state, permissions mirroring the callables, requests, refusals), reads
  behind their own `InventoryTransferSource` (not `InventorySource`: seven
  test fakes implement that), subscriptions owned by `InventoryTransferFeed`,
  which reads nothing until the stores are known and nothing in a
  single-store business. Staff of one store read `fromStoreId ==` and
  `toStoreId ==` and merge (`mergeLiveById` in `firestore_query_spec.dart`);
  the rules refuse an unscoped list. A new read surface for a new collection
  gets its own source interface the same way.
- Phone accounts (docs/PHONE_ACCOUNTS.md): pure rules in
  `lib/services/phone_accounts.dart` (refusals, challenge/verify answers,
  My packages model + `groupMyShipments`, tracking `TrackingSignInHint`,
  `RecordPhoneFlags`, `ResendCountdown`); every call goes through ONE
  callable `phoneAccount` with `{action: ...}` in `PhoneAccountService`
  (`callContainerCallable`, injectable caller). Refusals map by
  `details.reason` in `phoneAccountRefusalText`
  (`lib/widgets/phone_account_widgets.dart`). The code screen is
  `PhoneSignInScreen` behind `PhoneSignInClient` (AuthProvider-backed
  `AuthPhoneSignInClient`; fake `test/fixtures/fake_phone_sign_in.dart`);
  it pops a `PhoneSignInOutcome` and the caller navigates. Every phone
  sign-in ends in `AuthProvider._afterPhoneSignIn` (waits for the auth-event
  role lookup, then reads the profile again) so a brand-new SMS account's
  profile, written by `completePhoneSignIn`, lands. The SMS merge proves the
  number on a SECONDARY app named `phone-proof` built from
  `Firebase.app().options` (staging/emulator safe), deleted afterwards.
- An account may have no email (phone sign-in, or made from a shipment's
  number): use `AuthProvider.isPhoneOnlyAccount`; never require an email
  field, password, or email action for it (profile hides the email field,
  deletion uses the server's 15-minute recent sign-in, admin email actions
  are disabled with an explanation). Staff phone warnings come from the
  server-written `phoneCountryCodeMissing` / `phoneReportedNotMine` lists
  (`ContainerLine.phoneFlags`, `recordPhoneFlagsOf` for raw maps) through
  `RecordPhoneFlagNotes`; they replace the client-side "no country code"
  check for the same number rather than doubling it.
- Credit terms (paid now, customer name, optional phone, collector, due
  date) are one widget, `InventoryCreditTermsFields`
  (`lib/widgets/inventory_credit_fields.dart`, with `pickInventoryPerson` /
  `pickInventoryDueDay`), used by the Sell checkout and by Switch to credit
  (`inventory_sale_switch_sheet.dart`, docs/INVENTORY.md v6). A new place
  that asks for credit terms reuses it; the draft and its validator stay
  `InventoryCheckoutDraft` / `validateInventoryCheckout`.
- Staff invited by phone (docs/STAFF_PHONE_INVITES.md): pure rules in
  `lib/services/staff_invites.dart` (`/j/` link parse, invite payload,
  answers/rows, `staffInviteView`, refusal reasons, `profileAccessLost`,
  the Join-prompt model + `PendingInvitationsMemory`); calls behind
  `StaffInviteService` (`callContainerCallable`, injectable caller; fake
  `test/fixtures/fake_staff_invite.dart`); words + shared UI in
  `lib/widgets/staff_invite_widgets.dart` (`staffInviteRefusalText` by
  `details.reason`, share-link note, owner's `BusinessInvitationsSection`
  in TeamPanel, `PendingInvitationsHost` wrapping the customer home). The
  form is `StaffInviteForm` in `add_staff_screen.dart` (phone default,
  "Which store?" from `watchStores` only with 2+ active stores). `/j/`
  rides `PackageLinkService` (parked until `AppLaunchGate`) into
  `StaffInviteScreen` (`StaffInviteClient`, AuthProvider-backed
  `AuthStaffInviteClient`); signing in uses `PhoneSignInScreen` with
  `InvitePhoneCodeRequest` (masked, like tracking). After any acceptance
  call `AuthProvider.reloadAfterInvitationAccepted` (token refresh + fresh
  profile even if a lookup is in flight). AuthProvider follows the live
  profile for staff/owner/admin sessions only (`_ensureProfileWatch`,
  stopped on logout/auth change); losing access forces `getIdToken(true)`
  and signs out when it fails.
- Safe areas (2026-10-21): Android 15+ enforces edge-to-edge, so the app is
  laid out under the status bar and the system navigation bar. The bottom
  (and landscape-cutout) inset is handled ONCE for every route, sheet and
  dialog by `SystemNavBarSafeArea` in `MaterialApp.builder`
  (`lib/widgets/system_nav_bar_safe_area.dart`, Android only; iOS unchanged).
  Do not add a second bottom SafeArea/viewPadding for the Android nav bar.
  The TOP inset stays per screen: a Scaffold with an AppBar handles it; a
  screen without one must pad its header with `MediaQuery.paddingOf(context)
  .top` (gradient headers paint behind the status bar) or use SafeArea.
- Sign in with Google / Apple (2026-10-21): pure rules + flow in
  `lib/services/social_sign_in.dart` (`socialProvidersFor` - Apple on iOS
  only, Google only where `FirebaseEnvironmentOptions.googleSignInClientIds`
  exists; `SocialSignInFlow` behind ports, fakes in
  `test/social_sign_in_test.dart`); SDK glue `PlatformSocialCredentialSource`
  (google_sign_in 7 `initialize`/`authenticate`, Apple nonce -> SHA-256).
  Screens use `SocialSignInSection` (`lib/widgets/social_sign_in_buttons.dart`)
  and route like an email sign-in. One email = one account: an existing uid
  keeps its profile; a new one gets a CUSTOMER profile from
  `createMissingUserProfile({self: true})` (functions `social_sign_in.js`),
  never staff/owner/admin; a waiting invitation is left to
  acceptAccessInvitation. `account-exists-with-different-credential` keeps
  the credential and links it after that email's password sign-in. Web:
  `admin_web/src/lib/social-sign-in*.ts`, `GoogleSignInButton` in
  `RoleSignInCard`; the router calls `completeSocialSignInOnce` before
  deciding a Google account has no profile.
- Package lines (docs/WAITING_PACKAGES.md "Sender and receiver",
  2026-10-21): the sender is optional, the receiver's name required on a
  customer line; "Sender is the receiver" (`senderIsReceiver`) stores the
  receiver on both sides and is one `SenderIsReceiverBox` in
  `containers_screen.dart` (line sheet + contacts sheet). Whoever a line's
  customer is comes from `lineCustomer` / `ContainerLine.customerIsReceiver`;
  edit forms pass the stored line (`validateContainerLine(draft, current:)`)
  so an old line with no receiver is only asked for one when its people
  change (`lineContactsEdited`), as the server does.
- Package delivered at destination (docs/WAITING_PACKAGES.md "Delivered at
  destination", 2026-10-21): pure rules in `lib/services/container_delivery.dart`
  (`PackageAccess.of` - deliver = containers OR `deliveries`, undo =
  containers, money = containers OR ledger, `restricted` = no containers;
  `deliveryRefusal`, balance notice, requests, `DeliveryReason.all` tested
  against the server's `DELIVERY_MESSAGES`), calls through
  `ContainerDeliveryService` (`updateContainerLine` with `action`,
  injectable caller), shared UI in `lib/widgets/package_delivery_widgets.dart`
  (Mark delivered sheet, undo confirm, delivered card, pill, "X of Y
  delivered"). Package screens take `access:` or read it with
  `packageAccessOf(context)` (the full view when no AuthProvider is above,
  i.e. widget tests). A deliveries-only person reaches packages only through
  Deliveries (`PackageScanScreen(deliveries: true)`) and `/t/` links
  (`hasDeliveriesAccess`); any new package surface must hide prices,
  payments, edits, labels and the container page when `restricted` /
  `!canSeeMoney`.
- Lot ledger VIN duplicate rule (owner, 2026-10-22): the server decides
  (`functions/lot_ledger.js`, lock docs `lotVinJobLocks` taken in the create
  transaction, released on void, moved on an edit that changes car/job/
  customer). Clients only parse `details.reason` and resend a confirmed
  repeat with `confirmRepeat: true`; "Possible duplicates" comes from
  `getLotLedgerTotals` `action: 'vinDuplicates'` (every activity), never from
  the date-windowed list. Reading one activity by id uses
  `lotActivitiesCollection` (business_activity_queries.dart), not a query.
- Staff expense credit (docs/STAFF_EXPENSE_CREDIT.md): the arithmetic is
  `lib/services/staff_expense_credit.dart` (fixture-pinned mirror of the
  server); month end nets it through the OPTIONAL last argument of
  `parkingMonthSummary` (`ParkingMonthStaffExpenses`; absent = the old
  bills) and `monthBillPaymentPlan` pays only `itemsAfterCredit`. Extra bill
  text is added at the call site (`parkingMonthTextWithExpenses`), never in
  the server-mirrored text builder. Paid back / Void go through
  `StaffExpenseRepaymentService` (`updateLotExpenseEntry` actions,
  injectable caller); a refused expense read means no netting plus a note.
- Box sizes and Pay now (docs/PACKAGE_BOX_SIZES_PAY_NOW.md): the size rules are
  only in `package_price_list.dart` (`boxSizes`, `boxSizeFor`); `lib/services/
  box_sizes.dart` reads them for screens (names, examples, a route's
  `boxPricesCents`) - never copy a size table. The 3D designer is
  `lib/widgets/box_designer/`: pure geometry in `box_geometry.dart` (tested
  without a widget), `BoxScenePainter` repaints on a spin notifier alone, and
  `BoxDesigner` with `onChanged: null` is the read-only view staff get. Pay
  now state is `RequestPayNow` on `PackageRequest.payNow` (server writes
  only); the customer card and the business chip/Resend/Refund are
  `lib/widgets/pay_now_widgets.dart`; refund visibility is `canRefundPayNow`
  (owner/admin, or a `void`/`ledger` permission) and the server still decides.
  The old "card for barrels" switch is the one `payNow` switch: a save writes
  `payNow` and `cardBarrelBooking` equal.
- Never run `dart format lib` (or any directory-wide format) in this repo: it
  reformats ~130 unrelated files. Format only the files you changed - and
  only NEW files: several old files (`parking_month_statement.dart`,
  `parking_month_pdf.dart`) are not formatter-clean, so formatting one buries
  a 90-line change in a 600-line diff. Check `git diff --stat` after
  formatting; if it ballooned, format a copy of HEAD, `diff` it against your
  formatted file and `patch` that onto HEAD.
- Staff statements (docs/PARKING_INVOICES.md section 6): a team member's
  Month end card is `lib/services/staff_statement.dart` (`staffStatements`,
  `summaryWithStatements`; fixture-pinned mirror of `staff_statement.js` and
  the console's `staff-statement.ts`). The cash they hold at the month's end
  comes from the server (`StaffBalancesService.loadStatementCash`); until it
  arrives the cards read as before with a note. Payments are always recorded
  on the customer's own bill (`parkingMonthCustomerOptions(payable:)`), never
  on the merged statement card.

- Retiring a service (Freight, folded into Send a package, 2026-11-04): hide
  it from every picker but never from the data. Keep the enum value and the
  catalog entry so `normalizeBusinessServices` still parses a stored
  `freight` (`retiredBusinessServiceKeys`); owners' pickers use
  `ownerBusinessServiceCatalog`, admins `adminBusinessServiceCatalog` (a
  retired service appears read-only, only on a business that has it). A form
  that used to edit hidden fields must write their stored values back
  unchanged (Firestore rules require the full `serviceAvailability` map; the
  pickup plan save replaces the whole plan, so a hidden `freight` override
  is still hydrated and sent). Permission pickers stop granting the old
  permission but keep showing it to people who hold it. An activity tile for
  a retired service shows only while its work is open.
- Home pieces both business homes share (the loud action, a list of places,
  the "more tools" buttons and the console/assistant tail) live in
  `lib/widgets/home_destinations.dart` as public widgets (`HomePrimaryAction`,
  `HomeDestinationGroup`, `HomeTool`, `BusinessHomeTail`). A second home reuses
  them and takes its rows from `_businessDestinations(...)` **by key**
  (`_rowKeyed`), so a place can never be offered on one home and gated away on
  the other; never copy a private home widget into a new file.
- A screen that owns Firestore feeds (`ContainersScreen`) opens other places
  through an enum entry (`ContainersEntry`), not through a second copy of its
  feeds. The pure rule behind a layout (`shippingHomeLayout`, `airOnlyBusiness`)
  sits in `lib/services/` beside `shopHomeLayout`, asked after it, and the home
  is wired by a source-reading test as well as the pure tests.
- "Is every container an air shipment?" cannot be `shipMode != 'air'`:
  Firestore's `!=` skips documents with no such field, and containers from
  before ship modes have none. Use two `count()` aggregates (all vs `shipMode ==
  'air'`) - equality only, no composite index, one read per thousand entries.
- A multi-step server flow run from one sheet (Send packages: create, assign,
  ship) keeps the id of what step 1 made and resumes from the failed step;
  inputs lock once something exists server-side. Put the step machine in a
  pure runner (`SendRunner`) with an injected caller so "never create twice" is
  a unit test, and let the sheet pick up an empty leftover by a pure matcher
  (`reusableEmptyShipment`) rather than creating another.
- Weight units (docs/SHIPPING_SIMPLE_HOME.md K): `weightLb` on a stored line is
  pounds, always; kilos are the optional `weightKg`. One rule decides which
  unit a screen speaks, `businessWeightUnitOf` (the price list's `weightUnit`
  when it prices a route, else the device-remembered pick, else lb), and one
  `BusinessWeightUnit` controller (lib/services/business_weight_unit.dart)
  carries it; a sheet owns one (injectable for tests, `Firebase.apps.isEmpty`
  reads as "no list") - never a per-screen copy. A weight a person has typed
  (or a stored one) is pinned to the unit it was weighed in and is never
  converted; show any line weight through the one line-aware `weightText(line)`.
  The unit pins from the business unit at the first keystroke, never from a
  getter that reads the field's text (it is already non-empty in `onChanged`).
- A price snapshot / route says its unit with `unitOf(x)` (`unit: "kg"`, absent
  is lb); every by-weight number is in that unit, whatever the field is called
  (`perLbCents`, `includedLb`, `weightLb`). Convert a weight, never a rate
  (`convertWeight`, then price); a caller holding the other unit uses
  `weightIn(unitOf(price), line)` before `counterPriceCents`.
- The counter's "From the price list" is a calculator over `pricePiece`
  (`lib/services/price_list_fill.dart`): it types into the piece's own fields and
  stores nothing; the weights it asked for ride on the piece row
  (`fillWeight`) so an air package's empty weight can be filled from their sum.

## Team (People) section

- The permission chips live once, in `lib/widgets/staff_permission_chips.dart`
  (`StaffPermissionChips`): the invite form and the team list's permission
  editor both use it, so a permission added there is offered in both. Source
  contract tests read that file, not `add_staff_screen.dart`.
- Who may do what is pure in `lib/services/team_staff.dart`: edit permissions
  = owner (full access included) or admin; give/remove Full access = the REAL
  owner (`isRealBusinessOwner`) or a super admin (`adminRole == 'superAdmin'`);
  link a Parking bill = the real owner or a platform admin (the server refuses
  a full-access person: `bankRoleOf` treats them as staff). Hide a control the
  server would refuse.
- Fleet drivers (docs/FLEET.md section 11): who is a driver is the SERVER's
  answer to `fleetAction {action: "driver_home"}` (verified phone on a driver
  record), never a client query of the Fleet collections (the rules keep them
  for the business's own people). `FleetDriverHost` wraps the customer home,
  owns one `FleetDriverController` (kept copy first, then the answer; guarded
  by a ticket per account) and swaps in `FleetDriverShell` when the business
  is Fleet-only; anything below reads it through `FleetDriverScope`. A new
  thing a driver may see is added to `functions/fleet_driver_view.js` (and
  its "never in the answer" tests), then to `fleet_driver_app.dart`.
- **A guest who sends a request has a Firebase session with no profile.**
  (Ask several businesses, 2026-12-03.) `PackageRequestService` signs a guest
  in without an account (`signInAnonymously`), and that session survives a
  relaunch. It has no `users/{uid}` document on purpose, so startup must not
  read "no profile" as a broken account: `profileGapStopsStartup` in
  `lib/providers/auth_profile_gate.dart` keeps the "profile missing /
  unavailable" stop for real accounts only. Any new startup or role check
  that reads the profile asks `isAnonymous` first; a stop there leaves the
  guest on the opening screen forever.
- A server answer that depends on who is asking (Send a package: company names
  hidden from a guest, docs/HIDE_BUSINESS_NAMES.md) is read again when somebody
  signs in or out while the screen is open: drop what was read in
  `didChangeDependencies` (before the next frame), take only the last read (a
  ticket), keep what the person typed and fit it to the new answer. The app
  says what it can do (`requestOptionsAbilities`) and follows `namesHidden`; it
  never decides from the account itself.

## Country picker: served first, then every country (waitlist)

- The Send-a-package picker lists served countries, then "Other countries" from `CountryCatalog` (never a forked list); a business's own `/r/` link keeps only its served list.
- A country's id is the slug of its English name (`countrySlug` in `services/country_waitlist.dart`); this equals the website's catalog ids and is tested against `admin_web/src/lib/country-catalog.ts`.
- An unserved pick shows `CountryWaitlistForm` (callable `joinCountryWaitlist`, injected as `waitlistJoiner` so tests need no Firebase). The app has no French country names: catalog (English) names show in both languages.

- Company phone numbers (12/28/2026, docs/BUSINESS_NUMBERS.md): the server decides who gets a company number (signed-in account only; on the prices page only the ask's owner). The client also hides it for anonymous users. Reuse `BusinessPhoneLine` / `BusinessPhoneSignInLine` (lib/widgets/business_phone_widgets.dart) and `BusinessPhone.of` instead of new tel:/wa.me code.
- A sticky action bar goes in `Scaffold.bottomNavigationBar`, never at the bottom of the body: an error SnackBar covers a body bar's main button (the estimate screen's second Send could not be tapped, 12/30). Grouped rows (docs/BUSINESS_REQUEST_SIMPLE.md) are computed once on open / Refresh / a changed item list (`services/request_groups.dart`), never while typing; a group's box writes into each item's own controller so the check and payload code stay per item.
