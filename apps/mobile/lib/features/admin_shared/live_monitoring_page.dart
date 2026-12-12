import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/empty_view.dart';
import '../../shared/models/auth_session.dart';
import '../state_admin/widgets/state_admin_widgets.dart';
import 'admin_jurisdiction_banner.dart';
import 'admin_monitoring_repository.dart';
import 'admin_status_chip.dart';

class LiveMonitoringPage extends StatefulWidget {
  const LiveMonitoringPage({
    super.key,
    required this.api,
    required this.user,
    this.initialLgaId,
    this.initialWardId,
    this.initialPollingUnitId,
    this.useScaffold = false,
    this.title,
    this.onDrillLga,
    this.onDrillWard,
    this.onOpenResult,
  });

  final ApiClient api;
  final AuthUser user;
  final String? initialLgaId;
  final String? initialWardId;
  final String? initialPollingUnitId;
  final bool useScaffold;
  final String? title;
  final void Function(String lgaId)? onDrillLga;
  final void Function(String wardId, {String? lgaId})? onDrillWard;
  final ValueChanged<String>? onOpenResult;

  @override
  State<LiveMonitoringPage> createState() => _LiveMonitoringPageState();
}

class _LiveMonitoringPageState extends State<LiveMonitoringPage> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  bool _loading = true;
  String? _error;
  List<AdminElectionOption> _elections = const [];
  String? _electionId;
  String? _contestId;
  CollationSummaryData? _summary;
  List<OutstandingPu> _outstanding = const [];

  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final elections = await _repo.listElectionsWithContests();
      if (!mounted) return;
      if (elections.isEmpty) {
        setState(() {
          _loading = false;
          _elections = const [];
        });
        return;
      }
      final election = _pickElection(elections);
      final contest = election!.contests.isNotEmpty
          ? election.contests.first
          : null;
      setState(() {
        _elections = elections;
        _electionId = election.id;
        _contestId = contest?.id;
      });
      await _refreshSummary();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  AdminElectionOption? _pickElection(List<AdminElectionOption> elections) {
    for (final e in elections) {
      final key = e.status.toLowerCase();
      if (key == 'open' || key == 'active') return e;
    }
    return elections.first;
  }

  Future<void> _refreshSummary() async {
    final electionId = _electionId;
    final contestId = _contestId;
    if (electionId == null || contestId == null || contestId.isEmpty) {
      setState(() => _loading = false);
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final summary = await _repo.summary(
        actor: widget.user,
        electionId: electionId,
        contestId: contestId,
        lgaId: widget.initialLgaId,
        wardId: widget.initialWardId,
        pollingUnitId: widget.initialPollingUnitId,
      );
      final outstanding = await _repo.outstanding(
        actor: widget.user,
        electionId: electionId,
        contestId: contestId,
        lgaId: widget.initialLgaId,
        wardId: widget.initialWardId,
      );
      if (!mounted) return;
      setState(() {
        _loading = false;
        _summary = summary;
        _outstanding = outstanding;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  Future<void> _onElectionChanged(String? value) async {
    if (value == null) return;
    final election = _elections.firstWhere((e) => e.id == value);
    final contest = election.contests.isNotEmpty ? election.contests.first : null;
    setState(() {
      _electionId = value;
      _contestId = contest?.id;
    });
    await _refreshSummary();
  }

  Future<void> _onContestChanged(String? value) async {
    if (value == null) return;
    setState(() => _contestId = value);
    await _refreshSummary();
  }

  String get _scopeLine {
    final user = widget.user;
    if (widget.initialWardId != null &&
        user.assignedWardId == widget.initialWardId &&
        user.assignedWardName != null &&
        user.assignedWardName!.isNotEmpty) {
      return user.assignedWardName!;
    }
    if (widget.initialLgaId != null &&
        user.assignedLgaId == widget.initialLgaId &&
        user.assignedLgaName != null &&
        user.assignedLgaName!.isNotEmpty) {
      return '${user.assignedLgaName} LGA';
    }
    if (user.isWardSupervisor &&
        user.assignedWardName != null &&
        user.assignedWardName!.isNotEmpty) {
      return user.assignedWardName!;
    }
    if (user.isLgaAdmin &&
        user.assignedLgaName != null &&
        user.assignedLgaName!.isNotEmpty) {
      return '${user.assignedLgaName} LGA';
    }
    if (user.assignedStateName != null && user.assignedStateName!.isNotEmpty) {
      return user.assignedStateName!;
    }
    return user.jurisdictionSummary;
  }

  Widget _buildBody() {
    if (_loading && _summary == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_elections.isEmpty) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: const [
          Text(
            'Election Monitoring',
            style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
          ),
          SizedBox(height: 16),
          EmptyView(
            title: 'No elections',
            message: 'Live elections are not available for your account yet.',
          ),
        ],
      );
    }

    final election = _elections.firstWhere((e) => e.id == _electionId);
    final contests = election.contests;
    final summary = _summary;
    final coverage = summary?.coverage;
    final percent = coverage == null
        ? 0.0
        : (coverage.coveragePercent / 100).clamp(0.0, 1.0);

    return RefreshIndicator(
      onRefresh: _refreshSummary,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          Text(
            widget.title ?? 'Election Monitoring',
            style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            'Monitor reporting activity across $_scopeLine.',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          if (!widget.useScaffold) ...[
            const SizedBox(height: 16),
            AdminJurisdictionBanner(user: widget.user, compact: true),
          ],
          const SizedBox(height: 16),
          if (_error != null) ...[
            Text(_error!, style: const TextStyle(color: AppColors.error)),
            const SizedBox(height: 12),
          ],
          const SectionLabel('SELECT ELECTION'),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: _electionId,
            items: _elections
                .map(
                  (item) => DropdownMenuItem(
                    value: item.id,
                    child: Text(item.name),
                  ),
                )
                .toList(),
            onChanged: _onElectionChanged,
          ),
          if (contests.isNotEmpty) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              value: _contestId,
              decoration: const InputDecoration(labelText: 'Contest'),
              items: contests
                  .map(
                    (c) => DropdownMenuItem(value: c.id, child: Text(c.name)),
                  )
                  .toList(),
              onChanged: _onContestChanged,
            ),
          ],
          const SizedBox(height: 8),
          Row(
            children: [
              const Text(
                'Election status:',
                style: TextStyle(color: AppColors.textMuted),
              ),
              const SizedBox(width: 8),
              AdminStatusChip(
                rawStatus: summary?.electionStatus ?? election.status,
              ),
            ],
          ),
          const SizedBox(height: 20),
          const SectionLabel('REPORTING PROGRESS'),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              border: Border.all(color: AppColors.border),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                ProgressRing(percent: percent, size: 110),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${(percent * 100).toStringAsFixed(1)}%',
                        style: const TextStyle(
                          fontSize: 28,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text('Submitted: ${coverage?.submitted ?? 0}'),
                      Text('Outstanding: ${coverage?.outstanding ?? 0}'),
                      Text('Expected: ${coverage?.expected ?? 0}'),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const SectionLabel('OUTSTANDING POLLING UNITS'),
          const SizedBox(height: 12),
          if (_outstanding.isEmpty)
            const EmptyView(
              title: 'All caught up',
              message: 'No outstanding polling units for this scope.',
            )
          else
            ..._outstanding.map((pu) {
              final canDrillLga = widget.user.isStateAdmin &&
                  widget.initialLgaId == null &&
                  widget.onDrillLga != null &&
                  pu.lgaId.isNotEmpty;
              final canDrillWard = widget.user.isStateAdmin &&
                  widget.initialWardId == null &&
                  widget.onDrillWard != null &&
                  pu.wardId.isNotEmpty;
              return InkWell(
                onTap: () {
                  if (canDrillLga) {
                    widget.onDrillLga!(pu.lgaId);
                  } else if (canDrillWard) {
                    widget.onDrillWard!(
                      pu.wardId,
                      lgaId: widget.initialLgaId ??
                          (pu.lgaId.isNotEmpty ? pu.lgaId : null),
                    );
                  } else if (widget.onOpenResult != null) {
                    // No PU-level result id in outstanding list.
                  }
                },
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    border: Border.all(color: AppColors.border),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        pu.name,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 16,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${pu.code} · ${pu.wardName} · ${pu.lgaName}',
                        style: const TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 13,
                        ),
                      ),
                      if (canDrillLga || canDrillWard) ...[
                        const SizedBox(height: 6),
                        Text(
                          canDrillLga ? 'View LGA scope →' : 'View ward scope →',
                          style: const TextStyle(
                            color: AppColors.primary,
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final body = _buildBody();
    if (!widget.useScaffold) return body;
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(widget.title ?? 'Monitoring')),
      body: body,
    );
  }
}