import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/status_indicator.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../data/evidence_picker.dart';
import '../models/polling_unit_officer_models.dart';

class SubmissionDetailPage extends StatelessWidget {
  const SubmissionDetailPage({super.key, required this.draftId});

  final String draftId;

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final draft = store.draftById(draftId);
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Submission details')),
        body: const Center(child: Text('Not found.')),
      );
    }
    final election = store.electionById(draft.electionId);
    final parties = store.partiesForContest(draft.contest);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Submission details')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          StatusIndicator(
            label: draft.status.displayLabel(
              online: PollingUnitOfficerStore.instance.isOnline,
            ),
          ),
          const SizedBox(height: 16),
          const SectionLabel('REFERENCE'),
          const SizedBox(height: 8),
          _row(
            'Reference',
            draft.submissionReference ?? 'Not available until server confirms',
          ),
          const SizedBox(height: 16),
          const SectionLabel('ELECTION INFORMATION'),
          const SizedBox(height: 8),
          _row('Election', election?.name ?? draft.electionId),
          _row('Contest', draft.contest),
          const SizedBox(height: 16),
          const SectionLabel('POLLING UNIT'),
          const SizedBox(height: 8),
          _row(
            'Polling Unit',
            '${PollingUnitOfficerStore.instance.assignedPollingUnitCode} — ${PollingUnitOfficerStore.instance.assignedPollingUnitName}',
          ),
          _row('Ward', PollingUnitOfficerStore.instance.assignedWardName),
          _row('LGA', PollingUnitOfficerStore.instance.assignedLgaName),
          _row('State', PollingUnitOfficerStore.instance.assignedStateName),
          const SizedBox(height: 16),
          const SectionLabel('SUBMISSION INFORMATION'),
          const SizedBox(height: 8),
          _row(
            'Submitted',
            draft.serverSubmittedAt == null
                ? 'Not confirmed by server'
                : formatWhen(draft.serverSubmittedAt!),
          ),
          _row(
            'Received',
            draft.serverSubmittedAt == null
                ? 'Awaiting server confirmation'
                : formatWhen(draft.serverSubmittedAt!),
          ),
          const SizedBox(height: 16),
          const SectionLabel('RESULT SUMMARY'),
          const SizedBox(height: 8),
          _row('Registered Voters', '${draft.registeredVoters ?? '—'}'),
          _row('Accredited Voters', '${draft.accreditedVoters ?? '—'}'),
          _row('Total Valid Votes', '${draft.totalValidVotes}'),
          _row('Rejected Ballots', '${draft.rejectedBallots ?? '—'}'),
          const SizedBox(height: 16),
          const SectionLabel('PARTY RESULTS'),
          const SizedBox(height: 8),
          ...parties.map(
            (party) => _row(
              party.name,
              draft.partyVotes.containsKey(party.id)
                  ? '${draft.partyVotes[party.id]}'
                  : '—',
            ),
          ),
          const SizedBox(height: 16),
          const SectionLabel('EVIDENCE'),
          const SizedBox(height: 8),
          _evidenceLine('EC8A Image', draft.ec8aImage),
          _evidenceLine('Declaration Video', draft.declarationVideo),
          if (draft.supportingDocuments.isEmpty)
            _row('Supporting Documents', 'None attached')
          else
            ...draft.supportingDocuments.map(
              (doc) => _evidenceLine('Document', doc),
            ),
          if (draft.status == OfficerSubmissionStatus.submitted) ...[
            const SizedBox(height: 16),
            const Text(
              'This confirmed submission cannot be edited or deleted from this account.',
              style: TextStyle(color: AppColors.textMuted, height: 1.45),
            ),
          ],
          if (draft.lastError != null) ...[
            const SizedBox(height: 16),
            Text(
              draft.lastError!,
              style: const TextStyle(color: AppColors.textMuted),
            ),
          ],
        ],
      ),
    );
  }

  Widget _evidenceLine(String label, EvidenceFile? file) {
    if (file == null) {
      return _row(label, 'Not attached');
    }
    return _row(
      label,
      '${file.fileName} · ${formatFileSize(file.byteSize)} · ${file.uploadState.label}',
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
          ),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
