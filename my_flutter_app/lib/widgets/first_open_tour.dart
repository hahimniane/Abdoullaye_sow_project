import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../l10n/app_localizations.dart';
import '../services/request_speech.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import 'request_listen_button.dart';

/// The first-open tour (app 1.0.52, docs/designs/first-open-tour/BUILD.md):
/// four full-screen picture cards with Listen and Skip, then spotlights over
/// the real home screen. Whether to show it is decided in
/// `lib/services/first_open_tour.dart`.

const _navy = AppColors.cobalt;
const _pictureBg = Color(0xFFF4F6FA);
const _lineText = Color(0xFF4A4A4A);
const _dotOff = Color(0xFFD0D0D0);
const _green = Color(0xFF0B7A2E);
const _whatsApp = Color(0xFF25D366);

/// The dimmed screen around a spotlight (rgba(3, 20, 40, 0.78)).
const spotlightScrim = Color(0xC7031428);

/// The targets the spotlights point at, handed down by the customer home so
/// the screens that draw them (the Home tab's Send hero) can carry the key.
class FirstOpenTourTargets extends InheritedWidget {
  const FirstOpenTourTargets({
    super.key,
    required this.sendHero,
    required super.child,
  });

  /// On the Home tab's "Send a package or a car" hero.
  final GlobalKey sendHero;

  static FirstOpenTourTargets? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<FirstOpenTourTargets>();

  @override
  bool updateShouldNotify(FirstOpenTourTargets oldWidget) =>
      oldWidget.sendHero != sendHero;
}

// ---------------------------------------------------------------------------
// The whole tour
// ---------------------------------------------------------------------------

/// Shows the four cards, then (after Start) the spotlights [spots] builds.
/// [onCardsClosed] runs once the cards close in any way - Start, Skip or
/// Back - which is when the tour counts as seen. [onSpotlights] receives the
/// spotlights so the caller can take them away if its screen goes.
Future<void> runFirstOpenTour(
  BuildContext context, {
  required List<TourSpot> Function() spots,
  RequestSpeaker? speaker,
  Future<void> Function()? onCardsClosed,
  void Function(TourSpotlights spotlights)? onSpotlights,
}) async {
  final route = firstOpenTourCardsRoute(speaker: speaker);
  final started = await Navigator.of(context, rootNavigator: true).push(route);
  if (onCardsClosed != null) unawaited(onCardsClosed());
  if (started != true || !context.mounted) return;
  // Let the cards finish leaving before the spotlight measures the home.
  await route.completed.timeout(
    const Duration(seconds: 2),
    onTimeout: () => null,
  );
  if (!context.mounted) return;
  final shown = showTourSpotlights(context, spots(), speaker: speaker);
  onSpotlights?.call(shown);
  await shown.done;
}

/// The cards as a full-screen route; pops true on Start, false on Skip
/// (null on Back).
PageRoute<bool> firstOpenTourCardsRoute({RequestSpeaker? speaker}) {
  return PageRouteBuilder<bool>(
    settings: const RouteSettings(name: '/first-open-tour'),
    opaque: true,
    fullscreenDialog: true,
    transitionDuration: const Duration(milliseconds: 280),
    reverseTransitionDuration: const Duration(milliseconds: 220),
    pageBuilder: (_, _, _) => FirstOpenTourCards(speaker: speaker),
    transitionsBuilder: (context, animation, _, child) =>
        FadeTransition(opacity: animation, child: child),
  );
}

// ---------------------------------------------------------------------------
// The four cards
// ---------------------------------------------------------------------------

/// The words of card [index] (0-3): title and one line.
(String, String) tourCardWords(AppLocalizations l10n, int index) =>
    switch (index) {
      0 => (l10n.tour1Title, l10n.tour1Line),
      1 => (l10n.tour2Title, l10n.tour2Line),
      2 => (l10n.tour3Title, l10n.tour3Line),
      _ => (l10n.tour4Title, l10n.tour4Line),
    };

const tourCardCount = 4;

