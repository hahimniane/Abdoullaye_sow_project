import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/country_catalog.dart' show localizedCountryNameById;
import '../l10n/app_localizations.dart';
import '../services/invoice_ledger.dart' show invoicePaymentMethods;
import '../services/lot_ledger.dart' show LotStaff;
import '../services/business_price_list.dart' show priceSnapshotWeighs;
import '../services/business_weight_unit.dart';
import '../services/container_manifest.dart'
    show containerShipModeAir, containerShipModeSea;
import '../services/package_proof.dart'
    show PackageProofDraft, validateProofFields;
import '../services/package_price_mode.dart';
import '../services/package_request_service.dart';
import '../services/package_requests.dart';
import '../services/waiting_packages.dart'
    show
        IntakePaymentDraft,
        intakeAmountInput,
        intakePaymentErrors,
        intakePaymentRecord;
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';
import '../widgets/customer_language_tag.dart';
import '../widgets/lot_sheets.dart';
import '../widgets/received_by_options.dart';
import '../widgets/package_request_widgets.dart';
import '../widgets/pieces_editor.dart';
import '../widgets/proof_fields.dart';
import '../widgets/ship_mode_choice.dart';
import '../widgets/waiting_package_fields.dart';
import 'containers_screen.dart' show containerErrorText;
import 'package_payment_sheet.dart' show containerPaymentMethodLabel;

/// Opens the Received sheet for an Expected request; answers what the
/// server made (the line and its code), or null when dismissed.
Future<RequestReceived?> showReceiveRequestSheet(
  BuildContext context, {
  required String businessId,
  required PackageRequest request,
  required PackageRequestService service,
  List<LotStaff> staff = const [],
  bool shipsByAir = false,
  String priceMode = packagePriceModePiece,
  BusinessWeightUnit? weightUnit,
}) => showLotSheet<RequestReceived>(
  context,
  ReceiveRequestSheet(
    businessId: businessId,
    request: request,
    service: service,
    staff: staff,
    shipsByAir: shipsByAir,
    priceMode: priceMode,
    weightUnit: weightUnit,
  ),
);

/// "Received" on an Expected request (§2 Received): the load as it arrived,
/// in phase 1's pieces editor (the counter's) - the request's pieces with
/// their final prices (prefilled from the estimate - it never binds), what
/// each turned out to be, pieces brought on top, pieces that did not come -
/// and the money if some is handed over now. One `receivePackageRequest`
/// makes the waiting line, the same line the counter would; the caller then
/// prints its labels, one per piece.
class ReceiveRequestSheet extends StatefulWidget {
  const ReceiveRequestSheet({
    super.key,
    required this.businessId,
    required this.request,
    required this.service,
    this.staff = const [],
    this.proofController,
    this.weightUnit,
    this.shipsByAir = false,
    this.priceMode = packagePriceModePiece,
  });

  /// How the business prices a package (docs/PACKAGE_ONE_PRICE.md): with
  /// [packagePriceModePackage] the pieces share one price, prefilled from the
  /// request's estimate total.
  final String priceMode;

  /// The business's weight unit; the sheet makes (and owns) its own unless a
  /// test gave one (docs/SHIPPING_SIMPLE_HOME.md K4).
  final BusinessWeightUnit? weightUnit;

  /// `businesses/{id}.shipsByAir` (docs/AIR_PACKAGES.md §7): the sheet
  /// offers "Ships by: Sea · Air" at the top, and the proof section only
  /// for Air. Without it the package ships by sea, with the sea form.
  final bool shipsByAir;

  final String businessId;
  final PackageRequest request;
  final PackageRequestService service;
  final List<LotStaff> staff;

  /// The proof editor's state (docs/AIR_PACKAGES.md §2), when a test hands
  /// one in with fakes for the camera and the upload; the sheet makes (and
  /// owns) its own otherwise.
  final ProofFieldsController? proofController;

