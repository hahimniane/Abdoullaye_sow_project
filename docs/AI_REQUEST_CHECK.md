# AI check before Send (contract)

Owner decision 2026-12-19. On the last look of the customer "Send a package"
form, right before the request goes, a check asks **at most 2 short
questions** with big picture buttons, so a mistake is fixed by the customer
in one tap. Real case: an air package with the picture "Other" and the words
"Un téléphone" - the business could not price it (no model, no price paid).

This file is the contract both clients build against (website:
`admin_web/src/components/package-request-form.tsx`; app: the Flutter twin).
The server is `checkPackageRequestDraft` in
`my_flutter_app/functions/index.js`, its rules in
`my_flutter_app/functions/request_ai_check.js`.

## 1. Rules that never bend

- **Never blocks, except a device with no price.** "Send anyway" is on
  screen while questions show - unless a question asks about a phone, laptop,
  tablet or electronics: then the customer answers Yes (and writes the price)
  or No (owner 12/19).
  If the check takes more than **3 seconds** on the client, or fails in any
  way, the request sends normally and the customer sees no message.
- **Quiet by default.** Most requests get zero questions. A request the
  customer cannot improve is never questioned.
- **Private.** Only the items travel (kind, words typed for the item, count,
  inside/electronics data, weights, box size, car year/make/model), plus
  sea/air, destination country, direction and language. **Never** names,
  phone numbers, addresses, emails, photos, VINs or the business.
- **No prices, no days.** A question never states or promises a price or a
  departure day (the server drops any that does).
- **Off by default.** `platformConfig/requestAiCheck {enabled: boolean,
  ai?: boolean}`. Missing doc or `enabled != true` = off: clients do not call
  at all. `ai: false` keeps the free word list and skips the AI model.

## 2. Is it on? (client)

`listPackageRequestOptions` answers `aiCheck: true` when
`platformConfig/requestAiCheck.enabled === true` (read at most once a
minute). Clients only call `checkPackageRequestDraft` when `aiCheck` is
true. No other client read of `platformConfig` is needed (its rules stay
admin-only).

## 3. The callable

`checkPackageRequestDraft` - `onCall` v2, same access as
`submitPackageRequest`: App Check enforced (`ENFORCE_APP_CHECK`), any signed-in
session including the anonymous guest session, `cors: true`,
`invoker: "public"`. Secret: `ANTHROPIC_API_KEY` (the existing secret).

### 3.1 Input

```jsonc
{
  "lang": "en" | "fr",
  "mode": "sea" | "air" | null,
  "country": "gn" | null,              // destination country id
  "direction": "to_africa" | "to_usa" | null,
  "draftId": "string",                 // optional, <= 64 chars: one random id per filled-in form, only for the per-draft limit
  "kinds": ["phone", "laptop"],        // optional: the set_kind targets this form offers right now (see §4)
  "items": [                           // 1..30
    {
      "id": "string",                  // the client's own line id, <= 64 chars, unique
      "kind": "barrel" | "box" | "item" | "weight" | "other" | "package" | "car",
      "description": "string",         // <= 200 chars, what the customer typed or the picked item's name
      "count": 1,                      // 1..50
      "inside": {                      // kind "package" (air) only
        "picks": ["clothes", "other"], // inside ids, §4.2
        "otherText": "Un téléphone",   // the words under the "Other" picture
        "electronics": [{"id": "phone", "quantity": 1, "paidCents": 90000, "model": "iPhone 13"}],
        "weight": {"value": 10, "unit": "lb"}
      },
      "weight": {"value": 20, "unit": "lb" | "kg"},   // kind "weight" only
      "box": {"size": "medium", "dimsIn": {"l": 18, "w": 18, "h": 24}}, // kind "box" only
      "car": {"year": "2015", "make": "Toyota", "model": "Camry", "runs": true} // kind "car" only
    }
  ]
}
```

Item kinds - what each form line is sent as:

| `kind` | Web line | Meaning |
| --- | --- | --- |
| `barrel` | `type: "barrel"` | Barrels (sea); `count` = how many |
| `box` | `type: "box"` | A sea box with a size card; `count` = quantity |
| `item` | `type: "item"` | A business price-list item; `description` = its name |
| `weight` | `type: "weight"` | Priced by the pound/kilo; `description` = category name (English) |
| `other` | `type: "other"` on **sea** | "Something else": `description` = what the customer typed |
| `package` | `type: "other"` on **air** | "Package" with "What is inside?" pictures: `inside` |
| `car` | `type: "car"` | A car; `car` = year/make/model/runs (never the VIN) |

