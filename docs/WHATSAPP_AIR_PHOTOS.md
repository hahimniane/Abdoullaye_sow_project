# WhatsApp "Send a package": photos by Air, and typing what you send

Owner, 12/08/2026 (on his phone, Air to Guinea): "For air shipping it
doesn't ask for photos which is very important. Also it just has a box and
suitcase, let the people write what they have as optional."

## Rules

1. **Air always shows the photo screen** (BOXES), after the amounts, or
   straight after the items when only text was typed. **At least one photo
   is required by Air** (1 to 3). Sea is unchanged: the screen shows only
   when a box size was picked, and photos stay optional.
2. On Air the screen reads "Photos" / "For air, add photos of what you're
   sending: the business checks what goes on the plane before it gives a
   price." There are no inches fields unless a box size was picked.
3. **The photos always reach the business.** They go on the first box
   size, else on the first piece of the request (before, Air photos had
   nowhere to go).
4. **Item 1 is optional.** People can pick from the list, write what they
   send, or both. The text box is "Write what you send" (help: "Optional.
   E.g. clothes, shoes, a phone."). The server still refuses an empty
   ITEMS screen ("Add at least one item.").
5. The typed text becomes its own item, described in the customer's words;
   the business prices it.

## Flow version

The Flow JSON changed (Dropdowns not required, ITEMS → BOXES route), so
`FLOW_REVISION` is 4 and Meta needs a new version: deploy the server first
(it serves both), then `python3 ops/whatsapp/package_flow.py new-version`
and `publish`.

## Tests

`test/whatsapp-package-flow.test.js`: the Air walk asks for photos and
refuses none; "Air: photos are required and reach the business on the
first piece"; "item 1 is optional".