  @override
  State<ReceiveRequestSheet> createState() => _ReceiveRequestSheetState();
}

class _ReceiveRequestSheetState extends State<ReceiveRequestSheet> {
  /// The one package price the form opens on (every requested piece's
  /// estimate added up); null when a piece has no estimate.
  late final int? _openingOnePriceCents = packagePriceFromEstimates([
    for (final piece in widget.request.pieces)
      if (!piece.isCar) widget.request.priceOf(piece),
  ]);

  // A collected request's pickup fee is its own field, prefilled from the
  // estimate and inside the total, never in the piece prices (owner
  // decision 2026-10-18); a request brought in has none.
  late final PiecesEditorController _pieces = PiecesEditorController(
    initial: receivePrefillPieces(widget.request),
    limit: requestMaxPieces,
    pickupFeeCents: widget.request.isCollect
        ? receivePrefillPickupFeeCents(widget.request)
        : null,
    priceMode: widget.priceMode,
    // One price for everything opens on the estimate's total (the pieces'
    // estimates added up, never the pickup fee) when every piece has one.
    packagePriceCents: _openingOnePriceCents,
    // A piece the business's list prices by weight asks for its weighed
    // pounds and fills its price from the list (docs/PACKAGE_PRICE_LIST.md).
    priceSnapshots: {
      for (final piece in widget.request.pieces)
        if (!piece.isCar && priceSnapshotWeighs(piece.price))
          piece.id: piece.price!,
    },
  )..addListener(_edited);

  // Every car becomes its own car line (docs/ONE_DOOR.md section 5): staff
  // confirm its VIN (the customer's prefills) and its price.
  late final List<ReceiveCarDraft> _carBase = receiveCarDraftsFrom(
    widget.request,
  );
  late final List<TextEditingController> _carVins = [
    for (final car in _carBase) TextEditingController(text: car.vin),
  ];
  late final List<TextEditingController> _carPrices = [
    for (final car in _carBase) TextEditingController(text: car.price),
  ];

  /// The cars as typed.
  List<ReceiveCarDraft> get _cars => [
    for (var i = 0; i < _carBase.length; i++)
      _carBase[i].copyWith(vin: _carVins[i].text, price: _carPrices[i].text),
  ];

  /// Every piece is a car: nothing but car lines, so no pieces editor.
  bool get _carsOnly =>
      _carBase.isNotEmpty && widget.request.pieces.every((p) => p.isCar);

  /// The total as the payment fields read it ("money received" needs a
  /// price), kept in step with the piece prices.
  final _total = TextEditingController();
  bool _payOnArrival = false;
  bool _moneyReceived = false;
  final _amount = TextEditingController();
  final _note = TextEditingController();
  String _method = 'cash';
  String? _receivedBy;

  Set<String> _errors = {};
  bool _showPieceErrors = false;
  String _banner = '';
  bool _busy = false;

  /// Photos staff take now, what is inside, weight and declared value
  /// (docs/AIR_PACKAGES.md §4.2). Never required here: a received request
  /// is not a counter drop-off, and the request's own photos are copied by
  /// the server ahead of these.
  late final bool _ownsUnits = widget.weightUnit == null;
  late final BusinessWeightUnit _units =
      widget.weightUnit ?? BusinessWeightUnit(businessId: widget.businessId);
  late final ProofFieldsController _proof =
      widget.proofController ??
      ProofFieldsController(businessId: widget.businessId, units: _units);

  bool get _card => widget.request.isCardOrder;

  /// "Ships by": what the customer chose (docs/PACKAGE_PRICE_LIST.md §3),
  /// sea unless Air was.
  late String _shipMode = widget.request.isAirRequest
      ? containerShipModeAir
      : containerShipModeSea;

  /// Offered to a business that ships by air, and to any request that asked
  /// for Air (its business priced an air route).
  bool get _offersShipMode => widget.shipsByAir || widget.request.isAirRequest;
  bool get _air => _offersShipMode && _shipMode == containerShipModeAir;