Anything else in the input is ignored. A bad shape answers
`{questions: [], source: "none"}` - never an error the customer could see.

### 3.2 Output

```jsonc
{
  "questions": [                        // 0..2
    {
      "id": "string",
      "itemId": "string" | null,        // an input item id; null only for a question about Sea/Air
      "text": "Is this a phone?",       // already in the requested language, <= 140 chars
      "choices": [                      // 1..3, at least one that is not "keep"
        {"label": "Yes, a phone", "action": {"type": "set_kind", "kind": "phone"}},
        {"label": "No", "action": {"type": "keep"}}
      ]
    }
  ],
  "source": "rules" | "ai" | "none"     // "ai" when any question came from the model
}
```

Clients show `text` and `label` as given (already translated: on the web they
render with `data-no-translate`).

## 4. Allowed kinds and fields (exact ids)

### 4.1 `set_kind` - move the item to the right picture

| Target `kind` | Allowed on item kind | Mode | What the client does |
| --- | --- | --- | --- |
| `phone`, `laptop`, `tablet`, `electronics` | `package` with the `other` pick | air | Swap the `other` pick for this picture, clear `otherText`, then open the items step on that picture's **price paid** field (it is required) |
| `clothes`, `shoes`, `food`, `beauty`, `medicine` | `package` with the `other` pick | air | Swap the `other` pick for this picture, clear `otherText`, stay on the last look |
| `barrel` | `other` | sea | Remove the line, add one barrel, stay on the last look |
| `box` | `other` | sea | Replace the line with a new box line (photos kept), open the items step on it |
| `car` | `other` | sea | Replace the line with a new car line (photos kept), open the items step on it |

A target the picture is already ticked for is not offered. When `kinds` is
sent, a target outside it is dropped (e.g. no `barrel` where no business
prices barrels, no `car` where no business takes cars).

### 4.2 Inside ids (air)

Electronics (need a price paid): `phone`, `laptop`, `tablet`, `electronics`.
Goods: `clothes`, `shoes`, `food`, `beauty`, `medicine`, `other`
(`other` is never a `set_kind` target).

### 4.3 `focus_field` - open the missing detail

| `field` | Allowed on item kind | What the client does |
| --- | --- | --- |
| `description` | `other` (sea) or `package` with the `other` pick | Items step, focus "What is it?" / "What is the other thing?" |
| `model` | `package` with an electronics pick | Items step, focus "Which one?" of the first electronics pick |
| `paid` | `package` with an electronics pick | Items step, focus "What price did you buy it for?" of the first electronics pick |
| `car` | `car` | Items step, scroll to that car |
| `mode` | any, or `itemId: null` | Back to the "Sea or Air" step |

### 4.4 `keep`

Leaves the item as it is and closes the question. Always valid.

## 5. Server order

1. Bad input -> `{questions: [], source: "none"}`.
2. Flag off -> `{questions: [], source: "none"}` (clients should not call).
3. **Word list** (free, no AI) - §6. Two questions already -> answer.
4. AI allowed? (`ai !== false`, key present, limits not reached - §7.)
   No -> answer the word-list questions.
5. **Claude Opus 5.5** (`claude-opus-5-5`, effort `low`, `max_tokens` 1000,
   structured output via `output_config.format` JSON schema, 6 s timeout, no
   retries, no fallback model). `stop_reason` is checked first: anything but
   `end_turn` (refusal, max_tokens...) or any error = no AI questions.
6. Every AI question is validated against §3.2 and §4 with the input's real
   item ids; anything invalid is dropped (never repaired). Items the word
   list already asked about are not asked twice. Total capped at 2.
7. One `aiCheckLog` doc per model call: tokens, ms, stop reason, counts,
   mode, country, language - no item text, no uid, no address. Server-only
   (rules: no client read or write).

## 6. The word list (no AI)

Runs on `other` (sea) descriptions and on the `otherText` of a `package` with
the `other` pick (air). Words are matched whole, lowercase, accents removed,
in this order (first match wins, one question per item):

