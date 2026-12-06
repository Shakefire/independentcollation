import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/storage/session_repository.dart';
import 'package:field_app/core/theme/app_theme.dart';
import 'package:field_app/features/auth/auth_repository.dart';
import 'package:field_app/features/auth/presentation/login_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('golden login', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    final auth = AuthRepository(
      api: ApiClient(baseUrl: 'http://localhost:8787'),
      sessions: SessionRepository(MemoryKeyValueStore()),
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: LoginScreen(auth: auth, onSignedIn: () {}, publicPortalUrl: 'public'),
      ),
    );
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/login.png'),
    );
  });
}
