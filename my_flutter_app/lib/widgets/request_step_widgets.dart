/// The one-question screens of "Send a package" (app 1.0.51,
/// docs/designs/send-one-question/BUILD.md): what is being sent, how it gets
/// to the company, and where they pick it up; since 1.0.52
/// (docs/designs/send-last-screens/BUILD.md) also who gets the request, the
/// day, and the people with Send. Each is one screen with a back
/// button, "Step N of M", Listen, a big question, one short line, the
/// choices, a bottom bar and the WhatsApp help line. Most customers do not
/// read well: pictures first, few words.
library;

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/app_analytics.dart';
import '../services/package_form_clarity.dart';
import '../services/package_requests.dart';
import '../services/request_speech.dart';
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import 'package_form_clarity_widgets.dart';
import 'package_request_compare_widgets.dart';
import 'page_video.dart';
import 'request_listen_button.dart';
import 'ship_mode_widgets.dart';

/// Opens a link outside the app (WhatsApp).
typedef RequestLinkOpener = Future<bool> Function(Uri uri);

Future<bool> _openOutside(Uri uri) =>
    launchUrl(uri, mode: LaunchMode.externalApplication);

/// One question screen: the top row (back, step, Listen), the question and
/// its line, [children] in a scrolling list, then [bottom] and the help line
/// pinned under it.
class RequestStepPage extends StatelessWidget {
  const RequestStepPage({
    super.key,
    required this.progress,
    required this.title,
    required this.line,
    required this.speech,
    required this.onBack,
    required this.children,
    this.progressFraction,
    this.bottom,
    this.scrollController,
    this.speaker,
    this.openLink,
    this.helpStep = '',
    this.videoPageId,
  });

  final RequestProgress progress;

  /// How far the bar is filled when it is not [progress]'s own (the pickup
  /// address sits half a step past the handoff).
  final double? progressFraction;
  final String title;
  final String line;

  /// What Listen reads: the question and the choices.
  final String speech;
  final VoidCallback onBack;
  final List<Widget> children;
  final Widget? bottom;
  final ScrollController? scrollController;
  final RequestSpeaker? speaker;
  final RequestLinkOpener? openLink;

  /// Which screen asked for help (analytics; fixed words).
  final String helpStep;

  /// The page video of this screen (docs/PAGE_VIDEOS.md): the "Watch how"
  /// pill above the question, and the clip on the first visit.
  final String? videoPageId;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    return ColoredBox(
      color: AppColors.paper,
      child: Column(
        children: [
          SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Row(
                children: [
                  Tooltip(
                    message: l10n.back,
                    child: Material(
                      color: AppColors.paper,
                      shape: const CircleBorder(
                        side: BorderSide(color: AppColors.rule),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        key: const Key('request-step-back'),
                        onTap: onBack,
                        child: const SizedBox(
                          width: 44,
                          height: 44,
                          child: Icon(
                            Icons.arrow_back_ios_new,
                            size: 18,
                            color: AppColors.ink,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: RequestProgressBar(
                      progress: progress,
                      fraction: progressFraction,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  RequestListenButton(text: speech, speaker: speaker),
                ],
              ),
            ),
          ),
          Expanded(
            child: ListView(
              key: const Key('request-form'),
              controller: scrollController,
              padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
              children: [
                if (videoPageId case final id?)
                  PageVideoButton(
                    pageId: id,
                    padding: const EdgeInsets.only(bottom: 16),
                  ),
                Semantics(
                  header: true,
                  child: Text(
                    title,
                    key: const Key('request-step-title'),
                    style: const TextStyle(
                      fontSize: 26,
                      height: 1.2,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.4,
                      color: AppColors.ink,
                    ),
                  ),
                ),
                if (line.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    line,
                    key: const Key('request-step-line'),
                    style: const TextStyle(
                      fontSize: 16,
                      height: 1.4,
                      color: AppColors.muted,
                    ),
                  ),
                ],
                const SizedBox(height: 20),
                ...children,
              ],
            ),
          ),
          if (bottom != null)
            Container(
              decoration: const BoxDecoration(
                color: AppColors.paper,
                border: Border(top: BorderSide(color: AppColors.hairline)),
              ),
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
              child: bottom,
            ),
          RequestHelpLine(openLink: openLink, step: helpStep),
          SizedBox(height: bottomInset > 0 ? bottomInset : 12),
        ],
      ),
    );
  }
}

/// "Need help? Message us on WhatsApp": Laawol's own WhatsApp chat.
class RequestHelpLine extends StatelessWidget {
  const RequestHelpLine({super.key, this.openLink, this.step = ''});

  final RequestLinkOpener? openLink;
  final String step;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 6, 20, 0),
      child: TextButton.icon(
        key: const Key('request-help-whatsapp'),
        style: TextButton.styleFrom(
          minimumSize: const Size.fromHeight(44),
          foregroundColor: const Color(0xFF0B5A0E),
        ),
        onPressed: () {
          AppAnalytics.capture(AnalyticsEvent.requestHelpTapped, {
            'step': step,
          });
          (openLink ?? _openOutside)(requestHelpUri);
        },
        icon: const Icon(
          Icons.chat_bubble_outline,
          size: 20,
          color: AppColors.sage,
        ),
        label: Text(
          l10n.sqsHelpWhatsApp,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        ),
      ),
    );
  }
}

