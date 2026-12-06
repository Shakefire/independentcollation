import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/features/state_admin/models/state_admin_models.dart';
import 'package:field_app/features/ward_supervisor/data/ward_supervisor_store.dart';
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
            onOpenUsers: () {},
            onOpenMonitoring: () {},
            onOpenResults: () {},
            onOpenReports: () {},
            onOpenPu: (_) {},
          ),
        ),
      ),
    );

    expect(find.text('Polling units'), findsWidgets);
    expect(find.text('Polling Unit Officers'), findsOneWidget);
    expect(find.textContaining('YOUR ASSIGNED WARD'), findsOneWidget);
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

  test('store rejects out-of-ward polling units and creates officers', () {
    final store = WardSupervisorStore.instance;
    expect(WardSupervisorStore.assignedWardName, 'Azare Central');

    expect(
      () => store.createOfficer(
        fullName: 'Should Fail',
        phone: '+2348000000001',
        pollingUnitId: 'pu-outside',
      ),
      throwsStateError,
    );

    final before = store.users.length;
    final user = store.createOfficer(
      fullName: 'New Officer',
      phone: '+2348099999997',
      pollingUnitId: 'pu-001',
    );
    expect(user.role, SubordinateRole.pollingUnitOfficer);
    expect(user.wardId, WardSupervisorStore.assignedWardId);
    expect(store.users.length, before + 1);
    expect(user.id.startsWith('PUO-'), isTrue);

    expect(store.isWithinJurisdiction(pollingUnitId: 'pu-outside'), isFalse);
  });
}
