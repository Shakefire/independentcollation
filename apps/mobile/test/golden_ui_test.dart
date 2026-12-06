import 'package:field_app/core/theme/app_theme.dart';
import 'package:field_app/core/widgets/empty_view.dart';
import 'package:field_app/core/widgets/error_view.dart';
import 'package:field_app/core/widgets/success_view.dart';
import 'package:field_app/features/auth/presentation/splash_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Widget wrap(Widget child) {
    return MaterialApp(
      theme: buildAppTheme(),
      home: child,
    );
  }

  testWidgets('golden splash', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    await tester.pumpWidget(wrap(SplashScreen(onReady: () {})));
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/splash.png'),
    );
    await tester.pump(const Duration(milliseconds: 900));
  });

  testWidgets('golden error', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    await tester.pumpWidget(wrap(ErrorView(onRetry: () {}, onBack: () {})));
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/error.png'),
    );
  });

  testWidgets('golden success', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    await tester.pumpWidget(
      wrap(
        SuccessView(
          title: 'Successful',
          message: 'Your action was completed.',
          actionLabel: 'Continue',
          onAction: () {},
        ),
      ),
    );
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/success.png'),
    );
  });

  testWidgets('golden empty', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    await tester.pumpWidget(wrap(const Scaffold(body: EmptyView())));
    await expectLater(
      find.byType(MaterialApp),
      matchesGoldenFile('goldens/empty.png'),
    );
  });
}