/// One kind of thing on "What are you sending?": a big picture with its
/// name; a tap adds one. Once picked it shows "− count +" (minus to 0 takes
/// it off).
class RequestItemTile extends StatelessWidget {
  const RequestItemTile({
    super.key,
    required this.label,
    required this.picture,
    required this.quantity,
    required this.onChanged,
    required this.addKey,
    required this.keyPrefix,
    this.note,
    this.max = requestMaxQuantity,
  });

  final String label;
  final String? note;
  final Widget picture;
  final int quantity;
  final ValueChanged<int> onChanged;

  /// The key of the tap-to-add surface.
  final Key addKey;

  /// The stepper's keys: `$keyPrefix:minus`, `:qty`, `:plus`.
  final String keyPrefix;
  final int max;

  @override
  Widget build(BuildContext context) {
    final picked = quantity > 0;
    final canAdd = quantity < max;
    final radius = BorderRadius.circular(AppSpacing.radiusMd);
    return Material(
      color: picked ? AppColors.mist : AppColors.paper,
      shape: RoundedRectangleBorder(
        borderRadius: radius,
        side: BorderSide(
          color: picked ? AppColors.cobalt : AppColors.rule,
          width: picked ? 2 : 1,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Semantics(
              button: true,
              label: picked ? '$label, $quantity' : label,
              child: ExcludeSemantics(
                child: InkWell(
                  key: addKey,
                  onTap: canAdd ? () => onChanged(quantity + 1) : null,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(8, 12, 8, 8),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        picture,
                        const SizedBox(height: 6),
                        Text(
                          label,
                          textAlign: TextAlign.center,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 17,
                            height: 1.2,
                            fontWeight: FontWeight.w700,
                            color: AppColors.ink,
                          ),
                        ),
                        if (note != null && note!.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Text(
                              note!,
                              textAlign: TextAlign.center,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                height: 1.25,
                                color: AppColors.muted,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (picked)
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
              child: RequestQuantityStepper(
                keyPrefix: keyPrefix,
                quantity: quantity,
                onChanged: onChanged,
                max: max,
                large: true,
              ),
            ),
        ],
      ),
    );
  }
}

/// The tiles two by two, each row as tall as its tallest tile.
class RequestItemGrid extends StatelessWidget {
  const RequestItemGrid({super.key, required this.tiles});

  final List<Widget> tiles;

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < tiles.length; i += 2) {
      if (i > 0) rows.add(const SizedBox(height: AppSpacing.md));
      rows.add(
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 144),
                  child: tiles[i],
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: i + 1 < tiles.length
                    ? ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 144),
                        child: tiles[i + 1],
                      )
                    : const SizedBox.shrink(),
              ),
            ],
          ),
        ),
      );
    }
    return Column(
      key: const Key('request-item-grid'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: rows,
    );
  }
}

/// "How does it get to the company?": a photo button for each way somebody
/// here offers; a way nobody offers is not shown at all (customers tapped
/// the grayed one again and again, 12/22). One tap answers and moves on.
class RequestHandoffQuestion extends StatelessWidget {
  const RequestHandoffQuestion({
    super.key,
    required this.dropOff,
    required this.pickup,
    required this.chosen,
    required this.onTap,
  });

  /// Somebody here takes it at their office / comes to get it.
  final bool dropOff;
  final bool pickup;

  /// [requestHandoffBringIn], [requestHandoffCollect] or ''.
  final String chosen;
  final ValueChanged<String> onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final shown = handoffChoicesShown(dropOff: dropOff, pickup: pickup);
    if (shown.isEmpty) {
      return Text(
        l10n.prqUnavailableNote,
        key: const Key('request-no-handoff'),
        style: const TextStyle(fontSize: 16, color: AppColors.muted),
      );
    }
    return Column(
      key: const Key('request-handoff'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final way in shown) ...[
          if (way != shown.first) const SizedBox(height: AppSpacing.lg),
          RequestPhotoButton(
            inkKey: Key(
              way == requestHandoffCollect
                  ? 'request-collect'
                  : 'request-bring-in',
            ),
            tickKey: Key('request-handoff-tick:$way'),
            asset: way == requestHandoffCollect
                ? 'assets/images/handoff-pickup.jpg'
                : 'assets/images/handoff-dropoff.jpg',
            alignment: way == requestHandoffCollect
                ? const Alignment(0.24, 0)
                : const Alignment(0, -0.1),
            aspectRatio: 350 / 170,
            word: way == requestHandoffCollect
                ? l10n.sqsPickupTitle
                : l10n.sqsDropOffTitle,
            hint: way == requestHandoffCollect
                ? l10n.sqsPickupNote
                : l10n.sqsDropOffNote,
            chosen: chosen == way,
            onTap: () => onTap(way),
          ),
        ],
        if (dropOff && !pickup) ...[
          const SizedBox(height: AppSpacing.lg),
          Container(
            key: const Key('request-no-pickup-note'),
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              color: AppColors.cream,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(
                  Icons.info_outline,
                  size: 20,
                  color: AppColors.muted,
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Text(
                    l10n.sqsNoPickupHere,
                    style: const TextStyle(
                      fontSize: 16,
                      height: 1.4,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}
