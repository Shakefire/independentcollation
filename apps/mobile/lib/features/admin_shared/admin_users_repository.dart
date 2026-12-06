import '../../core/errors/app_exception.dart';
import '../../core/network/api_client.dart';
import '../../shared/models/auth_session.dart';
import '../state_admin/models/state_admin_models.dart';

class CreateUserResult {
  const CreateUserResult({
    required this.user,
    required this.temporaryPassword,
  });

  final ManagedUser user;
  final String temporaryPassword;
}

class ResetPasswordResult {
  const ResetPasswordResult({
    required this.temporaryPassword,
    required this.user,
  });

  final String temporaryPassword;
  final ManagedUser user;
}

class AdminUsersRepository {
  AdminUsersRepository(this._api);

  final ApiClient _api;

  Future<List<ManagedUser>> listUsers(AuthUser actor, {String? status}) async {
    final query = _scopeQuery(actor);
    if (status != null && status != 'all') {
      query['status'] = status;
    }
    final data = await _api.listUsers(
      stateId: query['stateId'],
      lgaId: query['lgaId'],
      wardId: query['wardId'],
      status: query['status'],
      pageSize: 100,
    );
    final items = data['items'];
    if (items is! List) return const [];
    return items
        .map((e) => _fromListItem(Map<String, Object?>.from(e as Map)))
        .whereType<ManagedUser>()
        .toList();
  }

  Future<ManagedUser> getUser(String userId) async {
    final data = await _api.getUser(userId);
    return _fromDetail(data);
  }

  Future<CreateUserResult> createUser({
    required AuthUser actor,
    required String fullName,
    required String email,
    required String phone,
    required SubordinateRole role,
    String? lgaId,
    String? wardId,
    String? pollingUnitId,
  }) async {
    final body = <String, Object?>{
      'fullName': fullName.trim(),
      'email': email.trim(),
      'phone': phone.trim(),
      'role': roleToApi(role),
      if (actor.assignedStateId != null) 'stateId': actor.assignedStateId,
      if (lgaId != null) 'lgaId': lgaId,
      if (wardId != null) 'wardId': wardId,
      if (pollingUnitId != null) 'pollingUnitId': pollingUnitId,
    };
    final data = await _api.createUser(body);
    final userJson = data['user'];
    final temp = data['temporaryPassword'];
    if (userJson is! Map || temp is! String) {
      throw const AppException(
        code: 'INVALID_RESPONSE',
        message: 'The server returned an unexpected create-user response.',
      );
    }
    return CreateUserResult(
      user: _fromDetail(Map<String, Object?>.from(userJson)),
      temporaryPassword: temp,
    );
  }

  Future<ManagedUser> updateUser(
    String userId, {
    String? fullName,
    String? email,
    String? phone,
    String? lgaId,
    String? wardId,
    String? pollingUnitId,
  }) async {
    final body = <String, Object?>{
      if (fullName != null) 'fullName': fullName,
      if (email != null) 'email': email,
      if (phone != null) 'phone': phone,
      if (lgaId != null) 'lgaId': lgaId,
      if (wardId != null) 'wardId': wardId,
      if (pollingUnitId != null) 'pollingUnitId': pollingUnitId,
    };
    final data = await _api.updateUser(userId, body);
    return _fromDetail(data);
  }

  Future<ResetPasswordResult> resetPassword(String userId) async {
    final data = await _api.resetUserPassword(userId);
    final userJson = data['user'];
    final temp = data['temporaryPassword'];
    if (userJson is! Map || temp is! String) {
      throw const AppException(
        code: 'INVALID_RESPONSE',
        message: 'The server returned an unexpected reset-password response.',
      );
    }
    return ResetPasswordResult(
      temporaryPassword: temp,
      user: _fromDetail(Map<String, Object?>.from(userJson)),
    );
  }

  Future<ManagedUser> setStatus(String userId, AccountStatus status) async {
    final Map<String, Object?> data = switch (status) {
      AccountStatus.active => await _api.activateUser(userId),
      AccountStatus.inactive => await _api.deactivateUser(userId),
      AccountStatus.suspended => await _api.suspendUser(userId),
    };
    return _fromDetail(data);
  }

  Future<void> deleteUser(String userId) async {
    await _api.deleteUser(userId);
  }

  Future<List<GeoLga>> fetchLgas(String stateId) async {
    final items = await _api.listLgas(stateId: stateId);
    return items
        .map(
          (row) => GeoLga(
            id: row['id']! as String,
            name: row['name']! as String,
            code: (row['code'] as String?) ?? '',
          ),
        )
        .toList();
  }

  Future<List<GeoWard>> fetchWards(String lgaId) async {
    final items = await _api.listWards(lgaId: lgaId);
    return items
        .map(
          (row) => GeoWard(
            id: row['id']! as String,
            lgaId: lgaId,
            name: row['name']! as String,
            code: (row['code'] as String?) ?? '',
          ),
        )
        .toList();
  }

