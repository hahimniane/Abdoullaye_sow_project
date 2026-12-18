/// Voice and typed messages on a package request (docs/REQUEST_VOICE.md).
///
/// One conversation per request document: a customer and one business, voice
/// (1 s to 5 min) or text (1..1000 characters). Everything here is pure: the
/// view model of what `requestMessages` answers, the open/closed reading, the
/// checks the server also makes (advisory), the payloads, and the US date
/// stamp ("12/18, 3:05 PM"). The screens are thin glue over it; tests in
/// `test/request_messages_test.dart`.
library;

import 'dart:convert';
import 'dart:typed_data';

/// Text: 1..1000 characters.
const requestMessageMaxChars = 1000;

/// Voice: 1 s to 5 min (milliseconds).
const requestVoiceMinMs = 1000;
const requestVoiceMaxMs = 300000;

/// How often an open conversation is read again.
const requestMessagesRefreshEvery = Duration(seconds: 15);

/// `messagesClosedReason` values; '' = open.
const requestMessagesClosedOther = 'chosen_other';
const requestMessagesClosedDone = 'done';

/// Refusal codes `requestMessages` adds (`details.reason`). Each has words in
/// both languages (`requestReasonText`, tested).
const requestMessageRefusalCodes = <String>[
  'message_closed',
  'message_too_long',
  'message_empty',
  'voice_too_long',
  'voice_too_short',
  'message_not_allowed',
];

int _int(Object? value) {
  if (value is num && value.isFinite) return value.round();
  if (value is String) return int.tryParse(value.trim()) ?? 0;
  return 0;
}

String _text(Object? value) => value == null ? '' : value.toString().trim();

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : <String, dynamic>{};

/// The `messages` summary on a request (lists, the waiting bar, the badge).
class RequestMessagesSummary {
  const RequestMessagesSummary({
    this.count = 0,
    this.lastAtMs = 0,
    this.lastFrom = '',
    this.unreadForBusiness = 0,
    this.unreadForCustomer = 0,
  });

  static const none = RequestMessagesSummary();

  factory RequestMessagesSummary.fromMap(Object? value) {
    final m = _map(value);
    if (m.isEmpty) return none;
    return RequestMessagesSummary(
      count: _int(m['count']),
      lastAtMs: _int(m['lastAtMs']),
      lastFrom: _text(m['lastFrom']),
      unreadForBusiness: _int(m['unreadForBusiness']),
      unreadForCustomer: _int(m['unreadForCustomer']),
    );
  }

  final int count;
  final int lastAtMs;
  final String lastFrom;
  final int unreadForBusiness;
  final int unreadForCustomer;
}

/// What the request views add: the summary, `messagesOpen` and
/// `messagesClosedReason`.
class RequestMessagesView {
  const RequestMessagesView({
    this.summary = RequestMessagesSummary.none,
    this.open = false,
    this.closedReason = '',
  });

  static const none = RequestMessagesView();

  factory RequestMessagesView.fromMap(Map<String, dynamic> d) =>
      RequestMessagesView(
        summary: RequestMessagesSummary.fromMap(d['messages']),
        open: d['messagesOpen'] == true,
        closedReason: _text(d['messagesClosedReason']),
      );

  final RequestMessagesSummary summary;
  final bool open;
  final String closedReason;

  /// "Talk with {business}" shows: the conversation is open, or there is
  /// something to read in a closed one.
  bool get showsTalk => open || summary.count > 0;

  /// The dot on the customer's button.
  bool get unreadForCustomer => summary.unreadForCustomer > 0;

  /// The business has a customer message it has not read.
  bool get unreadForBusiness => summary.unreadForBusiness > 0;
}

/// One message of `action: "list"`.
class RequestMessage {
  const RequestMessage({
    required this.id,
    required this.fromCustomer,
    required this.isVoice,
    this.byName = '',
    this.text = '',
    this.durationMs = 0,
    this.audioUrl = '',
    this.expired = false,
    this.createdAtMs = 0,
  });

  /// Null for something that is not a message.
  static RequestMessage? fromMap(Object? value) {
    final m = _map(value);
    final id = _text(m['id']);
    if (id.isEmpty) return null;
    return RequestMessage(
      id: id,
      fromCustomer: _text(m['from']) != 'business',
      isVoice: _text(m['kind']) == 'voice',
      byName: _text(m['byName']),
      text: _text(m['text']),
      durationMs: _int(m['durationMs']),
      audioUrl: _text(m['audioUrl']),
      expired: m['expired'] == true,
      createdAtMs: _int(m['createdAtMs']),
    );
  }

  final String id;
  final bool fromCustomer;
  final bool isVoice;

