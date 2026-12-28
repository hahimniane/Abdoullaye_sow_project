/// "How this page works" (docs/PAGE_VIDEOS.md): the pop-up that plays a
/// page's short clip, the "Watch how" pill that plays it again, and
/// [PageVideoButton], which a screen puts near its title to get both: the
/// pill, and the clip opening by itself the first time the page opens.
///
/// The rules (manifest, seen flags, who sees it) are in
/// `lib/services/page_videos.dart`.
library;

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:video_player/video_player.dart';

import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../services/page_videos.dart';
import '../services/push_notification_service.dart';
import '../theme/app_colors.dart';

const _teal = Color(0xFF0D9488);
const _darkTeal = Color(0xFF0B3B38);
const _pillBg = Color(0xFFE6F4F2);

/// The dimmed page behind the pop-up: rgba(8, 47, 45, .62).
const pageVideoScrim = Color(0x9E082F2D);

// ---------------------------------------------------------------------------
// The player, behind an interface so tests need no platform video player.
// ---------------------------------------------------------------------------

/// What the pop-up needs from a video player.
abstract class PageVideoController implements Listenable {
  Future<void> initialize();
  Future<void> play();
  Future<void> setVolume(double volume);
  Future<void> setLooping(bool looping);

  bool get isInitialized;

  /// The first frames have played (the position moved, or it finished).
  bool get hasStarted;
  bool get hasError;
  Duration get position;
  Duration get duration;

  /// The picture's size; zero until initialized.
  Size get size;

  /// The picture itself.
  Widget buildView();

  Future<void> dispose();
}

typedef PageVideoControllerFactory = PageVideoController Function(Uri url);

PageVideoController defaultPageVideoController(Uri url) =>
    VideoPlayerPageVideoController(url);

/// The real player (the official `video_player` plugin).
class VideoPlayerPageVideoController implements PageVideoController {
  VideoPlayerPageVideoController(Uri url)
    : _controller = VideoPlayerController.networkUrl(url);

  final VideoPlayerController _controller;

  VideoPlayerValue get _v => _controller.value;

  @override
  void addListener(VoidCallback listener) => _controller.addListener(listener);

  @override
  void removeListener(VoidCallback listener) =>
      _controller.removeListener(listener);

  @override
  Future<void> initialize() => _controller.initialize();

  @override
  Future<void> play() => _controller.play();

  @override
  Future<void> setVolume(double volume) => _controller.setVolume(volume);

  @override
  Future<void> setLooping(bool looping) => _controller.setLooping(looping);

  @override
  bool get isInitialized => _v.isInitialized;

  @override
  bool get hasStarted =>
      _v.isInitialized && (_v.position > Duration.zero || _v.isCompleted);

  @override
  bool get hasError => _v.hasError;

  @override
  Duration get position => _v.position;

  @override
  Duration get duration => _v.duration;

  @override
  Size get size => _v.size;

  @override
  Widget buildView() => VideoPlayer(_controller);

  @override
  Future<void> dispose() => _controller.dispose();
}

/// `0:04` from a duration.
String pageVideoTime(Duration d) {
  final s = d.isNegative ? 0 : d.inSeconds;
  return '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
}

// ---------------------------------------------------------------------------
// The pop-up
// ---------------------------------------------------------------------------

/// How the pop-up ended.
enum PageVideoResult {
  /// Got it, the close button, the dimmed page or Back.
  closed,

  /// The clip failed or had not started in time: the pop-up closed itself.
  failed,
}

/// Shows the pop-up over the whole app (root navigator) and plays
/// [controller] with sound. [expired] completes when the start time is up:
/// if the clip has not started by then, the pop-up closes as
/// [PageVideoResult.failed]. The pop-up disposes [controller].
Future<PageVideoResult> showPageVideoSheet(
  BuildContext context, {
  required PageVideoController controller,
  required Future<void> expired,
}) async {
  final result = await showModalBottomSheet<PageVideoResult>(
    context: context,
    useRootNavigator: true,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: pageVideoScrim,
    elevation: 0,
    routeSettings: const RouteSettings(name: '/page-video'),
    builder: (_) => PageVideoSheet(controller: controller, expired: expired),
  );
  return result ?? PageVideoResult.closed;
}

class PageVideoSheet extends StatefulWidget {
  const PageVideoSheet({
    super.key,
    required this.controller,
    required this.expired,
  });

  final PageVideoController controller;
  final Future<void> expired;

  @override
  State<PageVideoSheet> createState() => _PageVideoSheetState();
}

