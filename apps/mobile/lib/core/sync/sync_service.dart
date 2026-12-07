import '../network/api_client.dart';
import '../network/connectivity_monitor.dart';
import '../network/session_guard.dart';
import '../storage/local_database.dart';
import '../storage/session_repository.dart';
import 'evidence_uploader.dart';
import 'offline_repository.dart';
import 'sync_engine.dart';
import 'upload_token_vault.dart';

/// Application-level wiring for the offline sync stack.
class SyncService {
  SyncService._();

  static final SyncService instance = SyncService._();

  SyncEngine? engine;
  OfflineRepository? repository;
  SessionGuard? sessionGuard;
  ConnectivityMonitor? connectivity;
  ApiClient? client;
  UploadTokenVault? _tokenVault;
  bool _initialized = false;

  ApiClient get api {
    final resolved = engine?.api ?? client;
    if (resolved == null) {
      throw StateError('SyncService is not initialized.');
    }
    return resolved;
  }

  bool get isReady => _initialized && engine != null;

  void bindOwnerUserId(String? userId) {
    engine?.bindOwnerUserId(userId);
    if (userId != null && userId.isNotEmpty) {
      sessionGuard?.resumeSync();
    } else {
      sessionGuard?.pauseSync();
    }
  }

  Future<void> clearUploadTokens() async {
    await _tokenVault?.clearAll();
  }

  Future<void> initialize({
    required ApiClient apiClient,
    required SessionRepository sessionRepository,
    required KeyValueStore secureStore,
    LocalDatabase? database,
    ConnectivityMonitor? connectivityMonitor,
    SyncEngine? engineOverride,
  }) async {
    if (_initialized && engineOverride == null) return;

    final db = database ?? await LocalDatabase.open();
    repository = OfflineRepository(db);
    connectivity = connectivityMonitor ?? DeviceConnectivityMonitor();
    sessionGuard = SessionGuard(
      sessionRepository: sessionRepository,
      apiClient: apiClient,
    );

    // Prefer a client that can refresh; reuse the provided instance when already hooked.
    final guardedClient = ApiClient(
      baseUrl: apiClient.baseUrl,
      tokenProvider: () => sessionGuard!.ensureAccessToken(),
      tokenRefresher: () => sessionGuard!.ensureAccessToken(forceRefresh: true),
    );

    final vault = UploadTokenVault(secureStore);
    _tokenVault = vault;
    final uploader = EvidenceUploader(
      api: guardedClient,
      repository: repository!,
      tokenVault: vault,
    );

    client = guardedClient;
    engine = engineOverride ??
        SyncEngine(
          repository: repository!,
          api: guardedClient,
          sessionGuard: sessionGuard!,
          connectivity: connectivity!,
          evidenceUploader: uploader,
        );
    engine!.start();
    _initialized = true;
  }

  Future<void> triggerSync() async {
    await engine?.tick();
  }

  Future<void> dispose() async {
    await engine?.dispose();
    connectivity?.dispose();
    _initialized = false;
  }
}