| Mode | Words | Asks |
| --- | --- | --- |
| air | tv, tele, television, televiseur | "Is this a TV?" -> `electronics` |
| air | laptop, ordinateur, ordi, computer, macbook, chromebook, pc | "Is this a laptop?" -> `laptop` |
| air | tablet, tablette, ipad | "Is this a tablet?" -> `tablet` |
| air | phone, telephone, iphone, smartphone, samsung, galaxy, portable, cellphone, cellulaire, tecno, infinix, itel, huawei | "Is this a phone?" -> `phone` |
| air | clothes, clothing, vetement(s), habit(s) | "Are these clothes?" -> `clothes` |
| air | shoes, chaussure(s), sneakers, sandales | "Are these shoes?" -> `shoes` |
| air | food, nourriture, aliments | "Is this food?" -> `food` |
| air | medicine, medicament(s), medication | "Is this medicine?" -> `medicine` |
| air | cosmetics, cosmetique(s), maquillage, makeup, parfum, perfume | "Are these beauty products?" -> `beauty` |
| sea | a TV word anywhere | nothing (a TV is a normal "something else" by sea) |
| sea | car, voiture, vehicule, vehicle, toyota, honda, nissan, lexus, hyundai, mercedes - unless a parts word (part(s), piece(s), pneu, tire, moteur, engine) is there | "Is this a car?" -> `car` |
| sea | barrel, baril, fut, drum | "Is this a barrel?" -> `barrel` |
| sea | box, carton, boite, caisse | "Is this a box?" -> `box` |

Plural forms (`phones`, `ordinateurs`...) count. "ordinateur portable" is a
laptop (laptop words are checked before phone words). Each question has two
choices: "Yes, a phone" (`set_kind`) and "No" (`keep`). French: "Est-ce un
téléphone ?" / "Oui, un téléphone" / "Non". The exact strings and cases are
pinned in `my_flutter_app/functions/test/fixtures/request-ai-check-cases.json`,
which the server and website tests both run.

## 7. Limits and cost

- Per caller address: 30 AI checks an hour (`requestAiCheckAddress`).
- Per draft: 6 AI checks an hour (`requestAiCheckDraft`, keyed on the
  session + `draftId`).
- Over a limit the AI is skipped; the word list still answers. Never an error.
- About 1-3 US cents per AI check (Opus 5.5 at $4 / $20 per million tokens).
  `aiCheckLog` holds the real token counts.

## 8. Client behaviour (both clients)

- The check runs once per filled-in form. Clients may start it when the last
  look opens (the items cannot change there) and wait for it on Send, at most
  3 s from the tap.
- Questions show in a panel above the Send button, stacked (at most 2), each
  choice a big button (>= 48 px, picture when it moves to a picture), with
  **"Send anyway"** always visible. Answering applies the fix; a fix that
  needs typing opens the items step on that field, otherwise the customer
  stays on the last look and taps Send again. Questions are not asked again
  for that form.
- If the call fails or takes longer than 3 s, a client may show its own copy
  of the word-list questions (same fixture) instead of nothing; otherwise it
  sends at once.
- English and French for every static string ("Quick check", "Send anyway").

## 9. "Is it electronic?" while filling in (owner 2026-12-19)

The customer types "phone", "aifone" or "televizion" under the **Other**
picture of an air package. It must be caught **right there**, misspelled or
not, and for anything electronic, not only phones.

### 9.1 Call

Same callable, same input as §3.1 plus `"stage": "electronics"`. Send only
the air `package` items that have the `other` pick and words (nothing to send
= do not call). Own limits: 90 an hour per address, 20 per draft. Answer:

```jsonc
{"questions": [], "source": "ai" | "rules" | "none",
 "checked": true,                              // the AI read every item
 "electronics": [{"id": "line id", "kind": "phone" | "laptop" | "tablet" | "electronics"}]}
```

Items not listed are not electronic. An old server answers without
`electronics`: treat it as a failed call. On a failure or after 3 s a client
uses its own word list (§6, only the four device kinds, **also when that
picture is already ticked**: a second phone must not slip through) with
`checked: false`.

### 9.2 When

- Start the call when the "What is the other thing?" field loses focus
  (and on Continue / Send if it never did). The same words are never asked
  twice: keep the answer by line + words.
- The question shows **inside that package, right under the field**.
- Website: Continue waits for the answer (3 s at most) and does not leave
  the step while a question is open; it scrolls to it.
- App (one scrolling form): Send does the same.
- Typing different words removes the question; leaving the field asks again.

### 9.3 The question (each client's own copy, EN / FR)

| kind | EN | FR |
| --- | --- | --- |
| phone | Is this a phone? | Est-ce un téléphone ? |
| laptop | Is this a laptop? | Est-ce un ordinateur portable ? |
| tablet | Is this a tablet? | Est-ce une tablette ? |
| electronics | Is this electronic? | Est-ce un appareil électronique ? |

Buttons, big, with the picture:

1. "Yes, a phone" / "Oui, un téléphone" (laptop: "Yes, a laptop" / "Oui, un
   ordinateur"; tablet: "Yes, a tablet" / "Oui, une tablette"; electronics:
   "Yes" / "Oui").
2. Only for phone, laptop, tablet: "Yes, another device" / "Oui, un autre
   appareil" -> `electronics`. (The guess can be the wrong device; a "No"
   must never let a phone through.)
