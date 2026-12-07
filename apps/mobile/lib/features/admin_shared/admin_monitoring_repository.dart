import 'dart:typed_data';

import '../../core/network/api_client.dart';
import '../../shared/models/auth_session.dart';

class AdminElectionOption {
  const AdminElectionOption({
    required this.id,
    required this.name,
    required this.status,
    required this.contests,
  });

  final String id;
  final String name;
  final String status;
  final List<AdminContestOption> contests;
}

class AdminContestOption {
  const AdminContestOption({required this.id, required this.name});
  final String id;
  final String name;
}

class CollationCoverage {
  const CollationCoverage({
    required this.expected,
    required this.submitted,
    required this.outstanding,
    required this.coveragePercent,
  });

  final int expected;
  final int submitted;
  final int outstanding;
  final double coveragePercent;
}

class CollationBreakdownItem {
  const CollationBreakdownItem({
    required this.id,
    required this.name,
    required this.code,
    required this.expectedPollingUnits,
    required this.submittedPollingUnits,
    required this.outstandingPollingUnits,
    required this.coveragePercent,
  });

  final String id;
  final String name;
  final String code;
  final int expectedPollingUnits;
  final int submittedPollingUnits;
  final int outstandingPollingUnits;
  final double coveragePercent;
}

class CollationSummaryData {
  const CollationSummaryData({
    required this.electionName,
    required this.electionStatus,
    required this.contestName,
    required this.coverage,
    required this.partyResults,
    required this.voterStatistics,
  });

  final String electionName;
  final String electionStatus;
  final String contestName;
  final CollationCoverage coverage;
  final List<Map<String, Object?>> partyResults;
  final Map<String, Object?> voterStatistics;
}

class OutstandingPu {
  const OutstandingPu({
    required this.id,
    required this.name,
    required this.code,
    required this.wardId,
    required this.wardName,
    required this.lgaId,
    required this.lgaName,
    required this.stateId,
    required this.stateName,
  });

  final String id;
  final String name;
  final String code;
  final String wardId;
  final String wardName;
  final String lgaId;
  final String lgaName;
  final String stateId;
  final String stateName;
}

class AdminSubmissionRow {
  const AdminSubmissionRow({
    required this.id,
    required this.reference,
    required this.status,
    required this.electionId,
    required this.contestId,
    required this.contestName,
    required this.pollingUnitId,
    required this.pollingUnitName,
    required this.pollingUnitCode,
    required this.wardName,
    required this.lgaName,
    required this.officerName,
    required this.submittedAt,
    required this.validVotes,
    required this.rejectedVotes,
    required this.registeredVoters,
    required this.accreditedVoters,
    required this.totalVotesCast,
    required this.partyVotes,
  });

  final String id;
  final String reference;
  final String status;
  final String electionId;
  final String contestId;
  final String contestName;
  final String pollingUnitId;
  final String pollingUnitName;
  final String pollingUnitCode;
  final String wardName;
  final String lgaName;
  final String officerName;
  final DateTime? submittedAt;
  final int validVotes;
  final int rejectedVotes;
  final int registeredVoters;
  final int accreditedVoters;
  final int totalVotesCast;
  final List<({String name, String acronym, int votes})> partyVotes;
}

class AdminMonitoringRepository {
  AdminMonitoringRepository(this._api);

  final ApiClient _api;

  Future<List<AdminElectionOption>> listElectionsWithContests() async {
    final elections = await _api.listElections();
    final out = <AdminElectionOption>[];
    for (final row in elections) {
      final id = row['id']?.toString();
      if (id == null || id.isEmpty) continue;
      final contestsRaw = row['contests'];
      List<AdminContestOption> contests = const [];
      if (contestsRaw is List && contestsRaw.isNotEmpty) {
        contests = contestsRaw
            .map((e) => Map<String, Object?>.from(e as Map))
            .map(
              (c) => AdminContestOption(
                id: c['id']?.toString() ?? '',
                name: c['name']?.toString() ?? 'Contest',
              ),
            )
            .where((c) => c.id.isNotEmpty)
            .toList();
      } else {
        final detail = await _api.listElectionContests(id);
        contests = detail
            .map(
              (c) => AdminContestOption(
                id: c['id']?.toString() ?? '',
                name: c['name']?.toString() ?? 'Contest',
              ),
            )
            .where((c) => c.id.isNotEmpty)
            .toList();
      }
      out.add(
        AdminElectionOption(
          id: id,
          name: row['name']?.toString() ?? 'Election',
          status: row['status']?.toString() ?? '',
          contests: contests,
        ),
      );
    }
    return out;
  }

