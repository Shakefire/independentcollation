import 'dart:async';
import 'dart:convert';

import '../errors/app_exception.dart';
import '../network/api_client.dart';
import '../network/connectivity_monitor.dart';
import '../network/session_guard.dart';
import 'backoff.dart';
import 'checksum.dart';
import 'evidence_uploader.dart';
import 'offline_repository.dart';
import 'sync_models.dart';
import 'uuid.dart';

class SyncEngineConfig {
  const SyncEngineConfig({
    this.maxConcurrentSubmissions = 1,
    this.maxConcurrentEvidenceUploads = 2,
  });

  final int maxConcurrentSubmissions;
  final int maxConcurrentEvidenceUploads;
}

/// Single coordinated offline synchronization scheduler.
class SyncEngine {
  SyncEngine({
    required this.repository,
    required this.api,
    required this.sessionGuard,
    required this.connectivity,
    required this.evidenceUploader,
    this.config = const SyncEngineConfig(),
  });

  final OfflineRepository repository;
  final ApiClient api;
  final SessionGuard sessionGuard;
  final ConnectivityMonitor connectivity;
  final EvidenceUploader evidenceUploader;
  final SyncEngineConfig config;

  bool _running = false;
  bool _tickInFlight = false;
  Future<void>? _activeTick;
  StreamSubscription<bool>? _connectivitySub;
  final _listeners = <void Function()>[];
  DateTime? lastSuccessfulSyncAt;
  String? _activeOwnerUserId;

  void bindOwnerUserId(String? userId) {
    _activeOwnerUserId = userId;
  }

  String? get activeOwnerUserId => _activeOwnerUserId;

  void addListener(void Function() listener) => _listeners.add(listener);
  void removeListener(void Function() listener) => _listeners.remove(listener);
  void _notify() {
    for (final listener in List.of(_listeners)) {
      listener();
    }
  }

  void start() {
    if (_running) return;
    _running = true;
    _connectivitySub = connectivity.onConnectivityChanged.listen((online) {
      if (online) {
        unawaited(tick());
      }
    });
    unawaited(tick());
  }

  void stop() {
    _running = false;
    _connectivitySub?.cancel();
    _connectivitySub = null;
  }

  Future<void> stopAndDrain() async {
    stop();
    await _activeTick;
  }

  Future<void> dispose() async {
    await stopAndDrain();
    _listeners.clear();
  }

  /// Confirm a local draft for submission: persist stable idempotency key, enqueue ops.
  Future<LocalSubmissionRecord> confirmForSync({
    required String localId,
    required String ownerUserId,
    required String electionId,
    required String contestId,
    required String contestName,
    required String pollingUnitId,
    required Map<String, Object?> resultPayload,
    required List<LocalEvidenceRecord> evidence,
    String? existingIdempotencyKey,
  }) async {
    if (ownerUserId.trim().isEmpty) {
      throw const AppException(
        code: 'OWNERSHIP_REQUIRED',
        message: 'A signed-in account is required before confirming a submission.',
        permanent: true,
      );
    }
    final now = DateTime.now().toUtc();
    final payloadJson = jsonEncode(resultPayload);
    final payloadHash = sha256Utf8Hex(payloadJson);
    final idempotencyKey = existingIdempotencyKey ?? newUuidV4();

    final existing = await repository.getSubmission(localId);
    if (existing != null &&
        existing.ownerUserId.isNotEmpty &&
        existing.ownerUserId != ownerUserId) {
      throw const AppException(
        code: 'OWNERSHIP_MISMATCH',
        message:
            'This local submission belongs to another account and cannot be sent with the current sign-in.',
        permanent: true,
      );
    }
    if (existing != null &&
        existing.idempotencyKey == idempotencyKey &&
        existing.payloadHash != payloadHash) {
      throw const AppException(
        code: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
        message:
            'This submission was already confirmed with different result values.',
        permanent: true,
      );
    }

    final online = await connectivity.isOnline;
    final submission = LocalSubmissionRecord(
      localId: localId,
      ownerUserId: ownerUserId,
      electionId: electionId,
      contestId: contestId,
      contestName: contestName,
      pollingUnitId: pollingUnitId,
      payloadJson: payloadJson,
      payloadHash: payloadHash,
      localStatus: online
          ? LocalSubmissionStatus.readyToSync
          : LocalSubmissionStatus.waitingForInternet,
      idempotencyKey: idempotencyKey,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      syncVersion: (existing?.syncVersion ?? 0) + 1,
      serverSubmissionId: existing?.serverSubmissionId,
      confirmedReceiptReference: existing?.confirmedReceiptReference,
    );

    await repository.upsertSubmission(submission);

    for (final item in evidence) {
      item.serverSubmissionId = submission.serverSubmissionId;
      await repository.upsertEvidence(item);
    }

    final submitOp = SyncOperationRecord(
      id: newUuidV4(),
      type: SyncOperationType.submitResult,
      relatedLocalSubmissionId: localId,
      idempotencyKey: 'submit:$idempotencyKey',
      state: SyncOperationState.pending,
      attemptCount: 0,
      createdAt: now,
      payloadJson: jsonEncode({'payloadHash': payloadHash}),
    );
    await repository.enqueueOperation(submitOp);

    _notify();
    if (_running) unawaited(tick());
    return submission;
  }

