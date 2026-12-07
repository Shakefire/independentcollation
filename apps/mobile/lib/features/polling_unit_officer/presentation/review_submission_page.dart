import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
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
    final parties = store.partiesForContest(
      draft.contest,
      contestId: draft.contestId,
    );
    final evidenceReady = draft.hasRequiredEvidence;
    final canConfirm = draft.hasResultsEntered && evidenceReady;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Review Submission')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          _card(
            title: 'Submission identity',
            child: Column(
              children: [
                _row('Election', election?.name ?? draft.electionName ?? draft.electionId),
                _row('Contest', draft.contest),
                _row('State', store.assignedStateName),
                _row('LGA', store.assignedLgaName),
                _row('Ward', store.assignedWardName),
                _row('Polling unit', store.assignedPollingUnitName),
                _row('Officer', store.officerName),
                _row('User ID', store.officerUserId),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _card(
            title: 'Voter information',
            child: Column(
              children: [
                _row('Registered voters', '${draft.registeredVoters ?? '—'}'),
                _row('Accredited voters', '${draft.accreditedVoters ?? '—'}'),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _card(
            title: 'Ballot-paper summary',
            child: Column(
              children: [
                _row('Ballot papers issued', '${draft.ballotPapersIssued ?? '—'}'),
                _row('Unused ballot papers', '${draft.unusedBallotPapers ?? '—'}'),
                _row('Spoilt ballot papers', '${draft.spoiltBallotPapers ?? '—'}'),
                _row('Rejected ballots', '${draft.rejectedBallots ?? '—'}'),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _card(
            title: 'Party results',
            child: Column(
              children: [
                ...parties.map(
                  (party) => _row(
                    '${party.name} (${party.abbreviation})',
                    '${draft.partyVotes[party.id] ?? 0}',
                  ),
                ),
                if (parties.isEmpty)
                  const Text(
                    'No participating parties were loaded for this contest.',
                    style: TextStyle(color: AppColors.error),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _card(
            title: 'Calculated totals',
            child: Column(
              children: [
                _row('Total valid votes', '${draft.totalValidVotes}'),
                _row(
                  'Total votes cast',
                  '${draft.totalValidVotes + (draft.rejectedBallots ?? 0)}',
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _card(
            title: 'Evidence checklist',
            child: Column(
              children: [
                _row(
                  'EC8A image',
                  draft.ec8aImage == null
                      ? 'Missing'
                      : draft.ec8aImage!.fileName,
                ),
                _row(
                  'Declaration video',
                  draft.declarationVideo == null
                      ? 'Missing'
                      : draft.declarationVideo!.fileName,
                ),
                _row(
                  'Supporting documents',
                  draft.supportingDocuments.isEmpty
                      ? 'None'
                      : '${draft.supportingDocuments.length} file(s)',
                ),
                if (!evidenceReady)
                  const Padding(
                    padding: EdgeInsets.only(top: 8),
                    child: Text(
                      'Mandatory evidence is incomplete. Attach the EC8A image and declaration video before submitting.',
                      style: TextStyle(color: AppColors.error, height: 1.4),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const Text(
            'Confirming submits the entered figures and evidence for server validation. This page alone does not count as a submitted result.',
            style: TextStyle(color: AppColors.textMuted, height: 1.4),
          ),
          const SizedBox(height: 20),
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
            onPressed: !canConfirm
                ? null
                : () => Navigator.of(
                      context,
                    ).pop({'action': 'confirm', 'draftId': draft.id}),
          ),
        ],
      ),
    );
  }

  Widget _card({required String title, required Widget child}) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          const SizedBox(height: 12),
          child,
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
