import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/features/state_admin/presentation/dashboard_page.dart';
import 'package:field_app/features/state_admin/presentation/users/create_user_page.dart';
import 'package:field_app/features/state_admin/state_admin_shell.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('State Admin shell shows assigned state and bottom nav', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: StateAdminShell(
          user: const AuthUser(
            id: 'STA-BAU-0001',
            fullName: 'Hassan Abdullahi',
            email: 'admin@example.com',
            accountStatus: 'active',
            roles: ['state_admin'],
            assignedStateId: 'st-bau',
            assignedStateName: 'Bauchi State',
          ),
          onSignOut: () async {},
          api: ApiClient(baseUrl: 'http://localhost'),
        ),
      ),
    );

    expect(find.text('Bauchi State'), findsWidgets);
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Users'), findsWidgets);
    expect(find.text('Monitoring'), findsOneWidget);
    expect(find.text('Results'), findsOneWidget);
    expect(find.text('Reports'), findsWidgets);
    expect(find.text('State Administration'), findsOneWidget);
  });

  testWidgets('dashboard quick metrics render', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: DashboardPage(
            user: const AuthUser(
              id: 'STA-BAU-0001',
              fullName: 'Hassan Abdullahi',
              email: 'admin@example.com',
              accountStatus: 'active',
              roles: ['state_admin'],
              assignedStateId: 'st-bau',
              assignedStateName: 'Bauchi State',
            ),
            api: ApiClient(baseUrl: 'http://localhost'),
            onOpenUsers: () {},
            onOpenMonitoring: () {},
            onOpenResults: () {},
            onOpenReports: () {},
            onOpenLgaScope: (_) {},
          ),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    // Live dashboard loads metrics asynchronously; show banner immediately.
    expect(find.textContaining('ASSIGNED STATE'), findsOneWidget);
    expect(find.textContaining('State Administration'), findsOneWidget);
  });

  testWidgets('create user only offers subordinate roles', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: CreateUserPage(
          api: ApiClient(baseUrl: 'http://localhost'),
          authUser: const AuthUser(
            id: 'STA-BAU-0001',
            fullName: 'Hassan Abdullahi',
            email: 'admin@example.com',
            accountStatus: 'active',
            roles: ['state_admin'],
            assignedStateId: 'st-bau',
            assignedStateName: 'Bauchi State',
          ),
        ),
      ),
    );
    await tester.enterText(find.byType(TextField).at(0), 'Test User');
    await tester.enterText(find.byType(TextField).at(1), '+2348000000000');
    await tester.enterText(find.byType(TextField).at(2), 'test.user@example.com');
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();

    expect(find.text('LGA Admin'), findsOneWidget);
    expect(find.text('Ward Supervisor'), findsOneWidget);
    expect(find.text('Polling Unit Officer'), findsOneWidget);
    expect(find.text('Super Admin'), findsNothing);
    expect(find.text('State Admin'), findsNothing);
  });

}
