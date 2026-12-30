import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';

import '../firebase_emulator_config.dart' show connectAuthEmulatorIfRequested;

import '../models/business_service.dart'
    show containersAvailable, defaultBusinessServiceValues;
import '../models/notification_preferences.dart';
import '../models/platform_access.dart';
import '../services/container_delivery.dart'
    show PackageAccess, canDeliverPackages;
import '../services/inventory_stores.dart' show InventoryAccess;
import '../services/notification_routing.dart';
import '../services/phone_account_service.dart';
import '../services/phone_accounts.dart';
import '../services/push_notification_service.dart';
import '../services/account_deletion.dart';
import '../services/app_analytics.dart' show AppAnalytics, analyticsUserKind;
import '../services/social_sign_in.dart';
import '../services/staff_invites.dart'
    show
        ProfileAuthority,
        profileAccessGained,
        profileAccessLost,
        sameStringSet;
import '../utils/phone_number_validator.dart';
import '../utils/business_permissions.dart';
import '../models/marketplace_disclosure_acceptance.dart';
import 'auth_failure.dart';
import 'auth_lookup_guard.dart';
import 'auth_profile_gate.dart';
import '../utils/app_check_recovery.dart';
import '../utils/full_access.dart';
import '../services/whatsapp_conversations.dart' show whatsAppMessagesOn;

export 'auth_failure.dart';

enum AuthInitializationIssue { profileUnavailable, profileMissing }

enum SignUpFailureKind {
  phoneAlreadyInUse,
  emailAlreadyInUse,
  invalidInput,
  rateLimited,
  serviceUnavailable,
  unknown,
}

class SignUpFailure implements Exception {
  const SignUpFailure(this.kind);

  final SignUpFailureKind kind;

  @override
  String toString() => 'SignUpFailure(${kind.name})';
}

SignUpFailureKind classifySignUpFunctionsFailure({
  required String code,
  String? message,
}) {
  final normalizedCode = code.trim().toLowerCase();
  if (normalizedCode == 'already-exists') {
    final normalizedMessage = message?.toLowerCase() ?? '';
    return normalizedMessage.contains('phone')
        ? SignUpFailureKind.phoneAlreadyInUse
        : SignUpFailureKind.emailAlreadyInUse;
  }

  return switch (normalizedCode) {
    'invalid-argument' ||
    'failed-precondition' => SignUpFailureKind.invalidInput,
    'resource-exhausted' => SignUpFailureKind.rateLimited,
    'unavailable' ||
    'deadline-exceeded' ||
    'internal' => SignUpFailureKind.serviceUnavailable,
    _ => SignUpFailureKind.unknown,
  };
}

/// The sign-up failure for a FirebaseAuthException raised while signing the
/// new account in. The screen localizes the kind; it never shows Firebase's
/// English message.
SignUpFailureKind classifySignUpAuthFailure(String code) {
  return switch (authErrorCodeFor(code)) {
    AuthErrorCode.emailInUse => SignUpFailureKind.emailAlreadyInUse,
    AuthErrorCode.invalidEmail ||
    AuthErrorCode.weakPassword => SignUpFailureKind.invalidInput,
    AuthErrorCode.tooManyRequests => SignUpFailureKind.rateLimited,
    AuthErrorCode.network ||
    AuthErrorCode.signInUnavailable => SignUpFailureKind.serviceUnavailable,
    _ => SignUpFailureKind.unknown,
  };
}

class PhoneVerificationSession {
  const PhoneVerificationSession({
    required this.verificationId,
    this.resendToken,
  });

  final String verificationId;
  final int? resendToken;
}

class AuthProvider extends ChangeNotifier {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  final FirebaseFunctions _functions = FirebaseFunctions.instance;
  final PushNotificationService _pushNotifications =
      PushNotificationService.instance;

  /// The `phoneAccount` callable (docs/PHONE_ACCOUNTS.md).
  final PhoneAccountService _phoneAccounts = const PhoneAccountService();

  User? _user;
  bool _isStaff = false;
  bool _isAdmin = false;
  bool _isBusinessOwner = false;

  /// A staff member the owner gave "Full access" (docs/STAFF_FULL_ACCESS.md):
  /// they act as the owner everywhere, so [_isBusinessOwner] is true and
  /// [_isStaff] false for them; only the bank stays the real owner's.
  bool _hasFullAccess = false;
  String? _role;
  String? _adminRole;
  PlatformAccess _platformAccess = const PlatformAccess.none();
  String? _businessId;
  String? _businessName;
  List<String> _businessServices = const [];

  /// Whether the profile carried a services list at all. The server writes
  /// one on every staff and owner profile (the full default set for an old
  /// business that never stored one), so an EMPTY list is a real answer: a
  /// shop registered with Inventory alone offers no other service. Only a
  /// profile with no list, from before the server wrote them, falls back to
  /// the defaults.
  bool _businessServicesKnown = false;

  /// The account whose profile (role, business, permissions) is loaded now,
  /// or null while none is. See [authEventKeepsLoadedProfile].
  String? _profileUid;
  List<String> _businessPermissions = const [];
  String _inventoryHomeStoreId = '';
  bool _inventoryAllStores = false;
  String? _userEmail;
  String? _customerName;
  String? _customerPhone;
  String? _normalizedPhone;
  bool _phoneVerified = false;
  String? _profileImageUrl;

  /// The customer's home country as ISO alpha-2 (`homeCountryId`); '' = none.
  String _homeCountryId = '';

  /// "Name customers see on WhatsApp" (`chatDisplayName`); '' = first name.
  String _chatDisplayName = '';
  NotificationPreferences _notificationPreferences =
      NotificationPreferences.defaults;

  /// The app language saved on the profile (`preferredLanguage`), which the
  /// server writes notifications in. See [ProfileLanguageSync].
  String? _profileLanguage;
  bool _isLoading = false;
  bool _isInitializing = true;
  bool _isEmailVerificationSending = false;
  AuthInitializationIssue? _initializationIssue;
  Future<void>? _roleCheckInFlight;

  User? get user => _user;
  bool get isStaff => _isStaff;
  bool get isAdmin => _isAdmin;
  bool get isBusinessOwner => _isBusinessOwner;

  /// A staff member with "Full access": everything the owner can do here.
  bool get hasFullAccess => _hasFullAccess;

  /// The business's real owner, not a full-access staff member acting as
  /// one: only they connect the bank Zelle is checked against.
  bool get isRealBusinessOwner => _isBusinessOwner && !_hasFullAccess;
  bool get hasBusinessDashboardAccess =>
      _isStaff || _isBusinessOwner || _isAdmin;
  String? get role => _role;
  String? get adminRole => _adminRole;
  PlatformAccess get platformAccess => _platformAccess;
  bool canViewPlatformSection(String section) =>
      _isAdmin && _platformAccess.canView(section);
  bool canManagePlatformSection(String section) =>
      _isAdmin && _platformAccess.canManage(section);
  String? get businessId => _businessId;
  String? get businessName => _businessName;
  List<String> get businessServices => List.unmodifiable(_businessServices);
  bool get businessServicesKnown => _businessServicesKnown;

  /// The services to show: the stored list, or the defaults only when the
  /// profile has none at all.
  List<String> get effectiveBusinessServices =>
      !_businessServicesKnown && _businessServices.isEmpty
      ? defaultBusinessServiceValues
      : List.unmodifiable(_businessServices);
  List<String> get businessPermissions =>
      List.unmodifiable(_businessPermissions);

  /// Where this person works in the Inventory service, set only by the owner
  /// (`setInventoryStaffAccess`): their home store, and "works in all stores".
  /// The owner always has every store.
  InventoryAccess get inventoryAccess => InventoryAccess(
    isOwner: _isBusinessOwner,
    allStores: _inventoryAllStores,
    homeStoreId: _inventoryHomeStoreId,
  );

  bool hasBusinessPermission(String permission) => canAccessBusinessPermission(
    isStaff: _isStaff,
    permissions: _businessPermissions,
    permission: permission,
  );

  /// Invoices and receipts: the `ledger` OR the `invoices` permission.
  bool get hasInvoicesAccess =>
      canAccessInvoices(isStaff: _isStaff, permissions: _businessPermissions);

  /// Containers: the business ships (barrels, freight, car transport or
  /// parking) AND this person holds the containers permission.
  bool get hasContainersAccess => containersAvailable(
    services: _businessServices,
    hasPermission: hasBusinessPermission(BusinessPermission.containers),
    businessId: _businessId ?? '',
  );

  /// Deliveries (hand a package over at the destination): the business
  /// ships AND this person holds the deliveries OR the containers
  /// permission, as `updateContainerLine`'s deliver action accepts.
  bool get hasDeliveriesAccess => containersAvailable(
    services: _businessServices,
    hasPermission: canDeliverPackages(
      isStaff: _isStaff,
      permissions: _businessPermissions,
    ),
    businessId: _businessId ?? '',
  );

