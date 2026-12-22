import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/points_celebration.dart';
import '../services/points_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import '../utils/root_navigation.dart';
import '../widgets/points_celebration_dialogs.dart';
import 'phone_verification_screen.dart' show PhoneVerificationArguments;

export '../services/points_service.dart' show pointsLevelMins;

/// How long a load may take before the screen gives up and offers a retry.
const _loadTimeout = Duration(seconds: 25);

// --- Pure text helpers (unit-tested) ---------------------------------------

String pointsNumber(int n, String locale) =>
    NumberFormat.decimalPattern(locale).format(n);

/// "+240" / "−240" (a real minus sign).
String pointsSigned(int n, String locale) {
  final body = pointsNumber(n.abs(), locale);
  return n < 0 ? '−$body' : '+$body';
}

String pointsLevelName(AppLocalizations l10n, PointsLevel level) {
  switch (level) {
    case PointsLevel.bronze:
      return l10n.pointsLevelBronze;
    case PointsLevel.silver:
      return l10n.pointsLevelSilver;
    case PointsLevel.gold:
      return l10n.pointsLevelGold;
    case PointsLevel.diamond:
      return l10n.pointsLevelDiamond;
  }
}

/// One history row's headline, from its kind and reason.
String pointsEntryTitle(AppLocalizations l10n, PointsEntry e) {
  String code(String Function(String) f) =>
      f(e.code).replaceAll(RegExp(r'\s+'), ' ').trim();
  switch (e.kind) {
    case 'welcome':
      return l10n.pointsLineWelcome;
    case 'profile':
      return l10n.pointsLineProfile;
    case 'first_package':
      return l10n.pointsLineFirstPackage;
    case 'review':
      return e.businessName.isEmpty
          ? l10n.pointsLineReviewNoName
          : l10n.pointsLineReview(e.businessName);
    case 'invite':
      return e.friendName.isEmpty
          ? l10n.pointsLineInviteNoName
          : l10n.pointsLineInvite(e.friendName);
    case 'package':
      switch (e.reason) {
        case 'delivered':
          return code(l10n.pointsLinePackageDelivered);
        case 'price_up':
          return code(l10n.pointsLinePriceUp);
        case 'price_down':
          return code(l10n.pointsLinePriceDown);
        case 'payment_cancelled':
          return code(l10n.pointsLinePaymentCancelled);
        case 'delivery_undone':
          return code(l10n.pointsLineDeliveryUndone);
      }
      return code(l10n.pointsLinePackage);
  }
  return l10n.pointsLineOther;
}

String pointsBadgeName(AppLocalizations l10n, String id) {
  switch (id) {
    case 'first_package':
      return l10n.pointsBadgeFirstPackage;
    case 'first_barrel':
      return l10n.pointsBadgeFirstBarrel;
    case 'first_car':
      return l10n.pointsBadgeFirstCar;
    case 'first_air':
      return l10n.pointsBadgeFirstAir;
    case 'both_ways':
      return l10n.pointsBadgeBothWays;
    case 'packages_5':
      return l10n.pointsBadgePackages5;
    case 'packages_25':
      return l10n.pointsBadgePackages25;
    case 'invited_friend':
      return l10n.pointsBadgeInvitedFriend;
  }
  return id;
}

IconData pointsBadgeIcon(String id) {
  switch (id) {
    case 'first_package':
      return Icons.inventory_2_outlined;
    case 'first_barrel':
      return Icons.oil_barrel_outlined;
    case 'first_car':
      return Icons.directions_car_outlined;
    case 'first_air':
      return Icons.flight_outlined;
    case 'both_ways':
      return Icons.swap_horiz_rounded;
    case 'packages_5':
      return Icons.star_outline_rounded;
    case 'packages_25':
      return Icons.workspace_premium_outlined;
    case 'invited_friend':
      return Icons.person_add_alt_1_outlined;
  }
  return Icons.emoji_events_outlined;
}

String pointsInviteErrorText(
  AppLocalizations l10n,
  PointsInviteFailureReason reason,
) {
  switch (reason) {
    case PointsInviteFailureReason.invalid:
      return l10n.pointsInviteErrInvalid;
    case PointsInviteFailureReason.ownCode:
      return l10n.pointsInviteErrOwn;
    case PointsInviteFailureReason.alreadySet:
      return l10n.pointsInviteErrAlready;
    case PointsInviteFailureReason.notNew:
      return l10n.pointsInviteErrNotNew;
    case PointsInviteFailureReason.phoneRequired:
      return l10n.pointsInviteErrPhoneRequired;
    case PointsInviteFailureReason.other:
      return l10n.pointsInviteErrOther;
  }
}

