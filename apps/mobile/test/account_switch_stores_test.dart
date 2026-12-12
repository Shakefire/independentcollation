import 'dart:io';

import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/storage/local_database.dart';
import 'package:field_app/core/sync/offline_repository.dart';
import 'package:field_app/core/sync/sync_models.dart';
import 'package:field_app/features/polling_unit_officer/data/polling_unit_officer_store.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  setUp(() {
    PollingUnitOfficerStore.instance.resetForTest();
  });

  AuthUser officer(String id) => AuthUser(
        id: id,
        fullName: 'Amina Yusuf',
        email: '$id@example.com',
        accountStatus: 'active',
        roles: const ['POLLING_UNIT_OFFICER'],
        assignedPollingUnitId: id == 'user-a' ? 'pu-a' : 'pu-b',
        assignedPollingUnitName: 'Unit',
      );

  test('account switch keeps drafts and the sync queue with their owner', () async {
    SharedPreferences.setMockInitialValues({});
    final store = PollingUnitOfficerStore.instance;
    final api = ApiClient(baseUrl: 'http://localhost');
    final userA = officer('user-a');
    final userB = officer('user-b');

    await store.bindSession(user: userA, api: api);
    final draftA = await store.startOrResumeDraft(
      electionId: 'el-1',
      contest: 'Governor',
      contestId: 'ct-1',
    );
    draftA.registeredVoters = 111;
    await store.saveDraft(draftA);

    await store.bindSession(user: userB, api: api);
    expect(store.ownedDrafts, isEmpty);
    final draftB = await store.startOrResumeDraft(
      electionId: 'el-1',
      contest: 'Governor',
      contestId: 'ct-1',
    );
    draftB.registeredVoters = 222;
    await store.saveDraft(draftB);

    final path =
        '${Directory.systemTemp.path}/erms-switch-${DateTime.now().microsecondsSinceEpoch}.sqlite';
    final database = await LocalDatabase.open(path: path);
    final repository = OfflineRepository(database);
    final now = DateTime.now().toUtc();
    Future<void> queue(String owner, String localId, int registered) {
      return repository.upsertSubmission(
        LocalSubmissionRecord(
          localId: localId,
          ownerUserId: owner,
          electionId: 'el-1',
          contestId: 'ct-1',
          pollingUnitId: owner == 'user-a' ? 'pu-a' : 'pu-b',
          payloadJson: '{"registeredVoters":$registered}',
          payloadHash: 'hash-$owner',
          localStatus: LocalSubmissionStatus.readyToSync,
          idempotencyKey: 'idem-$owner',
          createdAt: now,
          updatedAt: now,
          syncVersion: 1,
        ),
      );
    }

    await queue('user-a', 'local-a', 111);
    await queue('user-b', 'local-b', 222);

    final pendingA = await repository.submissionsNeedingSync(ownerUserId: 'user-a');
    final pendingB = await repository.submissionsNeedingSync(ownerUserId: 'user-b');
    expect(pendingA.map((row) => row.localId), ['local-a']);
    expect(pendingB.map((row) => row.localId), ['local-b']);
    expect(pendingA.single.payloadJson, contains('111'));
    expect(pendingB.single.payloadJson, contains('222'));

    await store.bindSession(user: userA, api: api);
    expect(store.ownedDrafts, hasLength(1));
    expect(store.ownedDrafts.single.registeredVoters, 111);
    expect(store.ownedDrafts.single.ownerUserId, 'user-a');
    expect(
      (await repository.submissionsNeedingSync(ownerUserId: 'user-a')).single.localId,
      'local-a',
    );

    await database.close();
    await File(path).delete();
  });
}
