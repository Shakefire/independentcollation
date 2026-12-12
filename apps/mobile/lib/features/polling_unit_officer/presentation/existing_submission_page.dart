import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'submission_detail_page.dart';

class ExistingSubmissionPage extends StatelessWidget {
  const ExistingSubmissionPage({super.key, required this.draftId});

  final String draftId;

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final draft = store.draftById(draftId);
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Submission Status')),
        body: const Center(child: Text('Submission not found.')),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Submission Status')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
        children: [
          const Text(
            'A result submission already exists for this contest.',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 16),
          _row(
            'Status',
            draft.status
                .displayLabel(online: PollingUnitOfficerStore.instance.isOnline)
                .toUpperCase(),
          ),
          _row('Reference', draft.submissionReference ?? '—'),
          _row(
            'Submitted',
            draft.serverSubmittedAt == null
                ? '—'
                : formatWhen(draft.serverSubmittedAt!),
          ),
          const SizedBox(height: 12),
          const Text(
            'This result has been received successfully and can no longer be edited from this account.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
          const SizedBox(height: 24),
          AppButton(
            label: 'View Submission',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => SubmissionDetailPage(draftId: draftId),
                ),
              );
            },
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Back',
            variant: AppButtonVariant.secondary,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: AppColors.textMuted)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
