# Boxes that stayed

Owner, 12/09/2026, about Nensona: a container filled up, some boxes of a
package stayed at the shop, but staff marked the whole package as loaded.
Real case: container MRSU9490055, Ibrahima Barry → Mariama Bah, 7 boxes,
boxes 3 and 5 stayed. "How u going fix it so that when situations like
these happens nensona can fix it herself. And probably the two containers
will even be on the same ship." He chose: tick the box numbers that stayed,
tell the customer, warn at Mark shipped.

## What staff do

On a container that is **loading or already shipped** (not arrived), each
package with 2+ pieces has **Boxes stayed**. Staff tick the box numbers that
are still at the shop (the numbers on the labels, "3 of 7") and save.

- Those boxes leave the container and wait as a part of the same package
  (`CL-K7M4P2-2`): same customer, receiver, destination; payments stay on
  the package (line_pieces.js groups).
- The container's counts drop by the boxes that left.
- **No new labels:** scanning the labels already on boxes 3 and 5 on the
  next container loads the part (`stayedPartFor` in index.js `scanToLoad`),
  as long as the package itself is on another container and the part is
  waiting (or already on this one).
- On a **shipped** container the sender and receiver get a corrected
  "departed" WhatsApp: "Your shipment of 5 of your 7 pieces (nos. 1, 2, 4,
  6, 7; nos. 3, 5 follow on another container) from … has left". Rows
  `{lineId}_{role}_shipped_stayed_{n}`, so the first departed message is
  never sent twice. When the part's container ships, its own departed
  message says "2 of your 7 pieces (nos. 3, 5)".
- The business owner and Laawol's admins get an alert ("2 boxes stayed ·
  Nensona"), and the container's History says which boxes stayed.
- **Mark shipped** warns about packages scanned in part ("1 of 2 scanned")
  with a Boxes stayed button beside each.

Two containers on the same ship need nothing extra: each container is
tracked on its own, and each part's messages name its own boxes.

## Data

On the line that keeps going (`containerLines`):

| Field | Meaning |
|---|---|
| `pieceNumbers` | box number of each piece, in piece order, e.g. `[1, 2, 4, 6, 7]` |
| `pieceNumbersOf` | the total they are "of" (7) |
| `piecesStayedNumbers` | every box number that stayed behind, e.g. `[3, 5]` |
| `stayedPartLineId` | the latest part made this way (scan redirect) |
| `piecesStayedAt`, `piecesStayedByStaffId` | when, who |
| `lastStayedRequestId`, `lastStayedPartId` | a retried request answers with the same part |

On the part: `pieceNumbers` (`[3, 5]`), `pieceNumbersOf` (7),
`stayedFromContainerId`, `stayedFromLineId`, plus the usual split fields.

A line without `pieceNumbers` is numbered 1..n of n, exactly as before. Any
later split of a numbered line carries the numbers along in order
(`splitNumbersInOrder`). Labels print the kept numbers
(`container_labels.js`), so a reprinted label still says "4 of 7"; the app
reads them from `getPackageLabels`.

## Server

`assignContainerLines({businessId, containerId, action: "pieces_stayed",
lineId, pieceNumbers: [3, 5], requestId})` - an action of the existing
callable (the CPU budget in test/scaling-contract.test.js is full). Same
permission as loading (containers). Pure rules in `pieces_stayed.js`
(`piecesStayedDecision`). Refusals: `stayed_container_arrived`,
`stayed_car`, `stayed_numbers_invalid`, `stayed_all` (every box ticked:
take the package off instead), `stayed_request_invalid`, `line_not_found`.
Answer: `{success, alreadyDone, messaged, line, part: {lineId,
trackingCode, pieceCount}, container}`.

## Console

`pieces-stayed-dialog.tsx`, `lib/pieces-stayed.ts`; the row button, the
box-number note and the Mark shipped warning in `containers-panel.tsx`; the
note on waiting parts in `waiting-packages-panel.tsx`. French in
french-dom.ts.

## App

Not yet: the Flutter container screen gets Boxes stayed in the next store
build. Until then app scanning and app labels already follow the server
(old labels load the part; reprinted labels keep their numbers).

## Tests

`functions/test/pieces-stayed.test.js`, `functions/test/container-callables.test.js`
("boxes that stayed"), `admin_web/src/lib/pieces-stayed.test.ts`.