  Future<({String electionId, String contestId})?> resolveOpenElectionContest() async {
    final elections = await listElectionsWithContests();
    AdminElectionOption? open;
    for (final e in elections) {
      final key = e.status.toLowerCase();
      if (key == 'open' || key == 'active') {
        open = e;
        break;
      }
    }
    open ??= elections.isNotEmpty ? elections.first : null;
    if (open == null || open.contests.isEmpty) return null;
    return (electionId: open.id, contestId: open.contests.first.id);
  }

  Future<({List<CollationBreakdownItem> items, int total})> breakdown({
    required AuthUser actor,
    required String electionId,
    required String contestId,
    required String parentLevel,
    String? lgaId,
    String? wardId,
    int page = 1,
    int pageSize = 100,
  }) async {
    final data = await _api.collationBreakdown(
      electionId: electionId,
      contestId: contestId,
      parentLevel: parentLevel,
      stateId: actor.assignedStateId,
      lgaId: lgaId ?? actor.assignedLgaId,
      wardId: wardId ?? actor.assignedWardId,
      page: page,
      pageSize: pageSize,
    );
    final itemsRaw = data['items'];
    final total = _int(data['total']);
    if (itemsRaw is! List) {
      return (items: const <CollationBreakdownItem>[], total: total);
    }
    final items = itemsRaw.map((raw) {
      final row = Map<String, Object?>.from(raw as Map);
      return CollationBreakdownItem(
        id: row['id']?.toString() ?? '',
        name: row['name']?.toString() ?? '',
        code: row['code']?.toString() ?? '',
        expectedPollingUnits: _int(row['expectedPollingUnits']),
        submittedPollingUnits: _int(row['submittedPollingUnits']),
        outstandingPollingUnits: _int(row['outstandingPollingUnits']),
        coveragePercent: _double(row['coveragePercent']),
      );
    }).where((item) => item.id.isNotEmpty).toList();
    return (items: items, total: total);
  }

  Future<CollationSummaryData> summary({
    required AuthUser actor,
    required String electionId,
    required String contestId,
    String? lgaId,
    String? wardId,
    String? pollingUnitId,
  }) async {
    final level = pollingUnitId != null
        ? 'polling_unit'
        : wardId != null
            ? 'ward'
            : lgaId != null
                ? 'lga'
                : actor.isWardSupervisor
                    ? 'ward'
                    : actor.isLgaAdmin
                        ? 'lga'
                        : 'state';
    final data = await _api.collationSummary(
      electionId: electionId,
      contestId: contestId,
      level: level,
      stateId: actor.assignedStateId,
      lgaId: lgaId ?? actor.assignedLgaId,
      wardId: wardId ?? actor.assignedWardId,
      pollingUnitId: pollingUnitId,
    );
    final coverage = Map<String, Object?>.from(
      (data['coverage'] as Map?) ?? const {},
    );
    final election = Map<String, Object?>.from(
      (data['election'] as Map?) ?? const {},
    );
    final contest = Map<String, Object?>.from(
      (data['contest'] as Map?) ?? const {},
    );
    final parties = (data['partyResults'] as List? ?? const [])
        .map((e) => Map<String, Object?>.from(e as Map))
        .toList();
    final voters = Map<String, Object?>.from(
      (data['voterStatistics'] as Map?) ?? const {},
    );
    return CollationSummaryData(
      electionName: election['name']?.toString() ?? '',
      electionStatus: election['status']?.toString() ?? '',
      contestName: contest['name']?.toString() ?? '',
      coverage: CollationCoverage(
        expected: _int(coverage['expectedPollingUnits']),
        submitted: _int(coverage['submittedPollingUnits']),
        outstanding: _int(coverage['outstandingPollingUnits']),
        coveragePercent: _double(coverage['coveragePercent']),
      ),
      partyResults: parties,
      voterStatistics: voters,
    );
  }

  Future<List<OutstandingPu>> outstanding({
    required AuthUser actor,
    required String electionId,
    required String contestId,
    String? lgaId,
    String? wardId,
    int page = 1,
    int pageSize = 100,
  }) async {
    final data = await _api.collationOutstanding(
      electionId: electionId,
      contestId: contestId,
      stateId: actor.assignedStateId,
      lgaId: lgaId ?? actor.assignedLgaId,
      wardId: wardId ?? actor.assignedWardId,
      page: page,
      pageSize: pageSize,
    );
    final items = data['items'];
    if (items is! List) return const [];
    return items.map((raw) {
      final row = Map<String, Object?>.from(raw as Map);
      return OutstandingPu(
        id: row['id']?.toString() ?? '',
        name: row['name']?.toString() ?? '',
        code: row['code']?.toString() ?? '',
        wardId: row['wardId']?.toString() ?? '',
        wardName: row['wardName']?.toString() ?? '',
        lgaId: row['lgaId']?.toString() ?? '',
        lgaName: row['lgaName']?.toString() ?? '',
        stateId: row['stateId']?.toString() ?? '',
        stateName: row['stateName']?.toString() ?? '',
      );
    }).where((p) => p.id.isNotEmpty).toList();
  }

