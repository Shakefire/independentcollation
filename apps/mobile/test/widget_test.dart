import 'package:field_app/core/config/app_config.dart';
import 'package:field_app/core/copy/branding.dart';
import 'package:field_app/core/theme/app_colors.dart';
import 'package:field_app/features/polling_unit_officer/presentation/change_password_page.dart';
import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/storage/session_repository.dart';
import 'package:field_app/core/widgets/app_text_field.dart';
import 'package:field_app/core/widgets/confirmation_dialog.dart';
import 'package:field_app/core/widgets/empty_view.dart';
import 'package:field_app/core/widgets/error_view.dart';
import 'package:field_app/core/widgets/success_view.dart';
import 'package:field_app/features/auth/auth_repository.dart';
import 'package:field_app/features/auth/presentation/login_screen.dart';
import 'package:field_app/features/auth/presentation/splash_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('splash shows product identity', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: SplashScreen(onReady: () {}),
      ),
    );
    expect(Branding.productName, 'Independent Collation');
    expect(find.text(Branding.productName), findsOneWidget);
    expect(find.text('Loading...'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 900));
  });

  testWidgets('change password validation uses the error color', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: ChangePasswordPage()));
    await tester.tap(find.text('Update password'));
    await tester.pump();

    final error = tester.widget<Text>(find.text('Enter your current password.'));
    expect(error.style?.color, AppColors.error);
  });

  testWidgets('login renders and validates required fields', (tester) async {
    final auth = AuthRepository(
      api: ApiClient(baseUrl: 'http://localhost:8787'),
      sessions: SessionRepository(MemoryKeyValueStore()),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: LoginScreen(auth: auth, onSignedIn: () {}),
      ),
    );

    expect(find.text('Welcome to Independent Collation'), findsOneWidget);
    expect(find.text('User ID'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);

    await tester.tap(find.text('Sign in'));
    await tester.pump();
    expect(find.text('Enter your User ID.'), findsOneWidget);
    expect(find.text('Enter your password.'), findsOneWidget);
  });

  testWidgets('password visibility toggles', (tester) async {
    final controller = TextEditingController(text: 'secret');
    var obscure = true;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) {
              return AppTextField(
                label: 'Password',
                controller: controller,
                obscureText: obscure,
                onToggleObscure: () => setState(() => obscure = !obscure),
              );
            },
          ),
        ),
      ),
    );

    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
    await tester.tap(find.byIcon(Icons.visibility_outlined));
    await tester.pump();
    expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);
  });

  testWidgets('error, success and empty states render', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: ErrorView(onRetry: () {}, onBack: () {}),
      ),
    );
    expect(find.text('Something went wrong'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        home: SuccessView(
          title: 'Successful',
          message: 'Your action was completed.',
          actionLabel: 'Continue',
          onAction: () {},
        ),
      ),
    );
    expect(find.text('Successful'), findsOneWidget);

    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: EmptyView())),
    );
    expect(find.text('Nothing to display yet.'), findsOneWidget);
  });

  testWidgets('confirmation dialog returns a choice', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            return Scaffold(
              body: TextButton(
                onPressed: () => showAppConfirmDialog(
                  context: context,
                  title: 'Confirm action',
                  message: 'Are you sure you want to continue?',
                ),
                child: const Text('Open'),
              ),
            );
          },
        ),
      ),
    );
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(find.text('Confirm action'), findsOneWidget);
    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();
  });

  testWidgets('config smoke', (tester) async {
    expect(
      const AppConfig(
        environment: 'test',
        apiBaseUrl: 'http://localhost:8787',
        publicPortalUrl: 'https://erms-public-web.vercel.app',
      ).apiBaseUrl,
      'http://localhost:8787',
    );
  });
}
