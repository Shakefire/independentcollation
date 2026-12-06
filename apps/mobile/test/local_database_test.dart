import 'package:field_app/core/storage/local_database.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  test('creates the local database at schema v2', () async {
    final database = await LocalDatabase.open(path: inMemoryDatabasePath);
    expect(await database.meta('schema_version'), '2');
    await database.close();
  });
}
