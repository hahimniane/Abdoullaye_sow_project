/// The ready check's photos (docs/AI_REQUEST_CHECK.md §10.2): each photo
/// shrunk on the phone before it travels, longest side at most 768 px, JPEG
/// at about 70, and left out when it is still over 250 KB.
///
/// The phone's own decoder makes the small picture (fast, native); the
/// `image` package (already in the app through `pdf`) writes the JPEG in a
/// background isolate.
library;

import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
// The `image` package already ships in the app (pdf depends on it); listed
// under dev_dependencies only.
import 'package:image/image.dart' as img;

import 'request_check.dart';

/// Shrinks one photo for the check; null when it cannot be read or is still
/// too large. Tests pass their own.
typedef CheckPhotoShrinker = Future<Uint8List?> Function(Uint8List bytes);

/// The width and height a photo of [width] x [height] is drawn at so that
/// its longest side is at most [maxSide] (never larger than it is).
({int width, int height}) checkPhotoSize(
  int width,
  int height, {
  int maxSide = checkPhotoMaxSide,
}) {
  final longest = math.max(width, height);
  if (longest <= maxSide || longest <= 0) return (width: width, height: height);
  final scale = maxSide / longest;
  return (
    width: math.max(1, (width * scale).round()),
    height: math.max(1, (height * scale).round()),
  );
}

Uint8List _encodeJpeg((Uint8List, int, int) raw) {
  final (rgba, width, height) = raw;
  final image = img.Image.fromBytes(
    width: width,
    height: height,
    bytes: rgba.buffer,
    numChannels: 4,
  );
  return img.encodeJpg(image, quality: checkPhotoQuality);
}

/// The real shrinker: decode at the small size, then JPEG.
Future<Uint8List?> shrinkCheckPhoto(Uint8List bytes) async {
  ui.ImmutableBuffer? buffer;
  ui.ImageDescriptor? descriptor;
  ui.Codec? codec;
  ui.Image? image;
  try {
    buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
    descriptor = await ui.ImageDescriptor.encoded(buffer);
    final size = checkPhotoSize(descriptor.width, descriptor.height);
    codec = await descriptor.instantiateCodec(
      targetWidth: size.width,
      targetHeight: size.height,
    );
    image = (await codec.getNextFrame()).image;
    final data = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
    if (data == null) return null;
    final jpeg = await compute(_encodeJpeg, (
      data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
      image.width,
      image.height,
    ));
    return jpeg.length <= checkPhotoMaxBytes ? jpeg : null;
  } catch (_) {
    return null;
  } finally {
    image?.dispose();
    codec?.dispose();
    descriptor?.dispose();
    buffer?.dispose();
  }
}

/// The photos as they travel, in [checkPhotoOrder]; a photo that cannot be
/// shrunk small enough is left out. [cache] keeps each photo's answer (by
/// its bytes) so a second round does not shrink it again.
Future<({List<CheckPhoto> photos, List<Uint8List> bytes})> checkPhotosFor(
  List<({String itemId, List<Uint8List> photos})> lines,
  CheckPhotoShrinker shrink, {
  required Map<Uint8List, Future<Uint8List?>> cache,
}) async {
  final order = checkPhotoOrder([
    for (final line in lines) (itemId: line.itemId, count: line.photos.length),
  ], max: lines.fold(0, (n, l) => n + l.photos.length));
  final photos = <CheckPhoto>[];
  final shown = <Uint8List>[];
  for (final at in order) {
    if (photos.length >= maxCheckPhotos) break;
    final line = lines.firstWhere((l) => l.itemId == at.itemId);
    final original = line.photos[at.index];
    final small = await (cache[original] ??= shrink(original));
    if (small == null || small.isEmpty || small.length > checkPhotoMaxBytes) {
      continue;
    }
    photos.add(CheckPhoto(itemId: at.itemId, data: base64Encode(small)));
    shown.add(small);
  }
  return (photos: photos, bytes: shown);
}
