/// The pieces of "ask several businesses" that staff and customers share:
/// dates in the shop's clock, what an open ask says on a request card, the
/// question dialog, the Closed section and the counters
/// (docs/ASK_BUSINESSES.md §8). Words only through `AppLocalizations`; the
/// rules are in `package_asks.dart`.
library;

import 'package:flutter/material.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../services/eastern_clock.dart' show easternWallAsLocal;
import '../services/package_asks.dart';
import '../services/package_request_compare.dart' show requestWindowShortText;
import '../services/package_requests.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'customer_language_tag.dart';
import 'package_request_widgets.dart';

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

/// "Fri, Dec 4, 6:00 PM" / "vendredi 4 déc., 18:00" in the shop's clock, so a
/// deadline reads the same for the customer, the business and the server
/// whatever zone the phone is in.
String askMomentText(DateTime instant, String locale) {
  final wall = easternWallAsLocal(instant);
  return '${displayDeadlineDay(wall, locale)}, ${displayTime(wall, locale)}';
}

/// What a company is called on the customer's page: "A company" while it only
/// asked something and its name is kept back (docs/HIDE_BUSINESS_NAMES.md).
String askOfferName(AppLocalizations l10n, AskOffer offer) =>
    offer.anonymous ? l10n.hbnCompany : offer.businessName;

/// "You can choose until Wed, Nov 4." A short French month ends in a period
/// of its own ("4 nov."), so the sentence never shows two.
String askChooseUntilText(
  AppLocalizations l10n,
  DateTime endsAt,
  String locale,
) {
  final text = l10n.hbnChooseUntil(askDayText(endsAt, locale));
  return text.endsWith('..') ? text.substring(0, text.length - 1) : text;
}

/// "This price is for the packages only, not the car.", '' when the company
/// was asked for everything.
String askLeftOutText(AppLocalizations l10n, AskOffer offer) =>
    switch (offer.leftOut) {
      'cars' => l10n.hbnLeftCars,
      'packages' => l10n.hbnLeftPackages,
      _ => '',
    };

/// "Fri, Dec 4" in the shop's clock.
String askDayText(DateTime instant, String locale) =>
    displayDeadlineDay(easternWallAsLocal(instant), locale);

/// "Sat, Dec 5, 10 AM-12 PM" for a day key and a `"HH:MM-HH:MM"` window.
String askDayWindowText(
  AppLocalizations l10n,
  String day,
  String window,
  String locale,
) {
  final dayText = requestDayText(day, locale);
  final parts = window.split('-');
  final windowText = parts.length == 2
      ? requestWindowShortText(parts[0], parts[1], l10n.localeName)
      : null;
  return windowText == null ? dayText : l10n.prqDayWindow(dayText, windowText);
}

/// "2nd lowest of 3": the sentence of a business's rank after an ask closed.
String askRankText(AppLocalizations l10n, RequestAskRank rank) =>
    l10n.askRankSentence(
      switch (rank.position) {
        1 => 'first',
        2 => 'second',
        3 => 'third',
        _ => 'other',
      },
      rank.position,
      rank.of,
    );

/// The outcome of a closed ask for the business, in words.
String askOutcomeLabel(AppLocalizations l10n, AskOutcome outcome) =>
    switch (outcome) {
      AskOutcome.lost => l10n.askOutcomeLost,
      AskOutcome.noChoice => l10n.askOutcomeNoChoice,
      AskOutcome.noAnswer => l10n.askOutcomeNoAnswer,
    };

// ---------------------------------------------------------------------------
// A request that is open to several businesses.
// ---------------------------------------------------------------------------

/// What a request card and the estimate screen say about an ask the customer
/// has not decided: how many were asked, the deadline, the area (never the
/// street) and why there is no name or number.
class AskOpenBlock extends StatelessWidget {
  const AskOpenBlock({
    super.key,
    required this.request,
    this.showArea = true,
    this.simple = false,
  });

  final PackageRequest request;

  /// The estimate screen shows the area in its own line.
  final bool showArea;

