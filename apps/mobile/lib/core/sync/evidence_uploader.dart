import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import '../errors/app_exception.dart';
import '../network/api_client.dart';
import 'checksum.dart';
import 'offline_repository.dart';
import 'sync_models.dart';
import 'upload_token_vault.dart';

class EvidenceUploaderConfig {
  const EvidenceUploaderConfig({
    this.partConcurrency = 1,
    this.recommendedPartBytes = 8 * 1024 * 1024,
    this.minPartBytes = 5 * 1024 * 1024,
  });

  final int partConcurrency;
  final int recommendedPartBytes;
  final int minPartBytes;
}

/// Phase 7 client→R2 uploads with multipart resume. Bytes never go through the Worker.
class EvidenceUploader {
  EvidenceUploader({
    required this.api,
    required this.repository,
    required this.tokenVault,
    this.config = const EvidenceUploaderConfig(),
    this.uploadTokenOverride,
  });

  final ApiClient api;
  final OfflineRepository repository;
  final UploadTokenVault tokenVault;
  final EvidenceUploaderConfig config;

  /// Serializes part-list writes so concurrent parts cannot drop ETags.
  Future<void> _partsWriteQueue = Future<void>.value();

  /// Test hook: supplies upload tokens without secure storage.
  final Future<String?> Function(String uploadSessionId)? uploadTokenOverride;

  Future<void> _enqueuePartsWrite(Future<void> Function() action) {
    final run = _partsWriteQueue.then((_) => action());
    _partsWriteQueue = run.onError((Object _, StackTrace __) {});
    return run;
  }

  Future<void> syncEvidence(LocalEvidenceRecord evidence, String serverSubmissionId) async {
    await _assertLocalFileIntegrity(evidence);

    if (evidence.uploadStatus == LocalEvidenceUploadStatus.verified) return;

    if (evidence.uploadStatus == LocalEvidenceUploadStatus.verifying) {
      await _pollVerification(evidence);
      return;
    }

    if (evidence.uploadSessionId == null ||
        evidence.uploadStatus == LocalEvidenceUploadStatus.localOnly ||
        evidence.uploadStatus == LocalEvidenceUploadStatus.failed) {
      await _authorize(evidence, serverSubmissionId);
      evidence = (await repository.getEvidence(evidence.localId))!;
    }

    if (evidence.uploadStatus != LocalEvidenceUploadStatus.uploaded) {
      final authMeta = await _loadAuthorizationHints(evidence);
      final method = authMeta['uploadMethod'] as String? ??
          (evidence.category == LocalEvidenceCategory.declarationVideo
              ? 'MULTIPART'
              : 'DIRECT');

      if (method == 'MULTIPART') {
        await _uploadMultipart(evidence);
      } else {
        await _uploadDirect(evidence, authMeta);
      }

      evidence = (await repository.getEvidence(evidence.localId))!;
    }

    await _complete(evidence);
    evidence = (await repository.getEvidence(evidence.localId))!;
    await _pollVerification(evidence);
  }

  Future<void> _assertLocalFileIntegrity(LocalEvidenceRecord evidence) async {
    final file = File(evidence.localFilePath);
    if (!await file.exists()) {
      throw AppException(
        code: 'LOCAL_FILE_MISSING',
        message: 'The evidence file is missing on this device.',
        permanent: true,
      );
    }
    final length = await file.length();
    if (length != evidence.fileSizeBytes) {
      throw AppException(
        code: 'LOCAL_FILE_CHANGED',
        message: 'The evidence file size changed since it was attached.',
        permanent: true,
      );
    }
    final checksum = await sha256FileHex(evidence.localFilePath);
    if (checksum != evidence.checksumSha256) {
      throw AppException(
        code: 'LOCAL_CHECKSUM_MISMATCH',
        message: 'The evidence file contents changed since it was attached.',
        permanent: true,
      );
    }
  }

