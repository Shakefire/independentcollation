import 'dart:convert';
import 'dart:io';

import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/errors/app_exception.dart';
import '../../../core/sync/checksum.dart';
import '../../../core/sync/sync_models.dart';
import '../../../core/sync/sync_service.dart';
import '../../../core/sync/uuid.dart';
import '../models/polling_unit_officer_models.dart';

/// Local Polling Unit Officer UI state and draft persistence.
/// Server confirmation comes only from Phase 6/7 APIs via [SyncService] — never fabricated.
class PollingUnitOfficerStore {
  PollingUnitOfficerStore._();

  static final PollingUnitOfficerStore instance = PollingUnitOfficerStore._();

  static const String appVersion = '1.0.0';
  static const String officerName = 'Fatima Bello';
  static const String officerUserId = 'PUO-BAU-KAT-W04-PU001-0035';
  static const String officerEmail = 'officer@example.com';
  static const String officerPhone = '080X XXX 0035';

  /// Application-configured attachment limits (not invented per submission).
  static const int maxAttachmentBytes = 200 * 1024 * 1024;
  static const int maxImageBytes = maxAttachmentBytes;
  static const int maxVideoBytes = maxAttachmentBytes;
  static const int maxDocumentBytes = maxAttachmentBytes;

  static const String assignedStateId = 'st-bau';
  static const String assignedStateName = 'Bauchi State';
  static const String assignedLgaId = 'lga-kat';
  static const String assignedLgaName = 'Katagum';
  static const String assignedWardId = 'wrd-04';
  static const String assignedWardName = 'Ward 04';
  static const String assignedPollingUnitId = 'pu-001';
  static const String assignedPollingUnitName = 'Central Primary School';
  static const String assignedPollingUnitCode = 'PU 001';

  static const _prefsKey = 'polling_unit_officer_result_drafts_v1';
  static const _legacyPrefsKey = 'election_officer_result_drafts_v1';
  static const _prefsNotifications = 'polling_unit_officer_notif_prefs_v1';

  final List<OfficerElection> elections = const [
    OfficerElection(
      id: 'el-gen',
      name: 'General Election 2027',
      dateLabel: '18 Nov 2026',
      status: 'Open',
      contests: ['Presidential Election'],
    ),
    OfficerElection(
      id: 'el-gov',
      name: 'State Governorship Election 2027',
      dateLabel: '—',
      status: 'Not Available',
      contests: ['Governorship Contest'],
    ),
  ];

  final Map<String, List<ContestParty>> partiesByContest = const {
    'Presidential Election': [
      ContestParty(id: 'pta', name: 'Party A', abbreviation: 'PTA'),
      ContestParty(id: 'ptb', name: 'Party B', abbreviation: 'PTB'),
      ContestParty(id: 'ptc', name: 'Party C', abbreviation: 'PTC'),
      ContestParty(id: 'ptd', name: 'Party D', abbreviation: 'PTD'),
    ],
    'Governorship Contest': [
      ContestParty(id: 'pta', name: 'Party A', abbreviation: 'PTA'),
      ContestParty(id: 'ptb', name: 'Party B', abbreviation: 'PTB'),
      ContestParty(id: 'ptc', name: 'Party C', abbreviation: 'PTC'),
      ContestParty(id: 'ptd', name: 'Party D', abbreviation: 'PTD'),
    ],
    'Governor': [
      ContestParty(id: 'pta', name: 'Party A', abbreviation: 'PTA'),
      ContestParty(id: 'ptb', name: 'Party B', abbreviation: 'PTB'),
      ContestParty(id: 'ptc', name: 'Party C', abbreviation: 'PTC'),
      ContestParty(id: 'ptd', name: 'Party D', abbreviation: 'PTD'),
    ],
  };

