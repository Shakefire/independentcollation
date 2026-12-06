import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/status_indicator.dart';
import '../../data/state_admin_store.dart';
import '../../models/state_admin_models.dart';
import '../../widgets/state_admin_widgets.dart';

class MonitoringPage extends StatefulWidget {
  const MonitoringPage({
    super.key,
    required this.onOpenLga,
  });

  final ValueChanged<String> onOpenLga;

  @override
  State<MonitoringPage> createState() => _MonitoringPageState();
}

class _MonitoringPageState extends State<MonitoringPage> {
  late String _electionId = StateAdminStore.instance.elections.first.id;

  @override
  Widget build(BuildContext context) {
    final store = StateAdminStore.instance;
    final election = store.elections.firstWhere((item) => item.id == _electionId);

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text('Election Monitoring', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(
          'Monitor reporting activity across ${StateAdminStore.assignedStateName}.',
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
          onChanged: (value) => setState(() => _electionId = value!),
        ),
        const SizedBox(height: 8),
        Text('Election status: ${election.status}', style: const TextStyle(color: AppColors.textMuted)),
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
        const SectionLabel('LGA REPORTING PROGRESS'),
        const SizedBox(height: 12),
        ...store.lgas.map((lga) {
          final reporting = store.lgaReporting[lga.id]!;
          return InkWell(
            onTap: () => widget.onOpenLga(lga.id),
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
                        Text(lga.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                        const SizedBox(height: 4),
                        Text(
                          '${reporting.submitted} submitted · ${reporting.outstanding} outstanding',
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

class LgaMonitoringPage extends StatelessWidget {
  const LgaMonitoringPage({
    super.key,
    required this.lgaId,
    required this.onOpenWard,
    required this.onOpenResult,
  });

  final String lgaId;
  final ValueChanged<String> onOpenWard;
  final ValueChanged<String> onOpenResult;

  @override
  Widget build(BuildContext context) {
    final store = StateAdminStore.instance;
    final lga = store.lgaById(lgaId);
    if (lga == null) {
      return Scaffold(appBar: AppBar(title: const Text('LGA')), body: const Center(child: Text('Not found')));
    }
    final reporting = store.lgaReporting[lgaId]!;
    final wards = store.wardsForLga(lgaId);
    final officers = store.users.where((user) => user.lgaId == lgaId).toList();
    final recent = store.results
        .where((item) => store.pusForLga(lgaId).any((pu) => pu.id == item.pollingUnitId))
        .toList();

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text('${lga.name} LGA')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text('${StateAdminStore.assignedStateName} / ${lga.name}', style: const TextStyle(color: AppColors.textMuted)),
          const SizedBox(height: 16),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.5,
            children: [
              MetricTile(label: 'Wards', value: '${wards.length}'),
              MetricTile(label: 'Polling units', value: '${reporting.total}'),
              MetricTile(label: 'Submitted', value: '${reporting.submitted}'),
              MetricTile(label: 'Outstanding', value: '${reporting.outstanding}'),
            ],
          ),
          const SizedBox(height: 16),
          ProgressRing(percent: reporting.percent),
          const SizedBox(height: 20),
          const SectionLabel('WARD PERFORMANCE'),
          const SizedBox(height: 12),
          ...wards.map((ward) {
            final pus = store.pusForWard(ward.id);
            final submitted = pus.where((pu) => store.isSubmitted(pu.id)).length;
            return ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(ward.name, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text('$submitted of ${pus.length} submitted'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => onOpenWard(ward.id),
            );
          }),
          const SizedBox(height: 12),
          const SectionLabel('RECENT SUBMISSIONS'),
          const SizedBox(height: 8),
          if (recent.isEmpty)
            const Text('No submissions yet for this LGA.', style: TextStyle(color: AppColors.textMuted))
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
          const SizedBox(height: 12),
          const SectionLabel('ASSIGNED OFFICERS'),
          const SizedBox(height: 8),
          ...officers.map(
            (user) => ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(user.fullName),
              subtitle: Text('${user.role.label} · ${user.id}'),
            ),
          ),
        ],
      ),
    );
  }
}

class WardMonitoringPage extends StatelessWidget {
  const WardMonitoringPage({
    super.key,
    required this.wardId,
    required this.onOpenPu,
  });

  final String wardId;
  final ValueChanged<String> onOpenPu;

  @override
  Widget build(BuildContext context) {
    final store = StateAdminStore.instance;
    final ward = store.wardById(wardId);
    if (ward == null) {
      return Scaffold(appBar: AppBar(title: const Text('Ward')), body: const Center(child: Text('Not found')));
    }
    final lga = store.lgaById(ward.lgaId);
    final pus = store.pusForWard(wardId);
    final submitted = pus.where((pu) => store.isSubmitted(pu.id)).length;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(ward.name)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text(
            '${StateAdminStore.assignedStateName} / ${lga?.name ?? 'LGA'} / ${ward.name}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          MetricTile(label: 'Polling units', value: '${pus.length}'),
          const SizedBox(height: 10),
          MetricTile(label: 'Submitted', value: '$submitted'),
          const SizedBox(height: 10),
          MetricTile(label: 'Outstanding', value: '${pus.length - submitted}'),
          const SizedBox(height: 16),
          ProgressRing(percent: pus.isEmpty ? 0 : submitted / pus.length),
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
        ],
      ),
    );
  }
}

class PollingUnitMonitoringPage extends StatelessWidget {
  const PollingUnitMonitoringPage({
    super.key,
    required this.pollingUnitId,
    required this.onOpenResult,
  });

  final String pollingUnitId;
  final ValueChanged<String> onOpenResult;

  @override
  Widget build(BuildContext context) {
    final store = StateAdminStore.instance;
    final pu = store.puById(pollingUnitId);
    if (pu == null) {
      return Scaffold(appBar: AppBar(title: const Text('Polling unit')), body: const Center(child: Text('Not found')));
    }
    final ward = store.wardById(pu.wardId);
    final lga = ward == null ? null : store.lgaById(ward.lgaId);
    final result = store.results.where((item) => item.pollingUnitId == pu.id).firstOrNull;
    final officer = store.users.where((user) => user.pollingUnitId == pu.id).firstOrNull;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: Text(pu.name)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text(
            '${StateAdminStore.assignedStateName} / ${lga?.name ?? ''} / ${ward?.name ?? ''} / ${pu.name}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          StatusIndicator(
            label: result == null ? 'Outstanding' : 'Submitted',
            tone: result == null ? StatusTone.warning : StatusTone.success,
          ),
          const SizedBox(height: 16),
          _info('Polling unit code', pu.code),
          _info('Officer', officer == null ? 'Not assigned' : '${officer.fullName} (${officer.id})'),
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
