# First-open tour (app 1.0.52)

Approved by the owner 12/23/2026 (canvas "Last send screens and first-open tour").
He asked: show how the app works the very first time it opens, not on reinstall or
update; say why Laawol beats one shipping company and why always go through Laawol.
Model: Alluwal (welcome slides, then a spotlight over the real buttons).

- Tour1-4.dc.html: four full-screen picture cards (tour1Title..tour4Line), Skip +
  Listen on each, Next, last card "Start".
- Spot1.dc.html: spotlight on the home "Send a package or a car" hero
  (tourSpotSendTitle/Line), "1 of 2", Next.
- Spot2.dc.html: spotlight on the Activity tab (tourSpotActivityTitle/Line), Done.

Rules: once per PERSON. Before sign-in a phone flag; once signed in, the flag lives on
`users/{uid}` (so a reinstall or a new phone does not show it again) and a signed-in
person whose profile says done never sees it. Never for staff / business owners /
admins (hasBusinessDashboardAccess). Settings row "Show me how the app works"
(tourShowAgain) replays it. Low-literacy users: big pictures, few words, Listen.
