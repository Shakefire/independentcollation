import '../../state_admin/models/state_admin_models.dart';

/// Isolated UI-state for LGA Admin screens when live APIs are unavailable.
/// All records are fictional demonstration data scoped to one assigned LGA.
class LgaAdminStore {
  LgaAdminStore._();

  static final LgaAdminStore instance = LgaAdminStore._();

  static const String assignedRegionId = 'north-east';
  static const String assignedRegionName = 'North East';
  static const String assignedStateId = 'st-bau';
  static const String assignedStateName = 'Bauchi State';
  static const String assignedLgaId = 'lga-kat';
  static const String assignedLgaName = 'Katagum';
  static const String assignedLgaCode = 'KAT';

  static const String lgaAdminName = 'Amina Ibrahim';
  static const String lgaAdminUserId = 'LGA-BAU-KAT-0001';
  static const String lgaAdminPhone = '080X XXX 0002';
  static const String lgaAdminEmail = 'user@example.org';

  final List<GeoWard> wards = const [
    GeoWard(id: 'wrd-01', lgaId: assignedLgaId, name: 'Azare North', code: 'W01'),
    GeoWard(id: 'wrd-02', lgaId: assignedLgaId, name: 'Azare South', code: 'W02'),
    GeoWard(id: 'wrd-04', lgaId: assignedLgaId, name: 'Azare Central', code: 'W04'),
    GeoWard(id: 'wrd-05', lgaId: assignedLgaId, name: 'Madara', code: 'W05'),
  ];

  final List<GeoPollingUnit> pollingUnits = const [
    GeoPollingUnit(id: 'pu-001', wardId: 'wrd-04', name: 'Polling Unit 001', code: 'PU001'),
    GeoPollingUnit(id: 'pu-002', wardId: 'wrd-04', name: 'Polling Unit 002', code: 'PU002'),
    GeoPollingUnit(id: 'pu-003', wardId: 'wrd-04', name: 'Polling Unit 003', code: 'PU003'),
    GeoPollingUnit(id: 'pu-101', wardId: 'wrd-01', name: 'Polling Unit 101', code: 'PU101'),
    GeoPollingUnit(id: 'pu-102', wardId: 'wrd-01', name: 'Polling Unit 102', code: 'PU102'),
    GeoPollingUnit(id: 'pu-201', wardId: 'wrd-02', name: 'Polling Unit 201', code: 'PU201'),
    GeoPollingUnit(id: 'pu-501', wardId: 'wrd-05', name: 'Polling Unit 501', code: 'PU501'),
  ];

  final List<StateElection> elections = const [
    StateElection(
      id: 'el-gov',
      name: 'Governorship Election 2027',
      dateLabel: '18 Nov 2026',
      status: 'Open',
      contests: ['Governor'],
    ),
  ];

  late final List<ManagedUser> users = [
    ManagedUser(
      id: 'WRD-BAU-KAT-W04-0001',
      fullName: 'Musa Abdullahi',
      phone: '080X XXX 0003',
      email: null,
      role: SubordinateRole.wardSupervisor,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: 'wrd-04',
      createdAt: DateTime.utc(2026, 10, 5, 11),
      lastLoginAt: DateTime.utc(2026, 12, 4, 16, 40),
    ),
    ManagedUser(
      id: 'WRD-BAU-KAT-W01-0002',
      fullName: 'Zainab Lawal',
      phone: '080X XXX 0011',
      email: 'user@example.org',
      role: SubordinateRole.wardSupervisor,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: 'wrd-01',
      createdAt: DateTime.utc(2026, 10, 6, 9),
      lastLoginAt: DateTime.utc(2026, 12, 5, 8, 5),
    ),
    ManagedUser(
      id: 'PUO-BAU-KAT-W04-PU001-0035',
      fullName: 'Fatima Bello',
      phone: '080X XXX 0035',
      email: 'officer@example.com',
      role: SubordinateRole.pollingUnitOfficer,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: 'wrd-04',
      pollingUnitId: 'pu-001',
      createdAt: DateTime.utc(2026, 10, 12, 14),
      lastLoginAt: DateTime.utc(2026, 12, 5, 7, 5),
    ),
    ManagedUser(
      id: 'PUO-BAU-KAT-W04-PU002-0036',
      fullName: 'Sani Mohammed',
      phone: '080X XXX 0036',
      email: null,
      role: SubordinateRole.pollingUnitOfficer,
      status: AccountStatus.inactive,
      lgaId: assignedLgaId,
      wardId: 'wrd-04',
      pollingUnitId: 'pu-002',
      createdAt: DateTime.utc(2026, 10, 14, 10),
    ),
  ];