class FirstOpenTourCards extends StatefulWidget {
  const FirstOpenTourCards({super.key, this.speaker});

  /// The voice behind Listen; the app's own when null.
  final RequestSpeaker? speaker;

  @override
  State<FirstOpenTourCards> createState() => _FirstOpenTourCardsState();
}

class _FirstOpenTourCardsState extends State<FirstOpenTourCards> {
  final _pages = PageController();
  int _page = 0;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  void _next() {
    if (_page >= tourCardCount - 1) {
      Navigator.of(context).pop(true);
      return;
    }
    final to = _page + 1;
    if (AppMotion.reduced(context)) {
      _pages.jumpToPage(to);
    } else {
      _pages.animateToPage(
        to,
        duration: const Duration(milliseconds: 300),
        curve: AppMotion.standard,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final (title, line) = tourCardWords(l10n, _page);
    final last = _page == tourCardCount - 1;
    return Scaffold(
      backgroundColor: AppColors.paper,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
              child: Row(
                children: [
                  // A new button per card: turning the card stops the voice.
                  RequestListenButton(
                    key: ValueKey('tour-listen-$_page'),
                    text: speechText([title, line]),
                    speaker: widget.speaker,
                  ),
                  const Spacer(),
                  TextButton(
                    key: const Key('tour-skip'),
                    onPressed: () => Navigator.of(context).pop(false),
                    style: TextButton.styleFrom(
                      minimumSize: const Size(64, 48),
                      foregroundColor: AppColors.muted,
                      textStyle: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    child: Text(l10n.tourSkip),
                  ),
                ],
              ),
            ),
            Expanded(
              child: PageView.builder(
                key: const Key('tour-pages'),
                controller: _pages,
                itemCount: tourCardCount,
                onPageChanged: (p) => setState(() => _page = p),
                itemBuilder: (context, i) => _TourCard(index: i),
              ),
            ),
            _Dots(count: tourCardCount, current: _page),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
              child: _BigButton(
                key: const Key('tour-next'),
                label: last ? l10n.tourStart : l10n.tourNext,
                onTap: _next,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TourCard extends StatelessWidget {
  const _TourCard({required this.index});

  final int index;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final (title, line) = tourCardWords(l10n, index);
    return Column(
      key: ValueKey('tour-card-$index'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Flexible(
          flex: 5,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 340),
              child: Container(
                decoration: BoxDecoration(
                  color: _pictureBg,
                  borderRadius: BorderRadius.circular(24),
                ),
                padding: const EdgeInsets.all(12),
                alignment: Alignment.center,
                child: ExcludeSemantics(
                  child: FittedBox(child: TourPicture(index: index)),
                ),
              ),
            ),
          ),
        ),
        Flexible(
          flex: 4,
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, 24, 24, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 28,
                    height: 34 / 28,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.4,
                    color: AppColors.ink,
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  line,
                  style: const TextStyle(
                    fontSize: 18,
                    height: 26 / 18,
                    color: _lineText,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Dots extends StatelessWidget {
  const _Dots({required this.count, required this.current});

  final int count;
  final int current;

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          for (var i = 0; i < count; i++)
            AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              margin: const EdgeInsets.symmetric(horizontal: 4),
              width: i == current ? 24 : 10,
              height: 10,
              decoration: BoxDecoration(
                color: i == current ? _navy : _dotOff,
                borderRadius: BorderRadius.circular(5),
              ),
            ),
        ],
      ),
    );
  }
}

class _BigButton extends StatelessWidget {
  const _BigButton({
    super.key,
    required this.label,
    required this.onTap,
    this.height = 56,
  });

  final String label;
  final VoidCallback onTap;
  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      width: double.infinity,
      child: FilledButton(
        onPressed: onTap,
        style: FilledButton.styleFrom(
          backgroundColor: _navy,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
        ),
        child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// The pictures (drawn, no image files): the approved mockups' drawings,
// with their words left out - a word in a picture would need translating.
// ---------------------------------------------------------------------------

/// Card [index]'s picture on a 330 x 300 canvas.
class TourPicture extends StatelessWidget {
  const TourPicture({super.key, required this.index});

  final int index;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 330,
      height: 300,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned.fill(
            child: CustomPaint(painter: _TourPicturePainter(index)),
          ),
          ...switch (index) {
            1 => [
              // "You can ask for a lower price": a lower-price pill.
              Positioned(
                left: 115,
                top: 248,
                child: Container(
                  width: 100,
                  height: 40,
                  decoration: BoxDecoration(
                    color: const Color(0xFFFFF4E0),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: AppColors.saffron, width: 2.5),
                  ),
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.arrow_downward_rounded,
                        color: Color(0xFF7A4B00),
                        size: 22,
                      ),
                      Text(
                        r'$',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF7A4B00),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
            2 => [
              const Positioned(
                left: 246,
                top: 236,
                child: Icon(Icons.call_rounded, color: Colors.white, size: 36),
              ),
            ],
            3 => [
              const Positioned(
                left: 228,
                top: 80,
                child: Icon(
                  Icons.support_agent_rounded,
                  color: Colors.white,
                  size: 52,
                ),
              ),
            ],
            _ => const <Widget>[],
          },
        ],
      ),
    );
  }
}

class _TourPicturePainter extends CustomPainter {
  _TourPicturePainter(this.index);

  final int index;

  Paint _stroke(Color c, double w) => Paint()
    ..color = c
    ..style = PaintingStyle.stroke
    ..strokeWidth = w
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round;

  Paint _fill(Color c) => Paint()..color = c;

  void _rrect(
    Canvas canvas,
    Rect r,
    double radius, {
    Color? fill,
    Color? stroke,
    double width = 2,
  }) {
    final rr = RRect.fromRectAndRadius(r, Radius.circular(radius));
    if (fill != null) canvas.drawRRect(rr, _fill(fill));
    if (stroke != null) canvas.drawRRect(rr, _stroke(stroke, width));
  }

  void _text(
    Canvas canvas,
    String text,
    Offset centreBaseline,
    double size,
    Color color,
  ) {
    final tp = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(
          fontSize: size,
          fontWeight: FontWeight.w800,
          color: color,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(
      canvas,
      Offset(centreBaseline.dx - tp.width / 2, centreBaseline.dy - size),
    );
  }

  void _dashed(Canvas canvas, Offset a, Offset b, Paint paint) {
    const dash = 6.0, gap = 7.0;
    final total = (b - a).distance;
    final dir = (b - a) / total;
    var d = 0.0;
    while (d < total) {
      final end = math.min(d + dash, total);
      canvas.drawLine(a + dir * d, a + dir * end, paint);
      d = end + gap;
    }
  }

  @override
  void paint(Canvas canvas, Size size) {
    switch (index) {
      case 0:
        _oneRequest(canvas);
      case 1:
        _prices(canvas);
      case 2:
        _packages(canvas);
      default:
        _pointsAndHelp(canvas);
    }
  }

  /// One phone sends to three companies; each sends back a price.
  void _oneRequest(Canvas canvas) {
    _rrect(
      canvas,
      const Rect.fromLTWH(133, 170, 64, 112),
      12,
      fill: Colors.white,
      stroke: _navy,
      width: 3.5,
    );
    _rrect(
      canvas,
      const Rect.fromLTWH(145, 186, 40, 30),
      4,
      fill: AppColors.mist,
    );
    final line = _stroke(_navy, 3);
    canvas.drawLine(const Offset(152, 230), const Offset(178, 230), line);
    canvas.drawLine(const Offset(152, 242), const Offset(170, 242), line);
    _dashed(canvas, const Offset(165, 166), const Offset(165, 128), line);
    _dashed(canvas, const Offset(150, 160), const Offset(60, 128), line);
    _dashed(canvas, const Offset(180, 160), const Offset(270, 128), line);
    for (final at in const [Offset(28, 50), Offset(133, 40), Offset(238, 50)]) {
      canvas.save();
      canvas.translate(at.dx, at.dy);
      _rrect(
        canvas,
        const Rect.fromLTWH(0, 18, 64, 56),
        6,
        fill: Colors.white,
        stroke: _navy,
        width: 3,
      );
      canvas.drawPath(
        Path()
          ..moveTo(-4, 22)
          ..lineTo(32, 0)
          ..lineTo(68, 22),
        _stroke(_navy, 3),
      );
      canvas.drawRect(const Rect.fromLTWH(24, 46, 16, 28), _fill(_navy));
      _rrect(
        canvas,
        const Rect.fromLTWH(6, -30, 52, 26),
        13,
        fill: AppColors.saffron,
      );
      _text(canvas, r'$ ?', const Offset(32, -12), 15, AppColors.ink);
      canvas.restore();
    }
  }

  /// Three prices side by side; the lowest is ticked.
  void _prices(Canvas canvas) {
    void card(
      Offset at,
      Size s,
      String price,
      double font,
      Color border,
      double w,
      Color ink,
    ) {
      canvas.save();
      canvas.translate(at.dx, at.dy);
      _rrect(
        canvas,
        Offset.zero & s,
        14,
        fill: Colors.white,
        stroke: border,
        width: w,
      );
      _rrect(
        canvas,
        Rect.fromLTWH(16, 18, s.width - 32, 12),
        6,
        fill: const Color(0xFFE3E3E3),
      );
      _text(canvas, price, Offset(s.width / 2, s.height / 2 + 18), font, ink);
      canvas.restore();
    }

    const grey = Color(0xFFB0B0B0), dark = Color(0xFF444444);
    card(
      const Offset(8, 70),
      const Size(96, 140),
      r'$190',
      24,
      grey,
      2.5,
      dark,
    );
    card(
      const Offset(230, 70),
      const Size(96, 140),
      r'$175',
      24,
      grey,
      2.5,
      dark,
    );
    card(
      const Offset(117, 40),
      const Size(100, 190),
      r'$150',
      30,
      _green,
      4,
      const Color(0xFF0B5A0E),
    );
    canvas.drawCircle(const Offset(211, 46), 20, _fill(_green));
    canvas.drawPath(
      Path()
        ..moveTo(202, 46)
        ..relativeLineTo(6, 6)
        ..relativeLineTo(11, -12),
      _stroke(Colors.white, 4),
    );
  }

  /// Packages from different companies in one list, and a WhatsApp message.
  void _packages(Canvas canvas) {
    const fills = [140.0, 80.0, 30.0];
    for (var i = 0; i < 3; i++) {
      canvas.save();
      canvas.translate(30, 20 + 66.0 * i);
      _rrect(
        canvas,
        const Rect.fromLTWH(0, 0, 230, 58),
        12,
        fill: Colors.white,
        stroke: AppColors.rule,
        width: 2,
      );
      _rrect(
        canvas,
        const Rect.fromLTWH(12, 12, 34, 34),
        8,
        fill: AppColors.mist,
      );
      canvas.drawPath(
        Path()
          ..moveTo(18, 24)
          ..relativeLineTo(11, -6)
          ..relativeLineTo(11, 6)
          ..relativeLineTo(0, 12)
          ..relativeLineTo(-11, 6)
          ..relativeLineTo(-11, -6)
          ..close(),
        _stroke(_navy, 2.4),
      );
      _rrect(
        canvas,
        const Rect.fromLTWH(58, 15, 110, 10),
        5,
        fill: const Color(0xFFCFCFCF),
      );
      _rrect(
        canvas,
        const Rect.fromLTWH(58, 34, 150, 8),
        4,
        fill: AppColors.hairline,
      );
      _rrect(canvas, Rect.fromLTWH(58, 34, fills[i], 8), 4, fill: _navy);
      canvas.restore();
    }
    // The WhatsApp-green bubble (its phone is drawn as an icon on top).
    canvas.drawCircle(const Offset(264, 254), 38, _fill(_whatsApp));
    canvas.drawPath(
      Path()
        ..moveTo(236, 290)
        ..lineTo(242, 268)
        ..lineTo(258, 288)
        ..close(),
      _fill(_whatsApp),
    );
  }

  /// A points medal, and a help message.
  void _pointsAndHelp(Canvas canvas) {
    canvas.drawPath(
      Path()
        ..moveTo(110, 34)
        ..lineTo(124, 74)
        ..lineTo(96, 74)
        ..close(),
      _fill(AppColors.saffron),
    );
    canvas.drawCircle(const Offset(110, 140), 66, _fill(AppColors.mist));
    canvas.drawCircle(const Offset(110, 140), 66, _stroke(_navy, 5));
    canvas.save();
    canvas.translate(40, 40);
    canvas.drawPath(
      Path()
        ..moveTo(70, 64)
        ..relativeLineTo(10, 22)
        ..relativeLineTo(24, 3)
        ..relativeLineTo(-18, 16)
        ..relativeLineTo(5, 24)
        ..relativeLineTo(-21, -12)
        ..relativeLineTo(-21, 12)
        ..relativeLineTo(5, -24)
        ..relativeLineTo(-18, -16)
        ..relativeLineTo(24, -3)
        ..close(),
      _fill(_navy),
    );
    canvas.restore();
    _text(canvas, '+', const Offset(110, 250), 40, _navy);
    // Help bubble.
    _rrect(canvas, const Rect.fromLTWH(196, 60, 120, 86), 18, fill: _whatsApp);
    canvas.drawPath(
      Path()
        ..moveTo(220, 146)
        ..relativeLineTo(-6, 22)
        ..relativeLineTo(26, -22)
        ..close(),
      _fill(_whatsApp),
    );
    // Someone is typing.
    _rrect(
      canvas,
      const Rect.fromLTWH(206, 170, 100, 60),
      16,
      fill: Colors.white,
      stroke: AppColors.rule,
      width: 2,
    );
    for (final x in const [240.0, 256.0, 272.0]) {
      canvas.drawCircle(Offset(x, 200), 6, _fill(const Color(0xFF8A8A8A)));
    }
  }

  @override
  bool shouldRepaint(_TourPicturePainter oldDelegate) =>
      oldDelegate.index != index;
}

// ---------------------------------------------------------------------------
// Spotlights over the real screen
// ---------------------------------------------------------------------------

/// One spotlight: where (in global coordinates; null when the thing is not
/// on screen, and the step is then skipped) and the words.
class TourSpot {
  const TourSpot({
    required this.target,
    required this.title,
    required this.line,
    this.radius = 24,
    this.reveal,
  });

  /// A spotlight on the widget carrying [key].
  factory TourSpot.onKey(
    GlobalKey key, {
    required String title,
    required String line,
    double radius = 24,
  }) => TourSpot(
    target: () => globalRectOf(key.currentContext),
    reveal: () => key.currentContext,
    title: title,
    line: line,
    radius: radius,
  );

  final Rect? Function() target;
  final String title;
  final String line;
  final double radius;

  /// The widget to scroll into view first, when it may be scrolled away.
  final BuildContext? Function()? reveal;
}

/// Where [context]'s box is on screen; null when it has none (not shown,
/// not laid out, or zero-sized).
Rect? globalRectOf(BuildContext? context) {
  if (context == null || !context.mounted) return null;
  final box = context.findRenderObject();
  if (box is! RenderBox || !box.attached || !box.hasSize) return null;
  if (box.size.isEmpty) return null;
  return box.localToGlobal(Offset.zero) & box.size;
}

/// The tappable area (an [InkWell]) under [root] that shows the text
/// [label], on screen: how the Activity tab of the bottom bar is found
/// without the bar having to carry a key per tab.
Rect? labelledTapTargetRect(BuildContext? root, String label) {
  if (root == null || !root.mounted) return null;
  bool shows(Element e) {
    var found = false;
    void look(Element child) {
      if (found) return;
      final w = child.widget;
      if (w is Text && w.data == label) {
        found = true;
        return;
      }
      child.visitChildren(look);
    }

    e.visitChildren(look);
    return found;
  }

  Element? hit;
  void visit(Element e) {
    if (hit != null) return;
    if (e.widget is InkWell && shows(e)) {
      hit = e;
      return;
    }
    e.visitChildren(visit);
  }

  root.visitChildElements(visit);
  return globalRectOf(hit);
}

/// Where the words card goes: under the hole when it fits, else above it,
/// else on whichever side has more room - always inside [screen] minus
/// [safe] and a [margin], so it never covers the hole when there is room
/// and never leaves the screen.
Offset placeSpotlightCard({
  required Rect hole,
  required Size screen,
  required Size card,
  EdgeInsets safe = EdgeInsets.zero,
  double gap = 16,
  double margin = 12,
}) {
  final x = ((screen.width - card.width) / 2).clamp(0.0, screen.width);
  final minY = safe.top + margin;
  final maxY = math.max(
    minY,
    screen.height - safe.bottom - margin - card.height,
  );
  final below = hole.bottom + gap;
  if (below + card.height <= screen.height - safe.bottom - margin) {
    return Offset(x, math.max(below, minY));
  }
  final above = hole.top - gap - card.height;
  if (above >= minY) return Offset(x, above);
  final roomBelow = screen.height - hole.bottom;
  final roomAbove = hole.top;
  final y = roomBelow >= roomAbove ? below : above;
  return Offset(x, y.clamp(minY, maxY));
}

/// Spotlights on screen; [dismiss] takes them away at once.
class TourSpotlights {
  TourSpotlights._();

  final _done = Completer<void>();
  OverlayEntry? _entry;

  /// Completes when the last step is passed, or on [dismiss].
  Future<void> get done => _done.future;

  bool get isShowing => _entry != null;

  void dismiss() {
    final entry = _entry;
    _entry = null;
    if (entry != null) {
      entry.remove();
      entry.dispose();
    }
    if (!_done.isCompleted) _done.complete();
  }
}

/// Shows [spots] one after another over the screen: the screen dims, a
/// rounded hole shows the real button, a card says what it is. A tap
/// anywhere moves on. A spot whose target is not on screen is left out (and
/// not counted in "1 of 2").
TourSpotlights showTourSpotlights(
  BuildContext context,
  List<TourSpot> spots, {
  RequestSpeaker? speaker,
}) {
  final shown = TourSpotlights._();
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) {
    shown.dismiss();
    return shown;
  }
  // Scroll the targets into view first (a replay may find Home scrolled).
  for (final spot in spots) {
    final reveal = spot.reveal?.call();
    if (reveal != null && reveal.mounted) {
      final rect = globalRectOf(reveal);
      final screen = MediaQuery.sizeOf(context);
      if (rect != null &&
          (rect.top < 0 || rect.bottom > screen.height) &&
          Scrollable.maybeOf(reveal) != null) {
        Scrollable.ensureVisible(reveal, alignment: 0.2);
      }
    }
  }
  final available = [
    for (final spot in spots)
      if (spot.target() != null) spot,
  ];
  if (available.isEmpty) {
    shown.dismiss();
    return shown;
  }
  final entry = OverlayEntry(
    builder: (_) => TourSpotlightLayer(
      spots: available,
      speaker: speaker,
      onFinished: shown.dismiss,
    ),
  );
  shown._entry = entry;
  overlay.insert(entry);
  return shown;
}

/// The dimmed screen with a hole and the words card, one step at a time.
class TourSpotlightLayer extends StatefulWidget {
  const TourSpotlightLayer({
    super.key,
    required this.spots,
    required this.onFinished,
    this.speaker,
  });

  final List<TourSpot> spots;
  final VoidCallback onFinished;
  final RequestSpeaker? speaker;

  @override
  State<TourSpotlightLayer> createState() => _TourSpotlightLayerState();
}

class _TourSpotlightLayerState extends State<TourSpotlightLayer>
    with WidgetsBindingObserver {
  int _step = 0;
  bool _finished = false;

  /// Where the current step's target is; null until measured. Measured
  /// after layout, never while building (the screen under it may still be
  /// changing then).
  Rect? _target;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _measureSoon();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeMetrics() => _measureSoon();

  void _measureSoon() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _finished) return;
      final rect = widget.spots[_step].target();
      if (rect == null) {
        // Gone since it was counted (the screen changed): move on.
        _next();
        return;
      }
      if (rect != _target) setState(() => _target = rect);
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  void _next() {
    if (_finished) return;
    if (_step >= widget.spots.length - 1) {
      _finished = true;
      widget.onFinished();
      return;
    }
    setState(() {
      _step++;
      _target = null;
    });
    _measureSoon();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final spot = widget.spots[_step];
    final target = _target;
    if (target == null) {
      // One frame while the next target is measured: dimmed, no words.
      return const SizedBox.expand(
        child: AbsorbPointer(
          child: CustomPaint(painter: SpotlightPainter(hole: Rect.zero)),
        ),
      );
    }
    final hole = target.inflate(8);
    final total = widget.spots.length;
    final last = _step == total - 1;
    final media = MediaQuery.of(context);
    return Material(
      type: MaterialType.transparency,
      child: GestureDetector(
        key: const Key('tour-spotlight'),
        behavior: HitTestBehavior.opaque,
        onTap: _next,
        child: Stack(
          children: [
            Positioned.fill(
              child: CustomPaint(
                painter: SpotlightPainter(hole: hole, radius: spot.radius),
              ),
            ),
            Positioned.fill(
              child: CustomSingleChildLayout(
                delegate: _CardPlacement(hole: hole, safe: media.padding),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    maxWidth: math.min(420, media.size.width - 40),
                  ),
                  child: _SpotCard(
                    key: ValueKey('tour-spot-card-$_step'),
                    counter: l10n.tourStepOf(_step + 1, total),
                    title: spot.title,
                    line: spot.line,
                    button: last ? l10n.tourDone : l10n.tourNext,
                    onNext: _next,
                    speaker: widget.speaker,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CardPlacement extends SingleChildLayoutDelegate {
  _CardPlacement({required this.hole, required this.safe});

  final Rect hole;
  final EdgeInsets safe;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      constraints.loosen();

  @override
  Offset getPositionForChild(Size size, Size childSize) =>
      placeSpotlightCard(hole: hole, screen: size, card: childSize, safe: safe);

  @override
  bool shouldRelayout(_CardPlacement oldDelegate) =>
      oldDelegate.hole != hole || oldDelegate.safe != safe;
}

/// Dims everything but a rounded hole.
class SpotlightPainter extends CustomPainter {
  const SpotlightPainter({required this.hole, this.radius = 24});

  final Rect hole;
  final double radius;

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..fillType = PathFillType.evenOdd
      ..addRect(Offset.zero & size)
      ..addRRect(RRect.fromRectAndRadius(hole, Radius.circular(radius)));
    canvas.drawPath(path, Paint()..color = spotlightScrim);
  }

  @override
  bool shouldRepaint(SpotlightPainter oldDelegate) =>
      oldDelegate.hole != hole || oldDelegate.radius != radius;
}

class _SpotCard extends StatelessWidget {
  const _SpotCard({
    super.key,
    required this.counter,
    required this.title,
    required this.line,
    required this.button,
    required this.onNext,
    this.speaker,
  });

  final String counter;
  final String title;
  final String line;
  final String button;
  final VoidCallback onNext;
  final RequestSpeaker? speaker;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: AppColors.paper,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              counter,
              key: const Key('tour-spot-counter'),
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: AppColors.muted,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              title,
              style: const TextStyle(
                fontSize: 22,
                height: 28 / 22,
                fontWeight: FontWeight.w800,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              line,
              style: const TextStyle(
                fontSize: 17,
                height: 24 / 17,
                color: _lineText,
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                RequestListenButton(
                  key: ValueKey('tour-spot-listen-$title'),
                  text: speechText([title, line]),
                  speaker: speaker,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _BigButton(
                    key: const Key('tour-spot-next'),
                    label: button,
                    onTap: onNext,
                    height: 52,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
