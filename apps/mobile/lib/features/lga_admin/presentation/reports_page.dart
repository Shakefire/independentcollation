import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/lga_admin_store.dart';
import '../widgets/lga_admin_widgets.dart';

class LgaReportsPage extends StatefulWidget {
  const LgaReportsPage({super.key});

  @override
  State<LgaReportsPage> createState() => _LgaReportsPageState();
}

class _LgaReportsPageState extends State<LgaReportsPage> {
  String _report = 'Ward summary';
  late String _electionId = LgaAdminStore.instance.elections.first.id;
  late String _contest = LgaAdminStore.instance.elections.first.contests.first;
  String? _wardId;
  String? _puId;
  String _format = 'PDF';

  final _reports = const [
    ('Ward summary', 'Ward names, polling-unit totals and reporting percentages'),
    ('Party performance', 'Party vote totals by election and contest within the LGA'),
    ('Submission report', 'Submitted and outstanding polling units with ward breakdown'),
    ('Officer activity', 'Permitted operational activity for subordinate officers'),
  ];

  @override
  Widget build(BuildContext context) {
    final store = LgaAdminStore.instance;
    final election = store.elections.firstWhere((item) => item.id == _electionId);

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text('Reports', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(
          'Operational reports for ${LgaAdminStore.assignedLgaName} LGA.',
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
                  Text(item.$1, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                  const SizedBox(height: 4),
                  Text(item.$2, style: const TextStyle(color: AppColors.textMuted)),
                ],
              ),
            ),
          );
        }),
        const SizedBox(height: 12),
        const SectionLabel('FILTERS'),
        const SizedBox(height: 12),
        const LockedField(label: 'Region', value: LgaAdminStore.assignedRegionName),
        const SizedBox(height: 12),
        const LockedField(label: 'State', value: LgaAdminStore.assignedStateName),
        const SizedBox(height: 12),
        const LockedField(label: 'LGA', value: LgaAdminStore.assignedLgaName),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _electionId,
          decoration: const InputDecoration(labelText: 'Election'),
          items: store.elections
              .map((item) => DropdownMenuItem(value: item.id, child: Text(item.name)))
              .toList(),
          onChanged: (value) => setState(() {
            _electionId = value!;
            _contest = store.elections.firstWhere((item) => item.id == value).contests.first;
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
          value: _wardId,
          decoration: const InputDecoration(labelText: 'Ward'),
          items: [
            const DropdownMenuItem<String?>(value: null, child: Text('All wards')),
            ...store.wards.map(
              (ward) => DropdownMenuItem(value: ward.id, child: Text(ward.name)),
            ),
          ],
          onChanged: (value) => setState(() {
            _wardId = value;
            _puId = null;
          }),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String?>(
          value: _puId,
          decoration: const InputDecoration(labelText: 'Polling Unit'),
          items: [
            const DropdownMenuItem<String?>(value: null, child: Text('All polling units')),
            ...(_wardId == null ? store.pollingUnits : store.pusForWard(_wardId!)).map(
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

  Widget _previewForReport(LgaAdminStore store) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: switch (_report) {
        'Party performance' => Column(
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
        'Officer activity' => Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SectionLabel('OFFICER ACTIVITY PREVIEW'),
              const SizedBox(height: 8),
              ...store.activities.where((item) => item.kind == 'user').take(5).map(
                    (item) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text('${item.title} — ${item.detail}'),
                    ),
                  ),
            ],
          ),
        'Submission report' => Column(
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
              const SectionLabel('WARD SUMMARY PREVIEW'),
              const SizedBox(height: 8),
              ...store.wards.map((ward) {
                final reporting = store.wardReporting[ward.id]!;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    '${ward.name}: ${reporting.submitted}/${reporting.total} · ${(reporting.percent * 100).round()}%',
                  ),
                );
              }),
            ],
          ),
      },
    );
  }

  Map<String, int> _partyTotals(LgaAdminStore store) {
    final totals = <String, int>{};
    for (final result in store.results) {
      if (result.electionId != _electionId || result.contest != _contest) continue;
      final pu = store.puById(result.pollingUnitId);
      final ward = pu == null ? null : store.wardById(pu.wardId);
      if (_wardId != null && ward?.id != _wardId) continue;
      if (_puId != null && result.pollingUnitId != _puId) continue;
      for (final vote in result.partyVotes) {
        totals[vote.partyName] = (totals[vote.partyName] ?? 0) + vote.votes;
      }
    }
    return totals;
  }
}
