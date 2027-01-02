import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../providers/app_gate_provider.dart';
import '../providers/auth_provider.dart';
import '../services/push_notification_service.dart';
import '../services/first_open_tour.dart';
import '../services/page_videos.dart' show PageVideoService;
import '../services/staff_invites.dart' show PendingInvitation;
import '../utils/auth_navigation.dart' show navigateAfterLogin;
import '../widgets/app_snackbars.dart' show showSuccessSnackBar;
import '../widgets/staff_invite_widgets.dart'
    show PendingInvitationsHost, pendingInvitationPlace;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../widgets/app_bottom_nav.dart';
import '../widgets/first_open_tour.dart';
import '../widgets/ship_sheet.dart';
import 'services_hub_screen.dart';
import 'settings_screen.dart';
import 'fleet_driver_shell.dart';

// Customer service screens, reachable in-tab so the bottom navbar stays put.
import 'open_barrels_screen.dart';
import 'sell_cars_screen.dart';
import 'park_car_screen.dart';
import 'request_transport_screen.dart';
import 'tracking_screen.dart';
import 'my_purchases_screen.dart';
import 'orders_screen.dart';
import 'my_package_requests_screen.dart';
import 'package_ask_screen.dart';
import 'package_request_detail_screen.dart';
import 'package_request_form_screen.dart';
import 'freight_quote_details_screen.dart';
import 'review_composer_screen.dart';
import 'business_management_screen.dart';
import 'business_profile_screen.dart';
import 'add_staff_screen.dart';
import 'favorite_cars_screen.dart';
import 'account_profile_screen.dart';
import 'destination_countries_screen.dart';
import 'login_screen.dart';
import 'points_screen.dart';
import 'business_registration_screen.dart';
import 'signup_screen.dart';
import '../models/parked_car.dart';
import 'parked_car_details_screen.dart';
import '../models/barrel_shipment.dart';
import 'barrel_shipment_details_screen.dart';
import '../models/transport_request.dart';
import 'transport_request_details_screen.dart';
import 'support_inbox_screen.dart';
import 'support_thread_screen.dart';
import '../services/notification_routing.dart';
import '../services/package_cars.dart' show kOneDoorCars;

/// What "Start a shipment" (the centre truck) offers: every service the
/// Shipping hub lists, in its order (test/ship_sheet_options_test.dart).
@visibleForTesting
List<ShipOption> shipSheetOptions(
  AppLocalizations l10n, {
  required bool sharedBarrels,
}) => [
  if (sharedBarrels)
    ShipOption(
      route: '/open-barrels',
      icon: Icons.group_add_outlined,
      title: l10n.hubSharedBarrels,
      subtitle: l10n.hubSharedBarrelsSubtitle,
      tint: AppColors.cobaltMid,
    ),
  // The tints have to be told apart at a glance, so the options step
  // through distinct colours rather than shades of one. (Freight is not
  // here: it is part of Send a package, below.)
  ShipOption(
    route: kOneDoorCars ? '/package-request-car' : '/request-transport',
    icon: Icons.car_rental_outlined,
    title: kOneDoorCars ? l10n.odrSendCar : l10n.hubTransportCar,
    subtitle: l10n.hubShipCarHome,
    tint: AppColors.ink,
  ),
  // A package request (docs/PACKAGE_REQUESTS.md §2): the same entry
  // as the Shipping hub's, so Start a shipment offers every service.
  ShipOption(
    route: '/package-request',
    icon: Icons.markunread_mailbox_outlined,
    title: l10n.prqSendPackage,
    subtitle: kOneDoorCars
        ? l10n.odrSendPackageSubtitle
        : l10n.prqSendPackageSubtitle,
    tint: AppColors.sage,
  ),
];