  /// docs/BUSINESS_REQUEST_SIMPLE.md: the estimate screen's info box. Icon
  /// chips only ("3 companies", "Name after they choose"); the answer-by
  /// time is the header's badge.
  final bool simple;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final ask = request.ask;
    if (ask == null) return const SizedBox.shrink();
    final answerBy = ask.answerBy;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            RequestBadge(
              key: const Key('ask-open-to'),
              icon: Icons.groups_outlined,
              // One company alone is asked: never "1 businesses", and it is
              // not told that it is alone (docs/HIDE_BUSINESS_NAMES.md).
              // Laawol collects the prices: no company count either.
              label: ask.count == 1 || request.isHandled
                  ? l10n.hbnPriceRequest
                  : simple
                  ? l10n.brsCompanies(ask.count)
                  : l10n.askOpenTo(ask.count),
            ),
            if (askListPriceSent(request))
              RequestBadge(
                key: const Key('ask-list-price-pill'),
                icon: Icons.sell_outlined,
                label: l10n.askListPriceSent,
                color: AppColors.sage,
              ),
            if (request.customerLanguage.isNotEmpty)
              CustomerLanguageTag(language: request.customerLanguage),
            if (simple)
              RequestBadge(
                key: const Key('ask-lock-line'),
                icon: Icons.lock_outline,
                label: l10n.brsNameAfterChoose,
                color: AppColors.muted,
              ),
          ],
        ),
        if (showArea && ask.areaLabel.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              ask.areaLabel,
              key: const Key('ask-area'),
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.ink,
              ),
            ),
          ),
        if (!simple && askShowsAnswerBy(request) && answerBy != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(
              l10n.askAnswerBy(askMomentText(answerBy, locale)),
              key: const Key('ask-answer-by'),
              style: const TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w700,
                color: AppColors.warn,
              ),
            ),
          ),
        if (!simple)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(top: 2),
                  child: Icon(
                    Icons.lock_outline,
                    size: 13,
                    color: AppColors.muted,
                  ),
                ),
                const SizedBox(width: 4),
                Expanded(
                  child: Text(
                    l10n.askLockLine,
                    key: const Key('ask-lock-line'),
                    style: const TextStyle(
                      fontSize: 12.5,
                      height: 1.3,
                      color: AppColors.muted,
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// "Your list price was sent for you", what was sent and "Change my price".
class AskListPriceBlock extends StatelessWidget {
  const AskListPriceBlock({
    super.key,
    required this.request,
    this.onChange,
    this.busy = false,
  });

  final PackageRequest request;

  /// Opens the price to lower it; null hides the button.
  final VoidCallback? onChange;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = dateLocaleOf(context);
    final ends = request.ask?.endsAtMs == null
        ? null
        : DateTime.fromMillisecondsSinceEpoch(request.ask!.endsAtMs!);
    final total = request.totalCents;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (total != null)
          Text(
            '${l10n.askTotalSent} ${formatRequestCents(total)}',
            key: const Key('ask-total-sent'),
            style: const TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w700,
              color: AppColors.cobaltDeep,
            ),
          ),
        // "You can still send a lower one" is untrue once a handled price
        // is final (docs/LAAWOL_HANDLES.md §2 Finality).
        if (ends != null && !(request.handling?.isFinal ?? false))
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text(
              // A price the business sent itself has no "Nothing to do".
              askListPriceSent(request)
                  ? l10n.askListPriceHint(askDayText(ends, locale))
                  : l10n.askPriceHeldUntil(askDayText(ends, locale)),
              key: const Key('ask-list-price-hint'),
              style: const TextStyle(
                fontSize: 12.5,
                height: 1.3,
                color: AppColors.muted,
              ),
            ),
          ),
        if (onChange != null)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              key: const Key('ask-change-price'),
              onPressed: busy ? null : onChange,
              child: Text(l10n.askChangeMyPrice),
            ),
          ),
      ],
    );
  }
}

/// "The customer chose you", on an Expected card.
class AskChosenPill extends StatelessWidget {
  const AskChosenPill({super.key});

