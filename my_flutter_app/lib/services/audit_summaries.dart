// French for the History sentences the server writes in English.
//
// Container, lot-ledger and invoice audit rows (`lotLedgerAudit.summary`)
// are built in functions/index.js (containerAudit, writeLotLedgerAudit, ...).
// They mix fixed wording with what staff typed - a customer's name, a VIN, a
// container label - so each shape here translates the fixed wording and
// carries every typed part across verbatim. A sentence this table does not
// fully know is left exactly as written.
//
// A mirror of admin_web/src/lib/audit-summaries.ts, rule for rule and in the
// same order; both run functions/test/fixtures/audit-summary-cases.json. When
// the server gains a sentence, add its shape to both and a case to the file.

typedef AuditLookup = String? Function(String english);

const String _money = r'\$[0-9][0-9,]*(?:\.[0-9]{1,2})?';
const String _months =
    'January|February|March|April|May|June|July|August|September|October|'
    'November|December';
const String _transferCode = r'TR-[A-Z0-9]+';

const Map<String, String> _contactFields = {
  "customer's name": 'nom du client',
  "customer's phone": 'téléphone du client',
  "receiver's name": 'nom du destinataire',
  "receiver's phone": 'téléphone du destinataire',
  "customer's WhatsApp updates": 'mises à jour WhatsApp du client',
  "receiver's WhatsApp updates": 'mises à jour WhatsApp du destinataire',
  'sender is the receiver': 'l’expéditeur est le destinataire',
};

// updateContainer reports the record's own field keys.
const Map<String, String> _containerFields = {
  'label': 'nom',
  'containerNumber': 'numéro de conteneur',
  'bookingReference': 'référence de réservation',
  'destinationCountryId': 'pays de destination',
  'destinationCountryName': 'pays de destination',
  'notes': 'notes',
  'carrierScac': 'compagnie maritime',
  // docs/CONTAINER_SHIP_DAY.md: corrected after shipping.
  'shipped date': 'date d’expédition',
  'mattresses': 'matelas',
};

// A sailing day in History is month-first ("Nov 28, 2026"); French puts the
// day first with these short months, as the screens do ("28 nov. 2026").
const Map<String, String> _shortMonthsFr = {
  'Jan': 'janv.', 'Feb': 'févr.', 'Mar': 'mars', 'Apr': 'avr.', 'May': 'mai',
  'Jun': 'juin', 'Jul': 'juil.', 'Aug': 'août', 'Sep': 'sept.', 'Oct': 'oct.',
  'Nov': 'nov.', 'Dec': 'déc.',
};

// setContainerStatus "Finished marking … <status>" names the stored status.
const Map<String, String> _containerStatusesFr = {
  'shipped': 'expédié',
  'arrived': 'prêt à récupérer',
};

// container_updates.js CONTAINER_UPDATE: the update a status message sends.
const Map<String, String> _containerUpdatesFr = {
  'received': 'reçu',
  'confirm': 'confirmation',
  'shipped': 'expédié',
  'at_port': 'au port',
  'arrived': 'arrivé',
  'delivered': 'livré',
  'receipt': 'reçu (document)',
};

// container_manifest.js LINE_FIELD_LABELS: what an edited line names.
const Map<String, String> _lineFields = {
  'kind': 'type',
  'VIN': 'VIN',
  'make': 'marque',
  'model': 'modèle',
  'year': 'année',
  'quantity': 'quantité',
  'description': 'description',
  'owner': 'propriétaire',
  'size': 'taille',
  'destination': 'destination',
  'price': 'prix',
  'pay on arrival': 'paiement à l’arrivée',
  'pieces': 'colis',
  'piece prices': 'prix des colis',
};

// shipment_tracking.js CONTAINER_STATUS_LABEL.
const Map<String, String> _carrierStatuses = {
  'Tracking request received': 'Demande de suivi reçue',
  'Loaded on vessel': 'Chargé sur le navire',
  'Discharged at terminal': 'Déchargé au terminal',
  'Available for pickup': 'Disponible pour le retrait',
  'Held at terminal': 'Retenu au terminal',
  'Awaiting inland transfer': 'En attente de transfert intérieur',
  'On rail': 'Sur le rail',
  'Left the terminal': 'A quitté le terminal',
  'Picked up': 'Retiré',
  'Delivered': 'Livré',
  'Empty container returned': 'Conteneur vide restitué',
};

