import 'dart:async';
import 'dart:typed_data';

import 'package:my_flutter_app/services/laawol_call_engine.dart';
import 'package:my_flutter_app/services/laawol_calls.dart';
import 'package:my_flutter_app/widgets/whatsapp_widgets.dart'
    show VoiceNoteRecorder;

/// The call callables, recorded (docs/LAAWOL_CALLS.md).
class FakeLaawolCallsApi implements LaawolCallsApi {
  FakeLaawolCallsApi({
    this.startError,
    this.maxSeconds = 900,
    List<LaawolCallState>? states,
    List<LaawolCallsPage>? pages,
  }) : states = states ?? [],
       pages = pages ?? [];

  /// Thrown by [start] when set.
  Object? startError;
  int maxSeconds;

  /// What [get] answers, one per read (the last one repeats).
  final List<LaawolCallState> states;

  /// What [list] answers, one per page.
  final List<LaawolCallsPage> pages;

  final List<Map<String, String>> starts = [];
  final List<String> gets = [];
  final List<Map<String, String>> taps = [];
  final List<String> uploads = [];
  final List<Map<String, String>> attached = [];
  final List<String> listCursors = [];

  @override
  Future<LaawolCallStart> start({
    required String businessId,
    required String source,
    String askToken = '',
    String countryId = '',
  }) async {
    starts.add({
      'businessId': businessId,
      'source': source,
      'askToken': askToken,
      'countryId': countryId,
    });
    final error = startError;
    if (error != null) throw error;
    return LaawolCallStart(
      callId: 'call-${starts.length}',
      token: 'token-${starts.length}',
      maxSeconds: maxSeconds,
    );
  }

  /// `startCustomerCall` data, one per call (docs/CALL_CUSTOMER.md).
  final List<Map<String, String>> customerStarts = [];

  @override
  Future<LaawolCallStart> startCustomerCall({
    required String businessId,
    required String requestId,
  }) async {
    customerStarts.add({'businessId': businessId, 'requestId': requestId});
    final error = startError;
    if (error != null) throw error;
    return LaawolCallStart(
      callId: 'ccall-${customerStarts.length}',
      token: 'ctoken-${customerStarts.length}',
      maxSeconds: maxSeconds,
    );
  }

  /// `startLaawolCall({target: laawol})` ask tokens, one per call.
  final List<String> laawolStarts = [];

  @override
  Future<LaawolCallStart> startToLaawol({required String askToken}) async {
    laawolStarts.add(askToken);
    final error = startError;
    if (error != null) throw error;
    return LaawolCallStart(
      callId: 'lcall-${laawolStarts.length}',
      token: 'ltoken-${laawolStarts.length}',
      maxSeconds: maxSeconds,
    );
  }

  @override
  Future<LaawolCallState> get(String callId) async {
    gets.add(callId);
    if (states.isEmpty) return const LaawolCallState();
    final i = gets.length - 1;
    return states[i < states.length ? i : states.length - 1];
  }

  @override
  Future<String> uploadVoice({
    required String callId,
    required Uint8List bytes,
    required String extension,
    required String mimeType,
  }) async {
    final path = laawolVoicePath(callId, extension);
    uploads.add(path);
    return path;
  }

  @override
  Future<void> attachVoice({
    required String callId,
    required String storagePath,
  }) async {
    attached.add({'callId': callId, 'storagePath': storagePath});
  }

  @override
  void logTap({
    required String businessId,
    required String kind,
    required String source,
    String askToken = '',
    String countryId = '',
  }) {
    taps.add({
      'businessId': businessId,
      'kind': kind,
      'source': source,
      'askToken': askToken,
      'countryId': countryId,
    });
  }

  @override
  Future<LaawolCallsPage> list({
    required String businessId,
    String cursor = '',
  }) async {
    listCursors.add(cursor);
    if (pages.isEmpty) return const LaawolCallsPage();
    final i = listCursors.length - 1;
    return pages[i < pages.length ? i : pages.length - 1];
  }
}

/// A call the test drives with [emit].
class FakeLaawolCallEngine implements LaawolCallEngine {
  FakeLaawolCallEngine({this.connectError});

  Object? connectError;
  final StreamController<LaawolCallEngineEvent> _events =
      StreamController<LaawolCallEngineEvent>.broadcast();
  final List<Map<String, String>> connects = [];
  final List<bool> muted = [];
  final List<bool> speaker = [];
  int hangUps = 0;

  void emit(LaawolCallEngineEvent event) => _events.add(event);

  @override
  Stream<LaawolCallEngineEvent> get events => _events.stream;

  @override
  Future<void> connect({
    required String token,
    required Map<String, String> params,
  }) async {
    connects.add({'token': token, ...params});
    final error = connectError;
    if (error != null) throw error;
  }

  @override
  Future<void> setMuted(bool value) async => muted.add(value);

  @override
  Future<void> setSpeaker(bool on) async => speaker.add(on);

  @override
  Future<void> hangUp() async {
    hangUps++;
    if (!_events.isClosed) _events.add(LaawolCallEngineEvent.ended);
  }

  @override
  Future<void> dispose() async {}
}

/// A microphone that says yes or no.
class FakeCallRecorder implements VoiceNoteRecorder {
  FakeCallRecorder({this.allowed = true});

  bool allowed;
  int starts = 0;

  @override
  Future<bool> hasPermission() async => allowed;

  @override
  Future<String> start() async {
    starts++;
    return '/tmp/voice.m4a';
  }

  @override
  Future<String?> stop() async => '/tmp/voice.m4a';

  @override
  Future<void> cancel() async {}

  @override
  Future<void> dispose() async {}
}
