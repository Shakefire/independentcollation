import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../errors/app_exception.dart';
import '../../shared/models/auth_session.dart';

typedef TokenProvider = Future<String?> Function();
typedef TokenRefresher = Future<String?> Function();

class ApiClient {
  ApiClient({
    required this.baseUrl,
    http.Client? client,
    this.tokenProvider,
    this.tokenRefresher,
  }) : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;
  final TokenProvider? tokenProvider;
  final TokenRefresher? tokenRefresher;

  Future<AuthSession> login(String email, String password) async {
    final body = await _sendData(
      'POST',
      '/api/v1/auth/login',
      body: {'email': email, 'password': password},
      authenticated: false,
    );
    return AuthSession.fromJson(body);
  }

  Future<AuthSession> refresh(String refreshToken) async {
    final body = await _sendData(
      'POST',
      '/api/v1/auth/refresh',
      body: {'refreshToken': refreshToken},
      authenticated: false,
    );
    return AuthSession.fromJson(body);
  }

  Future<AuthUser> currentUser([String? accessToken]) async {
    final body = await _sendData(
      'GET',
      '/api/v1/auth/me',
      token: accessToken,
      authenticated: accessToken == null,
    );
    return AuthUser.fromJson(body);
  }

  Future<void> logout([String? accessToken]) async {
    await _sendData(
      'POST',
      '/api/v1/auth/logout',
      token: accessToken,
      authenticated: accessToken == null,
    );
  }

  // --- Results (Phase 6) ---

  Future<List<Map<String, Object?>>> listEligibleElections() async {
    final data = await _sendData('GET', '/api/v1/results/eligible-elections');
    final items = data['items'] ?? data['elections'] ?? data;
    if (items is List) {
      return items.map((e) => Map<String, Object?>.from(e as Map)).toList();
    }
    return const [];
  }

  Future<List<Map<String, Object?>>> listEligibleContests(String electionId) async {
    final data = await _sendData(
      'GET',
      '/api/v1/results/elections/$electionId/contests',
    );
    final items = data['items'] ?? data['contests'] ?? data;
    if (items is List) {
      return items.map((e) => Map<String, Object?>.from(e as Map)).toList();
    }
    return const [];
  }

  Future<Map<String, Object?>> getSubmissionContext({
    required String electionId,
    required String contestId,
  }) {
    return _sendData(
      'GET',
      '/api/v1/results/elections/$electionId/contests/$contestId/context',
    );
  }

  Future<Map<String, Object?>> changePassword({
    required String currentPassword,
    required String newPassword,
  }) {
    return _sendData(
      'POST',
      '/api/v1/auth/change-password',
      body: {
        'currentPassword': currentPassword,
        'newPassword': newPassword,
      },
    );
  }

  Future<Map<String, Object?>> submitResult(Map<String, Object?> body) {
    return _sendData('POST', '/api/v1/results', body: body);
  }

  Future<Map<String, Object?>> getSubmission(String submissionId) {
    return _sendData('GET', '/api/v1/results/$submissionId');
  }

  Future<Map<String, Object?>> listMySubmissions({
    String? electionId,
    String? contestId,
    String? status,
    int page = 1,
    int pageSize = 50,
  }) {
    return _sendData(
      'GET',
      '/api/v1/results/my-submissions',
      queryParameters: {
        'page': '$page',
        'pageSize': '$pageSize',
        if (electionId != null && electionId.isNotEmpty) 'electionId': electionId,
        if (contestId != null && contestId.isNotEmpty) 'contestId': contestId,
        if (status != null && status.isNotEmpty) 'status': status,
      },
    );
  }

  Future<Map<String, Object?>> listAdminSubmissions({
    String? electionId,
    String? contestId,
    String? stateId,
    String? lgaId,
    String? wardId,
    String? pollingUnitId,
    String? status,
    String? search,
    int page = 1,
    int pageSize = 50,
  }) {
    return _sendData(
      'GET',
      '/api/v1/results/admin',
      queryParameters: {
        'page': '$page',
        'pageSize': '$pageSize',
        if (electionId != null && electionId.isNotEmpty) 'electionId': electionId,
        if (contestId != null && contestId.isNotEmpty) 'contestId': contestId,
        if (stateId != null && stateId.isNotEmpty) 'stateId': stateId,
        if (lgaId != null && lgaId.isNotEmpty) 'lgaId': lgaId,
        if (wardId != null && wardId.isNotEmpty) 'wardId': wardId,
        if (pollingUnitId != null && pollingUnitId.isNotEmpty)
          'pollingUnitId': pollingUnitId,
        if (status != null && status.isNotEmpty) 'status': status,
        if (search != null && search.isNotEmpty) 'search': search,
      },
    );
  }