/// Builds the customer-area screens for the *nested* tab navigators. Keeping
/// these in the tab navigator (instead of the root navigator) is what lets the
/// bottom navbar stay visible while a service is open. Returns null for routes
/// that aren't part of the customer area.
Route<dynamic>? _customerTabRoute(RouteSettings settings) {
  Widget? page;
  switch (settings.name) {
    // Send a barrel folded into Send a package (barrels are one of its
    // items): an old link or shortcut to /barrel opens that form.
    case '/barrel':
      page = const PackageRequestFormScreen(startWithBarrel: true);
      break;
    case '/open-barrels':
      page = const OpenBarrelsScreen();
      break;
    // Freight folded into Send a package: an old link or shortcut to
    // /send-freight opens the Send a package form instead.
    case '/send-freight':
      page = const PackageRequestFormScreen();
      break;
    case '/sell':
      page = const SellCarsScreen(showBackButton: true);
      break;
    case '/park':
      page = const ParkCarScreen();
      break;
    case '/request-transport':
      page = const RequestTransportScreen();
      break;
    // One door: "Send a car" is Send a package with a car already added.
    case '/package-request-car':
      page = const PackageRequestFormScreen(startWithCar: true);
      break;
    case '/tracking':
      final args = settings.arguments is TrackingScreenArguments
          ? settings.arguments as TrackingScreenArguments
          : null;
      page = TrackingScreen(
        showBackButton: true,
        focusShipmentId: args?.shipmentId,
      );
      break;
    case '/my-purchases':
      page = const MyPurchasesScreen(showBackButton: true);
      break;
    // Registered here as well as in main.dart for the same reason as
    // /leave-review below: a route pushed from inside the tab navigator is
    // resolved by this table, and an unknown one falls through to the tab
    // root - which reads as "tapping my viewing took me back to Activity".
    case '/my-viewings':
      page = const MyPurchasesScreen(
        showBackButton: true,
        scope: PurchaseListScope.viewings,
      );
      break;
    case '/orders':
      page = OrdersScreen(
        showBackButton: true,
        initialArgs: settings.arguments is OrdersScreenArguments
            ? settings.arguments as OrdersScreenArguments
            : null,
      );
      break;
    case '/freight-quote':
      final quoteArgs = settings.arguments;
      if (quoteArgs is FreightQuoteScreenArguments) {
        page = FreightQuoteDetailsScreen(
          requestId: quoteArgs.requestId,
          trackingCode: quoteArgs.trackingCode,
        );
      } else {
        page = const OrdersScreen(showBackButton: true);
      }
      break;
    // Pushed from a completed order card (OrdersScreen) and from
    // TrackingScreen, both of which live inside a tab navigator - so the route
    // has to be resolvable here, not only in main.dart's root routes table.
    // Without this case the unknown-route fallback below silently replaced the
    // review composer with the tab root, which read as "tapping Review takes
    // me back to Activity".
    case '/leave-review':
      final reviewArgs = settings.arguments;
      if (reviewArgs is ReviewComposerArguments) {
        page = ReviewComposerScreen(arguments: reviewArgs);
      }
      break;
    case '/favorite-cars':
      page = const FavoriteCarsScreen();
      break;
    // Package requests (Shipping: Send a package; Activity: My requests).
    case '/package-request':
      final formArgs = settings.arguments;
      page = PackageRequestFormScreen(
        slug: formArgs is PackageRequestFormArguments ? formArgs.slug : '',
      );
      break;
    case '/my-requests':
      page = const MyPackageRequestsScreen();
      break;
    // The old "My packages" link: My activity with the Packages filter on.
    case '/my-packages':
      page = const OrdersScreen(
        showBackButton: true,
        initialPackagesFilter: true,
      );
      break;
    case '/package-request-detail':
      final detailArgs = settings.arguments;
      page = PackageRequestDetailScreen(
        requestId: detailArgs is PackageRequestDetailArguments
            ? detailArgs.requestId
            : '',
        token: detailArgs is PackageRequestDetailArguments
            ? detailArgs.token
            : '',
      );
      break;
    // An ask sent to several businesses, or the one price Laawol found
    // (docs/LAAWOL_HANDLES.md §4.10). The bell's "Your price is ready" is
    // pushed from the Home tab's navigator: without this case the
    // unknown-route fallback below pushed a second Home, so the tap did
    // nothing visible (and duplicated Home's tour GlobalKey).
    case '/package-ask':
      final askArgs = settings.arguments;
      page = PackageAskScreen(
        token: askArgs is PackageAskArguments ? askArgs.token : '',
      );
      break;
    case '/account-profile':
      page = const AccountProfileScreen();
      break;
    case '/support':
      page = const SupportInboxScreen.customer();
      break;
    // Pushed from the Settings tab root, which is itself inside a tab
    // navigator - same silent-fallback trap as '/leave-review' above.
    case '/businesses':
      page = const BusinessManagementScreen();
      break;
    case '/business-profile':
      page = const BusinessProfileScreen();
      break;
    // Reachable once '/business-profile' resolves in-tab, since that screen
    // pushes it.
    case '/add-staff':
      page = const AddStaffScreen();
      break;
    case '/support-thread':
      page = SupportThreadScreen(caseId: settings.arguments as String);
      break;
    case '/destination-countries':
      page = const DestinationCountriesScreen();
      break;
    case '/login':
      page = const LoginScreen();
      break;
    case '/signup':
      page = const SignUpScreen();
      break;
    // The bell's "+N points" entries and the business application status
    // route here too; unknown names would open a second copy of the tab.
    case '/points':
      page = const PointsScreen();
      break;
    case '/business-register':
      page = const BusinessRegistrationScreen();
      break;
    case '/parked-car-details':
      page = ParkedCarDetailsScreen(parkedCar: settings.arguments as ParkedCar);
      break;
    case '/barrel-shipment-details':
      page = BarrelShipmentDetailsScreen(
        shipment: settings.arguments as BarrelShipment,
      );
      break;
    case '/transport-request-details':
      page = TransportRequestDetailsScreen(
        request: settings.arguments as TransportRequest,
      );
      break;
  }
  if (page == null) return null;
  return MaterialPageRoute(builder: (_) => page!, settings: settings);
}

