/// The language a customer writes in, so staff know how to answer (owner
/// 12/19). Only a language we know: a wrong label is worse than none. The twin
/// of admin_web/src/lib/customer-language.ts. Both read the stored row and
/// give 'fr', 'en' or '' (show nothing).
library;

String _known(Object? value) => value == 'fr' || value == 'en' ? '$value' : '';

/// A conversation, on WhatsApp or in our own support. `customerLanguage` is ''
/// when the server does not know. Conversations from before that field only
/// have `whatsappLang`, whose 'en' is also the fallback, so only its 'fr'
/// counts.
String conversationLanguage(Map<String, dynamic> row) {
  if (row.containsKey('customerLanguage')) {
    return _known(row['customerLanguage']);
  }
  return row['whatsappLang'] == 'fr' ? 'fr' : '';
}

/// A package request: what the server worked out when it was sent (French
/// words on an English form count as French), else the language of the form.
/// One made from a card order never had a form.
String requestLanguage(Map<String, dynamic> row) {
  if (row['cardOrder'] != null) return '';
  final said = _known(row['customerLanguage']);
  return said.isNotEmpty ? said : _known(row['language']);
}
