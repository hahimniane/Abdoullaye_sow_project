/// The language a customer writes in, so staff know how to answer (owner
/// 12/19). Only a language we know: a wrong label is worse than none. The twin
/// of admin_web/src/lib/customer-language.ts. Both read the stored row and
/// give 'fr', 'en' or '' (show nothing).
library;

String _known(Object? value) => value == 'fr' || value == 'en' ? '$value' : '';

/// A WhatsApp conversation. `customerLanguage` is '' when the server does not
/// know. Conversations from before that field only have `whatsappLang`, whose
/// 'en' is also the fallback, so only its 'fr' counts.
String conversationLanguage(Map<String, dynamic> row) {
  if (row.containsKey('customerLanguage')) {
    return _known(row['customerLanguage']);
  }
  return row['whatsappLang'] == 'fr' ? 'fr' : '';
}

/// A package request: the language of the form. One made from a card order
/// never had a form.
String requestLanguage(Map<String, dynamic> row) =>
    row['cardOrder'] != null ? '' : _known(row['language']);