Color _levelColor(PointsLevel level) {
  switch (level) {
    case PointsLevel.bronze:
      return const Color(0xFFB7794A);
    case PointsLevel.silver:
      return const Color(0xFF8E99A6);
    case PointsLevel.gold:
      return const Color(0xFFD9A400);
    case PointsLevel.diamond:
      return const Color(0xFF4FA3D9);
  }
}

// --- Home card -------------------------------------------------------------

/// The points card on the customer home. Nothing at all (not even a gap)
/// while loading, when points are off for this person, or on any error.
class PointsHomeCard extends StatefulWidget {
  const PointsHomeCard({
    super.key,
    this.service = const CallablePointsService(),
    this.padding = const EdgeInsets.fromLTRB(20, 14, 20, 0),
    this.celebrator,
  });

  final PointsService service;
  final EdgeInsetsGeometry padding;

  /// Decides which pop-ups to show; tests hand in their own.
  final PointsCelebrator? celebrator;

  @override
  State<PointsHomeCard> createState() => _PointsHomeCardState();
}

class _PointsHomeCardState extends State<PointsHomeCard>
    with WidgetsBindingObserver {
  PointsSummary? _summary;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    pointsRefreshSignal.addListener(_onPointsPush);
    unawaited(_load());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    pointsRefreshSignal.removeListener(_onPointsPush);
    super.dispose();
  }

  /// Coming back to the app: points may have arrived while it was away
  /// (a delivery push that was not tapped), so read again.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_load());
  }

  void _onPointsPush() => unawaited(_load());

  Future<void> _load() async {
    PointsSummary? summary;
    try {
      summary = await widget.service.fetch().timeout(_loadTimeout);
    } catch (_) {
      summary = null;
    }
    if (!mounted) return;
    setState(() => _summary = summary);
    if (summary == null) return;
    // A friend's invite link opened the app: use the code once, quietly.
    if (await PendingInviteCode.redeem(widget.service, summary)) {
      try {
        final fresh = await widget.service.fetch().timeout(_loadTimeout);
        if (mounted && fresh != null) {
          setState(() => _summary = fresh);
          await _celebrate(fresh);
          return;
        }
      } catch (_) {}
    }
    if (mounted) await _celebrate(summary);
  }

  Future<void> _celebrate(PointsSummary summary) async {
    final plan = await (widget.celebrator ?? PointsCelebrator.shared).check(
      summary,
    );
    if (plan == null || !mounted) return;
    await showPointsCelebration(context, summary, plan, onSeeBadges: _open);
  }

  Future<void> _open() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        settings: const RouteSettings(name: '/points'),
        builder: (_) => PointsScreen(service: widget.service),
      ),
    );
    if (mounted) unawaited(_load());
  }

  @override
  Widget build(BuildContext context) {
    final s = _summary;
    if (s == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context)!;
    final next = s.next;
    final toNext = next == null
        ? l10n.pointsTopLevel
        : l10n.pointsToNext(s.toNext, pointsLevelName(l10n, next));
    return Padding(
      padding: widget.padding,
      child: Semantics(
        button: true,
        label:
            '${l10n.pointsCardTitle(pointsLevelName(l10n, s.level))}. '
            '${l10n.pointsCount(s.lifetime)}. $toNext',
        child: InkWell(
          key: const Key('points-home-card'),
          borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
          onTap: _open,
          child: Ink(
            decoration: BoxDecoration(
              color: AppColors.cobalt,
              borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
            ),
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: ExcludeSemantics(
              child: Row(
                children: [
                  _LevelBadge(level: s.level, size: 44),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l10n.pointsCardTitle(pointsLevelName(l10n, s.level)),
                          style: const TextStyle(
                            color: Color(0xFFC9D3E0),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        Text(
                          l10n.pointsCount(s.lifetime),
                          key: const Key('points-home-count'),
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 24,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 8),
                        _ProgressBar(value: s.progress, height: 8),
                        const SizedBox(height: 6),
                        Text(
                          toNext,
                          style: const TextStyle(
                            color: Color(0xFFE8EDF4),
                            fontSize: 12.5,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  const Icon(Icons.chevron_right, color: Colors.white),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The points card for a real signed-in customer. A guest (anonymous
/// Firebase session) has no points, so nothing shows; the card is keyed by
/// the uid, so signing in or out reads the right person's points again.
class PointsHomeCardGate extends StatelessWidget {
  const PointsHomeCardGate({
    super.key,
    required this.uid,
    required this.isAnonymous,
    this.service = const CallablePointsService(),
    this.celebrator,
  });

  final String? uid;
  final bool isAnonymous;
  final PointsService service;
  final PointsCelebrator? celebrator;

  @override
  Widget build(BuildContext context) {
    final id = uid;
    if (id == null || isAnonymous) return const SizedBox.shrink();
    return PointsHomeCard(
      key: ValueKey('points-card-$id'),
      service: service,
      celebrator: celebrator,
    );
  }
}

class _LevelBadge extends StatelessWidget {
  const _LevelBadge({required this.level, required this.size});
  final PointsLevel level;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white,
        border: Border.all(color: _levelColor(level), width: 3),
      ),
      child: Icon(
        level == PointsLevel.diamond
            ? Icons.diamond_outlined
            : Icons.star_rounded,
        color: _levelColor(level),
        size: size * 0.52,
      ),
    );
  }
}

class _ProgressBar extends StatelessWidget {
  const _ProgressBar({required this.value, required this.height});
  final double value;
  final double height;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(height),
      child: LinearProgressIndicator(
        key: const Key('points-progress'),
        value: value.clamp(0.0, 1.0),
        minHeight: height,
        backgroundColor: Colors.white.withValues(alpha: 0.18),
        valueColor: const AlwaysStoppedAnimation<Color>(Colors.white),
      ),
    );
  }
}

// --- The page --------------------------------------------------------------

class PointsScreen extends StatefulWidget {
  const PointsScreen({
    super.key,
    this.service = const CallablePointsService(),
    this.launcher,
    this.celebrator,
    this.verifyPhone,
    this.openRoute,
  });

  final PointsService service;

  /// Opens a "Ways to earn" row's page (Send a package, the profile) from
  /// the root navigator; tests hand in their own.
  final Future<void> Function(BuildContext context, String route)? openRoute;

  /// Opens the phone check on this same account; tests hand in their own.
  /// Defaults to the /verify-phone route.
  final Future<void> Function(BuildContext context)? verifyPhone;

  /// Decides which pop-ups to show; tests hand in their own.
  final PointsCelebrator? celebrator;

  /// Opens a link; tests hand in their own. Defaults to url_launcher.
  final Future<bool> Function(Uri uri)? launcher;

  @override
  State<PointsScreen> createState() => _PointsScreenState();
}

class _PointsScreenState extends State<PointsScreen> {
  PointsSummary? _summary;
  bool _loading = true;
  bool _failed = false;

  final _codeController = TextEditingController();
  bool _applying = false;
  String? _codeError;
  String? _codeDone;
  bool _copied = false;
  bool _howMore = false;
  bool _needsPhone = false;
  final _inviteKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    pointsRefreshSignal.addListener(_onPointsPush);
    unawaited(_load());
  }

  @override
  void dispose() {
    pointsRefreshSignal.removeListener(_onPointsPush);
    _codeController.dispose();
    super.dispose();
  }

  /// A points push arrived while this page is open: read again, quietly.
  void _onPointsPush() => unawaited(_refreshQuietly());

  Future<void> _celebrate(PointsSummary summary) async {
    final plan = await (widget.celebrator ?? PointsCelebrator.shared).check(
      summary,
    );
    if (plan == null || !mounted) return;
    await showPointsCelebration(context, summary, plan);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    PointsSummary? summary;
    var failed = false;
    try {
      summary = await widget.service.fetch().timeout(_loadTimeout);
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() {
      _summary = summary;
      _failed = failed;
      _loading = false;
    });
    if (summary != null) await _celebrate(summary);
  }

  /// Invite codes need a confirmed phone: confirm it on this same account
  /// (no sign-out, owner 2026-12-20), then try the code again.
  Future<void> _confirmPhone() async {
    // From the root: this page is inside a tab, whose own navigator does not
    // know /verify-phone and would land on the tab's first page instead.
    final open =
        widget.verifyPhone ??
        (BuildContext c) => pushRootNamed<bool>(
          c,
          '/verify-phone',
          arguments: const PhoneVerificationArguments(),
        );
    await open(context);
    if (!mounted) return;
    setState(() => _needsPhone = false);
    await _applyCode();
  }

  /// A "Ways to earn" row: open where that is done, then read the points
  /// again (a saved profile earns +50 at once).
  Future<void> _openWay(String route) async {
    // From the root: this page is inside a tab, whose own navigator would
    // land on the tab's first page for a route it does not know.
    final open =
        widget.openRoute ??
        (BuildContext c, String r) => pushRootNamed<void>(c, r);
    await open(context, route);
    if (mounted) unawaited(_refreshQuietly());
  }

  void _showInvite() {
    final target = _inviteKey.currentContext;
    if (target == null) return;
    unawaited(
      Scrollable.ensureVisible(
        target,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      ),
    );
  }

  Future<void> _applyCode() async {
    final code = _codeController.text.trim();
    if (code.isEmpty || _applying) return;
    final l10n = AppLocalizations.of(context)!;
    setState(() {
      _applying = true;
      _codeError = null;
    });
    try {
      final name = await widget.service.useInviteCode(code);
      if (!mounted) return;
      setState(() {
        _codeDone = name.isEmpty
            ? l10n.pointsWhoInvitedDoneNoName
            : l10n.pointsWhoInvitedDone(name);
      });
      unawaited(_refreshQuietly());
    } on PointsInviteFailure catch (e) {
      if (!mounted) return;
      setState(() {
        _codeError = pointsInviteErrorText(l10n, e.reason);
        _needsPhone = e.reason == PointsInviteFailureReason.phoneRequired;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _codeError = l10n.pointsInviteErrOther);
    } finally {
      if (mounted) setState(() => _applying = false);
    }
  }

  Future<void> _refreshQuietly() async {
    try {
      final s = await widget.service.fetch().timeout(_loadTimeout);
      if (mounted && s != null) {
        setState(() => _summary = s);
        await _celebrate(s);
      }
    } catch (_) {}
  }

  Future<void> _share(PointsSummary s) async {
    final l10n = AppLocalizations.of(context)!;
    final text = l10n.pointsInviteShareText(s.inviteUrl);
    final uri = Uri.https('wa.me', '/', {'text': text});
    var ok = false;
    try {
      ok =
          await (widget.launcher ??
              (u) => launchUrl(u, mode: LaunchMode.externalApplication))(uri);
    } catch (_) {}
    if (!ok && mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l10n.pointsInviteShareFailed)));
    }
  }

  Future<void> _copy(PointsSummary s) async {
    await Clipboard.setData(ClipboardData(text: s.inviteCode));
    if (!mounted) return;
    setState(() => _copied = true);
    Future<void>.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final s = _summary;
    return Scaffold(
      backgroundColor: AppColors.cream,
      appBar: AppBar(title: Text(l10n.pointsTitle)),
      body: SafeArea(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _failed
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(l10n.pointsLoadError, textAlign: TextAlign.center),
                      const SizedBox(height: 12),
                      OutlinedButton(
                        key: const Key('points-retry'),
                        onPressed: _load,
                        child: Text(l10n.pointsTryAgain),
                      ),
                    ],
                  ),
                ),
              )
            // Points off for this person: say so, never a blank page.
            : s == null
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    l10n.pointsUnavailable,
                    key: const Key('points-unavailable'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: AppColors.muted),
                  ),
                ),
              )
            : _body(context, l10n, s),
      ),
    );
  }

  Widget _body(BuildContext context, AppLocalizations l10n, PointsSummary s) {
    final locale = dateLocaleOf(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
      children: [
        _levelCard(l10n, s, locale),
        const SizedBox(height: 18),
        _note(l10n.pointsComingSoon),
        const SizedBox(height: 18),
        _badges(l10n, s, locale),
        const SizedBox(height: 18),
        _ways(l10n, s),
        if (s.hasInviteCode) ...[
          const SizedBox(height: 18),
          KeyedSubtree(key: _inviteKey, child: _invite(l10n, s)),
        ],
        if (s.canUseInviteCode || (_codeDone != null && !s.invitedBy)) ...[
          const SizedBox(height: 18),
          _whoInvited(l10n),
        ] else if (s.invitedBy) ...[
          const SizedBox(height: 18),
          _invitedByLine(l10n, s),
        ],
        const SizedBox(height: 18),
        _history(l10n, s, locale),
        const SizedBox(height: 18),
        _howItWorks(l10n, locale),
      ],
    );
  }

  /// Stays on the page after a code was accepted (the "Who invited you?"
  /// card goes away because the code can only be used once).
  Widget _invitedByLine(AppLocalizations l10n, PointsSummary s) {
    return Container(
      key: const Key('points-invited-by'),
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: _cardDecoration,
      child: Row(
        children: [
          const Icon(Icons.person_add_alt_1_outlined, color: AppColors.sage),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              s.invitedByName.isEmpty
                  ? l10n.pointsInvitedByNoName
                  : l10n.pointsInvitedBy(s.invitedByName),
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  Widget _levelCard(AppLocalizations l10n, PointsSummary s, String locale) {
    final next = s.next;
    return Container(
      key: const Key('points-level-card'),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppColors.cobalt,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _LevelBadge(level: s.level, size: 56),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      pointsLevelName(l10n, s.level),
                      key: const Key('points-level-name'),
                      style: const TextStyle(
                        color: Color(0xFFC9D3E0),
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Text(
                      l10n.pointsCount(s.lifetime),
                      key: const Key('points-count'),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 30,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          _ProgressBar(value: s.progress, height: 10),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: Text(
                  next == null
                      ? l10n.pointsTopLevel
                      : l10n.pointsToNext(
                          s.toNext,
                          pointsLevelName(l10n, next),
                        ),
                  key: const Key('points-to-next'),
                  style: const TextStyle(
                    color: Color(0xFFE8EDF4),
                    fontSize: 13,
                  ),
                ),
              ),
              if (next != null) ...[
                const SizedBox(width: 8),
                Text(
                  l10n.pointsNextAt(s.nextMin, pointsLevelName(l10n, next)),
                  style: const TextStyle(
                    color: Color(0xFFE8EDF4),
                    fontSize: 13,
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              for (final level in PointsLevel.values) ...[
                if (level != PointsLevel.bronze) const SizedBox(width: 6),
                Expanded(child: _levelChip(l10n, level, s.level, locale)),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _levelChip(
    AppLocalizations l10n,
    PointsLevel level,
    PointsLevel current,
    String locale,
  ) {
    final on = level == current;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 2),
      decoration: BoxDecoration(
        color: on ? Colors.white : Colors.white.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(
        children: [
          Text(
            pointsLevelName(l10n, level),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: on ? AppColors.cobalt : const Color(0xFFC9D3E0),
            ),
          ),
          Text(
            pointsNumber(pointsLevelMins[level]!, locale),
            style: TextStyle(
              fontSize: 12,
              color: on ? AppColors.cobalt : const Color(0xFFC9D3E0),
            ),
          ),
        ],
      ),
    );
  }

  Widget _note(String text) => Container(
    width: double.infinity,
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
    decoration: BoxDecoration(
      color: AppColors.paper,
      border: Border.all(color: AppColors.hairline),
      borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
    ),
    child: Text(text, key: const Key('points-coming-soon')),
  );

  Widget _sectionTitle(String text, {String? trailing}) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        Flexible(
          child: Text(
            text,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
          ),
        ),
        if (trailing != null)
          Text(
            trailing,
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
      ],
    ),
  );

  BoxDecoration get _cardDecoration => BoxDecoration(
    color: AppColors.paper,
    border: Border.all(color: AppColors.hairline),
    borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
  );

  Widget _badges(AppLocalizations l10n, PointsSummary s, String locale) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _sectionTitle(
          l10n.pointsBadgesTitle,
          trailing: l10n.pointsBadgesCount(s.unlockedBadges, s.badges.length),
        ),
        // Rows of four that grow to their tallest tile: a two-line badge
        // name (or large text) must never cut off the line under it, which
        // a fixed-ratio grid did.
        for (var i = 0; i < s.badges.length; i += 4) ...[
          if (i > 0) const SizedBox(height: 8),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var j = i; j < i + 4; j++) ...[
                  if (j > i) const SizedBox(width: 8),
                  Expanded(
                    child: j < s.badges.length
                        ? _badgeTile(l10n, s, s.badges[j], locale)
                        : const SizedBox.shrink(),
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }

  String _badgeSub(
    AppLocalizations l10n,
    PointsSummary s,
    PointsBadge b,
    String locale,
  ) {
    final at = b.unlockedAt;
    if (at != null) return displayMonthDay(at, locale);
    if (b.id == 'packages_5') {
      return l10n.pointsBadgeProgress(s.packages.clamp(0, 5), 5);
    }
    if (b.id == 'packages_25') {
      return l10n.pointsBadgeProgress(s.packages.clamp(0, 25), 25);
    }
    return l10n.pointsBadgeNotYet;
  }

  Widget _badgeTile(
    AppLocalizations l10n,
    PointsSummary s,
    PointsBadge b,
    String locale,
  ) {
    final on = b.unlocked;
    final name = pointsBadgeName(l10n, b.id);
    final sub = _badgeSub(l10n, s, b, locale);
    return Semantics(
      label: '$name. ${on ? l10n.pointsBadgeUnlocked : sub}',
      child: ExcludeSemantics(
        child: Container(
          key: ValueKey('points-badge-${b.id}-${on ? 'unlocked' : 'locked'}'),
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          decoration: _cardDecoration,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: on ? AppColors.cobalt : AppColors.parchment,
                ),
                child: Icon(
                  on ? pointsBadgeIcon(b.id) : Icons.lock_outline,
                  size: 20,
                  color: on ? Colors.white : AppColors.muted,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                name,
                textAlign: TextAlign.center,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: on ? AppColors.ink : AppColors.muted,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                sub,
                textAlign: TextAlign.center,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 11, color: AppColors.muted),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _ways(AppLocalizations l10n, PointsSummary s) {
    // A row with somewhere to go opens it (owner 12/22); one already done,
    // Join and Rate (after a delivery) have nowhere to go.
    final rows = <_Way>[
      _Way(
        l10n.pointsWaySend,
        l10n.pointsWaySendSub,
        l10n.pointsWaySendPts,
        false,
        id: 'send',
        onTap: () => _openWay('/package-request'),
      ),
      _Way(
        l10n.pointsWayJoin,
        s.welcomeDone ? l10n.pointsWayDone : '',
        '+100',
        s.welcomeDone,
        id: 'join',
      ),
      _Way(
        l10n.pointsWayFirst,
        s.firstPackageDone ? l10n.pointsWayDone : '',
        '+100',
        s.firstPackageDone,
        id: 'first',
        onTap: s.firstPackageDone ? null : () => _openWay('/package-request'),
      ),
      _Way(
        l10n.pointsWayProfile,
        s.profileDone ? l10n.pointsWayDone : '',
        '+50',
        s.profileDone,
        id: 'profile',
        onTap: s.profileDone ? null : () => _openWay('/account-profile'),
      ),
      _Way(
        l10n.pointsWayInvite,
        l10n.pointsWayInviteSub,
        '+200',
        false,
        id: 'invite',
        onTap: s.hasInviteCode ? _showInvite : null,
      ),
      _Way(l10n.pointsWayReview, '', '+25', false, id: 'review'),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _sectionTitle(l10n.pointsWaysTitle),
        Container(
          decoration: _cardDecoration,
          // The rows' tap ripple shows on the card, inside its corners.
          child: Material(
            type: MaterialType.transparency,
            clipBehavior: Clip.antiAlias,
            borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
            child: Column(
              children: [
                for (var i = 0; i < rows.length; i++)
                  InkWell(
                    key: Key('points-way-${rows[i].id}'),
                    onTap: rows[i].onTap,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        border: i == 0
                            ? null
                            : const Border(
                                top: BorderSide(color: AppColors.hairline),
                              ),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  rows[i].name,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                if (rows[i].sub.isNotEmpty)
                                  Text(
                                    rows[i].sub,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      color: AppColors.muted,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            rows[i].pts,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: rows[i].done
                                  ? AppColors.muted
                                  : AppColors.cobalt,
                            ),
                          ),
                          if (rows[i].onTap != null) ...[
                            const SizedBox(width: 4),
                            const Icon(
                              Icons.chevron_right,
                              size: 20,
                              color: AppColors.muted,
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _invite(AppLocalizations l10n, PointsSummary s) {
    return Container(
      key: const Key('points-invite-card'),
      padding: const EdgeInsets.all(16),
      decoration: _cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.pointsInviteTitle,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.pointsInviteBody(200),
            style: const TextStyle(color: AppColors.muted),
          ),
          if (s.inviteUrl.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              l10n.pointsInviteYourLink,
              style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
            ),
            SelectableText(
              s.inviteUrl.replaceFirst(RegExp(r'^https?://'), ''),
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ],
          const SizedBox(height: 12),
          Text(
            l10n.pointsInviteOrCode,
            style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 12,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.cream,
                    borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
                  ),
                  child: Text(
                    s.inviteCode,
                    key: const Key('points-invite-code'),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.2,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                key: const Key('points-copy-code'),
                onPressed: () => _copy(s),
                child: Text(
                  _copied ? l10n.pointsInviteCopied : l10n.pointsInviteCopyCode,
                ),
              ),
            ],
          ),
          if (s.inviteUrl.isNotEmpty) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              height: 50,
              child: FilledButton.icon(
                key: const Key('points-share-whatsapp'),
                onPressed: () => _share(s),
                icon: const Icon(Icons.share_outlined),
                label: Text(l10n.pointsInviteShare),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _whoInvited(AppLocalizations l10n) {
    final done = _codeDone;
    return Container(
      key: const Key('points-who-invited'),
      padding: const EdgeInsets.all(16),
      decoration: _cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.pointsWhoInvitedTitle,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.pointsWhoInvitedHelp,
            style: const TextStyle(color: AppColors.muted),
          ),
          const SizedBox(height: 12),
          if (done != null)
            Text(
              done,
              key: const Key('points-code-done'),
              style: const TextStyle(
                color: AppColors.sage,
                fontWeight: FontWeight.w600,
              ),
            )
          else ...[
            TextField(
              key: const Key('points-code-field'),
              controller: _codeController,
              textCapitalization: TextCapitalization.characters,
              autocorrect: false,
              enabled: !_applying,
              decoration: InputDecoration(
                labelText: l10n.pointsWhoInvitedField,
              ),
              onSubmitted: (_) => _applyCode(),
            ),
            if (_codeError != null) ...[
              const SizedBox(height: 8),
              Text(
                _codeError!,
                key: const Key('points-code-error'),
                style: const TextStyle(color: AppColors.errorRed),
              ),
              if (_needsPhone) ...[
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: OutlinedButton.icon(
                    key: const Key('points-code-verify-phone'),
                    onPressed: _applying ? null : _confirmPhone,
                    icon: const Icon(Icons.verified_user_outlined),
                    label: Text(l10n.pointsInviteVerifyPhone),
                  ),
                ),
              ],
            ],
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              height: 50,
              child: FilledButton(
                key: const Key('points-code-apply'),
                onPressed: _applying ? null : _applyCode,
                child: _applying
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(l10n.pointsWhoInvitedApply),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _history(AppLocalizations l10n, PointsSummary s, String locale) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _sectionTitle(l10n.pointsHistoryTitle),
        Container(
          decoration: _cardDecoration,
          child: s.entries.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(
                    l10n.pointsHistoryEmpty,
                    style: const TextStyle(color: AppColors.muted),
                  ),
                )
              : Column(
                  children: [
                    for (var i = 0; i < s.entries.length; i++)
                      _historyRow(l10n, s.entries[i], i, locale),
                  ],
                ),
        ),
      ],
    );
  }

  Widget _historyRow(
    AppLocalizations l10n,
    PointsEntry e,
    int index,
    String locale,
  ) {
    final at = e.createdAt;
    final when = [
      if (at != null) displayDate(at, locale),
      if (e.businessName.isNotEmpty) e.businessName,
    ].join(' · ');
    final negative = e.points < 0;
    return Container(
      key: ValueKey('points-entry-$index'),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        border: index == 0
            ? null
            : const Border(top: BorderSide(color: AppColors.hairline)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  pointsEntryTitle(l10n, e),
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                if (when.isNotEmpty)
                  Text(
                    when,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.muted,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            pointsSigned(e.points, locale),
            style: TextStyle(
              fontWeight: FontWeight.w700,
              color: negative ? AppColors.errorRed : AppColors.sage,
            ),
          ),
        ],
      ),
    );
  }

  /// Pictures first, few words (owner 2026-12-20, Claude Design canvas
  /// "Laawol points page redesign"). The long explanations sit behind More.
  Widget _howItWorks(AppLocalizations l10n, String locale) {
    Widget panel({required Key key, required List<Widget> children}) =>
        Container(
          key: key,
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 18),
          decoration: _cardDecoration,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: children,
          ),
        );
    Widget heading(String text) => Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Text(
        text,
        style: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w700,
          color: AppColors.muted,
        ),
      ),
    );
    Widget step(
      IconData icon,
      Color ground,
      Color ink,
      String label, {
      bool strong = false,
    }) => Expanded(
      child: Column(
        children: [
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(color: ground, shape: BoxShape.circle),
            child: Icon(icon, size: 32, color: ink),
          ),
          const SizedBox(height: 8),
          Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 14,
              height: 1.25,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w700,
              color: strong ? AppColors.cobalt : AppColors.ink,
            ),
          ),
        ],
      ),
    );
    Widget medal(PointsLevel level) => Expanded(
      child: Column(
        children: [
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              color: AppColors.paper,
              shape: BoxShape.circle,
              border: Border.all(color: _levelColor(level), width: 4),
            ),
            child: Icon(
              Icons.star_rounded,
              size: 26,
              color: _levelColor(level),
            ),
          ),
          const SizedBox(height: 6),
          Text(
            pointsLevelName(l10n, level),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
          ),
          Text(
            pointsNumber(pointsLevelMins[level]!, locale),
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.muted,
            ),
          ),
        ],
      ),
    );
    final bonuses = <(IconData, String, String)>[
      (Icons.person_outline, '+100', l10n.pointsWayJoin),
      (Icons.inventory_2_outlined, '+100', l10n.pointsWayFirst),
      (Icons.badge_outlined, '+50', l10n.pointsHowBonusProfile),
      (Icons.group_outlined, '+200', l10n.pointsWayInvite),
      (Icons.star_outline_rounded, '+25', l10n.pointsHowBonusReview),
      (Icons.workspace_premium_outlined, '8', l10n.pointsHowBadgesToUnlock),
    ];
    Widget bonusCard((IconData, String, String) b) => Container(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 14),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.hairline),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: const BoxDecoration(
                  color: AppColors.mist,
                  shape: BoxShape.circle,
                ),
                child: Icon(b.$1, size: 22, color: AppColors.cobalt),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Align(
                  alignment: Alignment.centerRight,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      b.$2,
                      style: const TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w800,
                        color: AppColors.sage,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            b.$3,
            style: const TextStyle(
              fontSize: 14,
              height: 1.3,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
    final fine = <String>[
      l10n.pointsHowEarnBody,
      l10n.pointsHowChangeBody,
      l10n.pointsHowLevelsNote,
      l10n.pointsHowBonusFriendNote,
      l10n.pointsHowBadgesBody,
      l10n.pointsComingSoon,
      l10n.pointsHowNoCredit,
    ];
    return Column(
      key: const Key('points-how-it-works'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _sectionTitle(l10n.pointsHowTitle),
        panel(
          key: const Key('points-how-earn'),
          children: [
            heading(l10n.pointsHowEarnShort),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                step(
                  Icons.inventory_2_outlined,
                  AppColors.mist,
                  AppColors.cobalt,
                  l10n.pointsHowStepSend,
                ),
                const SizedBox(width: 8),
                step(
                  Icons.check_circle_outline,
                  const Color(0xFFE6F4E6),
                  AppColors.sage,
                  l10n.pointsHowStepDelivered,
                ),
                const SizedBox(width: 8),
                step(
                  Icons.star_rounded,
                  AppColors.cobalt,
                  AppColors.saffron,
                  l10n.pointsHowStepEarn,
                  strong: true,
                ),
              ],
            ),
            const SizedBox(height: 14),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: AppColors.cobalt,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      l10n.pointsHowExample,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    l10n.pointsHowExamplePts,
                    style: const TextStyle(
                      color: AppColors.saffron,
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        panel(
          key: const Key('points-how-levels'),
          children: [
            heading(l10n.pointsHowLevelsTitle),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final level in PointsLevel.values) ...[
                  if (level.index > 0) const SizedBox(width: 6),
                  medal(level),
                ],
              ],
            ),
            const SizedBox(height: 14),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: AppColors.parchment,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.arrow_upward_rounded,
                    size: 20,
                    color: AppColors.sage,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      l10n.pointsHowNeverDown,
                      style: const TextStyle(
                        fontSize: 13,
                        height: 1.35,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        panel(
          key: const Key('points-how-bonus'),
          children: [
            heading(l10n.pointsHowBonusTitle),
            for (var i = 0; i < bonuses.length; i += 2) ...[
              if (i > 0) const SizedBox(height: 10),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: bonusCard(bonuses[i])),
                    const SizedBox(width: 10),
                    Expanded(
                      child: i + 1 < bonuses.length
                          ? bonusCard(bonuses[i + 1])
                          : const SizedBox.shrink(),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: 16),
        Container(
          width: double.infinity,
          decoration: _cardDecoration,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              InkWell(
                key: const Key('points-how-more'),
                onTap: () => setState(() => _howMore = !_howMore),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 52),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          _howMore ? l10n.pointsHowLess : l10n.pointsHowMore,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: AppColors.cobalt,
                          ),
                        ),
                      ),
                      Icon(
                        _howMore
                            ? Icons.keyboard_arrow_up_rounded
                            : Icons.keyboard_arrow_down_rounded,
                        color: AppColors.cobalt,
                      ),
                    ],
                  ),
                ),
              ),
              if (_howMore)
                Padding(
                  key: const Key('points-how-fine-print'),
                  padding: const EdgeInsets.only(bottom: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      for (final line in fine)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Padding(
                                padding: EdgeInsets.only(top: 7, right: 8),
                                child: Icon(
                                  Icons.circle,
                                  size: 5,
                                  color: AppColors.muted,
                                ),
                              ),
                              Expanded(
                                child: Text(
                                  line,
                                  style: const TextStyle(
                                    fontSize: 13,
                                    height: 1.45,
                                    color: AppColors.muted,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Text(
          l10n.pointsDisclaimer,
          key: const Key('points-disclaimer'),
          style: const TextStyle(fontSize: 12, color: AppColors.muted),
        ),
      ],
    );
  }
}

class _Way {
  const _Way(
    this.name,
    this.sub,
    this.pts,
    this.done, {
    required this.id,
    this.onTap,
  });
  final String name;
  final String sub;
  final String pts;
  final bool done;
  final String id;

  /// Null: the row has nowhere to go and is not tappable.
  final VoidCallback? onTap;
}
