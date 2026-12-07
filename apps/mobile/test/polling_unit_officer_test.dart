import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/theme/app_theme.dart';
import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'package:field_app/features/polling_unit_officer/polling_unit_officer_shell.dart';
import 'package:field_app/features/polling_unit_officer/models/polling_unit_officer_models.dart';
import 'package:field_app/features/polling_unit_officer/presentation/evidence_submission_page.dart';
import 'package:field_app/features/polling_unit_officer/presentation/offline_mode_page.dart';
import 'package:field_app/features/polling_unit_officer/presentation/officer_system_dialogs.dart';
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

  testWidgets('Polling Unit Officer shell shows assigned polling unit and nav', (
    tester,
  ) async {
    await PollingUnitOfficerStore.instance.ensureLoaded();
    PollingUnitOfficerStore.instance.bindSession(
      user: const AuthUser(
        id: 'PUO-BAU-KAT-W04-PU001-0035',
        fullName: 'Fatima Bello',
        email: 'officer@example.com',
        accountStatus: 'active',
        roles: ['polling_unit_officer'],
        assignedPollingUnitId: 'pu-001',
        assignedPollingUnitName: 'Central Primary School',
      ),
      api: ApiClient(baseUrl: 'http://localhost'),
    );
    await tester.binding.setSurfaceSize(const Size(420, 1600));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: PollingUnitOfficerShell(
          user: const AuthUser(
            id: 'PUO-BAU-KAT-W04-PU001-0035',
            fullName: 'Fatima Bello',
            email: 'officer@example.com',
            accountStatus: 'active',
            roles: ['polling_unit_officer'],
            assignedPollingUnitId: 'pu-001',
            assignedPollingUnitName: 'Central Primary School',
          ),
          onSignOut: () async {},
          api: ApiClient(baseUrl: 'http://localhost'),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pumpAndSettle();

    expect(find.textContaining('Central Primary School'), findsWidgets);
    expect(find.textContaining('MY ASSIGNED POLLING UNIT'), findsWidgets);
    // Without a live eligible-election catalog, the CTA stays hidden.
    expect(find.textContaining('NO ACTIVE ELECTION'), findsWidgets);
    expect(find.text('Home'), findsWidgets);
    expect(find.text('Submissions'), findsWidgets);
    expect(find.text('Sync'), findsWidgets);
    expect(find.text('Account'), findsWidgets);
    expect(find.text('Presiding Officer'), findsNothing);
    expect(find.text('Presiding Officer Name'), findsNothing);
  });

  testWidgets('results entry has no presiding officer field', (tester) async {
    final store = PollingUnitOfficerStore.instance;
    await store.ensureLoaded();
    store.bindSession(
      user: const AuthUser(
        id: 'PUO-BAU-KAT-W04-PU001-0035',
        fullName: 'Fatima Bello',
        email: 'officer@example.com',
        accountStatus: 'active',
        roles: ['polling_unit_officer'],
        assignedPollingUnitId: 'pu-001',
        assignedPollingUnitName: 'Central Primary School',
      ),
      api: ApiClient(baseUrl: 'http://localhost'),
    );
    final draft = await store.startOrResumeDraft(
      electionId: 'el-gen',
      contest: 'Presidential Election',
      contestId: 'ct-pres',
    );
    await tester.binding.setSurfaceSize(const Size(420, 1800));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: ResultsEntryPage(draftId: draft.id),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Enter Results'), findsOneWidget);
    expect(find.text('PARTY RESULTS'), findsOneWidget);
    expect(find.textContaining('Save Draft'), findsWidgets);
    expect(find.textContaining('Continue to Result Submission'), findsWidgets);
    expect(find.textContaining('Presiding'), findsNothing);
  });

  testWidgets('evidence hub routes to required evidence sections', (
    tester,
  ) async {
    final store = PollingUnitOfficerStore.instance;
    await store.ensureLoaded();
    store.bindSession(
      user: const AuthUser(
        id: 'PUO-BAU-KAT-W04-PU001-0035',
        fullName: 'Fatima Bello',
        email: 'officer@example.com',
        accountStatus: 'active',
        roles: ['polling_unit_officer'],
        assignedPollingUnitId: 'pu-001',
        assignedPollingUnitName: 'Central Primary School',
      ),
      api: ApiClient(baseUrl: 'http://localhost'),
    );
    final draft = await store.startOrResumeDraft(
      electionId: 'el-gen',
      contest: 'Presidential Election',
      contestId: 'ct-pres',
    );
    await tester.binding.setSurfaceSize(const Size(420, 1800));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: EvidenceSubmissionPage(draftId: draft.id),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Result Submission'), findsOneWidget);
    expect(find.textContaining('COMPLETED EC8A FORM'), findsOneWidget);
    expect(find.textContaining('DECLARATION VIDEO'), findsOneWidget);
    expect(find.textContaining('SUPPORTING DOCUMENTS'), findsOneWidget);
    expect(find.text('Take Photo'), findsOneWidget);
    expect(find.text('Browse Documents'), findsOneWidget);
    expect(find.text('Continue to Review'), findsOneWidget);
  });

  testWidgets('offline mode shows local data counts', (tester) async {
    await PollingUnitOfficerStore.instance.ensureLoaded();
    await tester.binding.setSurfaceSize(const Size(420, 1200));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: OfflineModePage(
          onViewPendingWork: () {},
          onReturnDashboard: () {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Offline Mode'), findsOneWidget);
    expect(find.textContaining('currently offline'), findsOneWidget);
    expect(find.text('Saved drafts'), findsOneWidget);
    expect(find.text('View Pending Work'), findsOneWidget);
  });

  testWidgets('system dialogs expose required error states', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: Builder(
          builder: (context) => Scaffold(
            body: Column(
              children: [
                TextButton(
                  onPressed: () => OfficerSystemDialogs.showFileTooLarge(
                    context,
                    maxSizeLabel: '15.0 MB',
                  ),
                  child: const Text('too-large'),
                ),
                TextButton(
                  onPressed: () => OfficerSystemDialogs.showPermissionRequired(
                    context,
                    kind: OfficerPermissionKind.camera,
                  ),
                  child: const Text('camera'),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('too-large'));
    await tester.pumpAndSettle();
    expect(find.text('File Cannot Be Attached'), findsOneWidget);
    await tester.tap(find.text('Choose Another File'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('camera'));
    await tester.pumpAndSettle();
    expect(find.text('Camera Access Required'), findsOneWidget);
  });

  test('draft persists party totals and submit stays pending without API', () async {
    final store = PollingUnitOfficerStore.instance;
    await store.ensureLoaded();
    store.bindSession(
      user: const AuthUser(
        id: 'PUO-BAU-KAT-W04-PU001-0035',
        fullName: 'Fatima Bello',
        email: 'officer@example.com',
        accountStatus: 'active',
        roles: ['polling_unit_officer'],
        assignedPollingUnitId: 'pu-001',
        assignedPollingUnitName: 'Central Primary School',
      ),
      api: ApiClient(baseUrl: 'http://localhost'),
    );
    final draft = await store.startOrResumeDraft(
      electionId: 'el-gen',
      contest: 'Presidential Election',
      contestId: 'ct-pres',
    );
    draft.registeredVoters = 500;
    draft.accreditedVoters = 300;
    draft.ballotPapersIssued = 300;
    draft.unusedBallotPapers = 10;
    draft.spoiltBallotPapers = 2;
    draft.rejectedBallots = 3;
    draft.partyVotes = {'pta': 120, 'ptb': 85, 'ptc': 40, 'ptd': 0};
    draft.ec8aImage = EvidenceFile(
      id: 'img-1',
      localPath: '/tmp/ec8a.jpg',
      fileName: 'ec8a.jpg',
      mimeType: 'image/jpeg',
      byteSize: 1200,
    );
    draft.declarationVideo = EvidenceFile(
      id: 'vid-1',
      localPath: '/tmp/decl.mp4',
      fileName: 'decl.mp4',
      mimeType: 'video/mp4',
      byteSize: 5000,
    );
    await store.saveDraft(draft);

    expect(draft.totalValidVotes, 245);
    expect(draft.partyVotes['ptd'], 0);
    // Eligible contest catalog comes from the API; offline tests keep local draft counts only.
    expect(store.draftCount, 1);

    final result = await store.attemptSubmit(draft);
    expect(result.outcome, SubmitOutcome.pendingSync);
    expect(draft.status, OfficerSubmissionStatus.pendingSync);
    expect(draft.submissionReference, isNull);
    expect(store.pendingSyncCount, 1);
    expect(store.draftCount, 0);
  });
}
