import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/ward_supervisor_store.dart';
import '../widgets/ward_supervisor_widgets.dart';

class WardReportsPage extends StatefulWidget {
  const WardReportsPage({super.key});

  @override
  State<WardReportsPage> createState() => _WardReportsPageState();
}

class _WardReportsPageState extends State<WardReportsPage> {
  String _report = 'Polling Unit Summary';
  late String _electionId = WardSupervisorStore.instance.elections.first.id;
  late String _contest =
      WardSupervisorStore.instance.elections.first.contests.first;
  String? _puId;
  String _format = 'PDF';

  final _reports = const [
    ('Polling Unit Summary', 'Reporting progress across polling units'),
    ('Party Performance', 'Party vote totals by election and contest'),
    ('Submission Report', 'Submitted and outstanding polling units'),
    ('Officer Activity', 'Activity of assigned Polling Unit Officers'),
  ];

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
          'Reports',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          'Operational reports for ${WardSupervisorStore.assignedWardName} Ward.',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 20),
        const SectionLabel('AVAILABLE REPORTS'),
        const SizedBox(height: 12),
        ..._reports.map((item) {
          final selected = _report == item.$1;
          return InkWell(
            onTap: () => setState(() => _report = item.$1),
            borderRadius: BorderRadius.circular(12),
            child: Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                border: Border.all(
                  color: selected ? AppColors.primary : AppColors.border,
                  width: selected ? 1.5 : 1,
                ),
                color: selected ? AppColors.primarySoft : AppColors.background,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.$1,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    item.$2,
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                ],
              ),
            ),
          );
        }),
        const SizedBox(height: 12),
        const SectionLabel('FILTERS'),
        const SizedBox(height: 12),
        LockedField(
          label: 'Ward',
          value: '${WardSupervisorStore.assignedWardName} Ward',
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _electionId,
          decoration: const InputDecoration(labelText: 'Election'),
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
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _contest,
          decoration: const InputDecoration(labelText: 'Contest'),
          items: election.contests
              .map((item) => DropdownMenuItem(value: item, child: Text(item)))
              .toList(),
          onChanged: (value) => setState(() => _contest = value!),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String?>(
          value: _puId,
          decoration: const InputDecoration(labelText: 'Polling Unit'),
          items: [
            const DropdownMenuItem<String?>(
              value: null,
              child: Text('All polling units'),
            ),
            ...store.pollingUnits.map(
              (pu) => DropdownMenuItem(value: pu.id, child: Text(pu.name)),
            ),
          ],
          onChanged: (value) => setState(() => _puId = value),
        ),
        const SizedBox(height: 20),
        _previewForReport(store),
        const SizedBox(height: 20),
        const SectionLabel('EXPORT FORMAT'),
        const SizedBox(height: 12),
        FilterChipBar(
          options: const ['PDF', 'Excel', 'CSV'],
          selected: _format,
          onSelected: (value) => setState(() => _format = value),
        ),
        const SizedBox(height: 20),
        AppButton(
          label: 'Export unavailable',
          onPressed: null,
        ),
        const SizedBox(height: 12),
        const Text(
          'Collation and report export APIs are not available. No file can be generated from this screen.',
          style: TextStyle(fontSize: 13, color: AppColors.textMuted),
        ),
      ],
    );
  }

  Widget _previewForReport(WardSupervisorStore store) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: switch (_report) {
        'Party Performance' => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionLabel('PARTY PERFORMANCE PREVIEW'),
            const SizedBox(height: 8),
            ..._partyTotals(store).entries.map(
              (entry) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  children: [
                    Expanded(child: Text(entry.key)),
                    Text(
                      '${entry.value}',
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
        'Officer Activity' => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionLabel('OFFICER ACTIVITY PREVIEW'),
            const SizedBox(height: 8),
            ...store.activities
                .where((item) => item.kind == 'user')
                .take(5)
                .map(
                  (item) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text('${item.title} — ${item.detail}'),
                  ),
                ),
          ],
        ),
        'Submission Report' => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionLabel('SUBMISSION REPORT PREVIEW'),
            const SizedBox(height: 8),
            Text('Expected: ${store.expectedCount}'),
            Text('Submitted: ${store.submittedCount}'),
            Text('Outstanding: ${store.outstandingCount}'),
          ],
        ),
        _ => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionLabel('POLLING UNIT SUMMARY PREVIEW'),
            const SizedBox(height: 8),
            ...store.pollingUnits.map((pu) {
              final submitted = store.isSubmitted(pu.id);
              return Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(
                  '${pu.name}: ${submitted ? 'Submitted' : 'Outstanding'}',
                ),
              );
            }),
          ],
        ),
      },
    );
  }

  Map<String, int> _partyTotals(WardSupervisorStore store) {
    final totals = <String, int>{};
    for (final result in store.results) {
      if (result.electionId != _electionId || result.contest != _contest)
        continue;
      if (_puId != null && result.pollingUnitId != _puId) continue;
      for (final vote in result.partyVotes) {
        totals[vote.partyName] = (totals[vote.partyName] ?? 0) + vote.votes;
      }
    }
    return totals;
  }
}