  @override
  Widget build(BuildContext context) => RequestBadge(
    key: const Key('ask-chosen-pill'),
    icon: Icons.check_circle_outline,
    label: AppLocalizations.of(context)!.askChosenPill,
    color: AppColors.sage,
  );
}

/// The questions asked of the customer and what they answered.
class AskQuestionsBlock extends StatelessWidget {
  const AskQuestionsBlock({
    super.key,
    required this.questions,
    this.languageCode = 'en',
  });

  final List<RequestAskQuestion> questions;
  final String languageCode;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (questions.isEmpty) return const SizedBox.shrink();
    return Column(
      key: const Key('ask-questions'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        RequestSectionTitle(l10n.askQuestionsTitle),
        for (final q in questions)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: RequestCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    q.textFor(languageCode),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    q.answer.isNotEmpty
                        ? l10n.askQuestionAnswer(q.answer)
                        : q.answered
                        ? l10n.rfxCustomerSentPhoto
                        : l10n.askQuestionWaiting,
                    key: Key('ask-question-state:${q.id}'),
                    style: TextStyle(
                      fontSize: 13,
                      color: q.answered
                          ? AppColors.cobaltDeep
                          : AppColors.muted,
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

/// The questions asked about one item, on its line of the price form
/// (docs/REQUEST_FIXES.md §1): what was asked, the answer, the photo.
class ItemQuestionLines extends StatelessWidget {
  const ItemQuestionLines({
    super.key,
    required this.questions,
    this.languageCode = 'en',
  });

  final List<RequestAskQuestion> questions;
  final String languageCode;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    const small = TextStyle(fontSize: 13, height: 1.3, color: AppColors.muted);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final q in questions)
          Container(
            key: Key('item-question:${q.id}'),
            width: double.infinity,
            margin: const EdgeInsets.only(top: AppSpacing.sm),
            padding: const EdgeInsets.all(AppSpacing.sm),
            decoration: BoxDecoration(
              color: AppColors.paper,
              borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
              border: Border.all(color: AppColors.rule),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.rfxYouAsked(q.textFor(languageCode)),
                  style: const TextStyle(
                    fontSize: 14,
                    height: 1.3,
                    color: AppColors.ink,
                  ),
                ),
                if (q.answer.isNotEmpty)
                  Text(l10n.rfxCustomerAnswered(q.answer), style: small),
                if (q.photoAtMs != null)
                  Text(l10n.rfxCustomerSentPhoto, style: small),
                if (!q.answered) Text(l10n.rfxNoAnswerYet, style: small),
              ],
            ),
          ),
      ],
    );
  }
}

/// What "Ask about this item" sends: the ready questions ticked and the
/// business's own words.
class ItemQuestionDraft {
  const ItemQuestionDraft({required this.asks, this.text = ''});

  final Set<String> asks;
  final String text;
}

/// Null when the draft can be sent; else the server's code.
String? itemQuestionProblem(ItemQuestionDraft draft) {
  final words = draft.text.trim();
  if (draft.asks.isEmpty && words.isEmpty) return 'question_required';
  if (words.length > askQuestionMax) return 'text_too_long';
  if (askTextHasContact(words)) return 'ask_no_contact';
  return null;
}

/// "Ask about this item": ready questions to tap, optional words. Answers
/// the draft, or null when dismissed.
Future<ItemQuestionDraft?> askAboutRequestItem(
  BuildContext context, {
  required String itemName,
}) => showDialog<ItemQuestionDraft>(
  context: context,
  builder: (_) => _ItemQuestionDialog(itemName: itemName),
);

class _ItemQuestionDialog extends StatefulWidget {
  const _ItemQuestionDialog({required this.itemName});

  final String itemName;

  @override
  State<_ItemQuestionDialog> createState() => _ItemQuestionDialogState();
}

