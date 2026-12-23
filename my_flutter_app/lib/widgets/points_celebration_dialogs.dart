import 'dart:async';
import 'dart:io' show Platform;
import 'dart:math' as math;

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../navigation/app_navigator.dart';
import '../providers/auth_provider.dart';
import '../screens/points_screen.dart';
import '../services/points_celebration.dart';
import '../services/points_service.dart';
import '../theme/app_colors.dart';

/// Shows the "points arrived" pop-up, then one pop-up per new badge. Resolves
/// when the last one is closed. [onSeeBadges] (optional) adds a "See my
/// badges" button to each badge pop-up; it runs after that pop-up closes.
Future<void> showPointsCelebration(
  BuildContext context,
  PointsSummary summary,
  PointsCelebration plan, {
  VoidCallback? onSeeBadges,
}) async {
  // Points are a customer reward: staff, business owners and Laawol admins
  // never get the pop-ups (owner 2026-12-23).
  if (!context.mounted || pointsPopupsMutedFor(context)) return;
  // A short cheer with the confetti (owner 2026-12-20). The phone's silent
  // switch still wins.
  if (!plan.isEmpty && context.mounted) unawaited(playPointsCheer());
  if (plan.earned > 0) {
    if (!context.mounted) return;
    await _showFull(
      context,
      (_) => PointsEarnedPopup(
        summary: summary,
        earned: plan.earned,
        entries: plan.earnedEntries,
        reachedLevel: plan.reachedLevel,
      ),
    );
  }
  for (final id in plan.newBadgeIds) {
    if (!context.mounted) return;
    final wantsBadges = await _showFull<bool>(
      context,
      (_) => PointsBadgePopup(
        badgeId: id,
        summary: summary,
        showSeeBadges: onSeeBadges != null,
      ),
    );
    if (wantsBadges == true) {
      onSeeBadges?.call();
      return;
    }
  }
}

/// True when the signed-in person works for a business or for Laawol.
bool pointsPopupsMutedFor(BuildContext context) {
  try {
    return Provider.of<AuthProvider>(
      context,
      listen: false,
    ).hasBusinessDashboardAccess;
  } on ProviderNotFoundException {
    return false;
  }
}

/// Plays the points cheer. Tests replace it to see that it ran.
@visibleForTesting
Future<void> Function() playPointsCheer = _playCheer;

AudioPlayer? _cheerPlayer;

bool get _underTest =>
    !kIsWeb && Platform.environment.containsKey('FLUTTER_TEST');

Future<void> _playCheer() async {
  if (_underTest) return;
  try {
    final player = _cheerPlayer ??= AudioPlayer();
    await player.setAudioContext(
      AudioContextConfig(
        focus: AudioContextConfigFocus.mixWithOthers,
        respectSilence: true,
      ).build(),
    );
    await player.stop();
    await player.play(AssetSource('sounds/points_cheer.mp3'));
  } catch (error) {
    debugPrint('Points cheer skipped: $error');
  }
}

/// Reads the points again right after something that earns them (a saved
/// profile) and celebrates over whatever screen is open. Also tells every
/// points card to read again, so the new total shows at once.
Future<void> refreshAndCelebratePoints({
  PointsService service = const CallablePointsService(),
  PointsCelebrator? celebrator,
  BuildContext? context,
}) async {
  pointsRefreshSignal.value++;
  PointsSummary? summary;
  try {
    summary = await service.fetch().timeout(const Duration(seconds: 20));
  } catch (_) {
    return;
  }
  if (summary == null) return;
  final plan = await (celebrator ?? PointsCelebrator.shared).check(summary);
  if (plan == null) return;
  final target = (context != null && context.mounted)
      ? context
      : rootNavigatorKey.currentContext;
  if (target == null || !target.mounted) return;
  await showPointsCelebration(target, summary, plan);
}

Future<T?> _showFull<T>(BuildContext context, WidgetBuilder builder) {
  return Navigator.of(context, rootNavigator: true).push<T>(
    PageRouteBuilder<T>(
      opaque: true,
      fullscreenDialog: true,
      settings: const RouteSettings(name: '/points-celebration'),
      transitionDuration: const Duration(milliseconds: 220),
      pageBuilder: (c, _, _) => builder(c),
      transitionsBuilder: (c, animation, _, child) =>
          FadeTransition(opacity: animation, child: child),
    ),
  );
}

// --- Confetti --------------------------------------------------------------

class _Piece {
  const _Piece(
    this.x,
    this.delay,
    this.speed,
    this.w,
    this.h,
    this.color,
    this.spin,
    this.round,
  );
  final double x;
  final double delay;
  final double speed;
  final double w;
  final double h;
  final Color color;
  final double spin;
  final bool round;
}

