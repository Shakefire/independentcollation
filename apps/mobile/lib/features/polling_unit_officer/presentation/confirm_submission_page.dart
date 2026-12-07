import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class ConfirmSubmissionPage extends StatelessWidget {
  const ConfirmSubmissionPage({super.key, required this.draftId});

  final String draftId;

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final draft = store.draftById(draftId);
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Confirm Submission')),
        body: const Center(child: Text('Draft not found.')),
      );
    }
    final election = store.electionById(draft.electionId);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Confirm Submission')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
        children: [
          const Text(
            'You are about to submit the election results and supporting evidence for your assigned polling unit.',
            style: TextStyle(fontSize: 16, height: 1.45),
          ),
          const SizedBox(height: 12),
          const Text(
            'Confirm that the figures entered match the completed EC8A form.',
            style: TextStyle(color: AppColors.textMuted, height: 1.45),
          ),
          const SizedBox(height: 24),
          const SectionLabel('SUBMISSION SUMMARY'),
          const SizedBox(height: 12),
          _row('Election', election?.name ?? draft.electionId),
          _row('Contest', draft.contest),
          _row(
            'Polling Unit',
            '${PollingUnitOfficerStore.instance.assignedPollingUnitCode} — ${PollingUnitOfficerStore.instance.assignedPollingUnitName}',
          ),
          _row(
            'EC8A Image',
            draft.ec8aImage == null ? 'Missing' : 'Attached',
          ),
          _row(
            'Declaration Video',
            draft.declarationVideo == null ? 'Missing' : 'Attached',
          ),
          _row(
            'Supporting Documents',
            '${draft.supportingDocuments.length}',
          ),
          const SizedBox(height: 28),
          AppButton(
            label: 'Confirm and Submit',
            onPressed: () => Navigator.of(context).pop(true),
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Go Back',
            variant: AppButtonVariant.secondary,
            onPressed: () => Navigator.of(context).pop(false),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(label, style: const TextStyle(color: AppColors.textMuted)),
          ),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}