3. "No" / "Non".

If the picture is already ticked in that package, use `electronics` instead;
if that is ticked too, do not ask.

### 9.4 What an answer does

- **Yes**: the `other` pick becomes that picture (as §4.1 `set_kind`), the
  price field is focused, and the price is required as always. The typed
  words are kept in "Which one?" when they say more than the kind of thing
  (not for "phone", "un téléphone", "ordinateur"...): see
  `modelFromWords` (website `request-check.ts`, app `request_check.dart`).
- **No**: the question closes; the item stays as typed.
- The check before Send (§8) never asks about a device again for the same
  line and words once the customer answered, or once `checked: true` said it
  is not electronic.

## 10. "Can a company price this?" - every request, photos too (owner 2026-12-30)

Owner, 12/30, after a review of the latest 30 requests (14 with photos, 7 of
them wrong: a selfie, a shopping-app screenshot with only "1 box" typed, a
dealer ad of a Corolla typed "Toyota Carina", a phone on a store display with
no model, an iPhone "bought for $1", shoes in the photo but only phones
typed; and Haja R-K7Z5J picked Guinea with a Sierra Leone receiver number):
*"before they send every time the AI looks at what their request is, if they
need to change let them change. We can't have people sending things that
businesses can't price."*

This section **overrides §1 "Never blocks"** and the §1 "never photos" rule
when `platformConfig/requestAiCheck.ready === true` (`listPackageRequestOptions`
answers `aiReady: true`). With `ready` missing or false everything above
stays exactly as it is today.

### 10.1 What changes

- **Every request is checked**, with its photos. The question the model
  answers: *could a shipping company give a price from this, and does the
  photo show what was typed?*
- **Up to 3 questions** (`MAX_QUESTIONS_READY = 3`).
- A question can be **`blocking: true`**: no "Send anyway" while it is
  unanswered. Every blocking question has at least one choice that fixes it.
- **Nobody is trapped.** Round 1 = the first check of a form. When the
  customer changes something because of a question, the client checks again
  (round 2, then round 3 at most). From round 2 only **rule** questions
  (10.4) and **photo** questions may block (a photo question always offers
  "This photo is right", so it cannot trap anyone - owner-side fix 12/30
  after a live test: a photo added again after a language switch came in
  round 2); other model questions come back with `blocking: false`.
  After round 3 the client sends without checking.
- AI down, over a limit, or no answer in time = the **rule** questions only
  (they still block), never an error the customer sees.

### 10.2 Input additions (`checkPackageRequestDraft`)

```jsonc
{
  "round": 1,                        // 1..3
  "photos": [                        // 0..4, only when aiReady
    {"itemId": "line-1" | null,      // the line the photo belongs to
     "data": "<base64 JPEG>"}        // the client shrinks first: longest side <= 768 px, JPEG quality ~0.7, <= 250 KB decoded; larger = dropped
  ],
  "receiver": {"dial": "232", "digits": 8},  // calling code + count of national digits of the receiver's number. NEVER the number itself.
  "countries": ["gn", "sierra-leone"]         // optional: the destination ids the form offers right now (as `kinds`); set_country answers one of these ids. Missing = every African destination, answered as its lowercase ISO ("sl").
}
```

Still never names, numbers, addresses, emails or VINs. Photos go to the
model (DeepSeek `deepseek-v4-flash`, which reads images; Claude if a real key
is saved) and are **not stored** by the check (`aiCheckLog` keeps only
`photoCount`).

### 10.3 Output additions

```jsonc
{"questions": [{
   "id": "...", "itemId": "...", "text": "...", "choices": [...],
   "blocking": true,                 // default false
   "photoIndex": 0                   // optional: index into input.photos - the client shows that photo small next to the question
 }],
 "source": "rules" | "ai" | "none",
 "checked": true                     // false = the model was not asked (down / limit / timeout)
}
```

