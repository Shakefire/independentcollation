import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:field_app/core/errors/app_exception.dart';
import 'package:field_app/core/network/api_client.dart';
import 'package:field_app/core/network/connectivity_monitor.dart';
import 'package:field_app/core/network/session_guard.dart';
import 'package:field_app/core/storage/local_database.dart';
import 'package:field_app/core/storage/session_repository.dart';
import 'package:field_app/core/sync/backoff.dart';
import 'package:field_app/core/sync/checksum.dart';
import 'package:field_app/core/sync/evidence_uploader.dart';
import 'package:field_app/core/sync/offline_repository.dart';
import 'package:field_app/core/sync/sync_engine.dart';
import 'package:field_app/core/sync/sync_models.dart';
import 'package:field_app/core/sync/upload_token_vault.dart';
import 'package:field_app/core/sync/uuid.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  group('local persistence', () {
    test('upgrades schema to v3 and restores submissions after reopen', () async {
      final path =
          '${Directory.systemTemp.path}/erms-offline-${newUuidV4()}.sqlite';
      final db1 = await LocalDatabase.open(path: path);
      expect(await db1.meta('schema_version'), '3');
      final repo = OfflineRepository(db1);
      final now = DateTime.now().toUtc();
      await repo.upsertSubmission(
        LocalSubmissionRecord(
          localId: 'local-1',
          ownerUserId: 'u1',
          electionId: 'el-1',
          contestId: 'ct-1',
          pollingUnitId: 'pu-1',
          payloadJson: '{"ok":true}',
          payloadHash: 'abc',
          localStatus: LocalSubmissionStatus.readyToSync,
          idempotencyKey: 'idem-1',
          createdAt: now,
          updatedAt: now,
          syncVersion: 1,
        ),
      );
      await db1.close();

      final db2 = await LocalDatabase.open(path: path);
      final repo2 = OfflineRepository(db2);
      final loaded = await repo2.getSubmission('local-1');
      expect(loaded?.idempotencyKey, 'idem-1');
      expect(loaded?.localStatus, LocalSubmissionStatus.readyToSync);
      await db2.close();
      await File(path).delete();
    });

    test('persists pending operations and due query', () async {
      final db = await LocalDatabase.open(path: inMemoryDatabasePath);
      final repo = OfflineRepository(db);
      final now = DateTime.now().toUtc();
      await repo.upsertSubmission(
        LocalSubmissionRecord(
          localId: 'local-2',
          ownerUserId: 'u1',
          electionId: 'el',
          contestId: 'ct',
          pollingUnitId: 'pu',
          payloadJson: '{}',
          payloadHash: 'h',
          localStatus: LocalSubmissionStatus.readyToSync,
          idempotencyKey: 'idem-2',
          createdAt: now,
          updatedAt: now,
          syncVersion: 1,
        ),
      );
      await repo.enqueueOperation(
        SyncOperationRecord(
          id: 'op-1',
          type: SyncOperationType.submitResult,
          relatedLocalSubmissionId: 'local-2',
          idempotencyKey: 'submit:idem-2',
          state: SyncOperationState.pending,
          attemptCount: 0,
          createdAt: now,
        ),
      );
      final due = await repo.dueOperationsForOwner(
        ownerUserId: 'u1',
        now: now,
      );
      expect(due, hasLength(1));
      expect(due.first.type, SyncOperationType.submitResult);
      await db.close();
    });
  });

  group('backoff and checksum', () {
    test('backoff stays within max and is non-negative', () {
      final d = computeBackoff(attemptCount: 20, random: _ConstRandom(0));
      expect(d.inMilliseconds, greaterThanOrEqualTo(0));
      expect(d.inMilliseconds, lessThanOrEqualTo(const Duration(minutes: 5).inMilliseconds));
    });

    test('sha256 file matches known content', () async {
      final file = File('${Directory.systemTemp.path}/erms-sync-${newUuidV4()}.bin');
      await file.writeAsString('erms-offline');
      final hex = await sha256FileHex(file.path);
      expect(hex, sha256Utf8Hex('erms-offline'));
      await file.delete();
    });
  });

  group('session guard', () {
    test('serializes concurrent refresh attempts', () async {
      var refreshCalls = 0;
      final store = MemoryKeyValueStore();
      final sessions = SessionRepository(store);
      await sessions.save(
        AuthSession(
          accessToken: 'old',
          refreshToken: 'refresh-1',
          accessExpiresAt: DateTime.now().toUtc().subtract(const Duration(hours: 1)).toIso8601String(),
          refreshExpiresAt: DateTime.now().toUtc().add(const Duration(days: 1)).toIso8601String(),
          user: const AuthUser(
            id: 'u1',
            fullName: 'Officer',
            email: 'o@example.com',
            accountStatus: 'active',
            roles: ['POLLING_UNIT_OFFICER'],
          ),
        ),
      );

      final api = ApiClient(
        baseUrl: 'http://localhost',
        client: MockClient((request) async {
          expect(request.url.path, '/api/v1/auth/refresh');
          refreshCalls += 1;
          await Future<void>.delayed(const Duration(milliseconds: 50));
          return http.Response(
            jsonEncode({
              'data': {
                'accessToken': 'new-access',
                'refreshToken': 'new-refresh',
                'accessExpiresAt':
                    DateTime.now().toUtc().add(const Duration(hours: 1)).toIso8601String(),
                'refreshExpiresAt':
                    DateTime.now().toUtc().add(const Duration(days: 1)).toIso8601String(),
                'user': {
                  'id': 'u1',
                  'fullName': 'Officer',
                  'email': 'o@example.com',
                  'accountStatus': 'active',
                  'roles': ['POLLING_UNIT_OFFICER'],
                },
              },
            }),
            200,
          );
        }),
      );

      final guard = SessionGuard(sessionRepository: sessions, apiClient: api);
      final results = await Future.wait([
        guard.ensureAccessToken(forceRefresh: true),
        guard.ensureAccessToken(forceRefresh: true),
        guard.ensureAccessToken(forceRefresh: true),
      ]);
      expect(refreshCalls, 1);
      expect(results.toSet(), {'new-access'});
    });
  });

  group('submission delivery', () {
    test('reuses idempotency key and accepts server receipt', () async {
      final db = await LocalDatabase.open(path: inMemoryDatabasePath);
      final repo = OfflineRepository(db);
      final store = MemoryKeyValueStore();
      final sessions = SessionRepository(store);
      await sessions.save(_session());

      var submitCount = 0;
      final api = ApiClient(
        baseUrl: 'http://localhost',
        client: MockClient((request) async {
          if (request.url.path == '/api/v1/results' && request.method == 'POST') {
            submitCount += 1;
            final body = jsonDecode(request.body) as Map<String, Object?>;
            expect(body['idempotencyKey'], 'stable-idem');
            return http.Response(
              jsonEncode({
                'data': {
                  'id': 'server-sub-1',
                  'submissionReference': 'REF-1',
                  'status': 'SUBMITTED',
                  'evidenceStatus': 'PENDING',
                  'evidenceComplete': false,
                },
              }),
              201,
            );
          }
          if (request.url.path.startsWith('/api/v1/evidence/uploads') &&
              request.method == 'POST' &&
              !request.url.path.contains('/complete') &&
              !request.url.path.contains('/parts')) {
            return http.Response(
              jsonEncode({
                'data': {
                  'uploadId': 'up-1',
                  'evidenceId': 'ev-1',
                  'evidenceType': 'EC8A_IMAGE',
                  'uploadMethod': 'DIRECT',
                  'storageKey': 'evidence/x',
                  'expiresAt': DateTime.now().toUtc().add(const Duration(hours: 1)).toIso8601String(),
                  'maxBytes': 8 * 1024 * 1024,
                  'uploadToken': 'tok',
                  'presignedPutUrl': 'http://localhost/r2-put',
                  'putHeaders': {'content-type': 'image/jpeg'},
                  'multipartUploadId': null,
                  'bindingUploadSimulation': false,
                },
              }),
              201,
            );
          }
          if (request.url.path == '/r2-put' || request.url.host == 'localhost' && request.method == 'PUT') {
            return http.Response('', 200, headers: {'etag': '"abc"'});
          }
          if (request.url.path.contains('/complete')) {
            return http.Response(jsonEncode({'data': {'ok': true}}), 200);
          }
          if (request.url.path.startsWith('/api/v1/evidence/') &&
              !request.url.path.contains('submissions') &&
              !request.url.path.contains('uploads')) {
            return http.Response(
              jsonEncode({
                'data': {
                  'id': 'ev-1',
                  'uploadStatus': 'VERIFIED',
                  'verificationStatus': 'PASSED',
                },
              }),
              200,
            );
          }
          if (request.url.path.contains('/evidence/submissions/')) {
            return http.Response(
              jsonEncode({
                'data': {
                  'submissionId': 'server-sub-1',
                  'evidenceStatus': 'COMPLETE',
                  'evidenceComplete': true,
                  'items': [],
                },
              }),
              200,
            );
          }
          return http.Response(jsonEncode({'error': {'code': 'X', 'message': request.url.path}}), 500);
        }),
        tokenProvider: () async => 'access',
      );

      final connectivity = FakeConnectivityMonitor(online: true);
      final guard = SessionGuard(sessionRepository: sessions, apiClient: api);
      final vault = UploadTokenVault(store);
      final uploader = EvidenceUploader(
        api: api,
        repository: repo,
        tokenVault: vault,
      );
      final engine = SyncEngine(
        repository: repo,
        api: api,
        sessionGuard: guard,
        connectivity: connectivity,
        evidenceUploader: uploader,
      );
      engine.bindOwnerUserId('u1');

      final file = File('${Directory.systemTemp.path}/ec8a-${newUuidV4()}.jpg');
      await file.writeAsBytes([0xff, 0xd8, 0xff, 0xd9]);
      final checksum = await sha256FileHex(file.path);
      final now = DateTime.now().toUtc();

      final evidence = [
        LocalEvidenceRecord(
          localId: 'ev-local-1',
          localSubmissionId: 'draft-1',
          category: LocalEvidenceCategory.ec8aImage,
          localFilePath: file.path,
          fileSizeBytes: 4,
          mimeType: 'image/jpeg',
          checksumSha256: checksum,
          uploadStatus: LocalEvidenceUploadStatus.localOnly,
          createdAt: now,
          updatedAt: now,
          originalFilename: 'ec8a.jpg',
        ),
        LocalEvidenceRecord(
          localId: 'ev-local-2',
          localSubmissionId: 'draft-1',
          category: LocalEvidenceCategory.declarationVideo,
          localFilePath: file.path,
          fileSizeBytes: 4,
          mimeType: 'video/mp4',
          checksumSha256: checksum,
          uploadStatus: LocalEvidenceUploadStatus.localOnly,
          createdAt: now,
          updatedAt: now,
          originalFilename: 'decl.mp4',
        ),
      ];

      final first = await engine.confirmForSync(
        localId: 'draft-1',
        ownerUserId: 'u1',
        electionId: 'el',
        contestId: 'ct',
        contestName: 'President',
        pollingUnitId: 'pu',
        resultPayload: {
          'voterStatistics': {
            'registeredVoters': 10,
            'accreditedVoters': 8,
            'ballotPapersIssued': 8,
            'unusedBallotPapers': 0,
            'spoiltBallotPapers': 0,
            'rejectedBallots': 0,
          },
          'partyVotes': [
            {'partyId': 'p1', 'votes': 5},
          ],
        },
        evidence: evidence,
        existingIdempotencyKey: 'stable-idem',
      );
      expect(first.idempotencyKey, 'stable-idem');

      await engine.tick();
      await engine.tick();

      final saved = await repo.getSubmission('draft-1');
      expect(saved?.serverSubmissionId, 'server-sub-1');
      expect(submitCount, greaterThanOrEqualTo(1));

      // Retry must not mint a new idempotency key
      final second = await engine.confirmForSync(
        localId: 'draft-1',
        ownerUserId: 'u1',
        electionId: 'el',
        contestId: 'ct',
        contestName: 'President',
        pollingUnitId: 'pu',
        resultPayload: {
          'voterStatistics': {
            'registeredVoters': 10,
            'accreditedVoters': 8,
            'ballotPapersIssued': 8,
            'unusedBallotPapers': 0,
            'spoiltBallotPapers': 0,
            'rejectedBallots': 0,
          },
          'partyVotes': [
            {'partyId': 'p1', 'votes': 5},
          ],
        },
        evidence: evidence,
        existingIdempotencyKey: 'stable-idem',
      );
      expect(second.idempotencyKey, 'stable-idem');

      await engine.dispose();
      await file.delete();
      await db.close();
    });

    test('queues while offline and does not invent receipts', () async {
      final db = await LocalDatabase.open(path: inMemoryDatabasePath);
      final repo = OfflineRepository(db);
      final store = MemoryKeyValueStore();
      final sessions = SessionRepository(store);
      await sessions.save(_session());
      final api = ApiClient(
        baseUrl: 'http://localhost',
        client: MockClient((request) async {
          fail('No network calls should occur offline: ${request.url}');
        }),
        tokenProvider: () async => 'access',
      );
      final connectivity = FakeConnectivityMonitor(online: false);
      final engine = SyncEngine(
        repository: repo,
        api: api,
        sessionGuard: SessionGuard(sessionRepository: sessions, apiClient: api),
        connectivity: connectivity,
        evidenceUploader: EvidenceUploader(
          api: api,
          repository: repo,
          tokenVault: UploadTokenVault(store),
        ),
      );
      engine.bindOwnerUserId('u1');
      final record = await engine.confirmForSync(
        localId: 'offline-1',
        ownerUserId: 'u1',
        electionId: 'el',
        contestId: 'ct',
        contestName: 'President',
        pollingUnitId: 'pu',
        resultPayload: {
          'voterStatistics': {
            'registeredVoters': 1,
            'accreditedVoters': 1,
            'ballotPapersIssued': 1,
            'unusedBallotPapers': 0,
            'spoiltBallotPapers': 0,
            'rejectedBallots': 0,
          },
          'partyVotes': [
            {'partyId': 'p1', 'votes': 1},
          ],
        },
        evidence: const [],
        existingIdempotencyKey: 'offline-idem',
      );
      expect(record.serverSubmissionId, isNull);
      expect(record.localStatus, LocalSubmissionStatus.waitingForInternet);
      expect(record.displayStatus.label, 'Waiting for internet');
      await engine.dispose();
      await db.close();
    });

    test('rejects idempotency key reused with different payload', () async {
      final db = await LocalDatabase.open(path: inMemoryDatabasePath);
      final repo = OfflineRepository(db);
      final store = MemoryKeyValueStore();
      final sessions = SessionRepository(store);
      await sessions.save(_session());
      final api = ApiClient(
        baseUrl: 'http://localhost',
        client: MockClient((_) async => http.Response('{}', 500)),
      );
      final engine = SyncEngine(
        repository: repo,
        api: api,
        sessionGuard: SessionGuard(sessionRepository: sessions, apiClient: api),
        connectivity: FakeConnectivityMonitor(),
        evidenceUploader: EvidenceUploader(
          api: api,
          repository: repo,
          tokenVault: UploadTokenVault(store),
        ),
      );
      engine.bindOwnerUserId('u1');

      await engine.confirmForSync(
        localId: 'conflict-1',
        ownerUserId: 'u1',
        electionId: 'el',
        contestId: 'ct',
        contestName: 'President',
        pollingUnitId: 'pu',
        resultPayload: {
          'voterStatistics': {'registeredVoters': 1},
          'partyVotes': [],
        },
        evidence: const [],
        existingIdempotencyKey: 'conflict-idem',
      );

      expect(
        () => engine.confirmForSync(
          localId: 'conflict-1',
          ownerUserId: 'u1',
          electionId: 'el',
          contestId: 'ct',
          contestName: 'President',
          pollingUnitId: 'pu',
          resultPayload: {
            'voterStatistics': {'registeredVoters': 99},
            'partyVotes': [],
          },
          evidence: const [],
          existingIdempotencyKey: 'conflict-idem',
        ),
        throwsA(
          isA<AppException>().having(
            (e) => e.code,
            'code',
            'IDEMPOTENCY_PAYLOAD_CONFLICT',
          ),
        ),
      );
      await engine.dispose();
      await db.close();
    });
  });
}

AuthSession _session() {
  return AuthSession(
    accessToken: 'access',
    refreshToken: 'refresh',
    accessExpiresAt: DateTime.now().toUtc().add(const Duration(hours: 1)).toIso8601String(),
    refreshExpiresAt: DateTime.now().toUtc().add(const Duration(days: 1)).toIso8601String(),
    user: const AuthUser(
      id: 'u1',
      fullName: 'Officer',
      email: 'o@example.com',
      accountStatus: 'active',
      roles: ['POLLING_UNIT_OFFICER'],
    ),
  );
}

class _ConstRandom implements Random {
  _ConstRandom(this.value);
  final int value;
  @override
  int nextInt(int max) => value % max;
  @override
  double nextDouble() => 0;
  @override
  bool nextBool() => false;
}
