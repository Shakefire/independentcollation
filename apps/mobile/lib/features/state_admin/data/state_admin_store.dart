import '../models/state_admin_models.dart';

/// Isolated UI-state for State Admin screens when live APIs are unavailable.
/// All names and contacts below are fictional demonstration records only.
class StateAdminStore {
  StateAdminStore._();

  static final StateAdminStore instance = StateAdminStore._();

  static const String assignedStateId = 'st-bau';
  static const String assignedStateName = 'Bauchi State';
  static const String stateAdminName = 'Hassan Abdullahi';
  static const String stateAdminUserId = 'STA-BAU-0001';
  static const String stateAdminPhone = '080X XXX 0001';
  static const String stateAdminEmail = 'admin@example.com';

  final List<GeoLga> lgas = const [
    GeoLga(id: 'lga-kat', name: 'Katagum', code: 'KAT'),
    GeoLga(id: 'lga-bau', name: 'Bauchi', code: 'BAU'),
    GeoLga(id: 'lga-mis', name: 'Misau', code: 'MIS'),
    GeoLga(id: 'lga-nin', name: 'Ningi', code: 'NIN'),
  ];

  final List<GeoWard> wards = const [
    GeoWard(id: 'wrd-04', lgaId: 'lga-kat', name: 'Azare Central', code: 'W04'),
    GeoWard(id: 'wrd-01', lgaId: 'lga-kat', name: 'Azare North', code: 'W01'),
    GeoWard(id: 'wrd-b1', lgaId: 'lga-bau', name: 'Ward 01', code: 'W01'),
    GeoWard(id: 'wrd-m1', lgaId: 'lga-mis', name: 'Ward 01', code: 'W01'),
    GeoWard(id: 'wrd-n1', lgaId: 'lga-nin', name: 'Ward 01', code: 'W01'),
  ];

  final List<GeoPollingUnit> pollingUnits = const [
    GeoPollingUnit(id: 'pu-001', wardId: 'wrd-04', name: 'Polling Unit 001', code: 'PU001'),
    GeoPollingUnit(id: 'pu-002', wardId: 'wrd-04', name: 'Polling Unit 002', code: 'PU002'),
    GeoPollingUnit(id: 'pu-003', wardId: 'wrd-04', name: 'Polling Unit 003', code: 'PU003'),
    GeoPollingUnit(id: 'pu-101', wardId: 'wrd-01', name: 'Polling Unit 101', code: 'PU101'),
    GeoPollingUnit(id: 'pu-b01', wardId: 'wrd-b1', name: 'Polling Unit 001', code: 'PU001'),
    GeoPollingUnit(id: 'pu-m01', wardId: 'wrd-m1', name: 'Polling Unit 001', code: 'PU001'),
    GeoPollingUnit(id: 'pu-n01', wardId: 'wrd-n1', name: 'Polling Unit 001', code: 'PU001'),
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
      id: 'LGA-BAU-KAT-0001',
      fullName: 'Amina Ibrahim',
      phone: '080X XXX 0002',
      email: 'user@example.org',
      role: SubordinateRole.lgaAdmin,
      status: AccountStatus.active,
      lgaId: 'lga-kat',
      createdAt: DateTime.utc(2026, 10, 2, 9),
      lastLoginAt: DateTime.utc(2026, 12, 5, 8, 10),
    ),
    ManagedUser(
      id: 'WRD-BAU-KAT-W04-0001',
      fullName: 'Musa Abdullahi',
      phone: '080X XXX 0003',
      email: null,
      role: SubordinateRole.wardSupervisor,
      status: AccountStatus.active,
      lgaId: 'lga-kat',
      wardId: 'wrd-04',
      createdAt: DateTime.utc(2026, 10, 5, 11),
      lastLoginAt: DateTime.utc(2026, 12, 4, 16, 40),
    ),
    ManagedUser(
      id: 'PUO-BAU-KAT-W04-PU001-0035',
      fullName: 'Fatima Bello',
      phone: '080X XXX 0035',
      email: 'officer@example.com',
      role: SubordinateRole.pollingUnitOfficer,
      status: AccountStatus.active,
      lgaId: 'lga-kat',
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
      lgaId: 'lga-kat',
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
  ];

  late final List<ActivityItem> activities = [
    ActivityItem(
      id: 'act-1',
      title: 'New result submission received',
      detail: 'Polling Unit 001 · Katagum LGA',
      timestamp: DateTime.utc(2026, 12, 5, 10, 22),
      kind: 'submission',
    ),
    ActivityItem(
      id: 'act-2',
      title: 'Polling Unit Officer account created',
      detail: 'Fatima Bello',
      timestamp: DateTime.utc(2026, 12, 4, 15, 10),
      kind: 'user',
    ),
    ActivityItem(
      id: 'act-3',
      title: 'User account deactivated',
      detail: 'Sani Mohammed',
      timestamp: DateTime.utc(2026, 12, 3, 9, 40),
      kind: 'user',
    ),
  ];

