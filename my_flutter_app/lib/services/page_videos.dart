/// "How this page works" page videos (docs/PAGE_VIDEOS.md): a clip under
/// 10 seconds per customer page that opens by itself the first time the
/// page opens on this phone, then plays again from a "Watch how" pill.
///
/// This file is the pure part, unit-tested: the manifest, the clip address,
/// the seen flags and the auto-open rule. The pop-up and the pill are in
/// `lib/widgets/page_video.dart`.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Where every clip lives (the website's public folder). The app always
/// uses this absolute address; no store build is needed to change a clip.
const pageVideosBaseUrl = 'https://customer.laawoldigital.com/page-videos/';

/// The list of clips.
const pageVideosManifestUrl = '${pageVideosBaseUrl}manifest.json';

/// The phone flag: the clip version this phone already opened by itself.
String pageVideoSeenKey(String pageId) => 'page_video_seen_$pageId';

/// If the clip has not started this long after the pop-up was asked for,
/// it closes (or never opens) and the page is not marked seen.
const pageVideoStartTimeout = Duration(seconds: 6);

/// The page ids of the first set (docs/PAGE_VIDEOS.md, "Page ids").
abstract final class PageVideoIds {
  static const home = 'home';
  static const sendWhere = 'send_where';
  static const sendItems = 'send_items';
  static const sendHandoff = 'send_handoff';
  static const sendCompare = 'send_compare';
  static const sendWhen = 'send_when';
  static const sendPeople = 'send_people';
  static const toUs = 'to_us';
  static const prices = 'prices';
  static const messages = 'messages';
  static const tracking = 'tracking';
  static const activity = 'activity';
}

/// The clip language for the app's language: French is `fr`, anything
/// else `en`.
String pageVideoLanguage(Locale? locale) =>
    locale?.languageCode.toLowerCase() == 'fr' ? 'fr' : 'en';

/// A clip path is relative to `/page-videos/`: no scheme, no leading
/// slash, no `..`, no backslash.
bool isSafePageVideoPath(String path) {
  final p = path.trim();
  if (p.isEmpty || p.length > 200) return false;
  if (p.startsWith('/') || p.contains('\\') || p.contains('://')) {
    return false;
  }
  if (p.split('/').any((part) => part.isEmpty || part == '..' || part == '.')) {
    return false;
  }
  return RegExp(r'^[A-Za-z0-9._\-/]+$').hasMatch(p);
}

/// One page's clip: its version and its paths per platform and language.
@immutable
class PageVideoClip {
  const PageVideoClip({
    required this.v,
    this.app = const {},
    this.web = const {},
    this.seconds,
  });

  /// Raised when the clip changes; a higher [v] opens by itself once again.
  final int v;

  /// Language (`en`, `fr`) -> path, for the app.
  final Map<String, String> app;

  /// Language -> path, for the website (not used by the app).
  final Map<String, String> web;
  final num? seconds;

  /// The clip's path for [platform] (`app` or `web`) in [lang], or null.
  String? pathFor(String platform, String lang) =>
      (platform == 'web' ? web : app)[lang];

  static Map<String, String> _paths(Object? raw) {
    if (raw is! Map) return const {};
    final out = <String, String>{};
    raw.forEach((lang, path) {
      if (lang is String &&
          (lang == 'en' || lang == 'fr') &&
          path is String &&
          isSafePageVideoPath(path)) {
        out[lang] = path.trim();
      }
    });
    return out;
  }

  /// Null when [raw] is not a usable clip.
  static PageVideoClip? parse(Object? raw) {
    if (raw is! Map) return null;
    final v = raw['v'];
    if (v is! num || v < 1 || v != v.roundToDouble()) return null;
    final seconds = raw['seconds'];
    return PageVideoClip(
      v: v.toInt(),
      app: _paths(raw['app']),
      web: _paths(raw['web']),
      seconds: seconds is num && seconds > 0 ? seconds : null,
    );
  }
}

/// `manifest.json`: `{version, clips: {pageId: clip}}`.
@immutable
class PageVideoManifest {
  const PageVideoManifest({this.version = 1, this.clips = const {}});

  final int version;
  final Map<String, PageVideoClip> clips;

  /// Null when [raw] is not a manifest at all; bad clips are left out.
  static PageVideoManifest? parse(Object? raw) {
    if (raw is! Map) return null;
    final clipsRaw = raw['clips'];
    if (clipsRaw is! Map) return null;
    final clips = <String, PageVideoClip>{};
    clipsRaw.forEach((id, value) {
      if (id is! String || !RegExp(r'^[a-z0-9_]{1,40}$').hasMatch(id)) return;
      final clip = PageVideoClip.parse(value);
      if (clip != null) clips[id] = clip;
    });
    final version = raw['version'];
    return PageVideoManifest(
      version: version is num ? version.toInt() : 1,
      clips: clips,
    );
  }

  /// [parse] of a JSON body; null when it is not JSON.
  static PageVideoManifest? parseBody(String? body) {
    if (body == null || body.trim().isEmpty) return null;
    try {
      return parse(jsonDecode(body));
    } catch (_) {
      return null;
    }
  }

  /// The app clip for [pageId] in [lang] as an absolute https address, or
  /// null when the manifest does not list it (then: no pop-up, no pill).
  Uri? appClipUrl(String pageId, String lang) =>
      pageVideoClipUrl(this, pageId, 'app', lang);
}

