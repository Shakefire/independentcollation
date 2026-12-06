import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/state_admin_store.dart';
import '../widgets/state_admin_widgets.dart';

class ReportsPage extends StatefulWidget {
  const ReportsPage({super.key});

  @override
  State<ReportsPage> createState() => _ReportsPageState();
}

class _ReportsPageState extends State<ReportsPage> {
  String _report = 'Geographical summary';
  late String _electionId = StateAdminStore.instance.elections.first.id;
  String? _lgaId;
  String _format = 'PDF';

  final _reports = const [
    ('Geographical summary', 'Results and reporting by LGA, ward and polling unit'),
    ('Party performance', 'Party vote totals by election and contest'),
    ('Submission report', 'Submitted and outstanding polling units'),
    ('User activity report', 'Account and officer activity within the state'),
  ];

  @override
  Widget build(BuildContext context) {
    final store = StateAdminStore.instance;

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text('Reports', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(
          'Operational reports for ${StateAdminStore.assignedStateName}.',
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
        const LockedField(label: 'State', value: StateAdminStore.assignedStateName),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _electionId,
          decoration: const InputDecoration(labelText: 'Election'),
          items: store.elections
              .map((item) => DropdownMenuItem(value: item.id, child: Text(item.name)))
              .toList(),
          onChanged: (value) => setState(() => _electionId = value!),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String?>(
          value: _lgaId,
          decoration: const InputDecoration(labelText: 'LGA'),
          items: [
            const DropdownMenuItem<String?>(value: null, child: Text('All LGAs')),
            ...store.lgas.map((lga) => DropdownMenuItem(value: lga.id, child: Text(lga.name))),
          ],
          onChanged: (value) => setState(() => _lgaId = value),
        ),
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
}
