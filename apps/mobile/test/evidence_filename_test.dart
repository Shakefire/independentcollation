import 'package:field_app/features/polling_unit_officer/data/evidence_filename.dart';
import 'package:field_app/features/polling_unit_officer/models/polling_unit_officer_models.dart';
import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter_test/flutter_test.dart';

AuthUser _user({
  String? state,
  String? lga,
  String? ward,
  String? pu,
}) {
  return AuthUser(
    id: 'u1',
    loginId: 'PUO-1',
    fullName: 'Officer One',
    email: 'o@example.com',
    roles: const ['POLLING_UNIT_OFFICER'],
    accountStatus: 'ACTIVE',
    mustChangePassword: false,
    assignedStateId: 'st1',
    assignedStateName: state,
    assignedLgaId: 'lga1',
    assignedLgaName: lga,
    assignedWardId: 'w1',
    assignedWardName: ward,
    assignedPollingUnitId: 'pu1',
    assignedPollingUnitName: pu,
  );
}

ResultDraft _draft() {
  return ResultDraft(
    id: 'd1',
    electionId: 'el-1',
    electionName: 'Governorship 2027',
    contest: 'Governor',
    contestId: 'ct-1',
    pollingUnitId: 'pu1',
    ownerUserId: 'u1',
    updatedAt: DateTime.utc(2026, 12, 7, 10),
  );
}

void main() {
  test('builds EC8A name with geography and extension', () {
    final name = buildEvidenceFileName(
      user: _user(
        state: 'Bauchi State',
        lga: 'Katagum',
        ward: 'Azare Central',
        pu: 'PU 001',
      ),
      draft: _draft(),
      category: 'EC8A_IMAGE',
      originalFileName: 'camera.jpg',
      capturedAt: DateTime.utc(2026, 12, 7, 12, 30, 5),
    );
    expect(name, contains('BAUCHI-STATE'));
    expect(name, contains('KATAGUM'));
    expect(name, contains('EC8A'));
    expect(name, endsWith('.jpg'));
    expect(name, isNot(contains(' ')));
  });

  test('handles missing geography with placeholders', () {
    final name = buildEvidenceFileName(
      user: _user(),
      draft: _draft(),
      category: 'DECLARATION_VIDEO',
      originalFileName: 'clip.mp4',
      capturedAt: DateTime.utc(2026, 1, 2, 3, 4, 5),
    );
    expect(name, contains('STATE'));
    expect(name, contains('LGA'));
    expect(name, contains('WARD'));
    expect(name, contains('DECLARATION'));
    expect(name, endsWith('.mp4'));
  });

  test('strips special characters and preserves unique timestamps', () {
    final a = buildEvidenceFileName(
      user: _user(state: 'Kano / Metro!!!'),
      draft: _draft(),
      category: 'SUPPORTING_DOCUMENT',
      originalFileName: 'doc.pdf',
      capturedAt: DateTime.utc(2026, 5, 1, 1, 1, 1),
    );
    final b = buildEvidenceFileName(
      user: _user(state: 'Kano / Metro!!!'),
      draft: _draft(),
      category: 'SUPPORTING_DOCUMENT',
      originalFileName: 'doc.pdf',
      capturedAt: DateTime.utc(2026, 5, 1, 1, 1, 2),
    );
    expect(a, isNot(contains('/')));
    expect(a, isNot(contains('!')));
    expect(a, isNot(equals(b)));
    expect(a, endsWith('.pdf'));
  });

  test('omits extension when original has none or invalid', () {
    final name = buildEvidenceFileName(
      user: _user(state: 'Sokoto'),
      draft: _draft(),
      category: 'EC8A',
      originalFileName: 'noext',
      capturedAt: DateTime.utc(2026, 6, 6, 6, 6, 6),
    );
    expect(name.contains('.'), isFalse);
  });
}
