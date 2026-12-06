import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class SelectElectionPage extends StatelessWidget {
  const SelectElectionPage({super.key});

  @override
  Widget build(BuildContext context) {
    final elections = PollingUnitOfficerStore.instance.elections;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('New Submission')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          const SectionLabel('SELECT ELECTION'),
          const SizedBox(height: 8),
          const Text(
            'Choose an available election.',
            style: TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          ...elections.map((election) {
            final available = election.isAvailable;
            return Container(
              margin: const EdgeInsets.only(bottom: 12),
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
                  const SizedBox(height: 6),
                  Text(
                    election.contests.join(', '),
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Status: ${election.status.toUpperCase()}',
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: available
                          ? AppColors.success
                          : AppColors.textMuted,
                    ),
                  ),
                  const SizedBox(height: 14),
                  AppButton(
                    label: available ? 'Select Election' : 'Unavailable',
                    variant: available
                        ? AppButtonVariant.primary
                        : AppButtonVariant.secondary,
                    onPressed: available
                        ? () => Navigator.of(context).pop(election.id)
                        : null,
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }
}
