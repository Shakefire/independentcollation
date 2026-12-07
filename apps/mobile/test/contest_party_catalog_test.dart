import 'package:field_app/features/polling_unit_officer/models/polling_unit_officer_models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('OfficerContest.fromApi keeps every participating party from API', () {
    final contest = OfficerContest.fromApi({
      'id': 'contest-1',
      'electionId': 'election-1',
      'name': 'Presidential',
      'parties': [
        {'id': 'p1', 'name': 'Alpha', 'acronym': 'ALP'},
        {'id': 'p2', 'name': 'Beta', 'acronym': 'BET'},
        {'id': 'p3', 'name': 'Gamma', 'acronym': 'GAM'},
        {'id': 'p4', 'name': 'Delta', 'acronym': 'DEL'},
        {'id': 'p5', 'name': 'Epsilon', 'acronym': 'EPS'},
        {'id': 'p6', 'name': 'Zeta', 'acronym': 'ZET'},
      ],
    });

    expect(contest.parties, hasLength(6));
    expect(contest.parties.map((p) => p.abbreviation).toList(), [
      'ALP',
      'BET',
      'GAM',
      'DEL',
      'EPS',
      'ZET',
    ]);
  });

  test('OfficerContest.fromApi handles empty party list without inventing parties', () {
    final contest = OfficerContest.fromApi({
      'id': 'contest-2',
      'electionId': 'election-1',
      'name': 'Governorship',
      'parties': [],
    });
    expect(contest.parties, isEmpty);
  });
}
