# Business request screen, simple (owner OK 12/30/2026)

Owner: "Is this the best design for the businesses? I want it to be very simple" -> canvas
https://claude.ai/artifact/7nLjCB6azrXu2945ys8nRT (5 screens) -> "Ok build".

Screens today: app `my_flutter_app/lib/screens/package_estimate_screen.dart` (+ widgets/package_ask_widgets.dart,
package_photo_ask_widgets.dart, package_bargain_widgets.dart, pay_now_widgets.dart, per_kg_widgets.dart,
arrive_by_widgets.dart, customer_language_tag.dart); website `admin_web/src/components/business/package-requests-panel.tsx`
(EstimateDialog, closed asks section, RequestDetailDialog) + per-kg-editor.tsx, photo-ask-box.tsx, request-messages.tsx.
UI only: no server, data or callable change. Same data is sent as today.

## Rules
- Nothing is removed. Every control below keeps a place (owner rule: a redesign keeps everything).
- Pictures first, few words (many users read poorly). Icons on buttons. Touch targets >= 44 px.
- Every new string in English AND French (app ARB + gen-l10n; web french-dom.ts).
- Website and app match: same order, same words.

## 1. Open request (no price sent yet)
Top to bottom:
1. Header: "Send your price", request code; a small deadline badge (clock icon, "By 6 PM") when there is an answer-by time.
2. Banners that exist today stay here (you are writing / locked by someone + Take over/Retry / request changed + Refresh).
3. One info box with icon chips: destination + Sea/Air icon, "N companies", "Writes in X", "Name after they choose" (lock).
   Customer details (name, tappable phone, receiver, day/place, not on WhatsApp) show here once visible, as today.
   Questions to the customer about the whole request stay just under it.
4. "What they send": one ROW per GROUP of identical items. Group = same kind + same description + same box size
   (+ same car details for cars) and none of them refused/free/with its own normal price. A group shows:
   - the first photo as a 64 px thumbnail with a count badge (tap = all photos of the group); no photo = the kind icon
   - "Suitcase × 5" (bold), the customer's words under it, then "From your price list" (green) or, only when empty,
     "Needs your price" (amber; the price box gets an amber border)
   - ONE price box. When the group has more than one piece: the Each / "All N together" choice (exists today) under it.
   - the sum line right-aligned: "5 × $60 = $300" (or "All 5 = $300")
   - small pill buttons: "Ask about it", "We can't take it" (applies to the whole group; Undo as today)
   - "Price separately" link when grouped: splits the group back into today's one-row-per-item (no data change).
   Typing a group price writes the same per-item price into every item of the group (same payload as typing each).
5. AIR requests: the weight row (scale icon, "12 kg", "Customer weighed it" / unknown, per-kg price box,
   "12 kg × $10 = $120", lower price from N kg) and one row per phone/device (phone icon, model, new/second hand,
   paid $X, price box, normal price). Same fields as today's per-kg editor, restyled into rows. "The customer reads"
   preview and "Remember my price" go under More options.
6. "More options" (collapsed by default, one tappable row with a sliders icon; opened shows): One price for everything
   (+ its total field), An item is free, Show my normal price, Discount if they send everything, Pickup fee + day/time,
   Arrives in about + "Can you make it by [date]?" Yes/Maybe/No, Note for the customer, Usual price on Laawol,
   privacy notes, Change history. Opens by itself if any of these already has a value or an error.
7. Bottom bar (sticky in the app, at the dialog bottom on the web): "Total" + big amount, and the main button with a send
   icon. Its label keeps today's logic (Send estimate / Send price / Change my price). Under it a quiet "Not for us"
   (today's decline with reason). "For X of Y items" / "You cannot take any item" line sits above the bar.

## 2. Price sent (waiting / chosen)
1. A 3-step progress: Price sent (done) -> They choose -> They pay (current step ringed; done = green check).
2. Your price, big.
3. Their lower-price ask card (Yes / I can do... / This is my best price) on top when there is one.
4. Two big buttons: Ask for a photo, Message (chat). Pay link status / resend / refund. Customer agreed by phone.
5. "Change my price" opens the same form as section 1, with the raise box (why higher) as today. Cancel request (chosen).

## 3. Closed or declined
Read-only summary, NO inputs: lock icon + "Closed" + one line ("The customer did not choose anyone" /
"The customer chose another company" / "You said not for us"), two tiles "Your price $620" and the result
("Lowest of 2" in green when true), then the items with the price you sent per group, the date, Change history.
The website shows this too (today it only greys out the form).
