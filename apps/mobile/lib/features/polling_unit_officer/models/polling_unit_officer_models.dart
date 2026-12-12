enum OfficerSubmissionStatus {
  draft,
  pendingSync,
  submitting,
  submitted,
  failed,
  /// Result accepted; required evidence still uploading/verifying.
  resultAcceptedPendingEvidence,
  complete,
  blocked,
  needsAttention,
}

extension OfficerSubmissionStatusX on OfficerSubmissionStatus {
  String get label => switch (this) {
    OfficerSubmissionStatus.draft => 'Saved on this device',
    OfficerSubmissionStatus.pendingSync => 'Queued to send',
    OfficerSubmissionStatus.submitting => 'Sending result',
    OfficerSubmissionStatus.submitted => 'Result received by server',
    OfficerSubmissionStatus.failed => 'Synchronization failed',
    OfficerSubmissionStatus.resultAcceptedPendingEvidence =>
      'Uploading evidence',
    OfficerSubmissionStatus.complete => 'Submission complete',
    OfficerSubmissionStatus.blocked => 'Submission blocked',
    OfficerSubmissionStatus.needsAttention => 'Needs attention',
  };

  /// Offline work keeps the waiting label. An online queue must not say the
  /// device has no connection.
  String displayLabel({required bool online}) {
    if (this == OfficerSubmissionStatus.pendingSync && !online) {
      return 'Waiting for internet';
    }
    return label;
  }

  String get rawStatusKey => switch (this) {
    OfficerSubmissionStatus.draft => 'draft',
    OfficerSubmissionStatus.pendingSync => 'pending_sync',
    OfficerSubmissionStatus.submitting => 'syncing',
    OfficerSubmissionStatus.submitted => 'submitted',
    OfficerSubmissionStatus.failed => 'failed',
    OfficerSubmissionStatus.resultAcceptedPendingEvidence => 'processing',
    OfficerSubmissionStatus.complete => 'confirmed',
    OfficerSubmissionStatus.blocked => 'rejected',
    OfficerSubmissionStatus.needsAttention => 'needs_attention',
  };

  /// Stored records. Opening these must show the saved submission, not a new
  /// evidence-entry form.
  bool get opensStoredSubmissionDetail =>
      this == OfficerSubmissionStatus.submitted ||
      this == OfficerSubmissionStatus.complete;
}

class ContestParty {
  const ContestParty({
    required this.id,
    required this.name,
    required this.abbreviation,
    this.logoUrl,
  });

  final String id;
  final String name;
  final String abbreviation;
  final String? logoUrl;

  factory ContestParty.fromApi(Map<String, Object?> json) {
    return ContestParty(
      id: '${json['id'] ?? ''}',
      name: '${json['name'] ?? ''}',
      abbreviation: '${json['acronym'] ?? json['abbreviation'] ?? ''}',
      logoUrl: json['logoUrl'] as String?,
    );
  }
}

class OfficerContest {
  const OfficerContest({
    required this.id,
    required this.electionId,
    required this.name,
    required this.parties,
    this.alreadySubmitted = false,
    this.existingSubmissionId,
    this.position,
  });

  final String id;
  final String electionId;
  final String name;
  final List<ContestParty> parties;
  final bool alreadySubmitted;
  final String? existingSubmissionId;
  final String? position;

  factory OfficerContest.fromApi(Map<String, Object?> json) {
    final rawParties = json['parties'];
    final parties = <ContestParty>[];
    if (rawParties is List) {
      for (final item in rawParties) {
        if (item is Map) {
          parties.add(ContestParty.fromApi(Map<String, Object?>.from(item)));
        }
      }
    }
    return OfficerContest(
      id: '${json['id'] ?? ''}',
      electionId: '${json['electionId'] ?? ''}',
      name: '${json['name'] ?? ''}',
      position: json['position'] as String?,
      alreadySubmitted: json['alreadySubmitted'] == true,
      existingSubmissionId: json['existingSubmissionId'] as String?,
      parties: parties,
    );
  }
}

