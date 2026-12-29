/// A company's phone number on the customer's screens of "Send a package"
/// (docs/BUSINESS_NUMBERS.md): the compare rows, the price cards and the
/// chosen company. Pure - the widgets are in
/// `widgets/business_phone_widgets.dart`.
///
/// The server decides who gets a number (a signed-in account, never a
/// guest) and sends it as saved (`businessPhone`) and as +E.164
/// (`businessPhoneE164`, '' when it is not a clear number). WhatsApp needs
/// the +E.164 one; Call works with either.
library;

import 'business_card.dart' show cardPhoneDisplay;
import 'package_codes.dart' show packagePhoneCallUri, packageWhatsAppUri;

/// What the screens show and open for one company's number.
class BusinessPhone {
  const BusinessPhone({
    required this.display,
    required this.call,
    this.whatsApp,
  });

  /// "(914) 677-4969" for a US number, the number as saved otherwise.
  final String display;

  /// `tel:` - the +E.164 number when the server sent one.
  final Uri call;

  /// `https://wa.me/<digits>`, only from the +E.164 number; null without
  /// one, so a local number never opens a chat with a stranger abroad.
  final Uri? whatsApp;

  /// Null when there is nothing to dial: no number, or the server sent none
  /// (a guest, an older server).
  static BusinessPhone? of(String phone, {String e164 = ''}) {
    final saved = phone.trim();
    final full = e164.trim();
    final call = packagePhoneCallUri(full.isNotEmpty ? full : saved);
    if (call == null) return null;
    final display = cardPhoneDisplay(saved.isNotEmpty ? saved : full);
    return BusinessPhone(
      display: display.isEmpty ? (saved.isNotEmpty ? saved : full) : display,
      call: call,
      whatsApp: full.isEmpty ? null : packageWhatsAppUri(full),
    );
  }
}