  late final List<AppNotification> notifications = [
    AppNotification(
      id: 'n1',
      title: 'Election opened',
      body: 'Governorship Election 2027 is now open for Bauchi State.',
      timestamp: DateTime.utc(2026, 12, 1, 8),
      read: false,
      routeHint: 'monitoring',
    ),
    AppNotification(
      id: 'n2',
      title: 'New result submission received',
      body: 'A new submission was received from Katagum LGA.',
      timestamp: DateTime.utc(2026, 12, 5, 10, 22),
      read: false,
      routeHint: 'results',
    ),
    AppNotification(
      id: 'n3',
      title: 'User account created',
      body: 'An Polling Unit Officer account was created in Katagum LGA.',
      timestamp: DateTime.utc(2026, 12, 4, 15, 10),
      read: true,
      routeHint: 'users',
    ),
  ];

  final Map<String, LgaReporting> lgaReporting = {
    'lga-kat': const LgaReporting(lgaId: 'lga-kat', total: 4, submitted: 3),
    'lga-bau': const LgaReporting(lgaId: 'lga-bau', total: 1, submitted: 0),
    'lga-mis': const LgaReporting(lgaId: 'lga-mis', total: 1, submitted: 0),
    'lga-nin': const LgaReporting(lgaId: 'lga-nin', total: 1, submitted: 1),
  };

  int get totalLgas => lgas.length;
  int get totalWards => wards.length;
  int get totalPollingUnits => pollingUnits.length;
  int get totalUsers => users.length;

  int get submittedCount =>
      lgaReporting.values.fold(0, (sum, item) => sum + item.submitted);
  int get expectedCount =>
      lgaReporting.values.fold(0, (sum, item) => sum + item.total);
  int get outstandingCount => expectedCount - submittedCount;
  double get reportingPercent =>
      expectedCount == 0 ? 0 : submittedCount / expectedCount;

  GeoLga? lgaById(String id) => lgas.where((item) => item.id == id).firstOrNull;
  GeoWard? wardById(String id) => wards.where((item) => item.id == id).firstOrNull;
  GeoPollingUnit? puById(String id) =>
      pollingUnits.where((item) => item.id == id).firstOrNull;
  ManagedUser? userById(String id) =>
      users.where((item) => item.id == id).firstOrNull;
  SubmittedResult? resultById(String id) =>
      results.where((item) => item.id == id).firstOrNull;

  List<GeoWard> wardsForLga(String lgaId) =>
      wards.where((item) => item.lgaId == lgaId).toList();

  List<GeoPollingUnit> pusForWard(String wardId) =>
      pollingUnits.where((item) => item.wardId == wardId).toList();

  List<GeoPollingUnit> pusForLga(String lgaId) {
    final wardIds = wardsForLga(lgaId).map((item) => item.id).toSet();
    return pollingUnits.where((item) => wardIds.contains(item.wardId)).toList();
  }

  String jurisdictionLabel(ManagedUser user) {
    final lga = lgaById(user.lgaId)?.name ?? 'LGA';
    if (user.role == SubordinateRole.lgaAdmin) return '$lga LGA';
    final ward = user.wardId == null ? null : wardById(user.wardId!)?.name;
    if (user.role == SubordinateRole.wardSupervisor) {
      return '${ward ?? 'Ward'} · $lga LGA';
    }
    final pu = user.pollingUnitId == null ? null : puById(user.pollingUnitId!)?.name;
    return '${pu ?? 'Polling Unit'} · ${ward ?? 'Ward'}';
  }

  bool isSubmitted(String pollingUnitId) =>
      results.any((item) => item.pollingUnitId == pollingUnitId);

  String nextUserId(SubordinateRole role, String lgaId, String? wardId, String? puId) {
    final lga = lgaById(lgaId)?.code ?? 'XXX';
    final seq = (users.length + 1).toString().padLeft(4, '0');
    if (role == SubordinateRole.lgaAdmin) return 'LGA-BAU-$lga-$seq';
    if (role == SubordinateRole.wardSupervisor) {
      final ward = wardId == null ? 'WXX' : (wardById(wardId)?.code ?? 'WXX');
      return 'WRD-BAU-$lga-$ward-$seq';
    }
    final ward = wardId == null ? 'WXX' : (wardById(wardId)?.code ?? 'WXX');
    final pu = puId == null ? 'PUXXX' : (puById(puId)?.code ?? 'PUXXX');
    return 'PUO-BAU-$lga-$ward-$pu-$seq';
  }

  ManagedUser createUser({
    required String fullName,
    required String phone,
    String? email,
    required SubordinateRole role,
    required String lgaId,
    String? wardId,
    String? pollingUnitId,
  }) {
    final user = ManagedUser(
      id: nextUserId(role, lgaId, wardId, pollingUnitId),
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email?.trim().isEmpty == true ? null : email?.trim(),
      role: role,
      status: AccountStatus.active,
      lgaId: lgaId,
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
    users.removeWhere((item) => item.id == id);
  }

  int unreadNotifications() => notifications.where((item) => !item.read).length;
}