class OfficerElection {
  const OfficerElection({
    required this.id,
    required this.name,
    required this.dateLabel,
    required this.status,
    required this.contests,
    this.contestDetails = const [],
    this.eligibleContestCount = 0,
  });

  final String id;
  final String name;
  final String dateLabel;
  final String status;
  /// Display names (legacy convenience). Prefer [contestDetails].
  final List<String> contests;
  final List<OfficerContest> contestDetails;
  final int eligibleContestCount;

  bool get isOpen => status == 'Open' || status.toUpperCase() == 'OPEN';
  bool get isClosed => status == 'Closed' || status.toUpperCase() == 'CLOSED';
  bool get isAvailable => isOpen && (contestDetails.isNotEmpty || contests.isNotEmpty);

  factory OfficerElection.fromEligibleApi(Map<String, Object?> json) {
    final date = '${json['electionDate'] ?? ''}';
    return OfficerElection(
      id: '${json['id'] ?? ''}',
      name: '${json['name'] ?? ''}',
      dateLabel: date.isEmpty ? '—' : date,
      status: 'Open',
      contests: const [],
      contestDetails: const [],
      eligibleContestCount: (json['eligibleContestCount'] as num?)?.toInt() ?? 0,
    );
  }
}

class EvidenceFile {
  EvidenceFile({
    required this.id,
    required this.localPath,
    required this.fileName,
    required this.mimeType,
    this.byteSize,
    this.durationLabel,
    this.uploadState = EvidenceUploadState.localOnly,
  });

  final String id;
  String localPath;
  String fileName;
  String mimeType;
  int? byteSize;
  String? durationLabel;
  EvidenceUploadState uploadState;

  String get sizeLabel {
    final size = byteSize;
    if (size == null) return 'Size unknown';
    if (size < 1024) return '$size B';
    if (size < 1024 * 1024) return '${(size / 1024).toStringAsFixed(1)} KB';
    return '${(size / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  Map<String, Object?> toJson() => {
    'id': id,
    'localPath': localPath,
    'fileName': fileName,
    'mimeType': mimeType,
    'byteSize': byteSize,
    'durationLabel': durationLabel,
    'uploadState': uploadState.name,
  };

  factory EvidenceFile.fromJson(Map<String, dynamic> json) {
    return EvidenceFile(
      id: json['id'] as String,
      localPath: json['localPath'] as String,
      fileName: json['fileName'] as String,
      mimeType: json['mimeType'] as String,
      byteSize: json['byteSize'] as int?,
      durationLabel: json['durationLabel'] as String?,
      uploadState: EvidenceUploadState.values.firstWhere(
        (item) => item.name == json['uploadState'],
        orElse: () => EvidenceUploadState.localOnly,
      ),
    );
  }
}

enum EvidenceUploadState {
  localOnly,
  uploading,
  uploaded,
  verifying,
  verified,
  rejected,
  failed,
}

extension EvidenceUploadStateX on EvidenceUploadState {
  String get label => switch (this) {
    EvidenceUploadState.localOnly => 'Saved on this device',
    EvidenceUploadState.uploading => 'Uploading evidence',
    EvidenceUploadState.uploaded => 'Uploaded — awaiting verification',
    EvidenceUploadState.verifying => 'Verifying evidence',
    EvidenceUploadState.verified => 'Verified',
    EvidenceUploadState.rejected => 'Rejected',
    EvidenceUploadState.failed => 'Upload failed',
  };
}

class ResultDraft {
  ResultDraft({
    required this.id,
    required this.electionId,
    required this.contest,
    required this.pollingUnitId,
    required this.updatedAt,
    required this.ownerUserId,
    this.electionName,
    this.contestId,
    this.status = OfficerSubmissionStatus.draft,
    this.registeredVoters,
    this.accreditedVoters,
    this.ballotPapersIssued,
    this.unusedBallotPapers,
    this.spoiltBallotPapers,
    this.rejectedBallots,
    Map<String, int>? partyVotes,
    this.ec8aImage,
    this.declarationVideo,
    List<EvidenceFile>? supportingDocuments,
    this.submissionReference,
    this.serverSubmissionId,
    this.idempotencyKey,
    this.payloadHash,
    this.serverSubmittedAt,
    this.lastError,
    this.lastSyncAttemptAt,
  }) : partyVotes = partyVotes ?? {},
       supportingDocuments = supportingDocuments ?? [];