  /// Prices, payments and balances on packages: not staff, or staff with
  /// the containers or the ledger permission. A deliveries-only person
  /// never sees an amount.
  bool get canSeePackageMoney => packageAccess.canSeeMoney;

  /// What this person may see and do on a package page.
  PackageAccess get packageAccess =>
      PackageAccess.of(isStaff: _isStaff, permissions: _businessPermissions);

  String? get userEmail => _userEmail;
  String? get customerName => _customerName;
  String get homeCountryId => _homeCountryId;
  String? get customerPhone => _customerPhone;
  String? get normalizedPhone => _normalizedPhone;
  String? get linkedPhoneNumber => _auth.currentUser?.phoneNumber;
  bool get phoneVerified =>
      _phoneVerified &&
      PhoneNumberValidator.matches(
        _user?.phoneNumber,
        _customerPhone ?? _normalizedPhone,
      );
  bool linkedPhoneMatches(String phoneNumber) =>
      PhoneNumberValidator.matches(linkedPhoneNumber, phoneNumber);
  String? get profileImageUrl => _profileImageUrl;
  String get chatDisplayName => _chatDisplayName;

  /// After `whatsappConversation {action: setDisplayName}` succeeded.
  void applyChatDisplayName(String name) {
    if (_chatDisplayName == name) return;
    _chatDisplayName = name;
    notifyListeners();
  }

  NotificationPreferences get notificationPreferences =>
      _notificationPreferences;

  /// The account whose profile is loaded now; null while signed out or
  /// while no profile has loaded.
  String? get loadedProfileUid => _profileUid;

  /// The language saved on the loaded profile ("en" / "fr"), if any.
  String? get profileLanguage => _profileLanguage;
  bool get isLoading => _isLoading;
  bool get isInitializing => _isInitializing;
  bool get isEmailVerificationSending => _isEmailVerificationSending;
  AuthInitializationIssue? get initializationIssue => _initializationIssue;
  bool get isAuthenticated => _user != null;
  bool get emailVerified => _user?.emailVerified == true;

  /// The name stored on records ("Customer" when none is known; forms
  /// compare against that word). Never show it as a greeting: use
  /// [knownName].
  String get buyerName {
    final name = knownName;
    return name.isEmpty ? 'Customer' : name;
  }

  /// The person's own name, or '' when none is known (a phone-only account
  /// with no name). The home greeting then says only "Good evening" /
  /// "Bonsoir", never "Bonsoir Customer" (1.0.53 simulator test).
  String get knownName => knownNameFrom(
    profileName: _customerName,
    displayName: _user?.displayName,
    email: _userEmail,
  );

  /// [knownName] from its sources, first one given wins.
  static String knownNameFrom({
    String? profileName,
    String? displayName,
    String? email,
  }) {
    final profile = profileName?.trim();
    if (profile != null && profile.isNotEmpty) return profile;
    final display = displayName?.trim();
    if (display != null && display.isNotEmpty) return display;
    final mail = email?.trim();
    if (mail != null && mail.isNotEmpty) return mail.split('@').first;
    return '';
  }

  AuthProvider() {
    _auth.authStateChanges().listen(_onAuthStateChanged);
  }

  @override
  void dispose() {
    _cancelProfileRetry();
    super.dispose();
  }

  /// The signed-in person's own profile, followed live for staff, owners
  /// and admins: the Inventory store access the owner can change at any time
  /// (home store, all stores) - read once at sign-in, a staff member kept
  /// seeing 0 of everything until they restarted the app after being
  /// assigned a store - and removal (docs/STAFF_PHONE_INVITES.md §5): when
  /// the profile loses its business or platform access the session is cut at
  /// once ([_onAccessLost]). Customers are not followed.
  StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>? _profileWatch;
  String? _profileWatchUid;

  /// Bumped whenever the watch stops (sign-out, another account), so an
  /// access check still running for the old session drops its answer.
  int _profileWatchGeneration = 0;
  bool _accessCheckRunning = false;
  Timer? _accessRecheck;

  void _stopProfileWatch() {
    _profileWatch?.cancel();
    _profileWatch = null;
    _profileWatchUid = null;
    _profileWatchGeneration++;
    _accessRecheck?.cancel();
    _accessRecheck = null;
  }

  /// Bumped each time this session gains business or platform access while
  /// signed in - a role given while the app is open, a sign-in from a
  /// customer screen (My activity, a tracking page), a lookup that failed and
  /// then worked - see [lookupOpensBusinessSide]; the app's root then opens
  /// the business screens unless the screen already went there.
  int get businessAccessGainedCount => _businessAccessGainedCount;
  int _businessAccessGainedCount = 0;
  bool _accessGainReloading = false;

  /// Starts following [uid]'s profile for every signed-in (non-guest)
  /// account; idempotent for the same account. Business and platform
  /// sessions are watched for lost access and store changes; customer
  /// sessions for gained access, which used to need a sign-out and sign-in.
  void _ensureProfileWatch(String uid) {
    final current = _auth.currentUser;
    if (current == null || current.uid != uid || current.isAnonymous) return;
    if (_profileWatch != null && _profileWatchUid == uid) return;
    _stopProfileWatch();
    _profileWatchUid = uid;
    _profileWatch = _firestore.collection('users').doc(uid).snapshots().listen((
      snapshot,
    ) {
      if (_user?.uid != uid || _profileUid != uid) return;
      final data = snapshot.exists ? snapshot.data() : null;
      final after = data == null
          ? null
          : ProfileAuthority(
              role: (data['role'] ?? '').toString(),
              businessId: (data['businessId'] ?? '').toString(),
            );
      final before = ProfileAuthority(
        role: _role ?? '',
        businessId: _businessId ?? '',
      );
      if (profileAccessLost(before, after)) {
        unawaited(_onAccessLost(uid));
        return;
      }
      // Became a business (or platform) account, or was given / lost full
      // access, while signed in: read the whole profile again.
      final fullAccessNow =
          data != null &&
          isFullAccessStaff(
            role: data['role'] as String?,
            fullAccess: data['fullAccess'],
            businessId: data['businessId'],
          );
      final gained = profileAccessGained(before, after);
      // The owner changed what this staff member may do, or the business's
      // services changed: the screens follow without a sign-out.
      final permissionsChanged =
          hasBusinessDashboardAccess &&
          data != null &&
          (!sameStringSet(
                _stringList(data['businessPermissions']),
                _businessPermissions,
              ) ||
              !sameStringSet(
                _stringList(data['businessServices']),
                _businessServices,
              ));
      if (gained || fullAccessNow != _hasFullAccess || permissionsChanged) {
        unawaited(_reloadAfterAccessChange(uid));
        return;
      }
      final homeStoreId = (data?['inventoryHomeStoreId'] ?? '')
          .toString()
          .trim();
      final allStores = data?['inventoryAllStores'] == true;
      if (homeStoreId == _inventoryHomeStoreId &&
          allStores == _inventoryAllStores) {
        return;
      }
      _inventoryHomeStoreId = homeStoreId;
      _inventoryAllStores = allStores;
      notifyListeners();
    }, onError: (Object _) {});
  }

  /// The profile lost its business or platform access. The server revoked
  /// the refresh tokens, so a forced refresh fails: sign out at once instead
  /// of within the hour. When the refresh still works (the revocation lands
  /// a moment after the profile write) the profile is reloaded - the screens
  /// drop the business access - and the refresh is tried once more shortly.
  Future<void> _onAccessLost(String uid) async {
    if (_accessCheckRunning) return;
    _accessCheckRunning = true;
    await _cutLostAccess(uid).whenComplete(() => _accessCheckRunning = false);
  }

  Future<void> _cutLostAccess(String uid) async {
    final generation = _profileWatchGeneration;
    bool current() =>
        generation == _profileWatchGeneration && _auth.currentUser?.uid == uid;
    final user = _auth.currentUser;
    if (user == null || user.uid != uid) return;
    try {
      await user.getIdToken(true);
    } catch (error) {
      debugPrint('Access removed; signing out: $error');
      if (current()) await logout();
      return;
    }
    if (!current()) return;
    _stopProfileWatch();
    await _reloadProfileFresh();
    if (_auth.currentUser?.uid != uid) return;
    final recheck = _profileWatchGeneration;
    _accessRecheck = Timer(const Duration(seconds: 5), () async {
      if (recheck != _profileWatchGeneration || _auth.currentUser?.uid != uid) {
        return;
      }
      try {
        await _auth.currentUser?.getIdToken(true);
      } catch (error) {
        debugPrint('Access removed; signing out: $error');
        if (recheck == _profileWatchGeneration &&
            _auth.currentUser?.uid == uid) {
          await logout();
        }
      }
    });
  }

  Future<void> _reloadAfterAccessChange(String uid) async {
    if (_accessGainReloading) return;
    _accessGainReloading = true;
    try {
      final user = _auth.currentUser;
      if (user == null || user.uid != uid) return;
      // Fresh claims first: storage rules and some reads go by them.
      try {
        await user.getIdToken(true);
      } catch (error) {
        debugPrint('Token refresh after access change failed: $error');
      }
      if (_auth.currentUser?.uid != uid) return;
      // The lookup itself opens the business screens when access was gained
      // ([lookupOpensBusinessSide]).
      await _reloadProfileFresh();
    } finally {
      _accessGainReloading = false;
    }
  }