/// The clip for [pageId] on [platform] in [lang], absolute under
/// [pageVideosBaseUrl]; null when missing.
Uri? pageVideoClipUrl(
  PageVideoManifest? manifest,
  String pageId,
  String platform,
  String lang,
) {
  final path = manifest?.clips[pageId]?.pathFor(platform, lang);
  if (path == null) return null;
  return Uri.parse(pageVideosBaseUrl).resolve(path);
}

/// Opens by itself when this phone never opened [clipV] (or anything newer).
bool shouldAutoOpenPageVideo({required int clipV, int? seenV}) =>
    seenV == null || clipV > seenV;

/// Who is looking: `null` while not known yet (wait), true for a customer
/// or a guest, false for staff, business owners and admins (the first-open
/// tour's rule: never for them).
typedef PageVideoAudience = bool? Function(BuildContext context);

/// The audience from the account facts, pure: unknown until auth has
/// settled and a real account's profile (its role) is in.
bool? pageVideoAudienceFrom({
  required bool initializing,
  required bool signedIn,
  required bool anonymous,
  required bool profileLoaded,
  required bool hasBusinessDashboardAccess,
}) {
  if (initializing) return null;
  if (signedIn && !anonymous && !profileLoaded) return null;
  return !hasBusinessDashboardAccess;
}

/// Fetches the manifest body; null on any failure.
typedef PageVideoManifestFetcher = Future<String?> Function();

Future<String?> _fetchManifest() async {
  // Widget tests never reach the network.
  if (!kIsWeb && Platform.environment.containsKey('FLUTTER_TEST')) {
    return null;
  }
  try {
    final response = await http
        .get(
          Uri.parse(pageVideosManifestUrl),
          headers: const {'Cache-Control': 'no-cache', 'Pragma': 'no-cache'},
        )
        .timeout(const Duration(seconds: 8));
    if (response.statusCode != 200) return null;
    return utf8.decode(response.bodyBytes, allowMalformed: true);
  } catch (error) {
    debugPrint('Page videos: no manifest: $error');
    return null;
  }
}

/// The manifest (once per app run, failures kept for the run), the seen
/// flags, and the holds that keep a clip from opening by itself while
/// another pop-up (the first-open tour) is on screen.
class PageVideoService {
  PageVideoService({
    PageVideoManifestFetcher? fetchManifest,
    Future<SharedPreferences> Function()? preferences,
  }) : _fetch = fetchManifest ?? _fetchManifest,
       _preferences = preferences ?? SharedPreferences.getInstance;

  static PageVideoService shared = PageVideoService();

  final PageVideoManifestFetcher _fetch;
  final Future<SharedPreferences> Function() _preferences;

  Future<PageVideoManifest?>? _manifest;
  PageVideoManifest? _loaded;
  bool _manifestDone = false;

  /// The manifest, fetched once per run. A failure is kept for the run too
  /// (null): never a retry loop.
  Future<PageVideoManifest?> manifest() => _manifest ??= _load();

  /// The manifest if it already came back, without waiting.
  PageVideoManifest? get loadedManifest => _loaded;
  bool get manifestDone => _manifestDone;

  Future<PageVideoManifest?> _load() async {
    PageVideoManifest? parsed;
    try {
      parsed = PageVideoManifest.parseBody(await _fetch());
    } catch (_) {
      parsed = null;
    }
    _loaded = parsed;
    _manifestDone = true;
    return parsed;
  }

  Future<SharedPreferences?> _prefs() async {
    try {
      return await _preferences().timeout(const Duration(seconds: 3));
    } catch (error) {
      debugPrint('Page videos: no phone storage: $error');
      return null;
    }
  }

  /// The version this phone opened by itself; null when never (or when
  /// storage is missing: [canRemember] tells those apart).
  Future<int?> seenVersion(String pageId) async {
    final prefs = await _prefs();
    final v = prefs?.get(pageVideoSeenKey(pageId));
    return v is int ? v : null;
  }

  /// False when nothing can be kept on this phone: then the clip never
  /// opens by itself (it would open on every visit).
  Future<bool> canRemember() async => await _prefs() != null;

  /// Marks [v] seen; returns what was there before, for [restoreSeen].
  Future<int?> markSeen(String pageId, int v) async {
    final prefs = await _prefs();
    if (prefs == null) return null;
    final before = prefs.get(pageVideoSeenKey(pageId));
    try {
      await prefs.setInt(pageVideoSeenKey(pageId), v);
    } catch (error) {
      debugPrint('Page videos: seen flag not saved: $error');
    }
    return before is int ? before : null;
  }

  /// Puts the flag back to [previous] (a clip that failed to start is not
  /// seen).
  Future<void> restoreSeen(String pageId, int? previous) async {
    final prefs = await _prefs();
    if (prefs == null) return;
    try {
      if (previous == null) {
        await prefs.remove(pageVideoSeenKey(pageId));
      } else {
        await prefs.setInt(pageVideoSeenKey(pageId), previous);
      }
    } catch (_) {}
  }

  // -- Holds: another pop-up is showing (or about to). --------------------

  final Set<Object> _holds = {};

  /// Something else owns the screen (the first-open tour, from its check
  /// until it closes): no clip opens by itself meanwhile.
  void hold(Object owner) => _holds.add(owner);
  void release(Object owner) => _holds.remove(owner);
  bool get held => _holds.isNotEmpty;

  /// A page video pop-up is on screen: one at a time.
  bool showing = false;
}
