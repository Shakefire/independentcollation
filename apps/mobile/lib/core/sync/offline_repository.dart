import 'dart:convert';

import 'package:sqflite/sqflite.dart';

import '../storage/local_database.dart';
import 'sync_models.dart';

/// Transactional SQLite access for offline submissions, evidence metadata, and sync ops.
class OfflineRepository {
  OfflineRepository(this._db);

  final LocalDatabase _db;

  Database get _raw => _db.database;

  Future<T> transaction<T>(Future<T> Function(Transaction txn) action) {
    return _raw.transaction(action);
  }

  Future<void> upsertSubmission(LocalSubmissionRecord row) async {
    await _raw.insert('local_submissions', _submissionMap(row),
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<LocalSubmissionRecord?> getSubmission(String localId) async {
    final rows = await _raw.query(
      'local_submissions',
      where: 'local_id = ?',
      whereArgs: [localId],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return _submissionFrom(rows.first);
  }

  Future<List<LocalSubmissionRecord>> listSubmissions() async {
    final rows = await _raw.query(
      'local_submissions',
      orderBy: 'updated_at DESC',
    );
    return rows.map(_submissionFrom).toList();
  }

  Future<List<LocalSubmissionRecord>> submissionsNeedingSync({
    String? ownerUserId,
  }) async {
    final statuses = [
      LocalSubmissionStatus.readyToSync.name,
      LocalSubmissionStatus.waitingForInternet.name,
      LocalSubmissionStatus.preparing.name,
      LocalSubmissionStatus.sendingResult.name,
      LocalSubmissionStatus.resultAccepted.name,
      LocalSubmissionStatus.uploadingEvidence.name,
      LocalSubmissionStatus.verifyingEvidence.name,
    ];
    if (ownerUserId == null || ownerUserId.isEmpty) {
      return const [];
    }
    final placeholders = List.filled(statuses.length, '?').join(', ');
    final rows = await _raw.rawQuery(
      '''
      SELECT * FROM local_submissions
      WHERE owner_user_id = ?
        AND local_status IN ($placeholders)
      ORDER BY updated_at ASC
      ''',
      [ownerUserId, ...statuses],
    );
    return rows.map(_submissionFrom).toList();
  }

  Future<List<SyncOperationRecord>> dueOperationsForOwner({
    required String ownerUserId,
    DateTime? now,
  }) async {
    final at = (now ?? DateTime.now().toUtc()).toIso8601String();
    final rows = await _raw.rawQuery(
      '''
      SELECT o.* FROM sync_operations o
      INNER JOIN local_submissions s
        ON s.local_id = o.related_local_submission_id
      WHERE s.owner_user_id = ?
        AND o.state IN (?, ?)
        AND (o.next_retry_at IS NULL OR o.next_retry_at <= ?)
      ORDER BY o.created_at ASC
      ''',
      [
        ownerUserId,
        SyncOperationState.pending.name,
        SyncOperationState.waitingRetry.name,
        at,
      ],
    );
    return rows.map(_opFrom).toList();
  }

  Future<void> upsertEvidence(LocalEvidenceRecord row) async {
    await _raw.insert('local_evidence', _evidenceMap(row),
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<LocalEvidenceRecord?> getEvidence(String localId) async {
    final rows = await _raw.query(
      'local_evidence',
      where: 'local_id = ?',
      whereArgs: [localId],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return _evidenceFrom(rows.first);
  }

  Future<List<LocalEvidenceRecord>> evidenceForSubmission(String localSubmissionId) async {
    final rows = await _raw.query(
      'local_evidence',
      where: 'local_submission_id = ?',
      whereArgs: [localSubmissionId],
      orderBy: 'created_at ASC',
    );
    return rows.map(_evidenceFrom).toList();
  }

  Future<void> enqueueOperation(SyncOperationRecord op) async {
    await _raw.insert('sync_operations', _opMap(op),
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<SyncOperationRecord?> getOperation(String id) async {
    final rows = await _raw.query(
      'sync_operations',
      where: 'id = ?',
      whereArgs: [id],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return _opFrom(rows.first);
  }

  Future<List<SyncOperationRecord>> dueOperations({DateTime? now}) async {
    final at = (now ?? DateTime.now().toUtc()).toIso8601String();
    final rows = await _raw.rawQuery(
      '''
      SELECT * FROM sync_operations
      WHERE state IN (?, ?)
        AND (next_retry_at IS NULL OR next_retry_at <= ?)
      ORDER BY created_at ASC
      ''',
      [
        SyncOperationState.pending.name,
        SyncOperationState.waitingRetry.name,
        at,
      ],
    );
    return rows.map(_opFrom).toList();
  }

  Future<void> updateOperation(SyncOperationRecord op) async {
    await _raw.update(
      'sync_operations',
      _opMap(op),
      where: 'id = ?',
      whereArgs: [op.id],
    );
  }

  Future<int> pendingOperationCount() async {
    final row = await _raw.rawQuery(
      '''
      SELECT COUNT(*) AS c FROM sync_operations
      WHERE state IN (?, ?, ?)
      ''',
      [
        SyncOperationState.pending.name,
        SyncOperationState.running.name,
        SyncOperationState.waitingRetry.name,
      ],
    );
    return (row.first['c'] as int?) ?? 0;
  }

  Map<String, Object?> _submissionMap(LocalSubmissionRecord r) => {
        'local_id': r.localId,
        'owner_user_id': r.ownerUserId,
        'server_submission_id': r.serverSubmissionId,
        'election_id': r.electionId,
        'contest_id': r.contestId,
        'polling_unit_id': r.pollingUnitId,
        'contest_name': r.contestName,
        'payload_json': r.payloadJson,
        'payload_hash': r.payloadHash,
        'local_status': r.localStatus.name,
        'server_status': r.serverStatus,
        'idempotency_key': r.idempotencyKey,
        'created_at': r.createdAt.toIso8601String(),
        'updated_at': r.updatedAt.toIso8601String(),
        'last_sync_attempt_at': r.lastSyncAttemptAt?.toIso8601String(),
        'last_error_code': r.lastErrorCode,
        'last_error_description': r.lastErrorDescription,
        'confirmed_receipt_reference': r.confirmedReceiptReference,
        'sync_version': r.syncVersion,
      };

  LocalSubmissionRecord _submissionFrom(Map<String, Object?> row) {
    return LocalSubmissionRecord(
      localId: row['local_id']! as String,
      ownerUserId: (row['owner_user_id'] as String?) ?? '',
      serverSubmissionId: row['server_submission_id'] as String?,
      electionId: row['election_id']! as String,
      contestId: row['contest_id']! as String,
      pollingUnitId: row['polling_unit_id']! as String,
      contestName: row['contest_name'] as String?,
      payloadJson: row['payload_json']! as String,
      payloadHash: row['payload_hash']! as String,
      localStatus: LocalSubmissionStatus.values.byName(row['local_status']! as String),
      serverStatus: row['server_status'] as String?,
      idempotencyKey: row['idempotency_key']! as String,
      createdAt: DateTime.parse(row['created_at']! as String),
      updatedAt: DateTime.parse(row['updated_at']! as String),
      lastSyncAttemptAt: row['last_sync_attempt_at'] == null
          ? null
          : DateTime.parse(row['last_sync_attempt_at']! as String),
      lastErrorCode: row['last_error_code'] as String?,
      lastErrorDescription: row['last_error_description'] as String?,
      confirmedReceiptReference: row['confirmed_receipt_reference'] as String?,
      syncVersion: row['sync_version']! as int,
    );
  }

  Map<String, Object?> _evidenceMap(LocalEvidenceRecord r) => {
        'local_id': r.localId,
        'server_evidence_id': r.serverEvidenceId,
        'local_submission_id': r.localSubmissionId,
        'server_submission_id': r.serverSubmissionId,
        'category': r.category.name,
        'local_file_path': r.localFilePath,
        'file_size_bytes': r.fileSizeBytes,
        'mime_type': r.mimeType,
        'checksum_sha256': r.checksumSha256,
        'upload_session_id': r.uploadSessionId,
        'multipart_upload_id': r.multipartUploadId,
        'completed_parts_json': r.completedPartsJson,
        'upload_progress': r.uploadProgress,
        'upload_status': r.uploadStatus.name,
        'verification_status': r.verificationStatus,
        'replaces_evidence_id': r.replacesEvidenceId,
        'last_upload_attempt_at': r.lastUploadAttemptAt?.toIso8601String(),
        'last_error_code': r.lastErrorCode,
        'last_error_description': r.lastErrorDescription,
        'original_filename': r.originalFilename,
        'created_at': r.createdAt.toIso8601String(),
        'updated_at': r.updatedAt.toIso8601String(),
      };

  LocalEvidenceRecord _evidenceFrom(Map<String, Object?> row) {
    return LocalEvidenceRecord(
      localId: row['local_id']! as String,
      serverEvidenceId: row['server_evidence_id'] as String?,
      localSubmissionId: row['local_submission_id']! as String,
      serverSubmissionId: row['server_submission_id'] as String?,
      category: LocalEvidenceCategory.values.byName(row['category']! as String),
      localFilePath: row['local_file_path']! as String,
      fileSizeBytes: row['file_size_bytes']! as int,
      mimeType: row['mime_type']! as String,
      checksumSha256: row['checksum_sha256']! as String,
      uploadSessionId: row['upload_session_id'] as String?,
      multipartUploadId: row['multipart_upload_id'] as String?,
      completedPartsJson: row['completed_parts_json'] as String?,
      uploadProgress: (row['upload_progress'] as num?)?.toDouble() ?? 0,
      uploadStatus:
          LocalEvidenceUploadStatus.values.byName(row['upload_status']! as String),
      verificationStatus: row['verification_status'] as String?,
      replacesEvidenceId: row['replaces_evidence_id'] as String?,
      lastUploadAttemptAt: row['last_upload_attempt_at'] == null
          ? null
          : DateTime.parse(row['last_upload_attempt_at']! as String),
      lastErrorCode: row['last_error_code'] as String?,
      lastErrorDescription: row['last_error_description'] as String?,
      originalFilename: row['original_filename'] as String?,
      createdAt: DateTime.parse(row['created_at']! as String),
      updatedAt: DateTime.parse(row['updated_at']! as String),
    );
  }

  Map<String, Object?> _opMap(SyncOperationRecord op) => {
        'id': op.id,
        'type': op.type.name,
        'related_local_submission_id': op.relatedLocalSubmissionId,
        'related_local_evidence_id': op.relatedLocalEvidenceId,
        'payload_json': op.payloadJson,
        'idempotency_key': op.idempotencyKey,
        'attempt_count': op.attemptCount,
        'next_retry_at': op.nextRetryAt?.toIso8601String(),
        'last_error_code': op.lastErrorCode,
        'last_error_description': op.lastErrorDescription,
        'state': op.state.name,
        'created_at': op.createdAt.toIso8601String(),
      };

  SyncOperationRecord _opFrom(Map<String, Object?> row) {
    return SyncOperationRecord(
      id: row['id']! as String,
      type: SyncOperationType.values.byName(row['type']! as String),
      relatedLocalSubmissionId: row['related_local_submission_id']! as String,
      relatedLocalEvidenceId: row['related_local_evidence_id'] as String?,
      payloadJson: row['payload_json'] as String?,
      idempotencyKey: row['idempotency_key']! as String,
      attemptCount: row['attempt_count']! as int,
      nextRetryAt: row['next_retry_at'] == null
          ? null
          : DateTime.parse(row['next_retry_at']! as String),
      lastErrorCode: row['last_error_code'] as String?,
      lastErrorDescription: row['last_error_description'] as String?,
      state: SyncOperationState.values.byName(row['state']! as String),
      createdAt: DateTime.parse(row['created_at']! as String),
    );
  }

  /// Helper for tests / debugging.
  String encodeJson(Object value) => jsonEncode(value);
}
