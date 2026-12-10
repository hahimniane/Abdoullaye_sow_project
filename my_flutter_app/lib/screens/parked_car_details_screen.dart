import 'dart:async';

import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../models/parked_car.dart';
import '../l10n/app_localizations.dart';
import '../providers/auth_provider.dart';
import '../data/car_catalog.dart';
import '../services/parked_vin.dart';
import '../utils/parked_vin_localization.dart';
import '../services/audit_summaries.dart';
import '../services/business_account_receiver.dart';
import '../services/business_parking_entry.dart';
import '../services/container_manifest.dart';
import '../services/lot_ledger.dart'
    show LotStaff, lotStaffFromProfile, withBusinessOwner;
import '../services/parking_lots.dart' show ParkingLotsService;
import '../services/parking_team.dart';
import '../services/parking_whatsapp.dart'
    show
        ParkingMessage,
        ParkingWhatsAppService,
        parkingContactEditResends,
        parkingPhoneEditResends,
        parkingWhatsAppEnabledStream;
import '../services/vin_catalog_matcher.dart';
import '../services/vin_decoder_service.dart';
import '../theme/app_colors.dart';
import '../utils/action_confirmation.dart';
import '../utils/business_parking_localization.dart';
import '../utils/business_permissions.dart';
import '../utils/date_display.dart';
import '../utils/money_input.dart';
import '../utils/vin_utils.dart';
import '../utils/parking_status_options.dart';
import '../widgets/app_back_button.dart';
import '../widgets/app_snackbars.dart';
import '../widgets/async_action_button.dart';
import '../widgets/business_parking_payment_badge.dart';
import '../widgets/parking_discount_actions.dart';
import '../widgets/parking_rate_change_actions.dart';
import '../services/parking_rates.dart' show ParkingRateChoice, parkingRateChoices;
import '../widgets/container_link_chip.dart';
import '../widgets/phone_account_widgets.dart' show RecordPhoneFlagNotes;
import '../widgets/lot_sheets.dart' show showLotSheet;
import '../widgets/parking_lot_widgets.dart' show ParkingLotMove;
import '../widgets/parking_messages_section.dart';
import '../widgets/parking_whatsapp_send_card.dart';
import '../widgets/parking_whose_car.dart';
import '../widgets/void_record_sheet.dart';
import '../services/phone_accounts.dart'
    show RecordPhoneField, recordPhoneFlagsOf;

class ParkedCarDetailsScreen extends StatefulWidget {
  final ParkedCar parkedCar;

  /// Injectable so a widget test can drive "mark payment received" without
  /// Firebase.
  final BusinessParkingService? businessParkingService;

  /// Injectable so a widget test lists the car's WhatsApp messages without
  /// Firebase.
  final Stream<List<ParkingMessage>>? parkingMessages;

  /// Injectable so a widget test answers "Send on WhatsApp" without Firebase.
  final ParkingWhatsAppService? parkingWhatsAppService;

  /// Overrides the read of the business's `parkingWhatsApp.enabled`.
  final Stream<bool>? parkingWhatsAppEnabled;

  /// Injectable so a widget test lists and moves lots without Firebase.
  final ParkingLotsService? parkingLotsService;

  const ParkedCarDetailsScreen({
    super.key,
    required this.parkedCar,
    this.businessParkingService,
    this.parkingMessages,
    this.parkingWhatsAppService,
    this.parkingWhatsAppEnabled,
    this.parkingLotsService,
  });

  @override
  State<ParkedCarDetailsScreen> createState() => _ParkedCarDetailsScreenState();
}

class _ParkedCarDetailsScreenState extends State<ParkedCarDetailsScreen> {
  final _formKey = GlobalKey<FormState>();
  late TextEditingController _ownerNameController;
  late TextEditingController _costPerDayController;
  late TextEditingController _vinController;

  /// Only ever shown for a walk-up the lot recorded: a customer's own booking
  /// carries the platform's contact details, not the lot's to rewrite.
  late TextEditingController _customerPhoneController;
  late TextEditingController _customerEmailController;
  late final String _trackingCode;
  DateTime? _parkingEndDate;
  late DateTime _parkingStartDate;

  /// What the record held when this screen opened, so a save can send only
  /// what actually moved. The server treats an unchanged date as a reprice and
  /// would reissue a payment link the customer is already holding.
  late DateTime _savedStartDate;
  DateTime? _savedEndDate;
  late BusinessParkingPaymentMethod _paymentMethod;
  bool _isSavingEntry = false;
  late String _statusDraft;
  late String _persistedStatus;
  double _totalCost = 0.0;
  int _totalDays = 0;
  String? _selectedMake;
  String? _selectedModel;
  String? _selectedYear;
  List<String> _makeOptions = [];
  List<String> _modelOptions = [];
  List<String> _yearOptions = [];
  final VinDecoderService _vinDecoderService = NhtsaVinDecoderService();
  bool _isVinDecoding = false;

  /// The last VIN already looked up, so typing one character past a
  /// complete VIN does not fire a second identical request.
  String _lastAutoDecodedVin = '';
  bool _isCatalogLoading = true;

  /// Server-owned payment state for a walk-up the lot entered itself. Held in
  /// state rather than read straight off the widget so marking a payment
  /// received updates the card without a round trip through the list screen.
  late Map<String, dynamic> _paymentFields;
  late final BusinessParkingService _businessParkingService;

  // The business's WhatsApp switch (docs/PARKING_LEFT_WHATSAPP.md §4): off
  // until the record says on, so nothing is offered that the server refuses.
  StreamSubscription<bool>? _whatsAppSwitchSub;
  bool _whatsAppOn = false;

  /// Bumped to make the "Send on WhatsApp" card read the last message again.
  int _whatsAppRefresh = 0;
  Timer? _whatsAppRefreshTimer;
  String _receivedVia = businessParkingReceivedViaValues.first;
  bool _isMarkingPaid = false;
  // The lot's team, uid -> name, for "who received" and the part-payment
  // picker. Best-effort: reading the team needs the people permission, so a
  // parking-only staff member simply gets no names and can still mark paid.
  Map<String, String> _staffNames = const {};

  /// The lot's rate cards, for "Change rate". Empty until loaded (or when
  /// the read is not allowed): the price can still be typed.
  List<ParkingRateChoice> _rateChoices = const [];

  // "Whose car?" (docs/PARKING_TEAM_CARS.md): the car's team member while one
  // is picked. The picker lists the owner and every staff member, read once
  // when the screen opens; empty when the team cannot be read.
  late bool _teamCar;
  late String _teamStaffId;
  List<LotStaff> _people = const [];
  List<LotStaff> _team = const [];
  Set<String> _teamIds = const {};
  String _ownerUid = '';
  String _ownerName = '';
  String _ownerEmail = '';

  /// Where this car is as far as the containers know, when it is on a box
  /// that has not arrived. One read for this VIN when the screen opens;
  /// null until then, and null when the car is on no open container.
  ContainerVinLink? _containerLink;
  bool _partOpen = false;
  bool _partByDays = true;
  final _partValueController = TextEditingController();
  String _partReceivedBy = '';

  /// Who took the money, asked separately for each of the two ways it
  /// can arrive: settling the whole balance, and settling a link the lot
  /// already sent. Sharing one field would let a pick made for one action
  /// be submitted by the other.
  String _settleReceivedBy = '';
  String _receivedInPersonBy = '';

  @override
  void initState() {
    super.initState();
    _ownerNameController = TextEditingController(
      text: widget.parkedCar.ownerName,
    );
    _costPerDayController = TextEditingController();
    _vinController = TextEditingController(text: widget.parkedCar.vinNumber);
    _trackingCode = widget.parkedCar.trackingCode;
    _paymentFields = Map<String, dynamic>.from(widget.parkedCar.paymentFields);
    _teamStaffId = widget.parkedCar.forStaffId;
    _teamCar = _teamStaffId.isNotEmpty;
    _loadStaffNames();
    _loadRateChoices();
    _loadOwner();
    _loadContainerLink();
    _watchWhatsAppSwitch();
    _customerPhoneController = TextEditingController(
      text: (_paymentFields['customerPhone'] ?? '').toString(),
    );
    _customerEmailController = TextEditingController(
      text: (_paymentFields['customerEmail'] ?? '').toString(),
    );
    _paymentMethod =
        (_paymentFields['paymentMethod'] ?? '').toString().trim() ==
            BusinessParkingPaymentMethod.paymentLink.wireValue
        ? BusinessParkingPaymentMethod.paymentLink
        : BusinessParkingPaymentMethod.direct;
    _businessParkingService =
        widget.businessParkingService ?? BusinessParkingService();
    _persistedStatus = widget.parkedCar.status;
    _statusDraft = _persistedStatus;
    _parkingStartDate = widget.parkedCar.parkingDate;
    _parkingEndDate = widget.parkedCar.parkingEndDate;
    _savedStartDate = widget.parkedCar.parkingDate;
    _savedEndDate = widget.parkedCar.parkingEndDate;
    _totalCost = widget.parkedCar.totalCost ?? 0.0;
    _selectedMake = widget.parkedCar.carMake.isNotEmpty
        ? widget.parkedCar.carMake
        : null;
    _selectedModel = widget.parkedCar.carModel.isNotEmpty
        ? widget.parkedCar.carModel
        : null;
    _selectedYear = widget.parkedCar.carYear.isNotEmpty
        ? widget.parkedCar.carYear
        : null;

    if (_parkingEndDate != null) {
      final startDate = DateTime(
        _parkingStartDate.year,
        _parkingStartDate.month,
        _parkingStartDate.day,
      );
      final endDate = DateTime(
        _parkingEndDate!.year,
        _parkingEndDate!.month,
        _parkingEndDate!.day,
      );
      final duration = endDate.difference(startDate).inDays;
      _totalDays = duration >= 0 ? duration + 1 : 0;
      if (_totalDays > 0 && _totalCost > 0) {
        final inferredCostPerDay = _totalCost / _totalDays;
        _costPerDayController.text = inferredCostPerDay.toStringAsFixed(2);
      }
    }

    _initializeCatalog();
  }

  @override
  void dispose() {
    _whatsAppSwitchSub?.cancel();
    _whatsAppRefreshTimer?.cancel();
    _ownerNameController.dispose();
    _costPerDayController.dispose();
    _vinController.dispose();
    _partValueController.dispose();
    _customerPhoneController.dispose();
    _customerEmailController.dispose();
    super.dispose();
  }

  /// Follows the business's WhatsApp switch. A refused or failed read leaves it
  /// off.
  void _watchWhatsAppSwitch() {
    final businessId = '${_paymentFields['businessId'] ?? ''}'.trim();
    if (!_isBusinessEntry || businessId.isEmpty) return;
    try {
      _whatsAppSwitchSub =
          (widget.parkingWhatsAppEnabled ??
                  parkingWhatsAppEnabledStream(businessId))
              .listen(
                (on) {
                  if (mounted) setState(() => _whatsAppOn = on);
                },
                onError: (Object error) {
                  debugPrint('Parking WhatsApp switch read failed: $error');
                  if (mounted) setState(() => _whatsAppOn = false);
                },
              );
    } catch (error) {
      debugPrint('Parking WhatsApp switch read failed: $error');
    }
  }

  /// After a phone fix the server resends in the background; read the line
  /// again now and once more when the resend has had time to land.
  void _refreshWhatsAppLine() {
    setState(() => _whatsAppRefresh += 1);
    _whatsAppRefreshTimer?.cancel();
    _whatsAppRefreshTimer = Timer(const Duration(seconds: 6), () {
      if (mounted) setState(() => _whatsAppRefresh += 1);
    });
  }

  /// A walk-up the lot entered itself, rather than a customer's own booking.
  bool get _isBusinessEntry => isBusinessEnteredParking(_paymentFields);

  /// Voided: kept on the record, struck through, out of every total. The
  /// server refuses every edit, payment and close on it (`car_voided`), so
  /// the screen offers none.
  bool get _isVoided => businessParkingVoided(_paymentFields);

  /// Settled money. The server refuses every edit on such a record, so the
  /// screen must not offer one.
  bool get _isPaidEntry =>
      businessParkingPaymentTone(_paymentFields) ==
      BusinessParkingPaymentTone.paid;

  Future<void> _initializeCatalog() async {
    final catalog = CarCatalog.instance;
    await catalog.load();

    List<String> makes = List<String>.from(catalog.getMakes());
    List<String> modelOptions = <String>[];
    List<String> yearOptions = <String>[];

    if (_selectedMake != null) {
      modelOptions = catalog.getModels(_selectedMake!);
      if (_selectedModel != null) {
        if (modelOptions.contains(_selectedModel)) {
          yearOptions = catalog.getYears(_selectedMake!, _selectedModel!);
        } else {
          modelOptions = [_selectedModel!, ...modelOptions];
        }
      }
    }

    if (_selectedYear != null && !yearOptions.contains(_selectedYear)) {
      yearOptions = [_selectedYear!, ...yearOptions];
    }

    if (_selectedMake != null && !makes.contains(_selectedMake)) {
      makes.insert(0, _selectedMake!);
    }

    setState(() {
      _makeOptions = makes;
      _modelOptions = modelOptions;
      _yearOptions = yearOptions;
      _isCatalogLoading = false;
    });
  }

