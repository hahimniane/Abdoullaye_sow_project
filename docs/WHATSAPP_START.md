# Starting "Send a package" on WhatsApp without knowing the words

Owner, 12/07/2026: "people have no idea they have to type that in order to
send a package". Before this, the form opened only on exact words ("send a
package"), and the welcome button was skipped for anyone who had dealt with
a business in the last 7 days. That covered every repeat customer and the
owner himself.

## What WhatsApp allows a business number

WhatsApp has no menu that is always on screen. What a business can do:

| Tool | Who sees it |
| --- | --- |
| Ice breakers (tap-to-start prompts) | Only a chat with no messages yet, and never when the person came from a wa.me link with text |
| Welcome event (`request_welcome`) | Someone opening the chat for the first time, before typing |
| Commands | Anyone who types "/" |
| A reply with a button | Anyone who writes anything |

Sources: Meta's Conversational Components page and Interactive messages
guide.

## What we do

1. **First open.** `enable_welcome_message` is on. A `request_welcome`
   event gets the Send a package form message at once. Its text is in both
   languages, because nothing tells us the person's language yet. It does
   not create a conversation. It counts as a button sent for the hourly gap.
2. **Any message.** It still files as a conversation as before, and the
   answer carries the Send a package button (`whatsapp_welcome.js`):
   - never while someone is chatting with the person: Laawol or any
     business wrote to them in the last 24 hours (`lastStaffMessageAtMs`
     on any of their threads);
   - at most once an hour per phone (`whatsappWelcomeSent`, TTL on
     `expiresAt`);
   - having shipments or requests no longer blocks it.
   - A message that went to a business (businesses mode) opens **that
     business's** form (`requestSlug`), with its name in the text, so the
     customer stays theirs. A business that is not approved or takes no
     requests gets no button: its usual auto-reply goes out.
3. **Commands.** "/send" (Send a package) and "/envoyer" (Envoyer un
   colis). `fold()` drops the "/", so they open the form like the words.
4. **More send words.** "send parcel", "send a box", "ship a package",
   "envoyer un paquet", "envoi colis" and similar open the form. A bare
   "colis" or "package" does not: that is often "where is my package", and
   a message that opens the form never reaches the business. It gets the
   button reply instead.

## Setting it on the number

`python3 ops/whatsapp/ice_breakers.py set` sends prompts, commands and
`enable_welcome_message: true` together. Deploy the server first: the old
server ignores `request_welcome`, so the person would get nothing.

## Testing

Emulator: `npm run test:whatsapp` (the welcome describe), unit:
`test/whatsapp-welcome.test.js`, `test/whatsapp-package-flow.test.js`.
On a real phone: write "hi" to +1 347-559-6214 and see the button. The
first-open welcome needs a phone that never wrote to the number, or a
deleted chat.
