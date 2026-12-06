import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/status_indicator.dart';
import '../../../state_admin/models/state_admin_models.dart';
import '../../data/lga_admin_store.dart';
import '../../widgets/lga_admin_widgets.dart';

class LgaMonitoringPage extends StatefulWidget {
  const LgaMonitoringPage({
    super.key,
    required this.onOpenWard,
    this.electionId,
    this.contest,
    this.onSelectionChanged,
  });

  final void Function(String wardId, String electionId, String contest) onOpenWard;
  final String? electionId;
  final String? contest;
  final void Function(String electionId, String contest)? onSelectionChanged;

  @override
  State<LgaMonitoringPage> createState() => _LgaMonitoringPageState();
}

class _LgaMonitoringPageState extends State<LgaMonitoringPage> {
  late String _electionId =
      widget.electionId ?? LgaAdminStore.instance.elections.first.id;
  late String _contest =
      widget.contest ?? LgaAdminStore.instance.elections.first.contests.first;

  void _updateSelection({String? electionId, String? contest}) {
    setState(() {
      if (electionId != null) _electionId = electionId;
      if (contest != null) _contest = contest;
    });
    widget.onSelectionChanged?.call(_electionId, _contest);
  }

  @override
  Widget build(BuildContext context) {
    final store = LgaAdminStore.instance;
    final election = store.elections.firstWhere((item) => item.id == _electionId);

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text(
          'Election Monitoring',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          'Monitor election reporting across ${LgaAdminStore.assignedLgaName} LGA.',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        const SectionLabel('SELECT ELECTION'),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          value: _electionId,
          items: store.elections
              .map((item) => DropdownMenuItem(value: item.id, child: Text(item.name)))
              .toList(),
          onChanged: (value) {
            final next = value!;
            final nextContest =
                store.elections.firstWhere((item) => item.id == next).contests.first;
            _updateSelection(electionId: next, contest: nextContest);
          },
        ),
        const SizedBox(height: 8),
        Text(
          '${election.typeLabel} · ${election.dateLabel} · Status: ${election.status}',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        Text(
          'Contests: ${election.contests.join(', ')}',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _contest,
          decoration: const InputDecoration(labelText: 'Contest'),
          items: election.contests
              .map((item) => DropdownMenuItem(value: item, child: Text(item)))
              .toList(),
          onChanged: (value) => _updateSelection(contest: value!),
        ),
        const SizedBox(height: 20),
        const SectionLabel('LGA REPORTING PROGRESS'),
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
                      style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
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
        const SectionLabel('WARD PERFORMANCE'),
        const SizedBox(height: 12),
        ...store.wards.map((ward) {
          final reporting = store.wardReporting[ward.id]!;
          return InkWell(
            onTap: () => widget.onOpenWard(ward.id, _electionId, _contest),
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
                          ward.name,
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Code ${ward.code} · ${reporting.submitted}/${reporting.total} submitted · ${reporting.outstanding} outstanding',
                          style: const TextStyle(color: AppColors.textMuted, fontSize: 13),
                        ),
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(999),
                          child: LinearProgressIndicator(
                            value: reporting.percent,
                            minHeight: 8,
                            backgroundColor: AppColors.border,
                            color: AppColors.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    '${(reporting.percent * 100).round()}%',
                    style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primary),
                  ),
                ],
              ),
            ),
          );
        }),
      ],
    );
  }
}

extension on StateElection {
  String get typeLabel => name.toLowerCase().contains('governor')
      ? 'Governorship'
      : name.toLowerCase().contains('general')
          ? 'General'
          : 'Election';
}

class LgaWardMonitoringPage extends StatelessWidget {
  const LgaWardMonitoringPage({
    super.key,
    required this.wardId,
    required this.electionId,
    required this.contest,
    required this.onOpenPu,
    required this.onOpenResult,
  });

  final String wardId;
  final String electionId;
  final String contest;
  final ValueChanged<String> onOpenPu;
  final ValueChanged<String> onOpenResult;

