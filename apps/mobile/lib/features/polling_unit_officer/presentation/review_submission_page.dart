import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class ReviewSubmissionPage extends StatelessWidget {
  const ReviewSubmissionPage({super.key, required this.draftId});

  final String draftId;

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final draft = store.draftById(draftId);
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Review Submission')),
        body: const Center(child: Text('Draft not found.')),
      );
    }
    final election = store.electionById(draft.electionId);
    final parties = store.partiesForContest(draft.contest);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Review Submission')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          const SectionLabel('ELECTION DETAILS'),
          const SizedBox(height: 8),
          _row('Election', election?.name ?? draft.electionId),
          _row('Contest', draft.contest),
          _row(
            'Polling Unit',
            '${PollingUnitOfficerStore.assignedPollingUnitCode} · ${PollingUnitOfficerStore.assignedPollingUnitName}',
          ),
          const SizedBox(height: 16),
          const SectionLabel('ENTERED RESULTS'),
          const SizedBox(height: 8),
          ...parties.map(
            (party) => _row(party.name, '${draft.partyVotes[party.id] ?? 0}'),
          ),
          _row('Total Valid Votes', '${draft.totalValidVotes}'),
          const SizedBox(height: 16),
          const SectionLabel('VOTER & BALLOT FIGURES'),
          const SizedBox(height: 8),
          _row('Registered Voters', '${draft.registeredVoters ?? '—'}'),
          _row('Accredited Voters', '${draft.accreditedVoters ?? '—'}'),
          _row('Ballot Papers Issued', '${draft.ballotPapersIssued ?? '—'}'),
          _row('Unused Ballot Papers', '${draft.unusedBallotPapers ?? '—'}'),
          _row('Spoilt Ballot Papers', '${draft.spoiltBallotPapers ?? '—'}'),
          _row('Rejected Ballots', '${draft.rejectedBallots ?? '—'}'),
          const SizedBox(height: 16),
          const SectionLabel('SUBMISSION EVIDENCE'),
          const SizedBox(height: 8),
          _row(
            'EC8A Image',
            draft.ec8aImage == null ? 'Not attached' : 'Attached',
          ),
          _row(
            'Declaration Video',
            draft.declarationVideo == null ? 'Not attached' : 'Attached',
          ),
          _row(
            'Supporting Documents',
            '${draft.supportingDocuments.length} file${draft.supportingDocuments.length == 1 ? '' : 's'}',
          ),
          const SizedBox(height: 24),
          AppButton(
            label: 'Edit Results',
            variant: AppButtonVariant.secondary,
            onPressed: () => Navigator.of(
              context,
            ).pop({'action': 'editResults', 'draftId': draft.id}),
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Edit Evidence',
            variant: AppButtonVariant.secondary,
            onPressed: () => Navigator.of(
              context,
            ).pop({'action': 'editEvidence', 'draftId': draft.id}),
          ),
          const SizedBox(height: 16),
          AppButton(
            label: 'Continue to Confirmation',
            onPressed: () => Navigator.of(
              context,
            ).pop({'action': 'confirm', 'draftId': draft.id}),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 150,
            child: Text(
              label,
              style: const TextStyle(color: AppColors.textMuted),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
