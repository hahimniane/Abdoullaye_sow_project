# Calls through Laawol

Owner, 12/29/2026. Approved design: canvas "Laawol calls design" (6 screens).

- "I just want these calls to happen through the app first."
- "we should encourage people to call through the app. and then if they still want it they can then use the companies phone number. though people should only see all of these when they are signed in"
- "we should encourage the people to send the request though then call afterwards if the need imediate quote"
- No recording. No customer code: the customer just says "I found you on Laawol".

## How a call works

1. A signed-in customer taps **Call free** in the website or the app. The call runs over their internet, like a WhatsApp call, so it is free for them.
2. Twilio Voice connects that internet call to the company's normal phone (`businessPhoneE164`). Laawol pays Twilio, about 2 cents a minute.
3. The company's phone shows Laawol's number. When they pick up, they hear a whisper: "Laawol customer from Guinea." After that the two people talk.
4. After the call, the company gets a push and an entry in **Calls** (console + app) with the customer's name, phone, country, time, minutes and "Found you on Laawol". Missed calls show in red with Call back.
5. No answer: the customer sees "They will call you back", and can leave a voice message, send a WhatsApp, or call again.

## The switch (dark until the owner funds Twilio)

`platformConfig/calls` = `{enabled: bool, dailyMinutesPerCustomer: 30, maxCallMinutes: 15}`. Missing or `enabled !== true` means OFF.

While OFF, every screen behaves exactly as today (docs/BUSINESS_NUMBERS.md: number + Call (`tel:`) + WhatsApp). Nothing new shows to customers.

## Server (my_flutter_app/functions, new module `laawol_calls.js`)

### Secrets

These are not created yet; the owner must say yes first. New functions that need them deploy only after that.

- `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`: a Twilio API key, used for Voice access tokens.
- `TWILIO_TWIML_APP_SID`: the TwiML App whose Voice URL is `laawolCallTwiml`.
- `TWILIO_VOICE_CALLER_ID`: an E.164 Twilio number. If empty, use `TWILIO_FROM_NUMBER`.
- Existing secrets: `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` (the auth token checks webhook signatures).

### Pure helpers (unit-tested)

**`buildVoiceAccessToken({accountSid, apiKeySid, apiKeySecret, appSid, identity, ttlSeconds})`**
- An HS256 JWT signed with node `crypto`; no new npm package.
- Header: `{typ:"JWT", alg:"HS256", cty:"twilio-fpa;v=1"}`.
- Payload: `{jti:"<apiKeySid>-<now>", iss: apiKeySid, sub: accountSid, iat, exp, grants:{identity, voice:{outgoing:{application_sid: appSid}}}}`.

**`callIdentity(uid)`** → `"c_" + uid`.

