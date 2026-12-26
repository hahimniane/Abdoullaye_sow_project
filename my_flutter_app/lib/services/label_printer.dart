/// Printing product tags and package labels straight to the shop's Phomemo
/// printer over Bluetooth LE, with no printer app in between: the M221 (tags
/// and small package labels) or the PM-241 (4 x 6 in package labels).
///
/// Three parts, all testable without a radio:
/// - [LabelPrinterSettings]: the chosen printer, label size, density, speed
///   and the X/Y calibration, kept on the phone ([LabelPrinterStore]).
/// - [PrinterTransport] / [PrinterLink]: the Bluetooth seam. The app uses
///   `label_printer_ble.dart`; tests use a fake that records every write.
/// - [LabelPrinterController]: scans, connects (and reconnects), subscribes
///   to the printer's replies BEFORE sending anything (the printer silently
///   drops a job otherwise), sends each label in small chunks, waits for the
///   printer's "done" reply between copies, and keeps a print log the shop
///   owner can copy and send to the developer when something fails.
///
/// The bytes come from `m221_protocol.dart` (M221) or `pm241_protocol.dart`
/// (PM-241, a TSPL printer on the same Bluetooth service): the controller
/// tells them apart by the name the printer advertises ([PrinterModel]).
library;

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'generic_label_printer.dart';
import 'm221_protocol.dart';
import 'package_labels.dart' show PackageLabelSizes, packageSize70x80mm;
import 'pm241_protocol.dart';
import 'tag_labels.dart';

// ---------------------------------------------------------------------------
// Printer models.
// ---------------------------------------------------------------------------

/// The Phomemo printers the app speaks to. Both advertise the same GATT
/// service (ff00, write ff02, notify ff03), so the model comes from the name.
enum PrinterModel {
  /// Tags and small package labels (72 mm head, its own byte protocol).
  m221,

  /// 4 x 6 in package labels (TSPL).
  pm241,

  /// 4 x 6 in package labels on the Phomemo M421: the M221's commands on a
  /// 104 mm head, paced by the printer like a PM-241.
  m421,

  /// BETA: any other 4 x 6 in Bluetooth LE label printer (the same TSPL job
  /// as the PM-241, sent to whatever writable characteristic the printer
  /// has). Never guessed from a name: the shop picks it for a device.
  generic4x6,
}

extension PrinterModelTraits on PrinterModel {
  /// Prints the one fixed 4 x 6 in package label (no product tags, no
  /// size or alignment to tune).
  bool get isFourBySix =>
      this == PrinterModel.pm241 ||
      this == PrinterModel.m421 ||
      this == PrinterModel.generic4x6;

  /// Told by the name the printer advertises, whatever the shop said for
  /// the device before the app knew this printer.
  bool get knownByName =>
      this == PrinterModel.pm241 || this == PrinterModel.m421;
}

/// The model of a printer called [name]: "PM-241Z-BT-0470" is a PM-241,
/// "M421" an M421, anything else (the M221 advertises a serial such as
/// "Q2...") an M221.
PrinterModel printerModelForName(String name) =>
    RegExp(r'PM-?241', caseSensitive: false).hasMatch(name)
    ? PrinterModel.pm241
    : RegExp(r'M-?421', caseSensitive: false).hasMatch(name)
    ? PrinterModel.m421
    : PrinterModel.m221;

/// Whether the app knows [name] as a Phomemo PM-241 or M221 (so there is
/// nothing to ask the shop). Any other name is a printer the shop must say
/// the kind of.
bool printerNameRecognized(String name) {
  final upper = name.trim().toUpperCase();
  return printerModelForName(name).knownByName ||
      upper.startsWith('Q2') ||
      upper.contains('M221') ||
      upper.contains('PHOMEMO');
}

/// The model as the print log writes it.
String printerModelLogName(PrinterModel model) => switch (model) {
  PrinterModel.m221 => 'Phomemo M221',
  PrinterModel.pm241 => 'Phomemo PM-241 (TSPL)',
  PrinterModel.m421 => 'Phomemo M421 (raster, 864-dot rows)',
  PrinterModel.generic4x6 => 'Other 4x6 Bluetooth printer (TSPL, beta)',
};

// ---------------------------------------------------------------------------
// Settings.
// ---------------------------------------------------------------------------

/// Calibration limits, in printer dots (8 dots = 1 mm).
const labelPrinterMinXOffset = -120;
const labelPrinterMaxXOffset = 120;
const labelPrinterMinYOffset = -60;
const labelPrinterMaxYOffset = 120;

/// Where the settings live on the phone.
const labelPrinterSettingsKey = 'labelPrinterSettings.v1';

@immutable
class LabelPrinterSettings {
  const LabelPrinterSettings({
    this.deviceId = '',
    this.deviceName = '',
    this.sizeId = tagSize2x1in,
    this.customWidthMm = 50.8,
    this.customHeightMm = 25.4,
    this.density = m221DefaultDensity,
    this.speed = m221DefaultSpeed,
    this.xOffset = 0,
    this.yOffset = 0,
    this.packageSizeId = packageSize70x80mm,
    this.packageWidthMm = 70,
    this.packageHeightMm = 80,
    this.deviceModels = const {},
  });

  /// The kind of printer the shop said a device is, by Bluetooth id (only
  /// [PrinterModel.generic4x6] and [PrinterModel.m221] are ever chosen this
  /// way, for devices the app does not know by name). Kept when the printer
  /// is forgotten, so choosing it again needs no second answer.
  final Map<String, PrinterModel> deviceModels;

  /// The size package labels print at - its own choice, kept apart from the
  /// shop tag size: one printer, two rolls. Same clamps as a tag.
  final String packageSizeId;
  final double packageWidthMm;
  final double packageHeightMm;

  /// A 4 x 6 in printer always prints the 4 x 6 in label; the M221 prints
  /// the chosen size.
  TagLabelSize get packageSize => model.isFourBySix
      ? PackageLabelSizes.pm241FourBySix
      : PackageLabelSizes.resolve(
          packageSizeId,
          customWidthMm: packageWidthMm,
          customHeightMm: packageHeightMm,
        );

  /// Which printer the chosen device is: what the shop said for this device
  /// when it did, else by the name it advertised. A device that
  /// advertises as a PM-241 is always one.
  PrinterModel get model {
    final byName = printerModelForName(deviceName);
    if (byName.knownByName) return byName;
    return deviceModels[deviceId] ?? byName;
  }

  /// The printer's Bluetooth id ("" = none chosen yet) and the name it
  /// advertised (a serial such as "Q2...").
  final String deviceId;
  final String deviceName;
  final String sizeId;
  final double customWidthMm;
  final double customHeightMm;
  final int density;
  final int speed;
  final int xOffset;
  final int yOffset;

  bool get hasPrinter => deviceId.isNotEmpty;