  final String id;
  /// Immutable authenticated user id that owns this local draft.
  String ownerUserId;
  String electionId;
  String? electionName;
  /// Display name of the contest (legacy field).
  String contest;
  /// Server contest UUID — required for Phase 6 submit.
  String? contestId;
  String pollingUnitId;
  DateTime updatedAt;
  OfficerSubmissionStatus status;
  String? idempotencyKey;
  String? payloadHash;
  String? serverSubmissionId;

  int? registeredVoters;
  int? accreditedVoters;
  int? ballotPapersIssued;
  int? unusedBallotPapers;
  int? spoiltBallotPapers;
  int? rejectedBallots;
  Map<String, int> partyVotes;

  EvidenceFile? ec8aImage;
  EvidenceFile? declarationVideo;
  List<EvidenceFile> supportingDocuments;

  String? submissionReference;
  DateTime? serverSubmittedAt;
  String? lastError;
  DateTime? lastSyncAttemptAt;

  int get totalValidVotes =>
      partyVotes.values.fold(0, (sum, votes) => sum + votes);

  bool get hasRequiredEvidence => ec8aImage != null && declarationVideo != null;

  bool get hasResultsEntered =>
      registeredVoters != null &&
      accreditedVoters != null &&
      ballotPapersIssued != null &&
      unusedBallotPapers != null &&
      spoiltBallotPapers != null &&
      rejectedBallots != null &&
      partyVotes.isNotEmpty;

  bool get isEditable =>
      status != OfficerSubmissionStatus.submitted &&
      status != OfficerSubmissionStatus.submitting &&
      status != OfficerSubmissionStatus.resultAcceptedPendingEvidence &&
      status != OfficerSubmissionStatus.complete &&
      status != OfficerSubmissionStatus.blocked;

  bool get isServerConfirmed =>
      status == OfficerSubmissionStatus.submitted ||
      status == OfficerSubmissionStatus.resultAcceptedPendingEvidence ||
      status == OfficerSubmissionStatus.complete;

  Map<String, Object?> toJson() => {
    'id': id,
    'ownerUserId': ownerUserId,
    'electionId': electionId,
    if (electionName != null) 'electionName': electionName,
    'contest': contest,
    'contestId': contestId,
    'pollingUnitId': pollingUnitId,
    'updatedAt': updatedAt.toIso8601String(),
    'status': status.name,
    'registeredVoters': registeredVoters,
    'accreditedVoters': accreditedVoters,
    'ballotPapersIssued': ballotPapersIssued,
    'unusedBallotPapers': unusedBallotPapers,
    'spoiltBallotPapers': spoiltBallotPapers,
    'rejectedBallots': rejectedBallots,
    'partyVotes': partyVotes,
    'ec8aImage': ec8aImage?.toJson(),
    'declarationVideo': declarationVideo?.toJson(),
    'supportingDocuments': supportingDocuments
        .map((item) => item.toJson())
        .toList(),
    'submissionReference': submissionReference,
    'serverSubmissionId': serverSubmissionId,
    'idempotencyKey': idempotencyKey,
    'payloadHash': payloadHash,
    'serverSubmittedAt': serverSubmittedAt?.toIso8601String(),
    'lastError': lastError,
    'lastSyncAttemptAt': lastSyncAttemptAt?.toIso8601String(),
  };