  Future<Map<String, Object?>> collationSummary({
    required String electionId,
    required String contestId,
    String level = 'state',
    String? stateId,
    String? lgaId,
    String? wardId,
    String? pollingUnitId,
  }) {
    return _sendData(
      'GET',
      '/api/v1/collation/summary',
      queryParameters: {
        'electionId': electionId,
        'contestId': contestId,
        'level': level,
        if (stateId != null && stateId.isNotEmpty) 'stateId': stateId,
        if (lgaId != null && lgaId.isNotEmpty) 'lgaId': lgaId,
        if (wardId != null && wardId.isNotEmpty) 'wardId': wardId,
        if (pollingUnitId != null && pollingUnitId.isNotEmpty)
          'pollingUnitId': pollingUnitId,
      },
    );
  }

  Future<Map<String, Object?>> collationOutstanding({
    required String electionId,
    required String contestId,
    String? stateId,
    String? lgaId,
    String? wardId,
    int page = 1,
    int pageSize = 50,
  }) {
    return _sendData(
      'GET',
      '/api/v1/collation/outstanding',
      queryParameters: {
        'electionId': electionId,
        'contestId': contestId,
        'page': '$page',
        'pageSize': '$pageSize',
        if (stateId != null && stateId.isNotEmpty) 'stateId': stateId,
        if (lgaId != null && lgaId.isNotEmpty) 'lgaId': lgaId,
        if (wardId != null && wardId.isNotEmpty) 'wardId': wardId,
      },
    );
  }

  Future<Map<String, Object?>> collationBreakdown({
    required String electionId,
    required String contestId,
    required String parentLevel,
    String? stateId,
    String? lgaId,
    String? wardId,
    int page = 1,
    int pageSize = 100,
  }) {
    return _sendData(
      'GET',
      '/api/v1/collation/breakdown',
      queryParameters: {
        'electionId': electionId,
        'contestId': contestId,
        'parentLevel': parentLevel,
        'page': '$page',
        'pageSize': '$pageSize',
        if (stateId != null && stateId.isNotEmpty) 'stateId': stateId,
        if (lgaId != null && lgaId.isNotEmpty) 'lgaId': lgaId,
        if (wardId != null && wardId.isNotEmpty) 'wardId': wardId,
      },
    );
  }

  Future<List<Map<String, Object?>>> listElections({String? status}) async {
    final data = await _sendData(
      'GET',
      '/api/v1/elections',
      queryParameters: {
        if (status != null && status.isNotEmpty) 'status': status,
        'pageSize': '100',
      },
    );
    return _itemsList(data);
  }

  Future<List<Map<String, Object?>>> listElectionContests(String electionId) async {
    final data = await _sendData('GET', '/api/v1/elections/$electionId');
    final contests = data['contests'];
    if (contests is List) {
      return contests.map((e) => Map<String, Object?>.from(e as Map)).toList();
    }
    return const [];
  }

  /// Binary export download — returns raw bytes and content headers.
  Future<({Uint8List bytes, String? contentType, String? fileName})> downloadExport(
    String path, {
    Map<String, String>? queryParameters,
  }) async {
    final response = await send(
      'GET',
      path.startsWith('/') ? path : '/$path',
      queryParameters: queryParameters,
    );
    if (response.statusCode >= 400) {
      throw _errorFrom(response.decoded, response.statusCode);
    }
    final disposition = response.raw.headers['content-disposition'];
    String? fileName;
    if (disposition != null) {
      final match = RegExp(r'filename="?([^";]+)"?').firstMatch(disposition);
      fileName = match?.group(1);
    }
    return (
      bytes: response.raw.bodyBytes,
      contentType: response.raw.headers['content-type'],
      fileName: fileName,
    );
  }

  // --- Evidence (Phase 7) ---

  Future<Map<String, Object?>> getEvidenceRequirements() {
    return _sendData('GET', '/api/v1/evidence/requirements');
  }

  Future<Map<String, Object?>> authorizeEvidenceUpload(Map<String, Object?> body) {
    return _sendData('POST', '/api/v1/evidence/uploads', body: body);
  }

  Future<Map<String, Object?>> authorizeEvidenceParts({
    required String uploadId,
    required String uploadToken,
    required List<int> partNumbers,
  }) {
    return _sendData(
      'POST',
      '/api/v1/evidence/uploads/$uploadId/parts',
      body: {'partNumbers': partNumbers},
      uploadToken: uploadToken,
    );
  }

  Future<Map<String, Object?>> completeEvidenceUpload({
    required String uploadId,
    required String uploadToken,
    Map<String, Object?>? body,
  }) {
    return _sendData(
      'POST',
      '/api/v1/evidence/uploads/$uploadId/complete',
      body: body ?? const {},
      uploadToken: uploadToken,
    );
  }

