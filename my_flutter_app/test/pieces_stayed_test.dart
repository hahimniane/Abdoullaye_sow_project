// Boxes that stayed (docs/PIECES_STAYED.md): the app's rules match the
// server's pieces_stayed.js and the console's lib/pieces-stayed.ts.
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/container_manifest.dart';
import 'package:my_flutter_app/services/pieces_stayed.dart';

ContainerLine _line({
  int boxes = 7,
  String kind = 'other',
  List<int>? numbers,
  int? of,
  List<int>? stayed,
  int scanned = 0,
}) => ContainerLine.fromMap('l1', {
  'businessId': 'b1',
  'containerId': 'c1',
  'containerStatus': 'shipped',
  'kind': kind,
  'ownerKind': 'customer',
  if (kind != 'car')
    'pieces': [
      for (var i = 0; i < boxes; i++)
        {'id': 'p$i', 'kind': 'box', 'description': 'Clothes'},
    ],
  if (kind == 'car') 'vinNumber': '1HGCM82633A004352',
  'pieceNumbers': ?numbers,
  'pieceNumbersOf': ?of,
  'piecesStayedNumbers': ?stayed,
  'loadScannedPieces': scanned,
});

void main() {
  test('a line never split by box is numbered 1..n of n', () {
    final n = pieceNumberingOf(_line(boxes: 3));
    expect(n.numbers, [1, 2, 3]);
    expect(n.of, 3);
    expect(n.kept, isFalse);
    expect(stayedNoteOf(_line(boxes: 3)), isNull);
  });

  test('kept numbers are read back, and the note names what stayed', () {
    final left = _line(
      boxes: 5,
      numbers: [1, 2, 4, 6, 7],
      of: 7,
      stayed: [3, 5],
    );
    final n = pieceNumberingOf(left);
    expect(n.numbers, [1, 2, 4, 6, 7]);
    expect(n.of, 7);
    expect(n.kept, isTrue);
    final note = stayedNoteOf(left)!;
    expect(note.boxes, '1, 2, 4, 6, 7');
    expect(note.stayed, '3, 5');

    final part = _line(boxes: 2, numbers: [3, 5], of: 7);
    expect(stayedNoteOf(part)!.boxes, '3, 5');
    expect(stayedNoteOf(part)!.stayed, '');
  });

  test('broken stored numbers fall back to 1..n', () {
    expect(
      pieceNumberingOf(_line(boxes: 3, numbers: [1, 2], of: 7)).kept,
      isFalse,
    );
    expect(
      pieceNumberingOf(_line(boxes: 2, numbers: [3, 9], of: 7)).kept,
      isFalse,
    );
    expect(
      pieceNumberingOf(_line(boxes: 2, numbers: [3, 3], of: 7)).kept,
      isFalse,
    );
  });

  test('who gets the button', () {
    expect(canMarkStayed(_line(), 'loading'), isTrue);
    expect(canMarkStayed(_line(), 'shipped'), isTrue);
    expect(canMarkStayed(_line(), 'arrived'), isFalse);
    expect(canMarkStayed(_line(boxes: 1), 'loading'), isFalse);
    expect(canMarkStayed(_line(kind: 'car'), 'loading'), isFalse);
  });

  test('choices carry the label number and the name', () {
    final c = stayedChoices(_line(boxes: 2, numbers: [3, 5], of: 7));
    expect(c.map((x) => x.number), [3, 5]);
    expect(c.first.name, 'Clothes');
  });

  test('selection problems', () {
    expect(stayedSelectionProblem([], 7), 'none');
    expect(stayedSelectionProblem([1, 2, 3, 4, 5, 6, 7], 7), 'all');
    expect(stayedSelectionProblem([3, 5], 7), isNull);
  });

  test('numbers text uses ranges for runs of three', () {
    expect(numbersText([7, 1, 2, 4, 6]), '1, 2, 4, 6, 7');
    expect(numbersText([1, 2, 3, 5]), '1–3, 5');
  });

  test('the request and the answer', () {
    final id = newStayedRequestId();
    expect(RegExp(r'^[A-Za-z0-9_-]{8,64}$').hasMatch(id), isTrue);
    expect(
      piecesStayedRequest(
        businessId: 'b1',
        containerId: 'c1',
        lineId: 'l1',
        pieceNumbers: [5, 3],
        requestId: id,
      ),
      {
        'businessId': 'b1',
        'containerId': 'c1',
        'action': 'pieces_stayed',
        'lineId': 'l1',
        'pieceNumbers': [3, 5],
        'requestId': id,
      },
    );
    final answer = PiecesStayedAnswer.fromCallable({
      'success': true,
      'messaged': true,
      'part': {'lineId': 'p', 'trackingCode': 'cl-cx3q58-2', 'pieceCount': 2},
    });
    expect(answer.partCode, 'CL-CX3Q58-2');
    expect(answer.messaged, isTrue);
  });

  test('Mark shipped names packages scanned in part only', () {
    final lines = [
      _line(boxes: 2, scanned: 1),
      _line(boxes: 2, scanned: 2),
      _line(boxes: 2, scanned: 0),
    ];
    expect(partlyScannedLines(lines, 'loading').length, 1);
  });
}