  @override
  Widget build(BuildContext context) {
    final store = LgaAdminStore.instance;
    final ward = store.wardById(wardId);
    if (ward == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Ward')),
        body: const Center(child: Text('Not found')),
      );
    }
    final reporting = store.wardReporting[wardId];
    final pus = store.pusForWard(wardId);
    final supervisor = store.users
        .where(
          (user) =>
              user.role == SubordinateRole.wardSupervisor && user.wardId == wardId,
        )
        .firstOrNull;
    final recent = store.results
        .where(
          (item) =>
              item.electionId == electionId &&
              item.contest == contest &&
              pus.any((pu) => pu.id == item.pollingUnitId),
        )
        .toList();

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(ward.name)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text(
            '${LgaAdminStore.assignedStateName} / ${LgaAdminStore.assignedLgaName} / ${ward.name}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 4),
          Text('Ward code ${ward.code}', style: const TextStyle(color: AppColors.textMuted)),
          const SizedBox(height: 16),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.5,
            children: [
              MetricTile(label: 'Polling units', value: '${reporting?.total ?? pus.length}'),
              MetricTile(label: 'Submitted', value: '${reporting?.submitted ?? 0}'),
              MetricTile(label: 'Outstanding', value: '${reporting?.outstanding ?? 0}'),
              MetricTile(
                label: 'Progress',
                value: '${((reporting?.percent ?? 0) * 100).round()}%',
              ),
            ],
          ),
          const SizedBox(height: 16),
          ProgressRing(percent: reporting?.percent ?? 0),
          const SizedBox(height: 20),
          const SectionLabel('ASSIGNED WARD SUPERVISOR'),
          const SizedBox(height: 8),
          Text(
            supervisor == null
                ? 'No Ward Supervisor assigned.'
                : '${supervisor.fullName} · ${supervisor.id}',
            style: TextStyle(
              color: supervisor == null ? AppColors.textMuted : AppColors.text,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 20),
          const SectionLabel('POLLING UNITS'),
          const SizedBox(height: 8),
          ...pus.map((pu) {
            final submittedPu = store.isSubmitted(pu.id);
            return ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(pu.name, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(pu.code),
              trailing: StatusIndicator(
                label: submittedPu ? 'Submitted' : 'Outstanding',
                tone: submittedPu ? StatusTone.success : StatusTone.warning,
              ),
              onTap: () => onOpenPu(pu.id),
            );
          }),
          const SizedBox(height: 12),
          const SectionLabel('RECENT SUBMISSIONS'),
          const SizedBox(height: 8),
          if (recent.isEmpty)
            const Text(
              'No submissions yet for this ward.',
              style: TextStyle(color: AppColors.textMuted),
            )
          else
            ...recent.map(
              (item) => ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(item.id),
                subtitle: Text(formatWhen(item.submittedAt)),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => onOpenResult(item.id),
              ),
            ),
        ],
      ),
    );
  }
}

class LgaPollingUnitMonitoringPage extends StatelessWidget {
  const LgaPollingUnitMonitoringPage({
    super.key,
    required this.pollingUnitId,
    required this.onOpenResult,
  });

  final String pollingUnitId;
  final ValueChanged<String> onOpenResult;

  @override
  Widget build(BuildContext context) {
    final store = LgaAdminStore.instance;
    final pu = store.puById(pollingUnitId);
    if (pu == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Polling unit')),
        body: const Center(child: Text('Not found')),
      );
    }
    final ward = store.wardById(pu.wardId);
    final result = store.results.where((item) => item.pollingUnitId == pu.id).firstOrNull;
    final officer = store.users.where((user) => user.pollingUnitId == pu.id).firstOrNull;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(pu.name)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text(
            '${LgaAdminStore.assignedStateName} / ${LgaAdminStore.assignedLgaName} / ${ward?.name ?? ''} / ${pu.name}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          StatusIndicator(
            label: result == null ? 'Outstanding' : 'Submitted',
            tone: result == null ? StatusTone.warning : StatusTone.success,
          ),
          const SizedBox(height: 16),
          _info('Polling unit code', pu.code),
          _info('Assigned ward', ward?.name ?? '—'),
          _info(
            'Assigned Polling Unit Officer',
            officer == null ? 'Not assigned' : '${officer.fullName} (${officer.id})',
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
              'No qualifying submission has been recorded for this polling unit yet.',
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
          Text(label, style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