  Future<Map<String, Object?>> abortEvidenceUpload({
    required String uploadId,
    required String uploadToken,
    String? reason,
  }) {
    return _sendData(
      'POST',
      '/api/v1/evidence/uploads/$uploadId/abort',
      body: {if (reason != null) 'reason': reason},
      uploadToken: uploadToken,
    );
  }

  Future<Map<String, Object?>> getEvidence(String evidenceId) {
    return _sendData('GET', '/api/v1/evidence/$evidenceId');
  }

  Future<Map<String, Object?>> listSubmissionEvidence(String submissionId) {
    return _sendData('GET', '/api/v1/evidence/submissions/$submissionId');
  }

  Future<Map<String, Object?>> authorizeEvidenceDownload(String evidenceId) {
    return _sendData('GET', '/api/v1/evidence/$evidenceId/download');
  }

  /// Direct client→R2 PUT (or any absolute URL). Never routes through the Worker.
  Future<http.Response> putBytes({
    required Uri url,
    required Uint8List bytes,
    Map<String, String>? headers,
  }) async {
    try {
      return await _client.put(url, headers: headers, body: bytes);
    } catch (_) {
      throw const AppException(
        code: 'NETWORK',
        message: 'The upload endpoint could not be reached.',
      );
    }
  }

  // --- User admin ---

  Future<Map<String, Object?>> listUsers({
    String? search,
    String? role,
    String? status,
    String? stateId,
    String? lgaId,
    String? wardId,
    String? pollingUnitId,
    int page = 1,
    int pageSize = 100,
  }) {
    final query = <String, String>{
      'page': '$page',
      'pageSize': '$pageSize',
      if (search != null && search.isNotEmpty) 'search': search,
      if (role != null && role.isNotEmpty) 'role': role,
      if (status != null && status.isNotEmpty) 'status': status,
      if (stateId != null && stateId.isNotEmpty) 'stateId': stateId,
      if (lgaId != null && lgaId.isNotEmpty) 'lgaId': lgaId,
      if (wardId != null && wardId.isNotEmpty) 'wardId': wardId,
      if (pollingUnitId != null && pollingUnitId.isNotEmpty)
        'pollingUnitId': pollingUnitId,
    };
    return _sendData('GET', '/api/v1/users', queryParameters: query);
  }

  Future<Map<String, Object?>> getUser(String userId) {
    return _sendData('GET', '/api/v1/users/$userId');
  }

  Future<Map<String, Object?>> createUser(Map<String, Object?> body) {
    return _sendData('POST', '/api/v1/users', body: body);
  }

  Future<Map<String, Object?>> updateUser(
    String userId,
    Map<String, Object?> body,
  ) {
    return _sendData('PATCH', '/api/v1/users/$userId', body: body);
  }

  Future<Map<String, Object?>> resetUserPassword(String userId) {
    return _sendData('POST', '/api/v1/users/$userId/reset-password');
  }

  Future<Map<String, Object?>> activateUser(String userId) {
    return _sendData('POST', '/api/v1/users/$userId/activate');
  }

  Future<Map<String, Object?>> deactivateUser(String userId) {
    return _sendData('POST', '/api/v1/users/$userId/deactivate');
  }

  Future<Map<String, Object?>> suspendUser(String userId) {
    return _sendData('POST', '/api/v1/users/$userId/suspend');
  }

  Future<Map<String, Object?>> restoreUser(String userId) {
    return _sendData('POST', '/api/v1/users/$userId/restore');
  }

  Future<Map<String, Object?>> deleteUser(String userId) {
    return _sendData('POST', '/api/v1/users/$userId/delete');
  }

  // --- Notifications ---

  Future<Map<String, Object?>> listNotifications({
    int page = 1,
    int pageSize = 50,
    bool unreadOnly = false,
  }) {
    final query = <String, String>{
      'page': '$page',
      'pageSize': '$pageSize',
      if (unreadOnly) 'unreadOnly': 'true',
    };
    return _sendData('GET', '/api/v1/notifications', queryParameters: query);
  }

  Future<Map<String, Object?>> notificationUnreadCount() {
    return _sendData('GET', '/api/v1/notifications/unread-count');
  }

  Future<Map<String, Object?>> markNotificationRead(String notificationId) {
    return _sendData('POST', '/api/v1/notifications/$notificationId/read');
  }

  Future<Map<String, Object?>> markAllNotificationsRead() {
    return _sendData('POST', '/api/v1/notifications/read-all');
  }

  // --- Geography ---

  Future<List<Map<String, Object?>>> listStates() async {
    final data = await _sendData('GET', '/api/v1/geography/states');
    return _itemsList(data);
  }

  Future<List<Map<String, Object?>>> listLgas({required String stateId}) async {
    final data = await _sendData(
      'GET',
      '/api/v1/geography/lgas',
      queryParameters: {'stateId': stateId},
    );
    return _itemsList(data);
  }

