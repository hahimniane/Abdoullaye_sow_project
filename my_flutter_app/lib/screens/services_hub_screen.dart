import 'package:firebase_auth/firebase_auth.dart' show User;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../providers/app_gate_provider.dart';
import '../providers/auth_provider.dart';
import '../services/package_cars.dart' show kOneDoorCars;
import '../services/page_videos.dart' show PageVideoIds;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../widgets/customer_notification_bell.dart';
import '../widgets/first_open_tour.dart' show FirstOpenTourTargets;
import '../widgets/page_video.dart';
import 'fleet_driver_shell.dart';
import 'points_screen.dart';

/// The content of each persistent-navbar tab. Services of the same nature live
/// together: Shipping, Cars, and Activity. These are the *roots* of the tab
/// navigators in [CustomerHomeScreen] — opening any row pushes onto the same
/// (nested) navigator, so the bottom bar stays visible throughout.

String _greeting(AppLocalizations l10n) {
  final hour = DateTime.now().hour;
  if (hour < 12) return l10n.goodMorning;
  if (hour < 17) return l10n.goodAfternoon;
  return l10n.goodEvening;
}

/// A person with a real account; a guest session (anonymous) is not.
bool _isSignedInCustomer(User? user) => user != null && !user.isAnonymous;

/// Home tab — who you are, the one thing the app is for, and the way in.
///
/// This screen used to be a greeting, a sign-in slab and three rows, with the
/// bottom half of the phone left blank. The hero now carries the purpose, the
/// quick actions stay as the shortcuts they are, and the quieter rows below
/// fill the page with things a person actually reaches for.
class HomeTab extends StatelessWidget {
  const HomeTab({super.key, this.onShip});

