enum SubordinateRole { lgaAdmin, wardSupervisor, pollingUnitOfficer }

enum AccountStatus { active, inactive, suspended }

enum SubmissionStatus { submitted, outstanding }

extension SubordinateRoleX on SubordinateRole {
  String get label => switch (this) {
        SubordinateRole.lgaAdmin => 'LGA Admin',
        SubordinateRole.wardSupervisor => 'Ward Supervisor',
        SubordinateRole.pollingUnitOfficer => 'Polling Unit Officer',
      };

  String get description => switch (this) {
        SubordinateRole.lgaAdmin => 'Manages an assigned LGA.',
        SubordinateRole.wardSupervisor => 'Supervises an assigned ward.',
        SubordinateRole.pollingUnitOfficer => 'Handles assigned Polling Unit operations.',
      };

  String get codePrefix => switch (this) {
        SubordinateRole.lgaAdmin => 'LGA',
        SubordinateRole.wardSupervisor => 'WRD',
        SubordinateRole.pollingUnitOfficer => 'PUO',
      };
}

extension AccountStatusX on AccountStatus {
  String get label => switch (this) {
        AccountStatus.active => 'Active',
        AccountStatus.inactive => 'Inactive',
        AccountStatus.suspended => 'Suspended',
      };
}

class GeoLga {
  const GeoLga({required this.id, required this.name, required this.code});
  final String id;
  final String name;
  final String code;
}

class GeoWard {
  const GeoWard({
    required this.id,
    required this.lgaId,
    required this.name,
    required this.code,
  });
  final String id;
  final String lgaId;
  final String name;
  final String code;
}

class GeoPollingUnit {
  const GeoPollingUnit({
    required this.id,
    required this.wardId,
    required this.name,
    required this.code,
  });
  final String id;
  final String wardId;
  final String name;
  final String code;
}

class ManagedUser {
  ManagedUser({
    required this.id,
    this.loginId,
    required this.fullName,
    required this.phone,
    required this.email,
    required this.role,
    required this.status,
    required this.lgaId,
    this.wardId,
    this.pollingUnitId,
    this.lgaName,
    this.wardName,
    this.pollingUnitName,
    required this.createdAt,
    this.lastLoginAt,
  });

  final String id;
  final String? loginId;
  String fullName;
  String phone;
  String? email;
  SubordinateRole role;
  AccountStatus status;
  String lgaId;
  String? wardId;
  String? pollingUnitId;
  String? lgaName;
  String? wardName;
  String? pollingUnitName;
  final DateTime createdAt;
  DateTime? lastLoginAt;
}

class StateElection {
  const StateElection({
    required this.id,
    required this.name,
    required this.dateLabel,
    required this.status,
    required this.contests,
  });

  final String id;
  final String name;
  final String dateLabel;
  final String status;
  final List<String> contests;
}

class PartyVote {
  const PartyVote({
    required this.partyName,
    required this.abbreviation,
    required this.votes,
  });

  final String partyName;
  final String abbreviation;
  final int votes;
}

class SubmittedResult {
  const SubmittedResult({
    required this.id,
    required this.electionId,
    required this.contest,
    required this.pollingUnitId,
    required this.officerId,
    required this.officerName,
    required this.submittedAt,
    required this.partyVotes,
    required this.registeredVoters,
    required this.accreditedVoters,
    required this.validVotes,
    required this.rejectedVotes,
    required this.totalVotesCast,
    required this.evidenceLabels,
  });

  final String id;
  final String electionId;
  final String contest;
  final String pollingUnitId;
  final String officerId;
  final String officerName;
  final DateTime submittedAt;
  final List<PartyVote> partyVotes;
  final int registeredVoters;
  final int accreditedVoters;
  final int validVotes;
  final int rejectedVotes;
  final int totalVotesCast;
  final List<String> evidenceLabels;
}

class ActivityItem {
  const ActivityItem({
    required this.id,
    required this.title,
    required this.detail,
    required this.timestamp,
    required this.kind,
  });

  final String id;
  final String title;
  final String detail;
  final DateTime timestamp;
  final String kind;
}

class AppNotification {
  AppNotification({
    required this.id,
    required this.title,
    required this.body,
    required this.timestamp,
    required this.read,
    this.routeHint,
  });

  final String id;
  final String title;
  final String body;
  final DateTime timestamp;
  bool read;
  final String? routeHint;
}

class LgaReporting {
  const LgaReporting({
    required this.lgaId,
    required this.total,
    required this.submitted,
  });

  final String lgaId;
  final int total;
  final int submitted;
  int get outstanding => total - submitted;
  double get percent => total == 0 ? 0 : submitted / total;
}
