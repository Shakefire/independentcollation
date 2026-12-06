import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import '../models/polling_unit_officer_models.dart';
import 'polling_unit_officer_store.dart';

enum EvidencePickFailureKind {
  cancelled,
  tooLarge,
  unsupported,
  storageUnavailable,
  cameraPermission,
  microphonePermission,
}

class EvidencePickException implements Exception {
  EvidencePickException(this.kind, {this.maxBytes});

  final EvidencePickFailureKind kind;
  final int? maxBytes;
}

/// Wraps device camera / gallery / file pickers for Polling Unit Officer evidence.
class EvidencePicker {
  EvidencePicker({ImagePicker? imagePicker})
    : _imagePicker = imagePicker ?? ImagePicker();

  final ImagePicker _imagePicker;

  Future<EvidenceFile?> takeEc8aPhoto() async {
    try {
      final file = await _imagePicker.pickImage(
        source: ImageSource.camera,
        imageQuality: 85,
        preferredCameraDevice: CameraDevice.rear,
      );
      return _fromXFile(
        file,
        mimeType: 'image/jpeg',
        maxBytes: PollingUnitOfficerStore.maxImageBytes,
      );
    } on PlatformException catch (error) {
      _rethrowPermission(error, camera: true);
      rethrow;
    }
  }

  Future<EvidenceFile?> chooseEc8aImage() async {
    try {
      final file = await _imagePicker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
      );
      return _fromXFile(
        file,
        mimeType: 'image/jpeg',
        maxBytes: PollingUnitOfficerStore.maxImageBytes,
      );
    } on PlatformException catch (error) {
      _rethrowPermission(error, camera: true);
      rethrow;
    }
  }

  Future<EvidenceFile?> recordDeclarationVideo() async {
    try {
      final file = await _imagePicker.pickVideo(
        source: ImageSource.camera,
        maxDuration: const Duration(minutes: 10),
      );
      return _fromXFile(
        file,
        mimeType: 'video/mp4',
        maxBytes: PollingUnitOfficerStore.maxVideoBytes,
      );
    } on PlatformException catch (error) {
      _rethrowPermission(error, camera: false);
      rethrow;
    }
  }

  Future<EvidenceFile?> chooseDeclarationVideo() async {
    try {
      final file = await _imagePicker.pickVideo(source: ImageSource.gallery);
      return _fromXFile(
        file,
        mimeType: 'video/mp4',
        maxBytes: PollingUnitOfficerStore.maxVideoBytes,
      );
    } on PlatformException catch (error) {
      _rethrowPermission(error, camera: false);
      rethrow;
    }
  }

  Future<List<EvidenceFile>> pickSupportingDocuments() async {
    final result = await FilePicker.pickFiles(
      allowMultiple: true,
      type: FileType.custom,
      allowedExtensions: const ['pdf', 'png', 'jpg', 'jpeg', 'doc', 'docx'],
      withData: kIsWeb,
    );
    if (result == null || result.files.isEmpty) return const [];

    final attachments = <EvidenceFile>[];
    for (final file in result.files) {
      final ext = p.extension(file.name).toLowerCase();
      if (!_supportedDocumentExt(ext)) {
        throw EvidencePickException(EvidencePickFailureKind.unsupported);
      }
      if (file.size > PollingUnitOfficerStore.maxDocumentBytes) {
        throw EvidencePickException(
          EvidencePickFailureKind.tooLarge,
          maxBytes: PollingUnitOfficerStore.maxDocumentBytes,
        );
      }
      final saved = await _fromPlatformFile(file);
      if (saved != null) attachments.add(saved);
    }
    return attachments;
  }

  void _rethrowPermission(PlatformException error, {required bool camera}) {
    final code = error.code.toLowerCase();
    final message = (error.message ?? '').toLowerCase();
    final denied =
        code.contains('permission') ||
        code.contains('access') ||
        message.contains('permission') ||
        message.contains('denied');
    if (!denied) return;
    throw EvidencePickException(
      camera
          ? EvidencePickFailureKind.cameraPermission
          : EvidencePickFailureKind.microphonePermission,
    );
  }

  bool _supportedDocumentExt(String ext) =>
      const {'.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx'}.contains(ext);

  Future<EvidenceFile?> _fromXFile(
    XFile? file, {
    required String mimeType,
    required int maxBytes,
  }) async {
    if (file == null) return null;
    final size = await file.length();
    if (size > maxBytes) {
      throw EvidencePickException(
        EvidencePickFailureKind.tooLarge,
        maxBytes: maxBytes,
      );
    }
    try {
      final persistedPath = await _persistPath(file.path, file.name);
      return EvidenceFile(
        id: 'ev-${DateTime.now().millisecondsSinceEpoch}',
        localPath: persistedPath,
        fileName: file.name,
        mimeType: mimeType,
        byteSize: size,
        uploadState: EvidenceUploadState.localOnly,
      );
    } on FileSystemException {
      throw EvidencePickException(EvidencePickFailureKind.storageUnavailable);
    } catch (_) {
      throw EvidencePickException(EvidencePickFailureKind.storageUnavailable);
    }
  }

  Future<EvidenceFile?> _fromPlatformFile(PlatformFile file) async {
    final name = file.name;
    String? path = file.path;
    try {
      if (path == null && file.bytes != null && !kIsWeb) {
        final dir = await getApplicationDocumentsDirectory();
        final target = File(p.join(dir.path, 'evidence', name));
        await target.parent.create(recursive: true);
        await target.writeAsBytes(file.bytes!);
        path = target.path;
      }
      if (path == null && kIsWeb && file.bytes != null) {
        path = 'web-memory://$name';
      }
      if (path == null) {
        throw EvidencePickException(EvidencePickFailureKind.storageUnavailable);
      }
      final persisted = kIsWeb ? path : await _persistPath(path, name);
      final ext = p.extension(name).toLowerCase();
      final mime = switch (ext) {
        '.pdf' => 'application/pdf',
        '.png' => 'image/png',
        '.jpg' || '.jpeg' => 'image/jpeg',
        '.doc' => 'application/msword',
        '.docx' =>
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        _ => 'application/octet-stream',
      };
      return EvidenceFile(
        id: 'ev-${DateTime.now().millisecondsSinceEpoch}-${name.hashCode}',
        localPath: persisted,
        fileName: name,
        mimeType: mime,
        byteSize: file.size,
        uploadState: EvidenceUploadState.localOnly,
      );
    } on EvidencePickException {
      rethrow;
    } on FileSystemException {
      throw EvidencePickException(EvidencePickFailureKind.storageUnavailable);
    } catch (_) {
      throw EvidencePickException(EvidencePickFailureKind.storageUnavailable);
    }
  }

  Future<String> _persistPath(String sourcePath, String fileName) async {
    if (kIsWeb) return sourcePath;
    final dir = await getApplicationDocumentsDirectory();
    final evidenceDir = Directory(
      p.join(dir.path, 'polling_unit_officer_evidence'),
    );
    if (!await evidenceDir.exists()) {
      await evidenceDir.create(recursive: true);
    }
    final target = File(
      p.join(
        evidenceDir.path,
        '${DateTime.now().millisecondsSinceEpoch}_$fileName',
      ),
    );
    final source = File(sourcePath);
    if (await source.exists()) {
      await source.copy(target.path);
      return target.path;
    }
    return sourcePath;
  }
}

String formatFileSize(int? bytes) {
  if (bytes == null) return 'Size unavailable';
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

String formatMaxSizeLabel(int bytes) => formatFileSize(bytes);