// Invoice payment methods (invoice_ledger.js keys).
const Map<String, String> _paymentMethods = {
  'cash': 'espèces',
  'zelle': 'Zelle',
  'cashapp': 'Cash App',
  'venmo': 'Venmo',
  'check': 'chèque',
  'card_in_person': 'carte en personne',
  'other': 'autre',
};

const Map<String, String> _writeOffReasonsFr = {
  'Lost in transit': 'Perdu en route',
  'Damaged': 'Endommagé',
  'Stolen': 'Volé',
  'Other': 'Autre',
};

const Map<String, String> _monthsFr = {
  'January': 'janvier', 'February': 'février', 'March': 'mars',
  'April': 'avril', 'May': 'mai', 'June': 'juin', 'July': 'juillet',
  'August': 'août', 'September': 'septembre', 'October': 'octobre',
  'November': 'novembre', 'December': 'décembre',
};

const Map<String, String> _repaymentMethodsFr = {
  'cash': 'espèces',
  'zelle': 'Zelle',
  'check': 'chèque',
  'other': 'autre moyen',
};

String _plural(String count, String one, String many) =>
    int.tryParse(count) == 1 ? one : many;

/// French reads 0 and 1 as singular.
String _frPlural(String count, String one, String many) =>
    (int.tryParse(count) ?? 0) <= 1 ? one : many;

String _itemsFr(String count) =>
    '$count ${_frPlural(count, 'article', 'articles')}';

/// One counted part of a piece summary: "2 barrels", "1 box", "3 items",
/// "1 car"; null for anything else, which is carried across as written.
String? _piecePart(String value) {
  final m = RegExp(r'^(\d+) (barrels?|box(?:es)?|items?|cars?)$')
      .firstMatch(value);
  if (m == null) return null;
  final n = m.group(1)!;
  final kind = m.group(2)!;
  if (kind.startsWith('barrel')) return '$n ${_plural(n, 'baril', 'barils')}';
  if (kind.startsWith('box')) return '$n ${_plural(n, 'carton', 'cartons')}';
  if (kind.startsWith('item')) {
    return '$n ${_plural(n, 'article', 'articles')}';
  }
  return '$n ${_plural(n, 'voiture', 'voitures')}';
}

/// "car 1HG…", "3 barrels", "2 barrels, 1 box, TV", "a line" or typed text.
String _lineWhat(String value) {
  var m = RegExp(r'^car (.+)$').firstMatch(value);
  if (m != null) return 'la voiture ${m.group(1)}';
  m = RegExp(r'^(\d+) barrels?$').firstMatch(value);
  if (m != null) {
    return '${m.group(1)} ${_plural(m.group(1)!, 'baril', 'barils')}';
  }
  if (value == 'a line') return 'une ligne';
  final parts = value.split(', ');
  if (parts.any((part) => _piecePart(part) != null)) {
    return parts.map((part) => _piecePart(part) ?? part).join(', ');
  }
  return value;
}

/// "3 barrels for Fatou Diallo", a line with no customer, or "a package".
String _lineTitle(String value) {
  if (value == 'a package') return 'un colis';
  final m = RegExp(r'^(.+?) for (.+)$').firstMatch(value);
  return m != null
      ? '${_lineWhat(m.group(1)!)} pour ${m.group(2)}'
      : _lineWhat(value);
}

String _ofLineTitle(String value) {
  final title = _lineTitle(value);
  return title == 'un colis' ? 'd’un colis' : 'de $title';
}

String _removal(String value) {
  final what = _lineWhat(value);
  return what == 'une ligne' ? 'Retrait d’une ligne' : 'Retrait de $what';
}

/// Every item known, or null so the sentence is left whole.
String? _fieldList(String value) {
  final out = <String>[];
  for (final part in value.split(', ')) {
    final french =
        _contactFields[part] ?? _containerFields[part] ?? _lineFields[part];
    if (french == null) return null;
    if (!out.contains(french)) out.add(french);
  }
  return out.join(', ');
}

/// One part of a package price change; null for anything else.
String? _priceChangePart(String value) {
  const amount = '($_money|no price)';
  final m = RegExp('^price $amount → $amount\$').firstMatch(value);
  String fr(String v) => v == 'no price' ? 'sans prix' : v;
  if (m != null) return 'prix ${fr(m.group(1)!)} → ${fr(m.group(2)!)}';
  if (value == 'pay on arrival on') return 'paiement à l’arrivée activé';
  if (value == 'pay on arrival off') return 'paiement à l’arrivée désactivé';
  return null;
}

