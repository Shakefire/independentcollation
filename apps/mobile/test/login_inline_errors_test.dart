import 'package:field_app/core/errors/app_exception.dart';
import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/storage/session_repository.dart';
import 'package:field_app/core/theme/app_theme.dart';
import 'package:field_app/features/auth/auth_repository.dart';
import 'package:field_app/features/auth/presentation/login_screen.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeAuthRepository extends AuthRepository {
  _FakeAuthRepository()
      : super(
          api: ApiClient(baseUrl: 'http://localhost'),
          sessions: SessionRepository(MemoryKeyValueStore()),
        );

  AppException? failWith;
  int loginCalls = 0;

  @override
  Future<AuthUser> login(String email, String password) async {
    loginCalls += 1;
    final error = failWith;
    if (error != null) throw error;
    return const AuthUser(
      id: 'u1',
      fullName: 'Officer',
      email: 'o@example.com',
      accountStatus: 'active',
      roles: ['POLLING_UNIT_OFFICER'],
    );
  }
}

void main() {
  testWidgets('invalid credentials stay on the login form with inline error', (
    tester,
  ) async {
    final auth = _FakeAuthRepository()
      ..failWith = const AppException(
        code: 'UNAUTHORIZED',
        message: 'Invalid credentials',
        statusCode: 401,
      );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: LoginScreen(auth: auth, onSignedIn: () {}),
      ),
    );

    await tester.enterText(find.byType(TextField).at(0), 'PUO-001');
    await tester.enterText(find.byType(TextField).at(1), 'wrong-password');
    await tester.tap(find.text('Sign in'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(find.text('Welcome to Independent Collation'), findsOneWidget);
    expect(find.textContaining('Unable to sign in'), findsOneWidget);
    expect(find.text('PUO-001'), findsOneWidget);
    expect(auth.loginCalls, 1);
  });

  testWidgets('successful login clears the password field', (tester) async {
    final auth = _FakeAuthRepository();
    var signedIn = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: LoginScreen(
          auth: auth,
          onSignedIn: () => signedIn = true,
        ),
      ),
    );

    await tester.enterText(find.byType(TextField).at(0), 'PUO-001');
    await tester.enterText(find.byType(TextField).at(1), 'Correct-horse-battery1');
    await tester.tap(find.text('Sign in'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(signedIn, isTrue);
    final passwordField = tester.widget<TextField>(find.byType(TextField).at(1));
    expect(passwordField.controller?.text, isEmpty);
  });
}
