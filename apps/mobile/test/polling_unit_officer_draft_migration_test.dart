import 'dart:convert';

import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const legacyKey = 'election_officer_result_drafts_v1';
  const durableV1Key = 'polling_unit_officer_result_drafts_v1';
  const userId = 'user-officer-1';
  final durableV2Key =
      PollingUnitOfficerStore.draftsPrefsKeyFor(userId);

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

  AuthUser officer({required String id, required String pu}) => AuthUser(
        id: id,
        fullName: 'Fatima Bello',
        email: '$id@example.com',
        accountStatus: 'active',
        roles: const ['POLLING_UNIT_OFFICER'],
        assignedPollingUnitId: pu,
        assignedPollingUnitName: 'Central Primary School',
      );

  setUp(() {
    PollingUnitOfficerStore.instance.resetForTest();
  });

  test('migrates legacy drafts into owner-partitioned storage', () async {
    SharedPreferences.setMockInitialValues({legacyKey: legacyPayload});
    final store = PollingUnitOfficerStore.instance;
    await store.bindSession(
      user: officer(id: userId, pu: 'pu-001'),
      api: ApiClient(baseUrl: 'http://localhost'),
    );

    expect(store.ownedDrafts, hasLength(1));
    expect(store.ownedDrafts.single.id, 'draft-legacy-1');
    expect(store.ownedDrafts.single.ownerUserId, userId);
    expect(store.ownedDrafts.single.registeredVoters, 400);
    expect(store.ownedDrafts.single.partyVotes['pta'], 100);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey(legacyKey), isFalse);
    expect(prefs.getString(durableV2Key), isNotNull);
  });

  test('repeated launches do not duplicate or lose migrated drafts', () async {
    SharedPreferences.setMockInitialValues({legacyKey: legacyPayload});
    final store = PollingUnitOfficerStore.instance;
    final user = officer(id: userId, pu: 'pu-001');
    final api = ApiClient(baseUrl: 'http://localhost');

    await store.bindSession(user: user, api: api);
    expect(store.ownedDrafts, hasLength(1));

    store.resetForTest();
    await store.bindSession(user: user, api: api);
    expect(store.ownedDrafts, hasLength(1));
    expect(store.ownedDrafts.single.id, 'draft-legacy-1');

    store.resetForTest();
    await store.bindSession(user: user, api: api);
    expect(store.ownedDrafts, hasLength(1));
    expect(store.ownedDrafts.single.partyVotes['ptb'], 80);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.containsKey(legacyKey), isFalse);
    expect(prefs.getString(durableV2Key), isNotNull);
    final decoded =
        jsonDecode(prefs.getString(durableV2Key)!) as List<dynamic>;
    expect(decoded, hasLength(1));
  });

  test('claims matching v1 durable drafts for the signed-in officer only', () async {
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
      durableV1Key: durablePayload,
      legacyKey: legacyPayload,
    });

    final store = PollingUnitOfficerStore.instance;
    await store.bindSession(
      user: officer(id: userId, pu: 'pu-001'),
      api: ApiClient(baseUrl: 'http://localhost'),
    );

    expect(store.ownedDrafts.map((d) => d.id), contains('draft-durable-1'));
    expect(store.ownedDrafts.every((d) => d.ownerUserId == userId), isTrue);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString(durableV2Key), isNotNull);
  });

  test('two officers with identical names keep isolated drafts', () async {
    SharedPreferences.setMockInitialValues({});
    final store = PollingUnitOfficerStore.instance;
    final api = ApiClient(baseUrl: 'http://localhost');

    final a = officer(id: 'user-a', pu: 'pu-001');
    final b = officer(id: 'user-b', pu: 'pu-002');

    await store.bindSession(user: a, api: api);
    final draftA = await store.startOrResumeDraft(
      electionId: 'el-1',
      contest: 'Presidential',
      contestId: 'ct-1',
    );
    draftA.registeredVoters = 111;
    await store.saveDraft(draftA);

    await store.bindSession(user: b, api: api);
    expect(store.ownedDrafts, isEmpty);
    final draftB = await store.startOrResumeDraft(
      electionId: 'el-1',
      contest: 'Presidential',
      contestId: 'ct-1',
    );
    draftB.registeredVoters = 222;
    await store.saveDraft(draftB);
    expect(store.ownedDrafts, hasLength(1));
    expect(store.ownedDrafts.single.registeredVoters, 222);
    expect(store.ownedDrafts.single.ownerUserId, 'user-b');

    await store.bindSession(user: a, api: api);
    expect(store.ownedDrafts, hasLength(1));
    expect(store.ownedDrafts.single.id, draftA.id);
    expect(store.ownedDrafts.single.registeredVoters, 111);
    expect(store.ownedDrafts.single.ownerUserId, 'user-a');
  });
}
