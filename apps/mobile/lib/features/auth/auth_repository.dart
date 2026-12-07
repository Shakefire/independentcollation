import '../../core/network/api_client.dart';
import '../../core/storage/session_repository.dart';
import '../../core/sync/sync_service.dart';
import '../../core/utils/normalize_email.dart';
import '../../shared/models/auth_session.dart';

class AuthRepository {
  AuthRepository({required ApiClient api, required SessionRepository sessions})
    : _api = api,
      _sessions = sessions;

  final ApiClient _api;
  final SessionRepository _sessions;

  Future<AuthUser> login(String email, String password) async {
    final session = await _api.login(normalizeEmail(email), password);
    await _sessions.save(session);
    // New credentials are valid — unlatch any pause left by a prior expired session.
    SyncService.instance.bindOwnerUserId(session.user.id);
    return session.user;
  }

  Future<void> logout() async {
    final session = await _sessions.read();
    if (session != null) {
      try {
        await _api.logout(session.accessToken);
      } catch (_) {
        // The local session is still removed if the API is unreachable.
      }
    }
    await _sessions.clear();
  }
}