**`buildDialTwiml({callerId, businessE164, timeLimitSeconds, actionUrl, whisperUrl})`**
- `<Dial callerId timeLimit timeout="18" answerOnBridge="true" action method="POST"><Number url method="POST">…</Number></Dial>`
- `timeoutSeconds` (default 18, the company's ring) is 25 for the fallback leg; see "No answer -> Laawol".
- All values are XML-escaped.

**`buildWhisperTwiml({businessName, businessId, customerCountry})`**
- One clip, a professional ElevenLabs voice ("Sarah", the owner's pick 12/30/2026), from `public_site/call-voice/sarah/`:
  `<Play>{company}-{country}.mp3</Play>` = "Hi Nensona, you have a call from a Laawol customer in Guinea."
- Companies: nensona, keren, keetah, landa, sangouya (a word in the name or id); any other company: `generic` ("Hi, you have a call...").
- No clip for the country: `{company}.mp3` ("...from a Laawol customer."). A new partner or country needs new clips (15 per company).
- Owner 12/30: the clone of his own voice sounded fast and robotic; joined two-part clips sounded odd.

**`twilioSignatureValid({authToken, url, params, signature})`**
- Twilio's HMAC-SHA1 check over url + sorted params, base64, compared in constant time.

**`callOutcome(dialCallStatus, durationSeconds)`**
- `completed` with more than 0 seconds → `"answered"`.
- `busy`, `no-answer`, `failed`, `canceled`, or `completed` with 0 seconds → `"missed"`.

**`minutesLeftToday(usedSeconds, dailyMinutes)`**
- Uses the US Eastern calendar day.

### Callables (v2 onCall, region as the rest)

#### `startLaawolCall({businessId, askToken?, countryId?, source})`

`source` is one of `"compare" | "offer" | "chosen" | "company"`.
`countryId` (optional, a destination id such as `"guinea"` or
`"c-te-d-ivoire"`) picks the company's number for that country when the
call has no ask; see "One number per country" below.

Refused in these cases:
- `unauthenticated` for no auth or an anonymous caller (`isAnonymousCaller`).
- `failed-precondition` `calls_off` when the switch is off.
- `not-found` when the business is not found or has no E.164 phone (neither
  `phone` nor any `countryPhones` entry).
- `resource-exhausted` `minutes_used` when the daily cap is reached.

When it succeeds, it:
- creates `laawolCalls/{callId}`:
  `{customerUid, customerName, customerPhone, customerCountry, businessId, businessName, askId|null, source, status:"starting", seconds:0, createdAt, voiceMessagePath:null}`
  - `customerPhone` comes from the user profile or the verified phone.
  - `customerCountry` is the ask's from-country, then the profile country, then `""`.
- returns `{callId, token, identity, maxSeconds}`.
  - `maxSeconds` is the smaller of `maxCallMinutes*60` and the minutes left today.
  - The token lives 600 s.

#### `logBusinessContactTap({businessId, kind, askToken?, source})`

- `kind` is one of `"number" | "whatsapp" | "tel"`.
- Writes `businessContactTaps` `{businessId, uid, kind, source, askId|null, at}`.
- Signed-in only; quietly ignores anyone else.
- This is fire-and-forget: the client never waits on it.

#### `attachLaawolCallVoice({callId, storagePath})`

- Only the call's customer may call it, and only while status is `"missed"`.
- The path must start with `laawolCalls/{callId}/`.
- Sets `voiceMessagePath` and `voiceMessageAt`, then pushes the business again: "Voice message from {name}".

#### `getLaawolCall({callId})`

- Open to the customer of the call, or that business's staff.
- Returns `{status, seconds, businessName}`.
- After hang-up, the client polls it about twice, a second apart, to choose the Missed or Ended screen.

#### `listLaawolCalls({businessId, cursor?})`

- Business staff only, with the same membership check as other console lists.
- Newest first, 50 per page.
- Rows: `{callId, customerName, customerPhone, customerPhoneE164, customerCountry, status, seconds, createdAt (ms), voiceMessageUrl|null (signed URL, 1 h)}`.

### HTTP functions (onRequest, POST from Twilio)

Each one checks the Twilio signature first; a bad signature gets 403.

#### `laawolCallTwiml`

- Twilio sends `From=client:c_<uid>` and `callId`.
- Load the call. It must exist, have `status:"starting"`, and `"c_"+customerUid` must equal the `From` identity. Otherwise answer `<Reject/>`.
- Set `status:"ringing"` and `twilioCallSid`.
- Return the Dial TwiML.

#### `laawolCallWhisper?callId=` → whisper TwiML

#### `laawolCallStatus?callId=` (Dial action)

- Reads `DialCallStatus` and `DialCallDuration`, then sets `status` (answered|missed), `seconds` and `endedAt`.
- Adds the seconds to `laawolCallUsage/{uid}_{yyyy-mm-dd ET}`.
- Pushes the business's staff, the same people who get request pushes (reuse the existing staff push helper):
  - answered: "{name} called you ({n} min)"
  - missed: "Missed call: {name}"
  - The push is in each staff member's language.
- Returns `<Response><Hangup/></Response>`.

### Flag on existing payloads

- `getPackageRequestByToken` and `listPackageRequestOptions` gain `callsEnabled: true|false`.
- It is true only when the switch is on AND the viewer is signed in (same rule as phones).
- No change to who gets phones.

### Rules

- `laawolCalls`, `laawolCallUsage` and `businessContactTaps`: no client reads or writes; everything goes through callables.
- Storage: `laawolCalls/{callId}/{file}`, write by any signed-in user, audio only, at most 5 MB. `attachLaawolCallVoice` checks ownership.

### Tests

- Unit tests for every helper: JWT shape and signature, TwiML escaping, signature check (Twilio's documented example), outcome, minutes.
- Emulator tests for callables:
  - start: guest, anonymous, off, cap and ok cases;
  - TwiML: wrong identity rejected, ok case;
  - status: answered and missed, usage added, push queued;
  - attach voice: ownership;
  - list: staff only.

## Customer screens (website + app, same round)

When `callsEnabled` is false, keep today's BusinessPhoneLine / business phone widgets unchanged.

When it is true:

**Price cards (offers) and the chosen card:**
- The big primary button is **Call free**, with the smaller line "Through Laawol, from anywhere".
- Under it, two smaller buttons: **WhatsApp** and **Their number**.

**Compare rows (choose the companies, before a request is sent):**
- Keep the request flow primary.
- A compact row shows: "Need an answer now?", then **Call free** · WhatsApp · Their number.
- Tapping any of them never ticks or unticks the row.
- Tip under it: "Send the package first. The company sees your photos and gives a better price."

**Their number:**
- Reveals the number (US style) with a **Dial** button (`tel:`).
- A warning box: "Outside the US this is an international call and costs you money. Call free costs nothing." Then: "Say: "I found you on Laawol.""
- Logs tap `number`.

**WhatsApp:**
- Prefilled text: "Hi, I found you on Laawol. I want to send a package to {country}." When the country is unknown: "Hi, I found you on Laawol."
- Logs tap `whatsapp`.

**Calling screen (full screen):**
- Deep teal background, the company initials in a rounded square, the company name, and the state: "Connecting…", "Ringing…", or a mm:ss timer.
- A "Free call through Laawol" badge.
- **Mute**, **Speaker** (app only) and a red **End call** button.
- Footer: "Uses your internet, like a WhatsApp call. Weak internet? You can send a WhatsApp instead."
- The microphone permission is asked when the customer taps Call. If it is denied: "Allow the microphone to call", with a WhatsApp button.
- If the connection fails: "The call could not connect" with **Send a WhatsApp** and **Try again**.
- At `maxSeconds - 60` show "1 minute left".

**After hang-up:** `getLaawolCall`:
- answered → "Call ended · {mm:ss}", with Close.
- missed → the No-answer screen: "{Company} did not answer". It has:
  - a green tick with "They will call you back" and "We sent them your name and number: {masked phone}";
  - **Leave a voice message** (primary; it reuses the existing request voice recorder and uploads to `laawolCalls/{callId}/voice.m4a|webm`, then calls `attachLaawolCallVoice`);
  - **Send a WhatsApp** and **Call again**.

**Errors from startLaawolCall:**
- `minutes_used` → "You used today's free minutes. Send a WhatsApp or call tomorrow."
- `calls_off` → fall back to today's buttons.

**Guests:** unchanged ("Sign in to see their phone number" + Sign in). The wording becomes **Sign in to call** when the switch is on.

## Business screens (console + app, same round)

**Calls** page/screen:
- Business staff only, listed under the requests area.
- Rows from `listLaawolCalls`:
  - customer name (bold), status pill (answered = green "4 min", missed = red "Missed");
  - phone (US style or as saved, `data-no-translate`), country, and date/time (Dec 30, 2026 · 3:22 PM, ET);
  - "Found you on Laawol";
  - **Call back** (`tel:`) and **WhatsApp** (`wa.me`) buttons, and a voice message player when there is one.
- Empty state: "No calls yet. Customers can call you free through Laawol."
- A push tap opens Calls.

## Words (EN → FR)

| English | French |
| --- | --- |
| Call free | Appel gratuit |
| Through Laawol, from anywhere | Par Laawol, depuis n'importe où |
| Their number | Leur numéro |
| Dial | Composer |
| Outside the US this is an international call and costs you money. Call free costs nothing. | Hors des États-Unis, c'est un appel international payant. L'appel gratuit ne coûte rien. |
| Say: "I found you on Laawol." | Dites : « Je vous ai trouvé sur Laawol. » |
| Hi, I found you on Laawol. I want to send a package to {country}. | Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis en {country}. |
| Hi, I found you on Laawol. | Bonjour, je vous ai trouvé sur Laawol. |
| Need an answer now? | Besoin d'une réponse maintenant ? |
| Send the package first. The company sees your photos and gives a better price. | Envoyez d'abord le colis. La société voit vos photos et donne un meilleur prix. |
| Connecting… | Connexion… |
| Ringing… | Ça sonne… |
| Free call through Laawol | Appel gratuit par Laawol |
| Mute | Muet |
| Speaker | Haut-parleur |
| End call | Raccrocher |
| Uses your internet, like a WhatsApp call. Weak internet? You can send a WhatsApp instead. | Utilise votre internet, comme un appel WhatsApp. Internet faible ? Envoyez plutôt un WhatsApp. |
| Allow the microphone to call | Autorisez le micro pour appeler |
| The call could not connect | L'appel n'a pas pu se connecter |
| Try again | Réessayer |
| 1 minute left | Il reste 1 minute |
| Call ended | Appel terminé |
| Close | Fermer |
| {Company} did not answer | {Company} n'a pas répondu |
| They will call you back | Ils vont vous rappeler |
| We sent them your name and number: | Nous leur avons envoyé votre nom et votre numéro : |
| Leave a voice message | Laisser un message vocal |
| Send a WhatsApp | Envoyer un WhatsApp |
| Call again | Rappeler |
| You used today's free minutes. Send a WhatsApp or call tomorrow. | Vous avez utilisé vos minutes gratuites du jour. Envoyez un WhatsApp ou appelez demain. |
| Sign in to call | Connectez-vous pour appeler |
| Calls | Appels |
| Missed | Manqué |
| Found you on Laawol | Vous a trouvé sur Laawol |
| Call back | Rappeler |
| No calls yet. Customers can call you free through Laawol. | Pas encore d'appels. Les clients peuvent vous appeler gratuitement par Laawol. |
| Voice message | Message vocal |
| {name} called you ({n} min) | {name} vous a appelé ({n} min) |
| Missed call: {name} | Appel manqué : {name} |
| Voice message from {name} | Message vocal de {name} |

## Libraries

- Web: `@twilio/voice-sdk` (Device, `device.connect({params:{callId}})`), loaded with a dynamic import, so it only loads when Call is tapped.
- App: `twilio_voice` (outgoing only; no incoming, no PushKit). The Android `RECORD_AUDIO` and iOS `NSMicrophoneUsageDescription` permissions already exist for voice messages; check them.

## Decisions made while building (12/30/2026)

- `callsOn` (the switch alone, true for guests too) sits next to `callsEnabled` on `getPackageRequestByToken` (page + ask) and `listPackageRequestOptions`, so a guest's line can say "Sign in to call". It carries no phone.
- Android: `twilio_voice` needs Android 8 (API 26). The app still installs on Android 7 (`tools:overrideLibrary` in AndroidManifest.xml). `LaawolCallSupport` reads the API level at startup (`sdkInt` on the `com.laawoldigital.app/device` channel) and hides Call free below 26, so those phones see today's number + WhatsApp.
- French WhatsApp text: "en Guinée", "au Sénégal", "aux États-Unis" (`frenchToCountry`, same list on web and app).
- Voice message links are Firebase download-token links (like request voice messages), not 1-hour signed URLs.
- `listLaawolCalls` replies `{calls, nextCursor}` (the cursor is the last row's `createdAtMs`), with index `laawolCalls(businessId asc, createdAtMs desc)`.
- Staff check = `requireBusinessPermission(uid, businessId, "containers")`, the same as request actions. Push data: `{type:"laawol_call", event:"answered"|"missed"|"voice", businessId, callId}`.
- Twilio (created 12/30 with the owner's yes): API key "Laawol calls (voice tokens)", TwiML App "Laawol calls" → `https://us-central1-laawol-a855a.cloudfunctions.net/laawolCallTwiml`, caller ID = the toll-free number in `TWILIO_FROM_NUMBER`.
- **Test mode** (owner 12/30 "Lets test the call first"): `platformConfig/calls {enabled:false, testUids:[uid...], testRingTo:"+1..."}`. Only those accounts see Call free (`callsEnabled`); their calls ring `testRingTo` instead of the company, are saved with `test: true`, push no one and never show in the company's Calls list.

## One number per country (owner 12/30/2026)

Keren Auto Sales answers Guinea customers on Abdoulaye Sow's phone and Côte
d'Ivoire customers on Yao's. A company may carry `countryPhones` (see
docs/BUSINESS_NUMBERS.md "One number per country"); the number a call rings
(`businessPhoneE164` on the call record, what `laawolCallTwiml` dials) is:

1. the caller's own ask (`askToken`): its destination country
   (`destinationCountryId`/`Name`; the origin on a Guinea -> USA ask);
2. else the `countryId` the screen sends (a call before any request);
3. else none: the company's main `phone`.

`phoneForCountry` picks the entry for that country, else `phone`. Pure
helpers `callCountryOf(ask, data)` and `businessRingTo(business, country)`
in `laawol_calls.js`, unit-tested in `test/laawol-calls.test.js`. Test mode
still rings `testRingTo`. The call screen shows no number, so nothing else
changes there.

Clients send the row's country as `countryId` on Call free and contact taps
made before any request (website `LaawolCallButtons` `countryId` prop via
`callTargetPayload` in `lib/laawol-calls.ts`; app `LaawolCallSetup.countryId`
via `laawolCallPayload` in `lib/services/laawol_calls.dart`): the compare
rows send the destination id, the Guinea -> USA rows the origin id. Screens
with an ask send its token only (the ask decides). A screen with no country
sends none and rings the main phone. The app's Firestore fallback rows
(`BusinessDestinationOption.fromFirestoreData`) read `countryPhones` for the
row's destination too (`destinationRowPhone`, same matching as
`countryIso`).

## No answer -> Laawol (owner 12/30/2026)

"if the company doesn't answer the call should come to my phone".

- Setting: `platformConfig/calls.fallbackPhone`, a US `+1` E.164 number (read with `enabled` / `dailyMinutesPerCustomer`, `usFallbackPhone`). Missing, not `+1` or invalid = no fallback, exactly as before.
- The company now rings **18 s** (`BUSINESS_RING_SECONDS`), before most cell voicemails pick up.
- `laawolCallStatus` (company leg): when the outcome is missed (`busy`, `no-answer`, `failed`, or `completed` with 0 s; never `canceled`), the customer's leg is still up (`CallStatus` not completed/canceled/busy/failed/no-answer), a fallback is set, the call has no `fallback` yet, and the fallback is not the number the company leg rang (`fallbackRingTo`), it answers with a second Dial instead of `<Hangup/>`:
  `<Dial callerId timeLimit=<maxSeconds minus talked> timeout="25" answerOnBridge="true" action=laawolCallStatus?callId=…&stage=fallback><Number url=laawolCallWhisper?callId=…>fallback</Number></Dial>`.
  The owner hears the same whisper as the company ("Hi Keren, you have a call from a Laawol customer in Guinea").
- The company keeps its missed call: `status:"missed"`, `seconds:0`, the "Missed call" push and its Calls row are unchanged.
- The call record gains `fallback: {to:"…7935" (last 4 only), outcome:"ringing"|"answered"|"missed", seconds, startedAtMs, dialCallStatus, endedAtMs}`. `&stage=fallback` reports only fill it in (once; a call whose fallback is not `ringing` is ignored), never ring anyone again, push no one, and add the owner's talked seconds to `laawolCallUsage` (the daily limit counts them).
- `getLaawolCall` for the call's **customer** (`customerViewOf`): fallback answered → `{status:"answered", seconds: fallback seconds}` (normal "Call ended"); fallback still ringing → `"ringing"` (the screen keeps checking, then its own view decides); fallback missed → `"missed"`. Staff still read `"missed"`. No client wording changed.
- The website gives up ringing after 60 s (`RING_SAFETY_MS`, was 45 s; the app's `ringTimeout` is already 60 s) so 18 s + 25 s of ringing is never cut off.
- Twilio signs the action URL with its query, so `&stage=fallback` is covered by the signature check (a report signed without it is refused).
- Tests: `test/laawol-calls.test.js` ("no answer -> Laawol": the pure part and the webhook on an in-memory Firestore).
