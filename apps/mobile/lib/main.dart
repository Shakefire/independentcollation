import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'app.dart';
import 'core/config/app_config.dart';
import 'core/network/api_client.dart';
import 'core/network/session_guard.dart';
import 'core/storage/local_database.dart';
import 'core/storage/secure_key_value_store.dart';
import 'core/storage/session_repository.dart';
import 'core/sync/sync_service.dart';
import 'features/auth/auth_repository.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final config = AppConfig.fromEnvironment();
  LocalDatabase? database;
  if (!kIsWeb) {
    database = await LocalDatabase.open();
  }
  final secureStore = SecureKeyValueStore(
    FlutterSecureStorage(
      webOptions: const WebOptions(),
    ),
  );
  final sessions = SessionRepository(secureStore);
  late final SessionGuard sessionGuard;
  final api = ApiClient(
    baseUrl: config.apiBaseUrl,
    tokenProvider: () => sessionGuard.ensureAccessToken(),
    tokenRefresher: () => sessionGuard.ensureAccessToken(forceRefresh: true),
  );
  sessionGuard = SessionGuard(sessionRepository: sessions, apiClient: api);
  final auth = AuthRepository(
    api: api,
    sessions: sessions,
  );
  if (!kIsWeb && database != null) {
    await SyncService.instance.initialize(
      apiClient: api,
      sessionRepository: sessions,
      secureStore: secureStore,
      database: database,
    );
  }
  runApp(FieldApp(config: config, auth: auth, sessions: sessions, api: api));
}