New `focus_field` fields: `"photo"` (open that line's photo to change it),
`"contents"` (what is inside / what it is), `"size"` (box size or weight),
`"receiverPhone"`, plus the existing `description`, `model`, `paid`, `car`,
`mode`. New action `{"type": "set_country", "country": "<destination id the
form offers>"}`; the client moves the request to that country (and back to
the country step if that country changes sea/air choices).

`keep` in a blocking question is allowed **only** for a photo question (the
model can be wrong about a photo): label "This photo is right" / "La photo
est bonne". It sends the request as is, with `photoChecked: "customer_kept"`
on the request so the business can see the customer confirmed it.

### 10.4 Rule questions (no AI, both rounds, always blocking)

1. **Receiver number vs country.** `receiver.dial` is a calling code that is
   another destination the form offers (e.g. 232 while the country is
   Guinea): "The receiver's number is from Sierra Leone. Is it going to
   Sierra Leone?" choices `[Yes, Sierra Leone -> set_country]`
   `[No, Guinea -> focus_field receiverPhone]`. A calling code that is not a
   destination we serve (e.g. +1 for a US receiver of a to-Africa request) is
   not asked.
2. **Device price too low.** An electronics line with `paidCents < 2000`:
   "Did you really pay $1 for this phone?" `[Change the price -> focus_field paid]`.
3. **Nothing a company can price.** Air package with no inside picture and no
   words; a sea "other" line with fewer than 3 letters; a box with no size.
   `[Add it -> focus_field contents | size]`.

Each client has its own copy of these three rules (same fixtures) so they
still work when the call fails.

### 10.5 Model questions (round 1 blocking)

The model may ask about, and only about:
- a photo that does not show the items (a person, a selfie, a screen, a
  shopping-app or web screenshot, an ad, a blank or dark photo) ->
  `[Change the photo -> focus_field photo] [This photo is right -> keep]`;
- a photo that shows something that is **not** on the list (shoes when only
  phones are typed) -> `[Add it -> focus_field contents] [This photo is right -> keep]`;
- a car whose photo or details do not agree (photo is a Corolla, typed
  "Carina"; a year that model never had) -> `[Fix the car -> focus_field car] [This photo is right -> keep]`;
- a line a company could not price (only "1 box", "stuff", "pick up") ->
  `[Add what is inside -> focus_field contents]` - blocking, no keep;
- a phone/laptop/tablet with no model -> `focus_field model` (as today);
- sea vs air clearly wrong (as today, `focus_field mode`).

Questions are short (<= 140 chars), plain words for people who do not read
well, in the request language, with no prices and no departure days (the
existing `BANNED` filter). The server drops anything else.

### 10.6 Client behaviour

- The check starts when the last look opens (photos shrunk in the background)
  and Send waits for it with a picture + "Checking your request..." /
  "Nous vérifions votre demande..." for at most **12 s** from the tap.
  Longer or a failure = only that client's rule questions (10.4); none = send.
- Questions show above Send as today, with the photo thumbnail when
  `photoIndex` is set. Blocking questions are marked with a small red bar and
  the title "Fix this to send" / "Corrigez ceci pour envoyer"; while any
  blocking question is unanswered, "Send anyway" is hidden and Send is
  disabled. Non-blocking ones keep "Send anyway".
- A `focus_field` answer takes the customer to that step and field; when they
  come back to the last look the client runs the next round.
- Everything in English and French.

### 10.7 Limits, cost, log

- Limits stay §7 (draft limit counts rounds). About 0.1 US cent per check
  with photos on DeepSeek.
- `aiCheckLog` adds `round`, `photoCount`, `blocking` (count),
  `ready: true`.
- Switch: `node tools-owner/ai-check.mjs ready|on|words|off` (`ready` =
  `{enabled: true, ai: true, ready: true}`).

### 10.8 Wrong category: the check fixes it itself (owner 2026-12-30)

Owner: *"if they chose the wrong category, the AI should fix it."* With
`ready`, a line under the wrong picture is **moved, not asked**: a phone
typed under "Other" or "Clothes", a car typed as a box ("Pick up"), a
suitcase put under barrels, a laptop under "Something else".

Output addition:

```jsonc
"fixes": [                              // 0..5, applied by the client at once
  {"itemId": "line-2",
   "action": {"type": "set_kind", "kind": "phone"},   // only set_kind, only a kind in input.kinds
   "text": "We moved \"aifone\" to Phones."}           // request language, <= 100 chars
]
```

- Only `set_kind` is auto-applied, and only to a kind the form offers
  (`input.kinds`); sea/air and country are never changed silently (they stay
  questions, 10.4/10.5).
- The client moves the line (keeping its words, count and photo), then shows
  one line per fix above Send with the new picture: "We moved it to Phones"
  + **Undo** (EN "Undo" / FR "Annuler"). Undo puts it back and that fix is
  not offered again for this form.
- If the new kind needs more (a phone needs model + price paid), the client
  opens that field right away and Send waits for it (blocking, like 10.4).
- A line that is in a fix is not also asked about in `questions`.
- Rules first: the word list (§6) produces fixes too (no AI needed);
  the model adds the misspelled / other-language ones.
- `aiCheckLog` adds `fixes` (count). The submitted request keeps
  `autoFixed: [{itemId, from, to}]` so businesses and the owner can see it.