  /// The staff member's name on a business message.
  final String byName;
  final String text;
  final int durationMs;

  /// A one-hour link; empty for text and for an expired voice message.
  final String audioUrl;
  final bool expired;
  final int createdAtMs;

  /// A voice message whose file is gone (or whose link is missing).
  bool get voiceGone => isVoice && (expired || audioUrl.isEmpty);

  /// Mine from the side [asCustomer] reads from.
  bool mineFor({required bool asCustomer}) => fromCustomer == asCustomer;
}

/// What `action: "list"` answers.
class RequestMessagesList {
  const RequestMessagesList({
    this.messages = const [],
    this.open = false,
    this.closedReason = '',
    this.canSend = false,
  });

  factory RequestMessagesList.fromResponse(Object? value) {
    final m = _map(value);
    return RequestMessagesList(
      messages: [
        for (final raw in (m['messages'] is List ? m['messages'] as List : []))
          if (RequestMessage.fromMap(raw) case final RequestMessage x) x,
      ],
      open: m['open'] == true,
      closedReason: _text(m['closedReason']),
      canSend: m['canSend'] == true,
    );
  }

  final List<RequestMessage> messages;
  final bool open;
  final String closedReason;
  final bool canSend;

  /// The composer shows only while the server says the caller may send.
  bool get composerOpen => open && canSend;
}

// ---------------------------------------------------------------------------
// The rules, mirrored so a slip is flagged before the round trip. The server
// is the authority. Typed phone numbers are allowed at any time.
// ---------------------------------------------------------------------------

/// Why [typed] cannot be sent, as a refusal code, or null.
String? requestMessageTextProblem(String typed) {
  final text = typed.trim();
  if (text.isEmpty) return 'message_empty';
  if (text.length > requestMessageMaxChars) return 'message_too_long';
  return null;
}

/// Why a recording of [length] cannot be sent, or null.
String? requestVoiceProblem(Duration length) {
  if (length.inMilliseconds < requestVoiceMinMs) return 'voice_too_short';
  if (length.inMilliseconds > requestVoiceMaxMs) return 'voice_too_long';
  return null;
}

// ---------------------------------------------------------------------------
// Payloads.
// ---------------------------------------------------------------------------

Map<String, Object?> _who({
  required String requestId,
  String businessId = '',
  String token = '',
  String askId = '',
}) => {
  'requestId': requestId,
  if (businessId.isNotEmpty) 'businessId': businessId,
  if (token.isNotEmpty) 'token': token,
  if (askId.isNotEmpty) 'askId': askId,
};

Map<String, Object?> requestMessagesListPayload({
  required String requestId,
  String businessId = '',
  String token = '',
  String askId = '',
}) => {
  'action': 'list',
  ..._who(
    requestId: requestId,
    businessId: businessId,
    token: token,
    askId: askId,
  ),
};

Map<String, Object?> requestMessageTextPayload({
  required String requestId,
  required String text,
  String businessId = '',
  String token = '',
  String askId = '',
}) => {
  'action': 'send',
  ..._who(
    requestId: requestId,
    businessId: businessId,
    token: token,
    askId: askId,
  ),
  'kind': 'text',
  'text': text.trim(),
};

Map<String, Object?> requestMessageVoicePayload({
  required String requestId,
  required Uint8List audio,
  required String mime,
  required int durationMs,
  String businessId = '',
  String token = '',
  String askId = '',
}) => {
  'action': 'send',
  ..._who(
    requestId: requestId,
    businessId: businessId,
    token: token,
    askId: askId,
  ),
  'kind': 'voice',
  'audioBase64': base64Encode(audio),
  'mime': mime,
  'durationMs': durationMs,
};

// ---------------------------------------------------------------------------
// Dates and bubbles.
// ---------------------------------------------------------------------------

/// "12/18, 3:05 PM": month first, 12-hour, in the phone's time zone.
String requestMessageStamp(int ms) {
  final t = DateTime.fromMillisecondsSinceEpoch(ms);
  final hour = t.hour % 12 == 0 ? 12 : t.hour % 12;
  final suffix = t.hour < 12 ? 'AM' : 'PM';
  return '${t.month}/${t.day}, $hour:${t.minute.toString().padLeft(2, '0')} $suffix';
}

/// The line a closed conversation shows, from `closedReason`.
enum RequestMessagesClosedNote { none, choseOther, done }

RequestMessagesClosedNote requestMessagesClosedNote({
  required bool open,
  required String closedReason,
}) {
  if (open) return RequestMessagesClosedNote.none;
  return closedReason == requestMessagesClosedOther
      ? RequestMessagesClosedNote.choseOther
      : RequestMessagesClosedNote.done;
}
