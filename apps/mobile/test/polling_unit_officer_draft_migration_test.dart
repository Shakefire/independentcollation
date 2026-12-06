import 'dart:convert';

import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const legacyKey = 'election_officer_result_drafts_v1';
  const durableKey = 'polling_unit_officer_result_drafts_v1';

  final legacyPayload = jsonEncode([
    {
      'id': 'draft-legacy-1',
      'electionId': 'el-gov',
      'contest': 'Governor',
      'pollingUnitId': 'pu-001',
      'updatedAt': '2026-12-01T10:00:00.000Z',
      'status': 'draft',
      'registeredVoters': 400,
      'accreditedVoters': 250,
      'ballotPapersIssued': 250,
      'unusedBallotPapers': 5,
      'spoiltBallotPapers': 1,
      'rejectedBallots': 2,
      'partyVotes': {'pta': 100, 'ptb': 80},
      'ec8aImage': null,
      'declarationVideo': null,
      'supportingDocuments': <Object>[],
      'submissionReference': null,
      'serverSubmittedAt': null,
      'lastError': null,
    },
  ]);

  setUp(() {
    PollingUnitOfficerStore.instance.resetForTest();
  });

  test('moves legacy drafts into durable storage once without loss', () async {
    SharedPreferences.setMockInitialValues({legacyKey: legacyPayload});
    final store = PollingUnitOfficerStore.instance;

    await store.ensureLoaded();

    expect(store.drafts, hasLength(1));
    expect(store.drafts.single.id, 'draft-legacy-1');
    expect(store.drafts.single.registeredVoters, 400);
    expect(store.drafts.single.partyVotes['pta'], 100);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey(legacyKey), isFalse);
    expect(prefs.getString(durableKey), legacyPayload);
  });

  test('repeated launches do not duplicate or lose migrated drafts', () async {
    SharedPreferences.setMockInitialValues({legacyKey: legacyPayload});
    final store = PollingUnitOfficerStore.instance;

    await store.ensureLoaded();
    expect(store.drafts, hasLength(1));

    // Simulate a later app launch: clear in-memory load flag, keep SharedPreferences.
    store.resetForTest();
    await store.ensureLoaded();
    expect(store.drafts, hasLength(1));
    expect(store.drafts.single.id, 'draft-legacy-1');

    store.resetForTest();
    await store.ensureLoaded();
    expect(store.drafts, hasLength(1));
    expect(store.drafts.single.partyVotes['ptb'], 80);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey(legacyKey), isFalse);
    expect(prefs.getString(durableKey), isNotNull);
    final decoded = jsonDecode(prefs.getString(durableKey)!) as List<dynamic>;
    expect(decoded, hasLength(1));
  });

  test('discards leftover legacy when durable key already has drafts', () async {
    final durablePayload = jsonEncode([
      {
        'id': 'draft-durable-1',
        'electionId': 'el-gov',
        'contest': 'Governor',
        'pollingUnitId': 'pu-001',
        'updatedAt': '2026-12-02T10:00:00.000Z',
        'status': 'draft',
        'partyVotes': {'pta': 10},
        'supportingDocuments': <Object>[],
      },
    ]);
    SharedPreferences.setMockInitialValues({
      durableKey: durablePayload,
      legacyKey: legacyPayload,
    });

    final store = PollingUnitOfficerStore.instance;
    await store.ensureLoaded();

    expect(store.drafts, hasLength(1));
    expect(store.drafts.single.id, 'draft-durable-1');

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey(legacyKey), isFalse);
    expect(prefs.getString(durableKey), durablePayload);
  });
}