  Future<void> tick() async {
    if (_tickInFlight || sessionGuard.isPaused) return;
    final ownerUserId = _activeOwnerUserId;
    if (ownerUserId == null || ownerUserId.isEmpty) return;
    if (!await connectivity.isOnline) {
      await _markWaitingForInternet();
      return;
    }
    _tickInFlight = true;
    final done = Completer<void>();
    _activeTick = done.future;
    try {
      final token = await sessionGuard.ensureAccessToken();
      if (token == null) {
        sessionGuard.pauseSync();
        _notify();
        return;
      }

      final due = await repository.dueOperationsForOwner(
        ownerUserId: ownerUserId,
      );
      // Process submit ops first, then evidence-related
      final submits = due
          .where((o) => o.type == SyncOperationType.submitResult)
          .take(config.maxConcurrentSubmissions)
          .toList();
      for (final op in submits) {
        await _runOperation(op);
      }

      final evidenceOps = due
          .where((o) => o.type != SyncOperationType.submitResult)
          .take(config.maxConcurrentEvidenceUploads)
          .toList();
      await Future.wait(evidenceOps.map(_runOperation));

      // Also drive submissions that already have server IDs but pending evidence
      final pending = await repository.submissionsNeedingSync(
        ownerUserId: ownerUserId,
      );
      for (final submission in pending) {
        if (submission.ownerUserId != ownerUserId) continue;
        if (submission.serverSubmissionId != null &&
            (submission.localStatus == LocalSubmissionStatus.resultAccepted ||
                submission.localStatus == LocalSubmissionStatus.uploadingEvidence ||
                submission.localStatus == LocalSubmissionStatus.verifyingEvidence)) {
          await _syncEvidenceFor(submission);
        }
      }
    } finally {
      _tickInFlight = false;
      if (!done.isCompleted) done.complete();
      _activeTick = null;
      _notify();
    }
  }

  Future<void> _markWaitingForInternet() async {
    final ownerUserId = _activeOwnerUserId;
    if (ownerUserId == null || ownerUserId.isEmpty) return;
    final rows = await repository.submissionsNeedingSync(
      ownerUserId: ownerUserId,
    );
    for (final row in rows) {
      if (row.localStatus == LocalSubmissionStatus.readyToSync ||
          row.localStatus == LocalSubmissionStatus.preparing ||
          row.localStatus == LocalSubmissionStatus.sendingResult) {
        row.localStatus = LocalSubmissionStatus.waitingForInternet;
        row.updatedAt = DateTime.now().toUtc();
        await repository.upsertSubmission(row);
      }
    }
    _notify();
  }

  Future<void> _runOperation(SyncOperationRecord op) async {
    op.state = SyncOperationState.running;
    op.attemptCount += 1;
    await repository.updateOperation(op);

    try {
      switch (op.type) {
        case SyncOperationType.submitResult:
          await _handleSubmit(op);
        case SyncOperationType.authorizeEvidence:
        case SyncOperationType.uploadEvidencePart:
        case SyncOperationType.completeEvidence:
        case SyncOperationType.pollEvidenceVerification:
          final submission =
              await repository.getSubmission(op.relatedLocalSubmissionId);
          if (submission?.serverSubmissionId != null) {
            await _syncEvidenceFor(submission!);
          }
        case SyncOperationType.refreshSubmissionStatus:
          await _refreshSubmission(op);
      }
      op.state = SyncOperationState.succeeded;
      op.lastErrorCode = null;
      op.lastErrorDescription = null;
      await repository.updateOperation(op);
      lastSuccessfulSyncAt = DateTime.now().toUtc();
    } on AppException catch (error) {
      await _failOperation(op, error);
    } catch (error) {
      await _failOperation(
        op,
        AppException(code: 'SYNC_ERROR', message: error.toString()),
      );
    }
  }

