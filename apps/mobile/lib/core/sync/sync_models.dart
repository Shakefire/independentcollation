/// Durable offline synchronization models (Phase 8).
/// Customer-facing labels live in [SyncDisplayStatus]; raw enums stay internal.

enum LocalSubmissionStatus {
  draft,
  readyToSync,
  waitingForInternet,
  preparing,
  sendingResult,
  resultAccepted,
  uploadingEvidence,
  verifyingEvidence,
  complete,
  needsAttention,
  blocked,
  failed,
}

enum LocalEvidenceCategory {
  ec8aImage,
  declarationVideo,
  supportingDocument,
}

extension LocalEvidenceCategoryX on LocalEvidenceCategory {
  String get apiType => switch (this) {
    LocalEvidenceCategory.ec8aImage => 'EC8A_IMAGE',
    LocalEvidenceCategory.declarationVideo => 'DECLARATION_VIDEO',
    LocalEvidenceCategory.supportingDocument => 'SUPPORTING_DOCUMENT',
  };

  static LocalEvidenceCategory fromApi(String value) => switch (value) {
    'EC8A_IMAGE' => LocalEvidenceCategory.ec8aImage,
    'DECLARATION_VIDEO' => LocalEvidenceCategory.declarationVideo,
    'SUPPORTING_DOCUMENT' => LocalEvidenceCategory.supportingDocument,
    _ => LocalEvidenceCategory.supportingDocument,
  };
}

enum LocalEvidenceUploadStatus {
  localOnly,
  authorizing,
  uploading,
  uploaded,
  verifying,
  verified,
  rejected,
  failed,
}

enum SyncOperationType {
  submitResult,
  authorizeEvidence,
  uploadEvidencePart,
  completeEvidence,
  pollEvidenceVerification,
  refreshSubmissionStatus,
}

enum SyncOperationState {
  pending,
  running,
  waitingRetry,
  succeeded,
  failedPermanent,
  cancelled,
}

/// User-visible wording — never expose raw backend enums.
enum SyncDisplayStatus {
  savedOnDevice,
  waitingForInternet,
  preparingSubmission,
  sendingResult,
  resultReceivedByServer,
  uploadingEvidence,
  verifyingEvidence,
  submissionComplete,
  needsAttention,
  submissionBlocked,
  synchronizationFailed,
}

extension SyncDisplayStatusX on SyncDisplayStatus {
  String get label => switch (this) {
    SyncDisplayStatus.savedOnDevice => 'Saved on this device',
    SyncDisplayStatus.waitingForInternet => 'Waiting for internet',
    SyncDisplayStatus.preparingSubmission => 'Preparing submission',
    SyncDisplayStatus.sendingResult => 'Sending result',
    SyncDisplayStatus.resultReceivedByServer => 'Result received by server',
    SyncDisplayStatus.uploadingEvidence => 'Uploading evidence',
    SyncDisplayStatus.verifyingEvidence => 'Verifying evidence',
    SyncDisplayStatus.submissionComplete => 'Submission complete',
    SyncDisplayStatus.needsAttention => 'Needs attention',
    SyncDisplayStatus.submissionBlocked => 'Submission blocked',
    SyncDisplayStatus.synchronizationFailed => 'Synchronization failed',
  };
}

SyncDisplayStatus displayStatusFor(LocalSubmissionStatus status) =>
    switch (status) {
      LocalSubmissionStatus.draft => SyncDisplayStatus.savedOnDevice,
      LocalSubmissionStatus.readyToSync => SyncDisplayStatus.preparingSubmission,
      LocalSubmissionStatus.waitingForInternet =>
        SyncDisplayStatus.waitingForInternet,
      LocalSubmissionStatus.preparing => SyncDisplayStatus.preparingSubmission,
      LocalSubmissionStatus.sendingResult => SyncDisplayStatus.sendingResult,
      LocalSubmissionStatus.resultAccepted =>
        SyncDisplayStatus.resultReceivedByServer,
      LocalSubmissionStatus.uploadingEvidence =>
        SyncDisplayStatus.uploadingEvidence,
      LocalSubmissionStatus.verifyingEvidence =>
        SyncDisplayStatus.verifyingEvidence,
      LocalSubmissionStatus.complete => SyncDisplayStatus.submissionComplete,
      LocalSubmissionStatus.needsAttention => SyncDisplayStatus.needsAttention,
      LocalSubmissionStatus.blocked => SyncDisplayStatus.submissionBlocked,
      LocalSubmissionStatus.failed => SyncDisplayStatus.synchronizationFailed,
    };