  Future<List<GeoPollingUnit>> fetchPollingUnits(String wardId) async {
    final items = await _api.listPollingUnits(wardId: wardId);
    return items
        .map(
          (row) => GeoPollingUnit(
            id: row['id']! as String,
            wardId: wardId,
            name: row['name']! as String,
            code: (row['code'] as String?) ?? '',
          ),
        )
        .toList();
  }

  Map<String, String> _scopeQuery(AuthUser actor) {
    final query = <String, String>{};
    if (actor.isStateAdmin && actor.assignedStateId != null) {
      query['stateId'] = actor.assignedStateId!;
    } else if (actor.isLgaAdmin && actor.assignedLgaId != null) {
      query['lgaId'] = actor.assignedLgaId!;
    } else if (actor.isWardSupervisor && actor.assignedWardId != null) {
      query['wardId'] = actor.assignedWardId!;
    }
    return query;
  }

  static String roleToApi(SubordinateRole role) => switch (role) {
        SubordinateRole.lgaAdmin => 'LGA_ADMIN',
        SubordinateRole.wardSupervisor => 'WARD_SUPERVISOR',
        SubordinateRole.pollingUnitOfficer => 'POLLING_UNIT_OFFICER',
      };

  static SubordinateRole? roleFromApi(String? role) => switch (role) {
        'LGA_ADMIN' => SubordinateRole.lgaAdmin,
        'WARD_SUPERVISOR' => SubordinateRole.wardSupervisor,
        'POLLING_UNIT_OFFICER' => SubordinateRole.pollingUnitOfficer,
        _ => null,
      };

  static AccountStatus statusFromApi(String? status) => switch (status) {
        'inactive' => AccountStatus.inactive,
        'suspended' => AccountStatus.suspended,
        _ => AccountStatus.active,
      };

  static String displayUserId(ManagedUser user) => user.loginId ?? user.id;

  static String jurisdictionLabel(ManagedUser user) {
    final parts = <String>[];
    if (user.lgaName != null && user.lgaName!.isNotEmpty) {
      parts.add(user.lgaName!);
    }
    if (user.wardName != null && user.wardName!.isNotEmpty) {
      parts.add(user.wardName!);
    }
    if (user.pollingUnitName != null && user.pollingUnitName!.isNotEmpty) {
      parts.add(user.pollingUnitName!);
    }
    return parts.isEmpty ? '—' : parts.join(' · ');
  }

  ManagedUser? _fromListItem(Map<String, Object?> json) {
    final role = roleFromApi(json['role'] as String?);
    if (role == null) return null;
    return ManagedUser(
      id: json['id']! as String,
      loginId: json['loginId'] as String?,
      fullName: json['fullName']! as String,
      phone: (json['phone'] as String?) ?? '',
      email: json['email'] as String?,
      role: role,
      status: statusFromApi(json['accountStatus'] as String?),
      lgaId: (json['lgaId'] as String?) ?? '',
      wardId: json['wardId'] as String?,
      pollingUnitId: json['pollingUnitId'] as String?,
      lgaName: json['lgaName'] as String?,
      wardName: json['wardName'] as String?,
      pollingUnitName: json['pollingUnitName'] as String?,
      createdAt: _parseDate(json['updatedAt'] as String?),
      lastLoginAt: _parseDateNullable(json['lastLoginAt'] as String?),
    );
  }

  ManagedUser _fromDetail(Map<String, Object?> json) {
    final role = roleFromApi(json['role'] as String?);
    if (role == null) {
      throw const AppException(
        code: 'INVALID_RESPONSE',
        message: 'The user record has an unsupported role.',
      );
    }
    return ManagedUser(
      id: json['id']! as String,
      loginId: json['loginId'] as String?,
      fullName: json['fullName']! as String,
      phone: (json['phone'] as String?) ?? '',
      email: json['email'] as String?,
      role: role,
      status: statusFromApi(json['accountStatus'] as String?),
      lgaId: (json['lgaId'] as String?) ?? '',
      wardId: json['wardId'] as String?,
      pollingUnitId: json['pollingUnitId'] as String?,
      lgaName: json['lgaName'] as String?,
      wardName: json['wardName'] as String?,
      pollingUnitName: json['pollingUnitName'] as String?,
      createdAt: _parseDate(json['createdAt'] as String?),
      lastLoginAt: _parseDateNullable(json['lastLoginAt'] as String?),
    );
  }

  DateTime _parseDate(String? raw) =>
      DateTime.tryParse(raw ?? '') ?? DateTime.now();

  DateTime? _parseDateNullable(String? raw) =>
      raw == null ? null : DateTime.tryParse(raw);
}

String errorMessage(Object error) {
  if (error is AppException) return error.message;
  return 'The request could not be completed.';
}