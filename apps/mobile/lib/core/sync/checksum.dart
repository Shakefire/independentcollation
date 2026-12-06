import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';

Future<String> sha256FileHex(String path) async {
  final file = File(path);
  if (!await file.exists()) {
    throw StateError('File missing: $path');
  }
  final digest = await sha256.bind(file.openRead()).first;
  return digest.toString();
}

String sha256Utf8Hex(String value) {
  return sha256.convert(utf8.encode(value)).toString();
}