  Future<void> _authorize(LocalEvidenceRecord evidence, String serverSubmissionId) async {
    evidence.uploadStatus = LocalEvidenceUploadStatus.authorizing;
    evidence.updatedAt = DateTime.now().toUtc();
    await repository.upsertEvidence(evidence);

    final auth = await api.authorizeEvidenceUpload({
      'submissionId': serverSubmissionId,
      'evidenceType': evidence.category.apiType,
      'originalFilename':
          evidence.originalFilename ?? File(evidence.localFilePath).uri.pathSegments.last,
      'declaredMimeType': evidence.mimeType,
      'expectedSizeBytes': evidence.fileSizeBytes,
      'expectedChecksumSha256': evidence.checksumSha256,
      if (evidence.replacesEvidenceId != null)
        'replacesEvidenceId': evidence.replacesEvidenceId,
    });

    evidence.uploadSessionId = auth['uploadId'] as String?;
    evidence.serverEvidenceId = auth['evidenceId'] as String?;
    evidence.serverSubmissionId = serverSubmissionId;
    evidence.multipartUploadId = auth['multipartUploadId'] as String?;
    evidence.uploadStatus = LocalEvidenceUploadStatus.uploading;
    evidence.updatedAt = DateTime.now().toUtc();
    await repository.upsertEvidence(evidence);

    final uploadToken = auth['uploadToken'] as String?;
    if (evidence.uploadSessionId != null && uploadToken != null) {
      await tokenVault.save(evidence.uploadSessionId!, uploadToken);
    }

    // Persist non-secret authorization hints in operation payload via meta map on evidence row
    // (presigned URL kept only in memory for this run — re-authorize if expired).
    evidence.completedPartsJson ??= jsonEncode({
      '_authHints': {
        'uploadMethod': auth['uploadMethod'],
        'presignedPutUrl': auth['presignedPutUrl'],
        'putHeaders': auth['putHeaders'],
        'bindingUploadSimulation': auth['bindingUploadSimulation'] == true,
        'recommendedPartBytes': auth['recommendedPartBytes'],
      },
      'parts': <Object>[],
    });
    await repository.upsertEvidence(evidence);
  }

  Future<Map<String, Object?>> _loadAuthorizationHints(LocalEvidenceRecord evidence) async {
    if (evidence.completedPartsJson == null) return {};
    try {
      final decoded = jsonDecode(evidence.completedPartsJson!) as Map<String, dynamic>;
      final hints = decoded['_authHints'];
      if (hints is Map) return Map<String, Object?>.from(hints);
    } catch (_) {}
    return {};
  }

