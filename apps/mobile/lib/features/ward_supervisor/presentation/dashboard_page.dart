import 'package:flutter/material.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/models/auth_session.dart';
import '../../admin_shared/admin_breakdown_list.dart';
import '../../admin_shared/admin_jurisdiction_banner.dart';
import '../../admin_shared/admin_live_reporting_card.dart';
import '../../admin_shared/admin_monitoring_repository.dart';
import '../../admin_shared/admin_status_chip.dart';
import '../../admin_shared/admin_user_count.dart';
import '../widgets/ward_supervisor_widgets.dart';

class WardDashboardPage extends StatefulWidget {
  const WardDashboardPage({
    super.key,
    required this.user,
    required this.api,
    required this.onOpenUsers,
    required this.onOpenMonitoring,
    required this.onOpenResults,
    required this.onOpenReports,
    required this.onOpenPu,
  });

  final AuthUser user;
  final ApiClient api;
  final VoidCallback onOpenUsers;
  final VoidCallback onOpenMonitoring;
  final VoidCallback onOpenResults;
  final VoidCallback onOpenReports;
  final ValueChanged<String> onOpenPu;

  @override
  State<WardDashboardPage> createState() => _WardDashboardPageState();
}

class _WardDashboardPageState extends State<WardDashboardPage> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  bool _loadingOverview = true;
  bool _loadingBreakdown = true;
  String? _overviewError;
  String? _breakdownError;
  int? _puCount;
  int? _officerCount;
  int? _submittedCount;
  int? _outstandingCount;
  List<CollationBreakdownItem> _breakdown = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loadingOverview = true;
      _loadingBreakdown = true;
      _overviewError = null;
      _breakdownError = null;
    });
    await Future.wait([_loadOverview(), _loadBreakdown()]);
  }

  Future<void> _loadOverview() async {
    final wardId = widget.user.assignedWardId;
    if (wardId == null || wardId.isEmpty) {
      if (!mounted) return;
      setState(() {
        _loadingOverview = false;
        _overviewError = 'No assigned ward on this account.';
      });
      return;
    }
    try {
      final pus = await widget.api.listPollingUnits(wardId: wardId);
      int? officers;
      try {
        final data = await widget.api.listUsers(
          wardId: wardId,
          role: 'POLLING_UNIT_OFFICER',
          page: 1,
          pageSize: 1,
        );
        final total = data['total'];
        if (total is int) {
          officers = total;
        } else if (total is num) {
          officers = total.toInt();
        }
      } catch (_) {
        officers = await fetchScopedUserTotal(widget.api, widget.user);
      }
      int? submitted;
      int? outstanding;
      final election = await _repo.resolveOpenElectionContest();
      if (election != null) {
        try {
          final summary = await _repo.summary(
            actor: widget.user,
            electionId: election.electionId,
            contestId: election.contestId,
            wardId: wardId,
          );
          submitted = summary.coverage.submitted;
          outstanding = summary.coverage.outstanding;
        } catch (_) {}
      }
      if (!mounted) return;
      setState(() {
        _loadingOverview = false;
        _puCount = pus.length;
        _officerCount = officers;
        _submittedCount = submitted;
        _outstandingCount = outstanding;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadingOverview = false;
        _overviewError = e.toString();
      });
    }
  }

  Future<void> _loadBreakdown() async {
    try {
      final election = await _repo.resolveOpenElectionContest();
      if (election == null) {
        if (!mounted) return;
        setState(() {
          _loadingBreakdown = false;
          _breakdown = const [];
        });
        return;
      }
      final result = await _repo.breakdown(
        actor: widget.user,
        electionId: election.electionId,
        contestId: election.contestId,
        parentLevel: 'ward',
      );
      if (!mounted) return;
      setState(() {
        _loadingBreakdown = false;
        _breakdown = result.items;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loadingBreakdown = false;
        _breakdownError = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final hour = DateTime.now().hour;
    final greeting = hour < 12
        ? 'Good morning'
        : hour < 17
            ? 'Good afternoon'
            : 'Good evening';

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        Text(
          greeting,
          style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        const Text(
          'Ward Supervisor',
          style: TextStyle(fontSize: 15, color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        AdminJurisdictionBanner(user: widget.user),
        const SizedBox(height: 24),
        const SectionLabel('WARD OVERVIEW'),
        const SizedBox(height: 12),
        if (_loadingOverview)
          const Center(child: CircularProgressIndicator())
        else if (_overviewError != null) ...[
          Text(_overviewError!, style: const TextStyle(color: AppColors.error)),
          TextButton(onPressed: _loadOverview, child: const Text('Retry')),
        ] else
          GridView.count(
            crossAxisCount: MediaQuery.sizeOf(context).width >= 700 ? 4 : 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.45,
            children: [
              MetricTile(
                label: 'Polling units',
                value: formatMetricCount(_puCount),
              ),
              MetricTile(
                label: 'Polling Unit Officers',
                value: formatMetricCount(_officerCount),
              ),
              MetricTile(
                label: 'Submitted',
                value: formatMetricCount(_submittedCount),
              ),
              MetricTile(
                label: 'Outstanding',
                value: formatMetricCount(_outstandingCount),
              ),
            ],
          ),
        const SizedBox(height: 24),
        const SectionLabel('LIVE REPORTING'),
        const SizedBox(height: 12),
        AdminLiveReportingCard(api: widget.api, user: widget.user),
        const SizedBox(height: 24),
        const SectionLabel('POLLING-UNIT ACTIVITY'),
        const SizedBox(height: 12),
        AdminBreakdownList(
          loading: _loadingBreakdown,
          error: _breakdownError,
          items: _breakdown,
          onRetry: _loadBreakdown,
          onTap: (item) => widget.onOpenPu(item.id),
          titleBuilder: (item) => '${item.code} — ${item.name}',
          trailingBuilder: (item) {
            final submitted = item.submittedPollingUnits >= item.expectedPollingUnits &&
                item.expectedPollingUnits > 0;
            return AdminStatusChip(
              rawStatus: submitted ? 'submitted' : 'pending',
              labelOverride: submitted ? 'Submitted' : 'Outstanding',
            );
          },
        ),
        const SizedBox(height: 16),
        const SectionLabel('QUICK ACCESS'),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _quick('Manage officers', Icons.group_outlined, widget.onOpenUsers),
            _quick(
              'Election monitoring',
              Icons.insights_outlined,
              widget.onOpenMonitoring,
            ),
            _quick('View results', Icons.description_outlined, widget.onOpenResults),
            _quick('Reports', Icons.assessment_outlined, widget.onOpenReports),
          ],
        ),
      ],
    );
  }

  Widget _quick(String label, IconData icon, VoidCallback onTap) {
    return ActionChip(
      avatar: Icon(icon, size: 18, color: AppColors.primary),
      label: Text(label),
      onPressed: onTap,
      side: const BorderSide(color: AppColors.border),
      backgroundColor: AppColors.background,
    );
  }
}