  /// Opens the same chooser the raised Ship button opens, so the hero and the
  /// button are one action in two places rather than two similar ones.
  final VoidCallback? onShip;

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final l10n = AppLocalizations.of(context)!;
    // A guest (anonymous session) is not signed in: no points, and the
    // sign-in row is offered.
    final signedIn = _isSignedInCustomer(auth.user);
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            RiseIn(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 8, 4),
                child: Row(
                  children: [
                    Expanded(
                      child: HubGreetingHeader(
                        signedIn: auth.isAuthenticated,
                        name: auth.knownName,
                        photo: auth.profileImageUrl,
                      ),
                    ),
                    const CustomerNotificationBell(),
                  ],
                ),
              ),
            ),
            // "How this page works" (docs/PAGE_VIDEOS.md): only when a clip
            // is listed for Home.
            const PageVideoButton(
              pageId: PageVideoIds.home,
              padding: EdgeInsets.fromLTRB(20, 10, 20, 0),
            ),
            // A Fleet driver's plate and what they owe, when their business
            // lets its drivers use the rest of Laawol; nothing otherwise.
            const FleetDriverHomeCard(
              padding: EdgeInsets.fromLTRB(20, 14, 20, 0),
            ),
            // Laawol points: nothing at all unless the program is on for them.
            PointsHomeCardGate(
              uid: auth.user?.uid,
              isAnonymous: auth.user?.isAnonymous ?? true,
            ),
            RiseIn(
              index: 1,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 18, 20, 0),
                // The first-open tour's first spotlight points here.
                child: KeyedSubtree(
                  key: FirstOpenTourTargets.maybeOf(context)?.sendHero,
                  child: _ShipHero(onTap: onShip),
                ),
              ),
            ),
            RiseIn(index: 2, child: _SectionHeader(l10n.hubQuickActions)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: _ServicesSection(
                startIndex: 3,
                items: [
                  _HubItem(
                    l10n.hubBrowseCars,
                    l10n.hubBuyVerifiedCar,
                    Icons.directions_car_outlined,
                    AppColors.cobalt,
                    '/sell',
                  ),
                  _HubItem(
                    l10n.trackShipment,
                    l10n.hubFollowShipments,
                    Icons.route_outlined,
                    AppColors.cobaltMid,
                    '/tracking',
                  ),
                  // One list: packages recorded with the phone number (sent or
                  // coming, docs/PHONE_ACCOUNTS.md §6) and the account's
                  // orders, cars and parking.
                  _HubItem(
                    l10n.myActivityTitle,
                    l10n.myActivitySubtitle,
                    Icons.receipt_long_outlined,
                    AppColors.sage,
                    '/orders',
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Column(
                children: [
                  if (!signedIn) ...[
                    RiseIn(
                      index: 6,
                      child: _QuietRow(
                        icon: Icons.person_outline,
                        tint: AppColors.cobalt,
                        title: l10n.signInToYourAccount,
                        subtitle: l10n.homeSignInSubtitle,
                        onTap: () => Navigator.pushNamed(context, '/login'),
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  RiseIn(
                    index: 7,
                    child: _QuietRow(
                      icon: Icons.chat_bubble_outline,
                      tint: AppColors.saffron,
                      title: l10n.homeHelpTitle,
                      subtitle: l10n.homeHelpSubtitle,
                      onTap: () => Navigator.pushNamed(context, '/support'),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The purpose of the app, said once, in the only gradient on the screen.
///
/// Everything else in the customer area is paper and hairlines, so this is the
/// one thing the eye lands on — and it opens exactly what the raised Ship
/// button opens.
class _ShipHero extends StatelessWidget {
  const _ShipHero({this.onTap});

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Semantics(
      button: true,
      label: '${l10n.homeHeroTitle}. ${l10n.homeHeroSubtitle}',
      child: PressableScale(
        scale: 0.985,
        onTap: onTap == null
            ? null
            : () {
                AppHaptics.commit();
                onTap!();
              },
        child: Container(
          decoration: BoxDecoration(
            gradient: AppColors.headerGradient,
            borderRadius: BorderRadius.circular(24),
            boxShadow: [
              BoxShadow(
                color: AppColors.cobaltDeep.withValues(alpha: 0.3),
                blurRadius: 26,
                offset: const Offset(0, 12),
              ),
            ],
          ),
          clipBehavior: Clip.antiAlias,
          child: Stack(
            children: [
              // A glyph big enough to read as texture, not as an icon, so the
              // card has depth without another element competing for the eye.
              Positioned(
                right: -26,
                bottom: -34,
                child: Icon(
                  Icons.local_shipping_rounded,
                  size: 158,
                  color: Colors.white.withValues(alpha: 0.09),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(22, 22, 22, 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      l10n.homeHeroTitle,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 22,
                        fontWeight: FontWeight.w700,
                        height: 1.12,
                        // Large text reads too loose at default tracking.
                        letterSpacing: -0.4,
                      ),
                    ),
                    const SizedBox(height: 6),
                    SizedBox(
                      width: 250,
                      child: Text(
                        l10n.homeHeroSubtitle,
                        style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.88),
                          fontSize: 13.5,
                          height: 1.35,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.fromLTRB(16, 10, 12, 10),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            l10n.homeHeroCta,
                            style: const TextStyle(
                              color: AppColors.cobaltDeep,
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(width: 4),
                          const Icon(
                            Icons.arrow_forward_rounded,
                            size: 17,
                            color: AppColors.cobaltDeep,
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
      ),
    );
  }
}

/// A standalone row in the same language as [_ServiceRow], for the one-off
/// destinations that do not belong inside a grouped card.
class _QuietRow extends StatelessWidget {
  const _QuietRow({
    required this.icon,
    required this.tint,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final Color tint;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: '$title. $subtitle',
      child: PressableScale(
        scale: 0.985,
        onTap: () {
          AppHaptics.selection();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.all(13),
          decoration: BoxDecoration(
            color: AppColors.paper,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.rule),
          ),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: tint.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(icon, color: tint, size: 21),
              ),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      title,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppColors.ink,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.muted,
                        height: 1.25,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              const Icon(
                Icons.chevron_right_rounded,
                size: 22,
                color: AppColors.muted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Shipping tab — everything you send home.
class ShippingTab extends StatelessWidget {
  const ShippingTab({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final sharedBarrelsEnabled = context
        .watch<AppGateProvider>()
        .sharedBarrelsEnabled;
    return _CategoryTab(
      title: l10n.hubShipping,
      subtitle: l10n.hubShippingSubtitle,
      showBell: true,
      items: [
        if (sharedBarrelsEnabled)
          _HubItem(
            l10n.hubSharedBarrels,
            l10n.hubSharedBarrelsSubtitle,
            Icons.group_add_outlined,
            AppColors.saffron,
            '/open-barrels',
          ),
        // Freight and Send a barrel folded into Send a package
        // (docs/PACKAGE_PRICE_LIST.md decision 12): barrels, boxes and
        // suitcases are one request, so there is one tile.
        _HubItem(
          kOneDoorCars ? l10n.odrSendCar : l10n.hubTransportCar,
          l10n.hubShipCarHome,
          Icons.car_rental_outlined,
          AppColors.cobaltMid,
          kOneDoorCars ? '/package-request-car' : '/request-transport',
        ),
        _HubItem(
          l10n.prqSendPackage,
          kOneDoorCars
              ? l10n.odrSendPackageSubtitle
              : l10n.prqSendPackageSubtitle,
          Icons.markunread_mailbox_outlined,
          AppColors.saffron,
          '/package-request',
        ),
      ],
    );
  }
}

/// Cars tab — buy and store vehicles.
class CarsTab extends StatelessWidget {
  const CarsTab({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return _CategoryTab(
      title: l10n.cars,
      subtitle: l10n.hubCarsSubtitle,
      items: [
        _HubItem(
          l10n.hubBrowseCars,
          l10n.hubBuyVerifiedCar,
          Icons.directions_car_outlined,
          AppColors.cobalt,
          '/sell',
        ),
        _HubItem(
          l10n.parkACar,
          l10n.hubParkCarSubtitle,
          Icons.local_parking_outlined,
          AppColors.cobaltMid,
          '/park',
        ),
      ],
    );
  }
}

/// Activity tab — orders, tracking, and money.
class ActivityTab extends StatelessWidget {
  const ActivityTab({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            RiseIn(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(22, 20, 8, 4),
                child: _CategoryHeader(
                  title: l10n.activity,
                  subtitle: l10n.hubActivitySubtitle,
                  trailing: const CustomerNotificationBell(),
                ),
              ),
            ),
            const PageVideoButton(
              pageId: PageVideoIds.activity,
              padding: EdgeInsets.fromLTRB(20, 10, 20, 0),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: _ServicesSection(
                startIndex: 1,
                items: [
                  _HubItem(
                    l10n.trackShipment,
                    l10n.hubFollowShipments,
                    Icons.route_outlined,
                    AppColors.cobalt,
                    '/tracking',
                  ),
                  _HubItem(
                    l10n.myActivityTitle,
                    l10n.myActivitySubtitle,
                    Icons.receipt_long_outlined,
                    AppColors.cobaltMid,
                    '/orders',
                  ),
                  // Its own row rather than a filter inside My orders: a
                  // viewing needs answering, sometimes today, and burying it
                  // among barrels and freight is how a proposal goes stale.
                  _HubItem(
                    l10n.myCarViewings,
                    l10n.hubViewingsSubtitle,
                    Icons.event_available_outlined,
                    AppColors.sage,
                    '/my-viewings',
                  ),
                  _HubItem(
                    l10n.prqMyRequests,
                    l10n.prqMyRequestsSubtitle,
                    Icons.mark_email_read_outlined,
                    AppColors.saffron,
                    '/my-requests',
                  ),
                ],
              ),
            ),
            if (!_isSignedInCustomer(auth.user)) ...[
              const SizedBox(height: 18),
              RiseIn(
                index: 4,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: _QuietRow(
                    icon: Icons.person_outline,
                    tint: AppColors.cobalt,
                    title: l10n.signInToYourAccount,
                    subtitle: l10n.homeSignInSubtitle,
                    onTap: () => Navigator.pushNamed(context, '/login'),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// A simple category landing: big title + a card of service rows.
class _CategoryTab extends StatelessWidget {
  const _CategoryTab({
    required this.title,
    required this.subtitle,
    required this.items,
    this.showBell = false,
  });

  final String title;
  final String subtitle;
  final List<_HubItem> items;
  final bool showBell;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.cream,
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            RiseIn(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(22, 20, 8, 4),
                child: _CategoryHeader(
                  title: title,
                  subtitle: subtitle,
                  trailing: showBell ? const CustomerNotificationBell() : null,
                ),
              ),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: _ServicesSection(items: items),
            ),
          ],
        ),
      ),
    );
  }
}

class _CategoryHeader extends StatelessWidget {
  const _CategoryHeader({
    required this.title,
    required this.subtitle,
    this.trailing,
  });

  final String title;
  final String subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 26,
                  fontWeight: FontWeight.w700,
                  color: AppColors.ink,
                  letterSpacing: -0.3,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                subtitle,
                style: const TextStyle(color: AppColors.muted, fontSize: 14),
              ),
            ],
          ),
        ),
        ?trailing,
      ],
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader(this.title);

  final String title;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(22, 26, 22, 12),
      child: Text(
        title,
        style: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
          letterSpacing: 0.1,
        ),
      ),
    );
  }
}

/// "Good evening" over the person's name. A signed-in account with no name
/// (phone-only) shows the greeting alone, never "Customer".
@visibleForTesting
class HubGreetingHeader extends StatelessWidget {
  const HubGreetingHeader({
    super.key,
    required this.signedIn,
    required this.name,
    this.photo,
  });

  final bool signedIn;

  /// The person's own name, '' when none is known.
  final String name;
  final String? photo;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final name = signedIn ? this.name.trim() : l10n.hubGuestName;
    final photo = this.photo;
    final greeting = _greeting(l10n);
    final initial = (name.isNotEmpty ? name[0] : greeting[0]).toUpperCase();

    return Row(
      children: [
        Container(
          width: 46,
          height: 46,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: AppColors.headerGradient,
            image: photo != null && photo.isNotEmpty
                ? DecorationImage(image: NetworkImage(photo), fit: BoxFit.cover)
                : null,
          ),
          alignment: Alignment.center,
          child: photo != null && photo.isNotEmpty
              ? null
              : Text(
                  initial,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                    fontSize: 18,
                  ),
                ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (name.isNotEmpty) ...[
                Text(
                  greeting,
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 2),
              ],
              Text(
                name.isNotEmpty ? name : greeting,
                key: const Key('hub-greeting-name'),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  color: AppColors.ink,
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _HubItem {
  const _HubItem(this.title, this.subtitle, this.icon, this.color, this.route);
  final String title;
  final String subtitle;
  final IconData icon;
  final Color color;
  final String route;
}

/// A rounded white card holding the rows of one section, separated by light
/// dividers.
class _ServicesSection extends StatelessWidget {
  const _ServicesSection({required this.items, this.startIndex = 1});

  final List<_HubItem> items;

  /// Where this card sits in the screen's entrance order, so a card under a
  /// header keeps arriving after it rather than racing it.
  final int startIndex;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.paper,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.rule),
        boxShadow: [
          BoxShadow(
            color: AppColors.ink.withValues(alpha: 0.04),
            blurRadius: 14,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0)
              const Divider(
                height: 1,
                thickness: 1,
                indent: 72,
                endIndent: 16,
                color: AppColors.rule,
              ),
            // The rows arrive in reading order, one just behind the next, so
            // the card assembles itself instead of being stamped down whole.
            RiseIn(
              index: startIndex + i,
              child: _ServiceRow(item: items[i]),
            ),
          ],
        ],
      ),
    );
  }
}

class _ServiceRow extends StatelessWidget {
  const _ServiceRow({required this.item});

  final _HubItem item;

  @override
  Widget build(BuildContext context) {
    // PressableScale over InkWell: the row answers on finger-down instead of
    // waiting for the release, which is what makes a tap feel direct.
    return PressableScale(
      scale: 0.975,
      onTap: () {
        AppHaptics.selection();
        Navigator.pushNamed(context, item.route);
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: item.color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(13),
              ),
              child: Icon(item.icon, color: item.color, size: 22),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    item.title,
                    style: const TextStyle(
                      fontSize: 15.5,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    item.subtitle,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.muted,
                      height: 1.2,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            const Icon(
              Icons.chevron_right_rounded,
              color: AppColors.muted,
              size: 24,
            ),
          ],
        ),
      ),
    );
  }
}
