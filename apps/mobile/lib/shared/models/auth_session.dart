class AuthUser {
  const AuthUser({
    required this.id,
    required this.fullName,
    required this.email,
    required this.accountStatus,
    required this.roles,
    this.assignedStateId,
    this.assignedStateName,
    this.assignedLgaId,
    this.assignedLgaName,
    this.assignedWardId,
    this.assignedWardName,
    this.assignedPollingUnitId,
    this.assignedPollingUnitName,
  });

  final String id;
  final String fullName;
  final String email;
  final String accountStatus;
  final List<String> roles;
  final String? assignedStateId;
  final String? assignedStateName;
  final String? assignedLgaId;
  final String? assignedLgaName;
  final String? assignedWardId;
  final String? assignedWardName;
  final String? assignedPollingUnitId;
  final String? assignedPollingUnitName;

  bool get isStateAdmin =>
      roles.any((role) => role == 'state_admin' || role == 'STATE_ADMIN');

  bool get isLgaAdmin =>
      roles.any((role) => role == 'lga_admin' || role == 'LGA_ADMIN');

  bool get isWardSupervisor => roles.any(
    (role) => role == 'ward_supervisor' || role == 'WARD_SUPERVISOR',
  );

  bool get isPollingUnitOfficer => roles.any(
    (role) => role == 'polling_unit_officer' || role == 'POLLING_UNIT_OFFICER',
  );

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id']! as String,
      fullName: json['fullName']! as String,
      email: json['email']! as String,
      accountStatus: json['accountStatus']! as String,
      roles: (json['roles']! as List).cast<String>(),
      assignedStateId: json['assignedStateId'] as String?,
      assignedStateName: json['assignedStateName'] as String?,
      assignedLgaId: json['assignedLgaId'] as String?,
      assignedLgaName: json['assignedLgaName'] as String?,
      assignedWardId: json['assignedWardId'] as String?,
      assignedWardName: json['assignedWardName'] as String?,
      assignedPollingUnitId: json['assignedPollingUnitId'] as String?,
      assignedPollingUnitName: json['assignedPollingUnitName'] as String?,
    );
  }

  Map<String, Object?> toJson() => {
    'id': id,
    'fullName': fullName,
    'email': email,
    'accountStatus': accountStatus,
    'roles': roles,
    if (assignedStateId != null) 'assignedStateId': assignedStateId,
    if (assignedStateName != null) 'assignedStateName': assignedStateName,
    if (assignedLgaId != null) 'assignedLgaId': assignedLgaId,
    if (assignedLgaName != null) 'assignedLgaName': assignedLgaName,
    if (assignedWardId != null) 'assignedWardId': assignedWardId,
    if (assignedWardName != null) 'assignedWardName': assignedWardName,
    if (assignedPollingUnitId != null)
      'assignedPollingUnitId': assignedPollingUnitId,
    if (assignedPollingUnitName != null)
      'assignedPollingUnitName': assignedPollingUnitName,
  };
}

class AuthSession {
  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.accessExpiresAt,
    required this.refreshExpiresAt,
    required this.user,
  });

  final String accessToken;
  final String refreshToken;
  final String accessExpiresAt;
  final String refreshExpiresAt;
  final AuthUser user;

  factory AuthSession.fromJson(Map<String, Object?> json) {
    return AuthSession(
      accessToken: json['accessToken']! as String,
      refreshToken: json['refreshToken']! as String,
      accessExpiresAt: json['accessExpiresAt']! as String,
      refreshExpiresAt: json['refreshExpiresAt']! as String,
      user: AuthUser.fromJson(Map<String, dynamic>.from(json['user']! as Map)),
    );
  }
}
