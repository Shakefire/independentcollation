import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../shared/models/auth_session.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';

class AssignedPollingUnitPage extends StatelessWidget {
  const AssignedPollingUnitPage({super.key, required this.user});

  final AuthUser user;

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
          _row('State', user.assignedStateName),
          _row('LGA / Area Council', user.assignedLgaName),
          _row('Ward', user.assignedWardName),
          _row('Polling Unit', user.assignedPollingUnitName),
          if (user.assignedPollingUnitId != null) ...[
            const SizedBox(height: 8),
            _row('Polling unit ID', user.assignedPollingUnitId),
          ],
          const SizedBox(height: 20),
          const Text(
            'Your assignment is managed by an authorised administrator. You cannot change your assigned polling unit from this page.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String? value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: AppColors.textMuted)),
          Text(
            (value == null || value.isEmpty) ? '—' : value,
            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
          ),
        ],
      ),
    );
  }
}