  void _calculateTotalCost() {
    if (_parkingEndDate != null && _costPerDayController.text.isNotEmpty) {
      final costPerDay = parseMoneyDollars(_costPerDayController.text);
      if (costPerDay != null) {
        final startDate = DateTime(
          _parkingStartDate.year,
          _parkingStartDate.month,
          _parkingStartDate.day,
        );
        final endDate = DateTime(
          _parkingEndDate!.year,
          _parkingEndDate!.month,
          _parkingEndDate!.day,
        );
        final duration = endDate.difference(startDate).inDays;
        final totalDays = duration >= 0 ? duration + 1 : 0;
        setState(() {
          _totalDays = totalDays;
          _totalCost = totalDays > 0 ? totalDays * costPerDay : 0;
        });
      } else {
        setState(() {
          _totalDays = 0;
          _totalCost = 0;
        });
      }
    } else {
      setState(() {
        _totalDays = 0;
        _totalCost = 0;
      });
    }
  }

  Future<void> _selectEndDate() async {
    final minDate = DateTime(
      _parkingStartDate.year,
      _parkingStartDate.month,
      _parkingStartDate.day,
    );
    DateTime tempDateTime = _parkingEndDate ?? DateTime.now();

    await showCupertinoModalPopup<void>(
      context: context,
      builder: (BuildContext context) {
        return Container(
          height: 300,
          color: CupertinoColors.systemBackground.resolveFrom(context),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  CupertinoButton(
                    child: Text(AppLocalizations.of(context)!.cancel),
                    onPressed: () => Navigator.pop(context),
                  ),
                  CupertinoButton(
                    child: Text(AppLocalizations.of(context)!.done),
                    onPressed: () {
                      setState(() {
                        _parkingEndDate = tempDateTime;
                      });
                      _calculateTotalCost();
                      Navigator.pop(context);
                    },
                  ),
                ],
              ),
              Expanded(
                child: CupertinoDatePicker(
                  mode: CupertinoDatePickerMode.date,
                  initialDateTime: _parkingEndDate ?? minDate,
                  minimumDate: minDate,
                  onDateTimeChanged: (DateTime newDateTime) {
                    tempDateTime = newDateTime;
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _selectStartDate() async {
    DateTime tempDateTime = _parkingStartDate;

    await showCupertinoModalPopup<void>(
      context: context,
      builder: (BuildContext context) {
        return Container(
          height: 300,
          color: CupertinoColors.systemBackground.resolveFrom(context),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  CupertinoButton(
                    child: Text(AppLocalizations.of(context)!.cancel),
                    onPressed: () => Navigator.pop(context),
                  ),
                  CupertinoButton(
                    child: Text(AppLocalizations.of(context)!.done),
                    onPressed: () {
                      setState(() {
                        _parkingStartDate = tempDateTime;
                        if (_parkingEndDate != null &&
                            _parkingEndDate!.isBefore(_parkingStartDate)) {
                          _parkingEndDate = null;
                        }
                      });
                      _calculateTotalCost();
                      Navigator.pop(context);
                    },
                  ),
                ],
              ),
              Expanded(
                child: CupertinoDatePicker(
                  mode: CupertinoDatePickerMode.date,
                  initialDateTime: _parkingStartDate,
                  maximumDate: DateTime.now().add(const Duration(days: 365)),
                  minimumDate: DateTime.now().subtract(
                    const Duration(days: 365 * 5),
                  ),
                  onDateTimeChanged: (DateTime newDateTime) {
                    tempDateTime = newDateTime;
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  /// What this edit actually moved, in the callable's own field names.
  ///
  /// Only the difference goes to the server. An unchanged date resent as a
  /// change reads as a reprice, and a reprice on the payment-link path kills
  /// the URL the customer is holding and mints another - so sending the whole
  /// form every time would reissue links nobody asked to reissue.
  ///
  /// There is no amount here, and there cannot be one: the server recomputes
  /// it from the business's parking rates.
  Map<String, dynamic> _businessParkingChanges(
    BusinessParkingEntryDraft draft,
  ) {
    // The create payload already trims, lower-cases the email, upper-cases the
    // VIN and stamps the midday clock on both dates, which is exactly the
    // normalisation the comparison has to happen in.
    final payload = businessParkingEntryPayload(draft);
    final changes = <String, dynamic>{};
    void moved(String field, Object? current) {
      final next = payload[field];
      if ((next ?? '').toString() != (current ?? '').toString()) {
        changes[field] = next;
      }
    }

    // A team member's own car: the server fills the name, phone and email
    // from the person, so none of them is sent; only who it is for.
    changes.addAll(
      businessParkingTeamChange(
        current: (_paymentFields['forStaffId'] ?? '').toString(),
        next: draft.forStaffId,
      ),
    );
    if (draft.forStaffId.trim().isEmpty) {
      moved(
        'customerName',
        _paymentFields['customerName'] ?? _paymentFields['ownerName'],
      );
      moved('customerPhone', _paymentFields['customerPhone']);
      moved(
        'customerEmail',
        (_paymentFields['customerEmail'] ?? '').toString().toLowerCase(),
      );
    }
    moved('carMake', _paymentFields['carMake']);
    moved('carModel', _paymentFields['carModel']);
    moved('carYear', _paymentFields['carYear']);
    moved(
      'vinNumber',
      (_paymentFields['vinNumber'] ?? '').toString().toUpperCase(),
    );
    moved('startDate', businessParkingMiddayIso(_savedStartDate));
    moved('endDate', businessParkingMiddayIso(_savedEndDate));
    moved('paymentMethod', _paymentFields['paymentMethod']);
    return changes;
  }

  /// Saves a walk-up through `updateBusinessParkingEntry`.
  ///
  /// Deliberately not the Firestore write below. Dates move the price, and the
  /// price on a payment-link entry is baked into the Stripe session the
  /// customer is holding, so only the server can reprice the window, expire
  /// the stale session and reissue the link. Switching payment method is the
  /// same thing in reverse: one arrangement cancelled, another started.
  Future<bool> _saveBusinessParkingEntry({bool showSuccess = true}) async {
    final l10n = AppLocalizations.of(context)!;
    if (!_formKey.currentState!.validate()) return false;
    // A paid car's money and dates are frozen, but its contact details can
    // always be fixed - through `update_contact`, which cannot reprice. The
    // car's make, model and year are not asked about: they cannot change.
    if (_isPaidEntry && !_teamCar) {
      return _saveContact(
        businessParkingContactChanges(
          current: _paymentFields,
          name: _ownerNameController.text,
          phone: _customerPhoneController.text,
          email: _customerEmailController.text,
        ),
        showSuccess: showSuccess,
      );
    }
    if (_selectedMake == null ||
        _selectedModel == null ||
        _selectedYear == null) {
      showErrorSnackBar(context, l10n.carIdentityRequired);
      return false;
    }

    if (_teamCar && _teamStaffId.isEmpty) {
      showErrorSnackBar(context, l10n.parkingTeamMemberRequired);
      return false;
    }
    final team = _teamCar;
    final draft = BusinessParkingEntryDraft(
      businessId: (_paymentFields['businessId'] ?? '').toString(),
      forStaffId: team ? _teamStaffId : '',
      customerName: team ? '' : _ownerNameController.text,
      customerPhone: team ? '' : _customerPhoneController.text,
      customerEmail: team ? '' : _customerEmailController.text,
      carMake: _selectedMake ?? '',
      carModel: _selectedModel ?? '',
      carYear: _selectedYear ?? '',
      vinNumber: _vinController.text,
      startDate: _parkingStartDate,
      endDate: _parkingEndDate,
      paymentMethod: _paymentMethod,
    );
    // The same rules the create form and the server enforce, so a correction
    // can never leave a record the create path would have refused.
    final errors = validateBusinessParkingEntry(draft);
    if (errors.isNotEmpty) {
      showErrorSnackBar(context, businessParkingErrorSummary(l10n, errors));
      return false;
    }

    final changes = _businessParkingChanges(draft);
    if (changes.isEmpty) {
      // The server answers an empty edit with a refusal; saying so here keeps
      // "nothing was changed" from arriving as a red failure.
      if (showSuccess) showSuccessSnackBar(context, l10n.parkingNothingChanged);
      return true;
    }
    // Only the customer's name, phone or email moved: the contact edit, which
    // works on a left car too and never reprices.
    if (businessParkingChangesAreContactOnly(changes)) {
      return _saveContact(changes, showSuccess: showSuccess);
    }

    setState(() => _isSavingEntry = true);
    try {
      final result = await _businessParkingService.updateEntry(
        entryId: widget.parkedCar.id,
        changes: changes,
      );
      if (!mounted) return false;

      final nextFields = <String, dynamic>{
        ..._paymentFields,
        // The server fills a team member's car from the person, so the saved
        // customer details stay as they were until the record is read again.
        if (!team) ...{
          'customerName': draft.customerName.trim(),
          'ownerName': draft.customerName.trim(),
          'customerPhone': draft.customerPhone.trim(),
          'customerEmail': draft.customerEmail.trim().toLowerCase(),
        },
        'carMake': draft.carMake,
        'carModel': draft.carModel,
        'carYear': draft.carYear,
        'vinNumber': draft.vinNumber.trim().toUpperCase(),
        'parkingDate': _parkingStartDate,
        'parkingEndDate': _parkingEndDate,
        'paymentMethod': result.paymentMethod.isEmpty
            ? _paymentMethod.wireValue
            : result.paymentMethod,
        'amountDueCents': result.amountDueCents,
      };
      if (changes.containsKey('forStaffId')) {
        if (team) {
          nextFields['forStaffId'] = draft.forStaffId;
          nextFields['forStaffName'] = [
            for (final m in _team)
              if (m.id == draft.forStaffId) m.name,
          ].firstOrNull ?? '';
        } else {
          nextFields.remove('forStaffId');
          nextFields.remove('forStaffName');
        }
      }
      if (changes.containsKey('paymentMethod')) {
        nextFields['paymentStatus'] = result.isPaymentLink
            ? 'awaiting_link_payment'
            : 'awaiting_direct_payment';
      }
      if (result.relinked) {
        // A reissued link is a live link again, whatever the record said
        // before, and the URL in the card is now the stale one.
        nextFields['paymentLinkCancelledAt'] = null;
        nextFields['checkoutStatus'] = 'open';
        if (result.paymentLinkUrl.isNotEmpty) {
          nextFields['checkoutUrl'] = result.paymentLinkUrl;
        }
      }
      if (!result.isPaymentLink) {
        // Off the link path: the server deleted the URL and expired the
        // session, so the card must stop offering either.
        nextFields['checkoutUrl'] = '';
        nextFields['paymentLinkCancelledAt'] = null;
      }
      setState(() {
        _paymentFields = nextFields;
        _savedStartDate = _parkingStartDate;
        _savedEndDate = _parkingEndDate;
      });

      if (result.relinked) {
        // Said whether or not the caller wanted a success message: the staff
        // member is holding a URL that no longer takes money.
        final delivery = businessParkingLinkDeliveryMessage(
          l10n,
          emailed: result.emailed,
          texted: result.texted,
        );
        final message = '${l10n.parkingPaymentLinkReissued} $delivery';
        if (result.reachedCustomer) {
          showSuccessSnackBar(context, message);
        } else {
          showErrorSnackBar(context, message);
        }
      } else if (parkingPhoneEditResends(
        changes: changes,
        switchOn: _whatsAppOn,
        isTeamCar: team,
        isVoided: _isVoided,
      )) {
        // The new number gets the car's last message; say so rather than
        // leave staff wondering whether to send it by hand.
        showSuccessSnackBar(context, l10n.parkingWaPhoneResent);
        _refreshWhatsAppLine();
      } else if (showSuccess) {
        showSuccessSnackBar(context, l10n.recordUpdated);
      }
      return true;
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return false;
      // The server's refusal says something this screen's copy cannot - "This
      // parking has been paid for and can no longer be edited", or which field
      // it would not accept - so it is shown as written.
      // The same car already parked under another record
      // (docs/PARKED_VIN_GUARD.md): named in the reader's language.
      final parked = parkedVinRefusalFrom(error.details);
      final message = parked != null
          ? parkedVinRefusalText(
              l10n,
              parked,
              Localizations.localeOf(context).languageCode,
            )
          : (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.parkingRecordCouldNotBeUpdated : message,
      );
      return false;
    } catch (_) {
      if (!mounted) return false;
      showErrorSnackBar(context, l10n.parkingRecordCouldNotBeUpdated);
      return false;
    } finally {
      if (mounted) setState(() => _isSavingEntry = false);
    }
  }

  /// Saves the customer's phone, name or email through `update_contact`.
  ///
  /// [changes] holds only the contact fields that moved. The resend notice
  /// shows only when the server says the phone changed and the business switch
  /// is on; a refusal is shown in words.
  Future<bool> _saveContact(
    Map<String, dynamic> changes, {
    required bool showSuccess,
  }) async {
    final l10n = AppLocalizations.of(context)!;
    if (changes.isEmpty) {
      if (showSuccess) showSuccessSnackBar(context, l10n.parkingNothingChanged);
      return true;
    }
    setState(() => _isSavingEntry = true);
    try {
      final result = await _businessParkingService.updateContact(
        businessId: '${_paymentFields['businessId'] ?? ''}'.trim(),
        carId: widget.parkedCar.id,
        changes: changes,
      );
      if (!mounted) return false;
      setState(() {
        _paymentFields = <String, dynamic>{
          ..._paymentFields,
          for (final field in result.changed)
            if (changes.containsKey(field)) field: changes[field],
          if (result.changed.contains('customerName') &&
              changes.containsKey('customerName'))
            'ownerName': changes['customerName'],
        };
      });
      if (parkingContactEditResends(
        changed: result.changed,
        switchOn: _whatsAppOn,
        isTeamCar: '${_paymentFields['forStaffId'] ?? ''}'.trim().isNotEmpty,
        isVoided: _isVoided,
      )) {
        showSuccessSnackBar(context, l10n.parkingWaPhoneResent);
        _refreshWhatsAppLine();
      } else if (showSuccess) {
        showSuccessSnackBar(context, l10n.recordUpdated);
      }
      return true;
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return false;
      final words = parkingContactRefusalText(
        l10n,
        businessParkingContactRefusal(error.details),
      );
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        words ??
            (message.isEmpty ? l10n.parkingRecordCouldNotBeUpdated : message),
      );
      return false;
    } catch (_) {
      if (!mounted) return false;
      showErrorSnackBar(context, l10n.parkingRecordCouldNotBeUpdated);
      return false;
    } finally {
      if (mounted) setState(() => _isSavingEntry = false);
    }
  }

  Future<bool> _persistChanges({bool showSuccess = true}) async {
    // A walk-up the lot recorded is the callable's to change, never this
    // screen's: the money, the availability check and the payment link all
    // hang off the same edit.
    if (_isBusinessEntry) {
      return _saveBusinessParkingEntry(showSuccess: showSuccess);
    }

    final l10n = AppLocalizations.of(context)!;
    if (!_formKey.currentState!.validate()) {
      return false;
    }

    if (_selectedMake == null ||
        _selectedModel == null ||
        _selectedYear == null) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.carIdentityRequired),
            backgroundColor: Colors.red,
          ),
        );
      }
      return false;
    }

    final normalizedStart = DateTime(
      _parkingStartDate.year,
      _parkingStartDate.month,
      _parkingStartDate.day,
    );

    final updateData = <String, dynamic>{
      'ownerName': _ownerNameController.text.trim(),
      'carMake': _selectedMake ?? '',
      'carModel': _selectedModel ?? '',
      'carYear': _selectedYear ?? '',
      'vinNumber': _vinController.text.trim(),
      'parkingDate': Timestamp.fromDate(normalizedStart),
      'status': _statusDraft,
    };

    if (_parkingEndDate != null) {
      updateData['parkingEndDate'] = Timestamp.fromDate(
        DateTime(
          _parkingEndDate!.year,
          _parkingEndDate!.month,
          _parkingEndDate!.day,
        ),
      );
    } else {
      updateData['parkingEndDate'] = FieldValue.delete();
    }

    if (_totalCost > 0) {
      updateData['totalCost'] = _totalCost;
    } else {
      updateData['totalCost'] = FieldValue.delete();
    }

    try {
      await FirebaseFirestore.instance
          .collection('parkedCars')
          .doc(widget.parkedCar.id)
          .update(updateData);

      if (mounted) {
        setState(() {
          _persistedStatus = _statusDraft;
        });
      }

      if (showSuccess && mounted) {
        showSuccessSnackBar(context, l10n.recordUpdated);
      }
      return true;
    } catch (e) {
      if (mounted) {
        showErrorSnackBar(context, l10n.failedToUpdateRecord(e.toString()));
      }
      return false;
    }
  }

  /// Moves a walk-up between active, completed and cancelled.
  ///
  /// A direct Firestore write, exactly as the console does it: the parking
  /// callables take no status field, and the parking permission is enforced on
  /// `parkedCars` by the security rules, so this is not a client deciding it
  /// may write. It saves on change rather than on Save because a PAID record
  /// is frozen for editing and its car still has to be able to leave the lot.
  ///
  /// Deliberately does NOT stamp `parkingEndDate`. The console does, on
  /// completion, and on a business-entered record that is wrong: the end date
  /// is the window the server priced, so overwriting it leaves the amount -
  /// and any payment link the customer is holding - describing days the record
  /// no longer claims.
  Future<void> _updateBusinessParkingStatus(String status) async {
    final l10n = AppLocalizations.of(context)!;
    final previous = _statusDraft;
    setState(() => _statusDraft = status);
    try {
      await FirebaseFirestore.instance
          .collection('parkedCars')
          .doc(widget.parkedCar.id)
          .update(<String, dynamic>{
            'status': status,
            'updatedAt': FieldValue.serverTimestamp(),
          });
      if (!mounted) return;
      setState(() {
        _persistedStatus = status;
        // The badge and every payment gate read the status off these fields,
        // so a cancellation has to reach them too or the card keeps offering
        // to chase money on a released space.
        _paymentFields = <String, dynamic>{..._paymentFields, 'status': status};
      });
      showSuccessSnackBar(context, l10n.parkingStatusUpdated);
    } catch (_) {
      if (!mounted) return;
      // The dropdown moved optimistically; put it back rather than leave it
      // showing a status the record does not have.
      setState(() => _statusDraft = previous);
      showErrorSnackBar(context, l10n.parkingStatusCouldNotBeUpdated);
    }
  }

  Future<void> _updateRecord() async {
    final wasBusinessEntry = _isBusinessEntry;
    final success = await _persistChanges();
    // A walk-up stays on screen after a save: the edit may have reissued the
    // payment link, and popping would take the new URL away with it.
    if (success && mounted && !wasBusinessEntry) {
      Navigator.pop(context);
    }
  }

  Future<void> _generateFinalReceipt() async {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).toLanguageTag();
    if (_parkingEndDate == null || _costPerDayController.text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(l10n.addParkingEndAndDailyCost),
          backgroundColor: Colors.orange,
        ),
      );
      return;
    }

    if (_selectedMake == null ||
        _selectedModel == null ||
        _selectedYear == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(l10n.carIdentityReceiptRequired),
          backgroundColor: Colors.red,
        ),
      );
      return;
    }

