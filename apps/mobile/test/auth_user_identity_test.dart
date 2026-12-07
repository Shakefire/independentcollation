import 'package:field_app/shared/models/auth_session.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('AuthUser parses loginId, mustChangePassword and jurisdiction', () {
    final user = AuthUser.fromJson({
      'id': 'user-1',
      'fullName': 'Aisha Bello',
      'email': 'aisha@example.com',
      'accountStatus': 'active',
      'roles': ['STATE_ADMIN'],
      'loginId': 'SA-BAU-0001',
      'mustChangePassword': true,
      'assignedStateId': 'state-1',
      'assignedStateName': 'Bauchi',
    });

    expect(user.fullName, 'Aisha Bello');
    expect(user.displayLoginId, 'SA-BAU-0001');
    expect(user.mustChangePassword, isTrue);
    expect(user.isStateAdmin, isTrue);
    expect(user.assignedStateName, 'Bauchi');
    expect(user.primaryRoleLabel, 'State Admin');
  });

  test('AuthUser prefers loginId over internal id for display', () {
    final withoutLogin = AuthUser.fromJson({
      'id': 'uuid-only',
      'fullName': 'Officer',
      'email': 'o@example.com',
      'accountStatus': 'active',
      'roles': ['POLLING_UNIT_OFFICER'],
    });
    expect(withoutLogin.displayLoginId, 'uuid-only');
  });
}