  Future<void> _handleSubmit(SyncOperationRecord op) async {
    final submission = await repository.getSubmission(op.relatedLocalSubmissionId);
    if (submission == null) {
      throw const AppException(
        code: 'LOCAL_SUBMISSION_MISSING',
        message: 'Local submission was removed.',
        permanent: true,
      );
    }
    final ownerUserId = _activeOwnerUserId;
    if (ownerUserId == null ||
        ownerUserId.isEmpty ||
        submission.ownerUserId != ownerUserId) {
      throw const AppException(
        code: 'OWNERSHIP_MISMATCH',
        message:
            'This local submission belongs to another account and cannot be sent with the current sign-in.',
        permanent: true,
      );
    }
    if (submission.serverSubmissionId != null) {
      submission.localStatus = LocalSubmissionStatus.resultAccepted;
      await repository.upsertSubmission(submission);
      await _syncEvidenceFor(submission);
      return;
    }

    submission.localStatus = LocalSubmissionStatus.sendingResult;
    submission.lastSyncAttemptAt = DateTime.now().toUtc();
    submission.updatedAt = DateTime.now().toUtc();
    await repository.upsertSubmission(submission);

    final payload = jsonDecode(submission.payloadJson) as Map<String, dynamic>;
    final body = <String, Object?>{
      'electionId': submission.electionId,
      'contestId': submission.contestId,
      'idempotencyKey': submission.idempotencyKey,
      'voterStatistics': payload['voterStatistics'],
      'partyVotes': payload['partyVotes'],
    };

    try {
      final receipt = await api.submitResult(body);
      await _applyReceipt(submission, receipt);
    } on AppException catch (error) {
      if (error.statusCode == 409 ||
          error.code == 'ALREADY_SUBMITTED' ||
          error.code.contains('EXISTING')) {
        // Recover authoritative server state — never invent a submission id.
        final context = await api.getSubmissionContext(
          electionId: submission.electionId,
          contestId: submission.contestId,
        );
        final existing = context['existingSubmission'];
        if (existing is Map) {
          await _applyReceipt(submission, Map<String, Object?>.from(existing));
          return;
        }
      }
      if (error.code == 'ELECTION_NOT_OPEN' || error.statusCode == 409) {
        submission.localStatus = LocalSubmissionStatus.blocked;
        submission.lastErrorCode = error.code;
        submission.lastErrorDescription = error.message;
        submission.updatedAt = DateTime.now().toUtc();
        await repository.upsertSubmission(submission);
        throw AppException(
          code: error.code,
          message: error.message,
          statusCode: error.statusCode,
          permanent: true,
        );
      }
      rethrow;
    }
  }

  Future<void> _applyReceipt(
    LocalSubmissionRecord submission,
    Map<String, Object?> receipt,
  ) async {
    final serverId = receipt['id'] as String?;
    if (serverId == null) {
      throw const AppException(
        code: 'INVALID_RECEIPT',
        message: 'Server did not return a submission receipt.',
        permanent: true,
      );
    }
    submission.serverSubmissionId = serverId;
    submission.confirmedReceiptReference =
        receipt['submissionReference'] as String?;
    submission.serverStatus = receipt['status'] as String?;
    submission.localStatus = LocalSubmissionStatus.resultAccepted;
    submission.lastErrorCode = null;
    submission.lastErrorDescription = null;
    submission.updatedAt = DateTime.now().toUtc();
    await repository.upsertSubmission(submission);

    final evidence = await repository.evidenceForSubmission(submission.localId);
    for (final item in evidence) {
      item.serverSubmissionId = serverId;
      await repository.upsertEvidence(item);
    }

    await _syncEvidenceFor(submission);
  }