    final pdf = pw.Document();

    final startDate = DateTime(
      _parkingStartDate.year,
      _parkingStartDate.month,
      _parkingStartDate.day,
    );
    final endDate = DateTime(
      _parkingEndDate!.year,
      _parkingEndDate!.month,
      _parkingEndDate!.day,
    );

    if (endDate.isBefore(startDate)) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(l10n.endDateBeforeStart),
            backgroundColor: Colors.red,
          ),
        );
      }
      return;
    }

    final totalDays = endDate.difference(startDate).inDays + 1;

    pdf.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a4,
        build: (context) {
          return pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Container(
                width: double.infinity,
                padding: const pw.EdgeInsets.all(20),
                decoration: pw.BoxDecoration(
                  color: PdfColors.blue,
                  borderRadius: const pw.BorderRadius.all(
                    pw.Radius.circular(10),
                  ),
                ),
                child: pw.Column(
                  children: [
                    pw.Text(
                      l10n.carParkingReceipt,
                      style: pw.TextStyle(
                        fontSize: 24,
                        fontWeight: pw.FontWeight.bold,
                        color: PdfColors.white,
                      ),
                    ),
                    pw.SizedBox(height: 10),
                    pw.Text(
                      l10n.businessServices,
                      style: pw.TextStyle(fontSize: 16, color: PdfColors.white),
                    ),
                  ],
                ),
              ),
              pw.SizedBox(height: 20),
              pw.Container(
                padding: const pw.EdgeInsets.all(20),
                decoration: pw.BoxDecoration(
                  border: pw.Border.all(color: PdfColors.grey),
                  borderRadius: const pw.BorderRadius.all(
                    pw.Radius.circular(10),
                  ),
                ),
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      l10n.receiptDetails,
                      style: pw.TextStyle(
                        fontSize: 18,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    pw.SizedBox(height: 15),
                    _buildPdfRow(l10n.receiptNumber, widget.parkedCar.id),
                    _buildPdfRow(l10n.trackingNumberPdf, _trackingCode),
                    _buildPdfRow(
                      l10n.generatedOn,
                      displayDateTime(DateTime.now(), locale),
                    ),
                    pw.SizedBox(height: 20),
                    pw.Text(
                      l10n.carInformation,
                      style: pw.TextStyle(
                        fontSize: 18,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    pw.SizedBox(height: 15),
                    _buildPdfRow(l10n.ownerNamePdf, _ownerNameController.text),
                    _buildPdfRow(l10n.carMakePdf, _selectedMake ?? ''),
                    _buildPdfRow(l10n.carModelPdf, _selectedModel ?? ''),
                    _buildPdfRow(l10n.yearPdf, _selectedYear ?? ''),
                    _buildPdfRow(l10n.vinNumberPdf, _vinController.text),
                    _buildPdfRow(
                      l10n.parkingStartPdf,
                      displayDate(_parkingStartDate, locale),
                    ),
                    _buildPdfRow(
                      l10n.parkingEndPdf,
                      displayDate(_parkingEndDate!, locale),
                    ),
                    _buildPdfRow(l10n.totalDaysPdf, totalDays.toString()),
                    pw.SizedBox(height: 20),
                    pw.Text(
                      l10n.billingSummary,
                      style: pw.TextStyle(
                        fontSize: 18,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    pw.SizedBox(height: 12),
                    _buildPdfRow(
                      l10n.costPerDayPdf,
                      '\$${_costPerDayController.text}',
                    ),
                    _buildPdfRow(
                      l10n.totalCostPdf,
                      '\$${_totalCost.toStringAsFixed(2)}',
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );

    try {
      await Printing.layoutPdf(onLayout: (format) async => pdf.save());

      final previousStatus = _statusDraft;
      if (_statusDraft != 'completed') {
        setState(() {
          _statusDraft = 'completed';
        });
      }

      final saved = await _persistChanges(showSuccess: false);
      if (!saved) {
        if (mounted) {
          setState(() {
            _statusDraft = previousStatus;
          });
        }
        return;
      }

      if (mounted) {
        showSuccessSnackBar(context, l10n.finalReceiptGeneratedCompleted);
      }
    } catch (e) {
      if (mounted) {
        showErrorSnackBar(context, l10n.failedToGenerateReceipt(e.toString()));
      }
    }
  }

  Future<void> _copyTrackingNumber() async {
    await Clipboard.setData(ClipboardData(text: _trackingCode));
    if (!mounted) return;
    final l10n = AppLocalizations.of(context)!;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(l10n.trackingNumberCopied),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  pw.Widget _buildPdfRow(String label, String value) {
    return pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 4),
      child: pw.Row(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.SizedBox(
            width: 140,
            child: pw.Text(
              label,
              style: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 12),
            ),
          ),
          pw.Expanded(
            child: pw.Text(value, style: const pw.TextStyle(fontSize: 12)),
          ),
        ],
      ),
    );
  }

  /// A one-tap copy for a value nobody should retype - the VIN, the owner's
  /// name. Nothing when the field is empty.
  Widget? _copyIcon(
    TextEditingController controller,
    String tooltip,
    String copiedMessage,
  ) {
    if (controller.text.trim().isEmpty) return null;
    return IconButton(
      tooltip: tooltip,
      icon: const Icon(Icons.copy_rounded, size: 18),
      onPressed: () async {
        await Clipboard.setData(ClipboardData(text: controller.text.trim()));
        if (!mounted) return;
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(copiedMessage)));
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final authProvider = context.watch<AuthProvider>();
    final bool isAdmin = authProvider.isAdmin;
    // Marking money received is a parking-permission action, not an admin one:
    // the lot's own staff are the people who take the Zelle.
    final bool canRecordPayment =
        isAdmin ||
        authProvider.hasBusinessPermission(BusinessPermission.parking);
    final bool isBusinessEntry = _isBusinessEntry;
    final bool isPaidEntry = _isPaidEntry;
    final bool isVoided = _isVoided;
    // A walk-up is the lot's own record, taken at its own window, so its staff
    // correct it under the same permission that records the payment - and the
    // callable enforces that permission anyway. A PAID record is frozen: the
    // charge was taken, the platform cut split and the payout sent, so the
    // server refuses every edit and an editable field would be a lie.
    final bool canEdit =
        !isVoided &&
        (isBusinessEntry
            ? (canRecordPayment && !isPaidEntry)
            : (isAdmin && _persistedStatus != 'completed'));
    // The customer's name, phone and email can be fixed on any car the lot
    // recorded - a paid one too (the contact edit cannot touch the money) -
    // except a team member's car, which takes them from the member.
    final bool contactEditable =
        canEdit ||
        (!isVoided &&
            isBusinessEntry &&
            canRecordPayment &&
            isPaidEntry &&
            '${_paymentFields['forStaffId'] ?? ''}'.trim().isEmpty);
    // Voiding is a parking-permission act, like taking the money: the lot's
    // own staff are the ones who catch the duplicate. The callable enforces
    // the same permission.
    final bool canVoid =
        canRecordPayment && canVoidBusinessParking(_paymentFields);

    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(gradient: AppColors.headerGradient),
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 12,
                ),
                child: Row(
                  children: [
                    const AppBackButton(onDarkBackground: true),
                    Expanded(
                      child: Text(
                        l10n.carDetails,
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                        textAlign: TextAlign.center,
                      ),
                    ),
                    const SizedBox(width: 48),
                  ],
                ),
              ),
              Expanded(
                child: SingleChildScrollView(
                  padding: EdgeInsets.all(
                    MediaQuery.of(context).size.width * 0.06,
                  ),
                  child: Container(
                    padding: EdgeInsets.all(
                      MediaQuery.of(context).size.width * 0.05,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.1),
                          blurRadius: 20,
                          offset: const Offset(0, 10),
                        ),
                      ],
                    ),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      l10n.trackingNumber,
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.grey.shade600,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      _trackingCode,
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                    // Paid / Not paid, in the header rather
                                    // than among the detail rows, so the state
                                    // is readable at a glance.
                                    if (businessParkingPaymentTone(
                                          _paymentFields,
                                        ) !=
                                        BusinessParkingPaymentTone.none) ...[
                                      const SizedBox(height: 8),
                                      BusinessParkingPaymentBadge(
                                        paymentFields: _paymentFields,
                                      ),
                                    ],
                                    // Where the car is, when a container has
                                    // it: beside the code, where the lot looks
                                    // first.
                                    if (_containerLink != null) ...[
                                      const SizedBox(height: 8),
                                      ContainerLinkChip(link: _containerLink!),
                                    ],
                                  ],
                                ),
                              ),
                              IconButton(
                                onPressed: _copyTrackingNumber,
                                icon: const Icon(
                                  Icons.copy,
                                  color: AppColors.brandRed,
                                ),
                                tooltip: l10n.trackingNumber,
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),
                          // The record is frozen rather than silently
                          // unsaveable: a form that accepts typing and then
                          // refuses to save is how a lot loses an afternoon.
                          if (isVoided) ...[
                            _buildVoidedBanner(l10n),
                            const SizedBox(height: 16),
                          ] else if (isBusinessEntry && isPaidEntry) ...[
                            Container(
                              key: const ValueKey<String>(
                                'parking-edit-locked',
                              ),
                              width: double.infinity,
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.85),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                contactEditable
                                    ? l10n.parkingPaidContactOnly
                                    : l10n.parkingPaidCannotBeEdited,
                                style: TextStyle(
                                  fontSize: 13,
                                  color: Colors.grey.shade800,
                                ),
                              ),
                            ),
                            const SizedBox(height: 16),
                          ],
                          _buildInfoCard(canEdit, isBusinessEntry, contactEditable),
                          // The lot it stands in, and a move to another
                          // (docs/PARKING_LOTS.md); nothing for a one-lot
                          // business.
                          if (canRecordPayment && !isVoided)
                            ParkingLotMove(
                              businessId:
                                  '${_paymentFields['businessId'] ?? ''}'.trim(),
                              carId: widget.parkedCar.id,
                              car: _paymentFields,
                              service: widget.parkingLotsService,
                            ),
                          const SizedBox(height: 24),
                          _buildBillingCard(
                            l10n,
                            canEdit,
                            isBusinessEntry,
                            canRecordPayment && !isVoided,
                          ),
                          // A voided car takes no money and offers no link:
                          // the whole payment card goes with it.
                          if (isBusinessEntry && !isVoided) ...[
                            const SizedBox(height: 24),
                            _buildBusinessPaymentCard(l10n, canRecordPayment),
                          ],
                          // What the customer was sent on WhatsApp. Only the lot's
                          // own people can read these rows; the section hides
                          // itself while there is nothing to show.
                          ParkingWhatsAppSendCard(
                            businessId:
                                '${_paymentFields['businessId'] ?? ''}'.trim(),
                            carId: widget.parkedCar.id,
                            switchOn: _whatsAppOn,
                            canSend: canRecordPayment,
                            isBusinessEntry: isBusinessEntry,
                            isTeamCar:
                                '${_paymentFields['forStaffId'] ?? ''}'
                                    .trim()
                                    .isNotEmpty,
                            isVoided: isVoided,
                            refresh: _whatsAppRefresh,
                            service: widget.parkingWhatsAppService,
                          ),
                          if (canRecordPayment)
                            ParkingMessagesSection(
                              parkedCarId: widget.parkedCar.id,
                              businessId:
                                  '${_paymentFields['businessId'] ?? ''}'
                                      .trim(),
                              messages: widget.parkingMessages,
                            ),
                          const SizedBox(height: 24),
                          if (isVoided)
                            const SizedBox.shrink()
                          else if (isBusinessEntry)
                            // One button, and only while the record can still
                            // be changed. The printable document for a walk-up
                            // is the server's - it is offered in the payment
                            // card above, headed receipt or invoice to match
                            // the money.
                            SizedBox(
                              width: double.infinity,
                              child: AsyncActionButton.filled(
                                key: const ValueKey<String>(
                                  'parking-save-entry',
                                ),
                                onPressed: (contactEditable && !_isSavingEntry)
                                    ? _updateRecord
                                    : null,
                                icon: Icons.save_outlined,
                                label: l10n.updateRecord,
                              ),
                            )
                          else
                            Row(
                              children: [
                                Expanded(
                                  child: OutlinedButton(
                                    style: OutlinedButton.styleFrom(
                                      minimumSize: const Size.fromHeight(52),
                                      foregroundColor: AppColors.brandRed,
                                      side: const BorderSide(
                                        color: AppColors.brandRed,
                                      ),
                                    ),
                                    onPressed: canEdit ? _updateRecord : null,
                                    child: Text(l10n.updateRecord),
                                  ),
                                ),
                                const SizedBox(width: 16),
                                Expanded(
                                  child: ElevatedButton(
                                    style: ElevatedButton.styleFrom(
                                      minimumSize: const Size.fromHeight(52),
                                      backgroundColor: const Color(0xFF28A745),
                                      foregroundColor: Colors.white,
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                    ),
                                    onPressed: _generateFinalReceipt,
                                    child: Text(l10n.generateFinalReceipt),
                                  ),
                                ),
                              ],
                            ),
                          if (canVoid) ...[
                            const SizedBox(height: 16),
                            Center(
                              child: TextButton.icon(
                                key: const ValueKey<String>('parking-void'),
                                style: TextButton.styleFrom(
                                  foregroundColor: AppColors.errorRed,
                                ),
                                onPressed: _confirmVoid,
                                icon: const Icon(
                                  Icons.block_outlined,
                                  size: 18,
                                ),
                                label: Text(l10n.parkingVoid),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// "Voided · reason · by · date", and that nothing here can change any
  /// more. Replaces the paid banner: a voided car is past being paid.
  Widget _buildVoidedBanner(AppLocalizations l10n) {
    final by = '${_paymentFields['voidedByStaffId'] ?? ''}'.trim();
    final at = _paymentFields['voidedAt'];
    return Container(
      key: const ValueKey<String>('parking-voided'),
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.errorRed.withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          VoidedNote(
            status: l10n.parkingVoidedStatus,
            reason: '${_paymentFields['voidReason'] ?? ''}',
            byName: by.isEmpty ? '' : (_staffNames[by] ?? ''),
            at: at is Timestamp ? at.toDate() : (at is DateTime ? at : null),
          ),
          const SizedBox(height: 4),
          Text(
            l10n.parkingVoidedLocked,
            style: TextStyle(fontSize: 13, color: Colors.grey.shade800),
          ),
        ],
      ),
    );
  }

  /// Asks, then voids through `updateBusinessParkingEntry` `action: "void"`,
  /// then re-reads the car so the banner shows who voided it and why.
  Future<void> _confirmVoid() async {
    final l10n = AppLocalizations.of(context)!;
    final voided = await showLotSheet<bool>(
      context,
      VoidRecordSheet(
        title: l10n.parkingVoidTitle,
        explain: l10n.parkingVoidExplain,
        actionLabel: l10n.parkingVoid,
        doneMessage: l10n.parkingVoidDone,
        onVoid: (reason) => _businessParkingService.voidEntry(
          entryId: widget.parkedCar.id,
          reason: reason,
        ),
        refusalText: (reason) => parkingVoidRefusalText(l10n, reason),
      ),
    );
    if (voided != true || !mounted) return;
    setState(() {
      // Optimistic, so every action hides at once; the re-read below brings
      // the server's stamp (who, when).
      _paymentFields = <String, dynamic>{..._paymentFields, 'voided': true};
    });
    try {
      await _refreshFromRecord();
    } catch (_) {
      // The void stands; the note fills in on the next open.
    }
  }

  /// The day the car leaves. It lives beside the arrival date on a walk-up
  /// (the window is what the server prices) and in the billing card on a
  /// customer booking, where the cost per day sits next to it.
  ///
  /// On a walk-up the label follows the calendar, the way the console's does:
  /// a future date headed "Ended" reads as though the stay is over while the
  /// car is still in the lot.
  Widget _buildEndDateTile(
    AppLocalizations l10n,
    bool canEdit, {
    bool isBusinessEntry = false,
  }) {
    return ListTile(
      key: const ValueKey<String>('parking-end-date'),
      contentPadding: EdgeInsets.zero,
      title: Text(
        isBusinessEntry
            ? businessParkingEndLabelText(l10n, <String, dynamic>{
                'parkingEndDate': _parkingEndDate,
              })
            : l10n.parkingEndDate,
      ),
      subtitle: Text(
        _parkingEndDate == null
            ? l10n.parkingOpenEnded
            : displayDate(_parkingEndDate!, dateLocaleOf(context)),
        style: const TextStyle(fontWeight: FontWeight.w600),
      ),
      trailing: Icon(
        Icons.calendar_today,
        color: canEdit ? AppColors.brandRed : Colors.grey,
      ),
      onTap: canEdit ? _selectEndDate : null,
    );
  }

  /// The payment question, asked in the same plain words the intake form uses.
  ///
  /// Changing it is not a form edit but a money edit - one arrangement
  /// cancelled and another started - which is why the callable performs it and
  /// this only collects the answer.
  Widget _buildPaymentMethodChoice(AppLocalizations l10n, bool canEdit) {
    return Column(
      key: const ValueKey<String>('parking-payment-method'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          l10n.howDoesThisParkingGetPaid,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: Colors.grey.shade800,
          ),
        ),
        RadioGroup<BusinessParkingPaymentMethod>(
          groupValue: _paymentMethod,
          // The group's callback is not nullable, so a frozen record is held
          // by the tiles' `enabled` and by this guard together.
          onChanged: (value) {
            if (value == null || !canEdit) return;
            setState(() => _paymentMethod = value);
          },
          child: Column(
            children: [
              RadioListTile<BusinessParkingPaymentMethod>(
                value: BusinessParkingPaymentMethod.direct,
                contentPadding: EdgeInsets.zero,
                enabled: canEdit,
                title: Text(
                  l10n.customerPaysUsDirectly,
                  style: const TextStyle(fontSize: 15),
                ),
              ),
              RadioListTile<BusinessParkingPaymentMethod>(
                value: BusinessParkingPaymentMethod.paymentLink,
                contentPadding: EdgeInsets.zero,
                enabled: canEdit,
                title: Text(
                  l10n.sendTheCustomerAPaymentLink,
                  style: const TextStyle(fontSize: 15),
                ),
              ),
            ],
          ),
        ),
        Text(
          _paymentMethod == BusinessParkingPaymentMethod.direct
              ? l10n.directPaymentExplainer
              : l10n.paymentLinkExplainer,
          style: TextStyle(fontSize: 12.5, color: Colors.grey.shade600),
        ),
      ],
    );
  }

  Widget _buildInfoCard(
    bool canEdit,
    bool isBusinessEntry,
    bool contactEditable,
  ) {
    final l10n = AppLocalizations.of(context)!;
    final dropdownEnabled = canEdit && !_isCatalogLoading;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (_isCatalogLoading) const LinearProgressIndicator(minHeight: 2),
          if (_isCatalogLoading) const SizedBox(height: 16),
          // Whose car: a walk-up the lot recorded can be moved to or from a
          // team member (docs/PARKING_TEAM_CARS.md). Choosing a member hides
          // the customer's details; choosing Someone else shows them again.
          if (canEdit && isBusinessEntry) ...[
            ParkingWhoseCarChoice(
              teamCar: _teamCar,
              staffId: _teamStaffId,
              team: _team,
              onTeamCarChanged: (value) => setState(() => _teamCar = value),
              onStaffChanged: (id) => setState(() => _teamStaffId = id),
            ),
            const SizedBox(height: 16),
          ],
          if (!(canEdit && isBusinessEntry && _teamCar)) ...[
            TextFormField(
              controller: _ownerNameController,
              readOnly: !contactEditable,
              decoration: InputDecoration(
                labelText: l10n.ownerName,
                suffixIcon: _copyIcon(
                  _ownerNameController,
                  l10n.copyName,
                  l10n.nameCopied,
                ),
              ),
              validator: (value) {
                if (!contactEditable) return null;
                return value == null || value.trim().isEmpty
                    ? l10n.ownerNameRequired
                    : null;
              },
            ),
            // A small label beside the owner of a team member's own car.
            if (parkingTeamTagOf(
                  (_paymentFields['forStaffId'] ?? '').toString(),
                  _teamIds,
                ) !=
                ParkingTeamTag.none)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: ParkingTeamTagChip(
                    tag: parkingTeamTagOf(
                      (_paymentFields['forStaffId'] ?? '').toString(),
                      _teamIds,
                    ),
                  ),
                ),
              ),
          ],
          // A walk-up carries the customer's own contact details, and they are
          // what a payment link travels on: an email corrected here is the
          // difference between a link that arrives and one that does not.
          if (isBusinessEntry && !(canEdit && _teamCar)) ...[
            const SizedBox(height: 16),
            TextFormField(
              key: const ValueKey<String>('parking-customer-phone'),
              controller: _customerPhoneController,
              readOnly: !contactEditable,
              keyboardType: TextInputType.phone,
              decoration: InputDecoration(labelText: l10n.customerPhone),
              validator: (value) {
                if (!contactEditable) return null;
                return (value ?? '').trim().isEmpty
                    ? l10n.parkingErrorCustomerPhone
                    : null;
              },
            ),
            // The server's reading of the saved number
            // (docs/PHONE_ACCOUNTS.md §3).
            RecordPhoneFlagNotes(
              flags: recordPhoneFlagsOf(
                _paymentFields,
                RecordPhoneField.customer,
              ),
              field: RecordPhoneField.customer,
            ),
            const SizedBox(height: 16),
            TextFormField(
              key: const ValueKey<String>('parking-customer-email'),
              controller: _customerEmailController,
              readOnly: !contactEditable,
              keyboardType: TextInputType.emailAddress,
              decoration: InputDecoration(
                labelText: l10n.customerEmailOptional,
              ),
            ),
          ],
          const SizedBox(height: 16),
          _buildDropdownField(
            label: l10n.carMake,
            value: _selectedMake,
            items: _makeOptions,
            enabled: dropdownEnabled,
            validator: (val) => !canEdit || (val != null && val.isNotEmpty)
                ? null
                : l10n.pleaseSelectCarMake,
            onChanged: (value) {
              if (!dropdownEnabled) return;
              setState(() {
                _selectedMake = value;
                _selectedModel = null;
                _selectedYear = null;
                if (value != null) {
                  _modelOptions = CarCatalog.instance.getModels(value);
                } else {
                  _modelOptions = <String>[];
                }
                _yearOptions = <String>[];
              });
            },
          ),
          const SizedBox(height: 16),
          _buildDropdownField(
            label: l10n.carModel,
            value: _selectedModel,
            items: _modelOptions,
            enabled: dropdownEnabled && _selectedMake != null,
            validator: (val) => !canEdit || (val != null && val.isNotEmpty)
                ? null
                : l10n.pleaseSelectCarModel,
            onChanged: (value) {
              if (!dropdownEnabled) return;
              setState(() {
                _selectedModel = value;
                _selectedYear = null;
                if (_selectedMake != null && value != null) {
                  _yearOptions = CarCatalog.instance.getYears(
                    _selectedMake!,
                    value,
                  );
                } else {
                  _yearOptions = <String>[];
                }
              });
            },
          ),
          const SizedBox(height: 16),
          _buildDropdownField(
            label: l10n.year,
            value: _selectedYear,
            items: _yearOptions,
            enabled: dropdownEnabled && _selectedModel != null,
            validator: (val) => !canEdit || (val != null && val.isNotEmpty)
                ? null
                : l10n.pleaseSelectYear,
            onChanged: (value) {
              if (!dropdownEnabled) return;
              setState(() {
                _selectedYear = value;
              });
            },
          ),
          const SizedBox(height: 16),
          TextFormField(
            controller: _vinController,
            readOnly: !canEdit,
            textCapitalization: TextCapitalization.characters,
            onChanged: canEdit ? _onVinChanged : null,
            decoration: InputDecoration(
              // Optional on a walk-up, the way the console has it - and the
              // message was an English literal, so a French lot was told
              // "Please enter VIN number" in the middle of a French form.
              labelText: isBusinessEntry
                  ? l10n.vinNumberOptional
                  : l10n.vinNumber,
              helperText: canEdit ? l10n.lotVinHint : null,
              suffixIcon: _isVinDecoding
                  ? const Padding(
                      padding: EdgeInsets.all(12),
                      child: SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    )
                  : _copyIcon(_vinController, l10n.copyVin, l10n.vinCopied),
            ),
            validator: (value) {
              if (!canEdit || isBusinessEntry) return null;
              return value == null || value.isEmpty
                  ? l10n.pleaseEnterVinNumber
                  : null;
            },
          ),
          const SizedBox(height: 16),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(l10n.parkingStartDate),
            subtitle: Text(
              displayDate(_parkingStartDate, dateLocaleOf(context)),
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            trailing: Icon(
              Icons.calendar_today,
              color: canEdit ? AppColors.brandRed : Colors.grey,
            ),
            onTap: canEdit ? _selectStartDate : null,
          ),
          if (isBusinessEntry) ...[
            _buildEndDateTile(l10n, canEdit, isBusinessEntry: true),
            const SizedBox(height: 8),
            _buildPaymentMethodChoice(l10n, canEdit),
          ],
        ],
      ),
    );
  }

  Future<void> _loadRateChoices() async {
    final businessId = (_paymentFields['businessId'] ?? '').toString().trim();
    if (businessId.isEmpty) return;
    try {
      final snap = await FirebaseFirestore.instance
          .collection('businesses')
          .doc(businessId)
          .get();
      if (!mounted) return;
      setState(() => _rateChoices = parkingRateChoices(snap.data()));
    } catch (_) {
      // Silent: "Other price" still works.
    }
  }

  Future<void> _loadStaffNames() async {
    final businessId = (_paymentFields['businessId'] ?? '').toString().trim();
    if (businessId.isEmpty) return;
    try {
      final snap = await FirebaseFirestore.instance
          .collection('users')
          .where('businessId', isEqualTo: businessId)
          .limit(200)
          .get();
      if (!mounted) return;
      final names = <String, String>{};
      for (final doc in snap.docs) {
        final d = doc.data();
        final name = (d['fullName'] ?? d['name'] ?? d['email'] ?? '')
            .toString()
            .trim();
        if (name.isNotEmpty) names[doc.id] = name;
      }
      setState(() {
        _staffNames = names;
        _people = [
          for (final doc in snap.docs)
            lotStaffFromProfile(
              doc.id,
              doc.data(),
              unnamed: AppLocalizations.of(context)!.lotUnnamedPerson,
            ),
        ];
        _rebuildTeam();
        final first = names.keys.isNotEmpty ? names.keys.first : '';
        _partReceivedBy = first;
        _settleReceivedBy = first;
        _receivedInPersonBy = first;
      });
    } catch (_) {
      // No permission to read the team: names stay blank, the flow still works.
    }
  }

  /// The business's owner, who may not be on the people list. One read of the
  /// business document; silent when it cannot be read.
  Future<void> _loadOwner() async {
    final businessId = (_paymentFields['businessId'] ?? '').toString().trim();
    if (businessId.isEmpty) return;
    try {
      final snap = await FirebaseFirestore.instance
          .collection('businesses')
          .doc(businessId)
          .get();
      if (!mounted) return;
      final data = snap.data() ?? const <String, dynamic>{};
      setState(() {
        _ownerUid = (data['ownerUid'] ?? '').toString();
        _ownerName = (data['ownerName'] ?? '').toString();
        _ownerEmail = (data['ownerEmail'] ?? '').toString();
        _rebuildTeam();
      });
    } catch (_) {
      // No permission to read the business: the team is whoever is listed.
    }
  }

  /// The picker's team: everyone listed for the business plus its owner, and
  /// the ids the "Team" label is judged against. Worked out when the lists
  /// load, not on every build.
  void _rebuildTeam() {
    final l10n = AppLocalizations.of(context)!;
    final me = context.read<AuthProvider>().user;
    _team = withBusinessOwner(
      _people,
      ownerUid: _ownerUid,
      ownerName: [_ownerName, _ownerEmail]
          .map((v) => v.trim())
          .firstWhere((v) => v.isNotEmpty, orElse: () => ''),
      fallbackName: me != null && me.uid == _ownerUid
          ? (me.displayName ?? me.email ?? '')
          : '',
      unnamedLabel: l10n.lotBusinessOwner,
    );
    _teamIds = {for (final m in _team) m.id};
  }

  /// The container this car sits on, if any. Two equality filters, so no
  /// composite index; gated on the containers permission because the rules
  /// refuse the read without it.
  Future<void> _loadContainerLink() async {
    final vin = widget.parkedCar.vinNumber.trim().toUpperCase();
    final businessId = (_paymentFields['businessId'] ?? '').toString().trim();
    if (vin.length < containerMinVin || businessId.isEmpty) return;
    final auth = context.read<AuthProvider>();
    if (!auth.hasContainersAccess) return;
    try {
      final lines = await FirebaseFirestore.instance
          .collection('containerLines')
          .where('businessId', isEqualTo: businessId)
          .where('vinNumber', isEqualTo: vin)
          .limit(10)
          .get();
      final parsed = [
        for (final d in lines.docs) ContainerLine.fromMap(d.id, d.data()),
      ];
      final containerId = openContainerHoldingVin(parsed);
      if (containerId.isEmpty || !mounted) return;
      final doc = await FirebaseFirestore.instance
          .collection('containers')
          .doc(containerId)
          .get();
      final data = doc.data();
      if (data == null || !mounted) return;
      final links = containerVinLinks(parsed, [
        ShippingContainer.fromMap(doc.id, data),
      ]);
      setState(() => _containerLink = links[vin]);
    } catch (_) {
      // Not readable, or not there: the card simply carries no link.
    }
  }

  /// A uid as a person, or nothing.
  ///
  /// It used to fall back to six characters of the uid, which is noise where a
  /// name belongs. A business may only read its own team, so someone acting on
  /// the lot from outside it - a Laawol admin, a staff member who has since
  /// moved - genuinely cannot be named here. The change history carries the
  /// record of who it was.
  String _staffLabel(Object? id) {
    final key = (id ?? '').toString().trim();
    if (key.isEmpty) return '';
    if (isBusinessAccountReceiver(key)) {
      return AppLocalizations.of(context)!.sbalBusinessAccount;
    }
    return _staffNames[key] ?? '';
  }

  /// Fill the vehicle from the VIN the moment a full, valid one is entered —
  /// no button press. The record form and the ledger's activity form have done
  /// this since VIN-first; this edit form was the last one still asking
  /// someone to type a make and model next to a VIN that already names them.
  void _onVinChanged(String value) {
    final vin = normalizeVin(value);
    if (vin.length == 17 && isValidVin(vin) && vin != _lastAutoDecodedVin) {
      _lastAutoDecodedVin = vin;
      _decodeCurrentVin();
    } else if (vin.length < 17) {
      // Let a corrected VIN decode again after being cleared or shortened.
      _lastAutoDecodedVin = '';
    }
  }

  Future<void> _decodeCurrentVin() async {
    final l10n = AppLocalizations.of(context)!;
    final vin = normalizeVin(_vinController.text);
    if (!isValidVin(vin)) {
      showErrorSnackBar(context, l10n.invalidVinNumber);
      return;
    }
    setState(() => _isVinDecoding = true);
    try {
      final decoded = await _vinDecoderService.decode(vin);
      if (!mounted) return;
      final match = matchDecodedVehicleToCatalog(
        decoded: decoded,
        makeOptions: _makeOptions,
        modelsForMake: CarCatalog.instance.getModels,
        yearsForModel: CarCatalog.instance.getYears,
      );
      setState(() {
        if (match.make != null) {
          _selectedMake = match.make;
          _modelOptions = match.modelOptions;
          _selectedModel = match.model;
          _yearOptions = match.yearOptions;
          _selectedYear = match.year;
        }
      });
      if (!match.isComplete) {
        showErrorSnackBar(context, l10n.vinMatchReview);
        return;
      }
      showSuccessSnackBar(
        context,
        decoded.summary.isEmpty
            ? l10n.vinDecoded
            : l10n.vinDecodedVehicle(decoded.summary),
      );
    } catch (_) {
      if (mounted) showErrorSnackBar(context, l10n.vinDecodeFailed);
    } finally {
      if (mounted) setState(() => _isVinDecoding = false);
    }
  }

  /// Re-reads the car so every figure on this screen — the accrual, what has
  /// been paid, the status — comes from the record rather than from an
  /// optimistic guess about what the callable did.
  Future<void> _refreshFromRecord() async {
    final fresh = await FirebaseFirestore.instance
        .collection('parkedCars')
        .doc(widget.parkedCar.id)
        .get();
    if (!mounted || fresh.data() == null) return;
    setState(() => _paymentFields = Map<String, dynamic>.from(fresh.data()!));
  }

  /// Runs one billing callable with the same shape every one of them needs:
  /// a busy flag, the server's own refusal shown as written, and a refresh so
  /// the card reflects what actually happened.
  Future<void> _runBillingAction(
    Future<void> Function() action, {
    required String success,
    required String failure,
  }) async {
    setState(() => _isMarkingPaid = true);
    try {
      await action();
      await _refreshFromRecord();
      if (!mounted) return;
      showSuccessSnackBar(context, success);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      // The server's refusal names the reason — the stay has a leave date, the
      // permission is not this staff member's — which this screen's copy
      // cannot. Shown as written, the way the console shows it.
      final message = (error.message ?? '').trim();
      showErrorSnackBar(context, message.isEmpty ? failure : message);
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, failure);
    } finally {
      if (mounted) setState(() => _isMarkingPaid = false);
    }
  }

  /// Puts everything that has accrued since the last billing on a payment link.
  Future<void> _billThroughToday() async {
    final l10n = AppLocalizations.of(context)!;
    await _runBillingAction(
      () => _businessParkingService.billThroughToday(
        parkedCarId: widget.parkedCar.id,
      ),
      success: l10n.parkingBillLinkSent,
      failure: l10n.parkingBillCouldNotBeSent,
    );
  }

  /// The customer paid at the gate instead of using the link the lot sent.
  Future<void> _recordPaymentReceivedInPerson() async {
    final l10n = AppLocalizations.of(context)!;
    if (_receivedInPersonBy.isEmpty) {
      showErrorSnackBar(context, l10n.parkingSayWhoReceived);
      return;
    }
    await _runBillingAction(
      () => _businessParkingService.recordPaymentReceived(
        parkedCarId: widget.parkedCar.id,
        receivedByStaffId: _receivedInPersonBy,
      ),
      success: l10n.parkingRecordedAsReceived,
      failure: l10n.paymentCouldNotBeRecorded,
    );
  }

  /// The whole outstanding balance in one move, through the same part-payment
  /// callable the console uses — so Collected and Owed both stay correct, and
  /// an open-ended stay is brought level rather than declared finished.
  Future<void> _markFullyPaid() async {
    final l10n = AppLocalizations.of(context)!;
    if (_settleReceivedBy.isEmpty) {
      showErrorSnackBar(context, l10n.parkingSayWhoReceived);
      return;
    }
    final outstandingCents = (businessParkingBalance(_paymentFields) * 100)
        .round();
    if (outstandingCents <= 0) {
      showErrorSnackBar(context, l10n.parkingNothingOutstanding);
      return;
    }
    await _runBillingAction(
      () => _businessParkingService.recordPartialPayment(
        entryId: widget.parkedCar.id,
        receivedByStaffId: _settleReceivedBy,
        receivedVia: _receivedVia,
        amountCents: outstandingCents,
      ),
      success: l10n.parkingMarkedFullyPaid,
      failure: l10n.paymentCouldNotBeRecorded,
    );
  }

  /// The car left. Stamps the device's local calendar day as the leave date;
  /// the server freezes the accrued total so any unpaid balance survives.
  Future<void> _closeStay() async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmMajorAction(
      context,
      title: l10n.parkingCarLeftToday,
      message: l10n.parkingCarLeftTodayExplain,
      confirmLabel: l10n.parkingCarLeftToday,
      icon: Icons.logout,
    );
    if (!confirmed || !mounted) return;
    await _runBillingAction(
      () => _businessParkingService.closeStay(
        parkedCarId: widget.parkedCar.id,
        endDate: DateTime.now(),
      ),
      success: l10n.parkingStayClosed,
      failure: l10n.parkingStayCouldNotBeClosed,
    );
  }

  Future<void> _recordPartPayment() async {
    final l10n = AppLocalizations.of(context)!;
    if (_partReceivedBy.isEmpty) {
      showErrorSnackBar(context, l10n.chooseParkingBusiness);
      return;
    }
    final n = _partByDays
        ? num.tryParse(_partValueController.text.trim())
        : parseMoneyDollars(_partValueController.text);
    if (n == null || n <= 0) {
      showErrorSnackBar(context, l10n.parkingEnterDaysOrAmount);
      return;
    }
    setState(() => _isMarkingPaid = true);
    try {
      await _businessParkingService.recordPartialPayment(
        entryId: widget.parkedCar.id,
        receivedByStaffId: _partReceivedBy,
        receivedVia: _receivedVia,
        days: _partByDays ? n.round() : null,
        amountCents: _partByDays ? null : (n * 100).round(),
      );
      if (!mounted) return;
      // Refresh from the record so the paid-so-far line and any settled
      // transition show without leaving the screen.
      final fresh = await FirebaseFirestore.instance
          .collection('parkedCars')
          .doc(widget.parkedCar.id)
          .get();
      if (!mounted) return;
      setState(() {
        if (fresh.data() != null) {
          _paymentFields = Map<String, dynamic>.from(fresh.data()!);
        }
        _partOpen = false;
        _partValueController.clear();
      });
      showSuccessSnackBar(context, l10n.parkingPartPaymentRecorded);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.paymentCouldNotBeRecorded : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.paymentCouldNotBeRecorded);
    } finally {
      if (mounted) setState(() => _isMarkingPaid = false);
    }
  }

  /// Records that the customer paid the lot off-platform.
  ///
  /// The platform never held this money - it recorded what was owed - so this
  /// only moves the record's payment status. It is idempotent server-side, and
  /// `alreadyPaid` comes back as a success rather than an error so two staff
  /// marking the same walk-up at once cannot double-record it.
  Future<void> _markPaymentReceived() async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmMajorAction(
      context,
      title: l10n.markPaymentReceivedTitle,
      message: l10n.markPaymentReceivedMessage,
      confirmLabel: l10n.markPaymentReceived,
      icon: Icons.payments_outlined,
    );
    if (!confirmed || !mounted) return;

    setState(() => _isMarkingPaid = true);
    try {
      final result = await _businessParkingService.markPaid(
        entryId: widget.parkedCar.id,
        receivedVia: _receivedVia,
      );
      if (!mounted) return;
      setState(() {
        _paymentFields = <String, dynamic>{
          ..._paymentFields,
          'paymentStatus': 'paid',
          'directPaymentReceived': true,
          'directPaymentMethod': _receivedVia,
        };
      });
      showSuccessSnackBar(
        context,
        result.alreadyPaid
            ? l10n.parkingAlreadyMarkedPaid
            : l10n.paymentRecorded,
      );
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      // The server's refusal names the reason - the entry is on the payment
      // link path, or the permission is not this staff member's - which this
      // screen's copy cannot, so it is shown as written. The console does the
      // same; the app used to replace every one of them with one sentence.
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.paymentCouldNotBeRecorded : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.paymentCouldNotBeRecorded);
    } finally {
      if (mounted) setState(() => _isMarkingPaid = false);
    }
  }

  /// Undo a hand-marked direct payment: set the car back to awaiting payment.
  Future<void> _revertPaid() async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmMajorAction(
      context,
      title: l10n.lotParkingMarkNotPaid,
      message: l10n.lotParkingMarkNotPaidConfirm,
      confirmLabel: l10n.lotParkingMarkNotPaid,
      icon: Icons.undo_outlined,
    );
    if (!confirmed || !mounted) return;
    setState(() => _isMarkingPaid = true);
    try {
      await _businessParkingService.revertPaid(entryId: widget.parkedCar.id);
      if (!mounted) return;
      setState(() {
        _paymentFields = <String, dynamic>{
          ..._paymentFields,
          'paymentStatus': 'awaiting_direct_payment',
          'directPaymentReceived': false,
          'directPaymentMethod': '',
          'amountPaidCents': 0,
          'amountPaid': 0,
          'parkingPayments': const <Object>[],
        };
      });
      showSuccessSnackBar(context, l10n.lotParkingMarkedNotPaid);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.paymentCouldNotBeRecorded : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.paymentCouldNotBeRecorded);
    } finally {
      if (mounted) setState(() => _isMarkingPaid = false);
    }
  }

  /// The change history for this car — payments marked, undone, and edits —
  /// read from the shared ledger audit, shown in a sheet on demand.
  Future<void> _showParkingHistory() async {
    final l10n = AppLocalizations.of(context)!;
    final businessId = (_paymentFields['businessId'] ?? '').toString();
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) {
        final query = FirebaseFirestore.instance
            .collection('lotLedgerAudit')
            .where('businessId', isEqualTo: businessId)
            .where('entityId', isEqualTo: widget.parkedCar.id)
            .orderBy('at', descending: true)
            .limit(50)
            .get();
        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.5,
          maxChildSize: 0.9,
          builder: (context, controller) => Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
                child: Text(
                  l10n.lotParkingHistoryTitle,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Expanded(
                child: FutureBuilder<QuerySnapshot<Map<String, dynamic>>>(
                  future: query,
                  builder: (context, snap) {
                    if (snap.connectionState == ConnectionState.waiting) {
                      return const Center(child: CircularProgressIndicator());
                    }
                    final docs = snap.data?.docs ?? const [];
                    if (docs.isEmpty) {
                      return Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Text(
                            l10n.lotNoHistory,
                            style: TextStyle(color: Colors.grey.shade600),
                          ),
                        ),
                      );
                    }
                    return ListView.separated(
                      controller: controller,
                      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
                      itemCount: docs.length,
                      separatorBuilder: (_, _) =>
                          Divider(height: 18, color: Colors.grey.shade200),
                      itemBuilder: (context, i) {
                        final d = docs[i].data();
                        final summary = auditSummaryFor(
                            (d['summary'] ?? d['action'] ?? '').toString(),
                            Localizations.localeOf(context).languageCode);
                        final who = _staffLabel(d['byStaffId']);
                        final rawAt = d['at'];
                        final at = rawAt is Timestamp ? rawAt.toDate() : null;
                        final when = at == null
                            ? ''
                            : displayDateTime(at, dateLocaleOf(context));
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              summary,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              [
                                who,
                                when,
                              ].where((s) => s.isNotEmpty).join(' · '),
                              style: TextStyle(
                                fontSize: 12,
                                color: Colors.grey.shade600,
                              ),
                            ),
                          ],
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  /// Asks Stripe, right now, whether this payment link was paid.
  ///
  /// The manual fallback for a webhook that never arrived. Without it a lot
  /// working only from the phone cannot reconcile a car the customer HAS paid
  /// for: the record would sit on "Payment link sent" forever.
  ///
  /// Three outcomes and no others, the same three the console reports - the
  /// money was just recorded, it was already recorded, or Stripe has not been
  /// paid. The last one is shown as a failure rather than a green toast: it
  /// means the lot is still owed, and a staff member who reads it as "done"
  /// stops chasing.
  Future<void> _checkPaymentStatus() async {
    final l10n = AppLocalizations.of(context)!;
    try {
      final result = await _businessParkingService.refreshPayment(
        entryId: widget.parkedCar.id,
      );
      if (!mounted) return;
      final outcome = result.outcome;
      final message = businessParkingRefreshMessage(l10n, outcome);
      if (outcome == BusinessParkingRefreshOutcome.notReceived) {
        showErrorSnackBar(context, message);
        return;
      }
      // Either paid answer settles the record: the card must stop offering to
      // cancel, resend or check it again, and the badge has to go green
      // without a trip back through the list.
      setState(() {
        _paymentFields = <String, dynamic>{
          ..._paymentFields,
          'paymentStatus': 'succeeded',
        };
      });
      showSuccessSnackBar(context, message);
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      // "This entry is not paid by payment link", "This entry has no checkout
      // session to check" - each says something this screen's copy cannot.
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.parkingPaymentStatusCouldNotBeChecked : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.parkingPaymentStatusCouldNotBeChecked);
    }
  }

  /// Kills a payment link the customer has not used.
  ///
  /// The other half of the owner's rule: a link stays valid until the
  /// customer pays it or the lot cancels it. `alreadyCancelled` comes back as
  /// a success, and the callable's own `failed-precondition` message ("This
  /// parking has already been paid for") is shown rather than replaced, since
  /// it says something this screen's copy cannot.
  Future<void> _cancelPaymentLink() async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await confirmMajorAction(
      context,
      title: l10n.cancelPaymentLink,
      message: l10n.cancelPaymentLinkConfirm,
      confirmLabel: l10n.cancelPaymentLink,
      icon: Icons.link_off,
      destructive: true,
    );
    if (!confirmed || !mounted) return;

    try {
      final result = await _businessParkingService.cancelPaymentLink(
        entryId: widget.parkedCar.id,
      );
      if (!mounted) return;
      setState(() {
        _paymentFields = <String, dynamic>{
          ..._paymentFields,
          'paymentLinkCancelledAt': DateTime.now().toIso8601String(),
          'checkoutStatus': 'cancelled',
        };
      });
      showSuccessSnackBar(
        context,
        result.alreadyCancelled
            ? l10n.parkingPaymentLinkAlreadyCancelled
            : l10n.paymentLinkCancelled,
      );
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.paymentLinkCouldNotBeCancelled : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.paymentLinkCouldNotBeCancelled);
    }
  }

  /// Sends the customer their payment link again.
  ///
  /// The record's own durable URL, not a new one - the customer may already be
  /// holding this link, and two live links for one car is how a lot ends up
  /// chasing a payment that already happened. No confirmation: sending a link
  /// again takes nothing away, unlike cancelling one.
  ///
  /// A send that reached neither the email nor the phone is reported as a
  /// failure even though the callable calls it a success: the staff member has
  /// to know the customer never got it.
  Future<void> _resendPaymentLink() async {
    final l10n = AppLocalizations.of(context)!;
    try {
      final result = await _businessParkingService.resendPaymentLink(
        entryId: widget.parkedCar.id,
      );
      if (!mounted) return;
      final message = businessParkingLinkDeliveryMessage(
        l10n,
        emailed: result.emailed,
        texted: result.texted,
      );
      if (result.reachedCustomer) {
        showSuccessSnackBar(context, message);
      } else {
        showErrorSnackBar(context, message);
      }
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      // "This parking has already been paid for", "This payment link was
      // cancelled", "There is no email or phone number on file" - each says
      // something this screen's copy cannot.
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.parkingPaymentLinkCouldNotBeResent : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.parkingPaymentLinkCouldNotBeResent);
    }
  }

  /// Opens the branded receipt or invoice for this record.
  ///
  /// The server owns the document: it mints the durable token, decides
  /// whether the page is headed "Receipt" or "Invoice", and serves the print
  /// button. All this does is ask for the URL and hand it to the OS browser -
  /// [LaunchMode.externalApplication] rather than an in-app view, because
  /// printing and sharing are the browser's, not ours.
  ///
  /// The callable enforces the parking permission itself and answers a refusal
  /// with `FirebaseFunctionsException`, whose message says something this
  /// screen's copy cannot, so it is shown rather than replaced.
  Future<void> _openParkingDocument() async {
    final l10n = AppLocalizations.of(context)!;
    try {
      final document = await _businessParkingService.parkingDocumentUrl(
        entryId: widget.parkedCar.id,
      );
      if (!mounted) return;
      final uri = document.hasUrl ? Uri.tryParse(document.url) : null;
      if (uri == null) {
        showErrorSnackBar(context, l10n.parkingDocumentCouldNotBeOpened);
        return;
      }
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened && mounted) {
        showErrorSnackBar(context, l10n.parkingDocumentCouldNotBeOpened);
      }
    } on FirebaseFunctionsException catch (error) {
      if (!mounted) return;
      final message = (error.message ?? '').trim();
      showErrorSnackBar(
        context,
        message.isEmpty ? l10n.parkingDocumentCouldNotBeOpened : message,
      );
    } catch (_) {
      if (!mounted) return;
      showErrorSnackBar(context, l10n.parkingDocumentCouldNotBeOpened);
    }
  }

  Future<void> _copyCheckoutUrl(String url) async {
    final l10n = AppLocalizations.of(context)!;
    try {
      await Clipboard.setData(ClipboardData(text: url));
      if (mounted) showSuccessSnackBar(context, l10n.paymentLinkCopied);
    } catch (_) {
      if (mounted) showErrorSnackBar(context, l10n.paymentLinkCopyFailed);
    }
  }

  /// The payment card for a walk-up the lot entered itself. Absent entirely
  /// for a customer's own booking, whose payment the platform owns.
  Widget _buildBusinessPaymentCard(
    AppLocalizations l10n,
    bool canRecordPayment,
  ) {
    final currency = NumberFormat.simpleCurrency(
      locale: Localizations.localeOf(context).toString(),
      name: 'USD',
    );
    final checkoutUrl = (_paymentFields['checkoutUrl'] ?? '').toString();
    final awaitingDirect = canMarkBusinessParkingPaid(_paymentFields);
    // A settled link is a dead end: Stripe answers it with an
    // already-completed page, which the owner read as a broken link. Say the
    // money is in instead of offering the link again.
    final isPaid =
        businessParkingPaymentTone(_paymentFields) ==
        BusinessParkingPaymentTone.paid;
    // A cancelled link is just as dead, and for the same reason: offering it
    // again would send the customer to a page that cannot take their money.
    final linkCancelled = isBusinessParkingPaymentLinkCancelled(_paymentFields);
    // Cancelling is a parking-permission action for the same reason marking a
    // payment received is - and the callable enforces the permission anyway.
    final canCancelLink =
        canRecordPayment && canCancelBusinessParkingPaymentLink(_paymentFields);
    // Same gate, same reasons: a paid entry, a killed link or a record with no
    // link has nothing to resend, and the server would refuse all three.
    final canResendLink =
        canRecordPayment && canResendBusinessParkingPaymentLink(_paymentFields);
    // Not the same gate: a cancelled link can still be checked, because a
    // customer can pay in the minutes before the lot kills it and that payment
    // is the one nobody would otherwise find. Only a settled record has
    // nothing left to ask Stripe - the console hides it on exactly that.
    final canCheckPayment =
        canRecordPayment && canCheckBusinessParkingPayment(_paymentFields);
    // Settled money prints as a receipt, money still owed as an invoice - the
    // owner asked for one button, not two, and for it to say which it is
    // before it is pressed.
    final documentIsReceipt =
        businessParkingDocumentType(_paymentFields) ==
        BusinessParkingDocumentType.receipt;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l10n.paymentStatusLabel,
            style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
          ),
          const SizedBox(height: 4),
          Text(
            businessParkingPaymentStatusLabel(l10n, _paymentFields),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 12),
          Text(
            l10n.amountRecorded,
            style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
          ),
          const SizedBox(height: 4),
          Text(
            currency.format(businessParkingAmountDue(_paymentFields)),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          // What the stay has run up and what has already been asked for. The
          // app used to show only the amount recorded, which on an open-ended
          // stay is a figure from the day the car arrived and says nothing
          // about what is owed now.
          const SizedBox(height: 14),
          _buildAccrualPanel(l10n, currency),
          if (canRecordPayment) ...[
            // Everything since the last billing, on a link, in one press. Only
            // an open-ended stay accrues; the server refuses the rest.
            if (canBillBusinessParkingThroughToday(_paymentFields)) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: AsyncActionButton.filled(
                  key: const ValueKey<String>('parking-bill-through-today'),
                  onPressed: _isMarkingPaid ? null : _billThroughToday,
                  icon: Icons.receipt_long_outlined,
                  label: l10n.parkingBillThroughToday(
                    currency.format(
                      businessParkingUnbilled(_paymentFields).amount,
                    ),
                  ),
                ),
              ),
            ] else if (businessParkingUnbilled(_paymentFields).openEnded &&
                !isPaid) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: AsyncActionButton.filled(
                  onPressed: null,
                  icon: Icons.receipt_long_outlined,
                  label: l10n.parkingNothingToBill,
                ),
              ),
            ],
            // The customer paid at the gate instead of using the link the lot
            // already sent. Settles the record and expires the Stripe session,
            // so the same money cannot also arrive through the link.
            if (canRecordBusinessParkingPaymentReceived(_paymentFields)) ...[
              const SizedBox(height: 12),
              _receivedByPicker(
                l10n: l10n,
                value: _receivedInPersonBy,
                fieldKey: 'received-in-person',
                onChanged: (next) => setState(() => _receivedInPersonBy = next),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: AsyncActionButton.outlined(
                  key: const ValueKey<String>('parking-payment-received'),
                  onPressed: _isMarkingPaid
                      ? null
                      : _recordPaymentReceivedInPerson,
                  icon: Icons.payments_outlined,
                  label: l10n.parkingPaymentReceivedInPerson,
                ),
              ),
            ],
          ],
          // Gated on the same permission as the rest of the card: the lot's
          // own staff hand a customer their paperwork, and the callable
          // enforces the permission anyway.
          if (canRecordPayment) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: AsyncActionButton.outlined(
                key: const ValueKey<String>('parking-print-document'),
                onPressed: _openParkingDocument,
                icon: Icons.print_outlined,
                label: documentIsReceipt
                    ? l10n.parkingPrintReceipt
                    : l10n.parkingPrintInvoice,
              ),
            ),
          ],
          // Discounts (docs/PARKING_DISCOUNT.md): "Settle for a lower amount",
          // "Give a discount" and Undo, for anyone with the parking permission.
          if (canRecordPayment)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: ParkingDiscountActions(
                car: _paymentFields,
                entryId: widget.parkedCar.id,
                staffNames: _staffNames,
                onChanged: _refreshFromRecord,
              ),
            ),
          // Change the daily rate from a date, with its history and Undo
          // (docs/PARKING_RATE_CHANGE.md); same permission as the discounts.
          if (canRecordPayment)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: ParkingRateChangeActions(
                car: _paymentFields,
                entryId: widget.parkedCar.id,
                rateChoices: _rateChoices,
                staffNames: _staffNames,
                onChanged: _refreshFromRecord,
              ),
            ),
          // Undo a hand-marked direct payment - full or part. A Stripe
          // payment-link settlement is Stripe's record and cannot be undone
          // here, so this shows only on a direct, business-entered car.
          if ((isPaid || businessParkingIsPartlyPaid(_paymentFields)) &&
              canRecordPayment &&
              isBusinessEnteredParking(_paymentFields) &&
              (_paymentFields['paymentMethod'] ?? '').toString() ==
                  'direct') ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: AsyncActionButton.outlined(
                onPressed: _isMarkingPaid ? null : _revertPaid,
                icon: Icons.undo_outlined,
                label: l10n.lotParkingMarkNotPaid,
              ),
            ),
          ],
          // The row's change history — payments marked, undone, and edits.
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: AsyncActionButton.outlined(
              onPressed: _showParkingHistory,
              icon: Icons.history,
              label: l10n.lotHistory,
            ),
          ),
          if (checkoutUrl.isNotEmpty && isPaid) ...[
            const SizedBox(height: 12),
            Text(
              l10n.parkingPaymentLinkAlreadyUsed,
              style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
            ),
          ] else if (checkoutUrl.isNotEmpty && linkCancelled) ...[
            const SizedBox(height: 12),
            Text(
              l10n.parkingPaymentLinkCancelled,
              style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
            ),
          ] else if (checkoutUrl.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              l10n.paymentLinkLabel,
              style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
            ),
            const SizedBox(height: 4),
            SelectableText(checkoutUrl, style: const TextStyle(fontSize: 12.5)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 12,
              runSpacing: 8,
              children: [
                AsyncActionButton.outlined(
                  onPressed: () => _copyCheckoutUrl(checkoutUrl),
                  icon: Icons.copy,
                  label: l10n.copyPaymentLink,
                ),
                if (canResendLink)
                  AsyncActionButton.outlined(
                    key: const ValueKey<String>('parking-resend-payment-link'),
                    onPressed: _resendPaymentLink,
                    icon: Icons.send_outlined,
                    label: l10n.resendPaymentLink,
                  ),
                if (canCancelLink)
                  AsyncActionButton.outlined(
                    key: const ValueKey<String>('parking-cancel-payment-link'),
                    onPressed: _cancelPaymentLink,
                    icon: Icons.link_off,
                    label: l10n.cancelPaymentLink,
                  ),
              ],
            ),
          ],
          // A webhook can be late or lost, and a lot should never be stuck
          // guessing whether a car has been paid for. Sits outside the three
          // branches above on purpose: a cancelled link still gets this, a
          // settled one never does.
          if (canCheckPayment) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: AsyncActionButton.outlined(
                key: const ValueKey<String>('parking-check-payment-status'),
                onPressed: _checkPaymentStatus,
                icon: Icons.refresh,
                label: l10n.checkPaymentStatus,
                loadingLabel: l10n.checkingPaymentStatus,
              ),
            ),
          ],
          if (awaitingDirect && canRecordPayment) ...[
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              key: ValueKey<String>(_receivedVia),
              initialValue: _receivedVia,
              decoration: InputDecoration(labelText: l10n.receivedVia),
              isExpanded: true,
              items: businessParkingReceivedViaValues
                  .map(
                    (value) => DropdownMenuItem<String>(
                      value: value,
                      child: Text(businessParkingReceivedViaLabel(l10n, value)),
                    ),
                  )
                  .toList(),
              onChanged: _isMarkingPaid
                  ? null
                  : (value) {
                      if (value == null) return;
                      setState(() => _receivedVia = value);
                    },
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: AsyncActionButton.filled(
                onPressed: _isMarkingPaid ? null : _markPaymentReceived,
                icon: Icons.payments_outlined,
                label: l10n.markPaymentReceived,
              ),
            ),
            const SizedBox(height: 8),
            if (businessParkingAmountPaid(_paymentFields) > 0)
              Text(
                l10n.parkingPaidSoFar(
                  '\$${businessParkingAmountPaid(_paymentFields).toStringAsFixed(2)}',
                ),
                style: TextStyle(fontSize: 12.5, color: Colors.grey.shade700),
              ),
            if (_staffLabel(
              _paymentFields['receivedByStaffId'] ??
                  _paymentFields['directPaymentMarkedByUid'],
            ).isNotEmpty)
              Text(
                '${l10n.parkingReceivedBy}: '
                '${_staffLabel(_paymentFields['receivedByStaffId'] ?? _paymentFields['directPaymentMarkedByUid'])}',
                style: TextStyle(fontSize: 12.5, color: Colors.grey.shade700),
              ),
            // "They have now paid it all" — the plain settlement the card was
            // missing, which staff were having to fake by typing the balance
            // into the part-payment form.
            if (canSettleBusinessParkingBalance(_paymentFields)) ...[
              const SizedBox(height: 12),
              _receivedByPicker(
                l10n: l10n,
                value: _settleReceivedBy,
                fieldKey: 'settle-received-by',
                onChanged: (next) => setState(() => _settleReceivedBy = next),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: AsyncActionButton.filled(
                  key: const ValueKey<String>('parking-mark-fully-paid'),
                  onPressed: _isMarkingPaid ? null : _markFullyPaid,
                  icon: Icons.done_all,
                  label: l10n.parkingMarkFullyPaid(
                    currency.format(businessParkingBalance(_paymentFields)),
                  ),
                ),
              ),
            ],
            if (!_partOpen)
              TextButton.icon(
                onPressed: _isMarkingPaid
                    ? null
                    : () => setState(() => _partOpen = true),
                icon: const Icon(Icons.pie_chart_outline, size: 18),
                label: Text(l10n.parkingRecordPartPayment),
              )
            else
              _buildPartPaymentForm(l10n),
          ],
          // The car left. Last on the card because it is the end of the stay,
          // and it deliberately does not touch the money: a balance the lot is
          // still owed survives the car driving away.
          if (canRecordPayment &&
              canCloseBusinessParkingStay(_paymentFields)) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: AsyncActionButton.outlined(
                key: const ValueKey<String>('parking-close-stay'),
                onPressed: _isMarkingPaid ? null : _closeStay,
                icon: Icons.logout,
                label: l10n.parkingCarLeftToday,
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// What this stay has run up and what has already been asked for.
  ///
  /// Only an open-ended stay accrues, so "Billed through" and "Unbilled" show
  /// only there. On a stay priced for its leave date they could say one thing
  /// and one thing only — "Nothing yet", "0 days" — and sitting under an
  /// amount that is genuinely owed they would read as "nothing is owed".
  Widget _buildAccrualPanel(AppLocalizations l10n, NumberFormat currency) {
    final unbilled = businessParkingUnbilled(_paymentFields);
    final dates = DateFormat.yMMMd(Localizations.localeOf(context).toString());
    final endDate = _paymentFields['parkingEndDate'];
    final paid = businessParkingAmountPaid(_paymentFields);
    final due = businessParkingAmountDue(_paymentFields);

    final String note;
    if (!unbilled.openEnded) {
      note = l10n.parkingAccrualPricedNote;
    } else if (unbilled.amount > 0) {
      note = unbilled.billedThrough != null
          ? l10n.parkingAccrualSinceNote(dates.format(unbilled.billedThrough!))
          : l10n.parkingAccrualFirstBillNote;
    } else {
      note = l10n.parkingAccrualCaughtUpNote;
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 22,
          runSpacing: 12,
          children: [
            _accrualTile(
              l10n.parkingLeaves,
              unbilled.openEnded
                  ? l10n.parkingOpenEnded
                  : dates.format(_asDate(endDate) ?? DateTime.now()),
            ),
            if (unbilled.openEnded) ...[
              _accrualTile(
                l10n.parkingBilledThrough,
                unbilled.billedThrough != null
                    ? dates.format(unbilled.billedThrough!)
                    : l10n.parkingNothingBilledYet,
              ),
              _accrualTile(
                l10n.parkingUnbilled,
                '${l10n.parkingUnbilledDays(unbilled.days)} · '
                '${currency.format(unbilled.amount)}',
              ),
            ],
          ],
        ),
        const SizedBox(height: 10),
        Text(
          note,
          style: TextStyle(
            fontSize: 12.5,
            color: Colors.grey.shade700,
            height: 1.3,
          ),
        ),
        if (paid > 0) ...[
          const SizedBox(height: 6),
          Text(
            // A fixed stay has a total to measure the payment against; an
            // open-ended one does not, because the total is still growing.
            !unbilled.openEnded && due > 0
                ? l10n.parkingPaidSoFarOfTotal(
                    currency.format(paid),
                    currency.format(due),
                    currency.format(due - paid > 0 ? due - paid : 0),
                  )
                : l10n.parkingPaidSoFar(currency.format(paid)),
            style: TextStyle(fontSize: 12.5, color: Colors.grey.shade700),
          ),
        ],
      ],
    );
  }

  Widget _accrualTile(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: TextStyle(fontSize: 11.5, color: Colors.grey.shade600),
        ),
        const SizedBox(height: 3),
        Text(
          value,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
      ],
    );
  }

  DateTime? _asDate(Object? value) {
    if (value is Timestamp) return value.toDate();
    if (value is DateTime) return value;
    if (value is String && value.trim().isNotEmpty) {
      return DateTime.tryParse(value.trim());
    }
    return null;
  }

  /// Who can have taken the money: the business account first (paid straight
  /// to the business), then the team.
  List<DropdownMenuItem<String>> _receivedByItems(AppLocalizations l10n) => [
    DropdownMenuItem<String>(
      value: businessAccountReceiver,
      child: Text(l10n.sbalBusinessAccount),
    ),
    for (final entry in _staffNames.entries)
      DropdownMenuItem<String>(value: entry.key, child: Text(entry.value)),
  ];

  /// The "who took it" picker, asked wherever money is recorded as received.
  Widget _receivedByPicker({
    required AppLocalizations l10n,
    required String value,
    required ValueChanged<String> onChanged,
    required String fieldKey,
  }) {
    return DropdownButtonFormField<String>(
      key: ValueKey<String>('$fieldKey-$value'),
      initialValue: value.isEmpty ? null : value,
      decoration: InputDecoration(labelText: l10n.parkingReceivedBy),
      isExpanded: true,
      items: _receivedByItems(l10n),
      onChanged: _isMarkingPaid
          ? null
          : (next) {
              if (next == null) return;
              onChanged(next);
            },
    );
  }

  Widget _buildPartPaymentForm(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: SegmentedButton<bool>(
                segments: [
                  ButtonSegment<bool>(
                    value: true,
                    label: Text(l10n.parkingDays),
                  ),
                  ButtonSegment<bool>(
                    value: false,
                    label: Text(l10n.parkingAmount),
                  ),
                ],
                selected: {_partByDays},
                onSelectionChanged: _isMarkingPaid
                    ? null
                    : (set) => setState(() => _partByDays = set.first),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        TextField(
          controller: _partValueController,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(
            labelText: _partByDays
                ? l10n.parkingDaysPaid
                : l10n.parkingAmountPaid,
          ),
        ),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(
          key: ValueKey<String>('part-$_partReceivedBy'),
          initialValue: _partReceivedBy.isEmpty ? null : _partReceivedBy,
          decoration: InputDecoration(labelText: l10n.parkingReceivedBy),
          isExpanded: true,
          items: _receivedByItems(l10n),
          onChanged: _isMarkingPaid
              ? null
              : (value) {
                  if (value == null) return;
                  setState(() => _partReceivedBy = value);
                },
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: AsyncActionButton.filled(
                onPressed: _isMarkingPaid ? null : _recordPartPayment,
                icon: Icons.payments_outlined,
                label: l10n.parkingRecordPayment,
              ),
            ),
            const SizedBox(width: 8),
            TextButton(
              onPressed: _isMarkingPaid
                  ? null
                  : () => setState(() {
                      _partOpen = false;
                      _partValueController.clear();
                    }),
              child: Text(l10n.cancel),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildBillingCard(
    AppLocalizations l10n,
    bool canEdit,
    bool isBusinessEntry,
    bool canSetStatus,
  ) {
    // A walk-up uses the console's vocabulary: active, completed, cancelled.
    // `parkedCarStatusOptions` is the customer-booking list - it carries
    // `reserved` and no `cancelled`, so from the phone a lot could never
    // release a space or close out a stay.
    final statusOptions = isBusinessEntry
        ? businessParkingStatusOptionsFor(_statusDraft)
        : parkedCarStatusOptions(_statusDraft);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // A walk-up shows neither of these. The amount is the server's: it
          // reprices the window from the business's own parking rates on every
          // edit, so a cost-per-day field here would offer to contradict what
          // the customer is actually charged. What the entry recorded is shown
          // in the payment card below, as "amount recorded".
          if (!isBusinessEntry) ...[
            _buildEndDateTile(l10n, canEdit),
            const SizedBox(height: 16),
            TextFormField(
              controller: _costPerDayController,
              readOnly: !canEdit,
              decoration: InputDecoration(labelText: l10n.costPerDayCurrency),
              keyboardType: TextInputType.number,
              onChanged: (_) => _calculateTotalCost(),
              validator: (value) {
                if (!canEdit) return null;
                return value == null || value.isEmpty
                    ? 'Please enter cost per day'
                    : null;
              },
            ),
            const SizedBox(height: 16),
          ],
          DropdownButtonFormField<String>(
            key: ValueKey<String>(_statusDraft),
            initialValue: _statusDraft,
            decoration: InputDecoration(labelText: l10n.status),
            items: statusOptions
                .map(
                  (status) => DropdownMenuItem(
                    value: status,
                    child: Text(businessParkingStatusLabel(l10n, status)),
                  ),
                )
                .toList(),
            // On a walk-up this saves itself, the way the console's per-card
            // dropdown does: the parking callables take no status field, so
            // the write is a direct one, and it is deliberately NOT tied to
            // the Save button - a paid record is frozen for editing but its
            // car still has to be able to leave the lot.
            onChanged: isBusinessEntry
                ? (canSetStatus
                      ? (value) {
                          if (value == null || value == _statusDraft) return;
                          unawaited(_updateBusinessParkingStatus(value));
                        }
                      : null)
                : (canEdit
                      ? (value) {
                          if (value != null) {
                            setState(() {
                              _statusDraft = value;
                            });
                          }
                        }
                      : null),
          ),
          if (!isBusinessEntry) ...[
            const SizedBox(height: 24),
            Text(
              l10n.totalDaysLabel(_totalDays > 0 ? _totalDays : '-'),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(
              l10n.totalCostLabel('\$${_totalCost.toStringAsFixed(2)}'),
              style: Theme.of(context).textTheme.headlineSmall,
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildDropdownField({
    required String label,
    required String? value,
    required List<String> items,
    required bool enabled,
    String? Function(String?)? validator,
    ValueChanged<String?>? onChanged,
  }) {
    final effectiveItems = List<String>.from(items);
    if (value != null && !effectiveItems.contains(value)) {
      effectiveItems.insert(0, value);
    }
    final selectedValue = value != null && effectiveItems.contains(value)
        ? value
        : null;
    return DropdownButtonFormField<String>(
      key: ValueKey<String?>(selectedValue),
      initialValue: selectedValue,
      items: effectiveItems
          .map(
            (item) => DropdownMenuItem<String>(value: item, child: Text(item)),
          )
          .toList(),
      onChanged: enabled
          ? (newValue) {
              if (onChanged != null) {
                onChanged(newValue);
              }
            }
          : null,
      validator: validator,
      decoration: InputDecoration(labelText: label),
      isExpanded: true,
    );
  }
}

/// The refusal `updateBusinessParkingEntry` gives a void (or any change to a
/// voided car), in the reader's language; null for one this screen has no
/// words for, so the server's own message is shown.
String? parkingVoidRefusalText(AppLocalizations l10n, String reason) =>
    switch (businessParkingVoidRefusal({'reason': reason})) {
      'car_voided' => l10n.parkingErrCarVoided,
      'car_not_found' => l10n.parkingErrCarNotFound,
      _ => null,
    };

/// The refusal `update_contact` gives, in the reader's language; null for one
/// this screen has no words for (the server's own message is shown).
String? parkingContactRefusalText(AppLocalizations l10n, String reason) =>
    switch (reason) {
      'nothing_to_change' => l10n.parkingNothingChanged,
      'customer_phone_required' => l10n.parkingErrorCustomerPhone,
      'customer_name_required' => l10n.parkingErrorCustomerName,
      'customer_email_invalid' => l10n.parkingErrorCustomerEmail,
      'payment_link_contact_required' => l10n.parkingErrContactPaymentLink,
      'team_car' => l10n.parkingErrContactTeamCar,
      'not_business_entered' => l10n.parkingErrContactNotBusiness,
      'car_voided' => l10n.parkingErrCarVoided,
      _ => null,
    };