/// The pieces, from a fixed seed so the same pop-up always looks the same.
List<_Piece> _confettiPieces(List<Color> colors, {int count = 34}) {
  final rnd = math.Random(7);
  return [
    for (var i = 0; i < count; i++)
      _Piece(
        rnd.nextDouble(),
        rnd.nextDouble() * 0.35,
        0.55 + rnd.nextDouble() * 0.45,
        i % 3 == 0 ? 6 : 8,
        i % 3 == 0 ? 6 : 14,
        colors[i % colors.length],
        (rnd.nextDouble() - 0.5) * 8,
        i % 3 == 0,
      ),
  ];
}

class _ConfettiPainter extends CustomPainter {
  _ConfettiPainter(this.pieces, this.progress) : super(repaint: progress);
  final List<_Piece> pieces;
  final Animation<double> progress;

  @override
  void paint(Canvas canvas, Size size) {
    final t = progress.value;
    for (final p in pieces) {
      final local = ((t - p.delay) / (1 - p.delay)).clamp(0.0, 1.0);
      if (local <= 0) continue;
      final y = -20 + (size.height * 0.75 + 20) * local * p.speed;
      final x = p.x * size.width + math.sin(local * 6 + p.spin) * 14;
      final fade = local > 0.8 ? (1 - local) / 0.2 : 1.0;
      final paint = Paint()..color = p.color.withValues(alpha: fade);
      canvas.save();
      canvas.translate(x, y);
      canvas.rotate(p.spin * local * 3);
      final rect = Rect.fromCenter(
        center: Offset.zero,
        width: p.w,
        height: p.h,
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(rect, Radius.circular(p.round ? 999 : 2)),
        paint,
      );
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(_ConfettiPainter old) => false;
}

/// Falling confetti; nothing at all when the system asks for less motion.
class PointsConfetti extends StatefulWidget {
  const PointsConfetti({super.key, required this.colors});
  final List<Color> colors;

  @override
  State<PointsConfetti> createState() => _PointsConfettiState();
}

class _PointsConfettiState extends State<PointsConfetti>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final List<_Piece> _pieces;
  bool _started = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2800),
    );
    _pieces = _confettiPieces(widget.colors);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_started && !MediaQuery.disableAnimationsOf(context)) {
      _started = true;
      _controller.forward();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) {
      return const SizedBox.shrink();
    }
    return IgnorePointer(
      child: ExcludeSemantics(
        child: CustomPaint(
          key: const Key('points-confetti'),
          size: Size.infinite,
          painter: _ConfettiPainter(_pieces, _controller),
        ),
      ),
    );
  }
}

// --- Earned ----------------------------------------------------------------

class PointsEarnedPopup extends StatelessWidget {
  const PointsEarnedPopup({
    super.key,
    required this.summary,
    required this.earned,
    required this.entries,
    required this.reachedLevel,
  });

  final PointsSummary summary;
  final int earned;
  final List<PointsEntry> entries;
  final PointsLevel? reachedLevel;

