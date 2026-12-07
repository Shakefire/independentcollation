import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/theme/app_theme.dart';
import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'package:field_app/features/polling_unit_officer/models/polling_unit_officer_models.dart';
import 'package:field_app/features/polling_unit_officer/presentation/results_entry_page.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    PollingUnitOfficerStore.instance.resetForTest();
  });

  Future<String> seedIncompleteDraft(PollingUnitOfficerStore store) async {
    await store.bindSession(
      user: const AuthUser(
        id: 'user-1',
        fullName: 'Fatima Bello',
        email: 'officer@example.com',
        accountStatus: 'active',
        roles: ['POLLING_UNIT_OFFICER'],
        assignedPollingUnitId: 'pu-001',
        assignedPollingUnitName: 'Central Primary School',
      ),
      api: ApiClient(baseUrl: 'http://localhost'),
    );
    store.partiesByContestId['ct-pres'] = const [
      ContestParty(id: 'pta', name: 'Party A', abbreviation: 'PTA'),
      ContestParty(id: 'ptb', name: 'Party B', abbreviation: 'PTB'),
    ];
    final draft = await store.startOrResumeDraft(
      electionId: 'el-gen',
      contest: 'Presidential Election',
      contestId: 'ct-pres',
    );
    return draft.id;
  }

  testWidgets('incomplete EC8A can Save and Exit without full reconciliation', (
    tester,
  ) async {
    final store = PollingUnitOfficerStore.instance;
    final draftId = await seedIncompleteDraft(store);

    await tester.binding.setSurfaceSize(const Size(420, 2200));
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: Navigator(
          onGenerateRoute: (_) => MaterialPageRoute(
            builder: (_) => ResultsEntryPage(draftId: draftId),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField).first, '500');
    await tester.tap(find.text('Save and Exit'));
    await tester.pump();
    await tester.pumpAndSettle();

    final saved = store.draftById(draftId);
    expect(saved, isNotNull);
    expect(saved!.registeredVoters, 500);
    expect(saved.status, OfficerSubmissionStatus.draft);
    expect(find.text('Enter Results'), findsNothing);
  });

  testWidgets('Save Draft keeps incomplete values without requiring party votes', (
    tester,
  ) async {
    final store = PollingUnitOfficerStore.instance;
    final draftId = await seedIncompleteDraft(store);

    await tester.binding.setSurfaceSize(const Size(420, 2200));
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: ResultsEntryPage(draftId: draftId),
      ),
    );
    await tester.pumpAndSettle();

    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), '400');
    await tester.enterText(fields.at(1), '300');
    await tester.tap(find.text('Save Draft'));
    await tester.pump();
    await tester.pumpAndSettle();

    final saved = store.draftById(draftId)!;
    expect(saved.registeredVoters, 400);
    expect(saved.accreditedVoters, 300);
    expect(saved.partyVotes, isEmpty);
    expect(find.text('Enter Results'), findsOneWidget);
  });
}