  factory ResultDraft.fromJson(Map<String, dynamic> json) {
    final partyRaw = json['partyVotes'];
    final partyVotes = <String, int>{};
    if (partyRaw is Map) {
      partyRaw.forEach((key, value) {
        partyVotes['$key'] = (value as num).toInt();
      });
    }
    return ResultDraft(
      id: json['id'] as String,
      ownerUserId: (json['ownerUserId'] as String?)?.trim() ?? '',
      electionId: json['electionId'] as String,
      electionName: json['electionName'] as String?,
      contest: json['contest'] as String,
      contestId: json['contestId'] as String?,
      pollingUnitId: json['pollingUnitId'] as String,
      updatedAt: DateTime.parse(json['updatedAt'] as String),
      status: OfficerSubmissionStatus.values.firstWhere(
        (item) => item.name == json['status'],
        orElse: () => OfficerSubmissionStatus.draft,
      ),
      registeredVoters: json['registeredVoters'] as int?,
      accreditedVoters: json['accreditedVoters'] as int?,
      ballotPapersIssued: json['ballotPapersIssued'] as int?,
      unusedBallotPapers: json['unusedBallotPapers'] as int?,
      spoiltBallotPapers: json['spoiltBallotPapers'] as int?,
      rejectedBallots: json['rejectedBallots'] as int?,
      partyVotes: partyVotes,
      ec8aImage: json['ec8aImage'] == null
          ? null
          : EvidenceFile.fromJson(
              Map<String, dynamic>.from(json['ec8aImage'] as Map),
            ),
      declarationVideo: json['declarationVideo'] == null
          ? null
          : EvidenceFile.fromJson(
              Map<String, dynamic>.from(json['declarationVideo'] as Map),
            ),
      supportingDocuments: (json['supportingDocuments'] as List? ?? [])
          .map(
            (item) =>
                EvidenceFile.fromJson(Map<String, dynamic>.from(item as Map)),
          )
          .toList(),
      submissionReference: json['submissionReference'] as String?,
      serverSubmissionId: json['serverSubmissionId'] as String?,
      idempotencyKey: json['idempotencyKey'] as String?,
      payloadHash: json['payloadHash'] as String?,
      serverSubmittedAt: json['serverSubmittedAt'] == null
          ? null
          : DateTime.parse(json['serverSubmittedAt'] as String),
      lastError: json['lastError'] as String?,
      lastSyncAttemptAt: json['lastSyncAttemptAt'] == null
          ? null
          : DateTime.parse(json['lastSyncAttemptAt'] as String),
    );
  }
}

class OfficerNotification {
  OfficerNotification({
    required this.id,
    required this.title,
    required this.body,
    required this.timestamp,
    required this.read,
    this.routeHint,
    this.draftId,
  });

  final String id;
  final String title;
  final String body;
  final DateTime timestamp;
  bool read;
  final String? routeHint;
  final String? draftId;
}

class OfficerActivity {
  const OfficerActivity({
    required this.id,
    required this.title,
    required this.detail,
    required this.timestamp,
  });

  final String id;
  final String title;
  final String detail;
  final DateTime timestamp;
}

class NotificationPreferences {
  NotificationPreferences({
    this.pushEnabled = true,
    this.submissionUpdates = true,
    this.electionUpdates = true,
    this.syncIssues = true,
    this.accountSecurity = true,
  });

  bool pushEnabled;
  bool submissionUpdates;
  bool electionUpdates;
  bool syncIssues;
  bool accountSecurity;

  Map<String, Object?> toJson() => {
    'pushEnabled': pushEnabled,
    'submissionUpdates': submissionUpdates,
    'electionUpdates': electionUpdates,
    'syncIssues': syncIssues,
    'accountSecurity': accountSecurity,
  };

  factory NotificationPreferences.fromJson(Map<String, dynamic> json) {
    return NotificationPreferences(
      pushEnabled: json['pushEnabled'] as bool? ?? true,
      submissionUpdates: json['submissionUpdates'] as bool? ?? true,
      electionUpdates: json['electionUpdates'] as bool? ?? true,
      syncIssues: json['syncIssues'] as bool? ?? true,
      accountSecurity: json['accountSecurity'] as bool? ?? true,
    );
  }
}

class HelpArticle {
  const HelpArticle({required this.id, required this.title, required this.body});

  final String id;
  final String title;
  final String body;
}
