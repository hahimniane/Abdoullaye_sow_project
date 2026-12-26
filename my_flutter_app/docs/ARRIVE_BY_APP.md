# Arrive by: the app twin (As built)

Spec: docs/ARRIVE_BY.md (air-country worktree, section 6 "App" points here).

- Pure logic: `lib/services/arrive_by.dart` (holiday table, too-soon warnings, canMeet math, range text, `NeededBy`, `Transit`, `CanMeet`, `ArrivalRange`). Tests: `test/arrive_by_test.dart`.
- Widgets: `lib/widgets/arrive_by_widgets.dart` (`NeededByQuestion`, `ArrivesAboutLines`, `ArriveInAboutField`, `NeedsByLine`). Tests: `test/arrive_by_screens_test.dart`.
- Saved default: `lib/services/arrive_by_source.dart` reads `businesses/{id}.transitDefaults["<CC>_<mode>"]` (Guinea -> USA = `US_air`).
- Customer, Send a package (`package_request_form_screen.dart`): question before the last look; `RequestDraft.neededBy` goes in `submitPackageRequest` and the ask payloads as `neededBy {date, reason}`; last look row "Needed by". Switch to Air calls `_tapMode('air')`. Not saved in the local form draft.
- Customer, Guinea -> USA (`to_us_request_form.dart`): same question at the top of the last look step (air: only the "very soon" warning); `ToUsDraft.neededBy` in `toUsPayload`. Step 2 is "Where are you now?" with one 84pt flag per card.
- Customer price cards: `AskOffer` reads `transit`, `canMeet`, `arrival`; `PackageAsk` and `PackageRequest` read `neededBy`; `PackageRequest` also `transit`, `canMeet`, `arrival` (top level or inside `estimate`). Shown with "Estimate, not a promise" and the icon + words line. Nothing is drawn without `transit`.
- Business: request card and request screen show "Needs it by 12/31 (9 days)"; the price screen has a required "Arrives in about" drop-down (air in days, sea in weeks) and "Can it arrive by 12/31?" Yes / Maybe / Too late, preselected from the math until touched. `sendEstimatePayload(transit:, canMeet:)` sends `transit {minDays,maxDays}` and `canMeet` (only with a transit).
- Required only when `PackageEstimateScreen.arriveSource` is given (both production call sites do); tests and other callers leave it optional.
- Field names used are the ones in ARRIVE_BY.md section 6 "Server + website" (re-read 12/22): customer offer `transit`, `canMeet`, `arrival {from,to,text}`; request `neededBy`. The app computes the arrival text itself from `arrival.from/to` (or start + transit) in MM/DD.
- Owed: simulator check EN+FR (no builds were run), saving `neededBy` in the local draft, French copy review.