  List<Map<String, Object?>> _completedParts(LocalEvidenceRecord evidence) {
    if (evidence.completedPartsJson == null) return [];
    try {
      final decoded = jsonDecode(evidence.completedPartsJson!) as Map<String, dynamic>;
      final parts = decoded['parts'];
      if (parts is List) {
        return parts.map((e) => Map<String, Object?>.from(e as Map)).toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> _saveParts(
    LocalEvidenceRecord evidence,
    List<Map<String, Object?>> parts,
    Map<String, Object?> hints,
  ) {
    return _enqueuePartsWrite(() async {
      final byNumber = <int, Map<String, Object?>>{};
      for (final part in _completedParts(evidence)) {
        final number = part['partNumber'];
        if (number is int) byNumber[number] = part;
      }
      for (final part in parts) {
        final number = part['partNumber'];
        if (number is int) byNumber[number] = part;
      }
      final merged = byNumber.values.toList()
        ..sort(
          (a, b) => (a['partNumber'] as int).compareTo(b['partNumber'] as int),
        );
      evidence.completedPartsJson = jsonEncode({'_authHints': hints, 'parts': merged});
      evidence.updatedAt = DateTime.now().toUtc();
      await repository.upsertEvidence(evidence);
    });
  }

  Future<String?> _tokenFor(LocalEvidenceRecord evidence) async {
    final id = evidence.uploadSessionId;
    if (id == null) return null;
    if (uploadTokenOverride != null) return uploadTokenOverride!(id);
    return tokenVault.read(id);
  }

  Future<void> _uploadDirect(
    LocalEvidenceRecord evidence,
    Map<String, Object?> hints, {
    int authRetries = 0,
  }) async {
    final bytes = await File(evidence.localFilePath).readAsBytes();
    final binding = hints['bindingUploadSimulation'] == true;
    final putUrl = hints['presignedPutUrl'] as String?;
    final putHeaders = hints['putHeaders'] is Map
        ? Map<String, String>.from(
            (hints['putHeaders'] as Map).map((k, v) => MapEntry('$k', '$v')),
          )
        : <String, String>{'content-type': evidence.mimeType};

    evidence.uploadStatus = LocalEvidenceUploadStatus.uploading;
    evidence.lastUploadAttemptAt = DateTime.now().toUtc();
    await repository.upsertEvidence(evidence);

    if (binding) {
      final token = await _tokenFor(evidence);
      if (token == null || evidence.uploadSessionId == null) {
        throw const AppException(
          code: 'UPLOAD_TOKEN_MISSING',
          message: 'Upload authorization expired. Retry to continue.',
        );
      }
      final uri = Uri.parse(
        '${api.baseUrl}/api/v1/evidence/uploads/${evidence.uploadSessionId}/simulate-binding',
      );
      final access = await api.tokenProvider?.call();
      final put = await api.putBytes(
        url: uri,
        bytes: Uint8List.fromList(bytes),
        headers: {
          if (access != null) 'authorization': 'Bearer $access',
          'x-upload-token': token,
          'content-type': evidence.mimeType,
        },
      );
      if (put.statusCode < 200 || put.statusCode >= 300) {
        throw AppException(
          code: 'UPLOAD_FAILED',
          message: 'Direct upload failed (${put.statusCode}).',
          statusCode: put.statusCode,
        );
      }
    } else {
      if (putUrl == null || putUrl.isEmpty) {
        if (authRetries >= 1 || evidence.serverSubmissionId == null) {
          throw const AppException(
            code: 'UPLOAD_URL_MISSING',
            message: 'No upload URL was returned.',
            permanent: true,
          );
        }
        await _authorize(evidence, evidence.serverSubmissionId!);
        final refreshed = (await repository.getEvidence(evidence.localId))!;
        final newHints = await _loadAuthorizationHints(refreshed);
        return _uploadDirect(refreshed, newHints, authRetries: authRetries + 1);
      }
      final put = await api.putBytes(
        url: Uri.parse(putUrl),
        bytes: Uint8List.fromList(bytes),
        headers: {
          ...putHeaders,
          'content-length': '${bytes.length}',
        },
      );
      if (put.statusCode == 403 || put.statusCode == 401) {
        if (authRetries >= 1 || evidence.serverSubmissionId == null) {
          throw AppException(
            code: 'R2_UPLOAD_FAILED',
            message: 'Object storage rejected the upload (${put.statusCode}).',
            statusCode: put.statusCode,
          );
        }
        await _authorize(evidence, evidence.serverSubmissionId!);
        final refreshed = (await repository.getEvidence(evidence.localId))!;
        final newHints = await _loadAuthorizationHints(refreshed);
        return _uploadDirect(refreshed, newHints, authRetries: authRetries + 1);
      }
      if (put.statusCode < 200 || put.statusCode >= 300) {
        throw AppException(
          code: 'R2_UPLOAD_FAILED',
          message: 'Object storage rejected the upload (${put.statusCode}).',
          statusCode: put.statusCode,
        );
      }
    }

    evidence.uploadProgress = 1;
    evidence.uploadStatus = LocalEvidenceUploadStatus.uploaded;
    evidence.updatedAt = DateTime.now().toUtc();
    await repository.upsertEvidence(evidence);
  }

  Future<void> _uploadMultipart(LocalEvidenceRecord evidence) async {
    final hints = await _loadAuthorizationHints(evidence);
    final partSize =
        (hints['recommendedPartBytes'] as num?)?.toInt() ?? config.recommendedPartBytes;
    final file = File(evidence.localFilePath);
    final totalBytes = await file.length();
    final partCount = max(1, (totalBytes / partSize).ceil());

    final completed = _completedParts(evidence);
    final completedNumbers = completed.map((p) => p['partNumber'] as int).toSet();

    evidence.uploadStatus = LocalEvidenceUploadStatus.uploading;
    evidence.lastUploadAttemptAt = DateTime.now().toUtc();
    await repository.upsertEvidence(evidence);

    final pending = <int>[
      for (var n = 1; n <= partCount; n++)
        if (!completedNumbers.contains(n)) n,
    ];

    // Bounded concurrency
    var index = 0;
    Future<void> worker() async {
      while (true) {
        if (index >= pending.length) return;
        final partNumber = pending[index];
        index += 1;
        await _uploadOnePart(evidence, partNumber, partSize, totalBytes, hints, completed);
      }
    }

    final runners = List.generate(
      min(config.partConcurrency, max(pending.length, 1)),
      (_) => worker(),
    );
    await Future.wait(runners);

    evidence.uploadProgress = 1;
    evidence.uploadStatus = LocalEvidenceUploadStatus.uploaded;
    await _saveParts(evidence, completed, hints);
  }

  Future<void> _uploadOnePart(
    LocalEvidenceRecord evidence,
    int partNumber,
    int partSize,
    int totalBytes,
    Map<String, Object?> hints,
    List<Map<String, Object?>> completed, {
    bool retriedUrl = false,
  }) async {
    final start = (partNumber - 1) * partSize;
    final end = min(start + partSize, totalBytes);
    final raf = await File(evidence.localFilePath).open();
    await raf.setPosition(start);
    final chunk = await raf.read(end - start);
    await raf.close();

    final token = await _tokenFor(evidence);
    if (token == null || evidence.uploadSessionId == null) {
      throw const AppException(
        code: 'UPLOAD_TOKEN_MISSING',
        message: 'Upload authorization expired. Retry to continue.',
      );
    }

    final partsAuth = await api.authorizeEvidenceParts(
      uploadId: evidence.uploadSessionId!,
      uploadToken: token,
      partNumbers: [partNumber],
    );

    String? etag;
    if (partsAuth['bindingUploadSimulation'] == true) {
      final uri = Uri.parse(
        '${api.baseUrl}/api/v1/evidence/uploads/${evidence.uploadSessionId}/simulate-binding',
      );
      final access = await api.tokenProvider?.call();
      final put = await api.putBytes(
        url: uri,
        bytes: chunk,
        headers: {
          if (access != null) 'authorization': 'Bearer $access',
          'x-upload-token': token,
          'content-type': evidence.mimeType,
          'x-part-number': '$partNumber',
        },
      );
      if (put.statusCode < 200 || put.statusCode >= 300) {
        throw AppException(
          code: 'PART_UPLOAD_FAILED',
          message: 'Part $partNumber failed (${put.statusCode}).',
          statusCode: put.statusCode,
        );
      }
      try {
        final body = jsonDecode(put.body);
        etag = body is Map ? (body['data'] is Map ? body['data']['etag'] as String? : null) : null;
      } catch (_) {
        etag = put.headers['etag'];
      }
      etag ??= put.headers['etag'] ?? '"part-$partNumber"';
    } else {
      final partList = partsAuth['parts'] as List?;
      final first = partList?.isNotEmpty == true
          ? Map<String, Object?>.from(partList!.first as Map)
          : null;
      final url = first?['uploadUrl'] as String?;
      if (url == null) {
        throw const AppException(
          code: 'PART_URL_MISSING',
          message: 'No signed part URL was returned.',
        );
      }
      final put = await api.putBytes(url: Uri.parse(url), bytes: chunk);
      if (put.statusCode == 403 || put.statusCode == 401) {
        if (!retriedUrl) {
          return _uploadOnePart(
            evidence,
            partNumber,
            partSize,
            totalBytes,
            hints,
            completed,
            retriedUrl: true,
          );
        }
        throw AppException(
          code: 'PART_URL_EXPIRED',
          message: 'A signed part URL expired.',
          statusCode: put.statusCode,
        );
      }
      if (put.statusCode < 200 || put.statusCode >= 300) {
        throw AppException(
          code: 'PART_UPLOAD_FAILED',
          message: 'Part $partNumber failed (${put.statusCode}).',
          statusCode: put.statusCode,
        );
      }
      etag = put.headers['etag'] ?? '"part-$partNumber"';
    }

    completed.removeWhere((p) => p['partNumber'] == partNumber);
    completed.add({'partNumber': partNumber, 'etag': etag});
    completed.sort(
      (a, b) => (a['partNumber'] as int).compareTo(b['partNumber'] as int),
    );
    evidence.uploadProgress = completed.length /
        max(1, (totalBytes / partSize).ceil());
    await _saveParts(evidence, completed, hints);
  }

  Future<void> _complete(LocalEvidenceRecord evidence) async {
    final token = await _tokenFor(evidence);
    if (token == null || evidence.uploadSessionId == null) {
      throw const AppException(
        code: 'UPLOAD_TOKEN_MISSING',
        message: 'Upload authorization expired before completion.',
      );
    }
    final parts = _completedParts(evidence);
    final body = <String, Object?>{
      'checksumSha256': evidence.checksumSha256,
      if (parts.isNotEmpty)
        'parts': parts
            .map((p) => {'partNumber': p['partNumber'], 'etag': p['etag']})
            .toList(),
    };
    await api.completeEvidenceUpload(
      uploadId: evidence.uploadSessionId!,
      uploadToken: token,
      body: body,
    );
    evidence.uploadStatus = LocalEvidenceUploadStatus.verifying;
    evidence.updatedAt = DateTime.now().toUtc();
    await repository.upsertEvidence(evidence);
  }

  Future<void> _pollVerification(
    LocalEvidenceRecord evidence, {
    Duration timeout = const Duration(minutes: 3),
  }) async {
    final evidenceId = evidence.serverEvidenceId;
    if (evidenceId == null) {
      throw const AppException(
        code: 'EVIDENCE_ID_MISSING',
        message: 'Missing server evidence id after upload.',
        permanent: true,
      );
    }
    final deadline = DateTime.now().toUtc().add(timeout);
    while (DateTime.now().toUtc().isBefore(deadline)) {
      final meta = await api.getEvidence(evidenceId);
      final status = meta['uploadStatus'] as String?;
      evidence.verificationStatus = meta['verificationStatus'] as String?;
      if (status == 'VERIFIED') {
        evidence.uploadStatus = LocalEvidenceUploadStatus.verified;
        evidence.updatedAt = DateTime.now().toUtc();
        await repository.upsertEvidence(evidence);
        if (evidence.uploadSessionId != null) {
          await tokenVault.delete(evidence.uploadSessionId!);
        }
        return;
      }
      if (status == 'REJECTED' || status == 'FAILED') {
        evidence.uploadStatus = status == 'REJECTED'
            ? LocalEvidenceUploadStatus.rejected
            : LocalEvidenceUploadStatus.failed;
        evidence.lastErrorCode = status;
        evidence.lastErrorDescription =
            meta['rejectedReason'] as String? ?? 'Evidence verification failed.';
        evidence.updatedAt = DateTime.now().toUtc();
        await repository.upsertEvidence(evidence);
        throw AppException(
          code: status ?? 'EVIDENCE_REJECTED',
          message: evidence.lastErrorDescription!,
          permanent: true,
        );
      }
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    throw const AppException(
      code: 'VERIFICATION_TIMEOUT',
      message: 'Evidence is still verifying on the server.',
    );
  }
}
