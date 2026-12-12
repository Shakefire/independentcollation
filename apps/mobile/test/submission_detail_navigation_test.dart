import 'package:field_app/features/polling_unit_officer/models/polling_unit_officer_models.dart';
import 'package:field_app/features/polling_unit_officer/presentation/select_election_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';

void main() {
  test('completed and submitted records open stored details', () {
    expect(
      OfficerSubmissionStatus.complete.opensStoredSubmissionDetail,
      isTrue,
    );
    expect(
      OfficerSubmissionStatus.submitted.opensStoredSubmissionDetail,
      isTrue,
    );
    expect(
      OfficerSubmissionStatus.draft.opensStoredSubmissionDetail,
      isFalse,
    );
    expect(
      OfficerSubmissionStatus.resultAcceptedPendingEvidence
          .opensStoredSubmissionDetail,
      isFalse,
    );
  });

  testWidgets('Select Election returns the open election id', (tester) async {
    final store = PollingUnitOfficerStore.instance;
    final previous = List<OfficerElection>.from(store.elections);
    store.elections
      ..clear()
      ..add(
        const OfficerElection(
          id: 'el-open',
          name: 'Synthetic Open Election',
          dateLabel: '2026-12-12',
          status: 'OPEN',
          contests: ['President'],
        ),
      );
    addTearDown(() {
      store.elections
        ..clear()
        ..addAll(previous);
    });

    String? selected;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            return TextButton(
              onPressed: () async {
                selected = await Navigator.of(context).push<String>(
                  MaterialPageRoute(
                    builder: (_) => SelectElectionPage(loadCatalog: () async {}),
                  ),
                );
              },
              child: const Text('open'),
            );
          },
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.text('Select Election'), findsOneWidget);
    await tester.tap(find.text('Select Election'));
    await tester.pumpAndSettle();
    expect(selected, 'el-open');
  });

  testWidgets('a closed election cannot be selected', (tester) async {
    final store = PollingUnitOfficerStore.instance;
    final previous = List<OfficerElection>.from(store.elections);
    store.elections
      ..clear()
      ..add(
        const OfficerElection(
          id: 'el-closed',
          name: 'Synthetic Closed Election',
          dateLabel: '2026-12-12',
          status: 'CLOSED',
          contests: ['President'],
        ),
      );
    addTearDown(() {
      store.elections
        ..clear()
        ..addAll(previous);
    });

    String? selected = 'unchanged';
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            return TextButton(
              onPressed: () async {
                selected = await Navigator.of(context).push<String>(
                  MaterialPageRoute(
                    builder: (_) => SelectElectionPage(loadCatalog: () async {}),
                  ),
                );
              },
              child: const Text('open'),
            );
          },
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.text('Unavailable'), findsOneWidget);
    expect(find.text('Select Election'), findsNothing);
    await tester.tap(find.text('Unavailable'));
    await tester.pumpAndSettle();
    expect(selected, 'unchanged');
    expect(find.text('New Submission'), findsOneWidget);
  });
}