  late final List<SubmittedResult> results = [
    SubmittedResult(
      id: 'SUB-BAU-0000125',
      electionId: 'el-gov',
      contest: 'Governor',
      pollingUnitId: 'pu-001',
      officerId: 'PUO-BAU-KAT-W04-PU001-0035',
      officerName: 'Fatima Bello',
      submittedAt: DateTime.utc(2026, 12, 5, 10, 22),
      partyVotes: const [
        PartyVote(partyName: 'Party A', abbreviation: 'PTA', votes: 1250),
        PartyVote(partyName: 'Party B', abbreviation: 'PTB', votes: 980),
      ],
      registeredVoters: 3200,
      accreditedVoters: 2900,
      validVotes: 2230,
      rejectedVotes: 40,
      totalVotesCast: 2270,
      evidenceLabels: const ['Result sheet photo', 'Accreditation video'],
    ),
    SubmittedResult(
      id: 'SUB-BAU-0000126',
      electionId: 'el-gov',
      contest: 'Governor',
      pollingUnitId: 'pu-002',
      officerId: 'PUO-BAU-KAT-W04-PU002-0036',
      officerName: 'Sani Mohammed',
      submittedAt: DateTime.utc(2026, 12, 5, 11, 5),
      partyVotes: const [
        PartyVote(partyName: 'Party A', abbreviation: 'PTA', votes: 870),
        PartyVote(partyName: 'Party B', abbreviation: 'PTB', votes: 1105),
      ],
      registeredVoters: 2800,
      accreditedVoters: 2500,
      validVotes: 1975,
      rejectedVotes: 25,
      totalVotesCast: 2000,
      evidenceLabels: const ['Result sheet photo'],
    ),
    SubmittedResult(
      id: 'SUB-BAU-0000127',
      electionId: 'el-gov',
      contest: 'Governor',
      pollingUnitId: 'pu-101',
      officerId: 'PUO-BAU-KAT-W04-PU001-0035',
      officerName: 'Fatima Bello',
      submittedAt: DateTime.utc(2026, 12, 5, 12, 10),
      partyVotes: const [
        PartyVote(partyName: 'Party A', abbreviation: 'PTA', votes: 640),
        PartyVote(partyName: 'Party B', abbreviation: 'PTB', votes: 710),
      ],
      registeredVoters: 2100,
      accreditedVoters: 1900,
      validVotes: 1350,
      rejectedVotes: 15,
      totalVotesCast: 1365,
      evidenceLabels: const ['Result sheet photo'],
    ),
  ];

  late final List<ActivityItem> activities = [
    ActivityItem(
      id: 'act-1',
      title: 'New result submission received',
      detail: 'Polling Unit 001 · Azare Central',
      timestamp: DateTime.utc(2026, 12, 5, 10, 22),
      kind: 'submission',
    ),
    ActivityItem(
      id: 'act-2',
      title: 'Ward Supervisor account created',
      detail: 'Musa Abdullahi',
      timestamp: DateTime.utc(2026, 12, 4, 15, 10),
      kind: 'user',
    ),
    ActivityItem(
      id: 'act-3',
      title: 'Polling Unit Officer account deactivated',
      detail: 'Sani Mohammed',
      timestamp: DateTime.utc(2026, 12, 3, 9, 40),
      kind: 'user',
    ),
  ];

  late final List<AppNotification> notifications = [
    AppNotification(
      id: 'n1',
      title: 'New result submission received',
      body: 'A new submission has been received from Azare Central Ward.',
      timestamp: DateTime.utc(2026, 12, 5, 10, 22),
      read: false,
      routeHint: 'results',
    ),
    AppNotification(
      id: 'n2',
      title: 'Reporting progress updated',
      body: 'Reporting progress has changed for Katagum LGA.',
      timestamp: DateTime.utc(2026, 12, 5, 11, 0),
      read: false,
      routeHint: 'monitoring',
    ),
    AppNotification(
      id: 'n3',
      title: 'User account created',
      body: 'A Ward Supervisor account has been created in Katagum LGA.',
      timestamp: DateTime.utc(2026, 12, 4, 15, 10),
      read: true,
      routeHint: 'users',
    ),
  ];

  /// Ward-level reporting within the assigned LGA only.
  final Map<String, LgaReporting> wardReporting = {
    'wrd-04': const LgaReporting(lgaId: 'wrd-04', total: 3, submitted: 2),
    'wrd-01': const LgaReporting(lgaId: 'wrd-01', total: 2, submitted: 1),
    'wrd-02': const LgaReporting(lgaId: 'wrd-02', total: 1, submitted: 0),
    'wrd-05': const LgaReporting(lgaId: 'wrd-05', total: 1, submitted: 0),
  };