  /// Reads the profile again even when a lookup is already running: that one
  /// may have started before the change (an accepted invitation, a removal).
  Future<void> _reloadProfileFresh() async {
    final inFlight = _roleCheckInFlight;
    if (inFlight != null) {
      try {
        await inFlight;
      } catch (_) {}
    }
    await _checkUserRole();
    final uid = _auth.currentUser?.uid;
    if (uid != null && _profileUid == uid) {
      _initializationIssue = null;
      _ensureProfileWatch(uid);
    }
    notifyListeners();
  }

  /// After `acceptAccessInvitation`: fresh claims (they follow the profile
  /// through `syncUserCustomClaims`), then the profile, so the person lands
  /// on the staff screens.
  Future<void> reloadAfterInvitationAccepted() async {
    final user = _auth.currentUser;
    if (user == null) return;
    await user.getIdToken(true);
    await _reloadProfileFresh();
  }

  Future<void> _onAuthStateChanged(User? user) async {
    final event = ++_authEventGeneration;
    _user = user;
    _initializationIssue = null;
    _stopProfileWatch();
    if (user == null || user.uid != _profileRetryUid) _cancelProfileRetry();
    if (user != null) {
      // authenticate() may already have loaded this account's profile by the
      // time Firebase announces the sign-in. Keep it visible while it is
      // refreshed: wiping it here sent staff to the customer screens on a
      // first login. A different account still starts from a clean slate.
      if (!authEventKeepsLoadedProfile(
        loadedProfileUid: _profileUid,
        eventUid: user.uid,
      )) {
        _clearProfileState();
      }
      _userEmail = user.email;
      await _checkUserRole();
      // Signed out, or another account signed in, while the role loaded: the
      // newer event owns the state now.
      if (event != _authEventGeneration) return;
      _ensureProfileWatch(user.uid);
      // Covers the restored-session cold start, which never runs authenticate()
      // and so never re-registered a rotated FCM token. Does not prompt.
      unawaited(_refreshPushRegistrationIfPossible());
    } else {
      _roleLookups.invalidate();
      _clearProfileState();
      _userEmail = null;
      _pushNotifications.setAudience(NotificationAudience.customer);
      AppAnalytics.setUserKind(null);
    }

    if (_isInitializing) {
      _isInitializing = false;
    }
    notifyListeners();
  }

  /// Bumped on every auth state event, so a slow event can tell that a newer
  /// one has replaced it.
  int _authEventGeneration = 0;

  /// Retires role lookups that finish after their account is gone.
  final AuthLookupGuard _roleLookups = AuthLookupGuard();
  String? _roleCheckUid;

  Future<void> _checkUserRole() {
    final uid = _auth.currentUser?.uid;
    final inFlight = _roleCheckInFlight;
    // Share a lookup already running for this same account; a different
    // account always gets its own.
    if (inFlight != null && uid != null && uid == _roleCheckUid) {
      return inFlight;
    }

    late final Future<void> check;
    check = _checkUserRoleOnce().whenComplete(() {
      if (identical(_roleCheckInFlight, check)) {
        _roleCheckInFlight = null;
        _roleCheckUid = null;
      }
    });
    _roleCheckInFlight = check;
    _roleCheckUid = uid;
    return check;
  }

  Timer? _profileRetry;
  String? _profileRetryUid;
  int _profileRetryAttempt = 0;

  void _cancelProfileRetry() {
    _profileRetry?.cancel();
    _profileRetry = null;
    _profileRetryUid = null;
    _profileRetryAttempt = 0;
  }

  /// The lookup failed for a signed-in account: try again a few times
  /// ([profileRetryDelay]), then stop until the app comes back to the front
  /// ([retryProfileIfMissing]).
  void _scheduleProfileRetry(String uid) {
    if (_profileRetryUid != uid) {
      _cancelProfileRetry();
      _profileRetryUid = uid;
    }
    _profileRetry?.cancel();
    final delay = profileRetryDelay(_profileRetryAttempt);
    if (delay == null) {
      _profileRetry = null;
      return;
    }
    _profileRetryAttempt++;
    _profileRetry = Timer(delay, () {
      _profileRetry = null;
      unawaited(_retryProfileFor(uid));
    });
  }

  Future<void> _retryProfileFor(String uid) async {
    final user = _auth.currentUser;
    if (user == null || user.uid != uid || user.isAnonymous) return;
    if (_profileUid == uid) return;
    await _reloadProfileFresh();
  }

  /// The app came back to the front: a signed-in account whose profile never
  /// loaded tries once more (and gets a fresh round of retries if it fails).
  Future<void> retryProfileIfMissing() async {
    final user = _auth.currentUser;
    if (user == null || user.isAnonymous || _isInitializing) return;
    if (_profileUid == user.uid) return;
    if (_roleCheckInFlight != null) return;
    _profileRetry?.cancel();
    _profileRetry = null;
    _profileRetryAttempt = 0;
    await _reloadProfileFresh();
  }