@visibleForTesting
Route<dynamic>? customerTabRouteForTest(RouteSettings settings) =>
    _customerTabRoute(settings);

/// Whether every tab must go back to its first page because the account on
/// this phone changed: a signed-in account signed out, or another account
/// signed in. The next person must never see the last one's requests still
/// open in a tab. A guest who signs in part-way through a flow keeps it.
bool shouldResetTabsOnAccountChange({
  required String? previousAccountUid,
  required String? uid,
  required bool isAnonymous,
}) {
  if (previousAccountUid == null) return false;
  final nowAccount = uid != null && !isAnonymous ? uid : null;
  return nowAccount != previousAccountUid;
}

/// The customer shell: a persistent bottom navbar over five tabs, each with its
/// own nested navigator so opening a service never hides the bar. Services of
/// the same nature are grouped under one tab (Shipping, Cars, Activity).
class CustomerHomeScreen extends StatefulWidget {
  const CustomerHomeScreen({super.key, this.tourService});

  /// Decides and records the first-open tour; the app's own when null.
  final FirstOpenTourService? tourService;

  @override
  State<CustomerHomeScreen> createState() => _CustomerHomeScreenState();
}

class _CustomerHomeScreenState extends State<CustomerHomeScreen> {
  static const _tabCount = 5;

  /// The shipping tab is no longer one of the bar's equals — it is what the
  /// raised Ship button opens into — so the bar shows these four and the
  /// button stands for the fifth.
  static const _shippingTab = 1;
  static const _visibleTabs = <int>[0, 2, 3, 4];

  int _index = 0;
  final List<GlobalKey<NavigatorState>> _navKeys = List.generate(
    _tabCount,
    (_) => GlobalKey<NavigatorState>(),
  );

  // First-open tour (docs/designs/first-open-tour/BUILD.md): the Send hero
  // and the bottom bar are what its spotlights point at.
  final _sendHeroKey = GlobalKey(debugLabel: 'tour-send-hero');
  final _navBarKey = GlobalKey(debugLabel: 'tour-nav-bar');

  /// Who the tour was last decided for, so it is asked once per person per
  /// launch (and again when a guest signs in: their done flag moves to the
  /// account).
  String? _tourCheckedFor;

  /// The signed-in (not guest) account the tabs were last opened for.
  String? _tabsAccountUid;
  bool _tourRunning = false;
  Timer? _tourWait;
  TourSpotlights? _spotlights;

  FirstOpenTourService get _tour =>
      widget.tourService ?? FirstOpenTourService.shared;

  @override
  void dispose() {
    _tourWait?.cancel();
    _spotlights?.dismiss();
    PageVideoService.shared.release(this);
    super.dispose();
  }