  Future<List<Map<String, Object?>>> listWards({required String lgaId}) async {
    final data = await _sendData(
      'GET',
      '/api/v1/geography/wards',
      queryParameters: {'lgaId': lgaId},
    );
    return _itemsList(data);
  }

  Future<List<Map<String, Object?>>> listPollingUnits({
    required String wardId,
  }) async {
    final data = await _sendData(
      'GET',
      '/api/v1/geography/polling-units',
      queryParameters: {'wardId': wardId},
    );
    return _itemsList(data);
  }

  List<Map<String, Object?>> _itemsList(Map<String, Object?> data) {
    final items = data['items'];
    if (items is List) {
      return items.map((e) => Map<String, Object?>.from(e as Map)).toList();
    }
    return const [];
  }

  Future<Map<String, Object?>> _sendData(
    String method,
    String path, {
    Map<String, Object?>? body,
    String? token,
    String? uploadToken,
    bool authenticated = true,
    Map<String, String>? queryParameters,
  }) async {
    final response = await send(
      method,
      path,
      body: body,
      token: token,
      uploadToken: uploadToken,
      authenticated: authenticated,
      queryParameters: queryParameters,
    );
    final decoded = response.decoded;
    if (response.statusCode >= 400) {
      throw _errorFrom(decoded, response.statusCode);
    }
    if (decoded is Map) {
      final data = decoded['data'];
      if (data is Map) {
        return Map<String, Object?>.from(data);
      }
      if (data is List) {
        return {'items': data};
      }
    }
    throw const AppException(
      code: 'INVALID_RESPONSE',
      message: 'The API returned an unexpected response.',
    );
  }

  Future<ApiResponse> send(
    String method,
    String path, {
    Map<String, Object?>? body,
    String? token,
    String? uploadToken,
    bool authenticated = true,
    bool allowRefreshRetry = true,
    Map<String, String>? queryParameters,
  }) async {
    var accessToken = token;
    if (authenticated && accessToken == null && tokenProvider != null) {
      accessToken = await tokenProvider!();
    }

    var uri = Uri.parse('$baseUrl$path');
    if (queryParameters != null && queryParameters.isNotEmpty) {
      uri = uri.replace(queryParameters: queryParameters);
    }
    final headers = <String, String>{
      'content-type': 'application/json',
      if (accessToken != null) 'authorization': 'Bearer $accessToken',
      if (uploadToken != null) 'x-upload-token': uploadToken,
    };

    late http.Response response;
    try {
      response = switch (method) {
        'POST' => await _client.post(
            uri,
            headers: headers,
            body: jsonEncode(body ?? {}),
          ),
        'PUT' => await _client.put(
            uri,
            headers: headers,
            body: body == null ? null : jsonEncode(body),
          ),
        'PATCH' => await _client.patch(
            uri,
            headers: headers,
            body: body == null ? null : jsonEncode(body),
          ),
        _ => await _client.get(uri, headers: headers),
      };
    } catch (_) {
      throw const AppException(
        code: 'NETWORK',
        message: 'The API could not be reached.',
      );
    }

    if (response.statusCode == 401 &&
        authenticated &&
        allowRefreshRetry &&
        tokenRefresher != null) {
      final refreshed = await tokenRefresher!();
      if (refreshed != null) {
        return send(
          method,
          path,
          body: body,
          token: refreshed,
          uploadToken: uploadToken,
          authenticated: false,
          allowRefreshRetry: false,
          queryParameters: queryParameters,
        );
      }
    }

    Object? decoded;
    if (response.body.isNotEmpty) {
      try {
        decoded = jsonDecode(response.body);
      } catch (_) {
        decoded = null;
      }
    }
    return ApiResponse(statusCode: response.statusCode, decoded: decoded, raw: response);
  }

  AppException _errorFrom(Object? decoded, int statusCode) {
    final error = decoded is Map ? decoded['error'] : null;
    final message = error is Map && error['message'] is String
        ? error['message'] as String
        : 'The request failed.';
    final code = error is Map && error['code'] is String
        ? error['code'] as String
        : 'REQUEST_FAILED';
    final permanent = statusCode == 400 ||
        statusCode == 403 ||
        statusCode == 404 ||
        statusCode == 409 ||
        code == 'ELECTION_NOT_OPEN' ||
        code == 'VALIDATION_ERROR' ||
        code == 'IDEMPOTENCY_CONFLICT' ||
        code == 'ALREADY_SUBMITTED';
    return AppException(
      code: code,
      message: message,
      statusCode: statusCode,
      permanent: permanent,
    );
  }
}

class ApiResponse {
  const ApiResponse({
    required this.statusCode,
    required this.decoded,
    required this.raw,
  });

  final int statusCode;
  final Object? decoded;
  final http.Response raw;

  bool get ok => statusCode >= 200 && statusCode < 300;
}