  String _reason(AppLocalizations l10n) {
    if (entries.length != 1) return l10n.pointsEarnedMany(entries.length);
    return pointsEntryTitle(l10n, entries.first);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final s = summary;
    final next = s.next;
    final nextText = next == null
        ? l10n.pointsTopLevel
        : l10n.pointsToNext(s.toNext, pointsLevelName(l10n, next));
    return Scaffold(
      key: const Key('points-earned-popup'),
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          const Positioned.fill(
            child: PointsConfetti(
              colors: [
                AppColors.cobalt,
                Color(0xFFC99A2E),
                Color(0xFF8FB3E0),
                Color(0xFFE7C56A),
                Color(0xFFB7C3D1),
              ],
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 48, 24, 24),
              child: Column(
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      child: Column(
                        children: [
                          Container(
                            width: 112,
                            height: 112,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: const Color(0xFFDFE4EA),
                              border: Border.all(
                                color: AppColors.cobalt,
                                width: 5,
                              ),
                            ),
                            child: const Icon(
                              Icons.star_rounded,
                              size: 58,
                              color: AppColors.cobalt,
                            ),
                          ),
                          const SizedBox(height: 18),
                          Text(
                            l10n.pointsEarnedAmount(earned),
                            key: const Key('points-earned-amount'),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 46,
                              height: 1,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -1.4,
                              color: AppColors.cobalt,
                            ),
                          ),
                          const SizedBox(height: 14),
                          Text(
                            _reason(l10n),
                            key: const Key('points-earned-reason'),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 16,
                              color: AppColors.muted,
                            ),
                          ),
                          if (reachedLevel != null) ...[
                            const SizedBox(height: 14),
                            Container(
                              key: const Key('points-earned-level'),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 8,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.cobalt,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                l10n.pointsEarnedReached(
                                  pointsLevelName(l10n, reachedLevel!),
                                ),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 14.5,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                          const SizedBox(height: 24),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: AppColors.cream,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: AppColors.hairline),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  crossAxisAlignment:
                                      CrossAxisAlignment.baseline,
                                  textBaseline: TextBaseline.alphabetic,
                                  children: [
                                    Text(
                                      pointsLevelName(l10n, s.level),
                                      style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                    Text(
                                      l10n.pointsCount(s.lifetime),
                                      style: const TextStyle(
                                        fontSize: 20,
                                        fontWeight: FontWeight.w800,
                                        color: AppColors.cobalt,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(999),
                                  child: LinearProgressIndicator(
                                    key: const Key('points-earned-progress'),
                                    value: s.progress.clamp(0.0, 1.0),
                                    minHeight: 10,
                                    backgroundColor: const Color(0xFFE2E2E2),
                                    valueColor:
                                        const AlwaysStoppedAnimation<Color>(
                                          AppColors.cobalt,
                                        ),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  nextText,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: AppColors.muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: FilledButton(
                      key: const Key('points-earned-continue'),
                      style: FilledButton.styleFrom(
                        backgroundColor: AppColors.cobalt,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      onPressed: () => Navigator.of(context).pop(),
                      child: Text(
                        l10n.pointsEarnedContinue,
                        style: const TextStyle(
                          fontSize: 15.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// --- Badge -----------------------------------------------------------------

class PointsBadgePopup extends StatelessWidget {
  const PointsBadgePopup({
    super.key,
    required this.badgeId,
    required this.summary,
    this.showSeeBadges = false,
  });

  final String badgeId;
  final PointsSummary summary;
  final bool showSeeBadges;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final total = summary.badges.length;
    final unlocked = summary.unlockedBadges;
    const light = Color(0xFFC9D3E0);
    return Scaffold(
      key: const Key('points-badge-popup'),
      backgroundColor: AppColors.cobalt,
      body: Stack(
        children: [
          const Positioned.fill(
            child: PointsConfetti(
              colors: [
                Colors.white,
                Color(0xFFC99A2E),
                Color(0xFF8FB3E0),
                Color(0xFFE7C56A),
              ],
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(28, 24, 28, 24),
              child: Column(
                children: [
                  Expanded(
                    child: SingleChildScrollView(
                      child: Column(
                        children: [
                          const SizedBox(height: 72),
                          Text(
                            l10n.pointsBadgeNewLabel,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 1.1,
                              color: light,
                            ),
                          ),
                          const SizedBox(height: 14),
                          Container(
                            width: 150,
                            height: 150,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: Colors.white,
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.white.withValues(alpha: 0.12),
                                  spreadRadius: 10,
                                ),
                              ],
                            ),
                            child: Icon(
                              pointsBadgeIcon(badgeId),
                              size: 76,
                              color: AppColors.cobalt,
                            ),
                          ),
                          const SizedBox(height: 24),
                          Text(
                            pointsBadgeName(l10n, badgeId),
                            key: const Key('points-badge-name'),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 34,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -1,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            l10n.pointsBadgeUnlockedCount(unlocked, total),
                            key: const Key('points-badge-count'),
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 16,
                              color: Color(0xFFE8EDF4),
                            ),
                          ),
                          const SizedBox(height: 18),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            alignment: WrapAlignment.center,
                            children: [
                              for (final b in summary.badges)
                                Container(
                                  width: 30,
                                  height: 30,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    color: b.unlocked ? Colors.white : null,
                                    border: b.unlocked
                                        ? null
                                        : Border.all(
                                            color: Colors.white.withValues(
                                              alpha: 0.5,
                                            ),
                                            width: 1.5,
                                          ),
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (showSeeBadges) ...[
                    SizedBox(
                      width: double.infinity,
                      height: 52,
                      child: FilledButton(
                        key: const Key('points-badge-see'),
                        style: FilledButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: AppColors.cobalt,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        onPressed: () => Navigator.of(context).pop(true),
                        child: Text(
                          l10n.pointsBadgeSee,
                          style: const TextStyle(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: OutlinedButton(
                      key: const Key('points-badge-close'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        side: BorderSide(
                          color: Colors.white.withValues(alpha: 0.4),
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      onPressed: () => Navigator.of(context).pop(false),
                      child: Text(
                        l10n.pointsBadgeClose,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
