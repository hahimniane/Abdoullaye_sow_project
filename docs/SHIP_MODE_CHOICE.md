# Sea or Air: asked every time, with a way out

Why: on 12/16/2026 a customer sending phones and laptops got a **sea** request at a
business that does not fly. He had picked a country where no business flies, so
the old form showed no Sea/Air choice at all and quietly kept "sea".

## 1. The question

On the first screen of "Send a package", after the country, the form asks
**How should it travel?** with **two big photo buttons**, one above the other:
a container ship at sea ("Sea", "Barrels, big boxes and cars") and a cargo plane
in the sky ("Air", "Phones, laptops and small boxes"). French says the thing in
the picture: "Bateau" and "Avion".

Why buttons with photos (owner, 12/16/2026): most customers do not read well or
are new to apps, so the picture is the choice and it must look pressable: a
raised block, the photo on top, a dark bar with the word and a white arrow.

- **One tap answers and moves on.** There is no Continue button on this screen
  while the two buttons show. A mode nobody offers there keeps the customer on
  the screen and shows the way out (section 2); the ways out move on as well.
- Coming back to the screen, the chosen button has a green ring and a green tick.
- Nothing is chosen in advance.
- Asked for every country a business serves on the general form. On a business's
  own link it is asked only when that business offers both; otherwise the screen
  keeps its Continue button.
- A saved form reopened past the first screen keeps its answer.
- Photos: `admin_web/public/card-art/travel-sea.jpg` and `travel-air.jpg`
  (1000 x 400). Decorative (`alt=""`): the word on the button is its name.

## 2. When that mode is not offered to that country

The form never says nobody ships there. The owner's wording (12/16/2026):
**"We are still vetting businesses that fly to X."** (or "that ship by sea to X").

Under it, "You can still send it another way:" with real choices only:

1. A nearby country where a business really ships by that mode (at most two),
   with "It arrives in Guinea. Your receiver collects it there."
2. The other mode to the same country.

Neighbours are a curated list of land neighbours in West Africa
(`NEARBY_COUNTRIES` in `admin_web/src/lib/ship-mode-choice.ts`); a neighbour is
offered only when a business ships there by the wanted mode today.

## 3. The last look

The last screen shows **Check your request**: Travels (icon + By air / By sea),
Going to, What you send, and the hand-over with its day. Each row has **Change**,
which goes back to that screen. When several businesses are asked, the same
"Travels" box sits above "What they will see".

## 4. Code

- Rules and words (both languages): `admin_web/src/lib/ship-mode-choice.ts`,
  tests in `ship-mode-choice.test.ts`.
- Screen: `admin_web/src/components/package-request-form.tsx`
  (`wanted`, `modeAsked`, `gap`, `tapMode`, `tapNearby`); the tap rule is
  `modeTap` and the button word `travelWord` in the rules file.
- Styles: `.pkr-travel*`, `.pkr-gap`, `.pkr-review` in `globals.css`.

## 5. Not built yet

- "Tell me when air to X opens" (needs the waitlist to know the mode).
- Price and next departure on the two cards; "usually arrives in" per business.
- The same screens in the phone app.