  @override
  void initState() {
    super.initState();
    _syncTotal();
  }

  @override
  void dispose() {
    _pieces.dispose();
    for (final c in [..._carVins, ..._carPrices]) {
      c.dispose();
    }
    _total.dispose();
    _amount.dispose();
    _note.dispose();
    if (widget.proofController == null) _proof.dispose();
    if (_ownsUnits) _units.dispose();
    super.dispose();
  }

  ReceiveCheck get _check => checkReceive(
    _carsOnly ? const [] : _pieces.draftPieces,
    pickupFeeCents: _pieces.pickupFeeForRequest,
    pickupFeeInvalid: _pieces.pickupFeeInvalid,
    cars: _cars,
  );

  void _syncTotal() {
    final check = _check;
    final total = check.ok ? check.totalCents : null;
    _total.text = total == null ? '' : requestCentsToInput(total);
  }

  // A discount "only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md):
  // once a requested piece is taken off, what came opens at the normal price.
  // Staff may keep the discount; a price they typed is never touched.
  late final int _forAllSaved = requestForAllSavedCents(widget.request);
  bool _keepDiscount = false;

  /// Whether the prices in the form are the normal ones (`partial`), the
  /// basis they were last written on.
  bool _normalBasis = false;

  /// A requested piece (not a car) is no longer in the list.
  bool get _someMissing {
    if (_forAllSaved <= 0 || _carsOnly) return false;
    final kept = _pieces.pieceIds.toSet();
    return widget.request.pieces.any((p) => !p.isCar && !kept.contains(p.id));
  }

  /// Moves the prices the form wrote itself between the estimate's and the
  /// normal ones; one staff typed differently stays as typed.
  void _applyPriceBasis() {
    if (_forAllSaved <= 0) return;
    final want = _someMissing && !_keepDiscount;
    if (want == _normalBasis) return;
    final from = receivePrefillCents(widget.request, partial: _normalBasis);
    final to = receivePrefillCents(widget.request, partial: want);
    // Set first: writing a price calls back into this method.
    _normalBasis = want;
    final kept = _pieces.pieceIds.where((id) => id.isNotEmpty).toList();
    if (_pieces.isPackageMode) {
      int sumOf(Map<String, int?> prices) =>
          kept.fold(0, (sum, id) => sum + (prices[id] ?? 0));
      // Replaced only while it is still a number this form wrote: the price
      // it opened on (for every requested piece), or the kept pieces' sum on
      // the basis it last wrote. One staff typed stays (same rule as the
      // console's Received window).
      final current = _pieces.onePriceCents;
      if (current != null &&
          (current == _openingOnePriceCents || current == sumOf(from))) {
        _pieces.packagePrice.text = requestCentsToInput(sumOf(to));
      }
      return;
    }
    for (final row in _pieces.rows) {
      final before = from[row.id];
      final after = to[row.id];
      if (before == null || after == null || before == after) continue;
      if (row.priceCents != before) continue;
      row.price.text = requestCentsToInput(after);
    }
  }

  void _edited() {
    if (!mounted) return;
    _applyPriceBasis();
    setState(() {
      _syncTotal();
      _errors = {};
      _banner = '';
    });
  }

  IntakePaymentDraft get _payment => IntakePaymentDraft(
    amount: _amount.text,
    method: _method,
    receivedByStaffId: _receivedBy ?? '',
    note: _note.text,
  );

