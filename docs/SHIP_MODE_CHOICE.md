# Sea or Air: asked every time, with a way out

Why: on 12/16/2026 a customer sending phones and laptops got a **sea** request at a
business that does not fly. He had picked a country where no business flies, so
the old form showed no Sea/Air choice at all and quietly kept "sea".

## 1. The question

On the first screen of "Send a package", after the country, the form asks
**How should it travel?** with two cards: Sea (ship icon, "Barrels, big boxes and
cars") and Air (plane icon, "Phones, laptops and small boxes").

- Nothing is ticked in advance. Continue is refused until one is chosen
  ("Choose Sea or Air.").
- Asked for every country a business serves on the general form. On a business's
  own link it is asked only when that business offers both.
- A saved form reopened past the first screen keeps its answer.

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
  (`wanted`, `modeAsked`, `gap`, `chooseWanted`).
- Styles: `.pkr-travel`, `.pkr-gap`, `.pkr-review` in `globals.css`.

## 5. Not built yet

- "Tell me when air to X opens" (needs the waitlist to know the mode).
- Price and next departure on the two cards; "usually arrives in" per business.
- The same screens in the phone app.
