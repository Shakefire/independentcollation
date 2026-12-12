import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/empty_view.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import 'officer_system_dialogs.dart';

class OfficerDashboardPage extends StatefulWidget {
  const OfficerDashboardPage({
    super.key,
    required this.onEnterResults,
    required this.onOpenSubmissions,
    required this.onOpenSync,
  });

  final VoidCallback onEnterResults;
  final VoidCallback onOpenSubmissions;
  final VoidCallback onOpenSync;

  @override
  State<OfficerDashboardPage> createState() => _OfficerDashboardPageState();
}

class _OfficerDashboardPageState extends State<OfficerDashboardPage> {
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    PollingUnitOfficerStore.instance.addListener(_onStoreChanged);
    _load();
  }

  @override
  void dispose() {
    PollingUnitOfficerStore.instance.removeListener(_onStoreChanged);
    super.dispose();
  }

  void _onStoreChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _load() async {
    await PollingUnitOfficerStore.instance.ensureLoaded();
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final election = store.openElection;
    final closed = store.elections
        .where((item) => item.isClosed)
        .firstOrNull;
    final hour = DateTime.now().hour;
    final greeting = hour < 12
        ? 'Good morning'
        : hour < 17
        ? 'Good afternoon'
        : 'Good evening';

    if (_loading) {
      return const OfficerLoadingBody();
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        Text(
          '$greeting, ${store.officerName}',
          style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        const Text(
          'Polling Unit Officer',
          style: TextStyle(fontSize: 15, color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppColors.primarySoft,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'MY ASSIGNED POLLING UNIT',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.6,
                  color: AppColors.primary,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '${PollingUnitOfficerStore.instance.assignedPollingUnitCode} — ${PollingUnitOfficerStore.instance.assignedPollingUnitName}',
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 4),
              Text(
                '${PollingUnitOfficerStore.instance.assignedWardName} · ${PollingUnitOfficerStore.instance.assignedLgaName} LGA · ${PollingUnitOfficerStore.instance.assignedStateName}',
                style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
              ),
              const SizedBox(height: 8),
              Text(
                'Officer ID: ${PollingUnitOfficerStore.instance.officerUserId}',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
        if (store.catalogLoading && election == null && closed == null) ...[
          const SizedBox(height: 24),
          Center(child: CircularProgressIndicator()),
        ] else if (store.catalogError != null && election == null && closed == null) ...[
          const SectionLabel('RESULTS UNAVAILABLE'),
          const SizedBox(height: 12),
          Text(
            store.catalogError!,
            style: const TextStyle(color: AppColors.error, height: 1.45),
          ),
        ] else if (election == null && closed == null) ...[
          const SectionLabel('NO ACTIVE ELECTION'),
          const SizedBox(height: 12),
          const Text(
            'There is currently no election available for your polling unit. You will see available elections here when they are opened.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
        ] else if (election == null && closed != null) ...[
          const SectionLabel('CURRENT ELECTION'),
          const SizedBox(height: 12),
          _electionCard(
            name: closed.name,
            status: 'CLOSED',
            detail:
                'Result submission is no longer available for this election. You can view your previous submissions.',
          ),
          const SizedBox(height: 16),
          AppButton(
            label: 'View My Submissions',
            variant: AppButtonVariant.secondary,
            onPressed: widget.onOpenSubmissions,
          ),
        ] else ...[
          const SectionLabel('CURRENT ELECTION'),
          const SizedBox(height: 12),
          _electionCard(
            name: election!.name,
            status: 'Open',
            detail:
                '${election.contests.join(', ')}\nAvailable contests: ${election.contests.length}',
          ),
          const SizedBox(height: 24),
          const SectionLabel('MY SUBMISSION PROGRESS'),
          const SizedBox(height: 12),
          Text(
            '${store.submittedContestCount} of ${store.availableContestCount}',
            style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700),
          ),
          const Text(
            'Contests submitted for this polling unit',
            style: TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 8),
          Text(
            'Submitted: ${store.submittedContestCount}   Outstanding: ${store.outstandingContestCount}',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 20),
          const SectionLabel('MY WORK'),
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.55,
            children: [
              MetricTile(
                label: 'Available contests',
                value: '${store.availableContestCount}',
              ),
              MetricTile(
                label: 'Submitted',
                value: '${store.submittedContestCount}',
              ),
              MetricTile(label: 'Drafts', value: '${store.draftCount}'),
              MetricTile(
                label: 'Pending sync',
                value: '${store.pendingSyncCount}',
              ),
            ],
          ),
          if (store.failedCount > 0 || store.submittingCount > 0) ...[
            const SizedBox(height: 10),
            Text(
              [
                if (store.submittingCount > 0)
                  'Submitting: ${store.submittingCount}',
                if (store.failedCount > 0) 'Failed: ${store.failedCount}',
              ].join(' · '),
              style: const TextStyle(color: AppColors.warning),
            ),
          ],
          const SizedBox(height: 24),
          const SectionLabel('ENTER ELECTION RESULTS'),
          const SizedBox(height: 8),
          const Text(
            'Complete the result form and attach the required evidence.',
            style: TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          AppButton(
            label: 'Start Result Submission',
            onPressed: widget.onEnterResults,
          ),
          if (store.pendingSyncCount > 0) ...[
            const SizedBox(height: 10),
            AppButton(
              label: 'Review Pending Sync',
              variant: AppButtonVariant.secondary,
              onPressed: widget.onOpenSync,
            ),
          ],
        ],
        const SizedBox(height: 28),
        const SectionLabel('RECENT ACTIVITY'),
        const SizedBox(height: 12),
        if (store.recentActivity().isEmpty)
          const EmptyView(
            title: 'No recent activity',
            message: 'Saved drafts and submissions will appear here.',
          )
        else
          ...store.recentActivity().map(
            (item) => Container(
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
                    item.title,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    item.detail,
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    formatWhen(item.timestamp),
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _electionCard({
    required String name,
    required String status,
    required String detail,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            status,
            style: TextStyle(
              fontWeight: FontWeight.w700,
              color: status == 'Open' ? AppColors.success : AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            name,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text(
            detail,
            style: const TextStyle(color: AppColors.textMuted, height: 1.4),
          ),
        ],
      ),
    );
  }
}
