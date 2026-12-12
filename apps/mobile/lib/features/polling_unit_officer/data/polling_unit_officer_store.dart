import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/errors/app_exception.dart';
import '../../../core/network/api_client.dart';
import '../../../core/sync/checksum.dart';
import '../../../core/sync/sync_models.dart';
import '../../../core/sync/sync_service.dart';
import '../../../core/sync/uuid.dart';
import '../../../shared/models/auth_session.dart';
import '../models/polling_unit_officer_models.dart';
import 'evidence_filename.dart';

/// Local Polling Unit Officer UI state and draft persistence.
/// Server confirmation comes only from Phase 6/7 APIs via [SyncService] — never fabricated.
class PollingUnitOfficerStore extends ChangeNotifier {
  PollingUnitOfficerStore._();

  static final PollingUnitOfficerStore instance = PollingUnitOfficerStore._();

  static const String appVersion = '1.0.2';

  /// Application-configured attachment limits (aligned with backend evidence policy).
  static const int maxImageBytes = 8 * 1024 * 1024;
  static const int maxVideoBytes = 300 * 1024 * 1024;
  static const int maxDocumentBytes = 10 * 1024 * 1024;
  static const int maxAttachmentBytes = maxVideoBytes;

  static const _legacyPrefsKeyV1 = 'polling_unit_officer_result_drafts_v1';
  static const _legacyPrefsKeyV0 = 'election_officer_result_drafts_v1';
  static const _legacyPrefsNotifications = 'polling_unit_officer_notif_prefs_v1';

  static String draftsPrefsKeyFor(String userId) =>
      'polling_unit_officer_result_drafts_v2_$userId';

  static String notificationsPrefsKeyFor(String userId) =>
      'polling_unit_officer_notif_prefs_v2_$userId';

  AuthUser? _user;
  ApiClient? _api;
  String? _boundUserId;
  String? _catalogError;
  bool _catalogLoading = true;

  /// Authoritative authenticated identity — never a fixture.
  AuthUser? get user => _user;
  ApiClient? get api => _api;
  String get officerName => _user?.fullName ?? '—';
  String get officerUserId => _user?.displayLoginId ?? '—';
  String get officerEmail => _user?.email ?? '—';
  String get assignedStateId => _user?.assignedStateId ?? '';
  String get assignedStateName => _user?.assignedStateName ?? '—';
  String get assignedLgaId => _user?.assignedLgaId ?? '';
  String get assignedLgaName => _user?.assignedLgaName ?? '—';
  String get assignedWardId => _user?.assignedWardId ?? '';
  String get assignedWardName => _user?.assignedWardName ?? '—';
  String get assignedPollingUnitId => _user?.assignedPollingUnitId ?? '';
  String get assignedPollingUnitName =>
      _user?.assignedPollingUnitName ?? '—';
  String get assignedPollingUnitCode => assignedPollingUnitId;
  String? get catalogError => _catalogError;
  bool get catalogLoading => _catalogLoading;

  final List<OfficerElection> elections = [];
  final Map<String, List<ContestParty>> partiesByContestId = {};
  final Map<String, List<ContestParty>> partiesByContestName = {};

  Future<void> bindSession({
    required AuthUser user,
    required ApiClient api,
  }) async {
    final switched = _boundUserId != null && _boundUserId != user.id;
    _user = user;
    _api = api;
    SyncService.instance.bindOwnerUserId(user.id);
    if (switched || _boundUserId == null) {
      // Drop previous account's in-memory state before loading the new owner.
      drafts.clear();
      elections.clear();
      partiesByContestId.clear();
      partiesByContestName.clear();
      _catalogError = null;
      _catalogLoading = true;
      _loaded = false;
      _boundUserId = user.id;
      await ensureLoaded();
    } else {
      _boundUserId = user.id;
    }
  }

  void clearSession() {
    _user = null;
    _boundUserId = null;
    elections.clear();
    partiesByContestId.clear();
    partiesByContestName.clear();
    _catalogError = null;
    _catalogLoading = true;
    // Keep other accounts' drafts on disk; clear only in-memory working set.
    drafts.clear();
    _loaded = false;
    SyncService.instance.bindOwnerUserId(null);
    notifyListeners();
  }