  final List<HelpArticle> helpArticles = const [
    HelpArticle(
      id: 'enter-results',
      title: 'Entering Election Results',
      body:
          '1. Open your dashboard.\n'
          '2. Select Enter Election Results.\n'
          '3. Choose an available election.\n'
          '4. Select the relevant contest.\n'
          '5. Enter all required figures.\n'
          '6. Enter party vote totals.\n'
          '7. Save your result form.\n'
          '8. Attach the completed EC8A image.\n'
          '9. Attach the declaration video.\n'
          '10. Add supporting documents.\n'
          '11. Review your entries.\n'
          '12. Confirm and submit.',
    ),
    HelpArticle(
      id: 'ec8a-images',
      title: 'Attaching EC8A Images',
      body:
          'Capture a clear photograph of the completed physical EC8A form. '
          'Ensure the entire form is visible and figures are readable before continuing.',
    ),
    HelpArticle(
      id: 'declaration-video',
      title: 'Recording Declaration Videos',
      body:
          'Record or select the video showing the result declaration at your polling unit. '
          'You can replace the video before final submission.',
    ),
    HelpArticle(
      id: 'supporting-docs',
      title: 'Adding Supporting Documents',
      body:
          'Attach PDF or other supported documents when required. '
          'Multiple documents are allowed. Remove or replace them before submission.',
    ),
    HelpArticle(
      id: 'drafts',
      title: 'Saving Drafts',
      body:
          'Drafts are saved on this device and survive app restarts. '
          'They are not counted as submitted until the server confirms receipt.',
    ),
    HelpArticle(
      id: 'sync',
      title: 'Synchronising Submissions',
      body:
          'Pending work remains on this device until a connection and results API are available. '
          'Retry from Sync when ready. Confirmed submissions cannot be edited.',
    ),
    HelpArticle(
      id: 'history',
      title: 'Viewing Submission History',
      body:
          'Open My Submissions to review drafts, pending sync items, failed items and '
          'server-confirmed submissions for your assigned polling unit.',
    ),
  ];

  final List<ResultDraft> drafts = [];
  NotificationPreferences notificationPreferences = NotificationPreferences();
  DateTime? lastSuccessfulSyncAt;
  bool _loaded = false;

  /// Cached connectivity from the Phase 8 monitor (refresh via [refreshConnectivity]).
  bool get isOnline => _onlineFallback;

  bool _onlineFallback = true;

  Future<void> refreshConnectivity() async {
    final monitor = SyncService.instance.connectivity;
    if (monitor != null) {
      _onlineFallback = await monitor.isOnline;
    }
  }

  void resetForTest() {
    drafts.clear();
    notificationPreferences = NotificationPreferences();
    lastSuccessfulSyncAt = null;
    _loaded = false;
  }

  Future<void> ensureLoaded() async {
    if (_loaded) return;
    final prefs = await SharedPreferences.getInstance();
    var raw = prefs.getString(_prefsKey);
    final hasLegacy = prefs.containsKey(_legacyPrefsKey);
    if ((raw == null || raw.isEmpty) && hasLegacy) {
      raw = prefs.getString(_legacyPrefsKey);
      if (raw != null && raw.isNotEmpty) {
        await prefs.setString(_prefsKey, raw);
      }
      await prefs.remove(_legacyPrefsKey);
    } else if (hasLegacy) {
      await prefs.remove(_legacyPrefsKey);
    }
    drafts.clear();
    if (raw != null && raw.isNotEmpty) {
      final list = jsonDecode(raw) as List<dynamic>;
      for (final item in list) {
        drafts.add(
          ResultDraft.fromJson(Map<String, dynamic>.from(item as Map)),
        );
      }
    }
    final prefsRaw = prefs.getString(_prefsNotifications);
    if (prefsRaw != null && prefsRaw.isNotEmpty) {
      notificationPreferences = NotificationPreferences.fromJson(
        Map<String, dynamic>.from(jsonDecode(prefsRaw) as Map),
      );
    }
    _loaded = true;
  }

  Future<void> _persist() async {
    final prefs = await SharedPreferences.getInstance();
    final encoded = jsonEncode(drafts.map((item) => item.toJson()).toList());
    await prefs.setString(_prefsKey, encoded);
  }