  TagLabelSize get size => TagLabelSize.resolve(
    sizeId,
    customWidthMm: customWidthMm,
    customHeightMm: customHeightMm,
  );

  LabelPrinterSettings copyWith({
    String? deviceId,
    String? deviceName,
    String? sizeId,
    double? customWidthMm,
    double? customHeightMm,
    int? density,
    int? speed,
    int? xOffset,
    int? yOffset,
    String? packageSizeId,
    double? packageWidthMm,
    double? packageHeightMm,
    Map<String, PrinterModel>? deviceModels,
  }) => LabelPrinterSettings(
    deviceModels: deviceModels ?? this.deviceModels,
    packageSizeId: packageSizeId ?? this.packageSizeId,
    packageWidthMm: clampTagWidthMm(packageWidthMm ?? this.packageWidthMm),
    packageHeightMm: clampTagHeightMm(packageHeightMm ?? this.packageHeightMm),
    deviceId: deviceId ?? this.deviceId,
    deviceName: deviceName ?? this.deviceName,
    sizeId: sizeId ?? this.sizeId,
    customWidthMm: clampTagWidthMm(customWidthMm ?? this.customWidthMm),
    customHeightMm: clampTagHeightMm(customHeightMm ?? this.customHeightMm),
    density: (density ?? this.density).clamp(m221MinDensity, m221MaxDensity),
    speed: (speed ?? this.speed).clamp(m221MinSpeed, m221MaxSpeed),
    xOffset: (xOffset ?? this.xOffset).clamp(
      labelPrinterMinXOffset,
      labelPrinterMaxXOffset,
    ),
    yOffset: (yOffset ?? this.yOffset).clamp(
      labelPrinterMinYOffset,
      labelPrinterMaxYOffset,
    ),
  );

  Map<String, Object?> toJson() => {
    'deviceId': deviceId,
    'deviceName': deviceName,
    'sizeId': sizeId,
    'customWidthMm': customWidthMm,
    'customHeightMm': customHeightMm,
    'density': density,
    'speed': speed,
    'xOffset': xOffset,
    'yOffset': yOffset,
    'packageSizeId': packageSizeId,
    'packageWidthMm': packageWidthMm,
    'packageHeightMm': packageHeightMm,
    if (deviceModels.isNotEmpty)
      'deviceModels': {
        for (final e in deviceModels.entries) e.key: e.value.name,
      },
  };

  /// Tolerant: anything missing or out of range falls back or is clamped,
  /// so a bad saved value never stops a print.
  factory LabelPrinterSettings.fromJson(Map<String, Object?> json) {
    String text(String key) {
      final v = json[key];
      return v is String ? v : '';
    }

    num? number(String key) {
      final v = json[key];
      return v is num ? v : null;
    }

    // Only the two answers the shop can give are read back.
    final models = <String, PrinterModel>{};
    final rawModels = json['deviceModels'];
    if (rawModels is Map) {
      for (final e in rawModels.entries) {
        final key = e.key;
        if (key is! String || key.isEmpty) continue;
        if (e.value == PrinterModel.generic4x6.name) {
          models[key] = PrinterModel.generic4x6;
        } else if (e.value == PrinterModel.m221.name) {
          models[key] = PrinterModel.m221;
        }
      }
    }
    const d = LabelPrinterSettings();
    final size = text('sizeId');
    final packageSize = text('packageSizeId');
    return d.copyWith(
      deviceModels: models,
      packageSizeId: PackageLabelSizes.isKnown(packageSize)
          ? packageSize
          : packageSize70x80mm,
      packageWidthMm: number('packageWidthMm')?.toDouble(),
      packageHeightMm: number('packageHeightMm')?.toDouble(),
      deviceId: text('deviceId'),
      deviceName: text('deviceName'),
      sizeId:
          size == tagSizeCustom || TagLabelSize.presets.any((p) => p.id == size)
          ? size
          : tagSize2x1in,
      customWidthMm: number('customWidthMm')?.toDouble(),
      customHeightMm: number('customHeightMm')?.toDouble(),
      density: number('density')?.round(),
      speed: number('speed')?.round(),
      xOffset: number('xOffset')?.round(),
      yOffset: number('yOffset')?.round(),
    );
  }

  @override
  bool operator ==(Object other) =>
      other is LabelPrinterSettings &&
      jsonEncode(other.toJson()) == jsonEncode(toJson());

  @override
  int get hashCode => jsonEncode(toJson()).hashCode;
}

/// Reads and writes the settings on the phone. A convenience, never a
/// record: no storage just means the defaults.
class LabelPrinterStore {
  const LabelPrinterStore();

  Future<LabelPrinterSettings> load() async {
    try {
      // Never let a stuck storage read keep a screen on its spinner.
      final prefs = await SharedPreferences.getInstance().timeout(
        const Duration(seconds: 3),
      );
      final raw = prefs.getString(labelPrinterSettingsKey);
      if (raw == null || raw.isEmpty) return const LabelPrinterSettings();
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, Object?>) {
        return LabelPrinterSettings.fromJson(decoded);
      }
    } catch (_) {}
    return const LabelPrinterSettings();
  }

  Future<void> save(LabelPrinterSettings settings) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        labelPrinterSettingsKey,
        jsonEncode(settings.toJson()),
      );
    } catch (_) {}
  }
}

// ---------------------------------------------------------------------------
// Failures and the print log.
// ---------------------------------------------------------------------------

/// Why a scan, a connection or a print did not work. Each has its own
/// friendly message on screen; the technical detail goes to the log.
enum PrintFailure {
  bluetoothOff,
  bluetoothUnsupported,
  permissionDenied,
  locationOff,
  noPrinterChosen,
  notFound,
  connectFailed,
  notAPrinter,
  connectionLost,
  noCompletion,
  outOfPaper,
  writeFailed,
  busy,
}

class PrinterException implements Exception {
  const PrinterException(this.failure, [this.detail = '', this.gatt]);

  final PrintFailure failure;
  final String detail;

  /// What the printer's Bluetooth layout looked like, when the failure came
  /// after reading it (for the printer details).
  final PrinterGattInfo? gatt;

  @override
  String toString() =>
      'PrinterException(${failure.name}${detail.isEmpty ? '' : ': $detail'})';
}

class PrintLogEntry {
  const PrintLogEntry(this.at, this.message);

  final DateTime at;
  final String message;

  String get line {
    String two(int v) => v.toString().padLeft(2, '0');
    final ms = at.millisecond.toString().padLeft(3, '0');
    return '${two(at.hour)}:${two(at.minute)}:${two(at.second)}.$ms $message';
  }
}

