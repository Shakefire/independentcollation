import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/features/ward_supervisor/presentation/dashboard_page.dart';
import 'package:field_app/features/ward_supervisor/presentation/users/create_user_page.dart';
import 'package:field_app/features/ward_supervisor/ward_supervisor_shell.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('Ward Supervisor shell shows assigned ward and bottom nav', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: WardSupervisorShell(
          user: const AuthUser(
            id: 'WRD-BAU-KAT-W04-0001',
            fullName: 'Musa Abdullahi',
            email: 'user@example.org',
            accountStatus: 'active',
            roles: ['ward_supervisor'],
            assignedStateId: 'st-bau',
            assignedStateName: 'Bauchi State',
            assignedLgaId: 'lga-kat',
            assignedLgaName: 'Katagum',
            assignedWardId: 'wrd-04',
            assignedWardName: 'Azare Central',
          ),
          onSignOut: () async {},
          api: ApiClient(baseUrl: 'http://localhost'),
        ),
      ),
    );

    expect(find.textContaining('Azare Central'), findsWidgets);
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Users'), findsWidgets);
    expect(find.text('Monitoring'), findsOneWidget);
    expect(find.text('Results'), findsOneWidget);
    expect(find.text('Reports'), findsWidgets);
    expect(find.text('Ward Supervisor'), findsOneWidget);
  });

  testWidgets('dashboard shows ward overview metrics', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: WardDashboardPage(
            user: const AuthUser(
              id: 'WRD-BAU-KAT-W04-0001',
              fullName: 'Musa Abdullahi',
              email: 'user@example.org',
              accountStatus: 'active',
              roles: ['ward_supervisor'],
              assignedStateId: 'st-bau',
              assignedStateName: 'Bauchi State',
              assignedLgaId: 'lga-kat',
              assignedLgaName: 'Katagum',
              assignedWardId: 'wrd-04',
              assignedWardName: 'Azare Central',
            ),
            api: ApiClient(baseUrl: 'http://localhost'),
            onOpenUsers: () {},
            onOpenMonitoring: () {},
            onOpenResults: () {},
            onOpenReports: () {},
            onOpenPu: (_) {},
          ),
        ),
      ),
    );

    expect(find.text('WARD OVERVIEW'), findsOneWidget);
    expect(find.text('LIVE REPORTING'), findsOneWidget);
    expect(find.text('POLLING-UNIT ACTIVITY'), findsOneWidget);
    expect(find.textContaining('ASSIGNED WARD'), findsOneWidget);
    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('create user only creates polling unit officers within ward', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: WardCreateUserPage(
          api: ApiClient(baseUrl: 'http://localhost'),
          authUser: const AuthUser(
            id: 'WRD-BAU-KAT-W04-0001',
            fullName: 'Musa Abdullahi',
            email: 'user@example.org',
            accountStatus: 'active',
            roles: ['ward_supervisor'],
            assignedStateId: 'st-bau',
            assignedStateName: 'Bauchi State',
            assignedLgaId: 'lga-kat',
            assignedLgaName: 'Katagum',
            assignedWardId: 'wrd-04',
            assignedWardName: 'Zaki',
          ),
        ),
      ),
    );
    expect(find.text('Create Polling Unit Officer'), findsWidgets);
    expect(find.text('Ward Supervisor'), findsNothing);
    expect(find.text('LGA Admin'), findsNothing);
    expect(find.text('State Admin'), findsNothing);
  });

}