class _ItemQuestionDialogState extends State<_ItemQuestionDialog> {
  final _controller = TextEditingController();
  Set<String> _asks = {};
  String _error = '';

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _send() {
    final l10n = AppLocalizations.of(context)!;
    final draft = ItemQuestionDraft(asks: _asks, text: _controller.text);
    final problem = itemQuestionProblem(draft);
    if (problem != null) {
      setState(
        () => _error = problem == 'question_required'
            ? l10n.rfxErrChooseQuestion
            : requestReasonText(l10n, problem) ?? l10n.prqErrGeneric,
      );
      return;
    }
    Navigator.of(context).pop(draft);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    String label(String code) => switch (code) {
      'what' => l10n.rfxAskWhat,
      'photo' => l10n.rfxAskPhoto,
      'count' => l10n.rfxAskCount,
      _ => l10n.rfxAskSize,
    };
    return AlertDialog(
      title: Text(l10n.rfxAskAboutItem),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.itemName,
              style: const TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.rfxQuestionLede,
              style: const TextStyle(fontSize: 14, color: AppColors.ink),
            ),
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.xs,
              children: [
                for (final code in requestQuestionAsks)
                  FilterChip(
                    key: Key('item-question-ask:$code'),
                    label: Text(label(code)),
                    selected: _asks.contains(code),
                    onSelected: (on) => setState(() {
                      _asks = {..._asks};
                      on ? _asks.add(code) : _asks.remove(code);
                      _error = '';
                    }),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            TextField(
              key: const Key('item-question-field'),
              controller: _controller,
              maxLength: askQuestionMax,
              minLines: 1,
              maxLines: 3,
              textCapitalization: TextCapitalization.sentences,
              onChanged: (_) {
                if (_error.isNotEmpty) setState(() => _error = '');
              },
              decoration: InputDecoration(
                labelText: l10n.rfxOwnWords,
                counterText: '',
                errorText: _error.isEmpty ? null : _error,
                errorMaxLines: 3,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              l10n.rfxQuestionHint,
              style: const TextStyle(
                fontSize: 13,
                height: 1.3,
                color: AppColors.muted,
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.cancel),
        ),
        FilledButton(
          key: const Key('item-question-send'),
          onPressed: _send,
          child: Text(l10n.rfxSendQuestion),
        ),
      ],
    );
  }
}

/// Asks for the text of a question to the customer. Answers the text, or
/// null when dismissed. Checks the length and that it carries no contact
/// detail before it closes.
Future<String?> askCustomerQuestion(BuildContext context) => showDialog<String>(
  context: context,
  builder: (_) => const _QuestionDialog(),
);

class _QuestionDialog extends StatefulWidget {
  const _QuestionDialog();

  @override
  State<_QuestionDialog> createState() => _QuestionDialogState();
}

class _QuestionDialogState extends State<_QuestionDialog> {
  final _controller = TextEditingController();
  String _error = '';

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _send() {
    final l10n = AppLocalizations.of(context)!;
    final problem = askQuestionProblem(_controller.text);
    if (problem != null) {
      setState(
        () => _error = requestReasonText(l10n, problem) ?? l10n.prqErrGeneric,
      );
      return;
    }
    Navigator.of(context).pop(_controller.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return AlertDialog(
      title: Text(l10n.askQuestionTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.askAskQuestionNote,
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            key: const Key('ask-question-field'),
            controller: _controller,
            autofocus: true,
            maxLength: askQuestionMax,
            minLines: 2,
            maxLines: 4,
            textCapitalization: TextCapitalization.sentences,
            onChanged: (_) {
              if (_error.isNotEmpty) setState(() => _error = '');
            },
            decoration: InputDecoration(
              labelText: l10n.askQuestionHint,
              errorText: _error.isEmpty ? null : _error,
              errorMaxLines: 3,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.cancel),
        ),
        FilledButton(
          key: const Key('ask-question-send'),
          onPressed: _send,
          child: Text(l10n.askQuestionSend),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Closed asks and the counters.
// ---------------------------------------------------------------------------

/// One ask that ended for the business: what happened, what it sent and
/// where its price ranked.
class AskOutcomeCard extends StatelessWidget {
  const AskOutcomeCard({super.key, required this.request, this.onTap});

  final PackageRequest request;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final ask = request.ask;
    final outcome = ask == null ? null : askOutcomeOf(ask.state);
    final sent = askPriceSent(request);
    final rank = ask?.rank;
    final noAnswer = outcome == AskOutcome.noAnswer;
    final card = RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            [
              requestPiecesSummary(l10n, countRequestPieces(request)),
              if (request.destinationCountryName.isNotEmpty)
                localizedCountryNameById(
                  request.destinationCountryId,
                  request.destinationCountryName,
                  Localizations.localeOf(context),
                ),
              request.code,
            ].where((s) => s.isNotEmpty).join(' · '),
            style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
          ),
          if (outcome != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                askOutcomeLabel(l10n, outcome),
                key: Key('ask-outcome:${request.id}'),
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: noAnswer ? AppColors.errorRed : AppColors.ink,
                ),
              ),
            ),
          if (!noAnswer && sent != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                [
                  l10n.askYourPrice(formatRequestCents(sent)),
                  if (outcome == AskOutcome.lost) l10n.askNothingToDo,
                ].join(' '),
                key: Key('ask-outcome-price:${request.id}'),
                style: const TextStyle(fontSize: 13, color: AppColors.ink),
              ),
            ),
          if (rank != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                askRankText(l10n, rank),
                key: Key('ask-outcome-rank:${request.id}'),
                style: const TextStyle(fontSize: 13, color: AppColors.muted),
              ),
            ),
        ],
      ),
    );
    if (onTap == null) return card;
    return PressableScale(scale: 0.985, onTap: onTap, child: card);
  }
}