  Future<({List<AdminSubmissionRow> items, int total})> listResults({
    required AuthUser actor,
    String? electionId,
    String? contestId,
    String? lgaId,
    String? wardId,
    String? search,
    int page = 1,
    int pageSize = 50,
  }) async {
    final data = await _api.listAdminSubmissions(
      electionId: electionId,
      contestId: contestId,
      stateId: actor.assignedStateId,
      lgaId: lgaId ?? actor.assignedLgaId,
      wardId: wardId ?? actor.assignedWardId,
      search: search,
      status: 'SUBMITTED',
      page: page,
      pageSize: pageSize,
    );
    final items = data['items'];
    final total = _int(data['total']);
    if (items is! List) {
      return (items: const <AdminSubmissionRow>[], total: total);
    }
    return (
      items: items.map(_mapSubmission).whereType<AdminSubmissionRow>().toList(),
      total: total,
    );
  }

  Future<AdminSubmissionRow?> getResult(String submissionId) async {
    final data = await _api.getSubmission(submissionId);
    return _mapSubmission(data);
  }

  Future<({Uint8List bytes, String fileName, String contentType})> exportResults({
    required AuthUser actor,
    required String electionId,
    String? contestId,
    required String format,
  }) async {
    final file = await _api.downloadExport(
      '/api/v1/exports/results',
      queryParameters: {
        'electionId': electionId,
        'format': format,
        if (contestId != null && contestId.isNotEmpty) 'contestId': contestId,
        if (actor.assignedStateId != null) 'stateId': actor.assignedStateId!,
        if (actor.assignedLgaId != null) 'lgaId': actor.assignedLgaId!,
        if (actor.assignedWardId != null) 'wardId': actor.assignedWardId!,
      },
    );
    return (
      bytes: file.bytes,
      fileName: file.fileName ?? 'results.$format',
      contentType: file.contentType ?? 'application/octet-stream',
    );
  }

  AdminSubmissionRow? _mapSubmission(Object? raw) {
    if (raw is! Map) return null;
    final row = Map<String, Object?>.from(raw);
    final voters = Map<String, Object?>.from(
      (row['voterStatistics'] as Map?) ?? const {},
    );
    final partyVotesRaw = row['partyVotes'];
    final partyVotes = <({String name, String acronym, int votes})>[];
    if (partyVotesRaw is List) {
      for (final item in partyVotesRaw) {
        final p = Map<String, Object?>.from(item as Map);
        partyVotes.add((
          name: p['partyName']?.toString() ?? p['name']?.toString() ?? 'Party',
          acronym:
              p['partyAcronym']?.toString() ?? p['acronym']?.toString() ?? '',
          votes: _int(p['votes']),
        ));
      }
    }
    final submittedAtRaw = row['submittedAt']?.toString();
    return AdminSubmissionRow(
      id: row['id']?.toString() ?? '',
      reference:
          row['submissionReference']?.toString() ?? row['id']?.toString() ?? '',
      status: row['status']?.toString() ?? '',
      electionId: row['electionId']?.toString() ?? '',
      contestId: row['contestId']?.toString() ?? '',
      contestName: row['contestName']?.toString() ?? '',
      pollingUnitId: row['pollingUnitId']?.toString() ?? '',
      pollingUnitName: row['pollingUnitName']?.toString() ?? '',
      pollingUnitCode: row['pollingUnitCode']?.toString() ?? '',
      wardName: row['wardName']?.toString() ?? '',
      lgaName: row['lgaName']?.toString() ?? '',
      officerName: row['submittedByName']?.toString() ?? '',
      submittedAt:
          submittedAtRaw == null ? null : DateTime.tryParse(submittedAtRaw),
      validVotes: _int(row['totalValidVotes']),
      rejectedVotes: _int(
        row['rejectedBallots'] ?? voters['rejectedBallots'],
      ),
      registeredVoters: _int(
        row['registeredVoters'] ?? voters['registeredVoters'],
      ),
      accreditedVoters: _int(
        row['accreditedVoters'] ?? voters['accreditedVoters'],
      ),
      totalVotesCast: _int(row['totalVotesCast']),
      partyVotes: partyVotes,
    );
  }

  int _int(Object? value) {
    if (value is int) return value;
    if (value is num) return value.toInt();
    return int.tryParse(value?.toString() ?? '') ?? 0;
  }

  double _double(Object? value) {
    if (value is double) return value;
    if (value is num) return value.toDouble();
    return double.tryParse(value?.toString() ?? '') ?? 0;
  }
}
