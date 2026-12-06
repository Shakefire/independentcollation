import '../storage/session_repository.dart';

/// Holds short-lived upload tokens outside SQLite (never persisted in sync tables).
class UploadTokenVault {
  UploadTokenVault(this._store);

  final KeyValueStore _store;
  static const _prefix = 'upload_token:';

  Future<void> save(String uploadSessionId, String token) {
    return _store.write('$_prefix$uploadSessionId', token);
  }

  Future<String?> read(String uploadSessionId) {
    return _store.read('$_prefix$uploadSessionId');
  }

  Future<void> delete(String uploadSessionId) {
    return _store.delete('$_prefix$uploadSessionId');
  }
}
