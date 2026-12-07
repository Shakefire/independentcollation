import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/models/auth_session.dart';
import '../state_admin/widgets/state_admin_widgets.dart';
import 'admin_monitoring_repository.dart';
import 'admin_status_chip.dart';

/// Best-effort live collation coverage for dashboards.
class AdminLiveReportingCard extends StatefulWidget {
  const AdminLiveReportingCard({
    super.key,
    required this.api,
    required this.user,
  });

  final ApiClient api;
  final AuthUser user;

  @override
  State<AdminLiveReportingCard> createState() => _AdminLiveReportingCardState();
}

class _AdminLiveReportingCardState extends State<AdminLiveReportingCard> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  bool _loading = true;
  String? _error;
  String? _electionName;
  String? _electionStatus;
  String? _contestName;
  CollationCoverage? _coverage;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final elections = await _repo.listElectionsWithContests();
      AdminElectionOption? open;
      for (final e in elections) {
        final key = e.status.toLowerCase();
        if (key == 'open' || key == 'active') {
          open = e;
          break;
        }
      }
      open ??= elections.isNotEmpty ? elections.first : null;
      final election = open;
      if (election == null || election.contests.isEmpty) {
        if (mounted) {
          setState(() {
            _loading = false;
            _electionName = null;
          });
        }
        return;
      }
      final contest = election.contests.first;
      final summary = await _repo.summary(
        actor: widget.user,
        electionId: election.id,
        contestId: contest.id,
      );
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = null;
        _electionName = summary.electionName.isNotEmpty
            ? summary.electionName
            : election.name;
        _electionStatus = summary.electionStatus.isNotEmpty
            ? summary.electionStatus
            : election.status;
        _contestName = summary.contestName.isNotEmpty
            ? summary.contestName
            : contest.name;
        _coverage = summary.coverage;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (_electionName == null) {
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.border),
          borderRadius: BorderRadius.circular(12),
        ),
        child: const Text(
          'No open election is available for live reporting coverage.',
          style: TextStyle(color: AppColors.textMuted),
        ),
      );
    }
    final coverage = _coverage;
    final percent = coverage == null
        ? 0.0
        : (coverage.coveragePercent / 100).clamp(0.0, 1.0);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            border: Border.all(color: AppColors.border),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _electionName!,
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              if (_electionStatus != null && _electionStatus!.isNotEmpty)
                Row(
                  children: [
                    const Text(
                      'Status: ',
                      style: TextStyle(color: AppColors.textMuted),
                    ),
                    AdminStatusChip(rawStatus: _electionStatus!),
                  ],
                ),
              if (_contestName != null && _contestName!.isNotEmpty)
                Text(
                  'Contest: $_contestName',
                  style: const TextStyle(color: AppColors.textMuted),
                ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (_error != null)
          Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 13))
        else
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              border: Border.all(color: AppColors.border),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                ProgressRing(percent: percent),
                const SizedBox(width: 18),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _pair('Submitted', '${coverage?.submitted ?? 0}'),
                      const SizedBox(height: 10),
                      _pair('Outstanding', '${coverage?.outstanding ?? 0}'),
                      const SizedBox(height: 10),
                      _pair('Expected', '${coverage?.expected ?? 0}'),
                    ],
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _pair(String label, String value) {
    return Row(
      children: [
        Expanded(
          child: Text(label, style: const TextStyle(color: AppColors.textMuted)),
        ),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
      ],
    );
  }
}