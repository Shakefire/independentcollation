import 'dart:convert';

import 'package:field_app/core/errors/app_exception.dart';
import 'package:field_app/core/network/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('login reads the session contract and reports API errors', () async {
    final client = ApiClient(
      baseUrl: 'http://localhost:8787',
      client: MockClient((request) async {
        expect(request.url.path, '/api/v1/auth/login');
        final body = jsonDecode(request.body) as Map<String, Object?>;
        if (body['password'] != 'correct-horse-battery') {
          return http.Response(
            jsonEncode({
              'error': {'code': 'INVALID_CREDENTIALS', 'message': 'Invalid email or password.'},
            }),
            401,
          );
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

    final session = await client.login('ada@example.com', 'correct-horse-battery');
    expect(session.user.roles, ['POLLING_UNIT_OFFICER']);

    expect(
      () => client.login('ada@example.com', 'nope'),
      throwsA(
        isA<AppException>().having((error) => error.code, 'code', 'INVALID_CREDENTIALS'),
      ),
    );
  });
}
