import 'package:field_app/core/storage/session_repository.dart';
import 'package:field_app/features/auth/auth_repository.dart';
import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'dart:convert';

void main() {
  test('saves a session and clears it on logout', () async {
    final store = MemoryKeyValueStore();
    final sessions = SessionRepository(store);
    final api = ApiClient(
      baseUrl: 'http://localhost:8787',
      client: MockClient((request) async {
        if (request.url.path.endsWith('/logout')) {
          expect(request.headers['authorization'], 'Bearer access');
          return http.Response(jsonEncode({'data': {'signedOut': true}}), 200);
        }
        return http.Response(
          jsonEncode({
            'data': {
              'accessToken': 'access',
              'refreshToken': 'refresh',
              'accessExpiresAt': '2026-12-05T12:00:00.000Z',
              'refreshExpiresAt': '2026-12-19T12:00:00.000Z',
              'user': {
                'id': '1',
                'fullName': 'Ada',
                'email': 'ada@example.com',
                'accountStatus': 'active',
                'roles': ['POLLING_UNIT_OFFICER'],
              },
            },
          }),
          200,
        );
      }),
    );
    final auth = AuthRepository(api: api, sessions: sessions);

    final user = await auth.login(' Ada@Example.com ', 'secret');
    expect(user.email, 'ada@example.com');
    expect((await sessions.read())?.accessToken, 'access');

    await auth.logout();
    expect(await sessions.read(), isNull);
  });

  test('round-trips a stored session', () async {
    final sessions = SessionRepository(MemoryKeyValueStore());
    const session = AuthSession(
      accessToken: 'access',
      refreshToken: 'refresh',
      accessExpiresAt: '2026-12-05T12:00:00.000Z',
      refreshExpiresAt: '2026-12-19T12:00:00.000Z',
      user: AuthUser(
        id: '1',
        fullName: 'Ada',
        email: 'ada@example.com',
        accountStatus: 'active',
        roles: ['POLLING_UNIT_OFFICER'],
      ),
    );
    await sessions.save(session);
    final stored = await sessions.read();
    expect(stored?.refreshToken, 'refresh');
    expect(stored?.user.fullName, 'Ada');
  });
}