  Future<void> refreshEligibleCatalog() async {
    final api = _api;
    if (api == null) {
      _catalogError = 'API client is not configured.';
      notifyListeners();
      return;
    }
    _catalogLoading = true;
    _catalogError = null;
    try {
      final items = await api.listEligibleElections();
      elections
        ..clear()
        ..addAll(items.map(OfficerElection.fromEligibleApi));
      partiesByContestId.clear();
      partiesByContestName.clear();

      final enriched = <OfficerElection>[];
      for (final election in List<OfficerElection>.from(elections)) {
        try {
          final contests = await api.listEligibleContests(election.id);
          final details = contests.map(OfficerContest.fromApi).toList();
          for (final contest in details) {
            partiesByContestId[contest.id] = contest.parties;
            partiesByContestName[contest.name] = contest.parties;
          }
          enriched.add(
            OfficerElection(
              id: election.id,
              name: election.name,
              dateLabel: election.dateLabel,
              status: election.status,
              contests: details.map((c) => c.name).toList(),
              contestDetails: details,
              eligibleContestCount: details.length,
            ),
          );
        } catch (error) {
          enriched.add(election);
          _catalogError ??= error is AppException
              ? error.message
              : 'Could not load contests for ${election.name}.';
        }
      }
      elections
        ..clear()
        ..addAll(enriched);
      if (elections.isEmpty) {
        _catalogError =
            'No open election is available for your assigned polling unit.';
      } else {
        await _reconcileServerSubmissions(api);
      }
    } catch (error) {
      elections.clear();
      partiesByContestId.clear();
      partiesByContestName.clear();
      _catalogError = error is AppException
          ? error.message
          : 'Could not load eligible elections.';
    } finally {
      _catalogLoading = false;
      notifyListeners();
    }
  }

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
    _boundUserId = null;
    _user = null;
    _api = null;
    elections.clear();
    partiesByContestId.clear();
    partiesByContestName.clear();
    _catalogError = null;
  }

  Future<void> ensureLoaded() async {
    final user = _user;
    if (user == null) return;
    if (_loaded && _boundUserId == user.id) return;
    final prefs = await SharedPreferences.getInstance();
    final key = draftsPrefsKeyFor(user.id);
    var raw = prefs.getString(key);
    drafts.clear();
    if (raw != null && raw.isNotEmpty) {
      final list = jsonDecode(raw) as List<dynamic>;
      for (final item in list) {
        final draft = ResultDraft.fromJson(
          Map<String, dynamic>.from(item as Map),
        );
        if (draft.ownerUserId.isEmpty) {
          draft.ownerUserId = user.id;
        }
        if (draft.ownerUserId == user.id) {
          drafts.add(draft);
        }
      }
    } else {
      await _migrateLegacyDrafts(prefs, user);
    }
    final notifKey = notificationsPrefsKeyFor(user.id);
    var prefsRaw = prefs.getString(notifKey);
    if ((prefsRaw == null || prefsRaw.isEmpty) &&
        prefs.containsKey(_legacyPrefsNotifications)) {
      prefsRaw = prefs.getString(_legacyPrefsNotifications);
      if (prefsRaw != null && prefsRaw.isNotEmpty) {
        await prefs.setString(notifKey, prefsRaw);
      }
    }
    if (prefsRaw != null && prefsRaw.isNotEmpty) {
      notificationPreferences = NotificationPreferences.fromJson(
        Map<String, dynamic>.from(jsonDecode(prefsRaw) as Map),
      );
    } else {
      notificationPreferences = NotificationPreferences();
    }
    _boundUserId = user.id;
    _loaded = true;
  }

  Future<void> _migrateLegacyDrafts(
    SharedPreferences prefs,
    AuthUser user,
  ) async {
    for (final legacyKey in [_legacyPrefsKeyV1, _legacyPrefsKeyV0]) {
      final raw = prefs.getString(legacyKey);
      if (raw == null || raw.isEmpty) continue;
      final remaining = <Map<String, dynamic>>[];
      final claimed = <ResultDraft>[];
      final list = jsonDecode(raw) as List<dynamic>;
      for (final item in list) {
        final map = Map<String, dynamic>.from(item as Map);
        final draft = ResultDraft.fromJson(map);
        final ownedByUser =
            draft.ownerUserId == user.id ||
            (draft.ownerUserId.isEmpty &&
                draft.pollingUnitId == user.assignedPollingUnitId);
        if (ownedByUser) {
          draft.ownerUserId = user.id;
          claimed.add(draft);
        } else {
          remaining.add(map);
        }
      }
      if (claimed.isNotEmpty) {
        drafts.addAll(claimed);
        await _persist();
      }
      if (remaining.isEmpty) {
        await prefs.remove(legacyKey);
      } else {
        await prefs.setString(legacyKey, jsonEncode(remaining));
      }
    }
  }

  Future<void> _persist() async {
    final user = _user;
    if (user == null) return;
    final prefs = await SharedPreferences.getInstance();
    final owned = drafts
        .where((item) => item.ownerUserId == user.id)
        .map((item) => item.toJson())
        .toList();
    await prefs.setString(draftsPrefsKeyFor(user.id), jsonEncode(owned));
    notifyListeners();
  }

  /// Visible drafts for the bound account only.
  List<ResultDraft> get ownedDrafts {
    final userId = _user?.id;
    if (userId == null) return const [];
    return drafts.where((item) => item.ownerUserId == userId).toList();
  }

  Future<void> saveNotificationPreferences() async {
    final user = _user;
    if (user == null) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      notificationsPrefsKeyFor(user.id),
      jsonEncode(notificationPreferences.toJson()),
    );
  }

  OfficerElection? electionById(String id) =>
      elections.where((item) => item.id == id).firstOrNull;

  OfficerContest? contestById(String electionId, String contestId) {
    final election = electionById(electionId);
    if (election == null) return null;
    return election.contestDetails
        .where((item) => item.id == contestId)
        .firstOrNull;
  }

  /// Prefer contest UUID lookup. Name lookup is a fallback for older drafts.
  List<ContestParty> partiesForContest(String contest, {String? contestId}) {
    if (contestId != null && partiesByContestId.containsKey(contestId)) {
      return partiesByContestId[contestId] ?? const [];
    }
    if (partiesByContestId.containsKey(contest)) {
      return partiesByContestId[contest] ?? const [];
    }
    return partiesByContestName[contest] ?? const [];
  }

  ResultDraft? draftById(String id) {
    final userId = _user?.id;
    return ownedDrafts.where((item) {
      if (item.id != id) return false;
      if (userId != null && item.ownerUserId != userId) return false;
      return true;
    }).firstOrNull;
  }

  ResultDraft? activeDraftFor({
    required String electionId,
    required String contest,
    String? contestId,
  }) {
    final userId = _user?.id;
    return ownedDrafts
        .where(
          (item) =>
              (userId == null || item.ownerUserId == userId) &&
              item.electionId == electionId &&
              (contestId != null
                  ? item.contestId == contestId
                  : item.contest == contest) &&
              item.pollingUnitId == assignedPollingUnitId &&
              item.status != OfficerSubmissionStatus.submitted &&
              item.status != OfficerSubmissionStatus.complete,
        )
        .firstOrNull;
  }

  ResultDraft? confirmedSubmissionFor({
    required String electionId,
    required String contest,
    String? contestId,
  }) {
    final userId = _user?.id;
    return ownedDrafts
        .where(
          (item) =>
              (userId == null || item.ownerUserId == userId) &&
              item.electionId == electionId &&
              (contestId != null
                  ? item.contestId == contestId
                  : item.contest == contest) &&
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
    final election = openElection;
    if (election == null) return 0;
    final details = election.contestDetails;
    if (details.isEmpty) {
      var count = 0;
      for (final contest in availableContests) {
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
    var count = 0;
    for (final contest in details) {
      final local = confirmedSubmissionFor(
        electionId: election.id,
        contest: contest.name,
        contestId: contest.id,
      );
      if (contest.alreadySubmitted || local != null) count++;
    }
    return count;
  }

  /// Copies each server-accepted result onto this device so progress, history,
  /// and sync all follow the submission the API already holds.
  Future<void> _reconcileServerSubmissions(ApiClient api) async {
    final user = _user;
    if (user == null) return;
    await ensureLoaded();
    final pollingUnitId = assignedPollingUnitId;
    if (pollingUnitId.isEmpty) return;
    var changed = false;
    for (final election in elections) {
      for (final contest in election.contestDetails) {
        final submissionId = contest.existingSubmissionId;
        if (!contest.alreadySubmitted || submissionId == null || submissionId.isEmpty) {
          continue;
        }
        Map<String, Object?> remote;
        try {
          remote = await api.getSubmission(submissionId);
        } catch (_) {
          continue;
        }
        if ('${remote['status'] ?? ''}'.toUpperCase() == 'DELETED') continue;
        final index = drafts.indexWhere(
          (item) =>
              item.ownerUserId == user.id &&
              item.pollingUnitId == pollingUnitId &&
              item.electionId == election.id &&
              (item.serverSubmissionId == submissionId ||
                  item.contestId == contest.id ||
                  (item.contestId == null && item.contest == contest.name)),
        );
        if (index >= 0 &&
            drafts[index].status == OfficerSubmissionStatus.submitting) {
          continue;
        }
        final draft = index >= 0
            ? drafts[index]
            : ResultDraft(
                id: 'server-$submissionId',
                ownerUserId: user.id,
                electionId: election.id,
                contest: contest.name,
                pollingUnitId: pollingUnitId,
                updatedAt: DateTime.now().toUtc(),
              );
        _applyServerSnapshot(draft, election, contest, remote);
        if (index >= 0) {
          drafts[index] = draft;
        } else {
          drafts.insert(0, draft);
        }
        changed = true;
      }
    }
    if (changed) await _persist();
  }

  void _applyServerSnapshot(
    ResultDraft draft,
    OfficerElection election,
    OfficerContest contest,
    Map<String, Object?> remote,
  ) {
    int? asInt(Object? value) {
      if (value is num) return value.toInt();
      return int.tryParse('${value ?? ''}');
    }

    draft.electionId = election.id;
    draft.electionName = election.name;
    draft.contest = contest.name;
    draft.contestId = contest.id;
    draft.serverSubmissionId = contest.existingSubmissionId;
    final reference = remote['submissionReference']?.toString();
    if (reference != null && reference.isNotEmpty) {
      draft.submissionReference = reference;
    }
    final submittedAt = DateTime.tryParse('${remote['submittedAt'] ?? ''}');
    if (submittedAt != null) draft.serverSubmittedAt = submittedAt;
    final stats = remote['voterStatistics'];
    if (stats is Map) {
      draft.registeredVoters = asInt(stats['registeredVoters']);
      draft.accreditedVoters = asInt(stats['accreditedVoters']);
      draft.ballotPapersIssued = asInt(stats['ballotPapersIssued']);
      draft.unusedBallotPapers = asInt(stats['unusedBallotPapers']);
      draft.spoiltBallotPapers = asInt(stats['spoiltBallotPapers']);
      draft.rejectedBallots = asInt(stats['rejectedBallots']);
    }
    final votes = remote['partyVotes'];
    if (votes is List) {
      draft.partyVotes.clear();
      for (final row in votes) {
        if (row is! Map) continue;
        final partyId = row['partyId']?.toString() ?? '';
        if (partyId.isEmpty) continue;
        draft.partyVotes[partyId] = asInt(row['votes']) ?? 0;
      }
    }
    final verified =
        remote['evidenceVerified'] == true || remote['evidenceStatus'] == 'COMPLETE';
    final evidenceRequired = remote['evidenceRequired'] != false;
    draft.status = verified
        ? OfficerSubmissionStatus.complete
        : evidenceRequired
            ? OfficerSubmissionStatus.resultAcceptedPendingEvidence
            : OfficerSubmissionStatus.submitted;
        draft.lastError = null;
        draft.updatedAt = draft.serverSubmittedAt ?? DateTime.now().toUtc();
        final confirmedAt = draft.serverSubmittedAt ?? DateTime.now().toUtc();
        if (lastSuccessfulSyncAt == null ||
            confirmedAt.isAfter(lastSuccessfulSyncAt!)) {
          lastSuccessfulSyncAt = confirmedAt;
        }
  }

  int get outstandingContestCount =>
      (availableContestCount - submittedContestCount).clamp(0, 999);

  int get draftCount => ownedDrafts
      .where((item) => item.status == OfficerSubmissionStatus.draft)
      .length;

  int get pendingSyncCount => ownedDrafts
      .where((item) => item.status == OfficerSubmissionStatus.pendingSync)
      .length;

  int get submittingCount => ownedDrafts
      .where((item) => item.status == OfficerSubmissionStatus.submitting)
      .length;

  int get failedCount => ownedDrafts
      .where((item) => item.status == OfficerSubmissionStatus.failed)
      .length;

  int get submittedCount =>
      ownedDrafts.where((item) => item.isServerConfirmed).length;

  List<ResultDraft> get pendingSyncItems => ownedDrafts
      .where((item) => item.status == OfficerSubmissionStatus.pendingSync)
      .toList();

  List<ResultDraft> get failedItems => ownedDrafts
      .where((item) => item.status == OfficerSubmissionStatus.failed)
      .toList();

  List<OfficerActivity> recentActivity() {
    final items = <OfficerActivity>[];
    final sorted = [...ownedDrafts]
      ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    for (final draft in sorted.take(5)) {
      final election = electionById(draft.electionId);
      items.add(
        OfficerActivity(
          id: 'act-${draft.id}-${draft.status.name}',
          title: draft.status.displayLabel(online: isOnline),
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
    for (final draft in ownedDrafts.where(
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

  Future<ResultDraft> startOrResumeDraft({
    required String electionId,
    required String contest,
    required String contestId,
    String? electionName,
  }) async {
    await ensureLoaded();
    final user = _user;
    if (user == null) {
      throw const AppException(
        code: 'NOT_AUTHENTICATED',
        message: 'Sign in again before entering results.',
      );
    }
    final puId = assignedPollingUnitId;
    if (puId.isEmpty) {
      throw const AppException(
        code: 'NO_ASSIGNMENT',
        message:
            'Your account has no assigned polling unit. Contact an administrator.',
      );
    }
    final existing = activeDraftFor(
      electionId: electionId,
      contest: contest,
      contestId: contestId,
    );
    if (existing != null) {
      existing.ownerUserId = user.id;
      existing.contestId = contestId;
      existing.electionName ??= electionName ?? electionById(electionId)?.name;
      existing.pollingUnitId = puId;
      await _persist();
      return existing;
    }

    final draft = ResultDraft(
      id: newUuidV4(),
      ownerUserId: user.id,
      electionId: electionId,
      electionName: electionName ?? electionById(electionId)?.name,
      contest: contest,
      contestId: contestId,
      pollingUnitId: puId,
      updatedAt: DateTime.now().toUtc(),
    );
    drafts.insert(0, draft);
    await _persist();
    return draft;
  }

  Future<void> saveDraft(ResultDraft draft) async {
    final user = _user;
    if (user == null) {
      throw const AppException(
        code: 'NOT_AUTHENTICATED',
        message: 'Sign in again before saving a draft.',
      );
    }
    if (draft.ownerUserId.isNotEmpty && draft.ownerUserId != user.id) {
      throw const AppException(
        code: 'OWNERSHIP_MISMATCH',
        message: 'This draft belongs to another account and cannot be saved here.',
        permanent: true,
      );
    }
    draft.ownerUserId = user.id;
    draft.updatedAt = DateTime.now().toUtc();
    if (!draft.isServerConfirmed &&
        draft.status != OfficerSubmissionStatus.submitting &&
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
    final user = _user;
    if (user == null) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.failed,
        message: 'Sign in again before submitting.',
      );
    }
    if (draft.ownerUserId.isNotEmpty && draft.ownerUserId != user.id) {
      return const SubmitAttemptResult(
        outcome: SubmitOutcome.failed,
        message:
            'This draft belongs to another account and cannot be submitted with the current sign-in.',
      );
    }
    draft.ownerUserId = user.id;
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
      return _rejectUnsendable(
        draft,
        'Complete all voter, ballot and party figures before submitting.',
      );
    }
    if (!draft.hasRequiredEvidence) {
      return _rejectUnsendable(
        draft,
        'Attach the EC8A image and declaration video before submitting.',
      );
    }

    final contestId = draft.contestId;
    if (contestId == null || contestId.isEmpty) {
      return _rejectUnsendable(
        draft,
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
        ownerUserId: user.id,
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
      String categoryToken,
    ) async {
      if (file == null) return null;
      final path = file.localPath;
      final length = file.byteSize ?? await File(path).length();
      final checksum = await sha256FileHex(path);
      final user = _user;
      final displayName = user == null
          ? file.fileName
          : buildEvidenceFileName(
              user: user,
              draft: draft,
              category: categoryToken,
              originalFileName: file.fileName,
              capturedAt: now,
            );
      // Keep human-readable label for upload metadata; do not rename the local path/R2 key here.
      if (file.fileName != displayName) {
        file.fileName = displayName;
      }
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
        originalFilename: displayName,
      );
    }

    final ec8a = await fromFile(
      draft.ec8aImage,
      LocalEvidenceCategory.ec8aImage,
      'EC8A_IMAGE',
    );
    final video = await fromFile(
      draft.declarationVideo,
      LocalEvidenceCategory.declarationVideo,
      'DECLARATION_VIDEO',
    );
    if (ec8a != null) rows.add(ec8a);
    if (video != null) rows.add(video);
    for (final doc in draft.supportingDocuments) {
      final row = await fromFile(
        doc,
        LocalEvidenceCategory.supportingDocument,
        'SUPPORTING_DOCUMENT',
      );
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

  Future<SubmitAttemptResult> _rejectUnsendable(
    ResultDraft draft,
    String message,
  ) async {
    if (draft.status == OfficerSubmissionStatus.pendingSync ||
        draft.status == OfficerSubmissionStatus.submitting ||
        draft.status == OfficerSubmissionStatus.failed) {
      draft.status = OfficerSubmissionStatus.failed;
      draft.lastError = message;
      draft.lastSyncAttemptAt = DateTime.now().toUtc();
      await _persist();
    }
    return SubmitAttemptResult(
      outcome: SubmitOutcome.validationFailed,
      message: message,
    );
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
