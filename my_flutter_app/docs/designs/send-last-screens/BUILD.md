# Last send screens, one question each (app 1.0.52)

Approved by the owner 12/23/2026 (canvas "Last send screens and first-open tour").
Why: on 1.0.51 only items, handoff and pickup were their own screens. Pressing Send
with an empty name or phone jumped back to the OLD single page (companies + day +
names on one long list). He saw it on his iPhone.

Screens (each a `RequestStepPage`, same look as items/handoff/pickup):

1. Companies.dc.html - "Who gets your request?" (sqsCompareTitle). The existing
   compare / ask-everyone content, one screen. "Sending to: N companies" summary,
   Next (disabled until a company or the ask is chosen).
2. When.dc.html - "When do you bring it?" / "When do they pick it up?". The existing
   day + time-of-day content. Next disabled until both are picked. Skipped exactly
   when the old flow skipped it (company arranges the handover, or an ask of 2+).
3. People.dc.html - "Who sends? Who receives?". The existing people + last look +
   Send. Send with empty fields STAYS on this screen: red banner
   (sqsEmptyBoxes, count of empty fields) at the top, red text under each empty field,
   scroll to the first one. Only an error that belongs to another screen (for
   example the day was never picked) moves to that screen, which is a new-style one.

Steps read "Step 4 of 6", "5 of 6", "6 of 6" (fewer when the day is skipped or names
are hidden: the existing requestProgressOf path decides).
