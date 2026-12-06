import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/status_indicator.dart';
import '../../data/ward_supervisor_store.dart';
import '../../widgets/ward_supervisor_widgets.dart';

class WardMonitoringPage extends StatefulWidget {
  const WardMonitoringPage({super.key, required this.onOpenPu});

  final ValueChanged<String> onOpenPu;

  @override
  State<WardMonitoringPage> createState() => _WardMonitoringPageState();
}

class _WardMonitoringPageState extends State<WardMonitoringPage> {
  late String _electionId = WardSupervisorStore.instance.elections.first.id;
  late String _contest =
      WardSupervisorStore.instance.elections.first.contests.first;

  @override
  Widget build(BuildContext context) {
    final store = WardSupervisorStore.instance;
    final election = store.elections.firstWhere(
      (item) => item.id == _electionId,
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text(
          'Election Monitoring',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          'Monitor reporting across ${WardSupervisorStore.assignedWardName} Ward.',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        const SectionLabel('SELECT ELECTION'),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          value: _electionId,
          items: store.elections
              .map(
                (item) =>
                    DropdownMenuItem(value: item.id, child: Text(item.name)),
              )
              .toList(),
          onChanged: (value) => setState(() {
            _electionId = value!;
            _contest = store.elections
                .firstWhere((item) => item.id == value)
                .contests
                .first;
          }),
        ),
        const SizedBox(height: 8),
        Text(
          'Election status: ${election.status}',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _contest,
          decoration: const InputDecoration(labelText: 'Contest'),
          items: election.contests
              .map((item) => DropdownMenuItem(value: item, child: Text(item)))
              .toList(),
          onChanged: (value) => setState(() => _contest = value!),
        ),
        const SizedBox(height: 20),
        const SectionLabel('WARD REPORTING PROGRESS'),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            border: Border.all(color: AppColors.border),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              ProgressRing(percent: store.reportingPercent, size: 110),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${(store.reportingPercent * 100).toStringAsFixed(1)}%',
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text('Submitted: ${store.submittedCount}'),
                    Text('Outstanding: ${store.outstandingCount}'),
                    Text('Expected: ${store.expectedCount}'),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        const SectionLabel('POLLING-UNIT STATUS'),
        const SizedBox(height: 12),
        ...store.pollingUnits.map((pu) {
          final submitted = store.isSubmitted(pu.id);
          final officer = store.officerForPu(pu.id);
          final result = store.resultForPu(pu.id);
          return InkWell(
            onTap: () => widget.onOpenPu(pu.id),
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
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 16,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          officer == null
                              ? 'Officer: Not assigned'
                              : 'Officer: ${officer.fullName}',
                          style: const TextStyle(
                            color: AppColors.textMuted,
                            fontSize: 13,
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
      ],
    );
  }
}

class WardPollingUnitMonitoringPage extends StatelessWidget {
  const WardPollingUnitMonitoringPage({
    super.key,
    required this.pollingUnitId,
    required this.onOpenResult,
  });

  final String pollingUnitId;
  final ValueChanged<String> onOpenResult;

  @override
  Widget build(BuildContext context) {
    final store = WardSupervisorStore.instance;
    final pu = store.puById(pollingUnitId);
    if (pu == null || pu.wardId != WardSupervisorStore.assignedWardId) {
      return Scaffold(
        appBar: AppBar(title: const Text('Polling unit')),
        body: const Center(child: Text('Not found')),
      );
    }
    final result = store.resultForPu(pu.id);
    final officer = store.officerForPu(pu.id);
    final election = store.elections.firstOrNull;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(pu.name)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text(
            '${WardSupervisorStore.assignedStateName} / ${WardSupervisorStore.assignedLgaName} / ${WardSupervisorStore.assignedWardName} / ${pu.name}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          StatusIndicator(
            label: result == null ? 'Outstanding' : 'Submitted',
            tone: result == null ? StatusTone.warning : StatusTone.success,
          ),
          const SizedBox(height: 16),
          _info('Polling unit code', pu.code),
          _info('Election', election?.name ?? '—'),
          _info('Contest', election?.contests.firstOrNull ?? '—'),
          _info(
            'Assigned Polling Unit Officer',
            officer == null
                ? 'Not assigned'
                : '${officer.fullName} (${officer.id})',
          ),
          if (result != null) ...[
            _info('Submission time', formatWhen(result.submittedAt)),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => onOpenResult(result.id),
              child: const Text('View submitted result'),
            ),
          ] else
            const Text(
              'No qualifying submission has been recorded for this polling unit yet. Ward Supervisors monitor submissions but do not submit results on behalf of officers.',
              style: TextStyle(color: AppColors.textMuted),
            ),
        ],
      ),
    );
  }

  Widget _info(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
          ),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
