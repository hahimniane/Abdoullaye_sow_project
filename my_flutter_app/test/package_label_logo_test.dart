// The business's label logo (docs/LABEL_LOGO.md) on labels printed from
// the app: a band across the top, the QR and text below it.
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/package_label_bitmap.dart';
import 'package:my_flutter_app/services/package_labels.dart';

const _logo =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAKCAAAAADj8UOMAAAADklEQVR4nGNgGAWDEwAAAZoAAR2CVqgAAAAASUVORK5CYII=';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final label = PackageLabel.fromMap({
    'code': 'CL-K7M4P2',
    'what': 'Clothes',
    'receiver': 'Company B Receiver',
    'sender': 'Company A Sender',
    'packageNumber': 3,
    'packageCount': 7,
  });

  test('the answer carries the logo; odd values print plain', () {
    final set = PackageLabelSet.fromResponse({
      'labels': [
        {'code': 'CL-K7M4P2'},
      ],
      'labelLogo': _logo,
    });
    expect(set.logoBytes, isNotNull);
    expect(packageLabelLogoBytes(''), isNull);
    expect(packageLabelLogoBytes('data:image/jpeg;base64,AAAA'), isNull);
    expect(packageLabelLogoBytes('data:image/png;base64,%%%'), isNull);
    expect(
      packageLabelLogoBytes(
        'data:image/png;base64,QUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB',
      ),
      isNull,
    );
  });

  test('the logo band pushes the QR down; no logo, no band', () {
    final plain = layoutPackageLabel(label, size: PackageLabelSizes.fourBySix);
    final withLogo = layoutPackageLabel(
      label,
      size: PackageLabelSizes.fourBySix,
      logo: packageLabelLogoBytes(_logo),
    );
    expect(plain.logo, isNull);
    expect(plain.logoHeight, 0);
    expect(withLogo.logoHeight, greaterThan(0));
    expect(withLogo.qrTop, greaterThan(withLogo.logoTop + withLogo.logoHeight));
    // Everything still fits on the label.
    for (final t in withLogo.texts) {
      expect(
        t.top + t.height,
        lessThanOrEqualTo(PackageLabelSizes.fourBySix.heightMm + 0.01),
      );
    }
    expect(withLogo.part(PackageLabelPart.code)!.text, 'CL-K7M4P2 · 3 of 7');
  });

  test('the label printer picture has the logo in its band', () async {
    final size = PackageLabelSizes.seventyByEighty;
    final layout = layoutPackageLabel(
      label,
      size: size,
      logo: packageLabelLogoBytes(_logo),
    );
    final image = await renderPackageLabelBitmap(layout);
    const dots = 8;
    final cy = ((layout.logoTop + layout.logoHeight / 2) * dots).round();
    final cx = image.width ~/ 2;
    expect(
      image.pixels[cy * image.width + cx],
      1,
      reason: 'logo centre is black',
    );
    // The QR still starts below the band.
    expect(layout.qrTop * dots, greaterThan(cy));
  });

  test('the PDF builds with a logo', () async {
    final set = PackageLabelSet.fromResponse({
      'labels': [
        {'code': 'CL-K7M4P2'},
      ],
      'labelLogo': _logo,
    });
    final pdf = await buildPackageLabelsPdf(set);
    expect(pdf.length, greaterThan(1000));
  });
}
