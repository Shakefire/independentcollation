import 'package:path/path.dart';
import 'package:sqflite/sqflite.dart';

/// Durable local SQLite for Phase 8 offline sync.
/// Media bytes stay on disk; this database stores metadata and operation queues only.
class LocalDatabase {
  LocalDatabase(this._database);

  final Database _database;

  Database get database => _database;

  static const int schemaVersion = 3;

  static Future<LocalDatabase> open({String? path}) async {
    final database = await openDatabase(
      path ?? join(await getDatabasesPath(), 'field.db'),
      version: schemaVersion,
      onConfigure: (db) async {
        await db.execute('PRAGMA foreign_keys = ON');
      },
      onCreate: (db, version) async {
        await _createV1(db);
        if (version >= 2) await _upgradeV1ToV2(db);
        if (version >= 3) await _upgradeV2ToV3(db);
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2 && newVersion >= 2) {
          await _upgradeV1ToV2(db);
        }
        if (oldVersion < 3 && newVersion >= 3) {
          await _upgradeV2ToV3(db);
        }
      },
    );
    return LocalDatabase(database);
  }

  static Future<void> _createV1(Database db) async {
    await db.execute(
      'CREATE TABLE local_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    );
    await db.insert('local_meta', {'key': 'schema_version', 'value': '1'});
  }

  static Future<void> _upgradeV1ToV2(Database db) async {
    await db.execute('''
      CREATE TABLE IF NOT EXISTS local_submissions (
        local_id TEXT PRIMARY KEY NOT NULL,
        server_submission_id TEXT,
        election_id TEXT NOT NULL,
        contest_id TEXT NOT NULL,
        polling_unit_id TEXT NOT NULL,
        contest_name TEXT,
        payload_json TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        local_status TEXT NOT NULL,
        server_status TEXT,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_sync_attempt_at TEXT,
        last_error_code TEXT,
        last_error_description TEXT,
        confirmed_receipt_reference TEXT,
        sync_version INTEGER NOT NULL DEFAULT 1
      )
    ''');
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_local_submissions_status ON local_submissions(local_status)',
    );
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_local_submissions_election_contest_pu '
      'ON local_submissions(election_id, contest_id, polling_unit_id)',
    );

    await db.execute('''
      CREATE TABLE IF NOT EXISTS local_evidence (
        local_id TEXT PRIMARY KEY NOT NULL,
        server_evidence_id TEXT,
        local_submission_id TEXT NOT NULL,
        server_submission_id TEXT,
        category TEXT NOT NULL,
        local_file_path TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        mime_type TEXT NOT NULL,
        checksum_sha256 TEXT NOT NULL,
        upload_session_id TEXT,
        multipart_upload_id TEXT,
        completed_parts_json TEXT,
        upload_progress REAL NOT NULL DEFAULT 0,
        upload_status TEXT NOT NULL,
        verification_status TEXT,
        replaces_evidence_id TEXT,
        last_upload_attempt_at TEXT,
        last_error_code TEXT,
        last_error_description TEXT,
        original_filename TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (local_submission_id) REFERENCES local_submissions(local_id)
      )
    ''');
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_local_evidence_submission ON local_evidence(local_submission_id)',
    );
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_local_evidence_status ON local_evidence(upload_status)',
    );

    await db.execute('''
      CREATE TABLE IF NOT EXISTS sync_operations (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        related_local_submission_id TEXT NOT NULL,
        related_local_evidence_id TEXT,
        payload_json TEXT,
        idempotency_key TEXT NOT NULL,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        next_retry_at TEXT,
        last_error_code TEXT,
        last_error_description TEXT,
        state TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (related_local_submission_id) REFERENCES local_submissions(local_id)
      )
    ''');
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_sync_operations_state_retry '
      'ON sync_operations(state, next_retry_at)',
    );
    await db.execute(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_sync_operations_idempotency '
      'ON sync_operations(idempotency_key)',
    );

    await db.insert('local_meta', {
      'key': 'schema_version',
      'value': '2',
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  static Future<void> _upgradeV2ToV3(Database db) async {
    await db.execute(
      'ALTER TABLE local_submissions ADD COLUMN owner_user_id TEXT NOT NULL DEFAULT \'\'',
    );
    await db.execute(
      'CREATE INDEX IF NOT EXISTS idx_local_submissions_owner '
      'ON local_submissions(owner_user_id)',
    );
    await db.insert('local_meta', {
      'key': 'schema_version',
      'value': '3',
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<String?> meta(String key) async {
    final rows = await _database.query(
      'local_meta',
      columns: ['value'],
      where: 'key = ?',
      whereArgs: [key],
    );
    if (rows.isEmpty) return null;
    return rows.first['value'] as String?;
  }

  Future<void> close() => _database.close();
}