/// The three counters of a business's asks, and a nudge when it is slow.
class AskStatsStrip extends StatelessWidget {
  const AskStatsStrip({super.key, required this.stats, required this.monthKey});

  final AskStats stats;
  final String monthKey;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final rate = stats.answerRate(monthKey);
    Widget tile(String key, String value, String label) => Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.sm,
          vertical: AppSpacing.sm,
        ),
        decoration: BoxDecoration(
          color: AppColors.parchment,
          borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
          border: Border.all(color: AppColors.rule),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              value,
              key: Key(key),
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w700,
                color: AppColors.cobaltDeep,
              ),
            ),
            Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 11.5, color: AppColors.muted),
            ),
          ],
        ),
      ),
    );
    return Column(
      key: const Key('ask-stats'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            tile(
              'ask-stat-sent',
              '${stats.pricedIn(monthKey)}',
              l10n.askStatSent,
            ),
            const SizedBox(width: AppSpacing.sm),
            tile(
              'ask-stat-chosen',
              '${stats.wonIn(monthKey)}',
              l10n.askStatChosen,
            ),
            const SizedBox(width: AppSpacing.sm),
            tile(
              'ask-stat-rate',
              rate == null ? '—' : l10n.askStatRateValue((rate * 100).round()),
              l10n.askStatRate,
            ),
          ],
        ),
        if (stats.isSlow)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.sm),
            child: RequestBanner(
              key: const Key('ask-stats-slow'),
              text: l10n.askStatsSlow,
              icon: Icons.schedule,
              color: AppColors.warn,
            ),
          ),
      ],
    );
  }
}

/// The Closed list: the asks that ended for the business, newest first.
class AskOutcomesList extends StatelessWidget {
  const AskOutcomesList({
    super.key,
    required this.outcomes,
    required this.onOpen,
    this.focusId = '',
  });

  final List<PackageRequest> outcomes;
  final ValueChanged<PackageRequest> onOpen;

  /// A request a notification is about: marked in the list.
  final String focusId;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    if (outcomes.isEmpty) {
      return ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Text(
            l10n.askClosedTitle(0),
            key: const Key('ask-closed-empty'),
            style: const TextStyle(color: AppColors.muted),
          ),
        ],
      );
    }
    return ListView.builder(
      key: const Key('ask-closed-list'),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        48,
      ),
      itemCount: outcomes.length,
      itemBuilder: (context, i) => AskOutcomeCard(
        key: ValueKey('ask-outcome-card:${outcomes[i].id}'),
        request: outcomes[i],
        onTap: () => onOpen(outcomes[i]),
      ),
    );
  }
}
