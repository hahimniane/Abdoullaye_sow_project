// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get welcomeBack => 'Welcome Back';

  @override
  String get signInToAccount => 'Sign in to your account';

  @override
  String get accountLoginTitle => 'Account Login';

  @override
  String get accountLoginSubtitle =>
      'Sign in to access saved receipts, track activity, and manage staff tools.';

  @override
  String get email => 'Email';

  @override
  String get enterEmail => 'Enter your email';

  @override
  String get password => 'Password';

  @override
  String get enterPassword => 'Enter your password';

  @override
  String get signIn => 'Sign In';

  @override
  String get forgotPassword => 'Forgot Password?';

  @override
  String get pleaseEnterEmail => 'Please enter your email';

  @override
  String get pleaseEnterValidEmail => 'Please enter a valid email';

  @override
  String get pleaseEnterPassword => 'Please enter your password';

  @override
  String get passwordMinLength => 'Password must be at least 6 characters';

  @override
  String get forgotPasswordTitle => 'Forgot Password?';

  @override
  String get enterEmailToReset => 'Enter your email to reset your password';

  @override
  String get resetPassword => 'Reset Password';

  @override
  String get backToLogin => 'Back to Login';

  @override
  String get emailSent => 'Email Sent!';

  @override
  String get emailSentMessage =>
      'We\'ve sent a password reset link to your email address. Please check your inbox and follow the instructions.';

  @override
  String get language => 'Language';

  @override
  String get english => 'English';

  @override
  String get pplTitle => 'Price list';

  @override
  String get pplSubtitle => 'What you charge per country, by sea and by air';

  @override
  String get pplNeedsCheckBanner =>
      'Laawol set up your prices - please check them.';

  @override
  String get pplLooksRight => 'Looks right';

  @override
  String get pplCheckedDone => 'Thanks. Your price list is marked as checked.';

  @override
  String get pplSave => 'Save prices';

  @override
  String get pplSaving => 'Saving...';

  @override
  String get pplSaved => 'Prices saved.';

  @override
  String get pplUnsaved => 'Unsaved changes';

  @override
  String get pplLoadFailed => 'Could not load the price list.';

  @override
  String get pplNoCountries => 'No destination countries yet';

  @override
  String get pplNoCountriesHint =>
      'Add the countries you ship to in Services and coverage first.';

  @override
  String get pplReadOnly => 'Only the owner or an admin can change prices.';

  @override
  String get pplItemsTitle => 'Items';

  @override
  String get pplItemsHint =>
      'A fixed price for something you carry, like a phone or a TV.';

  @override
  String get pplNoItems => 'No items yet';

  @override
  String get pplAddItem => 'Add an item';

  @override
  String get pplNewItem => 'New item';

  @override
  String get pplEditItem => 'Edit item';

  @override
  String get pplItemName => 'Name';

  @override
  String get pplItemNameHint => 'Phone, TV 43 in, Laptop';

  @override
  String get pplItemCategory => 'Category';

  @override
  String get pplItemPrice => 'Price';

  @override
  String get pplItemCovers => 'Covers up to (lb), optional';

  @override
  String get pplItemCoversHint =>
      'Each item up to this weight costs the fixed price. Extra pounds are charged at the category\'s price per pound.';

  @override
  String pplItemCoversUpTo(Object lb) {
    return 'up to $lb lb each';
  }

  @override
  String get pplItemDone => 'Done';

  @override
  String get pplRemoveItem => 'Remove';

  @override
  String get pplPerLbTitle => 'Price per pound';

  @override
  String get pplPerLbHint =>
      'Charged by weight at the counter, once the package is weighed. Leave blank for \"ask me\": your staff quote it.';

  @override
  String get pplDepartureTitle => 'Departure days';

  @override
  String get pplDepartureHint =>
      'The days a shipment leaves. Customers see the next one.';

  @override
  String get pplEveryWeek => 'Every week';

  @override
  String pplEveryNWeeks(int n) {
    return 'Every $n weeks';
  }

  @override
  String get pplRepeat => 'Repeat';

  @override
  String get pplAnchorDate => 'A day it leaves';

  @override
  String get pplAnchorHint => 'Needed to count the weeks.';

  @override
  String get pplPickDate => 'Pick a date';

  @override
  String get pplClearDate => 'Clear';

  @override
  String get pplHistoryTitle => 'History';

  @override
  String get pplHistoryNone => 'No changes yet';

  @override
  String pplHistorySaved(Object who) {
    return 'Saved by $who';
  }

  @override
  String pplHistoryChecked(Object who) {
    return 'Marked as checked by $who';
  }

  @override
  String pplHistoryLaawol(Object name) {
    return '$name (Laawol)';
  }

  @override
  String pplHistoryCountries(Object countries) {
    return 'Changed: $countries';
  }

  @override
  String get pplErrPriceListInvalid => 'The price list could not be read.';

  @override
  String get pplErrCountryUnknown => 'That country is not one you ship to.';

  @override
  String get pplErrModeInvalid => 'Choose Sea or Air.';

  @override
  String get pplErrTooManyRoutes => 'Too many countries in one price list.';

  @override
  String get pplErrTooManyItems => 'A route can hold at most 60 items.';

  @override
  String get pplErrLabelRequired => 'Give every item a name.';

  @override
  String get pplErrLabelTooLong => 'An item name is too long (60 characters).';

  @override
  String get pplErrLabelDuplicate => 'Two items have the same name.';

  @override
  String get pplErrCategoryInvalid => 'Choose a category for every item.';

  @override
  String get pplErrPriceInvalid => 'Enter a price between \$0.01 and \$10,000.';

  @override
  String get pplErrIncludedInvalid =>
      'The weight a price covers must be 0 to 500 lb.';

  @override
  String get pplErrPerLbInvalid =>
      'Enter a price per pound between \$0.01 and \$1,000.';

  @override
  String get pplErrDepartureInvalid =>
      'Pick the days it leaves, and how many weeks apart.';

  @override
  String get pplErrItemUnknown => 'That item is no longer on the price list.';

  @override
  String get pplErrQuantityInvalid => 'Enter how many (1 to 50).';

  @override
  String get pplErrWeightInvalid =>
      'Enter the weight in pounds (0.1 to 2,000).';

  @override
  String pplComingTodayTitle(int count) {
    return 'Coming today · $count';
  }

  @override
  String get pplWeightLb => 'Weight (lb)';

  @override
  String get pplWeightHelper =>
      'Fills the price from your price list. You can change it.';

  @override
  String get pplPlannedDeparture => 'Planned departure (optional)';

  @override
  String get pplPlannedDepartureHint =>
      'Customers comparing businesses see this as the next departure.';

  @override
  String pplPlannedDepartureOn(Object date) {
    return 'Departs $date';
  }

  @override
  String get pplErrPlannedDeparture =>
      'Pick a real day for the planned departure.';

  @override
  String get french => 'French';

  @override
  String get welcomeToBusinessServices => 'Welcome to Business Services';

  @override
  String get chooseServiceToStart => 'Choose a service to get started';

  @override
  String get servicesTab => 'Services';

  @override
  String get activityTab => 'Activity';

  @override
  String get serviceOverview => 'Service Overview';

  @override
  String get parkACar => 'Park a Car';

  @override
  String get sendBarrelsToGuinea => 'Send Barrels to Guinea';

  @override
  String get transportCarsToGuinea => 'Transport Cars to Guinea';

  @override
  String get sellCars => 'Sell Cars';

  @override
  String get carParkingService => 'Car Parking Service';

  @override
  String get enterCarDetailsToGenerateReceipt =>
      'Enter car details to generate receipt';

  @override
  String get printReceipt => 'Print Receipt';

  @override
  String get name => 'Name';

  @override
  String get make => 'Make';

  @override
  String get model => 'Model';

  @override
  String get year => 'Year';

  @override
  String get vinNumber => 'VIN Number';

  @override
  String get scanVin => 'Scan VIN';

  @override
  String get decodeVin => 'Decode VIN';

  @override
  String get scanVinText => 'Scan VIN text';

  @override
  String get scanVinInstructions =>
      'Align the VIN barcode inside the frame. If there is no barcode, use text scan.';

  @override
  String get useManualEntry => 'Use manual entry';

  @override
  String get vinScanNoResult =>
      'No VIN was found. Try again or enter it manually.';

  @override
  String get vinScanFailed =>
      'VIN scan failed. Try again or enter it manually.';

  @override
  String get vinCameraUnavailable =>
      'Camera is unavailable. You can still enter the VIN manually.';

  @override
  String get invalidVinNumber =>
      'Enter a valid 17-character VIN without I, O, or Q.';

  @override
  String get vinDecodeFailed =>
      'VIN could not be decoded. You can still enter the vehicle details manually.';

  @override
  String get vinDecoded => 'VIN decoded.';

  @override
  String vinDecodedVehicle(Object vehicle) {
    return 'VIN decoded: $vehicle';
  }

  @override
  String get vinMatchReview =>
      'Review the decoded details and complete any fields that did not match the catalog.';

  @override
  String get decodedVinDetails => 'Decoded VIN details';

  @override
  String get vehicle => 'Vehicle';

  @override
  String get bodyStyle => 'Body style';

  @override
  String get engine => 'Engine';

  @override
  String get parkingDate => 'Parking Date';

  @override
  String get parkingDateTime => 'Parking Date & Time';

  @override
  String get selectDateTime => 'Select Date & Time';

  @override
  String get receiptGenerated =>
      'Receipt generated and sent to printer successfully!';

  @override
  String errorGeneratingReceipt(Object error) {
    return 'Error generating receipt: $error';
  }

  @override
  String get pleaseEnterOwnerName => 'Please enter the owner name';

  @override
  String get pleaseEnterCarMake => 'Please enter the car make';

  @override
  String get pleaseEnterCarModel => 'Please enter the car model';

  @override
  String get pleaseEnterCarYear => 'Please enter the car year';

  @override
  String get pleaseEnterVinNumber => 'Please enter the VIN number';

  @override
  String get pleaseEnterSenderName => 'Please enter the sender name';

  @override
  String get pleaseEnterSenderAddress => 'Please enter the sender address';

  @override
  String get pleaseEnterReceiverName => 'Please enter the receiver name';

  @override
  String get pleaseEnterReceiverPhone =>
      'Please enter the receiver phone number';

  @override
  String get pleaseEnterPrice => 'Please enter the price';

  @override
  String get pleaseEnterValidNumber => 'Please enter a valid number';

  @override
  String shipmentSavedWithTracking(Object trackingCode) {
    return 'Shipment saved. Tracking number: $trackingCode';
  }

  @override
  String shipmentSavedReceiptUnavailable(Object trackingCode) {
    return 'Shipment saved. Tracking number: $trackingCode. The receipt could not be opened, but your payment and shipment are safe.';
  }

  @override
  String failedToSaveShipment(Object error) {
    return 'Failed to save shipment: $error';
  }

  @override
  String parkingSavedWithTracking(Object trackingCode) {
    return 'Parking record saved. Tracking number: $trackingCode';
  }

  @override
  String get barrelShipmentDetails => 'Barrel Shipment Details';

  @override
  String get senderInformation => 'Sender Information';

  @override
  String get receiverInformation => 'Receiver Information';

  @override
  String get shipmentSummary => 'Shipment Summary';

  @override
  String get createdOnLabel => 'Created on';

  @override
  String get statusLabel => 'Status';

  @override
  String get updateShipment => 'Update Shipment';

  @override
  String get reprintReceipt => 'Reprint Receipt';

  @override
  String get shipmentUpdatedSuccessfully => 'Shipment updated successfully!';

  @override
  String failedToUpdateShipment(Object error) {
    return 'Failed to update shipment: $error';
  }

  @override
  String get trackingNumber => 'Tracking Number';

  @override
  String get trackingNumberCopied => 'Tracking number copied to clipboard';

  @override
  String get copyVin => 'Copy VIN';

  @override
  String get copyName => 'Copy name';

  @override
  String get vinCopied => 'VIN copied to clipboard';

  @override
  String get nameCopied => 'Name copied to clipboard';

  @override
  String get shipmentStatusNotStarted => 'Not started';

  @override
  String get shipmentStatusPending => 'Pending';

  @override
  String get shipmentStatusInTransit => 'In Transit';

  @override
  String get shipmentStatusCompleted => 'Completed';

  @override
  String get shipmentStatusCompletedNotice =>
      'This shipment is marked as completed and can no longer be edited.';

  @override
  String get done => 'Done';

  @override
  String get account => 'Account';

  @override
  String get role => 'Role';

  @override
  String get logout => 'Logout';

  @override
  String get signOutOfAccount => 'Sign out of your account';

  @override
  String get accountOptionalMessage =>
      'Create an optional account to save receipts and sync your activity across devices.';

  @override
  String get customer => 'Customer';

  @override
  String get staff => 'Staff';

  @override
  String get barrelShippingService => 'Barrel Shipping Service';

  @override
  String get enterShippingDetailsForGuinea =>
      'Enter shipping details for Guinea';

  @override
  String get submit => 'Submit';

  @override
  String get senderName => 'Sender Name';

  @override
  String get address => 'Address';

  @override
  String get receiverName => 'Receiver Name';

  @override
  String get receiverPhone => 'Receiver Phone';

  @override
  String get price => 'Price';

  @override
  String get carTransportService => 'Car Transport Service';

  @override
  String get enterCarTransportDetailsForGuinea =>
      'Enter car transport details for Guinea';

  @override
  String get ownerName => 'Owner Name';

  @override
  String get carMake => 'Car Make';

  @override
  String get carModel => 'Car Model';

  @override
  String get carYear => 'Car Year';

  @override
  String get transportDate => 'Transport Date';

  @override
  String get carSalesService => 'Car Sales Service';

  @override
  String get availableCars => 'Available Cars';

  @override
  String get browsePurchaseReserve =>
      'Browse inventory, reserve a viewing time, or buy directly from the app.';

  @override
  String get inStock => 'In stock';

  @override
  String get viewings => 'Viewings';

  @override
  String get byAppointment => 'By appointment';

  @override
  String get filters => 'Filters';

  @override
  String get clearFilters => 'Clear';

  @override
  String get applyFilters => 'Apply Filters';

  @override
  String filteredResults(Object count) {
    return '$count filters active';
  }

  @override
  String get yearRange => 'Year range';

  @override
  String get minYear => 'Min year';

  @override
  String get maxYear => 'Max year';

  @override
  String get maxPrice => 'Max price';

  @override
  String get sortBy => 'Sort by';

  @override
  String get newestYear => 'Newest year';

  @override
  String get oldestYear => 'Oldest year';

  @override
  String get priceLowToHigh => 'Price: low to high';

  @override
  String get priceHighToLow => 'Price: high to low';

  @override
  String get browseAvailableCarsForSale => 'Browse available cars for sale';

  @override
  String get searchCars => 'Search cars...';

  @override
  String get chatWithSeller => 'Chat with Seller';

  @override
  String get toyotaCamry => 'Toyota Camry';

  @override
  String get hondaAccord => 'Honda Accord';

  @override
  String get fordEscape => 'Ford Escape';

  @override
  String yearLabel(Object year) {
    return 'Year: $year';
  }

  @override
  String mileageLabel(Object mileage) {
    return 'Mileage: $mileage';
  }

  @override
  String get mileage => 'mileage';

  @override
  String get carDetails => 'Car Details';

  @override
  String get contactSeller => 'Contact Seller';

  @override
  String get viewMorePhotos => 'View More Photos';

  @override
  String get carDescription => 'Car Description';

  @override
  String get features => 'Features';

  @override
  String get contactInfo => 'Contact Information';

  @override
  String get sendWhatsAppMessage => 'Send WhatsApp Message';

  @override
  String whatsAppMessage(Object carPrice, Object carTitle, Object carYear) {
    return 'Hi! I\'m interested in the $carTitle ($carYear) for $carPrice. Can you provide more details?';
  }

  @override
  String get noResultsFound => 'No results found';

  @override
  String get tryDifferentSearch => 'Try a different search term';

  @override
  String get home => 'Home';

  @override
  String get settings => 'Settings';

  @override
  String get navHome => 'Home';

  @override
  String get navCars => 'Cars';

  @override
  String get navBarrels => 'Barrels';

  @override
  String get navPurchases => 'Purchases';

  @override
  String get navTracking => 'Tracking';

  @override
  String get navBusiness => 'Business';

  @override
  String get navUsers => 'Users';

  @override
  String get navSettings => 'Settings';

  @override
  String get appInformation => 'App Information';

  @override
  String get appVersion => 'App Version';

  @override
  String get companyName => 'Company Name';

  @override
  String get contactUs => 'Contact Us';

  @override
  String get phoneNumber => 'Phone Number';

  @override
  String get emailAddress => 'Email Address';

  @override
  String get about => 'About';

  @override
  String get privacyPolicy => 'Privacy Policy';

  @override
  String get termsOfService => 'Terms of Service';

  @override
  String get legalAndPrivacy => 'Legal & privacy';

  @override
  String get privacyPolicySubtitle => 'How Laawol handles your information';

  @override
  String get termsOfServiceSubtitle => 'Rules for using the Laawol platform';

  @override
  String get openLegalLinkFailed =>
      'This page could not be opened. Please try again.';

  @override
  String get accountManagement => 'Account management';

  @override
  String get deleteAccount => 'Delete account';

  @override
  String get deleteAccountSubtitle =>
      'Permanently delete your account and personal data';

  @override
  String get deleteAccountTitle => 'Delete your Laawol account?';

  @override
  String get deleteAccountExplanation =>
      'This starts permanent account deletion. You will be signed out, and access to your account will end.';

  @override
  String get deleteAccountRetentionNotice =>
      'Completed payment and service records may be retained when required for accounting, refunds, disputes, fraud prevention, or law. All other associated personal data will be deleted or anonymized within 30 days.';

  @override
  String get enterPasswordToDelete => 'Enter your password to confirm';

  @override
  String get confirmDeleteAccount => 'Request deletion';

  @override
  String get accountDeletionRequestedTitle => 'Deletion requested';

  @override
  String get accountDeletionRequestedMessage =>
      'Your request was received. Laawol will delete or anonymize eligible account data within 30 days. You are now signed out.';

  @override
  String get accountDeletionWrongPassword => 'The password is incorrect.';

  @override
  String get accountDeletionRecentLoginRequired =>
      'Please sign in again, then retry account deletion.';

  @override
  String get accountDeletionAdminBlocked =>
      'A platform administrator account must be removed by another super admin.';

  @override
  String get accountDeletionFailed =>
      'We could not start account deletion. Please try again or contact support.';

  @override
  String get manageCars => 'Manage Cars';

  @override
  String get recentActivity => 'Recent Activity';

  @override
  String get filterAll => 'All';

  @override
  String get trackSearchHint => 'Search tracking, receiver, country';

  @override
  String get filterInProgress => 'In progress';

  @override
  String get filterDelivered => 'Delivered';

  @override
  String get allDestinations => 'All destinations';

  @override
  String get noShipmentsMatchFilters => 'No shipments match your filters';

  @override
  String get ordersTitle => 'My orders';

  @override
  String get ordersSearchHint => 'Search orders, business, country';

  @override
  String get ordersEmpty => 'Your paid orders appear here';

  @override
  String get ordersNoMatch => 'No orders match your filters';

  @override
  String get orderTypeCars => 'Cars';

  @override
  String get orderTypeBarrels => 'Barrels';

  @override
  String get orderTypeFreight => 'Freight';

  @override
  String get orderTypeTransport => 'Transport';

  @override
  String get orderTypeParking => 'Parking';

  @override
  String get orderStatusPending => 'Pending';

  @override
  String get orderStatusActive => 'Active';

  @override
  String get orderStatusInTransit => 'In transit';

  @override
  String get orderStatusCompleted => 'Completed';

  @override
  String get orderStatusCancelled => 'Cancelled';

  @override
  String get orderStatusRefunded => 'Refunded';

  @override
  String get orderLeaveReviewCta => 'Leave a review';

  @override
  String get orderReviewedBadge => 'Reviewed';

  @override
  String get reviews => 'Reviews';

  @override
  String get reviewComposerTitle => 'Leave a review';

  @override
  String get reviewRatingLabel => 'How would you rate this service?';

  @override
  String get reviewRatingRequired => 'Please select a star rating.';

  @override
  String get reviewCommentHint => 'Tell us about your experience';

  @override
  String get reviewCommentRequired => 'Please write a short comment.';

  @override
  String get reviewSubmitButton => 'Submit review';

  @override
  String get reviewSubmitSuccess => 'Thanks for your review!';

  @override
  String get reviewSubmitFailed =>
      'We could not submit your review. Please try again.';

  @override
  String get reviewAlreadySubmitted => 'You already reviewed this order.';

  @override
  String get reviewOrderNotCompleted => 'This order is not completed yet.';

  @override
  String get reviewsSectionTitle => 'Customer reviews';

  @override
  String get reviewsEmpty => 'No reviews yet.';

  @override
  String get reviewFlagButton => 'Report';

  @override
  String get reviewFlagDialogTitle => 'Report this review';

  @override
  String get reviewFlagReasonHint => 'Why are you reporting this review?';

  @override
  String get reviewFlagSubmit => 'Submit report';

  @override
  String get reviewFlagSubmitted => 'Thanks, we\'ll take a look.';

  @override
  String get filterParking => 'Parked Cars';

  @override
  String get filterBarrels => 'Barrel Shipments';

  @override
  String get filterFreight => 'Freight';

  @override
  String get filterTransport => 'Car Transport';

  @override
  String get filterSales => 'Car Sales';

  @override
  String get totalCars => 'Total Cars';

  @override
  String get activeCars => 'Active cars';

  @override
  String get inactiveCars => 'Inactive Cars';

  @override
  String get processing => 'Processing';

  @override
  String get completed => 'Completed';

  @override
  String get noRecordsYet =>
      'No records yet. Start logging activities to see them here.';

  @override
  String get noOpenRecords =>
      'Nothing open right now. Completed and older records are below.';

  @override
  String get activityShowHistory => 'Show completed and older records';

  @override
  String get activityLoadMoreHistory => 'Load older records';

  @override
  String get activityHistoryEnd => 'No older records.';

  @override
  String get activityHistoryLoadFailed =>
      'Couldn\'t load older records. Try again.';

  @override
  String get marketplaceLoadMoreCars => 'Load more cars';

  @override
  String get recordReference => 'Reference';

  @override
  String get active => 'Active';

  @override
  String get inactive => 'Inactive';

  @override
  String get addNewCar => 'Add New Car';

  @override
  String get carTitle => 'Car Title';

  @override
  String get cancel => 'Cancel';

  @override
  String get add => 'Add';

  @override
  String get invalidCredentials => 'Invalid email or password';

  @override
  String get backToCustomerHome => 'Back to Customer Home';

  @override
  String get trackShipment => 'Track Shipment';

  @override
  String get tracking => 'Tracking';

  @override
  String get userManagement => 'User Management';

  @override
  String get setAsCustomer => 'Set as customer';

  @override
  String get setAsStaff => 'Set as staff';

  @override
  String get setAsAdmin => 'Set as Admin';

  @override
  String get addStaffMember => 'Add Staff Member';

  @override
  String get users => 'Users';

  @override
  String get noUsersFound => 'No users found.';

  @override
  String get enterStaffEmail => 'Enter staff email';

  @override
  String get enterTemporaryPassword => 'Enter temporary password';

  @override
  String userRoleUpdated(Object role) {
    return 'User role updated to $role';
  }

  @override
  String failedToUpdateUserRole(Object error) {
    return 'Failed to update user role: $error';
  }

  @override
  String get deleteUser => 'Delete user';

  @override
  String get confirmDeletion => 'Confirm Deletion';

  @override
  String confirmDeleteUser(Object email) {
    return 'Are you sure you want to delete the user $email?';
  }

  @override
  String get delete => 'Delete';

  @override
  String userDeleted(Object email) {
    return 'User $email deleted successfully';
  }

  @override
  String failedToDeleteUser(Object error) {
    return 'Failed to delete user: $error';
  }

  @override
  String get staffMemberAddedSuccessfully => 'Staff member added successfully!';

  @override
  String failedToAddStaffMember(String error) {
    return 'Failed to add staff member: $error';
  }

  @override
  String get admin => 'Admin';

  @override
  String get signUp => 'Sign Up';

  @override
  String get createAccount => 'Create Account';

  @override
  String get signUpToGetStarted =>
      'Create a free account with the details we need to reserve viewings and record purchases.';

  @override
  String get fullName => 'Full Name';

  @override
  String get enterFullName => 'Enter your full name';

  @override
  String get pleaseEnterFullName => 'Please enter your full name';

  @override
  String get enterPhoneNumber => 'Enter your phone number';

  @override
  String get pleaseEnterPhoneNumber => 'Please enter a valid phone number';

  @override
  String get confirmPassword => 'Confirm Password';

  @override
  String get reEnterPassword => 'Re-enter your password';

  @override
  String get pleaseConfirmPassword => 'Please confirm your password';

  @override
  String get passwordsDoNotMatch => 'Passwords do not match';

  @override
  String get alreadyHaveAccount => 'Already have an account?';

  @override
  String get dontHaveAccount => 'Don\'t have an account?';

  @override
  String get accountCreatedSuccessfully => 'Account created successfully!';

  @override
  String transportRequestSavedWithTracking(Object trackingCode) {
    return 'Transport request saved with tracking code: $trackingCode';
  }

  @override
  String failedToSaveTransport(Object error) {
    return 'Failed to save transport request: $error';
  }

  @override
  String get transportUpdatedSuccessfully =>
      'Transport request updated successfully!';

  @override
  String failedToUpdateTransport(Object error) {
    return 'Failed to update transport request: $error';
  }

  @override
  String get updateTransport => 'Update Transport';

  @override
  String get transportStatusCompletedNotice =>
      'This transport request is marked as completed and can no longer be edited.';

  @override
  String get transportRequestDetails => 'Car Transport Details';

  @override
  String operationFailed(Object error) {
    return 'Something went wrong: $error';
  }

  @override
  String get activate => 'Activate';

  @override
  String get deactivate => 'Deactivate';

  @override
  String get activateSuccess => 'Car status set to active.';

  @override
  String get deactivateSuccess => 'Car status set to inactive.';

  @override
  String get carCreated => 'Car added successfully!';

  @override
  String get carUpdated => 'Car updated successfully!';

  @override
  String get saleRecorded => 'Sale information saved.';

  @override
  String get requiredField => 'This field is required';

  @override
  String get soldCars => 'Sold Cars';

  @override
  String get markAsSold => 'Mark as sold';

  @override
  String get sold => 'Sold';

  @override
  String get carMileage => 'Mileage';

  @override
  String get rebuiltTitle => 'Rebuilt title';

  @override
  String get rebuiltTitleQuestion => 'Rebuilt title?';

  @override
  String get rebuiltTitleYes => 'Yes — rebuilt title';

  @override
  String get rebuiltTitleNo => 'No — not a rebuilt title';

  @override
  String get rebuiltTitleUnknown => 'Not provided';

  @override
  String get rebuiltTitleDisclosureHelp =>
      'Required. Buyers will see this disclosure.';

  @override
  String get sellingPrice => 'Listing Price';

  @override
  String get carFeaturesHint => 'Features (comma separated)';

  @override
  String get carImagesHint => 'Image URLs (comma separated)';

  @override
  String get contactName => 'Contact Name';

  @override
  String get contactPhone => 'Contact phone';

  @override
  String get contactEmail => 'Contact Email';

  @override
  String get saveCar => 'Save Car';

  @override
  String get updateCar => 'Update Car';

  @override
  String get editCar => 'Edit Car';

  @override
  String get addCar => 'Add Car';

  @override
  String get customerName => 'Customer Name';

  @override
  String get customerPhone => 'Customer Phone';

  @override
  String get customerEmail => 'Customer Email';

  @override
  String get customerEmailOptional => 'Customer Email (optional)';

  @override
  String get customerAddressOptional => 'Customer Address (optional)';

  @override
  String get salePrice => 'Sale Price';

  @override
  String get saleDate => 'Sale Date';

  @override
  String get additionalNotes => 'Additional Notes';

  @override
  String get confirmSale => 'Confirm Sale';

  @override
  String get noCarsFound => 'No cars yet';

  @override
  String get addYourFirstCar => 'Add your first car to get started.';

  @override
  String get noCarsAvailable => 'No cars are currently available.';

  @override
  String get checkBackSoon => 'Check back soon for new inventory.';

  @override
  String get contactUnavailable => 'Contact unavailable';

  @override
  String get noDescriptionAvailable => 'No description available.';

  @override
  String get noFeaturesAvailable => 'No features listed.';

  @override
  String get soldInfo => 'Sale Details';

  @override
  String soldTo(Object name) {
    return 'Sold to $name';
  }

  @override
  String soldOn(Object date) {
    return 'Sold on $date';
  }

  @override
  String soldPriceLabel(Object price) {
    return 'Sale price: $price';
  }

  @override
  String get imagesLabel => 'Images';

  @override
  String get addImages => 'Add Images';

  @override
  String get noImagesSelected => 'No images selected yet.';

  @override
  String get addImagesPrompt => 'Please add at least one image.';

  @override
  String get coverLabel => 'Cover';

  @override
  String get setAsCover => 'Set as cover';

  @override
  String get reserved => 'Reserved';

  @override
  String get reserveWithDeposit => 'Reserve with deposit';

  @override
  String get reserveWithPaidHold => 'Reserve with paid hold';

  @override
  String get loginRequiredForDeposit =>
      'Please sign in before paying a deposit.';

  @override
  String get reserveThisCar => 'Reserve this car';

  @override
  String depositSummary(Object amount) {
    return 'A refundable reservation deposit of $amount is required to hold this vehicle.';
  }

  @override
  String get payDeposit => 'Pay Deposit';

  @override
  String get reservationComplete =>
      'Deposit received. Your reservation is now active.';

  @override
  String get loginRequiredForPurchase =>
      'Please sign in before purchasing this car.';

  @override
  String get purchaseThisCar => 'Purchase this car';

  @override
  String get reserveViewing => 'Reserve a viewing';

  @override
  String get reserveViewingSummary =>
      'Choose an available time to come view this vehicle. We will hold the car for your appointment.';

  @override
  String get selectViewingTime => 'Available viewing times';

  @override
  String get selectViewingTimeRequired => 'Please select a viewing time.';

  @override
  String get confirmViewingReservation => 'Confirm Viewing';

  @override
  String viewingReservationComplete(Object time) {
    return 'Your viewing is reserved for $time.';
  }

  @override
  String get youHaveViewingReserved => 'You already reserved a viewing';

  @override
  String get currentViewingTime => 'Current viewing time';

  @override
  String get changeOrCancelViewingToBookNew =>
      'To schedule another viewing for this listing, change the current time or cancel this viewing first.';

  @override
  String get accountRequiredTitle => 'Sign in to continue';

  @override
  String get accountRequiredReserveMessage =>
      'Create an account or sign in so we can save your viewing appointment and keep the car reserved for you.';

  @override
  String get accountRequiredPurchaseMessage =>
      'Create an account or sign in so we can securely record your purchase and show it in My Purchases.';

  @override
  String get phoneRequiredForReservation => 'Phone number required to continue';

  @override
  String purchaseSummary(Object amount) {
    return 'You will pay the full vehicle price of $amount with secure checkout.';
  }

  @override
  String get secureStripeCheckout =>
      'Secure Stripe checkout. Your purchase is recorded after payment succeeds.';

  @override
  String get payNow => 'Pay Now';

  @override
  String get purchaseComplete => 'Payment received. This car is now purchased.';

  @override
  String get checkoutUnavailable =>
      'We could not start checkout right now. Please try again in a moment.';

  @override
  String get carAlreadyReserved =>
      'This car already has an active reservation.';

  @override
  String get carNoLongerAvailable => 'This car is no longer available';

  @override
  String get destinationCountry => 'Destination Country';

  @override
  String get destinationCountriesUnavailable =>
      'Destination options are not available right now. Please try again in a moment.';

  @override
  String get sendBarrels => 'Send Barrels';

  @override
  String get enterShippingDetails => 'Enter shipping details';

  @override
  String get transportCars => 'Transport Cars';

  @override
  String get enterCarTransportDetails => 'Enter car transport details';

  @override
  String get cars => 'Cars';

  @override
  String get myPurchases => 'My Purchases';

  @override
  String get hubViewingsSubtitle => 'Appointments to see a car';

  @override
  String get myCarViewings => 'Car viewings';

  @override
  String get noCarViewingsYet =>
      'No car viewings yet. Ask to see a car from its listing.';

  @override
  String get noPurchasesYet => 'No car purchases yet.';

  @override
  String get purchaseHistoryUnavailable =>
      'We could not load your purchase history right now. Please try again after your account finishes syncing.';

  @override
  String depositPaid(Object amount, Object status) {
    return 'Payment: $amount ($status)';
  }

  @override
  String get purchases => 'Purchases';

  @override
  String get purchaseReservations => 'Car Purchases';

  @override
  String get purchaseUpdated => 'Purchase updated.';

  @override
  String get cancelled => 'Cancelled';

  @override
  String get refunded => 'Refunded';

  @override
  String get staffTools => 'Staff Tools';

  @override
  String get destinationCountries => 'Destination Countries';

  @override
  String get manageDestinationCountries =>
      'Manage countries available in customer forms.';

  @override
  String get countriesSeeded => 'Country catalog added.';

  @override
  String get countryName => 'Country Name';

  @override
  String get countryCode => 'Country Code';

  @override
  String get selectBusinessCountry => 'Select your business country';

  @override
  String get selectBusinessCity => 'Select your business city';

  @override
  String get selectBusinessState => 'Select your business state';

  @override
  String get selectCountryFirst => 'Select country first';

  @override
  String get enterBusinessStreet => 'Enter the business street address';

  @override
  String get enterValidHeadquartersAddress =>
      'Add a complete headquarters address so customers can drop off items.';

  @override
  String get seedDefaultCountries => 'Seed All Countries';

  @override
  String get save => 'Save';

  @override
  String get signOutQuestion => 'Sign out?';

  @override
  String get signOutConfirmMessage =>
      'You will need to sign in again before managing shipments, wallet money, purchases, or business tools.';

  @override
  String get confirmSignOut => 'Sign out';

  @override
  String get walletTitle => 'Wallet';

  @override
  String get walletSubtitle => 'View credits and return money to card';

  @override
  String get businesses => 'Businesses';

  @override
  String get businessesSubtitle => 'Approve and manage marketplace businesses';

  @override
  String get businessProfile => 'Business profile';

  @override
  String get businessProfileSubtitle =>
      'Manage profile, services, destinations, and team';

  @override
  String get businessAdmin => 'Business admin';

  @override
  String get chooseAtLeastOneService => 'Choose at least one service.';

  @override
  String get businessProfileSaved => 'Business profile saved.';

  @override
  String get featureBlurbRequired =>
      'Enter a short blurb under 140 characters.';

  @override
  String get featureConsentRequired => 'Consent is required before requesting.';

  @override
  String get featureLogoRequired => 'Upload a logo before requesting.';

  @override
  String get featureRequestSent => 'Featuring request sent for admin review.';

  @override
  String get featuredOnWebsite => 'Featured on the website';

  @override
  String get featureApprovedMessage =>
      'Your business is approved for public featuring.';

  @override
  String get featureRequestedMessage =>
      'Your request is waiting for admin review.';

  @override
  String get featureDefaultMessage =>
      'Request a public marketing card on Laawol Digital.';

  @override
  String featureAdminNote(Object note) {
    return 'Admin note: $note';
  }

  @override
  String get uploadLogo => 'Upload logo';

  @override
  String get changeLogo => 'Change logo';

  @override
  String get shortPublicBlurb => 'Short public blurb';

  @override
  String get shortPublicBlurbHelper => 'One sentence customers can safely see.';

  @override
  String get featureConsentLabel =>
      'I consent to this business being featured publicly.';

  @override
  String get sendingFeatureRequest => 'Sending request';

  @override
  String get requestFeaturing => 'Request featuring';

  @override
  String get noBusinessProfileAssigned => 'No business profile is assigned.';

  @override
  String get businessProfileNotFound => 'Business profile not found.';

  @override
  String get destinationsAndShippingFees => 'Destinations and services';

  @override
  String get team => 'Team';

  @override
  String get addStaffMemberButton => 'Add staff member';

  @override
  String get noTeamMembersYet => 'No team members yet.';

  @override
  String get details => 'Details';

  @override
  String get businessName => 'Business name';

  @override
  String get businessPhone => 'Business phone';

  @override
  String get businessEmail => 'Business email';

  @override
  String get website => 'Website';

  @override
  String get serviceNote => 'Service note';

  @override
  String get noServicesEnabledYet => 'No services are enabled yet.';

  @override
  String get requestReturnToCard => 'Request return to card';

  @override
  String get keepInWallet => 'Keep in wallet';

  @override
  String couldNotRequestRefund(Object error) {
    return 'Could not request refund: $error';
  }

  @override
  String get returnWalletBalance => 'Return wallet balance';

  @override
  String walletReturnMessage(Object amount) {
    return '$amount will be requested back to the original card. Your wallet balance will move into pending refund.';
  }

  @override
  String returnToCardRequested(Object amount) {
    return '$amount return to card requested.';
  }

  @override
  String get walletBusinessBlocked =>
      'Wallets are for customer refund credits. Business finance tools are available in the platform dashboard.';

  @override
  String get availableBalance => 'Available balance';

  @override
  String pendingReturnToCard(Object amount) {
    return '$amount pending return to card';
  }

  @override
  String get requestingReturn => 'Requesting return';

  @override
  String get returnMoneyToCard => 'Return money to card';

  @override
  String get walletCreditsInfoWithBalance =>
      'Wallet credits come from shipment price differences. You can keep the credit here or request it back to your original card.';

  @override
  String get walletCreditsInfoEmpty =>
      'Refund credits from future shipment changes will appear here.';

  @override
  String get activity => 'Activity';

  @override
  String get destinationRefund => 'Destination refund';

  @override
  String destinationRefundWithCode(Object trackingCode) {
    return 'Destination refund • $trackingCode';
  }

  @override
  String get returnToCardRequestedStatus => 'Return to card requested';

  @override
  String get returnedToCard => 'Returned to card';

  @override
  String get noWalletActivityYet => 'No wallet activity yet.';

  @override
  String get walletActivityUnavailable =>
      'We could not load your wallet activity right now. Please try again in a moment.';

  @override
  String get signInToViewWallet => 'Sign in to view your wallet.';

  @override
  String get decline => 'Decline';

  @override
  String get accept => 'Accept';

  @override
  String get saveShipmentChangesQuestion => 'Save shipment changes?';

  @override
  String get saveShipmentChangesMessage =>
      'This will update the shipment details. Destination changes may adjust the customer wallet or payment totals.';

  @override
  String get saveChanges => 'Save changes';

  @override
  String get sender => 'Sender';

  @override
  String get senderQuestion => 'Who is sending the barrel?';

  @override
  String get pickup => 'Pickup';

  @override
  String get pickupAddress => 'Pickup address';

  @override
  String get receiver => 'Receiver';

  @override
  String get receiverQuestion => 'Who should receive it overseas?';

  @override
  String get destination => 'Destination';

  @override
  String get staffControls => 'Staff controls';

  @override
  String get trackingUpdatesTitle => 'Tracking updates';

  @override
  String get trackingUpdatesEmpty => 'No updates yet.';

  @override
  String get addTrackingUpdate => 'Add update';

  @override
  String get trackingUpdateAdded => 'Tracking update added.';

  @override
  String get trackingUpdateLabel => 'What happened';

  @override
  String get trackingUpdateLabelHint => 'e.g. Departed origin port';

  @override
  String get trackingUpdateLabelRequired => 'Please describe what happened.';

  @override
  String get trackingUpdateLocation => 'Location (optional)';

  @override
  String get trackingUpdateNotes => 'Notes (optional)';

  @override
  String get containerTrackingTitle => 'Automated container tracking';

  @override
  String get containerTrackingDescription =>
      'Enter the container, booking, or bill of lading number from the carrier to get automatic tracking updates.';

  @override
  String get containerNumberLabel => 'Container / booking / BOL number';

  @override
  String get containerNumberHint => 'e.g. MSKU1234567';

  @override
  String get carrierCodeOptionalLabel => 'Carrier SCAC code (optional)';

  @override
  String get startTrackingButton => 'Start tracking';

  @override
  String get containerNumberRequired => 'Enter a valid tracking number.';

  @override
  String get containerTrackingStarted => 'Automated tracking started.';

  @override
  String get automatedTrackingActive => 'Automated tracking active';

  @override
  String get automatedTrackingUpdatesPending =>
      'Automated updates are not yet flowing for this carrier account. Add manual updates below in the meantime.';

  @override
  String get shippingBusiness => 'Shipping business';

  @override
  String get currentBusiness => 'Current business';

  @override
  String get newRoute => 'New route';

  @override
  String get copyTrackingNumber => 'Copy tracking number';

  @override
  String get receipt => 'Receipt';

  @override
  String get dropOffOffice => 'Drop-off office';

  @override
  String get requestBarrelShipmentQuestion => 'Request barrel shipment?';

  @override
  String get requestBarrelShipmentMessage =>
      'This will create the shipment and start payment for the estimated total.';

  @override
  String get payAndRequest => 'Pay and request';

  @override
  String get pickUp => 'Pick up';

  @override
  String get bringToOffice => 'Bring to office';

  @override
  String get locationPermissionDenied => 'Location permission denied.';

  @override
  String get couldNotGetLocation => 'Could not get location. Try again.';

  @override
  String get pickupAddressInNyc => 'Pickup address in NYC';

  @override
  String get submitTransportRequestQuestion => 'Submit transport request?';

  @override
  String get submitTransportRequestMessage =>
      'This will create a transport request for staff to manage and track.';

  @override
  String get submitRequest => 'Submit request';

  @override
  String get barrelShippingPrice => 'Barrel shipping price';

  @override
  String get minDeliveryDays => 'Min delivery days';

  @override
  String get maxDeliveryDays => 'Max delivery days';

  @override
  String get officeAddress => 'Office address';

  @override
  String get barrelPickupPricing => 'Barrel pickup pricing';

  @override
  String get searchCountriesCodesFlags => 'Search countries, codes, or flags';

  @override
  String get business => 'Business';

  @override
  String get status => 'Status';

  @override
  String get pending => 'Pending';

  @override
  String get approved => 'Approved';

  @override
  String get suspended => 'Suspended';

  @override
  String get saveBusiness => 'Save business';

  @override
  String get addBusiness => 'Add business';

  @override
  String get updatePurchaseStatusQuestion => 'Update purchase status?';

  @override
  String updatePurchaseStatusMessage(Object carTitle, Object status) {
    return 'This will mark $carTitle as $status and update the related car record.';
  }

  @override
  String get updateStatus => 'Update status';

  @override
  String get accountProfile => 'Account profile';

  @override
  String get profileSaved => 'Profile saved.';

  @override
  String get phone => 'Phone';

  @override
  String get addPlatformManager => 'Add platform manager';

  @override
  String get createAdminSubtitle =>
      'Create another admin who can manage the platform';

  @override
  String get addBusinessStaff => 'Add business staff';

  @override
  String get createStaffSubtitle => 'Create a staff login under a business';

  @override
  String get noUsersMatch => 'No users match this view.';

  @override
  String get manager => 'Manager';

  @override
  String get managers => 'Managers';

  @override
  String get owners => 'Owners';

  @override
  String get all => 'All';

  @override
  String get businessStaff => 'Business staff';

  @override
  String get searchUsersHint => 'Search name, email, phone, business';

  @override
  String get userActions => 'User actions';

  @override
  String get setAsPlatformManager => 'Set as platform manager';

  @override
  String get userId => 'User ID';

  @override
  String get chooseStaffBusiness => 'Choose a business';

  @override
  String get ownerAccount => 'Owner account';

  @override
  String get ownerFullName => 'Owner full name';

  @override
  String get ownerPhone => 'Owner phone';

  @override
  String get ownerEmail => 'Owner email';

  @override
  String get servicesYouOffer => 'Services you offer';

  @override
  String get submitBusinessApplicationQuestion =>
      'Submit business application?';

  @override
  String get submitBusinessApplicationMessage =>
      'This will create your business account request and open dashboard setup for the selected services.';

  @override
  String get submitApplication => 'Submit application';

  @override
  String get chooseAtLeastOneBusinessService =>
      'Choose at least one business service.';

  @override
  String get reserveViewingQuestion => 'Reserve viewing?';

  @override
  String get reserveViewingConfirmMessage =>
      'This will reserve your selected viewing time for this car.';

  @override
  String get purchaseCarQuestion => 'Purchase this car?';

  @override
  String get purchaseCarConfirmMessage =>
      'This will start checkout and create a purchase record for this car.';

  @override
  String get continueToPayment => 'Continue to payment';

  @override
  String get signUpFailedTryAgain => 'Sign up failed. Please try again.';

  @override
  String get noApprovedDestinationsAvailable =>
      'No active approved business destinations are available.';

  @override
  String get trackingNumberCopiedShort => 'Tracking number copied.';

  @override
  String get copy => 'Copy';

  @override
  String get activeShort => 'Active';

  @override
  String get pickupShort => 'Pickup';

  @override
  String get doneShort => 'Done';

  @override
  String get platformDashboard => 'Platform dashboard';

  @override
  String get platformDashboardSubtitle =>
      'Applications, businesses, operations, refunds, and marketplace health.';

  @override
  String get pendingBusinesses => 'Pending businesses';

  @override
  String get approvedBusinesses => 'Approved businesses';

  @override
  String get customers => 'Customers';

  @override
  String get openShipments => 'Open shipments';

  @override
  String get pendingPurchases => 'Pending purchases';

  @override
  String get refundRequests => 'Refund requests';

  @override
  String get refundRequest => 'Refund request';

  @override
  String amountLabel(Object amount) {
    return 'Amount: $amount';
  }

  @override
  String customerLabel(Object customer) {
    return 'Customer: $customer';
  }

  @override
  String statusLabelValue(Object status) {
    return 'Status: $status';
  }

  @override
  String businessLabel(Object business) {
    return 'Business: $business';
  }

  @override
  String get close => 'Close';

  @override
  String get platformManagerCreated => 'Platform manager created.';

  @override
  String get temporaryPassword => 'Temporary password';

  @override
  String get actionQueue => 'Action queue';

  @override
  String get review => 'Review';

  @override
  String get businessManagement => 'Business management';

  @override
  String get openFullList => 'Open full list';

  @override
  String get financeReadiness => 'Finance readiness';

  @override
  String get recentOperations => 'Recent operations';

  @override
  String get businessReviewSaved => 'Business review saved.';

  @override
  String get reviewAction => 'Review action';

  @override
  String get approve => 'Approve';

  @override
  String get suspend => 'Suspend';

  @override
  String get reject => 'Reject';

  @override
  String get sharedBarrelManageRequests => 'Manage requests';

  @override
  String get sharedBarrelJoinRequests => 'Join requests';

  @override
  String get sharedBarrelJoinRequestsHelp =>
      'Approve or reject customers waiting to join this shared barrel.';

  @override
  String get sharedBarrelNoPendingRequests =>
      'No join requests are waiting for approval.';

  @override
  String get sharedBarrelRequestApproved => 'Join request approved.';

  @override
  String get sharedBarrelRequestRejected =>
      'Join request rejected. The deposit will be sent for refund.';

  @override
  String get sharedBarrelRequestDecisionFailed =>
      'Could not update this request. Please try again.';

  @override
  String sharedBarrelRequestedShareCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count shares requested',
      one: '1 share requested',
    );
    return '$_temp0';
  }

  @override
  String sharedBarrelPaidDeposit(Object amount) {
    return 'Deposit paid: $amount';
  }

  @override
  String get sharedBarrelCancelPool => 'Cancel pool';

  @override
  String get sharedBarrelCancelTitle => 'Cancel this shared barrel?';

  @override
  String sharedBarrelCancelForfeitureMessage(Object amount) {
    return 'If you cancel now, your $amount deposit will be forfeited. This cannot be undone.';
  }

  @override
  String get sharedBarrelKeepPool => 'Keep pool';

  @override
  String get sharedBarrelCancelAndForfeit => 'Cancel and forfeit deposit';

  @override
  String get requestChanges => 'Request changes';

  @override
  String get reviewNote => 'Review note';

  @override
  String requestId(Object id) {
    return 'Request ID: $id';
  }

  @override
  String get finalReceiptGenerated =>
      'Final receipt generated and status set to completed.';

  @override
  String get updateRecord => 'Update Record';

  @override
  String get generateFinalReceipt => 'Generate Final Receipt';

  @override
  String get parkingStartDate => 'Parking Start Date';

  @override
  String get parkingEndDate => 'Parking End Date';

  @override
  String get businessMoreTools => 'More tools';

  @override
  String get businessReviewsTitle => 'Reviews';

  @override
  String get businessReviewsEmpty =>
      'No reviews yet. They appear here once customers rate a job.';

  @override
  String businessReviewsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count reviews',
      one: '1 review',
    );
    return '$_temp0';
  }

  @override
  String get businessPeopleTitle => 'People';

  @override
  String get businessServicesCoverageTitle => 'Services & coverage';

  @override
  String get businessListingsTitle => 'Vehicle listings';

  @override
  String get businessPurchasesTitle => 'Purchases & viewings';

  @override
  String get businessRecordNotFound =>
      'That record is no longer available, so here is the list it came from.';

  @override
  String get lotLedgerTitle => 'Lot ledger';

  @override
  String get businessOfficesTitle => 'Offices & pickup points';

  @override
  String get lotSavedCustomers => 'Saved customers';

  @override
  String get lotTheirCars => 'Their cars';

  @override
  String get lotOpenReceipt => 'Receipt';

  @override
  String get lotOpenInvoice => 'Invoice';

  @override
  String get lotDocumentCouldNotBeOpened =>
      'The receipt could not be opened. Try again in a moment.';

  @override
  String get lotUseThisCustomer => 'Use this customer';

  @override
  String get parkingEndDateOptional => 'Parking end date (optional)';

  @override
  String get parkingOpenEnded => 'Open-ended';

  @override
  String get parkingOpenEndedHint =>
      'Leave blank for an open-ended stay — bill it through today whenever you like.';

  @override
  String get parkingClearEndDate => 'Clear end date';

  @override
  String get costPerDay => 'Cost Per Day (\$)';

  @override
  String get selectCountriesAddFees =>
      'Choose countries and select what this business offers for each destination.';

  @override
  String activeDestinationsHaveFees(Object priced, Object total) {
    return '$priced of $total active destinations have services configured.';
  }

  @override
  String get selectDestinationCountries => 'Select destination services';

  @override
  String get manageDestinationsFees => 'Manage destinations and services';

  @override
  String get officeLocations => 'Office locations';

  @override
  String get addOfficeLocation => 'Add office location';

  @override
  String get editOfficeLocation => 'Edit office location';

  @override
  String get manageOfficeLocations => 'Manage office locations';

  @override
  String get officeLocationHelp =>
      'Where can customers physically drop off items?';

  @override
  String get addOfficeLocationsHelp =>
      'Additional offices are optional. Customers already drop off at your headquarters address unless you add extra locations.';

  @override
  String get locationName => 'Location name';

  @override
  String activeOfficeLocationsCount(num count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'locations',
      one: 'location',
    );
    return '$count active office $_temp0.';
  }

  @override
  String get chooseALocation => 'Choose a location';

  @override
  String locationsAvailableChooseOne(Object count) {
    return '$count locations available — choose one';
  }

  @override
  String get dropOffLocationsLoading => 'Loading drop-off locations…';

  @override
  String get dropOffLocationsLoadFailed =>
      'Drop-off locations could not be loaded.';

  @override
  String get servicesForDestination => 'Services for this destination';

  @override
  String get servicesForDestinationHelp =>
      'Turn on only what this business offers for this country.';

  @override
  String get enableBusinessServiceBeforeDestination =>
      'Enable barrel shipping or car transport on the business profile before configuring destination coverage.';

  @override
  String get destinationServiceCoverageTitle => 'Destination services';

  @override
  String get destinationServiceCoverageSubtitle =>
      'Set which services are available for this country and add rates where needed.';

  @override
  String get offerBarrelShipping => 'Barrel shipping';

  @override
  String get barrelShippingDestinationHelper =>
      'Customers can send barrels to this country.';

  @override
  String get offerFreightAir => 'Freight by air';

  @override
  String get freightAirDestinationHelper =>
      'Customers can ship parcels by air to this country.';

  @override
  String get offerFreightSea => 'Freight by sea';

  @override
  String get freightSeaDestinationHelper =>
      'Customers can ship parcels by sea to this country.';

  @override
  String get offerCarTransportDestination => 'Ship cars to this country';

  @override
  String get carTransportDestinationHelper =>
      'Customers can request a car transport quote for this country.';

  @override
  String get freightAirRatePerKg => 'Air freight rate per kg';

  @override
  String get freightSeaRatePerKg => 'Sea freight rate per kg';

  @override
  String get chooseAtLeastOneDestinationService =>
      'Choose at least one service for this destination.';

  @override
  String destinationServiceRateRequired(Object service) {
    return 'Add a rate for $service.';
  }

  @override
  String destinationServiceRateGreaterThanZero(Object service) {
    return '$service needs a rate greater than 0.';
  }

  @override
  String get destinationBarrelService => 'Barrel';

  @override
  String get destinationFreightAir => 'Air freight';

  @override
  String get destinationFreightSea => 'Sea freight';

  @override
  String get destinationCarTransport => 'Car transport';

  @override
  String destinationServicePriceSummary(Object service, Object price) {
    return '$service: $price';
  }

  @override
  String destinationServiceRateSummary(Object service, Object rate) {
    return '$service: $rate/kg';
  }

  @override
  String get noDestinationServicesConfigured => 'No services configured';

  @override
  String get businessNameRequired => 'Business name is required';

  @override
  String get businessPhoneRequired => 'Business phone is required';

  @override
  String get validBusinessPhoneRequired =>
      'Please enter a valid business phone';

  @override
  String get pickupCollectNyc => 'We will collect it from a NYC address.';

  @override
  String get pickupBringOffice => 'You will bring it to the office.';

  @override
  String get pleaseEnterPickupAddress => 'Please enter the pickup address';

  @override
  String get pleaseIncludeNycBoroughZip =>
      'Please include the NYC borough or ZIP code';

  @override
  String get pleaseChoosePickupDateTime => 'Please choose pickup date and time';

  @override
  String get pickupTimeFuture => 'Pickup time must be in the future';

  @override
  String get destinationSubtitleEstimateRoute =>
      'Choose the country so we can estimate the route.';

  @override
  String get pickupAddressNycHint => 'e.g. 3184 Webster Ave, Bronx, NY 10467';

  @override
  String get pleaseAskStaffSetBarrelPrice =>
      'Please ask staff to set a barrel shipping price for this destination before saving.';

  @override
  String get staffControlsSubtitle => 'Update internal status and final price.';

  @override
  String get officeDropOff => 'Office drop-off';

  @override
  String deliveryWithLabel(Object label) {
    return 'Delivery $label';
  }

  @override
  String get addBarrelFeeBeforeActivating =>
      'Add a barrel shipping fee before activating.';

  @override
  String get activeDestinationsNeedFee =>
      'Active destinations need a barrel shipping fee greater than 0.';

  @override
  String get addMinimumDeliveryDays => 'Add minimum delivery days.';

  @override
  String get addMaximumDeliveryDays => 'Add maximum delivery days.';

  @override
  String get useWholeCalendarDays => 'Use whole calendar days.';

  @override
  String get deliveryDaysGreaterThanZero =>
      'Delivery days must be greater than 0.';

  @override
  String get maxDaysAtLeastMin => 'Maximum days must be at least the minimum.';

  @override
  String get firebaseDeniedDeployRules =>
      'Firebase denied access. Deploy the local Firestore rules and functions, then seed the country catalog.';

  @override
  String get optionalDeliveryEstimateNote =>
      'Optional calendar-day estimate shown to customers.';

  @override
  String pickupPriceLabel(Object borough) {
    return '$borough pickup price';
  }

  @override
  String get editBusiness => 'Edit business';

  @override
  String get nameLabel => 'Name';

  @override
  String get businessesEmpty => 'No businesses yet.';

  @override
  String get chooseStaffBusinessMessage =>
      'Choose the business this staff member belongs to.';

  @override
  String get phoneNumberRequired => 'Please enter a phone number';

  @override
  String get pleaseSelectCarMake => 'Please select car make';

  @override
  String get pleaseSelectCarModel => 'Please select car model';

  @override
  String get pleaseSelectYear => 'Please select year';

  @override
  String get ownerNameRequired => 'Please enter owner name';

  @override
  String get carIdentityRequired =>
      'Please make sure car make, model, and year are selected.';

  @override
  String get recordUpdated => 'Record updated successfully!';

  @override
  String failedToUpdateRecord(Object error) {
    return 'Failed to update record: $error';
  }

  @override
  String get addParkingEndAndDailyCost =>
      'Please add an end date and daily cost first.';

  @override
  String get carIdentityReceiptRequired =>
      'Car make, model, and year must be set before generating a receipt.';

  @override
  String get endDateBeforeStart => 'End date cannot be before start date.';

  @override
  String get finalReceiptGeneratedCompleted =>
      'Final receipt generated and status set to completed.';

  @override
  String failedToGenerateReceipt(Object error) {
    return 'Failed to generate receipt: $error';
  }

  @override
  String get costPerDayCurrency => 'Cost Per Day (\$)';

  @override
  String get carParkingReceipt => 'CAR PARKING RECEIPT';

  @override
  String get businessServices => 'Business Services';

  @override
  String get receiptDetails => 'Receipt Details';

  @override
  String get receiptNumber => 'Receipt Number:';

  @override
  String get trackingNumberPdf => 'Tracking Number:';

  @override
  String get generatedOn => 'Generated On:';

  @override
  String get carInformation => 'Car Information';

  @override
  String get ownerNamePdf => 'Owner Name:';

  @override
  String get carMakePdf => 'Car Make:';

  @override
  String get carModelPdf => 'Car Model:';

  @override
  String get yearPdf => 'Year:';

  @override
  String get vinNumberPdf => 'VIN Number:';

  @override
  String get parkingStartPdf => 'Parking Start:';

  @override
  String get parkingEndPdf => 'Parking End:';

  @override
  String get totalDaysPdf => 'Total Days:';

  @override
  String get billingSummary => 'Billing Summary';

  @override
  String get costPerDayPdf => 'Cost per Day:';

  @override
  String get totalCostPdf => 'Total Cost:';

  @override
  String get dateTimePdf => 'Date & Time:';

  @override
  String get parkingStatusActive => 'Parking Status: ACTIVE';

  @override
  String get vehicleSuccessfullyParked =>
      'Vehicle has been successfully parked';

  @override
  String get termsAndConditions => 'Terms & Conditions';

  @override
  String get parkingReceiptTerms =>
      '• This receipt serves as proof of parking\n• Vehicle will be stored securely\n• Contact us for any inquiries\n• Valid until vehicle is retrieved';

  @override
  String get peopleAndAccess => 'People & access';

  @override
  String get peopleAndAccessSubtitle =>
      'Manage marketplace identities, invitations, and account security.';

  @override
  String get platformManagers => 'Platform managers';

  @override
  String platformManagersCount(Object count) {
    return '$count people with full platform access';
  }

  @override
  String get businessTeam => 'Business team';

  @override
  String businessTeamCount(Object count) {
    return '$count owner/staff accounts';
  }

  @override
  String customerAccountsCount(Object count) {
    return '$count shared marketplace customer accounts';
  }

  @override
  String get noEmail => 'No email';

  @override
  String get platformManager => 'Platform manager';

  @override
  String get businessOwner => 'Business owner';

  @override
  String get unassignedBusiness => 'Unassigned business';

  @override
  String currentDestinationShipping(Object amount) {
    return 'Current destination shipping: $amount.';
  }

  @override
  String destinationChangeCollect(Object amount) {
    return '$amount will be collected for the destination change.';
  }

  @override
  String destinationChangeCredit(Object amount) {
    return '$amount will be credited to your wallet.';
  }

  @override
  String destinationChangePaid(Object amount) {
    return 'Shipment updated. $amount difference paid.';
  }

  @override
  String destinationChangeCredited(Object amount) {
    return 'Shipment updated. $amount is on its way back to your card.';
  }

  @override
  String get shipmentDestinationUpdated => 'Shipment destination updated.';

  @override
  String get destinationPaymentInitializationFailed =>
      'The destination payment could not be initialized. Please try again.';

  @override
  String get paidShipmentDestinationChangeRequiresSupport =>
      'This shipment has already been paid out to the business. Contact Laawol support to change its destination safely.';

  @override
  String newRouteValue(Object business, Object country) {
    return '$business to $country';
  }

  @override
  String get noMatchingBusinesses => 'No matching businesses.';

  @override
  String get noOpenShipments => 'No open shipments.';

  @override
  String get adminShipmentsLoadFailed => 'Shipments could not be loaded.';

  @override
  String get adminBusinessesLoadFailed => 'Businesses could not be loaded.';

  @override
  String get noPendingRefundRequests => 'No pending refund requests.';

  @override
  String get refundCredits => 'Refund credits';

  @override
  String get cardReturnRequest => 'Card return request';

  @override
  String get customerRefundRequest => 'Customer refund request';

  @override
  String get noBusinessApplicationsWaiting =>
      'No business applications waiting.';

  @override
  String get noPendingWalletCardReturns =>
      'No pending wallet card-return requests.';

  @override
  String get stripeConnectPlaceholders =>
      'Stripe Connect placeholders are ready for future connected account, payout, and dispute monitoring.';

  @override
  String get creating => 'Creating';

  @override
  String get createManager => 'Create manager';

  @override
  String get fullNameRequired => 'Full name is required';

  @override
  String get emailRequired => 'Email is required';

  @override
  String get validEmailRequired => 'Please enter a valid email';

  @override
  String get phoneRequired => 'Phone is required';

  @override
  String get passwordRequired => 'Password is required';

  @override
  String get services => 'Services';

  @override
  String get businessIdentitySubtitle =>
      'How customers and staff identify this business.';

  @override
  String get businessProfileDetailsSectionError =>
      'Check the highlighted business details.';

  @override
  String get businessDefaultAddressSubtitle =>
      'This is the default drop-off address for customers. Extra offices are optional.';

  @override
  String get paidHoldPricing => 'Paid hold pricing';

  @override
  String get paidHoldPricingSubtitle =>
      'Set the default deposit rule for customers holding cars.';

  @override
  String get flatFee => 'Flat fee';

  @override
  String get perDay => 'Per day';

  @override
  String get flatHoldFee => 'Flat hold fee';

  @override
  String get dailyHoldRate => 'Daily hold rate';

  @override
  String get maxDays => 'Max days';

  @override
  String get holdMaxDaysHelper => '1 to 30 days';

  @override
  String get parkingCapacityTitle => 'Parking capacity';

  @override
  String get parkingCapacitySubtitle =>
      'Set the address, spaces, and prices customers can reserve.';

  @override
  String get parkingAddress => 'Parking address';

  @override
  String get totalParkingSpaces => 'Total spaces';

  @override
  String get blockedParkingSpaces => 'Blocked spaces';

  @override
  String get dailyParkingRate => 'Daily parking rate';

  @override
  String get weeklyParkingRate => 'Weekly parking rate';

  @override
  String get monthlyParkingRate => 'Monthly parking rate';

  @override
  String get minimumParkingDays => 'Minimum days';

  @override
  String get pickupAvailable => 'Pickup available';

  @override
  String get pickupAvailableSubtitle =>
      'Customers can request vehicle pickup before parking.';

  @override
  String get pickupFee => 'Pickup fee';

  @override
  String get parkingInstructions => 'Parking instructions';

  @override
  String get enterValidParkingCapacity =>
      'Add the parking address, location, spaces, and daily rate before saving.';

  @override
  String get customerParkingTitle => 'Find parking';

  @override
  String get customerParkingSubtitle =>
      'Choose where and when you want to park. We will show businesses with open spaces.';

  @override
  String get enterCarDetailsToReserveParking =>
      'Enter car details to reserve parking';

  @override
  String get parkingCity => 'Parking city';

  @override
  String get pleaseEnterParkingCity => 'Enter the city where you want to park.';

  @override
  String get parkingStart => 'Parking start';

  @override
  String get parkingEnd => 'Parking end';

  @override
  String get searchParking => 'Search parking';

  @override
  String get searchingParking => 'Searching...';

  @override
  String get availableParkingBusinesses => 'Available parking';

  @override
  String get noParkingBusinesses =>
      'No businesses have parking available for those dates.';

  @override
  String get parkingSearchFailed => 'Parking search failed. Please try again.';

  @override
  String availableSpacesCount(Object count) {
    return '$count spaces available';
  }

  @override
  String parkingPricePerDay(Object amount) {
    return '$amount/day';
  }

  @override
  String parkingEstimatedTotal(Object amount) {
    return 'Estimated total: $amount';
  }

  @override
  String parkingDistanceMiles(Object miles) {
    return '$miles mi away';
  }

  @override
  String get reserveParking => 'Reserve parking';

  @override
  String get reservingParking => 'Reserving...';

  @override
  String parkingReservationSaved(Object trackingCode) {
    return 'Parking reserved. Tracking number: $trackingCode';
  }

  @override
  String get parkingReservationFailed =>
      'Parking could not be reserved. Please try again.';

  @override
  String get accountRequiredParking =>
      'Sign in to reserve parking and track your vehicle.';

  @override
  String get parkingDateRangeInvalid =>
      'Choose an end date after the parking start date.';

  @override
  String get chooseParkingBusiness =>
      'Choose a business with available parking.';

  @override
  String get parkingPickupRequested => 'Pickup requested';

  @override
  String get parkingPickupOptional =>
      'Request pickup if the business offers it';

  @override
  String get businessServicesSubtitle =>
      'Choose what this business can offer customers.';

  @override
  String businessServicesCount(Object count) {
    return '$count services';
  }

  @override
  String get businessProfileApprovalSubtitle =>
      'Customers will see this after platform approval.';

  @override
  String get ownerSignedInSubtitle =>
      'This business will be linked to your signed-in account.';

  @override
  String get ownerCreateLoginSubtitle =>
      'Create the owner login for this business.';

  @override
  String get servicesOfferSubtitle =>
      'Your dashboard will show pages for these services.';

  @override
  String get ownerPhoneRequired => 'Owner phone is required';

  @override
  String get walletBalance => 'Wallet balance';

  @override
  String toReceiverInCountry(Object receiver, Object country) {
    return 'To $receiver in $country';
  }

  @override
  String pickupRequestedWithDate(Object date) {
    return 'Pickup requested • $date';
  }

  @override
  String get pickupRequested => 'Pickup requested';

  @override
  String get customerDropOffAtOffice => 'Customer drop-off at office';

  @override
  String get pendingPayment => 'Pending payment';

  @override
  String get requested => 'Requested';

  @override
  String get inTransit => 'In transit';

  @override
  String get paid => 'Paid';

  @override
  String get paymentPending => 'Payment pending';

  @override
  String get paymentCancelled => 'Payment cancelled';

  @override
  String get signInToTrackShipments =>
      'Sign in to see your barrel shipment requests, receipts, and pickup status.';

  @override
  String get guestTrackingIntro =>
      'No account needed. Enter the number from your booking confirmation or receipt.';

  @override
  String get guestTrackingIdentifierLabel => 'Booking or tracking number';

  @override
  String get guestTrackingIdentifierHint => 'For example, BS-K7M4P2';

  @override
  String get guestTrackingRequired => 'Enter your booking or tracking number.';

  @override
  String get guestTrackingInvalid =>
      'Enter a valid booking or tracking number.';

  @override
  String get trackingLinkInvalid => 'This tracking link isn\'t valid.';

  @override
  String get requestLinkInvalid =>
      'This link doesn\'t work. Open the newest message we sent you on WhatsApp.';

  @override
  String get guestTrackingSubmit => 'Track';

  @override
  String get guestTrackingLoading => 'Checking status…';

  @override
  String get guestTrackingSuccessTitle => 'Tracking found';

  @override
  String get guestTrackingNotFoundTitle => 'We could not find that number';

  @override
  String get guestTrackingNotFoundBody =>
      'Check the number on your confirmation or receipt and try again.';

  @override
  String get guestTrackingRateLimited =>
      'Too many checks were made. Please wait a few minutes and try again.';

  @override
  String get guestTrackingUnavailable =>
      'Tracking is temporarily unavailable. Please try again shortly.';

  @override
  String get guestTrackingServiceLabel => 'Service';

  @override
  String get guestTrackingStatusLabel => 'Status';

  @override
  String guestTrackingUpdatedLabel(Object date) {
    return 'Last updated $date';
  }

  @override
  String get guestTrackingPrivacyNote =>
      'For privacy, guest tracking shows only the service status. Sign in to see private booking details and actions.';

  @override
  String get guestTrackingShippingTitle => 'Shipping details';

  @override
  String get guestTrackingShippingHint =>
      'You can also follow it with these on the shipping line\'s website.';

  @override
  String get guestTrackingShippingLine => 'Shipping line';

  @override
  String get guestTrackingContainerNumber => 'Container number';

  @override
  String get guestTrackingBookingNumber => 'Booking number';

  @override
  String get guestTrackingTrackAnother => 'Track another number';

  @override
  String get guestTrackingSignInUpsell => 'Sign in for full details';

  @override
  String get guestTrackingServiceBarrel => 'Barrel shipping';

  @override
  String get guestTrackingServiceFreight => 'Freight';

  @override
  String get guestTrackingServiceTransport => 'Car transport';

  @override
  String get guestTrackingServiceParking => 'Car parking';

  @override
  String get guestTrackingServiceSharedBarrel => 'Shared barrel';

  @override
  String get guestTrackingServiceFreightQuote => 'Freight quote request';

  @override
  String get guestTrackingServiceContainer => 'Container shipment';

  @override
  String get guestTrackingStageBooked => 'Booked';

  @override
  String get guestTrackingStageInTransit => 'In transit';

  @override
  String get guestTrackingStageArrived => 'Arrived';

  @override
  String get guestTrackingStageDelivered => 'Delivered';

  @override
  String get guestTrackingStageCancelled => 'Cancelled';

  @override
  String get shipmentsLoadError =>
      'We could not load your shipment requests right now. Please try again shortly.';

  @override
  String get shipmentsAppearAfterPayment =>
      'Your barrel shipment requests will appear here after payment is completed.';

  @override
  String get registerYourBusiness => 'Register your business';

  @override
  String get submittingApplication => 'Submitting application';

  @override
  String get submitBusinessApplication => 'Submit business application';

  @override
  String get businessApplicationSubmittedSetup =>
      'Business application submitted. You can set up your dashboard now.';

  @override
  String get ownerNameRequiredShort => 'Owner name is required';

  @override
  String get chooseBusinessImageFirst =>
      'Please choose a business image first.';

  @override
  String get validWebsiteRequired => 'Please enter a valid website';

  @override
  String get unknown => 'Unknown';

  @override
  String get cardReturnsSimulatedNotice =>
      'Card returns are simulated for now. Keep this pending until real Stripe refunds are connected.';

  @override
  String get noBusinessesYet => 'No businesses yet.';

  @override
  String get saving => 'Saving';

  @override
  String get saveReview => 'Save review';

  @override
  String get open => 'Open';

  @override
  String errorDetails(Object error) {
    return 'Error: $error';
  }

  @override
  String get carInventoryBasics => 'Basics';

  @override
  String get carInventoryPricing => 'Pricing';

  @override
  String get carInventoryDetails => 'Details';

  @override
  String get carInventoryFeatures => 'Features';

  @override
  String get carInventoryMedia => 'Media';

  @override
  String get carInventoryContact => 'Contact';

  @override
  String get carInventoryReview => 'Review';

  @override
  String get next => 'Next';

  @override
  String get back => 'Back';

  @override
  String get publishCar => 'Publish car';

  @override
  String get updateListing => 'Update listing';

  @override
  String stepCount(Object current, Object total) {
    return 'Step $current of $total';
  }

  @override
  String get condition => 'Condition';

  @override
  String get bodyType => 'Body type';

  @override
  String get transmission => 'Transmission';

  @override
  String get fuelType => 'Fuel type';

  @override
  String get drivetrain => 'Drivetrain';

  @override
  String get exteriorColor => 'Exterior color';

  @override
  String get interiorColor => 'Interior color';

  @override
  String get vinOptional => 'VIN (optional)';

  @override
  String get stockNumberOptional => 'Stock/reference number (optional)';

  @override
  String get negotiable => 'Negotiable';

  @override
  String get locationCity => 'City';

  @override
  String get locationState => 'State';

  @override
  String get minPrice => 'Min price';

  @override
  String get minMileage => 'Min mileage';

  @override
  String get maxMileage => 'Max mileage';

  @override
  String get dealer => 'Dealer';

  @override
  String get location => 'Location';

  @override
  String get structuredFeatures => 'Key features';

  @override
  String get customFeatures => 'Custom features';

  @override
  String get customFeaturesHint => 'Add custom features separated by commas';

  @override
  String get conditionNew => 'New';

  @override
  String get conditionUsed => 'Used';

  @override
  String get conditionCertified => 'Certified';

  @override
  String get conditionSalvage => 'Salvage';

  @override
  String get conditionExcellent => 'Excellent';

  @override
  String get conditionGood => 'Good';

  @override
  String get conditionFair => 'Fair';

  @override
  String get conditionPoor => 'Poor';

  @override
  String get bodySedan => 'Sedan';

  @override
  String get bodySuv => 'SUV';

  @override
  String get bodyTruck => 'Truck';

  @override
  String get bodyVan => 'Van';

  @override
  String get bodyCoupe => 'Coupe';

  @override
  String get bodyHatchback => 'Hatchback';

  @override
  String get bodyWagon => 'Wagon';

  @override
  String get bodyConvertible => 'Convertible';

  @override
  String get transmissionAutomatic => 'Automatic';

  @override
  String get transmissionManual => 'Manual';

  @override
  String get transmissionCvt => 'CVT';

  @override
  String get fuelGas => 'Gas';

  @override
  String get fuelDiesel => 'Diesel';

  @override
  String get fuelHybrid => 'Hybrid';

  @override
  String get fuelElectric => 'Electric';

  @override
  String get fuelPlugInHybrid => 'Plug-in hybrid';

  @override
  String get drivetrainFwd => 'FWD';

  @override
  String get drivetrainRwd => 'RWD';

  @override
  String get drivetrainAwd => 'AWD';

  @override
  String get drivetrainFourWd => '4WD';

  @override
  String get featureBackupCamera => 'Backup camera';

  @override
  String get featureBluetooth => 'Bluetooth';

  @override
  String get featureLeatherSeats => 'Leather seats';

  @override
  String get featureSunroof => 'Sunroof';

  @override
  String get featureNavigation => 'Navigation';

  @override
  String get featureHeatedSeats => 'Heated seats';

  @override
  String get featureAppleCarPlay => 'Apple CarPlay';

  @override
  String get featureAndroidAuto => 'Android Auto';

  @override
  String get featureBlindSpot => 'Blind spot monitor';

  @override
  String get featureThirdRow => 'Third row seating';

  @override
  String get featureRemoteStart => 'Remote start';

  @override
  String get featureKeylessEntry => 'Keyless entry';

  @override
  String get featureLaneAssist => 'Lane assist';

  @override
  String get featureAlloyWheels => 'Alloy wheels';

  @override
  String get featureParkingSensors => 'Parking sensors';

  @override
  String get featurePremiumAudio => 'Premium audio';

  @override
  String get positivePriceRequired => 'Price must be greater than 0.';

  @override
  String get mileageWholeNumberRequired =>
      'Mileage must be a non-negative whole number.';

  @override
  String get vinLengthRequired => 'VIN must be 17 characters.';

  @override
  String get addAtLeastOneImage =>
      'Add at least one car image before publishing.';

  @override
  String get coverImage => 'Cover image';

  @override
  String get makeCover => 'Make cover';

  @override
  String get removeImage => 'Remove image';

  @override
  String get listingPreview => 'Listing preview';

  @override
  String get readyToPublish => 'Ready to publish';

  @override
  String get missingRequiredInfo => 'Missing required information';

  @override
  String get reviewBeforePublishing =>
      'Review the listing before it goes live for customers.';

  @override
  String get listingWillStayInactive =>
      'This listing will be saved as inactive and hidden from customers.';

  @override
  String get noFilterResults => 'No cars match these filters.';

  @override
  String get clearFiltersToSeeCars => 'Clear filters to see available cars.';

  @override
  String get newestListings => 'Newest listings';

  @override
  String get mileageLowToHigh => 'Mileage: low to high';

  @override
  String get mileageHighToLow => 'Mileage: high to low';

  @override
  String get priceNegotiable => 'Price negotiable';

  @override
  String get financingAvailable => 'Financing info available';

  @override
  String get any => 'Any';

  @override
  String get uploadingCar => 'Uploading car...';

  @override
  String get fixRequiredFields => 'Please fix the required fields below.';

  @override
  String get selectStateFirst => 'Select a state first';

  @override
  String get carColorBlack => 'Black';

  @override
  String get carColorWhite => 'White';

  @override
  String get carColorSilver => 'Silver';

  @override
  String get carColorGray => 'Gray';

  @override
  String get carColorRed => 'Red';

  @override
  String get carColorBlue => 'Blue';

  @override
  String get carColorGreen => 'Green';

  @override
  String get carColorYellow => 'Yellow';

  @override
  String get carColorBrown => 'Brown';

  @override
  String get carColorBeige => 'Beige';

  @override
  String get carColorGold => 'Gold';

  @override
  String get carColorOrange => 'Orange';

  @override
  String get carColorPurple => 'Purple';

  @override
  String get carColorBurgundy => 'Burgundy';

  @override
  String get carColorOther => 'Other';

  @override
  String get otherOption => 'Other';

  @override
  String get businessLocation => 'Business location';

  @override
  String get viewingLocation => 'Viewing location';

  @override
  String get reserveCarHoldTitle => 'Paid hold after viewing';

  @override
  String get reserveCarHoldMessage =>
      'Use this after you have viewed the car and want the business to hold it while you return to complete payment. If you do not come back, the deposit may be forfeited.';

  @override
  String get reserveCarQuestion => 'Reserve this car?';

  @override
  String reserveCarConfirmMessage(Object amount) {
    return 'You will pay $amount now to hold this car. The business can keep the deposit if you do not return to complete the purchase.';
  }

  @override
  String get businessAddressLine1 => 'Business street address';

  @override
  String get postalCode => 'Postal code';

  @override
  String get useBusinessDefaultAddress => 'Use business default address';

  @override
  String get useCustomViewingAddress => 'Use a different viewing address';

  @override
  String get listingLocationSource => 'Listing location';

  @override
  String get businessAddressMissing =>
      'Add the business default address in Business profile, or choose a different viewing address.';

  @override
  String get editViewingReservation => 'Edit viewing reservation';

  @override
  String get changeViewingTime => 'Change viewing time';

  @override
  String get viewingEditCutoff =>
      'Viewing appointments can be changed until one hour before the scheduled time.';

  @override
  String get viewingReservationUpdated => 'Viewing time updated.';

  @override
  String get cannotEditViewingReservation =>
      'This viewing reservation can no longer be changed.';

  @override
  String get cancelViewingReservation => 'Cancel viewing';

  @override
  String get cancelViewingQuestion => 'Cancel this viewing?';

  @override
  String get cancelViewingConfirmMessage =>
      'This will remove your viewing appointment and make the car available for you to reserve again.';

  @override
  String get viewingReservationCancelled => 'Viewing reservation cancelled.';

  @override
  String get viewingScheduled => 'Viewing scheduled';

  @override
  String get requestHoldExtensionQuestion => 'Request hold extension?';

  @override
  String get requestHoldExtensionMessage =>
      'The business will review your new return date. If approved, you will pay any extra hold amount before the date changes.';

  @override
  String get requestExtension => 'Request extension';

  @override
  String get extensionRequestSent => 'Extension request sent.';

  @override
  String holdUntilDate(Object date) {
    return 'Hold until: $date';
  }

  @override
  String get holdReviewRequiredMessage =>
      'The hold date has passed. The business is reviewing whether the vehicle was sold or the customer did not come.';

  @override
  String get customerNoShowHoldMessage =>
      'Marked as customer did not come. The hold deposit may be forfeited.';

  @override
  String get payExtensionQuestion => 'Pay extension?';

  @override
  String get payExtensionMessage =>
      'Your hold date will update after this extension payment is complete.';

  @override
  String get payExtension => 'Pay extension';

  @override
  String get extensionPaidHoldUpdated => 'Extension paid. Hold date updated.';

  @override
  String get chooseBusinessWithShippingFee =>
      'Choose a business with an active shipping fee before payment.';

  @override
  String get processingPayment => 'Processing payment';

  @override
  String get payAndRequestShipment => 'Pay and request shipment';

  @override
  String get checkingConnection => 'Checking connection';

  @override
  String get checkingConnectionMessage =>
      'We are confirming internet access before opening the app.';

  @override
  String get noInternetConnection => 'No internet connection';

  @override
  String get noInternetMessage =>
      'This app needs an active internet connection to load your account, services, payments, and latest safety settings.';

  @override
  String get retry => 'Retry';

  @override
  String get updateAvailable => 'Update available';

  @override
  String updateAvailableMessage(Object version) {
    return 'A newer version$version is available. Update now for the latest fixes, or continue for this session.';
  }

  @override
  String get updateRequired => 'Update required';

  @override
  String updateRequiredMessage(Object version) {
    return 'This version is no longer supported. Please update$version to continue.';
  }

  @override
  String get updateNow => 'Update now';

  @override
  String get continueLabel => 'Continue';

  @override
  String get updateLinkUnavailable =>
      'The update link is not available yet. Please try again later.';

  @override
  String get emailOrPhone => 'Email or phone';

  @override
  String get enterEmailOrPhone => 'Enter your email or phone';

  @override
  String get pleaseEnterEmailOrPhone =>
      'Please enter your email or phone number';

  @override
  String get pleaseEnterValidEmailOrPhone =>
      'Please enter a valid email or phone number';

  @override
  String get saveProfile => 'Save profile';

  @override
  String get profilePhoto => 'Profile photo';

  @override
  String get changePhoto => 'Change photo';

  @override
  String get notifications => 'Notifications';

  @override
  String get notificationPreferences => 'Notification preferences';

  @override
  String get pushNotifications => 'Push notifications';

  @override
  String get emailNotifications => 'Email notifications';

  @override
  String get smsNotifications => 'SMS notifications';

  @override
  String get carActivityNotifications => 'Car purchase and reservation updates';

  @override
  String get shipmentActivityNotifications => 'Barrel shipment updates';

  @override
  String get walletActivityNotifications => 'Wallet refund updates';

  @override
  String get businessActivityNotifications => 'Business application updates';

  @override
  String get reviewActivityNotifications => 'Review requests';

  @override
  String get inventorySalesNotifications => 'Sales at my store';

  @override
  String get parkedCarAlertsNotifications => 'Cars parked by my team';

  @override
  String get packageAlertsNotifications => 'Packages saved by my team';

  @override
  String get platformActivityNotifications =>
      'Platform activity (cars, packages, sales in every business)';

  @override
  String get faceId => 'Face ID';

  @override
  String get faceIdUnlock => 'Use Face ID to unlock this app';

  @override
  String get faceIdUnavailable => 'Face ID is not available on this device';

  @override
  String get unlockWithFaceId => 'Unlock with Face ID';

  @override
  String get appLocked => 'App locked';

  @override
  String get unlockWithFaceIdMessage => 'Use Face ID to continue.';

  @override
  String get unlock => 'Unlock';

  @override
  String get favoriteCars => 'Favorite cars';

  @override
  String get favoriteCarsSubtitle => 'View vehicles you saved';

  @override
  String get noFavoriteCarsYet => 'No favorite cars yet';

  @override
  String get favoriteRemoved => 'Favorite removed';

  @override
  String get addToFavorites => 'Add to favorites';

  @override
  String get removeFromFavorites => 'Remove from favorites';

  @override
  String get enterValidPaidHoldPricing => 'Enter valid paid hold pricing.';

  @override
  String get useBusinessPaidHoldPricing => 'Use business paid hold pricing';

  @override
  String get useBusinessPaidHoldPricingSubtitle =>
      'Turn off to override hold fee for this car.';

  @override
  String get chooseReturnDate => 'Choose return date';

  @override
  String get customizeNavbar => 'Customize navbar';

  @override
  String get change => 'Change';

  @override
  String get sendFreight => 'Send freight';

  @override
  String freightBookedTracking(Object trackingCode) {
    return 'Freight booked. Tracking: $trackingCode';
  }

  @override
  String freightEstimatePaidTracking(Object trackingCode) {
    return 'Estimate paid. Tracking: $trackingCode';
  }

  @override
  String get fillSenderReceiverPhone => 'Fill sender, receiver, and phone.';

  @override
  String get enterParcelWeightKg => 'Enter the parcel weight in kg.';

  @override
  String get noFreightBusinessesYet => 'No freight businesses yet';

  @override
  String get noFreightBusinessesSubtitle =>
      'Parcel freight will appear here once a business sets its air or sea rates.';

  @override
  String get couldNotLoadFreightOptions =>
      'Could not load freight options. Check your connection and try again.';

  @override
  String get freightBookingFailed =>
      'We couldn\'t create this freight shipment. Please try again.';

  @override
  String get approvedBusiness => 'Approved business';

  @override
  String freightDeliveryEstimateDays(int minimum, int maximum) {
    return 'Delivery: $minimum-$maximum days';
  }

  @override
  String freightAirDeliveryEstimateDays(int minimum, int maximum) {
    return 'Air delivery: $minimum-$maximum days';
  }

  @override
  String freightSeaDeliveryEstimateDays(int minimum, int maximum) {
    return 'Sea delivery: $minimum-$maximum days';
  }

  @override
  String get cancelOrderTitle => 'Cancel this order?';

  @override
  String get cancelOrderHeldBody =>
      'Your card was never charged — the hold is released and you pay nothing.';

  @override
  String get cancelOrderCapturedBody =>
      'Your payment is refunded minus the card processing fee, as stated at checkout.';

  @override
  String get cancelWholeOrderHeldBody =>
      'This shipment was paid together with the rest of its order, so the whole order is cancelled. Your card was never charged — you pay nothing.';

  @override
  String get cancelWholeOrderCapturedBody =>
      'This shipment was paid together with the rest of its order, so the whole order is cancelled. Your payment is refunded minus the card processing fee.';

  @override
  String get keepOrder => 'Keep order';

  @override
  String get cancelOrderConfirm => 'Cancel order';

  @override
  String get cancelOrderFreeAction => 'Cancel order (free)';

  @override
  String get cancelOrderRefundAction => 'Cancel order (refund minus card fee)';

  @override
  String get orderCancelledFree =>
      'Order cancelled. Your card was never charged.';

  @override
  String get orderRefunded =>
      'Order cancelled. Your refund is on its way, minus the card fee.';

  @override
  String get genericError => 'Something went wrong. Please try again.';

  @override
  String get paymentHoldNotice =>
      'No charge today — the amount is reserved on your card and charged when the reservation window ends (5–7 days for most cards). Cancelling before then is free; after that, refunds lose the card processing fee.';

  @override
  String get freightSortBestRated => 'Best rated';

  @override
  String get freightSortCheapest => 'Cheapest';

  @override
  String get freightSortBestCover => 'Best cover';

  @override
  String get freightSortFastest => 'Fastest';

  @override
  String get searchBusinessOrCountry => 'Search a business or country';

  @override
  String noMatchFor(Object query) {
    return 'No match for \"$query\"';
  }

  @override
  String toDestination(Object destination) {
    return 'To $destination';
  }

  @override
  String airRatePerKg(Object rate) {
    return 'Air $rate/kg';
  }

  @override
  String seaRatePerKg(Object rate) {
    return 'Sea $rate/kg';
  }

  @override
  String get shippingMode => 'Shipping mode';

  @override
  String get invalidFreightMode => 'Choose air or sea freight.';

  @override
  String get parcelWeightKg => 'Parcel weight (kg)';

  @override
  String get estimatedPrice => 'Estimated price';

  @override
  String get estimatedWeight => 'Estimated weight';

  @override
  String get estimatedWeightKg => 'Estimated weight (kg)';

  @override
  String get estimatedTotal => 'Estimated total';

  @override
  String get freightEstimateExplanation =>
      'You are paying an estimate based on the weight you entered. The business will confirm the weight after drop-off.';

  @override
  String get payEstimate => 'Pay estimate';

  @override
  String get estimatePaid => 'Estimate paid';

  @override
  String get freightOrderDetails => 'Freight order';

  @override
  String get freightNextStep => 'Next step';

  @override
  String freightNextDropOffAtProvider(Object businessName) {
    return 'Drop off your parcel at $businessName. The business will confirm the weight after drop-off.';
  }

  @override
  String get freightNextDropOffAtBusiness =>
      'Drop off your parcel at the business location. The business will confirm the weight after drop-off.';

  @override
  String freightNextDropOffAtProviderSetPrice(Object businessName) {
    return 'Drop off your parcel at $businessName. The price for this item is set, so there is nothing left to pay.';
  }

  @override
  String get freightNextDropOffAtBusinessSetPrice =>
      'Drop off your parcel at the business location. The price for this item is set, so there is nothing left to pay.';

  @override
  String get freightNextWeightReview =>
      'The business is confirming the final weight. We will show any balance or refund here.';

  @override
  String get freightNextInTransit =>
      'Your parcel is on the way. Keep this tracking code for updates.';

  @override
  String get freightNextReadyForPickup => 'Your parcel is ready for pickup.';

  @override
  String get freightNextCompleted => 'This freight order is complete.';

  @override
  String paidEstimateAmount(Object amount) {
    return 'Paid estimate: $amount';
  }

  @override
  String estimatedWeightValue(Object weight) {
    return 'Estimated weight: $weight';
  }

  @override
  String get freightNoActionUntilWeightConfirmed =>
      'After drop-off, no action is needed until the business confirms the weight.';

  @override
  String get viewAllShipments => 'View all shipments';

  @override
  String get shipmentStillSyncing =>
      'This shipment is still syncing. You can view all shipments or try again shortly.';

  @override
  String get awaitingConfirmedWeight => 'Awaiting confirmed weight';

  @override
  String get verifiedWeight => 'Confirmed weight';

  @override
  String get finalTotal => 'Final total';

  @override
  String get additionalPaymentRequired => 'Additional payment required';

  @override
  String payBalanceAmount(Object amount) {
    return 'Pay balance of $amount';
  }

  @override
  String refundDueAmount(Object amount) {
    return 'Refund due: $amount';
  }

  @override
  String get refundProcessing => 'Refund processing';

  @override
  String get refundCompleted => 'Refund completed';

  @override
  String get freightSettled => 'Settled';

  @override
  String get shipmentHeldForBalance =>
      'Your parcel will be held until the balance is paid.';

  @override
  String get settlementNeedsAttention => 'Settlement needs attention';

  @override
  String get paymentProcessing => 'Payment processing…';

  @override
  String get couldNotPayBalance => 'Could not pay the balance. Try again.';

  @override
  String get enterWeightToSeePrice => 'Enter a weight to see the price';

  @override
  String get bookAndPay => 'Book & pay';

  @override
  String get freightDropOffNote => 'Drop your parcel at the business location.';

  @override
  String freightDropOffAddress(Object address) {
    return 'Drop-off: $address';
  }

  @override
  String freightBusinessPhone(Object phone) {
    return 'Business phone: $phone';
  }

  @override
  String get airFreight => 'Air freight';

  @override
  String get seaFreight => 'Sea freight';

  @override
  String pricePerKg(Object price) {
    return '$price / kg';
  }

  @override
  String get fasterDelivery => 'Faster delivery';

  @override
  String get lowerCost => 'Lower cost';

  @override
  String get requestCarTransport => 'Request car transport';

  @override
  String get chooseTransportDestination => 'Choose a destination for the car.';

  @override
  String get whereIsTheCarGoing => 'Where is the car going?';

  @override
  String get searchDestinationCountry => 'Search destination country';

  @override
  String get noDestinationCountriesMatch =>
      'No destination countries match your search.';

  @override
  String get transportBusinessesWillQuote =>
      'Eligible verified businesses serving this destination will receive the vehicle details and send you quotes to compare.';

  @override
  String get vehicleCondition => 'Vehicle condition';

  @override
  String get vehicleRunsAndDrives => 'Runs and drives';

  @override
  String get vehicleInoperable => 'Inoperable';

  @override
  String get preferredTransportMethod => 'Preferred transport method';

  @override
  String get openTransport => 'Open carrier';

  @override
  String get enclosedTransport => 'Enclosed carrier';

  @override
  String get pickupArea => 'Pickup city, region, or postal code';

  @override
  String get pickupAreaHint => 'For example, Bronx, NY 10467';

  @override
  String get enterPickupArea =>
      'Enter the pickup city, region, or postal code.';

  @override
  String get flexibleTransportDates => 'My dates are flexible';

  @override
  String get flexibleTransportDatesSubtitle =>
      'Businesses may quote the best available pickup window.';

  @override
  String transportMarketplaceRequestSent(Object trackingCode) {
    return 'Request $trackingCode sent to eligible businesses. You can compare their quotes in your orders.';
  }

  @override
  String get transportQuotesTitle => 'Business quotes';

  @override
  String get transportQuotesIntro =>
      'Compare the total price, timing, method, and terms before choosing a transporter.';

  @override
  String get waitingForTransportQuotes => 'Waiting for business quotes';

  @override
  String get waitingForTransportQuotesSubtitle =>
      'Eligible verified businesses can review the route and vehicle now. We will keep this order updated as quotes arrive.';

  @override
  String get couldNotLoadTransportQuotes =>
      'The business quotes could not be loaded. Try again.';

  @override
  String get estimatedPickup => 'Estimated pickup';

  @override
  String get estimatedDelivery => 'Estimated delivery';

  @override
  String get transportMethod => 'Transport method';

  @override
  String get selectTransportQuote => 'Choose this quote';

  @override
  String get selectingTransportQuote => 'Selecting quote...';

  @override
  String get confirmTransportQuoteTitle => 'Choose this transporter?';

  @override
  String confirmTransportQuoteMessage(Object businessName, Object price) {
    return 'Choose $businessName for $price? The amount is held on your card, not charged, and cancelling while it is held is free. This closes the request to other businesses.';
  }

  @override
  String get transportPaymentTitle => 'Pay to confirm your carrier';

  @override
  String transportPaymentBody(Object price) {
    return '$price is held on your card — not charged — and the carrier can only start once it is secured. Cancelling while held is free.';
  }

  @override
  String get transportPayNow => 'Pay now';

  @override
  String get transportPaymentFailed =>
      'The payment could not be completed. Nothing was charged — try again.';

  @override
  String get keepComparing => 'Keep comparing';

  @override
  String get chooseThisBusiness => 'Choose this business';

  @override
  String get couldNotSelectTransportQuote =>
      'This quote could not be selected. Check that it is still available and try again.';

  @override
  String get transportQuoteSelectedTitle => 'Transporter selected';

  @override
  String transportQuoteSelectedMessage(Object businessName, Object price) {
    return '$businessName was selected for $price. Your private contact and pickup details are now available to this business.';
  }

  @override
  String get transportRequestCancelled => 'Transport request cancelled';

  @override
  String get transportRequestCancelledSubtitle =>
      'Businesses can no longer send or revise quotes for this request.';

  @override
  String get cancelTransportRequest => 'Cancel transport request';

  @override
  String get cancellingTransportRequest => 'Cancelling request...';

  @override
  String get confirmCancelTransportRequestTitle => 'Cancel this request?';

  @override
  String get confirmCancelTransportRequestMessage =>
      'Businesses will no longer be able to send or revise quotes.';

  @override
  String get keepRequestOpen => 'Keep request open';

  @override
  String get couldNotCancelTransportRequest =>
      'The transport request could not be cancelled. Try again.';

  @override
  String get chooseBusinessAndDestination =>
      'Choose a business and destination.';

  @override
  String get selectCarMakeModelYear => 'Select the car make, model, and year.';

  @override
  String transportRequestSentToBusiness(
    Object businessName,
    Object trackingCode,
  ) {
    return 'Request sent to $businessName. Tracking $trackingCode. They will send you a price quote.';
  }

  @override
  String couldNotSendRequest(Object error) {
    return 'Could not send request: $error';
  }

  @override
  String get pickPreferredDateOptional => 'Pick a preferred date (optional)';

  @override
  String get whoShouldHandleTransport => 'Who should handle it?';

  @override
  String get theCar => 'The car';

  @override
  String get contactAndPickup => 'Contact & pickup';

  @override
  String get businessDestination => 'Business · destination';

  @override
  String get pickupAddressOptional => 'Pickup address (optional)';

  @override
  String get notesForBusinessOptional => 'Notes for the business (optional)';

  @override
  String get enterOwnerName => 'Enter the owner name';

  @override
  String get enterContactPhone => 'Enter a contact phone';

  @override
  String get sending => 'Sending...';

  @override
  String get sendRequest => 'Send request';

  @override
  String get transportQuoteNoPaymentNote =>
      'No payment now — eligible businesses send quotes and you choose which one to accept.';

  @override
  String get noTransportBusinessesYet =>
      'No business is offering car transport yet';

  @override
  String get noTransportBusinessesSubtitle =>
      'Check back soon — businesses add transport routes as they come online.';

  @override
  String get couldNotLoadTransportOptions => 'Could not load transport options';

  @override
  String get receiverWhatsAppNumberTitle =>
      'This receiver number is used on WhatsApp';

  @override
  String get receiverWhatsAppNumberSubtitle =>
      'Use this only if the receiver uses a different country number on WhatsApp.';

  @override
  String get invalidPhoneWithCountryCode =>
      'Enter a valid phone number with country code.';

  @override
  String get invalidInternationalPhone =>
      'Enter a valid international phone number.';

  @override
  String get whatsAppDifferentCountryRequiresCode =>
      'For WhatsApp numbers from another country, include + and the country code.';

  @override
  String receiverPhoneMustMatchDestination(
    Object destinationName,
    Object prefix,
  ) {
    return 'Receiver number must match $destinationName ($prefix) or mark it as a WhatsApp number.';
  }

  @override
  String get readyForPickup => 'Ready for pickup';

  @override
  String get samePickup => 'Same pickup';

  @override
  String get differentPickups => 'Different pickups';

  @override
  String boroughPickupAddress(Object borough) {
    return '$borough pickup address';
  }

  @override
  String get barrelsForThisDestination => 'Barrels for this destination';

  @override
  String get decrease => 'Decrease';

  @override
  String get increase => 'Increase';

  @override
  String get edit => 'Edit';

  @override
  String get remove => 'Remove';

  @override
  String barrelCartLine(int quantity, Object receiverName) {
    String _temp0 = intl.Intl.pluralLogic(
      quantity,
      locale: localeName,
      other: '$quantity barrels',
      one: '1 barrel',
    );
    return '$_temp0 → $receiverName';
  }

  @override
  String holdPricingSummary(Object mode, Object days) {
    return 'Hold pricing: $mode$days';
  }

  @override
  String holdDaysSuffix(Object days) {
    return ' • $days day(s)';
  }

  @override
  String get flat => 'Flat';

  @override
  String forfeitureStatusLabel(Object status) {
    return 'Forfeiture: $status';
  }

  @override
  String get holdDateReachedStaffAction =>
      'Hold date reached. Mark this vehicle as sold or mark the customer as not shown.';

  @override
  String extensionStatusLine(Object status, Object date, Object amount) {
    return 'Extension: $status$date$amount';
  }

  @override
  String dateSuffix(Object date) {
    return ' • $date';
  }

  @override
  String extraAmountSuffix(Object amount) {
    return ' • extra $amount';
  }

  @override
  String buyerHistoryLine(
    Object completed,
    Object noShows,
    Object forfeitures,
  ) {
    return 'Buyer history: $completed completed, $noShows no-show, $forfeitures forfeited';
  }

  @override
  String get customerDidNotCome => 'Customer did not come';

  @override
  String get approveExtension => 'Approve extension';

  @override
  String get rejectExtension => 'Reject extension';

  @override
  String navbarPickerInstructions(int count) {
    return 'Pick up to $count services for quick access in your bottom bar. Drag to reorder.';
  }

  @override
  String get inYourNavbar => 'In your navbar';

  @override
  String get nothingPinnedYet => 'Nothing pinned yet — add services below.';

  @override
  String get addServices => 'Add services';

  @override
  String navbarFullMessage(int count) {
    return 'Navbar is full ($count). Remove one to add another.';
  }

  @override
  String get activeDestinationsRequireFee =>
      'Active destinations require at least one configured service.';

  @override
  String get seedCountriesEmptyInstruction =>
      'Seed the full country catalog, then search and activate the destinations you serve.';

  @override
  String barrelPriceSummary(Object price) {
    return 'Barrel: $price';
  }

  @override
  String deliveryEstimateSummary(Object estimate) {
    return 'Delivery: $estimate';
  }

  @override
  String get businessProfileTitle => 'Business profile';

  @override
  String get splashTagline => 'Motorcars, barrels & passage in one place.';

  @override
  String get splashMarketplace => 'MARKETPLACE';

  @override
  String get splashOpening => 'OPENING LAAWOL';

  @override
  String get accountProfileUnavailable =>
      'The connection is slow. We could not safely load your account role.';

  @override
  String get accountProfileMissing =>
      'Your account profile is missing. Contact Laawol support.';

  @override
  String get accountProfileRetryHelp =>
      'Retry without signing out or losing your session.';

  @override
  String get addMoney => 'Add money';

  @override
  String get myOrders => 'My orders';

  @override
  String get goodMorning => 'Good morning';

  @override
  String get goodAfternoon => 'Good afternoon';

  @override
  String get goodEvening => 'Good evening';

  @override
  String get signInToYourAccount => 'Sign in to your account';

  @override
  String get accountSignInSubtitle => 'Track your orders and shipments.';

  @override
  String shippingBusinessUnavailable(Object businessName, Object countryName) {
    return '$businessName is not shipping to $countryName, and no alternate business is available yet.';
  }

  @override
  String get shippingBusinessWillChange => 'Shipping business will change';

  @override
  String shippingBusinessChangeMessage(
    Object businessName,
    Object countryName,
  ) {
    return '$businessName does not deliver to $countryName. Choose another approved business to continue.';
  }

  @override
  String get availableBusinesses => 'Available businesses';

  @override
  String deliveryLabel(Object value) {
    return 'Delivery $value';
  }

  @override
  String get pickupDateAndTime => 'Pickup date and time';

  @override
  String get shipmentEstimate => 'Shipment estimate';

  @override
  String get addProfilePicture => 'Add profile picture';

  @override
  String get registerBusinessInstead => 'Register your business instead';

  @override
  String get businessApprovalSetupNote =>
      'You can set up destinations, cars, and staff immediately. Customers will only see your business after platform approval.';

  @override
  String get businessProfilePicture => 'Business profile picture';

  @override
  String get businessProfilePictureHelper =>
      'Upload a logo or storefront image customers can recognize.';

  @override
  String get joinMarketplace => 'Join the marketplace';

  @override
  String get businessApplicationSubtitle =>
      'Apply once, prepare your operations, then go live when approved.';

  @override
  String get businessOperations => 'Business operations';

  @override
  String get businessOperationsWebNote =>
      'Opens the secure business console in your browser, where staff, payouts and destinations live.';

  @override
  String get businessServiceOverviewUnpaid => 'Unpaid';

  @override
  String get businessServiceOverviewOpen => 'Open';

  @override
  String get businessServiceOverviewShowAll => 'Show all activity';

  @override
  String get businessServiceOverviewEmpty =>
      'No services are switched on for your account yet.';

  @override
  String get businessCarsMobileNote =>
      'Vehicle listings and purchases are also available in the mobile tabs below.';

  @override
  String get openBusinessConsole => 'Open business console';

  @override
  String get openingBusinessConsole => 'Opening business console...';

  @override
  String get businessConsoleOpenFailed =>
      'Could not open the business console. Visit business.laawoldigital.com in your browser.';

  @override
  String get businessAssistantTitle => 'Assistant';

  @override
  String get businessAssistantOpen => 'Ask the assistant';

  @override
  String get businessAssistantEmptyTitle => 'How can I help today?';

  @override
  String get businessAssistantEmptyHint =>
      'I can answer questions about your operations and record work for you. Try asking me to:';

  @override
  String get businessAssistantCapabilityParkedCars =>
      'Check which cars are parked right now';

  @override
  String get businessAssistantCapabilityWalkUp =>
      'Record a walk-up parking entry';

  @override
  String get businessAssistantCapabilityTracking =>
      'Add a shipment tracking update';

  @override
  String get businessAssistantInputHint => 'Message the assistant...';

  @override
  String get businessAssistantSend => 'Send';

  @override
  String get businessAssistantConfirm => 'Confirm';

  @override
  String get businessAssistantCancel => 'Cancel';

  @override
  String get businessAssistantConfirmed => 'Confirmed';

  @override
  String get businessAssistantDeclined => 'Declined';

  @override
  String get businessAssistantError =>
      'Something went wrong. Please try again.';

  @override
  String get businessChangesRequestedBanner =>
      'A platform admin requested changes. You can keep editing your setup while the business stays hidden from customers.';

  @override
  String get businessPendingApprovalBanner =>
      'Your business is pending platform approval. You can set up destinations, cars, and staff now; customers will see it after approval.';

  @override
  String totalDaysLabel(Object days) {
    return 'Total Days: $days';
  }

  @override
  String totalCostLabel(Object cost) {
    return 'Total Cost: $cost';
  }

  @override
  String get customerRequest => 'Customer request';

  @override
  String get awaitingQuote => 'Awaiting quote';

  @override
  String get setPriceQuoteInstruction =>
      'Set a price below to send this customer a quote.';

  @override
  String get barrelOrder => 'Barrel order';

  @override
  String barrelOrderSummary(
    int barrelCount,
    int destinationCount,
    int businessCount,
  ) {
    String _temp0 = intl.Intl.pluralLogic(
      barrelCount,
      locale: localeName,
      other: '$barrelCount barrels',
      one: '1 barrel',
    );
    String _temp1 = intl.Intl.pluralLogic(
      destinationCount,
      locale: localeName,
      other: '$destinationCount destinations',
      one: '1 destination',
    );
    String _temp2 = intl.Intl.pluralLogic(
      businessCount,
      locale: localeName,
      other: '$businessCount businesses',
      one: '1 business',
    );
    return '$_temp0 • $_temp1 • $_temp2';
  }

  @override
  String get clear => 'Clear';

  @override
  String get signInToSaveBarrelShipment =>
      'Sign in or create an account so we can securely save this barrel shipment and show it in tracking.';

  @override
  String get editDestinationPickupHelp =>
      'Use Edit on each destination row to add or change that destination\'s pickup details.';

  @override
  String get businessesShippingToCountry =>
      'Businesses shipping to this country';

  @override
  String get fixedPickupPriceForBorough =>
      'Fixed pickup price for this borough';

  @override
  String get barrelRateUnavailable => 'Rate unavailable';

  @override
  String get finalPriceConfirmedByStaff =>
      'Final price will be confirmed by staff.';

  @override
  String get useWalletCredit => 'Use wallet credit';

  @override
  String get whereAreBarrelsGoing => 'Where are these barrels going?';

  @override
  String get addDestinationInstruction =>
      'Add a destination — country, business, who receives it, and how many barrels are going there.';

  @override
  String get addDestination => 'Add a destination';

  @override
  String get destinationsTitle => 'Destinations';

  @override
  String get barrelDestinationStartSummary =>
      'Start with where the barrels are going and how many you are sending.';

  @override
  String barrelDestinationSummary(int barrelCount, int destinationCount) {
    String _temp0 = intl.Intl.pluralLogic(
      barrelCount,
      locale: localeName,
      other: '$barrelCount barrels',
      one: '1 barrel',
    );
    String _temp1 = intl.Intl.pluralLogic(
      destinationCount,
      locale: localeName,
      other: '$destinationCount destinations',
      one: '1 destination',
    );
    return '$_temp0 to $_temp1.';
  }

  @override
  String get addAnotherDestination => 'Add another destination';

  @override
  String get editDestination => 'Edit destination';

  @override
  String destinationNumber(int number) {
    return 'Destination $number';
  }

  @override
  String get saveDestination => 'Save destination';

  @override
  String get addToOrder => 'Add to order';

  @override
  String holdPerDayDescription(int days, Object amount) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days-day hold',
      one: '1-day hold',
    );
    return '$_temp0 at $amount per day';
  }

  @override
  String holdFlatFeeDescription(int days) {
    return 'Flat hold fee for up to $days days';
  }

  @override
  String get pleaseChooseBusiness => 'Please choose a business';

  @override
  String get originalEstimatedCost => 'Original estimated cost';

  @override
  String get walletCredit => 'Wallet credit';

  @override
  String get cardPaymentDue => 'Card payment due';

  @override
  String get addAtLeastOneDestination =>
      'Add at least one destination to this order.';

  @override
  String get noApprovedBusinessShippingDestination =>
      'No approved business is currently shipping to this destination.';

  @override
  String get businessOptionsUnavailable =>
      'Business options are not available right now. Please try again in a moment.';

  @override
  String get gettingYourLocation => 'Getting your location...';

  @override
  String get useMyCurrentLocation => 'Use my current location';

  @override
  String get currentLocationAdded => 'Current location added';

  @override
  String get choosePickupDateAndTime => 'Choose pickup date and time';

  @override
  String get amountDueNow => 'Amount due now';

  @override
  String get estimatedCost => 'Estimated cost';

  @override
  String get supportCenter => 'Support center';

  @override
  String get supportCases => 'Support cases';

  @override
  String get supportInbox => 'Support inbox';

  @override
  String get supportInboxSubtitle =>
      'Customer issues, business replies, and admin escalations.';

  @override
  String get supportChat => 'Support chat';

  @override
  String get getHelp => 'Get help';

  @override
  String get openSupport => 'Open support';

  @override
  String get openingSupport => 'Opening support...';

  @override
  String get writeSupportMessage => 'Write a message';

  @override
  String get sendMessage => 'Send';

  @override
  String get sendingMessage => 'Sending...';

  @override
  String get supportMessageRequired => 'Write a message before sending.';

  @override
  String get supportNoCases => 'No support cases yet';

  @override
  String get supportNoCasesSubtitle =>
      'Cases appear here when customers ask a business for help.';

  @override
  String get supportSearch => 'Search support cases';

  @override
  String get supportBusinessFirst => 'Business first';

  @override
  String get supportEscalated => 'Escalated';

  @override
  String get supportResolved => 'Resolved';

  @override
  String get supportWaitingBusiness => 'Waiting for business';

  @override
  String get supportWaitingCustomer => 'Waiting for customer';

  @override
  String get supportAdminReviewing => 'Admin reviewing';

  @override
  String get supportUrgent => 'Urgent';

  @override
  String get supportNormal => 'Normal';

  @override
  String get supportLinkedRecord => 'Linked record';

  @override
  String get supportCustomer => 'Customer';

  @override
  String get supportBusiness => 'Business';

  @override
  String get supportPlatformAdmin => 'Laawol admin';

  @override
  String get supportAskPlatform => 'Ask Laawol admin to help';

  @override
  String get businessSupportAskAdmin => 'Ask platform admin';

  @override
  String get businessSupportTitle => 'Ask platform admin for help';

  @override
  String get businessSupportSubtitle =>
      'Send a support request to Laawol admins about your business account, operations, payouts, or platform access.';

  @override
  String get businessSupportSubject => 'Support subject';

  @override
  String get businessSupportSubjectRequired => 'Enter a support subject.';

  @override
  String get supportEscalating => 'Escalating...';

  @override
  String get supportEscalationTitle => 'Ask Laawol admin to help';

  @override
  String get supportEscalationSubtitle =>
      'Use this when the business cannot resolve the issue or the issue is urgent.';

  @override
  String get supportEscalationReason => 'Escalation reason';

  @override
  String get supportEscalationNote => 'Add details for the admin';

  @override
  String get supportEscalationUnavailable =>
      'Admin escalation becomes available after the business response window unless the issue is urgent.';

  @override
  String get supportEscalationUrgentOnly =>
      'Normal escalation unlocks after the business response window. Urgent reasons can be sent now.';

  @override
  String get supportAlreadyEscalatedTitle =>
      'Already escalated to Laawol admin';

  @override
  String get supportAlreadyEscalatedSubtitle =>
      'This case is already in the Laawol admin queue.';

  @override
  String get supportReasonUnresolved => 'Business did not resolve it';

  @override
  String get supportReasonFraud => 'Fraud or suspicious activity';

  @override
  String get supportReasonSafety => 'Safety concern';

  @override
  String get supportReasonAbuse => 'Abusive behavior';

  @override
  String get supportReasonPaymentNoService =>
      'Payment taken, service not provided';

  @override
  String get supportReasonBusinessUnreachable => 'Business unreachable';

  @override
  String get supportReasonTimeSensitive =>
      'Pickup or delivery is time-sensitive';

  @override
  String get supportEvidence => 'Evidence';

  @override
  String get supportAddImage => 'Add image';

  @override
  String get supportAddAttachment => 'Add attachment';

  @override
  String get supportAttachmentSheetTitle => 'Add attachment';

  @override
  String get supportPhoto => 'Photo';

  @override
  String get supportVideo => 'Video';

  @override
  String get supportFile => 'File';

  @override
  String get supportUploading => 'Uploading...';

  @override
  String get supportReviewAttachmentTitle => 'Review attachment';

  @override
  String get supportUploadAttachment => 'Upload';

  @override
  String get supportReplaceAttachment => 'Replace';

  @override
  String get supportAttachmentCaption => 'Caption (optional)';

  @override
  String get supportPreviewUnavailable =>
      'Preview unavailable. You can still upload this file.';

  @override
  String get supportUploadFailed => 'Upload failed. Try again.';

  @override
  String get supportUploadFailedNetwork =>
      'Upload failed. Check your connection and try again.';

  @override
  String get supportUploadFailedAuth =>
      'Upload failed because your sign-in expired. Sign in again, then retry.';

  @override
  String get supportUploadFailedPermission =>
      'Upload failed because your account cannot add files to this support case.';

  @override
  String get supportUploadFailedInvalidFile =>
      'Upload failed because this file type or size is not allowed.';

  @override
  String get supportUploadFailedAppVerification =>
      'Upload blocked by app verification. Update the app or contact support.';

  @override
  String get supportUploadFailedDebugAppCheck =>
      'Upload blocked by Firebase App Check. Register this debug device token, then retry.';

  @override
  String supportImagePreviewLabel(Object name) {
    return 'Image preview: $name';
  }

  @override
  String get supportRequestEvidence => 'Request evidence';

  @override
  String get supportRequestingEvidence => 'Requesting...';

  @override
  String get supportEvidenceNote => 'What should the customer add?';

  @override
  String get supportResolve => 'Mark resolved';

  @override
  String get supportResolving => 'Resolving...';

  @override
  String get supportReopen => 'Reopen';

  @override
  String get supportReopening => 'Reopening...';

  @override
  String get supportInternalNotes => 'Internal notes';

  @override
  String get supportAddInternalNote => 'Add internal note';

  @override
  String get supportSavingNote => 'Saving note...';

  @override
  String get supportNote => 'Note';

  @override
  String get supportTimeline => 'Timeline';

  @override
  String get supportActions => 'Actions';

  @override
  String get supportFilters => 'Filters';

  @override
  String get supportAllCases => 'All cases';

  @override
  String get supportSlaBreaches => 'SLA breaches';

  @override
  String get supportFraudSafety => 'Fraud and safety';

  @override
  String get supportOpenFromTransaction =>
      'Open a case with the responsible business. If unresolved, a Laawol admin can mediate.';

  @override
  String get supportCaseOpened => 'Support case opened';

  @override
  String get supportActionFailed => 'Support action failed';

  @override
  String get supportImageSource => 'Choose an image';

  @override
  String get supportCamera => 'Camera';

  @override
  String get supportGallery => 'Gallery';

  @override
  String supportReplyingTo(Object name) {
    return 'Replying to $name';
  }

  @override
  String get supportEdited => 'edited';

  @override
  String get supportReply => 'Reply';

  @override
  String get supportDeleteForMe => 'Delete for me';

  @override
  String get supportEditMessage => 'Edit message';

  @override
  String get supportSaveEdit => 'Save edit';

  @override
  String get supportCancelReply => 'Cancel reply';

  @override
  String supportCaseStatusLabel(Object status) {
    return 'Status: $status';
  }

  @override
  String get support => 'Support';

  @override
  String get supportTeam => 'Support team';

  @override
  String get supportCase => 'Support case';

  @override
  String get supportBusinessInbox => 'Business support';

  @override
  String get supportBusinessInboxSubtitle =>
      'Review customer cases, request evidence, and coordinate with Laawol support.';

  @override
  String get supportAdminQueue => 'Support queue';

  @override
  String get supportAdminQueueSubtitle =>
      'Assign, escalate, resolve, and document marketplace cases.';

  @override
  String get supportNewCase => 'New case';

  @override
  String get supportUnavailable => 'Support is unavailable';

  @override
  String get supportSignInRequired =>
      'Sign in to open and review support cases.';

  @override
  String get supportBusinessRequired =>
      'A business profile is required to use business support.';

  @override
  String get supportUnableToLoad => 'Unable to load support';

  @override
  String get supportSearchCases => 'Search cases';

  @override
  String get supportNoCasesDesc =>
      'Support conversations and updates will appear here.';

  @override
  String get supportLastMessageFallback =>
      'Open the case to continue the conversation.';

  @override
  String get supportStatusOpen => 'Open';

  @override
  String get supportStatusWaitingCustomer => 'Waiting on customer';

  @override
  String get supportStatusWaitingBusiness => 'Waiting on business';

  @override
  String get supportStatusResolved => 'Resolved';

  @override
  String get supportStatusClosed => 'Closed';

  @override
  String get supportFilterWaiting => 'Waiting';

  @override
  String get supportPriorityNormal => 'Normal';

  @override
  String get supportPriorityUrgent => 'Urgent';

  @override
  String get supportPriorityEscalated => 'Escalated';

  @override
  String get supportCategory => 'Category';

  @override
  String get supportCategoryGeneral => 'General';

  @override
  String get supportCategoryPayment => 'Payment';

  @override
  String get supportCategoryDelivery => 'Delivery';

  @override
  String get supportCategoryVehicle => 'Vehicle';

  @override
  String get supportCategoryBarrel => 'Barrel';

  @override
  String get supportCategoryTransport => 'Transport';

  @override
  String get supportCategoryRefund => 'Refund';

  @override
  String get supportAdmin => 'Admin';

  @override
  String get supportSystem => 'System';

  @override
  String get supportSubject => 'Subject';

  @override
  String get supportInitialMessage => 'Initial message';

  @override
  String get supportCreateCase => 'Create case';

  @override
  String get supportCreatingCase => 'Creating case...';

  @override
  String get supportCaseActions => 'Case actions';

  @override
  String get supportAssignToMe => 'Assign to me';

  @override
  String get supportResolveCase => 'Resolve case';

  @override
  String get supportReopenCase => 'Reopen case';

  @override
  String get supportEvidenceRequested => 'Evidence requested';

  @override
  String get supportEvidenceAttached => 'Evidence attached';

  @override
  String get supportEvidenceUploaded => 'Evidence uploaded.';

  @override
  String get supportEscalateCase => 'Escalate case';

  @override
  String get supportEscalate => 'Escalate';

  @override
  String get supportCaseEscalated => 'Case escalated.';

  @override
  String get supportEvidenceRequest => 'Evidence request';

  @override
  String get supportSendRequest => 'Send request';

  @override
  String get supportSendingRequest => 'Sending request...';

  @override
  String get supportEvidenceRequestSent => 'Evidence request sent.';

  @override
  String get supportResolutionNote => 'Resolution note';

  @override
  String get supportCaseResolved => 'Case resolved.';

  @override
  String get supportReopenReason => 'Reopen reason';

  @override
  String get supportCaseReopened => 'Case reopened.';

  @override
  String get supportCaseAssigned => 'Case assigned.';

  @override
  String get supportInternalNote => 'Internal note';

  @override
  String get supportSaveNote => 'Save note';

  @override
  String get supportInternalNoteSaved => 'Internal note saved.';

  @override
  String get supportMessage => 'Message';

  @override
  String get supportMessageHint => 'Write a message...';

  @override
  String get supportSendMessage => 'Send message';

  @override
  String get supportNoMessages => 'No messages yet';

  @override
  String get supportNoMessagesDesc =>
      'Send the first message to start this support thread.';

  @override
  String get supportNoInternalNotes => 'No internal notes';

  @override
  String get supportNoInternalNotesDesc =>
      'Admin notes for this case will appear here.';

  @override
  String get supportUnassigned => 'Unassigned';

  @override
  String get supportResolvedComposerDisabled =>
      'This case is resolved. Reopen it to send another message.';

  @override
  String get supportSystemMessage => 'System update';

  @override
  String get supportDeletedMessage => 'This message was deleted';

  @override
  String get supportAttachment => 'Attachment';

  @override
  String get supportAddEvidence => 'Add evidence';

  @override
  String get supportUploadImageEvidence => 'Upload image evidence';

  @override
  String get supportAddFileMetadata => 'Add file metadata';

  @override
  String get supportAddVoiceMetadata => 'Add voice metadata';

  @override
  String get supportImageAttachment => 'Image attachment';

  @override
  String get supportVoiceAttachment => 'Voice message';

  @override
  String get supportFileAttachment => 'File attachment';

  @override
  String get supportVideoAttachment => 'Video attachment';

  @override
  String get supportOpenAttachment => 'Open attachment';

  @override
  String supportVoiceDuration(Object duration) {
    return 'Voice $duration';
  }

  @override
  String supportAttachmentSize(Object size) {
    return '$size';
  }

  @override
  String get supportFileName => 'File name';

  @override
  String get supportFileUrl => 'File URL';

  @override
  String get supportDurationSeconds => 'Duration in seconds';

  @override
  String get supportSizeBytes => 'Size in bytes';

  @override
  String get supportFileReadFailed =>
      'Could not read that file. Please try again.';

  @override
  String get supportUnsupportedAttachmentType =>
      'Choose a PDF, text, Word, or DOCX file.';

  @override
  String get supportImageTooLarge => 'Choose an image smaller than 10 MB.';

  @override
  String get supportVideoTooLarge => 'Choose a video smaller than 50 MB.';

  @override
  String get supportDocumentTooLarge => 'Choose a document smaller than 25 MB.';

  @override
  String get supportVoiceTooLarge => 'Choose an audio file smaller than 10 MB.';

  @override
  String get supportAttach => 'Attach';

  @override
  String get supportAttaching => 'Attaching...';

  @override
  String supportPurchaseCaseSubject(Object carTitle) {
    return 'Support for $carTitle';
  }

  @override
  String get supportSharedBarrelCaseSubject => 'Shared barrel support';

  @override
  String get supportPlatformSenderName => 'Laawol support';

  @override
  String get supportBusinessSenderName => 'Business';

  @override
  String get parkingStepWhereWhen => 'Where & when';

  @override
  String get parkingStepChooseSpot => 'Choose a spot';

  @override
  String get parkingStepYourCar => 'Your car';

  @override
  String get parkingStepReview => 'Review';

  @override
  String parkingStepIndicator(Object current, Object total) {
    return 'Step $current of $total';
  }

  @override
  String get parkingContinue => 'Continue';

  @override
  String get parkingBack => 'Back';

  @override
  String get parkingReviewHeading => 'Review & reserve';

  @override
  String get parkingReviewVehicle => 'Vehicle';

  @override
  String get parkingReviewDates => 'Dates';

  @override
  String get parkingReviewPickupYes => 'Pickup requested';

  @override
  String get parkingReviewPickupNo => 'No pickup';

  @override
  String get hubGuestName => 'there';

  @override
  String get hubQuickActions => 'Quick actions';

  @override
  String get hubSendBarrel => 'Send a barrel';

  @override
  String get hubShipFullBarrel => 'Ship a full barrel home';

  @override
  String get hubBrowseCars => 'Browse cars';

  @override
  String get hubBuyVerifiedCar => 'Buy a verified car';

  @override
  String get hubFollowShipments => 'Follow your shipments';

  @override
  String get navShip => 'Ship';

  @override
  String get shipSheetTitle => 'What are you sending?';

  @override
  String get shipSheetSubtitle =>
      'Pick what’s going home and we’ll take it from there.';

  @override
  String get hubShipping => 'Shipping';

  @override
  String get hubShippingSubtitle => 'Send barrels, packages, and cars home.';

  @override
  String get hubSharedBarrels => 'Shared barrels';

  @override
  String get hubSharedBarrelsSubtitle => 'Post or join a barrel';

  @override
  String get hubFreightSubtitle => 'By weight · air or sea';

  @override
  String get hubTransportCar => 'Transport a car';

  @override
  String get hubShipCarHome => 'Ship a car home';

  @override
  String get hubCarsSubtitle =>
      'Buy a verified car or store one with a business.';

  @override
  String get hubParkCarSubtitle => 'Store with a business';

  @override
  String get homeHeroTitle => 'Send something home';

  @override
  String get homeHeroSubtitle =>
      'A barrel, a package, or a car. Pick what\'s going and we\'ll take it from there.';

  @override
  String get homeHeroCta => 'Start a shipment';

  @override
  String get homeHelpTitle => 'Need a hand?';

  @override
  String get homeHelpSubtitle => 'Message the Laawol team';

  @override
  String get homeSignInSubtitle => 'Track your orders and shipments';

  @override
  String get hubActivitySubtitle => 'Your orders, shipments, and wallet.';

  @override
  String get hubOrdersSubtitle => 'Cars, barrels, packages & more';

  @override
  String get hubWalletSubtitle => 'Balance & refunds';

  @override
  String get destinationPickupDetailsRequired =>
      'Edit each destination and add its pickup address, date, and time.';

  @override
  String get destinationPickupDetailsHelp =>
      'Edit each destination with its pickup place and date.';

  @override
  String get noShowHistory => 'No-show history';

  @override
  String get noShowHistoryMessage =>
      'If you do not return by the hold date and the business marks that you did not come, the deposit may be forfeited and this outcome may be visible to car-selling businesses.';

  @override
  String get holdUntil => 'Hold until';

  @override
  String get marketplaceResponsibilityTitle =>
      'Understand who provides this service';

  @override
  String marketplaceProviderResponsibilityBody(Object providerNames) {
    return '$providerNames is an independent business responsible for the item or service, including fulfillment, condition, delivery timing, and performance.';
  }

  @override
  String get marketplacePaymentFlowBody =>
      'Laawol helps you find businesses, collects and processes your payment, may deduct a disclosed platform fee, and may transfer the business payout later. Laawol can assist with tracking, support, refunds, and disputes.';

  @override
  String get marketplaceNoGuaranteeBody =>
      'Laawol is not the seller, carrier, or service provider and does not guarantee the business’s delivery date or performance. This does not limit rights that cannot legally be waived.';

  @override
  String get freightAutoChargeDisclosureBody =>
      'The weight you enter is an estimate. If the business confirms a different weight after pickup, Laawol will try to automatically charge the card you use today for any additional amount due. If that charge doesn’t go through, you’ll need to open the app to complete payment before your shipment can continue. If your shipment weighs less, you’ll be refunded automatically.';

  @override
  String get marketplaceResponsibilityCheckbox =>
      'I understand the business’s responsibility and want to continue.';

  @override
  String get selectedBusiness => 'The selected business';

  @override
  String get accountLegalAcceptance =>
      'I agree to Laawol’s Terms of Service and Privacy Policy, including its marketplace role.';

  @override
  String get accountLegalAcceptanceRequired =>
      'Please accept the Terms of Service and Privacy Policy to continue.';

  @override
  String get businessResponsibilityAcceptance =>
      'I understand that my business is independently responsible for its listings, prices, goods, services, fulfillment, delivery timing, permits, and customer obligations.';

  @override
  String get businessResponsibilityRequired =>
      'Confirm the business responsibility statement to submit your application.';

  @override
  String get verifyPhoneToContinueTitle => 'Verify your phone to continue';

  @override
  String get verifyPhoneToContinueBody =>
      'Shared barrels are available only to customers with a verified phone number. We’ll send a code to the number in your account.';

  @override
  String get verifyPhone => 'Verify phone';

  @override
  String get notNow => 'Not now';

  @override
  String get phoneVerificationTitle => 'Phone verification';

  @override
  String get phoneVerificationExplanation =>
      'Confirm or update the mobile number for your account. We’ll text you a one-time verification code.';

  @override
  String get phoneVerificationCountryCodeHelp =>
      'Choose the country code, then enter the mobile number.';

  @override
  String get phoneVerificationCodeSentTitle => 'Code sent';

  @override
  String phoneVerificationCodeSent(Object phone) {
    return 'Enter the 6-digit code sent to $phone.';
  }

  @override
  String get phoneVerificationCode => 'Verification code';

  @override
  String get phoneVerificationSendCode => 'Send verification code';

  @override
  String get phoneVerificationSendingCode => 'Sending code...';

  @override
  String get phoneVerificationVerifying => 'Verifying...';

  @override
  String get phoneVerificationResending => 'Resending...';

  @override
  String get phoneVerificationResent => 'A new code was sent.';

  @override
  String get phoneVerificationResend => 'Resend code';

  @override
  String phoneVerificationResendIn(int seconds) {
    return 'Resend code in ${seconds}s';
  }

  @override
  String get phoneVerificationChangeNumber => 'Change number';

  @override
  String get phoneVerificationSmsNotice =>
      'Standard SMS and data rates may apply. The code is used only to verify that this phone belongs to you.';

  @override
  String get phoneVerificationInvalidPhone =>
      'Enter a valid international phone number beginning with + and the country code.';

  @override
  String get phoneVerificationEnterCode => 'Enter the 6-digit code.';

  @override
  String get phoneVerificationInvalidCode =>
      'That code is incorrect. Check it and try again.';

  @override
  String get phoneVerificationExpiredCode =>
      'That code expired. Request a new code and try again.';

  @override
  String get phoneVerificationTooManyAttempts =>
      'Too many verification attempts. Please wait and try again later.';

  @override
  String get phoneVerificationNetworkError =>
      'Check your connection and try again.';

  @override
  String get phoneVerificationRequestTimedOut =>
      'We didn’t receive a response. Check your connection and try again.';

  @override
  String get phoneVerificationPhoneInUse =>
      'That phone number is already linked to another account.';

  @override
  String get phoneVerificationRecentLogin =>
      'For security, sign out, sign back in, and verify your phone again.';

  @override
  String get phoneVerificationAppCheck =>
      'App security check failed. Register this debug device in Firebase App Check, then reopen the app.';

  @override
  String get phoneVerificationGenericError =>
      'We couldn’t verify your phone. Please try again.';

  @override
  String get phoneVerificationSyncPending =>
      'Your code was accepted, but we couldn’t finish updating your profile. Try finishing verification again—another SMS is not required.';

  @override
  String get phoneVerificationFinish => 'Finish verification';

  @override
  String get phoneVerificationFinishing => 'Finishing verification...';

  @override
  String get phoneVerificationSavePhoneFirst =>
      'Save this phone number before verifying it.';

  @override
  String get phoneVerificationSaveAndVerify => 'Save and verify';

  @override
  String get phoneVerificationSavingNumber => 'Saving number...';

  @override
  String get phoneVerificationEditedStatus =>
      'This number has not been saved or verified.';

  @override
  String get phoneVerificationUnverifiedHelp =>
      'Verify this number to use protected account features.';

  @override
  String get phoneVerificationVerifiedHelp =>
      'This number matches the phone securely verified on your account.';

  @override
  String get phoneVerificationSuccess => 'Your phone number is verified.';

  @override
  String get phoneVerificationSuccessTitle => 'Phone verified';

  @override
  String get phoneVerificationReturnToSharedBarrels =>
      'Return to shared barrels';

  @override
  String get phoneVerificationVerified => 'Phone verified';

  @override
  String get phoneVerificationNotVerified => 'Phone not verified';

  @override
  String get phoneCountryCode => 'Country code';

  @override
  String get selectCountryCode => 'Select country code';

  @override
  String get phoneCountrySearchHint => 'Search country or code';

  @override
  String get noCountryCodesFound => 'No country codes found';

  @override
  String get sharedBarrelActionFailed =>
      'We couldn’t complete that shared-barrel action. Please try again.';

  @override
  String get sharedBarrelsLoadFailed =>
      'Check your connection and try again. Your information is safe.';

  @override
  String get sharedBarrelFormLoadFailed =>
      'We couldn’t open the shared-barrel form. Check your connection and try again.';

  @override
  String get marketplaceBalancePaymentSummary => 'Balance payment';

  @override
  String get marketplaceDestinationChangeSummary => 'Paid destination change';

  @override
  String get pickupBusinessUnavailable =>
      'This business does not offer home pickup yet. Choose office drop-off or another provider.';

  @override
  String get pickupAddressQuoteFailed =>
      'Pickup is not available for this address. Check the address or choose office drop-off.';

  @override
  String get pickupPlanSectionTitle => 'Home pickup';

  @override
  String get pickupPlanSectionSubtitle =>
      'Collecting items from the customer\'s address instead of them bringing it to you. Each service either follows your shared plan or sets its own.';

  @override
  String get pickupPlanOfferToggle => 'Use one shared plan';

  @override
  String get pickupPlanDisabledHint =>
      'Services set to “follow the shared plan” below are priced by these settings.';

  @override
  String get pickupPlanModeLabel => 'Pricing mode';

  @override
  String get pickupPlanModeFlat => 'Flat fee';

  @override
  String get pickupPlanModeDistance => 'By distance';

  @override
  String get pickupPlanModeBorough => 'By borough (NYC)';

  @override
  String get pickupPlanMaxMiles => 'Max pickup distance (miles)';

  @override
  String get pickupPlanFlatHint =>
      'One price for any pickup within your maximum distance. Addresses beyond it are refused, never surcharged.';

  @override
  String get pickupPlanFlatFee => 'Flat pickup fee (USD)';

  @override
  String get pickupPlanDistanceHint =>
      'Fee = base fee + per-mile rate × driving distance, never below your minimum. Addresses beyond your maximum distance are refused.';

  @override
  String get pickupPlanOriginAddress => 'Pickup origin address';

  @override
  String get pickupPlanOriginHelper => 'Where your pickups start from';

  @override
  String get pickupPlanBaseFee => 'Base fee (USD)';

  @override
  String get pickupPlanPerMile => 'Per mile (USD)';

  @override
  String get pickupPlanMinFee => 'Minimum fee (USD)';

  @override
  String get pickupPlanBoroughHint =>
      'One flat fee per borough you serve. Leave a borough blank to not serve it — the customer\'s address decides which fee applies.';

  @override
  String get pickupPlanPerServiceHint => 'Each service, one at a time';

  @override
  String get pickupPlanChoiceInherit => 'Follow the shared plan';

  @override
  String get pickupPlanChoiceCustom => 'Set its own pickup fees';

  @override
  String get pickupPlanChoiceOff => 'No pickup for this service';

  @override
  String get pickupPlanSharedSectionLabel => 'the shared pickup plan';

  @override
  String get pickupPlanServiceBarrels => 'Barrel shipping';

  @override
  String get pickupPlanServiceFreight => 'Freight';

  @override
  String get pickupPlanServiceParking => 'Car parking';

  @override
  String get pickupPlanServiceCarTransport => 'Car transport';

  @override
  String pickupPlanErrorCapRequired(Object section) {
    return 'Enter the maximum pickup distance in miles for $section.';
  }

  @override
  String pickupPlanErrorFlatFee(Object section) {
    return 'Enter the flat pickup fee for $section.';
  }

  @override
  String pickupPlanErrorDistanceFees(Object section) {
    return 'Enter the base, per-mile, and minimum fees for $section.';
  }

  @override
  String pickupPlanErrorOrigin(Object section) {
    return 'Enter the pickup origin address for $section.';
  }

  @override
  String pickupPlanErrorBoroughPrice(Object section) {
    return 'Set a pickup fee for at least one borough for $section.';
  }

  @override
  String pickupPlanErrorBoroughRequiresNewYork(Object section) {
    return 'Pickup by borough is only available to New York businesses ($section).';
  }

  @override
  String get freightPickupSectionTitle => 'Freight pickup';

  @override
  String get freightPickupSectionSubtitle =>
      'Offer to collect parcels from your customer\'s address, and choose how the fee is calculated.';

  @override
  String get freightPickupOfferToggle => 'Offer freight pickup';

  @override
  String get freightPickupModelDistance => 'By distance';

  @override
  String get freightPickupModelBorough => 'By borough';

  @override
  String get freightPickupDistanceHint =>
      'Fee = base fee + per-km rate × driving distance from your address. Leave rates at 0 to offer free pickup.';

  @override
  String get freightPickupOriginAddress => 'Pickup origin address';

  @override
  String get freightPickupOriginAddressHelper =>
      'Where your drivers start from. Defaults to your business address.';

  @override
  String get freightPickupBaseFee => 'Base fee';

  @override
  String get freightPickupPerKm => 'Per km';

  @override
  String get freightPickupMinFee => 'Minimum fee';

  @override
  String get freightPickupMaxKm => 'Max distance (km)';

  @override
  String get freightPickupBoroughHint =>
      'Set a flat pickup fee for each New York City borough you serve. Leave blank for boroughs you don\'t cover.';

  @override
  String get freightPickupBoroughPriceRequired =>
      'Set a pickup fee for at least one borough, or turn off freight pickup.';

  @override
  String get freightPickupCustomerToggle => 'Pick up from my address';

  @override
  String get freightPickupAddressLabel => 'Pickup address';

  @override
  String get freightPickupBoroughLabel => 'Borough';

  @override
  String get freightPickupDateTimeLabel => 'Pickup date & time';

  @override
  String get freightPickupChooseDateTime => 'Choose date & time';

  @override
  String get freightPickupFeeLabel => 'Pickup fee';

  @override
  String get freightPickupCalculating => 'Calculating pickup fee…';

  @override
  String get freightPickupEnterDetailsForFee =>
      'Enter your pickup details to see the fee.';

  @override
  String get freightPickupSelectDateTime =>
      'Please choose a pickup date and time.';

  @override
  String get freightPickupUnavailableCustomer =>
      'This business doesn\'t offer pickup right now.';

  @override
  String get freightPickupOutOfRangeCustomer =>
      'Your address is outside this business\'s pickup area.';

  @override
  String get freightPickupQuoteFailed =>
      'We couldn\'t calculate the pickup fee. Check the address and try again.';

  @override
  String freightPickupDistanceAway(String distanceKm) {
    return '$distanceKm km away';
  }

  @override
  String get freightPickupFreeLabel => 'Free pickup';

  @override
  String get freightAirDepartureDays => 'Air freight departure days';

  @override
  String get freightSeaDepartureDays => 'Sea freight departure days';

  @override
  String get freightDepartureDaysHelper =>
      'Optional. Choose the regular days this service departs.';

  @override
  String get mondayShort => 'Mon';

  @override
  String get tuesdayShort => 'Tue';

  @override
  String get wednesdayShort => 'Wed';

  @override
  String get thursdayShort => 'Thu';

  @override
  String get fridayShort => 'Fri';

  @override
  String get saturdayShort => 'Sat';

  @override
  String get sundayShort => 'Sun';

  @override
  String regularDepartureDays(String days) {
    return 'Regular departures: $days';
  }

  @override
  String get allPeople => 'All people';

  @override
  String get platformAdministrators => 'Platform administrators';

  @override
  String get businessOwners => 'Business owners';

  @override
  String get pendingInvitations => 'Pending invitations';

  @override
  String get missingProfiles => 'Missing profiles';

  @override
  String get suspendedAccounts => 'Suspended accounts';

  @override
  String get people => 'People';

  @override
  String get invitePerson => 'Invite person';

  @override
  String get searchPeopleHint => 'Search exact email, phone, or user ID';

  @override
  String get clearSearch => 'Clear search';

  @override
  String get loadMorePeople => 'Load more people';

  @override
  String get peopleCouldNotLoad => 'People could not be loaded';

  @override
  String get tryAgain => 'Try again';

  @override
  String get volumeThisMonth => 'This month';

  @override
  String volumeThisMonthNamed(String month) {
    return 'This month · $month';
  }

  @override
  String volumePiecesReceived(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$countString pieces received',
      one: '1 piece received',
    );
    return '$_temp0';
  }

  @override
  String volumeContainersShipped(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$countString containers shipped',
      one: '1 container shipped',
    );
    return '$_temp0';
  }

  @override
  String get volumeLoadFailed => 'Couldn\'t load this month\'s volume.';

  @override
  String get notProvided => 'Not provided';

  @override
  String get noPeopleFound => 'No people found';

  @override
  String get noPeopleFoundHelp =>
      'Try another filter or search for an exact email, phone number, or user ID.';

  @override
  String get peopleAccessRestricted => 'People access is restricted';

  @override
  String get peopleAccessRestrictedHelp =>
      'Your administrator role does not include permission to view marketplace people.';

  @override
  String get you => 'You';

  @override
  String get platformAdministrator => 'Platform administrator';

  @override
  String get businessStaffMember => 'Business staff member';

  @override
  String get pendingInvitation => 'Pending invitation';

  @override
  String get missingProfile => 'Missing profile';

  @override
  String get invitationPending => 'Invitation pending';

  @override
  String get deletionPending => 'Deletion pending';

  @override
  String get authenticationMissing => 'Authentication missing';

  @override
  String get identityAndAccess => 'Identity & access';

  @override
  String get emailVerification => 'Email verification';

  @override
  String get verified => 'Verified';

  @override
  String get notVerified => 'Not verified';

  @override
  String get businessAccess => 'Business access';

  @override
  String get businessPermissions => 'Business permissions';

  @override
  String get businessPermissionsHelp =>
      'Grant only the tools this person needs. You can adjust access later.';

  @override
  String get noAssignedPermissions => 'No assigned permissions';

  @override
  String get cannotChangeOwnAccess =>
      'For safety, you cannot change your own access from this screen.';

  @override
  String get accountActions => 'Account actions';

  @override
  String get suspendAccount => 'Suspend account';

  @override
  String get suspendAccountConfirm =>
      'This person will immediately lose access and all active sessions will be revoked.';

  @override
  String get restoreAccount => 'Restore account';

  @override
  String get restoreAccountConfirm =>
      'This person will be allowed to sign in again.';

  @override
  String get accountSuspended => 'Account suspended';

  @override
  String get accountRestored => 'Account restored';

  @override
  String get revokeSessions => 'Revoke active sessions';

  @override
  String get sessionsRevoked => 'Active sessions revoked';

  @override
  String get sendPasswordReset => 'Send password reset';

  @override
  String get passwordResetSent => 'Password reset requested';

  @override
  String get sendVerificationEmail => 'Send verification email';

  @override
  String get verificationEmailSent => 'Verification email requested';

  @override
  String get transferOwnership => 'Transfer business ownership';

  @override
  String get transferOwnershipConfirm =>
      'This staff member will become the business owner and the current owner will become staff.';

  @override
  String get ownershipTransferred => 'Business ownership transferred';

  @override
  String get resendInvitation => 'Resend invitation';

  @override
  String get invitationResent => 'Invitation resent';

  @override
  String get cancelInvitation => 'Cancel invitation';

  @override
  String get cancelInvitationConfirm =>
      'This invitation will no longer be usable.';

  @override
  String get invitationCancelled => 'Invitation cancelled';

  @override
  String get reviewDeletionRequest => 'Review account deletion';

  @override
  String get deletionBlocked => 'Deletion is blocked';

  @override
  String deletionBlockedByRecords(int count) {
    return '$count active or legally retained record(s) must be resolved before this account can be deleted.';
  }

  @override
  String get finalizeAccountDeletion => 'Finalize account deletion';

  @override
  String get finalizeAccountDeletionConfirm =>
      'This permanently removes access after the server confirms there are no blocking records. This cannot be undone.';

  @override
  String get accountDeletionFinalized => 'Account deletion finalized';

  @override
  String get adminApprovedDeletion =>
      'Deletion reviewed and approved by a platform administrator.';

  @override
  String get invitePlatformAdministrator => 'Invite platform administrator';

  @override
  String get invitePlatformAdministratorHelp =>
      'Choose a limited administrator role. Super-admin access is never granted by invitation.';

  @override
  String get inviteBusinessPersonnel => 'Invite business personnel';

  @override
  String get inviteBusinessPersonnelHelp =>
      'Select the business and the exact tools this person can use.';

  @override
  String get sendInvitation => 'Send invitation';

  @override
  String get invitationSent => 'Invitation sent';

  @override
  String get adminRole => 'Administrator role';

  @override
  String get superAdministrator => 'Super administrator';

  @override
  String get operationsManager => 'Operations manager';

  @override
  String get financeManager => 'Finance manager';

  @override
  String get supportAdministrator => 'Support administrator';

  @override
  String get contentManager => 'Content manager';

  @override
  String get profile => 'Profile';

  @override
  String get listings => 'Listings';

  @override
  String get barrels => 'Barrels';

  @override
  String get freight => 'Freight (old records)';

  @override
  String get transport => 'Transport';

  @override
  String get parking => 'Parking';

  @override
  String get destinations => 'Destinations';

  @override
  String get growth => 'Growth';

  @override
  String get invitationProfileSetupTitle =>
      'Finish setting up your invited access';

  @override
  String get invitationProfileSetupHelp =>
      'Verify this email address, then return here to activate the role you were invited to.';

  @override
  String get verifyInvitedEmail => 'Send verification email';

  @override
  String get sendingVerificationEmail => 'Sending verification email…';

  @override
  String get iVerifiedContinue => 'I verified — continue';

  @override
  String get invitationVerificationEmailSent =>
      'Verification email sent. Check your inbox, then return here.';

  @override
  String get invitationVerificationEmailFailed =>
      'The verification email could not be sent. Please try again.';

  @override
  String get editTransportRequest => 'Edit request';

  @override
  String get editTransportRequestTitle => 'Edit your request';

  @override
  String get editTransportRequestSubtitle =>
      'You can change your request until you choose a quote.';

  @override
  String get transportEditContactSection => 'Contact and pickup';

  @override
  String get transportEditVehicleSection => 'Vehicle and destination';

  @override
  String get transportEditQuoteWarningTitle => 'This will reset your quotes';

  @override
  String get transportEditQuoteWarningMessage =>
      'Businesses priced their quotes on your current details. Changing the vehicle, pickup area, transport method or destination clears the quotes you already have, and businesses will be asked to quote again.';

  @override
  String get transportEditKeepEditing => 'Keep editing';

  @override
  String get transportEditSaveAnyway => 'Save and reset quotes';

  @override
  String get transportEditSaved => 'Request updated';

  @override
  String get transportEditSavedRequote =>
      'Request updated. Businesses will send new quotes.';

  @override
  String get transportEditNoChanges => 'Nothing changed';

  @override
  String get couldNotUpdateTransportRequest =>
      'Could not update this request. Please try again.';

  @override
  String get transportEditDestinationMoved =>
      'Your request now goes to businesses serving the new destination.';

  @override
  String get notes => 'Notes';

  @override
  String get vehicleOperable => 'Vehicle is drivable';

  @override
  String get transportEditNeedsPickup => 'I need pickup from an address';

  @override
  String get addressApartmentLabel => 'Apartment, suite, or unit (optional)';

  @override
  String get addressApartmentHint => 'Apt 4B';

  @override
  String get addressApartmentHelper =>
      'Apartment numbers are rarely in the suggestion — add yours here.';

  @override
  String get addressCityLabel => 'City';

  @override
  String get addressStateLabel => 'State or region';

  @override
  String get addressPostalCodeLabel => 'ZIP or postal code';

  @override
  String get addressCountryLabel => 'Country';

  @override
  String get recordAParkedCar => 'Record a parked car';

  @override
  String get recordTheCar => 'Record the car';

  @override
  String get recordingParkedCar => 'Recording...';

  @override
  String get parkedCarRecorded => 'Parked car recorded';

  @override
  String get printReceiptOnly => 'Print a receipt only';

  @override
  String get howDoesThisParkingGetPaid => 'How does this parking get paid?';

  @override
  String get customerPaysUsDirectly => 'Customer pays us directly (Zelle/cash)';

  @override
  String get sendTheCustomerAPaymentLink => 'Send the customer a payment link';

  @override
  String get directPaymentExplainer =>
      'We record what the customer owes you and take no cut. You mark it received when the money arrives.';

  @override
  String get paymentLinkExplainer =>
      'We bill the customer for you and send you the rest.';

  @override
  String get paymentLinkShareHint =>
      'Send this link to the customer so they can pay. It stays valid until they use it.';

  @override
  String get directPaymentResultHint =>
      'The customer pays your business directly. We record the amount and never bill it. Mark the payment received once the money arrives.';

  @override
  String get paymentLinkLabel => 'Payment link';

  @override
  String get copyPaymentLink => 'Copy payment link';

  @override
  String get sharePaymentLink => 'Share payment link';

  @override
  String get paymentLinkShareFailed => 'Could not open the share sheet';

  @override
  String paymentLinkShareMessage(
    String business,
    String car,
    String code,
    String amount,
    String link,
  ) {
    return '$business parked your $car. Tracking $code. Amount due $amount. Pay here: $link';
  }

  @override
  String get paymentLinkCopied => 'Payment link copied';

  @override
  String get amountDue => 'Amount due';

  @override
  String get amountRecorded => 'Amount recorded';

  @override
  String get paymentStatusLabel => 'Payment status';

  @override
  String get receivedVia => 'Received via';

  @override
  String get markPaymentReceived => 'Mark payment received';

  @override
  String get markPaymentReceivedTitle => 'Record this payment?';

  @override
  String get markPaymentReceivedMessage =>
      'Record this parking as paid to your business? This cannot be undone here.';

  @override
  String get paymentRecorded => 'Payment recorded.';

  @override
  String get parkingAlreadyMarkedPaid =>
      'This parking was already marked paid.';

  @override
  String get paymentCouldNotBeRecorded => 'The payment could not be recorded.';

  @override
  String get carCouldNotBeRecorded => 'The car could not be recorded.';

  @override
  String get paymentLinkCopyFailed =>
      'The payment link could not be copied. Select and copy it manually.';

  @override
  String get awaitingPaymentToTheBusiness => 'Awaiting payment to the business';

  @override
  String get paidToTheBusiness => 'Paid to the business';

  @override
  String get paymentLinkSent => 'Payment link sent';

  @override
  String get paymentLinkPaid => 'Payment link paid';

  @override
  String get nothingToCollect => 'Nothing to collect';

  @override
  String get receivedViaZelle => 'Zelle transfer';

  @override
  String get receivedViaCash => 'Cash payment';

  @override
  String get receivedViaCashApp => 'Cash App';

  @override
  String get receivedViaVenmo => 'Venmo';

  @override
  String get receivedViaCheck => 'Paper check';

  @override
  String get receivedViaCardInPerson => 'Card in person';

  @override
  String get receivedViaOther => 'Another method';

  @override
  String get parkingErrorBusinessRequired =>
      'Choose a business before recording a car.';

  @override
  String get parkingErrorCustomerName => 'Enter the customer\'s name.';

  @override
  String get parkingErrorCustomerPhone => 'Enter the customer\'s phone number.';

  @override
  String get parkingErrorCustomerEmail => 'Enter a valid email address.';

  @override
  String get parkingErrorPaymentLinkContact =>
      'A payment link needs a phone number or an email address.';

  @override
  String get parkingErrorCarMake => 'Select the car make.';

  @override
  String get parkingErrorCarModel => 'Select the car model.';

  @override
  String get parkingErrorCarYear => 'Select the car year.';

  @override
  String get parkingErrorCarYearInvalid => 'Select a valid car year.';

  @override
  String get parkingErrorStartDate => 'Choose the day the car arrives.';

  @override
  String get parkingErrorEndDate => 'Choose the day the car leaves.';

  @override
  String get parkingErrorEndBeforeStart =>
      'The end date cannot be before the start date.';

  @override
  String get notPaid => 'Not paid';

  @override
  String get parkingPaymentLinkAlreadyUsed =>
      'This link was already used to pay. Nothing further is owed.';

  @override
  String get cancelPaymentLink => 'Cancel payment link';

  @override
  String get cancelPaymentLinkConfirm =>
      'Cancel this payment link? The customer will no longer be able to pay with it.';

  @override
  String get paymentLinkCancelled => 'Payment link cancelled.';

  @override
  String get parkingPaymentLinkCancelled => 'This payment link was cancelled.';

  @override
  String get paymentLinkCouldNotBeCancelled =>
      'The payment link could not be cancelled.';

  @override
  String get parkingPrintReceipt => 'Print receipt';

  @override
  String get parkingPrintInvoice => 'Print invoice';

  @override
  String get parkingDocumentCouldNotBeOpened =>
      'The document could not be opened.';

  @override
  String get resendPaymentLink => 'Resend payment link';

  @override
  String get parkingPaymentLinkEmailed =>
      'Payment link emailed to the customer.';

  @override
  String get parkingPaymentLinkTexted => 'Payment link texted to the customer.';

  @override
  String get parkingPaymentLinkEmailedAndTexted =>
      'Payment link emailed and texted to the customer.';

  @override
  String get parkingPaymentLinkNotDelivered =>
      'The link could not be emailed or texted. Copy it and send it to the customer yourself.';

  @override
  String get parkingPaymentLinkCouldNotBeResent =>
      'The payment link could not be resent.';

  @override
  String get parkingPaymentLinkReissued =>
      'The amount changed, so a new payment link was issued.';

  @override
  String get parkingPaidCannotBeEdited =>
      'This parking has been paid for and can no longer be edited.';

  @override
  String get parkingNothingChanged => 'Nothing was changed.';

  @override
  String get parkingRecordCouldNotBeUpdated =>
      'The parking record could not be updated.';

  @override
  String get parkedBetween => 'Parked between';

  @override
  String get dateFrom => 'From';

  @override
  String get dateTo => 'To';

  @override
  String get anyDate => 'Any date';

  @override
  String get clearDates => 'Clear dates';

  @override
  String get vinNumberOptional => 'VIN (optional)';

  @override
  String get checkPaymentStatus => 'Check payment status';

  @override
  String get checkingPaymentStatus => 'Checking...';

  @override
  String get parkingPaymentConfirmedWithStripe =>
      'Payment confirmed with Stripe and recorded.';

  @override
  String get parkingPaymentAlreadyRecorded => 'Already recorded as paid.';

  @override
  String get parkingPaymentNotReceivedYet =>
      'Stripe has not received this payment yet.';

  @override
  String get parkingPaymentStatusCouldNotBeChecked =>
      'The payment status could not be checked.';

  @override
  String get parkingPaymentLinkAlreadyCancelled =>
      'This payment link was already cancelled.';

  @override
  String get parkingEnds => 'Ends';

  @override
  String get parkingEnded => 'Ended';

  @override
  String get parkingStatusUpdated => 'Parking status updated.';

  @override
  String get parkingStatusCouldNotBeUpdated =>
      'The parking status could not be updated.';

  @override
  String get searchParkedCars => 'Search tracking, owner, car, VIN…';

  @override
  String get noParkingRecordsMatchFilter =>
      'No parking records match this filter.';

  @override
  String parkedCarRecordedWithCode(Object trackingCode) {
    return 'Parked car recorded. Tracking number: $trackingCode';
  }

  @override
  String get businessServiceOverviewNeedsYou => 'need you';

  @override
  String get businessTransportTitle => 'Transport bids & jobs';

  @override
  String get businessTransportSubtitle =>
      'Quote the requests you were invited to, then move the jobs you won.';

  @override
  String get businessTransportOpenToBid => 'Open to bid';

  @override
  String get businessTransportQuoted => 'Your quotes';

  @override
  String get businessTransportWonJobs => 'Won jobs';

  @override
  String get businessTransportNoOpportunities =>
      'No transport request is open for a bid right now.';

  @override
  String get businessTransportNoQuotes =>
      'You have no live quotes. Bid on an open request to get one.';

  @override
  String get businessTransportNoJobs =>
      'No customer has chosen your quote yet.';

  @override
  String get businessTransportQuoteDeadline => 'Quote deadline';

  @override
  String get businessTransportWindowClosed => 'The quote window has closed.';

  @override
  String get businessTransportRoute => 'Route';

  @override
  String get businessTransportVehicleOperable => 'Runs and drives';

  @override
  String get businessTransportVehicleNotOperable => 'Needs assistance';

  @override
  String get businessTransportPreferredPickup => 'Preferred pickup';

  @override
  String get businessTransportFlexibleDates => 'Flexible';

  @override
  String get businessTransportSendQuote => 'Send quote';

  @override
  String get businessTransportSendingQuote => 'Sending quote…';

  @override
  String get businessTransportReviseQuote => 'Revise quote';

  @override
  String get businessTransportRevisingQuote => 'Saving revision…';

  @override
  String get businessTransportReviseNotice =>
      'You already have a quote on this request. Sending again replaces it — one business has one quote per request.';

  @override
  String get businessTransportCurrentQuote => 'Your current quote';

  @override
  String businessTransportRevisionNumber(Object revision) {
    return 'Revision $revision';
  }

  @override
  String get businessTransportWithdrawQuote => 'Withdraw quote';

  @override
  String get businessTransportWithdrawingQuote => 'Withdrawing…';

  @override
  String get businessTransportWithdrawTitle => 'Withdraw this quote?';

  @override
  String get businessTransportWithdrawMessage =>
      'The customer will no longer be able to choose it. The request goes back to open, so you can bid again.';

  @override
  String get businessTransportQuoteWithdrawn =>
      'Quote withdrawn. The request is open for a new bid.';

  @override
  String get businessTransportWithdrawFailed =>
      'The quote could not be withdrawn. Try again.';

  @override
  String get businessTransportQuoteSent => 'Quote sent to the customer.';

  @override
  String businessTransportQuoteRevised(Object revision) {
    return 'Quote revised. The customer now sees revision $revision.';
  }

  @override
  String get businessTransportQuoteFailed =>
      'The quote could not be sent. Try again.';

  @override
  String get businessTransportAmountLabel => 'Your transport price (USD)';

  @override
  String get businessTransportAmountHint => 'For example, 1250.00';

  @override
  String get businessTransportAmountHelp =>
      'The transport leg only. Laawol adds your pickup fee on top.';

  @override
  String get businessTransportPickupLeg => 'Pickup leg';

  @override
  String get businessTransportPickupPending =>
      'Priced from your pickup plan when this quote is sent.';

  @override
  String get businessTransportPickupNotCharged =>
      'No separate pickup fee — include collection in your price.';

  @override
  String get businessTransportCustomerTotal => 'Customer pays';

  @override
  String get businessTransportCustomerTotalPending =>
      'Your price plus the pickup fee, once it is priced.';

  @override
  String get businessTransportTermsLabel => 'Terms and inclusions (optional)';

  @override
  String get businessTransportTermsHint =>
      'What is included, timing assumptions, and any conditions.';

  @override
  String get businessTransportQuoteExpired => 'Expired';

  @override
  String get transportQuoteAmountRequired => 'Enter your transport price.';

  @override
  String get transportQuoteAmountInvalid =>
      'Enter the price as a number, for example 1250.00.';

  @override
  String get transportQuoteAmountFractional =>
      'Prices are in whole cents — two decimal places at most.';

  @override
  String get transportQuoteAmountNotPositive =>
      'A quote has to be more than zero.';

  @override
  String get transportQuoteAmountAboveCap =>
      'A quote cannot be more than 1,000,000 USD.';

  @override
  String get transportQuoteCurrencyNotSupported =>
      'Transport quotes must be in US dollars.';

  @override
  String get transportQuoteMethodNotSupported =>
      'Choose open or enclosed transport.';

  @override
  String get transportQuoteDatesIncomplete => 'Give both estimates or neither.';

  @override
  String get transportQuotePickupNotInFuture =>
      'The estimated pickup date has to be in the future.';

  @override
  String get transportQuoteDeliveryBeforePickup =>
      'Delivery cannot be before pickup.';

  @override
  String get transportQuoteTermsTooLong =>
      'Terms must be 1000 characters or fewer.';

  @override
  String get transportStatusScheduled => 'Scheduled';

  @override
  String get transportJobMoveTitle => 'Move this job';

  @override
  String transportJobStatusUnknown(Object status) {
    return 'This job is on $status, which the transport workflow did not set — no transport action applies here.';
  }

  @override
  String get transportJobNothingLeft =>
      'This job is finished. There is nothing left to move.';

  @override
  String get transportJobStatusUpdated => 'Transport updated.';

  @override
  String transportJobStatusAlready(Object status) {
    return 'This job was already $status.';
  }

  @override
  String get transportJobStatusFailed =>
      'The transport status could not be updated. Try again.';

  @override
  String get transportJobContainerRequired =>
      'Add the container number before marking this transport in transit.';

  @override
  String transportJobTransitionNotAllowed(Object from, Object to) {
    return 'A transport cannot move from $from to $to.';
  }

  @override
  String transportJobContainerOnFile(Object number) {
    return 'Container $number';
  }

  @override
  String get transportJobAcceptedQuote => 'Accepted quote';

  @override
  String get requestViewing => 'Request a viewing';

  @override
  String get manageViewing => 'Manage viewing';

  @override
  String get requestViewingSummary =>
      'Propose a time to come and see this vehicle. The seller confirms it or offers other times.';

  @override
  String get requestViewingQuestion => 'Send viewing request?';

  @override
  String get requestViewingConfirmMessage =>
      'The seller will confirm this time or offer other times. Nothing is charged.';

  @override
  String get viewingRequestSent =>
      'Viewing request sent. The seller will confirm it or offer other times.';

  @override
  String get viewingConversationTitle => 'Your viewing for this car';

  @override
  String get viewingStatusRequested => 'Viewing requested';

  @override
  String get viewingStatusCountered => 'Other times offered';

  @override
  String get viewingStatusDeclined => 'Viewing declined';

  @override
  String get viewingStatusExpired => 'Proposal expired';

  @override
  String get viewingStatusCancelled => 'Viewing cancelled';

  @override
  String get viewingYourTurn => 'Your turn';

  @override
  String get viewingWaitingOnBuyer => 'Waiting on the buyer';

  @override
  String get viewingWaitingOnSeller => 'Waiting on the seller';

  @override
  String get viewingProposedByYou => 'You proposed';

  @override
  String get viewingProposedByBuyer => 'The buyer proposed';

  @override
  String get viewingProposedBySeller => 'The seller offered';

  @override
  String get viewingTimesOnTable => 'Times on the table';

  @override
  String viewingConfirmedFor(Object time) {
    return 'Confirmed for $time';
  }

  @override
  String viewingRespondBy(Object time) {
    return 'Reply by $time';
  }

  @override
  String get viewingAcceptTime => 'Accept this time';

  @override
  String get viewingOfferOtherTimes => 'Offer other times';

  @override
  String get viewingProposeAnotherTime => 'Propose another time';

  @override
  String get viewingDeclineRequest => 'Decline';

  @override
  String get viewingDeclineQuestion => 'Decline this viewing?';

  @override
  String get viewingDeclineConfirmMessage =>
      'The buyer will be told you cannot show the car at these times.';

  @override
  String get viewingDeclinedMessage => 'Viewing declined.';

  @override
  String viewingConfirmedMessage(Object time) {
    return 'Viewing confirmed for $time.';
  }

  @override
  String get viewingTimesSent => 'Your times were sent.';

  @override
  String get viewingActionFailed =>
      'That could not be done right now. Try again.';

  @override
  String get viewingProposalExpiredNotice =>
      'Nobody answered in time, so this proposal expired.';

  @override
  String get viewingNoMoreCounters =>
      'This has gone back and forth enough - accept a time, decline, or cancel.';

  @override
  String get viewingClosedNotice =>
      'This viewing is closed. Nothing on it can be changed.';

  @override
  String get viewingHistoryTitle => 'What has happened so far';

  @override
  String viewingHistoryEntryLine(Object who, Object action, Object when) {
    return '$who • $action • $when';
  }

  @override
  String get viewingActorYou => 'You';

  @override
  String get viewingActorBuyer => 'The buyer';

  @override
  String get viewingActorSeller => 'The seller';

  @override
  String get viewingHistoryActionProposed => 'proposal';

  @override
  String get viewingHistoryActionAccepted => 'acceptance';

  @override
  String get viewingHistoryActionDeclined => 'decline';

  @override
  String get viewingHistoryActionCancelled => 'cancellation';

  @override
  String get viewingProposalSheetTitleCustomer => 'Propose a viewing time';

  @override
  String get viewingProposalSheetTitleBusiness => 'Offer viewing times';

  @override
  String get viewingProposalSheetMessageCustomer =>
      'Pick the time that suits you. The seller can accept it or offer other times.';

  @override
  String viewingProposalSheetMessageBusiness(Object count) {
    return 'Offer up to $count times. The buyer picks one or comes back with another.';
  }

  @override
  String get viewingRescheduleNotice =>
      'Proposing a new time reopens the conversation, so the agreed appointment stops being confirmed.';

  @override
  String get viewingChooseTime => 'Choose a viewing time.';

  @override
  String viewingSlotsChosen(Object count, Object max) {
    return '$count of $max times chosen';
  }

  @override
  String get viewingSendProposal => 'Send';

  @override
  String get whatIsTheItem => 'What is the item?';

  @override
  String get somethingElseInCategory => 'Something else in this category';

  @override
  String get whenDoYouPay => 'When do you pay?';

  @override
  String get payNowOption => 'Pay now';

  @override
  String get payOnArrivalOption => 'Pay when it arrives';

  @override
  String payOnArrivalExplainer(Object business) {
    return 'Nothing is charged today. Your card is saved and verified now, and charged automatically when $business marks your shipment arrived. If that charge doesn\'t go through, you\'ll be asked to complete payment in the app.';
  }

  @override
  String get saveCardAndBook => 'Save card & book';

  @override
  String get freightCategoryQuestion => 'What\'s in the parcel?';

  @override
  String get freightCategoryHelp =>
      'Businesses charge more for what costs more to replace.';

  @override
  String get freightCategoryGeneral => 'General goods';

  @override
  String get freightCategoryGeneralHint =>
      'Household items, gifts, anything not listed below';

  @override
  String get freightCategoryClothing => 'Clothes and fabric';

  @override
  String get freightCategoryClothingHint => 'Clothing, shoes, cloth, bedding';

  @override
  String get freightCategoryFood => 'Food';

  @override
  String get freightCategoryFoodHint => 'Dry and packaged food only';

  @override
  String get freightCategoryDocuments => 'Documents';

  @override
  String get freightCategoryDocumentsHint =>
      'Papers, certificates, printed matter';

  @override
  String get freightCategoryCosmetics => 'Cosmetics and liquids';

  @override
  String get freightCategoryCosmeticsHint => 'Creams, perfumes, hair products';

  @override
  String get freightCategoryElectronics => 'Electronics';

  @override
  String get freightCategoryElectronicsHint =>
      'Phones, laptops, tablets, chargers';

  @override
  String get freightCategoryFragile => 'Fragile items';

  @override
  String get freightCategoryFragileHint =>
      'Glass, ceramics, anything breakable';

  @override
  String get freightCoverageNone => 'No coverage';

  @override
  String get freightCoverageCoversLoss => 'Covers loss';

  @override
  String get freightCoverageSectionTitle => 'If it goes missing';

  @override
  String freightCoveragePaysForLoss(Object businessName) {
    return '$businessName pays you back if this parcel is lost.';
  }

  @override
  String get freightCoverageNoExtraCharge =>
      'Included in the price, at no extra charge.';

  @override
  String freightCoverageWhoPays(Object businessName) {
    return 'Laawol records this agreement. $businessName is the business that pays.';
  }

  @override
  String freightCoverageNotOffered(Object businessName) {
    return '$businessName does not cover lost parcels. If this parcel goes missing, nothing is paid back.';
  }

  @override
  String get freightDestinationDeliveryTitle => 'How the receiver gets it';

  @override
  String get freightDestinationDeliveryCollect => 'Receiver collects it';

  @override
  String freightDestinationDeliveryCollectHelp(Object businessName) {
    return 'They pick the parcel up from $businessName at the destination.';
  }

  @override
  String freightDestinationDeliveryToAddress(Object amount) {
    return 'Deliver to their address · $amount';
  }

  @override
  String get freightSetPriceTitle => 'Price for this item';

  @override
  String freightSetPriceLine(Object amount) {
    return '$amount set price';
  }

  @override
  String freightSetPriceCoversUpTo(String kilograms, String rate) {
    return 'Covers up to $kilograms kg, then $rate per kg over';
  }

  @override
  String get freightSetPriceCoversAnyWeight =>
      'Covers this item whatever it weighs';

  @override
  String get freightSetPriceFinal => 'This is the full price for this item.';

  @override
  String get freightAgreedPriceFinal =>
      'This is the price you accepted for this parcel. Nothing is weighed and nothing is settled afterwards - what you pay today is the whole price.';

  @override
  String get freightSetPriceOverAllowanceNote =>
      'The business weighs the parcel at drop-off and charges for any weight over what this price covers.';

  @override
  String get freightDestinationDeliveryFeeLabel => 'Delivery at destination';

  @override
  String get freightReceiverAddressLabel => 'Receiver\'s address';

  @override
  String get freightReceiverAddressHint => 'Neighbourhood, landmark, city';

  @override
  String get freightReceiverAddressHelper =>
      'Include the neighbourhood and a landmark nearby, so the driver can find it.';

  @override
  String get freightReceiverAddressRequired =>
      'Enter the address where the parcel should be delivered.';

  @override
  String get freightReceiverAddressTooLong =>
      'That address is too long. Keep it to the neighbourhood, a landmark and the city.';

  @override
  String get outForDelivery => 'Out for delivery';

  @override
  String get freightNextOutForDelivery =>
      'Your parcel has arrived and is on its way to the receiver\'s address.';

  @override
  String pickupPlanTakingPickups(String services) {
    return 'Taking pickups: $services.';
  }

  @override
  String get pickupPlanNoPickups =>
      'No service is taking pickups. Customers bring everything to you.';

  @override
  String pickupPlanBringToYou(String services) {
    return 'Customers bring these to you: $services.';
  }

  @override
  String get pickupPlanSharedOffWarning =>
      'No pickup: the shared plan above is off. Turn it on, or give this service its own fees.';

  @override
  String get pickupPlanOwnFeesNote =>
      'Takes pickups on these fees, whether or not the shared plan is on.';

  @override
  String get freightDestinationDeliveryToAddressByArea =>
      'Deliver to their address';

  @override
  String get freightDeliveryAreaLabel => 'Where is it going?';

  @override
  String get freightNoPriceForItemTitle => 'No set price for this';

  @override
  String freightNoBusinessPricedItem(String country) {
    return 'No business shipping to $country has set a price for this. Describe it and they can each answer with their own.';
  }

  @override
  String freightBusinessHasNotPricedItem(String business) {
    return '$business has not set a price for this item. Ask, and it will answer with one.';
  }

  @override
  String get freightAskForPriceCta => 'Ask for a price';

  @override
  String get freightAskForPriceTitle => 'Ask for a price';

  @override
  String freightAskForPriceIntro(String country) {
    return 'Describe what you are sending to $country. Every business on this route can answer with its own price and say whether it covers the parcel if it is lost.';
  }

  @override
  String get freightAskForPriceNote =>
      'You are not committing to anything. You choose which price to take, or none of them.';

  @override
  String get freightWhatsInTheBox => 'What\'s in the box?';

  @override
  String get freightAddAnItem => 'Add an item';

  @override
  String get freightItemNameLabel => 'Name the item';

  @override
  String get freightOtherGoodsLabel => 'Other goods, weighed (kg)';

  @override
  String get freightOtherGoodsHelper =>
      'Everything not listed above, weighed together.';

  @override
  String get freightBoxEstimate => 'Box estimate';

  @override
  String get freightAnythingElseLabel =>
      'Anything else the businesses should know?';

  @override
  String get freightWhatElseInBox => 'What else is in the box?';

  @override
  String get freightAddAnotherPricedItem => 'Add another priced item';

  @override
  String freightPriceEach(String price) {
    return '$price each';
  }

  @override
  String get trackWithCode => 'Track with a code';

  @override
  String get freightWeighedAtRateHelper =>
      'Charged per kg once the business weighs the box.';

  @override
  String get freightContentsTooMany =>
      'List at most 10 kinds of item in one box.';

  @override
  String get freightContentsLabelInvalid =>
      'Name each item in under 60 characters.';

  @override
  String get freightContentsQuantityInvalid =>
      'Item counts must be between 1 and 99.';

  @override
  String get freightContentsCategoryInvalid =>
      'Pick each item\'s category from the list.';

  @override
  String freightItemWeighedByBusiness(String item) {
    return '$item is weighed by this business. Include it in the weighed kilos instead.';
  }

  @override
  String freightItemUnpricedByBusiness(String item) {
    return '$item has no price from this business. Ask for a price instead.';
  }

  @override
  String get guestQuoteOneAnswer => '1 business has answered with a price.';

  @override
  String guestQuoteManyAnswers(int count) {
    return '$count businesses have answered with a price.';
  }

  @override
  String get guestQuoteSeeHint =>
      'Enter the email you gave with this request to see the prices and choose one.';

  @override
  String get guestQuoteNoAnswers =>
      'No prices yet. Businesses have been asked, and answers usually arrive within a day. Enter the email you gave to open this request on this device.';

  @override
  String get guestQuoteEmailLabel => 'The email you gave with the request';

  @override
  String get guestQuoteSeePrices => 'See prices and choose';

  @override
  String get guestQuoteOpenRequest => 'Open my request';

  @override
  String get guestQuoteClaimFailed =>
      'That did not work. Check the email and try again.';

  @override
  String get freightQuoteDescriptionLabel => 'What are you sending?';

  @override
  String get freightQuoteDescriptionHint =>
      'Two suitcases of clothes and a small microwave';

  @override
  String get freightQuoteDescriptionRequired => 'Describe what you are sending';

  @override
  String get freightQuoteWeightLabel => 'Weight in kg';

  @override
  String get freightQuoteWeightHelper =>
      'Optional. A weight helps a business answer faster.';

  @override
  String get freightQuoteSendRequest => 'Ask for a price';

  @override
  String get freightQuoteSending => 'Sending…';

  @override
  String get freightQuoteRequestFailed =>
      'Your request could not be sent. Try again.';

  @override
  String get freightQuotesTitle => 'Prices for your parcel';

  @override
  String get freightQuotesIntro =>
      'Each price is one business\'s own. Choose the one you want to send with.';

  @override
  String freightQuoteRequestReference(String code) {
    return 'Request $code';
  }

  @override
  String get waitingForFreightQuotes => 'Waiting for prices';

  @override
  String get waitingForFreightQuotesSubtitle =>
      'The businesses on this route can see your parcel now. Prices appear here as they answer.';

  @override
  String freightQuoteCoversLoss(String business) {
    return '$business pays you back if this parcel is lost';
  }

  @override
  String freightQuoteDoesNotCoverLoss(String business) {
    return '$business does not cover lost parcels';
  }

  @override
  String get selectFreightQuote => 'Choose this price';

  @override
  String get selectingFreightQuote => 'Choosing…';

  @override
  String confirmFreightQuoteTitle(String business) {
    return 'Send with $business?';
  }

  @override
  String confirmFreightQuoteMessage(String business, String price) {
    return '$business charges $price to send this parcel.';
  }

  @override
  String get couldNotSelectFreightQuote =>
      'That price could not be chosen. Try again.';

  @override
  String get couldNotLoadFreightQuotes => 'Prices are not loading right now';

  @override
  String get freightQuoteChosenTitle => 'Price chosen';

  @override
  String freightQuoteChosenMessage(String business, String price) {
    return '$business will send your parcel for $price.';
  }

  @override
  String get guestCheckoutTitle => 'Book without an account';

  @override
  String get guestCheckoutIntro =>
      'We use these details to send your receipt and tracking number, and to reach you about this shipment.';

  @override
  String get guestCheckoutFullName => 'Full name';

  @override
  String get guestCheckoutEmail => 'Email address';

  @override
  String get guestCheckoutPhone => 'Phone number';

  @override
  String get guestCheckoutNameError => 'Enter your full name';

  @override
  String get guestCheckoutEmailError => 'Enter a valid email address';

  @override
  String get guestCheckoutPhoneError => 'Enter a valid phone number';

  @override
  String get guestCheckoutContinue => 'Continue as guest';

  @override
  String get guestCheckoutUseAccount => 'Use a Laawol account instead';

  @override
  String get guestCheckoutFailed =>
      'We could not continue. Check your connection and try again.';

  @override
  String get guestCheckoutNote =>
      'Your tracking number arrives by email. Keep it to follow this booking.';

  @override
  String get guestCheckoutChoiceTitle => 'How would you like to continue?';

  @override
  String get freightQuoteRequestSent => 'Request sent';

  @override
  String get freightQuoteRequestSentSubtitle =>
      'Businesses on this route have it and can answer with a price.';

  @override
  String get couldNotLoadFreightQuotesSubtitle =>
      'Your request was sent and is safe. Prices will appear here as soon as the connection is back.';

  @override
  String get continueToBooking => 'Continue to booking';

  @override
  String get freightQuoteChosenNext =>
      'Add the receiver, the address and how the parcel reaches the business. You pay at the end, at the price you accepted.';

  @override
  String get freightQuoteMovedNext =>
      'Freight is now part of Send a package, so this price can no longer be booked here. Send your parcel as a package instead: you see each business\'s prices, pick one, and pay at drop-off or pickup.';

  @override
  String get orderTypePriceRequests => 'Price requests';

  @override
  String get guestTrackingStageAwaitingPayment => 'Waiting for payment';

  @override
  String get openingSecurePayment => 'Opening secure payment...';

  @override
  String get checkoutResumeFailed =>
      'That did not open. Try again in a moment.';

  @override
  String get noNotificationsYet => 'No notifications yet';

  @override
  String get markAllNotificationsRead => 'Mark all read';

  @override
  String get lotTabActivity => 'Activity';

  @override
  String get lotTabExpenses => 'Expenses';

  @override
  String get lotTabReports => 'Reports';

  @override
  String get lotPreviousMonth => 'Previous month';

  @override
  String get lotNextMonth => 'Next month';

  @override
  String get lotMoreActions => 'More';

  @override
  String get lotRevenue => 'Revenue';

  @override
  String get lotExpensesLabel => 'Expenses';

  @override
  String get lotNet => 'Net';

  @override
  String lotAwaitingPaymentBanner(String amount) {
    return '$amount awaiting payment';
  }

  @override
  String get lotAwaitingPaymentNote => 'Links sent that have not settled';

  @override
  String get lotSearchHint => 'VIN, customer, phone';

  @override
  String get lotFilterAll => 'All';

  @override
  String get lotFilterOneOff => 'One-off';

  @override
  String get lotRecordActivity => 'Record activity';

  @override
  String get lotEditActivity => 'Edit this activity';

  @override
  String lotNoActivityForMonth(String month) {
    return 'Nothing recorded in $month.';
  }

  @override
  String get lotNoActivityHint => 'Record the first job the lot billed for.';

  @override
  String get lotNoSearchMatch => 'No entry matches that search.';

  @override
  String lotEntriesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count entries',
      one: '1 entry',
    );
    return '$_temp0';
  }

  @override
  String get lotPaidOnPlatform => 'Paid';

  @override
  String get lotPaidOutsideShort => 'Paid outside';

  @override
  String get lotAwaitingShort => 'Awaiting';

  @override
  String get lotCancelledStatus => 'Cancelled';

  @override
  String get lotVoidedStatus => 'Voided';

  @override
  String get lotChasePayment => 'Chase payment';

  @override
  String get lotSendLinkAgain => 'Send the link again';

  @override
  String get lotRecordAsPaid => 'Record as paid';

  @override
  String get lotLinkResent => 'The link was sent again.';

  @override
  String get lotVoid => 'Void';

  @override
  String get lotVoidTitle => 'Void this entry';

  @override
  String get lotVoidExplain =>
      'It stays on the record, struck through, and drops out of the totals. It is never deleted.';

  @override
  String get lotVoidReason => 'Reason (optional)';

  @override
  String get lotVoidDone => 'Voided.';

  @override
  String get lotHistory => 'Change history';

  @override
  String get lotNoHistory => 'No changes yet.';

  @override
  String get lotParkingMarkNotPaid => 'Mark as not paid';

  @override
  String get lotParkingMarkedNotPaid => 'Set back to not paid.';

  @override
  String get lotParkingMarkNotPaidConfirm =>
      'Set this car back to not paid? Every payment recorded on it is removed. The change is kept in its history.';

  @override
  String get lotParkingHistoryTitle => 'Change history';

  @override
  String get lotWhatWasDone => 'What was done';

  @override
  String get lotChooseActivity => 'Choose an activity';

  @override
  String get lotOneOffOption => 'Something else — one-off';

  @override
  String get lotSayWhatWasDone => 'Say what was done';

  @override
  String get lotFee => 'Fee';

  @override
  String get lotDate => 'Date';

  @override
  String get lotVin => 'VIN';

  @override
  String get lotVinHint => '17 characters';

  @override
  String get lotCustomer => 'Customer';

  @override
  String get lotPhone => 'Phone';

  @override
  String get lotEmail => 'Email';

  @override
  String get lotMake => 'Make';

  @override
  String get lotModel => 'Model';

  @override
  String get lotYearField => 'Year';

  @override
  String get lotAuctionHouse => 'Auction house';

  @override
  String get lotHowItGetsPaid => 'How it gets paid';

  @override
  String get lotChargeThroughWebsite => 'Charge through the website';

  @override
  String get lotChargeThroughWebsiteNote =>
      'A payment link goes to the customer and the money lands in your account.';

  @override
  String get lotPaidOutsideWebsite => 'Paid outside the website';

  @override
  String get lotPaidOutsideWebsiteNote => 'Cash, Zelle, a check.';

  @override
  String get lotMarkNotReceived => 'Mark as not received';

  @override
  String get lotMarkNotReceivedTitle => 'Set back to not received';

  @override
  String get lotMarkNotReceivedExplain =>
      'Use this if the money did not actually come in. The activity goes back to owed, and the change is logged under your name in the history.';

  @override
  String get lotMarkNotReceivedNote => 'Note (optional)';

  @override
  String get lotMarkNotReceivedDone => 'Set back to not received.';

  @override
  String get lotMoneyReceived => 'The money has been received';

  @override
  String get lotMoneyReceivedNote => 'Record how it was paid and who took it.';

  @override
  String get lotLoggedAsOwed =>
      'Not paid yet — logged as owed. Mark it received when the money comes in.';

  @override
  String get lotLinkGoesByTextAndEmail => 'The link goes by text and email.';

  @override
  String get lotHowItWasPaid => 'How it was paid';

  @override
  String get lotReceivedBy => 'Received by';

  @override
  String get lotActivityRecorded => 'Activity recorded.';

  @override
  String get lotActivityUpdated => 'Activity updated.';

  @override
  String get lotSave => 'Save';

  @override
  String get lotSaving => 'Saving…';

  @override
  String get lotCancelAction => 'Cancel';

  @override
  String get lotDone => 'Done';

  @override
  String get lotViaCash => 'Cash';

  @override
  String get lotViaZelle => 'Zelle';

  @override
  String get lotViaCashApp => 'Cash App';

  @override
  String get lotViaVenmo => 'Venmo';

  @override
  String get lotViaCheck => 'Check';

  @override
  String get lotViaCardInPerson => 'Card in person';

  @override
  String get lotViaOther => 'Other';

  @override
  String get lotExpenseLinesTitle => 'Expense lines';

  @override
  String get lotAddExpenseLine => 'Add expense line';

  @override
  String get lotAddPurchase => 'Add purchase';

  @override
  String get lotPurchaseAdded => 'Purchase added.';

  @override
  String get lotPurchaseUpdated => 'Purchase updated.';

  @override
  String get lotEditPurchase => 'Edit purchase';

  @override
  String get lotSaveChanges => 'Save changes';

  @override
  String get lotEditingPurchase => 'Editing a purchase';

  @override
  String get lotCancelEdit => 'Cancel';

  @override
  String get lotEditExpenseLine => 'Edit expense line';

  @override
  String get lotEditLine => 'Edit line';

  @override
  String get lotExpenseLineSaved => 'Expense line saved.';

  @override
  String get lotSameEveryMonth => 'Same every month';

  @override
  String get lotChangesEveryMonth => 'Changes every month';

  @override
  String lotEveryMonth(String amount) {
    return '$amount every month';
  }

  @override
  String get lotWaitingOnBill => 'Waiting on this month\'s bill';

  @override
  String lotPurchasesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count purchases',
      one: '1 purchase',
    );
    return '$_temp0';
  }

  @override
  String get lotNoExpenseLines => 'No expense lines yet.';

  @override
  String get lotNoExpenseLinesHint =>
      'Add what the lot pays for — rent, water, moving.';

  @override
  String lotProofRequiredFrom(String amount) {
    return 'Receipt required from $amount and above.';
  }

  @override
  String get lotAmount => 'Amount';

  @override
  String get lotPaidBy => 'Paid by';

  @override
  String get lotPaidByBusiness => 'The business';

  @override
  String lotLinePaidBySince(String name, String month) {
    return 'Paid by $name since $month';
  }

  @override
  String get lotNote => 'Note';

  @override
  String get lotReceipt => 'Receipt';

  @override
  String get lotAttachReceipt => 'Attach a receipt';

  @override
  String get lotReceiptAttached => 'Receipt attached';

  @override
  String get lotUploadingReceipt => 'Uploading the receipt…';

  @override
  String lotNoPurchasesForMonth(String month) {
    return 'No purchases logged for $month.';
  }

  @override
  String get lotExpenseName => 'Name';

  @override
  String get lotExpenseSupplier => 'Supplier or detail';

  @override
  String get lotHowItBehaves => 'How it behaves';

  @override
  String get lotMonthlyAmount => 'Monthly amount';

  @override
  String lotRevenueForYear(String year) {
    return 'Revenue $year';
  }

  @override
  String lotExpensesForYear(String year) {
    return 'Expenses $year';
  }

  @override
  String get lotNetProfit => 'Net profit';

  @override
  String lotParkingIncomeForYear(String year) {
    return 'Parked-car income $year';
  }

  @override
  String lotParkingCollectedInYear(String year) {
    return 'Collected in $year';
  }

  @override
  String get lotLegendParkedCars => 'Parked cars';

  @override
  String get lotMargin => 'Margin';

  @override
  String get lotParkingIncome => 'Parked-car income';

  @override
  String get lotParkingIncomeNote =>
      'Paid, still to come, and past due. Current standing.';

  @override
  String get lotParkingInLot => 'In the lot';

  @override
  String get lotParkingGenerated => 'Generated so far';

  @override
  String get lotParkingCollected => 'Collected';

  @override
  String get lotParkingCollectedNote => 'Already paid';

  @override
  String get lotParkingOwed => 'Still owed';

  @override
  String get lotParkingOwedNote => 'Money yet to come';

  @override
  String get lotParkingOverdue => 'Overdue';

  @override
  String lotParkingOverdueCars(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count cars past the end date, still owing',
      one: '1 car past the end date, still owing',
    );
    return '$_temp0';
  }

  @override
  String get lotActivityGenerated => 'Generated so far';

  @override
  String get lotActivityCollected => 'Collected';

  @override
  String get lotActivityAwaiting => 'Awaiting';

  @override
  String get lotActivityJobs => 'Jobs';

  @override
  String get lotActivityOwed => 'Owed';

  @override
  String get lotRangeThisMonth => 'This month';

  @override
  String get lotRangeLast3Months => 'Last 3 months';

  @override
  String get lotRangeCustom => 'Custom';

  @override
  String get lotRangeFrom => 'From month';

  @override
  String get lotRangeTo => 'To month';

  @override
  String get lotPayAll => 'All money';

  @override
  String get lotPayOwed => 'Owed';

  @override
  String get lotPayCollected => 'Collected';

  @override
  String get lotRevenueSources => 'Where the revenue comes from';

  @override
  String get lotRevenueSourcesNote =>
      'Activities this year, plus car parking generated to date.';

  @override
  String get lotRevenueCarParking => 'Car parking';

  @override
  String get lotRevenueOneOff => 'One-off jobs';

  @override
  String get lotRevenueTotal => 'Total revenue';

  @override
  String lotNoRevenueYear(String year) {
    return 'No revenue recorded in $year yet.';
  }

  @override
  String get lotMonthByMonth => 'Month by month';

  @override
  String get lotErrActivityType => 'Choose what was done.';

  @override
  String get lotErrCustomLabel => 'Say what was done.';

  @override
  String get lotErrFee => 'Enter the fee charged.';

  @override
  String get lotErrCustomerName => 'Enter the customer\'s name.';

  @override
  String get lotErrVin => 'Enter the VIN.';

  @override
  String get lotErrLinkContact =>
      'A payment link needs a phone number or an email address.';

  @override
  String get lotErrReceivedBy => 'Say which staff member took the payment.';

  @override
  String get lotErrExpenseAmount => 'Enter what was spent.';

  @override
  String get lotErrExpensePaidBy => 'Say who paid for it.';

  @override
  String lotErrExpenseProof(String amount) {
    return 'Attach a receipt: this business asks for proof at $amount and above.';
  }

  @override
  String get lotCouldNotSave => 'Could not save it. Try again.';

  @override
  String get lotWhereTheMoneyGoes => 'Where the money goes';

  @override
  String get lotOtherExpense => 'Other';

  @override
  String lotNothingSpentYear(String year) {
    return 'Nothing spent in $year.';
  }

  @override
  String get lotShareUnderOnePercent => '<1%';

  @override
  String get lotVinMatchedExisting =>
      'Filled in from a vehicle you already have.';

  @override
  String get lotDecodingVin => 'Reading the VIN…';

  @override
  String get lotLedgerSubtitle => 'What the lot earned and spent.';

  @override
  String get businessTransportRowSubtitle =>
      'Requests to quote, and jobs to move.';

  @override
  String get parkingWalkInsOnly => 'Walk-ins only';

  @override
  String get parkingWalkInsOnlyNote =>
      'This lot takes walk-ins only — contact them to arrange parking.';

  @override
  String get parkingAcceptReservations =>
      'Accept online reservations from customers';

  @override
  String get parkingAcceptReservationsHelp =>
      'Off makes this a walk-in-only lot: it still shows in customer search so people can find and contact you, but they can\'t book or pay online — you record every car yourself.';

  @override
  String get parkingScoreInLot => 'In the lot';

  @override
  String get parkingKindReserved => 'Reserved';

  @override
  String get parkingKindPending => 'Pending payment';

  @override
  String get parkingKindCancelled => 'Cancelled';

  @override
  String get parkingPayPart => 'Part paid';

  @override
  String get parkingFiltersClear => 'Clear';

  @override
  String get parkingScoreLeft => 'Left';

  @override
  String get parkingScoreCollected => 'Collected';

  @override
  String get parkingScoreOwed => 'Owed';

  @override
  String get parkingScoreSpaces => 'Spaces';

  @override
  String get parkingNotPaidYet => 'They have not paid yet';

  @override
  String get parkingAlreadyPaid => 'They have already paid';

  @override
  String get parkingPaidPartOfIt => 'They paid part of it';

  @override
  String get parkingAlreadyPaidInFull => 'They have already paid in full';

  @override
  String get parkingHowMuchDidTheyPay => 'How much did they pay?';

  @override
  String get parkingSayWhoReceived =>
      'Say who took the money so it can be reconciled.';

  @override
  String get parkingEnterDaysPaid => 'Enter how many days they paid for.';

  @override
  String get parkingEnterAmountPaid => 'Enter how much they paid.';

  @override
  String get parkingHowDidTheyPay => 'How did they pay?';

  @override
  String get directPaymentSettledExplainer =>
      'We take no cut. The car is recorded and settled in one go - this cannot be undone here.';

  @override
  String get directPaymentPartPaidExplainer =>
      'We take no cut. The car is recorded, the part payment is taken, and the rest stays owed.';

  @override
  String get parkingRecordedAndPaid => 'Recorded, and marked as paid.';

  @override
  String get parkingRecordedAndPartPaid =>
      'Recorded, and the part payment was taken.';

  @override
  String get parkingRecordedNotSettled =>
      'The car was recorded, but marking it paid failed. Mark the payment received on the record.';

  @override
  String get parkingRecordedNotPartPaid =>
      'The car was recorded, but the part payment failed. Record it on the car.';

  @override
  String get parkingPriceLabel => 'Price';

  @override
  String get parkingState => 'State';

  @override
  String parkingPlacesNearby(int count) {
    return '$count places to park';
  }

  @override
  String get parkingRecordPartPayment => 'Record a part payment';

  @override
  String parkingPaidSoFar(String amount) {
    return 'Paid so far: $amount';
  }

  @override
  String get parkingDays => 'Days';

  @override
  String get parkingAmount => 'Amount (\$)';

  @override
  String get parkingDaysPaid => 'Days paid';

  @override
  String get parkingAmountPaid => 'Amount paid (\$)';

  @override
  String get parkingRecordPayment => 'Record payment';

  @override
  String get parkingPartPaymentRecorded => 'Part payment recorded.';

  @override
  String get parkingEnterDaysOrAmount => 'Enter the days or the amount paid.';

  @override
  String get parkingReceivedBy => 'Received by';

  @override
  String get parkingRegisteredBy => 'Registered by';

  @override
  String get parkingLeaves => 'Leaves';

  @override
  String get parkingBilledThrough => 'Billed through';

  @override
  String get parkingNothingBilledYet => 'Nothing yet';

  @override
  String get parkingUnbilled => 'Unbilled';

  @override
  String parkingUnbilledDays(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count days',
      one: '1 day',
    );
    return '$_temp0';
  }

  @override
  String get parkingAccrualPricedNote =>
      'Priced for its leave date when it was recorded, so nothing accrues day by day.';

  @override
  String parkingAccrualSinceNote(String date) {
    return 'Accruing since $date. Bill it whenever you like — the car stays in place.';
  }

  @override
  String get parkingAccrualFirstBillNote =>
      'Nothing billed yet. Bill it through today to send the first link.';

  @override
  String get parkingAccrualCaughtUpNote =>
      'Everything up to today has been billed.';

  @override
  String parkingBillThroughToday(String amount) {
    return 'Bill $amount through today';
  }

  @override
  String get parkingNothingToBill => 'Nothing to bill';

  @override
  String get parkingBillLinkSent => 'Payment link sent.';

  @override
  String get parkingBillCouldNotBeSent => 'The payment link could not be sent.';

  @override
  String get parkingPaymentReceivedInPerson => 'Payment received in person';

  @override
  String get parkingRecordedAsReceived => 'Recorded as received.';

  @override
  String get parkingCarLeftToday => 'Car left today';

  @override
  String get parkingCarLeftTodayExplain =>
      'This stamps today as the leave date and stops the daily charge. Anything still owed stays owed.';

  @override
  String get parkingStayClosed => 'Stay closed.';

  @override
  String get parkingStayCouldNotBeClosed => 'The stay could not be closed.';

  @override
  String parkingMarkFullyPaid(String amount) {
    return 'Mark as fully paid ($amount)';
  }

  @override
  String get parkingMarkedFullyPaid => 'Marked as paid.';

  @override
  String get parkingNothingOutstanding => 'Nothing is outstanding on this car.';

  @override
  String parkingPaidSoFarOfTotal(String paid, String total, String owed) {
    return 'Paid so far: $paid of $total — $owed still owed';
  }

  @override
  String get lotActivityTypesTitle => 'Activities & rates';

  @override
  String get lotActivityTypesSubtitle =>
      'What this lot charges for, and the price staff see when they record it.';

  @override
  String get lotActivityTypeName => 'Name';

  @override
  String get lotActivityTypeFee => 'Default fee (\$)';

  @override
  String get lotActivityTypeNeedsAuctionHouse => 'Asks for an auction house';

  @override
  String get lotActivityTypeShown => 'Shown when recording';

  @override
  String get lotActivityTypeAdd => 'Add an activity';

  @override
  String get lotActivityTypeSaved => 'Activity saved.';

  @override
  String get lotActivityTypeRemoved => 'Removed.';

  @override
  String get lotActivityTypeRemove => 'Remove';

  @override
  String get lotActivityTypeRemoveTitle => 'Remove this activity';

  @override
  String get lotActivityTypeRemoveExplain =>
      'It leaves the list staff pick from. Entries already recorded keep the name they were saved with.';

  @override
  String get lotActivityTypeNameRequired => 'Give the activity a name.';

  @override
  String get lotActivityTypesEmpty =>
      'No activities yet. Add the first one so staff have something to record.';

  @override
  String get lotActivityTypeCouldNotBeSaved =>
      'The activity could not be saved.';

  @override
  String get lotProofThresholdTitle => 'Require a receipt from';

  @override
  String get lotProofThresholdHint =>
      'Staff must attach a receipt at this amount and above. Zero never asks for one.';

  @override
  String get lotProofNeverRequired => 'A receipt is never required.';

  @override
  String get lotProofThresholdSaved => 'Receipt rule saved.';

  @override
  String get lotProofThresholdCouldNotBeSaved =>
      'The receipt rule could not be saved.';

  @override
  String get parkingRateCardsTitle => 'Other prices (optional)';

  @override
  String get parkingRateCardsHint =>
      'A bigger space, a long-stay deal, a rate for a dealer who brings several cars. Give each one a name and a price per day; staff pick it when they record a car. A row without a name and a price is not saved.';

  @override
  String get parkingRateCardName => 'Price name';

  @override
  String get parkingRateCardNameHint => 'e.g. SUV / oversize';

  @override
  String get parkingRateCardDaily => 'Price / day (\$)';

  @override
  String get parkingRateCardMinDays => 'Min days';

  @override
  String get parkingRateCardAdd => 'Add a price';

  @override
  String get parkingRateCardRemove => 'Remove this price';

  @override
  String get lotLedgerSettings => 'Ledger settings';

  @override
  String get lotActivityTypeHidden => 'Hidden';

  @override
  String get parkingViewList => 'List';

  @override
  String get parkingViewCards => 'Cards';

  @override
  String parkingDaysAtRate(int count, String rate) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count days',
      one: '1 day',
    );
    return '$_temp0 · $rate/day';
  }

  @override
  String get lotRecordedBy => 'Recorded by';

  @override
  String get lotPartPaid => 'Part paid';

  @override
  String lotPaidOfTotal(String paid, String total) {
    return '$paid of $total';
  }

  @override
  String lotStillOwed(String amount) {
    return '$amount still owed';
  }

  @override
  String get lotBalance => 'Balance';

  @override
  String get lotPaidSoFar => 'Paid so far';

  @override
  String get lotNoVehicle => 'No car';

  @override
  String get lotNoVehicleNote => 'This activity is recorded without a vehicle.';

  @override
  String get lotActivityTypeNeedsVehicle => 'Done to a car';

  @override
  String get lotActivityTypeNeedsVehicleNote =>
      'Turn this off for work with no vehicle, such as lending an auction account. Staff are then not asked for a VIN.';

  @override
  String get lotRecordPayment => 'Record a payment';

  @override
  String get lotRecordPaymentNote =>
      'Money taken in person. It comes off the balance now, and the customer\'s link asks for what is left.';

  @override
  String get lotPaymentAmount => 'Amount taken (\$)';

  @override
  String lotPaymentMaxNote(String amount) {
    return 'At most $amount — what is still owed on this entry.';
  }

  @override
  String get lotPaymentNote => 'Note (optional)';

  @override
  String lotPaymentRecorded(String amount) {
    return '$amount recorded.';
  }

  @override
  String lotPaymentSettled(String amount) {
    return '$amount recorded — settled in full.';
  }

  @override
  String get lotPayments => 'Payments';

  @override
  String get lotPaymentsNote =>
      'Every payment taken against this entry, whichever route it came in on.';

  @override
  String get lotNoPaymentsYet =>
      'No individual payments recorded on this entry.';

  @override
  String get lotPaymentsCouldNotBeLoaded => 'The payments could not be loaded.';

  @override
  String get lotPaymentInPerson => 'In person';

  @override
  String get lotPaymentOnline => 'Online';

  @override
  String lotPaymentOverpaid(String amount) {
    return '$amount over the balance';
  }

  @override
  String get lotErrActivityVoided =>
      'This entry was voided — record a new one instead.';

  @override
  String get lotErrActivityCancelled =>
      'This entry was cancelled, so no money can be taken against it.';

  @override
  String get lotErrNothingToPay => 'This entry has no fee to pay.';

  @override
  String get lotErrAlreadyPaid => 'This entry is already paid in full.';

  @override
  String get lotErrNoAmount => 'Enter the amount taken.';

  @override
  String lotErrBelowCardMinimum(String amount) {
    return 'A card payment starts at $amount.';
  }

  @override
  String lotErrBelowAmountPaid(String amount) {
    return '$amount has already been taken on this entry. The fee cannot go below it.';
  }

  @override
  String get ctrTitle => 'Containers';

  @override
  String get ctrSubtitle => 'What went into each box, recorded from the yard.';

  @override
  String get ctrStatusLoading => 'Loading';

  @override
  String get ctrStatusShipped => 'Shipped';

  @override
  String get ctrStatusArrived => 'Ready for pickup';

  @override
  String get ctrNewContainer => 'New container';

  @override
  String get ctrEditContainer => 'Edit container';

  @override
  String get ctrCreate => 'Create';

  @override
  String get ctrCreating => 'Creating…';

  @override
  String get ctrLabel => 'Working name';

  @override
  String get ctrLabelHint => 'e.g. Sailing 3 Oct, box 2';

  @override
  String get ctrLabelOptionalNote =>
      'Optional once there is a container or booking number.';

  @override
  String get ctrNumber => 'Container number';

  @override
  String get ctrNumberHint =>
      'Four letters and seven digits, once the line sends it';

  @override
  String get ctrBookingReference => 'Booking / BL reference';

  @override
  String get ctrDestination => 'Destination';

  @override
  String get ctrChooseDestination => 'Choose a country';

  @override
  String get ctrSearchCountries => 'Search countries';

  @override
  String get ctrYourDestinations => 'Your destinations';

  @override
  String get ctrEveryOtherCountry => 'Every other country';

  @override
  String get ctrEveryCountry => 'Every country';

  @override
  String get ctrDestinationUnset => 'No destination yet';

  @override
  String get ctrShippingLine => 'Shipping line';

  @override
  String get ctrShippingLineGuess =>
      'Not sure — guess from the container number';

  @override
  String get ctrSearchShippingLines => 'Search shipping lines';

  @override
  String get ctrShippingLineNeeded =>
      'Tracking couldn\'t find the shipping line — choose it to start tracking.';

  @override
  String get ctrNotes => 'Notes';

  @override
  String get ctrLockedNote =>
      'Shipped. The list is the record of what went; the shipped date, the mattresses, the notes and the shipping line stay open.';

  @override
  String get ctrNoContainers => 'No containers yet.';

  @override
  String get ctrNoContainersHint => 'Create one when you start loading a box.';

  @override
  String get ctrNoLoading => 'No container is loading.';

  @override
  String get ctrNoShipped => 'No container has shipped.';

  @override
  String get ctrNoArrived => 'No container is ready for pickup yet.';

  @override
  String get ctrEmptyContainer => 'Nothing loaded yet';

  @override
  String get ctrEmptyContainerHint =>
      'Add the first car, barrels or anything else that went in.';

  @override
  String ctrCarsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count cars',
      one: '1 car',
    );
    return '$_temp0';
  }

  @override
  String ctrBarrelsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count barrels',
      one: '1 barrel',
    );
    return '$_temp0';
  }

  @override
  String ctrOtherCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count other items',
      one: '1 other item',
    );
    return '$_temp0';
  }

  @override
  String ctrSailed(String date) {
    return 'Sailed $date';
  }

  @override
  String ctrArrivedOn(String date) {
    return 'Ready for pickup $date';
  }

  @override
  String get ctrLoaded => 'Loaded';

  @override
  String get ctrAddLine => 'Add to the container';

  @override
  String get ctrAdd => 'Add';

  @override
  String get ctrAdding => 'Adding…';

  @override
  String get ctrKind => 'What is it?';

  @override
  String get ctrKindCar => 'A car';

  @override
  String get ctrKindBarrels => 'Barrels';

  @override
  String get ctrKindOther => 'Something else';

  @override
  String get ctrQuantity => 'How many';

  @override
  String get ctrDescription => 'What it is';

  @override
  String get ctrOwner => 'Whose is it?';

  @override
  String get ctrOwnerCustomer => 'A customer\'s';

  @override
  String get ctrOwnerCustomerNote =>
      'Name the customer, so the list says whose it is.';

  @override
  String get ctrOwnerStock => 'Business stock';

  @override
  String get ctrOwnerStockNote => 'Bought to sell abroad. No customer to name.';

  @override
  String get ctrReceiver => 'Receiver at destination';

  @override
  String get ctrReceiverHint => 'The name written on it';

  @override
  String get ctrReceiverPhone => 'Receiver\'s phone';

  @override
  String get ctrSplitHint =>
      'Several customers\' barrels in one go? Save each customer\'s share and add the next.';

  @override
  String get ctrSaveAndAnother => 'Save & add another';

  @override
  String get ctrAddAndClose => 'Add & close';

  @override
  String ctrAddedSoFar(String list) {
    return 'Added so far: $list';
  }

  @override
  String get ctrStock => 'Stock';

  @override
  String ctrTimes(int count) {
    return '× $count';
  }

  @override
  String get ctrRemoveLine => 'Remove from the container';

  @override
  String get ctrRemoveLineTitle => 'Remove this line?';

  @override
  String get ctrRemoveLineMessage =>
      'It comes off the loading list. You can add it again.';

  @override
  String get ctrRemove => 'Remove';

  @override
  String get ctrMoveLine => 'Move to another container';

  @override
  String get ctrMoveTo => 'Move to';

  @override
  String get ctrNoOtherLoading => 'No other container is loading right now.';

  @override
  String get ctrMoved => 'Moved.';

  @override
  String get ctrShip => 'Mark shipped';

  @override
  String get ctrShipTitle => 'Mark this container shipped?';

  @override
  String get ctrShipMessage =>
      'The list becomes the record of what went. Only the notes stay open after this.';

  @override
  String get ctrShippedDone => 'Marked shipped.';

  @override
  String get ctrArrive => 'Mark ready for pickup';

  @override
  String get ctrArriveTitle => 'Mark this container ready for pickup?';

  @override
  String get ctrArriveMessage =>
      'Customers are told on WhatsApp where to collect their goods. Its cars are free to go on a new container.';

  @override
  String get ctrArrivedDone => 'Marked ready for pickup.';

  @override
  String get ctrDelete => 'Delete container';

  @override
  String get ctrDeleteTitle => 'Delete this container?';

  @override
  String get ctrDeleteMessage =>
      'Only an empty container that is still loading can be deleted.';

  @override
  String get ctrDeleted => 'Deleted.';

  @override
  String get ctrOpenDocument => 'Loading list';

  @override
  String get ctrSearchHint => 'VIN, customer or phone';

  @override
  String get ctrNoSearchMatch => 'Nothing matches.';

  @override
  String ctrHitsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count matches',
      one: '1 match',
    );
    return '$_temp0';
  }

  @override
  String ctrLinkShipped(String container, String date) {
    return 'In $container · sailed $date';
  }

  @override
  String ctrLinkShippedNoDate(String container) {
    return 'In $container';
  }

  @override
  String ctrLinkLoading(String name) {
    return 'Loading in $name';
  }

  @override
  String get ctrCreated => 'Container created.';

  @override
  String get ctrUpdated => 'Saved.';

  @override
  String get ctrLineAdded => 'Added.';

  @override
  String get ctrLineRemoved => 'Removed.';

  @override
  String get ctrCouldNotLoad => 'The containers could not be loaded.';

  @override
  String get ctrLoadOlderContainers => 'Load older containers';

  @override
  String get ctrErrLabelRequired =>
      'Give the container a working name, or its container or booking number.';

  @override
  String get ctrErrNumberInvalid =>
      'A container number is four letters and seven digits, like MSKU1234567. Booking numbers and bills of lading go in the reference field.';

  @override
  String get ctrErrCarrierInvalid => 'Choose the shipping line from the list.';

  @override
  String get ctrErrStatusInvalid =>
      'That is not a state a container can be in.';

  @override
  String get ctrErrTransitionInvalid =>
      'A container only moves forward: loading, then shipped, then ready for pickup.';

  @override
  String get ctrErrDestinationRequired =>
      'Choose where this container is going before it ships.';

  @override
  String get ctrErrEmpty =>
      'Nothing is on this container yet, so it can\'t ship.';

  @override
  String get ctrErrLocked =>
      'This container has shipped. Its list is the record of what went; add a note instead of changing it.';

  @override
  String get ctrErrHasLines =>
      'This container has lines on it. Remove them first, or leave it.';

  @override
  String get ctrErrUndoNotShipped => 'This container is still loading.';

  @override
  String get ctrErrUndoHasCars =>
      'This container arrived with cars on it, so it can\'t go back to loading.';

  @override
  String get ctrErrUndoOwnerOnly =>
      'Only the owner can put a shipped container back to loading.';

  @override
  String get ctrErrNotFound => 'Container not found.';

  @override
  String get ctrErrLineNotFound => 'That line is no longer on the container.';

  @override
  String get ctrErrLineKind =>
      'Say what this line is: a car, barrels, or something else.';

  @override
  String get ctrErrQuantity => 'Enter how many.';

  @override
  String get ctrErrDescription => 'Say what it is.';

  @override
  String get ctrErrOwnerKind =>
      'Say whose this is: a customer, or your own stock.';

  @override
  String get ctrErrVinAlreadyLoaded =>
      'This car is already on another container that hasn\'t arrived.';

  @override
  String ctrErrVinAlreadyLoadedIn(String container) {
    return 'This car is already on $container, which hasn\'t arrived.';
  }

  @override
  String get ctrErrMoveTarget =>
      'You can only move a line to a container that is still loading.';

  @override
  String get ctrErrCustomerPhoneInvalid =>
      'The customer\'s phone doesn\'t look like a phone number.';

  @override
  String get ctrErrReceiverPhoneInvalid =>
      'The receiver\'s phone doesn\'t look like a phone number.';

  @override
  String get ctrOtherPhone => 'Other number (optional)';

  @override
  String get ctrErrCustomerPhone2Invalid =>
      'The sender\'s other number doesn\'t look like a phone number.';

  @override
  String get ctrErrReceiverPhone2Invalid =>
      'The receiver\'s other number doesn\'t look like a phone number.';

  @override
  String get ctrNotifyToggle =>
      'Send this person WhatsApp updates about this shipment';

  @override
  String get ctrErrReceiverName => 'Enter the receiver\'s name.';

  @override
  String get ctrSenderIsReceiver => 'Sender is the receiver';

  @override
  String get ctrNotifyNeedsPhone => 'Add a phone number to turn this on.';

  @override
  String get ctrPhoneNeedsCountryCode =>
      'Add the country code so WhatsApp updates can reach this number.';

  @override
  String ctrLineTrackingCode(String code) {
    return 'Tracking code $code';
  }

  @override
  String ctrUpdatesTo(String names) {
    return 'WhatsApp updates to $names';
  }

  @override
  String get ctrUpdatesOff => 'No WhatsApp updates';

  @override
  String get ctrCustomerPhoneNoCountryCode =>
      'The customer\'s phone has no country code, so WhatsApp updates can\'t reach it.';

  @override
  String get ctrReceiverPhoneNoCountryCode =>
      'The receiver\'s phone has no country code, so WhatsApp updates can\'t reach it.';

  @override
  String get ctrReceiverShort => 'Receiver';

  @override
  String get ctrEditContacts => 'Edit contacts';

  @override
  String get ctrEditContactsNote =>
      'Names and phones can be corrected at any time, even after the container ships.';

  @override
  String get ctrContactsSaved => 'Contacts updated';

  @override
  String get ctrEditLine => 'Edit line';

  @override
  String get ctrLineUpdated => 'Line updated.';

  @override
  String get ctrEditLineNote =>
      'What it is and whose it is can change until the container ships. After that, only the contacts.';

  @override
  String get ctrLotQuestion => 'Is this car parked in your lot?';

  @override
  String get ctrLotYes => 'Yes';

  @override
  String get ctrLotYesNote => 'Pick it from the cars in the lot.';

  @override
  String get ctrLotNo => 'No';

  @override
  String get ctrLotNoNote => 'Enter or scan the VIN.';

  @override
  String get ctrLotChange => 'Change';

  @override
  String get ctrLotPickTitle => 'Which car?';

  @override
  String get ctrLotFilterHint => 'VIN, owner or make';

  @override
  String get ctrLotNoCars => 'No cars are parked right now.';

  @override
  String get ctrLotNoMatch => 'No parked car matches.';

  @override
  String get ctrLotEnterVinInstead => 'Enter the VIN instead';

  @override
  String get ctrLotCarUnknown => 'Car';

  @override
  String ctrLotTaken(String container) {
    return 'Already on $container';
  }

  @override
  String get ctrLotPicked => 'Filled in from the car in your lot.';

  @override
  String get ctrLotPickAnother => 'Choose a different car';

  @override
  String get invMenuTitle => 'Invoices & receipts';

  @override
  String get invMenuSubtitle =>
      'What you sold and what is owed, as PDFs to send.';

  @override
  String get invPermissionLabel => 'Invoices';

  @override
  String get invTitle => 'Invoices & receipts';

  @override
  String get invNew => 'New invoice';

  @override
  String get invSearchHint => 'Number, title, customer or phone';

  @override
  String get invFilterOpen => 'Open';

  @override
  String get invFilterOverdue => 'Overdue';

  @override
  String get invFilterPaid => 'Paid';

  @override
  String get invFilterAll => 'All';

  @override
  String get invStatOpen => 'Open';

  @override
  String get invStatOwed => 'Owed to you';

  @override
  String get invStatCollected => 'Collected';

  @override
  String get invEmptyTitle => 'No invoices yet';

  @override
  String get invEmptyHint => 'Open one the next time you sell something.';

  @override
  String get invNoMatch => 'No invoices match.';

  @override
  String get invStatusOpen => 'Open';

  @override
  String get invStatusOverdue => 'Overdue';

  @override
  String get invStatusPaid => 'Paid';

  @override
  String get invKindInvoice => 'Invoice';

  @override
  String get invKindReceipt => 'Receipt';

  @override
  String invFor(String name) {
    return 'For $name';
  }

  @override
  String invDue(String day) {
    return 'Due $day';
  }

  @override
  String invPaidOn(String day) {
    return 'Paid on $day';
  }

  @override
  String get invNoDueDate => 'No due date';

  @override
  String get invTotal => 'Total';

  @override
  String get invPaid => 'Paid';

  @override
  String get invBalanceDue => 'Balance due';

  @override
  String get invLines => 'Lines';

  @override
  String get invPayments => 'Payments';

  @override
  String get invNoLines => 'Nothing on this invoice yet. Add the first line.';

  @override
  String get invNoPayments => 'No payment recorded yet.';

  @override
  String get invAddLine => 'Add line';

  @override
  String get invEditLine => 'Edit line';

  @override
  String get invRemoveLine => 'Remove line';

  @override
  String get invRemoveLineMessage =>
      'It comes off the invoice and the balance drops. The history keeps it.';

  @override
  String get invRecordPayment => 'Record a payment';

  @override
  String get invRevertPayment => 'Revert payment';

  @override
  String get invRevertMessage =>
      'The balance goes back up. The payment stays in the history, struck through.';

  @override
  String get invReverted => 'Reverted';

  @override
  String get invSavePdf => 'View PDF';

  @override
  String get invShareText => 'Send as text';

  @override
  String get invHistory => 'History';

  @override
  String get invEdit => 'Edit';

  @override
  String get invDelete => 'Delete invoice';

  @override
  String get invDeleteMessage => 'Its number will not be reused.';

  @override
  String get invFormTitle => 'Title';

  @override
  String get invFormTitleHint => 'e.g. 2014 Corolla, or Barrels to Conakry';

  @override
  String get invFormEmail => 'Email';

  @override
  String get invFormIssuedOn => 'Invoice date';

  @override
  String get invFormDueOn => 'Due date';

  @override
  String get invFormDueHint => 'Leave blank if there is no deadline';

  @override
  String get invFormNotes => 'Notes on the paper';

  @override
  String get invOpen => 'Open invoice';

  @override
  String get invOpening => 'Opening…';

  @override
  String get invSave => 'Save';

  @override
  String get invSaving => 'Saving…';

  @override
  String get invLineWhat => 'What it is';

  @override
  String get invLineWhatHint => 'e.g. 2014 Toyota Corolla, or Barrels';

  @override
  String get invLineQty => 'How many';

  @override
  String get invLineUnit => 'Price for one (\$)';

  @override
  String get invLineVin => 'VIN (cars only)';

  @override
  String invLineEach(int qty, String each) {
    return '$qty × $each';
  }

  @override
  String get invSaveAndAnother => 'Save & add another';

  @override
  String get invAddAndClose => 'Add & close';

  @override
  String get invPayAmount => 'Amount received (\$)';

  @override
  String get invPayMethod => 'How it arrived';

  @override
  String get invPayDate => 'Date';

  @override
  String get invPayNote => 'Note (optional)';

  @override
  String get invPayWhole => 'Pay the whole balance';

  @override
  String invPayStillOwed(String amount) {
    return '$amount still owed';
  }

  @override
  String get invOpened => 'Invoice opened. Add the first line.';

  @override
  String get invUpdated => 'Saved.';

  @override
  String get invDeleted => 'Invoice deleted.';

  @override
  String get invLineAdded => 'Line added.';

  @override
  String get invLineUpdated => 'Line updated.';

  @override
  String get invLineRemoved => 'Line removed.';

  @override
  String get invPaymentRecorded => 'Payment recorded.';

  @override
  String get invPaidInFull => 'Paid in full — this is now a receipt.';

  @override
  String get invPaymentReverted => 'Payment reverted.';

  @override
  String get invNotFound => 'That invoice no longer exists.';

  @override
  String get invMethodCash => 'Cash';

  @override
  String get invMethodZelle => 'Zelle';

  @override
  String get invMethodCashapp => 'Cash App';

  @override
  String get invMethodVenmo => 'Venmo';

  @override
  String get invMethodCheck => 'Check';

  @override
  String get invMethodCardInPerson => 'Card in person';

  @override
  String get invMethodOther => 'Other';

  @override
  String get invErrTitle => 'Give the invoice a short title (what it is for).';

  @override
  String get invErrCustomer => 'Say who the invoice is for.';

  @override
  String get invErrIssuedOn => 'The invoice date is not a real date.';

  @override
  String get invErrDueOn => 'The due date is not a real date.';

  @override
  String get invErrDueOrder => 'The due date is before the invoice date.';

  @override
  String get invErrDescription => 'Say what the line is.';

  @override
  String get invErrQuantity => 'Enter how many (at least one).';

  @override
  String get invErrUnitPrice => 'Enter the price for one.';

  @override
  String get invErrTooLarge =>
      'That amount is larger than an invoice can carry.';

  @override
  String get invErrVin => 'A VIN is 17 letters and digits.';

  @override
  String get invErrAmount => 'Enter the amount received.';

  @override
  String get invErrMethod => 'Say how the payment arrived.';

  @override
  String get invErrPaidOn => 'The payment date is not a real date.';

  @override
  String get invErrExceeds => 'That is more than what is still owed.';

  @override
  String get invErrHasLines => 'Remove the lines and payments before deleting.';

  @override
  String get invPdfInvoice => 'INVOICE';

  @override
  String get invPdfReceipt => 'RECEIPT';

  @override
  String get invPdfBilledTo => 'Billed to';

  @override
  String get invPdfDate => 'Date';

  @override
  String get invPdfDue => 'Due';

  @override
  String get invPdfPaidOn => 'Paid on';

  @override
  String get invPdfDescription => 'Description';

  @override
  String get invPdfQty => 'Qty';

  @override
  String get invPdfEach => 'Each';

  @override
  String get invPdfAmount => 'Amount';

  @override
  String get invPdfTotal => 'Total';

  @override
  String get invPdfPaid => 'Paid';

  @override
  String get invPdfBalanceDue => 'Balance due';

  @override
  String get invPdfPaidInFull => 'Paid in full';

  @override
  String get invPdfNotes => 'Notes';

  @override
  String get invPdfPayments => 'Payments received';

  @override
  String get invPdfIssuedBy => 'Issued by';

  @override
  String get invPdfCustomer => 'Customer';

  @override
  String get invPdfFooter =>
      'Issued through Laawol Digital · laawoldigital.com';

  @override
  String get invLineVinFirst => 'VIN (selling a car? start here)';

  @override
  String get invLineVinFills => '17 characters — fills in the car below';

  @override
  String get invPayFor => 'What it is for';

  @override
  String get invPayWholeInvoice => 'The whole invoice';

  @override
  String invPayForLine(String what) {
    return 'for $what';
  }

  @override
  String get invPdfFor => 'for';

  @override
  String get pmeTitle => 'Month end';

  @override
  String get pmeButton => 'Month end';

  @override
  String get pmeShareMonth => 'View the month as PDF';

  @override
  String get pmePreviousMonth => 'Previous month';

  @override
  String get pmeNextMonth => 'Next month';

  @override
  String get pmeCarsOnLot => 'Cars on the lot';

  @override
  String get pmeBilled => 'Billed';

  @override
  String get pmeCollected => 'Collected';

  @override
  String get pmeStillOwed => 'Still owed';

  @override
  String pmeWhoOwesCount(int count) {
    return 'Who owes ($count)';
  }

  @override
  String pmeEveryCarCount(int count) {
    return 'Every car ($count)';
  }

  @override
  String get pmeNoCars => 'No car was on the lot that month.';

  @override
  String get pmeNobodyOwes => 'Nobody owes anything for this month.';

  @override
  String get pmeStillParked => 'Still parked';

  @override
  String get pmeLeft => 'Left';

  @override
  String get pmeSoFar => 'so far';

  @override
  String get pmeFromBefore => 'Unpaid from before';

  @override
  String pmeParkingLine(int days, String rate) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days',
      one: '1 day',
    );
    return '$_temp0 × $rate';
  }

  @override
  String pmeDays(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days',
      one: '1 day',
    );
    return '$_temp0';
  }

  @override
  String get pmeSharePdf => 'View the bill as PDF';

  @override
  String get pmeSendText => 'Send as text';

  @override
  String get pmeOpenCar => 'Open the car to record a payment';

  @override
  String get pmePdfFailed => 'The PDF could not be made. Try again.';

  @override
  String get pmePdfBill => 'MONTHLY BILL';

  @override
  String get pmePdfSummary => 'MONTH END';

  @override
  String get pmePdfVehicle => 'Vehicle';

  @override
  String get pmePdfPeriod => 'Period';

  @override
  String get pmeWhoOwes => 'Who still owes';

  @override
  String pmeCars(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count cars',
      one: '1 car',
    );
    return '$_temp0';
  }

  @override
  String get pmeCar => 'Car';

  @override
  String get pmeAmount => 'Amount';

  @override
  String get pmeTo => 'to';

  @override
  String get pmeRegisteredTo => 'registered to';

  @override
  String get pmeMonthTotal => 'Total for the month';

  @override
  String pmeEveryoneCount(int count) {
    return 'Everyone ($count)';
  }

  @override
  String pmePaidCount(int count) {
    return 'Paid ($count)';
  }

  @override
  String get pmeNobodyPaid => 'Nobody has paid for this month yet.';

  @override
  String pmeCustomersOwe(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count customers owe',
      one: '1 customer owes',
    );
    return '$_temp0';
  }

  @override
  String get pmePickCar => 'Which car?';

  @override
  String get pmeActivities => 'Activities';

  @override
  String get pmeActivity => 'Activity';

  @override
  String get pmeDate => 'Date';

  @override
  String get pmeParking => 'Parking';

  @override
  String get pmePaidToward => 'Paid toward';

  @override
  String get pmePaidWord => 'paid';

  @override
  String get pmeDueWord => 'due';

  @override
  String pmeItems(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items',
      one: '1 item',
    );
    return '$_temp0';
  }

  @override
  String pmeActivitiesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count activities',
      one: '1 activity',
    );
    return '$_temp0';
  }

  @override
  String get pmePaidInFull => 'paid in full';

  @override
  String get pmeMarkAllPaid => 'Mark all paid';

  @override
  String get pmeSettleHint =>
      'Each line is recorded the same way a payment is recorded by hand, so it shows on the car or the activity, in its history, and in your reports.';

  @override
  String get pmeTotalToRecord => 'Total to record';

  @override
  String get pmeWhoTookIt => 'Who took the money?';

  @override
  String get pmeSayWhoReceived => 'Say who received the money.';

  @override
  String get pmeNotIncluded => 'paid online, not included';

  @override
  String pmeRecordTotal(String amount) {
    return 'Record $amount';
  }

  @override
  String pmeTryAgain(int count) {
    return 'Try the $count again';
  }

  @override
  String pmeRecordingProgress(int done, int total) {
    return 'Recording $done of $total…';
  }

  @override
  String pmeRecordedAll(String amount, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items',
      one: '1 item',
    );
    return 'Recorded $amount — $_temp0.';
  }

  @override
  String pmeSomeFailed(int done, int total) {
    return '$done of $total recorded. These did not save:';
  }

  @override
  String pmeAlreadyPaid(int count) {
    return '$count already paid';
  }

  @override
  String get ctrPrintLabels => 'Print labels';

  @override
  String get ctrPrintLineLabels => 'Print labels for this package';

  @override
  String ctrPrintLabelsAll(String name) {
    return 'Labels for every package on $name';
  }

  @override
  String ctrPrintLabelsOne(String item) {
    return 'Labels for $item only';
  }

  @override
  String get ctrLabelPaper => 'Paper';

  @override
  String get ctrLabelSheet => 'Letter sheet';

  @override
  String get ctrLabelSheetNote =>
      'Avery 5524 or any 2 × 3 letter label sheet, six labels a page.';

  @override
  String get ctrLabelThermal => '4 × 6 thermal';

  @override
  String get ctrLabelThermalNote =>
      'One label per 4 × 6 in. roll label, for Zebra, Rollo and similar printers.';

  @override
  String get ctrLabelCopies => 'Labels per piece';

  @override
  String get ctrLabelTwo => 'Two';

  @override
  String get ctrLabelTwoNote =>
      'One for each side, so the package can still be read if one gets torn.';

  @override
  String get ctrLabelOne => 'One';

  @override
  String get ctrLabelOneNote => 'To replace a single torn or lost label.';

  @override
  String get ctrLabelPrintButton => 'Open labels to print';

  @override
  String get ctrLabelOpening => 'Opening…';

  @override
  String get ctrLabelsCouldNotOpen =>
      'The labels could not be opened. Try again in a moment.';

  @override
  String get ctrLabelTip =>
      'Labels open in your browser, ready to print. On barrels, weatherproof labels or clear tape over the label keep the code readable through rain.';

  @override
  String get pkgScanAction => 'Scan package';

  @override
  String get pkgScanTitle => 'Find a package';

  @override
  String get pkgScanHint => 'Point at the QR code on the package label';

  @override
  String get pkgNotAPackageQr => 'That QR code is not a Laawol package label.';

  @override
  String get pkgCameraUnavailable =>
      'The camera is unavailable. Type the code printed on the label, or search by name or phone below.';

  @override
  String get pkgTypeCode => 'Type the code';

  @override
  String get pkgQueryHint => 'CL-K7M4P2, a name or a phone';

  @override
  String get pkgQueryNote =>
      'Label too damaged to scan? Type the code printed beside the QR, or search by the customer\'s or receiver\'s name or phone.';

  @override
  String get pkgClear => 'Clear';

  @override
  String pkgOpenCode(String code) {
    return 'Open $code';
  }

  @override
  String get pkgNoMatchHint =>
      'Search covers customer and receiver names and phones, and VINs, on all your containers.';

  @override
  String get pkgTitle => 'Package';

  @override
  String get pkgCouldNotLoad =>
      'This package could not be loaded. Check your connection and try again.';

  @override
  String get pkgCouldNotOpenApp => 'That could not be opened on this phone.';

  @override
  String pkgNotFoundTitle(String code) {
    return '$code is not on any of your containers';
  }

  @override
  String get pkgNotFoundHint =>
      'The code may be mistyped, or the package belongs to another business. Its public tracking page still shows where it is going.';

  @override
  String get pkgLineGone =>
      'This package is no longer on any of your containers.';

  @override
  String get pkgLookUpPublicly => 'Open the public tracking page';

  @override
  String get pkgWhatItIs => 'What it is';

  @override
  String pkgQuantity(int count) {
    return 'Quantity: $count';
  }

  @override
  String pkgVin(String vin) {
    return 'VIN $vin';
  }

  @override
  String get pkgOwner => 'Owner';

  @override
  String get pkgNoReceiver => 'No receiver recorded.';

  @override
  String get pkgContainer => 'Container';

  @override
  String get pkgContainerUnknown => 'Container not found.';

  @override
  String get pkgUpdates => 'WhatsApp updates';

  @override
  String get pkgReprintLabels => 'Reprint labels';

  @override
  String get pkgOpenContainer => 'Open container';

  @override
  String get pkgNoCode => 'No tracking code yet';

  @override
  String get pkgNoName => 'No name';

  @override
  String get pkgNoPhone => 'No phone';

  @override
  String get pkgCall => 'Call';

  @override
  String get pkgWhatsApp => 'WhatsApp';

  @override
  String get pkgNoUpdateYet =>
      'No update has been sent yet. The first goes out when the container sails.';

  @override
  String pkgLastUpdate(String moment) {
    return 'Last update: $moment';
  }

  @override
  String pkgLastUpdateAt(String moment, String when) {
    return 'Last update: $moment, $when';
  }

  @override
  String pkgUpdateResult(String who, String status) {
    return '$who: $status';
  }

  @override
  String get pkgMomentShipped => 'left port';

  @override
  String get pkgMomentAtPort => 'at the destination port';

  @override
  String get pkgMomentArrived => 'ready for pickup';

  @override
  String get pkgMomentReceived => 'received';

  @override
  String get pkgResultSent => 'sent';

  @override
  String get pkgResultFailed => 'failed to send';

  @override
  String get pkgResultWaiting => 'waiting for WhatsApp to be connected';

  @override
  String get pkgResultWaitingTemplate =>
      'waiting for WhatsApp to approve the message';

  @override
  String get pkgResultNoPhone => 'not sent, no phone';

  @override
  String get pkgResultSwitchedOff => 'not sent, updates switched off';

  @override
  String get pkgResultNeedsCountryCode =>
      'not sent, the phone has no country code';

  @override
  String get pkgResultNotSent => 'not sent';

  @override
  String get moneyAmountInvalid => 'Enter an amount like 12.50 or 1,200.50.';

  @override
  String get authErrorUserDisabled =>
      'This account has been disabled. Contact support if you think this is a mistake.';

  @override
  String get authErrorTooManyRequests =>
      'Too many attempts. Wait a few minutes and try again.';

  @override
  String get authErrorNetwork =>
      'No connection. Check your internet and try again.';

  @override
  String get authErrorWeakPassword =>
      'Choose a stronger password - at least 6 characters.';

  @override
  String get authErrorEmailInUse =>
      'An account already exists with this email.';

  @override
  String get authErrorNoAccountForEmail => 'No account uses this email.';

  @override
  String get authErrorSignInUnavailable =>
      'Signing in with email is not available right now. Contact support.';

  @override
  String get authErrorSignInRequired => 'Sign in first.';

  @override
  String get authErrorInvalidOwnerPhone =>
      'Enter a valid owner phone number with country code.';

  @override
  String get authErrorInvalidBusinessPhone =>
      'Enter a valid business phone number with country code.';

  @override
  String get authErrorUnknown => 'Something went wrong. Please try again.';

  @override
  String get supportLoadEarlierMessages => 'Load earlier messages';

  @override
  String recordSavedReceiptUnavailable(String trackingCode) {
    return 'Saved. Tracking number: $trackingCode. The receipt could not be printed, but the record is saved - do not save it again.';
  }

  @override
  String get invStatCollectedThisMonth => 'Collected this month';

  @override
  String get invLoadOlder => 'Load older invoices';

  @override
  String get invSearchLoadedHint =>
      'Search covers every open invoice and the most recent paid ones. Load older invoices to search further back.';

  @override
  String get purchaseStatusAll => 'All';

  @override
  String get purchaseStatusReviewPending => 'Review pending';

  @override
  String get purchaseStatusNoShow => 'No-show';

  @override
  String get purchaseStatusForfeited => 'Deposit forfeited';

  @override
  String get paymentStatusFailed => 'Failed';

  @override
  String get paymentStatusNotRequired => 'Not required';

  @override
  String get extensionStatusRejected => 'Rejected';

  @override
  String extensionPaymentSuffix(String status) {
    return ' • payment $status';
  }

  @override
  String get purchaseMarkSoldTitle => 'Mark car sold?';

  @override
  String purchaseMarkSoldMessage(String carTitle) {
    return 'This will complete the paid hold for $carTitle.';
  }

  @override
  String get purchaseNoShowTitle => 'Customer did not come?';

  @override
  String purchaseNoShowMessage(String carTitle) {
    return 'This will release $carTitle, forfeit the hold deposit, and add this outcome to the buyer history.';
  }

  @override
  String get purchaseApproveExtensionTitle => 'Approve extension?';

  @override
  String get purchaseRejectExtensionTitle => 'Reject extension?';

  @override
  String get purchaseApproveExtensionMessage =>
      'The customer will be allowed to pay the extra hold amount.';

  @override
  String get purchaseRejectExtensionMessage =>
      'The current hold date will stay unchanged.';

  @override
  String get purchaseApprove => 'Approve';

  @override
  String get purchaseReject => 'Reject';

  @override
  String get purchaseForfeitedCannotComplete =>
      'A hold whose deposit was forfeited cannot be completed.';

  @override
  String get purchaseFilterBusiness => 'Business';

  @override
  String get purchaseAllBusinesses => 'All businesses';

  @override
  String get purchaseLoadMore => 'Load more';

  @override
  String get holdMaxDaysOutOfRange => 'Hold max days must be between 1 and 30.';

  @override
  String get holdAmountMustBePositive => 'Enter a positive paid hold amount.';

  @override
  String get holdMaxDaysLabel => 'Maximum hold days (1-30)';

  @override
  String get paidHoldReviewLabel => 'Paid hold';

  @override
  String get holdPricingBusinessDefault => 'Business default';

  @override
  String holdPricingFlatAmount(String amount) {
    return 'Flat $amount';
  }

  @override
  String holdPricingPerDayAmount(String amount) {
    return '$amount per day';
  }

  @override
  String openBarrelsJoinRequestSent(String deposit) {
    return 'Join request sent. Deposit: $deposit';
  }

  @override
  String openBarrelsPosted(String deposit) {
    return 'Shared barrel posted. Deposit: $deposit';
  }

  @override
  String openBarrelsPickupFee(String amount) {
    return 'Pickup fee: $amount';
  }

  @override
  String openBarrelsDropOffAt(String address) {
    return 'Drop off at $address';
  }

  @override
  String openBarrelsWalletApplied(String amount) {
    return 'wallet applied $amount';
  }

  @override
  String openBarrelsCardAmount(String amount) {
    return 'card $amount';
  }

  @override
  String get ctrSendStatus => 'Send current status on WhatsApp';

  @override
  String get ctrSendStatusTitle => 'Send the current status?';

  @override
  String get ctrSendStatusMessage =>
      'Everyone on this container who hasn’t heard its latest update gets it on WhatsApp now. People who already have it are not messaged again.';

  @override
  String get ctrSendStatusConfirm => 'Send';

  @override
  String ctrSendStatusQueued(int count, String moment) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Sending “$moment” to $count people on WhatsApp.',
      one: 'Sending “$moment” to 1 person on WhatsApp.',
    );
    return '$_temp0';
  }

  @override
  String ctrSendStatusInFlight(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count messages are already on their way.',
      one: '1 message is already on its way.',
    );
    return '$_temp0';
  }

  @override
  String get ctrSendStatusNothingToSend =>
      'Everyone who can be reached already has the latest update.';

  @override
  String ctrSendStatusAlreadyHad(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count people already had it.',
      one: '1 person already had it.',
    );
    return '$_temp0';
  }

  @override
  String ctrSendStatusCantReach(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count people can’t be reached (no phone, updates off, or no country code).',
      one:
          '1 person can’t be reached (no phone, updates off, or no country code).',
    );
    return '$_temp0';
  }

  @override
  String get ctrSendStatusNoNews =>
      'This container has no news for customers yet. They hear when it ships.';

  @override
  String get ctrWhatsAppNotConnectedTitle => 'WhatsApp isn’t connected yet';

  @override
  String get ctrWhatsAppNotConnectedMessage =>
      'Nothing was sent. Updates are being recorded, and once the platform connects WhatsApp you can send everyone on this container its current status from here.';

  @override
  String get pkgResultQueued => 'queued to send';

  @override
  String get pkgResultSending => 'sending';

  @override
  String get pkgResultRetrying => 'retrying after a failed try';

  @override
  String get businessServiceBarrelShipping => 'Barrel shipping';

  @override
  String get businessServiceSharedBarrels => 'Shared barrels';

  @override
  String get businessServiceFreight => 'Freight (retired)';

  @override
  String get businessServiceCarSales => 'Car sales';

  @override
  String get businessServiceCarParking => 'Car parking';

  @override
  String get businessServiceCarTransport => 'Car transport';

  @override
  String get businessServiceBarrelShippingHint =>
      'Ship barrels to destination countries.';

  @override
  String get businessServiceSharedBarrelsHint =>
      'Pool partial barrels and match customers by destination.';

  @override
  String get businessServiceFreightHint =>
      'Retired: parcels now go through Send a package.';

  @override
  String get businessServiceCarSalesHint =>
      'List cars for customers to browse and buy.';

  @override
  String get businessServiceCarParkingHint =>
      'Manage parked cars and parking receipts.';

  @override
  String get businessServiceCarTransportHint => 'Track car transport requests.';

  @override
  String get customerServiceCars => 'Cars';

  @override
  String get customerServiceBarrel => 'Send barrels';

  @override
  String get customerServiceShared => 'Shared barrels';

  @override
  String get customerServiceFreight => 'Freight';

  @override
  String get customerServicePark => 'Park a car';

  @override
  String get customerServiceTransport => 'Transport';

  @override
  String get customerServicePurchases => 'Purchases';

  @override
  String get customerServiceViewings => 'Car viewings';

  @override
  String get customerServiceTracking => 'Tracking';

  @override
  String get transportJourneyBooked => 'Booked';

  @override
  String get transportJourneyScheduled => 'Scheduled';

  @override
  String get transportJourneyOnItsWay => 'On its way';

  @override
  String get transportJourneyDelivered => 'Delivered';

  @override
  String get openBarrelsDeadline => 'Deadline';

  @override
  String get openBarrelsMode => 'Mode';

  @override
  String get openBarrelsDeposit => 'Deposit';

  @override
  String get openBarrelsPerShare => 'Per share';

  @override
  String get openBarrelsAckDelay =>
      'I understand one bad item can delay the shared barrel.';

  @override
  String get openBarrelsAckProhibited =>
      'I confirm there are no prohibited or unsafe items.';

  @override
  String get openBarrelsAckContents =>
      'I confirm the contents and estimated weight are accurate.';

  @override
  String get openBarrelsPickupBorough => 'Pickup borough';

  @override
  String get openBarrelsPickupAddress => 'Pickup address';

  @override
  String get openBarrelsRequestPickup => 'Request pickup';

  @override
  String get openBarrelsChoosePickupTime => 'Choose pickup time';

  @override
  String get openBarrelsPostButton => 'Post barrel';

  @override
  String get openBarrelsContentsLabel => 'What are you sending?';

  @override
  String get openBarrelsReceiverName => 'Receiver name';

  @override
  String get openBarrelsSenderName => 'Sender name';

  @override
  String get openBarrelsYourShares => 'Your shares';

  @override
  String get openBarrelsTotalShares => 'Total shares';

  @override
  String get openBarrelsBusinessAndDestination => 'Business and destination';

  @override
  String get openBarrelsPostHint =>
      'Share the open space so others can join and fill the barrel.';

  @override
  String get openBarrelsPostTitle => 'Post a partial barrel';

  @override
  String get openBarrelsConfirmAcknowledgements =>
      'Confirm the shared-barrel acknowledgements.';

  @override
  String get openBarrelsPickupPriceUnavailable =>
      'Pickup price is not available yet.';

  @override
  String get openBarrelsPickupRequired =>
      'Enter a pickup address and future pickup time.';

  @override
  String get openBarrelsFillRequired =>
      'Fill sender, receiver, phone, and contents.';

  @override
  String get openBarrelsNoBusinesses =>
      'No business is accepting shared barrels yet.';

  @override
  String get openBarrelsDestinationsLoadFailed =>
      'Could not load destinations. Check your connection and try again.';

  @override
  String get openBarrelsSendRequest => 'Send request';

  @override
  String get openBarrelsRequestShareHint =>
      'Reserve space in this open barrel.';

  @override
  String get openBarrelsRequestShareTitle => 'Request a share';

  @override
  String get openBarrelsLeftPool => 'You left the pool.';

  @override
  String get openBarrelsPoolCancelled => 'Pool cancelled.';

  @override
  String get openBarrelsBalancePaid => 'Balance paid.';

  @override
  String get openBarrelsLeavePool => 'Leave pool';

  @override
  String get openBarrelsPayBalance => 'Pay balance';

  @override
  String get openBarrelsMineEmptyHint =>
      'Post a partial barrel or request a share to see it here.';

  @override
  String get openBarrelsMineEmptyTitle => 'No shared barrel pools yet';

  @override
  String get openBarrelsMineLoadFailed => 'Could not load your pools';

  @override
  String get openBarrelsSignInHint =>
      'Your shared barrel posts will appear here after you sign in.';

  @override
  String get openBarrelsSignInTitle => 'Sign in to see your pools';

  @override
  String get openBarrelsRequestOneShare => 'Request one share';

  @override
  String get openBarrelsEmptyHint =>
      'When a customer or business opens unused shares, they will appear here.';

  @override
  String get openBarrelsEmptyTitle => 'No open shared barrels yet';

  @override
  String get openBarrelsLoadFailed => 'Could not load open barrels';

  @override
  String get openBarrelsTabMine => 'My pools';

  @override
  String get openBarrelsTabOpen => 'Open pools';

  @override
  String get openBarrelsShareTitle => 'Share a barrel';

  @override
  String get openBarrelsPostPartial => 'Post partial barrel';

  @override
  String get sendBarrelSharedPromoTitle => 'Can’t fill a barrel?';

  @override
  String get sendBarrelSharedPromoHint =>
      'Join an open shared barrel or reserve a share.';

  @override
  String get transportJobCancelledNotice => 'This transport job was cancelled.';

  @override
  String get shipmentLockedNotice =>
      'This shipment can no longer be edited because pickup has arrived or the request is already being processed.';

  @override
  String get ctrStatusWaiting => 'Waiting';

  @override
  String get wpkWaitingTitle => 'Waiting for a container';

  @override
  String wpkEntryCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages waiting',
      one: '1 package waiting',
      zero: 'No packages waiting',
    );
    return '$_temp0';
  }

  @override
  String get wpkEntryHint => 'Dropped off, no container yet';

  @override
  String get wpkRegister => 'Register a package';

  @override
  String get wpkEditPackage => 'Edit package';

  @override
  String get wpkRegisterSubtitle => 'It waits here until a container takes it.';

  @override
  String get wpkUpdatesNotice =>
      'The customer and the receiver get a WhatsApp message when the package is registered, when the container ships and when it arrives. Adding it to a container sends nothing.';

  @override
  String get wpkEmptyTitle => 'No packages are waiting.';

  @override
  String get wpkEmptyHint => 'Register one when a customer drops it off.';

  @override
  String get wpkNoMatch => 'No waiting package matches that search.';

  @override
  String wpkDroppedOff(String date) {
    return 'Dropped off $date';
  }

  @override
  String get wpkSizeTitle => 'Size in inches (optional)';

  @override
  String get wpkLength => 'Length';

  @override
  String get wpkWidth => 'Width';

  @override
  String get wpkHeight => 'Height';

  @override
  String get wpkSizeHint =>
      'Length × width × height. All three, or leave them empty.';

  @override
  String get wpkPrice => 'Price (US dollars)';

  @override
  String get wpkPriceHint => 'Leave empty if there is no price yet.';

  @override
  String get wpkPayOnArrival => 'Pay on arrival';

  @override
  String get wpkPayOnArrivalNote =>
      'The team at the destination will record the money.';

  @override
  String get wpkSaveAndPrint => 'Save & print label';

  @override
  String get wpkSaveAndAnother => 'Save & add another for the same customer';

  @override
  String wpkSaved(String code) {
    return 'Package saved: $code';
  }

  @override
  String get wpkSavedNoCode => 'Package saved.';

  @override
  String get wpkUpdated => 'Package updated.';

  @override
  String get wpkRemove => 'Remove package';

  @override
  String get wpkRemoveTitle => 'Remove this package?';

  @override
  String get wpkRemoveMessage =>
      'It leaves the waiting list and its label stops working.';

  @override
  String get wpkRemoved => 'Package removed.';

  @override
  String get wpkMoney => 'Price & payments';

  @override
  String get wpkSendBack => 'Send back to waiting';

  @override
  String get wpkSendBackTitle => 'Send back to waiting?';

  @override
  String wpkSendBackMessage(String title, String container) {
    return '$title leaves $container. Its label and code stay the same.';
  }

  @override
  String get wpkSentBack => 'Package sent back to waiting.';

  @override
  String get wpkPayNoPrice => 'No price yet';

  @override
  String get wpkPayUnpaid => 'Unpaid';

  @override
  String get wpkPayPartial => 'Partial';

  @override
  String get wpkPayPaid => 'Paid';

  @override
  String wpkPaidOfPrice(String paid, String price) {
    return '$paid of $price';
  }

  @override
  String wpkStillOwed(String amount) {
    return '$amount still owed';
  }

  @override
  String get wpkRecordPayment => 'Record a payment';

  @override
  String get wpkAmountReceived => 'Amount received (US dollars)';

  @override
  String get wpkPayWholeBalance => 'Pay the whole balance';

  @override
  String get wpkMethod => 'How it arrived';

  @override
  String get wpkNote => 'Note (optional)';

  @override
  String get wpkSavePrice => 'Save price';

  @override
  String get wpkPriceSaved => 'Price saved.';

  @override
  String get wpkPaymentRecorded => 'Payment recorded.';

  @override
  String get wpkPaymentsTitle => 'Payments';

  @override
  String get wpkNoPayments => 'No payments recorded yet.';

  @override
  String get wpkRevert => 'Revert';

  @override
  String get wpkRevertTitle => 'Revert this payment?';

  @override
  String wpkRevertMessage(String amount) {
    return 'The $amount payment is struck through and the balance goes back up.';
  }

  @override
  String get wpkReverted => 'Payment reverted.';

  @override
  String get wpkRevertedMark => 'Reverted';

  @override
  String wpkRevertedBy(String name) {
    return 'Reverted by $name';
  }

  @override
  String wpkReceivedByName(String name) {
    return 'received by $name';
  }

  @override
  String wpkEnteredBy(String name) {
    return 'entered by $name';
  }

  @override
  String get wpkAddWaiting => 'Add waiting packages';

  @override
  String wpkAddWaitingCount(int count) {
    return 'Add waiting packages · $count';
  }

  @override
  String wpkAddWaitingNote(String container) {
    return 'Tick the packages that go on $container.';
  }

  @override
  String get wpkNoneWaiting => 'No packages are waiting for a container.';

  @override
  String get wpkSelectAll => 'Select all matching';

  @override
  String get wpkClear => 'Clear';

  @override
  String wpkSelected(int count) {
    return '$count selected';
  }

  @override
  String get wpkAddToContainer => 'Add to container';

  @override
  String wpkAdded(int count, String container) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Added $count packages to $container.',
      one: 'Added 1 package to $container.',
    );
    return '$_temp0';
  }

  @override
  String get wpkTickOne => 'Tick at least one package.';

  @override
  String wpkBlockedMismatch(String from, String to) {
    return 'For $from, this container goes to $to.';
  }

  @override
  String wpkWaitingExplain(String destination) {
    return 'Received at the counter. It goes on a container headed to $destination when one is loading.';
  }

  @override
  String get wpkWaitingExplainAny =>
      'Received at the counter. It goes on a container when one is loading.';

  @override
  String wpkSizeFact(String dimensions, String volume) {
    return 'Size: $dimensions · $volume';
  }

  @override
  String get wpkPriceFact => 'Price & payments';

  @override
  String get wpkNoPriceYet => 'No price set yet.';

  @override
  String get ctrErrVinAlreadyWaiting =>
      'This car is already waiting for a container.';

  @override
  String get wpkErrDestinationRequired => 'Choose where this package is going.';

  @override
  String get wpkErrDestinationMismatch =>
      'A package can only go on a container headed to the same country.';

  @override
  String get wpkErrContainerDestinationRequired =>
      'Choose where this container is going before adding packages to it.';

  @override
  String get wpkErrSizeInvalid =>
      'Enter the length, width and height in inches, or leave all three empty.';

  @override
  String get wpkErrLineNotWaiting => 'That package is already on a container.';

  @override
  String get wpkErrLineIsWaiting =>
      'This package is waiting for a container. Add it to one from the waiting list.';

  @override
  String get wpkErrLineNotInContainer => 'That package is not on a container.';

  @override
  String get wpkErrLineIdsInvalid => 'Choose between 1 and 100 packages.';

  @override
  String get wpkErrLineHasPayments =>
      'Payments are recorded for this package. Revert them first.';

  @override
  String get wpkErrPriceInvalid =>
      'Enter the price in dollars, more than zero.';

  @override
  String get wpkErrPriceBelowPaid =>
      'The price can\'t be less than what has been paid.';

  @override
  String get wpkErrPriceRequired => 'Set a price before recording a payment.';

  @override
  String get wpkErrAmountRequired => 'Enter the amount received.';

  @override
  String get wpkErrAmountTooLarge =>
      'That amount is larger than a package can carry.';

  @override
  String get wpkErrMethodInvalid => 'Say how the payment arrived.';

  @override
  String get wpkErrReceivedByRequired =>
      'Say which staff member took the payment.';

  @override
  String get wpkErrExceedsBalance => 'That is more than what is still owed.';

  @override
  String get wpkErrPaymentNotFound => 'That payment no longer exists.';

  @override
  String get wpkErrPaymentReverted => 'That payment was already reverted.';

  @override
  String get guestTrackingStageWaitingContainer =>
      'Received, waiting for a container';

  @override
  String get dstAddCountry => 'Add country';

  @override
  String get dstAddCountryTitle => 'Add a country';

  @override
  String get dstAddCountrySearchHint => 'Search countries';

  @override
  String get dstAddCountryNone => 'Every country is already listed.';

  @override
  String dstListedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count destinations in use',
      one: '1 destination in use',
      zero: 'No destinations in use',
    );
    return '$_temp0';
  }

  @override
  String get dstEmptyInstruction =>
      'You have no destinations yet. Tap Add country, pick where you ship to, and switch on the services you offer there.';

  @override
  String get dstMakeMain => 'Make main';

  @override
  String get dstMainDestination => 'Main destination';

  @override
  String get dstMainHelp => 'New packages open on this country';

  @override
  String get dstMainSaved => 'Main destination saved.';

  @override
  String get dstMainCleared => 'Main destination cleared.';

  @override
  String get guestTrackingStageReadyForPickup => 'Ready for pickup';

  @override
  String get guestTrackingStageInContainer => 'In the container';

  @override
  String get guestTrackingStageAtSea => 'At sea';

  @override
  String get guestTrackingStageWaitingFlight =>
      'Received, waiting for a flight';

  @override
  String get guestTrackingStageBookedFlight => 'Booked on a flight';

  @override
  String get guestTrackingStageInAir => 'In the air';

  @override
  String get guestTrackingServiceAir => 'Air shipment';

  @override
  String get dstPickupTitle => 'Pickup in this country';

  @override
  String get dstPickupHelp =>
      'Where customers collect their goods. The ready-for-pickup WhatsApp message gives these. Leave them blank to use your business address and phone.';

  @override
  String get dstPickupCity => 'Pickup city (optional)';

  @override
  String get dstPickupCityHint => 'e.g. Conakry';

  @override
  String get dstPickupAddress => 'Pickup address (optional)';

  @override
  String get dstPickupAddressHint => 'e.g. Madina, near the market';

  @override
  String get dstPickupPhone => 'Pickup phone (optional)';

  @override
  String get dstPickupCityTooLong =>
      'The pickup city can be at most 80 characters.';

  @override
  String get dstPickupAddressTooLong =>
      'The pickup address can be at most 200 characters.';

  @override
  String get dstPickupPhoneInvalid =>
      'The pickup phone needs its country code, like +224 620 00 00 00.';

  @override
  String get dstSeedConfirmTitle => 'Add every country?';

  @override
  String get dstSeedConfirmBody =>
      'This adds a record for every country, about 250 in all. The ones you do not use stay hidden from this list, and you can still bring any of them in with Add country.';

  @override
  String get dstSeedConfirmAction => 'Add all countries';

  @override
  String get businessServiceInventory => 'Inventory';

  @override
  String get businessServiceInventoryHint =>
      'Keep a product list, print tags, and sell by scanning.';

  @override
  String get inventoryTitle => 'Inventory';

  @override
  String get inventorySubtitle => 'Products, tags and counter sales.';

  @override
  String get inventorySell => 'Sell';

  @override
  String get inventoryAddProduct => 'Add product';

  @override
  String get inventorySalesTitle => 'Sales';

  @override
  String get inventorySearchHint => 'Search by brand, name, category or code';

  @override
  String get inventoryShowArchived => 'Show archived';

  @override
  String get inventoryTodayTitle => 'Today';

  @override
  String get inventorySummaryUnavailable =>
      'Today\'s numbers are not available right now.';

  @override
  String inventorySalesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sales',
      one: '1 sale',
      zero: 'No sales',
    );
    return '$_temp0';
  }

  @override
  String inventoryItemsSoldCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items sold',
      one: '1 item sold',
    );
    return '$_temp0';
  }

  @override
  String get inventoryRevenue => 'Revenue';

  @override
  String get inventoryProfit => 'Profit';

  @override
  String get inventoryDiscounts => 'Discounts given';

  @override
  String get inventoryLowStockTitle => 'Running low';

  @override
  String get inventoryCountOffTitle => 'Count was off';

  @override
  String get inventoryNoProducts => 'No products yet';

  @override
  String get inventoryNoProductsHint =>
      'Add a product, print its tag, then scan the tag to sell it.';

  @override
  String get inventoryNoMatch => 'No product matches that.';

  @override
  String get inventoryNoArchived => 'Nothing is archived.';

  @override
  String get inventoryLoadFailed =>
      'Could not load the products. Check your connection.';

  @override
  String get inventoryInStock => 'In stock';

  @override
  String get inventoryLow => 'Low';

  @override
  String get inventoryOut => 'Out';

  @override
  String get inventoryArchivedChip => 'Archived';

  @override
  String get inventoryCountWasOff => 'Count was off';

  @override
  String inventoryInStockCount(int count) {
    return '$count in stock';
  }

  @override
  String get inventoryNewProduct => 'New product';

  @override
  String get inventoryEditProduct => 'Edit product';

  @override
  String get inventoryFieldName => 'Name';

  @override
  String get inventoryFieldPrice => 'Price';

  @override
  String get inventoryFieldCost => 'Cost (optional)';

  @override
  String get inventoryFieldQuantity => 'Quantity on hand';

  @override
  String get inventoryFieldLowStock => 'Low stock at (optional)';

  @override
  String get inventoryFieldCategory => 'Category (optional)';

  @override
  String get inventoryFieldPhoto => 'Photo link (optional)';

  @override
  String get inventoryLowStockHelp =>
      'Shown as low at or below this count. Always low at zero.';

  @override
  String get inventoryQuantityHelpEdit =>
      'Change the count from the product page: add stock or set the count.';

  @override
  String get inventorySaveProduct => 'Save product';

  @override
  String get inventorySaving => 'Saving…';

  @override
  String get inventoryProductAdded => 'Product added.';

  @override
  String get inventoryProductSaved => 'Product saved.';

  @override
  String get inventoryErrNameRequired => 'Enter a name.';

  @override
  String get inventoryErrNameTooLong => 'That name is too long.';

  @override
  String get inventoryErrPrice => 'Enter a price above zero, like 12.50.';

  @override
  String get inventoryErrCost => 'Enter a cost like 8.00, or leave it blank.';

  @override
  String get inventoryErrQuantity => 'Enter a whole number, zero or more.';

  @override
  String get inventoryErrQuantityAdd => 'Enter a whole number of at least 1.';

  @override
  String get inventoryErrLowStock => 'Enter a whole number, or leave it blank.';

  @override
  String get inventoryErrPhoto => 'Enter a full link starting with https://.';

  @override
  String get inventoryProductTitle => 'Product';

  @override
  String get inventoryAddStock => 'Add stock';

  @override
  String get inventorySetCount => 'Set count';

  @override
  String get inventoryAddStockHelp => 'How many more arrived?';

  @override
  String get inventorySetCountHelp =>
      'Count what is on the shelf. This replaces the number and clears “count was off”.';

  @override
  String get inventoryNoteOptional => 'Note (optional)';

  @override
  String get inventoryStockAdded => 'Stock added.';

  @override
  String get inventoryCountSet => 'Count updated.';

  @override
  String get inventoryPrintTags => 'Print tags';

  @override
  String get inventoryTagCopies => 'How many tags?';

  @override
  String get inventoryTagCopiesHelp =>
      'Every tag carries the same code. From 1 to 500.';

  @override
  String get inventoryTagCopiesError => 'Enter a whole number from 1 to 500.';

  @override
  String get inventoryTagsOpen => 'Open tags';

  @override
  String get inventoryTagsOpening => 'Opening…';

  @override
  String get inventoryTagsCouldNotOpen =>
      'The tags could not be opened. Try again in a moment.';

  @override
  String get inventoryTagNote =>
      'A 2 × 1 inch tag with the QR code only. Reprinting never changes the code.';

  @override
  String get inventoryArchive => 'Archive';

  @override
  String get inventoryRestore => 'Restore';

  @override
  String get inventoryArchiveTitle => 'Archive this product?';

  @override
  String get inventoryArchiveMessage =>
      'It disappears from selling and from the list. Its history stays, and you can restore it.';

  @override
  String get inventoryArchivedDone => 'Product archived.';

  @override
  String get inventoryRestoredDone => 'Product restored.';

  @override
  String get inventoryDelete => 'Delete';

  @override
  String get inventoryDeleteTitle => 'Delete this product?';

  @override
  String get inventoryDeleteMessage =>
      'This removes the product for good. Past sales keep its name and price. To keep it out of sight and keep its history, archive it instead.';

  @override
  String get inventoryDeletedDone => 'Product deleted.';

  @override
  String get inventoryHistoryTitle => 'Stock history';

  @override
  String get inventoryNoHistory => 'No stock changes yet.';

  @override
  String get inventoryMoveInitial => 'Starting count';

  @override
  String get inventoryMoveAdd => 'Stock added';

  @override
  String get inventoryMoveSet => 'Count set';

  @override
  String get inventoryMoveSale => 'Sold';

  @override
  String get inventoryMoveVoid => 'Sale voided';

  @override
  String inventoryMoveNow(int count) {
    return 'Now $count';
  }

  @override
  String inventoryByName(String name) {
    return 'by $name';
  }

  @override
  String get inventoryTagCode => 'Tag code';

  @override
  String get inventoryPrice => 'Price';

  @override
  String get inventoryCost => 'Cost';

  @override
  String get inventoryCategory => 'Category';

  @override
  String get inventoryCountOffNote =>
      'A sale sold more than the count had. Count the shelf and set the count to clear this.';

  @override
  String get inventoryProductGone => 'This product is no longer there.';

  @override
  String get inventorySellTitle => 'Sell';

  @override
  String get inventoryScanAnother => 'Scan another product';

  @override
  String get inventoryScanHint => 'Point at a product tag';

  @override
  String get inventoryNotATag => 'That QR code is not a Laawol product tag.';

  @override
  String get inventoryCameraUnavailable =>
      'The camera is unavailable. Type the tag code, or search by product name below.';

  @override
  String get inventoryFindHint => 'Tag code or product name';

  @override
  String inventoryAddCode(String code) {
    return 'Add $code';
  }

  @override
  String get inventoryItemNotYours => 'That tag is not one of your products.';

  @override
  String inventoryItemArchivedScan(String name) {
    return '$name is archived. Restore it to sell it.';
  }

  @override
  String get inventoryLookupFailed =>
      'Could not look that tag up. Check your connection and scan again.';

  @override
  String get inventoryBasketEmpty => 'Nothing scanned yet';

  @override
  String get inventoryBasketEmptyHint =>
      'Scan a tag, or search for a product above. Scanning the same tag again adds one.';

  @override
  String inventoryAddedToBasket(String name) {
    return 'Added $name';
  }

  @override
  String inventoryListPrice(String price) {
    return 'List $price';
  }

  @override
  String get inventoryLinePrice => 'Price each';

  @override
  String get inventoryQty => 'Qty';

  @override
  String get inventoryQuantityUp => 'One more';

  @override
  String get inventoryQuantityDown => 'One less';

  @override
  String get inventoryRemoveLine => 'Remove';

  @override
  String get inventoryLineTotal => 'Line total';

  @override
  String inventoryExceedsCount(int count) {
    return 'The count says $count. You can still sell it; the count will be marked as off.';
  }

  @override
  String get inventoryTotal => 'Total';

  @override
  String inventoryDiscountOff(String amount) {
    return '$amount off list prices';
  }

  @override
  String inventoryPieces(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces',
      one: '1 piece',
    );
    return '$_temp0';
  }

  @override
  String get inventoryPayment => 'Payment';

  @override
  String get inventoryPaymentHow => 'How they paid';

  @override
  String get inventorySold => 'Sold';

  @override
  String get inventorySelling => 'Recording…';

  @override
  String get inventorySaleDone => 'Sale recorded';

  @override
  String inventorySaleDoneTotal(String total) {
    return '$total recorded.';
  }

  @override
  String get inventoryNewSale => 'New sale';

  @override
  String inventoryCountWasOffWarn(String name) {
    return 'Count was off for $name: it had less than you sold, so the count is now zero. Count the shelf and set the count.';
  }

  @override
  String get inventoryNetworkError =>
      'No connection. Nothing was lost: your basket is kept. Try again.';

  @override
  String get inventoryFailArchived =>
      'A product in the basket is archived. Remove it and try again.';

  @override
  String get inventoryFailNotFound =>
      'A product in the basket was not found. Remove it and try again.';

  @override
  String get inventoryFailVoided => 'This sale was already voided.';

  @override
  String get inventoryFailNoPermission =>
      'You are not allowed to do that for this shop.';

  @override
  String get inventoryFailDeviceNotVerified =>
      'We could not verify this device with the server. Check your connection and try again. If it keeps happening, update the app or sign in again.';

  @override
  String get inventoryFailInvalid =>
      'That could not be accepted. Check the details and try again.';

  @override
  String get inventoryFailUnknown => 'That did not go through. Try again.';

  @override
  String get inventoryProblemArchived =>
      'A product in the basket is archived. Remove it to continue.';

  @override
  String get inventoryProblemTooLarge => 'That total is too large to record.';

  @override
  String get inventoryPriceInvalid => 'Enter a price like 12.50.';

  @override
  String get inventoryTryAgain => 'Try again';

  @override
  String get inventoryNoSales => 'No sales yet';

  @override
  String get inventoryNoSalesHint =>
      'Sales you record from the Sell screen appear here.';

  @override
  String get inventorySalesLoadFailed =>
      'Could not load the sales. Check your connection.';

  @override
  String get inventorySaleNotAvailable => 'That sale is not available.';

  @override
  String get inventoryLoadMoreSales => 'Load more';

  @override
  String get inventoryVoidedMark => 'Voided';

  @override
  String inventoryVoidedBy(String name, String when) {
    return 'Voided by $name · $when';
  }

  @override
  String inventoryVoidedWhen(String when) {
    return 'Voided · $when';
  }

  @override
  String inventorySoldBy(String name) {
    return 'Sold by $name';
  }

  @override
  String get inventoryVoidSale => 'Void sale';

  @override
  String get inventoryVoidTitle => 'Void this sale?';

  @override
  String get inventoryVoidMessage =>
      'The stock goes back on the shelf and the sale stays in the list marked as voided. This cannot be undone.';

  @override
  String get inventoryVoidedDone => 'Sale voided.';

  @override
  String inventorySaleLine(int quantity, String name, String price) {
    return '$quantity × $name at $price';
  }

  @override
  String inventorySaleLineChanged(
    int quantity,
    String name,
    String price,
    String list,
  ) {
    return '$quantity × $name at $price (list $list)';
  }

  @override
  String get inventorySaleCountOff => 'count was off';

  @override
  String get inventoryLowStockAtLabel => 'Low stock at';

  @override
  String get inventorySellDiscardTitle => 'Leave without selling?';

  @override
  String get inventorySellDiscardBody =>
      'The items in the basket have not been sold. If you leave, the basket is emptied.';

  @override
  String get inventorySellDiscardKeep => 'Stay';

  @override
  String get inventorySellDiscardLeave => 'Empty the basket and leave';

  @override
  String get inventoryCategoryNone => 'No category';

  @override
  String get inventoryCategoryAddNew => 'Add a new category';

  @override
  String get inventoryCategoryNameLabel => 'Category name';

  @override
  String get inventoryCategoryCreate => 'Add category';

  @override
  String get inventoryCategoryAddedDone => 'Category added.';

  @override
  String get inventoryCategoryPickTitle => 'Choose a category';

  @override
  String get inventoryCategoryAll => 'All categories';

  @override
  String get inventoryCategoriesTitle => 'Categories';

  @override
  String get inventoryCategoriesEmpty =>
      'No categories yet. Add one to group your products.';

  @override
  String get inventoryCategoryRename => 'Rename';

  @override
  String get inventoryCategoryRenameTitle => 'Rename category';

  @override
  String get inventoryCategoryRenamedDone => 'Category renamed.';

  @override
  String get inventoryCategoryArchivedDone => 'Category archived.';

  @override
  String get inventoryCategoryRestoredDone => 'Category restored.';

  @override
  String get inventoryCategoryUncategorized => 'Uncategorized';

  @override
  String get inventoryByCategoryTitle => 'By category';

  @override
  String get inventoryErrCategoryName => 'Enter a category name.';

  @override
  String get inventoryManageCategories => 'Manage categories';

  @override
  String get inventoryBrand => 'Brand';

  @override
  String get inventoryFieldBrand => 'Brand (optional)';

  @override
  String get inventoryBrandNone => 'No brand';

  @override
  String get inventoryBrandAddNew => 'Add a new brand';

  @override
  String get inventoryBrandNameLabel => 'Brand name';

  @override
  String get inventoryBrandCreate => 'Add brand';

  @override
  String get inventoryBrandAddedDone => 'Brand added.';

  @override
  String get inventoryBrandPickTitle => 'Choose a brand';

  @override
  String get inventoryBrandAll => 'All brands';

  @override
  String get inventoryBrandsTitle => 'Brands';

  @override
  String get inventoryBrandsEmpty =>
      'No brands yet. Add one for the makers you stock, like Jordan or Nike.';

  @override
  String get inventoryBrandRename => 'Rename';

  @override
  String get inventoryBrandRenameTitle => 'Rename brand';

  @override
  String get inventoryBrandRenamedDone => 'Brand renamed.';

  @override
  String get inventoryBrandArchivedDone => 'Brand archived.';

  @override
  String get inventoryBrandRestoredDone => 'Brand restored.';

  @override
  String get inventoryByBrandTitle => 'By brand';

  @override
  String get inventoryErrBrandName => 'Enter a brand name.';

  @override
  String get inventoryManageBrands => 'Manage brands';

  @override
  String get inventoryFailBrandNameTaken =>
      'You already have a brand with that name.';

  @override
  String get inventoryFailBrandNotFound =>
      'That brand no longer exists. Pick another one.';

  @override
  String get inventoryFailBrandTooLong =>
      'That brand name is too long. Use 60 characters or fewer.';

  @override
  String get inventorySaveAndAddAnother => 'Save and add another like it';

  @override
  String inventoryProductAddedNext(String name) {
    return 'Added $name. Ready for the next one.';
  }

  @override
  String get inventoryStoreFilterAll => 'All stores';

  @override
  String get inventoryStoreLabel => 'Store';

  @override
  String get inventoryStoresTitle => 'Stores';

  @override
  String get inventoryStoresIntro =>
      'Your shop works as one store. Add a second store to count stock separately in each one.';

  @override
  String get inventoryStoreAdd => 'Add a store';

  @override
  String get inventoryStoreEdit => 'Edit store';

  @override
  String get inventoryStoreName => 'Store name';

  @override
  String get inventoryStoreAddress => 'Address (optional)';

  @override
  String get inventoryStorePhone => 'Phone (optional)';

  @override
  String get inventoryStoreSave => 'Save store';

  @override
  String get inventoryStoreSavedDone => 'Store saved.';

  @override
  String get inventoryStoreArchiveTitle => 'Archive this store?';

  @override
  String get inventoryStoreArchiveMessage =>
      'It is no longer offered for selling or stock. A store that still holds stock cannot be archived: move its stock to another store first.';

  @override
  String get inventoryStoreArchivedDone => 'Store archived.';

  @override
  String get inventoryStoreRestoredDone => 'Store restored.';

  @override
  String get inventoryErrStoreName => 'Enter a store name.';

  @override
  String get inventoryErrStoreRequired => 'Choose a store.';

  @override
  String inventoryStoreShowing(String store) {
    return 'Showing $store';
  }

  @override
  String inventoryStoreSellingFrom(String store) {
    return 'Selling from $store';
  }

  @override
  String get inventoryStoreSellPick => 'Sell from';

  @override
  String get inventoryStoreHomeRequired =>
      'Ask the owner to assign your store before you sell.';

  @override
  String get inventoryStoreHomeRequiredView =>
      'Ask the owner to assign your store to see its stock.';

  @override
  String inventoryStoreLowAt(String store) {
    return 'Low at $store';
  }

  @override
  String get inventoryStockTotalLabel => 'Total across stores';

  @override
  String get inventoryStockByStoreTitle => 'Stock by store';

  @override
  String get inventoryByStoreTitle => 'By store';

  @override
  String inventoryYourStore(String store) {
    return 'Your store: $store';
  }

  @override
  String inventoryStoreOf(String store) {
    return 'Store: $store';
  }

  @override
  String inventoryFieldQuantityAt(String store) {
    return 'Starting count in $store';
  }

  @override
  String inventoryMoveAtStore(String store) {
    return 'at $store';
  }

  @override
  String inventoryStockForStore(String store) {
    return 'Counting in $store';
  }

  @override
  String get inventoryTransferFrom => 'From';

  @override
  String get inventoryTransferTo => 'To';

  @override
  String get inventoryStaffAccessTitle => 'Inventory stores';

  @override
  String get inventoryStaffAccessHelp =>
      'Choose where this person sells and counts stock.';

  @override
  String get inventoryHomeStore => 'Home store';

  @override
  String get inventoryHomeStoreNone => 'No home store';

  @override
  String get inventoryAllStoresSwitch => 'Works in all stores';

  @override
  String get inventoryAllStoresHelp =>
      'They see every store, choose the store when selling and can move stock between stores.';

  @override
  String get inventoryStaffAccessSave => 'Save access';

  @override
  String get inventoryStaffAccessSaved => 'Store access saved.';

  @override
  String inventoryStaffAccessHome(String store) {
    return 'Home: $store';
  }

  @override
  String get inventoryStaffAccessUnset => 'No home store yet';

  @override
  String get inventoryFailCategoryNameTaken =>
      'You already have a category with that name.';

  @override
  String get inventoryFailCategoryNotFound =>
      'That category no longer exists. Pick another one.';

  @override
  String get inventoryFailStoreNotFound =>
      'That store was not found. Go back and try again.';

  @override
  String get inventoryFailStoreArchived =>
      'That store is archived. Pick another store.';

  @override
  String get inventoryFailStoreHasStock =>
      'This store still holds stock. Move it to another store first, then archive it.';

  @override
  String get inventoryFailStoreNotAllowed =>
      'You cannot use that store. Your sales and counts go to your own store.';

  @override
  String get inventoryFailSameStore => 'Choose two different stores.';

  @override
  String get inventoryFailInsufficientStock =>
      'The store you are moving from does not have that many. Lower the number, or add stock first.';

  @override
  String get inventoryFailOwnerOnly => 'Only the owner can do that.';

  @override
  String get shopHomeSellSubtitle => 'Scan a product tag';

  @override
  String get shopHomeEnterCode => 'Enter code or search';

  @override
  String shopHomeSalesLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Sales',
      one: 'Sale',
    );
    return '$_temp0';
  }

  @override
  String get shopHomeProducts => 'Products';

  @override
  String get shopHomeProductsHint => 'Stock, prices and tags';

  @override
  String get shopHomeSalesHint => 'History and voids';

  @override
  String shopHomeLowCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count products',
      one: '1 product',
      zero: 'Nothing low',
    );
    return '$_temp0';
  }

  @override
  String get shopHomeAddHint => 'A new item and its tag';

  @override
  String get shopHomeRecentTitle => 'Today\'s sales';

  @override
  String get shopHomeSeeAll => 'See all';

  @override
  String get shopHomeNoSalesToday =>
      'No sales yet today. Scan a tag to make the first one.';

  @override
  String shopHomeSaleItems(int count, String name) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$name and $count more',
      one: '$name and 1 more',
      zero: '$name',
    );
    return '$_temp0';
  }

  @override
  String get shopHomeLowNone => 'Nothing is running low.';

  @override
  String get shopHomeMoreTitle => 'More';

  @override
  String get shopHomePendingNote => 'Pending approval · You can already sell';

  @override
  String get shopHomeChangesNote => 'Changes requested · You can still sell';

  @override
  String get shopHomeNoInventoryAccess =>
      'This business sells with Inventory. Ask the owner to give you the Inventory permission.';

  @override
  String get printTagsSizeLabel => 'Label size';

  @override
  String get printTagsSize2x1 => '2 × 1 in';

  @override
  String get printTagsSize40x30 => '40 × 30 mm';

  @override
  String get printTagsSize50x30 => '50 × 30 mm';

  @override
  String get printTagsSizeCustom => 'Custom';

  @override
  String get printTagsCustomWidth => 'Width (mm)';

  @override
  String get printTagsCustomHeight => 'Height (mm)';

  @override
  String get printTagsCustomError =>
      'Enter a width from 15 to 72 mm and a height from 15 to 100 mm.';

  @override
  String get printTagsNote =>
      'The QR code only. Every copy carries the same code; reprinting never changes it.';

  @override
  String get printTagsToPrinter => 'Print to printer';

  @override
  String get printTagsConnecting => 'Connecting to the printer…';

  @override
  String printTagsProgress(int done, int total) {
    return 'Printing $done of $total…';
  }

  @override
  String get printTagsStop => 'Stop';

  @override
  String get printTagsStopping => 'Stopping after this tag…';

  @override
  String printTagsDone(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count tags printed.',
      one: '1 tag printed.',
    );
    return '$_temp0';
  }

  @override
  String printTagsStopped(int printed, int total) {
    return 'Stopped after $printed of $total.';
  }

  @override
  String printTagsPartial(int printed, int total) {
    return '$printed of $total printed before the problem.';
  }

  @override
  String get printTagsSharePdf => 'Share as PDF';

  @override
  String get printTagsSharing => 'Preparing the PDF…';

  @override
  String get printTagsShareHint =>
      'The PDF page is exactly the label. In your printer app, print it at 100 % (actual size).';

  @override
  String get printTagsPdfFailed => 'The PDF could not be made. Try again.';

  @override
  String get printTagsOpenPage => 'Open tag page';

  @override
  String printTagsPrinterLine(String name) {
    return 'Printer: $name';
  }

  @override
  String get printTagsNoPrinter => 'No printer chosen yet.';

  @override
  String get printTagsPrinterSettings => 'Printer settings';

  @override
  String get inventoryPrintTagAction => 'Print tag';

  @override
  String get labelPrinterTitle => 'Label printer';

  @override
  String get labelPrinterSubtitle => 'Phomemo label printers over Bluetooth';

  @override
  String get labelPrinterSectionPrinter => 'Printer';

  @override
  String get labelPrinterNone => 'No printer chosen yet. Find it below.';

  @override
  String get labelPrinterScan => 'Find printers';

  @override
  String get labelPrinterScanning => 'Looking for printers…';

  @override
  String get labelPrinterScanHint =>
      'Turn the printer on and close the Print Master app first. The printer shows up with a name such as Q2… at the top of the list; other nearby devices are listed below it.';

  @override
  String get labelPrinterNoneFound => 'No printer found nearby.';

  @override
  String labelPrinterSignal(int rssi) {
    return 'Signal $rssi dBm';
  }

  @override
  String get labelPrinterUse => 'Use';

  @override
  String get labelPrinterInUse => 'In use';

  @override
  String get labelPrinterForget => 'Forget';

  @override
  String get labelPrinterConnected => 'Connected';

  @override
  String get labelPrinterDisconnect => 'Disconnect';

  @override
  String labelPrinterBattery(int percent) {
    return 'Battery $percent%';
  }

  @override
  String get labelPrinterSectionLabel => 'Label';

  @override
  String get labelPrinterDensity => 'Darkness';

  @override
  String get labelPrinterDensityHelp => '1 is the lightest, 8 the darkest.';

  @override
  String get labelPrinterSpeed => 'Speed';

  @override
  String get labelPrinterSpeedHelp =>
      '1 is the slowest and crispest, 5 the fastest.';

  @override
  String get labelPrinterSectionPosition => 'Position on the label';

  @override
  String get labelPrinterPositionHelp =>
      'Print the test frame, then move it until the border sits on the label’s edges. 8 dots = 1 mm.';

  @override
  String get labelPrinterXOffset => 'Left / right';

  @override
  String get labelPrinterYOffset => 'Up / down';

  @override
  String labelPrinterDots(int dots) {
    return '$dots dots';
  }

  @override
  String get labelPrinterLess => 'Less';

  @override
  String get labelPrinterMore => 'More';

  @override
  String get labelPrinterTestFrame => 'Print test frame';

  @override
  String get labelPrinterTestTag => 'Print test tag';

  @override
  String get labelPrinterCheckStatus => 'Check the printer';

  @override
  String get labelPrinterChecking => 'Checking…';

  @override
  String get labelPrinterSent => 'Printed.';

  @override
  String get labelPrinterModelM221 => 'Phomemo M221 · tags and small labels';

  @override
  String get labelPrinterModelPm241 => 'Phomemo PM-241 · 4×6 labels';

  @override
  String get labelPrinterModelM421 => 'Phomemo M421 · 4×6 labels';

  @override
  String get labelPrinterSize4x6 => '4 × 6 in';

  @override
  String get pkgLabelsTipPm241 =>
      'Each 4 × 6 in label carries the QR code, the tracking code, and both names and phone numbers.';

  @override
  String get labelPrinterPm241Hint =>
      'This printer prints package labels at 4 × 6 in. The app sets the size and darkness itself. Product tags print on the Phomemo M221.';

  @override
  String get labelPrinterTestLabel => 'Print a test label (4 × 6 in)';

  @override
  String get labelPrinterTestLabelConfirmTitle => 'Print a test label?';

  @override
  String get labelPrinterTestLabelConfirmBody =>
      'This uses one 4 × 6 in label from the printer.';

  @override
  String get labelPrinterTestLabelConfirm => 'Print';

  @override
  String get printTagsNotOnPm241 =>
      'This printer only prints 4 × 6 in package labels. Product tags print on the Phomemo M221: choose it in Printer settings.';

  @override
  String get labelPrinterStatusDone =>
      'Printer checked. The replies are in the print log.';

  @override
  String get labelPrinterSectionLog => 'Print log';

  @override
  String get labelPrinterLogHelp =>
      'If something goes wrong, copy the log and send it to the developer.';

  @override
  String get labelPrinterCopyLog => 'Copy log';

  @override
  String get labelPrinterLogCopied => 'Print log copied.';

  @override
  String get labelPrinterClearLog => 'Clear';

  @override
  String get labelPrinterLogEmpty => 'Nothing yet.';

  @override
  String get labelPrinterPermissionTitle => 'Bluetooth';

  @override
  String get labelPrinterPermissionBody =>
      'Laawol uses Bluetooth only to find your label printer and print tags on it. Your phone will ask for permission next.';

  @override
  String get labelPrinterPermissionContinue => 'Continue';

  @override
  String get labelPrinterErrorBluetoothOff =>
      'Bluetooth is off. Turn it on in the phone’s settings, then try again.';

  @override
  String get labelPrinterErrorUnsupported =>
      'This phone cannot use Bluetooth printers.';

  @override
  String get labelPrinterErrorPermission =>
      'Laawol is not allowed to use Bluetooth. Allow it in the phone’s Settings for Laawol, then try again.';

  @override
  String get labelPrinterErrorLocation =>
      'Turn on Location: this Android phone needs it to find Bluetooth printers.';

  @override
  String get labelPrinterErrorNoPrinter =>
      'Choose your printer first in the label printer settings.';

  @override
  String get labelPrinterErrorNotFound =>
      'Printer not found. Is it on and close by? Close the Print Master app: the printer takes only one connection.';

  @override
  String get labelPrinterErrorConnect =>
      'Could not connect to the printer. Close Print Master, turn the printer off and on, then try again.';

  @override
  String get labelPrinterErrorNotAPrinter =>
      'That device is not a label printer this app can use.';

  @override
  String get labelPrinterErrorLost =>
      'The connection to the printer was lost. Keep the phone close to it and try again.';

  @override
  String get labelPrinterErrorNoCompletion =>
      'The printer did not confirm the tag. Check the labels and that the cover is closed, then try again. If it keeps happening, copy the print log and send it to the developer.';

  @override
  String get labelPrinterErrorOutOfPaper =>
      'The printer is out of labels. Load a roll and try again.';

  @override
  String get labelPrinterErrorWrite =>
      'Sending to the printer failed. Try again.';

  @override
  String get labelPrinterErrorBusy => 'The printer is busy with another job.';

  @override
  String get wpkMoneyReceivedNow => 'Money received now?';

  @override
  String get wpkMoneyReceivedNote =>
      'Record what the customer paid at the counter as they drop it off.';

  @override
  String get wpkMoneyReceivedNeedsPrice =>
      'Enter a price first: a payment is always against one.';

  @override
  String get wpkErrReceivedByInvalid =>
      'Choose someone on your team as the person who took the payment.';

  @override
  String wpkSavedWithPayment(String code, String amount) {
    return 'Package saved: $code · $amount received';
  }

  @override
  String get pkgLabelSizeLabel => 'Package label size';

  @override
  String get pkgLabelsHow => 'How to print';

  @override
  String get pkgLabelsMethodPrinter => 'Label printer (Bluetooth)';

  @override
  String get pkgLabelsMethodPrinterNote =>
      'Straight to the Phomemo label printer from this phone. Choose the printer in Printer settings.';

  @override
  String pkgLabelsMethodPrinterNoteNamed(String name, String size) {
    return 'Straight to $name from this phone, on $size labels.';
  }

  @override
  String get pkgLabelsMethodSystem => 'Print 4 × 6 (any printer)';

  @override
  String get pkgLabelsMethodSystemNote =>
      'Opens the print dialog: AirPrint on iPhone, the print service on Android, including a 4 × 6 printer shared from your computer.';

  @override
  String get pkgLabelsPrintButton => 'Print';

  @override
  String get pkgLabelsPreparing => 'Preparing labels…';

  @override
  String get pkgLabelsStopping => 'Stopping after this label…';

  @override
  String pkgLabelsPrinted(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count labels printed.',
      one: '1 label printed.',
    );
    return '$_temp0';
  }

  @override
  String get pkgLabelsCouldNotLoad =>
      'The labels could not be loaded. Try again in a moment.';

  @override
  String get pkgLabelsNone => 'No packages to print.';

  @override
  String get pkgLabelsPrintFailed =>
      'The labels could not be printed. Try again.';

  @override
  String get pkgLabelsOneNotePrinter =>
      'One label per piece: enough for a pickup or a torn label.';

  @override
  String get pkgLabelsTipPrinter =>
      'Each label carries the QR code, the tracking code, and both names and phone numbers. Set the label size to the roll loaded in the printer.';

  @override
  String get pkgLabelsTipSystem =>
      'Choose the 4 × 6 printer in the dialog and print at actual size (100 %). Two labels per package, one for each side.';

  @override
  String invCreditMe(String name) {
    return '$name (me)';
  }

  @override
  String get invCreditOnCredit => 'On credit';

  @override
  String get invCreditOnCreditNote =>
      'The customer pays part now (or nothing) and owes the rest.';

  @override
  String get invCreditPaidNow => 'Paid now (US dollars)';

  @override
  String invCreditPaidNowReceivedBy(String amount) {
    return 'Who received the $amount paid now';
  }

  @override
  String get invCreditCustomerName => 'Customer name';

  @override
  String get invCreditCustomerPhone => 'Customer phone (optional)';

  @override
  String get invCreditCollector => 'Who collects the rest';

  @override
  String get invCreditCollectorPick => 'Choose who collects';

  @override
  String get invCreditDueDate => 'Due date (optional)';

  @override
  String get invCreditNoDueDate => 'No due date';

  @override
  String get invCreditClearDueDate => 'Clear the due date';

  @override
  String invCreditSplit(String paid, String owed) {
    return 'Paid now $paid · On credit $owed';
  }

  @override
  String get invCreditErrPaidNowInvalid =>
      'Enter the amount paid now, or leave it empty for nothing.';

  @override
  String get invCreditErrPaidNowTooLarge =>
      'On credit, the amount paid now must be less than the total.';

  @override
  String get invCreditErrPhoneRequired => 'Enter the customer\'s phone number.';

  @override
  String get invCreditErrCollectorRequired => 'Choose who collects the rest.';

  @override
  String get invCreditErrCollectorInvalid =>
      'That person is not in this business.';

  @override
  String get invCreditErrDueDate => 'Pick a due date from today on.';

  @override
  String get invCreditFixCheckout => 'Check the payment details above.';

  @override
  String invCreditOwes(String name, String amount) {
    return '$name owes $amount';
  }

  @override
  String get invCreditFailCustomer =>
      'A credit sale needs the customer\'s name and phone.';

  @override
  String get invCreditFailNoCredit => 'This sale has nothing on credit.';

  @override
  String get invCreditFailHasPayments =>
      'This sale has credit payments. Revert them before voiding it.';

  @override
  String get invCreditFailInvalid =>
      'These credit details are not valid. Check them and try again.';

  @override
  String get invCreditFailAmountInvalid =>
      'Enter an amount above zero, to the cent.';

  @override
  String get invCreditFailPhoneInvalid =>
      'Enter the customer\'s phone with its country code.';

  @override
  String get invCreditPaymentOnCredit => 'On credit';

  @override
  String invSummaryOnCredit(String credit, String owed) {
    return 'Of which on credit $credit ($owed still owed)';
  }

  @override
  String invCreditChipOpen(String amount) {
    return 'Owed $amount';
  }

  @override
  String invCreditChipOverdue(String amount) {
    return 'Overdue $amount';
  }

  @override
  String get invCreditChipPaid => 'Credit paid';

  @override
  String get invCreditFilterAll => 'All sales';

  @override
  String get invCreditOwedTitle => 'Credit owed';

  @override
  String get invCreditOwedHint => 'Customers who still owe';

  @override
  String invCreditReceivedByName(String name) {
    return 'Received by $name';
  }

  @override
  String get invCreditDetails => 'Credit details';

  @override
  String invCreditOwedOf(String owed, String credit) {
    return '$owed owed of $credit';
  }

  @override
  String get invCreditPaidOff => 'Paid in full';

  @override
  String get invCreditCustomer => 'Customer';

  @override
  String invCreditCall(String name) {
    return 'Call $name';
  }

  @override
  String get invCreditCallFailed => 'The phone could not start the call.';

  @override
  String invCreditCollectedBy(String name) {
    return 'Collected by $name';
  }

  @override
  String get invCreditNoCollector => 'No one is collecting it yet';

  @override
  String invCreditDueOn(String date) {
    return 'Due $date';
  }

  @override
  String invCreditOverdueSince(String date) {
    return 'Overdue since $date';
  }

  @override
  String get invCreditChange => 'Change collector or due date';

  @override
  String get invCreditChanged => 'Credit updated.';

  @override
  String invCreditPaidAtSale(String amount) {
    return '$amount paid at the counter';
  }

  @override
  String get invCreditVoidedNote => 'This sale was voided: nothing is owed.';

  @override
  String get invCreditFilterMine => 'Mine';

  @override
  String get invCreditFilterEveryone => 'Everyone';

  @override
  String invCreditTotals(int count, String amount) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count open credits',
      one: '1 open credit',
    );
    return '$_temp0 · $amount owed';
  }

  @override
  String invCreditOverdueTotals(int count, String amount) {
    return '$count overdue · $amount';
  }

  @override
  String get invCreditNoneOpen => 'Nothing is owed.';

  @override
  String get invCreditNoneOpenHint =>
      'Credit sales still owed show here until they are paid.';

  @override
  String get invCreditLoadFailed => 'The credits could not be loaded.';

  @override
  String invCreditSoldOn(String date) {
    return 'Sold $date';
  }

  @override
  String get invCreditNotifications => 'Credit to collect';

  @override
  String get salesHistTitle => 'Sales history';

  @override
  String get salesHistHint => 'Day, week, month, year';

  @override
  String get salesHistDay => 'Day';

  @override
  String get salesHistWeek => 'Week';

  @override
  String get salesHistMonth => 'Month';

  @override
  String get salesHistYear => 'Year';

  @override
  String get salesHistPrevious => 'Previous period';

  @override
  String get salesHistNext => 'Next period';

  @override
  String get salesHistPickDate => 'Pick a date';

  @override
  String get salesHistRefresh => 'Refresh';

  @override
  String salesHistCurrent(String kind) {
    String _temp0 = intl.Intl.selectLogic(kind, {
      'day': 'Today',
      'week': 'This week',
      'month': 'This month',
      'other': 'This year',
    });
    return '$_temp0';
  }

  @override
  String salesHistRange(String start, String end) {
    return '$start – $end';
  }

  @override
  String get salesHistTotalSold => 'Total sold';

  @override
  String salesHistVsPrevious(String change, String kind) {
    String _temp0 = intl.Intl.selectLogic(kind, {
      'day': 'vs the day before',
      'week': 'vs the week before',
      'month': 'vs the month before',
      'other': 'vs the year before',
    });
    return '$change $_temp0';
  }

  @override
  String salesHistNoComparison(String kind) {
    String _temp0 = intl.Intl.selectLogic(kind, {
      'day': 'No sales the day before',
      'week': 'No sales the week before',
      'month': 'No sales the month before',
      'other': 'No sales the year before',
    });
    return '$_temp0';
  }

  @override
  String salesHistSalesLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'sales',
      one: 'sale',
    );
    return '$_temp0';
  }

  @override
  String get salesHistAverage => 'Average sale';

  @override
  String salesHistItemsLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'items sold',
      one: 'item sold',
    );
    return '$_temp0';
  }

  @override
  String salesHistProfitPartial(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count lines have no cost and are left out',
      one: '1 line has no cost and is left out',
    );
    return '$_temp0';
  }

  @override
  String salesHistCollected(String amount) {
    return 'Credit collected $amount';
  }

  @override
  String salesHistVoidedCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count voided sales, not counted',
      one: '1 voided sale, not counted',
    );
    return '$_temp0';
  }

  @override
  String salesHistChartTitle(String kind) {
    String _temp0 = intl.Intl.selectLogic(kind, {
      'day': 'By hour',
      'week': 'By day',
      'month': 'By day',
      'other': 'By month',
    });
    return '$_temp0';
  }

  @override
  String get salesHistChartHint => 'Tap a bar to see its amount.';

  @override
  String salesHistBarValue(String label, String amount) {
    return '$label: $amount';
  }

  @override
  String get salesHistOpenDay => 'See this day';

  @override
  String get salesHistOpenMonth => 'See this month';

  @override
  String get salesHistByStore => 'By store';

  @override
  String get salesHistBySeller => 'By seller';

  @override
  String get salesHistByPayment => 'By payment';

  @override
  String get salesHistTopProducts => 'Top products';

  @override
  String get salesHistTopBrands => 'Top brands';

  @override
  String get salesHistTopCategories => 'Top categories';

  @override
  String salesHistSalesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sales',
      one: '1 sale',
    );
    return '$_temp0';
  }

  @override
  String salesHistPieces(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count sold',
      one: '1 sold',
    );
    return '$_temp0';
  }

  @override
  String get salesHistNoStore => 'No store';

  @override
  String get salesHistUnknownPerson => 'Unknown person';

  @override
  String get salesHistTimelineTitle => 'What happened';

  @override
  String salesHistMoreLines(String name, int count) {
    return '$name + $count more';
  }

  @override
  String get salesHistEventSaleFallback => 'Sale';

  @override
  String get salesHistEventVoided => 'Sale voided';

  @override
  String get salesHistEventPayment => 'Credit payment';

  @override
  String get salesHistEventReverted => 'Credit payment reverted';

  @override
  String salesHistEventAdded(String item) {
    return 'Stock added: $item';
  }

  @override
  String salesHistEventSet(String item) {
    return 'Count set: $item';
  }

  @override
  String salesHistEventMoved(String item) {
    return 'Stock moved: $item';
  }

  @override
  String get salesHistUnknownItem => 'A product';

  @override
  String get salesHistVoidedTag => 'Voided';

  @override
  String salesHistByPerson(String name) {
    return 'by $name';
  }

  @override
  String salesHistCountNow(int count) {
    return 'now $count';
  }

  @override
  String get salesHistEmpty => 'No sales in this period';

  @override
  String get salesHistEmptyHint => 'Pick another day, week, month or year.';

  @override
  String salesHistTruncated(String count) {
    return 'Showing the first $count records of this period (the newest). Pick a shorter period to see them all.';
  }

  @override
  String get salesHistPartial =>
      'Some activity could not be loaded, so stock changes, credit payments or older voids may be missing.';

  @override
  String get salesHistLoadFailed =>
      'Couldn\'t load this period. Check the connection and try again.';

  @override
  String get salesHistNothingHappened => 'Nothing happened in this period.';

  @override
  String get zelleCheckButton => 'Check Zelle';

  @override
  String get zelleCheckTitle => 'Zelle check';

  @override
  String zelleCheckSubtitle(String amount) {
    return 'Looking for exactly $amount in the business bank';
  }

  @override
  String get zelleChecking => 'Checking the bank…';

  @override
  String zelleReceivedAmount(String amount) {
    return 'Received ✓ $amount';
  }

  @override
  String zelleDepositedIn(String bank) {
    return 'Deposited in $bank';
  }

  @override
  String get zelleAlreadyConfirmed => 'Already confirmed against the bank.';

  @override
  String get zelleNotFoundTitle => 'Not in the bank yet';

  @override
  String zelleNotFoundHint(String amount) {
    return 'No deposit of exactly $amount yet. A Zelle can take a few minutes to arrive.';
  }

  @override
  String zelleRetryIn(int seconds) {
    return 'Checking again in $seconds s';
  }

  @override
  String get zelleRetryStop => 'Stop';

  @override
  String get zelleRetryStopped => 'Automatic checks stopped.';

  @override
  String get zelleRetryExhausted =>
      'Still not there after 3 minutes. Ask the customer to confirm it was sent, then check again.';

  @override
  String get zelleCheckAgain => 'Check again';

  @override
  String zelleChooseTitle(String amount) {
    return 'Several deposits of $amount';
  }

  @override
  String get zelleChooseHint =>
      'Pick the one from this customer, by the sender\'s name.';

  @override
  String get zelleUnknownSender => 'Sender not shown';

  @override
  String get zelleNotConnectedTitle => 'Bank not connected';

  @override
  String get zelleNotConnectedStaff =>
      'Ask the owner to connect the business bank, then check again.';

  @override
  String get zelleNotConnectedOwner =>
      'Connect the bank that receives Zelle so your team can check payments.';

  @override
  String get zelleConnectBank => 'Connect bank';

  @override
  String get zelleNeedsReauthTitle => 'Bank sign-in needed';

  @override
  String get zelleNeedsReauthStaff =>
      'The bank asks the owner to sign in again. Ask the owner, then check again.';

  @override
  String get zelleNeedsReauthOwner =>
      'Your bank asks you to sign in again before payments can be checked.';

  @override
  String get zelleReconnect => 'Reconnect';

  @override
  String get zelleChipConfirmed => 'Bank ✓';

  @override
  String get zelleFailNotZelle => 'This payment was not recorded as Zelle.';

  @override
  String get zelleFailRecordNotFound => 'This payment could not be found.';

  @override
  String get zelleFailRecordVoided =>
      'This payment was voided or reverted, so there is nothing to check.';

  @override
  String get zelleFailOwnerRequired =>
      'Only the business owner can connect or change the bank.';

  @override
  String get zelleFailWindowInvalid => 'Pick between 2 and 60 minutes.';

  @override
  String get zelleFailNetwork =>
      'No connection. Check the connection and try again.';

  @override
  String get zelleFailUnreadable =>
      'The bank check did not answer clearly. Try again.';

  @override
  String get bankZelleTitle => 'Bank for Zelle checks';

  @override
  String get bankZelleSubtitle =>
      'Let your team confirm Zelle payments arrived';

  @override
  String get bankZelleIntro =>
      'Connect the account that receives Zelle. Your team can then confirm a payment arrived. They never see your balance or other transactions.';

  @override
  String get bankStatusActive => 'Connected';

  @override
  String get bankStatusNeedsReauth => 'Sign-in needed';

  @override
  String get bankStatusDisconnected => 'Not connected';

  @override
  String get bankUnnamed => 'Your bank';

  @override
  String bankLastSync(String when) {
    return 'Last synced $when';
  }

  @override
  String get bankNeverSynced => 'Not synced yet';

  @override
  String get bankNeedsReauthNote =>
      'Your bank needs you to sign in again. Until then, Zelle checks will not work.';

  @override
  String get bankWindowLabel => 'Look for deposits within';

  @override
  String bankWindowMinutes(int minutes) {
    return '$minutes min';
  }

  @override
  String get bankWindowHint =>
      'How long before a check a Zelle may have arrived.';

  @override
  String get bankWindowSaved => 'Window saved';

  @override
  String get bankDisconnect => 'Disconnect bank';

  @override
  String get bankDisconnectTitle => 'Disconnect the bank?';

  @override
  String get bankDisconnectMessage =>
      'Your team will not be able to check Zelle payments until you connect again. Payments already confirmed stay confirmed.';

  @override
  String get bankDisconnectedDone => 'Bank disconnected';

  @override
  String get bankConnectedDone => 'Bank connected';

  @override
  String get bankLinkFailed => 'The bank connection did not finish. Try again.';

  @override
  String get bankLoadFailed =>
      'Couldn\'t load the bank connection. Check the connection and try again.';

  @override
  String get bankConnecting => 'Connecting…';

  @override
  String get zelleFailBankAccessDenied =>
      'The bank refused access. The owner needs to connect the bank again.';

  @override
  String get zelleFailKindInvalid =>
      'This kind of payment can\'t be checked against the bank.';

  @override
  String get zelleFailPlatformInvalid =>
      'A bank can\'t be connected from this device.';

  @override
  String get zelleFailNoDepositoryAccount =>
      'Pick a checking or savings account: that is where Zelle arrives.';

  @override
  String get zelleFailCandidateInvalid =>
      'That deposit can\'t be used for this payment. Check again.';

  @override
  String get zelleFailCandidateTaken =>
      'Someone just matched that deposit to another payment. The list was checked again.';

  @override
  String get zelleFailBankError => 'The bank didn\'t answer. Try again.';

  @override
  String get pcsKindPieces => 'Barrels & boxes';

  @override
  String pcsPiecesTitle(int count) {
    return 'Pieces ($count)';
  }

  @override
  String get pcsKindBarrel => 'Barrel';

  @override
  String get shpUndoShipped => 'Undo shipped';

  @override
  String get shpUndoTitle => 'Put back to loading?';

  @override
  String shpUndoMessage(String title) {
    return 'Put $title back to loading? Use this only when it was marked shipped by mistake. Customers who were already told on WhatsApp are not told again.';
  }

  @override
  String get shpUndoConfirm => 'Put back to loading';

  @override
  String get shpUndoDone => 'Back to loading.';

  @override
  String get shpSendAgain => 'Send again';

  @override
  String get shpResending => 'Sending…';

  @override
  String get shpResendDone => 'Sent again';

  @override
  String get shpResendNothing =>
      'Nothing to send again: everyone who could get it has it, or it is already on its way.';

  @override
  String get shpResendNotConnected => 'WhatsApp is not connected yet.';

  @override
  String get shpResendNoMessage => 'There is no message to send again yet.';

  @override
  String get shpResendFailed => 'Could not send again. Try again.';

  @override
  String get shpCounterTitle => 'WhatsApp could not reach this number';

  @override
  String get shpCounterHint =>
      'Check the number with the customer while they are here. A corrected number gets the message by itself.';

  @override
  String get shpFixNumber => 'Fix the number';

  @override
  String shpChipCount(String label, int count) {
    return '$label · $count';
  }

  @override
  String get shpEveryPackageHasProof => 'Every waiting package has its proof.';

  @override
  String get shpNoPackageShipsThatWay => 'No waiting package ships that way.';

  @override
  String get shpEveryDestination => 'Every destination';

  @override
  String get shpFilterDestination => 'Filter by destination';

  @override
  String get shpNoDestinationMatch =>
      'No container goes to that destination here.';

  @override
  String get pplOwnerTag => 'Owner';

  @override
  String get pplStaffTag => 'Staff';

  @override
  String get pplFullAccessTag => 'Full access';

  @override
  String get pplOwnerAccessNote => 'Full access to this business workspace.';

  @override
  String get pplFullAccessExplained =>
      'Full access: everything the owner can do here, including settings, prices and staff. Transferring the business and its Stripe and bank stay the owner\'s.';

  @override
  String get pplGiveFullAccess => 'Give full access';

  @override
  String get pplRemoveFullAccess => 'Remove full access';

  @override
  String get pplGiveFullAccessTitle => 'Give full access?';

  @override
  String get pplRemoveFullAccessTitle => 'Remove full access?';

  @override
  String pplGiveFullAccessMessage(String name) {
    return 'Give $name full access? They can then do everything you can here, including settings, prices and staff. Transferring the business and its Stripe and bank stay yours.';
  }

  @override
  String pplRemoveFullAccessMessage(String name) {
    return 'Remove full access from $name? They keep only the permissions ticked below.';
  }

  @override
  String pplAdminGiveFullAccessMessage(String name, String business) {
    return 'Give $name full access at $business? They can then do everything the owner can there, except transferring the business and its Stripe and bank.';
  }

  @override
  String pplAdminRemoveFullAccessMessage(String name, String business) {
    return 'Remove full access from $name at $business?';
  }

  @override
  String get pplFullAccessGiven => 'Full access given.';

  @override
  String get pplFullAccessRemoved => 'Full access removed.';

  @override
  String get pplCanManage => 'Can manage';

  @override
  String get pplSavePermissions => 'Save permissions';

  @override
  String get pplSavePermissionsTitle => 'Save permissions?';

  @override
  String pplSavePermissionsMessage(String name) {
    return 'Save permission changes for $name?';
  }

  @override
  String get pplPermissionsSaved => 'Staff permissions saved.';

  @override
  String get pplParkingBill => 'Parking bill';

  @override
  String get pplNotLinked => 'Not linked';

  @override
  String get pplParkingBillHint =>
      'Lot expenses this person pays come off this bill at month end.';

  @override
  String get pplLink => 'Link';

  @override
  String get pplChange => 'Change';

  @override
  String get pplUnlink => 'Unlink';

  @override
  String get pplUnlinkTitle => 'Unlink the parking bill?';

  @override
  String pplUnlinkMessage(String name) {
    return 'Unlink $name\'s parking bill? Their lot expenses will stop coming off it.';
  }

  @override
  String get pplParkingLinked => 'Parking bill linked.';

  @override
  String get pplParkingUnlinked => 'Parking bill unlinked.';

  @override
  String get pplLinkSheetTitle => 'Link a parking bill';

  @override
  String get pplLinkSheetHint =>
      'Choose the parking customer whose monthly bill this person pays. Their lot expenses come off that bill; whatever is left, the business owes them.';

  @override
  String get pplFindCustomer => 'Find a customer: name or phone';

  @override
  String get pplSuggested => 'Suggested';

  @override
  String get pplEveryoneElse => 'Everyone else';

  @override
  String get pplNoMatch => 'No parking customer matches.';

  @override
  String get pplNoCars => 'No car was parked in the last twelve months.';

  @override
  String get pplCarsLoadFailed => 'The parked cars could not be loaded.';

  @override
  String get pplTryAgain => 'Try again';

  @override
  String pplCarsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count parked cars',
      one: '1 parked car',
    );
    return '$_temp0';
  }

  @override
  String get pplLikelyMatch => 'Likely match';

  @override
  String get pplLinkedBadge => 'Linked';

  @override
  String get pplErrFullAccessOwnerOnly =>
      'Only the business owner or a Laawol super admin can change full access.';

  @override
  String get pplErrFullAccessStaffOnly =>
      'Full access is for staff of this business.';

  @override
  String get pplErrNotMember =>
      'That person is no longer on this business\'s team.';

  @override
  String get pplErrLinkOwnerOnly =>
      'Only the business owner can link a parking bill.';

  @override
  String get pplErrLinkCustomer => 'Choose the parking customer to link.';

  @override
  String get pplErrActionInvalid =>
      'This app is out of date. Update it and try again.';

  @override
  String get pplErrNotAllowed =>
      'Your account is not allowed to do this. Ask the business owner.';

  @override
  String get pplErrOther =>
      'It did not save. Check your connection and try again.';

  @override
  String get pcsKindBox => 'Box';

  @override
  String get pcsKindOther => 'Other';

  @override
  String pcsKindLabel(int number) {
    return 'What piece $number is';
  }

  @override
  String get pcsDescriptionOptional => 'Description (optional)';

  @override
  String get pcsDescriptionWhat => 'What is it?';

  @override
  String get ownCountedTitle => 'What counts as the business\'s money';

  @override
  String get ownCountedHint =>
      'Untick money that belongs to the person who took it, like their own car sales.';

  @override
  String get ownCountedHintStaff => 'The business owner chooses what counts.';

  @override
  String get ownCountedParking => 'Parking';

  @override
  String get ownCountedActivity => 'Lot jobs';

  @override
  String get ownCountedPackage => 'Packages and containers';

  @override
  String get ownCountedShop => 'Shop sales';

  @override
  String get ownCountedInvoice => 'Invoices';

  @override
  String get ownCountedSaved =>
      'Saved. The balances now count only what is ticked.';

  @override
  String get ownCountedOwnerOnly =>
      'Only the business owner can choose what counts as the business\'s money.';

  @override
  String get ownCountedInvalid =>
      'Choose what counts as the business\'s money.';

  @override
  String get ownCountedNone => 'Nothing is counted as the business\'s money.';

  @override
  String ownCountedSummary(String list) {
    return 'Counted: $list';
  }

  @override
  String get ownPayoutsTitle => 'Laawol owes you';

  @override
  String get ownPayoutsAdminTitle => 'Pay now payouts';

  @override
  String get ownPayoutsLede =>
      'Card payments Laawol collected for you, paid out by Zelle or bank every Monday for the week before (Monday to Sunday, New York time). Card fees, refunds and chargebacks are taken off.';

  @override
  String get ownPayoutsAdminLede =>
      'Card payments Laawol collected for businesses without their own Stripe. Send each business what is due by Zelle or bank, then tap Mark paid out.';

  @override
  String ownPayoutsOwedNow(String amount) {
    return 'Owed to you now: $amount';
  }

  @override
  String ownPayoutsDueTotal(String amount) {
    return 'Due to businesses: $amount';
  }

  @override
  String ownPayoutsBillNote(String amount) {
    return 'Your unpaid Laawol bill of $amount is taken out of the next payout.';
  }

  @override
  String ownPayoutsWeekOf(String date) {
    return 'Week of $date';
  }

  @override
  String get ownPayoutsPaidOut => 'Paid out';

  @override
  String get ownPayoutsNothing => 'Nothing to pay this week';

  @override
  String get ownPayoutsToBill => 'Goes onto the Laawol bill';

  @override
  String ownPayoutsPaidOutOn(String date) {
    return 'Paid out on $date';
  }

  @override
  String ownPayoutsCollecting(String date) {
    return 'Still collecting. Paid out on $date';
  }

  @override
  String get ownPayoutsNoneDue => 'No payout is due.';

  @override
  String get ownPayoutsLoadFailed => 'Payouts could not be loaded. Try again.';

  @override
  String get ownPayoutsSlow =>
      'Payouts are taking longer than usual. Try again in a moment.';

  @override
  String get ownPayoutsRefresh => 'Refresh';

  @override
  String get ownPayoutsRecent => 'Recently paid out';

  @override
  String get ownPayoutsMarkPaid => 'Mark paid out';

  @override
  String get ownPayoutsPutOnBill => 'Put on the bill';

  @override
  String get ownPayoutsSheetTitleBill => 'Put on the Laawol bill';

  @override
  String get ownPayoutsSheetBillHint =>
      'This week nets to less than nothing, so it is charged on the business\'s Laawol bill. No money is sent.';

  @override
  String get ownPayoutsSheetHint =>
      'Send the money first, then record how you paid. Any unpaid Laawol bill is taken out and recorded as a bill payment.';

  @override
  String get ownPayoutsHowPaid => 'How you paid';

  @override
  String get ownPayoutsMethodZelle => 'Zelle';

  @override
  String get ownPayoutsMethodBank => 'Bank';

  @override
  String get ownPayoutsMethodOther => 'Other';

  @override
  String get ownPayoutsReference => 'Reference (optional)';

  @override
  String get ownPayoutsReferenceHint => 'e.g. Zelle confirmation number';

  @override
  String get ownPayoutsDonePaid =>
      'Paid out. The business gets a receipt on WhatsApp.';

  @override
  String get ownPayoutsDoneBill => 'Put on the business\'s Laawol bill.';

  @override
  String get ownPayoutsRefNotAllowed => 'You are not allowed to do that.';

  @override
  String get ownPayoutsRefWeekNotOver => 'That week is not over yet.';

  @override
  String get ownPayoutsRefWeekEmpty =>
      'Nothing was collected or refunded that week.';

  @override
  String get ownPayoutsRefAlreadyPaid => 'That week is already paid out.';

  @override
  String get ownPayoutsRefMethod =>
      'Say how it was sent: Zelle, bank or other.';

  @override
  String get ownPayoutsRefReferenceLong => 'The reference is too long.';

  @override
  String get ownPayoutsRefWeekInvalid => 'Pick a week that starts on a Monday.';

  @override
  String get ownLedgerPayment => 'Card payment';

  @override
  String get ownLedgerStripeFee => 'Card fee';

  @override
  String get ownLedgerRefund => 'Refund';

  @override
  String get ownLedgerChargeback => 'Chargeback';

  @override
  String get ownLedgerDisputeFee => 'Dispute fee';

  @override
  String get ownLedgerBillOffset => 'Taken off for your Laawol bill';

  @override
  String get ownLedgerPayout => 'Paid out';

  @override
  String get ownLedgerToBill => 'Put on your Laawol bill';

  @override
  String get ownCardsTitle => 'Team cards';

  @override
  String get ownCardsSubtitle => 'A card for the business and each person';

  @override
  String get ownCardsIntro =>
      'Share a card\'s link or open it. To print cards ten to a sheet, use the website.';

  @override
  String get ownCardsLoadFailed => 'The cards did not load. Try again.';

  @override
  String get ownCardsNotAllowed => 'You cannot see the team\'s cards.';

  @override
  String get ownCardsYourCard => 'Your card';

  @override
  String get ownCardsTeamCard => 'Team card';

  @override
  String get ownCardsBusinessCard => 'The business\'s card';

  @override
  String get ownCardsNoNumber =>
      'No phone number on this account yet, so the card shows the office number only.';

  @override
  String get ownCardsCopyLink => 'Copy link';

  @override
  String get ownCardsLinkCopied => 'Link copied';

  @override
  String get ownCardsOpen => 'Open card';

  @override
  String get ownCardsOpenFailed => 'We could not open the card. Try again.';

  @override
  String get ownCardsAddNumbers => 'Add numbers';

  @override
  String get ownCardsEditNumbers => 'Edit numbers';

  @override
  String get ownCardsNumbersTitle => 'Numbers on this card';

  @override
  String get ownCardsNumbersIntro =>
      'Add up to 3 more numbers to show on this card, like WhatsApp or a number abroad.';

  @override
  String get ownCardsNumbersOwnNote =>
      'Their sign-in number is always on the card';

  @override
  String get ownCardsNumbersSaved => 'The numbers are saved.';

  @override
  String get ownCardsNumbersSaveFailed =>
      'We could not save the numbers. Try again.';

  @override
  String get ownCardsNumbersNotAllowed =>
      'You cannot change this person\'s numbers.';

  @override
  String get ownCardsLookTitle => 'How your cards look';

  @override
  String get ownCardsStyle => 'Style';

  @override
  String get ownCardsStylePlain => 'Plain white';

  @override
  String get ownCardsStyleFull => 'Full color';

  @override
  String get ownCardsColor => 'Main color';

  @override
  String get ownCardsAccent => 'Second color';

  @override
  String get ownCardsPhoto => 'Picture';

  @override
  String get ownCardsPhotoNone => 'No picture';

  @override
  String get ownCardsPhotoCar => 'A car';

  @override
  String get ownCardsTagline => 'Line under the name';

  @override
  String get ownCardsTaglineHint => 'Car sales · Parking · Shipping';

  @override
  String get ownCardsTaglineNote => 'Leave empty to use your services.';

  @override
  String get ownCardsServices => 'Services on the back';

  @override
  String get ownCardsServicesNote => 'One per line, six at most.';

  @override
  String get ownCardsSave => 'Save card';

  @override
  String get ownCardsSaved => 'Card saved.';

  @override
  String get ownCardsSaveFailed => 'The card was not saved.';

  @override
  String get ownCardsOwnerOnly =>
      'Only the business owner can change how the cards look.';

  @override
  String get ownCardsTaglineTooLong => 'The line under the name is too long.';

  @override
  String get ownCardsServicesTooMany => 'List six services at most.';

  @override
  String get ownCardsServiceTooLong => 'One of the services is too long.';

  @override
  String get ownCardsEntryTitle => 'Team cards';

  @override
  String get ownCardsEntrySubtitle =>
      'See, share and edit your team\'s business cards';

  @override
  String get ownCardColorLaawol => 'Laawol green';

  @override
  String get ownCardColorTeal => 'Teal';

  @override
  String get ownCardColorIndigo => 'Indigo';

  @override
  String get ownCardColorForest => 'Forest green';

  @override
  String get ownCardColorBurgundy => 'Burgundy';

  @override
  String get ownCardColorSaffron => 'Saffron';

  @override
  String get ownCardColorCharcoal => 'Charcoal';

  @override
  String get ownCardColorOcean => 'Ocean blue';

  @override
  String get ownCardColorPlum => 'Plum';

  @override
  String get ownCardColorNavy => 'Navy';

  @override
  String get ownCardAccentRed => 'Red';

  @override
  String get ownCardAccentAmber => 'Amber';

  @override
  String get ownCardAccentBlue => 'Blue';

  @override
  String get ownPayTitle => 'Getting paid';

  @override
  String get ownPayEntrySubtitle =>
      'Stripe payouts, fees and verification documents';

  @override
  String get ownPayPayoutsTitle => 'Payouts';

  @override
  String get ownPayStatusReady => 'Payouts enabled';

  @override
  String get ownPayStatusPending => 'Connected, pending verification';

  @override
  String get ownPayStatusNone => 'Payout setup required';

  @override
  String get ownPayChargesOn => 'Charges verified';

  @override
  String get ownPayChargesOff => 'Charges not verified';

  @override
  String ownPayAccount(String id) {
    return 'Account: $id';
  }

  @override
  String get ownPayHelpNone =>
      'Register with Stripe so Laawol can verify the business and send payouts securely.';

  @override
  String get ownPayHelpPending =>
      'A Stripe payout account is connected. Stripe may still be checking the bank account or requesting more details before payouts can start.';

  @override
  String get ownPayStart => 'Start Stripe registration';

  @override
  String get ownPayContinue => 'Continue in Stripe';

  @override
  String get ownPayRefresh => 'Refresh status';

  @override
  String get ownPayOpening => 'Opening Stripe...';

  @override
  String get ownPayChecking => 'Checking status...';

  @override
  String get ownPayRefreshed => 'Status updated.';

  @override
  String get ownPayOpenFailed => 'We could not open the page. Try again.';

  @override
  String get ownPayLinkFailed => 'Could not start Stripe setup. Try again.';

  @override
  String get ownPayRefreshFailed =>
      'Could not refresh payout status. Try again.';

  @override
  String get ownPayAutoFailed =>
      'We could not check your Stripe status automatically, so the status above may be out of date. If you have finished with Stripe, press Refresh status.';

  @override
  String ownPayDue(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count Stripe requirements due',
      one: '1 Stripe requirement due',
    );
    return '$_temp0';
  }

  @override
  String ownPayPendingStripe(int count) {
    return '$count pending with Stripe';
  }

  @override
  String get ownPayNoUpload =>
      'Do not upload identity, tax, legal, or bank files to Laawol. Stripe must collect those details in its secure onboarding flow.';

  @override
  String get ownPayOwnerOnly => 'Only the business owner sets up payouts.';

  @override
  String get ownPayLoadFailed => 'We could not load your business. Try again.';

  @override
  String get ownPayFeesTitle => 'Fees';

  @override
  String get ownPayPlatformFee => 'Platform fee';

  @override
  String get ownPayCustomRate => 'Custom rate for your business';

  @override
  String get ownPayDefaultRate => 'May vary by service on our default rate.';

  @override
  String get ownPayProcessingWho => 'Who pays Stripe\'s processing fee';

  @override
  String get ownPayYou => 'You';

  @override
  String get ownPayLaawol => 'Laawol';

  @override
  String get ownPayProcessingPending =>
      'Your account is set to pay Stripe\'s processing fee directly, but this only takes effect once your Stripe payout setup is complete. Until then, payments still use the default (Laawol pays Stripe\'s fee).';

  @override
  String get ownPayFeesFailed => 'Your fee settings could not be loaded.';

  @override
  String get ownDocTitle => 'Verification documents';

  @override
  String get ownDocReady => 'Required Laawol service documents are complete.';

  @override
  String get ownDocIntro =>
      'Upload only the service documents Laawol admins need. Stripe collects identity, tax, legal, and bank details.';

  @override
  String ownDocComplete(int done, int total) {
    return '$done/$total complete';
  }

  @override
  String get ownDocNone =>
      'No Laawol service documents required. The services selected for this business do not require extra licenses or authority documents.';

  @override
  String ownDocAdminNote(String note) {
    return 'Admin note: $note';
  }

  @override
  String ownDocAdminRequest(String note) {
    return 'Admin request: $note';
  }

  @override
  String get ownDocWaived => 'Not needed: approved by Laawol.';

  @override
  String get ownDocStatusMissing => 'Missing';

  @override
  String get ownDocStatusSubmitted => 'Submitted';

  @override
  String get ownDocStatusVerified => 'Verified';

  @override
  String get ownDocStatusNeedsChanges => 'Needs changes';

  @override
  String get ownDocStatusNotNeeded => 'Not needed';

  @override
  String get ownDocShippingAuthority => 'Freight or shipping authority';

  @override
  String get ownDocShippingAuthorityNote =>
      'Freight-forwarder license, warehouse agreement, customs broker agreement, or receiving-partner proof.';

  @override
  String get ownDocDealerLicense => 'Dealer license or sales authorization';

  @override
  String get ownDocDealerLicenseNote =>
      'Dealer license, reseller authorization, auction access proof, or local vehicle sales permit.';

  @override
  String get ownDocParkingProof => 'Parking facility proof';

  @override
  String get ownDocParkingProofNote =>
      'Lot lease, property ownership, facility insurance, or written parking authorization.';

  @override
  String get ownDocTransportInsurance => 'Transport insurance and authority';

  @override
  String get ownDocTransportInsuranceNote =>
      'Commercial auto policy, transporter authority, USDOT/MC registration, or carrier agreement.';

  @override
  String get ownDocOpen => 'Open document';

  @override
  String ownDocUploaded(String name) {
    return 'Uploaded: $name';
  }

  @override
  String get ownDocNoFile => 'No file uploaded yet';

  @override
  String get ownDocChoose => 'Choose document';

  @override
  String ownDocSelected(String name, int kb) {
    return '$name ($kb KB)';
  }

  @override
  String get ownDocUpload => 'Upload document';

  @override
  String get ownDocUploading => 'Uploading...';

  @override
  String get ownDocDone => 'Document uploaded.';

  @override
  String get ownDocFailed => 'The document was not uploaded. Try again.';

  @override
  String get ownDocBadType => 'Documents must be PDF, Word, or image files.';

  @override
  String get ownDocTooBig => 'Documents must be under 20 MB.';

  @override
  String get ownDocEmpty => 'That file is empty.';

  @override
  String get ownDocPickFailed => 'We could not read that file. Try again.';

  @override
  String get ownDocNotAllowed =>
      'You cannot upload documents for this business.';

  @override
  String get pcsPrice => 'Price';

  @override
  String get pcsAddSize => 'Add size (inches)';

  @override
  String get tdyTitle => 'Today';

  @override
  String get tdyHomeSubtitle => 'This month, what is waiting, and the money';

  @override
  String get tdyThisMonth => 'This month';

  @override
  String tdyComparedWith(String month) {
    return 'Compared with $month · New York time';
  }

  @override
  String get tdyRefresh => 'Refresh';

  @override
  String get tdyRetry => 'Try again';

  @override
  String get tdyLoadFailed =>
      'Today could not be loaded. Check your connection and try again.';

  @override
  String get tdyRefreshFailed => 'Could not refresh. Showing the last figures.';

  @override
  String tdyUpdatedAt(String time) {
    return 'Updated $time';
  }

  @override
  String get tdyPartial =>
      'Some payments could not be counted, so these totals may be low. Refresh in a moment.';

  @override
  String get tdyFiguresPartial =>
      'Some figures could not be loaded. Refresh in a moment.';

  @override
  String get tdyTilePackages => 'Packages received';

  @override
  String get tdyTileBarrels => 'Barrels received';

  @override
  String get tdyTileCarsShipped => 'Cars shipped';

  @override
  String get tdyTileContainers => 'Containers sailed';

  @override
  String get tdyTileCollected => 'Money collected';

  @override
  String get tdyTileOwed => 'Still owed';

  @override
  String get tdyTileShopSales => 'Shop sales';

  @override
  String get tdyTileInLot => 'Cars in the lot';

  @override
  String get tdyTileListings => 'Active listings';

  @override
  String get tdyNoteOpenNow => 'Open now';

  @override
  String get tdyNotePayments => 'Payments';

  @override
  String get tdyNoteSpaces => 'Spaces';

  @override
  String get tdyVsLastMonth => 'vs last month';

  @override
  String get tdyNoLastMonth => 'No figure last month';

  @override
  String get tdyNeedsAttention => 'Needs attention';

  @override
  String get tdyNothingWaiting => 'Nothing is waiting on you right now.';

  @override
  String get tdyAttPackageRequests => 'Package requests to answer';

  @override
  String get tdyAttWaitingPackages => 'Packages waiting for a container';

  @override
  String get tdyAttContainersLoading => 'Containers loading';

  @override
  String get tdyAttBarrelOrders => 'Open barrel orders';

  @override
  String get tdyAttFreightOrders => 'Open freight orders';

  @override
  String get tdyAttCarPurchases => 'Car purchases in progress';

  @override
  String get tdyAttTransport => 'Open transport requests';

  @override
  String get tdyAttSupport => 'Support requests';

  @override
  String get tdyAttPackagesOwed => 'Unpaid package balances';

  @override
  String get tdyAttOpenInvoices => 'Open invoices';

  @override
  String get tdyAttParkingOwed => 'Parking balances due';

  @override
  String get tdyAttShopCredit => 'Shop credit to collect';

  @override
  String get tdyLedgerPaid => 'Ledger payment received';

  @override
  String get tdyLedgerVoided => 'Ledger entry voided';

  @override
  String get tdyLedgerEdited => 'Ledger entry edited';

  @override
  String get tdyLedgerLinked => 'Parking bill linked';

  @override
  String get tdyLedgerUnlinked => 'Parking bill unlinked';

  @override
  String get tdyLedgerRepaid => 'Staff paid back for expenses';

  @override
  String get tdyLedgerRepaymentVoided => 'Staff payback voided';

  @override
  String get tdyLedgerByStaff => 'by staff';

  @override
  String get tdyDismiss => 'Dismiss';

  @override
  String get tdyDismissFailed => 'Could not dismiss that. Try again.';

  @override
  String get tdyContainersTitle => 'Containers in progress';

  @override
  String get tdyContainersOpen => 'Open containers';

  @override
  String get tdyContainersEmpty => 'No container is loading or at sea.';

  @override
  String get tdyContainersMore => 'See every open container';

  @override
  String get tdyContainerPieces => 'Pieces';

  @override
  String get tdyContainerSailed => 'Sailed';

  @override
  String get tdyMoneyTitle => 'Money collected this month';

  @override
  String get tdyTotal => 'Total';

  @override
  String get tdyByService => 'By service';

  @override
  String get tdyByMethod => 'By method';

  @override
  String get tdyNoPayments => 'No payments recorded this month yet.';

  @override
  String get tdyLastMonth => 'Last month';

  @override
  String get tdyStillOwed => 'Still owed by customers';

  @override
  String get tdyMoneyHint =>
      'Counter payments (cash, Zelle, card in person and the rest) and online card payments, by the day they were received.';

  @override
  String get tdySvcPackages => 'Barrels & packages';

  @override
  String get tdySvcInvoices => 'Invoices';

  @override
  String get tdySvcLot => 'Lot jobs';

  @override
  String get tdySvcParking => 'Parking';

  @override
  String get tdySvcShop => 'Shop sales';

  @override
  String get tdySvcOnline => 'Online orders';

  @override
  String get tdyOwedShopCredit => 'Shop credit';

  @override
  String get tdyMethodCash => 'Cash';

  @override
  String get tdyMethodZelle => 'Zelle';

  @override
  String get tdyMethodCashApp => 'Cash App';

  @override
  String get tdyMethodVenmo => 'Venmo';

  @override
  String get tdyMethodCheck => 'Check';

  @override
  String get tdyMethodCardInPerson => 'Card in person';

  @override
  String get tdyMethodOnline => 'Online (card)';

  @override
  String get tdyMethodOther => 'Other';

  @override
  String pcsRemovePiece(int number) {
    return 'Remove piece $number';
  }

  @override
  String get pcsAddPiece => 'Add another piece';

  @override
  String pcsTotalLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces · Total',
      one: '1 piece · Total',
    );
    return '$_temp0';
  }

  @override
  String get pcsNoPriceYet => 'No price yet';

  @override
  String pcsSaveAndPrint(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Save and print $count labels',
      one: 'Save and print 1 label',
    );
    return '$_temp0';
  }

  @override
  String get pcsSaveAndAnother => 'Save & register another for this sender';

  @override
  String get pcsSaveOnly => 'Save without printing';

  @override
  String get pmeDiscTitle => 'Discounts';

  @override
  String get pmeDiscGive => 'Give a discount';

  @override
  String get pmeDiscSettle => 'Settle for a lower amount';

  @override
  String pmeDiscOwedToday(String amount) {
    return 'Owed today: $amount';
  }

  @override
  String get pmeDiscKeepsAdding => 'The days keep adding up from tomorrow.';

  @override
  String get pmeDiscAmountPaid => 'Amount paid now';

  @override
  String get pmeDiscAmount => 'Discount amount';

  @override
  String get pmeDiscReason => 'Why (required)';

  @override
  String get pmeDiscReasonHint => 'e.g. Agreed with the owner, long stay';

  @override
  String pmeDiscPreviewSettle(String paid, String discount, String left) {
    return 'Paid $paid · Discount −$discount · Left $left';
  }

  @override
  String pmeDiscPreviewGive(String discount, String left) {
    return 'Discount −$discount · Left to pay $left';
  }

  @override
  String get pmeDiscSubmitSettle => 'Settle';

  @override
  String get pmeDiscSubmitGive => 'Give discount';

  @override
  String get pmeDiscConfirmSettleTitle => 'Settle for less?';

  @override
  String pmeDiscConfirmSettle(String paid, String discount) {
    return 'Settle this car for $paid? $discount is recorded as a discount.';
  }

  @override
  String get pmeDiscConfirmGiveTitle => 'Give a discount?';

  @override
  String pmeDiscConfirmGive(String amount) {
    return 'Give a $amount discount on this car?';
  }

  @override
  String get pmeDiscDoneSettle => 'Settled. The discount is on the bill.';

  @override
  String get pmeDiscDoneGive => 'Discount given.';

  @override
  String get pmeDiscDoneUndo => 'Discount undone.';

  @override
  String pmeDiscLine(String amount) {
    return 'Discount −$amount';
  }

  @override
  String pmeDiscLineBy(String name) {
    return 'by $name';
  }

  @override
  String get pmeDiscUndo => 'Undo discount';

  @override
  String get pmeDiscUndoTitle => 'Undo this discount?';

  @override
  String pmeDiscUndoBody(String amount) {
    return 'Undo this $amount discount? The car owes it again. It stays in the history as undone.';
  }

  @override
  String pmeDiscUndone(String date) {
    return 'Undone · $date';
  }

  @override
  String get pmeNotAllowed =>
      'Your account is not allowed to do this. Ask the business owner.';

  @override
  String get pmeDiscNotDirect =>
      'A discount can only be given on a car the business records payments for (cash, Zelle...). Online and payment-link cars are paid in Stripe.';

  @override
  String get pmeDiscReasonRequired => 'Say why the discount was agreed.';

  @override
  String get pmeDiscNoAmount => 'Enter the discount amount.';

  @override
  String get pmeDiscNothingOwed => 'This car owes nothing right now.';

  @override
  String get pmeDiscMoreThanOwed =>
      'That is more than this car owes. Enter at most what is owed.';

  @override
  String get pmeDiscPaidNotLess =>
      'The amount paid must be less than what is owed. For the full amount, record a normal payment.';

  @override
  String get pmeDiscReceiverRequired => 'Say who took the money.';

  @override
  String get pmeDiscOwedChanged =>
      'What this car owes has changed. Check the amount and try again.';

  @override
  String get pmeDiscNotFound => 'That discount was not found.';

  @override
  String get pmeDiscAlreadyUndone => 'That discount was already undone.';

  @override
  String get pmeDiscVoided => 'This car record was voided.';

  @override
  String get pmeSettleKindPay => 'Full or part payment';

  @override
  String get pmeSettleKindLess => 'Settle for a lower amount';

  @override
  String pmeSettleLessHint(String bill) {
    return 'The bill is $bill. Type what the customer pays now: the rest is recorded as a discount and the bill closes at \$0.';
  }

  @override
  String pmeSettlePaidLine(String label) {
    return 'Paid · $label';
  }

  @override
  String pmeSettleDiscountLine(String label) {
    return 'Discount · $label';
  }

  @override
  String pmeSettleSave(String amount) {
    return 'Settle for $amount';
  }

  @override
  String pmeSettleDone(String paid, String discount) {
    return 'Settled for $paid. $discount recorded as a discount.';
  }

  @override
  String get pmeSettleNotLess =>
      'The amount paid must be less than the bill. For the full amount, record a normal payment.';

  @override
  String get pmeSettleJobsFirst =>
      'The amount must at least pay the lot jobs on this bill: a discount only comes off parking.';

  @override
  String get pmeSettleReasonRequired =>
      'Say why the bill was settled for less.';

  @override
  String get pmeBillPaymentFromSettlement =>
      'This payment is part of a month settlement. Undo the settlement instead.';

  @override
  String pmeBillPaymentDiscount(String amount) {
    return 'Discount −$amount';
  }

  @override
  String get pmeBillPaymentInSettlement => 'Part of a month settlement';

  @override
  String get pmeTsTitle => 'Month settlement';

  @override
  String get pmeTsPaidEverything => 'I paid everything';

  @override
  String get pmeTsTheyPaid => 'Record that they paid everything';

  @override
  String pmeTsButton(String label, String amount) {
    return '$label · $amount';
  }

  @override
  String get pmeTsPaidThemBack => 'Paid them back';

  @override
  String get pmeTsSheetHint =>
      'It counts once the person who received the money confirms. The amount and what it is for are kept as you send them.';

  @override
  String get pmeTsScope => 'What it is for';

  @override
  String get pmeTsScopeEverything => 'Everything';

  @override
  String get pmeTsScopeCash => 'Only the cash I hold';

  @override
  String get pmeTsScopeParking => 'Only my parking';

  @override
  String get pmeTsAmountPaid => 'Amount paid';

  @override
  String get pmeTsReceiver => 'Who received it';

  @override
  String get pmeTsPickReceiver => 'Choose who received it';

  @override
  String get pmeTsMethodDeposit => 'Bank deposit';

  @override
  String get pmeTsPreviewCash => 'Cash held';

  @override
  String get pmeTsPreviewParking => 'Parking and jobs';

  @override
  String get pmeTsPreviewLeft => 'Left to pay';

  @override
  String pmeTsStatementWas(String amount) {
    return 'The statement was $amount';
  }

  @override
  String pmeTsWaitingFor(String name) {
    return 'Waiting for $name to confirm';
  }

  @override
  String get pmeTsWaitingForYou => 'Waiting for you to confirm';

  @override
  String pmeTsConfirmed(String date) {
    return 'Confirmed · $date';
  }

  @override
  String get pmeTsConfirmedPlain => 'Confirmed';

  @override
  String get pmeTsDeclined => 'Not confirmed';

  @override
  String pmeTsUndone(String date) {
    return 'Undone · $date';
  }

  @override
  String pmeTsReceivedBy(String name) {
    return 'received by $name';
  }

  @override
  String get pmeTsUndonePlain => 'Undone';

  @override
  String pmeTsUndoneBy(String name) {
    return 'by $name';
  }

  @override
  String get pmeTsConfirm => 'Confirm';

  @override
  String get pmeTsDecline => 'Decline';

  @override
  String get pmeTsUndo => 'Undo';

  @override
  String get pmeTsCancelPending => 'Cancel';

  @override
  String get pmeTsKeepIt => 'Keep it';

  @override
  String get pmeTsDeclineTitle => 'Decline this payment?';

  @override
  String get pmeTsDeclineWhy => 'Why (optional)';

  @override
  String get pmeTsUndoTitle => 'Undo this payment?';

  @override
  String get pmeTsUndoBody =>
      'It takes off the parking payment and the cash hand-over together. Nobody is told.';

  @override
  String get pmeTsCancelTitle => 'Cancel this payment?';

  @override
  String get pmeTsCancelBody => 'It will not count. Nobody is told.';

  @override
  String get pmeTsCancelDo => 'Cancel payment';

  @override
  String get pmeTsUndoDo => 'Undo payment';

  @override
  String get pmeTsDoneRecorded => 'Payment recorded.';

  @override
  String get pmeTsDoneSent =>
      'Sent. It counts once the person who received it confirms.';

  @override
  String get pmeTsDoneConfirmed => 'Payment confirmed.';

  @override
  String get pmeTsDoneDeclined => 'Payment declined.';

  @override
  String get pmeTsDoneUndone => 'Payment undone.';

  @override
  String get pmeTsDonePayback => 'Paid back — recorded.';

  @override
  String get pmeTsReceiptFailed => 'The WhatsApp receipt could not be sent.';

  @override
  String pmeTsRepayHint(String amount) {
    return 'The business owes them $amount. It is recorded as paid back for their expenses.';
  }

  @override
  String get pmeTsRepayAmount => 'Amount paid back';

  @override
  String get pmeTsWaitingTitle => 'Waiting for your OK';

  @override
  String pmeTsWaitingLine(String name, String amount) {
    return '$name says they paid $amount';
  }

  @override
  String get pmeTsNoReceivers =>
      'Nobody can receive the money yet. Ask the owner.';

  @override
  String get pmeTsNoAmount => 'Enter how much was paid.';

  @override
  String get pmeTsMoreThanOwed =>
      'That is more than this statement asks for. Pay what is owed, or pick what it is for.';

  @override
  String get pmeTsNothingOwed =>
      'Nothing is owed for that. Pick something else.';

  @override
  String get pmeTsScopeInvalid =>
      'Choose what the payment is for: everything, only the cash, or only the parking.';

  @override
  String get pmeTsMethodInvalid => 'Choose how the money was paid.';

  @override
  String get pmeTsMonthInvalid => 'Pick a month that has started.';

  @override
  String get pmeTsNoStatement => 'This person has no statement for this month.';

  @override
  String get pmeTsReceiverInvalid =>
      'Choose the owner, someone with Full access, or the Business account.';

  @override
  String get pmeTsNotOwn =>
      'You can only say you paid for yourself. Ask the owner to record it for someone else.';

  @override
  String get pmeTsNotFound => 'This payment was not found.';

  @override
  String get pmeTsNotReceiver =>
      'Only the person who received this money can answer it.';

  @override
  String get pmeTsNotPending => 'This payment was already answered.';

  @override
  String get pmeTsNotUndoable => 'This payment is already undone or declined.';

  @override
  String get pmeTsBillChanged =>
      'The parking bill changed since it was filed, so it cannot be confirmed as it was. Decline it and ask for a new one.';

  @override
  String get pmeTsOwnerOnly =>
      'Only the owner or someone with Full access can do this.';

  @override
  String get pmeTsRepayNotOwed =>
      'The business does not owe this person anything for this month.';

  @override
  String get pmeTsRepayMore =>
      'That is more than the business owes this person.';

  @override
  String get pmeTsUnknown => 'That did not save. Try again.';

  @override
  String get pmeTsOwnerName => 'Owner';

  @override
  String get pmeFltSearchHint => 'Search name, phone, car or VIN';

  @override
  String get pmeFltSearchLabel => 'Search customers';

  @override
  String get pmeFltSort => 'Sort by';

  @override
  String get pmeFltSortOwed => 'Most owed first';

  @override
  String get pmeFltSortName => 'Name A–Z';

  @override
  String get pmeFltSortCars => 'Most cars';

  @override
  String get pmeFltPart => 'Part paid';

  @override
  String get pmeFltTeam => 'Team members';

  @override
  String get pmeFltOlder => 'Owes from before';

  @override
  String get pmeFltNotDelivered => 'Invoice not delivered';

  @override
  String pmeFltChip(String label, String count) {
    return '$label $count';
  }

  @override
  String get pmeFltClear => 'Clear filters';

  @override
  String get pmeFltNoMatch =>
      'No customer matches. Change the search or the filters.';

  @override
  String get pcsAnotherHint =>
      '“Register another” keeps only the sender, for a different receiver or country.';

  @override
  String pcsBoxesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count boxes',
      one: '1 box',
    );
    return '$_temp0';
  }

  @override
  String pcsItemsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items',
      one: '1 item',
    );
    return '$_temp0';
  }

  @override
  String pcsPieceCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces',
      one: '1 piece',
    );
    return '$_temp0';
  }

  @override
  String get pcsErrPiecesRequired => 'Add at least one piece.';

  @override
  String get fltPickNotSet => 'Not set';

  @override
  String get fltPickAddNew => 'Add new…';

  @override
  String get fltPickAddSomeone => 'Add someone new…';

  @override
  String get fltPickAddCompany => 'Add a new company…';

  @override
  String get fltPickAddInsurer => 'Add a new insurer…';

  @override
  String get fltPickBackToList => 'Pick from the list';

  @override
  String get fltPickMake => 'Car make';

  @override
  String get fltPickModel => 'Model';

  @override
  String get fltPickYear => 'Year';

  @override
  String get fltPickChooseMake => 'Choose a make';

  @override
  String get fltPickChooseModel => 'Choose a model';

  @override
  String get fltPickChooseYear => 'Choose a year';

  @override
  String get fltPickMakeFirst => 'Choose the make first';

  @override
  String get fltPickModelFirst => 'Choose the model first';

  @override
  String get fltPickLoading => 'Loading…';

  @override
  String get fltPickReadingVin => 'Reading the VIN…';

  @override
  String get fltPickVinFilled => 'Filled from the VIN.';

  @override
  String get fltPickVinMakeOnly =>
      'Filled the make from the VIN. Pick the model and year.';

  @override
  String get fltPickVinUnknownMake =>
      'The VIN is for a make that is not in the list. Pick the closest.';

  @override
  String get fltPickVinUnreadable =>
      'This VIN could not be read. Pick the car from the lists.';

  @override
  String get fltPickVinOffline =>
      'The VIN service did not answer. Pick the car from the lists.';

  @override
  String fltPickSavedAs(String text) {
    return 'Saved as $text. Pick the make, model and year to replace it.';
  }

  @override
  String get fltPickReasonTicket => 'Ticket';

  @override
  String get fltPickReasonToll => 'Toll';

  @override
  String get fltPickReasonDamage => 'Damage repair';

  @override
  String get fltPickReasonDeductible => 'Insurance deductible';

  @override
  String get fltPickReasonOther => 'Something else';

  @override
  String get fltPickDetails => 'Details (optional)';

  @override
  String get fltPickSayWhat => 'Say what it is for';

  @override
  String get fltPickTicketHint => 'Plate, day, ticket number';

  @override
  String get fltPickChooseState => 'Choose a state';

  @override
  String get fltPickChooseCity => 'Choose a city';

  @override
  String get fltPickStateFirst => 'Choose the state first';

  @override
  String get fltPickOtherCity => 'Other city';

  @override
  String get fltPickTypeCity => 'City name';

  @override
  String get fltPickKeepDay => 'Keep the current day';

  @override
  String get fltTitle => 'Fleet';

  @override
  String get fltHomeTabNeeds => 'Needs you';

  @override
  String get fltHomeTabPaperwork => 'Paperwork';

  @override
  String get fltHomeSettings => 'Fleet settings';

  @override
  String get fltHomeNeedsSorted => 'Most money first';

  @override
  String get fltHomeNeedsAllClear => 'All caught up';

  @override
  String get fltHomeNeedsNothing => 'Nothing needs you right now.';

  @override
  String get fltHomeNeedsBankError =>
      'The bank could not be read just now, so deposits are not in this list. They are in Payments, under Bank, once it loads.';

  @override
  String fltHomeNeedsShowAll(int count) {
    return 'Show all $count';
  }

  @override
  String get fltHomeNeedsDetails => 'See details';

  @override
  String fltHomeRemovedTitle(String amount, String name) {
    return 'The bank took back $amount that had paid $name';
  }

  @override
  String fltHomeRemovedSub(String day) {
    return 'Paid on $day. Keep the payment or undo it.';
  }

  @override
  String get fltHomeRemovedAction => 'Decide';

  @override
  String fltHomeClaimTitle(String name) {
    return '$name sent a payment screenshot';
  }

  @override
  String fltHomeClaimTitleAmount(String name, String amount) {
    return '$name sent a payment screenshot · $amount';
  }

  @override
  String get fltHomeClaimMatch =>
      'A deposit of the same amount came in. Give it to them.';

  @override
  String get fltHomeClaimLook => 'It needs you to look at it.';

  @override
  String get fltHomeClaimAction => 'Look at it';

  @override
  String fltHomeDepositTitle(String amount, String name) {
    return '$amount came in from $name';
  }

  @override
  String get fltHomeDepositSub => 'No driver pays from this name yet.';

  @override
  String fltHomeDepositSubDay(String day) {
    return '$day · No driver pays from this name yet.';
  }

  @override
  String get fltHomeDepositAction => 'Pay a driver';

  @override
  String fltHomeLateTitle(String name, String amount) {
    return '$name · Owed now: $amount';
  }

  @override
  String fltHomeLateSub(String late, String plate) {
    return 'Late: $late · $plate';
  }

  @override
  String fltHomeLateSubNoPlate(String late) {
    return 'Late: $late · No plate now';
  }

  @override
  String fltHomeLateSubLeft(String late, String plate) {
    return 'Late: $late · $plate · Left the company';
  }

  @override
  String fltHomeLateSubNoPlateLeft(String late) {
    return 'Late: $late · No plate now · Left the company';
  }

  @override
  String get fltHomeOpenDriver => 'Open driver';

  @override
  String fltHomeIdleTitle(String plate) {
    return 'Plate $plate has no driver';
  }

  @override
  String get fltHomeIdleNever => 'No driver has had it yet.';

  @override
  String fltHomeIdleDays(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days idle',
      one: '1 day idle',
    );
    return '$_temp0';
  }

  @override
  String fltHomeIdleMissed(int days, String amount) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days idle',
      one: '1 day idle',
    );
    return '$_temp0 · Plate fees missed, about $amount';
  }

  @override
  String get fltHomeIdleAction => 'Open the plate';

  @override
  String fltHomePaperDiamondSoon(String plate, String day) {
    return 'Diamond runs out · $plate · $day';
  }

  @override
  String fltHomePaperDiamondPast(String plate, String day) {
    return 'Diamond ran out · $plate · $day';
  }

  @override
  String fltHomePaperRegistrationSoon(String plate, String day) {
    return 'Registration runs out · $plate · $day';
  }

  @override
  String fltHomePaperRegistrationPast(String plate, String day) {
    return 'Registration ran out · $plate · $day';
  }

  @override
  String fltHomePaperLeft(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days left',
      one: '1 day left',
      zero: 'Runs out today',
    );
    return '$_temp0';
  }

  @override
  String fltHomePaperAgo(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: '$days days since it ran out',
      one: '1 day since it ran out',
    );
    return '$_temp0';
  }

  @override
  String fltHomePaperDriver(String name) {
    return 'Driver: $name';
  }

  @override
  String get fltHomePaperNoDriver => 'No driver';

  @override
  String get fltHomePaperAction => 'Update the date';

  @override
  String fltHomeMissingTitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count paperwork dates are missing',
      one: '1 paperwork date is missing',
    );
    return '$_temp0';
  }

  @override
  String get fltHomeMissingSub =>
      'Add the diamond and registration dates so you are warned in time.';

  @override
  String get fltHomeMissingAction => 'See which';

  @override
  String get fltHomeSubtitle => 'Payments, drivers, plates and bank';

  @override
  String get fltTabPayments => 'Payments';

  @override
  String get fltTabDrivers => 'Drivers';

  @override
  String get fltTabPlates => 'Plates';

  @override
  String get fltTabBank => 'Bank';

  @override
  String get fltTabSettings => 'Settings';

  @override
  String get fltCancel => 'Cancel';

  @override
  String get fltClose => 'Close';

  @override
  String get fltClear => 'Clear';

  @override
  String get fltRetry => 'Try again';

  @override
  String get fltSaved => 'Saved.';

  @override
  String get fltShowMore => 'Show more';

  @override
  String get fltYes => 'Yes';

  @override
  String get fltNo => 'No';

  @override
  String get fltRemove => 'Remove';

  @override
  String get fltEditDetails => 'Edit details';

  @override
  String get fltLoadFailed =>
      'Fleet could not be loaded. Check your connection and try again.';

  @override
  String get fltErrOffline =>
      'No connection. Check your internet and try again.';

  @override
  String get fltErrUnknown => 'Something went wrong. Try again.';

  @override
  String get fltRefusalOff => 'Fleet is not switched on for this business.';

  @override
  String get fltRefusalAdminOnly => 'Only a Fleet admin can do this.';

  @override
  String get fltRefusalNotFound => 'That record was not found.';

  @override
  String get fltRefusalCarTaken =>
      'This plate already has a driver. Get it back first.';

  @override
  String get fltRefusalBadInput => 'Some details are missing or not valid.';

  @override
  String get fltRefusalNoAmount => 'Enter an amount.';

  @override
  String get fltRefusalAlreadyUndone => 'That payment was already undone.';

  @override
  String get fltRefusalNotOpen => 'Only an open bill can be waived.';

  @override
  String get fltRefusalReasonRequired => 'Say why.';

  @override
  String get fltRefusalImportLocked =>
      'A payment brought in from the spreadsheet cannot be undone here.';

  @override
  String get fltRefusalFriendOverlap =>
      'Another friend already has this car on those days.';

  @override
  String get fltRefusalNoteEmpty => 'Write a note or attach a file.';

  @override
  String get fltRefusalNoteVoided => 'That note was already removed.';

  @override
  String get fltRefusalBadFile =>
      'A file is not allowed (images or PDF, up to 10 MB).';

  @override
  String get fltRefusalDepositUsed =>
      'That deposit was already used for another payment.';

  @override
  String get fltRefusalNoBank =>
      'Connect the business\'s bank first (Profile, Bank for Zelle checks).';

  @override
  String get fltRefusalBadPhone => 'Enter a phone number with its area code.';

  @override
  String get fltRefusalWhatsappOff =>
      'WhatsApp to drivers is off for this driver (Fleet settings).';

  @override
  String get fltRefusalNothingOwed => 'This driver owes nothing right now.';

  @override
  String get fltRefusalNoPhone =>
      'This driver has no WhatsApp number. Add one in Edit details.';

  @override
  String get fltRefusalDriverLeft => 'This driver has left.';

  @override
  String get fltRefusalNotDriver =>
      'This phone number is not on a driver of this business.';

  @override
  String get fltRefusalClaimImage =>
      'This picture cannot be used. Choose a JPG or PNG screenshot, up to 6 MB.';

  @override
  String get fltRefusalClaimAmount => 'Enter the amount you sent.';

  @override
  String get fltRefusalClaimTooMany =>
      'You have reported several payments today. Call the office if something is wrong.';

  @override
  String get fltRefusalStaffOnly =>
      'This staff account is not allowed to manage Fleet.';

  @override
  String get fltPeriodWeek => 'Week';

  @override
  String get fltPeriodMonth => 'Month';

  @override
  String get fltPeriodPrevious => 'Previous period';

  @override
  String get fltPeriodNext => 'Next period';

  @override
  String fltPeriodTotals(String paid, String billed) {
    return 'Paid $paid of $billed billed';
  }

  @override
  String get fltSearchDrivers => 'Search name, phone or plate';

  @override
  String get fltViewActive => 'Active';

  @override
  String get fltViewLeft => 'Left';

  @override
  String get fltViewEveryone => 'Everyone';

  @override
  String get fltStateOwes => 'Owes';

  @override
  String get fltStatePart => 'Part paid';

  @override
  String get fltStatePaid => 'Paid in full';

  @override
  String get fltChipLate => 'Late';

  @override
  String get fltChipOwes => 'Owes';

  @override
  String get fltChipCredit => 'Credit';

  @override
  String get fltChipNoPlate => 'No plate';

  @override
  String get fltChipNoFee => 'No plate fee';

  @override
  String get fltSortBy => 'Sort by';

  @override
  String get fltSortName => 'Name A-Z';

  @override
  String get fltSortOwed => 'Most owed first';

  @override
  String get fltSortPaid => 'Most paid first';

  @override
  String get fltNoDriverMatches =>
      'No driver matches. Change the search or the filters.';

  @override
  String get fltNoDriversYet => 'No drivers yet.';

  @override
  String get fltNoDriverInList => 'No driver in this list.';

  @override
  String fltBilledAmount(String amount) {
    return 'Billed $amount';
  }

  @override
  String fltLateAmount(String amount) {
    return 'Late $amount';
  }

  @override
  String fltCreditAmount(String amount) {
    return 'Credit $amount';
  }

  @override
  String get fltTileCollected => 'Collected this month';

  @override
  String get fltTileNothingBilled => 'Nothing billed yet';

  @override
  String get fltTileOwed => 'Owed now';

  @override
  String fltTileDriversOwe(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count drivers owe',
      one: '1 driver owes',
    );
    return '$_temp0';
  }

  @override
  String get fltTileLate => 'Late drivers';

  @override
  String fltTilePastDue(String amount) {
    return '$amount past due';
  }

  @override
  String get fltTileNobodyLate => 'Nobody is late';

  @override
  String get fltDriver => 'Driver';

  @override
  String get fltAddDriver => 'Add driver';

  @override
  String get fltEditDriver => 'Edit driver';

  @override
  String get fltSaveDriver => 'Save driver';

  @override
  String get fltStatusActive => 'Active';

  @override
  String get fltStatusLeft => 'Left';

  @override
  String get fltFieldFullName => 'Full name';

  @override
  String get fltFieldPhone => 'Phone';

  @override
  String get fltFieldTlc => 'TLC license';

  @override
  String get fltFieldStreet => 'Street address';

  @override
  String get fltFieldCity => 'City';

  @override
  String get fltFieldState => 'State';

  @override
  String get fltFieldZip => 'ZIP code';

  @override
  String get fltFieldNotes => 'Notes';

  @override
  String get fltFieldNote => 'Note';

  @override
  String get fltFactJoined => 'Joined';

  @override
  String get fltFactWithCompany => 'With the company';

  @override
  String get fltFactPlate => 'Current plate';

  @override
  String get fltFactOwed => 'Owed now';

  @override
  String get fltFactLate => 'Late';

  @override
  String get fltFactCredit => 'Credit';

  @override
  String get fltFactNextDue => 'Next due';

  @override
  String fltTenureYears(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count years',
      one: '1 year',
    );
    return '$_temp0';
  }

  @override
  String fltTenureMonths(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count months',
      one: '1 month',
    );
    return '$_temp0';
  }

  @override
  String fltTenureDays(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count days',
      one: '1 day',
    );
    return '$_temp0';
  }

  @override
  String get fltRecordPayment => 'Record a payment';

  @override
  String get fltRecordPaymentAction => 'Record payment';

  @override
  String get fltAddCharge => 'Add a charge';

  @override
  String get fltAddChargeAction => 'Add charge';

  @override
  String get fltSendReminder => 'Send WhatsApp reminder';

  @override
  String get fltReminderSent => 'The WhatsApp reminder was sent.';

  @override
  String get fltPlateCardTitle => 'Plate';

  @override
  String fltPlateSince(String day, String rent, String due) {
    return 'Since $day · $rent · due $due';
  }

  @override
  String get fltNoPlateNow => 'No plate right now.';

  @override
  String get fltGivePlate => 'Give a plate';

  @override
  String get fltGivePlateAction => 'Give the plate';

  @override
  String get fltPlateReturned => 'Plate returned';

  @override
  String get fltPlateReturnedAction => 'Plate returned';

  @override
  String get fltNoFreePlates =>
      'Every plate has a driver. Add a plate first, or get one back.';

  @override
  String get fltFieldPlate => 'Plate';

  @override
  String get fltFieldStartDay => 'Starts on';

  @override
  String get fltFieldRent => 'Rent (\$)';

  @override
  String get fltFieldReturnedOn => 'Returned on';

  @override
  String get fltPeriodMonthly => 'Monthly';

  @override
  String get fltPeriodWeekly => 'Weekly';

  @override
  String get fltFieldDueDay => 'Due day of the month';

  @override
  String get fltFieldDueWeekday => 'Due weekday';

  @override
  String get fltWeekdayMon => 'Monday';

  @override
  String get fltWeekdayTue => 'Tuesday';

  @override
  String get fltWeekdayWed => 'Wednesday';

  @override
  String get fltWeekdayThu => 'Thursday';

  @override
  String get fltWeekdayFri => 'Friday';

  @override
  String get fltWeekdaySat => 'Saturday';

  @override
  String get fltWeekdaySun => 'Sunday';

  @override
  String fltRentPerMonth(String amount) {
    return '$amount a month';
  }

  @override
  String fltRentPerWeek(String amount) {
    return '$amount a week';
  }

  @override
  String get fltReturnRuleFull =>
      'A plate returned mid-period is billed the full period.';

  @override
  String get fltReturnRuleDays =>
      'A plate returned mid-period is billed for the days used.';

  @override
  String get fltFieldAmount => 'Amount (\$)';

  @override
  String get fltFieldPaidOn => 'Paid on';

  @override
  String get fltFieldWhatFor => 'What for';

  @override
  String get fltFieldDueOn => 'Due on';

  @override
  String get fltMethodZelle => 'Zelle';

  @override
  String get fltMethodCash => 'Cash';

  @override
  String get fltMethodOther => 'Other';

  @override
  String get fltMethodImport => 'Spreadsheet';

  @override
  String get fltPaymentHint =>
      'It is spread over their oldest bills first; any extra becomes credit.';

  @override
  String get fltPaymentRecorded => 'Payment recorded';

  @override
  String get fltPaymentSpread =>
      'It was spread over their open bills, oldest first.';

  @override
  String fltPaymentWentToCredit(String amount) {
    return '$amount was more than they owed and went to their credit, which pays their next bill.';
  }

  @override
  String get fltTrackRecord => 'Track record';

  @override
  String get fltTrackRecordEmpty => 'Nothing yet.';

  @override
  String fltEntryJoined(String plate) {
    return 'Joined with plate $plate';
  }

  @override
  String fltEntryCarGiven(String plate, String rent) {
    return 'Plate $plate given, $rent';
  }

  @override
  String fltEntryCarReturned(String plate) {
    return 'Plate $plate returned';
  }

  @override
  String fltEntryRentChange(String from, String to) {
    return 'Rent changed from $from to $to';
  }

  @override
  String fltEntryLeftBack(String day) {
    return 'Came back after leaving on $day';
  }

  @override
  String fltEntryLicense(String license) {
    return 'Old TLC license $license';
  }

  @override
  String fltEntryFriend(String name, String plate, String from, String to) {
    return '$name drove plate $plate, $from to $to';
  }

  @override
  String fltEntryLateFee(String label, String amount) {
    return 'Late fee: $label, $amount';
  }

  @override
  String fltEntryCharge(String label, String amount) {
    return 'Charge: $label, $amount';
  }

  @override
  String fltEntryWaived(String label, String amount, String reason) {
    return 'Waived: $label, $amount ($reason)';
  }

  @override
  String fltEntryNote(String text) {
    return 'Note: $text';
  }

  @override
  String get fltNotesTitle => 'Office notes';

  @override
  String get fltAddNote => 'Add a note';

  @override
  String get fltSaveNote => 'Save note';

  @override
  String get fltNotesEmpty => 'No notes yet.';

  @override
  String get fltNoteNoFilesHint =>
      'Files can be added from the website. Here, notes are text only.';

  @override
  String fltNoteFilesOnly(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count files',
      one: '1 file',
    );
    return '$_temp0';
  }

  @override
  String get fltNoteRemoved => 'removed';

  @override
  String get fltRemoveNoteTitle => 'Remove this note?';

  @override
  String get fltRemoveNoteMessage =>
      'It stays visible, greyed out. Notes are never deleted.';

  @override
  String get fltFriendsTitle => 'Friends who drove';

  @override
  String get fltFriendsEmpty => 'No friend drove this driver’s car.';

  @override
  String get fltAddFriend => 'Add a friend who drove';

  @override
  String get fltSaveFriend => 'Save friend';

  @override
  String get fltFieldFromDay => 'From';

  @override
  String get fltFieldToDay => 'To';

  @override
  String get fltRemoveFriendTitle => 'Remove this friend?';

  @override
  String get fltRemoveFriendMessage =>
      'The days stay on record, marked removed.';

  @override
  String get fltBillsTitle => 'Bills';

  @override
  String get fltBillsOpen => 'Open';

  @override
  String get fltBillsPaid => 'Paid';

  @override
  String get fltBillsWaived => 'Waived';

  @override
  String get fltBillsAll => 'All';

  @override
  String get fltNoBillsYet => 'No bills yet.';

  @override
  String get fltNoBillInList => 'No bill in this list.';

  @override
  String fltBillDue(String day) {
    return 'Due $day';
  }

  @override
  String fltBillPaidAmount(String amount) {
    return 'Paid $amount';
  }

  @override
  String get fltBillPaid => 'Paid';

  @override
  String get fltBillLate => 'Late';

  @override
  String get fltBillOpen => 'Open';

  @override
  String get fltBillWaived => 'Waived';

  @override
  String get fltBillVoid => 'Void';

  @override
  String get fltWaiveTitle => 'Waive this bill';

  @override
  String get fltWaiveAction => 'Waive';

  @override
  String get fltFieldReason => 'Reason';

  @override
  String get fltWaiveHint =>
      'The driver no longer owes it. The reason stays in the track record.';

  @override
  String get fltPaymentsTitle => 'Payments';

  @override
  String get fltNoPaymentsYet => 'No payments yet.';

  @override
  String get fltNoPaymentInList => 'No payment in this list.';

  @override
  String fltPaymentToCredit(String amount) {
    return '$amount to credit';
  }

  @override
  String get fltPaymentUndoneChip => 'Undone';

  @override
  String get fltUndoAction => 'Undo';

  @override
  String get fltUndoPaymentTitle => 'Undo this payment?';

  @override
  String fltUndoPaymentMessage(String amount) {
    return 'Undo this $amount payment? The bills it paid open again and any credit it created is taken back.';
  }

  @override
  String get fltPaymentUndone => 'The payment was undone.';

  @override
  String get fltAddPlate => 'Add plate';

  @override
  String get fltEditPlate => 'Edit plate';

  @override
  String get fltSavePlate => 'Save plate';

  @override
  String get fltPlate => 'Plate';

  @override
  String get fltPlatesMode => 'Plates';

  @override
  String get fltPaperworkMode => 'Paperwork';

  @override
  String get fltSearchPlates => 'Search plate, company or driver';

  @override
  String get fltCarsAll => 'All';

  @override
  String get fltCarsWithDriver => 'With a driver';

  @override
  String get fltCarsFree => 'Free';

  @override
  String get fltNoPlatesYet => 'No plates yet.';

  @override
  String get fltNoPlateMatches => 'No plate matches.';

  @override
  String get fltNoDriverNow => 'No driver';

  @override
  String get fltRegistrationShort => 'Registration';

  @override
  String get fltDiamondShort => 'Diamond';

  @override
  String get fltRegistrationExpires => 'Registration expires';

  @override
  String get fltDiamondExpires => 'Diamond expires';

  @override
  String get fltExpiryExpired => 'Expired';

  @override
  String get fltExpirySoon => 'Due in 60 days';

  @override
  String get fltExpiryMissing => 'Missing';

  @override
  String get fltExpiryOk => 'OK';

  @override
  String get fltFieldCompany => 'Company';

  @override
  String get fltFieldCarOnPlate => 'Car on this plate';

  @override
  String get fltFieldVin => 'VIN';

  @override
  String get fltFieldInsurer => 'Insurer';

  @override
  String get fltFieldPolicy => 'Policy number';

  @override
  String get fltFieldPremium => 'Monthly premium (\$)';

  @override
  String get fltFieldInsuranceDueDay => 'Insurance due day';

  @override
  String get fltFieldInsurancePaidBy => 'Insurance paid by';

  @override
  String get fltFieldAutopay => 'Insurance on autopay';

  @override
  String get fltAutopayOn => 'Insurance is on autopay';

  @override
  String get fltFieldOwnership => 'Who owns the car';

  @override
  String get fltOwnerCompany => 'The company';

  @override
  String get fltOwnerDriver => 'The driver';

  @override
  String get fltCarChangedTitle => 'You changed the car on this plate';

  @override
  String get fltCarMoved => 'The plate moved to another car';

  @override
  String get fltCarMovedSince => 'Since (leave empty for today)';

  @override
  String get fltCarTypo => 'Same car: I am fixing a mistake';

  @override
  String get fltCarMovedHint =>
      'When the plate moves, the car it was on stays in the plate’s history.';

  @override
  String get fltCarChangeAsk =>
      'Say whether the plate moved to another car or you are fixing a mistake.';

  @override
  String get fltCarsOnPlate => 'Cars on this plate';

  @override
  String get fltCarNow => 'now';

  @override
  String fltCarUntil(String day) {
    return 'until $day';
  }

  @override
  String get fltWhoHadIt => 'Who had it when';

  @override
  String get fltNobodyHadIt => 'Nobody had this plate yet.';

  @override
  String fltFriendDrove(String name, String from, String to) {
    return '$name drove it, $from to $to';
  }

  @override
  String get fltBankTitle => 'Zelle from the bank';

  @override
  String get fltCheckBankNow => 'Check bank now';

  @override
  String get fltBankNotConnected =>
      'Connect the business’s bank (Profile, Bank for Zelle checks) and Zelle deposits pay drivers’ bills by themselves.';

  @override
  String get fltBankGeneric => 'Bank';

  @override
  String get fltBankAutoNote =>
      'Deposits from known drivers pay their bills by themselves.';

  @override
  String fltBankLastCheck(String day) {
    return 'Last pay-day check: $day';
  }

  @override
  String get fltBankTooSlow =>
      'The bank details took too long to load. Try again.';

  @override
  String get fltBankChecked =>
      'Bank checked. New deposits from known drivers are now paid.';

  @override
  String get fltBankLimitReached =>
      'This month’s bank-check limit is reached: Laawol reads what the bank already sent.';

  @override
  String get fltBankRemovedTitle => 'The bank took back a deposit';

  @override
  String get fltBankRemovedHint =>
      'The payment is still recorded. Look at the bank account: if the money is not there, undo the payment. If it is there, keep it.';

  @override
  String get fltAdminDecides => 'A Fleet admin decides.';

  @override
  String get fltKeepPayment => 'Keep it';

  @override
  String get fltKeepPaymentTitle => 'Keep this payment?';

  @override
  String get fltKeepPaymentMessage =>
      'Do this only when the money is in the bank account.';

  @override
  String get fltPaymentKept => 'Payment kept.';

  @override
  String get fltBankWaitingTitle => 'Deposits waiting for a driver';

  @override
  String get fltBankNoneWaiting => 'No deposit is waiting for a driver.';

  @override
  String get fltBankPending => 'pending at the bank';

  @override
  String get fltDriverWhoSent => 'Driver who sent it';

  @override
  String get fltPayThisDriver => 'Pay this driver';

  @override
  String get fltPickDriverFirst => 'Pick the driver who sent it.';

  @override
  String get fltPayWithDepositTitle => 'Pay with this deposit?';

  @override
  String fltPayWithDepositMessage(String name) {
    return 'Pay $name’s bills with this deposit? Their next deposits from the same sender are paid by themselves.';
  }

  @override
  String get fltWaitingUndone =>
      'This deposit\'s payment was undone. It will not pay anyone by itself: pick the driver.';

  @override
  String get fltWaitingDuplicate =>
      'This may be a Zelle already used, sent again by the bank. Pay it only if the driver really sent it twice.';

  @override
  String get fltWaitingNotZelle =>
      'This deposit is not a Zelle (cash, a check, a card payout or a transfer). Pick the driver only if it is a driver’s payment.';

  @override
  String get fltWaitingDriverLeft =>
      'This sender paid for a driver who left. Pick who this payment is for.';

  @override
  String get fltWaitingOwnTransfer =>
      'This is a transfer from a bank account, not a Zelle from a person. Use it for a driver only if they really paid this way.';

  @override
  String get fltWaitingUnknown =>
      'Laawol does not know this sender yet: pick the driver once and it is remembered.';

  @override
  String get fltSettingsTitle => 'Fleet settings';

  @override
  String get fltSettingLateFee => 'Late fee (\$, 0 for none)';

  @override
  String get fltSettingLateFeeDay =>
      'Late fee applies on day of the month (1-28)';

  @override
  String get fltSettingFirstMonth =>
      'First month the late fee applies (YYYY-MM)';

  @override
  String get fltSettingReturnRule => 'When a plate is returned mid-period';

  @override
  String get fltRuleFull => 'Bill the full period';

  @override
  String get fltRuleDays => 'Bill the days used';

  @override
  String get fltSettingZelleName => 'Zelle name shown to drivers';

  @override
  String get fltSettingZelleHandle => 'Zelle email or phone shown to drivers';

  @override
  String get fltSettingDriversSeeOnly => 'Drivers see only this business';

  @override
  String get fltSettingDriversSeeOnlyHint =>
      'On: a Fleet driver sees this business’s pages and services on Laawol, and no other business.';

  @override
  String get fltSaveSettings => 'Save settings';

  @override
  String get fltSettingsSaveTitle => 'Save the Fleet settings?';

  @override
  String get fltSettingsSaveMessage =>
      'The late fee and the plate-returned rule apply to bills from now on.';

  @override
  String get fltImportOnWebsite =>
      'Importing a spreadsheet is done on the website, not on the phone.';

  @override
  String get fltWaTitle => 'WhatsApp to drivers';

  @override
  String get fltWaIntro =>
      'Drivers get a receipt each time a payment is recorded, and a reminder 2 days before rent is due, on the due day, 3 days after if still unpaid, then every week.';

  @override
  String get fltWaStateOff => 'Off: no message is sent to drivers.';

  @override
  String get fltWaStateOn => 'On: drivers get receipts and reminders.';

  @override
  String fltWaStateSome(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'On for $count chosen drivers only.',
      one: 'On for 1 chosen driver only.',
    );
    return '$_temp0';
  }

  @override
  String get fltWaTestFirst => 'Send yourself a test first, then turn it on.';

  @override
  String get fltWaAllDrivers => 'All with a phone';

  @override
  String get fltWaChosenDrivers => 'Chosen drivers';

  @override
  String get fltWaAddDriver => 'Add a driver';

  @override
  String get fltWaNoMoreDrivers => 'No other active driver has a phone number.';

  @override
  String get fltWaSaveWho => 'Save who gets messages';

  @override
  String get fltWaTestPhone => 'Phone for a test message';

  @override
  String get fltWaSendTest => 'Send a test';

  @override
  String get fltWaTestSent =>
      'Two test messages were sent: a receipt and a reminder. Check WhatsApp on that phone.';

  @override
  String get fltWaTestFailed =>
      'The test could not be sent. If these messages are new, Meta may still be reviewing them: try again later.';

  @override
  String get fltWaTurnOn => 'Turn on';

  @override
  String get fltWaTurnOff => 'Turn off';

  @override
  String get fltWaTurnOnTitle => 'Turn on WhatsApp to drivers?';

  @override
  String get fltWaTurnOffTitle => 'Turn off WhatsApp to drivers?';

  @override
  String fltWaTurnOnAll(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'From now on the $count active drivers with a phone get a receipt for each payment and reminders before and after rent is due.',
      one:
          'From now on the 1 active driver with a phone gets a receipt for each payment and reminders before and after rent is due.',
    );
    return '$_temp0';
  }

  @override
  String fltWaTurnOnSome(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'Only $count chosen drivers get messages. No other driver gets one.',
      one: 'Only 1 chosen driver gets messages. No other driver gets one.',
    );
    return '$_temp0';
  }

  @override
  String get fltWaTurnOffMessage => 'No more receipts or reminders are sent.';

  @override
  String get fltScheduleTitle => 'Pay-day bank checks';

  @override
  String get fltScheduleIntro =>
      'The bank tells Laawol about new deposits a few times a day for free. On pay days you can have Laawol ask more often, so payments show up within minutes. Each ask is a paid bank check.';

  @override
  String get fltScheduleEvery => 'How often on pay days';

  @override
  String get fltScheduleOff => 'Off: only when the bank updates';

  @override
  String get fltScheduleEveryHour => 'Every hour';

  @override
  String fltScheduleEveryMinutes(int minutes) {
    return 'Every $minutes minutes';
  }

  @override
  String get fltScheduleFrom => 'From';

  @override
  String get fltScheduleUntil => 'Until';

  @override
  String get fltSchedulePayDays => 'Pay days (day of the month)';

  @override
  String get fltScheduleMondays => 'Also every Monday (weekly drivers)';

  @override
  String fltScheduleQuote(int count, String amount) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          'About $count checks a month, about $amount a month. Added to your Laawol bill.',
      one:
          'About 1 check a month, about $amount a month. Added to your Laawol bill.',
    );
    return '$_temp0';
  }

  @override
  String get fltScheduleNoCost =>
      'No extra cost: deposits pay drivers when the bank updates, a few times a day.';

  @override
  String get fltScheduleSave => 'Save the schedule';

  @override
  String get fltScheduleSaveTitle => 'Save the schedule?';

  @override
  String fltScheduleSaveOn(int minutes, int count, String amount) {
    return 'Check the bank every $minutes minutes on pay days? About $count checks a month, about $amount a month on your Laawol bill.';
  }

  @override
  String get fltScheduleSaveOff =>
      'Turn the pay-day bank checks off? Deposits still pay drivers when the bank updates on its own, at no cost.';

  @override
  String get fltRefusalClaimClosed => 'This report is already closed.';

  @override
  String get fltRefusalClaimNoDriver =>
      'This report has no driver yet. Wait for the sender to say who it is for, or close it.';

  @override
  String get fltRefusalDepositNotWaiting =>
      'That deposit is no longer waiting. Refresh and try again.';

  @override
  String get fltRefusalBadName =>
      'That name cannot be used. Type the person\'s full name as the bank shows it.';

  @override
  String get fltRefusalZelleMissing =>
      'Add the Zelle email or phone in Fleet settings first.';

  @override
  String get fltRefusalCarOverlap =>
      'This plate was with another driver until that day. Pick a later start day.';

  @override
  String get fltRefusalAlreadyReturned => 'This plate was already returned.';

  @override
  String get fltRefusalDriverHasPlate =>
      'This driver still has a plate. Get it back first, or ask a Fleet admin to use Driver has left.';

  @override
  String get fltRefusalWitnessRequired =>
      'Add the witness\'s full name, phone, relationship, address and ID.';

  @override
  String get fltRefusalWitnessSame =>
      'The witness cannot be the driver. Enter another person\'s phone number.';

  @override
  String get fltWitness => 'Witness';

  @override
  String get fltWitnessHint =>
      'The person who came with the driver. Check their ID and write down what it says.';

  @override
  String get fltWitnessName => 'Witness\'s full name';

  @override
  String get fltWitnessPhone => 'Witness\'s phone';

  @override
  String get fltWitnessRelation => 'How the witness knows the driver';

  @override
  String get fltWitnessChoose => 'Choose';

  @override
  String get fltWitnessRelFamily => 'Family member';

  @override
  String get fltWitnessRelFriend => 'Friend';

  @override
  String get fltWitnessRelCoworker => 'Co-worker';

  @override
  String get fltWitnessRelOther => 'Other';

  @override
  String get fltWitnessIdType => 'Kind of ID shown';

  @override
  String get fltWitnessIdDriverLicense => 'Driver\'s license';

  @override
  String get fltWitnessIdStateId => 'State ID';

  @override
  String get fltWitnessIdPassport => 'Passport';

  @override
  String get fltWitnessIdTlc => 'TLC license';

  @override
  String get fltWitnessIdOther => 'Other ID';

  @override
  String get fltWitnessIdNumber => 'ID number';

  @override
  String get fltWitnessPhotoHint =>
      'After saving, add a photo of the witness\'s ID under Office notes.';

  @override
  String get fltWitnessNone => 'No witness on file';

  @override
  String get fltWitnessAdd => 'Add the witness';

  @override
  String get fltWitnessMissingName => 'Enter the witness\'s full name.';

  @override
  String get fltWitnessMissingPhone =>
      'Enter the witness\'s phone number with its area code.';

  @override
  String get fltWitnessMissingRelation =>
      'Choose how the witness knows the driver.';

  @override
  String get fltWitnessMissingAddress =>
      'Enter the witness\'s street, city and state.';

  @override
  String get fltWitnessMissingIdType =>
      'Choose the kind of ID the witness showed.';

  @override
  String get fltWitnessMissingIdNumber =>
      'Enter the number on the witness\'s ID.';

  @override
  String get fltWaitingSharedPayer =>
      'This person pays for more than one driver. Pick the driver.';

  @override
  String get fltClaimsTitle => 'Reported by drivers, waiting for the bank';

  @override
  String get fltClaimsHint =>
      'A driver sent a payment screenshot on WhatsApp. Nobody is marked paid from a picture: the deposit in the bank is the proof.';

  @override
  String get fltClaimsEmpty => 'No payment reported by a driver is waiting.';

  @override
  String get fltClaimsLoadFailed =>
      'The reported payments could not be loaded. Try again in a moment.';

  @override
  String get fltClaimViewPhoto => 'View photo';

  @override
  String get fltClaimNoPhoto => 'No photo';

  @override
  String get fltClaimPhotoGone => 'Photo not available';

  @override
  String get fltClaimPhotoTitle => 'Payment screenshot';

  @override
  String get fltClaimTheirs => 'This deposit is theirs';

  @override
  String get fltClaimPickDeposit => 'Pick the deposit that is theirs.';

  @override
  String get fltClaimNoDeposits => 'No deposit is waiting';

  @override
  String get fltClaimDifferentAmount =>
      'This deposit is for a different amount. The bank’s amount is what is recorded.';

  @override
  String get fltClaimSameAmount => 'Same amount';

  @override
  String get fltClaimGiveDeposit => 'Give this deposit';

  @override
  String get fltClaimGiveTitle => 'Give this deposit?';

  @override
  String fltClaimGiveMessage(String amount, String sender, String who) {
    return 'Give this $amount deposit from $sender to $who? It pays their bills, and their next deposits from the same sender are paid by themselves.';
  }

  @override
  String get fltClaimUnknownSender => 'an unknown sender';

  @override
  String get fltClaimCloseTitle => 'Close this report?';

  @override
  String fltClaimCloseMessage(String who) {
    return 'Close this report from $who? The bill stays unpaid and nothing is recorded.';
  }

  @override
  String get fltClaimClosed => 'Report closed.';

  @override
  String get fltClaimAskingDriver =>
      'Waiting for the sender to say which driver this payment is for.';

  @override
  String get fltClaimAskingAmount =>
      'Waiting for the driver to type the amount.';

  @override
  String get fltClaimAskingName =>
      'Waiting for the driver to say the name on the account they paid from.';

  @override
  String get fltClaimNoDeposit2Days =>
      'The deposit has not shown in the bank after 2 days. The driver was told.';

  @override
  String get fltClaimWaitingBank =>
      'Waiting for the deposit to show in the bank.';

  @override
  String get fltClaimWrongRecipient =>
      'The payment went to someone other than this business. Look at the photo.';

  @override
  String get fltClaimDepositTaken =>
      'The deposit it matches was already used for another payment.';

  @override
  String get fltClaimTooOld => 'The screenshot is more than 10 days old.';

  @override
  String get fltClaimNotADriver =>
      'This phone is not one of your drivers. Find out who the payment is for.';

  @override
  String get fltClaimTwoClaims =>
      'Two claims point to the same deposit. Pick who it belongs to.';

  @override
  String get fltClaimNeedsPerson => 'A person needs to look at this claim.';

  @override
  String get fltPayerNamesTitle => 'Names this driver pays from';

  @override
  String get fltPayerNamesHint =>
      'A Zelle from one of these names pays this driver by itself.';

  @override
  String get fltPayerNamesTwoWords =>
      'Type the full name as the bank shows it, at least two words.';

  @override
  String get fltPayerNamesEmpty =>
      'No name yet. It is remembered the first time a deposit is matched to this driver.';

  @override
  String get fltPayerNameRemove => 'Remove this name';

  @override
  String get fltPayerNameField => 'Name on the Zelle account';

  @override
  String get fltPayerNameAdd => 'Add name';

  @override
  String get fltPayerNameDuplicate => 'That name is already on the list.';

  @override
  String get fltPayerNameTypeFirst => 'Type a name first.';

  @override
  String get fltPayerNameRemoveTitle => 'Remove this name?';

  @override
  String fltPayerNameRemoveMessage(String driver, String name) {
    return 'Stop paying $driver automatically from $name? Deposits from this name will wait for the office again.';
  }

  @override
  String get fltPlateFeeChange => 'Change plate fee';

  @override
  String get fltPlateFeeSave => 'Save plate fee';

  @override
  String get fltPlateFeeAmountMonth => 'New plate fee a month (\$)';

  @override
  String get fltPlateFeeAmountWeek => 'New plate fee a week (\$)';

  @override
  String get fltPlateFeeDueMonth => 'Due day of the month, optional (1–28)';

  @override
  String get fltPlateFeeDueWeek =>
      'Due weekday, optional (1 = Monday … 7 = Sunday)';

  @override
  String fltPlateFeeApplies(String day) {
    return 'Applies from $day. Bills already made are not changed.';
  }

  @override
  String get fltPlateFeeNothingChanged => 'Nothing was changed.';

  @override
  String get fltPlateFeeConfirmTitle => 'Change the plate fee?';

  @override
  String fltPlateFeeConfirmBoth(
    String name,
    String plate,
    String amount,
    String dueDay,
    String day,
  ) {
    return 'Change $name’s plate fee for $plate to $amount, due day $dueDay? It applies from $day. Bills already made are not changed.';
  }

  @override
  String fltPlateFeeConfirmFee(
    String name,
    String plate,
    String amount,
    String day,
  ) {
    return 'Change $name’s plate fee for $plate to $amount? It applies from $day. Bills already made are not changed.';
  }

  @override
  String fltPlateFeeConfirmDue(
    String name,
    String plate,
    String dueDay,
    String day,
  ) {
    return 'Change the due day of $name’s plate fee for $plate to $dueDay? It applies from $day. Bills already made are not changed.';
  }

  @override
  String get fltDriverLeft => 'Driver has left';

  @override
  String get fltDriverLeftOn => 'Left on';

  @override
  String get fltDriverLeftHintPlate =>
      'The plate comes back on this date and bills stop.';

  @override
  String get fltDriverLeftHintNoPlate => 'Bills stop on this date.';

  @override
  String get fltDriverLeftDone =>
      'The driver is marked as left. Their plate came back and their bills stopped.';

  @override
  String fltDriverLeftConfirmPlate(String name, String day, String plate) {
    return 'Mark $name as having left on $day? Plate $plate comes back on that date and bills stop.';
  }

  @override
  String fltDriverLeftConfirmNoPlate(String name, String day) {
    return 'Mark $name as having left on $day? Bills stop.';
  }

  @override
  String get fltFeeOwedMarker => '+ fee owed';

  @override
  String get fltFeeOwedHint => 'A late fee or charge is still owed this month';

  @override
  String fltTilePlateFeesPaid(int percent, String paid, String billed) {
    return '$percent% of this month’s plate fees paid ($paid of $billed)';
  }

  @override
  String get fltPaperworkScopeDriver => 'Plates with a driver';

  @override
  String get fltPaperworkScopeAll => 'Every plate';

  @override
  String fltRefusalBadNameNamed(String name) {
    return '\"$name\" cannot be used. Type the person\'s full name as the bank shows it.';
  }

  @override
  String get fltClaimNoAmount =>
      'The driver did not give a readable amount. Look at the photo.';

  @override
  String get fltClaimNoDeposit =>
      'No deposit has shown in the bank after 2 days.';

  @override
  String get fltClaimPaymentUndone =>
      'The payment made from this report was undone. Pick the right deposit or close it.';

  @override
  String get fltClaimPhotoDeleted => 'This photo was deleted after 12 months.';

  @override
  String get pcsErrPiecesTooMany => 'A package can have at most 60 pieces.';

  @override
  String get pcsErrKindInvalid =>
      'Say what each piece is: a barrel, a box, or something else.';

  @override
  String get pcsErrDescriptionRequired => 'Say what each box or item is.';

  @override
  String get pcsErrDescriptionTooLong =>
      'Keep each piece\'s description to 120 characters.';

  @override
  String get pcsErrSizeInvalid =>
      'Enter a piece\'s length, width and height in inches, or leave all three empty.';

  @override
  String get pcsErrPriceInvalid =>
      'Enter each piece\'s price in dollars, zero or more.';

  @override
  String get pcsErrPriceRequired => 'Enter a price for every piece.';

  @override
  String get pcsErrPackagePriceRequired =>
      'Enter the package\'s price: more than \$0.';

  @override
  String get pcsErrCountInvalid =>
      'Choose how many pieces go in: from 1 to the number the package has.';

  @override
  String get pcsErrLineHasParts =>
      'Other parts of this package are still listed. Remove them first.';

  @override
  String get pcsGoingIn => 'Pieces going in';

  @override
  String get extCarSearchHint => 'Search make, model, VIN, stock number…';

  @override
  String get extStatusAll => 'All statuses';

  @override
  String get extStatusDraft => 'Draft';

  @override
  String get extCarsNoMatch => 'No listings match your search.';

  @override
  String extBulkSelected(int n) {
    return '$n selected';
  }

  @override
  String get extBulkApply => 'Apply';

  @override
  String get extBulkClear => 'Clear selection';

  @override
  String get extBulkSetStatus => 'Change status to';

  @override
  String extBulkDone(int n) {
    return '$n listings updated.';
  }

  @override
  String get extBulkFailed =>
      'We could not change those listings. Check your connection, or ask the owner for access, then try again.';

  @override
  String extCarSelect(Object title) {
    return 'Select $title';
  }

  @override
  String get extFinancingNote => 'Financing note';

  @override
  String get extFinancingNoteHint => 'e.g. Financing available';

  @override
  String get extImageLinkTitle => 'Add a photo by link';

  @override
  String get extImageLinkHint => 'https://…';

  @override
  String get extImageLinkAdd => 'Add link';

  @override
  String get extImageLinkInvalid =>
      'Paste a web address that starts with https://';

  @override
  String extImageLinkFull(int max) {
    return 'This listing already has the most photos it can hold ($max).';
  }

  @override
  String get extPurchaseSearchHint => 'Search car, buyer, phone, status…';

  @override
  String get extQuickNeedsAction => 'Needs action';

  @override
  String get extQuickPaidHolds => 'Paid holds';

  @override
  String get extPurchaseNoMatch => 'No records match your search.';

  @override
  String get extTransportSearchHint =>
      'Search customer, vehicle, phone or reference';

  @override
  String get extTransportNoMatch => 'No accepted jobs match your search.';

  @override
  String get extContactPhone => 'Contact phone';

  @override
  String get extTransportDate => 'Transport date';

  @override
  String get extCreditFilterOnCredit => 'On credit';

  @override
  String get extCreditGroupNone => 'Oldest due first';

  @override
  String get extCreditGroupCustomer => 'By customer';

  @override
  String get extCreditGroupCollector => 'By collector';

  @override
  String get extCreditGroupStore => 'By store';

  @override
  String get extCreditOverdueOnly => 'Overdue only';

  @override
  String get extCreditSearchHint => 'Customer name or phone';

  @override
  String get extCreditNoMatch => 'No credit matches this filter.';

  @override
  String get extHistoryRangeCustom => 'Custom';

  @override
  String get extHistoryRangeFrom => 'From';

  @override
  String get extHistoryRangeTo => 'To';

  @override
  String get extHistoryRangePickFrom => 'Choose the first day';

  @override
  String get extHistoryRangePickTo => 'Choose the last day';

  @override
  String get extHistoryRangeBackwards =>
      'The last day is before the first day. Change one of them.';

  @override
  String extHistoryRangeTooLong(int max) {
    return 'That is more than $max days. Choose a shorter period.';
  }

  @override
  String extHistoryRangeLabel(Object from, Object to) {
    return '$from to $to';
  }

  @override
  String get extHistoryNoComparisonRange => 'No sales in the period before';

  @override
  String extHistoryVsPreviousRange(Object change) {
    return '$change vs the period before';
  }

  @override
  String get extGrowthTitle => 'Growth';

  @override
  String get extGrowthSubtitle =>
      'Your plan and the AI advisor\'s recommendations.';

  @override
  String get extGrowthFreeTitle => 'Free';

  @override
  String get extGrowthFreeBody =>
      'Listings, destinations, barrels, purchases, parking, transport, people and support.';

  @override
  String get extGrowthProTitle => 'Pro';

  @override
  String get extGrowthProBody =>
      'The AI advisor, deeper analytics and lower platform fees as you grow.';

  @override
  String get extGrowthCurrentPlan => 'Current plan';

  @override
  String get extGrowthActive => 'Active';

  @override
  String get extGrowthUpgrade => 'Upgrade to Pro';

  @override
  String get extGrowthUpgradeOwnerOnly =>
      'Only the business owner can change the plan.';

  @override
  String get extGrowthCheckoutOpened =>
      'The payment page is open in your browser.';

  @override
  String get extGrowthOpenFailed => 'We could not open the payment page.';

  @override
  String get extGrowthAdvisorTitle => 'Business AI advisor';

  @override
  String get extGrowthAdvisorOn =>
      'Generate new recommendations from your latest business data.';

  @override
  String get extGrowthAdvisorOff =>
      'Available on the Pro plan. It spots pricing, listing and response problems and how to fix them.';

  @override
  String get extGrowthGenerate => 'Generate insights';

  @override
  String get extGrowthGenerating => 'Generating… this can take a minute.';

  @override
  String get extGrowthGenerated => 'New recommendations are ready.';

  @override
  String get extGrowthNoInsights => 'No recommendations yet.';

  @override
  String get extGrowthNoInsightsPro =>
      'Generate your first set of recommendations.';

  @override
  String get extGrowthNoInsightsFree => 'Upgrade to Pro to unlock the advisor.';

  @override
  String get extGrowthFinding => 'Finding';

  @override
  String get extGrowthAction => 'Recommended action';

  @override
  String get extGrowthCardFallbackTitle => 'Recommendation';

  @override
  String get extGrowthSevCritical => 'Critical';

  @override
  String get extGrowthSevHigh => 'High';

  @override
  String get extGrowthSevMedium => 'Medium';

  @override
  String get extGrowthSevLow => 'Low';

  @override
  String get extGrowthSevUnknown => 'Unknown';

  @override
  String get extGrowthLoadFailed =>
      'We could not load your plan and recommendations.';

  @override
  String get extGrowthErrCheckoutOwner =>
      'Only the business owner can start a subscription.';

  @override
  String get extGrowthErrCheckoutSetup =>
      'Pro cannot be bought yet. Please try again later.';

  @override
  String get extGrowthErrAdvisorPro => 'The AI advisor needs the Pro plan.';

  @override
  String get extGrowthErrNoAccess =>
      'You do not have access to the growth tools.';

  @override
  String get extGrowthErrGeneric =>
      'That did not work. Check your connection and try again.';

  @override
  String pcsGoingOf(int going, int total) {
    return '$going of $total';
  }

  @override
  String get pcsHowMany => 'How many';

  @override
  String get pcsHowManyTitle => 'How many pieces like this one?';

  @override
  String pcsHowManyUpTo(int max) {
    return 'From 1 to $max';
  }

  @override
  String pcsHowManyPrints(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Prints $count labels',
      one: 'Prints 1 label',
    );
    return '$_temp0';
  }

  @override
  String pcsPieceNumbers(int first, int last) {
    return '$first–$last';
  }

  @override
  String get pcsPriceFor => 'What this price is for';

  @override
  String get pcsEachPiece => 'Each piece';

  @override
  String pcsAllTogether(int count) {
    return 'All $count together';
  }

  @override
  String pcsRowSumEach(int count, String each, String total) {
    return '$count × $each = $total';
  }

  @override
  String pcsShareEach(String price) {
    return '$price each';
  }

  @override
  String pcsShareSplit(int high, String highPrice, int low, String lowPrice) {
    return '$high at $highPrice, $low at $lowPrice';
  }

  @override
  String get pcsFewer => 'Fewer pieces';

  @override
  String get pcsMore => 'More pieces';

  @override
  String get pltWhichLot => 'Which lot?';

  @override
  String get pltLotRequired => 'Choose which lot the car is parked in.';

  @override
  String pltOptionFree(String name, int free) {
    return '$name · $free free';
  }

  @override
  String pltOptionFull(String name) {
    return '$name · full';
  }

  @override
  String get pltLotLabel => 'Lot';

  @override
  String pltLotOfCar(String name) {
    return 'Lot: $name';
  }

  @override
  String get pltStripAll => 'All lots';

  @override
  String get pltStripLabel => 'Parking lots';

  @override
  String get pltStripClosed => 'Closed';

  @override
  String get pltStripFull => 'Full';

  @override
  String pltStripCars(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count cars',
      one: '1 car',
    );
    return '$_temp0';
  }

  @override
  String pltStripFree(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count spaces free',
      one: '1 space free',
    );
    return '$_temp0';
  }

  @override
  String pltStripOwed(String amount) {
    return 'Owed $amount';
  }

  @override
  String get pltMoveTitle => 'Move to another lot';

  @override
  String get pltMoveHint => 'Nobody is messaged and the bill does not change.';

  @override
  String get pltMoveButton => 'Move car';

  @override
  String pltMoved(String name) {
    return 'Moved to $name.';
  }

  @override
  String get pltMoveSame => 'The car is already in that lot.';

  @override
  String get pltMoveFailed => 'The car could not be moved. Try again.';

  @override
  String get pltRefusalNameRequired => 'Give the lot a name.';

  @override
  String get pltRefusalNameTaken => 'Another lot already has that name.';

  @override
  String get pltRefusalSpacesInvalid =>
      'Enter how many spaces the lot has, zero or more.';

  @override
  String get pltRefusalBlockedInvalid =>
      'Blocked spaces must be zero or more, and no more than the lot has.';

  @override
  String get pltRefusalNotFound =>
      'That lot was not found. Refresh and try again.';

  @override
  String get pltRefusalClosed => 'That lot is closed. Choose another lot.';

  @override
  String get pltRefusalFull => 'That lot is full. Choose another lot.';

  @override
  String get pltRefusalHasCars =>
      'There are still cars in that lot. Move them to another lot first.';

  @override
  String get pltRefusalLastOpen =>
      'A business that parks cars needs at least one open lot.';

  @override
  String get pltRefusalLimit => 'That is the most lots a business can have.';

  @override
  String get pltSettingsTitle => 'Parking lots';

  @override
  String get pltSettingsRowSubtitle => 'Name, spaces and address of each lot';

  @override
  String get pltSettingsHint =>
      'Where your cars stand. Prices are the same in every lot; each lot has its own spaces.';

  @override
  String get pltAddLot => 'Add a lot';

  @override
  String get pltEditLot => 'Edit lot';

  @override
  String get pltLotName => 'Lot name';

  @override
  String get pltSpaces => 'Spaces';

  @override
  String get pltBlockedSpaces => 'Blocked spaces';

  @override
  String get pltAddressOptional => 'Street address (optional)';

  @override
  String get pltCity => 'City';

  @override
  String get pltState => 'State';

  @override
  String get pltAddressHint =>
      'Leave the address empty when the lot is at your business’s parking address. Customers see the lot’s name and address on their receipt.';

  @override
  String get pltOpenToggle => 'Open: cars can be parked here';

  @override
  String get pltSaveLot => 'Save lot';

  @override
  String get pltSaved => 'Saved.';

  @override
  String get pltSaveFailed => 'The lot could not be saved. Try again.';

  @override
  String get pltBookingSaveFailed => 'That could not be saved. Try again.';

  @override
  String get pltLoadFailed => 'The lots could not be loaded.';

  @override
  String get pltOwnerOnly =>
      'Only the business owner can change the parking lots.';

  @override
  String pltSpacesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count spaces',
      one: '1 space',
    );
    return '$_temp0';
  }

  @override
  String pltSpacesBlocked(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count blocked',
      one: '1 blocked',
    );
    return '$_temp0';
  }

  @override
  String get pltAtBusinessAddress => 'At the business’s parking address';

  @override
  String get pltBookingsGoTo => 'Online bookings go to';

  @override
  String get pltBookingsHint =>
      'When that lot is full, a booking goes to the next lot with room.';

  @override
  String pcsPreviewGoing(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces → this container',
      one: '1 piece → this container',
    );
    return '$_temp0';
  }

  @override
  String pcsPreviewStaying(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces stay waiting',
      one: '1 piece stays waiting',
    );
    return '$_temp0';
  }

  @override
  String get pcsSplitNote =>
      'No message is sent now. Each part gets its own departed and ready-for-pickup messages. Print new labels for the pieces that stay.';

  @override
  String get pcsPrintPartsTitle => 'Print labels for the pieces that stay?';

  @override
  String pcsPrintPartsMessage(int count, String codes) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$codes stay on the waiting list under new codes, so their old labels are wrong. Print new ones now.',
      one:
          '$codes stays on the waiting list under a new code, so its old labels are wrong. Print new ones now.',
    );
    return '$_temp0';
  }

  @override
  String get pcsPrintPartsConfirm => 'Print labels';

  @override
  String pcsPartLabelsSubtitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Labels for the $count parts that stay waiting',
      one: 'Labels for the part that stays waiting',
    );
    return '$_temp0';
  }

  @override
  String pcsGroupNote(int parts, String code) {
    return 'Paid and owed are for the whole package ($parts parts). Payments are kept on $code.';
  }

  @override
  String get pcsPartPriceHint =>
      'This part\'s own price. A changed total is spread evenly over its pieces.';

  @override
  String pcsPartOf(int index, String code) {
    return 'Part $index of $code';
  }

  @override
  String get pcsTrackingPieces => 'Pieces';

  @override
  String get pcsTrackingParts => 'Parts of this package';

  @override
  String get pcsTrackingPartsHint =>
      'Some pieces may travel on a later container.';

  @override
  String get pcsTrackingMoney => 'Price and payments';

  @override
  String get pcsTrackingPrice => 'Final price';

  @override
  String get pcsTrackingPaid => 'Paid';

  @override
  String get pcsTrackingBalance => 'Still owed';

  @override
  String get prqSendPackage => 'Send a package';

  @override
  String get prqSendPackageSubtitle => 'Barrels, boxes, suitcases and more';

  @override
  String get prqMyRequests => 'My requests';

  @override
  String get prqMyRequestsSubtitle => 'Estimates and answers from businesses';

  @override
  String get prqSignInTitle => 'Sign in to see your requests';

  @override
  String get prqSignInHint =>
      'Requests sent with your account are kept here. For a request sent without signing in, use the link we sent you on WhatsApp.';

  @override
  String get prqSignIn => 'Sign in';

  @override
  String get prqRetry => 'Try again';

  @override
  String get prqCouldNotLoad =>
      'Couldn\'t load. Check your connection and try again.';

  @override
  String get prqStepCountry => 'Where is it going?';

  @override
  String get prqPickCountry => 'Choose a country';

  @override
  String get prqSearchCountry => 'Search a country';

  @override
  String get prqStepBusiness => 'Who takes it?';

  @override
  String get prqNoBusinesses =>
      'No business takes requests for this country yet.';

  @override
  String get prqNoOptions => 'No business takes package requests right now.';

  @override
  String prqBusinessStopped(String name) {
    return '$name is not taking requests right now.';
  }

  @override
  String prqBarrelPrice(String price) {
    return '$price per barrel';
  }

  @override
  String get prqBarrelOnEstimate => 'Barrels priced on estimate';

  @override
  String get prqStepHandoff => 'How does it get to them?';

  @override
  String get prqBringIn => 'Bring it in';

  @override
  String get prqBringInNote => 'I drop it off at the business';

  @override
  String get prqCollect => 'Collect from me';

  @override
  String get prqCollectNote => 'The business picks it up';

  @override
  String get prqBizBringIn => 'Customer drops it off';

  @override
  String get prqBizCollect => 'Pickup from the customer';

  @override
  String get prqUnavailableNote => 'Not offered by this business';

  @override
  String get prqDropOffAt => 'Drop-off location';

  @override
  String get prqPlannedDay => 'Day you plan to come';

  @override
  String get prqPickDay => 'Choose a day';

  @override
  String prqHoursOn(String from, String to) {
    return 'Open $from – $to that day. Come any time in those hours.';
  }

  @override
  String get prqClosedThatDay => 'Closed that day. Pick another day.';

  @override
  String get prqPlanNote => 'This is a plan, not an appointment.';

  @override
  String get prqPickupAddress => 'Pickup address';

  @override
  String get prqPickupDay => 'Preferred day';

  @override
  String get prqPickupWindow => 'Time of day';

  @override
  String get prqWindowMorning => 'Morning';

  @override
  String get prqWindowAfternoon => 'Afternoon';

  @override
  String get prqWindowEvening => 'Evening';

  @override
  String get prqPickupNote => 'Note for the driver (optional)';

  @override
  String prqCollectAreas(String areas) {
    return 'Picks up in: $areas';
  }

  @override
  String get prqCollectTimeNote =>
      'The business sets the real time and any pickup fee in its estimate.';

  @override
  String get prqSender => 'You (sender)';

  @override
  String get prqSenderName => 'Your name';

  @override
  String get prqSenderPhone => 'Your WhatsApp number';

  @override
  String get prqSenderPhoneHint => 'You get the estimate here in the app.';

  @override
  String get prqReceiver => 'Receiver';

  @override
  String get prqReceiverName => 'Receiver’s name';

  @override
  String get prqReceiverPhone => 'Receiver’s phone';

  @override
  String get prqPieces => 'What are you sending?';

  @override
  String get prqPiecesFromCustomer => 'What the customer is sending';

  @override
  String prqPieceN(int n) {
    return 'Piece $n';
  }

  @override
  String get prqKindBarrel => 'Barrel';

  @override
  String get prqKindBox => 'Box';

  @override
  String get prqKindOther => 'Other';

  @override
  String get prqWhatIsIt => 'What is it?';

  @override
  String get prqWhatIsItHint => 'e.g. TV, suitcase, box of clothes';

  @override
  String get prqBarrelInside => 'What’s inside (optional)';

  @override
  String get prqAddPhoto => 'Add photo';

  @override
  String prqPhotosCount(int count, int max) {
    return 'Photos: $count of $max';
  }

  @override
  String get prqTakePhoto => 'Take a photo';

  @override
  String get prqChoosePhoto => 'Choose from photos';

  @override
  String get prqPhotoFailed => 'Couldn\'t upload. Tap to retry.';

  @override
  String get prqPhotoTooLarge => 'That photo is too large. Try another one.';

  @override
  String get prqPhotoNotImage =>
      'Only photos can be added (JPEG, PNG or WebP).';

  @override
  String get prqRemovePhoto => 'Remove photo';

  @override
  String get prqRemovePiece => 'Remove piece';

  @override
  String get prqAddPiece => '+ Add another piece';

  @override
  String get prqEstimateNoteBring =>
      'The business sends you an estimate on WhatsApp before anything is decided.';

  @override
  String get prqEstimateNoteCollect =>
      'The business sends you an estimate on WhatsApp before anything is decided.';

  @override
  String get prqSendRequest => 'Send request';

  @override
  String get prqSending => 'Sending…';

  @override
  String get prqWaitPhotos => 'Wait for the photos to finish uploading.';

  @override
  String get prqFixErrors => 'Check the highlighted fields.';

  @override
  String get prqSentTitle => 'Request sent';

  @override
  String get prqSentCode => 'Your request code';

  @override
  String prqSentTo(String business) {
    return 'Sent to $business';
  }

  @override
  String get prqNextSteps => 'What happens next';

  @override
  String prqNext1(String business) {
    return '$business looks at your pieces and sends an estimate here in the app.';
  }

  @override
  String get prqNext1Ready =>
      'Your estimate is ready already: open it to see the prices.';

  @override
  String get prqNext2 => 'Open the estimate and tap Confirm if it suits you.';

  @override
  String get prqNext3Bring => 'Bring your items on the day you planned.';

  @override
  String get prqNext3Collect => 'The business collects your items.';

  @override
  String get prqPayAtHandover =>
      'Nothing to pay now. You pay the business when you hand over your items; the final price is set when they are weighed.';

  @override
  String get prqNext3Arrange =>
      'The business contacts you to arrange the hand-over.';

  @override
  String get prqSentPlanArrange =>
      'The business will contact you to arrange the hand-over.';

  @override
  String get prqSentPiecesHeading => 'Your packages';

  @override
  String prqSentPlanBring(String when, String where) {
    return 'You bring it $when to $where.';
  }

  @override
  String prqSentPlanPickup(String business, String when, String where) {
    return '$business picks it up $when at $where.';
  }

  @override
  String get prqSeeRequest => 'See my request';

  @override
  String get prqMineEmptyTitle => 'No requests yet';

  @override
  String get prqMineEmptyHint =>
      'Send a package to get an estimate from a business.';

  @override
  String get prqNewRequest => 'New request';

  @override
  String get prqStatusNew => 'Waiting for estimate';

  @override
  String get prqStatusEstimateSent => 'Estimate ready';

  @override
  String get prqStatusConfirmed => 'Confirmed';

  @override
  String get prqStatusReceived => 'Received';

  @override
  String get prqStatusDeclined => 'Declined';

  @override
  String get prqStatusYouDeclined => 'You said no';

  @override
  String get prqStatusCustomerDeclined => 'Customer said no';

  @override
  String get prqStatusCancelled => 'Cancelled';

  @override
  String get prqStatusExpired => 'Expired';

  @override
  String prqDetailTitle(String code) {
    return 'Request $code';
  }

  @override
  String prqStateWaiting(String business) {
    return '$business is preparing your estimate.';
  }

  @override
  String get prqStateWaitingHint => 'You get it here in the app.';

  @override
  String get prqStateAwaiting => 'Your estimate is ready';

  @override
  String get prqStateAwaitingHint =>
      'Confirm it if it suits you. Nothing is paid now.';

  @override
  String get prqStateConfirmed => 'You confirmed this estimate';

  @override
  String prqStateConfirmedByPhone(String business) {
    return 'Confirmed by phone with $business';
  }

  @override
  String get prqPriceDropped =>
      'The price went down since you confirmed. Nothing else to do.';

  @override
  String prqStateReceived(String business) {
    return '$business received your pieces';
  }

  @override
  String prqTrackingCode(String code) {
    return 'Tracking code $code';
  }

  @override
  String get prqTrack => 'Track it';

  @override
  String prqStateDeclined(String business) {
    return '$business declined this request';
  }

  @override
  String prqStateCancelled(String business) {
    return '$business cancelled this request';
  }

  @override
  String prqReason(String reason) {
    return 'Reason: $reason';
  }

  @override
  String get prqStateCustomerDeclined => 'You said no to this estimate';

  @override
  String get prqStateExpired => 'This request expired';

  @override
  String get prqStateExpiredHint =>
      'Send a new request if you still need to ship.';

  @override
  String get prqChangedBanner =>
      'This estimate changed — see the new one below.';

  @override
  String prqAnswerBy(String date) {
    return 'Answer by $date';
  }

  @override
  String get prqConfirm => 'Confirm';

  @override
  String get prqNoThanks => 'No thanks';

  @override
  String get prqNoThanksTitle => 'Say no to this estimate?';

  @override
  String get prqNoThanksMessage =>
      'The business is told. You can say why (optional).';

  @override
  String get prqReasonOptional => 'Reason (optional)';

  @override
  String get prqConfirmedDone => 'Estimate confirmed.';

  @override
  String get prqAlreadyConfirmed => 'You had already confirmed this estimate.';

  @override
  String get prqDeclinedDone => 'Done. The business is told.';

  @override
  String get prqTotal => 'Total';

  @override
  String get prqPickupFee => 'Pickup fee';

  @override
  String get prqPriceToCome => 'Price to come';

  @override
  String get prqWhereWhen => 'Where and when';

  @override
  String get prqBringTo => 'Bring it to';

  @override
  String prqPlannedFor(String day) {
    return 'Planned for $day';
  }

  @override
  String get prqPickupAt => 'Pickup at';

  @override
  String prqDayWindow(String day, String window) {
    return '$day, $window';
  }

  @override
  String prqCallBusiness(String business) {
    return 'Call $business';
  }

  @override
  String get prqBusinessNote => 'Note from the business';

  @override
  String get prqPayAtDropOff =>
      'Nothing to pay now. You pay the business when you hand over your items; the final price is set when they are weighed.';

  @override
  String get prqPayAtPickup =>
      'Nothing to pay now. You pay the business when you hand over your items; the final price is set when they are weighed.';

  @override
  String get prqNotBinding =>
      'The final price is set when the business sees your pieces.';

  @override
  String prqToReceiver(String name, String country) {
    return 'To $name · $country';
  }

  @override
  String prqBarrelsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count barrels',
      one: '1 barrel',
    );
    return '$_temp0';
  }

  @override
  String prqBoxesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count boxes',
      one: '1 box',
    );
    return '$_temp0';
  }

  @override
  String prqOthersCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count other items',
      one: '1 other item',
    );
    return '$_temp0';
  }

  @override
  String prqPiecesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces',
      one: '1 piece',
    );
    return '$_temp0';
  }

  @override
  String get prqRequestsTitle => 'Requests';

  @override
  String prqEntryCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count open requests',
      one: '1 open request',
      zero: 'No open requests',
    );
    return '$_temp0';
  }

  @override
  String get prqEntryHint => 'Customers ask, you send the estimate';

  @override
  String prqChipNeedsEstimate(int count) {
    return 'Needs estimate · $count';
  }

  @override
  String prqChipWaitingCustomer(int count) {
    return 'Waiting for customer · $count';
  }

  @override
  String get prqEmptyNeedsEstimate => 'Nothing to estimate';

  @override
  String get prqEmptyWaiting => 'No estimate waiting for an answer';

  @override
  String get prqEmptyHint => 'Requests customers send you appear here.';

  @override
  String prqBringsItOn(String day) {
    return 'Brings it $day';
  }

  @override
  String prqCollectOn(String day, String window) {
    return 'Collect $day, $window';
  }

  @override
  String get prqNoDay => 'No day given';

  @override
  String prqLockedBy(String name) {
    return '$name is writing the estimate';
  }

  @override
  String get prqAgreedByPhone => 'Customer agreed by phone';

  @override
  String get prqAgreedByPhoneTitle => 'Customer agreed by phone?';

  @override
  String prqAgreedByPhoneMessage(int version, String total) {
    return 'This confirms estimate version $version ($total) for the customer. History records that you did it.';
  }

  @override
  String get prqAgreedDone => 'Confirmed for the customer.';

  @override
  String get prqNotReachable => 'Customer not reachable on WhatsApp';

  @override
  String prqSentOn(String date) {
    return 'Sent $date';
  }

  @override
  String prqEstimateTotal(String total) {
    return 'Estimate $total';
  }

  @override
  String get prqSettings => 'Request settings';

  @override
  String get prqCustomer => 'Customer';

  @override
  String get prqEstimateTitle => 'Estimate';

  @override
  String get prqLockMine =>
      'You are writing this estimate. Others see it as locked.';

  @override
  String prqLockOther(String name, String time) {
    return '$name is writing the estimate until $time. You can read it.';
  }

  @override
  String prqLockLapsed(String name) {
    return '$name stopped writing. You can take over.';
  }

  @override
  String get prqTakeOver => 'Take over';

  @override
  String get prqLockLost => 'Someone else took over this estimate.';

  @override
  String get prqStaleBanner => 'This request changed while you were editing.';

  @override
  String get prqRefresh => 'Refresh';

  @override
  String get prqPriceField => 'Price (\$)';

  @override
  String get prqPriceRequired => 'Enter a price.';

  @override
  String get prqPriceInvalid => 'Enter an amount like 45 or 45.50.';

  @override
  String get prqPickupFeeField => 'Pickup fee (\$, optional)';

  @override
  String get prqPickupScheduleDay => 'Pickup day you will come';

  @override
  String get prqNoteToCustomer => 'Note to the customer (optional)';

  @override
  String get prqSendEstimate => 'Send estimate on WhatsApp';

  @override
  String get prqEstimateSentDone => 'Estimate sent.';

  @override
  String get prqEstimateReconfirm =>
      'Estimate sent. The total went up, so the customer must confirm again.';

  @override
  String get prqEstimatePriceDropped =>
      'Estimate sent. The total went down; the request stays confirmed.';

  @override
  String get prqDecline => 'Decline request';

  @override
  String get prqDeclineTitle => 'Decline this request?';

  @override
  String get prqDeclineMessage =>
      'The customer sees your reason on their request.';

  @override
  String get prqReasonLabel => 'Reason';

  @override
  String get prqDeclined => 'Request declined.';

  @override
  String prqPhotoOf(int n, int count) {
    return 'Photo $n of $count';
  }

  @override
  String get prqAutoEstimate => 'Barrel price sent automatically';

  @override
  String prqVersionBy(int version, String name) {
    return 'Version $version · $name';
  }

  @override
  String get prqClosed => 'This request is closed.';

  @override
  String get prqActSubmitted => 'Sent by the customer';

  @override
  String prqActEstimateSent(int version, String total) {
    return 'Estimate v$version sent · $total';
  }

  @override
  String get prqActConfirmedLink => 'Customer confirmed';

  @override
  String get prqActConfirmedPhone => 'Confirmed by phone';

  @override
  String get prqActConfirmedCard => 'Paid online by card';

  @override
  String get prqActCustomerDeclined => 'Customer said no';

  @override
  String get prqActDeclined => 'Declined';

  @override
  String get prqActCancelled => 'Cancelled';

  @override
  String get prqActExpired => 'Expired';

  @override
  String get prqActReceived => 'Received';

  @override
  String get prqActLockTakenOver => 'Took over the estimate';

  @override
  String get prqActReminderSent => 'Reminder sent';

  @override
  String get prqActOther => 'Updated';

  @override
  String prqExpectedTitle(int count) {
    return 'Expected · $count';
  }

  @override
  String prqInShopTitle(int count) {
    return 'In the shop · $count';
  }

  @override
  String get prqReceived => 'Received';

  @override
  String get prqPickedUpReceived => 'Picked up · Received';

  @override
  String get prqCancelRequest => 'Cancel request';

  @override
  String get prqCancelTitle => 'Cancel this request?';

  @override
  String get prqCancelMessage =>
      'The customer sees your reason on their request.';

  @override
  String get prqCancelledDone => 'Request cancelled.';

  @override
  String get prqPaidOnline => 'Paid online';

  @override
  String prqPlannedDayShort(String day) {
    return 'Planned $day';
  }

  @override
  String get prqReceiveTitle => 'Pieces received';

  @override
  String prqReceiveSubtitle(String code) {
    return '$code · confirm the final price of each piece';
  }

  @override
  String get prqFinalPrice => 'Final price (\$)';

  @override
  String prqLineTotal(String total) {
    return 'Total $total';
  }

  @override
  String get prqReceiveAndPrint => 'Received · print labels';

  @override
  String get prqSaving => 'Saving…';

  @override
  String prqReceivedDone(String code) {
    return 'Received. Tracking code $code.';
  }

  @override
  String prqAlreadyReceived(String code) {
    return 'Already received as $code.';
  }

  @override
  String prqPaidOnlineNote(String amount) {
    return 'Paid online by card: $amount. No payment to take.';
  }

  @override
  String get prqDescriptionField => 'Description';

  @override
  String get prqPayOnArrivalSwitch => 'Receiver pays on arrival';

  @override
  String get prqSettingsTitle => 'Package requests';

  @override
  String get prqAccept => 'Accept package requests';

  @override
  String get prqAcceptNote =>
      'Customers can send you requests from the website and the app.';

  @override
  String get prqLinkTitle => 'Your request link';

  @override
  String get prqLinkNone => 'Save once to get your link.';

  @override
  String get prqCopy => 'Copy';

  @override
  String get prqCopied => 'Link copied.';

  @override
  String get prqShare => 'Share';

  @override
  String get prqShowQr => 'QR code';

  @override
  String get prqQrHint =>
      'Print it for your counter. It opens your request form.';

  @override
  String get prqSlugField => 'Link name';

  @override
  String get prqSlugHint =>
      'Lowercase letters, numbers and dashes. You can change it once.';

  @override
  String get prqSlugLocked => 'The link name was already changed once.';

  @override
  String get prqHoursTitle => 'Opening hours';

  @override
  String get prqHoursHint =>
      'Customers bring pieces in these hours. A location with no open day is not offered for drop-off.';

  @override
  String get prqHeadquarters => 'Main address';

  @override
  String get prqDayClosed => 'Closed';

  @override
  String prqHoursRange(String from, String to) {
    return '$from – $to';
  }

  @override
  String get prqPickupSettingsTitle => 'We pick up';

  @override
  String get prqPickupSettingsNote =>
      'Offer “Collect from me” to customers in the areas you cover.';

  @override
  String get prqAreas => 'Areas you cover';

  @override
  String get prqAreasHint => 'e.g. Bronx, Harlem, Newark';

  @override
  String get prqSaved => 'Settings saved.';

  @override
  String get prqOwnerOnly => 'Only the owner can change these settings.';

  @override
  String get prqErrBusinessNotFound =>
      'This request link doesn’t match any business.';

  @override
  String get prqErrBusinessUnavailable =>
      'This business can’t take requests right now.';

  @override
  String get prqErrRequestsOff => 'This business stopped taking requests.';

  @override
  String get prqErrDestinationUnavailable =>
      'This business no longer ships to that country.';

  @override
  String get prqErrBringInUnavailable =>
      'This business no longer offers drop-off.';

  @override
  String get prqErrCollectUnavailable =>
      'This business no longer offers pickup.';

  @override
  String get prqErrHandoff => 'Choose Bring it in or Collect from me.';

  @override
  String get prqErrLocation => 'Choose a drop-off location.';

  @override
  String get prqErrPlannedDate =>
      'Choose a day between today and 60 days from now.';

  @override
  String get prqErrPlannedDayClosed => 'The business is closed that day.';

  @override
  String get prqErrPickupAddress => 'Enter the pickup address.';

  @override
  String get prqErrPickupDate =>
      'Choose a pickup day between today and 60 days from now.';

  @override
  String get prqErrPickupWindow => 'Choose morning, afternoon or evening.';

  @override
  String get prqErrSenderName => 'Enter your name.';

  @override
  String get prqErrSenderPhone =>
      'Enter your WhatsApp number with its country code.';

  @override
  String get prqErrReceiverName => 'Enter the receiver’s name.';

  @override
  String get prqErrReceiverPhone =>
      'Enter the receiver’s phone with its country code.';

  @override
  String get prqErrPiecesRequired => 'Add at least one piece.';

  @override
  String get prqErrTooManyPieces => '20 pieces at most per request.';

  @override
  String get prqErrPieceKind => 'Choose barrel, box or other for each piece.';

  @override
  String get prqErrPieceDescription => 'Tell us what it is.';

  @override
  String get prqErrTextTooLong => 'Some text is too long. Shorten it.';

  @override
  String get prqErrTooManyPhotos => '5 photos at most per piece.';

  @override
  String get prqErrPhotoInvalid =>
      'A photo couldn’t be used. Remove it and add it again.';

  @override
  String get prqErrRateLimited =>
      'Too many requests in a short time. Try again in an hour.';

  @override
  String get prqErrNotFound => 'This request can’t be found.';

  @override
  String get prqErrEstimateMissing => 'There is no estimate to confirm yet.';

  @override
  String get prqErrCardOrder =>
      'This order was paid by card. Cancel or refund it from its barrel order.';

  @override
  String get prqErrSlugInvalid =>
      'Use 3 to 40 lowercase letters, numbers or dashes.';

  @override
  String get prqErrSlugTaken => 'That link name is taken. Try another one.';

  @override
  String get prqErrHoursInvalid =>
      'Each open day needs a start time before its end time.';

  @override
  String get prqErrLocationUnknown =>
      'One of the locations no longer exists. Reload and try again.';

  @override
  String get prqErrPickupAreas => 'Say which areas you cover.';

  @override
  String get prqErrLocked => 'Someone else is writing this estimate.';

  @override
  String get prqErrPieceMissing => 'Every piece needs a price.';

  @override
  String get prqErrPieceUnknown => 'The pieces changed. Refresh and try again.';

  @override
  String get prqErrPickupFee => 'Enter a valid pickup fee.';

  @override
  String get prqErrPickupSchedule => 'Choose a valid pickup day.';

  @override
  String get prqErrReasonRequired => 'Give a reason.';

  @override
  String get prqErrOffline =>
      'You’re offline. Check your connection and try again.';

  @override
  String get prqErrAppCheck =>
      'This app couldn’t be verified. Try again in a moment.';

  @override
  String get prqErrPermission => 'You don’t have access to this.';

  @override
  String get prqErrGeneric => 'That didn’t work. Try again.';

  @override
  String get wpkErrPriceBelowPickupFee =>
      'The price can\'t be less than the pickup fee.';

  @override
  String wpkIncludesPickupFee(String amount) {
    return 'Includes the pickup fee: $amount';
  }

  @override
  String get wpkGroupLoading => 'Loading the whole package\'s balance…';

  @override
  String get lotBusinessOwner => 'Business owner';

  @override
  String get lotUnnamedPerson => 'Team member';

  @override
  String prqPickupNoteLine(String note) {
    return 'Note: $note';
  }

  @override
  String get invTrTitle => 'Transfers';

  @override
  String get invTrNew => 'New transfer';

  @override
  String get invTrNotifications => 'Store transfers';

  @override
  String get invTrSendToStore => 'Send to another store';

  @override
  String get invTrNeedsStores => 'Transfers need two or more stores.';

  @override
  String get invTrEntryHint => 'Send stock to another store';

  @override
  String invTrEntryCounts(int incoming, int review) {
    return 'Incoming $incoming · Review $review';
  }

  @override
  String get invTrTabOutgoing => 'Outgoing';

  @override
  String get invTrTabIncoming => 'Incoming';

  @override
  String get invTrTabInTransit => 'In transit';

  @override
  String get invTrTabReview => 'Review';

  @override
  String get invTrEmptyOutgoing => 'Nothing sent from here yet.';

  @override
  String get invTrEmptyIncoming => 'Nothing on its way here.';

  @override
  String get invTrEmptyInTransit => 'Nothing in transit.';

  @override
  String get invTrEmptyReview => 'Nothing to review.';

  @override
  String get invTrEmptyHint => 'Send stock to another store with New transfer.';

  @override
  String get invTrIncomingHint =>
      'Something arriving? It\'s under Incoming. Open it and tap Confirm received.';

  @override
  String get invTrLoadFailed => 'Transfers could not be loaded.';

  @override
  String get invTrNotAvailable => 'That transfer is not available.';

  @override
  String invTrItems(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items',
      one: '1 item',
    );
    return '$_temp0';
  }

  @override
  String invTrProducts(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count products',
      one: '1 product',
    );
    return '$_temp0';
  }

  @override
  String get invTrNotSent => 'not sent · nothing reserved yet';

  @override
  String invTrSentOnBy(String date, String name) {
    return 'sent $date by $name';
  }

  @override
  String invTrReceivedOf(int received, int sent) {
    return '$received of $sent received';
  }

  @override
  String invTrMissingN(int count) {
    return '$count missing';
  }

  @override
  String invTrOnBy(String date, String name) {
    return '$date by $name';
  }

  @override
  String invTrCancelledOnBy(String date, String name) {
    return 'cancelled $date by $name';
  }

  @override
  String get invTrStateDraft => 'Draft';

  @override
  String get invTrStateInTransit => 'In transit';

  @override
  String invTrStateLate(int days) {
    return 'In transit $days days';
  }

  @override
  String get invTrStateReview => 'Needs review';

  @override
  String get invTrStateReceived => 'Received';

  @override
  String get invTrStateSettled => 'Settled';

  @override
  String get invTrStateCancelled => 'Cancelled';

  @override
  String get invTrResultComplete => 'Complete';

  @override
  String invTrResultDisputed(int count) {
    return '$count missing · disputed';
  }

  @override
  String invTrResultReturned(int count, String store) {
    return '$count returned to $store';
  }

  @override
  String invTrResultWrittenOff(int count, String reason) {
    return '$count written off · $reason';
  }

  @override
  String get invTrReasonLost => 'Lost in transit';

  @override
  String get invTrReasonDamaged => 'Damaged';

  @override
  String get invTrReasonStolen => 'Stolen';

  @override
  String get invTrReasonOther => 'Other';

  @override
  String invTrEvDraftCreated(String name) {
    return 'Draft started by $name';
  }

  @override
  String invTrEvSent(String name, String items) {
    return 'Sent by $name ($items)';
  }

  @override
  String invTrEvCancelled(String name, String items, String store) {
    return 'Cancelled by $name: $items back in $store';
  }

  @override
  String invTrEvDiscarded(String name) {
    return 'Draft discarded by $name';
  }

  @override
  String invTrEvReceivedAll(String name, int count) {
    return '$name confirmed all $count received';
  }

  @override
  String invTrEvReceivedShort(String name, int received, int missing) {
    return '$name confirmed $received received, $missing missing';
  }

  @override
  String invTrEvReturned(String name, int count, String product, String store) {
    return '$name returned $count of $product to $store';
  }

  @override
  String invTrEvWrittenOff(
    String name,
    int count,
    String product,
    String reason,
  ) {
    return '$name wrote off $count of $product: $reason';
  }

  @override
  String get invTrNoTimeline => 'Nothing recorded yet.';

  @override
  String get invTrTrackRecord => 'Track record';

  @override
  String invTrSummaryInTransit(String amount) {
    return 'In transit $amount';
  }

  @override
  String invTrSummaryDisputed(String amount) {
    return 'Disputed $amount';
  }

  @override
  String get invTrMoveInstant => 'Instant transfer';

  @override
  String get invTrMoveSent => 'Sent in a transfer';

  @override
  String get invTrMoveReceived => 'Received from a transfer';

  @override
  String get invTrMoveCancelled => 'Transfer cancelled';

  @override
  String get invTrMoveReturned => 'Returned from a transfer';

  @override
  String get invTrMoveWrittenOff => 'Written off in a transfer';

  @override
  String get invTrChooseStore => 'Choose a store';

  @override
  String get invTrAddProductHint => 'Add a product by name';

  @override
  String get invTrScanTooltip => 'Scan a tag';

  @override
  String get invTrScanTitle => 'Scan a product tag';

  @override
  String invTrInStore(int count, String store) {
    return '$count in $store';
  }

  @override
  String invTrOnlyInStore(int count, String store) {
    return 'Only $count in $store';
  }

  @override
  String invTrNoneInStore(String product, String store) {
    return '$product: none in $store.';
  }

  @override
  String get invTrAllOfThem =>
      'That\'s all of them. You can\'t send more than the store has.';

  @override
  String get invTrNoProductsYet =>
      'No products yet. Add them by name, or scan their tag.';

  @override
  String get invTrRemoveLine => 'Remove';

  @override
  String get invTrLess => 'One less';

  @override
  String get invTrMore => 'One more';

  @override
  String get invTrOwnerNotified => 'The owner is notified when you send.';

  @override
  String get invTrSaveDraft => 'Save draft';

  @override
  String invTrSend(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Send $count items',
      one: 'Send 1 item',
      zero: 'Send',
    );
    return '$_temp0';
  }

  @override
  String get invTrSending => 'Sending…';

  @override
  String get invTrDraftSaved =>
      'Draft saved. Nothing is reserved until you send.';

  @override
  String get invTrErrTo => 'Choose the store to send to.';

  @override
  String get invTrErrOverMax =>
      'A product is above what the store holds. Lower it to send.';

  @override
  String get invTrContinue => 'Continue';

  @override
  String get invTrSentTitle => 'Transfer sent';

  @override
  String invTrSentTo(String store) {
    return 'Sent to $store';
  }

  @override
  String invTrSentBody(int count, String store) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count items are on their way. $store\'s team got a notification and will confirm when they arrive.',
      one:
          '1 item is on its way. $store\'s team got a notification and will confirm when it arrives.',
    );
    return '$_temp0';
  }

  @override
  String invTrSentNote(String store) {
    return 'Until $store confirms, these items can\'t be sold in either store. Made a mistake? You can cancel until $store confirms.';
  }

  @override
  String get invTrDone => 'Done';

  @override
  String get invTrReceiveTitle => 'Receive transfer';

  @override
  String invTrIncomingAt(String store) {
    return '$store · incoming';
  }

  @override
  String invTrItemsFrom(int count, String store) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items from $store',
      one: '1 item from $store',
    );
    return '$_temp0';
  }

  @override
  String get invTrReceiveHelp =>
      'Check the box against this list. If a number is different, change it before you confirm.';

  @override
  String invTrSentQty(int count) {
    return 'Sent $count';
  }

  @override
  String invTrFewer(int count) {
    return '$count fewer than sent';
  }

  @override
  String invTrReceiveFooter(String store) {
    return 'Once confirmed, these items can be sold in $store. Need tags? Print them from the product when you put it on the shelf.';
  }

  @override
  String invTrArrivedOf(int arrived, int sent) {
    return '$arrived of $sent arrived';
  }

  @override
  String get invTrConfirmReceived => 'Confirm received';

  @override
  String get invTrConfirming => 'Confirming…';

  @override
  String invTrReceivedDone(String store) {
    return 'Received. These items can be sold in $store now.';
  }

  @override
  String get invTrReceivedDoneMissing =>
      'Received. The owner was told about the missing items.';

  @override
  String invTrMissingTitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items didn\'t arrive',
      one: '1 item didn\'t arrive',
    );
    return '$_temp0';
  }

  @override
  String invTrMissingBody(int arrived, int sent) {
    return '$arrived of $sent arrived. The owner will be told about the missing ones.';
  }

  @override
  String invTrMissingLine(String product, int sent, int counted) {
    return '$product: sent $sent, counted $counted';
  }

  @override
  String get invTrWhatHappened => 'What happened? (optional)';

  @override
  String get invTrMissingStayOff =>
      'They stay off the shelves until the owner decides what happened.';

  @override
  String invTrArrivedCanSell(String store) {
    return 'Everything else arrived and can be sold in $store now.';
  }

  @override
  String get invTrGoBack => 'Go back';

  @override
  String invTrConfirmCount(int count) {
    return 'Confirm $count received';
  }

  @override
  String invTrConfirmedOnBy(String date, String name) {
    return 'confirmed $date by $name';
  }

  @override
  String invTrStoreNote(String store, String note) {
    return '$store\'s note: \"$note\"';
  }

  @override
  String invTrCantSell(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'These $count can\'t be sold anywhere until you decide.',
      one: 'This item can\'t be sold anywhere until you decide.',
    );
    return '$_temp0';
  }

  @override
  String invTrReturnTo(String store) {
    return 'Return to $store';
  }

  @override
  String get invTrWriteOff => 'Write off';

  @override
  String get invTrReasonTitle => 'Reason for write-off';

  @override
  String get invTrNoteOptional => 'Note (optional)';

  @override
  String invTrWriteOffCount(int count) {
    return 'Write off $count';
  }

  @override
  String invTrReturnedDone(String store) {
    return 'Returned to $store.';
  }

  @override
  String get invTrWrittenOffDone => 'Written off.';

  @override
  String get invTrAllSettled =>
      'Every missing item is decided. This transfer is settled.';

  @override
  String get invTrReviewFooter =>
      'Only the owner and all-stores staff can settle differences. Reminders every 2 days until settled.';

  @override
  String get invTrReviewAction => 'Review missing items';

  @override
  String get invTrColProduct => 'Product';

  @override
  String get invTrColSent => 'Sent';

  @override
  String get invTrColReceived => 'Received';

  @override
  String invTrValueAtCost(String amount) {
    return 'Value at cost: $amount';
  }

  @override
  String get invTrCancel => 'Cancel transfer';

  @override
  String get invTrCancelTitle => 'Cancel this transfer?';

  @override
  String invTrCancelMessage(int count, String store) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count items go back to $store.',
      one: '1 item goes back to $store.',
    );
    return '$_temp0';
  }

  @override
  String get invTrCancelDone =>
      'Transfer cancelled. The items are back in the store.';

  @override
  String get invTrDiscard => 'Discard draft';

  @override
  String get invTrDiscardTitle => 'Discard this draft?';

  @override
  String get invTrDiscardMessage =>
      'Nothing was reserved, so nothing changes in the stores.';

  @override
  String get invTrDiscardDone => 'Draft discarded.';

  @override
  String get invTrPrintPick => 'Print tags for which product?';

  @override
  String invTrReceivedQty(int count) {
    return '$count received';
  }

  @override
  String get invTrGoneReceived => 'Someone already confirmed this transfer.';

  @override
  String get invTrGoneCancelled => 'This transfer was cancelled.';

  @override
  String get inventoryFailTransferNotFound => 'This transfer no longer exists.';

  @override
  String get inventoryFailTransferNotDraft =>
      'This draft was already sent or cancelled.';

  @override
  String get inventoryFailTransferNotInTransit =>
      'This transfer is no longer in transit.';

  @override
  String get inventoryFailLineNotDisputed =>
      'Nothing is missing for this product.';

  @override
  String get inventoryFailLineAlreadyResolved =>
      'Someone already decided on this product.';

  @override
  String get inventoryFailStoreHasTransfers =>
      'Transfers from or to this store are not finished yet. Finish them first.';

  @override
  String get inventoryFailItemInTransfer =>
      'This product is in a transfer that is not finished yet.';

  @override
  String get inventoryFailItemNotInTransfer =>
      'That product is not in this transfer.';

  @override
  String get inventoryFailReceivedTooMany =>
      'You can\'t receive more than was sent.';

  @override
  String get inventoryFailWriteOffReasonInvalid =>
      'Choose why the items are written off.';

  @override
  String get inventoryFailResolutionInvalid => 'Choose Return or Write off.';

  @override
  String get inventoryFailNoteTooLong =>
      'The note is too long (300 characters at most).';

  @override
  String get inventoryFailTransferLinesRequired => 'Add at least one product.';

  @override
  String get inventoryFailTransferLinesTooMany =>
      'A transfer holds at most 100 products.';

  @override
  String get phaSignInWithPhone => 'Sign in with your phone';

  @override
  String get phaSignInTitle => 'Sign in with your phone';

  @override
  String get phaSignInIntro =>
      'We\'ll send a 6-digit code to this number on WhatsApp.';

  @override
  String get phaSendWhatsAppCode => 'Send the code on WhatsApp';

  @override
  String get phaSendByText => 'Send it by text instead';

  @override
  String get phaSendTextCode => 'Send the code by text';

  @override
  String phaCodeSentWhatsApp(String lastTwo) {
    return 'Enter the 6-digit code we sent on WhatsApp to the number ending in ••$lastTwo.';
  }

  @override
  String get phaCodeSentWhatsAppPlain =>
      'Enter the 6-digit code we sent you on WhatsApp.';

  @override
  String get phaTextFullNumberIntro =>
      'To get the code by text, enter your full phone number with its country code.';

  @override
  String get phaWhatsAppUnavailableNote =>
      'WhatsApp codes aren\'t available right now, so we\'ll send it by text.';

  @override
  String get phaErrPhoneInvalid => 'Enter a valid phone number.';

  @override
  String get phaErrNeedsCountryCode =>
      'Add your country code to the number (for example +1 or +224).';

  @override
  String get phaErrTrackingNotFound => 'We couldn\'t find that tracking code.';

  @override
  String get phaErrNoPhoneOnRecord =>
      'This package has no number we can send a code to.';

  @override
  String get phaErrRateLimited =>
      'Too many codes were sent. Please wait and try again.';

  @override
  String phaErrRateLimitedSeconds(int seconds) {
    return 'Too many codes were sent. Try again in $seconds s.';
  }

  @override
  String phaErrRateLimitedMinutes(int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: 'Too many codes were sent. Try again in $minutes minutes.',
      one: 'Too many codes were sent. Try again in 1 minute.',
    );
    return '$_temp0';
  }

  @override
  String get phaErrWhatsAppUnavailable =>
      'WhatsApp codes aren\'t available right now. Send it by text instead.';

  @override
  String get phaErrSignInRequired => 'Sign in to your account first.';

  @override
  String get phaErrCodeWrong => 'That code isn\'t right.';

  @override
  String phaErrCodeWrongTries(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'That code isn\'t right. $count tries left.',
      one: 'That code isn\'t right. 1 try left.',
    );
    return '$_temp0';
  }

  @override
  String get phaErrCodeExpired => 'That code has expired. Ask for a new one.';

  @override
  String get phaErrTooManyAttempts =>
      'Too many wrong codes. Ask for a new one.';

  @override
  String get phaErrChallengeNotFound => 'Ask for a new code.';

  @override
  String get phaErrPhoneInUse =>
      'This number already belongs to another Laawol account that has been used. Sign in with that number instead, or verify a different number.';

  @override
  String get phaErrWrongAccount =>
      'Another account asked for this code. Ask for a new one.';

  @override
  String get phaErrProofInvalid => 'Verify the number again.';

  @override
  String get phaErrNoVerifiedPhone =>
      'Add and verify your phone number in your profile to see your packages.';

  @override
  String get phaErrRecordInvalid => 'That package could not be found.';

  @override
  String get phaErrPhoneSignInUnavailable =>
      'Use your email and password to sign in to this account.';

  @override
  String get phaErrOffline => 'Check your connection and try again.';

  @override
  String get phaErrAppCheck =>
      'This device couldn\'t be verified. Update the app and try again.';

  @override
  String get phaErrGeneric => 'Something went wrong. Please try again.';

  @override
  String get phaHintTitle => 'Is this package yours?';

  @override
  String get phaHintBody =>
      'Sign in with the number on it to see all your packages, from every business.';

  @override
  String phaHintSignInAs(String lastTwo) {
    return 'Sign in as the number ending in ••$lastTwo';
  }

  @override
  String phaHintSignInAsSender(String lastTwo) {
    return 'Sign in as the sender (••$lastTwo)';
  }

  @override
  String phaHintSignInAsReceiver(String lastTwo) {
    return 'Sign in as the receiver (••$lastTwo)';
  }

  @override
  String get phaMyPackagesTitle => 'My packages';

  @override
  String get phaMyPackagesSubtitle =>
      'Every package recorded with your phone number';

  @override
  String get phaSectionMine => 'My packages';

  @override
  String get phaSectionComingToYou => 'Coming to you';

  @override
  String get phaEmptyTitle => 'No packages yet';

  @override
  String phaEmptyBody(String lastTwo) {
    return 'Packages a business records with your number ending in ••$lastTwo will show up here.';
  }

  @override
  String get phaEmptyBodyPlain =>
      'Packages a business records with your phone number will show up here.';

  @override
  String get phaLoadFailed => 'Your packages couldn\'t be loaded.';

  @override
  String get phaSignInToSee =>
      'Sign in with your phone to see every package recorded with your number.';

  @override
  String get phaShowMore => 'Show more';

  @override
  String get phaLoadingMore => 'Loading...';

  @override
  String get phaBusinessUnknown => 'A business';

  @override
  String get phaServicePackageRequest => 'Package request';

  @override
  String get phaSentToSelf => 'You\'re the sender and the receiver';

  @override
  String get phaParkingStateParked => 'Parked';

  @override
  String get phaParkingStateLeft => 'Left';

  @override
  String get phaParkingStateCancelled => 'Cancelled';

  @override
  String get phaParkingStateVoided => 'Voided';

  @override
  String phaParkingLine(String code) {
    return 'Parking · $code';
  }

  @override
  String phaRecordedOn(String date) {
    return 'Recorded $date';
  }

  @override
  String phaUpdatedOn(String date) {
    return 'Updated $date';
  }

  @override
  String get phaNotMine => 'This isn\'t mine';

  @override
  String get phaNotMineTitle => 'Not your package?';

  @override
  String phaNotMineBody(String business) {
    return 'It will be removed from your list, and $business will be asked to check the number.';
  }

  @override
  String get phaNotMineBodyPlain =>
      'It will be removed from your list, and the business will be asked to check the number.';

  @override
  String get phaNotMineConfirm => 'Remove it';

  @override
  String get phaNotMineDone => 'Removed. The business will check the number.';

  @override
  String get phaFlagAddCountryCode => 'Add the country code';

  @override
  String get phaFlagReportedNotMine =>
      'The person says this number isn\'t theirs - check it';

  @override
  String get phaNotSignedInYet => 'Not signed in yet';

  @override
  String get phaSignInFilterSignedIn => 'Signed in';

  @override
  String get phaSignInFilterNotSignedIn => 'Not signed in yet';

  @override
  String get phaSignInFilterAll => 'Everyone';

  @override
  String get phaNoEmailActions =>
      'This account has no email address: it signs in with its phone number, so email actions are not available.';

  @override
  String get phaAccountOrigin => 'Account made from';

  @override
  String get phaAccountOriginShipment => 'A shipment\'s phone number';

  @override
  String get phaAccountOriginPhoneSignIn => 'A phone sign-in';

  @override
  String get phaVerifyWithWhatsApp => 'Get the code on WhatsApp instead';

  @override
  String get phaLinkMerged =>
      'Your number is verified. Packages recorded with it now show in your account.';

  @override
  String get phaDeletePhoneOnlyNote =>
      'To confirm, you must have signed in within the last 15 minutes. If it doesn\'t work, sign out and sign in again with your phone.';

  @override
  String get phaDeleteRecentSignIn =>
      'Sign out, sign in again with your phone, then delete your account within 15 minutes.';

  @override
  String get phaPhoneOnlyNoPassword =>
      'No email on your account? Go back and choose “Sign in with your phone” - there is no password to reset.';

  @override
  String get invSwitchToCredit => 'Switch to credit';

  @override
  String get invSwitchToPaid => 'Switch to paid';

  @override
  String get invSwitchToCreditTitle => 'Put this sale on credit';

  @override
  String get invSwitchToCreditNote =>
      'The customer did not pay it all. Say who owes the rest. What was paid at the time keeps how it was paid and who received it.';

  @override
  String get invSwitchPaidAtTime =>
      'How much did they pay at the time? (US dollars)';

  @override
  String get invSwitchToPaidTitle => 'Mark this sale as paid';

  @override
  String invSwitchToPaidNote(Object total) {
    return 'It was never credit: the whole $total was paid at the time of the sale.';
  }

  @override
  String get invSwitchHowPaid => 'How it was paid';

  @override
  String get invSwitchConfirmCreditTitle => 'Put this sale on credit?';

  @override
  String invSwitchConfirmCreditMessage(String name, String owed, String paid) {
    return '$name will owe $owed. $paid stays paid at the time. The collector is told.';
  }

  @override
  String get invSwitchConfirmPaidTitle => 'Mark this sale as paid?';

  @override
  String invSwitchConfirmPaidMessage(Object total) {
    return 'The whole $total was paid at the time of the sale. Nobody owes anything on it any more.';
  }

  @override
  String invSwitchedToCredit(Object owed) {
    return 'Switched to credit: $owed owed';
  }

  @override
  String get invSwitchedToPaid => 'Switched to paid';

  @override
  String invSwitchLineCredit(
    String who,
    String when,
    String paid,
    String owed,
  ) {
    return 'Switched to credit by $who · $when · $paid paid, $owed owed';
  }

  @override
  String invSwitchLinePaid(
    String who,
    String when,
    String total,
    String method,
  ) {
    return 'Switched to paid by $who · $when · $total paid ($method)';
  }

  @override
  String get invSwitchFailAlreadyCredit => 'This sale is already on credit.';

  @override
  String get invSwitchFailAlreadyPaid => 'This sale is already paid in full.';

  @override
  String get invSwitchFailPaymentsRecorded =>
      'Money was already collected on this credit, so it can\'t become a paid sale. Use Record a payment for what is still owed.';

  @override
  String get invSwitchFailTooMany => 'This sale was switched too many times.';

  @override
  String get bankCheckEntryTitle => 'Check bank';

  @override
  String get bankCheckEntryHint => 'Did a Zelle arrive? Check the amount.';

  @override
  String get bankCheckConnectHint =>
      'Connect your bank to check Zelle payments from here.';

  @override
  String get bankCheckReconnectHint =>
      'Your bank asks you to sign in again before Zelle can be checked.';

  @override
  String get bankCheckSubtitle =>
      'See if a Zelle of exactly this amount reached the business bank. Nothing is recorded.';

  @override
  String get bankCheckAmountLabel => 'Exact amount';

  @override
  String get bankCheckAmountInvalid => 'Type the amount, like 60 or 60.50.';

  @override
  String get bankCheckAmountTooLarge => 'That amount is too large to check.';

  @override
  String get bankCheckSinceLabel => 'When was it sent?';

  @override
  String get bankCheckSince15m => 'Last 15 minutes';

  @override
  String get bankCheckSince1h => 'Last hour';

  @override
  String get bankCheckSinceToday => 'Today';

  @override
  String get bankCheckButton => 'Check';

  @override
  String get bankCheckSeveralHint =>
      'Find the customer\'s by the sender\'s name.';

  @override
  String get bankCheckPending => 'Pending';

  @override
  String get bankCheckLimitNote =>
      'This month\'s bank refresh limit is reached, so new deposits can take longer to show.';

  @override
  String get bankCheckUseForSale => 'Use for a sale';

  @override
  String get bankCheckUsed => 'Confirmed for a sale';

  @override
  String bankUseSubtitle(String amount) {
    return 'Pick the Zelle payment of $amount this deposit pays.';
  }

  @override
  String get bankUseRecent => 'Recent Zelle payments of this amount';

  @override
  String get bankUseResults => 'Payments that match';

  @override
  String get bankUseSearchLabel => 'Customer, items or tracking code';

  @override
  String get bankUseSearchButton => 'Search';

  @override
  String bankUseEmptyRecent(String amount) {
    return 'No recent Zelle payment of $amount is waiting for the bank. Search older ones above.';
  }

  @override
  String bankUseEmptySearch(String query) {
    return 'Nothing matches “$query”.';
  }

  @override
  String get bankUseLoadFailed =>
      'Couldn\'t load the payments. Check the connection and try again.';

  @override
  String get bankUseKindSale => 'Sale';

  @override
  String get bankUseKindCreditPayment => 'Credit payment';

  @override
  String get bankUseKindPackagePayment => 'Package payment';

  @override
  String get bankUseNoName => 'No customer name';

  @override
  String get bankUseConfirmButton => 'Use for this sale';

  @override
  String get bankUseConfirming => 'Confirming…';

  @override
  String get bankUseConfirmed => 'Confirmed for this sale';

  @override
  String get zelleFailAmountMismatch =>
      'That payment is not for the same amount as the deposit.';

  @override
  String get zelleFailCheckAmountInvalid =>
      'Type an amount above zero, with at most two decimals.';

  @override
  String get zelleFailSinceInvalid => 'Pick when it was sent.';

  @override
  String get zelleFailModeInvalid => 'This check needs an update of the app.';

  @override
  String get zelleFailLimitInvalid => 'Pick a limit from 0 to 1000.';

  @override
  String bankUsageTitle(String month) {
    return 'This month · $month';
  }

  @override
  String get bankUsageChecks => 'Checks';

  @override
  String get bankUsageRefreshes => 'Paid refreshes';

  @override
  String bankUsageRefreshesOf(int used, int limit) {
    return '$used of $limit';
  }

  @override
  String get bankUsageCost => 'Estimated cost';

  @override
  String get bankUsageByStaff => 'By team member';

  @override
  String bankUsageStaffLine(int checks, int refreshes) {
    return 'Checks: $checks · Refreshes: $refreshes';
  }

  @override
  String get bankUsageNone => 'No checks yet this month.';

  @override
  String get bankUsageLimitReached =>
      'Limit reached: checks still work, but new deposits can take longer to show.';

  @override
  String get bankLimitLabel => 'Monthly limit of paid refreshes';

  @override
  String bankLimitHint(String cost) {
    return 'Each refresh asks the bank for new deposits and costs about $cost. When the limit is reached, checks still work but stop asking the bank to refresh until next month.';
  }

  @override
  String get bankLimitInvalid => 'Type a whole number from 0 to 1000.';

  @override
  String get bankLimitSaved => 'Limit saved';

  @override
  String get phaErrInviteNotFound =>
      'This invitation is no longer active. Ask the business for a new invitation.';

  @override
  String get stiMethodLabel => 'Invite by';

  @override
  String get stiMethodPhone => 'Phone (WhatsApp)';

  @override
  String get stiMethodEmail => 'Email';

  @override
  String get stiPhoneLabel => 'WhatsApp number';

  @override
  String get stiPhoneHelp =>
      'They get a WhatsApp message with a link to join. They sign in with a code, no password.';

  @override
  String get stiNameRequired => 'Enter the person’s name.';

  @override
  String get stiPhoneRequired => 'Enter a valid number with the country code.';

  @override
  String get stiStoreLabel => 'Which store?';

  @override
  String get stiStoreHelp => 'Where this person works in Inventory.';

  @override
  String get stiStoreAll => 'All stores';

  @override
  String get stiStoreRequired => 'Choose a store, or All stores.';

  @override
  String get stiSentOnWhatsApp => 'Invitation sent on WhatsApp';

  @override
  String get stiNotSentTitle =>
      'WhatsApp message not sent yet - share this link';

  @override
  String get stiNotSentHelp =>
      'The invitation is ready. Send this link to the person yourself. It works for 7 days.';

  @override
  String get stiCopyLink => 'Copy link';

  @override
  String get stiLinkCopied => 'Link copied';

  @override
  String get stiStatusPending => 'Pending';

  @override
  String get stiStatusExpired => 'Expired';

  @override
  String get stiStatusCancelled => 'Cancelled';

  @override
  String get stiStatusAccepted => 'Accepted';

  @override
  String stiExpiresOn(Object date) {
    return 'Expires $date';
  }

  @override
  String get stiInvitationsEmpty => 'No pending invitations.';

  @override
  String get stiInvitationsFailed => 'Couldn’t load the invitations.';

  @override
  String get stiScreenTitle => 'Staff invitation';

  @override
  String stiInvitedYou(String inviter, String business) {
    return '$inviter invited you to join $business on Laawol as staff.';
  }

  @override
  String stiInvitedYouNoInviter(Object business) {
    return 'You are invited to join $business on Laawol as staff.';
  }

  @override
  String stiAcceptWithNumber(Object lastTwo) {
    return 'Accept with the number ending in ••$lastTwo';
  }

  @override
  String get stiAcceptWithNumberHelp =>
      'We send a code to that number on WhatsApp.';

  @override
  String get stiAccept => 'Accept invitation';

  @override
  String get stiAccepting => 'Accepting…';

  @override
  String stiOtherAccount(Object lastTwo) {
    return 'You’re signed in with another account. This invitation is for the number ending in ••$lastTwo: sign out, then accept with that number.';
  }

  @override
  String get stiSignOutToContinue => 'Sign out to continue';

  @override
  String get stiSigningOut => 'Signing out…';

  @override
  String get stiClosedExpired =>
      'This invitation has expired. Ask the business for a new invitation.';

  @override
  String get stiClosedCancelled =>
      'This invitation was cancelled. Ask the business for a new invitation.';

  @override
  String get stiClosedAccepted =>
      'This invitation was already accepted. If you need access, ask the business for a new invitation.';

  @override
  String get stiLoadFailed => 'Couldn’t open this invitation.';

  @override
  String stiWelcome(Object business) {
    return 'Welcome to $business';
  }

  @override
  String get stiErrFullName => 'Enter the person’s full name.';

  @override
  String get stiErrPhone => 'Enter a valid phone number.';

  @override
  String get stiErrCountryCode => 'Add the country code to the number.';

  @override
  String get stiErrEmail => 'Enter a valid email address.';

  @override
  String get stiErrStoreAccess => 'Choose a store, or All stores.';

  @override
  String get stiErrStoreNotFound =>
      'That store no longer exists. Choose another one.';

  @override
  String get stiErrExistingAuthority =>
      'That account already has business or admin access, so it can’t join as staff.';

  @override
  String get stiErrAlreadyPending =>
      'An invitation to this person is already pending. Resend it from the list.';

  @override
  String get stiErrOwnerRequired => 'Only the business owner can invite staff.';

  @override
  String get stiErrBusiness => 'Choose the business first.';

  @override
  String get stiErrNotActive =>
      'This invitation is no longer active. Ask the business for a new invitation.';

  @override
  String get stiErrSelection =>
      'More than one invitation is waiting. Open the link from the message you received.';

  @override
  String get stiErrExpired =>
      'This invitation has expired. Ask the business for a new invitation.';

  @override
  String get stiErrNotPending =>
      'This invitation was already used or cancelled.';

  @override
  String get stiErrIdentity =>
      'This invitation is for another number. Sign in with the number it was sent to.';

  @override
  String get stiErrVerifiedContact =>
      'Sign in with the number the invitation was sent to.';

  @override
  String get stiErrNotAllowed => 'You don’t have access to do that.';

  @override
  String get stiPendingTitle => 'You have an invitation';

  @override
  String stiPendingInvited(String inviter, String business) {
    return '$inviter invited you to join $business as staff.';
  }

  @override
  String stiPendingInvitedNoInviter(Object business) {
    return 'You are invited to join $business as staff.';
  }

  @override
  String get stiPlatformName => 'Laawol Digital administration';

  @override
  String stiJoin(Object business) {
    return 'Join $business';
  }

  @override
  String get stiNotNow => 'Not now';

  @override
  String get continueWithGoogle => 'Continue with Google';

  @override
  String get continueWithApple => 'Continue with Apple';

  @override
  String get socialSignInDivider => 'or';

  @override
  String get authErrorAccountExistsOtherSignIn =>
      'This email already has a Laawol account. Sign in with your email and password once, and Google will be linked to it.';

  @override
  String get authErrorSocialSignInFailed =>
      'We couldn’t sign you in with that account. Try again, or sign in another way.';

  @override
  String get authErrorInvitationWaiting =>
      'An invitation is waiting for this account. Open the invitation link you received to join.';

  @override
  String get dlvTitle => 'Deliveries';

  @override
  String get dlvSubtitle => 'Scan a package label and hand it over.';

  @override
  String get dlvSection => 'Delivery';

  @override
  String get dlvReadyNote =>
      'Its container is ready for pickup. Hand it over and mark it delivered.';

  @override
  String get dlvMarkDelivered => 'Mark delivered';

  @override
  String get dlvMarking => 'Marking delivered…';

  @override
  String dlvSheetSubtitle(String what, String receiver) {
    return '$what for $receiver';
  }

  @override
  String get dlvCollectedByLabel => 'Collected by';

  @override
  String get dlvCollectedByHelper =>
      'The receiver, or whoever collects it for them.';

  @override
  String get dlvCollectedByTooLong =>
      'Keep the name of who collected it to 120 characters.';

  @override
  String dlvBalanceOwed(Object amount) {
    return 'This package still owes $amount.';
  }

  @override
  String get dlvBalanceUnpaid =>
      'This package still has an unpaid balance — check with the office.';

  @override
  String get dlvBalanceConfirm => 'You can still hand it over: confirm below.';

  @override
  String get dlvDeliverAnyway => 'Deliver anyway';

  @override
  String get dlvDone => 'Marked delivered.';

  @override
  String get dlvAlreadyDelivered =>
      'This package was already marked delivered.';

  @override
  String get dlvDeliveredPill => 'Delivered';

  @override
  String dlvDeliveredOn(Object when) {
    return 'Delivered $when';
  }

  @override
  String dlvHandedOverBy(Object name) {
    return 'Handed over by $name';
  }

  @override
  String dlvCollectedBy(Object name) {
    return 'Collected by $name';
  }

  @override
  String dlvOwedAtDelivery(Object amount) {
    return '$amount was still owed when it was handed over';
  }

  @override
  String get dlvUndo => 'Undo delivery';

  @override
  String get dlvUndoTitle => 'Undo this delivery?';

  @override
  String get dlvUndoMessage =>
      'The package goes back to ready for pickup. Nobody is messaged.';

  @override
  String get dlvUndone => 'Delivery undone.';

  @override
  String get dlvNotUndone => 'This package was not marked delivered.';

  @override
  String dlvProgress(int delivered, int total) {
    return '$delivered of $total delivered';
  }

  @override
  String get dlvErrAction => 'That is not something a package delivery can do.';

  @override
  String get dlvErrNotArrived =>
      'A package can be marked delivered once its container is ready for pickup.';

  @override
  String get dlvErrBalanceDue =>
      'This package still has an unpaid balance. Confirm to mark it delivered anyway.';

  @override
  String get dlvErrLineNotFound => 'That package no longer exists.';

  @override
  String get dlvErrNotAllowed => 'You don’t have access to do that.';

  @override
  String get dlvErrOffline =>
      'No connection. Check your internet and try again.';

  @override
  String get dlvErrGeneric => 'Couldn’t save the delivery. Try again.';

  @override
  String get pkgMomentDelivered => 'delivered';

  @override
  String get ldgStart => 'Start loading';

  @override
  String ldgHeaderTo(String destination) {
    return 'To $destination';
  }

  @override
  String ldgTotalPackages(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages',
      one: '1 package',
    );
    return '$_temp0';
  }

  @override
  String ldgTotalPieces(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces scanned',
      one: '1 piece scanned',
    );
    return '$_temp0';
  }

  @override
  String get ldgCameraUnavailable =>
      'The camera is unavailable. Type the code printed on each label below.';

  @override
  String get ldgTypeCode => 'Type a code';

  @override
  String get ldgTypeHint => 'CL-K7M4P2';

  @override
  String get ldgTypeSend => 'Load';

  @override
  String get ldgRecent => 'Recent scans';

  @override
  String get ldgNoScans => 'Each label you scan shows here.';

  @override
  String get ldgSending => 'Sending…';

  @override
  String get ldgLoaded => 'Loaded';

  @override
  String ldgLoadedOf(int scanned, int total) {
    return 'Loaded · $scanned of $total';
  }

  @override
  String get ldgMovedHere => 'Moved here';

  @override
  String ldgCountedOf(int scanned, int total) {
    return '$scanned of $total';
  }

  @override
  String ldgAllIn(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'All $count already in',
      one: 'Already in',
    );
    return '$_temp0';
  }

  @override
  String get ldgUndo => 'Undo';

  @override
  String get ldgUndoneBack => 'Undone · back to waiting';

  @override
  String ldgUndoneOf(int scanned, int total) {
    return 'Undone · $scanned of $total';
  }

  @override
  String get ldgUndoFailed => 'Couldn’t undo. Try again.';

  @override
  String get ldgErrOffline => 'No connection - scan again';

  @override
  String get ldgErrNotAllowed => 'You don’t have access to load containers.';

  @override
  String get ldgErrNotFound => 'No package has this code.';

  @override
  String get ldgErrLocked => 'This container is no longer loading.';

  @override
  String get ldgErrDestinationRequired =>
      'Give this container a destination first.';

  @override
  String get ldgErrDestinationMismatch =>
      'This package goes to another country.';

  @override
  String get ldgErrDelivered => 'This package was already delivered.';

  @override
  String ldgErrOtherContainer(String container) {
    return 'This package is on $container.';
  }

  @override
  String ldgErrShippedContainer(String container) {
    return 'This package already left on $container.';
  }

  @override
  String get ldgErrCodeInvalid => 'That is not a package code.';

  @override
  String get ldgErrScanId => 'The scan didn’t go through. Scan again.';

  @override
  String get ldgErrPieceCount =>
      'Only a package with some of its pieces scanned can be left waiting.';

  @override
  String get ldgErrGeneric => 'Couldn’t scan this label. Scan again.';

  @override
  String get ldgMoveTitle => 'Move it here?';

  @override
  String ldgMoveMessage(String container) {
    return 'This package is on $container. Move it here?';
  }

  @override
  String get ldgMoveConfirm => 'Move here';

  @override
  String get ldgDone => 'Done loading';

  @override
  String get ldgSummaryTitle => 'Before you finish';

  @override
  String get ldgSummaryFailed => 'Couldn’t get the summary.';

  @override
  String get ldgIncompleteTitle => 'Not every piece was scanned';

  @override
  String ldgIncompleteOf(int scanned, int total) {
    return '$scanned of $total pieces scanned';
  }

  @override
  String get ldgLoadAll => 'Load all';

  @override
  String ldgLeaveWaiting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Leave $count waiting',
      one: 'Leave 1 waiting',
    );
    return '$_temp0';
  }

  @override
  String get ldgGoesWhole => 'All of it goes';

  @override
  String ldgLeftWaiting(int count, String code) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count left waiting as $code',
      one: '1 left waiting as $code',
    );
    return '$_temp0';
  }

  @override
  String ldgUnscanned(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages on the container were never scanned',
      one: '1 package on the container was never scanned',
    );
    return '$_temp0';
  }

  @override
  String get ldgUnscannedNote => 'Put on by hand, or before scanning started.';

  @override
  String ldgWaitingNotScanned(int count, String destination) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count waiting packages for $destination were not scanned',
      one: '1 waiting package for $destination was not scanned',
    );
    return '$_temp0';
  }

  @override
  String get ldgThisDestination => 'this destination';

  @override
  String ldgWaitingMore(int count) {
    return 'and $count more';
  }

  @override
  String get ldgAllClear =>
      'Every package on the container was scanned in full.';

  @override
  String get ldgKeepScanning => 'Keep scanning';

  @override
  String get ldgErrAction => 'That is not something loading can do.';

  @override
  String get ldgErrInAnotherContainer =>
      'This package is on another container.';

  @override
  String ldgOnContainer(String packages, String pieces) {
    return 'On the container: $packages · $pieces';
  }

  @override
  String ldgPieces(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces',
      one: '1 piece',
    );
    return '$_temp0';
  }

  @override
  String get ldgErrNotOnContainer =>
      'This package is no longer on this container.';

  @override
  String ldgUndoneMovedBack(String container) {
    return 'Moved back to $container';
  }

  @override
  String get ldgAlreadyUndone => 'Already undone';

  @override
  String ldgMoveScannedWarning(int count, String container) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count of its pieces were already scanned into $container.',
      one: '1 of its pieces was already scanned into $container.',
    );
    return '$_temp0';
  }

  @override
  String get ldgRestWaiting => 'The rest stays waiting.';

  @override
  String get lotDuplicatesTitle => 'Possible duplicates';

  @override
  String lotDuplicatesBanner(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count cars have the same job twice',
      one: '1 car has the same job twice',
    );
    return '$_temp0';
  }

  @override
  String get lotDuplicatesBannerNote =>
      'Tap to review and void the one entered by mistake.';

  @override
  String get lotDuplicatesExplain =>
      'The same car with the same job more than once. Void the one entered by mistake — it stays on the record, struck through.';

  @override
  String get lotDuplicateSameCustomer => 'Same customer — likely entered twice';

  @override
  String get lotDuplicateDifferentCustomers =>
      'Different customers — may be a resale; void only if entered by mistake';

  @override
  String get lotDuplicatesNone => 'No possible duplicates.';

  @override
  String lotVinTail(String tail) {
    return 'VIN $tail';
  }

  @override
  String lotVinDuplicateNotice(
    String article,
    String job,
    String code,
    String date,
  ) {
    String _temp0 = intl.Intl.selectLogic(article, {'an': 'an', 'other': 'a'});
    return 'This car already has $_temp0 $job for this customer: $code ($date)';
  }

  @override
  String get lotOpenIt => 'Open it';

  @override
  String get lotRepeatConfirmTitle => 'Record it again?';

  @override
  String lotRepeatConfirmItem(String date, String customer, String code) {
    return 'on $date for $customer ($code)';
  }

  @override
  String lotRepeatConfirmBody(String article, String job, String items) {
    String _temp0 = intl.Intl.selectLogic(article, {'an': 'an', 'other': 'a'});
    return 'This car already had $_temp0 $job $items. Record another for this customer?';
  }

  @override
  String get lotRecordAnother => 'Record another';

  @override
  String get lotEntryNotFound => 'That entry could not be opened.';

  @override
  String ldgAlreadyOnContainer(int scanned, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      scanned,
      locale: localeName,
      other: 'Already on this container · $scanned of $total scanned',
      one: 'Already on this container · $scanned of $total scanned',
    );
    return '$_temp0';
  }

  @override
  String get ldgTabOnContainer => 'On this container';

  @override
  String get ldgTabStillToLoad => 'Still to load';

  @override
  String get ldgFilterRecent => 'Recently added';

  @override
  String get ldgFilterByCustomer => 'By customer';

  @override
  String get ldgFilterNotScanned => 'Not scanned yet';

  @override
  String get ldgSearchHint => 'Search code, name or phone';

  @override
  String ldgScannedOfPieces(int scanned, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      total,
      locale: localeName,
      other: 'pieces',
      one: 'piece',
    );
    return '$scanned of $total $_temp0 scanned';
  }

  @override
  String get ldgNoCustomerName => 'No name';

  @override
  String ldgPackagesWaiting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages waiting',
      one: '$count package waiting',
    );
    return '$_temp0';
  }

  @override
  String ldgAddedBy(String name) {
    return 'Added by $name';
  }

  @override
  String get ldgViaScan => 'By scan';

  @override
  String get ldgViaHand => 'By hand';

  @override
  String get ldgViaMove => 'Moved';

  @override
  String get ldgAddedEarlier => 'Added earlier';

  @override
  String get ldgTakeOff => 'Take off';

  @override
  String get ldgTakeOffTitle => 'Take it off?';

  @override
  String ldgTakeOffMessage(String code, String container) {
    return 'Take $code off $container? It goes back to waiting.';
  }

  @override
  String get ldgLoadIt => 'Load';

  @override
  String ldgStillWaitingFor(int count, String destination) {
    return '$count still waiting for $destination';
  }

  @override
  String get ldgNothingOnContainer => 'Nothing on this container yet.';

  @override
  String get ldgNoMatches => 'No package matches.';

  @override
  String get ldgAllScannedHere => 'Every package here has been scanned.';

  @override
  String ldgNothingToLoad(String destination) {
    return 'No package is waiting for $destination.';
  }

  @override
  String get waWhatsApp => 'WhatsApp';

  @override
  String get waListSupport => 'Support cases';

  @override
  String get waFilterAll => 'All';

  @override
  String get waFilterNeedsReply => 'Needs reply';

  @override
  String get waFilterWaiting => 'Waiting for customer';

  @override
  String get waFilterDone => 'Done';

  @override
  String get waStateNeedsReply => 'Needs reply';

  @override
  String get waStateWaiting => 'Waiting for customer';

  @override
  String get waStateChoosing => 'Asked which business';

  @override
  String get waStateDone => 'Done';

  @override
  String get writesInFrench => 'Writes in French';

  @override
  String get writesInEnglish => 'Writes in English';

  @override
  String get waStoppedUpdates => 'Stopped updates';

  @override
  String waSuggestedFor(String business) {
    return 'For $business';
  }

  @override
  String get waHandedOverPill => 'Handed over';

  @override
  String get waEmptyTitle => 'No WhatsApp conversations';

  @override
  String get waEmptySubtitle =>
      'When a customer writes to Laawol’s WhatsApp number about a package, the conversation appears here.';

  @override
  String get waSearch => 'Search name, number or message';

  @override
  String get waLaawol => 'Laawol';

  @override
  String get waCustomerPackages => 'Packages';

  @override
  String get waPackagesLoading => 'Loading packages…';

  @override
  String get waPackagesFailed => 'Couldn’t load the packages.';

  @override
  String get waNoPackages => 'No package with your business for this number.';

  @override
  String get waPackageSender => 'Sender';

  @override
  String get waPackageReceiver => 'Receiver';

  @override
  String get waMarkDone => 'Mark done';

  @override
  String get waMarkingDone => 'Marking done…';

  @override
  String get waReopen => 'Reopen';

  @override
  String get waReopening => 'Reopening…';

  @override
  String get waPrivateNote => 'Private note';

  @override
  String get waOnlyYourTeam => 'Only your team sees this';

  @override
  String get waNoteSaving => 'Saving note…';

  @override
  String get waNoteSaved => 'Note saved.';

  @override
  String get waHandOver => 'Hand over';

  @override
  String get waHandOverTitle => 'Hand over this conversation';

  @override
  String get waHandOverSubtitle =>
      'It moves to the other inbox with its messages. The customer isn’t told.';

  @override
  String get waHandOverToLaawol => 'Laawol support';

  @override
  String get waHandOverToBusiness => 'Another business';

  @override
  String get waHandOverStaffHint =>
      'Laawol can pass it on to another business that ships for this customer.';

  @override
  String get waHandOverNote => 'Note for them (optional)';

  @override
  String get waHandingOver => 'Handing over…';

  @override
  String waHandedOverTo(String name) {
    return 'Handed over to $name.';
  }

  @override
  String get waPickBusiness => 'Pick a business';

  @override
  String get waRefusalNotThisCustomer =>
      'That business has no shipment for this customer.';

  @override
  String get waRefusalPickAnother =>
      'It’s already in that inbox. Pick another one.';

  @override
  String get waRefusalBusinessNotFound => 'That business no longer exists.';

  @override
  String get waRefusalNotAllowed => 'You can’t do this on this conversation.';

  @override
  String get waRefusalPhone => 'This number needs its country code first.';

  @override
  String get waRefusalOffline => 'No connection. Try again.';

  @override
  String get waRefusalUnknown => 'That didn’t work. Try again.';

  @override
  String get waAutoReply => 'Automatic reply';

  @override
  String get waNoteBadge => 'Private note · Only your team sees this';

  @override
  String get waMediaDeleted => 'File deleted after 12 months';

  @override
  String get waTickSent => 'Sent';

  @override
  String get waTickDelivered => 'Delivered';

  @override
  String get waTickRead => 'Read';

  @override
  String get waTickFailed => 'Not delivered';

  @override
  String waTickFailedReason(String reason) {
    return 'Not delivered: $reason';
  }

  @override
  String get waTickWaiting => 'Waiting: goes out when the customer replies';

  @override
  String get waTickStopped => 'Waiting: the customer stopped updates';

  @override
  String get waPlay => 'Play';

  @override
  String get waPause => 'Pause';

  @override
  String get waAudioFailed => 'Couldn’t play this voice note.';

  @override
  String get waDeliveryWaiting =>
      'Outside WhatsApp’s 24-hour window: the customer was asked to reply, and your message goes out when they do.';

  @override
  String get waDeliveryStopped =>
      'The customer stopped updates. Your message goes out if they write again.';

  @override
  String get waDeliveryFailed =>
      'WhatsApp didn’t accept this message. The reason is under it.';

  @override
  String get waWindowClosed =>
      'The customer last wrote over 24 hours ago. What you send waits until they reply.';

  @override
  String get waWriteMessage => 'Message on WhatsApp';

  @override
  String get waRecordVoice => 'Record a voice note';

  @override
  String waRecording(String time) {
    return 'Recording $time';
  }

  @override
  String get waSendVoice => 'Send voice note';

  @override
  String get waDiscardVoice => 'Discard voice note';

  @override
  String get waMicDenied =>
      'Allow the microphone in Settings to record voice notes.';

  @override
  String get waRecordFailed => 'Couldn’t record. Try again.';

  @override
  String get waVoiceTooShort => 'That recording was too short.';

  @override
  String get waMessageCustomer => 'Message customer';

  @override
  String get waMessageWho => 'Who do you want to message?';

  @override
  String get waOpening => 'Opening the conversation…';

  @override
  String get waNeedsCountryCode =>
      'Add the country code to message this number';

  @override
  String get waNoPhone => 'No phone number on this package.';

  @override
  String get waNotifTitle => 'WhatsApp messages';

  @override
  String get waNotifOwner =>
      'When a customer writes on WhatsApp. On for owners unless you switch it off.';

  @override
  String get waNotifStaff =>
      'When a customer writes on WhatsApp. Off for staff until you switch it on.';

  @override
  String get waDisplayNameTitle => 'Name customers see on WhatsApp';

  @override
  String waDisplayNameHelp(String example) {
    return 'Your replies are signed $example. Leave it empty to use your first name.';
  }

  @override
  String get waDisplayNameSave => 'Save name';

  @override
  String get waDisplayNameSaved => 'Name saved.';

  @override
  String get waNotifAdmin =>
      'When a customer writes to Laawol on WhatsApp. On unless you switch it off.';

  @override
  String waPackageTick(String who, String mark, String status) {
    return '$who $mark $status';
  }

  @override
  String waPackageTickFailed(String who, String mark, String reason) {
    return '$who $mark Not delivered: $reason';
  }

  @override
  String get waHandOverLoading => 'Loading where it can go…';

  @override
  String get waHandOverNoOptions => 'There is nowhere else to hand it.';

  @override
  String get proofSectionTitle => 'Proof';

  @override
  String proofPhotosOfMax(int count, int max) {
    return 'Photos · $count of $max';
  }

  @override
  String get proofTakePhoto => 'Camera';

  @override
  String get proofChoosePhoto => 'Gallery';

  @override
  String get proofRemovePhoto => 'Remove photo';

  @override
  String get proofPhotoUploading => 'Uploading…';

  @override
  String get proofPhotoRequiredNote =>
      'A photo of the package is required at drop-off.';

  @override
  String proofPhotoOptionalNote(int max) {
    return 'Up to $max photos of the package.';
  }

  @override
  String get proofPhotoFailed => 'The photo could not be uploaded. Try again.';

  @override
  String get proofPhotoTooLarge => 'The photo is too large (2 MB at most).';

  @override
  String get proofPhotoNotImage =>
      'That file is not a photo (JPEG, PNG or WebP).';

  @override
  String get proofPhotoNoPermission => 'You can’t add photos here.';

  @override
  String proofPhotoLimit(int max) {
    return 'At most $max photos.';
  }

  @override
  String get proofPhotoOpenFailed => 'The photo could not be opened.';

  @override
  String get proofContentsTitle => 'What’s inside';

  @override
  String get proofContentsNote =>
      'Optional. The sender confirms this list and customs reads it.';

  @override
  String get proofItemLabel => 'Item';

  @override
  String get proofItemQuantity => 'Qty';

  @override
  String get proofItemSerial => 'Serial / IMEI (optional)';

  @override
  String get proofAddItem => 'Add an item';

  @override
  String get proofRemoveItem => 'Remove item';

  @override
  String get proofWeight => 'Weight';

  @override
  String get proofDeclaredValue => 'Declared value';

  @override
  String get proofDeclaredValueNote => 'Never printed on the label.';

  @override
  String get proofErrPhotoInvalid =>
      'One of the photos could not be used. Add it again.';

  @override
  String get proofErrPhotoRequired => 'Add at least one photo of the package.';

  @override
  String get proofErrContents =>
      'Check the item list: a name up to 60 characters, a quantity from 1 to 99, and an optional serial number.';

  @override
  String get proofErrWeight => 'Enter a weight between 0.1 and 2000 lb.';

  @override
  String get proofErrDeclaredValue => 'Enter a declared value of \$0 or more.';

  @override
  String get proofErrPickupCode =>
      'The pickup code does not match. Ask the receiver for the code in their message, or deliver without a code.';

  @override
  String get proofErrOverride =>
      'Delivering without a code needs the name of the person collecting and a photo.';

  @override
  String get proofErrSettings => 'The proof settings could not be saved.';

  @override
  String get proofTickPhoto => 'Drop-off photo';

  @override
  String get proofTickPhotoNone => 'No drop-off photo';

  @override
  String get proofTickSenderNone => 'Sender not asked';

  @override
  String get proofTickSenderAsked => 'Sender asked, no answer yet';

  @override
  String get proofTickSenderConfirmed => 'Sender confirmed';

  @override
  String get proofTickSenderProblem => 'Sender reported a problem';

  @override
  String get proofTickDelivered => 'Delivered';

  @override
  String get proofTickDeliveredWithoutCode => 'Delivered without code';

  @override
  String get proofTickNotDelivered => 'Not delivered yet';

  @override
  String get proofMissingFilter => 'Missing proof';

  @override
  String get proofNoneMissing =>
      'Every package here has its photo and the sender’s OK.';

  @override
  String get proofProblemBanner => 'Sender reported a problem';

  @override
  String get proofOpenConversation => 'Open conversation';

  @override
  String get proofLoadAnywayTitle => 'Load anyway?';

  @override
  String proofLoadAnywayMessage(String codes) {
    return 'Sender reported a problem with $codes. Load anyway?';
  }

  @override
  String get proofLoadAnyway => 'Load anyway';

  @override
  String proofWeightFact(String weight) {
    return 'Weight: $weight';
  }

  @override
  String proofValueFact(String value) {
    return 'Declared value: $value';
  }

  @override
  String get proofCustomerPhotos => 'Photos from the customer';

  @override
  String get proofDeliveredPhoto => 'Handover photo';

  @override
  String proofPickupCodeFact(String code) {
    return 'Pickup code: $code';
  }

  @override
  String get airModeTitle => 'Sea or air';

  @override
  String get airModeSea => 'Sea';

  @override
  String get airModeAir => 'Air';

  @override
  String get airWaybill => 'Air waybill';

  @override
  String get airWaybillHint => 'Letters, digits and dashes, like 176-12345678';

  @override
  String get airAirline => 'Airline (optional)';

  @override
  String get airLabelOptionalNote => 'Optional once there is an air waybill.';

  @override
  String get airErrWaybill =>
      'An air waybill is 6 to 20 letters, digits or dashes, like 176-12345678.';

  @override
  String get airNewShipment => 'New shipment';

  @override
  String get airEditShipment => 'Edit shipment';

  @override
  String get airCreated => 'Shipment created.';

  @override
  String get airShipTitle => 'Mark this shipment departed?';

  @override
  String get airArriveTitle => 'Mark this shipment ready for pickup?';

  @override
  String get airArriveMessage =>
      'Customers are told on WhatsApp where to collect their goods.';

  @override
  String get airDeleteTitle => 'Delete this shipment?';

  @override
  String get airDelete => 'Delete shipment';

  @override
  String get airDeleteMessage =>
      'Only an empty shipment that is still loading can be deleted.';

  @override
  String get airAddLine => 'Add to the shipment';

  @override
  String get airPkgSection => 'Shipment';

  @override
  String get airOpenShipment => 'Open shipment';

  @override
  String get airChip => 'Air';

  @override
  String get airLockedNote =>
      'Departed. The list is the record of what went; the shipped date and the notes stay open.';

  @override
  String get airCustomsList => 'Customs list';

  @override
  String get deliverRefusalAirWaybillInvalid =>
      'Enter an air waybill of 6 to 20 letters, digits or dashes.';

  @override
  String get deliverRefusalPhotoInvalid =>
      'One of the photos could not be used. Add it again.';

  @override
  String get deliverRefusalPhotoRequired =>
      'Add at least one photo of the package.';

  @override
  String get deliverRefusalContentsInvalid =>
      'Check the item list: a name up to 60 characters, a quantity from 1 to 99, and an optional serial number.';

  @override
  String get deliverRefusalWeightInvalid =>
      'Enter a weight between 0.1 and 2000 lb.';

  @override
  String get deliverRefusalDeclaredValueInvalid =>
      'Enter a declared value of \$0 or more.';

  @override
  String get deliverRefusalPickupCodeInvalid =>
      'The pickup code does not match. Ask the receiver for the code in their message, or deliver without a code.';

  @override
  String get deliverRefusalOverrideIncomplete =>
      'Delivering without a code needs the name of the person collecting and a photo.';

  @override
  String get deliverRefusalCollectedCentsInvalid =>
      'Enter the amount collected in dollars, zero or more.';

  @override
  String get deliverRefusalProofSettingsInvalid =>
      'Check the proof settings: each switch is on or off.';

  @override
  String get deliverRefusalSenderProblem =>
      'The sender reported a problem with this package. Check with them before it goes on.';

  @override
  String get deliverPickupCodeLabel => 'Pickup code';

  @override
  String get deliverPickupCodeHelper =>
      'The 4 digits in the receiver’s message.';

  @override
  String get deliverPickupCodeIncomplete => 'Enter the 4-digit code.';

  @override
  String get deliverWithoutCodeTitle => 'Deliver without a code';

  @override
  String get deliverWithoutCodeNote =>
      'Type who is collecting it and take their photo. The package will show “Delivered without code”.';

  @override
  String get deliverCollectorLabel => 'Who collected it';

  @override
  String get deliverPhotoLabel => 'Photo of the person collecting';

  @override
  String get deliverTakePhoto => 'Take a photo';

  @override
  String get deliverRetakePhoto => 'Retake';

  @override
  String get deliverPhotoUploading => 'Uploading the photo…';

  @override
  String get deliverPhotoAdded => 'Photo added';

  @override
  String get deliverPhotoFailed => 'Couldn’t add the photo. Try again.';

  @override
  String get deliverCollectedNowLabel => 'Collected now (USD)';

  @override
  String get deliverCollectedNowHelper =>
      'Optional. Whole dollars collected at handover.';

  @override
  String deliverOwes(String amount) {
    return 'Owes $amount';
  }

  @override
  String get deliverCollectedNowInvalid => 'Enter whole dollars, zero or more.';

  @override
  String deliverDoneCollected(String amount) {
    return 'Delivered · $amount collected';
  }

  @override
  String get deliverWithoutCodePill => 'Delivered without code';

  @override
  String get deliverPhotoOfCollector => 'Photo of the person who collected it';

  @override
  String get deliverHomeTitle => 'Deliveries';

  @override
  String get deliverHomeSubtitle =>
      'Hand packages over to the people collecting them.';

  @override
  String get deliverToHandOver => 'To hand over';

  @override
  String get deliverToHandOverEmpty => 'Nothing to hand over right now.';

  @override
  String get deliverToHandOverEmptyHint =>
      'Packages appear here once their shipment or container is ready for pickup.';

  @override
  String get deliverScan => 'Scan a label';

  @override
  String get deliverEnterCode => 'Enter a code';

  @override
  String get deliverEnterCodeHint => 'CL-XXXXXX';

  @override
  String get deliverCodeInvalid => 'That is not a package code.';

  @override
  String get deliverFind => 'Find';

  @override
  String get deliverShipment => 'Shipment';

  @override
  String get deliverContainer => 'Container';

  @override
  String deliverPieces(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces',
      one: '1 piece',
    );
    return '$_temp0';
  }

  @override
  String get deliverCouldNotLoad =>
      'Couldn’t load the deliveries. Check your connection and try again.';

  @override
  String get deliverRetry => 'Retry';

  @override
  String get deliverDetails => 'Details';

  @override
  String get proofSettingTitle => 'Proof';

  @override
  String get proofSettingPhotosRequired => 'Photos required at drop-off';

  @override
  String get proofSettingPhotosRequiredNote =>
      'Staff must add at least one photo before a counter package is saved.';

  @override
  String get proofSettingSenderConfirm =>
      'Ask the sender to confirm by WhatsApp';

  @override
  String get proofSettingSenderConfirmNote =>
      'Right after drop-off, the sender gets the first photo and the item list on WhatsApp, with two buttons: OK and Something’s wrong.';

  @override
  String get proofSettingPickupCode => 'Pickup code at delivery';

  @override
  String get proofSettingPickupCodeNote =>
      'Each package gets a 4-digit code sent to the receiver; your agent asks for it at handover.';

  @override
  String get lookupTitle => 'Enter the customer’s code';

  @override
  String get lookupHint =>
      'Type the code on the customer’s request, like R-K7M4P.';

  @override
  String get lookupCodeLabel => 'Request code';

  @override
  String get lookupCodeInvalid =>
      'A request code has 5 letters or digits, like R-K7M4P.';

  @override
  String get lookupFind => 'Find the request';

  @override
  String get lookupFinding => 'Looking up…';

  @override
  String get lookupNotFound => 'No request with that code for this business.';

  @override
  String get pmeModeSoFar => 'So far';

  @override
  String get pmeModeWholeMonth => 'Whole month (estimate)';

  @override
  String pmeEstimateNote(String lastDay) {
    return 'Estimate: cars still parked are counted to $lastDay. Nothing is saved.';
  }

  @override
  String pmeEstimateHeader(String lastDay) {
    return 'ESTIMATE — whole month, cars still parked counted to $lastDay';
  }

  @override
  String get pmeExpensesTitle => 'Expenses you paid for the lot';

  @override
  String get pmeLessExpenses => 'Less expenses';

  @override
  String pmeLessExpensesAmount(String amount) {
    return 'Less expenses −$amount';
  }

  @override
  String get pmeLessStaffExpenses => 'Less staff expenses';

  @override
  String get pmeLotExpense => 'Lot expense';

  @override
  String get pmeEarlierExpenses => 'Expenses from earlier months';

  @override
  String pmeExpenseLinesCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count expenses this month',
      one: '1 expense this month',
    );
    return '$_temp0';
  }

  @override
  String get pmeExpensesUnavailable =>
      'Staff expenses could not be loaded, so bills are shown before expenses.';

  @override
  String get pmeBusinessOwes => 'Business owes';

  @override
  String get pmeBusinessOwesHint =>
      'Lot expenses staff paid out of their own pocket, after their parking bill and the business money they hold.';

  @override
  String get pmeBusinessOwesNone => 'The business owes its staff nothing.';

  @override
  String get pmeOwesHolds => 'holds for the business';

  @override
  String get pmeOwesOwed => 'owed';

  @override
  String get pmeOwesSettledUp => 'Settled up';

  @override
  String pmeOwesCashLine(String owed, String held) {
    return 'Expenses owed $owed · Holding $held';
  }

  @override
  String pmeOwesStaffHold(String amount) {
    return 'Staff hold $amount';
  }

  @override
  String get pmeOwesCashChecking => 'Checking the cash staff hold…';

  @override
  String get pmeOwesCashFailed =>
      'The cash staff hold could not be checked; showing expenses only.';

  @override
  String get pmeOwesCashAsOf =>
      'Cash held is as of today, from Staff balances.';

  @override
  String get pmeNoParkingBill => 'No parking bill';

  @override
  String get pmePaidBack => 'Paid back';

  @override
  String pmePaidBackSubtitle(String name, String amount) {
    return '$name · owed $amount';
  }

  @override
  String get pmePaidBackHint =>
      'Record the money given back to them. It comes off what the business owes.';

  @override
  String get pmePaidBackAmount => 'Amount given';

  @override
  String get pmePaidBackGivenBy => 'Given by';

  @override
  String get pmePaidBackWho => 'Who gave the money';

  @override
  String get pmePaidBackSayWho => 'Say who gave the money.';

  @override
  String pmePaidBackAmountInvalid(String amount) {
    return 'Enter an amount above \$0.00, up to $amount.';
  }

  @override
  String pmePaidBackDone(String amount) {
    return 'Paid back $amount recorded.';
  }

  @override
  String get pmeRepaymentsThisMonth => 'Paid back this month';

  @override
  String pmeGivenByName(String name) {
    return 'by $name';
  }

  @override
  String get pmeVoidRepaymentTitle => 'Void this payment?';

  @override
  String pmeVoidRepaymentBody(String amount, String name) {
    return '$amount given to $name will count as not paid back. Nothing is deleted.';
  }

  @override
  String get pmeRepaymentVoided => 'Payment voided.';

  @override
  String get pmeRefusalRepaymentAmountInvalid =>
      'Enter an amount above \$0.00.';

  @override
  String get pmeRefusalRepaymentExceedsCredit =>
      'That is more than the business owes them for expenses.';

  @override
  String get pmeRefusalRepaymentNotFound => 'That payment could not be found.';

  @override
  String get pmeRefusalRepaymentVoided => 'That payment was already voided.';

  @override
  String get pmeRefusalRepaymentMethodInvalid =>
      'Pick how the money was given.';

  @override
  String get pmeRefusalRepaymentDateInvalid =>
      'That date is not valid, or it is after today.';

  @override
  String get pmeRefusalLinkCustomerInvalid =>
      'That parking customer could not be found.';

  @override
  String get pmeRefusalStaffActionInvalid =>
      'That action is not available. Update the app and try again.';

  @override
  String get pmeRefusalStaffNotMember =>
      'That person is not on this business\'s team.';

  @override
  String voidedNoteBy(String name) {
    return 'by $name';
  }

  @override
  String get lotVoidLine => 'Void line';

  @override
  String get lotVoidLineTitle => 'Void this line';

  @override
  String get lotVoidLineExplain =>
      'Void this line — it stays on the record (struck through) and drops out of every month\'s totals. It is never deleted.';

  @override
  String get lotLineVoidedStatus => 'Voided';

  @override
  String get lotVoidLineDone => 'Line voided.';

  @override
  String get lotErrLineHasPurchases => 'Void this line\'s purchases first.';

  @override
  String get lotErrLineVoided => 'This line was already voided.';

  @override
  String get lotErrLineNotFound => 'This line no longer exists.';

  @override
  String get parkingVoid => 'Void';

  @override
  String get parkingVoidTitle => 'Void this car';

  @override
  String get parkingVoidExplain =>
      'Void this car — it stays on the record (struck through) and drops out of the totals; it is never deleted. Other staff see who voided it and why.';

  @override
  String get parkingVoidedStatus => 'Voided';

  @override
  String get parkingVoidDone => 'Car voided.';

  @override
  String get parkingVoidedLocked =>
      'This car was voided. It stays on the record but no longer counts anywhere, and it can no longer be changed.';

  @override
  String get parkingErrCarVoided =>
      'This car was voided and can no longer be changed.';

  @override
  String get parkingErrCarNotFound => 'This car could not be found.';

  @override
  String get parkingKindVoided => 'Voided';

  @override
  String get lotStopAfterMonth => 'Stop after this month';

  @override
  String get lotStopLineTitle => 'Stop this line';

  @override
  String lotStopLineExplain(String line, String month) {
    return '$line stops after $month. Earlier months stay as they are.';
  }

  @override
  String get lotStopLineConfirm => 'Stop';

  @override
  String get lotStopLineDone => 'Line stopped.';

  @override
  String lotStoppedAfter(String month) {
    return 'Stopped after $month';
  }

  @override
  String get lotLineStoppedStatus => 'Stopped';

  @override
  String get lotResumeLine => 'Resume';

  @override
  String get lotResumeLineTitle => 'Resume this line';

  @override
  String lotResumeLineExplain(String line) {
    return '$line counts again every month, with no end.';
  }

  @override
  String get lotResumeLineDone => 'Line resumed.';

  @override
  String get lotErrEndMonthInvalid => 'Pick a valid month.';

  @override
  String get lotErrEndMonthBeforePurchases =>
      'This line has purchases after that month.';

  @override
  String get parkingWaSwitchTitle =>
      'Send WhatsApp messages to parking customers';

  @override
  String get parkingWaSwitchHelp =>
      'Customers get a message when their car is parked and a receipt with every payment. Nothing is sent while this is off.';

  @override
  String get parkingWaSwitchFailed =>
      'Could not change this setting. Try again.';

  @override
  String get parkingWaErrOwnerOnly =>
      'Only the business owner can change this.';

  @override
  String get parkingWaWelcomeButton => 'Send welcome to current customers';

  @override
  String get parkingWaWelcomeTitle => 'Welcome current customers';

  @override
  String get parkingWaWelcomeIntro =>
      'One WhatsApp message per phone number, listing that number\'s cars. It goes once and never automatically.';

  @override
  String get parkingWaWelcomeLoading => 'Finding your customers…';

  @override
  String get parkingWaWelcomeEmpty =>
      'No customers have a car in the lot right now.';

  @override
  String get parkingWaWelcomeLoadFailed =>
      'Could not load your customers. Try again.';

  @override
  String get parkingWaWelcomeSendFailed =>
      'The welcome could not be sent. Try again.';

  @override
  String get parkingWaWelcomeAlready => 'Already welcomed';

  @override
  String get parkingWaWelcomeSelectAll => 'Select all';

  @override
  String get parkingWaWelcomeSelectNone => 'Select none';

  @override
  String parkingWaWelcomeSendCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Send to $count customers',
      one: 'Send to 1 customer',
    );
    return '$_temp0';
  }

  @override
  String get parkingWaWelcomeSending => 'Sending…';

  @override
  String get parkingWaWelcomeResultTitle => 'Welcome sent';

  @override
  String parkingWaWelcomeResult(int sent, int skipped, int failed) {
    return 'Sent $sent · Skipped $skipped · Failed $failed';
  }

  @override
  String get parkingWaErrSwitchOff =>
      'WhatsApp messages are switched off for this business.';

  @override
  String get parkingWaErrWelcomeOwnerOnly =>
      'Only the business owner can send the welcome.';

  @override
  String get parkingWaMessagesTitle => 'WhatsApp messages';

  @override
  String get parkingWaKindParked => 'Car parked';

  @override
  String get parkingWaKindReceipt => 'Payment receipt';

  @override
  String get parkingWaKindWelcome => 'Welcome';

  @override
  String get parkingWaStatusQueued => 'Queued';

  @override
  String get parkingWaStatusSent => 'Sent';

  @override
  String get parkingWaStatusDelivered => 'Delivered';

  @override
  String get parkingWaStatusRead => 'Read';

  @override
  String get parkingWaStatusFailed => 'Failed';

  @override
  String get parkingWaStatusStopped => 'Stopped by the customer';

  @override
  String get parkingWaStatusSkipped => 'Skipped';

  @override
  String get parkingTrackMoneyTitle => 'Parking balance';

  @override
  String get parkingTrackDailyRate => 'Daily rate';

  @override
  String get parkingTrackSince => 'Parked since';

  @override
  String get parkingTrackLeft => 'Left on';

  @override
  String get parkingTrackDaysSoFar => 'Days so far';

  @override
  String get parkingTrackDays => 'Days parked';

  @override
  String get parkingTrackAmountSoFar => 'Amount so far';

  @override
  String get parkingTrackAmount => 'Total amount';

  @override
  String get parkingTrackPaid => 'Paid';

  @override
  String get parkingTrackBalanceNow => 'Balance owed now';

  @override
  String get parkingTrackBalance => 'Balance owed';

  @override
  String get parkingTrackPaidInFull => 'Paid in full';

  @override
  String get shipsByLabel => 'Ships by';

  @override
  String get shipsByAirBadge => 'Air';

  @override
  String get wpkErrShipModeMismatch =>
      'This package is marked to go by sea; this is a flight. Change the package\'s Ships by first.';

  @override
  String get wpkErrShipModeMismatchAir =>
      'This package is marked to go by air; this is a sea container. Change the package\'s Ships by first.';

  @override
  String get wpkErrShipModeLocked =>
      'This package is on a container already, so it goes the way that one goes. Take it off first to change Ships by.';

  @override
  String get wpkErrShipModeInvalid =>
      'Choose how the package ships: sea or air.';

  @override
  String get wpkBlockedShipsBySea => 'Ships by sea; this is a flight';

  @override
  String get wpkBlockedShipsByAir => 'Ships by air; this is a sea container';

  @override
  String get sbalTitle => 'Staff balances';

  @override
  String get sbalMenuSubtitle => 'Who holds money, who owes, who is owed';

  @override
  String get sbalBusinessAccount => 'Business account';

  @override
  String sbalWaitingBadge(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count waiting on you',
      one: '1 waiting on you',
    );
    return '$_temp0';
  }

  @override
  String get sbalIntro =>
      'What each person holds of the business\'s money, what they owe for parking, and what the business owes them for expenses.';

  @override
  String get sbalHolds => 'Holds';

  @override
  String get sbalParking => 'Parking';

  @override
  String get sbalExpensesOwed => 'Expenses owed';

  @override
  String get sbalNet => 'Net';

  @override
  String sbalOwes(Object amount) {
    return 'owes $amount';
  }

  @override
  String sbalIsOwed(Object amount) {
    return 'is owed $amount';
  }

  @override
  String get sbalSettled => 'all square';

  @override
  String get sbalLoadFailed =>
      'The balances could not be loaded. Check your connection and try again.';

  @override
  String get sbalTryAgain => 'Try again';

  @override
  String get sbalEmpty => 'No one on the team yet.';

  @override
  String sbalAsOf(Object time) {
    return 'As of $time';
  }

  @override
  String get sbalWaitingOnYou => 'Waiting on you';

  @override
  String get sbalOtherPending => 'Other handovers waiting';

  @override
  String get sbalHandOver => 'Hand over money';

  @override
  String get sbalOpening => 'Opening amount';

  @override
  String get sbalConfirm => 'Confirm received';

  @override
  String get sbalDecline => 'Decline';

  @override
  String get sbalVoid => 'Void';

  @override
  String sbalHandedLine(Object from, Object amount, Object to) {
    return '$from handed $amount to $to';
  }

  @override
  String sbalOpeningLine(Object name, Object amount) {
    return '$name · opening amount $amount';
  }

  @override
  String get sbalStatusPending => 'Waiting for confirmation';

  @override
  String get sbalStatusConfirmed => 'Confirmed';

  @override
  String get sbalStatusDeclined => 'Declined';

  @override
  String get sbalStatusVoided => 'Voided';

  @override
  String get sbalMethodCash => 'Cash';

  @override
  String get sbalMethodZelle => 'Zelle';

  @override
  String get sbalMethodCheck => 'Check';

  @override
  String get sbalMethodDeposit => 'Deposit';

  @override
  String get sbalMethodOther => 'Other';

  @override
  String get sbalViewPhoto => 'View photo';

  @override
  String get sbalPhotoOpenFailed => 'The photo could not be opened.';

  @override
  String get sbalDetailCollected => 'Collected from customers';

  @override
  String get sbalDetailHandedOut => 'Handed over';

  @override
  String get sbalDetailReceived => 'Received from others';

  @override
  String get sbalDetailPendingOut => 'Handed over, not confirmed yet';

  @override
  String get sbalDetailPendingIn => 'Coming in, not confirmed yet';

  @override
  String get sbalDetailHolds => 'Holds now';

  @override
  String get sbalDetailParking => 'Parking bill (after expenses)';

  @override
  String get sbalDetailExpensesPaid => 'Expenses they paid for the lot';

  @override
  String get sbalUsedForParking => 'Used for their own parking';

  @override
  String get sbalMonthByMonth => 'Month by month';

  @override
  String get sbalCollected => 'Collected';

  @override
  String get sbalBillsPaid => 'Bills paid';

  @override
  String get sbalOwnParking => 'Own parking';

  @override
  String get sbalThatMonth => 'That month';

  @override
  String get sbalRunningTotal => 'Running total';

  @override
  String sbalRunningOwes(Object amount) {
    return 'Owes $amount';
  }

  @override
  String sbalRunningBusinessOwes(Object amount) {
    return 'Business owes $amount';
  }

  @override
  String get sbalRunningSettled => 'Settled';

  @override
  String sbalCollectedOn(Object date) {
    return 'collected $date';
  }

  @override
  String sbalHandedTo(Object name) {
    return 'To $name';
  }

  @override
  String sbalHandedFrom(Object name) {
    return 'From $name';
  }

  @override
  String get sbalPaidBack => 'Paid back';

  @override
  String get sbalMonthlyTag => 'monthly';

  @override
  String get sbalDetailExpensesOwed => 'Expenses the business owes them';

  @override
  String get sbalHistory => 'History';

  @override
  String get sbalHistoryEmpty => 'Nothing recorded yet.';

  @override
  String sbalBusinessAccountReceived(Object amount) {
    return 'Received so far: $amount';
  }

  @override
  String sbalBusinessAccountComing(Object amount) {
    return 'On the way: $amount';
  }

  @override
  String get sbalTo => 'Handed to';

  @override
  String get sbalChoosePerson => 'Choose who';

  @override
  String get sbalAmount => 'Amount (US dollars)';

  @override
  String get sbalMethod => 'How you gave it';

  @override
  String get sbalNote => 'Note (optional)';

  @override
  String get sbalAddPhoto => 'Add a photo of the slip';

  @override
  String get sbalRetakePhoto => 'Retake photo';

  @override
  String get sbalPhotoAdded => 'Photo added';

  @override
  String get sbalPhotoFailed => 'The photo could not be added. Try again.';

  @override
  String get sbalSendForConfirmation => 'Send for confirmation';

  @override
  String get sbalHandOverHint =>
      'It stays pending until the person who receives it confirms.';

  @override
  String sbalHandOverDone(Object amount, Object to) {
    return 'Handover of $amount sent to $to. They need to confirm it.';
  }

  @override
  String get sbalAmountInvalid => 'Enter an amount above \$0.00.';

  @override
  String get sbalSayWho => 'Choose who you handed it to.';

  @override
  String get sbalOpeningHint =>
      'What this person already handed over before Staff balances existed. It is recorded and confirmed in one step.';

  @override
  String get sbalOpeningPerson => 'Person';

  @override
  String get sbalOpeningSave => 'Record opening amount';

  @override
  String sbalOpeningDone(Object amount, Object name) {
    return 'Opening amount of $amount recorded for $name.';
  }

  @override
  String get sbalConfirmDone => 'Marked as received.';

  @override
  String get sbalDeclineTitle => 'Decline this handover?';

  @override
  String sbalDeclineBody(Object from, Object amount) {
    return '$from will see that you did not receive $amount.';
  }

  @override
  String get sbalDeclineNote => 'Why (optional)';

  @override
  String get sbalDeclineDone => 'Handover declined.';

  @override
  String get sbalVoidTitle => 'Void this handover?';

  @override
  String sbalVoidBody(Object amount) {
    return 'The $amount handover will count as never given. Nothing is deleted.';
  }

  @override
  String get sbalVoidReason => 'Reason (optional)';

  @override
  String get sbalVoidDone => 'Handover voided.';

  @override
  String get sbalRefusalToSelf => 'You cannot hand money to yourself.';

  @override
  String get sbalRefusalAmountInvalid =>
      'That amount is not valid. Enter an amount above \$0.00.';

  @override
  String get sbalRefusalMethodInvalid =>
      'Choose how the money was handed over.';

  @override
  String get sbalRefusalReceiverInvalid =>
      'That person is not on this business\'s team.';

  @override
  String get sbalRefusalNotReceiver =>
      'Only the person receiving this (or the owner, for the business account) can answer it.';

  @override
  String get sbalRefusalNotPending =>
      'This handover was already answered. Refresh to see where it stands.';

  @override
  String get sbalRefusalOpeningOwnerOnly =>
      'Only the owner can record an opening amount.';

  @override
  String get parkingInvPayTitle => 'Payment instructions';

  @override
  String get parkingInvPayHelp =>
      'Printed on each monthly invoice under the balance due and sent with it. It has its own Save button, separate from the profile\'s.';

  @override
  String get parkingInvPayHint =>
      'Pay at the office, or Zelle 347-xxx-xxxx (Business name)';

  @override
  String get parkingInvPaySave => 'Save instructions';

  @override
  String get parkingInvPaySaved => 'Payment instructions saved.';

  @override
  String get parkingInvPaySaveFailed =>
      'Could not save the payment instructions. Try again.';

  @override
  String get parkingInvErrPayInvalid =>
      'Payment instructions can be at most 300 characters.';

  @override
  String get parkingInvErrOwnerOnly =>
      'Only the business owner can send invoices.';

  @override
  String get parkingInvErrMonthInvalid =>
      'Only the month that just ended can be invoiced.';

  @override
  String get parkingInvCardTitle => 'Send invoices';

  @override
  String get parkingInvCardIntro =>
      'One WhatsApp invoice per customer who owes money or still has a car parked, covering all their cars. Anything not sent by the 3rd goes out automatically.';

  @override
  String parkingInvRunNone(String month) {
    return '$month: invoices not prepared yet. You can still review and send them.';
  }

  @override
  String parkingInvRunReady(String month, int count, String total) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count customers',
      one: '1 customer',
    );
    return '$month: ready to send · $_temp0 · $total due';
  }

  @override
  String parkingInvRunSending(String month) {
    return '$month: sending invoices…';
  }

  @override
  String parkingInvRunSentAuto(String date) {
    return 'Sent on $date automatically';
  }

  @override
  String parkingInvRunSentBy(String date, String name) {
    return 'Sent on $date by $name';
  }

  @override
  String parkingInvRunSentOn(String date) {
    return 'Sent on $date';
  }

  @override
  String get parkingInvReview => 'Review and send';

  @override
  String parkingInvSheetTitle(String month) {
    return 'Invoices · $month';
  }

  @override
  String get parkingInvSheetIntro =>
      'One WhatsApp invoice per phone number. Customers who already got this month\'s invoice are greyed out and unticked.';

  @override
  String get parkingInvLoading => 'Preparing the list…';

  @override
  String get parkingInvEmpty => 'Nobody needs an invoice for this month.';

  @override
  String get parkingInvLoadFailed => 'Could not load the invoices. Try again.';

  @override
  String get parkingInvSendFailed =>
      'The invoices could not be sent. Try again.';

  @override
  String get parkingInvAlreadySent => 'Invoice already sent';

  @override
  String parkingInvDue(String total) {
    return '$total due';
  }

  @override
  String parkingInvSendCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Send $count invoices',
      one: 'Send 1 invoice',
    );
    return '$_temp0';
  }

  @override
  String get parkingInvResultTitle => 'Invoices sent';

  @override
  String parkingInvRemaining(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count invoices are still waiting.',
      one: '1 invoice is still waiting.',
    );
    return '$_temp0 Send again to continue.';
  }

  @override
  String get parkingInvSendRest => 'Send the rest';

  @override
  String parkingInvCustomerStatus(String status) {
    return 'Invoice: $status';
  }

  @override
  String get parkingWaKindInvoice => 'Monthly invoice';

  @override
  String get pmeRecordPayment => 'Record a payment';

  @override
  String get pmeBillPaymentHint =>
      'Type what the customer paid. It pays this bill\'s cars and jobs oldest first.';

  @override
  String get pmeBillPaymentAmount => 'Amount received';

  @override
  String pmeBillPaymentUpTo(String amount) {
    return 'This bill can take up to $amount here.';
  }

  @override
  String get pmeBillPaymentPaysOff => 'Pays off';

  @override
  String get pmeBillPaymentFull => 'paid';

  @override
  String pmeBillPaymentLeft(String amount) {
    return 'Left on the bill: $amount';
  }

  @override
  String pmeBillPaymentRecorded(String amount, String left) {
    return 'Recorded $amount. $left left on the bill.';
  }

  @override
  String pmeBillPaymentRecordedPaid(String amount) {
    return 'Recorded $amount. The bill is paid in full.';
  }

  @override
  String get pmeBillPaymentReceiptFailed =>
      'The WhatsApp receipt did not send.';

  @override
  String get pmeBillPaymentNoAmount => 'Enter the amount received.';

  @override
  String pmeBillPaymentMoreThanOwed(String amount) {
    return 'That is more than this bill owes ($amount). Record what is owed and give the rest back.';
  }

  @override
  String get pmeBillPaymentNothingToPay =>
      'Nothing on this bill can be paid here.';

  @override
  String get pmeBillPaymentCustomerNotFound =>
      'This customer has no bill for this month.';

  @override
  String get pmeBillPaymentBillChanged =>
      'The bill changed while you were on it. Check the new amounts and try again.';

  @override
  String get pmeBillPaymentReceiverRequired =>
      'Say who took the money so it can be reconciled.';

  @override
  String get pmeBillPaymentMonthInvalid => 'Pick a month that has started.';

  @override
  String get pmeBillPaymentNotFound => 'This payment was not found.';

  @override
  String get pmeBillPaymentAlreadyUndone => 'This payment was already undone.';

  @override
  String get pmeBillPaymentSettledSince =>
      'A car or job in this payment was marked paid in full afterwards. Undo that first.';

  @override
  String get pmeBillPaymentLedgerRequired =>
      'This payment covers lot activities: it needs the ledger permission.';

  @override
  String get pmeBillPaymentsTitle => 'Payments on this bill';

  @override
  String pmeBillPaymentReceivedBy(String name) {
    return 'Received by $name';
  }

  @override
  String pmeBillPaymentPaidFor(String what) {
    return 'Paid: $what';
  }

  @override
  String get pmeBillPaymentUndo => 'Undo';

  @override
  String pmeBillPaymentUndone(String date) {
    return 'Undone · $date';
  }

  @override
  String get pmeBillPaymentUndoTitle => 'Undo this payment?';

  @override
  String pmeBillPaymentUndoBody(String amount) {
    return 'Undo this $amount payment? It comes off every car and job it paid.';
  }

  @override
  String get pmeBillPaymentUndoDone => 'Payment undone.';

  @override
  String get parkingWhoseCar => 'Whose car?';

  @override
  String get parkingWhoseCarSomeoneElse => 'Someone else';

  @override
  String get parkingWhoseCarTeamMember => 'Team member';

  @override
  String get parkingTeamMemberPicker => 'Pick the team member';

  @override
  String get parkingTeamMemberRequired => 'Pick a team member.';

  @override
  String get parkingTeamMemberHint =>
      'Their parking goes on their Staff balances. No WhatsApp is sent.';

  @override
  String get parkingTeamTag => 'Team';

  @override
  String get spkStepMode => 'How should it travel?';

  @override
  String get spkModeSea => 'Sea';

  @override
  String get spkModeAir => 'Air';

  @override
  String get spkModeBySea => 'By sea';

  @override
  String get spkModeByAir => 'By air';

  @override
  String get spkShippingLabel => 'Shipping';

  @override
  String spkItemsIntro(String country) {
    return 'Add what you are sending. Prices come from the businesses that ship to $country.';
  }

  @override
  String spkUpToLbEach(String lb) {
    return 'Up to $lb lb each';
  }

  @override
  String get spkOneMore => 'One more';

  @override
  String get spkOneLess => 'One less';

  @override
  String get spkByWeightTitle => 'Priced by weight';

  @override
  String get spkByWeightHint =>
      'Choose what it is, then a size or type the pounds.';

  @override
  String spkAddWeight(String category) {
    return 'Add $category';
  }

  @override
  String get spkWeightLabel => 'Weight (lb)';

  @override
  String spkSizeButton(String name, String lb) {
    return '$name · $lb lb';
  }

  @override
  String get spkRemoveWeight => 'Remove';

  @override
  String get spkBarrelRowNote =>
      'Each barrel has the price of the business you choose.';

  @override
  String get spkElseTitle => 'Something else';

  @override
  String get spkElseNote =>
      'Describe it and add photos if you like. The business sends you a price.';

  @override
  String get spkElseAdd => 'Add something else';

  @override
  String get spkPickUp => 'Collect from me';

  @override
  String get spkPickUpNote => 'The business comes and gets it';

  @override
  String get spkPickupAddressTitle => 'Where should they pick it up?';

  @override
  String get spkSeePrices => 'See prices';

  @override
  String get spkSeePricesBusy => 'Checking…';

  @override
  String get spkStepCompare => 'Compare prices';

  @override
  String get spkStepYourPrice => 'Your price';

  @override
  String get spkSortBest => 'Best match';

  @override
  String get spkSortPrice => 'Lowest price';

  @override
  String get spkSortRating => 'Highest rated';

  @override
  String get spkSortSoonest => 'Soonest departure';

  @override
  String get spkFilterPicksUp => 'Offers pickup';

  @override
  String get spkFilterPaysBack => 'Pays back if lost';

  @override
  String get spkFilterRated => 'Has a rating';

  @override
  String spkRowAbout(String total) {
    return 'about $total';
  }

  @override
  String spkRowPriced(String items) {
    return 'Priced: $items';
  }

  @override
  String spkRowWaiting(String items) {
    return 'The business will send a price for: $items';
  }

  @override
  String get spkRowPickupName => 'Pickup';

  @override
  String get spkRowToQuote => 'Sends you a price';

  @override
  String spkRating(String rating, String count) {
    return '★ $rating ($count)';
  }

  @override
  String get spkNoRating => 'No ratings yet';

  @override
  String spkNextFlight(String date) {
    return 'Next flight: $date';
  }

  @override
  String spkNextContainer(String date) {
    return 'Next container: $date';
  }

  @override
  String spkAroundDate(String date) {
    return 'around $date';
  }

  @override
  String get spkDepartureUnconfirmed => 'Departure date not confirmed';

  @override
  String get spkNoPickupThere => 'Doesn’t pick up there';

  @override
  String get spkNoDropOff => 'Doesn’t take drop-offs';

  @override
  String spkPickupIncluded(String fee) {
    return 'Pickup fee: $fee';
  }

  @override
  String get spkPickupFeePending => 'Pickup fee: the business will confirm it';

  @override
  String spkNoBusinessSea(String country) {
    return 'No business takes packages to $country by sea yet.';
  }

  @override
  String spkNoBusinessAir(String country) {
    return 'No business takes packages to $country by air yet.';
  }

  @override
  String get spkNoRowsFiltered => 'No business matches these filters.';

  @override
  String get spkAddItemsHint => 'Add what you are sending to see prices.';

  @override
  String get spkChooseHint => 'Tap a business to choose it.';

  @override
  String get spkStepWhenBring => 'When will you bring it?';

  @override
  String get spkStepWhenPickup => 'When should they pick it up?';

  @override
  String get spkWindowTitle => 'Time window';

  @override
  String get spkWindowNote =>
      'Choose a 2-hour window. You can change it later.';

  @override
  String get spkPickDayFirst => 'Choose a day to see the times.';

  @override
  String get spkNoWindowsLeft => 'No time left that day. Pick another day.';

  @override
  String spkSendReadyBring(String total) {
    return 'Total $total.';
  }

  @override
  String spkSendReadyHandover(String total) {
    return 'Total $total.';
  }

  @override
  String spkSendReadyPickup(String total) {
    return 'Total $total.';
  }

  @override
  String get spkSendWeighed =>
      'Items priced by weight are weighed at the counter: the weight sets the final price.';

  @override
  String spkSendQuote(String business) {
    return 'You get $business’s price here in the app.';
  }

  @override
  String spkSentAllSetBring(String when, String where) {
    return 'You’re all set — bring it $when to $where.';
  }

  @override
  String spkSentAllSetPickup(String when, String where) {
    return 'You’re all set — they’ll pick it up $when at $where.';
  }

  @override
  String spkSentTotal(String total) {
    return 'Total: $total';
  }

  @override
  String spkSentToQuote(String business) {
    return 'You get $business’s price here in the app.';
  }

  @override
  String get spkStateConfirmedForm =>
      'You agreed to this price when you sent it';

  @override
  String spkPlannedForWindow(String day, String window) {
    return 'Planned for $day, $window';
  }

  @override
  String spkPickupFeeLine(String fee) {
    return 'Pickup fee $fee';
  }

  @override
  String spkNoteItem(String quantity, String unit) {
    return '$quantity × $unit';
  }

  @override
  String spkNoteExtra(String rate) {
    return 'Extra pounds are $rate per lb, weighed at drop-off.';
  }

  @override
  String get spkNoteExtraStaff =>
      'Extra weight is priced when the business weighs it.';

  @override
  String spkNotePerLb(String lb, String rate) {
    return '$lb lb at $rate per lb, weighed when received.';
  }

  @override
  String get spkReschedule => 'Pick a new time';

  @override
  String get spkRescheduleSave => 'Save new time';

  @override
  String get spkRescheduleDone => 'Your new time is saved.';

  @override
  String get spkErrShipMode => 'Choose Sea or Air.';

  @override
  String get spkErrAirUnavailable => 'This business does not ship by air.';

  @override
  String get spkErrWindow => 'Choose a time window.';

  @override
  String get spkErrQuantity => 'Choose how many (1 to 50).';

  @override
  String get spkErrWeight => 'Enter the weight in pounds (0.1 to 2,000).';

  @override
  String get spkErrCategory => 'Choose what kind of goods this is.';

  @override
  String get spkErrPickupOutOfArea =>
      'This business does not pick up in your area.';

  @override
  String get spkErrPickupOutOfRange =>
      'Your address is too far for this business to pick up.';

  @override
  String get spkErrPickupOrigin =>
      'This business cannot price pickups yet. Choose another business or bring it in.';

  @override
  String get spkErrChooseBusiness => 'Choose a business.';

  @override
  String get spkErrPhotoUpload => 'A photo could not be uploaded. Try again.';

  @override
  String get parkingFormerTeamTag => 'Former team member';

  @override
  String get boxDesignerLength => 'Length';

  @override
  String get boxDesignerWidth => 'Width';

  @override
  String get boxDesignerHeight => 'Height';

  @override
  String get boxDesignerInchesUnit => 'in';

  @override
  String get boxDesignerDrag => 'Drag to spin';

  @override
  String get boxDesignerFullScreen => 'See it full screen';

  @override
  String get boxDesignerScaleNote =>
      'A sneaker (12 in) and a person (5 ft 6 in) show the scale. Each floor square is 1 ft.';

  @override
  String get boxDesignerModelCredit =>
      '3D models: “Man” by Quaternius (CC0); “Sneakers” by Poly by Google (CC BY 3.0)';

  @override
  String boxDesignerSemantics(String dims) {
    return '3D box, $dims. Drag to spin it.';
  }

  @override
  String boxDesignerSemanticsScene(String dims) {
    return '3D view of your box, $dims, next to a person 5 ft 6 in tall. Drag to spin it.';
  }

  @override
  String get boxDesignerRange => 'Enter 1 to 120 inches.';

  @override
  String get boxDesignerTitle => 'Your box';

  @override
  String get boxDesignerUse => 'Use these inches';

  @override
  String boxBadgePrice(String size, String price) {
    return '$size · $price';
  }

  @override
  String boxBadgeFrom(String size, String price) {
    return '$size · from $price';
  }

  @override
  String boxBadgeQuote(String size) {
    return '$size · the business will quote';
  }

  @override
  String get boxLabelSmall => 'Small box';

  @override
  String get boxLabelMedium => 'Medium box';

  @override
  String get boxLabelLarge => 'Large box';

  @override
  String get boxLabelXl => 'Extra large box';

  @override
  String boxQuantityLine(int count, String label) {
    return '$count × $label';
  }

  @override
  String get boxFormTitle => 'Boxes';

  @override
  String get boxFormHint =>
      'Pick the picture closest to your box. Not sure of the size? Estimate it in 3D next to a person.';

  @override
  String get boxFormAdd => 'Add a box';

  @override
  String boxFormLine(int number) {
    return 'Box $number';
  }

  @override
  String get boxFormRemove => 'Remove this box';

  @override
  String get boxFormHowMany => 'How many';

  @override
  String get boxFormKnowInches => 'Not sure of the size? Estimate it in 3D';

  @override
  String get boxFormChangeInches => 'Change the inches';

  @override
  String get boxFormUsePicture => 'Choose a picture instead';

  @override
  String boxFormInchesSummary(String dims, String size) {
    return '$dims · $size';
  }

  @override
  String get boxFormErrSize => 'Choose a size or add the inches.';

  @override
  String get boxFormQuoteNote => 'The business will quote this size.';

  @override
  String payNowButton(String amount) {
    return 'Pay now $amount';
  }

  @override
  String get payNowOptional =>
      'Optional: pay by card now, or pay in person as usual.';

  @override
  String payNowPaid(String amount) {
    return 'Paid online $amount';
  }

  @override
  String payNowRefunded(String amount) {
    return 'Refunded $amount';
  }

  @override
  String payNowBalance(String amount) {
    return 'Balance due at the counter: $amount';
  }

  @override
  String get payNowCancelled => 'Payment link cancelled';

  @override
  String get payNowOpenFailed => 'Could not open the payment page. Try again.';

  @override
  String get payNowSwitchTitle => 'Pay now';

  @override
  String get payNowSwitchNote =>
      'Customers get an optional link to pay by card once the price is final. You pay the card fee (2.9% + 30¢). Without Stripe, Laawol collects and pays you every Monday.';

  @override
  String get payNowChargeDirect =>
      'Right now card payments go straight to your Stripe account.';

  @override
  String get payNowChargePlatform =>
      'Right now Laawol collects card payments and pays you every Monday.';

  @override
  String get payNowChipSent => 'Link sent';

  @override
  String get payNowResend => 'Send the link again';

  @override
  String get payNowResent => 'Payment link sent.';

  @override
  String get payNowRefund => 'Refund';

  @override
  String get payNowRefundTitle => 'Refund by card';

  @override
  String payNowRefundMessage(String max) {
    return 'Up to $max can go back to the customer’s card. The card fee stays with the business.';
  }

  @override
  String get payNowRefundAmount => 'Amount';

  @override
  String get payNowRefundReason => 'Reason';

  @override
  String payNowRefundDone(String amount) {
    return 'Refunded $amount.';
  }

  @override
  String payNowRefundDifference(String amount) {
    return 'The total is now lower than what was paid by card. Refund $amount?';
  }

  @override
  String get payNowErrNotPaid => 'Nothing was paid online on this request.';

  @override
  String get payNowErrTooMuch => 'That is more than was paid by card.';

  @override
  String get payNowErrInvalid => 'Enter an amount to refund.';

  @override
  String get payNowErrNotAllowed =>
      'Only the owner, an admin or staff who can void may refund.';

  @override
  String get boxSizesTitle => 'Box sizes';

  @override
  String get boxSizesHint =>
      'Laawol sets the sizes for every business. You set the price of each one. A customer’s inches pick the size.';

  @override
  String get boxSizesXlQuote => 'Extra large: you quote it';

  @override
  String get boxSee3d => 'See the 3D box';

  @override
  String get boxHide3d => 'Hide the 3D box';

  @override
  String boxDetailSize(String size) {
    return 'Size: $size';
  }

  @override
  String get payNowOpening => 'Opening…';

  @override
  String get pplErrBoxSizeInvalid => 'Choose a box size.';

  @override
  String get pplErrDimsInvalid =>
      'Box inches must be 1 to 120 in each direction.';

  @override
  String get pplErrBoxSizesSeaOnly => 'Box sizes are priced for Sea only.';

  @override
  String get pplErrBoxPriceInvalid =>
      'Enter a box price between \$0.01 and \$10,000.';

  @override
  String get pmeStatement => 'Statement';

  @override
  String get pmeOwesBusiness => 'Owes the business';

  @override
  String get pmeBusinessOwesThem => 'The business owes them';

  @override
  String get pmeSettled => 'Settled';

  @override
  String get pmeCashHeldTitle => 'Cash held for the business';

  @override
  String get pmeCashHeldNote =>
      'Money they took in for the business by the end of the month and have not handed over since';

  @override
  String get pmeCashHeldLoading => 'Checking the cash team members hold…';

  @override
  String get pmeCashHeldFailed =>
      'The cash team members hold could not be checked, so their bills show without it.';

  @override
  String get pmePdfStatementTitle => 'STATEMENT';

  @override
  String get pmePdfTeamMember => 'Team member';

  @override
  String get pmePdfCashHeld => 'Cash you hold for the business';

  @override
  String get pmePdfYouOwe => 'You owe the business';

  @override
  String get pmePdfBusinessOwesYou => 'The business owes you';

  @override
  String pmeIncludedInStatement(String name) {
    return 'Included in the statement of $name';
  }

  @override
  String pmeStatementParkingAndJobs(String amount) {
    return '$amount parking and jobs';
  }

  @override
  String pmeStatementExpenses(String amount) {
    return '− $amount expenses';
  }

  @override
  String pmeStatementCash(String amount) {
    return '$amount cash held';
  }

  @override
  String get myCardTitle => 'My card';

  @override
  String get myCardSubtitle =>
      'Your business card to share, save or add to your wallet';

  @override
  String get myCardScanHint => 'Scan to save my contact';

  @override
  String get myCardQrLabel => 'QR code that opens this card';

  @override
  String get myCardDirect => 'Direct';

  @override
  String get myCardOffice => 'Office';

  @override
  String get myCardShare => 'Share';

  @override
  String get myCardSaveContact => 'Save contact';

  @override
  String get myCardAddAppleWallet => 'Add to Apple Wallet';

  @override
  String get myCardAddGoogleWallet => 'Add to Google Wallet';

  @override
  String myCardShareMessage(String name, String link) {
    return 'My business card, $name: $link';
  }

  @override
  String myCardShareSubject(String name) {
    return '$name\'s business card';
  }

  @override
  String get myCardLoadFailed => 'We could not load your card. Try again.';

  @override
  String get myCardOffline =>
      'No connection. Check your internet and try again.';

  @override
  String get myCardNotTeamMember =>
      'Your account is not on a business team, so there is no card to show.';

  @override
  String get myCardWalletNotReady =>
      'Wallet cards are not available yet. Try again later.';

  @override
  String get myCardWalletFailed =>
      'We could not open your wallet card. Try again.';

  @override
  String get myCardShareFailed => 'We could not share your card. Try again.';

  @override
  String get myCardSaveFailed => 'We could not prepare the contact. Try again.';

  @override
  String get myCardBusinessNotApproved => 'Your business is not approved yet.';

  @override
  String get myCardEditPhones => 'Edit my numbers';

  @override
  String get myCardPhonesTitle => 'My numbers';

  @override
  String get myCardPhonesOwnNote =>
      'Your sign-in number is always on your card';

  @override
  String get myCardPhonesIntro =>
      'Add up to 3 more numbers to show on your card, like WhatsApp or a number abroad.';

  @override
  String get myCardPhoneLabelField => 'Label';

  @override
  String get myCardPhoneLabelHint => 'Optional, like Guinea';

  @override
  String get myCardPhoneNumberField => 'Phone number';

  @override
  String get myCardPhoneChipWhatsApp => 'WhatsApp';

  @override
  String get myCardPhoneChipMobile => 'Mobile';

  @override
  String get myCardPhoneChipHome => 'Home';

  @override
  String get myCardPhoneChipWork => 'Work';

  @override
  String get myCardPhoneDefaultLabel => 'Phone';

  @override
  String get myCardPhoneRemove => 'Remove this number';

  @override
  String get myCardPhoneAdd => 'Add a number';

  @override
  String get myCardPhonesSave => 'Save';

  @override
  String get myCardPhoneInvalid => 'This is not a phone number';

  @override
  String get myCardPhoneNeedsCountryCode => 'Add the country code, like +224';

  @override
  String get myCardPhonesTooMany => 'You can add up to 3 numbers.';

  @override
  String get myCardPhonesSaved => 'Your numbers are saved.';

  @override
  String get myCardPhonesSaveFailed =>
      'We could not save your numbers. Try again.';

  @override
  String get labelPrinterModelGeneric =>
      'Other 4 × 6 in Bluetooth printer (beta)';

  @override
  String get labelPrinterKindTitle => 'What kind of printer is this?';

  @override
  String get labelPrinterKindHint =>
      'The app does not know this printer by its name. Choose how it should talk to it.';

  @override
  String get labelPrinterKindM221 => 'Phomemo M221';

  @override
  String get labelPrinterKindM221Note =>
      'Product tags and small package labels.';

  @override
  String get labelPrinterKindGeneric =>
      'Other 4 × 6 in Bluetooth printer (beta)';

  @override
  String get labelPrinterKindGenericNote =>
      'Package labels at 4 × 6 in. Not tested on every printer.';

  @override
  String get labelPrinterGenericBeta =>
      'Beta: this sends 4 × 6 in labels to printers we have not tested, so it may not work with every printer. If a label does not print, tap “Send printer details” and send us the message.';

  @override
  String get labelPrinterSendDetails => 'Send printer details';

  @override
  String get labelPrinterSendDetailsBusy => 'Collecting details…';

  @override
  String get labelPrinterSendDetailsFailed =>
      'We could not collect the printer details. Try again.';

  @override
  String get labelPrinterDetailsSubject => 'Laawol printer details';

  @override
  String get labelPrinterGenericFailedHint =>
      'If it keeps failing, open Printer settings and tap “Send printer details” so we can add support for this printer.';

  @override
  String get parkingWaKindLeft => 'Car left';

  @override
  String get parkingWaSendButton => 'Send on WhatsApp';

  @override
  String get parkingWaSendSending => 'Sending…';

  @override
  String get parkingWaSendSent => 'Sent on WhatsApp.';

  @override
  String get parkingWaSendFailed =>
      'WhatsApp could not deliver the message. Check the number.';

  @override
  String get parkingWaSendStopped =>
      'This customer has stopped WhatsApp messages.';

  @override
  String get parkingWaSendError => 'Could not send the message. Try again.';

  @override
  String get parkingWaErrNotMessageable =>
      'This car\'s customer can\'t be messaged (a team member\'s car, a voided car, or an online booking).';

  @override
  String get parkingWaErrNoPhone =>
      'Add the customer\'s WhatsApp number first.';

  @override
  String get parkingWaErrNeedsCountryCode =>
      'Add the country code to the number.';

  @override
  String get parkingWaErrSendLimit =>
      'This car\'s message was sent 5 times today. Try again tomorrow.';

  @override
  String get parkingWaLastNone => 'WhatsApp: nothing sent yet.';

  @override
  String get parkingWaLastQueued => 'WhatsApp: sending…';

  @override
  String parkingWaLastSent(String when) {
    return 'WhatsApp: sent $when';
  }

  @override
  String get parkingWaLastFailed =>
      'WhatsApp: not delivered. Check the number.';

  @override
  String get parkingWaLastStopped => 'WhatsApp: the customer stopped messages.';

  @override
  String get parkingWaPhoneResent =>
      'Saved. The last message will be resent to the new number.';

  @override
  String get parkingErrContactTeamCar =>
      'A team member\'s car takes its name and number from the team member.';

  @override
  String get parkingErrContactNotBusiness =>
      'Only cars the business recorded can be changed here.';

  @override
  String get parkingErrContactPaymentLink =>
      'A payment link needs a phone number or an email address.';

  @override
  String get parkingPaidContactOnly =>
      'This parking has been paid for. Only the customer\'s name, phone and email can still be changed.';

  @override
  String get shhPackagesHereTitle => 'Packages here';

  @override
  String get shhSearchHint => 'Customer, receiver or phone';

  @override
  String get wpkUpdatesNoticeAir =>
      'The customer and the receiver get a WhatsApp message when the package is registered, when it is sent and when it arrives.';

  @override
  String get wpkRegisterSubtitleAir => 'It waits here until you send it.';

  @override
  String get shhPackagesHereSubtitle => 'Dropped off, waiting to leave.';

  @override
  String get shhOnTheWayTitle => 'On the way';

  @override
  String get shhOnTheWaySubtitle => 'Sent, until they arrive.';

  @override
  String get shhNothingOnTheWay =>
      'Nothing on the way. Send packages from Packages here.';

  @override
  String get shhMoneyTitle => 'Money';

  @override
  String get sndSendPackages => 'Send packages';

  @override
  String get sndSubtitle =>
      'Packages for one country leave together on one flight.';

  @override
  String get sndWhereTitle => 'Where are they going?';

  @override
  String sndCountryOption(String country, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages',
      one: '1 package',
    );
    return '$country · $_temp0';
  }

  @override
  String get sndSelectAll => 'Select all';

  @override
  String get sndSelectNone => 'Select none';

  @override
  String get sndFlightDate => 'Flight date';

  @override
  String get sndWaybillLabel => 'Airway bill number (optional)';

  @override
  String get sndWaybillHelp => '6 to 20 letters or numbers.';

  @override
  String get sndWaybillInvalid =>
      'Use 6 to 20 letters or numbers. Dashes are fine.';

  @override
  String sndSubmit(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages',
      one: '1 package',
    );
    return 'Send $_temp0';
  }

  @override
  String get sndSending => 'Sending…';

  @override
  String get sndTryAgain => 'Try again';

  @override
  String get sndResumeNote =>
      'The shipment is already started. Try again to finish sending.';

  @override
  String get sndSendAnywayTitle => 'Send anyway?';

  @override
  String sndSendAnywayMessage(String codes) {
    return 'The sender reported a problem with $codes. Send anyway?';
  }

  @override
  String get sndSendAnyway => 'Send anyway';

  @override
  String sndDone(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count packages sent',
      one: '1 package sent',
    );
    return '$_temp0';
  }

  @override
  String get sndTickOne => 'Tick at least one package.';

  @override
  String get sndFlightWord => 'Flight';

  @override
  String get proofErrWeightKg => 'Enter a weight between 0.1 and 900 kg.';

  @override
  String get deliverRefusalWeightKgInvalid =>
      'Enter a weight between 0.1 and 900 kg.';

  @override
  String get pplErrWeightKgInvalid => 'Enter the weight in kilos (0.1 to 900).';

  @override
  String get pplErrUnitInvalid => 'Choose pounds or kilos.';

  @override
  String get pplErrIncludedInvalidKg =>
      'The weight a price covers must be 0 to 500 kg.';

  @override
  String get pplErrPerKgInvalid =>
      'Enter a price per kilo between \$0.01 and \$1,000.';

  @override
  String get spkErrWeightKg => 'Enter the weight in kilos (0.1 to 900).';

  @override
  String get pplItemCoversKg => 'Covers up to (kg), optional';

  @override
  String get pplItemCoversHintKg =>
      'Each item up to this weight costs the fixed price. Extra kilos are charged at the category\'s price per kilo.';

  @override
  String pplItemCoversUpToKg(Object kg) {
    return 'up to $kg kg each';
  }

  @override
  String get pplPerKgTitle => 'Price per kilo';

  @override
  String get pplUnitTitle => 'Price list unit';

  @override
  String get pplUnitPerLb => 'per lb';

  @override
  String get pplUnitPerKg => 'per kg';

  @override
  String get pplUnitChangedKg =>
      'Your prices are now per kg. The amounts did not change. Check them.';

  @override
  String get pplUnitChangedLb =>
      'Your prices are now per lb. The amounts did not change. Check them.';

  @override
  String get pplWeightKg => 'Weight (kg)';

  @override
  String get proofUnitPounds => 'Weigh in pounds';

  @override
  String get proofUnitKilos => 'Weigh in kilos';

  @override
  String spkUpToKgEach(Object kg) {
    return 'Up to $kg kg each';
  }

  @override
  String get spkWeightKgLabel => 'Weight (kg)';

  @override
  String spkSizeButtonKg(String name, String kg) {
    return '$name · $kg kg';
  }

  @override
  String get spkByWeightHintKg =>
      'Choose what it is, then a size or type the kilos.';

  @override
  String spkNoteExtraKg(String rate) {
    return 'Extra kilos are $rate per kg, weighed at drop-off.';
  }

  @override
  String spkNotePerKg(String kg, String rate) {
    return '$kg kg at $rate per kg, weighed when received.';
  }

  @override
  String get spkUnitPounds => 'Pounds (lb)';

  @override
  String get spkUnitKilos => 'Kilos (kg)';

  @override
  String get pcsFromList => 'From the price list';

  @override
  String get pcsFromListItems => 'Items';

  @override
  String get pcsFromListByWeight => 'By weight';

  @override
  String get pcsFromListHowMany => 'How many';

  @override
  String pcsFromListPrice(String price) {
    return 'Price: $price';
  }

  @override
  String get pcsFromListUse => 'Use this price';

  @override
  String get pcsFromListBack => 'Back to the list';

  @override
  String get hflNeedsYou => 'Needs you';

  @override
  String get hflNeedsYouSubtitle =>
      'Payments to confirm, late drivers, paperwork';

  @override
  String get hflDrivers => 'Drivers';

  @override
  String get hflDriversSubtitle => 'Who drives which plate, who owes';

  @override
  String get hflPlates => 'Plates';

  @override
  String get hflPlatesSubtitle =>
      'Company, insurance and the car on each plate';

  @override
  String get hflPayments => 'Payments';

  @override
  String get hflPaymentsSubtitle => 'Who paid this week and this month';

  @override
  String get hflPaperwork => 'Paperwork';

  @override
  String get hflPaperworkSubtitle => 'Papers due soon or missing';

  @override
  String get hflMoreShipping => 'More shipping';

  @override
  String get hflMore => 'More';

  @override
  String get falTitle => 'Fleet alerts';

  @override
  String get falHelp =>
      'New plates, drivers and payments, grouped; anything that needs you at once.';

  @override
  String get falAll => 'Everything';

  @override
  String get falNeeds => 'Only what needs me';

  @override
  String get falOff => 'Off';

  @override
  String get nhmMainWorkTitle => 'Main work';

  @override
  String get nhmMainWorkHelp => 'The app\'s home opens on this.';

  @override
  String get prcSendReceipt => 'Send receipt';

  @override
  String get prcSheetTitle => 'Send the receipt';

  @override
  String prcSenderLine(String who) {
    return 'To the sender: $who';
  }

  @override
  String get prcSenderOnly => 'The receipt goes to the sender only.';

  @override
  String get prcWhatsApp => 'WhatsApp';

  @override
  String get prcWhatsAppNote => 'Recommended. Sent from the business number.';

  @override
  String get prcText => 'Text message';

  @override
  String get prcTextNote => 'Text the receipt link to the sender.';

  @override
  String get prcEmail => 'Email';

  @override
  String get prcEmailNote => 'Opens your mail app with the link filled in.';

  @override
  String get prcQr => 'Show QR code';

  @override
  String get prcQrNote => 'The customer scans it with their phone camera.';

  @override
  String get prcShare => 'Share';

  @override
  String get prcShareNote => 'Share the receipt link from this phone.';

  @override
  String get prcWorking => 'Working…';

  @override
  String get prcSentWhatsApp => 'Receipt sent on WhatsApp.';

  @override
  String get prcSentText => 'Receipt sent by text.';

  @override
  String get prcChannelWhatsApp => 'WhatsApp';

  @override
  String get prcChannelText => 'text';

  @override
  String prcStatusSent(String channel, String when) {
    return 'Receipt sent on $channel $when';
  }

  @override
  String prcStatusPending(String channel) {
    return 'Receipt on its way by $channel…';
  }

  @override
  String get prcStatusNotOnWhatsApp =>
      'This number is not on WhatsApp. Send the receipt by text or email, or show the QR.';

  @override
  String prcStatusFailed(String channel) {
    return 'The receipt could not be sent by $channel.';
  }

  @override
  String get prcRefNoPhone =>
      'This package has no sender phone number. Add one, or send the receipt by email or QR.';

  @override
  String get prcRefSmsOff =>
      'Texting from the business is not set up yet. Use Text message from this phone.';

  @override
  String get prcRefTooSoon =>
      'Just sent. Wait a minute before sending it again.';

  @override
  String get prcRefGone => 'This package was removed.';

  @override
  String get prcRefWhatsAppOff =>
      'WhatsApp is not connected for this business.';

  @override
  String get prcRefOther =>
      'Could not send the receipt. Check the connection and try again.';

  @override
  String get prcCouldNotOpenText =>
      'Could not open the Messages app on this phone.';

  @override
  String get prcCouldNotOpenMail => 'Could not open a mail app on this phone.';

  @override
  String get prcEmailAskTitle => 'Customer’s email';

  @override
  String get prcEmailAskHint => 'name@example.com';

  @override
  String get prcEmailInvalid => 'Enter a valid email address.';

  @override
  String get prcContinue => 'Continue';

  @override
  String get prcQrTitle => 'Receipt QR code';

  @override
  String get prcQrHint =>
      'Ask the customer to scan it with their phone camera to open the receipt.';

  @override
  String get prcQrLabel => 'QR code that opens the package receipt';

  @override
  String get prcSettingsTitle => 'Package receipts';

  @override
  String get prcSettingsNote =>
      'The “package received” confirmation always goes out by itself. This chooses whether the receipt goes with it.';

  @override
  String get prcModeButton => 'Staff press Send receipt';

  @override
  String get prcModeAuto => 'Send it automatically with the confirmation';

  @override
  String get prcSettingsOwnerOnly =>
      'Only the owner or an admin can change this.';

  @override
  String get prcSettingsFailed => 'Could not save. Try again.';

  @override
  String get prcSettingsLoadFailed => 'Could not load this setting.';

  @override
  String get ppmPriceLabel => 'Price for everything (\$)';

  @override
  String ppmCountLine(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pieces, one price',
      one: '1 piece, one price',
    );
    return '$_temp0';
  }

  @override
  String ppmNoteAdded(int added, String price, int total) {
    String _temp0 = intl.Intl.pluralLogic(
      added,
      locale: localeName,
      other: '$added pieces',
      one: '1 piece',
    );
    return 'You added $_temp0. Still $price for all $total? Change it here if not.';
  }

  @override
  String ppmNoteRemoved(int removed, String price, int left) {
    String _temp0 = intl.Intl.pluralLogic(
      removed,
      locale: localeName,
      other: '$removed pieces',
      one: '1 piece',
    );
    String _temp1 = intl.Intl.pluralLogic(
      left,
      locale: localeName,
      other: 'the $left left',
      one: 'the piece left',
    );
    return 'You removed $_temp0. Still $price for $_temp1? Change it here if not.';
  }

  @override
  String get ppmSettingsTitle => 'Package price';

  @override
  String get ppmModePiece => 'A price for each item';

  @override
  String get ppmModePackage => 'One price for the whole package';

  @override
  String get ppmSettingsNote =>
      'With one price, staff type a single amount for everything the customer drops off. It is shared equally among the pieces.';

  @override
  String fdrOnLaawol(String business) {
    return '$business · on Laawol';
  }

  @override
  String fdrHi(String name) {
    return 'Hi $name';
  }

  @override
  String get fdrHiNoName => 'Hello';

  @override
  String get fdrTabPayments => 'Payments';

  @override
  String get fdrTabPlate => 'My plate';

  @override
  String get fdrYouOwe => 'You owe';

  @override
  String get fdrPaidUp => 'You’re all paid up';

  @override
  String fdrLateSince(String day) {
    return 'Late since $day';
  }

  @override
  String fdrDueOn(String day) {
    return 'Due $day';
  }

  @override
  String fdrCredit(String amount) {
    return 'Credit on your account: $amount. It pays your next bill.';
  }

  @override
  String fdrMoreBills(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'and $count more bills',
      one: 'and 1 more bill',
    );
    return '$_temp0';
  }

  @override
  String get fdrPayTitle => 'Pay by Zelle';

  @override
  String get fdrPaySendTo => 'Send to';

  @override
  String get fdrPayAmount => 'Amount';

  @override
  String get fdrCopy => 'Copy';

  @override
  String get fdrCopied => 'Copied';

  @override
  String fdrPayNoZelle(String business) {
    return '$business has not added its Zelle details yet. Ask them how to pay.';
  }

  @override
  String get fdrProofButton => 'Send my payment screenshot';

  @override
  String fdrProofHint(String business) {
    return 'After you pay, send the screenshot here. Your bill is marked paid when the money shows in $business’s bank account.';
  }

  @override
  String fdrProofMessage(String business) {
    return 'Here is my Zelle payment for $business.';
  }

  @override
  String fdrProofNoWhatsApp(String number) {
    return 'WhatsApp could not be opened. Send the screenshot on WhatsApp to $number.';
  }

  @override
  String get fdrClaimsTitle => 'Payments you reported';

  @override
  String fdrClaimRow(String amount, String day) {
    return '$amount · reported $day';
  }

  @override
  String fdrClaimRowNoAmount(String day) {
    return 'Reported $day';
  }

  @override
  String get fdrClaimChecking => 'Waiting for the bank';

  @override
  String get fdrClaimReply => 'Answer our question on WhatsApp';

  @override
  String fdrClaimOffice(String business) {
    return '$business is looking at it';
  }

  @override
  String get fdrLastPayments => 'Last payments';

  @override
  String get fdrSeeAll => 'See all';

  @override
  String get fdrNoPayments => 'No payment yet.';

  @override
  String fdrLeftNote(String business) {
    return 'You no longer hold a plate with $business. This is what you still owe.';
  }

  @override
  String get fdrStale => 'We could not refresh. This is what we last knew.';

  @override
  String get fdrLoadFailed =>
      'Your account could not be loaded. Check your connection and try again.';

  @override
  String get fdrBillsTitle => 'Bills';

  @override
  String get fdrBillPlateFee => 'Plate fee';

  @override
  String get fdrBillLateFee => 'Late fee';

  @override
  String get fdrBillCharge => 'Charge';

  @override
  String get fdrBillTicket => 'Ticket';

  @override
  String fdrBillPartPaid(String paid, String amount) {
    return '$paid paid of $amount';
  }

  @override
  String get fdrNoBills => 'No bill yet.';

  @override
  String get fdrPaymentsReceived => 'Payments received';

  @override
  String fdrPaymentCredit(String amount) {
    return '$amount kept as credit';
  }

  @override
  String get fdrMethodEarlier => 'Recorded before Laawol';

  @override
  String get fdrPlateNone => 'You do not hold a plate right now.';

  @override
  String fdrPlateDueMonthly(String day) {
    return 'Due on day $day of each month';
  }

  @override
  String fdrPlateDueWeekly(String weekday) {
    return 'Due every $weekday';
  }

  @override
  String fdrPlateSince(String day) {
    return 'With you since $day';
  }

  @override
  String get fdrPapersTitle => 'Papers';

  @override
  String get fdrPaperRegistration => 'Registration';

  @override
  String get fdrPaperDiamond => 'TLC diamond';

  @override
  String fdrPaperExpires(String day) {
    return 'Expires $day';
  }

  @override
  String fdrPaperExpired(String day) {
    return 'Expired $day';
  }

  @override
  String get fdrPaperNoDate => 'No date on file';

  @override
  String get fdrPaperSoon => 'Renew soon';

  @override
  String get fdrInsuranceTitle => 'Insurance';

  @override
  String get fdrInsurer => 'Insurance company';

  @override
  String get fdrCarYours => 'The car is yours';

  @override
  String fdrCarBusiness(String business) {
    return 'The car belongs to $business';
  }

  @override
  String fdrCallBusiness(String business) {
    return 'Something wrong? Call $business';
  }

  @override
  String fdrCardTitle(String business) {
    return 'Your plate · $business';
  }

  @override
  String fdrCardOwe(String amount) {
    return 'You owe $amount';
  }

  @override
  String get fdrCardOpen => 'Open';

  @override
  String get fdrSwitchBusiness => 'Change business';

  @override
  String get fdrRefresh => 'Refresh';

  @override
  String fdrShipTitle(String business) {
    return 'Shipping with $business';
  }

  @override
  String get fdrShipSend => 'Send a package';

  @override
  String fdrShipSendHint(String business) {
    return 'Tell $business what you are sending and get their price';
  }

  @override
  String fdrShipMineHint(String business) {
    return 'The packages $business recorded with your number';
  }

  @override
  String get fdrProofChoose => 'Choose the screenshot';

  @override
  String get fdrProofCamera => 'Take a photo instead';

  @override
  String get fdrProofReplace => 'Choose another picture';

  @override
  String get fdrProofAmountLabel => 'Amount you sent (\$)';

  @override
  String get fdrProofSend => 'Send';

  @override
  String get fdrProofNeedPicture => 'Choose the screenshot first.';

  @override
  String get fdrProofTooBig =>
      'This picture is too large. Choose a screenshot instead.';

  @override
  String get fdrProofWaitingTitle => 'We got it';

  @override
  String fdrProofWaitingBody(String amount, String business) {
    return 'We are checking with the bank. Your bill is marked paid when $amount shows in $business’s bank account.';
  }

  @override
  String get fdrProofDuplicateTitle => 'Already reported';

  @override
  String get fdrProofDuplicateBody =>
      'You already reported this payment. We are still checking with the bank.';

  @override
  String get fdrProofPaidTitle => 'Already on your account';

  @override
  String get fdrProofPaidBody =>
      'This payment was already recorded. You have nothing more to do.';

  @override
  String fdrProofOfficeTitle(String business) {
    return '$business will look at it';
  }

  @override
  String get fdrProofOfficeRecipient =>
      'The picture shows a payment to someone else, so we could not check it by ourselves.';

  @override
  String get fdrProofOfficeOld =>
      'This payment is too old for us to check by ourselves.';

  @override
  String get fdrProofOfficeOther => 'We could not check it by ourselves.';

  @override
  String get fdrProofNotPaymentTitle => 'That is not a payment screenshot';

  @override
  String get fdrProofNotPaymentBody =>
      'Choose the picture that shows the amount and who you paid.';

  @override
  String get fdrProofWhatsApp => 'Send it on WhatsApp instead';

  @override
  String get fdrProofDone => 'Done';

  @override
  String get askSelectAll => 'Select all';

  @override
  String askTickLabel(String business) {
    return 'Select $business';
  }

  @override
  String get askSlowTag => 'Often slow to answer';

  @override
  String get askButtonNone => 'Select a business first';

  @override
  String get askHelperNone =>
      'Tick the businesses you want a price from, or select all.';

  @override
  String get askHelperAll =>
      'Each business you select gets your request and sends you its price. You pick the one you like.';

  @override
  String get askHelperSome =>
      'Only the businesses you selected get your request.';

  @override
  String askHelperOnePriced(String business, String price) {
    return '$business already has a price for this: $price. You can book it now.';
  }

  @override
  String askHelperOne(String business) {
    return 'Only $business gets your request.';
  }

  @override
  String get askNothingPaid => 'Nothing is paid now.';

  @override
  String get askSendingTo => 'Sending to';

  @override
  String get askWhatTheySee => 'What they will see';

  @override
  String askSeeRoute(String country, String mode) {
    return 'To $country by $mode';
  }

  @override
  String get askModeSea => 'sea';

  @override
  String get askModeAir => 'air';

  @override
  String askSeePickupArea(String area) {
    return 'Pickup in $area';
  }

  @override
  String get askSeePickup => 'Pickup at your address (the street stays hidden)';

  @override
  String get askSeeBringIn => 'You bring it in';

  @override
  String get askHiddenNote =>
      'Your name, number and address stay hidden until you choose a business. Nobody calls you to sell.';

  @override
  String get askSentTitle => 'Request sent';

  @override
  String get askSentSub => 'Each new price arrives here in the app.';

  @override
  String get askSentPricesSoFar => 'Prices so far';

  @override
  String get askSentFromList => 'From its price list';

  @override
  String get askSentAskedNow => 'Asked just now';

  @override
  String get askSentWaiting => 'Waiting';

  @override
  String get askSentPriceIn => 'Price in';

  @override
  String get askSentLeftOut =>
      'Some businesses could not take this and were left out.';

  @override
  String askSentUntil(String when) {
    return 'Businesses have until $when to answer. You can choose now or wait.';
  }

  @override
  String get askSeePrices => 'See your prices';

  @override
  String get askSentClose =>
      'You can close this page. Your prices stay in My activity.';

  @override
  String get askPageTitle => 'Your prices';

  @override
  String askPageSummary(String pieces, String country) {
    return '$pieces to $country';
  }

  @override
  String askHeldUntil(String when) {
    return 'Prices held until $when';
  }

  @override
  String askTimeLeftHours(int hours, int minutes) {
    return '$hours h $minutes min left to choose';
  }

  @override
  String askTimeLeftMinutes(int minutes) {
    return '$minutes min left to choose';
  }

  @override
  String get askTimeUp => 'Time to choose is over';

  @override
  String get askSortPrice => 'Lowest price';

  @override
  String get askSortSoonest => 'Leaves first';

  @override
  String get askSortRating => 'Best rated';

  @override
  String get askPickupIncluded => 'Pickup included';

  @override
  String askWithPickup(String fee) {
    return 'With $fee pickup';
  }

  @override
  String askLeaves(String day) {
    return 'leaves $day';
  }

  @override
  String get askHasNotAnswered => 'Has not answered yet';

  @override
  String get askDidNotAnswer => 'Did not answer';

  @override
  String get askNotForThem => 'Not for them';

  @override
  String get askOfferClosed => 'No price sent';

  @override
  String get askChosenTag => 'You chose this one';

  @override
  String get askChoose => 'Choose';

  @override
  String get askFooter =>
      'Nothing is paid now. When you choose, the other businesses are told for you.';

  @override
  String askQuestionFrom(String business) {
    return '$business has a question for you';
  }

  @override
  String get askAnswerHint => 'Your answer';

  @override
  String get askAnswerSend => 'Send answer';

  @override
  String get askAnswerSent => 'Answer sent.';

  @override
  String askYourAnswer(String answer) {
    return 'Your answer: $answer';
  }

  @override
  String get askCancel => 'Cancel this request';

  @override
  String get askCancelTitle => 'Cancel this request?';

  @override
  String get askCancelMessage =>
      'The businesses are told. You can ask again later with nothing to retype.';

  @override
  String get askCancelConfirm => 'Cancel the request';

  @override
  String get askCancelKeep => 'Keep it';

  @override
  String get askCancelled => 'Ask cancelled.';

  @override
  String get askEndedTitle => 'These prices have ended';

  @override
  String get askEndedBody =>
      'You didn’t choose a business in time. Your package details are saved.';

  @override
  String get askNoPricesTitle => 'No business sent a price';

  @override
  String get askNoPricesBody =>
      'None of the businesses answered with a price. Ask again, or start a new request.';

  @override
  String get askCancelledTitle => 'You cancelled this request';

  @override
  String get askCancelledBody => 'Your package details are saved.';

  @override
  String askEndedAt(String when) {
    return 'Ended $when';
  }

  @override
  String get askAgain => 'Ask again';

  @override
  String get askAgainHint =>
      'Sends the same request to the same businesses. Nothing to retype.';

  @override
  String get askAgainDone => 'Asked again.';

  @override
  String get askMovedOn => 'You asked again. See your new prices.';

  @override
  String get askSeeNewAsk => 'See the new prices';

  @override
  String get askStartNew => 'Start a new request';

  @override
  String askChooseTitle(String business) {
    return 'Choose $business';
  }

  @override
  String askChooseSub(String business) {
    return 'Pick the day and time for $business. Only they see your name, number and address.';
  }

  @override
  String askChooseConfirm(String business) {
    return 'Choose $business';
  }

  @override
  String askChosenTitle(String business) {
    return 'You chose $business';
  }

  @override
  String askChosenBring(String when, String where) {
    return 'Bring it $when to $where.';
  }

  @override
  String askChosenPickup(String when, String where) {
    return 'They pick it up $when at $where.';
  }

  @override
  String get askTotal => 'Total';

  @override
  String askNext1Title(String business) {
    return '$business gets your details';
  }

  @override
  String get askNext1Body => 'Only they see your name, number and address.';

  @override
  String get askNext2Title => 'The other businesses are told for you';

  @override
  String get askNext2Body => 'You don’t have to call or cancel anything.';

  @override
  String get askNext3Title => 'You get a tracking code';

  @override
  String askNext3Body(String business) {
    return 'Once $business has your goods.';
  }

  @override
  String get askSeeRequest => 'See your request';

  @override
  String get askSwitch => 'Choose another business';

  @override
  String askSwitchHint(String business) {
    return 'You can switch until the business has your package. $business is told right away.';
  }

  @override
  String get askSwitched => 'Changed. The first business is told.';

  @override
  String get askChosenDone => 'Chosen. The other businesses are told.';

  @override
  String get askMineTitle => 'Prices asked from businesses';

  @override
  String askMineChooseBy(String when) {
    return 'Choose before $when';
  }

  @override
  String get askMineStatus => 'Waiting for prices';

  @override
  String get askMinePricesIn => 'Prices are in';

  @override
  String get askErrUnavailable =>
      'Asking several businesses isn’t available right now. Choose one business.';

  @override
  String get askErrTooFew =>
      'Fewer than two businesses can take this. Choose one business instead.';

  @override
  String get askErrTooMany => 'You can ask up to 20 businesses at once.';

  @override
  String get askErrOpen =>
      'You already asked businesses for a price to this country. Your prices arrive here in the app, in My activity.';

  @override
  String get askErrNotFound => 'We can’t find this request.';

  @override
  String get askErrClosed => 'This request is closed.';

  @override
  String get askErrOfferUnavailable => 'This price is no longer available.';

  @override
  String get askErrSwitchClosed =>
      'It’s too late to change: the package was picked up or dropped off, or the prices ended.';

  @override
  String get askErrPaid =>
      'This request was paid by card, so it can’t be changed here.';

  @override
  String get askErrAnswerLate => 'The time to answer this request is over.';

  @override
  String get askErrNoContact =>
      'Leave out phone numbers, links and emails. The customer’s details are shared when they choose you.';

  @override
  String get askErrQuestionLimit =>
      'You already asked this customer six questions.';

  @override
  String get askErrQuestionRequired => 'Type something first.';

  @override
  String get askErrNotChosen => 'The customer hasn’t chosen you yet.';

  @override
  String askOpenTo(int count) {
    return 'Open to $count businesses';
  }

  @override
  String askAnswerBy(String when) {
    return 'Answer by $when';
  }

  @override
  String get askLockLine =>
      'Name, phone and address show when the customer chooses you.';

  @override
  String get askSendPrice => 'Send price';

  @override
  String get askNotForUs => 'Not for us';

  @override
  String get askNotForUsTitle => 'Not for us?';

  @override
  String get askNotForUsMessage =>
      'The customer is told this business can’t take it. A reason is optional.';

  @override
  String get askAskQuestion => 'Ask the customer a question';

  @override
  String get askAskQuestionNote =>
      'Goes through Laawol’s WhatsApp. Your number stays private too.';

  @override
  String get askQuestionTitle => 'Ask the customer a question';

  @override
  String get askQuestionHint => 'Your question';

  @override
  String get askQuestionSend => 'Send question';

  @override
  String get askQuestionSentDone => 'Question sent.';

  @override
  String get askQuestionsTitle => 'Your questions';

  @override
  String get askQuestionWaiting => 'Waiting for the answer';

  @override
  String askQuestionAnswer(String answer) {
    return 'Answer: $answer';
  }

  @override
  String get askListPriceSent => 'Your list price was sent for you';

  @override
  String askListPriceHint(String when) {
    return 'Nothing to do. If you want this customer, you can send a lower price until $when.';
  }

  @override
  String askPriceHeldUntil(String when) {
    return 'Your price is held until $when. You can still send a lower one.';
  }

  @override
  String get askSenderPhoneHint => 'Your prices come here in the app.';

  @override
  String get askActChosen => 'The customer chose you';

  @override
  String get askChangeMyPrice => 'Change my price';

  @override
  String get askTotalSent => 'Total sent';

  @override
  String get askUsualTitle => 'Usual price on Laawol';

  @override
  String askUsualRange(String low, String high) {
    return 'Similar packages go for $low to $high';
  }

  @override
  String get askUsualNote =>
      'From prices customers chose in the last 90 days. Not from this request.';

  @override
  String get askNeverSee => 'Other businesses never see your price.';

  @override
  String get askHeld48 => 'Your price is held for 48 hours.';

  @override
  String get askChosenPill => 'The customer chose you';

  @override
  String askClosedTitle(int count) {
    return 'Closed · $count';
  }

  @override
  String get askOutcomeLost => 'Customer chose another business';

  @override
  String get askOutcomeNoChoice => 'Customer did not choose';

  @override
  String get askOutcomeNoAnswer => 'You did not answer in time';

  @override
  String askYourPrice(String price) {
    return 'Your price was $price.';
  }

  @override
  String get askNothingToDo => 'Nothing to do.';

  @override
  String askRankSentence(String rank, int position, int total) {
    String _temp0 = intl.Intl.selectLogic(rank, {
      'first': 'Your price was the lowest of $total.',
      'second': 'Your price was 2nd lowest of $total.',
      'third': 'Your price was 3rd lowest of $total.',
      'other': 'Your price was ${position}th lowest of $total.',
    });
    return '$_temp0';
  }

  @override
  String get askStatSent => 'Prices sent this month';

  @override
  String get askStatChosen => 'Chosen';

  @override
  String get askStatRate => 'Answer rate';

  @override
  String askStatRateValue(int percent) {
    return '$percent%';
  }

  @override
  String get askStatsSlow =>
      'Customers see you as often slow to answer. Answer or tap Not for us to fix it.';

  @override
  String get ctrShipDate => 'Shipped date';

  @override
  String get ctrShipDateHint =>
      'The day it sailed. Today unless it left earlier.';

  @override
  String get airShipDateHint =>
      'The day it departed. Today unless it left earlier.';

  @override
  String get ctrMattressesTitle => 'Mattresses packed around the cars';

  @override
  String get ctrMattressKing => 'King mattresses';

  @override
  String get ctrMattressQueen => 'Queen mattresses';

  @override
  String get ctrMattresses => 'Mattresses';

  @override
  String ctrMattressKingCount(int count) {
    return '$count king';
  }

  @override
  String ctrMattressQueenCount(int count) {
    return '$count queen';
  }

  @override
  String get ctrPacking => 'Packing';

  @override
  String get ctrAroundTheCars => 'Around the cars';

  @override
  String get ctrShipSheetNote =>
      'The list is locked once it sails. Customers are told on WhatsApp.';

  @override
  String get airShipSheetNote =>
      'The list is locked once it departs. Customers are told on WhatsApp.';

  @override
  String get ctrShipFixNote =>
      'The shipped date and the mattresses can be corrected later with Edit.';

  @override
  String get airShipFixNote =>
      'The shipped date can be corrected later with Edit.';

  @override
  String get ctrShipDayInvalid => 'Pick the day it was shipped.';

  @override
  String get ctrShipDayFuture => 'The shipped date cannot be after today.';

  @override
  String get ctrShipDayTooEarly =>
      'The shipped date cannot be more than a year ago.';

  @override
  String get ctrShipDayNotShipped =>
      'Mark it shipped first; the shipped date can be changed after that.';

  @override
  String get ctrMattressCountInvalid =>
      'Enter the king and queen mattresses as whole numbers from 0 to 999.';

  @override
  String parkedVinAlreadyParked(String record) {
    return 'This car is already parked: $record. Open that record instead of parking it again.';
  }

  @override
  String parkedVinSince(String date) {
    return 'since $date';
  }

  @override
  String get parkedVinNoCode => 'no code';

  @override
  String get rcrChange => 'Change rate';

  @override
  String get rcrTitle => 'Daily rate';

  @override
  String get rcrNewRate => 'New daily rate';

  @override
  String get rcrOtherPrice => 'Other price';

  @override
  String get rcrPricePerDay => 'Price per day';

  @override
  String get rcrStarting => 'Starting';

  @override
  String get rcrWholeStayNote =>
      'Starting on the parking day changes the rate for the whole stay.';

  @override
  String rcrPreviewClosed(String lines, String total, String was) {
    return '$lines. New total $total (was $was).';
  }

  @override
  String rcrPreviewOpen(String date, String rate) {
    return 'From $date: $rate a day';
  }

  @override
  String rcrPreviewWhole(String rate) {
    return 'The whole stay: $rate a day';
  }

  @override
  String rcrSegment(String from, String to, String line) {
    return '$from – $to: $line';
  }

  @override
  String get rcrConfirmTitle => 'Change the daily rate?';

  @override
  String rcrConfirmFrom(String rate, String date) {
    return 'Charge $rate a day from $date.';
  }

  @override
  String rcrConfirmWhole(String rate) {
    return 'Charge $rate a day for the whole stay.';
  }

  @override
  String rcrConfirmTotal(String was, String total) {
    return ' The total goes from $was to $total.';
  }

  @override
  String get rcrDone => 'Rate changed.';

  @override
  String get rcrHistory => 'Rate history';

  @override
  String rcrStartedAt(String rate) {
    return 'Started at $rate a day';
  }

  @override
  String rcrChangeLine(String rate, String date) {
    return '$rate a day from $date';
  }

  @override
  String get rcrUndo => 'Undo rate change';

  @override
  String get rcrUndoTitle => 'Undo this rate change?';

  @override
  String rcrUndoBody(String date) {
    return 'The car goes back to the earlier rate from $date. It stays in the history as undone.';
  }

  @override
  String get rcrUndoneDone => 'Rate change undone.';

  @override
  String rcrReplacedOn(String date) {
    return 'Replaced · $date';
  }

  @override
  String get rcrPricedByWeek =>
      'This car is priced by the week or month, so its daily rate cannot be changed here.';

  @override
  String get rcrEnterRate => 'Enter the new daily rate.';

  @override
  String get rcrSame => 'That rate already applies from this date.';

  @override
  String get rcrBelowPaid =>
      'The new total would be less than what was already paid and discounted on this car.';

  @override
  String get rcrNotDirect =>
      'A rate can only be changed on a car the business entered and collects itself.';

  @override
  String get rcrVoided => 'This car record was voided.';

  @override
  String get rcrInvalidAmount =>
      'Enter a daily rate between \$0.01 and \$1,000.00.';

  @override
  String get rcrInvalidDate =>
      'Pick a date between the parking day and the last allowed day.';

  @override
  String get rcrCardMismatch =>
      'That rate card no longer matches the price. Pick it again.';

  @override
  String get rcrNotFound => 'That rate change was not found.';

  @override
  String get rcrAlreadyUndone => 'That rate change was already undone.';

  @override
  String get rcrDiscountWord => 'Discount';

  @override
  String rcrDiscountLine(String reason) {
    return 'Discount — $reason';
  }

  @override
  String get rcrCarNotFound => 'That car record was not found.';

  @override
  String get rcrDateTooFar =>
      'That date is too far ahead. Pick a date within the next 31 days.';

  @override
  String get requestRingTitle => 'New package request';

  @override
  String get requestRingOpen => 'Open request';

  @override
  String get requestRingSilence => 'Silence';

  @override
  String get requestRingSetting => 'Sound for new requests';

  @override
  String get requestRingSettingHelp =>
      'A new customer request plays a short sound once on this phone, like a message.';

  @override
  String requestRingTitleMany(int count) {
    return '$count new package requests';
  }

  @override
  String get pointsTitle => 'Laawol points';

  @override
  String get pointsLevelBronze => 'Bronze';

  @override
  String get pointsLevelSilver => 'Silver';

  @override
  String get pointsLevelGold => 'Gold';

  @override
  String get pointsLevelDiamond => 'Diamond';

  @override
  String pointsCardTitle(String level) {
    return 'Laawol points · $level';
  }

  @override
  String pointsCount(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$countString points',
      one: '$countString point',
    );
    return '$_temp0';
  }

  @override
  String pointsToNext(int count, String level) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$countString points to $level',
      one: '$countString point to $level',
    );
    return '$_temp0';
  }

  @override
  String pointsNextAt(int count, String level) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    return '$level at $countString';
  }

  @override
  String get pointsTopLevel => 'You reached the top level.';

  @override
  String get pointsLoadError => 'We couldn\'t load your points.';

  @override
  String get pointsTryAgain => 'Try again';

  @override
  String get pointsComingSoon =>
      'Coming soon: use your Laawol points for discounts and free shipping.';

  @override
  String get pointsDisclaimer =>
      'Points have no cash value and can\'t be exchanged for money. Laawol may update this program.';

  @override
  String get pointsBadgesTitle => 'Badges';

  @override
  String pointsBadgesCount(int unlocked, int total) {
    final intl.NumberFormat unlockedNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String unlockedString = unlockedNumberFormat.format(unlocked);
    final intl.NumberFormat totalNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String totalString = totalNumberFormat.format(total);

    return '$unlockedString of $totalString';
  }

  @override
  String get pointsBadgeFirstPackage => 'First package';

  @override
  String get pointsBadgeFirstBarrel => 'First barrel';

  @override
  String get pointsBadgeFirstCar => 'First car';

  @override
  String get pointsBadgeFirstAir => 'First air shipment';

  @override
  String get pointsBadgeBothWays => 'Both ways';

  @override
  String get pointsBadgePackages5 => '5 packages';

  @override
  String get pointsBadgePackages25 => '25 packages';

  @override
  String get pointsBadgeInvitedFriend => 'Invited a friend';

  @override
  String get pointsBadgeNotYet => 'Not yet';

  @override
  String pointsBadgeProgress(int have, int total) {
    final intl.NumberFormat haveNumberFormat = intl.NumberFormat.decimalPattern(
      localeName,
    );
    final String haveString = haveNumberFormat.format(have);
    final intl.NumberFormat totalNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String totalString = totalNumberFormat.format(total);

    return '$haveString of $totalString';
  }

  @override
  String get pointsBadgeUnlocked => 'Unlocked';

  @override
  String get pointsWaysTitle => 'Ways to earn';

  @override
  String get pointsWaySend => 'Send through Laawol';

  @override
  String get pointsWaySendSub => 'App, website or Laawol WhatsApp';

  @override
  String get pointsWaySendPts => '1 per \$1';

  @override
  String get pointsWayJoin => 'Join Laawol';

  @override
  String get pointsWayFirst => 'First package';

  @override
  String get pointsWayProfile =>
      'Complete your profile (name and home country)';

  @override
  String get pointsWayProfileSub => 'Name and home country';

  @override
  String get pointsWayInvite => 'Invite a friend';

  @override
  String get pointsWayInviteSub => 'When their first package arrives';

  @override
  String get pointsWayDone => 'Done';

  @override
  String get pointsInviteTitle => 'Invite a friend';

  @override
  String pointsInviteBody(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    return 'You get $countString points when their first package is delivered and paid.';
  }

  @override
  String get pointsInviteYourLink => 'Your link';

  @override
  String get pointsInviteOrCode => 'Or they type your code:';

  @override
  String get pointsInviteShare => 'Share on WhatsApp';

  @override
  String get pointsInviteCopyCode => 'Copy code';

  @override
  String get pointsInviteCopied => 'Copied';

  @override
  String pointsInviteShareText(String url) {
    return 'I use Laawol to compare shipping companies, try it: $url';
  }

  @override
  String get pointsInviteShareFailed => 'Couldn\'t open WhatsApp.';

  @override
  String get pointsWhoInvitedTitle => 'Who invited you?';

  @override
  String get pointsWhoInvitedHelp =>
      'If a friend gave you their invite code, enter it here.';

  @override
  String get pointsWhoInvitedField => 'Invite code';

  @override
  String get pointsWhoInvitedApply => 'Apply code';

  @override
  String pointsWhoInvitedDone(String name) {
    return '$name invited you. Thank you!';
  }

  @override
  String get pointsWhoInvitedDoneNoName => 'Invite code applied. Thank you!';

  @override
  String get pointsInviteErrInvalid =>
      'That code wasn\'t found. Check it and try again.';

  @override
  String get pointsInviteErrOwn => 'That\'s your own code.';

  @override
  String get pointsInviteErrAlready => 'You already used an invite code.';

  @override
  String get pointsInviteErrNotNew =>
      'Invite codes are only for people new to Laawol.';

  @override
  String get pointsInviteErrOther => 'Couldn\'t apply the code. Try again.';

  @override
  String get pointsHistoryTitle => 'History';

  @override
  String get pointsHistoryEmpty =>
      'Nothing yet. Your points will show up here.';

  @override
  String get pointsLineWelcome => 'Welcome to Laawol';

  @override
  String get pointsLineProfile => 'Profile complete';

  @override
  String get pointsLineFirstPackage => 'First package';

  @override
  String pointsLinePackageDelivered(String code) {
    return 'Package $code delivered';
  }

  @override
  String pointsLinePriceUp(String code) {
    return 'Price raised on package $code';
  }

  @override
  String pointsLinePriceDown(String code) {
    return 'Price lowered on package $code';
  }

  @override
  String pointsLinePaymentCancelled(String code) {
    return 'Payment cancelled on package $code';
  }

  @override
  String pointsLineDeliveryUndone(String code) {
    return 'Delivery undone on package $code';
  }

  @override
  String pointsLinePackage(String code) {
    return 'Package $code';
  }

  @override
  String pointsLineInvite(String name) {
    return '$name received their first package';
  }

  @override
  String get pointsLineInviteNoName =>
      'A friend you invited received their first package';

  @override
  String get pointsLineOther => 'Points update';

  @override
  String get pointsHowTitle => 'How Laawol points work';

  @override
  String get pointsHowEarnTitle => 'Earn 1 point for every \$1';

  @override
  String get pointsHowEarnBody =>
      'Send a package through Laawol: the app, the website or Laawol\'s WhatsApp. Once it is delivered and paid, you get 1 point for every dollar you paid.';

  @override
  String get pointsHowChangeBody =>
      'If a payment is cancelled or the price changes, your points change with it. You always see why in your history.';

  @override
  String get pointsHowLevelsTitle => 'Levels';

  @override
  String pointsLevelFrom(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    return 'From $countString points';
  }

  @override
  String get pointsHowLevelsNote =>
      'Your level counts every point you have ever earned. Using points later will never lower it.';

  @override
  String get pointsHowBonusTitle => 'Bonus points';

  @override
  String get pointsHowBonusFriendNote => 'Your friend must be new to Laawol.';

  @override
  String get pointsHowBadgesTitle => 'Badges';

  @override
  String get pointsHowBadgesBody =>
      'Unlock 8 badges as you go: first package, first barrel, first car, first air shipment, both ways, 5 packages, 25 packages, and inviting a friend.';

  @override
  String get pointsHowNoCredit =>
      'Packages left at a business without going through Laawol don\'t earn points.';

  @override
  String pointsEarnedAmount(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$countString points',
      one: '$countString point',
    );
    return '+$_temp0';
  }

  @override
  String pointsEarnedMany(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    return 'From $countString new entries in your history';
  }

  @override
  String pointsEarnedReached(String level) {
    return 'You reached $level';
  }

  @override
  String get pointsEarnedContinue => 'Continue';

  @override
  String get pointsBadgeNewLabel => 'NEW BADGE';

  @override
  String pointsBadgeUnlockedCount(int unlocked, int total) {
    final intl.NumberFormat unlockedNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String unlockedString = unlockedNumberFormat.format(unlocked);
    final intl.NumberFormat totalNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String totalString = totalNumberFormat.format(total);

    return '$unlockedString of $totalString badges unlocked';
  }

  @override
  String get pointsBadgeSee => 'See my badges';

  @override
  String get pointsBadgeClose => 'Close';

  @override
  String pointsLineReview(String name) {
    return 'Rated $name';
  }

  @override
  String get pointsLineReviewNoName => 'Rated a company';

  @override
  String get pointsWayReview => 'Rate the company after each delivery';

  @override
  String get rateCompanyButton => 'Rate this company';

  @override
  String get rateCompanyPoints => '+25 Laawol points';

  @override
  String get rateCompanyDone => 'You rated this company';

  @override
  String get reviewThanksRating => 'Thanks for your rating';

  @override
  String reviewThanksPoints(int count) {
    final intl.NumberFormat countNumberFormat =
        intl.NumberFormat.decimalPattern(localeName);
    final String countString = countNumberFormat.format(count);

    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$countString points',
      one: '$countString point',
    );
    return 'Thanks for your rating. +$_temp0';
  }

  @override
  String get deleteAccountGoogleNote =>
      'You will be asked to confirm with your Google account.';

  @override
  String get deleteAccountAppleNote =>
      'You will be asked to confirm with your Apple account.';

  @override
  String get accountProfileHomeCountry => 'Home country';

  @override
  String get accountProfileHomeCountryChoose => 'Choose your home country';

  @override
  String get accountProfileHomeCountryClear => 'Remove home country';

  @override
  String get ordersLoadError =>
      'We could not load your orders. Check your connection and try again.';

  @override
  String pointsInvitedBy(String name) {
    return 'Invited by $name';
  }

  @override
  String get pointsInvitedByNoName => 'Invited by a friend';

  @override
  String get pointsUnavailable => 'Laawol points are not available yet';

  @override
  String get perDayUnit => '/day';

  @override
  String get friendlyErrorNetwork =>
      'We could not reach Laawol. Check your connection and try again.';

  @override
  String get friendlyErrorPermission =>
      'You do not have permission to do that.';

  @override
  String starRatingLabel(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count stars',
      one: '$count star',
    );
    return '$_temp0';
  }

  @override
  String get pointsInviteErrPhoneRequired =>
      'First confirm your phone number. It is added to this same account, no need to sign out.';

  @override
  String parkMilesAway(String miles) {
    return '$miles mi away';
  }

  @override
  String parkSpacesFree(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count spaces free',
      one: '1 space free',
    );
    return '$_temp0';
  }

  @override
  String get myActivityTitle => 'My activity';

  @override
  String get myActivitySubtitle =>
      'Packages, orders, cars and parking in one place';

  @override
  String get myActivityPackagesFilter => 'Packages';

  @override
  String get myActivityAddPhoneHint =>
      'Add your phone number to also see packages businesses recorded with it';

  @override
  String get businessAccessReady => 'Your business account is ready';

  @override
  String get businessAccessOpen => 'Open';

  @override
  String wrqTitle(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count customers are waiting for your price',
      one: '1 customer is waiting for your price',
    );
    return '$_temp0';
  }

  @override
  String wrqOldest(String span) {
    return 'Oldest: $span ago';
  }

  @override
  String wrqWaiting(String span) {
    return 'Waiting $span';
  }

  @override
  String wrqLeft(String span) {
    return '$span left';
  }

  @override
  String wrqMinutes(int n) {
    return '$n min';
  }

  @override
  String wrqHours(int n) {
    return '$n h';
  }

  @override
  String wrqDays(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n days',
      one: '1 day',
    );
    return '$_temp0';
  }

  @override
  String get wrqComparing => 'Comparing prices';

  @override
  String get wrqWhy =>
      'Customers see “Often slow to answer” when requests go unanswered.';

  @override
  String get wrqAnswerNow => 'Answer now';

  @override
  String get wrqLater => 'Later';

  @override
  String wrqMore(int count) {
    return 'and $count more';
  }

  @override
  String get wrqCustomer => 'A customer';

  @override
  String pclFromList(String price) {
    return 'From your price list · $price';
  }

  @override
  String get pclNeedsPrice => 'Needs your price';

  @override
  String get pclFree => 'Free';

  @override
  String get pclRowEach => 'Each';

  @override
  String pclRowAll(int count) {
    return 'All $count together';
  }

  @override
  String get pclPriceForOne => 'Price for 1 (\$)';

  @override
  String pclPriceForAll(int count) {
    return 'Price for all $count (\$)';
  }

  @override
  String get pclNormalForOne => 'Normal price for 1 (\$, optional)';

  @override
  String pclNormalForAll(int count) {
    return 'Normal price for all $count (\$, optional)';
  }

  @override
  String get pclNormalPrice => 'Normal price (\$, optional)';

  @override
  String get pclOneTotal => 'One price for everything';

  @override
  String get pclOneTotalHelp =>
      'The customer sees one total instead of a price per item.';

  @override
  String get pclPriceForEverything => 'Price for everything';

  @override
  String get pclSharedEqually =>
      'Shared equally between the items on the receipt.';

  @override
  String pclPreviewDiscount(String was, String now, String saved) {
    return 'The customer sees a discount: $was → $now (saves $saved)';
  }

  @override
  String get pclErrPieceRequired =>
      'Every line needs a price. Tick Free for a line you give for free.';

  @override
  String get pclErrNormalBelow =>
      'The normal price cannot be lower than your price.';

  @override
  String get pclErrTotalRequired => 'Enter the price for everything.';

  @override
  String get pclInTheTotal => 'In the total';

  @override
  String get pclYouSave => 'You save';

  @override
  String get pclKnownSoFar => 'Price so far';

  @override
  String get pclBusinessWillPrice => 'The business will price this';

  @override
  String get pclNotFullPrice =>
      'This is not the full price yet. The business will price the rest, and you get the full price here in the app before you bring anything.';

  @override
  String get stayBoxesStayed => 'Boxes stayed';

  @override
  String get stayIntro =>
      'Tick the boxes that are still at the shop, by the number on their label.';

  @override
  String stayBoxOf(int number, int of) {
    return '$number of $of';
  }

  @override
  String get stayExplain =>
      'They go back to Waiting under the same customer, and the payments stay on this package. The labels already on them still work: scan them on the next container.';

  @override
  String get stayShippedNote =>
      'This container has shipped: the sender and receiver get a WhatsApp naming the boxes that left and the ones that follow.';

  @override
  String get staySave => 'Save';

  @override
  String get stayPickSome => 'Tick the box numbers that stayed at the shop.';

  @override
  String get stayPickAll =>
      'Every box stayed. Take the whole package off the container instead.';

  @override
  String stayDone(String boxes, String code) {
    return 'Boxes $boxes are back in Waiting as $code.';
  }

  @override
  String stayDoneMessaged(String boxes, String code) {
    return 'Boxes $boxes are back in Waiting as $code. The sender and receiver were told on WhatsApp.';
  }

  @override
  String stayNoteLeft(String boxes, int of, String stayed) {
    return 'Boxes $boxes of $of · $stayed stayed';
  }

  @override
  String stayNotePart(String boxes, int of) {
    return 'Boxes $boxes of $of · stayed behind';
  }

  @override
  String get stayShipWarning =>
      'Not every box of these packages was scanned. Did some stay at the shop?';

  @override
  String stayScannedOf(int scanned, int total) {
    return '$scanned of $total scanned';
  }

  @override
  String get stayContainerArrived =>
      'This container has arrived. Boxes can only be marked as stayed while it is loading or shipped.';

  @override
  String get stayCarRefused => 'A car cannot be split.';

  @override
  String get cwlOtherCountries => 'Other countries';

  @override
  String get cwlUsa => 'USA';

  @override
  String get cwlTitle => 'We’re working on it';

  @override
  String get cwlSorry => 'Sorry, shipping isn’t available yet.';

  @override
  String get cwlCounts => 'Your request counts.';

  @override
  String get cwlCountsWhy => 'We focus on the countries people ask for most.';

  @override
  String get cwlDone => 'Done!';

  @override
  String cwlDoneBody(String country) {
    return 'We’ll message you on WhatsApp as soon as shipping to $country opens.';
  }

  @override
  String get cwlSorryAir =>
      'Sorry, sending by plane isn’t available there yet.';

  @override
  String get cwlSorrySea => 'Sorry, sending by boat isn’t available there yet.';

  @override
  String get cwlCountsWhyWay => 'We focus on what people ask for most.';

  @override
  String cwlDoneBodyAir(String country) {
    return 'We’ll message you on WhatsApp as soon as sending by plane to $country opens.';
  }

  @override
  String cwlDoneBodySea(String country) {
    return 'We’ll message you on WhatsApp as soon as sending by boat to $country opens.';
  }

  @override
  String get cwlPhone => 'WhatsApp number';

  @override
  String get cwlSubmit => 'Notify me when it opens';

  @override
  String get cwlServed => 'Good news, companies already ship there.';

  @override
  String get cwlContinue => 'Continue';

  @override
  String get cwlErrCountry => 'Choose a country.';

  @override
  String get cwlErrPhone => 'Enter your WhatsApp number with its country code.';

  @override
  String get cwlErrConsent => 'Tick the box so we can message you on WhatsApp.';

  @override
  String get cwlErrTooLong => 'One of the answers is too long.';

  @override
  String get cwlErrRate => 'Too many tries. Please try again later.';

  @override
  String get cwlErrGeneric => 'We couldn\'t send this. Please try again.';

  @override
  String get odrSendPackageOrCar => 'Send a package or a car';

  @override
  String get odrSendCar => 'Send a car';

  @override
  String get odrSendPackageSubtitle =>
      'Barrels, boxes, suitcases, cars and more';

  @override
  String get odrCarTitle => 'Car';

  @override
  String get odrCarHint =>
      'Price on request. You get the business’s price here in the app. You can add up to 3 cars, with your barrels and boxes.';

  @override
  String get odrAddCar => 'Add a car';

  @override
  String get odrAddAnotherCar => 'Add another car';

  @override
  String get odrRemoveThisCar => 'Remove this car';

  @override
  String get odrRemoveTheCar => 'Remove the car';

  @override
  String get odrPriceOnRequest => 'Price on request';

  @override
  String get odrRunsQuestion => 'Does it run and drive?';

  @override
  String get odrRunsYes => 'Yes, it drives';

  @override
  String get odrRunsNo => 'No, it does not drive';

  @override
  String get odrRunsYesShort => 'Runs: Yes';

  @override
  String get odrRunsNoShort => 'Runs: No';

  @override
  String get odrVinBad => 'A VIN has 17 letters and digits (no I, O or Q).';

  @override
  String get odrTransportLabel => 'Transport (optional)';

  @override
  String get odrTransportNone => 'No preference';

  @override
  String get odrTransportOpen => 'Open transport';

  @override
  String get odrTransportEnclosed => 'Enclosed transport';

  @override
  String get odrCarPhotoTitle => 'Photo of the car';

  @override
  String get odrCarPhotoHint =>
      'One photo is needed, up to 5. A picture from the seller works too. Only the business sees them.';

  @override
  String get odrCarPhotoMissing => 'Add a photo of the car.';

  @override
  String get odrCarPhotoEach => 'Add a photo of each car.';

  @override
  String get odrCarInvalid => 'Choose the make, model and year of each car.';

  @override
  String get odrTooManyCars => 'A request can hold at most 3 cars.';

  @override
  String get odrNotOffered =>
      'This business does not ship cars. Remove the car or choose another business.';

  @override
  String get odrPackagesOnly => 'Doesn\'t ship cars — packages only';

  @override
  String get odrCarsOnlyNote =>
      'The business sends you its price for the car first.';

  @override
  String get odrCarListLoading => 'Loading the car list...';

  @override
  String get odrCarListFailed => 'The car list could not load.';

  @override
  String get odrCarsHeading => 'Cars';

  @override
  String odrVinLine(String vin) {
    return 'VIN $vin';
  }

  @override
  String odrCarsCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count cars',
      one: '1 car',
    );
    return '$_temp0';
  }

  @override
  String odrCarsGoOnlyTo(int count, String names) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'The cars go only to $names.',
      one: 'The car goes only to $names.',
    );
    return '$_temp0';
  }

  @override
  String get odrAnd => 'and';

  @override
  String get odrCarsOnlyNotice =>
      'This business ships cars only. Remove the other items or choose another business.';

  @override
  String get odrRemoveOtherItems => 'Remove the other items';

  @override
  String get odrShipsCarsOnly => 'Ships cars only';

  @override
  String get odrArrangeHandover =>
      'The business will contact you to arrange the hand-over';

  @override
  String get prqErrVinRequired => 'Enter the VIN of each car.';

  @override
  String get prqErrVinDuplicate => 'Two of the cars have the same VIN.';

  @override
  String get prqErrVinAlreadyLoaded =>
      'This VIN is already waiting or on a container. Check the VIN, or leave the car out if it did not come.';

  @override
  String prqErrVinAlreadyLoadedNamed(String vin) {
    return 'The VIN $vin is already waiting or on a container. Check the VIN, or leave the car out if it did not come.';
  }

  @override
  String get prqErrRequestChanged =>
      'The request changed while you were receiving it. Open it again.';

  @override
  String get prqReceiveCarsHint =>
      'Each car becomes its own line with its own tracking code. Type the VIN (at least 6 characters) and the price.';

  @override
  String get prqReceiveCarVin => 'VIN';

  @override
  String get prqReceiveCarPrice => 'Price (\$)';

  @override
  String prqTrackingCodes(String codes) {
    return 'Tracking codes $codes';
  }

  @override
  String prqTrackCode(String code) {
    return 'Track $code';
  }

  @override
  String prqTrackLine(String label, String code) {
    return 'Track $label · $code';
  }

  @override
  String prqReceivedDoneMany(String codes) {
    return 'Received. Tracking codes $codes.';
  }

  @override
  String prqAlreadyReceivedMany(String codes) {
    return 'Already received as $codes.';
  }

  @override
  String prqPhotoAskTitle(String business) {
    return '$business asked for a photo';
  }

  @override
  String get prqPhotoAskLead => 'A photo helps them give you the right price.';

  @override
  String get prqPhotoAddButton => 'Add a photo';

  @override
  String get prqPhotoAddAnother => 'Add another photo';

  @override
  String get prqPhotoSending => 'Sending your photo…';

  @override
  String get prqPhotoSentLine => 'Sent. The business will send your price.';

  @override
  String prqPhotoDoneLine(String business) {
    return 'Photo sent. $business will send your price.';
  }

  @override
  String get prqPhotoRetry => 'Try again';

  @override
  String get prqPhotoNeededChip => 'Photo needed';

  @override
  String prqPhotoFor(String piece) {
    return 'Photo for: $piece';
  }

  @override
  String get prqErrPhotoBytesInvalid =>
      'That photo could not be read. Try another one.';

  @override
  String get prqErrPhotoNotAsked =>
      'The business is not asking for a photo of this item.';

  @override
  String get prqErrPhotoLimit => 'You already sent 5 photos for this item.';

  @override
  String get prqAskPhotoButton => 'Ask for a photo';

  @override
  String get prqAskPhotoAgain => 'Ask again';

  @override
  String get prqAskPhotoTitle => 'Ask the customer for a photo';

  @override
  String get prqAskPhotoLead =>
      'We ask for the items that have no photo. You can still send your price without it.';

  @override
  String get prqAskPhotoNoteField => 'Note to the customer (optional)';

  @override
  String get prqAskPhotoSend => 'Send the request';

  @override
  String prqAskPhotoAsked(String when) {
    return 'Asked $when';
  }

  @override
  String get prqAskPhotoWaitingChip => 'Waiting for photo';

  @override
  String get prqAskPhotoDoneChip => 'Photo received';

  @override
  String get prqAskPhotoSentWhatsapp =>
      'The customer was asked on WhatsApp and in the app.';

  @override
  String get prqAskPhotoNotSent =>
      'WhatsApp did not go through. The customer sees the request only if they use the app. You can call them yourself.';

  @override
  String prqAskPhotoAgainAt(String when) {
    return 'You can ask again at $when.';
  }

  @override
  String get prqErrPhotoAskTooSoon => 'It is too soon to ask again.';

  @override
  String get prqErrPhotoAskNoPiece => 'Every item already has a photo.';

  @override
  String get prqErrPhotoAskNotNew =>
      'A photo can only be asked for on a new request.';

  @override
  String get prqErrPhotoAskNoteLong =>
      'That note is too long (200 characters at most).';

  @override
  String get pfcPaymentNote =>
      'Nothing to pay now. You pay the business when you hand over your items; the final price is set when they are weighed.';

  @override
  String pfcAcceptingOne(String name, String country) {
    return '$name is accepting requests for $country right now.';
  }

  @override
  String pfcAcceptingMany(String country) {
    return 'Businesses accepting requests for $country';
  }

  @override
  String get pfcAskThese => 'Ask these businesses';

  @override
  String get pfcSendMyRequest => 'Send my request';

  @override
  String get pfcRequestSent => 'Request sent';

  @override
  String get pfcShowMore => 'Show more';

  @override
  String get pfcTrustOne =>
      'Only the business you chose sees your number. It answers here in the app.';

  @override
  String get pfcTrustMany =>
      'Businesses see what you’re sending, not your name or number, until you choose one. They answer here in the app.';

  @override
  String pfcStepOf(int step, int total) {
    return 'Step $step of $total';
  }

  @override
  String get pfcDraftTitle => 'Continue where you left off?';

  @override
  String get pfcDraftBody => 'Your answers were kept on this phone.';

  @override
  String get pfcDraftPhotos => 'Your photos were not kept. Add them again.';

  @override
  String get pfcDraftContinue => 'Continue';

  @override
  String get pfcDraftStartOver => 'Start over';

  @override
  String get pfcPhotoFirstTitle => 'Add a photo first?';

  @override
  String get pfcPhotoFirstBody =>
      'A photo lets the business send your price right away.';

  @override
  String get pfcPhotoFirstAdd => 'Add a photo';

  @override
  String get pfcPhotoFirstWithout => 'Send without a photo';

  @override
  String get pfcPhotoFirstLater => 'Send now, add the photo later';

  @override
  String get pfcPhotoLaterTitle => 'Add the photo when you have it';

  @override
  String pfcPhotoLaterBody(String business) {
    return '$business can send your price as soon as it sees it.';
  }

  @override
  String get pfcPhotoLaterButton => 'Add your photo';

  @override
  String get pfcAskPhotoLaterBody =>
      'Add it here: it reaches every business you asked.';

  @override
  String get pfcAskPhotoSent => 'Photo sent to every business you asked.';

  @override
  String get pfcPhotoCustomerTitle => 'Add your photo';

  @override
  String get pfcOffersPickup => 'Offers pickup';

  @override
  String get pfcCarOther => 'Other (type it)';

  @override
  String get pfcCarTypeMake => 'Type the make';

  @override
  String get pfcCarTypeModel => 'Type the model';

  @override
  String get pfcChooseMakeFirst => 'Choose the make first';

  @override
  String get pfcChooseModelFirst => 'Choose the model first';

  @override
  String get pfcErrCarMake => 'Choose the make.';

  @override
  String get pfcErrCarModel => 'Choose the model.';

  @override
  String get pfcErrCarYear => 'Choose the year.';

  @override
  String get pfcPickupAddressHint => 'Street, city, state, ZIP';

  @override
  String get pfcAirOnlyNote =>
      'By air, businesses take boxes and small items. Barrels and cars go by sea.';

  @override
  String pfcBoxUpTo(String inches, String cm) {
    return 'Up to $inches in ($cm cm)';
  }

  @override
  String pfcAskPriced(int priced) {
    String _temp0 = intl.Intl.pluralLogic(
      priced,
      locale: localeName,
      other: '$priced have a price',
      one: '1 has a price',
      zero: 'No price yet',
    );
    return '$_temp0';
  }

  @override
  String askAnswered(int answered) {
    String _temp0 = intl.Intl.pluralLogic(
      answered,
      locale: localeName,
      other: '$answered businesses have answered',
      one: '1 business has answered',
      zero: 'No answer yet',
    );
    return '$_temp0';
  }

  @override
  String get pfcClosedDay => 'Closed that day. Pick another day.';

  @override
  String get pfcFieldRequired => 'Required';

  @override
  String get pfcYourBusiness => 'Your shipping business';

  @override
  String spkSentRest(String business) {
    return 'You get the rest of $business’s price here in the app.';
  }

  @override
  String get pfcErrCarMakeTyped => 'Type the make.';

  @override
  String get pfcErrCarModelTyped => 'Type the model.';

  @override
  String get cwlConsentNote =>
      'By tapping, you agree to get a WhatsApp message when shipping opens.';

  @override
  String get cwlChooseAnother => 'Choose another destination';

  @override
  String get pfcWindowHint => 'Pick a 2-hour window during opening hours.';

  @override
  String pfcPhoneInternational(String number) {
    return 'International number: $number';
  }

  @override
  String get rctLockLine =>
      'The number appears when the customer accepts the price';

  @override
  String get rctNotReachableYet => 'Customer not reachable on WhatsApp yet';

  @override
  String get rctErrContactHidden =>
      'Only the customer can accept this price. Their number appears when they do.';

  @override
  String get dfeOnlyIfAll => 'Only if they send everything';

  @override
  String get dfeOnlyIfAllHint =>
      'If they bring less, the price goes back to normal. You can still keep the discount.';

  @override
  String get dfeBizSendingLess =>
      'The customer is sending less. The price is back to normal. You can still send a discount.';

  @override
  String get dfeReceivedTitle =>
      'The discount was only for everything on the list.';

  @override
  String get dfeReceivedKept =>
      'Some items did not come. You kept the discount.';

  @override
  String get dfeReceivedNormal =>
      'Some items did not come, so the price is back to normal.';

  @override
  String get dfeUseNormalPrice => 'Use the normal price';

  @override
  String get dfeKeepDiscount => 'Keep the discount';

  @override
  String get dfeForAllLine => 'This price is for everything on your list.';

  @override
  String get dfeSendingLess => 'Sending less? The price can change.';

  @override
  String get dfeIWillSendLess => 'I will send less';

  @override
  String get dfeWhatWillYouSend => 'What will you send?';

  @override
  String get dfeNotSending => 'Not sending';

  @override
  String get dfeOneLess => 'One less';

  @override
  String get dfeOneMore => 'One more';

  @override
  String get dfeNewPrice => 'New price';

  @override
  String get dfeDiscountWasForAll =>
      'The discount was for everything on your list.';

  @override
  String get dfeKeepOne => 'Keep at least one thing, or tap No thanks below.';

  @override
  String get dfeSendOnlyThese => 'Send only these';

  @override
  String get dfeListChanged =>
      'You changed your list. The discount was for everything, so this is the normal price.';

  @override
  String get dfeErrSendLessUnavailable =>
      'This list cannot be changed here. Message the business.';

  @override
  String get dfeErrNothingChanged => 'Nothing was taken off the list.';

  @override
  String get dfeErrPriceChanged =>
      'The price changed. Look at the new price first.';

  @override
  String get smcWordSea => 'Sea';

  @override
  String get smcWordAir => 'Air';

  @override
  String get smcSeaHint => 'Barrels, big boxes and cars';

  @override
  String get smcAirHint => 'Phones, laptops and small boxes';

  @override
  String smcGapAir(String country) {
    return 'We are still vetting businesses that fly to $country.';
  }

  @override
  String smcGapSea(String country) {
    return 'We are still vetting businesses that ship by sea to $country.';
  }

  @override
  String get smcOtherWay => 'You can still send it another way:';

  @override
  String get smcOtherWayToday => 'You can send it another way today:';

  @override
  String smcNearbyAir(String country) {
    return 'Fly it to $country instead';
  }

  @override
  String smcNearbySea(String country) {
    return 'Ship it by sea to $country instead';
  }

  @override
  String smcNearbyNote(String country) {
    return 'It arrives in $country. Your receiver collects it there.';
  }

  @override
  String smcOtherModeAir(String country) {
    return 'Send it by air to $country';
  }

  @override
  String smcOtherModeSea(String country) {
    return 'Send it by sea to $country';
  }

  @override
  String get smcReviewTitle => 'Check your request';

  @override
  String get smcTravels => 'Travels';

  @override
  String get smcByAir => 'By air';

  @override
  String get smcBySea => 'By sea';

  @override
  String get smcGoingTo => 'Going to';

  @override
  String get smcWhatYouSend => 'What you are sending';

  @override
  String get smcBringIn => 'You bring it in';

  @override
  String get smcPickupBy => 'The business picks it up';

  @override
  String get smcChange => 'Change';

  @override
  String get rfxAskAboutItem => 'Ask about this item';

  @override
  String get rfxCannotTake => 'We cannot take this';

  @override
  String get rfxUndo => 'Undo';

  @override
  String get rfxNotTakenByYou => 'You do not take this item';

  @override
  String rfxCustomerSays(String words) {
    return 'The customer says: $words';
  }

  @override
  String rfxYouAsked(String question) {
    return 'You asked: $question';
  }

  @override
  String get rfxNoAnswerYet => 'No answer yet';

  @override
  String rfxCustomerAnswered(String answer) {
    return 'The customer answered: $answer';
  }

  @override
  String get rfxCustomerSentPhoto => 'The customer sent the photo';

  @override
  String rfxTakenOf(int count, int of) {
    return 'For $count of $of items. The customer is told which items you do not take.';
  }

  @override
  String get rfxNoneTaken =>
      'You cannot take any item. Use Not for us instead.';

  @override
  String get rfxDeclineAfterAgreed =>
      'The customer already agreed. Take the item off when you receive the package, or cancel the request.';

  @override
  String rfxRaiseTitle(String total) {
    return 'This price is higher than the one you sent ($total)';
  }

  @override
  String get rfxRaiseLede =>
      'The customer sees the old price, the new price and your reason.';

  @override
  String get rfxRaiseWhy => 'Why is it higher?';

  @override
  String get rfxRaiseChoose => 'Choose a reason';

  @override
  String get rfxRaiseMoreItems => 'More items than I counted';

  @override
  String get rfxRaiseBigger => 'Bigger or heavier than I thought';

  @override
  String get rfxRaiseTypo => 'I typed the wrong number';

  @override
  String get rfxRaiseOther => 'Another reason';

  @override
  String get rfxRaiseSayWhy => 'Say why';

  @override
  String get rfxRaiseDetails => 'More details (optional)';

  @override
  String get rfxRaiseErrRequired =>
      'The price is higher than the one you sent. Choose why.';

  @override
  String get rfxRaiseErrInvalid =>
      'Say why the price is higher, in a few words.';

  @override
  String get rfxCorrectNote =>
      'You can correct your price until the customer chooses. A higher price needs a reason.';

  @override
  String get rfxQuestionLede => 'What do you need to know?';

  @override
  String get rfxAskWhat => 'What is it?';

  @override
  String get rfxAskPhoto => 'Send a photo';

  @override
  String get rfxAskCount => 'How many?';

  @override
  String get rfxAskSize => 'What size?';

  @override
  String get rfxOwnWords => 'Your own words (optional)';

  @override
  String get rfxQuestionHint =>
      'Goes through Laawol’s WhatsApp, in the customer’s language. Do not write a phone number, link or email.';

  @override
  String get rfxSendQuestion => 'Send question';

  @override
  String get rfxQuestionSent => 'Question sent. The answer shows on this item.';

  @override
  String get rfxErrChooseQuestion => 'Choose a question or write one.';

  @override
  String get rfxErrQuestionOpen =>
      'You already asked about this item. Wait for the answer.';

  @override
  String get rfxErrPieceUnknown =>
      'That item is not on the request any more. Close this and open it again.';

  @override
  String get rfxErrAnswerRequired => 'Write your answer.';

  @override
  String rfxTakes(int count, int of, String names) {
    return 'Takes $count of $of items. Not: $names.';
  }

  @override
  String rfxLeavesOut(String business, String names) {
    return '$business does not take: $names. This price is for the rest only.';
  }

  @override
  String rfxNotTaken(String names) {
    return 'The business cannot take: $names. This price is for the rest only.';
  }

  @override
  String get rfxNotTakenTag => 'Not taken';

  @override
  String rfxPriceCorrected(String from, String to) {
    return 'Price corrected: was $from, now $to.';
  }

  @override
  String rfxWhy(String reason) {
    return 'Why: $reason';
  }

  @override
  String get rfxSeenMoreItems => 'More items than first counted';

  @override
  String get rfxSeenBigger => 'Bigger or heavier than first thought';

  @override
  String get rfxSeenTypo => 'The first price was typed wrong';

  @override
  String get rfxPhotoSentThanks => 'Photo sent. Thank you.';

  @override
  String get rfxAddPhoto => 'Add a photo';

  @override
  String get insPhone => 'Phone';

  @override
  String get insLaptop => 'Laptop';

  @override
  String get insTablet => 'Tablet';

  @override
  String get insElectronics => 'Other electronics';

  @override
  String get insClothes => 'Clothes';

  @override
  String get insShoes => 'Shoes';

  @override
  String get insFood => 'Food';

  @override
  String get insBeauty => 'Beauty products';

  @override
  String get insMedicine => 'Medicine';

  @override
  String get insOther => 'Other';

  @override
  String get insTitle => 'What is inside?';

  @override
  String get insTapHint => 'Tap every picture that fits.';

  @override
  String get insElecTitle => 'Phones and electronics';

  @override
  String get insElecNote => 'Priced on the price you bought it for.';

  @override
  String get insHowMany => 'How many?';

  @override
  String get insPaidOne => 'What price did you buy it for?';

  @override
  String get insPaidEach => 'What price did you buy one for?';

  @override
  String get insPaidReal =>
      'Write the real price you paid. The business can check it.';

  @override
  String get insPaidLimit =>
      'If it gets lost, you cannot get back more than this price.';

  @override
  String get insSeePrice => 'See today’s price';

  @override
  String get insModelLabel => 'Which one?';

  @override
  String get insPhoneBrand => 'Which phone?';

  @override
  String get insPhoneBrandChoose => 'Choose the brand';

  @override
  String get insPhoneBrandOther => 'Another brand';

  @override
  String get insPhoneModel => 'Which model?';

  @override
  String get insPhoneModelChoose => 'Choose the model';

  @override
  String get insPhoneModelUnknown => 'I don’t know the model';

  @override
  String get insPhoneModelUnlisted => 'Not in the list';

  @override
  String get insPhoneTyped => 'Write which phone it is';

  @override
  String get insPhoneSearch => 'Search';

  @override
  String get insModelHintLaptop => 'e.g. HP 15';

  @override
  String get insModelHintTablet => 'e.g. iPad 9';

  @override
  String get insModelHintElectronics => 'e.g. PlayStation 5';

  @override
  String get insErrPaid => 'Write the price you paid.';

  @override
  String get insErrPaidBad => 'Write the price you paid, in dollars.';

  @override
  String get insCondition => 'New or second hand?';

  @override
  String get insConditionNew => 'Brand new';

  @override
  String get insConditionUsed => 'Second hand';

  @override
  String get insErrCondition => 'Tap new or second hand.';

  @override
  String get insErrConditionAll =>
      'Say if each phone or electronic item is new or second hand.';

  @override
  String get insStateNew => 'new';

  @override
  String get insStateUsed => 'second hand';

  @override
  String get insGoodsTitle => 'Everything else';

  @override
  String get insGoodsNote => 'Weighed when you bring it.';

  @override
  String get insOtherLabel => 'What is the other thing?';

  @override
  String get insOtherHint => 'e.g. a rice cooker';

  @override
  String get insErrOther => 'Say what the other thing is.';

  @override
  String get insWeightLabel => 'Do you know the weight? (optional)';

  @override
  String get insWeightHelp =>
      'If you write it, the business can tell you the price before you come.';

  @override
  String get insErrEmpty => 'Tap what is inside.';

  @override
  String get insErrEmptyAll => 'Tap what is inside each package.';

  @override
  String get insErrInvalid => 'Tap what is inside again.';

  @override
  String get insErrQuantity => 'Say how many, from 1 to 50.';

  @override
  String get insErrPaidAll =>
      'Write the price you paid for each phone or electronic item.';

  @override
  String get insPackagesTitle => 'Packages';

  @override
  String get insPackagesNote =>
      'Tap what is inside each package. You get the business’s price here in the app.';

  @override
  String get insPackage => 'Package';

  @override
  String get insAddPackage => 'Add a package';

  @override
  String get insInside => 'Inside';

  @override
  String insBought(String name, String price) {
    return '$name · bought for $price';
  }

  @override
  String insBoughtEach(String name, String price) {
    return '$name · bought for $price each';
  }

  @override
  String get insPriceOnValue => 'Price it on the value.';

  @override
  String insCustomerSays(String weight, String unit) {
    return 'Customer says about $weight $unit';
  }

  @override
  String get insWeighAtDropoff => 'Weigh it at drop-off.';

  @override
  String get insSeaNote =>
      'By sea, for a thing that is not a barrel, a box or a car. You get the business’s price here in the app.';

  @override
  String get insSeaWriteName => 'Write the name of the thing.';

  @override
  String get insSeaHint => 'e.g. a TV, a generator, a mattress';

  @override
  String get insPhotoHint =>
      'A photo, if you can. With a photo the business can give its price faster.';

  @override
  String get brgAskButton => 'Ask for a better price';

  @override
  String get brgSheetTitle => 'Ask for a better price';

  @override
  String get brgFieldLabel => 'What price would work for you?';

  @override
  String get brgSend => 'Send';

  @override
  String get brgSentDone => 'Sent. The business will answer.';

  @override
  String brgWaiting(String amount) {
    return 'You asked for $amount. Waiting for the business.';
  }

  @override
  String brgWas(String was, String now) {
    return 'Was $was, now $now';
  }

  @override
  String get brgBest => 'This is their best price.';

  @override
  String get brgTooLate =>
      'Too late to bargain. You can still choose this price.';

  @override
  String get brgErrUsed =>
      'You already asked this business for a better price.';

  @override
  String get brgErrNotLower => 'Type a price lower than the one shown.';

  @override
  String get brgErrTooLow => 'That is too low. Try a higher price.';

  @override
  String get brgErrOff => 'This business does not take price requests.';

  @override
  String get brgErrLate =>
      'Too late to bargain. You can still choose this price.';

  @override
  String get brgErrNoPrice => 'There is no price to bargain on yet.';

  @override
  String get brgErrAgreed => 'You already chose this price.';

  @override
  String get brgErrAnswered => 'This request was already answered.';

  @override
  String get brgErrCounterInvalid =>
      'Your price must be between the customer’s price and yours.';

  @override
  String get brgErrSettingInvalid =>
      'That bargaining setting is not allowed. Pick 5% to 50%.';

  @override
  String get brgErrAmount => 'Type a price.';

  @override
  String brgCardTitle(String asked, String from) {
    return 'The customer asks for $asked (your price $from)';
  }

  @override
  String brgYes(String amount) {
    return 'Yes, $amount';
  }

  @override
  String get brgCounterButton => 'I can do …';

  @override
  String get brgCounterTitle => 'I can do';

  @override
  String get brgCounterField => 'Your price';

  @override
  String brgCounterRange(String low, String high) {
    return 'Between $low and $high';
  }

  @override
  String get brgBestButton => 'This is my best price';

  @override
  String get brgAnswerSent => 'Answer sent.';

  @override
  String brgYouSaidYes(String amount) {
    return 'You said yes: $amount';
  }

  @override
  String brgYouOffered(String amount) {
    return 'You offered $amount';
  }

  @override
  String get brgYouSaidBest => 'You said this is your best price.';

  @override
  String get brgSettingTitle => 'Bargaining';

  @override
  String get brgSettingNote => 'Customers can ask you for a lower price.';

  @override
  String get brgPercentLabel => 'Customers may ask for up to';

  @override
  String brgPercentItem(int percent) {
    return '$percent% off';
  }

  @override
  String get brgNotice =>
      'Customers can now ask you for up to 10% off. Change it or switch it off here.';

  @override
  String get brgNoticeDismiss => 'Got it';

  @override
  String get brgErrNone => 'Nothing was asked on this request.';

  @override
  String brgTooLowTry(String business) {
    return 'That is too low for $business. Try a higher price.';
  }

  @override
  String brgTriesLeft(int n) {
    return '$n tries left';
  }

  @override
  String get brgTryLeftOne => '1 try left';

  @override
  String brgTooLowClosed(String business, String price) {
    return 'That is too low for $business. You can still choose their price of $price.';
  }

  @override
  String brgAskNote(String business) {
    return 'You can ask $business once. If they do not answer, their price stays and you can still choose it.';
  }

  @override
  String get adrPickupLabel => 'Pickup address';

  @override
  String get adrSearchHint => 'Start typing your address';

  @override
  String get adrUseCurrentLocation => 'Use my current location';

  @override
  String get adrEnterYourself => 'Enter the address yourself';

  @override
  String get adrChange => 'Change';

  @override
  String get adrAptLabel => 'Apt, suite, floor (optional)';

  @override
  String get adrUnitedStates => 'United States';

  @override
  String get adrNoSuggestions =>
      'No suggestions right now. You can type the address.';

  @override
  String get adrNeedsNumber => 'Add the building number.';

  @override
  String get adrStreetLabel => 'Street address';

  @override
  String get adrCityLabel => 'City';

  @override
  String get adrStateLabel => 'State';

  @override
  String get adrZipLabel => 'ZIP code';

  @override
  String get adrCountryLabel => 'Country';

  @override
  String get adrLocating => 'Getting your location...';

  @override
  String get adrSearchInstead => 'Search for your address instead';

  @override
  String get adrSuggestionsLabel => 'Address suggestions';

  @override
  String get rvmTheCompany => 'the company';

  @override
  String rvmTalkWith(String business) {
    return 'Talk with $business';
  }

  @override
  String get rvmBusinessTitle => 'Messages with the customer';

  @override
  String get rvmTypeHint => 'Type a message';

  @override
  String get rvmHoldToTalk => 'Hold to talk';

  @override
  String get rvmSlideCancel => 'Slide to cancel';

  @override
  String get rvmLetGoSend => 'Let go to send · up to 5:00';

  @override
  String get rvmVoiceExpired => 'Voice message (expired)';

  @override
  String rvmOnlyYouAnd(String business) {
    return 'Only you and $business see this.';
  }

  @override
  String get rvmPhoneHidden =>
      'Your phone number stays hidden until you choose a business.';

  @override
  String rvmChoseClosed(String business) {
    return 'You chose $business. This conversation is closed. You can still read it.';
  }

  @override
  String get rvmClosedSupport =>
      'This conversation is closed. A problem? Contact Laawol Support';

  @override
  String get rvmContactSupport => 'Contact Laawol Support';

  @override
  String get rvmClosedBusiness =>
      'This conversation is closed. You can still read it.';

  @override
  String get rvmMicBlocked => 'Allow the microphone to send a voice message.';

  @override
  String rvmSentBy(String name) {
    return 'Sent by $name';
  }

  @override
  String get rvmNewFromCustomer => 'New message from the customer';

  @override
  String get rvmSend => 'Send';

  @override
  String get rvmEmpty => 'No messages yet. Say hello.';

  @override
  String get rvmErrClosed => 'This conversation is closed.';

  @override
  String get rvmErrEmpty => 'Type a message first.';

  @override
  String get rvmErrTooLong =>
      'That message is too long. Keep it under 1,000 characters.';

  @override
  String get rvmErrVoiceShort =>
      'That voice message is too short. Hold the microphone a little longer.';

  @override
  String get rvmErrVoiceLong =>
      'That voice message is too long. The limit is 5:00.';

  @override
  String get rvmErrNotAllowed => 'You cannot send messages on this request.';

  @override
  String get phaSignInIntroText =>
      'We\'ll send a 6-digit code to this number by text message.';

  @override
  String get phaSendByWhatsApp => 'Send it on WhatsApp instead';

  @override
  String get phaSlowError => 'This is taking too long. Try the other way.';

  @override
  String get phaUseNewestCode => 'Use the newest code.';

  @override
  String get phaWhatsAppFailedNote =>
      'The WhatsApp message did not arrive, so we\'ll send it by text.';

  @override
  String waWaitingCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count customers waiting',
      one: '1 customer waiting',
    );
    return '$_temp0';
  }

  @override
  String waWaitingCard(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count customers waiting for your reply',
      one: '1 customer waiting for your reply',
    );
    return '$_temp0';
  }

  @override
  String get pfsAnotherCountry => 'Another country';

  @override
  String get pfsChangeCountry => 'Change the country';

  @override
  String get rqcTitle => 'Quick check';

  @override
  String get rqcSendAnyway => 'Send anyway';

  @override
  String get rqcMustAnswer => 'Answer the question to send.';

  @override
  String get rqcNo => 'No';

  @override
  String get rqcAskPhone => 'Is this a phone?';

  @override
  String get rqcYesPhone => 'Yes, a phone';

  @override
  String get rqcAskLaptop => 'Is this a laptop?';

  @override
  String get rqcYesLaptop => 'Yes, a laptop';

  @override
  String get rqcAskTablet => 'Is this a tablet?';

  @override
  String get rqcYesTablet => 'Yes, a tablet';

  @override
  String get rqcAskTv => 'Is this a TV?';

  @override
  String get rqcYesTv => 'Yes, a TV';

  @override
  String get rqcAskElectronic => 'Is this electronic?';

  @override
  String get rqcYes => 'Yes';

  @override
  String get rqcYesAnotherDevice => 'Yes, another device';

  @override
  String get rqcAskClothes => 'Are these clothes?';

  @override
  String get rqcYesClothes => 'Yes, clothes';

  @override
  String get rqcAskShoes => 'Are these shoes?';

  @override
  String get rqcYesShoes => 'Yes, shoes';

  @override
  String get rqcAskFood => 'Is this food?';

  @override
  String get rqcYesFood => 'Yes, food';

  @override
  String get rqcAskMedicine => 'Is this medicine?';

  @override
  String get rqcYesMedicine => 'Yes, medicine';

  @override
  String get rqcAskBeauty => 'Are these beauty products?';

  @override
  String get rqcYesBeauty => 'Yes, beauty products';

  @override
  String get rqcAskBarrel => 'Is this a barrel?';

  @override
  String get rqcYesBarrel => 'Yes, a barrel';

  @override
  String get rqcAskBox => 'Is this a box?';

  @override
  String get rqcYesBox => 'Yes, a box';

  @override
  String get rqcAskCar => 'Is this a car?';

  @override
  String get rqcYesCar => 'Yes, a car';

  @override
  String get hbnAskTitle => 'Get your prices';

  @override
  String get hbnAskText =>
      'Laawol sends your request to approved shipping companies. They answer with a price. You see their name with their price.';

  @override
  String get hbnSignInLine =>
      'Have an account? Sign in to choose the companies.';

  @override
  String get hbnAsking =>
      'We are asking for your prices. You will get a notification as soon as one arrives.';

  @override
  String get hbnChoosePrice => 'Choose the price you want.';

  @override
  String hbnFirstPrice(String price) {
    return 'A first price is in: $price';
  }

  @override
  String get hbnNoPriceYet => 'No price yet';

  @override
  String get hbnCompany => 'A company';

  @override
  String get hbnLeftCars => 'This price is for the packages only, not the car.';

  @override
  String get hbnLeftPackages =>
      'This price is for the car only, not the packages.';

  @override
  String hbnChooseUntil(String day) {
    return 'You can choose until $day.';
  }

  @override
  String get hbnChooseCompanies => 'Choose the companies';

  @override
  String get hbnTodayPrices =>
      'These are today’s prices. Items that are weighed get their final price at the counter.';

  @override
  String get hbnPriceAfterSend => 'You see the price after you send';

  @override
  String get hbnItemsIntro =>
      'Add each thing you will hand over. You see the prices after you send.';

  @override
  String get hbnItemsIntroBarrel =>
      'Add each thing you will hand over. If a price is not shown, you get it after you send.';

  @override
  String get hbnPickupFee =>
      'The pickup fee depends on the address. You see it with your price.';

  @override
  String get hbnNobodyThatWay =>
      'No company takes it that way. Choose the other way, or go back and change the items.';

  @override
  String get hbnNobodyPicksUp =>
      'No company picks up at that address. Try another address, or bring it in.';

  @override
  String get hbnErrNobody =>
      'We are working on it. No company can take this yet. Try another way to send it, or another country.';

  @override
  String get hbnNoPricesBody =>
      'No price came this time. Ask again, or start a new request.';

  @override
  String get hbnAgainHint => 'Sends the same request again. Nothing to retype.';

  @override
  String get hbnPriceRequest => 'Price request';

  @override
  String get hbnOpenToAccept => 'Open your request to accept this price.';

  @override
  String hbnYourPrice(String price) {
    return 'Your price: $price';
  }

  @override
  String get hbnStepAccept =>
      'You accept the price. Open your request and say yes. Nothing is agreed before that.';

  @override
  String get hbnSeeYourPrice => 'See your price';

  @override
  String get pointsHowEarnShort => 'Earn points';

  @override
  String get pointsHowStepSend => 'Send with Laawol';

  @override
  String get pointsHowStepDelivered => 'Delivered and paid';

  @override
  String get pointsHowStepEarn => '1 point for every \$1';

  @override
  String get pointsHowExample => 'You pay \$240';

  @override
  String get pointsHowExamplePts => '+240 points';

  @override
  String get pointsHowNeverDown => 'Your level never goes down';

  @override
  String get pointsHowBonusProfile => 'Finish your profile';

  @override
  String get pointsHowBonusReview => 'Rate the company';

  @override
  String get pointsHowBadgesToUnlock => 'Badges to unlock';

  @override
  String get pointsHowMore => 'More';

  @override
  String get pointsHowLess => 'Less';

  @override
  String get pointsInviteVerifyPhone => 'Confirm my phone number';

  @override
  String toUsBizRoute(String country) {
    return '$country → USA';
  }

  @override
  String get toUsBizStartedBySender => 'Started by: sender';

  @override
  String get toUsBizStartedByReceiver => 'Started by: receiver';

  @override
  String get toUsBizPaysSender => 'Pays: sender';

  @override
  String get toUsBizPaysReceiver => 'Pays: receiver';

  @override
  String toUsBizLivesIn(String place) {
    return 'Lives in $place';
  }

  @override
  String toUsBizLivesFar(String city) {
    return 'Lives far from $city';
  }

  @override
  String get toUsBizAskedMail => 'Asked: mail it on';

  @override
  String toUsBizAskedPickup(String city) {
    return 'Asked: pick up in $city';
  }

  @override
  String toUsBizPickUpIn(String city) {
    return 'Pick up in $city';
  }

  @override
  String get toUsBizMailItOn => 'Mail it on';

  @override
  String get toUsBizReceiver => 'Receiver';

  @override
  String get toUsBizWhoPays => 'Who pays?';

  @override
  String get toUsBizReceiverUsa => 'Receiver in the USA';

  @override
  String get toUsBizSenderGuinea => 'Sender in Guinea';

  @override
  String get toUsBizAirPrice => 'Air price';

  @override
  String get toUsBizPriceComing => 'Price coming';

  @override
  String get toUsBizReceiverPaysMailing => 'The receiver pays the mailing.';

  @override
  String toUsBizAfterArrival(String city) {
    return 'After arrival in $city';
  }

  @override
  String get toUsBizMailPrice => 'Mailing price (USD)';

  @override
  String get toUsBizMailPriceNote => 'Mailing price (receiver pays)';

  @override
  String toUsBizTellWhere(String name) {
    return 'Tell $name where to bring it';
  }

  @override
  String get toUsBizTheSender => 'the sender';

  @override
  String get toUsBizShare => 'Share on WhatsApp';

  @override
  String get toUsBizActHandover => 'Pickup or mailing chosen';

  @override
  String get toUsBizSettings => 'Route settings';

  @override
  String get toUsBizRouteOn => 'Route on';

  @override
  String get toUsBizWeShip => 'We ship from Guinea to the USA by air';

  @override
  String get toUsBizOffice => 'Office in Conakry';

  @override
  String get toUsBizOfficeName => 'Office name';

  @override
  String get toUsBizAddress => 'Address';

  @override
  String get toUsBizPhone => 'Phone';

  @override
  String get toUsBizArrival => 'Arrival city';

  @override
  String get toUsBizState => 'State';

  @override
  String get toUsBizCity => 'City';

  @override
  String get toUsBizChooseState => 'Choose the state';

  @override
  String get toUsBizChooseCity => 'Choose the city';

  @override
  String get toUsBizOtherCity => 'Other city';

  @override
  String get toUsBizTypeCity => 'Type the city';

  @override
  String get toUsBizAirPrices => 'Air prices';

  @override
  String get toUsBizOfficeHours => 'Office hours';

  @override
  String get toUsBizOptional => 'Optional';

  @override
  String get toUsBizByLaawol => 'Set up by Laawol';

  @override
  String get toUsBizSaved => 'Saved.';

  @override
  String get toUsBizErrAddress => 'Enter your office address in Conakry.';

  @override
  String get toUsBizErrPhone => 'Enter the office phone with its country code.';

  @override
  String get toUsBizErrCity => 'Enter the US city where packages arrive.';

  @override
  String get toUsBizErrState => 'Choose the US state where packages arrive.';

  @override
  String get toUsBizErrHandover => 'Choose pickup or mail it on.';

  @override
  String get toUsBizErrMailPrice =>
      'Enter a mailing price between \$0 and \$10,000.';

  @override
  String get toUsBizErrNotToUs =>
      'This request is not a Guinea to USA request.';

  @override
  String get toUsFormFromUsa => 'From the USA to Africa';

  @override
  String get toUsFormFromUsaLine => 'By sea or plane';

  @override
  String toUsFormFromOrigin(String id, String origin) {
    String _temp0 = intl.Intl.selectLogic(id, {
      'guinea': 'From Guinea to the USA',
      'other': 'From $origin to the USA',
    });
    return '$_temp0';
  }

  @override
  String get toUsFormPlaneOnly => 'By plane only';

  @override
  String get toUsFormNothingNow => 'Nothing to pay now.';

  @override
  String get toUsFormWho => 'Who are you?';

  @override
  String toUsFormIamIn(String origin) {
    return 'I am in $origin';
  }

  @override
  String get toUsFormIamUsa => 'I am in the USA';

  @override
  String get toUsFormISend => 'I send the package';

  @override
  String get toUsFormIReceive => 'I receive the package';

  @override
  String toUsFormYouSendFrom(String origin) {
    return 'You send from $origin';
  }

  @override
  String toUsFormPersonIn(String origin) {
    return 'The person in $origin';
  }

  @override
  String get toUsFormYouSend => 'You send';

  @override
  String get toUsFormPersonSends => 'This person sends';

  @override
  String get toUsFormYourName => 'Your name';

  @override
  String get toUsFormTheirName => 'Their name';

  @override
  String get toUsFormYourWhatsApp => 'Your WhatsApp number';

  @override
  String get toUsFormTheirWhatsApp => 'Their WhatsApp number';

  @override
  String get toUsFormYouReceiveUsa => 'You receive in the USA';

  @override
  String get toUsFormPersonUsa => 'The person in the USA';

  @override
  String get toUsFormYourPhone => 'Your phone';

  @override
  String get toUsFormTheirPhone => 'Their phone';

  @override
  String toUsFormArrives(String city) {
    return 'It arrives in $city.';
  }

  @override
  String get toUsFormState => 'State';

  @override
  String get toUsFormCity => 'City';

  @override
  String get toUsFormChoose => 'Choose';

  @override
  String get toUsFormSearch => 'Search';

  @override
  String get toUsFormOtherCity => 'Other city';

  @override
  String get toUsFormTypeCity => 'Type the city';

  @override
  String get toUsFormStreet => 'Street (optional)';

  @override
  String get toUsFormApartment => 'Apt, suite, floor (optional)';

  @override
  String get toUsFormZip => 'ZIP code (optional)';

  @override
  String toUsFormFarMe(String city) {
    return 'You live far from $city. How do you get it?';
  }

  @override
  String toUsFormFarThem(String city) {
    return 'They live far from $city. How do they get it?';
  }

  @override
  String toUsFormWishPickupMe(String city) {
    return 'I pick it up in $city';
  }

  @override
  String toUsFormWishPickupThem(String city) {
    return 'Picked up in $city';
  }

  @override
  String get toUsFormWishPickupLine => 'At the business’s office';

  @override
  String get toUsFormWishMailMe => 'Mail it to me';

  @override
  String get toUsFormWishMailThem => 'Mailed to their home';

  @override
  String get toUsFormWishMailPayMe => 'You pay the mailing';

  @override
  String get toUsFormWishMailPayThem => 'The receiver pays the mailing';

  @override
  String get toUsFormWhoPays => 'Who pays?';

  @override
  String get toUsFormIPay => 'I pay';

  @override
  String get toUsFormOtherPays => 'The other person pays';

  @override
  String get toUsFormPayBusiness => 'You pay the business, not Laawol.';

  @override
  String get toUsFormMailingPayer => 'The receiver pays the mailing.';

  @override
  String get toUsFormInside => 'What’s inside?';

  @override
  String get toUsFormBox => 'Box';

  @override
  String get toUsFormBag => 'Bag';

  @override
  String get toUsFormFood => 'Food';

  @override
  String get toUsFormDocuments => 'Documents';

  @override
  String get toUsFormWhatIsIt => 'What is it?';

  @override
  String get toUsFormWeight => 'How heavy is it all together?';

  @override
  String get toUsFormSetPrices => 'Items with a set price';

  @override
  String get toUsFormPhotosHint =>
      'Optional, up to 5 photos. Only the business sees them.';

  @override
  String get toUsFormPaidTitle => 'What did you pay for it?';

  @override
  String get toUsFormPaidWhy =>
      'The business prices electronics on what they cost.';

  @override
  String get toUsFormPaidOne => 'Purchase price';

  @override
  String get toUsFormPaidEach => 'Price for one';

  @override
  String get toUsFormCurrency => 'Currency';

  @override
  String get toUsFormPaidBad => 'Write the price with numbers only.';

  @override
  String get toUsFormWhichOne => 'Which one?';

  @override
  String get toUsFormPickBusiness => 'Pick a business';

  @override
  String get toUsFormPriceComing => 'Price coming';

  @override
  String get toUsFormACompany => 'A company';

  @override
  String get toUsFormLastLook => 'Last look';

  @override
  String get toUsFormByPlane => 'By plane';

  @override
  String get toUsFormRole => 'Your role';

  @override
  String get toUsFormSender => 'Sender';

  @override
  String get toUsFormReceiver => 'Receiver';

  @override
  String get toUsFormTheSender => 'The sender';

  @override
  String get toUsFormTheReceiver => 'The receiver';

  @override
  String get toUsFormContents => 'Contents';

  @override
  String get toUsFormEdit => 'Edit';

  @override
  String toUsFormPhotoCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count photos',
      one: '$count photo',
    );
    return '$_temp0';
  }

  @override
  String get toUsFormNothingPayBusiness =>
      'Nothing to pay now. You pay the business, not Laawol.';

  @override
  String get toUsFormUploading => 'Uploading photos...';

  @override
  String get toUsFormSending => 'Sending request...';

  @override
  String get toUsFormSend => 'Send';

  @override
  String get toUsFormNext => 'What happens next';

  @override
  String get toUsFormNext1 => 'The company sends you its price.';

  @override
  String get toUsFormNext2 => 'You say yes.';

  @override
  String get toUsFormNext3 => 'We show you where to bring the package.';

  @override
  String get toUsFormMaps => 'Open in Maps';

  @override
  String get toUsFormCallOffice => 'Call the office';

  @override
  String get toUsFormShare => 'Send the address on WhatsApp';

  @override
  String toUsFormTellSender(String sender, String place) {
    return 'Tell $sender to bring the package to $place.';
  }

  @override
  String toUsFormBringIt(String place) {
    return 'Bring the package to $place. They will call you.';
  }

  @override
  String get toUsFormWhereToBring => 'Where to bring the package';

  @override
  String toUsFormShareText(String place) {
    return 'Bring the package to $place.';
  }

  @override
  String toUsFormShareTextCode(String place, String code) {
    return 'Bring the package to $place. Request $code.';
  }

  @override
  String get toUsFormCopyCode => 'Copy code';

  @override
  String get toUsFormCopied => 'Copied';

  @override
  String toUsFormAboutKg(String kg) {
    return 'About $kg kg';
  }

  @override
  String toUsFormAboutKgSmall(String kg) {
    return 'about $kg kg';
  }

  @override
  String toUsFormWishPickup(String city) {
    return 'Pick up in $city';
  }

  @override
  String toUsFormWishMail(String place) {
    return 'Mailed to $place';
  }

  @override
  String toUsFormRoute(String origin) {
    return '$origin → USA';
  }

  @override
  String toUsFormMarkOffice(String city) {
    return 'Brought to the office in $city';
  }

  @override
  String get toUsFormMarkPlane => 'On the plane';

  @override
  String toUsFormMarkArrived(String city) {
    return 'Arrived in $city';
  }

  @override
  String toUsFormMarkPickedUp(String city) {
    return 'Picked up in $city';
  }

  @override
  String get toUsFormMarkMailedYou => 'Mailed to you';

  @override
  String get toUsFormMarkMailedThem => 'Mailed to the receiver';

  @override
  String get toUsFormMailing => 'Mailing';

  @override
  String get toUsFormAirPrice => 'Air price';

  @override
  String get toUsFormDropoffPhoto => 'Photo of the drop-off';

  @override
  String get toUsFormErrStartedBy => 'Say who you are.';

  @override
  String get toUsFormErrPayer => 'Say who pays.';

  @override
  String get toUsFormErrCity => 'Enter the city.';

  @override
  String get toUsFormErrState => 'Choose the state.';

  @override
  String get toUsFormErrZip => 'Enter 5 numbers.';

  @override
  String get toUsFormErrWish => 'Choose how it reaches the receiver.';

  @override
  String get toUsFormErrRoute => 'This business does not fly from Guinea now.';

  @override
  String get toUsFormErrAsk => 'Choose one business.';

  @override
  String get toUsFormErrUpdate => 'Update the app to see this.';

  @override
  String get toUsFormErrOrigin => 'Go back and send again.';

  @override
  String get toUsFormWeightType => 'Or type the kilos';

  @override
  String get toUsFormWeightDontKnow => 'I don’t know';

  @override
  String get toUsFormWeightWillWeigh => 'The business will weigh it.';

  @override
  String get toUsFormWeightUnknown => 'Weight not known';

  @override
  String get toUsFormErrWeight => 'Say how heavy it is, or tap I don’t know.';

  @override
  String get toUsFormTapContents =>
      'Now tap what is in it too: clothes, food, a phone…';

  @override
  String get toUsFormSendPackage => 'Send a package';

  @override
  String get toUsFormErrName => 'Enter the name.';

  @override
  String get toUsFormErrPhone => 'Enter the number.';

  @override
  String get toUsBizNoWeight => 'The customer did not give the weight.';

  @override
  String get kgModePerKg => 'Price per kg';

  @override
  String get kgModeOne => 'One price';

  @override
  String get kgModeQuestion => 'How do you price it?';

  @override
  String get kgPricedByWeight => 'Priced by weight';

  @override
  String get kgPricedBelow => 'Priced below';

  @override
  String get kgWeightGiven => 'Weight the customer gave';

  @override
  String get kgWeightUnknown => 'Weight not known';

  @override
  String get kgYourPrice => 'Your price per kg';

  @override
  String get kgPerKg => 'per kg';

  @override
  String kgPriceFor(String item) {
    return 'Price for: $item';
  }

  @override
  String get kgLowerSwitch => 'Lower price for more kilos';

  @override
  String get kgFrom => 'From';

  @override
  String get kgCustomerReads => 'The customer reads';

  @override
  String kgEach(String money) {
    return '$money per kg';
  }

  @override
  String kgLowerLine(String weight, String money) {
    return 'From $weight: $money per kg';
  }

  @override
  String kgExample(String first, String second) {
    return 'Example: $first, $second';
  }

  @override
  String kgWeightAt(String weight, String money) {
    return '$weight at $money';
  }

  @override
  String get kgRemember => 'Remember my price for next time';

  @override
  String kgTotalIf(String weight) {
    return 'Total if it is $weight';
  }

  @override
  String get kgEstimatedTotal => 'Estimated total';

  @override
  String get kgErrUnavailable =>
      'A price per kg works only for things sent by plane that go on the scale.';

  @override
  String get kgErrPrice =>
      'Enter your price per kg: numbers only, up to \$1,000.';

  @override
  String get kgErrLower =>
      'Enter from how many kilos, and the lower price per kg.';

  @override
  String get kgErrLowerNotLower =>
      'The price for more kilos must be lower than your price per kg.';

  @override
  String get kgErrDevices => 'Enter the price for each phone or device.';

  @override
  String get kgWeighUnknown =>
      'The company weighs your bag, then you know the total.';

  @override
  String get kgWeighKnown =>
      'The company weighs your bag. The final price comes after.';

  @override
  String get kgSameAnyWeight => 'Same price for any weight';

  @override
  String kgIfItIs(String weight) {
    return 'If it is $weight';
  }

  @override
  String get kgTotalForYourWeight => 'Total for your weight';

  @override
  String get kgOtherItems => 'Other items and pickup';

  @override
  String kgIncludeDevices(String money) {
    return 'These totals include $money for the devices';
  }

  @override
  String kgIncludeDevice(String money) {
    return 'These totals include $money for the phone or device';
  }

  @override
  String kgIncludeFixed(String money) {
    return 'These totals include $money that does not change with the weight';
  }

  @override
  String get kgOlderDevices => 'Phone or device';

  @override
  String get kgByWeight => 'By weight';

  @override
  String get kgPriceLabel => 'Price';

  @override
  String get insErrModel => 'Choose or write the brand and model.';

  @override
  String get insErrModelAll =>
      'Write the brand and model of each phone, tablet or laptop.';

  @override
  String get toUsFormWhere => 'Where are you now?';

  @override
  String get toUsFormIHaveIt => 'I have the package';

  @override
  String get toUsFormSomeoneSends => 'Someone is sending it to me';

  @override
  String get abWhenTitle => 'When do you need it?';

  @override
  String get abNoRush => 'No rush';

  @override
  String get abByDate => 'By a date';

  @override
  String get abPickDate => 'Choose the date';

  @override
  String get abNewYear => 'Before New Year';

  @override
  String get abKorite => 'Before Korité';

  @override
  String get abTabaski => 'Before Tabaski';

  @override
  String abAboutDate(String date) {
    return 'about $date';
  }

  @override
  String get abSeaSoon => 'Sea usually takes 4 to 8 weeks. Air is faster.';

  @override
  String get abSwitchAir => 'Switch to Air';

  @override
  String get abAirSoon =>
      'This is very soon. The companies will tell you if they can.';

  @override
  String get abNeededByLabel => 'Needed by';

  @override
  String abArrivesAbout(String range) {
    return 'Arrives about $range';
  }

  @override
  String get abEstimate => 'Estimate, not a promise';

  @override
  String abCanYes(String date) {
    return 'Can arrive by $date';
  }

  @override
  String abCanMaybe(String date) {
    return 'Maybe by $date';
  }

  @override
  String abCanNo(String date) {
    return 'Too late for $date';
  }

  @override
  String abNeedsByDays(String date, String days) {
    return 'Needs it by $date ($days days)';
  }

  @override
  String abNeedsByOne(String date) {
    return 'Needs it by $date (1 day)';
  }

  @override
  String abNeedsByToday(String date) {
    return 'Needs it by $date (today)';
  }

  @override
  String abNeedsByLate(String date) {
    return 'Needs it by $date (late)';
  }

  @override
  String get abArrivesIn => 'Arrives in about';

  @override
  String get abFromDropoff => 'counting from drop-off';

  @override
  String get abChoose => 'Choose';

  @override
  String abDaysRange(String from, String to) {
    return '$from–$to days';
  }

  @override
  String abWeeksRange(String from, String to) {
    return '$from–$to weeks';
  }

  @override
  String get abArrivesRequired => 'Choose when it arrives';

  @override
  String abCanItTitle(String date) {
    return 'Can it arrive by $date?';
  }

  @override
  String get abYes => 'Yes';

  @override
  String get abMaybe => 'Maybe';

  @override
  String get abTooLate => 'Too late';

  @override
  String get sqsListen => 'Listen';

  @override
  String get sqsStop => 'Stop';

  @override
  String get sqsHelpWhatsApp => 'Need help? Message us on WhatsApp';

  @override
  String get sqsItemsLine => 'Tap a picture. Tap + for one more.';

  @override
  String get sqsItemsSpeech => 'Tap a picture. Tap plus for one more.';

  @override
  String get sqsSending => 'You are sending:';

  @override
  String get sqsNothingYet => 'nothing yet';

  @override
  String get sqsHandoffTitle => 'How does it get to the company?';

  @override
  String get sqsTapOnePicture => 'Tap one picture.';

  @override
  String get sqsTapThePicture => 'Tap the picture.';

  @override
  String get sqsDropOffTitle => 'I drop it off';

  @override
  String get sqsDropOffNote => 'I bring it to the company\'s office';

  @override
  String get sqsPickupTitle => 'They pick it up';

  @override
  String get sqsPickupNote => 'The company comes to my home';

  @override
  String get sqsNoPickupHere => 'Here, no company picks up yet.';

  @override
  String get sqsDayAfter => 'You pick the day after this.';

  @override
  String get sqsPickupScreenTitle => 'Where do they pick it up?';

  @override
  String get sqsPickupLine => 'Start typing. Then tap your address.';

  @override
  String get adrUseWhereIAmNow => 'Use where I am now';

  @override
  String get adrOrTypeIt => 'or type it';

  @override
  String get sqsCompareTitle => 'Who gets your request?';

  @override
  String get sqsCompareLine =>
      'Tap the companies. Each one sends you its price.';

  @override
  String get sqsCompareOneLine => 'Tap a company.';

  @override
  String get sqsSendingTo => 'Sending to:';

  @override
  String get sqsWhenTitle => 'When do you bring it?';

  @override
  String get sqsWhenPickupTitle => 'When do they pick it up?';

  @override
  String get sqsWhenLine => 'Tap a day. Then tap a time.';

  @override
  String get sqsYouBringIt => 'You bring it:';

  @override
  String get sqsTheyPickItUp => 'They pick it up:';

  @override
  String get sqsPeopleTitle => 'Who sends? Who receives?';

  @override
  String get sqsPeopleLine => 'Write the names and phone numbers.';

  @override
  String sqsEmptyBoxes(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count boxes are empty. Fill them, then Send.',
      one: '1 box is empty. Fill it, then Send.',
    );
    return '$_temp0';
  }

  @override
  String get tourSkip => 'Skip';

  @override
  String get tourNext => 'Next';

  @override
  String get tourStart => 'Start';

  @override
  String get tourDone => 'Done';

  @override
  String tourStepOf(int index, int total) {
    return '$index of $total';
  }

  @override
  String get tour1Title => 'One request. Several companies answer.';

  @override
  String get tour1Line =>
      'Say one time what you send. Several shipping companies send you their price.';

  @override
  String get tour2Title => 'You pick the best price.';

  @override
  String get tour2Line =>
      'See the prices side by side. You can ask for a lower price.';

  @override
  String get tour3Title => 'All your packages in one place.';

  @override
  String get tour3Line =>
      'Every company, every package, here in the app. News comes on WhatsApp too.';

  @override
  String get tour4Title => 'Points and help, every time.';

  @override
  String get tour4Line =>
      'Each package gives you points. If something goes wrong, Laawol helps you. Always send through Laawol to keep both.';

  @override
  String get tourSpotSendTitle => 'Tap here to send a package';

  @override
  String get tourSpotSendLine =>
      'Barrels, boxes or a car. Prices come back to you.';

  @override
  String get tourSpotActivityTitle => 'Your packages are here';

  @override
  String get tourSpotActivityLine =>
      'Prices, news and photos of every package. Tap Activity.';

  @override
  String get tourShowAgain => 'Show me how the app works';

  @override
  String get requestDraftNotice =>
      'We keep what you type so we can help you if you don\'t finish.';

  @override
  String get pvTitle => 'How this page works';

  @override
  String get pvWatchHow => 'Watch how';

  @override
  String get pvGotIt => 'Got it';

  @override
  String get bphSignInLine => 'Sign in to see their phone number';

  @override
  String bphWhatsAppBusiness(String business) {
    return 'WhatsApp $business';
  }

  @override
  String get lwcCallFree => 'Call free in the app';

  @override
  String get lwcYouPayNothing => 'You pay nothing.';

  @override
  String get lwcOtherWays => 'Other ways';

  @override
  String get lwcOutsideUsCost => 'Calls from outside the US cost money.';

  @override
  String get lwcDial => 'Dial';

  @override
  String lwcWaHelloCountry(String country) {
    return 'Hi, I found you on Laawol. I want to send a package to $country.';
  }

  @override
  String get lwcWaHello => 'Hi, I found you on Laawol.';

  @override
  String get lwcConnecting => 'Connecting…';

  @override
  String get lwcRinging => 'Ringing…';

  @override
  String get lwcFreeCallBadge => 'Free call through Laawol';

  @override
  String get lwcMute => 'Mute';

  @override
  String get lwcSpeaker => 'Speaker';

  @override
  String get lwcEndCall => 'End call';

  @override
  String get lwcFooter =>
      'Uses your internet, like a WhatsApp call. Weak internet? You can send a WhatsApp instead.';

  @override
  String get lwcAllowMic => 'Allow the microphone to call';

  @override
  String get lwcCouldNotConnect => 'The call could not connect';

  @override
  String get lwcOneMinuteLeft => '1 minute left';

  @override
  String get lwcCallEnded => 'Call ended';

  @override
  String lwcCallEndedTime(String time) {
    return 'Call ended · $time';
  }

  @override
  String lwcDidNotAnswer(String company) {
    return '$company did not answer';
  }

  @override
  String get lwcCallYouBack => 'They will call you back';

  @override
  String get lwcWeSentThem => 'We sent them your name and number:';

  @override
  String get lwcLeaveVoice => 'Leave a voice message';

  @override
  String get lwcVoiceSent => 'Voice message sent';

  @override
  String get lwcSendWhatsApp => 'Send a WhatsApp';

  @override
  String get lwcCallAgain => 'Call again';

  @override
  String get lwcMinutesUsed =>
      'You used today\'s free minutes. Send a WhatsApp or call tomorrow.';

  @override
  String get lwcSignInToCall => 'Sign in to call';

  @override
  String get lwcCallsTitle => 'Calls';

  @override
  String get lwcMissed => 'Missed';

  @override
  String lwcMinutes(int n) {
    return '$n min';
  }

  @override
  String get lwcFoundYou => 'Found you on Laawol';

  @override
  String get lwcCallBack => 'Call back';

  @override
  String get lwcNoCalls =>
      'No calls yet. Customers can call you free through Laawol.';

  @override
  String get lwcVoiceMessage => 'Voice message';

  @override
  String get rmlSea => 'SEA';

  @override
  String get rmlAir => 'AIR';

  @override
  String get rqrFixTitle => 'Fix this to send';

  @override
  String get rqrChecking => 'Checking your request...';

  @override
  String get rqrPhotoLabel => 'Your photo';

  @override
  String rqrCountryAsk(String country) {
    return 'The receiver\'s number is from $country. Is it going to $country?';
  }

  @override
  String rqrYesCountry(String country) {
    return 'Yes, $country';
  }

  @override
  String rqrNoCountry(String country) {
    return 'No, $country';
  }

  @override
  String rqrPaidPhone(String price) {
    return 'Did you really pay $price for this phone?';
  }

  @override
  String rqrPaidLaptop(String price) {
    return 'Did you really pay $price for this laptop?';
  }

  @override
  String rqrPaidTablet(String price) {
    return 'Did you really pay $price for this tablet?';
  }

  @override
  String rqrPaidDevice(String price) {
    return 'Did you really pay $price for this device?';
  }

  @override
  String get rqrChangePrice => 'Change the price';

  @override
  String get rqrEmptyPackage => 'What is in this package?';

  @override
  String get rqrEmptyOther => 'What is it? Please write it.';

  @override
  String get rqrEmptyBox => 'What size is this box?';

  @override
  String get rqrAddIt => 'Add it';

  @override
  String get rqrWhatPaidPhone => 'What price did you pay for this phone?';

  @override
  String get rqrWhatPaidLaptop => 'What price did you pay for this laptop?';

  @override
  String get rqrWhatPaidTablet => 'What price did you pay for this tablet?';

  @override
  String get rqrWhatPaidDevice => 'What price did you pay for this device?';

  @override
  String get rqrWritePrice => 'Write the price';

  @override
  String get rqfMoved => 'We moved it to the right picture.';

  @override
  String get rqfUndo => 'Undo';

  @override
  String get brsSendYourPrice => 'Send your price';

  @override
  String brsBy(String when) {
    return 'By $when';
  }

  @override
  String brsCompanies(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count companies',
      one: '1 company',
    );
    return '$_temp0';
  }

  @override
  String get brsNameAfterChoose => 'Name after they choose';

  @override
  String get brsWhatTheySend => 'What they send';

  @override
  String get brsFromYourList => 'From your price list';

  @override
  String brsSumAll(int count, String total) {
    return 'All $count = $total';
  }

  @override
  String get brsAskAboutIt => 'Ask about it';

  @override
  String get brsCantTake => 'We can’t take it';

  @override
  String get brsPriceSeparately => 'Price separately';

  @override
  String brsPhotosOf(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count photos',
      one: '1 photo',
    );
    return '$_temp0';
  }

  @override
  String get brsMoreOptions => 'More options';

  @override
  String get brsItemFree => 'An item is free';

  @override
  String get brsShowNormal => 'Show my normal price';

  @override
  String get brsTotal => 'Total';

  @override
  String get brsStepSent => 'Price sent';

  @override
  String get brsStepChoose => 'They choose';

  @override
  String get brsStepPay => 'They pay';

  @override
  String get brsYourPrice => 'Your price';

  @override
  String get brsClosed => 'Closed';

  @override
  String get brsNoChoice => 'The customer did not choose anyone';

  @override
  String get brsChoseOther => 'The customer chose another company';

  @override
  String get brsYouDeclined => 'You said not for us';

  @override
  String get brsResult => 'Result';

  @override
  String brsLowestOf(int total) {
    return 'Lowest of $total';
  }

  @override
  String brsRankOf(int position, int total) {
    return 'No. $position of $total';
  }

  @override
  String get brsNotTaken => 'Not taken';

  @override
  String get cclCallCustomer => 'Call customer';

  @override
  String get cclThroughLaawol => 'Through Laawol. The number stays hidden.';

  @override
  String get cclBadge => 'Call through Laawol';

  @override
  String cclSayHello(String company) {
    return 'Say: Hello, this is $company.';
  }

  @override
  String cclDidNotAnswer(String name) {
    return '$name did not answer';
  }

  @override
  String get cclSendMessage => 'Send a message';

  @override
  String get cclErrCallsOff =>
      'Calls are not available right now. Send a message instead.';

  @override
  String get cclErrInternational =>
      'Their number is outside the US. Send a message instead.';

  @override
  String get cclErrNoPhone =>
      'We don\'t have a number for this customer. Send a message instead.';

  @override
  String get cclErrClosed => 'This request is closed.';

  @override
  String get cclErrMinutesUsed =>
      'You used today\'s call minutes. Send a message or call tomorrow.';

  @override
  String get lhHowTitle => 'How do you want your price?';

  @override
  String get lhLaawol => 'Laawol gets my best price';

  @override
  String get lhLaawolLine => 'One price. We do the work.';

  @override
  String get lhCompare => 'I compare myself';

  @override
  String get lhCompareLine => 'See every price and pick.';

  @override
  String get lhPriorityTitle => 'What matters most?';

  @override
  String get lhBoth => 'Both';

  @override
  String get lhBothLine => 'Good price, on time';

  @override
  String get lhPrice => 'Lowest price';

  @override
  String get lhPriceLine => 'Cheapest';

  @override
  String get lhFast => 'Fastest';

  @override
  String get lhFastLine => 'Arrives soonest';

  @override
  String get lhReadyTitle => 'Are your things ready to send?';

  @override
  String get lhReadyYes => 'Yes, ready';

  @override
  String get lhReadyYesLine => 'I can bring them now';

  @override
  String get lhReadyNo => 'Just the price';

  @override
  String get lhReadyNoLine => 'Not ready yet';

  @override
  String lhWeekendBy(String time) {
    return 'Weekend: your price by $time.';
  }

  @override
  String lhHolidayBy(String time) {
    return 'Holiday: your price by $time.';
  }

  @override
  String get lhWaitingTitle => 'Laawol is getting your price';

  @override
  String get lhTimeLeft => 'Time left';

  @override
  String lhBy(String time) {
    return 'By $time';
  }

  @override
  String lhLaterBy(String time) {
    return 'Your price will come by $time';
  }

  @override
  String get lhComing => 'Your price is coming.';

  @override
  String get lhCallLaawol => 'Call Laawol';

  @override
  String get lhWhatsAppLaawol => 'WhatsApp Laawol';

  @override
  String get lhCode => 'Request code';

  @override
  String get lhYourPrice => 'Your price';

  @override
  String get lhTagPrice => 'Lowest price';

  @override
  String get lhTagFast => 'Fastest';

  @override
  String get lhTagBoth => 'Best of both';

  @override
  String lhArrivesAbout(int min, int max) {
    return 'Arrives in about $min to $max days';
  }

  @override
  String lhArrivesBy(String date) {
    return 'Arrives by $date';
  }

  @override
  String get lhAccept => 'Accept';

  @override
  String lhSeeOthers(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: 'See the other $n prices',
      one: 'See the other price',
    );
    return '$_temp0';
  }

  @override
  String get lhHideOthers => 'Hide the other prices';

  @override
  String get lhPriceReady => 'Your price is ready';

  @override
  String get lhReadyToSend => 'Ready to send now';

  @override
  String get lhNeedsFast => 'Customer needs it fast';

  @override
  String get lhBestTitle => 'Send your best price';

  @override
  String get lhBestLine =>
      'Laawol is collecting prices from several companies.';

  @override
  String get lhBestSend => 'Send this price';

  @override
  String get lhBestKeep => 'This is my best price';

  @override
  String lhBestAnswerBy(String time) {
    return 'Answer by $time.';
  }

  @override
  String lhBestSent(String price) {
    return 'Best price sent: $price';
  }

  @override
  String get lhBestFinal => 'Your price is final for this request.';

  @override
  String get lhAdminTitle => 'Laawol handles it';

  @override
  String get lhTabCall => 'Needs a call';

  @override
  String get lhTabReady => 'Ready to check';

  @override
  String get lhTabWaiting => 'Waiting';

  @override
  String get lhTabSent => 'Sent';

  @override
  String lhCallCompany(String company) {
    return 'Call $company';
  }

  @override
  String get lhNoPriceYet => 'No price yet';

  @override
  String get lhBestUnanswered => 'Best price not answered';

  @override
  String get lhDeclined => 'Declined';

  @override
  String get lhNoAnswer => 'Did not answer';

  @override
  String lhLowered(String price) {
    return 'Lowered to $price';
  }

  @override
  String lhKept(String price) {
    return 'Kept $price as best price';
  }

  @override
  String get lhChosen => 'Chosen';

  @override
  String lhWhyCheapest(int n) {
    return 'Cheapest of $n';
  }

  @override
  String lhWhyFaster(int days, int percent) {
    return '$days days sooner for $percent% more';
  }

  @override
  String get lhWhyOnly => 'Only price';

  @override
  String lhWhyMeets(String date) {
    return 'Can arrive by $date';
  }

  @override
  String get lhPriority => 'Priority';

  @override
  String get lhReadyNow => 'Ready now';

  @override
  String lhDeadline(String time) {
    return 'Deadline $time';
  }

  @override
  String lhExtended(String time) {
    return 'Extended to $time';
  }

  @override
  String get lhNoPriceCall =>
      'No price after the extra time. Call the customer.';

  @override
  String get lhSend => 'Send to customer';

  @override
  String get lhHold => 'Hold';

  @override
  String get lhRelease => 'Release';

  @override
  String lhHeldBy(String name) {
    return 'Held by $name';
  }

  @override
  String get lhAgreed => 'Customer agreed on the phone';

  @override
  String lhAgreedConfirm(String company) {
    return 'Choose $company for this customer?';
  }

  @override
  String lhAgreedBy(String name, String time) {
    return 'Agreed on the phone by $name, $time';
  }

  @override
  String lhSentBy(String name, String time) {
    return 'Sent by $name, $time';
  }

  @override
  String lhSentAuto(String time) {
    return 'Sent automatically, $time';
  }

  @override
  String lhReachedBy(String channels) {
    return 'Reached by: $channels';
  }

  @override
  String get lhChannelApp => 'app';

  @override
  String get lhChannelText => 'text';

  @override
  String get lhNotReached => 'Not reached. Call them.';

  @override
  String get lhEmpty => 'Nothing here.';

  @override
  String get lhSetEnabled => 'Show the choice to customers';

  @override
  String get lhSetAuto => 'Send results by themselves';

  @override
  String lhSetDays(String n) {
    return 'Faster price wins if it arrives $n days sooner';
  }

  @override
  String lhSetPercent(String p) {
    return 'for at most $p% more';
  }

  @override
  String get lhSetWindow => 'Time to answer (hours)';

  @override
  String get lhSetFastWindow => 'Time to answer when fast (hours)';

  @override
  String get lhSetWhatsApp => 'WhatsApp messages (after Meta approves)';

  @override
  String get lhSetPhone => 'Laawol number for \"Call Laawol\"';

  @override
  String get lhSave => 'Save';

  @override
  String get lhSaved => 'Saved';

  @override
  String get lhErrHandlingOff =>
      'This is not available right now. Compare the prices yourself.';

  @override
  String get lhErrHandlingInvalid => 'Choose how you want your price.';

  @override
  String get lhErrHandledNotReady => 'Your price is not ready yet.';

  @override
  String get lhErrBargainLaawol => 'Laawol already asked for the best price.';

  @override
  String get lhErrBestPriceNotAsked =>
      'There is no best-price question on this request.';

  @override
  String get lhErrBestPriceAnswered => 'You already sent your best price.';

  @override
  String get lhErrBestPriceClosed => 'This request is closed.';

  @override
  String get lhErrBestPriceNotLower =>
      'Enter a lower price, or tap This is my best price.';

  @override
  String lhErrBestPriceTooLow(String price) {
    return 'That is below your lowest price ($price).';
  }

  @override
  String get lhErrHandledPriceFinal => 'Your price is final for this request.';

  @override
  String get lhErrHandledNotFound => 'This request was not found.';

  @override
  String get lhErrHandledAlreadySent =>
      'The price was already sent to the customer.';

  @override
  String get lhErrHandledSettingsInvalid => 'Check the settings.';

  @override
  String get clTitle => 'Calls';

  @override
  String clToday(int n) {
    return 'Calls today $n';
  }

  @override
  String clWeek(int n) {
    return 'This week $n';
  }

  @override
  String clAnsweredPercent(String p) {
    return 'Answered $p%';
  }

  @override
  String clTalkTime(int n) {
    return 'Talk time $n min';
  }

  @override
  String get clCustomerCalled => 'Customer called';

  @override
  String get clCompanyCalled => 'Company called';

  @override
  String get clAll => 'All';

  @override
  String get clAnswered => 'Answered';

  @override
  String get clMissed => 'Missed';

  @override
  String get clBusy => 'Busy';

  @override
  String get clFailed => 'Failed';

  @override
  String get clByLaawol => 'Answered by Laawol';

  @override
  String clRang(int s) {
    return 'Rang $s s';
  }

  @override
  String get clNeedsFollowUp => 'Needs follow-up';

  @override
  String get clMarkFollowedUp => 'Mark followed up';

  @override
  String get clNote => 'Note (optional)';

  @override
  String clFollowedUpBy(String name, String time) {
    return 'Followed up by $name, $time';
  }

  @override
  String get clTappedWhatsApp => 'Tapped WhatsApp';

  @override
  String get clTappedNumber => 'Tapped number';

  @override
  String get clTappedCall => 'Tapped call';

  @override
  String get clVoiceMessage => 'Voice message';

  @override
  String get clRangeToday => 'Today';

  @override
  String get clRange7 => '7 days';

  @override
  String get clRange30 => '30 days';

  @override
  String get clRangeCustom => 'Custom';

  @override
  String get clCompany => 'Company';

  @override
  String get clShowTests => 'Show our tests';

  @override
  String get clEmpty => 'No calls here.';

  @override
  String get clLoadFailed => 'Could not load. Try again.';

  @override
  String get clNoteTooLong => 'The note is too long.';

  @override
  String get clNotFound => 'This call was not found.';

  @override
  String get lhPhotoHelps => 'A photo helps get your price.';

  @override
  String lhTimeLeftLabel(String time) {
    return 'Time left: $time';
  }

  @override
  String lhPriorityLine(String priority) {
    return 'Priority: $priority';
  }

  @override
  String get clRangeMax => 'Up to 31 days at a time.';
}