  Future<void> _syncEvidenceFor(LocalSubmissionRecord submission) async {
    final serverId = submission.serverSubmissionId;
    if (serverId == null) return;

    submission.localStatus = LocalSubmissionStatus.uploadingEvidence;
    submission.updatedAt = DateTime.now().toUtc();
    await repository.upsertSubmission(submission);

    final items = await repository.evidenceForSubmission(submission.localId);
    final required = items.where(
      (e) =>
          e.category == LocalEvidenceCategory.ec8aImage ||
          e.category == LocalEvidenceCategory.declarationVideo,
    );

    for (final item in required) {
      if (item.uploadStatus == LocalEvidenceUploadStatus.verified) continue;
      await evidenceUploader.syncEvidence(item, serverId);
    }

    // Optional supporting docs — best effort, do not block completeness if absent
    for (final item in items.where(
      (e) => e.category == LocalEvidenceCategory.supportingDocument,
    )) {
      if (item.uploadStatus == LocalEvidenceUploadStatus.verified) continue;
      try {
        await evidenceUploader.syncEvidence(item, serverId);
      } on AppException catch (error) {
        if (error.permanent) rethrow;
        // leave supporting for retry
      }
    }

    submission.localStatus = LocalSubmissionStatus.verifyingEvidence;
    await repository.upsertSubmission(submission);

    final list = await api.listSubmissionEvidence(serverId);
    final complete = list['evidenceComplete'] == true ||
        list['evidenceStatus'] == 'COMPLETE';

    if (complete) {
      submission.localStatus = LocalSubmissionStatus.complete;
      submission.updatedAt = DateTime.now().toUtc();
      await repository.upsertSubmission(submission);
      lastSuccessfulSyncAt = DateTime.now().toUtc();
    } else {
      // Keep verifying — required evidence may still be in queue
      final refreshed = await repository.evidenceForSubmission(submission.localId);
      final allRequiredVerified = refreshed
          .where(
            (e) =>
                e.category == LocalEvidenceCategory.ec8aImage ||
                e.category == LocalEvidenceCategory.declarationVideo,
          )
          .every((e) => e.uploadStatus == LocalEvidenceUploadStatus.verified);
      if (allRequiredVerified) {
        submission.localStatus = LocalSubmissionStatus.complete;
        await repository.upsertSubmission(submission);
      }
    }
  }

  Future<void> _refreshSubmission(SyncOperationRecord op) async {
    final submission = await repository.getSubmission(op.relatedLocalSubmissionId);
    if (submission?.serverSubmissionId == null) return;
    final receipt = await api.getSubmission(submission!.serverSubmissionId!);
    submission.serverStatus = receipt['status'] as String?;
    submission.confirmedReceiptReference =
        receipt['submissionReference'] as String? ??
            submission.confirmedReceiptReference;
    if (receipt['evidenceStatus'] == 'COMPLETE') {
      submission.localStatus = LocalSubmissionStatus.complete;
    }
    submission.updatedAt = DateTime.now().toUtc();
    await repository.upsertSubmission(submission);
  }

  Future<void> _failOperation(SyncOperationRecord op, AppException error) async {
    op.lastErrorCode = error.code;
    op.lastErrorDescription = error.message;
    final submission = await repository.getSubmission(op.relatedLocalSubmissionId);

    if (error.isUnauthorized) {
      sessionGuard.pauseSync();
      op.state = SyncOperationState.waitingRetry;
      await repository.updateOperation(op);
      if (submission != null) {
        submission.lastErrorCode = 'AUTH_REQUIRED';
        submission.lastErrorDescription =
            'Sign in again to continue synchronization.';
        submission.localStatus = LocalSubmissionStatus.needsAttention;
        await repository.upsertSubmission(submission);
      }
      return;
    }

    if (error.code == 'VERIFICATION_TIMEOUT') {
      op.state = SyncOperationState.waitingRetry;
      op.nextRetryAt = DateTime.now().toUtc().add(const Duration(seconds: 20));
      await repository.updateOperation(op);
      if (submission != null) {
        submission.localStatus = LocalSubmissionStatus.verifyingEvidence;
        submission.lastErrorCode = error.code;
        submission.lastErrorDescription = error.message;
        submission.updatedAt = DateTime.now().toUtc();
        await repository.upsertSubmission(submission);
      }
      return;
    }

    if (error.permanent) {
      op.state = SyncOperationState.failedPermanent;
      await repository.updateOperation(op);
      if (submission != null &&
          submission.localStatus != LocalSubmissionStatus.blocked) {
        submission.localStatus = error.code == 'ELECTION_NOT_OPEN'
            ? LocalSubmissionStatus.blocked
            : LocalSubmissionStatus.needsAttention;
        submission.lastErrorCode = error.code;
        submission.lastErrorDescription = error.message;
        submission.updatedAt = DateTime.now().toUtc();
        await repository.upsertSubmission(submission);
      }
      return;
    }

    op.state = SyncOperationState.waitingRetry;
    op.nextRetryAt = DateTime.now().toUtc().add(
          computeBackoff(attemptCount: op.attemptCount),
        );
    await repository.updateOperation(op);
    if (submission != null) {
      submission.localStatus = LocalSubmissionStatus.failed;
      submission.lastErrorCode = error.code;
      submission.lastErrorDescription = error.message;
      submission.updatedAt = DateTime.now().toUtc();
      await repository.upsertSubmission(submission);
    }
  }
}