String _via(String value, AuditLookup lookup) =>
    _paymentMethods[value] ?? lookup(value) ?? value;

String _business(String name) => name == 'The business' ? 'L’entreprise' : name;

typedef _Render = String? Function(List<String?> m, AuditLookup lookup);

class _Rule {
  _Rule(String pattern, this.render) : pattern = RegExp(pattern);
  final RegExp pattern;
  final _Render render;
}

/// "$1,200.50" -> "1 200,50 $": French money, for the rate-change sentences
/// (docs/PARKING_RATE_CHANGE.md spells these out).
String _moneyFr(String usd) {
  final parts = usd.substring(1).split('.');
  final whole = parts[0].replaceAll(',', ' ');
  return '$whole,${parts.length > 1 ? parts[1].padRight(2, '0') : '00'} \$';
}

/// "11/01/2026" (month first) -> "01/11/2026" (day first).
String _dateFr(String us) {
  final p = us.split('/');
  return p.length == 3 ? '${p[1]}/${p[0]}/${p[2]}' : us;
}

const String _usDate = r'\d{2}/\d{2}/\d{4}';

final List<_Rule> _rules = [
  // --- Staff expenses off their parking bill ---
  _Rule(r"^(.+)'s expenses come off (.+)'s parking bill$", (m, _) =>
      'Les dépenses de ${m[1]} sont déduites de la facture de parking de '
      '${m[2]}'),
  _Rule(r'^(.+) unlinked from their parking bill$',
      (m, _) => '${m[1]} n’est plus lié(e) à sa facture de parking'),
  _Rule(r'^(.+) unlinked from (.+)$',
      (m, _) => '${m[1]} n’est plus lié(e) à ${m[2]}'),
  _Rule('^Paid back ($_money) for expenses \\((\\w+)\\)(?: — (.+))?\$',
      (m, _) =>
          'Remboursé ${m[1]} de dépenses '
          '(${_repaymentMethodsFr[m[2]] ?? m[2]})'
          '${m[3] != null ? ' — ${m[3]}' : ''}'),
  _Rule('^Voided a ($_money) payback(?: — (.+))?\$', (m, _) =>
      'Remboursement de ${m[1]} invalidé${m[2] != null ? ' — ${m[2]}' : ''}'),
  // --- A sale switched between paid and credit ---
  _Rule(
      '^Switched to credit: (?:($_money) paid at the sale \\((\\w+)\\), )?'
      '($_money) owed(?: by (.+))?\$',
      (m, lookup) =>
          'Passée à crédit : '
          '${m[1] != null ? '${m[1]} payés à la vente (${_via(m[2]!, lookup)}), ' : ''}'
          '${m[3]} dus${m[4] != null ? ' par ${m[4]}' : ''}'),
  _Rule('^Switched to paid: ($_money) paid at the sale \\((\\w+)\\)\$',
      (m, lookup) =>
          'Passée en payée : ${m[1]} payés à la vente '
          '(${_via(m[2]!, lookup)})'),

  // --- Parking discounts; the reason is typed ---
  _Rule('^Discount of ($_money) given \\((.*)\\)\$',
      (m, _) => 'Remise de ${m[1]} accordée (${m[2]})'),
  _Rule('^Settled for ($_money): discount of ($_money) \\((.*)\\)\$',
      (m, _) => 'Réglé pour ${m[1]} : remise de ${m[2]} (${m[3]})'),
  _Rule('^Discount of ($_money) undone\$',
      (m, _) => 'Remise de ${m[1]} annulée'),

  // --- Parking rate changes (docs/PARKING_RATE_CHANGE.md) ---
  _Rule(
      '^Daily rate ($_money) → ($_money) (?:from ($_usDate)|for the whole stay)'
      '(?: — total ($_money) → ($_money))?\$',
      (m, _) =>
          'Tarif journalier ${_moneyFr(m[1]!)} → ${_moneyFr(m[2]!)} '
          '${m[3] != null ? 'à partir du ${_dateFr(m[3]!)}' : 'pour tout le séjour'}'
          '${m[4] != null ? ' — total ${_moneyFr(m[4]!)} → ${_moneyFr(m[5]!)}' : ''}'),
  _Rule('^Rate change undone \\(($_money) from ($_usDate)\\)\$',
      (m, _) =>
          'Changement de tarif annulé (${_moneyFr(m[1]!)} à partir du '
          '${_dateFr(m[2]!)})'),

  // --- Store transfers ---
  _Rule('^Sent (\\d+) items? from (.+?) to (.+) \\(($_transferCode)\\)\$',
      (m, _) =>
          'Envoi de ${_itemsFr(m[1]!)} de ${m[2]} vers ${m[3]} (${m[4]})'),
  _Rule('^Cancelled ($_transferCode): (\\d+) items? back in (.+)\$',
      (m, _) =>
          'Annulation de ${m[1]} : ${_itemsFr(m[2]!)} de retour à ${m[3]}'),
  _Rule('^Discarded the draft ($_transferCode)\$',
      (m, _) => 'Brouillon ${m[1]} supprimé'),
  _Rule('^(.+) received all (\\d+) items? of ($_transferCode)\$', (m, _) =>
      int.tryParse(m[2]!) == 1
          ? '${m[1]} a reçu l’article de ${m[3]}'
          : '${m[1]} a reçu les ${m[2]} articles de ${m[3]}'),
  _Rule(
      '^(.+) received (\\d+) of (\\d+) items? of ($_transferCode): '
      '(\\d+) missing\$',
      (m, _) =>
          '${m[1]} a reçu ${_itemsFr(m[2]!)} sur ${m[3]} de ${m[4]} : '
          '${m[5]} ${_frPlural(m[5]!, 'manquant', 'manquants')}'),
  _Rule('^Returned (\\d+) of (.+) to (.+) \\(($_transferCode)\\)\$',
      (m, _) => 'Retour de ${m[1]} × ${m[2]} à ${m[3]} (${m[4]})'),
  _Rule(
      '^Wrote off (\\d+) of (.+) from ($_transferCode): '
      r'(Lost in transit|Damaged|Stolen|Other)$',
      (m, _) =>
          'Perte de ${m[1]} × ${m[2]} sur ${m[3]} : '
          '${_writeOffReasonsFr[m[4]]}'),

  // --- Containers (containerAudit) ---
  // Mark shipped, with the day it sailed when it was not today and the
  // mattresses packed around the cars (docs/CONTAINER_SHIP_DAY.md).
  _Rule(
      r'^Shipped with (\d+) lines?'
      r'(?:, sailed (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) '
      r'(\d{1,2}), (\d{4}))?(?:, mattresses (\d+) king (\d+) queen)?$',
      (m, _) =>
          'Expédié avec ${m[1]} ${_plural(m[1]!, 'ligne', 'lignes')}'
          '${m[2] != null ? ', parti le ${m[3]} ${_shortMonthsFr[m[2]]} ${m[4]}' : ''}'
          '${m[5] != null ? ', matelas : ${m[5]} king, ${m[6]} queen' : ''}'),
  _Rule(r'^Finished marking (\d+) lines? (shipped|arrived)$', (m, _) =>
      'Fin du marquage de ${m[1]} ${_plural(m[1]!, 'ligne', 'lignes')} : '
      '${_containerStatusesFr[m[2]]}'),
  _Rule(r'^Put back to loading \(was (shipped|ready for pickup)\)$',
      (m, _) =>
          'Remis en chargement '
          '(était ${m[1] == 'shipped' ? 'expédié' : 'prêt à récupérer'})'),
  _Rule(
      r'^Sent the current status \((\w+)\) to (\d+) (?:person|people)'
      r'(?:; (\d+) already had it)?$',
      (m, _) =>
          'Statut actuel (${_containerUpdatesFr[m[1]] ?? m[1]}) envoyé à '
          '${m[2]} ${_frPlural(m[2]!, 'personne', 'personnes')}'
          '${m[3] != null ? ' ; ${m[3]} ${_frPlural(m[3]!, 'l’avait', 'l’avaient')} déjà' : ''}'),
  // Waiting packages: put on a container, sent back, removed, received.
  _Rule(r'^Added (\d+) waiting packages?: (.+?)(?: and (\d+) more)?$',
      (m, _) =>
          'Ajout de ${m[1]} colis en attente : '
          '${m[2]!.split('; ').map(_lineTitle).join(' ; ')}'
          '${m[3] != null ? ' et ${m[3]} de plus' : ''}'),
  _Rule(r'^Sent (.+) back to waiting$',
      (m, _) => 'Renvoi en attente : ${_lineTitle(m[1]!)}'),
  _Rule(r'^Removed waiting (.+)$',
      (m, _) => 'Retrait du colis en attente : ${_lineTitle(m[1]!)}'),
  _Rule(
      r'^Received (.+?)(?: from request (\S+))?(?:, going to (.+?))?, '
      r'waiting for a container$',
      (m, _) =>
          'Réception de ${_lineTitle(m[1]!)}'
          '${m[2] != null ? ' depuis la demande ${m[2]}' : ''}'
          '${m[3] != null ? ', à destination de ${m[3]}' : ''}'
          ', en attente d’un conteneur'),
  _Rule(r'^Marked arrived$', (m, _) => 'Marqué comme arrivé'),
  _Rule(r'^Marked ready for pickup$', (m, _) => 'Marqué prêt à récupérer'),
  // A package handed over at the destination.
  _Rule(
      '^Delivered (.+?)(?:, collected by (.+?))?'
      '(?:, with ($_money) still owed)?\$',
      (m, _) =>
          'Livraison ${_ofLineTitle(m[1]!)}'
          '${m[2] != null ? ', récupéré par ${m[2]}' : ''}'
          '${m[3] != null ? ', avec ${m[3]} encore dû' : ''}'),
  _Rule(r'^Undid the delivery of (.+)$',
      (m, _) => 'Livraison annulée : ${_lineTitle(m[1]!)}'),
  _Rule(r'^Carrier reported (.+)$', (m, _) =>
      'Le transporteur signale : ${_carrierStatuses[m[1]] ?? m[1]}'),
  _Rule(r'^Started (.+)$', (m, _) => 'Début du chargement : ${m[1]}'),
  // Invoice line first: it is the one with an amount in brackets.
  _Rule('^Added (?:(\\d+) × )?(.+) \\(($_money)\\) to (.+)\$', (m, _) =>
      'Ajout de ${m[1] != null ? '${m[1]} × ' : ''}${m[2]} (${m[3]}) à '
      '${m[4]}'),
  _Rule(
      r'^Added (car \S+|\d+ barrels?|\d+ × .+?) \(business stock\)'
      r'(?:, to (.+))?$',
      (m, _) =>
          'Ajout de ${_lineWhat(m[1]!)} (stock de l’entreprise)'
          '${m[2] != null ? ', destinataire ${m[2]}' : ''}'),
  _Rule(r'^Added (car \S+|\d+ barrels?|\d+ × .+?) for (.+?)(?:, to (.+))?$',
      (m, _) =>
          'Ajout de ${_lineWhat(m[1]!)} pour ${m[2]}'
          '${m[3] != null ? ', destinataire ${m[3]}' : ''}'),
  // A line with pieces: "Added 2 barrels, 1 box for Fatou, to Mariama".
  _Rule(
      r'^Added ((?:\d+ (?:barrels?|box(?:es)?|items?)|\d+ × [^,]+)'
      r'(?:, [^,]+)*?) for (.+?)(?:, to (.+))?$',
      (m, _) =>
          'Ajout de ${_lineWhat(m[1]!)} pour ${m[2]}'
          '${m[3] != null ? ', destinataire ${m[3]}' : ''}'),
  // assignContainerLines, per package: "Added 2 barrels, 1 box to MSKU…".
  _Rule(
      r'^Added ((?:car \S+|\d+ (?:barrels?|box(?:es)?|items?)|\d+ × [^,]+)'
      r'(?:, [^,]+)*?) to (.+)$',
      (m, _) => 'Ajout de ${_lineWhat(m[1]!)} à ${m[2]}'),
  // A split across containers.
  _Rule(r'^Split (\S+): (\d+) of (\d+) pieces to (.+), (\d+) stay waiting as (\S+)$',
      (m, _) =>
          'Partage de ${m[1]} : ${m[2]} colis sur ${m[3]} vers ${m[4]}, '
          '${m[5]} ${int.tryParse(m[5]!) == 1 ? 'reste' : 'restent'} '
          'en attente sous ${m[6]}'),
  // Boxes that stayed (docs/PIECES_STAYED.md, pieces_stayed.js).
  _Rule(
      r'^Stayed at the shop: boxes (.+?) / (\d+)(?: \((.+)\))?\. '
      r'Now waiting as (\S+)\. (\d+) stay on (.+)\.$',
      (m, _) =>
          'Restés au magasin : colis n° ${m[1]} sur ${m[2]}'
          '${m[3] != null ? ' (${m[3]})' : ''}. '
          'Maintenant en attente sous ${m[4]}. ${m[5]} '
          '${int.tryParse(m[5]!) == 1 ? 'reste' : 'restent'} dans ${m[6]}.'),
  _Rule(r'^Split from (\S+): (\d+) pieces? waiting for a container$',
      (m, _) =>
          'Partagé depuis ${m[1]} : ${m[2]} colis en attente d’un conteneur'),
  _Rule('^Removed (.+) \\(($_money)\\) from (.+)\$',
      (m, _) => '${_removal(m[1]!)} (${m[2]}) de ${m[3]}'),
  _Rule(r'^Removed (.+)$', (m, _) => _removal(m[1]!)),
  // updateContainerLine. The fields must all be known.
  _Rule(
      r'^Edited (.+?)(?: \(was (.+?)\))?: (.+?)'
      r'(?: for (.+)|( \(business stock\)))?$', (m, _) {
    final fields = _fieldList(m[3]!);
    if (fields == null) return null;
    return 'Modification de ${_lineWhat(m[1]!)}'
        '${m[2] != null ? ' (auparavant ${_lineWhat(m[2]!)})' : ''}'
        ' : $fields'
        '${m[4] != null ? ' pour ${m[4]}' : m[5] != null ? ' (stock de l’entreprise)' : ''}';
  }),
  _Rule(r'^Moved (.+?) to (.+)$',
      (m, _) => 'Déplacement de ${_lineWhat(m[1]!)} vers ${m[2]}'),
  // Invoice payment before the container "Received … from …".
  _Rule(
      '^Received ($_money) \\(([^)]+)\\) on (.+?)(?: for (.+?))?'
      '( — paid in full)?\$',
      (m, lookup) =>
          'Reçu ${m[1]} (${_via(m[2]!, lookup)}) sur ${m[3]}'
          '${m[4] != null ? ' pour ${m[4]}' : ''}'
          '${m[5] != null ? ' — payé en totalité' : ''}'),
  // A package payment (containerPaymentSummary): who took it, who typed it.
  _Rule(
      '^Received ($_money) \\(([^)]+)\\)(?: by (.+?))?'
      '(?: \\(entered by (.+?)\\))? for (.+?)( — paid in full)?\$',
      (m, lookup) =>
          'Reçu ${m[1]} (${_via(m[2]!, lookup)})'
          '${m[3] != null ? ' par ${m[3]}' : ''}'
          '${m[4] != null ? ' (saisi par ${m[4]})' : ''}'
          ' pour ${_lineTitle(m[5]!)}'
          '${m[6] != null ? ' — payé en totalité' : ''}'),
  _Rule(r'^Received (.+?) from (.+)$',
      (m, _) => 'Réception de ${_lineWhat(m[1]!)} depuis ${m[2]}'),
  // A package's price or pay-on-arrival changed (setContainerLinePrice).
  _Rule(r'^Changed (.+?) for (.+)$', (m, _) {
    final parts = m[1]!.split(', ').map(_priceChangePart).toList();
    if (parts.any((part) => part == null)) return null;
    return 'Modification : ${parts.join(', ')} pour ${_lineTitle(m[2]!)}';
  }),
  _Rule('^Changed (.+) to ($_money) on (.+)\$',
      (m, _) => 'Modification de ${m[1]} : ${m[2]} sur ${m[3]}'),
  _Rule(r'^Changed (.+?)(?: for (.+))?$', (m, _) {
    final fields = _fieldList(m[1]!);
    if (fields == null) return null;
    return 'Modification : $fields${m[2] != null ? ' pour ${m[2]}' : ''}';
  }),
  _Rule(r'^Changed (\S+) — (.+)$',
      (m, _) => 'Modification de ${m[1]} — ${m[2]}'),
  _Rule(r'^Deleted (\S+) — (.*)$',
      (m, _) => 'Suppression de ${m[1]} — ${m[2]}'),
  _Rule(r'^Deleted (.+)$', (m, _) => 'Suppression de ${m[1]}'),
  _Rule(r'^Opened (\S+) — (.+) for (.+)$',
      (m, _) => 'Ouverture de ${m[1]} — ${m[2]} pour ${m[3]}'),
  _Rule('^Reverted a ($_money) \\(([^)]+)\\) payment for (.+)\$',
      (m, lookup) =>
          'Annulation d’un paiement de ${m[1]} (${_via(m[2]!, lookup)}) '
          'pour ${_lineTitle(m[3]!)}'),
  _Rule('^Reverted a ($_money) payment on (.+)\$',
      (m, _) => 'Annulation d’un paiement de ${m[1]} sur ${m[2]}'),

  // --- Lot ledger (writeLotLedgerAudit) ---
  _Rule(r'^Marked paid — (.+?)(?: \((.+)\))?$', (m, lookup) =>
      'Marqué comme payé — ${m[1]}'
      '${m[2] != null ? ' (${_via(m[2]!, lookup)})' : ''}'),
  _Rule('^Set back to not paid(?: — ($_money) removed)?(?: — (.+))?\$',
      (m, _) =>
          'Remis à non payé'
          '${m[1] != null ? ' — ${m[1]} retiré' : ''}'
          '${m[2] != null ? ' — ${m[2]}' : ''}'),
  _Rule('^Part payment of ($_money) on the website, ($_money) still owed\$',
      (m, _) =>
          'Paiement partiel de ${m[1]} sur le site web, ${m[2]} encore dû'),
  _Rule('^Paid ($_money) on the website\$',
      (m, _) => 'Payé ${m[1]} sur le site web'),
  _Rule('^Final payment of ($_money) - settled\$',
      (m, _) => 'Paiement final de ${m[1]} - soldé'),
  _Rule('^Part payment of ($_money), ($_money) still owed\$',
      (m, _) => 'Paiement partiel de ${m[1]}, ${m[2]} encore dû'),
  _Rule(r'^Marked as not received(?: — (.+))?$', (m, _) =>
      'Marqué comme non reçu${m[1] != null ? ' — ${m[1]}' : ''}'),
  _Rule(r'^Marked as received$', (m, _) => 'Marqué comme reçu'),
  _Rule(r'^Voided(?: — (.+))?$',
      (m, _) => 'Invalidé${m[1] != null ? ' — ${m[1]}' : ''}'),
  _Rule('^Stopped after ($_months) (\\d{4})\$',
      (m, _) => 'Arrêtée après ${_monthsFr[m[1]]} ${m[2]}'),
  _Rule('^Paid by: (.+?) → (.+) from ($_months) (\\d{4})\$', (m, _) {
    final month = _monthsFr[m[3]]!;
    final of = RegExp('^[aeiouhéèà]').hasMatch(month) ? 'd’' : 'de ';
    return 'Payé par : ${_business(m[1]!)} → ${_business(m[2]!)} '
        'à partir $of$month ${m[4]}';
  }),
  _Rule(r'^Resumed$', (m, _) => 'Reprise'),
  _Rule(r'^Edited — nothing changed$', (m, _) => 'Modifié — rien n’a changé'),
  _Rule(r'^Edited — (.+)$', (m, _) => 'Modifié — ${m[1]}'),
  // Field diffs: "<field> <from> → <to> (+2 more)". Only the tail is wording.
  _Rule(r'^(.+ → .*) \(\+(\d+) more\)$',
      (m, _) => '${m[1]} (+${m[2]} de plus)'),
];

/// The French for one server-written History sentence, or null when it is
/// not a shape this table knows (the caller then shows it as written).
String? translateAuditSummary(String value, {AuditLookup? lookup}) {
  final summary = value.trim();
  if (summary.isEmpty) return null;
  final find = lookup ?? (_) => null;
  for (final rule in _rules) {
    final match = rule.pattern.firstMatch(summary);
    if (match == null) continue;
    final groups = [
      for (var i = 0; i <= match.groupCount; i++) match.group(i),
    ];
    final french = rule.render(groups, find);
    if (french != null) return french;
  }
  return null;
}

/// A History sentence in the reader's language: French when the app is in
/// French and the shape is known, else exactly as the server wrote it.
String auditSummaryFor(String summary, String languageCode) {
  if (languageCode != 'fr') return summary;
  return translateAuditSummary(summary) ?? summary;
}
