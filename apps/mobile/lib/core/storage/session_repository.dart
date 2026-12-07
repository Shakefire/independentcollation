import 'dart:convert';

import '../constants/storage_keys.dart';
import '../../shared/models/auth_session.dart';

abstract class KeyValueStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
  Future<Map<String, String>> readAll();
}

class MemoryKeyValueStore implements KeyValueStore {
  final Map<String, String> values = {};

  @override
  Future<void> delete(String key) async => values.remove(key);

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<Map<String, String>> readAll() async => Map<String, String>.from(values);
}

class SessionRepository {
  SessionRepository(this._store);

  final KeyValueStore _store;

  Future<void> save(AuthSession session) async {
    await _store.write(accessTokenKey, session.accessToken);
    await _store.write(refreshTokenKey, session.refreshToken);
    await _store.write(accessExpiryKey, session.accessExpiresAt);
    await _store.write(refreshExpiryKey, session.refreshExpiresAt);
    await _store.write(userKey, jsonEncode(session.user.toJson()));
  }

  Future<AuthSession?> read() async {
    final accessToken = await _store.read(accessTokenKey);
    final refreshToken = await _store.read(refreshTokenKey);
    final accessExpiresAt = await _store.read(accessExpiryKey);
    final refreshExpiresAt = await _store.read(refreshExpiryKey);
    final userJson = await _store.read(userKey);
    if (accessToken == null ||
        refreshToken == null ||
        accessExpiresAt == null ||
        refreshExpiresAt == null ||
        userJson == null) {
      return null;
    }
    return AuthSession(
      accessToken: accessToken,
      refreshToken: refreshToken,
      accessExpiresAt: accessExpiresAt,
      refreshExpiresAt: refreshExpiresAt,
      user: AuthUser.fromJson(Map<String, dynamic>.from(jsonDecode(userJson) as Map)),
    );
  }

  Future<void> clear() async {
    await _store.delete(accessTokenKey);
    await _store.delete(refreshTokenKey);
    await _store.delete(accessExpiryKey);
    await _store.delete(refreshExpiryKey);
    await _store.delete(userKey);
  }
}