  /// No page video opens by itself while the tour is being decided or is
  /// on screen (docs/PAGE_VIDEOS.md point 4): it waits for the tour.
  void _holdPageVideos(bool on) => on
      ? PageVideoService.shared.hold(this)
      : PageVideoService.shared.release(this);

  /// Asks, once [auth] has settled, whether this is someone's very first
  /// open; never for staff, business owners or admins.
  void _scheduleTourCheck(AuthProvider auth) {
    if (auth.isInitializing) return;
    final user = auth.user;
    final realAccount = user != null && !user.isAnonymous;
    // A signed-in person's role is known only once their profile is in.
    if (realAccount && auth.loadedProfileUid != user.uid) return;
    final who = user == null
        ? 'signed-out'
        : '${user.isAnonymous ? 'guest' : 'account'}:${user.uid}';
    if (_tourCheckedFor == who) return;
    _tourCheckedFor = who;
    _holdPageVideos(true);
    final account = TourAccount(
      hasBusinessDashboardAccess: auth.hasBusinessDashboardAccess,
      uid: realAccount ? user.uid : null,
      accountCreatedAt: realAccount ? user.metadata.creationTime : null,
      guestSessionCreatedAt: user != null && user.isAnonymous
          ? user.metadata.creationTime
          : null,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || _tourRunning) return;
      final show = await _tour.shouldShow(account);
      if (show && mounted) {
        _startTourWhenHomeIsInFront(account.uid);
      } else if (!_tourRunning) {
        _holdPageVideos(false);
      }
    });
  }

  /// The tour opens over the customer home only: never over a sign-in
  /// page, a link that opened on top, a pop-up, or another tab. It waits a
  /// little for those to go, then leaves it for the next open.
  void _startTourWhenHomeIsInFront(String? uid, [int tries = 0]) {
    _tourWait?.cancel();
    if (!mounted || _tourRunning) return;
    final inFront =
        (ModalRoute.of(context)?.isCurrent ?? false) &&
        _index == 0 &&
        _sendHeroKey.currentContext != null;
    if (inFront) {
      _runTour(uid);
      return;
    }
    if (tries >= 15) {
      // Left for the next open: the page videos need not wait any longer.
      _holdPageVideos(false);
      return;
    }
    _tourWait = Timer(
      const Duration(seconds: 2),
      () => _startTourWhenHomeIsInFront(uid, tries + 1),
    );
  }

  /// The cards, then the spotlights on the Home tab. Seen once the cards
  /// close, whichever way.
  Future<void> _runTour(String? uid) async {
    if (_tourRunning) return;
    _tourRunning = true;
    _holdPageVideos(true);
    try {
      // The iPhone's "Allow notifications?" first: the first card is never
      // under it. A minute at most, then the tour goes on regardless.
      await PushNotificationService.waitForPermissionAsk().timeout(
        const Duration(minutes: 1),
        onTimeout: () {},
      );
      if (!mounted) return;
      final l10n = AppLocalizations.of(context)!;
      await runFirstOpenTour(
        context,
        onCardsClosed: () => _tour.markDone(uid: uid),
        onSpotlights: (shown) => _spotlights = shown,
        spots: () => [
          TourSpot.onKey(
            _sendHeroKey,
            title: l10n.tourSpotSendTitle,
            line: l10n.tourSpotSendLine,
          ),
          TourSpot(
            target: () =>
                labelledTapTargetRect(_navBarKey.currentContext, l10n.activity),
            title: l10n.tourSpotActivityTitle,
            line: l10n.tourSpotActivityLine,
            radius: 20,
          ),
        ],
      );
    } finally {
      _spotlights = null;
      _tourRunning = false;
      _holdPageVideos(false);
    }
  }

  /// Signed out, or someone else signed in: every tab back to its first
  /// page, Home in front.
  void _resetTabsIfAccountChanged(String? uid, bool isAnonymous) {
    final reset = shouldResetTabsOnAccountChange(
      previousAccountUid: _tabsAccountUid,
      uid: uid,
      isAnonymous: isAnonymous,
    );
    _tabsAccountUid = uid != null && !isAnonymous ? uid : null;
    if (!reset) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      for (final key in _navKeys) {
        key.currentState?.popUntil((route) => route.isFirst);
      }
      if (_index != 0) setState(() => _index = 0);
    });
  }

  /// Settings > "Show me how the app works": back to Home, then the tour.
  void _replayTour() {
    if (_tourRunning) return;
    _tourWait?.cancel();
    _navKeys[0].currentState?.popUntil((route) => route.isFirst);
    setState(() => _index = 0);
    final user = context.read<AuthProvider>().user;
    _runTour(user != null && !user.isAnonymous ? user.uid : null);
  }

  Widget _root(int index) {
    switch (index) {
      case 0:
        // Home's hero opens the same chooser the raised button does.
        return HomeTab(onShip: _openShip);
      case 1:
        return const ShippingTab();
      case 2:
        return const CarsTab();
      case 3:
        return const ActivityTab();
      default:
        return Builder(
          builder: (context) => SettingsScreen(
            onOpenAccountProfile: () =>
                Navigator.of(context).pushNamed('/account-profile'),
            onShowTour: _replayTour,
          ),
        );
    }
  }

  void _onTap(int index) {
    if (index == _index) {
      // Tapping the active tab again returns to its root.
      _navKeys[index].currentState?.popUntil((route) => route.isFirst);
    } else {
      setState(() => _index = index);
    }
  }

  /// Ship asks what, then takes them straight there.
  ///
  /// The flow opens inside the shipping tab's own navigator, so the bar stays
  /// put and backing out lands on the shipping hub — every service in one
  /// place — rather than dumping them on Home.
  Future<void> _openShip() async {
    final l10n = AppLocalizations.of(context)!;
    final sharedBarrels = context.read<AppGateProvider>().sharedBarrelsEnabled;
    final route = await showShipSheet(
      context,
      title: l10n.shipSheetTitle,
      subtitle: l10n.shipSheetSubtitle,
      options: shipSheetOptions(l10n, sharedBarrels: sharedBarrels),
    );
    if (route == null || !mounted) return;
    setState(() => _index = _shippingTab);
    final nav = _navKeys[_shippingTab].currentState;
    nav?.popUntil((r) => r.isFirst);
    nav?.pushNamed(route);
  }

  Widget _tab(int index) {
    return Navigator(
      key: _navKeys[index],
      onGenerateRoute: (settings) {
        if (settings.name == null || settings.name == '/') {
          return MaterialPageRoute(
            builder: (_) => _root(index),
            settings: settings,
          );
        }
        // Unknown routes fall back to the tab root rather than crashing.
        return _customerTabRoute(settings) ??
            MaterialPageRoute(builder: (_) => _root(index), settings: settings);
      },
    );
  }

  /// "Join {business}" accepted (docs/STAFF_PHONE_INVITES.md §4.1): fresh
  /// claims and the profile, then the staff home.
  Future<void> _onInvitationJoined(PendingInvitation invite) async {
    final auth = context.read<AuthProvider>();
    final l10n = AppLocalizations.of(context)!;
    await auth.reloadAfterInvitationAccepted();
    if (!mounted) return;
    showSuccessSnackBar(
      context,
      l10n.stiWelcome(pendingInvitationPlace(l10n, invite)),
    );
    await navigateAfterLogin<void>(
      context,
      hasBusinessDashboardAccess: auth.hasBusinessDashboardAccess,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    // The first-open tour is decided once auth has settled for this person.
    context.select<AuthProvider, (bool, String?, String?, bool)>(
      (auth) => (
        auth.isInitializing,
        auth.user?.uid,
        auth.loadedProfileUid,
        auth.hasBusinessDashboardAccess,
      ),
    );
    _scheduleTourCheck(context.read<AuthProvider>());
    final (uidNow, anonNow) = context.select<AuthProvider, (String?, bool)>(
      (auth) => (auth.user?.uid, auth.user?.isAnonymous ?? false),
    );
    _resetTabsIfAccountChanged(uidNow, anonNow);
    // Invitations waiting for a signed-in customer: asked once per sign-in.
    final (inviteUid, inviteEligible, phoneOnly) = context
        .select<AuthProvider, (String?, bool, bool)>((auth) {
          final user = auth.user;
          if (user == null) return (null, false, false);
          return (
            user.uid,
            !user.isAnonymous &&
                !auth.isInitializing &&
                auth.loadedProfileUid == user.uid &&
                !auth.hasBusinessDashboardAccess,
            auth.isPhoneOnlyAccount,
          );
        });
    // A Fleet driver whose business shows its drivers Fleet and nothing else
    // gets the driver account here instead of this home (docs/FLEET.md
    // section 11). Drivers sign in with their phone, so only a phone-only
    // account waits for that answer before anything is shown.
    return FleetDriverHost(
      uid: inviteUid,
      eligible: inviteEligible,
      hold: phoneOnly,
      // A flow open in a tab (Send a package, a sign-in) is never swapped
      // away by an account found mid-way (owner report 12/30).
      busy: () => _navKeys.any((key) => key.currentState?.canPop() ?? false),
      child: PendingInvitationsHost(
        uid: inviteUid,
        eligible: inviteEligible,
        onJoined: _onInvitationJoined,
        child: _home(l10n),
      ),
    );
  }

  Widget _home(AppLocalizations l10n) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        final nav = _navKeys[_index].currentState;
        if (nav != null && nav.canPop()) {
          nav.pop();
        } else if (_index != 0) {
          setState(() => _index = 0);
        }
      },
      child: Scaffold(
        body: _TabSwap(
          index: _index,
          // IndexedStack keeps every tab's navigator alive, so the swap is
          // instant by construction; this plays the arriving tab in over it so
          // the change reads as a move rather than a cut.
          child: FirstOpenTourTargets(
            sendHero: _sendHeroKey,
            child: IndexedStack(
              index: _index,
              children: [for (var i = 0; i < _tabCount; i++) _tab(i)],
            ),
          ),
        ),
        bottomNavigationBar: KeyedSubtree(
          key: _navBarKey,
          child: AppBottomNav(
            // -1 while a shipping flow is open: no tab owns that place, the
            // raised button does, and it lights up instead.
            currentIndex: _visibleTabs.indexOf(_index),
            onTap: (visible) => _onTap(_visibleTabs[visible]),
            action: AppBottomNavAction(
              icon: Icons.local_shipping_rounded,
              label: l10n.navShip,
              active: _index == _shippingTab,
              onTap: _openShip,
            ),
            items: [
              AppBottomNavItem(
                icon: Icons.home_outlined,
                selectedIcon: Icons.home,
                label: l10n.home,
              ),
              AppBottomNavItem(
                icon: Icons.directions_car_outlined,
                selectedIcon: Icons.directions_car,
                label: l10n.cars,
              ),
              AppBottomNavItem(
                icon: Icons.receipt_long_outlined,
                selectedIcon: Icons.receipt_long,
                label: l10n.activity,
              ),
              AppBottomNavItem(
                icon: Icons.settings_outlined,
                selectedIcon: Icons.settings,
                label: l10n.settings,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Plays the incoming tab in whenever [index] changes.
///
/// The travel is small and downward-to-rest: enough to say "this is new
/// content", not enough to make switching tabs feel slow. Under reduced motion
/// it is a cross-fade with no travel.
class _TabSwap extends StatefulWidget {
  const _TabSwap({required this.index, required this.child});

  final int index;
  final Widget child;

  @override
  State<_TabSwap> createState() => _TabSwapState();
}

class _TabSwapState extends State<_TabSwap>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 300),
    value: 1,
  );

  @override
  void didUpdateWidget(_TabSwap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.index != widget.index) {
      _controller.duration = AppMotion.reduced(context)
          ? const Duration(milliseconds: 140)
          : const Duration(milliseconds: 300);
      _controller.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final flat = AppMotion.reduced(context);
    final curved = CurvedAnimation(
      parent: _controller,
      curve: AppMotion.standard,
    );
    return AnimatedBuilder(
      animation: curved,
      builder: (context, child) {
        final t = curved.value;
        return Opacity(
          opacity: 0.35 + 0.65 * t,
          child: flat
              ? child
              : Transform.translate(
                  offset: Offset(0, (1 - t) * 10),
                  child: child,
                ),
        );
      },
      child: widget.child,
    );
  }
}