  Future<void> _checkUserRoleOnce() async {
    final signedInUser = _auth.currentUser;
    if (signedInUser == null) return;
    final ticket = _roleLookups.begin(signedInUser.uid);
    final hadBusinessAccess =
        _profileUid == signedInUser.uid && hasBusinessDashboardAccess;
    var lookupFailed = false;
    // After every await: is this still the newest lookup for the account that
    // is signed in now? If not, its answer belongs to nobody - drop it.
    bool current() => ticket.isCurrent(_auth.currentUser?.uid);
    // A notification tap waits while the role is unknown instead of routing a
    // lot's staff to customer screens.
    _pushNotifications.setAudience(null);
    try {
      // Storage rules read role/businessId/etc. from the ID token's custom
      // claims, which sync from Firestore server-side (syncUserCustomClaims)
      // whenever the profile changes. A cached token doesn't pick that up
      // until it naturally expires (~1hr), so force a refresh on every
      // session load to avoid stale-claims storage/unauthorized errors.
      await signedInUser.getIdToken(true);
      if (!current()) return;
      debugPrint('🔍 Fetching user document from Firestore...');
      var userDoc = await _firestore
          .collection('users')
          .doc(signedInUser.uid)
          .get()
          .timeout(const Duration(seconds: 15));
      if (!current()) return;
      if (!userDoc.exists) {
        await signedInUser.reload();
        if (!current()) return;
        final refreshedUser = _auth.currentUser;
        if (refreshedUser == null || refreshedUser.uid != signedInUser.uid) {
          return;
        }
        _user = refreshedUser;
        _userEmail = refreshedUser.email;

        if (refreshedUser.emailVerified) {
          // Activation can lose a race with a cold function start, or its
          // answer can be lost on a slow mobile network while the server still
          // finishes it. Look again after a short pause before deciding the
          // account has no profile, which would show the customer screens to
          // an invited staff member until they sign in a second time.
          for (var attempt = 0; attempt < 2; attempt++) {
            try {
              await refreshedUser.getIdToken(true);
              await callWithAppCheckRecovery(
                () => _functions
                    .httpsCallable('acceptAccessInvitation')
                    .call(<String, dynamic>{}),
              );
            } on FirebaseFunctionsException catch (error) {
              // Re-read the profile even when the callable response is lost:
              // the invitation may already have been activated server-side.
              debugPrint(
                'ℹ️ Access invitation activation returned ${error.code}.',
              );
            }
            if (!current()) return;

            userDoc = await _firestore
                .collection('users')
                .doc(refreshedUser.uid)
                .get()
                .timeout(const Duration(seconds: 15));
            if (!current()) return;
            if (userDoc.exists) break;
            if (attempt == 0) {
              await Future<void>.delayed(const Duration(seconds: 2));
              if (!current()) return;
            }
          }
        }
      }
      if (userDoc.exists) {
        final data = userDoc.data();
        final role = data?['role'] as String?;
        final adminRole = data?['adminRole'] as String?;
        // Resolved before anything is written, so the profile lands all at
        // once and only if this lookup is still the current one.
        var platformAccess = const PlatformAccess.none();
        if (role == 'admin') {
          Map<String, dynamic>? permissionsConfig;
          try {
            final permissions = await _firestore
                .collection('platformConfig')
                .doc('permissions')
                .get()
                .timeout(const Duration(seconds: 10));
            permissionsConfig = permissions.data();
          } catch (error) {
            // Built-in roles remain available when the optional override
            // document is temporarily unavailable. Unknown roles fail closed.
            debugPrint('⚠️ Platform permissions config unavailable: $error');
          }
          if (!current()) return;
          platformAccess = PlatformAccess.resolve(
            role: adminRole,
            permissionsConfig: permissionsConfig,
          );
        }
        // A full-access staff member is their business's owner on every
        // screen, as on the website and the server (`effectiveUser`).
        final fullAccess = isFullAccessStaff(
          role: role,
          fullAccess: data?['fullAccess'],
          businessId: data?['businessId'],
        );
        _hasFullAccess = fullAccess;
        _role = fullAccess ? 'businessOwner' : role;
        _isBusinessOwner = role == 'businessOwner' || fullAccess;
        _isStaff = role == 'staff' && !fullAccess;
        _isAdmin = role == 'admin';
        _adminRole = adminRole;
        _platformAccess = platformAccess;
        _businessId = data?['businessId'] as String?;
        _businessName = data?['businessName'] as String?;
        _businessServices = _stringList(data?['businessServices']);
        _businessServicesKnown = data?['businessServices'] is Iterable;
        _businessPermissions = _stringList(data?['businessPermissions']);
        _inventoryHomeStoreId = (data?['inventoryHomeStoreId'] ?? '')
            .toString()
            .trim();
        _inventoryAllStores = data?['inventoryAllStores'] == true;
        _customerName = data?['fullName'] as String?;
        _customerPhone = data?['phone'] as String?;
        _normalizedPhone = data?['normalizedPhone'] as String?;
        _phoneVerified = data?['phoneVerified'] == true;
        _profileImageUrl = data?['profileImageUrl'] as String?;
        _homeCountryId = (data?['homeCountryId'] ?? '').toString().trim();
        _chatDisplayName = (data?['chatDisplayName'] ?? '').toString().trim();
        _notificationPreferences = NotificationPreferences.fromMap(
          data?['notificationPreferences'] is Map<String, dynamic>
              ? data!['notificationPreferences'] as Map<String, dynamic>
              : null,
        );
        final savedLanguage = data?['preferredLanguage'];
        _profileLanguage = savedLanguage is String ? savedLanguage : null;
        _profileUid = signedInUser.uid;
        debugPrint(
          '👥 User role: ${_isAdmin
              ? 'admin'
              : _isBusinessOwner
              ? 'businessOwner'
              : _isStaff
              ? 'staff'
              : 'customer'}',
        );
      } else {
        debugPrint('📄 User document not found.');
        _clearProfileState();
        if (profileGapStopsStartup(anonymous: signedInUser.isAnonymous)) {
          _initializationIssue = AuthInitializationIssue.profileMissing;
        }
      }
      // No longer need to notify here, _onAuthStateChanged will do it.
    } catch (e) {
      debugPrint('❌ Error checking user role: $e');
      if (!current()) return;
      // A refresh that fails for the account whose profile is already loaded
      // (a network blip right after sign-in) must not downgrade that account
      // to a customer; only an account with no profile yet reports the issue.
      if (_profileUid != _auth.currentUser?.uid) {
        _clearProfileState();
        if (profileGapStopsStartup(anonymous: signedInUser.isAnonymous)) {
          _initializationIssue = AuthInitializationIssue.profileUnavailable;
          lookupFailed = true;
        }
      }
    } finally {
      // The role is known now (customer when the lookup failed). Notification
      // taps route by it: a lot's staff and owners land on business screens,
      // everyone else on customer ones. A retired lookup says nothing - the
      // newer one, or the sign-out, sets it.
      if (current()) {
        if (lookupFailed) {
          _scheduleProfileRetry(signedInUser.uid);
        } else if (_profileUid == signedInUser.uid) {
          _cancelProfileRetry();
        }
        if (lookupOpensBusinessSide(
          initializing: _isInitializing,
          hadBusinessAccess: hadBusinessAccess,
          hasBusinessAccess:
              _profileUid == signedInUser.uid && hasBusinessDashboardAccess,
        )) {
          _businessAccessGainedCount++;
          notifyListeners();
        }
        _pushNotifications.setAudience(
          hasBusinessDashboardAccess
              ? NotificationAudience.business
              : NotificationAudience.customer,
        );
        // Customers vs staff on the dashboards; nothing about who they are.
        AppAnalytics.setUserKind(
          analyticsUserKind(
            signedIn: true,
            anonymous: signedInUser.isAnonymous,
            isAdmin: _isAdmin,
            isBusinessOwner: _isBusinessOwner,
            isStaff: _isStaff,
          ),
        );
      }
    }
  }

  Future<void> sendCurrentUserEmailVerification() async {
    if (_isEmailVerificationSending) return;
    final currentUser = _auth.currentUser;
    if (currentUser == null || currentUser.emailVerified) return;

    _isEmailVerificationSending = true;
    notifyListeners();
    try {
      await currentUser.sendEmailVerification();
    } finally {
      _isEmailVerificationSending = false;
      notifyListeners();
    }
  }

  void _clearProfileState() {
    _isStaff = false;
    _isAdmin = false;
    _isBusinessOwner = false;
    _hasFullAccess = false;
    _role = null;
    _adminRole = null;
    _platformAccess = const PlatformAccess.none();
    _businessId = null;
    _businessName = null;
    _businessServices = const [];
    _businessServicesKnown = false;
    _profileUid = null;
    _businessPermissions = const [];
    _inventoryHomeStoreId = '';
    _inventoryAllStores = false;
    _customerName = null;
    _customerPhone = null;
    _normalizedPhone = null;
    _phoneVerified = false;
    _profileImageUrl = null;
    _homeCountryId = '';
    _chatDisplayName = '';
    _notificationPreferences = NotificationPreferences.defaults;
    _profileLanguage = null;
  }

  List<String> _stringList(dynamic raw) {
    if (raw is Iterable) {
      return raw.map((item) => item.toString()).toList();
    }
    return const [];
  }

  Future<void> refreshUserProfile() async {
    await _checkUserRole();
    final uid = _auth.currentUser?.uid;
    if (uid != null && _profileUid == uid) _ensureProfileWatch(uid);
    notifyListeners();
  }

  /// Signed in, with no email on the account: it signs in with its phone
  /// (docs/PHONE_ACCOUNTS.md). Password and email actions do not apply.
  bool get isPhoneOnlyAccount {
    final current = _auth.currentUser ?? _user;
    if (current == null || current.isAnonymous) return false;
    return (current.email ?? '').trim().isEmpty &&
        (current.phoneNumber ?? '').trim().isNotEmpty;
  }

  /// How this account proves itself before deletion: the sign-in method it
  /// really uses (a Google or Apple account has no password to type).
  AccountDeletionProof get accountDeletionProof {
    final current = _auth.currentUser ?? _user;
    if (current == null) return AccountDeletionProof.phone;
    return accountDeletionProofFor([
      for (final info in current.providerData) info.providerId,
    ]);
  }

  /// Asks for this account's deletion. An email account proves itself with
  /// its password first; a Google or Apple account confirms again with
  /// Google or Apple; a phone-only account has none of these, so the
  /// server's own recent-sign-in check (15 minutes) is the proof - an older
  /// session is refused with `recent-login-required` and the screen says to
  /// sign in again with the phone. Throws [AccountDeletionCancelled] when the
  /// Google/Apple sheet is closed.
  Future<void> requestOwnAccountDeletion({
    String password = '',
    SocialCredentialSource? socialSource,
  }) async {
    final currentUser = _auth.currentUser;
    if (currentUser == null) {
      throw FirebaseAuthException(
        code: 'user-not-found',
        message: 'No signed-in account is available.',
      );
    }
    final proof = accountDeletionProof;
    final email = currentUser.email?.trim() ?? '';
    if (proof == AccountDeletionProof.password && email.isEmpty) {
      throw FirebaseAuthException(
        code: 'user-not-found',
        message: 'No signed-in email account is available.',
      );
    }
    await reauthenticateForDeletion(
      proof: proof,
      email: email,
      password: password,
      reauthenticate: (credential) async {
        await currentUser.reauthenticateWithCredential(credential);
      },
      source: socialSource ?? PlatformSocialCredentialSource.instance,
    );
    await currentUser.getIdToken(true);

    final callable = _functions.httpsCallable('requestOwnAccountDeletion');
    final result = await callable.call<Map<String, dynamic>>({});
    if (result.data['success'] != true) {
      throw FirebaseFunctionsException(
        code: 'internal',
        message: 'Account deletion request was not accepted.',
      );
    }
  }

  Future<void> retryInitialization() async {
    if (_isInitializing) return;
    _isInitializing = true;
    _initializationIssue = null;
    notifyListeners();
    await _checkUserRole();
    _isInitializing = false;
    notifyListeners();
  }

  Future<void> _registerPushNotificationsIfPossible() async {
    try {
      await _pushNotifications.requestPermissionAndRegister();
    } catch (error) {
      debugPrint('Push registration skipped: $error');
    }
  }

  Future<void> _refreshPushRegistrationIfPossible() async {
    try {
      await _pushNotifications.refreshRegistrationIfPermitted();
    } catch (error) {
      debugPrint('Push token refresh skipped: $error');
    }
  }

  Future<bool> authenticate(String email, String password) async {
    debugPrint('🔐 Starting email authentication');
    _isLoading = true;
    notifyListeners();

    try {
      final normalizedEmail = email.trim().toLowerCase();
      debugPrint('📡 Attempting Firebase authentication...');
      final userCredential = await _auth.signInWithEmailAndPassword(
        email: normalizedEmail,
        password: password,
      );

      debugPrint('✅ Firebase authentication successful!');
      debugPrint('👤 User ID: ${userCredential.user?.uid}');
      debugPrint('📧 User Email: ${userCredential.user?.email}');

      _user = userCredential.user;
      _userEmail = userCredential.user?.email;
      await _linkPendingSocialCredential(userCredential.user);

      // Check if user profile exists, if not create one
      if (_user != null) {
        debugPrint('🔍 Checking user role in Firestore...');
        await _checkUserRole();
        // Notification registration can wait on OS permission/token services.
        // A successful login must never remain blocked behind that optional
        // setup work.
        unawaited(_registerPushNotificationsIfPossible());
      }

      _isLoading = false;
      notifyListeners();
      debugPrint('🎉 Authentication completed successfully!');
      return true;
    } on FirebaseAuthException catch (e) {
      debugPrint('❌ Firebase Auth Exception: ${e.code} - ${e.message}');
      _isLoading = false;
      notifyListeners();
      // A code, not a sentence: the screen localizes it.
      throw AuthFailure(authErrorCodeFor(e.code));
    } catch (e) {
      debugPrint('💥 Unexpected error during authentication: $e');
      _isLoading = false;
      notifyListeners();
      throw const AuthFailure(AuthErrorCode.unknown);
    }
  }

  Future<void> logout() async {
    try {
      await _pushNotifications.disableCurrentToken();
    } catch (e) {
      debugPrint('Error disabling push token during logout: $e');
    }
    try {
      await _auth.signOut();
    } catch (e) {
      debugPrint('Error during logout: $e');
      await _auth.signOut();
    }
    // The next "Continue with Google" asks which Google account again.
    unawaited(PlatformSocialCredentialSource.instance.signOutGoogle());
    // A role lookup still running for this account must not land afterwards.
    _roleLookups.invalidate();
    _stopProfileWatch();
    _user = null;
    _userEmail = null;
    // The whole profile, admin role and platform access included - the
    // previous hand-written list left an admin's access on the next session.
    _clearProfileState();
    _pushNotifications.setAudience(NotificationAudience.customer);
    notifyListeners();
  }

  Future<void> updateCustomerPhone(String phone) async {
    final trimmed = phone.trim();
    if (_user == null || trimmed.isEmpty) return;
    if (!PhoneNumberValidator.isValid(trimmed)) {
      throw const AuthFailure(AuthErrorCode.invalidPhone);
    }
    await updateAccountProfile(
      fullName: _customerName ?? buyerName,
      phone: trimmed,
      notificationPreferences: _notificationPreferences,
    );
  }

  /// Saves the app language ("en" / "fr") on the signed-in person's profile
  /// so pushes built on the server are written in it. Language only: no name
  /// or phone is needed, so staff and owners save it too. Throws on failure;
  /// [ProfileLanguageSync] calls it and only logs.
  Future<void> saveProfileLanguage(String languageCode) async {
    final uid = _profileUid;
    if (_user == null || uid == null) return;
    await _functions.httpsCallable('updateCustomerProfile').call<Object?>({
      'preferredLanguage': languageCode,
    });
    // Still the same account: remember what the profile now says.
    if (_profileUid == uid) _profileLanguage = languageCode;
  }

  Future<void> updateAccountProfile({
    required String fullName,
    required String phone,
    String? profileImageUrl,
    String? profileImagePath,
    NotificationPreferences? notificationPreferences,

    /// ISO alpha-2; '' clears; null leaves it as it is.
    String? homeCountryId,
  }) async {
    final trimmedPhone = phone.trim();
    if (_user == null) return;
    if (!PhoneNumberValidator.isValid(trimmedPhone)) {
      throw const AuthFailure(AuthErrorCode.invalidPhone);
    }
    var prefs = notificationPreferences ?? _notificationPreferences;
    // The server stores a missing "WhatsApp messages" as on, which would
    // switch staff on by saving any profile change: always send the value
    // the person sees (owners on, staff off until they choose).
    if (prefs.whatsappMessages == null) {
      prefs = prefs.copyWith(
        whatsappMessages: whatsAppMessagesOn(
          preference: null,
          role: _role ?? '',
        ),
      );
    }
    final callable = _functions.httpsCallable('updateCustomerProfile');
    final response = await callable.call<Map<String, dynamic>>({
      'fullName': fullName.trim(),
      'phone': trimmedPhone,
      'notificationPreferences': prefs.toMap(),
      'profileImageUrl': ?profileImageUrl,
      'profileImagePath': ?profileImagePath,
      'homeCountryId': ?homeCountryId,
    });
    await _user!.updateDisplayName(fullName.trim());
    _customerName = fullName.trim();
    _customerPhone = trimmedPhone;
    _normalizedPhone =
        (response.data['normalizedPhone'] ??
                PhoneNumberValidator.aliasKey(trimmedPhone))
            .toString();
    _phoneVerified = response.data['phoneVerified'] == true;
    _notificationPreferences = prefs;
    if (profileImageUrl != null) _profileImageUrl = profileImageUrl;
    if (homeCountryId != null) _homeCountryId = homeCountryId.trim();
    notifyListeners();
  }

  Future<void> startPhoneVerification({
    required String phoneNumber,
    required String languageCode,
    required ValueChanged<PhoneVerificationSession> onCodeSent,
    required Future<void> Function() onVerificationCompleted,
    required ValueChanged<Object> onVerificationFailed,
    bool Function()? shouldCompleteAutomaticVerification,
    int? resendToken,
  }) async {
    if (_auth.currentUser == null) {
      throw FirebaseAuthException(
        code: 'user-not-found',
        message: 'No signed-in account is available.',
      );
    }
    if (!PhoneNumberValidator.isValidE164(phoneNumber)) {
      throw FirebaseAuthException(
        code: 'invalid-phone-number',
        message: 'Use an international phone number beginning with +.',
      );
    }

    await _auth.setLanguageCode(languageCode);
    await _auth.verifyPhoneNumber(
      phoneNumber: PhoneNumberValidator.normalized(phoneNumber),
      forceResendingToken: resendToken,
      timeout: const Duration(seconds: 60),
      verificationCompleted: (credential) async {
        if (shouldCompleteAutomaticVerification?.call() == false) return;
        try {
          await _finishPhoneVerification(credential);
          if (shouldCompleteAutomaticVerification?.call() == false) return;
          await onVerificationCompleted();
        } catch (error) {
          if (shouldCompleteAutomaticVerification?.call() == false) return;
          onVerificationFailed(error);
        }
      },
      verificationFailed: onVerificationFailed,
      codeSent: (verificationId, forceResendingToken) {
        onCodeSent(
          PhoneVerificationSession(
            verificationId: verificationId,
            resendToken: forceResendingToken,
          ),
        );
      },
      codeAutoRetrievalTimeout: (verificationId) {},
    );
  }

  Future<void> completePhoneVerification({
    required String verificationId,
    required String smsCode,
  }) async {
    final credential = PhoneAuthProvider.credential(
      verificationId: verificationId,
      smsCode: smsCode,
    );
    await _finishPhoneVerification(credential);
  }

  Future<void> _finishPhoneVerification(PhoneAuthCredential credential) async {
    final currentUser = _auth.currentUser;
    if (currentUser == null) {
      throw FirebaseAuthException(
        code: 'user-not-found',
        message: 'No signed-in account is available.',
      );
    }

    try {
      if ((currentUser.phoneNumber ?? '').isEmpty) {
        await currentUser.linkWithCredential(credential);
      } else {
        await currentUser.updatePhoneNumber(credential);
      }
    } on FirebaseAuthException catch (error) {
      // The number already has its own Auth user - usually an account made
      // from a shipment that nobody has signed in to yet (§7). Prove the
      // number with that sign-in and let the server merge it into this
      // account; a number whose account HAS been used is refused there
      // (phone_in_use) and reads as "already linked to another account".
      // Native SDKs say credential-already-in-use; the web SDK (Flutter
      // web) says account-exists-with-different-credential for the same
      // thing, the proof in the error's credential.
      if (error.code != 'credential-already-in-use' &&
          error.code != 'account-exists-with-different-credential') {
        rethrow;
      }
      await _mergePhoneHolder(error.credential ?? credential);
    }
    await syncLinkedPhoneVerification();
  }

  static const _phoneProofAppName = 'phone-proof';

  /// The SMS merge of docs/PHONE_ACCOUNTS.md §7: sign in with the number's
  /// credential on a SECONDARY Firebase app (this session stays as it is),
  /// take that account's ID token, sign the secondary app out and delete
  /// it, then hand the token to `completePhoneSignIn` as this account.
  Future<void> _mergePhoneHolder(AuthCredential credential) async {
    FirebaseApp app;
    try {
      app = await Firebase.initializeApp(
        name: _phoneProofAppName,
        // The running app's options, so staging and emulator builds prove
        // against the same project the session is in.
        options: Firebase.app().options,
      );
    } on FirebaseException catch (error) {
      if (error.code != 'duplicate-app') rethrow;
      app = Firebase.app(_phoneProofAppName);
    }
    final proofAuth = FirebaseAuth.instanceFor(app: app);
    var proof = '';
    try {
      await connectAuthEmulatorIfRequested(proofAuth);
      final signedIn = await proofAuth.signInWithCredential(credential);
      proof = await signedIn.user?.getIdToken() ?? '';
    } finally {
      try {
        await proofAuth.signOut();
      } catch (error) {
        debugPrint('Phone proof sign-out skipped: $error');
      }
      try {
        await app.delete();
      } catch (error) {
        debugPrint('Phone proof app not deleted: $error');
      }
    }
    if (proof.isEmpty) {
      throw FirebaseAuthException(code: 'session-expired');
    }
    try {
      await _phoneAccounts.completeSignIn(placeholderIdToken: proof);
    } on PhoneAccountFailure catch (failure) {
      // The verification screen reads Firebase codes; speak its language.
      throw FirebaseAuthException(
        code: switch (failure.reason) {
          PhoneRefusalReason.phoneInUse => 'credential-already-in-use',
          PhoneRefusalReason.proofInvalid => 'session-expired',
          _ when failure.refusal.offline => 'network-request-failed',
          _ => 'internal-error',
        },
      );
    }
  }

  // ---- Phone sign-in (docs/PHONE_ACCOUNTS.md §5) -------------------------

  /// Sends a code on WhatsApp: to a typed number, to a tracking record's
  /// number (the app never learns it), or - signed in - to a number to add.
  Future<PhoneLoginChallenge> requestPhoneLoginCode(PhoneCodeRequest request) =>
      _phoneAccounts.requestCode(request);

  Future<WhatsAppDelivery> whatsAppCodeStatus(String challengeId) =>
      _phoneAccounts.codeStatus(challengeId);

  /// The WhatsApp path: checks the code, then signs in with the token the
  /// server minted. The server did the sign-in bookkeeping already.
  Future<PhoneCodeVerified> signInWithPhoneLoginCode({
    required String challengeId,
    required String code,
  }) async {
    final verified = await _phoneAccounts.verifyCode(
      challengeId: challengeId,
      code: code,
    );
    if (!verified.signsIn) {
      throw const PhoneAccountFailure(PhoneAccountRefusal(code: 'unknown'));
    }
    try {
      final result = await _auth.signInWithCustomToken(verified.customToken);
      await _afterPhoneSignIn(result.user);
    } on FirebaseAuthException catch (error) {
      throw AuthFailure(authErrorCodeFor(error.code));
    }
    return verified;
  }

  /// The WhatsApp proof of a number for the signed-in account (§7): the
  /// server sets the number and merges a never-used account holding it.
  /// The verification screen then syncs the profile as it does after SMS.
  Future<PhoneCodeVerified> linkPhoneWithLoginCode({
    required String challengeId,
    required String code,
  }) async {
    final verified = await _phoneAccounts.verifyCode(
      challengeId: challengeId,
      code: code,
    );
    try {
      await _auth.currentUser?.reload();
      _user = _auth.currentUser;
    } catch (error) {
      debugPrint('Reload after linking a phone skipped: $error');
    }
    return verified;
  }

  /// The SMS fallback ("Send it by text instead"): Firebase phone auth signs
  /// into the account that owns the number, then `completePhoneSignIn`.
  Future<void> startPhoneSmsSignIn({
    required String phoneNumber,
    required String languageCode,
    required ValueChanged<PhoneVerificationSession> onCodeSent,
    required Future<void> Function() onSignedIn,
    required ValueChanged<Object> onFailed,
    required bool Function() shouldCompleteAutomaticSignIn,
    int? resendToken,
  }) async {
    if (!PhoneNumberValidator.isValidE164(phoneNumber)) {
      throw FirebaseAuthException(code: 'invalid-phone-number');
    }
    await _auth.setLanguageCode(languageCode);
    await _auth.verifyPhoneNumber(
      phoneNumber: PhoneNumberValidator.normalized(phoneNumber),
      forceResendingToken: resendToken,
      timeout: const Duration(seconds: 60),
      verificationCompleted: (credential) async {
        if (!shouldCompleteAutomaticSignIn()) return;
        try {
          await _signInWithPhoneCredential(credential);
          if (!shouldCompleteAutomaticSignIn()) return;
          await onSignedIn();
        } catch (error) {
          if (!shouldCompleteAutomaticSignIn()) return;
          onFailed(error);
        }
      },
      verificationFailed: onFailed,
      codeSent: (verificationId, forceResendingToken) {
        onCodeSent(
          PhoneVerificationSession(
            verificationId: verificationId,
            resendToken: forceResendingToken,
          ),
        );
      },
      codeAutoRetrievalTimeout: (_) {},
    );
  }

  Future<void> completePhoneSmsSignIn({
    required String verificationId,
    required String smsCode,
  }) => _signInWithPhoneCredential(
    PhoneAuthProvider.credential(
      verificationId: verificationId,
      smsCode: smsCode,
    ),
  );

  Future<void> _signInWithPhoneCredential(AuthCredential credential) async {
    final result = await _auth.signInWithCredential(credential);
    final user = result.user;
    if (user == null) throw const AuthFailure(AuthErrorCode.unknown);
    Object? bookkeepingError;
    try {
      // Creates the profile for a number nobody had, marks the first
      // sign-in, and keeps the sign-in alias (§5.3).
      await _phoneAccounts.completeSignIn();
    } catch (error) {
      bookkeepingError = error;
      debugPrint('completePhoneSignIn failed: $error');
    }
    // Phone sign-in is for customers only: an account with business or
    // platform access that got in by text is signed straight out again.
    if (bookkeepingError is PhoneAccountFailure &&
        bookkeepingError.reason == PhoneRefusalReason.phoneSignInUnavailable) {
      await logout();
      throw bookkeepingError;
    }
    await _afterPhoneSignIn(user);
    // An account with no profile cannot be used: sign out so the person can
    // simply try again instead of landing on a half-made account.
    if (bookkeepingError != null && _profileUid != user.uid) {
      await logout();
      throw bookkeepingError;
    }
  }

  /// What every sign-in does once Firebase has the session: the profile and
  /// role loaded the way email sign-in loads them, then push registration.
  Future<void> _afterPhoneSignIn(User? user) async {
    if (user == null) throw const AuthFailure(AuthErrorCode.unknown);
    _user = user;
    _userEmail = user.email;
    // The auth-state event may have started a lookup before the profile
    // existed; let it finish, then read again so the new profile lands.
    final inFlight = _roleCheckInFlight;
    if (inFlight != null) {
      try {
        await inFlight;
      } catch (_) {}
    }
    await _checkUserRole();
    if (_profileUid == user.uid) {
      _initializationIssue = null;
      // A phone-invited staff member (docs/STAFF_PHONE_INVITES.md) is
      // followed like any staff session.
      _ensureProfileWatch(user.uid);
    }
    unawaited(_registerPushNotificationsIfPossible());
    notifyListeners();
  }

  /// The Google/Apple sign-in running now, if any: its button shows a
  /// spinner and every sign-in button waits.
  SocialProvider? _socialSignInInFlight;
  SocialProvider? get socialSignInInFlight => _socialSignInInFlight;

  /// Any sign-in running (email/password, Google or Apple).
  bool get isSigningIn => _isLoading || _socialSignInInFlight != null;

  /// A Google/Apple credential whose email already had an account signed
  /// into another way: linked after that account's password sign-in
  /// ([authenticate]) when the emails match.
  AuthCredential? _pendingSocialCredential;
  String? _pendingSocialEmail;

  /// "Continue with Google" / "Continue with Apple" (lib/services/
  /// social_sign_in.dart). An existing account (same email) keeps its
  /// profile and role; a new one becomes a customer through
  /// `createMissingUserProfile({self: true})`. Returns [SocialSignInOutcome.cancelled] when
  /// the person closed the sheet; throws an [AuthFailure] otherwise.
  Future<SocialSignInOutcome> signInWithSocial(SocialProvider provider) async {
    if (isSigningIn) return SocialSignInOutcome.cancelled;
    _socialSignInInFlight = provider;
    notifyListeners();
    try {
      final flow = SocialSignInFlow(
        source: PlatformSocialCredentialSource.instance,
        signIn: _signInWithSocialCredential,
        loadProfile: _loadProfileAfterSocialSignIn,
        completeProfile: _completeSocialProfile,
        signOut: logout,
      );
      final outcome = await flow.run(provider);
      if (outcome == SocialSignInOutcome.signedIn) {
        unawaited(_registerPushNotificationsIfPossible());
      }
      return outcome;
    } on AuthFailure {
      rethrow;
    } catch (error) {
      debugPrint('Social sign-in failed: $error');
      throw const AuthFailure(AuthErrorCode.socialSignInFailed);
    } finally {
      _socialSignInInFlight = null;
      notifyListeners();
    }
  }

  Future<String> _signInWithSocialCredential(SocialCredential social) async {
    final UserCredential result;
    try {
      result = await _auth.signInWithCredential(social.credential);
    } on FirebaseAuthException catch (error) {
      debugPrint('Social sign-in refused: ${error.code}');
      final code = socialAuthErrorCodeFor(error.code);
      if (code == AuthErrorCode.accountExistsWithOtherSignIn) {
        _pendingSocialCredential = error.credential ?? social.credential;
        _pendingSocialEmail = error.email ?? social.email;
      }
      throw AuthFailure(code);
    }
    final user = result.user;
    if (user == null) throw const AuthFailure(AuthErrorCode.socialSignInFailed);
    _pendingSocialCredential = null;
    _pendingSocialEmail = null;
    _user = user;
    _userEmail = user.email;
    // Apple gives the name on the first sign-in only: keep it on the Auth
    // user, where completeSocialSignIn reads it for the new profile.
    final name = social.displayName?.trim() ?? '';
    if ((user.displayName ?? '').trim().isEmpty && name.isNotEmpty) {
      try {
        await user.updateDisplayName(name);
      } catch (error) {
        debugPrint('Display name not saved: $error');
      }
    }
    return user.uid;
  }

  /// The profile of the account a social sign-in opened, loaded the way
  /// [_afterPhoneSignIn] loads it (waiting for the auth event's lookup).
  /// The lookup also activates an access invitation for a verified email.
  Future<bool> _loadProfileAfterSocialSignIn(String uid) async {
    final inFlight = _roleCheckInFlight;
    if (inFlight != null) {
      try {
        await inFlight;
      } catch (_) {}
    }
    await _checkUserRole();
    final loaded = _profileUid == uid && _auth.currentUser?.uid == uid;
    if (loaded) {
      _initializationIssue = null;
      _ensureProfileWatch(uid);
    }
    notifyListeners();
    return loaded;
  }

  Future<SocialProfileAnswer> _completeSocialProfile() async {
    final response = await callWithAppCheckRecovery(
      () => _functions
          .httpsCallable(completeSocialSignInCallable)
          .call<Object?>(completeSocialSignInPayload),
    );
    final data = response.data;
    return SocialProfileAnswer.fromMap(
      data is Map ? Map<Object?, Object?>.from(data) : const {},
    );
  }

  /// After a password sign-in: attach the Google/Apple credential that
  /// bumped into this account, so "Continue with Google" works next time.
  /// Never blocks or fails the sign-in.
  Future<void> _linkPendingSocialCredential(User? user) async {
    final credential = _pendingSocialCredential;
    final pendingEmail = _pendingSocialEmail;
    _pendingSocialCredential = null;
    _pendingSocialEmail = null;
    if (user == null || credential == null) return;
    if (!shouldLinkPendingSocialCredential(
      pendingEmail: pendingEmail,
      signedInEmail: user.email,
    )) {
      return;
    }
    try {
      await user.linkWithCredential(credential);
    } catch (error) {
      debugPrint('Social credential not linked: $error');
    }
  }

  Future<void> syncLinkedPhoneVerification() async {
    final currentUser = _auth.currentUser;
    if (currentUser == null) {
      throw FirebaseAuthException(
        code: 'user-not-found',
        message: 'No signed-in account is available.',
      );
    }

    await currentUser.reload();
    final refreshedUser = _auth.currentUser;
    if (!PhoneNumberValidator.isValidE164(refreshedUser?.phoneNumber)) {
      throw FirebaseAuthException(
        code: 'invalid-phone-number',
        message: 'Complete phone verification before syncing your profile.',
      );
    }
    _user = refreshedUser;
    await refreshedUser!.getIdToken(true);
    await _functions.httpsCallable('syncVerifiedCustomerPhone').call<void>({});
    await refreshedUser.reload();
    _user = _auth.currentUser;
    await _checkUserRole();
    notifyListeners();
  }

  Future<Map<String, dynamic>> submitBusinessApplication({
    required String ownerName,
    required String ownerPhone,
    required String businessName,
    required String businessPhone,
    required String businessEmail,
    required String businessWebsite,
    required List<String> enabledServices,
    String? profileImageUrl,
    String? profileImagePath,
    required String serviceNote,
    required String addressLine1,
    required String city,
    required String country,
    required String state,
    required String postalCode,
    required MarketplaceDisclosureAcceptance marketplaceAcceptance,
  }) async {
    if (_user == null) {
      throw const AuthFailure(AuthErrorCode.signInRequired);
    }
    if (!PhoneNumberValidator.isValid(ownerPhone)) {
      throw const AuthFailure(AuthErrorCode.invalidOwnerPhone);
    }
    if (businessPhone.trim().isNotEmpty &&
        !PhoneNumberValidator.isValid(businessPhone)) {
      throw const AuthFailure(AuthErrorCode.invalidBusinessPhone);
    }

    final callable = _functions.httpsCallable('submitBusinessApplication');
    final response = await callable.call<Map<String, dynamic>>({
      'ownerName': ownerName.trim(),
      'ownerPhone': ownerPhone.trim(),
      'businessName': businessName.trim(),
      'businessPhone': businessPhone.trim(),
      'businessEmail': businessEmail.trim(),
      'businessWebsite': businessWebsite.trim(),
      'enabledServices': enabledServices,
      'profileImageUrl': ?profileImageUrl,
      'profileImagePath': ?profileImagePath,
      'serviceNote': serviceNote.trim(),
      'addressLine1': addressLine1.trim(),
      'city': city.trim(),
      'country': country.trim(),
      'state': state.trim(),
      'postalCode': postalCode.trim(),
      'marketplaceDisclosure': marketplaceAcceptance.toJson(),
    });
    await refreshUserProfile();
    return Map<String, dynamic>.from(response.data);
  }

  Future<void> updateBusinessProfile({
    required String businessId,
    required String name,
    required String phone,
    required String email,
    required String website,
    required List<String> enabledServices,

    /// The work the app's home leads with (`parking`, `shipping`, `shop`,
    /// `carSales`, `transport`). Omitted means "leave it as it is": only a
    /// choice the owner made is sent.
    String? mainWork,
    String? profileImageUrl,
    String? profileImagePath,
    required String serviceNote,
    required String addressLine1,
    required String city,
    required String country,
    required String state,
    required String postalCode,
    required String carHoldPricingMode,
    required double carHoldFlatFee,
    required double carHoldDailyRate,
    required int carHoldMaxDays,
    required String parkingAddressLine1,
    required String parkingCity,
    required String parkingCountry,
    required String parkingState,
    required int parkingTotalSpaces,
    required int parkingBlockedSpaces,
    required double parkingDailyRate,
    required double parkingWeeklyRate,
    required double parkingMonthlyRate,
    required int parkingMinimumDays,

    /// The lot's alternative price cards, already shaped for the
    /// callable. Omitted means "leave them as they are" — the server
    /// keeps the current cards when the field is absent, so a screen
    /// that does not edit them cannot wipe them.
    List<Map<String, dynamic>>? parkingRates,
    required bool parkingPickupAvailable,
    required bool parkingAcceptsReservations,
    required double parkingPickupFee,
    required String parkingInstructions,
    double? parkingLatitude,
    double? parkingLongitude,
    bool? freightPickupAvailable,
    String? freightPickupModel,
    double? freightPickupBaseFee,
    double? freightPickupPerKm,
    double? freightPickupMinFee,
    double? freightPickupMaxKm,
    String? freightPickupOriginAddress,
    double? freightPickupOriginLat,
    double? freightPickupOriginLng,
    Map<String, double>? freightPickupBoroughPrices,
    Map<String, dynamic>? pickupPlan,
  }) async {
    if (_user == null) {
      throw const AuthFailure(AuthErrorCode.signInRequired);
    }
    if (phone.trim().isNotEmpty && !PhoneNumberValidator.isValid(phone)) {
      throw const AuthFailure(AuthErrorCode.invalidBusinessPhone);
    }
    final callable = _functions.httpsCallable('updateBusinessProfile');
    await callable.call({
      'businessId': businessId,
      'name': name.trim(),
      'phone': phone.trim(),
      'email': email.trim(),
      'website': website.trim(),
      'enabledServices': enabledServices,
      'mainWork': ?mainWork,
      'profileImageUrl': ?profileImageUrl,
      'profileImagePath': ?profileImagePath,
      'serviceNote': serviceNote.trim(),
      'addressLine1': addressLine1.trim(),
      'city': city.trim(),
      'country': country.trim(),
      'state': state.trim(),
      'postalCode': postalCode.trim(),
      'carHoldPricingMode': carHoldPricingMode,
      'carHoldFlatFee': carHoldFlatFee,
      'carHoldDailyRate': carHoldDailyRate,
      'carHoldMaxDays': carHoldMaxDays,
      'parkingAddressLine1': parkingAddressLine1.trim(),
      'parkingCity': parkingCity.trim(),
      'parkingCountry': parkingCountry.trim(),
      'parkingState': parkingState.trim(),
      'parkingTotalSpaces': parkingTotalSpaces,
      'parkingBlockedSpaces': parkingBlockedSpaces,
      'parkingDailyRate': parkingDailyRate,
      'parkingWeeklyRate': parkingWeeklyRate,
      'parkingMonthlyRate': parkingMonthlyRate,
      'parkingMinimumDays': parkingMinimumDays,
      'parkingRates': ?parkingRates,
      'parkingPickupAvailable': parkingPickupAvailable,
      'parkingAcceptsReservations': parkingAcceptsReservations,
      'parkingPickupFee': parkingPickupFee,
      'parkingInstructions': parkingInstructions.trim(),
      'parkingLatitude': parkingLatitude,
      'parkingLongitude': parkingLongitude,
      'freightPickupAvailable': ?freightPickupAvailable,
      'freightPickupModel': ?freightPickupModel,
      'freightPickupBaseFee': ?freightPickupBaseFee,
      'freightPickupPerKm': ?freightPickupPerKm,
      'freightPickupMinFee': ?freightPickupMinFee,
      'freightPickupMaxKm': ?freightPickupMaxKm,
      'freightPickupOriginAddress': ?freightPickupOriginAddress,
      'freightPickupOriginLat': ?freightPickupOriginLat,
      'freightPickupOriginLng': ?freightPickupOriginLng,
      'freightPickupBoroughPrices': ?freightPickupBoroughPrices,
      'pickupPlan': ?pickupPlan,
    });
    await refreshUserProfile();
  }

  Future<bool> signUp({
    required String email,
    required String password,
    required String fullName,
    required String phone,
    required AccountLegalAcceptance legalAcceptance,
  }) async {
    debugPrint('📝 Starting sign up for email: $email');
    _isLoading = true;
    notifyListeners();

    try {
      if (!PhoneNumberValidator.isValid(phone)) {
        throw const SignUpFailure(SignUpFailureKind.invalidInput);
      }

      debugPrint('📡 Creating new user through Cloud Functions...');
      final callable = _functions.httpsCallable('createCustomerUser');
      final response = await callable.call<Map<String, dynamic>>({
        'email': email,
        'password': password,
        'fullName': fullName,
        'phone': phone,
        'legalAcceptance': legalAcceptance.toJson(),
      });

      final signInEmail = (response.data['email'] ?? email).toString().trim();
      final userCredential = await _auth.signInWithEmailAndPassword(
        email: signInEmail,
        password: password,
      );

      _user = userCredential.user;
      _userEmail = userCredential.user?.email;
      _customerName = fullName.trim();
      _customerPhone = phone.trim();
      _normalizedPhone = response.data['normalizedPhone']?.toString();
      _notificationPreferences = NotificationPreferences.defaults;
      await _checkUserRole();
      unawaited(_registerPushNotificationsIfPossible());

      _isLoading = false;
      notifyListeners();
      debugPrint('🎉 Sign up completed successfully!');
      return true;
    } on FirebaseFunctionsException catch (e) {
      debugPrint('Firebase Functions sign-up failed with code: ${e.code}');
      _isLoading = false;
      notifyListeners();

      throw SignUpFailure(
        classifySignUpFunctionsFailure(code: e.code, message: e.message),
      );
    } on FirebaseAuthException catch (e) {
      debugPrint('❌ Firebase Auth Exception: ${e.code} - ${e.message}');
      _isLoading = false;
      notifyListeners();
      throw SignUpFailure(classifySignUpAuthFailure(e.code));
    } on SignUpFailure {
      _isLoading = false;
      notifyListeners();
      rethrow;
    } catch (e) {
      debugPrint('💥 Unexpected error during sign up: $e');
      _isLoading = false;
      notifyListeners();
      throw const SignUpFailure(SignUpFailureKind.unknown);
    }
  }

  Future<void> resetPassword(String email) async {
    try {
      await _auth.sendPasswordResetEmail(email: email);
    } on FirebaseAuthException catch (e) {
      final code = authErrorCodeFor(e.code);
      // At sign-in "no such account" folds into invalid credentials; asking
      // for a reset is the one place it says so.
      throw AuthFailure(
        e.code == 'user-not-found' ? AuthErrorCode.noAccountForEmail : code,
      );
    }
  }

  Future<Map<String, dynamic>> listMarketplacePeople({
    String search = '',
    int pageSize = 100,
    String pageToken = '',
    bool includeInvitations = true,
    String signInState = '',
  }) {
    return _callMarketplacePeople('listMarketplacePeople', {
      if (search.trim().isNotEmpty) 'search': search.trim(),
      'pageSize': pageSize,
      if (pageToken.isNotEmpty) 'pageToken': pageToken,
      'includeInvitations': includeInvitations,
      // "all" | "signed_in" | "not_signed_in" (docs/PHONE_ACCOUNTS.md §9).
      if (signInState.isNotEmpty) 'signInState': signInState,
    });
  }

  Future<Map<String, dynamic>> getMarketplacePerson(String userId) {
    return _callMarketplacePeople('getMarketplacePerson', {'userId': userId});
  }

  Future<Map<String, dynamic>> setMarketplaceUserStatus({
    required String userId,
    required String action,
    String reason = '',
  }) {
    return _callMarketplacePeople('setMarketplaceUserStatus', {
      'userId': userId,
      'action': action,
      if (reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
  }

  Future<Map<String, dynamic>> revokeUserSessions({
    required String userId,
    String reason = '',
  }) {
    return _callMarketplacePeople('revokeUserSessions', {
      'userId': userId,
      if (reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
  }

  Future<Map<String, dynamic>> sendUserRecoveryEmail({
    required String userId,
    required String action,
    required String locale,
  }) {
    return _callMarketplacePeople('sendUserRecoveryEmail', {
      'userId': userId,
      'action': action,
      'locale': locale,
    });
  }

  Future<Map<String, dynamic>> invitePlatformAdmin({
    required String email,
    required String fullName,
    required String adminRole,
    required String locale,
  }) {
    return _callMarketplacePeople('invitePlatformAdmin', {
      'email': email.trim(),
      'fullName': fullName.trim(),
      'adminRole': adminRole,
      'locale': locale,
    });
  }

  Future<Map<String, dynamic>> inviteBusinessMember({
    required String email,
    required String fullName,
    required String businessId,
    required List<String> businessPermissions,
    required String locale,
  }) {
    return _callMarketplacePeople('inviteBusinessMember', {
      'email': email.trim(),
      'fullName': fullName.trim(),
      'businessId': businessId,
      'businessPermissions': businessPermissions,
      'locale': locale,
    });
  }

  Future<Map<String, dynamic>> resendAccessInvitation(String invitationId) {
    return _callMarketplacePeople('resendAccessInvitation', {
      'invitationId': invitationId,
    });
  }

  Future<Map<String, dynamic>> cancelAccessInvitation(String invitationId) {
    return _callMarketplacePeople('cancelAccessInvitation', {
      'invitationId': invitationId,
    });
  }

  Future<Map<String, dynamic>> acceptAccessInvitation({
    String invitationId = '',
  }) {
    return _callMarketplacePeople('acceptAccessInvitation', {
      if (invitationId.isNotEmpty) 'invitationId': invitationId,
    });
  }

  Future<Map<String, dynamic>> transferBusinessOwnership({
    required String userId,
    required String businessId,
  }) {
    return _callMarketplacePeople('transferBusinessOwnership', {
      'userId': userId,
      'businessId': businessId,
    });
  }

  /// Gives or removes "Full access" (docs/STAFF_FULL_ACCESS.md) on one of a
  /// business's staff, with their permissions sent along unchanged. Only the
  /// business's real owner or a super admin is allowed; the server refuses
  /// anyone else.
  Future<Map<String, dynamic>> setStaffFullAccess({
    required String businessId,
    required String staffUid,
    required List<String> permissions,
    required bool fullAccess,
  }) {
    return _callMarketplacePeople('updateBusinessStaffPermissions', {
      'businessId': businessId,
      'staffUid': staffUid,
      'businessPermissions': permissions,
      'fullAccess': fullAccess,
    });
  }

  Future<Map<String, dynamic>> reviewAccountDeletion(String userId) {
    return _callMarketplacePeople('reviewAccountDeletion', {'userId': userId});
  }

  Future<Map<String, dynamic>> finalizeAccountDeletion({
    required String userId,
    required String reason,
  }) {
    return _callMarketplacePeople('finalizeAccountDeletion', {
      'userId': userId,
      'confirmation': userId,
      if (reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
  }

  Future<Map<String, dynamic>> _callMarketplacePeople(
    String callableName,
    Map<String, dynamic> payload,
  ) async {
    final response = await _functions.httpsCallable(callableName).call(payload);
    final data = response.data;
    if (data is Map) {
      return Map<String, dynamic>.from(data);
    }
    throw StateError('Invalid marketplace people response.');
  }
}
