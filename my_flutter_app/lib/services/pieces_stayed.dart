/// Boxes that stayed (docs/PIECES_STAYED.md): on a container still loading
/// or already shipped, staff tick the boxes of a package that are still at
/// the shop, by the number on their label ("3 of 7"). The server
/// (`assignContainerLines`, action `pieces_stayed`) moves them back to
/// Waiting as a part of the same package; the labels already on them keep
/// working, and on a shipped container the sender and receiver get a
/// corrected WhatsApp.
///
/// The pure half, the same rules as functions `pieces_stayed.js` and web
/// `lib/pieces-stayed.ts`. The screen is glue over these.
library;

import 'dart:math';

import '../utils/callable_data.dart';
import 'container_manifest.dart';
import 'line_pieces.dart' show pieceLabelName;

/// The callable it rides on (no new export) and its action.
const piecesStayedCallable = 'assignContainerLines';
const piecesStayedAction = 'pieces_stayed';

/// Container states where boxes can be marked as stayed.
const stayedContainerStatuses = ['loading', 'shipped'];

/// A line's label box numbers and the total they are "of".
class PieceNumbering {
  const PieceNumbering(this.numbers, this.of, {this.kept = false});

  final List<int> numbers;
  final int of;

  /// The line remembers numbers from a split (else 1..n of n).
  final bool kept;
}

/// The box number of each piece of [line], as its labels print them.
PieceNumbering pieceNumberingOf(ContainerLine line) {
  final count = line.allPieces.length;
  final raw = line.pieceNumbers;
  final of = line.pieceNumbersOf;
  final usable =
      count > 0 &&
      of > 0 &&
      raw.length == count &&
      raw.every((n) => n > 0 && n <= of) &&
      raw.toSet().length == raw.length;
  if (usable) return PieceNumbering(List.unmodifiable(raw), of, kept: true);
  return PieceNumbering([for (var i = 1; i <= count; i++) i], count);
}

/// Whether [line] on a container in [status] can have boxes marked stayed:
/// not a car, at least 2 pieces, the container loading or shipped.
bool canMarkStayed(ContainerLine line, String status) =>
    line.kind != containerLineKindCar &&
    line.allPieces.length >= 2 &&
    stayedContainerStatuses.contains(status.isEmpty ? 'loading' : status);

/// One box to tick: its label number and what it is.
class StayedChoice {
  const StayedChoice(this.number, this.name);
  final int number;
  final String name;
}

List<StayedChoice> stayedChoices(ContainerLine line) {
  final numbering = pieceNumberingOf(line);
  return [
    for (var i = 0; i < line.allPieces.length; i++)
      StayedChoice(
        numbering.numbers[i],
        pieceLabelName(line.allPieces[i].toMap()),
      ),
  ];
}

/// Why the ticked boxes cannot be saved: 'none' (nothing ticked), 'all'
/// (every box ticked - take the package off instead), or null.
String? stayedSelectionProblem(List<int> ticked, int total) {
  if (ticked.isEmpty) return 'none';
  if (ticked.length >= total) return 'all';
  return null;
}

/// "1–2, 4, 6–7": runs of three or more as a range.
String numbersText(Iterable<int> numbers) {
  final list = numbers.where((n) => n > 0).toSet().toList()..sort();
  final out = <String>[];
  for (var i = 0; i < list.length;) {
    var j = i;
    while (j + 1 < list.length && list[j + 1] == list[j] + 1) {
      j++;
    }
    if (j - i >= 2) {
      out.add('${list[i]}–${list[j]}');
    } else {
      for (var k = i; k <= j; k++) {
        out.add('${list[k]}');
      }
    }
    i = j + 1;
  }
  return out.join(', ');
}

/// What a line's box-number note says, or null when it has none: on the
/// line that left, its boxes and the ones that stayed; on a part, which
/// boxes it holds.
class StayedNote {
  const StayedNote({required this.boxes, required this.of, this.stayed = ''});

  /// "1, 2, 4, 6, 7".
  final String boxes;
  final int of;

  /// "3, 5" on the line that left; '' on the part that stayed.
  final String stayed;
}

StayedNote? stayedNoteOf(ContainerLine line) {
  final numbering = pieceNumberingOf(line);
  if (!numbering.kept) return null;
  final stayed = line.piecesStayedNumbers.where(
    (n) => !numbering.numbers.contains(n),
  );
  return StayedNote(
    boxes: numbersText(numbering.numbers),
    of: numbering.of,
    stayed: numbersText(stayed),
  );
}

/// A fresh request id: a retried save after a lost answer is the same
/// request, and the server answers with the same part.
String newStayedRequestId([Random? random]) {
  const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  final r = random ?? Random.secure();
  return 'stay_${List.generate(20, (_) => alphabet[r.nextInt(alphabet.length)]).join()}';
}

Map<String, Object?> piecesStayedRequest({
  required String businessId,
  required String containerId,
  required String lineId,
  required List<int> pieceNumbers,
  required String requestId,
}) => {
  'businessId': businessId,
  'containerId': containerId,
  'action': piecesStayedAction,
  'lineId': lineId,
  'pieceNumbers': [...pieceNumbers]..sort(),
  'requestId': requestId,
};

/// What the server answered: the waiting part's code, and whether the
/// sender and receiver were told.
class PiecesStayedAnswer {
  const PiecesStayedAnswer({this.partCode = '', this.messaged = false});

  factory PiecesStayedAnswer.fromCallable(Object? data) {
    final m = callableMap(data);
    final part = callableMap(m['part']);
    return PiecesStayedAnswer(
      partCode: callableString(part['trackingCode']).toUpperCase(),
      messaged: callableBool(m['messaged']),
    );
  }

  final String partCode;
  final bool messaged;
}

/// Lines scanned in part on a loading container: "1 of 2 scanned" before
/// Mark shipped. Only lines that were scanned at all and can be split.
List<ContainerLine> partlyScannedLines(
  Iterable<ContainerLine> lines,
  String status,
) => [
  for (final line in lines)
    if (canMarkStayed(line, status) &&
        line.loadScannedPieces > 0 &&
        line.loadScannedPieces < line.allPieces.length)
      line,
];