/// The last [capacity] events of scanning, connecting and printing. It is
/// the remote debugging channel: the owner copies it and pastes it to the
/// developer. It holds technical events only (ids, byte counts, replies in
/// hex) - never tokens, links with secrets, or personal data.
class PrintLog extends ChangeNotifier {
  PrintLog({this.capacity = 60, DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  final int capacity;
  final DateTime Function() _clock;
  final List<PrintLogEntry> _entries = [];

  List<PrintLogEntry> get entries => List.unmodifiable(_entries);

  void add(String message) {
    _entries.add(PrintLogEntry(_clock(), message));
    if (_entries.length > capacity) {
      _entries.removeRange(0, _entries.length - capacity);
    }
    notifyListeners();
  }

  void clear() {
    _entries.clear();
    notifyListeners();
  }

  String text() => _entries.map((e) => e.line).join('\n');
}

// ---------------------------------------------------------------------------
// The Bluetooth seam.
// ---------------------------------------------------------------------------

enum PrinterAdapterState { on, off, unauthorized, unsupported, unknown }

/// A printer seen while scanning.
@immutable
class PrinterDevice {
  const PrinterDevice({
    required this.id,
    required this.name,
    this.rssi = 0,
    this.advertisesPrinterService = false,
    this.serviceUuids = const [],
  });

  final String id;
  final String name;

  /// The service ids the advertisement carried (full form), when the phone
  /// reports them. Only used in the printer details.
  final List<String> serviceUuids;

  /// Signal strength in dBm (closer to 0 is stronger).
  final int rssi;

  /// The advertisement named the printer service (ff00). iPhones often leave
  /// service ids out of what they report, so a printer can be real without
  /// this; it only decides the order of the list, never whether to show it.
  final bool advertisesPrinterService;

  /// Looks like a Phomemo: the serial-style name ("Q2…") or the service.
  bool get looksLikePrinter =>
      advertisesPrinterService ||
      name.toUpperCase().startsWith('Q2') ||
      name.toUpperCase().contains('M221') ||
      name.toUpperCase().contains('PHOMEMO') ||
      printerModelForName(name).knownByName;
}

abstract class PrinterTransport {
  Future<PrinterAdapterState> adapterState();

  /// Devices advertising the printer service, each as it is seen, until
  /// [timeout]. Throws [PrinterException] (Bluetooth off, permission...).
  Stream<PrinterDevice> scan(Duration timeout);

  Future<void> stopScan();

  /// Connects to [deviceId] and finds the write and notify characteristics.
  /// With [generic] (an "other" 4 x 6 printer) the write characteristic is
  /// the first writable one of the common printer services, and a notify
  /// characteristic is optional.
  /// Throws [PrinterException]: `notFound`, `connectFailed`, `notAPrinter`.
  Future<PrinterLink> connect(
    String deviceId, {
    required Duration timeout,
    bool generic = false,
  });
}

abstract class PrinterLink {
  String get deviceId;

  /// The most bytes one write may carry on this connection.
  int get maxWriteLength;

  /// Whether ff02 takes writes without response (faster).
  bool get writeWithoutResponse;

  bool get isConnected;

  /// Fires once when the connection drops.
  Future<void> get disconnected;

  /// Turns on notifications from ff03.
  Future<void> subscribe();

  Stream<List<int>> get notifications;

  Future<void> write(List<int> bytes);

  Future<void> disconnect();

  /// The printer's Bluetooth layout and the choice made (generic printers;
  /// null for the Phomemo models).
  PrinterGattInfo? get gatt;
}

// ---------------------------------------------------------------------------
// The controller.
// ---------------------------------------------------------------------------

enum PrinterStatus { idle, scanning, connecting, connected, printing }

/// What a print run ended with.
@immutable
class PrintOutcome {
  const PrintOutcome({
    required this.printed,
    required this.requested,
    this.failure,
    this.cancelled = false,
  });

  final int printed;
  final int requested;
  final PrintFailure? failure;
  final bool cancelled;

  bool get ok => failure == null && !cancelled && printed == requested;
}

/// A print run that failed, for the developer (owner 12/22: failures were
/// only on the phone, read out by the owner). Technical only: the printer
/// model, why, how far it got, and the log with codes and the names of
/// other nearby devices taken out ([redactPrintReport]).
@immutable
class PrintFailureReport {
  const PrintFailureReport({
    required this.model,
    required this.failure,
    required this.printed,
    required this.requested,
    required this.log,
  });

  final String model;
  final String failure;
  final int printed;
  final int requested;

  /// [LabelPrinterController.logReport], redacted, at most
  /// [printFailureLogLimit] characters.
  final String log;
}

/// Sends a [PrintFailureReport] somewhere. Must not wait or throw for long:
/// it is called as the print run ends.
typedef PrintFailureReporter = void Function(PrintFailureReport report);

/// The most log text one failure report carries.
const printFailureLogLimit = 4000;

/// The log as it may leave the phone: a package or tag code becomes "…",
/// and so does the name of every device the scan found (a phone or earbuds
/// nearby can carry a person's name). The chosen printer stays.
String redactPrintReport(String text) => text
    .replaceAllMapped(RegExp(r'( x (?:package|tag)) \S+'), (m) => '${m[1]} …')
    .replaceAllMapped(RegExp(r'(scan: found )"[^"\n]*"'), (m) => '${m[1]}"…"');

/// At most [limit] characters: the header (above "---") whole, then the
/// END of the log, where the failure is.
String clipPrintReport(String text, [int limit = printFailureLogLimit]) {
  if (text.length <= limit) return text;
  final cut = text.indexOf('\n---\n');
  final head = cut < 0 || cut + 5 > limit ~/ 2
      ? ''
      : text.substring(0, cut + 5);
  final room = limit - head.length - 2;
  return '$head…\n${text.substring(text.length - room)}';
}

typedef PrintPause = Future<void> Function(Duration duration);

Future<void> _realPause(Duration d) =>
    d == Duration.zero ? Future<void>.value() : Future<void>.delayed(d);

class LabelPrinterController extends ChangeNotifier {
  LabelPrinterController({
    required this.transport,
    this.store = const LabelPrinterStore(),
    PrintLog? log,
    this.pause = _realPause,
    this.doneTimeout = m221DoneTimeout,
    this.pm241DoneWait = pm241DoneTimeout,
    this.pm241CreditWait = pm241CreditTimeout,
    this.m421DoneWait = m421DoneTimeout,
    this.m421Settle = m421BetweenLabels,
    this.scanTimeout = const Duration(seconds: 8),
    this.connectTimeout = const Duration(seconds: 15),
    this.writeTimeout = const Duration(seconds: 10),
    this.idleDisconnect = const Duration(seconds: 90),
    this.genericAfterJob = genericAfterJobGap,
    this.notifyWindow = genericNotifyWindow,
    this.onFailure,
    DateTime Function()? clock,
  }) : log = log ?? PrintLog(),
       _clock = clock ?? DateTime.now;

  final PrinterTransport transport;
  final LabelPrinterStore store;
  final PrintLog log;

  /// Told once when a print run ends in a failure (not a cancel, not
  /// "busy"); null sends nothing.
  final PrintFailureReporter? onFailure;
  final PrintPause pause;
  final Duration doneTimeout;

  /// The PM-241's own waits: for `SSSGETPRINTING:DONE` after the last packet,
  /// and for a flow-control credit between packets.
  final Duration pm241DoneWait;
  final Duration pm241CreditWait;
  final Duration m421DoneWait;

  /// The M421's rest between labels ([m421BetweenLabels]).
  final Duration m421Settle;

  /// When the M421 last said "label done", to give it [m421Settle] before
  /// the next label, across print runs too (each box is its own run).
  DateTime? _m421DoneAt;
  final Duration scanTimeout;
  final Duration connectTimeout;
  final Duration writeTimeout;

  /// The connection is let go this long after the last job, so the owner
  /// can still open Print Master (the printer takes one connection).
  final Duration idleDisconnect;

  /// BETA 4 x 6 printers: the wait after the last byte of a label (they give
  /// no "done" signal), and how long their first notifications are kept for
  /// the printer details.
  final Duration genericAfterJob;
  final Duration notifyWindow;
  final DateTime Function() _clock;

  LabelPrinterSettings _settings = const LabelPrinterSettings();
  bool _loaded = false;
  PrinterStatus _status = PrinterStatus.idle;
  final Map<String, PrinterDevice> _found = {};
  PrinterLink? _link;
  StreamSubscription<List<int>>? _notifySub;

  /// The PM-241's flow control for the current connection, and what it said.
  Pm241Flow _flow = Pm241Flow();
  final StreamController<Pm241Event> _flowEvents =
      StreamController<Pm241Event>.broadcast();
  final List<List<int>> _frames = [];
  final StreamController<List<int>> _frameEvents =
      StreamController<List<int>>.broadcast();
  bool _cancel = false;
  int _progressDone = 0;
  int _progressTotal = 0;
  Timer? _idleTimer;
  int? _battery;
  bool _disposed = false;

  /// For the printer details: the first notifications after connecting, the
  /// layout last read, and the last failure.
  final List<List<int>> _notifyFrames = [];
  DateTime? _connectedAt;
  PrinterGattInfo? _lastGatt;
  String _lastError = '';

  LabelPrinterSettings get settings => _settings;
  bool get loaded => _loaded;
  PrinterStatus get status => _status;
  bool get busy =>
      _status != PrinterStatus.idle && _status != PrinterStatus.connected;
  bool get isConnected => _link?.isConnected ?? false;
  bool get cancelRequested => _cancel;

  /// The printer chosen in the settings (the M221 until a PM-241 is).
  PrinterModel get model => _settings.model;
  int get progressDone => _progressDone;
  int get progressTotal => _progressTotal;
  int? get batteryPercent => _battery;

  /// Devices seen in the last scan: likely printers first, then by signal.
  /// Every named device is listed, because the phone may not report the
  /// printer's service id; the printer is confirmed on connect (ff02/ff03).
  List<PrinterDevice> get found {
    final list = _found.values.toList()
      ..sort((a, b) {
        if (a.looksLikePrinter != b.looksLikePrinter) {
          return a.looksLikePrinter ? -1 : 1;
        }
        return b.rssi.compareTo(a.rssi);
      });
    return list;
  }

  void _set(PrinterStatus status) {
    _status = status;
    _notify();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  Future<void> load() async {
    if (_loaded) return;
    _settings = await store.load();
    _loaded = true;
    _notify();
  }

  Future<void> updateSettings(LabelPrinterSettings next) async {
    _settings = next;
    _notify();
    await store.save(next);
  }

  // -- scanning ------------------------------------------------------------

  Future<PrintFailure?> _checkAdapter() async {
    final state = await transport.adapterState();
    switch (state) {
      case PrinterAdapterState.on:
      case PrinterAdapterState.unknown:
        return null;
      case PrinterAdapterState.off:
        log.add('bluetooth: off');
        return PrintFailure.bluetoothOff;
      case PrinterAdapterState.unauthorized:
        log.add('bluetooth: not allowed for this app');
        return PrintFailure.permissionDenied;
      case PrinterAdapterState.unsupported:
        log.add('bluetooth: not available on this device');
        return PrintFailure.bluetoothUnsupported;
    }
  }

  /// Looks for printers for [scanTimeout]. Answers null when the scan ran
  /// (see [found]; it may be empty), else why it could not.
  Future<PrintFailure?> scan() async {
    if (busy) return PrintFailure.busy;
    final adapter = await _checkAdapter();
    if (adapter != null) return adapter;
    _found.clear();
    _set(PrinterStatus.scanning);
    log.add('scan: start (${scanTimeout.inSeconds} s, any device)');
    var unnamed = 0;
    try {
      await for (final device in transport.scan(scanTimeout)) {
        // Nameless advertisements are not offered: nothing to pick by.
        if (device.name.trim().isEmpty) {
          unnamed++;
          continue;
        }
        final known = _found.containsKey(device.id);
        _found[device.id] = device;
        if (!known) {
          log.add(
            'scan: found "${device.name}" ${_shortId(device.id)} '
            'rssi ${device.rssi}'
            '${device.advertisesPrinterService ? ' service ff00' : ''}',
          );
        }
        _notify();
      }
      final likely = _found.values.where((d) => d.looksLikePrinter).length;
      log.add(
        'scan: done, ${_found.length} named device(s), $likely likely '
        'printer(s), $unnamed unnamed skipped',
      );
      return null;
    } on PrinterException catch (e) {
      log.add('scan: failed ${e.failure.name} ${e.detail}');
      return e.failure;
    } catch (e) {
      log.add('scan: failed $e');
      return PrintFailure.notFound;
    } finally {
      _set(isConnected ? PrinterStatus.connected : PrinterStatus.idle);
    }
  }

  /// Remembers [device] as the shop's printer.
  Future<void> choose(PrinterDevice device) async {
    if (_link != null && _link!.deviceId != device.id) {
      await _drop('switching printer');
    }
    _forgetDetails();
    log.add('chosen: "${device.name}" ${_shortId(device.id)}');
    await updateSettings(
      _settings.copyWith(deviceId: device.id, deviceName: device.name),
    );
  }

  /// What was learned about the previous printer is not this one's.
  void _forgetDetails() {
    _lastGatt = null;
    _lastError = '';
    _notifyFrames.clear();
    _connectedAt = null;
  }

  /// Records what kind of printer the shop says the chosen device is
  /// (null forgets the answer). Lets go of a connection made the other way.
  Future<void> setDeviceModel(PrinterModel? model) async {
    final id = _settings.deviceId;
    if (id.isEmpty) return;
    final next = Map<String, PrinterModel>.of(_settings.deviceModels);
    if (model == null) {
      next.remove(id);
    } else {
      next[id] = model;
    }
    if (_link != null) await _drop('printer kind changed');
    _forgetDetails();
    log.add('kind: ${model == null ? 'by name' : printerModelLogName(model)}');
    await updateSettings(_settings.copyWith(deviceModels: next));
  }

  Future<void> forget() async {
    await _drop('printer forgotten');
    _forgetDetails();
    await updateSettings(_settings.copyWith(deviceId: '', deviceName: ''));
    log.add('chosen: none');
  }

  // -- connection ----------------------------------------------------------

  Future<PrinterLink> _ensureLink() async {
    final current = _link;
    if (current != null &&
        current.isConnected &&
        current.deviceId == _settings.deviceId) {
      return current;
    }
    if (!_settings.hasPrinter) {
      throw const PrinterException(PrintFailure.noPrinterChosen);
    }
    final adapter = await _checkAdapter();
    if (adapter != null) throw PrinterException(adapter);
    await _drop('reconnecting');
    _set(PrinterStatus.connecting);
    final id = _settings.deviceId;
    log.add('connect: ${_shortId(id)}');
    PrinterLink link;
    final isGeneric = _settings.model == PrinterModel.generic4x6;
    try {
      link = await transport.connect(
        id,
        timeout: connectTimeout,
        generic: isGeneric,
      );
    } on PrinterException catch (e) {
      log.add('connect: failed ${e.failure.name} ${e.detail}');
      if (e.failure != PrintFailure.notFound &&
          e.failure != PrintFailure.connectFailed) {
        rethrow;
      }
      // The phone may not know the printer yet this session (iOS): look for
      // it, then try once more.
      log.add('connect: scanning for the printer, then retrying');
      var seen = false;
      try {
        await for (final d in transport.scan(scanTimeout)) {
          if (d.id == id) {
            seen = true;
            break;
          }
        }
      } on PrinterException catch (s) {
        log.add('scan: failed ${s.failure.name} ${s.detail}');
        throw PrinterException(s.failure, s.detail);
      } finally {
        await transport.stopScan();
      }
      if (!seen) {
        log.add('connect: printer not seen');
        throw const PrinterException(PrintFailure.notFound);
      }
      link = await transport.connect(
        id,
        timeout: connectTimeout,
        generic: isGeneric,
      );
    }
    _frames.clear();
    _notifyFrames.clear();
    final connectedAt = _connectedAt = _clock();
    _lastGatt = link.gatt ?? _lastGatt;
    final isPm241 = _settings.model == PrinterModel.pm241;
    final isM421 = _settings.model == PrinterModel.m421;
    final flow = _flow = Pm241Flow();
    _notifySub = link.notifications.listen((frame) {
      if (isM421) {
        // Packet credits first; what is left is the printer's own reply
        // (`1A ..`), read like an M221's.
        final rest = _onM421Frame(flow, frame);
        if (rest.isEmpty) return;
        _frames.add(rest);
        _frameEvents.add(rest);
        log.add('reply: ${m221Hex(rest)}');
        return;
      }
      _frames.add(frame);
      _frameEvents.add(frame);
      if (isPm241) {
        _onPm241Frame(flow, frame);
      } else if (isGeneric) {
        log.add('reply: ${m221Hex(frame)}');
        if (_clock().difference(connectedAt) <= notifyWindow) {
          _notifyFrames.add(List<int>.of(frame));
        }
      } else {
        log.add('reply: ${m221Hex(frame)}');
      }
    });
    // The printer ignores everything until notifications are on.
    log.add('subscribe: ff03');
    try {
      await link.subscribe().timeout(writeTimeout);
    } catch (e) {
      log.add('subscribe: failed $e');
      await _notifySub?.cancel();
      _notifySub = null;
      try {
        await link.disconnect();
      } catch (_) {}
      throw PrinterException(PrintFailure.connectFailed, 'subscribe: $e');
    }
    await pause(
      isPm241
          ? pm241AfterSubscribeGap
          : isGeneric
          ? genericAfterConnectGap
          : m221AfterSubscribeGap,
    );
    _link = link;
    final gatt = link.gatt;
    if (isGeneric && gatt != null) {
      log.add('gatt: ${genericTargetLogLine(gatt)}');
    }
    log.add(
      'connected: ${printerModelLogName(_settings.model)}, '
      'write ${link.writeWithoutResponse ? 'without' : 'with'} '
      'response, ${isPm241 || isM421 || isGeneric ? link.maxWriteLength : _chunkSize(link)} '
      'bytes per write',
    );
    unawaited(
      link.disconnected.then((_) {
        if (identical(_link, link)) {
          log.add('connection: lost');
          _notifySub?.cancel();
          _notifySub = null;
          _link = null;
          if (_status == PrinterStatus.connected) _set(PrinterStatus.idle);
        }
      }),
    );
    _set(PrinterStatus.connected);
    return link;
  }

  Future<void> _drop(String why) async {
    _idleTimer?.cancel();
    final link = _link;
    _link = null;
    await _notifySub?.cancel();
    _notifySub = null;
    if (link != null) {
      log.add('disconnect: $why');
      try {
        await link.disconnect();
      } catch (_) {}
    }
    if (_status == PrinterStatus.connected) _set(PrinterStatus.idle);
  }

  /// Lets go of the printer now (so Print Master can connect).
  Future<void> disconnect() => _drop('asked');

  void _scheduleIdleDisconnect() {
    _idleTimer?.cancel();
    if (idleDisconnect == Duration.zero) return;
    _idleTimer = Timer(idleDisconnect, () {
      if (!busy) unawaited(_drop('idle'));
    });
  }

  int _chunkSize(PrinterLink link) {
    final max = link.maxWriteLength;
    if (max <= 0) return 20;
    return max < m221ChunkBytes ? max : m221ChunkBytes;
  }

  Future<void> _send(PrinterLink link, List<int> bytes) async {
    final size = _chunkSize(link);
    for (final chunk in m221Chunks(bytes, size)) {
      if (!link.isConnected) {
        throw const PrinterException(PrintFailure.connectionLost);
      }
      try {
        await link.write(chunk).timeout(writeTimeout);
      } on PrinterException {
        rethrow;
      } catch (e) {
        if (!link.isConnected) {
          throw PrinterException(PrintFailure.connectionLost, '$e');
        }
        throw PrinterException(PrintFailure.writeFailed, '$e');
      }
      await pause(m221ChunkGap);
    }
  }

  // -- M421 ------------------------------------------------------------------

  /// A notification from an M421: its packet credits go to [flow]; the rest
  /// (an M-series reply such as `1A 0F 0C`, or nothing) is handed back.
  List<int> _onM421Frame(Pm241Flow flow, List<int> frame) {
    final events = <Pm241Event>[];
    final read = flow.feedFlowOnly(frame, events);
    for (final event in events) {
      if (event.type != Pm241EventType.credit || event.value != 1) {
        log.add(event.logLine);
      }
      if (!_flowEvents.isClosed) _flowEvents.add(event);
    }
    return read >= frame.length ? const [] : frame.sublist(read);
  }

  /// Sends [bytes] to a printer that paces the sender: one packet per credit.
  Future<int> _sendPaced(
    PrinterLink link,
    Pm241Flow flow,
    List<int> bytes,
  ) async {
    final sender = Pm241Sender(bytes, flow);
    while (!sender.finished) {
      if (!link.isConnected) {
        throw const PrinterException(PrintFailure.connectionLost);
      }
      final packet = sender.next(link.maxWriteLength);
      if (packet == null) {
        await _waitForCredit(flow);
        continue;
      }
      try {
        await link.write(packet).timeout(writeTimeout);
      } on PrinterException {
        rethrow;
      } catch (e) {
        if (!link.isConnected) {
          throw PrinterException(PrintFailure.connectionLost, '$e');
        }
        throw PrinterException(PrintFailure.writeFailed, '$e');
      }
    }
    return sender.packets;
  }

  /// Sends one 4 x 6 in label to an M421: the M221's commands with the
  /// picture placed over the label ([m421Raster]), as ONE raster (the printer feeds
  /// to the next label after every raster), one packet per credit, then
  /// waits for the M-series "label done" frame.
  Future<void> _printOneM421(PrinterLink link, LabelBitmap image) async {
    if (!pm241Fits(image)) {
      throw PrinterException(
        PrintFailure.writeFailed,
        'a ${image.width}x${image.height} picture does not fit '
        '${pm241LabelWidthDots}x$pm241LabelHeightDots',
      );
    }
    final flow = _flow;
    // The printer says its packet size right after notifications are on.
    await _waitForFlow(
      () => flow.maxPacket != null,
      pm241CreditWait < const Duration(seconds: 1)
          ? pm241CreditWait
          : const Duration(seconds: 1),
    );
    final last = _m421DoneAt;
    if (last != null) {
      final wait = m421Settle - _clock().difference(last);
      if (wait > Duration.zero) {
        log.add(
          'wait: ${wait.inMilliseconds} ms for the printer to push the '
          'last label out',
        );
        await pause(wait);
      }
    }
    final raster = m421Raster(image);
    final steps = m221LabelSteps(raster);
    var packets = 0;
    for (final step in steps) {
      if (step.name == 'footer') {
        _frames.clear();
        // Listen before the footer goes out: the reply can be quick.
        final done = _frameEvents.stream
            .firstWhere(m221IsDoneFrame)
            .then((_) => true, onError: (Object _) => false);
        final lost = link.disconnected.then(
          (_) => false,
          onError: (Object _) => false,
        );
        packets += await _sendPaced(link, flow, step.bytes);
        log.add(
          'sent: raster ${raster.widthBytes * 8}x${raster.rows} dots in '
          '$packets packets (up to ${flow.packetSize(link.maxWriteLength)} '
          'bytes each), waiting for the printer',
        );
        final bool finished;
        try {
          finished = await Future.any([done, lost]).timeout(m421DoneWait);
        } on TimeoutException {
          log.add('done: no reply in ${m421DoneWait.inSeconds} s');
          throw const PrinterException(PrintFailure.noCompletion);
        }
        if (!finished) {
          throw const PrinterException(PrintFailure.connectionLost);
        }
        _m421DoneAt = _clock();
        log.add('done: printer finished the label');
        return;
      }
      packets += await _sendPaced(link, flow, step.bytes);
      await pause(step.pauseAfter);
    }
  }

  // -- PM-241 ----------------------------------------------------------------

  /// A notification from a PM-241: flow control and TSPL text replies.
  void _onPm241Frame(Pm241Flow flow, List<int> frame) {
    for (final event in flow.feed(frame)) {
      // One `01 01` per packet would flood the 60-line log: only a credit
      // that is not the usual single one is worth a line.
      if (event.type != Pm241EventType.credit || event.value != 1) {
        log.add(event.logLine);
      }
      if (!_flowEvents.isClosed) _flowEvents.add(event);
    }
  }

  /// Waits until [ready] holds (checked after every reply the printer
  /// sends), at most [limit]; whether it did.
  Future<bool> _waitForFlow(bool Function() ready, Duration limit) async {
    if (ready()) return true;
    final reached = Completer<bool>();
    final sub = _flowEvents.stream.listen(
      (_) {
        if (!reached.isCompleted && ready()) reached.complete(true);
      },
      onDone: () {
        if (!reached.isCompleted) reached.complete(false);
      },
    );
    try {
      return await reached.future.timeout(limit, onTimeout: () => false);
    } finally {
      // Not awaited: a cancelled broadcast subscription has nothing to wait
      // for, and under a fake clock its future would hold the print.
      unawaited(sub.cancel());
    }
  }

  /// Waits until the printer has granted another packet.
  Future<void> _waitForCredit(Pm241Flow flow) async {
    if (!await _waitForFlow(() => flow.credits > 0, pm241CreditWait)) {
      log.add('flow: no credit in ${pm241CreditWait.inMilliseconds} ms');
      throw const PrinterException(
        PrintFailure.writeFailed,
        'the printer granted no flow-control credit',
      );
    }
  }

  /// Sends one label to a PM-241 as TSPL, one packet per credit, and waits
  /// for `SSSGETPRINTING:DONE`.
  Future<void> _printOnePm241(PrinterLink link, LabelBitmap image) async {
    if (!pm241Fits(image)) {
      throw PrinterException(
        PrintFailure.writeFailed,
        'a ${image.width}x${image.height} picture does not fit '
        '${pm241LabelWidthDots}x$pm241LabelHeightDots',
      );
    }
    final flow = _flow;
    // The printer says how big a packet it takes right after notifications
    // are on; until it has, packets stay at the safe 20 bytes. Give it a
    // moment, but never hold a printer that does not say.
    await _waitForFlow(
      () => flow.maxPacket != null,
      pm241CreditWait < const Duration(seconds: 1)
          ? pm241CreditWait
          : const Duration(seconds: 1),
    );
    final job = pm241LabelJob(image);
    final sender = Pm241Sender(job.bytes, flow);
    // Listen before the last packet goes out: the reply can be quick.
    final done = Completer<bool>();
    final doneSub = _flowEvents.stream.listen((event) {
      if (event.type == Pm241EventType.done && !done.isCompleted) {
        done.complete(true);
      }
    });
    unawaited(
      link.disconnected.then(
        (_) {
          if (!done.isCompleted) done.complete(false);
        },
        onError: (Object _) {
          if (!done.isCompleted) done.complete(false);
        },
      ),
    );
    try {
      while (!sender.finished) {
        if (!link.isConnected) {
          throw const PrinterException(PrintFailure.connectionLost);
        }
        final packet = sender.next(link.maxWriteLength);
        if (packet == null) {
          await _waitForCredit(flow);
          continue;
        }
        try {
          await link.write(packet).timeout(writeTimeout);
        } on PrinterException {
          rethrow;
        } catch (e) {
          if (!link.isConnected) {
            throw PrinterException(PrintFailure.connectionLost, '$e');
          }
          throw PrinterException(PrintFailure.writeFailed, '$e');
        }
      }
      log.add(
        'sent: TSPL job ${job.length} bytes in ${sender.packets} packets '
        '(up to ${flow.packetSize(link.maxWriteLength)} bytes each), '
        'bitmap ${image.width}x${image.height} dots, waiting for the printer',
      );
      final bool finished;
      try {
        finished = await done.future.timeout(pm241DoneWait);
      } on TimeoutException {
        log.add('done: no reply in ${pm241DoneWait.inSeconds} s');
        throw const PrinterException(PrintFailure.noCompletion);
      }
      if (!finished) throw const PrinterException(PrintFailure.connectionLost);
      log.add('done: printer finished the label');
    } finally {
      unawaited(doneSub.cancel());
    }
  }

  // -- Other 4 x 6 printers (beta) -------------------------------------------

  /// Sends one label to an "other" 4 x 6 printer: the PM-241's TSPL job in
  /// chunks of the link's size, no flow control. These printers give no
  /// known "done" signal, so the label counts as printed when every chunk
  /// was accepted and [genericAfterJob] has passed.
  Future<void> _printOneGeneric(PrinterLink link, LabelBitmap image) async {
    if (!pm241Fits(image)) {
      throw PrinterException(
        PrintFailure.writeFailed,
        'a ${image.width}x${image.height} picture does not fit '
        '${pm241LabelWidthDots}x$pm241LabelHeightDots',
      );
    }
    final job = pm241LabelJob(image);
    final size = link.maxWriteLength < 1
        ? genericUnknownMtuChunk
        : link.maxWriteLength;
    var packets = 0;
    for (final chunk in m221Chunks(job.bytes, size)) {
      if (!link.isConnected) {
        throw const PrinterException(PrintFailure.connectionLost);
      }
      try {
        await link.write(chunk).timeout(writeTimeout);
      } on PrinterException {
        rethrow;
      } catch (e) {
        if (!link.isConnected) {
          throw PrinterException(PrintFailure.connectionLost, '$e');
        }
        throw PrinterException(PrintFailure.writeFailed, '$e');
      }
      packets++;
      await pause(genericChunkGap);
    }
    log.add(
      'sent: TSPL job ${job.length} bytes in $packets packets '
      '(up to $size bytes each), bitmap ${image.width}x${image.height} dots',
    );
    // No "done" signal to wait for: give the printer the time to take it.
    await pause(genericAfterJob);
    log.add('done: job sent (this printer does not confirm)');
  }

  /// Sends one label and waits for the printer's done reply.
  Future<void> _printOne(PrinterLink link, PackedRaster raster) async {
    final steps = m221LabelSteps(
      raster,
      density: _settings.density,
      speed: _settings.speed,
    );
    for (final step in steps) {
      if (step.name == 'footer') {
        _frames.clear();
        // Listen before the footer goes out: the reply can be quick.
        final done = _frameEvents.stream
            .firstWhere(m221IsDoneFrame)
            .then((_) => true, onError: (Object _) => false);
        final lost = link.disconnected.then(
          (_) => false,
          onError: (Object _) => false,
        );
        await _send(link, step.bytes);
        log.add('sent: footer, waiting for the printer');
        final bool finished;
        try {
          finished = await Future.any([done, lost]).timeout(doneTimeout);
        } on TimeoutException {
          log.add('done: no reply in ${doneTimeout.inSeconds} s');
          throw const PrinterException(PrintFailure.noCompletion);
        }
        if (!finished) {
          throw const PrinterException(PrintFailure.connectionLost);
        }
        log.add('done: printer finished the label');
        return;
      }
      await _send(link, step.bytes);
      if (step.name == 'raster') {
        log.add('sent: raster ${raster.rows} rows, ${step.bytes.length} bytes');
      } else {
        log.add('sent: ${step.name} ${m221Hex(step.bytes)}');
      }
      await pause(step.pauseAfter);
    }
  }

  /// Asks the printer whether it has labels after a label did not finish.
  /// The reply format is unverified on an M221, so this only refines the
  /// message; it never refuses a job.
  Future<PrintFailure> _explainNoCompletion(PrinterLink link) async {
    try {
      _frames.clear();
      await _send(link, m221QueryPaper);
      await pause(const Duration(milliseconds: 700));
      if (_frames.any(m221SaysOutOfPaper)) {
        log.add('status: printer says no labels loaded');
        return PrintFailure.outOfPaper;
      }
    } catch (_) {}
    return PrintFailure.noCompletion;
  }

  /// Battery, paper and cover replies, raw, into the log (for the
  /// developer); answers the battery percent when it can be read.
  Future<PrintFailure?> checkStatus() async {
    if (busy) return PrintFailure.busy;
    if (model.isFourBySix) {
      // The battery, paper and cover queries are M221 bytes.
      log.add('status: not available on this printer');
      return null;
    }
    try {
      final link = await _ensureLink();
      for (final (name, query) in [
        ('battery', m221QueryBattery),
        ('paper', m221QueryPaper),
        ('cover', m221QueryCover),
      ]) {
        _frames.clear();
        await _send(link, query);
        await pause(const Duration(milliseconds: 700));
        log.add(
          'status $name: '
          '${_frames.isEmpty ? 'no reply' : _frames.map(m221Hex).join(' | ')}',
        );
        if (name == 'battery') {
          for (final f in _frames) {
            final pct = m221BatteryPercent(f);
            if (pct != null) _battery = pct;
          }
        }
      }
      _notify();
      _scheduleIdleDisconnect();
      return null;
    } on PrinterException catch (e) {
      log.add('status: failed ${e.failure.name} ${e.detail}');
      return e.failure;
    } finally {
      if (_status == PrinterStatus.connecting) {
        _set(isConnected ? PrinterStatus.connected : PrinterStatus.idle);
      }
    }
  }

  /// Stops a print run after the label being printed now (a label cut off
  /// half-way would leave the printer waiting for the rest).
  void requestCancel() {
    if (_status != PrinterStatus.printing &&
        _status != PrinterStatus.connecting) {
      return;
    }
    _cancel = true;
    log.add('cancel: asked, stopping after this label');
    _notify();
  }

  /// Prints [copies] of [image] (one label's picture in printer dots), one
  /// at a time, waiting for the printer between copies. [onProgress] gets
  /// (printed, total) after each label. Reconnects once if the connection
  /// drops between labels.
  Future<PrintOutcome> printLabels({
    required LabelBitmap image,
    int copies = 1,
    String what = 'label',
  }) async {
    if (busy) {
      return PrintOutcome(
        printed: 0,
        requested: copies,
        failure: PrintFailure.busy,
      );
    }
    _idleTimer?.cancel();
    _cancel = false;
    _progressDone = 0;
    _progressTotal = copies;
    final isPm241 = model == PrinterModel.pm241;
    final isM421 = model == PrinterModel.m421;
    final isGeneric = model == PrinterModel.generic4x6;
    final raster = isPm241 || isM421 || isGeneric
        ? null
        : packRaster(image, _settings.xOffset, _settings.yOffset);
    log.add('model: ${printerModelLogName(model)}');
    if (isM421) {
      log.add(
        'print: $copies x $what ${image.width}x${image.height} dots, '
        'at dot $m421PictureX of $m421HeadDots, one raster per label',
      );
    } else if (isPm241 || isGeneric) {
      log.add(
        'print: $copies x $what ${image.width}x${image.height} dots, '
        'TSPL 100x150 mm, density 10, speed 4',
      );
    } else {
      log.add(
        'print: $copies x $what ${image.width}x${image.height} dots, '
        'x ${_settings.xOffset} y ${_settings.yOffset}, '
        'density ${_settings.density} (byte ${m221DensityByte(_settings.density)}), '
        'speed ${_settings.speed}',
      );
    }
    _set(PrinterStatus.printing);
    var printed = 0;
    var retried = false;
    try {
      while (printed < copies) {
        if (_cancel) {
          log.add('print: cancelled after $printed of $copies');
          return PrintOutcome(
            printed: printed,
            requested: copies,
            cancelled: true,
          );
        }
        _set(PrinterStatus.connecting);
        final link = await _ensureLink();
        _set(PrinterStatus.printing);
        try {
          log.add('print: label ${printed + 1} of $copies');
          if (isGeneric) {
            await _printOneGeneric(link, image);
          } else if (isM421) {
            await _printOneM421(link, image);
          } else if (raster == null) {
            await _printOnePm241(link, image);
          } else {
            await _printOne(link, raster);
          }
        } on PrinterException catch (e) {
          if (e.failure == PrintFailure.noCompletion) {
            throw PrinterException(
              raster == null
                  ? PrintFailure.noCompletion
                  : await _explainNoCompletion(link),
            );
          }
          if (e.failure == PrintFailure.connectionLost && !retried) {
            retried = true;
            log.add('print: connection lost, reconnecting once');
            await _drop('lost during a label');
            continue;
          }
          rethrow;
        }
        printed++;
        _progressDone = printed;
        _notify();
      }
      log.add('print: finished $printed of $copies');
      _lastError = '';
      return PrintOutcome(printed: printed, requested: copies);
    } on PrinterException catch (e) {
      log.add('print: failed ${e.failure.name} ${e.detail}');
      _lastError = _failureText(e);
      _lastGatt = e.gatt ?? _lastGatt;
      return _failed(
        PrintOutcome(printed: printed, requested: copies, failure: e.failure),
      );
    } catch (e) {
      log.add('print: failed $e');
      _lastError = '$e';
      return _failed(
        PrintOutcome(
          printed: printed,
          requested: copies,
          failure: PrintFailure.writeFailed,
        ),
      );
    } finally {
      _cancel = false;
      _set(isConnected ? PrinterStatus.connected : PrinterStatus.idle);
      if (isConnected) _scheduleIdleDisconnect();
    }
  }

  /// Sends the failed run's log to [onFailure], once; never lets the report
  /// change or hold up what the print sheet shows.
  PrintOutcome _failed(PrintOutcome outcome) {
    final report = onFailure;
    if (report == null) return outcome;
    try {
      report(
        PrintFailureReport(
          model: printerModelLogName(model),
          failure: outcome.failure?.name ?? '',
          printed: outcome.printed,
          requested: outcome.requested,
          log: clipPrintReport(redactPrintReport(logReport())),
        ),
      );
    } catch (e) {
      log.add('report: failed $e');
    }
    return outcome;
  }

  String _failureText(PrinterException e) =>
      e.detail.isEmpty ? e.failure.name : '${e.failure.name}: ${e.detail}';

  /// BETA 4 x 6 printers: connects (when not connected), reads the
  /// printer's Bluetooth layout, listens for [notifyWindow] after the
  /// connection and answers the details a shop can send us. Never throws:
  /// whatever could not be read is simply missing, with the reason in
  /// [PrinterDiagnostics.error]. Holds no customer data.
  Future<PrinterDiagnostics> collectDiagnostics({
    required String platform,
    required String appVersion,
  }) async {
    var error = '';
    if (busy) {
      error = 'the printer was busy';
    } else if (!_settings.hasPrinter) {
      error = PrintFailure.noPrinterChosen.name;
    } else {
      try {
        final link = await _ensureLink();
        _lastGatt = link.gatt ?? _lastGatt;
        final at = _connectedAt;
        if (at != null) {
          final left = notifyWindow - _clock().difference(at);
          if (left > Duration.zero) await pause(left);
        }
        _scheduleIdleDisconnect();
      } on PrinterException catch (e) {
        error = _failureText(e);
        _lastGatt = e.gatt ?? _lastGatt;
        log.add('details: failed $error');
      } catch (e) {
        error = '$e';
        log.add('details: failed $e');
      } finally {
        if (_status == PrinterStatus.connecting) {
          _set(isConnected ? PrinterStatus.connected : PrinterStatus.idle);
        }
      }
    }
    return PrinterDiagnostics(
      deviceName: _settings.deviceName,
      platform: platform,
      appVersion: appVersion,
      advertisedServiceUuids: _found[_settings.deviceId]?.serviceUuids ?? [],
      gatt: _lastGatt,
      notifyFrames: List.of(_notifyFrames),
      error: error.isNotEmpty ? error : _lastError,
    );
  }

  /// The log with a short header (the settings that shaped the job), ready
  /// to paste to the developer.
  String logReport({String app = ''}) {
    final s = _settings;
    final size = s.size;
    return [
      'Laawol label printer log${app.isEmpty ? '' : ' ($app)'}',
      'printer: ${s.hasPrinter ? '"${s.deviceName}" ${_shortId(s.deviceId)}' : 'none'}',
      'model: ${printerModelLogName(s.model)}',
      'label: ${size.id} ${size.mmText} = ${size.widthDots}x${size.heightDots} dots',
      'package label: ${s.packageSize.id} ${s.packageSize.mmText} = '
          '${s.packageSize.widthDots}x${s.packageSize.heightDots} dots',
      'density ${s.density}, speed ${s.speed}, x ${s.xOffset}, y ${s.yOffset}',
      if (_battery != null) 'battery: $_battery%',
      '---',
      log.text(),
    ].join('\n');
  }

  @override
  void dispose() {
    _disposed = true;
    _idleTimer?.cancel();
    unawaited(_notifySub?.cancel());
    final link = _link;
    _link = null;
    if (link != null) unawaited(link.disconnect().catchError((_) {}));
    unawaited(_frameEvents.close());
    unawaited(_flowEvents.close());
    super.dispose();
  }
}

/// A Bluetooth id shortened for the log (enough to tell two apart).
String _shortId(String id) =>
    id.length <= 8 ? id : '…${id.substring(id.length - 8)}';
