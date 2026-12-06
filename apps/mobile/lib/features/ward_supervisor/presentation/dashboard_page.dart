import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/status_indicator.dart';
import '../data/ward_supervisor_store.dart';
import '../widgets/ward_supervisor_widgets.dart';

class WardDashboardPage extends StatelessWidget {
  const WardDashboardPage({
    super.key,
    required this.onOpenUsers,
    required this.onOpenMonitoring,
    required this.onOpenResults,
    required this.onOpenReports,
    required this.onOpenPu,
  });

  final VoidCallback onOpenUsers;
  final VoidCallback onOpenMonitoring;
  final VoidCallback onOpenResults;
  final VoidCallback onOpenReports;
  final ValueChanged<String> onOpenPu;

  @override
  Widget build(BuildContext context) {
    final store = WardSupervisorStore.instance;
    final election = store.elections
        .where((item) => item.status == 'Open')
        .firstOrNull;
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
        const WardJurisdictionBanner(),
        const SizedBox(height: 24),
        const SectionLabel('WARD OVERVIEW'),
        const SizedBox(height: 12),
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
              value: '${store.totalPollingUnits}',
            ),
            MetricTile(
              label: 'Polling Unit Officers',
              value: '${store.totalOfficers}',
            ),
            MetricTile(label: 'Submitted', value: '${store.submittedCount}'),
            MetricTile(
              label: 'Outstanding',
              value: '${store.outstandingCount}',
            ),
          ],
        ),
        const SizedBox(height: 24),
        const SectionLabel('ACTIVE ELECTION'),
        const SizedBox(height: 12),
        if (election == null)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              border: Border.all(color: AppColors.border),
              borderRadius: BorderRadius.circular(12),
            ),
            child: const Text(
              'No elections are currently open for this ward.',
              style: TextStyle(color: AppColors.textMuted),
            ),
          )
        else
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
                  election.name,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Date: ${election.dateLabel}',
                  style: const TextStyle(color: AppColors.textMuted),
                ),
                Text(
                  'Status: ${election.status}',
                  style: const TextStyle(color: AppColors.textMuted),
                ),
                Text(
                  'Contests: ${election.contests.join(', ')}',
                  style: const TextStyle(color: AppColors.textMuted),
                ),
              ],
            ),
          ),
        const SizedBox(height: 24),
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
              ProgressRing(percent: store.reportingPercent),
              const SizedBox(width: 18),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _pair('Submitted', '${store.submittedCount}'),
                    const SizedBox(height: 10),
                    _pair('Outstanding', '${store.outstandingCount}'),
                    const SizedBox(height: 10),
                    _pair('Expected', '${store.expectedCount}'),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
        const SectionLabel('POLLING-UNIT ACTIVITY'),
        const SizedBox(height: 12),
        ...store.pollingUnits.map((pu) {
          final submitted = store.isSubmitted(pu.id);
          final officer = store.officerForPu(pu.id);
          final result = store.resultForPu(pu.id);
          return InkWell(
            onTap: () => onOpenPu(pu.id),
            borderRadius: BorderRadius.circular(12),
            child: Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                border: Border.all(color: AppColors.border),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${pu.code} — ${pu.name}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          officer == null
                              ? 'No officer assigned'
                              : 'Officer: ${officer.fullName}',
                          style: const TextStyle(
                            fontSize: 13,
                            color: AppColors.textMuted,
                          ),
                        ),
                        if (result != null) ...[
                          const SizedBox(height: 2),
                          Text(
                            formatWhen(result.submittedAt),
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.textMuted,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  StatusIndicator(
                    label: submitted ? 'Submitted' : 'Outstanding',
                    tone: submitted ? StatusTone.success : StatusTone.warning,
                  ),
                  const Icon(Icons.chevron_right, color: AppColors.textMuted),
                ],
              ),
            ),
          );
        }),
        const SizedBox(height: 16),
        const SectionLabel('RECENT ACTIVITY'),
        const SizedBox(height: 12),
        ...store.activities
            .take(5)
            .map(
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
        const SizedBox(height: 16),
        const SectionLabel('QUICK ACCESS'),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _quick('Manage officers', Icons.group_outlined, onOpenUsers),
            _quick(
              'Election monitoring',
              Icons.insights_outlined,
              onOpenMonitoring,
            ),
            _quick('View results', Icons.description_outlined, onOpenResults),
            _quick('Reports', Icons.assessment_outlined, onOpenReports),
          ],
        ),
        const SizedBox(height: 12),
        const Text(
          'Illustrative operational figures for UI preview when live APIs are unavailable.',
          style: TextStyle(fontSize: 12, color: AppColors.textMuted),
        ),
      ],
    );
  }

  Widget _pair(String label, String value) {
    return Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: const TextStyle(color: AppColors.textMuted),
          ),
        ),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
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
