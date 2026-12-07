import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/features/lga_admin/lga_admin_shell.dart';
import 'package:field_app/features/lga_admin/presentation/dashboard_page.dart';
import 'package:field_app/features/lga_admin/presentation/users/create_user_page.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('LGA Admin shell shows assigned LGA and bottom nav', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: LgaAdminShell(
          user: const AuthUser(
            id: 'LGA-BAU-KAT-0001',
            fullName: 'Amina Ibrahim',
            email: 'user@example.org',
            accountStatus: 'active',
            roles: ['lga_admin'],
            assignedStateId: 'st-bau',
            assignedStateName: 'Bauchi State',
            assignedLgaId: 'lga-kat',
            assignedLgaName: 'Katagum',
          ),
          onSignOut: () async {},
          api: ApiClient(baseUrl: 'http://localhost'),
        ),
      ),
    );

    expect(find.textContaining('Katagum'), findsWidgets);
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Users'), findsWidgets);
    expect(find.text('Monitoring'), findsOneWidget);
    expect(find.text('Results'), findsOneWidget);
    expect(find.text('Reports'), findsWidgets);
    expect(find.text('LGA Administration'), findsOneWidget);
  });

  testWidgets('dashboard shows LGA overview metrics', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: LgaDashboardPage(
            user: const AuthUser(
              id: 'LGA-BAU-KAT-0001',
              fullName: 'Amina Ibrahim',
              email: 'user@example.org',
              accountStatus: 'active',
              roles: ['lga_admin'],
              assignedStateId: 'st-bau',
              assignedStateName: 'Bauchi State',
              assignedLgaId: 'lga-kat',
              assignedLgaName: 'Katagum',
            ),
            api: ApiClient(baseUrl: 'http://localhost'),
            onOpenUsers: () {},
            onOpenMonitoring: () {},
            onOpenResults: () {},
            onOpenReports: () {},
            onOpenWard: (_) {},
          ),
        ),
      ),
    );

    expect(find.text('LGA OVERVIEW'), findsOneWidget);
    expect(find.text('LIVE REPORTING'), findsOneWidget);
    expect(find.text('WARD PERFORMANCE'), findsOneWidget);
    expect(find.textContaining('ASSIGNED LGA'), findsOneWidget);
    expect(find.textContaining('Katagum'), findsWidgets);
    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('create user only offers ward supervisor and polling unit officer', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: LgaCreateUserPage(
          api: ApiClient(baseUrl: 'http://localhost'),
          authUser: const AuthUser(
            id: 'LGA-BAU-KAT-0001',
            fullName: 'Amina Ibrahim',
            email: 'user@example.org',
            accountStatus: 'active',
            roles: ['lga_admin'],
            assignedStateId: 'st-bau',
            assignedStateName: 'Bauchi State',
            assignedLgaId: 'lga-kat',
            assignedLgaName: 'Katagum',
          ),
        ),
      ),
    );
    await tester.enterText(find.byType(TextField).at(0), 'Test User');
    await tester.enterText(find.byType(TextField).at(1), '+2348000000000');
    await tester.enterText(find.byType(TextField).at(2), 'test.user@example.com');
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();

    expect(find.text('Ward Supervisor'), findsOneWidget);
    expect(find.text('Polling Unit Officer'), findsOneWidget);
    expect(find.text('LGA Admin'), findsNothing);
    expect(find.text('State Admin'), findsNothing);
    expect(find.text('Super Admin'), findsNothing);
  });

}
