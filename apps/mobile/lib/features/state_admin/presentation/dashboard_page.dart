import 'package:flutter/material.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../shared/models/auth_session.dart';
import '../../admin_shared/admin_breakdown_list.dart';
import '../../admin_shared/admin_jurisdiction_banner.dart';
import '../../admin_shared/admin_live_reporting_card.dart';
import '../../admin_shared/admin_monitoring_repository.dart';
import '../../admin_shared/admin_user_count.dart';
import '../widgets/state_admin_widgets.dart';

class DashboardPage extends StatefulWidget {
  const DashboardPage({
    super.key,
    required this.user,
    required this.api,
    required this.onOpenUsers,
    required this.onOpenMonitoring,
    required this.onOpenResults,
    required this.onOpenReports,
    required this.onOpenLgaScope,
  });

  final AuthUser user;
  final ApiClient api;
  final VoidCallback onOpenUsers;
  final VoidCallback onOpenMonitoring;
  final VoidCallback onOpenResults;
  final VoidCallback onOpenReports;
  final ValueChanged<String> onOpenLgaScope;

  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardPageState extends State<DashboardPage> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  bool _loadingOverview = true;
  bool _loadingBreakdown = true;
  String? _overviewError;
  String? _breakdownError;
  int? _lgaCount;
  int? _wardCount;
  int? _puCount;
  int? _userCount;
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
    final stateId = widget.user.assignedStateId;
    if (stateId == null || stateId.isEmpty) {
      if (!mounted) return;
      setState(() {
        _loadingOverview = false;
        _overviewError = 'No assigned state on this account.';
      });
      return;
    }
    try {
      final lgas = await widget.api.listLgas(stateId: stateId);
      var wards = 0;
      var pus = 0;
      for (final lga in lgas) {
        final lgaId = lga['id']?.toString();
        if (lgaId == null || lgaId.isEmpty) continue;
        final wardRows = await widget.api.listWards(lgaId: lgaId);
        wards += wardRows.length;
        for (final ward in wardRows) {
          final wardId = ward['id']?.toString();
          if (wardId == null || wardId.isEmpty) continue;
          final puRows = await widget.api.listPollingUnits(wardId: wardId);
          pus += puRows.length;
        }
      }
      final users = await fetchScopedUserTotal(widget.api, widget.user);
      if (!mounted) return;
      setState(() {
        _loadingOverview = false;
        _lgaCount = lgas.length;
        _wardCount = wards;
        _puCount = pus;
        _userCount = users;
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
        parentLevel: 'state',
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
          'State Administration',
          style: TextStyle(fontSize: 15, color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        AdminJurisdictionBanner(user: widget.user),
        const SizedBox(height: 24),
        const SectionLabel('STATE OVERVIEW'),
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
              MetricTile(label: 'LGAs', value: formatMetricCount(_lgaCount)),
              MetricTile(label: 'Wards', value: formatMetricCount(_wardCount)),
              MetricTile(
                label: 'Polling units',
                value: formatMetricCount(_puCount),
              ),
              MetricTile(
                label: 'Users',
                value: formatMetricCount(_userCount),
              ),
            ],
          ),
        const SizedBox(height: 24),
        const SectionLabel('LIVE REPORTING'),
        const SizedBox(height: 12),
        AdminLiveReportingCard(api: widget.api, user: widget.user),
        const SizedBox(height: 24),
        const SectionLabel('LGA PERFORMANCE'),
        const SizedBox(height: 12),
        AdminBreakdownList(
          loading: _loadingBreakdown,
          error: _breakdownError,
          items: _breakdown,
          onRetry: _loadBreakdown,
          onTap: (item) => widget.onOpenLgaScope(item.id),
        ),
        const SizedBox(height: 16),
        const SectionLabel('QUICK ACCESS'),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _quick('Manage users', Icons.group_outlined, widget.onOpenUsers),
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