class _PageVideoSheetState extends State<PageVideoSheet> {
  bool _closed = false;

  PageVideoController get _c => widget.controller;

  @override
  void initState() {
    super.initState();
    _c.addListener(_changed);
    widget.expired.then((_) {
      if (!_c.hasStarted) _close(PageVideoResult.failed);
    });
    _start();
  }

  Future<void> _start() async {
    try {
      if (!_c.isInitialized) await _c.initialize();
      if (!mounted || _closed) return;
      setState(() {});
      // Plays once with sound and stays on its last frame.
      await _c.setLooping(false);
      await _c.setVolume(1);
      await _c.play();
    } catch (error) {
      debugPrint('Page video did not play: $error');
      _close(PageVideoResult.failed);
    }
  }

  void _changed() {
    if (!mounted || _closed) return;
    if (_c.hasError) {
      _close(PageVideoResult.failed);
      return;
    }
    setState(() {});
  }

  void _close(PageVideoResult result) {
    if (_closed || !mounted) return;
    _closed = true;
    Navigator.of(context).pop(result);
  }

  @override
  void dispose() {
    _c.removeListener(_changed);
    unawaited(_c.dispose().catchError((_) {}));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final screen = MediaQuery.sizeOf(context);
    final width = math.min(screen.width, 520.0) - 24 - 32;
    final ready = _c.isInitialized && !_c.size.isEmpty;
    final aspect = ready ? _c.size.width / _c.size.height : 9 / 16;
    final videoHeight = math.max(
      160.0,
      math.min(width / aspect, screen.height * 0.55),
    );
    final total = _c.duration;
    final at = _c.position > total && total > Duration.zero
        ? total
        : _c.position;
    final fraction = total.inMilliseconds > 0
        ? (at.inMilliseconds / total.inMilliseconds).clamp(0.0, 1.0)
        : 0.0;
    const timeStyle = TextStyle(
      fontSize: 13,
      fontWeight: FontWeight.w600,
      color: AppColors.muted,
      fontFeatures: [FontFeature.tabularFigures()],
    );
    return SafeArea(
      top: false,
      child: Center(
        heightFactor: 1,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Material(
              key: const Key('page-video-sheet'),
              color: AppColors.paper,
              borderRadius: BorderRadius.circular(24),
              clipBehavior: Clip.antiAlias,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 12, 16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 28,
                          height: 28,
                          decoration: BoxDecoration(
                            color: _teal,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Icon(
                            Icons.play_arrow_rounded,
                            size: 20,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Semantics(
                            header: true,
                            child: Text(
                              l10n.pvTitle,
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w800,
                                color: AppColors.ink,
                              ),
                            ),
                          ),
                        ),
                        SizedBox(
                          width: 44,
                          height: 44,
                          child: IconButton(
                            key: const Key('page-video-close'),
                            tooltip: l10n.close,
                            padding: EdgeInsets.zero,
                            style: IconButton.styleFrom(
                              backgroundColor: AppColors.parchment,
                              shape: const CircleBorder(),
                              fixedSize: const Size(44, 44),
                            ),
                            onPressed: () => _close(PageVideoResult.closed),
                            icon: const Icon(
                              Icons.close_rounded,
                              size: 22,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.only(right: 4),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(18),
                        child: Container(
                          key: const Key('page-video-area'),
                          height: videoHeight,
                          color: _darkTeal,
                          alignment: Alignment.center,
                          child: ready
                              ? FittedBox(
                                  fit: BoxFit.contain,
                                  child: SizedBox(
                                    width: _c.size.width,
                                    height: _c.size.height,
                                    child: _c.buildView(),
                                  ),
                                )
                              : const SizedBox(
                                  width: 32,
                                  height: 32,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 3,
                                    color: Colors.white,
                                  ),
                                ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Padding(
                      padding: const EdgeInsets.only(right: 4),
                      child: Row(
                        children: [
                          Text(
                            pageVideoTime(at),
                            key: const Key('page-video-at'),
                            style: timeStyle,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(2),
                              child: LinearProgressIndicator(
                                value: fraction,
                                minHeight: 4,
                                color: _teal,
                                backgroundColor: AppColors.hairline,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Text(
                            pageVideoTime(total),
                            key: const Key('page-video-total'),
                            style: timeStyle,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 14),
                    Padding(
                      padding: const EdgeInsets.only(right: 4),
                      child: _GotItButton(
                        label: l10n.pvGotIt,
                        onTap: () => _close(PageVideoResult.closed),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _GotItButton extends StatelessWidget {
  const _GotItButton({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: const LinearGradient(colors: [_darkTeal, _teal]),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            key: const Key('page-video-got-it'),
            borderRadius: BorderRadius.circular(16),
            onTap: onTap,
            child: SizedBox(
              height: 52,
              child: Center(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// The pill
// ---------------------------------------------------------------------------

/// "Watch how": a teal play circle and the label, 44 px tall.
class WatchHowPill extends StatelessWidget {
  const WatchHowPill({super.key, required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Semantics(
      button: true,
      child: Material(
        color: _pillBg,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: const Key('page-video-watch-how'),
          onTap: onTap,
          child: SizedBox(
            height: 44,
            child: Padding(
              padding: const EdgeInsets.only(left: 6, right: 16),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 32,
                    height: 32,
                    decoration: const BoxDecoration(
                      color: _teal,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(
                      Icons.play_arrow_rounded,
                      size: 22,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    l10n.pvWatchHow,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: _darkTeal,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// What a screen puts near its title
// ---------------------------------------------------------------------------

/// The audience from the app's [AuthProvider]; a tree without one (some
/// tests) counts as a customer.
bool? defaultPageVideoAudience(BuildContext context) {
  final auth = Provider.of<AuthProvider?>(context);
  if (auth == null) return true;
  final user = auth.user;
  return pageVideoAudienceFrom(
    initializing: auth.isInitializing,
    signedIn: user != null,
    anonymous: user?.isAnonymous ?? true,
    profileLoaded: user != null && auth.loadedProfileUid == user.uid,
    hasBusinessDashboardAccess: auth.hasBusinessDashboardAccess,
  );
}

/// True when [context]'s page is the one in front: its route is current in
/// its navigator, and so is every route around that navigator (a sheet or
/// a sign-in page on the root navigator covers a tab's page too).
bool pageVideoRouteInFront(BuildContext context) {
  BuildContext? at = context;
  var hops = 0;
  while (at != null && hops++ < 8) {
    final route = ModalRoute.of(at);
    if (route == null) return true;
    if (!route.isCurrent) return false;
    final navigator = route.navigator;
    if (navigator == null || !navigator.mounted) return false;
    at = navigator.context;
  }
  return true;
}

/// The "Watch how" pill for [pageId], shown only when the manifest lists an
/// app clip for it in the app's language, and the clip opening by itself
/// the first time this phone opens the page (or when its version is new).
///
/// It never opens by itself for staff, business owners or admins, while
/// another pop-up (the first-open tour, a sheet, a sign-in page) is in
/// front, or on a tab that is not showing: it waits, and if the page is
/// left first, tries again next visit. Nothing shows (and nothing takes
/// room, [padding] included) when there is no clip.
class PageVideoButton extends StatefulWidget {
  const PageVideoButton({
    super.key,
    required this.pageId,
    this.padding = EdgeInsets.zero,
    this.alignment = AlignmentDirectional.centerStart,
    this.autoOpen = true,
    this.service,
    this.controllerFactory,
    this.audience,
    this.startTimeout = pageVideoStartTimeout,
  });

  final String pageId;

  /// Around the pill, only when it shows.
  final EdgeInsetsGeometry padding;
  final AlignmentGeometry alignment;
  final bool autoOpen;
  final PageVideoService? service;
  final PageVideoControllerFactory? controllerFactory;
  final PageVideoAudience? audience;
  final Duration startTimeout;

  @override
  State<PageVideoButton> createState() => _PageVideoButtonState();
}

class _PageVideoButtonState extends State<PageVideoButton> {
  PageVideoManifest? _manifest;
  bool? _audience;
  String _lang = 'en';

  Timer? _poll;
  bool _autoTried = false;
  bool _autoBusy = false;
  bool _opening = false;

  PageVideoService get _service => widget.service ?? PageVideoService.shared;

  @override
  void initState() {
    super.initState();
    _manifest = _service.loadedManifest;
    if (!_service.manifestDone) {
      _service.manifest().then((m) {
        if (!mounted) return;
        setState(() => _manifest = m);
        _startWaiting();
      });
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => _startWaiting());
    }
  }

  @override
  void didUpdateWidget(PageVideoButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.pageId != widget.pageId) {
      _autoTried = false;
      WidgetsBinding.instance.addPostFrameCallback((_) => _startWaiting());
    }
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  PageVideoClip? get _clip => _manifest?.clips[widget.pageId];
  Uri? get _url => _manifest?.appClipUrl(widget.pageId, _lang);

  /// Checks now and then every second until the clip has had its chance.
  void _startWaiting() {
    if (!mounted || !widget.autoOpen || _autoTried) return;
    if (_url == null) return;
    _poll?.cancel();
    _poll = Timer.periodic(const Duration(seconds: 1), (_) => _tryAutoOpen());
    // After the build that reads who is looking.
    WidgetsBinding.instance.addPostFrameCallback((_) => _tryAutoOpen());
    WidgetsBinding.instance.scheduleFrame();
  }

  void _stopWaiting() {
    _poll?.cancel();
    _poll = null;
  }

  /// This page is what the person sees, and nothing else wants the screen.
  /// [mine] is this button's own pop-up being prepared.
  bool _inFront({bool mine = false}) =>
      mounted &&
      TickerMode.getValuesNotifier(context).value.enabled &&
      pageVideoRouteInFront(context) &&
      !_service.held &&
      (mine || !_service.showing);

  Future<void> _nextFrame() {
    final done = Completer<void>();
    WidgetsBinding.instance.addPostFrameCallback((_) => done.complete());
    WidgetsBinding.instance.scheduleFrame();
    return done.future;
  }

  Future<void> _tryAutoOpen() async {
    if (!mounted || _autoBusy || _autoTried || _opening) return;
    final clip = _clip;
    final url = _url;
    if (clip == null || url == null || _audience == false) {
      _stopWaiting();
      return;
    }
    if (_audience != true || !_inFront()) return;
    _autoBusy = true;
    try {
      final seen = await _service.seenVersion(widget.pageId);
      if (!shouldAutoOpenPageVideo(clipV: clip.v, seenV: seen) ||
          !await _service.canRemember()) {
        _autoTried = true;
        _stopWaiting();
        return;
      }
      // Never under the iPhone's "Allow notifications?" question.
      await PushNotificationService.waitForPermissionAsk().timeout(
        const Duration(minutes: 1),
        onTimeout: () {},
      );
      if (!mounted) return;
      // Whatever else wants the screen this frame (the tour's check) has
      // claimed it by the next one.
      await _nextFrame();
      if (!mounted || _audience != true || !_inFront()) return;
      _autoTried = true;
      _stopWaiting();
      await _open(url, clip, auto: true);
    } finally {
      _autoBusy = false;
    }
  }

  Future<void> _open(Uri url, PageVideoClip clip, {required bool auto}) async {
    if (_opening || _service.showing) return;
    _opening = true;
    _service.showing = true;
    final expired = Completer<void>();
    final timer = Timer(widget.startTimeout, () {
      if (!expired.isCompleted) expired.complete();
    });
    final controller = (widget.controllerFactory ?? defaultPageVideoController)(
      url,
    );
    var handedOver = false;
    try {
      int? before;
      if (auto) {
        // Opening by itself: the clip loads first, so a clip that fails
        // never shows a pop-up at all.
        final loaded = await Future.any<bool>([
          controller.initialize().then((_) => true, onError: (_) => false),
          expired.future.then((_) => false),
        ]);
        if (!loaded || !mounted || controller.hasError) return;
        if (!_inFront(mine: true)) return;
        before = await _service.markSeen(widget.pageId, clip.v);
        if (!mounted) {
          await _service.restoreSeen(widget.pageId, before);
          return;
        }
      }
      handedOver = true;
      final result = await showPageVideoSheet(
        context,
        controller: controller,
        expired: expired.future,
      );
      if (auto && result == PageVideoResult.failed) {
        await _service.restoreSeen(widget.pageId, before);
      }
    } finally {
      timer.cancel();
      if (!handedOver) unawaited(controller.dispose().catchError((_) {}));
      _service.showing = false;
      _opening = false;
    }
  }

  void _tap() {
    final url = _url;
    final clip = _clip;
    if (url == null || clip == null) return;
    _open(url, clip, auto: false);
  }

  @override
  Widget build(BuildContext context) {
    _lang = pageVideoLanguage(Localizations.maybeLocaleOf(context));
    // Who is looking is asked only once there is a clip to show.
    if (_url == null) return const SizedBox.shrink();
    _audience = (widget.audience ?? defaultPageVideoAudience)(context);
    if (_audience != true) return const SizedBox.shrink();
    return Padding(
      padding: widget.padding,
      child: Align(
        alignment: widget.alignment,
        widthFactor: 1,
        heightFactor: 1,
        child: WatchHowPill(onTap: _tap),
      ),
    );
  }
}
