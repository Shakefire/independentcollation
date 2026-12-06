import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

/// Screen 21 — dedicated offline mode summary.
class OfflineModePage extends StatelessWidget {
  const OfflineModePage({
    super.key,
    required this.onViewPendingWork,
    required this.onReturnDashboard,
  });

  final VoidCallback onViewPendingWork;
  final VoidCallback onReturnDashboard;

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final awaitingUpload =
        store.pendingSyncItems.fold<int>(0, (sum, draft) {
          var count = 0;
          if (draft.ec8aImage != null) count++;
          if (draft.declarationVideo != null) count++;
          count += draft.supportingDocuments.length;
          return sum + count;
        });

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Offline Mode')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
        children: [
          const Icon(Icons.wifi_off_outlined, size: 40, color: AppColors.textMuted),
          const SizedBox(height: 16),
          const Text(
            'You are currently offline.',
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          const Text(
            'You can continue working with your saved drafts.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
          const SizedBox(height: 24),
          const SectionLabel('LOCAL DATA'),
          const SizedBox(height: 12),
          _row('Saved drafts', store.draftCount),
          _row('Pending submissions', store.pendingSyncCount),
          _row('Files awaiting upload', awaitingUpload),
          const SizedBox(height: 20),
          const Text(
            'Your work is saved on this device. It will synchronize when an internet connection is available.',
            style: TextStyle(height: 1.45, color: AppColors.textMuted),
          ),
          const SizedBox(height: 28),
          AppButton(
            label: 'View Pending Work',
            onPressed: () {
              Navigator.of(context).pop();
              onViewPendingWork();
            },
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Return to Dashboard',
            variant: AppButtonVariant.secondary,
            onPressed: () {
              Navigator.of(context).pop();
              onReturnDashboard();
            },
          ),
        ],
      ),
    );
  }

  Widget _row(String label, int value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Expanded(child: Text(label)),
          Text('$value', style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
