import 'package:field_app/core/theme/status_tokens.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('fromRawStatus maps known submission statuses', () {
    final submitted = StatusTokens.fromRawStatus('SUBMITTED');
    expect(submitted.kind, AppStatusKind.confirmed);
    expect(submitted.label, 'Confirmed');

    final pending = StatusTokens.fromRawStatus('pending_sync');
    expect(pending.kind, AppStatusKind.waitingToSync);

    final failed = StatusTokens.fromRawStatus('failed');
    expect(failed.kind, AppStatusKind.failed);
  });

  test('fromRawStatus falls back to neutral for unknown values', () {
    final unknown = StatusTokens.fromRawStatus('totally_unknown_xyz');
    expect(unknown.kind, AppStatusKind.neutral);
    expect(unknown.label, 'Status');
  });
}