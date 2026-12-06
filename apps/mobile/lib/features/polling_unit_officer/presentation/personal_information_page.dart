import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_toast.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class PersonalInformationPage extends StatelessWidget {
  const PersonalInformationPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Personal Information')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          _row('Full name', PollingUnitOfficerStore.officerName),
          _row('Phone number', PollingUnitOfficerStore.officerPhone),
          _row('Email address', PollingUnitOfficerStore.officerEmail),
          _row('Officer ID', PollingUnitOfficerStore.officerUserId),
          _row('Role', 'Polling Unit Officer'),
          const SizedBox(height: 20),
          const LockedField(
            label: 'Editable fields',
            value:
                'Profile edits are controlled by your administrator. Contact them to update personal details.',
          ),
          const SizedBox(height: 16),
          TextButton(
            onPressed: () => showAppToast(
              context,
              message:
                  'Editable fields will appear here when the account API allows them.',
            ),
            child: const Text('Edit Allowed Information'),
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
          Text(
            label.toUpperCase(),
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
