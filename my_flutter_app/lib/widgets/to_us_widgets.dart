import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../l10n/app_localizations.dart';
import '../services/to_us_route.dart';
import '../services/package_requests.dart'
    show RequestWeekHours, requestWeekdays;
import '../theme/app_colors.dart';
import '../theme/app_spacing.dart';
import '../utils/date_display.dart';
import 'app_snackbars.dart';
import 'package_request_widgets.dart';

/// Guinea -> USA by air (docs/GUINEA_TO_USA.md): the pieces the form, "Request
/// sent" and the request's page share.

/// Opens a link: true when something took it.
typedef ToUsLinkOpener = Future<bool> Function(String url);

Future<bool> openToUsLink(String url) =>
    launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);

/// Opens [url], or says that this phone could not.
Future<void> openToUsLinkOrSay(
  BuildContext context,
  String url,
  ToUsLinkOpener? opener,
) async {
  var opened = false;
  try {
    opened = await (opener ?? openToUsLink)(url);
  } catch (_) {
    opened = false;
  }
  if (!opened && context.mounted) {
    showErrorSnackBar(
      context,
      AppLocalizations.of(context)!.pkgCouldNotOpenApp,
    );
  }
}

/// "GN" as the phone's own flag.
String toUsFlag(String code) => String.fromCharCodes([
  for (final unit in code.toUpperCase().codeUnits) unit - 0x41 + 0x1F1E6,
]);

class ToUsFlag extends StatelessWidget {
  const ToUsFlag(this.code, {super.key, this.size = 34});

  final String code;
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Text(
      toUsFlag(code),
      softWrap: false,
      textScaler: TextScaler.noScaling,
      style: TextStyle(fontSize: size, height: 1.15),
    ),
  );
}

/// The globe turned to Africa (the Material "public" icon shows the
/// Americas, wrong beside "to Africa").
class ToUsGlobe extends StatelessWidget {
  const ToUsGlobe({super.key, this.size = 34});

  static const String africa = '\u{1F30D}';
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Text(
      africa,
      softWrap: false,
      textScaler: TextScaler.noScaling,
      style: TextStyle(fontSize: size, height: 1.15),
    ),
  );
}

/// "Mon–Fri 9:00 AM–5:00 PM": days with the same hours together, closed days
/// left out.
List<String> toUsHoursLines(RequestWeekHours? week, String locale) {
  if (week == null) return const [];
  final groups = <({int first, int last, String from, String to})>[];
  for (final (i, key) in requestWeekdays.indexed) {
    final day = week.day(key);
    if (!day.open) continue;
    final last = groups.lastOrNull;
    if (last != null &&
        last.last == i - 1 &&
        last.from == day.from &&
        last.to == day.to) {
      groups[groups.length - 1] = (
        first: last.first,
        last: i,
        from: day.from,
        to: day.to,
      );
    } else {
      groups.add((first: i, last: i, from: day.from, to: day.to));
    }
  }
  // January 5, 2026 is a Monday.
  String name(int i) => DateFormat.E(locale).format(DateTime(2026, 1, 5 + i));
  return [
    for (final g in groups)
      '${g.first == g.last ? name(g.first) : '${name(g.first)}–${name(g.last)}'}'
          ' ${requestClockText(g.from, locale)}–'
          '${requestClockText(g.to, locale)}',
  ];
}

/// A button whose words wrap instead of being cut ("Send the address on
/// WhatsApp" on a narrow phone).
class ToUsLinkButton extends StatelessWidget {
  const ToUsLinkButton({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.primary = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    const size = Size(double.infinity, 50);
    const padding = EdgeInsets.symmetric(
      horizontal: AppSpacing.lg,
      vertical: AppSpacing.md,
    );
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppSpacing.radiusSm),
    );
    final words = Text(label, textAlign: TextAlign.center);
    return primary
        ? FilledButton.icon(
            onPressed: onTap,
            icon: Icon(icon, size: 20),
            label: words,
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.cobalt,
              foregroundColor: Colors.white,
              minimumSize: size,
              padding: padding,
              shape: shape,
            ),
          )
        : OutlinedButton.icon(
            onPressed: onTap,
            icon: Icon(icon, size: 20),
            label: words,
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.cobalt,
              side: const BorderSide(color: AppColors.cobalt),
              minimumSize: size,
              padding: padding,
              shape: shape,
            ),
          );
  }
}

/// Where to bring the package in the start country: the office, its phone
/// and hours, with Maps and Call. On "Request sent" and on the request's
/// page; never while the company is still hidden.
class ToUsOfficeCard extends StatelessWidget {
  const ToUsOfficeCard({
    super.key,
    required this.title,
    required this.dropoff,
    required this.originCity,
    this.onOpenLink,
  });

  final String title;
  final ToUsDropoff dropoff;
  final String originCity;
  final ToUsLinkOpener? onOpenLink;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final maps = toUsMapsLink(dropoff.address, originCity);
    final hours = toUsHoursLines(dropoff.hours, dateLocaleOf(context));
    Widget row(IconData icon, Widget child) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 22, color: AppColors.cobalt),
          const SizedBox(width: AppSpacing.md),
          Expanded(child: child),
        ],
      ),
    );
    const plain = TextStyle(fontSize: 15, height: 1.35, color: AppColors.ink);
    return RequestCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            key: const Key('to-us-office-title'),
            style: const TextStyle(
              fontSize: 17,
              height: 1.3,
              fontWeight: FontWeight.w700,
              color: AppColors.ink,
            ),
          ),
          row(
            Icons.place_outlined,
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (dropoff.label.isNotEmpty)
                  Text(
                    dropoff.label,
                    style: plain.copyWith(fontWeight: FontWeight.w700),
                  ),
                if (dropoff.address.isNotEmpty)
                  Text(dropoff.address, style: plain),
              ],
            ),
          ),
          if (dropoff.phoneE164.isNotEmpty)
            row(Icons.phone_outlined, Text(dropoff.phoneE164, style: plain)),
          if (hours.isNotEmpty)
            row(
              Icons.schedule,
              Text(
                hours.join('\n'),
                key: const Key('to-us-office-hours'),
                style: plain,
              ),
            ),
          if (maps != null) ...[
            const SizedBox(height: AppSpacing.lg),
            ToUsLinkButton(
              key: const Key('to-us-maps'),
              icon: Icons.near_me_outlined,
              label: l10n.toUsFormMaps,
              onTap: () => openToUsLinkOrSay(context, '$maps', onOpenLink),
            ),
          ],
          if (dropoff.phoneE164.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            ToUsLinkButton(
              key: const Key('to-us-call'),
              icon: Icons.phone,
              label: l10n.toUsFormCallOffice,
              onTap: () => openToUsLinkOrSay(
                context,
                'tel:${dropoff.phoneE164}',
                onOpenLink,
              ),
            ),
          ],
        ],
      ),
    );
  }
}