class LocalSubmissionRecord {
  LocalSubmissionRecord({
    required this.localId,
    required this.electionId,
    required this.contestId,
    required this.pollingUnitId,
    required this.payloadJson,
    required this.payloadHash,
    required this.localStatus,
    required this.idempotencyKey,
    required this.createdAt,
    required this.updatedAt,
    required this.syncVersion,
    required this.ownerUserId,
    this.serverSubmissionId,
    this.serverStatus,
    this.lastSyncAttemptAt,
    this.lastErrorCode,
    this.lastErrorDescription,
    this.confirmedReceiptReference,
    this.contestName,
  });

  final String localId;
  /// Immutable authenticated owner — never sync under another session.
  final String ownerUserId;
  String? serverSubmissionId;
  final String electionId;
  final String contestId;
  final String pollingUnitId;
  String payloadJson;
  String payloadHash;
  LocalSubmissionStatus localStatus;
  String? serverStatus;
  final String idempotencyKey;
  final DateTime createdAt;
  DateTime updatedAt;
  DateTime? lastSyncAttemptAt;
  String? lastErrorCode;
  String? lastErrorDescription;
  String? confirmedReceiptReference;
  int syncVersion;
  String? contestName;

  SyncDisplayStatus get displayStatus => displayStatusFor(localStatus);

  bool get isResultConfirmed =>
      serverSubmissionId != null &&
      (localStatus == LocalSubmissionStatus.resultAccepted ||
          localStatus == LocalSubmissionStatus.uploadingEvidence ||
          localStatus == LocalSubmissionStatus.verifyingEvidence ||
          localStatus == LocalSubmissionStatus.complete);

  bool get isFullySynced => localStatus == LocalSubmissionStatus.complete;
}

class LocalEvidenceRecord {
  LocalEvidenceRecord({
    required this.localId,
    required this.localSubmissionId,
    required this.category,
    required this.localFilePath,
    required this.fileSizeBytes,
    required this.mimeType,
    required this.checksumSha256,
    required this.uploadStatus,
    required this.createdAt,
    required this.updatedAt,
    this.serverEvidenceId,
    this.serverSubmissionId,
    this.uploadSessionId,
    this.multipartUploadId,
    this.completedPartsJson,
    this.uploadProgress = 0,
    this.verificationStatus,
    this.replacesEvidenceId,
    this.lastUploadAttemptAt,
    this.lastErrorCode,
    this.lastErrorDescription,
    this.originalFilename,
  });

  final String localId;
  String? serverEvidenceId;
  final String localSubmissionId;
  String? serverSubmissionId;
  final LocalEvidenceCategory category;
  final String localFilePath;
  final int fileSizeBytes;
  final String mimeType;
  final String checksumSha256;
  String? uploadSessionId;
  String? multipartUploadId;
  /// JSON array of `{partNumber, etag}` — never includes signed URLs.
  String? completedPartsJson;
  double uploadProgress;
  LocalEvidenceUploadStatus uploadStatus;
  String? verificationStatus;
  String? replacesEvidenceId;
  DateTime? lastUploadAttemptAt;
  String? lastErrorCode;
  String? lastErrorDescription;
  final DateTime createdAt;
  DateTime updatedAt;
  String? originalFilename;
}

class SyncOperationRecord {
  SyncOperationRecord({
    required this.id,
    required this.type,
    required this.relatedLocalSubmissionId,
    required this.idempotencyKey,
    required this.state,
    required this.attemptCount,
    required this.createdAt,
    this.relatedLocalEvidenceId,
    this.payloadJson,
    this.nextRetryAt,
    this.lastErrorCode,
    this.lastErrorDescription,
  });

  final String id;
  final SyncOperationType type;
  final String relatedLocalSubmissionId;
  final String? relatedLocalEvidenceId;
  final String? payloadJson;
  final String idempotencyKey;
  int attemptCount;
  DateTime? nextRetryAt;
  String? lastErrorCode;
  String? lastErrorDescription;
  SyncOperationState state;
  final DateTime createdAt;
}