  Future<void> saveNotificationPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _prefsNotifications,
      jsonEncode(notificationPreferences.toJson()),
    );
  }

  OfficerElection? electionById(String id) =>
      elections.where((item) => item.id == id).firstOrNull;

  List<ContestParty> partiesForContest(String contest) =>
      partiesByContest[contest] ?? const [];

  ResultDraft? draftById(String id) =>
      drafts.where((item) => item.id == id).firstOrNull;

  ResultDraft? activeDraftFor({
    required String electionId,
    required String contest,
  }) {
    return drafts
        .where(
          (item) =>
              item.electionId == electionId &&
              item.contest == contest &&
              item.pollingUnitId == assignedPollingUnitId &&
              item.status != OfficerSubmissionStatus.submitted,
        )
        .firstOrNull;
  }

  ResultDraft? confirmedSubmissionFor({
    required String electionId,
    required String contest,
  }) {
    return drafts
        .where(
          (item) =>
              item.electionId == electionId &&
              item.contest == contest &&
              item.pollingUnitId == assignedPollingUnitId &&
              (item.status == OfficerSubmissionStatus.submitted ||
                  item.status ==
                      OfficerSubmissionStatus.resultAcceptedPendingEvidence ||
                  item.status == OfficerSubmissionStatus.complete),
        )
        .firstOrNull;
  }

  OfficerElection? get openElection =>
      elections.where((item) => item.isOpen).firstOrNull;

  List<String> get availableContests {
    final election = openElection;
    if (election == null) return const [];
    return election.contests;
  }

  int get availableContestCount => availableContests.length;

  int get submittedContestCount {
    final contests = availableContests;
    var count = 0;
    final election = openElection;
    if (election == null) return 0;
    for (final contest in contests) {
      if (confirmedSubmissionFor(
            electionId: election.id,
            contest: contest,
          ) !=
          null) {
        count++;
      }
    }
    return count;
  }

  int get outstandingContestCount =>
      (availableContestCount - submittedContestCount).clamp(0, 999);

  int get draftCount =>
      drafts.where((item) => item.status == OfficerSubmissionStatus.draft).length;

  int get pendingSyncCount => drafts
      .where((item) => item.status == OfficerSubmissionStatus.pendingSync)
      .length;

  int get submittingCount => drafts
      .where((item) => item.status == OfficerSubmissionStatus.submitting)
      .length;

  int get failedCount => drafts
      .where((item) => item.status == OfficerSubmissionStatus.failed)
      .length;

  int get submittedCount => drafts
      .where((item) => item.status == OfficerSubmissionStatus.submitted)
      .length;

  List<ResultDraft> get pendingSyncItems => drafts
      .where((item) => item.status == OfficerSubmissionStatus.pendingSync)
      .toList();

  List<ResultDraft> get failedItems => drafts
      .where((item) => item.status == OfficerSubmissionStatus.failed)
      .toList();

  List<OfficerActivity> recentActivity() {
    final items = <OfficerActivity>[];
    final sorted = [...drafts]
      ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    for (final draft in sorted.take(5)) {
      final election = electionById(draft.electionId);
      items.add(
        OfficerActivity(
          id: 'act-${draft.id}-${draft.status.name}',
          title: draft.status.label,
          detail:
              '${election?.name ?? draft.electionId} · ${draft.contest}',
          timestamp: draft.updatedAt,
        ),
      );
    }
    return items;
  }

  /// Notifications are derived only from real local work — never invented events.
  List<OfficerNotification> derivedNotifications() {
    final items = <OfficerNotification>[];
    for (final draft in pendingSyncItems) {
      if (!notificationPreferences.syncIssues) continue;
      items.add(
        OfficerNotification(
          id: 'n-pending-${draft.id}',
          title: 'Pending synchronization',
          body:
              '${draft.contest} is saved on this device and waiting to sync when the results API is available.',
          timestamp: draft.updatedAt,
          read: false,
          routeHint: 'sync',
          draftId: draft.id,
        ),
      );
    }
    for (final draft in failedItems) {
      if (!notificationPreferences.syncIssues) continue;
      items.add(
        OfficerNotification(
          id: 'n-failed-${draft.id}',
          title: 'Submission issue',
          body:
              draft.lastError ??
              'A submission for ${draft.contest} requires attention.',
          timestamp: draft.updatedAt,
          read: false,
          routeHint: 'submissions',
          draftId: draft.id,
        ),
      );
    }
    for (final draft in drafts.where(
      (item) => item.status == OfficerSubmissionStatus.submitted,
    )) {
      if (!notificationPreferences.submissionUpdates) continue;
      items.add(
        OfficerNotification(
          id: 'n-submitted-${draft.id}',
          title: 'Result submitted',
          body:
              'Your submission for ${draft.contest} was received successfully.',
          timestamp: draft.serverSubmittedAt ?? draft.updatedAt,
          read: true,
          routeHint: 'submissions',
          draftId: draft.id,
        ),
      );
    }
    items.sort((a, b) => b.timestamp.compareTo(a.timestamp));
    return items;
  }

  int unreadNotificationCount() =>
      derivedNotifications().where((item) => !item.read).length;

  /// Fixture contest IDs until eligible-contest API wiring replaces them.
  static const Map<String, String> fixtureContestIds = {
    'Presidential Election': '11111111-1111-4111-8111-111111111111',
    'Governorship Contest': '22222222-2222-4222-8222-222222222222',
    'Governor': '33333333-3333-4333-8333-333333333333',
  };

  String? contestIdForName(String contest) => fixtureContestIds[contest];

  Future<ResultDraft> startOrResumeDraft({
    required String electionId,
    required String contest,
    String? contestId,
  }) async {
    await ensureLoaded();
    final existing = activeDraftFor(electionId: electionId, contest: contest);
    if (existing != null) {
      existing.contestId ??= contestId ?? contestIdForName(contest);
      await _persist();
      return existing;
    }

    final draft = ResultDraft(
      id: newUuidV4(),
      electionId: electionId,
      contest: contest,
      contestId: contestId ?? contestIdForName(contest),
      pollingUnitId: assignedPollingUnitId,
      updatedAt: DateTime.now().toUtc(),
    );
    drafts.insert(0, draft);
    await _persist();
    return draft;
  }

  Future<void> saveDraft(ResultDraft draft) async {
    draft.updatedAt = DateTime.now().toUtc();
    if (draft.status == OfficerSubmissionStatus.submitted) {
      return;
    }
    if (draft.status != OfficerSubmissionStatus.submitting &&
        draft.status != OfficerSubmissionStatus.pendingSync &&
        draft.status != OfficerSubmissionStatus.failed) {
      draft.status = OfficerSubmissionStatus.draft;
    }
    final index = drafts.indexWhere((item) => item.id == draft.id);
    if (index >= 0) {
      drafts[index] = draft;
    } else {
      drafts.insert(0, draft);
    }
    await _persist();
  }

  Future<SubmitAttemptResult> attemptSubmit(ResultDraft draft) async {
    if (draft.isServerConfirmed &&
        draft.status == OfficerSubmissionStatus.complete) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.alreadySubmitted,
        message: 'This result has already been submitted.',
      );
    }
    if (draft.status == OfficerSubmissionStatus.submitting) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.inProgress,
        message: 'This result is already being submitted.',
      );
    }
    if (!draft.hasResultsEntered) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.validationFailed,
        message:
            'Complete all voter, ballot and party figures before submitting.',
      );
    }
    if (!draft.hasRequiredEvidence) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.validationFailed,
        message:
            'Attach the EC8A image and declaration video before submitting.',
      );
    }

    final contestId = draft.contestId;
    if (contestId == null || contestId.isEmpty) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.validationFailed,
        message:
            'This draft is missing a contest identifier. Re-select the contest and try again.',
      );
    }

    draft.status = OfficerSubmissionStatus.submitting;
    draft.lastError = null;
    draft.lastSyncAttemptAt = DateTime.now().toUtc();
    draft.idempotencyKey ??= newUuidV4();
    await _persist();

    final sync = SyncService.instance;
    if (!sync.isReady || sync.engine == null) {
      draft.status = OfficerSubmissionStatus.pendingSync;
      draft.lastError =
          'Saved on this device. Synchronization starts when the sync service is available.';
      await _persist();
      return SubmitAttemptResult(
        outcome: SubmitOutcome.pendingSync,
        message: draft.lastError!,
      );
    }

    try {
      await refreshConnectivity();
      final evidenceRows = await _buildEvidenceRecords(draft);
      final payload = <String, Object?>{
        'voterStatistics': {
          'registeredVoters': draft.registeredVoters,
          'accreditedVoters': draft.accreditedVoters,
          'ballotPapersIssued': draft.ballotPapersIssued,
          'unusedBallotPapers': draft.unusedBallotPapers,
          'spoiltBallotPapers': draft.spoiltBallotPapers,
          'rejectedBallots': draft.rejectedBallots,
        },
        'partyVotes': draft.partyVotes.entries
            .map((e) => {'partyId': e.key, 'votes': e.value})
            .toList(),
      };

      final record = await sync.engine!.confirmForSync(
        localId: draft.id,
        electionId: draft.electionId,
        contestId: contestId,
        contestName: draft.contest,
        pollingUnitId: draft.pollingUnitId,
        resultPayload: payload,
        evidence: evidenceRows,
        existingIdempotencyKey: draft.idempotencyKey,
      );

      draft.idempotencyKey = record.idempotencyKey;
      draft.payloadHash = record.payloadHash;
      draft.serverSubmissionId = record.serverSubmissionId;
      draft.submissionReference = record.confirmedReceiptReference;
      draft.status = isOnline
          ? OfficerSubmissionStatus.submitting
          : OfficerSubmissionStatus.pendingSync;
      draft.lastError = isOnline
          ? null
          : 'Waiting for internet. Your result stays on this device until it can be sent.';
      await _persist();

      await sync.triggerSync();
      await _mirrorSyncStatus(draft);

      if (draft.status == OfficerSubmissionStatus.complete) {
        return const SubmitAttemptResult(
          outcome: SubmitOutcome.success,
          message: 'Submission complete. The server confirmed your result and evidence.',
        );
      }
      if (draft.status == OfficerSubmissionStatus.submitted ||
          draft.status ==
              OfficerSubmissionStatus.resultAcceptedPendingEvidence) {
        return const SubmitAttemptResult(
          outcome: SubmitOutcome.success,
          message:
              'Result received by server. Evidence upload or verification is still in progress.',
        );
      }
      if (draft.status == OfficerSubmissionStatus.blocked) {
        return SubmitAttemptResult(
          outcome: SubmitOutcome.failed,
          message: draft.lastError ?? 'Submission blocked.',
        );
      }
      return SubmitAttemptResult(
        outcome: SubmitOutcome.pendingSync,
        message: draft.lastError ??
            'Synchronization is in progress. Check Sync for live status.',
      );
    } on AppException catch (error) {
      draft.status = error.permanent
          ? OfficerSubmissionStatus.needsAttention
          : OfficerSubmissionStatus.failed;
      draft.lastError = error.message;
      await _persist();
      return SubmitAttemptResult(
        outcome: SubmitOutcome.failed,
        message: error.message,
      );
    }
  }

  Future<List<LocalEvidenceRecord>> _buildEvidenceRecords(ResultDraft draft) async {
    final now = DateTime.now().toUtc();
    final rows = <LocalEvidenceRecord>[];

    Future<LocalEvidenceRecord?> fromFile(
      EvidenceFile? file,
      LocalEvidenceCategory category,
    ) async {
      if (file == null) return null;
      final path = file.localPath;
      final length = file.byteSize ?? await File(path).length();
      final checksum = await sha256FileHex(path);
      return LocalEvidenceRecord(
        localId: file.id,
        localSubmissionId: draft.id,
        category: category,
        localFilePath: path,
        fileSizeBytes: length,
        mimeType: file.mimeType,
        checksumSha256: checksum,
        uploadStatus: LocalEvidenceUploadStatus.localOnly,
        createdAt: now,
        updatedAt: now,
        originalFilename: file.fileName,
      );
    }

    final ec8a = await fromFile(draft.ec8aImage, LocalEvidenceCategory.ec8aImage);
    final video =
        await fromFile(draft.declarationVideo, LocalEvidenceCategory.declarationVideo);
    if (ec8a != null) rows.add(ec8a);
    if (video != null) rows.add(video);
    for (final doc in draft.supportingDocuments) {
      final row =
          await fromFile(doc, LocalEvidenceCategory.supportingDocument);
      if (row != null) rows.add(row);
    }
    return rows;
  }

  Future<void> _mirrorSyncStatus(ResultDraft draft) async {
    final repo = SyncService.instance.repository;
    if (repo == null) return;
    final record = await repo.getSubmission(draft.id);
    if (record == null) return;
    draft.serverSubmissionId = record.serverSubmissionId;
    draft.submissionReference = record.confirmedReceiptReference;
    draft.lastError = record.lastErrorDescription;
    draft.lastSyncAttemptAt = record.lastSyncAttemptAt;
    draft.status = switch (record.localStatus) {
      LocalSubmissionStatus.draft => OfficerSubmissionStatus.draft,
      LocalSubmissionStatus.readyToSync ||
      LocalSubmissionStatus.waitingForInternet =>
        OfficerSubmissionStatus.pendingSync,
      LocalSubmissionStatus.preparing ||
      LocalSubmissionStatus.sendingResult =>
        OfficerSubmissionStatus.submitting,
      LocalSubmissionStatus.resultAccepted ||
      LocalSubmissionStatus.uploadingEvidence ||
      LocalSubmissionStatus.verifyingEvidence =>
        OfficerSubmissionStatus.resultAcceptedPendingEvidence,
      LocalSubmissionStatus.complete => OfficerSubmissionStatus.complete,
      LocalSubmissionStatus.needsAttention =>
        OfficerSubmissionStatus.needsAttention,
      LocalSubmissionStatus.blocked => OfficerSubmissionStatus.blocked,
      LocalSubmissionStatus.failed => OfficerSubmissionStatus.failed,
    };
    if (record.localStatus == LocalSubmissionStatus.complete ||
        record.localStatus == LocalSubmissionStatus.resultAccepted) {
      draft.serverSubmittedAt ??= record.updatedAt;
    }
    lastSuccessfulSyncAt =
        SyncService.instance.engine?.lastSuccessfulSyncAt ?? lastSuccessfulSyncAt;
    await _persist();
  }

  Future<void> markFailed(ResultDraft draft, String message) async {
    draft.status = OfficerSubmissionStatus.failed;
    draft.lastError = message;
    draft.lastSyncAttemptAt = DateTime.now().toUtc();
    await _persist();
  }

  Future<SubmitAttemptResult> retrySync(ResultDraft draft) =>
      attemptSubmit(draft);

  Future<void> markPendingSync(ResultDraft draft) async {
    if (draft.status == OfficerSubmissionStatus.submitted) return;
    draft.status = OfficerSubmissionStatus.pendingSync;
    draft.lastError ??=
        'Saved as pending sync. Submission will complete when the results API is available.';
    await _persist();
  }
}

enum SubmitOutcome {
  pendingSync,
  validationFailed,
  alreadySubmitted,
  inProgress,
  success,
  failed,
}

class SubmitAttemptResult {
  const SubmitAttemptResult({required this.outcome, required this.message});

  final SubmitOutcome outcome;
  final String message;
}