  int get totalWards => wards.length;
  int get totalPollingUnits => pollingUnits.length;
  int get totalUsers => users.length;
  int get activeElections => elections.where((item) => item.status == 'Open').length;

  int get submittedCount =>
      wardReporting.values.fold(0, (sum, item) => sum + item.submitted);
  int get expectedCount =>
      wardReporting.values.fold(0, (sum, item) => sum + item.total);
  int get outstandingCount => expectedCount - submittedCount;
  double get reportingPercent =>
      expectedCount == 0 ? 0 : submittedCount / expectedCount;

  GeoWard? wardById(String id) => wards.where((item) => item.id == id).firstOrNull;
  GeoPollingUnit? puById(String id) =>
      pollingUnits.where((item) => item.id == id).firstOrNull;
  ManagedUser? userById(String id) =>
      users.where((item) => item.id == id).firstOrNull;
  SubmittedResult? resultById(String id) =>
      results.where((item) => item.id == id).firstOrNull;

  List<GeoPollingUnit> pusForWard(String wardId) =>
      pollingUnits.where((item) => item.wardId == wardId).toList();

  String jurisdictionLabel(ManagedUser user) {
    final ward = user.wardId == null ? null : wardById(user.wardId!)?.name;
    if (user.role == SubordinateRole.wardSupervisor) {
      return '${ward ?? 'Ward'} · $assignedLgaName LGA';
    }
    final pu = user.pollingUnitId == null ? null : puById(user.pollingUnitId!)?.name;
    return '${pu ?? 'Polling Unit'} · ${ward ?? 'Ward'}';
  }

  bool isSubmitted(String pollingUnitId) =>
      results.any((item) => item.pollingUnitId == pollingUnitId);

  /// Rejects any attempt to create users outside the assigned LGA.
  bool isWithinJurisdiction({required String lgaId, String? wardId, String? pollingUnitId}) {
    if (lgaId != assignedLgaId) return false;
    if (wardId != null && wardById(wardId) == null) return false;
    if (pollingUnitId != null) {
      final pu = puById(pollingUnitId);
      if (pu == null || pu.wardId != wardId) return false;
    }
    return true;
  }

  String nextUserId(SubordinateRole role, String? wardId, String? puId) {
    final seq = (users.length + 1).toString().padLeft(4, '0');
    final ward = wardId == null ? 'WXX' : (wardById(wardId)?.code ?? 'WXX');
    if (role == SubordinateRole.wardSupervisor) {
      return 'WRD-BAU-$assignedLgaCode-$ward-$seq';
    }
    final pu = puId == null ? 'PUXXX' : (puById(puId)?.code ?? 'PUXXX');
    return 'PUO-BAU-$assignedLgaCode-$ward-$pu-$seq';
  }

  ManagedUser createUser({
    required String fullName,
    required String phone,
    String? email,
    required SubordinateRole role,
    required String wardId,
    String? pollingUnitId,
  }) {
    if (role == SubordinateRole.lgaAdmin) {
      throw StateError('LGA Admin cannot create LGA Admin accounts.');
    }
    if (!isWithinJurisdiction(
      lgaId: assignedLgaId,
      wardId: wardId,
      pollingUnitId: pollingUnitId,
    )) {
      throw StateError('Jurisdiction is outside the assigned LGA.');
    }

    final user = ManagedUser(
      id: nextUserId(role, wardId, pollingUnitId),
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email?.trim().isEmpty == true ? null : email?.trim(),
      role: role,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: wardId,
      pollingUnitId: pollingUnitId,
      createdAt: DateTime.now().toUtc(),
    );
    users.insert(0, user);
    activities.insert(
      0,
      ActivityItem(
        id: 'act-${DateTime.now().millisecondsSinceEpoch}',
        title: '${role.label} account created',
        detail: user.fullName,
        timestamp: DateTime.now().toUtc(),
        kind: 'user',
      ),
    );
    notifications.insert(
      0,
      AppNotification(
        id: 'n-${DateTime.now().millisecondsSinceEpoch}',
        title: 'User account created',
        body: '${user.fullName} was created as ${role.label}.',
        timestamp: DateTime.now().toUtc(),
        read: false,
        routeHint: 'users',
      ),
    );
    return user;
  }

  void deleteUser(String id) {
    final user = userById(id);
    if (user == null || user.lgaId != assignedLgaId) return;
    if (user.role == SubordinateRole.lgaAdmin) return;
    users.removeWhere((item) => item.id == id);
  }

  int unreadNotifications() => notifications.where((item) => !item.read).length;
}
