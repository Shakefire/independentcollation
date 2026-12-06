import '../storage/session_repository.dart';
import '../../shared/models/auth_session.dart';
import 'api_client.dart';

/// Serializes concurrent refresh attempts so only one rotation runs at a time.
class SessionGuard {
  SessionGuard({
    required this.sessionRepository,
    required this.apiClient,
  });

  final SessionRepository sessionRepository;
  final ApiClient apiClient;

  Future<AuthSession?>? _refreshInFlight;
  bool _paused = false;

  bool get isPaused => _paused;

  void pauseSync() => _paused = true;

  void resumeSync() => _paused = false;

  Future<String?> currentAccessToken() async {
    final session = await sessionRepository.read();
    return session?.accessToken;
  }

  Future<AuthSession?> currentSession() => sessionRepository.read();

  /// Returns a valid access token, refreshing once if expired or forced.
  Future<String?> ensureAccessToken({bool forceRefresh = false}) async {
    if (_paused) return null;
    final session = await sessionRepository.read();
    if (session == null) {
      _paused = true;
      return null;
    }

    final expired = DateTime.tryParse(session.accessExpiresAt)?.isBefore(
          DateTime.now().toUtc().add(const Duration(seconds: 30)),
        ) ??
        true;

    if (!forceRefresh && !expired) {
      return session.accessToken;
    }

    return _refreshSerialized(session);
  }

  Future<String?> _refreshSerialized(AuthSession session) async {
    if (_refreshInFlight != null) {
      final shared = await _refreshInFlight;
      return shared?.accessToken;
    }

    _refreshInFlight = () async {
      try {
        final refreshed = await apiClient.refresh(session.refreshToken);
        await sessionRepository.save(refreshed);
        _paused = false;
        return refreshed;
      } catch (_) {
        _paused = true;
        return null;
      } finally {
        _refreshInFlight = null;
      }
    }();

    final result = await _refreshInFlight;
    return result?.accessToken;
  }
}
