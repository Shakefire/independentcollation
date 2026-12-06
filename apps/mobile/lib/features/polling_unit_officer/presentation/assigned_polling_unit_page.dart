import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class AssignedPollingUnitPage extends StatelessWidget {
  const AssignedPollingUnitPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Assigned Polling Unit')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          const SectionLabel('YOUR JURISDICTION'),
          const SizedBox(height: 16),
          _row('State', PollingUnitOfficerStore.assignedStateName),
          _row('LGA', PollingUnitOfficerStore.assignedLgaName),
          _row('Ward', PollingUnitOfficerStore.assignedWardName),
          _row(
            'Polling Unit',
            '${PollingUnitOfficerStore.assignedPollingUnitCode} — ${PollingUnitOfficerStore.assignedPollingUnitName}',
          ),
          const SizedBox(height: 20),
          const Text(
            'Your assignment is managed by an authorised administrator. You cannot change your assigned polling unit from this page.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: AppColors.textMuted)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
        ],
      ),
    );
  }
}
