import '../../state_admin/models/state_admin_models.dart';

/// Isolated UI-state for Ward Supervisor screens when live APIs are unavailable.
/// All records are fictional demonstration data scoped to one assigned ward.
class WardSupervisorStore {
  WardSupervisorStore._();

  static final WardSupervisorStore instance = WardSupervisorStore._();

  static const String assignedRegionId = 'north-east';
  static const String assignedRegionName = 'North East';
  static const String assignedStateId = 'st-bau';
  static const String assignedStateName = 'Bauchi State';
  static const String assignedLgaId = 'lga-kat';
  static const String assignedLgaName = 'Katagum';
  static const String assignedLgaCode = 'KAT';
  static const String assignedWardId = 'wrd-04';
  static const String assignedWardName = 'Azare Central';
  static const String assignedWardCode = 'W04';

  static const String supervisorName = 'Musa Abdullahi';
  static const String supervisorUserId = 'WRD-BAU-KAT-W04-0001';
  static const String supervisorPhone = '080X XXX 0003';
  static const String supervisorEmail = 'user@example.org';

  final List<GeoPollingUnit> pollingUnits = const [
    GeoPollingUnit(
      id: 'pu-001',
      wardId: assignedWardId,
      name: 'Polling Unit 001',
      code: 'PU001',
    ),
    GeoPollingUnit(
      id: 'pu-002',
      wardId: assignedWardId,
      name: 'Polling Unit 002',
      code: 'PU002',
    ),
    GeoPollingUnit(
      id: 'pu-003',
      wardId: assignedWardId,
      name: 'Polling Unit 003',
      code: 'PU003',
    ),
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
      id: 'PUO-BAU-KAT-W04-PU001-0035',
      fullName: 'Fatima Bello',
      phone: '080X XXX 0035',
      email: 'officer@example.com',
      role: SubordinateRole.pollingUnitOfficer,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: assignedWardId,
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
      wardId: assignedWardId,
      pollingUnitId: 'pu-002',
      createdAt: DateTime.utc(2026, 10, 14, 10),
    ),
    ManagedUser(
      id: 'PUO-BAU-KAT-W04-PU003-0037',
      fullName: 'Ibrahim Sani',
      phone: '080X XXX 0037',
      email: 'officer2@example.com',
      role: SubordinateRole.pollingUnitOfficer,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: assignedWardId,
      pollingUnitId: 'pu-003',
      createdAt: DateTime.utc(2026, 10, 15, 9),
      lastLoginAt: DateTime.utc(2026, 12, 5, 9, 20),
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
      id: 'SUB-BAU-0000127',
      electionId: 'el-gov',
      contest: 'Governor',
      pollingUnitId: 'pu-003',
      officerId: 'PUO-BAU-KAT-W04-PU003-0037',
      officerName: 'Ibrahim Sani',
      submittedAt: DateTime.utc(2026, 12, 5, 11, 40),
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
      detail: 'Polling Unit 001',
      timestamp: DateTime.utc(2026, 12, 5, 10, 22),
      kind: 'submission',
    ),
    ActivityItem(
      id: 'act-2',
      title: 'Polling Unit Officer account created',
      detail: 'Ibrahim Sani',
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
      title: 'New result submitted',
      body: 'Polling Unit 001 has submitted its results.',
      timestamp: DateTime.utc(2026, 12, 5, 10, 22),
      read: false,
      routeHint: 'results',
    ),
    AppNotification(
      id: 'n2',
      title: 'Outstanding polling unit',
      body: 'Polling Unit 002 has not submitted its results.',
      timestamp: DateTime.utc(2026, 12, 5, 9, 50),
      read: false,
      routeHint: 'monitoring',
    ),
    AppNotification(
      id: 'n3',
      title: 'Account created',
      body: 'A new Polling Unit Officer account was created.',
      timestamp: DateTime.utc(2026, 12, 4, 15, 10),
      read: true,
      routeHint: 'users',
    ),
  ];

  int get totalPollingUnits => pollingUnits.length;
  int get totalOfficers => users.length;
  int get activeElections =>
      elections.where((item) => item.status == 'Open').length;

  int get submittedCount =>
      pollingUnits.where((pu) => isSubmitted(pu.id)).length;
  int get expectedCount => pollingUnits.length;
  int get outstandingCount => expectedCount - submittedCount;
  double get reportingPercent =>
      expectedCount == 0 ? 0 : submittedCount / expectedCount;

  GeoPollingUnit? puById(String id) =>
      pollingUnits.where((item) => item.id == id).firstOrNull;
  ManagedUser? userById(String id) =>
      users.where((item) => item.id == id).firstOrNull;
  SubmittedResult? resultById(String id) =>
      results.where((item) => item.id == id).firstOrNull;

  ManagedUser? officerForPu(String pollingUnitId) => users
      .where(
        (user) =>
            user.role == SubordinateRole.pollingUnitOfficer &&
            user.pollingUnitId == pollingUnitId,
      )
      .firstOrNull;

  String jurisdictionLabel(ManagedUser user) {
    final pu = user.pollingUnitId == null
        ? null
        : puById(user.pollingUnitId!)?.name;
    return pu ?? 'Polling Unit';
  }

  bool isSubmitted(String pollingUnitId) =>
      results.any((item) => item.pollingUnitId == pollingUnitId);

  SubmittedResult? resultForPu(String pollingUnitId) =>
      results.where((item) => item.pollingUnitId == pollingUnitId).firstOrNull;

  bool isWithinJurisdiction({required String? pollingUnitId}) {
    if (pollingUnitId == null) return false;
    final pu = puById(pollingUnitId);
    return pu != null && pu.wardId == assignedWardId;
  }

  String nextUserId(String? puId) {
    final seq = (users.length + 1).toString().padLeft(4, '0');
    final pu = puId == null ? 'PUXXX' : (puById(puId)?.code ?? 'PUXXX');
    return 'PUO-BAU-$assignedLgaCode-$assignedWardCode-$pu-$seq';
  }

  /// Creates a Polling Unit Officer within the assigned ward only.
  ManagedUser createOfficer({
    required String fullName,
    required String phone,
    String? email,
    required String pollingUnitId,
  }) {
    if (!isWithinJurisdiction(pollingUnitId: pollingUnitId)) {
      throw StateError('Polling unit is outside the assigned ward.');
    }

    final user = ManagedUser(
      id: nextUserId(pollingUnitId),
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email?.trim().isEmpty == true ? null : email?.trim(),
      role: SubordinateRole.pollingUnitOfficer,
      status: AccountStatus.active,
      lgaId: assignedLgaId,
      wardId: assignedWardId,
      pollingUnitId: pollingUnitId,
      createdAt: DateTime.now().toUtc(),
    );
    users.insert(0, user);
    activities.insert(
      0,
      ActivityItem(
        id: 'act-${DateTime.now().millisecondsSinceEpoch}',
        title: 'Polling Unit Officer account created',
        detail: user.fullName,
        timestamp: DateTime.now().toUtc(),
        kind: 'user',
      ),
    );
    notifications.insert(
      0,
      AppNotification(
        id: 'n-${DateTime.now().millisecondsSinceEpoch}',
        title: 'Account created',
        body: '${user.fullName} was created as Polling Unit Officer.',
        timestamp: DateTime.now().toUtc(),
        read: false,
        routeHint: 'users',
      ),
    );
    return user;
  }

  void reassignOfficer(String userId, String pollingUnitId) {
    final user = userById(userId);
    if (user == null || user.wardId != assignedWardId) return;
    if (user.role != SubordinateRole.pollingUnitOfficer) return;
    if (!isWithinJurisdiction(pollingUnitId: pollingUnitId)) {
      throw StateError('Polling unit is outside the assigned ward.');
    }
    user.pollingUnitId = pollingUnitId;
  }

  void deleteUser(String id) {
    final user = userById(id);
    if (user == null || user.wardId != assignedWardId) return;
    if (user.role != SubordinateRole.pollingUnitOfficer) return;
    users.removeWhere((item) => item.id == id);
  }

  int unreadNotifications() => notifications.where((item) => !item.read).length;
}