  Future<void> _pickMethod() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.wpkMethod,
      selected: _method,
      options: [
        for (final m in invoicePaymentMethods)
          LotOption(m, containerPaymentMethodLabel(l10n, m)),
      ],
    );
    if (picked == null || !mounted) return;
    setState(() => _method = picked);
  }

  Future<void> _pickReceiver() async {
    final l10n = AppLocalizations.of(context)!;
    final picked = await pickLotOption<String>(
      context,
      title: l10n.lotReceivedBy,
      selected: _receivedBy,
      options: receivedByOptions(l10n, [
        for (final s in widget.staff) LotOption(s.id, s.name),
      ]),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _receivedBy = picked;
      _errors = {..._errors}..remove('received_by_required');
    });
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    if (_busy) return;
    final check = _check;
    final takesMoney = !_card && _moneyReceived && check.totalCents != null;
    final paymentErrors = takesMoney
        ? intakePaymentErrors(
            _payment,
            priceCents: check.totalCents,
            staffIds: [for (final s in widget.staff) s.id],
          )
        : const <String>[];
    // A photo still uploading is not a path yet; the proof fields are checked
    // as the server checks them (one code for the first problem).
    final proof = _air
        ? validateProofFields(_proof.draft)
        : validateProofFields(PackageProofDraft.empty);
    if (_air && _proof.uploading) {
      AppHaptics.refuse();
      setState(() => _banner = l10n.proofPhotoUploading);
      return;
    }
    if (!check.ok || paymentErrors.isNotEmpty || proof.error.isNotEmpty) {
      AppHaptics.refuse();
      setState(() {
        _errors = {
          ...check.reasons,
          ...paymentErrors,
          if (proof.error.isNotEmpty) proof.error,
        };
        _showPieceErrors = check.reasons.isNotEmpty;
        _banner = check.reasons.isEmpty
            ? ''
            : requestReasonText(l10n, check.reasons.first) ??
                  containerErrorText(l10n, check.reasons.first);
      });
      return;
    }
    setState(() {
      _busy = true;
      _banner = '';
      _errors = {};
    });
    try {
      final result = await widget.service.receive(
        receivePayload(
          businessId: widget.businessId,
          requestId: widget.request.id,
          check: check,
          payOnArrival: !_card && _payOnArrival,
          payment: takesMoney ? intakePaymentRecord(_payment) : null,
          // A sea package sends no proof fields: the sea form as it was.
          proof: _air ? proof.fields.toPayload() : const {},
          shipMode: _offersShipMode ? _shipMode : null,
        ),
      );
      if (!mounted) return;
      AppHaptics.commit();
      Navigator.of(context).pop(
        result.alreadyReceived
            ? result
            : result.withPieces(
                check.pieces,
                pickupFeeCents: check.pickupFeeCents,
              ),
      );
    } on RequestFailure catch (failure) {
      if (!mounted) return;
      AppHaptics.refuse();
      setState(() {
        _errors = failure.refusal.reasons.toSet();
        _banner = requestRefusalText(l10n, failure.refusal);
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? _paymentError(AppLocalizations l10n, List<String> codes) {
    for (final c in codes) {
      if (_errors.contains(c)) return containerErrorText(l10n, c);
    }
    return null;
  }

  String? _proofError(AppLocalizations l10n, List<String> codes) {
    for (final c in codes) {
      if (_errors.contains(c)) return proofErrorText(l10n, c);
    }
    return null;
  }

  String? _carVinError(AppLocalizations l10n, int index) {
    if (!_showPieceErrors) return null;
    final cars = _cars;
    final vin = cars[index].cleanVinText;
    if (vin.length < receiveMinVin || vin.length > receiveMaxVin) {
      return l10n.prqErrVinRequired;
    }
    final clash = [
      for (var i = 0; i < cars.length; i++)
        if (i != index && cars[i].cleanVinText == vin) i,
    ];
    return clash.isEmpty ? null : l10n.prqErrVinDuplicate;
  }

  String? _carPriceError(AppLocalizations l10n, int index) {
    if (!_showPieceErrors) return null;
    final cents = _cars[index].priceCents;
    return cents == null || cents <= 0 ? l10n.pcsErrPriceRequired : null;
  }

  /// "The discount was only for everything on the list" and its one button.
  Widget _forAllNote(AppLocalizations l10n) => Container(
    key: const Key('receive-for-all-note'),
    margin: const EdgeInsets.only(bottom: AppSpacing.sm),
    padding: const EdgeInsets.all(AppSpacing.md),
    decoration: BoxDecoration(
      color: AppColors.parchment,
      borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
      border: Border.all(color: AppColors.rule),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          l10n.dfeReceivedTitle,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w800,
            color: AppColors.ink,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          _keepDiscount ? l10n.dfeReceivedKept : l10n.dfeReceivedNormal,
          key: const Key('receive-for-all-state'),
          style: const TextStyle(fontSize: 13, color: AppColors.muted),
        ),
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton(
          key: const Key('receive-keep-discount'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
          ),
          onPressed: _busy
              ? null
              : () {
                  setState(() => _keepDiscount = !_keepDiscount);
                  _applyPriceBasis();
                  _edited();
                },
          child: Text(
            _keepDiscount ? l10n.dfeUseNormalPrice : l10n.dfeKeepDiscount,
          ),
        ),
      ],
    ),
  );

  /// "Cars": each car's VIN (the customer's prefilled) and price; each
  /// becomes a line of its own with its own tracking code.
  List<Widget> _carsSection(AppLocalizations l10n) => [
    Text(
      l10n.odrCarsHeading,
      key: const Key('receive-cars-title'),
      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
    ),
    const SizedBox(height: 2),
    Text(
      l10n.prqReceiveCarsHint,
      style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
    ),
    for (var i = 0; i < _carBase.length; i++) ...[
      const SizedBox(height: AppSpacing.sm),
      Text(
        _carBase[i].name,
        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
      ),
      const SizedBox(height: 6),
      TextField(
        key: Key('receive-car-vin:${_carBase[i].id}'),
        controller: _carVins[i],
        enabled: !_busy,
        maxLength: receiveMaxVin,
        textCapitalization: TextCapitalization.characters,
        inputFormatters: [
          FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]')),
        ],
        onChanged: (_) => _edited(),
        decoration: InputDecoration(
          labelText: l10n.prqReceiveCarVin,
          errorText: _carVinError(l10n, i),
          errorMaxLines: 3,
          counterText: '',
        ),
      ),
      const SizedBox(height: 6),
      TextField(
        key: Key('receive-car-price:${_carBase[i].id}'),
        controller: _carPrices[i],
        enabled: !_busy,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        onChanged: (_) => _edited(),
        decoration: InputDecoration(
          labelText: l10n.prqReceiveCarPrice,
          errorText: _carPriceError(l10n, i),
        ),
      ),
    ],
    const SizedBox(height: AppSpacing.md),
  ];

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final request = widget.request;
    final check = _check;
    return LotSheetShell(
      title: l10n.prqReceiveTitle,
      subtitle: l10n.prqReceiveSubtitle(request.code),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            [
              request.senderName,
              request.receiverName,
              localizedCountryNameById(
                request.destinationCountryId,
                request.destinationCountryName,
                Localizations.localeOf(context),
              ),
            ].where((s) => s.isNotEmpty).join(' → '),
            style: const TextStyle(fontSize: 13, color: AppColors.muted),
          ),
          RequestPickupNote(request: request),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: CustomerLanguageTag(
              language: request.customerLanguage,
              padding: const EdgeInsets.only(top: 6),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          // "Ships by: Sea · Air" (docs/AIR_PACKAGES.md §7).
          if (_offersShipMode) ...[
            ShipModeChoice(
              value: _shipMode,
              enabled: !_busy,
              onChanged: (mode) => setState(() {
                _shipMode = mode;
                _banner = '';
                _errors = {};
              }),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (_carBase.isNotEmpty) ..._carsSection(l10n),
          if (!_carsOnly) ...[
            if (_someMissing) _forAllNote(l10n),
            PiecesEditor(
              controller: _pieces,
              describe: (code) => containerErrorText(l10n, code),
              showErrors: _showPieceErrors,
              enabled: !_busy,
              // A request is always a customer's: every piece is priced
              // (docs/PACKAGE_PRICE_REQUIRED.md).
              requirePrices: true,
              error: _errors.contains('too_many_pieces')
                  ? requestReasonText(l10n, 'too_many_pieces')
                  : null,
            ),
            const SizedBox(height: AppSpacing.sm),
            PiecesTotalLine(controller: _pieces),
            // One price for the whole package says its problem at its own field.
            if (!_pieces.isPackageMode &&
                (check.reasons.contains('price_required') ||
                    check.reasons.contains('package_price_required')))
              Text(
                check.reasons.contains('price_required')
                    ? l10n.pcsErrPriceRequired
                    : l10n.pcsErrPackagePriceRequired,
                key: const Key('receive-price-required'),
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppColors.errorRed,
                ),
              ),
          ],
          const SizedBox(height: AppSpacing.md),
          // Proof on the package (docs/AIR_PACKAGES.md §2): photos staff
          // take now, what is inside, weight and declared value - for a
          // package that flies (§7).
          if (_air) ...[
            ProofFields(
              controller: _proof,
              enabled: !_busy,
              onEdited: () {
                if (_banner.isNotEmpty || _errors.isNotEmpty) {
                  setState(() {
                    _banner = '';
                    _errors = {};
                  });
                }
              },
              photoError: _proofError(l10n, const [
                'photo_invalid',
                'photo_required',
              ]),
              contentsError: _proofError(l10n, const ['contents_invalid']),
              weightError: _proofError(l10n, const [
                'weight_invalid',
                'weight_kg_invalid',
              ]),
              valueError: _proofError(l10n, const ['declared_value_invalid']),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (_card)
            RequestBanner(
              key: const Key('receive-paid-online'),
              text: l10n.prqPaidOnlineNote(
                formatRequestCents(request.paidCents),
              ),
              icon: Icons.credit_card,
              color: AppColors.sage,
            )
          else ...[
            SwitchListTile.adaptive(
              key: const Key('receive-pay-on-arrival'),
              contentPadding: EdgeInsets.zero,
              dense: true,
              value: _payOnArrival,
              onChanged: _busy
                  ? null
                  : (v) => setState(() => _payOnArrival = v),
              title: Text(
                l10n.prqPayOnArrivalSwitch,
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            IntakePaymentFields(
              price: _total,
              received: _moneyReceived,
              onReceived: (on) => setState(() {
                _moneyReceived = on;
                if (on && _amount.text.trim().isEmpty) {
                  _amount.text = intakeAmountInput(check.totalCents);
                }
              }),
              amount: _amount,
              note: _note,
              methodLabel: containerPaymentMethodLabel(l10n, _method),
              onPickMethod: _pickMethod,
              receiverName: receivedByName(
                l10n,
                _receivedBy,
                widget.staff
                        .where((s) => s.id == _receivedBy)
                        .firstOrNull
                        ?.name ??
                    '',
              ),
              onPickReceiver: _pickReceiver,
              enabled: !_busy,
              onEdited: () => setState(() => _errors = {}),
              amountError: _paymentError(l10n, const [
                'amount_required',
                'amount_too_large',
                'payment_exceeds_balance',
              ]),
              methodError: _paymentError(l10n, const [
                'payment_method_invalid',
              ]),
              receiverError: _paymentError(l10n, const [
                'received_by_required',
                'received_by_invalid',
              ]),
            ),
          ],
          if (_banner.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            RequestBanner(
              key: const Key('receive-banner'),
              text: _banner,
              icon: Icons.error_outline,
              color: AppColors.errorRed,
            ),
          ],
        ],
      ),
      footer: RequestPrimaryButton(
        key: const Key('receive-save'),
        label: l10n.prqReceiveAndPrint,
        busyLabel: l10n.prqSaving,
        busy: _busy,
        onTap: _save,
      ),
    );
  }
}
