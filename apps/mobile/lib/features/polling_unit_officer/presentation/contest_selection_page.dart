import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/empty_view.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';

class ContestSelectionPage extends StatefulWidget {
  const ContestSelectionPage({super.key, required this.electionId});

  final String electionId;

  @override
  State<ContestSelectionPage> createState() => _ContestSelectionPageState();
}

class _ContestSelectionPageState extends State<ContestSelectionPage> {
  OfficerContest? _contest;

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final election = store.electionById(widget.electionId);
    if (election == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Select Contest')),
        body: const Center(child: Text('Election not found.')),
      );
    }

    final contests = election.contestDetails;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Select Contest')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          const SectionLabel('ELECTION'),
          const SizedBox(height: 6),
          Text(
            election.name,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 16),
          const SectionLabel('POLLING UNIT'),
          const SizedBox(height: 6),
          Text(
            store.assignedPollingUnitName,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          Text(
            [
              store.assignedWardName,
              store.assignedLgaName,
              store.assignedStateName,
            ].where((s) => s != '—').join(' · '),
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 24),
          const SectionLabel('AVAILABLE CONTESTS'),
          const SizedBox(height: 12),
          if (store.catalogError != null && contests.isEmpty) ...[
            Text(
              store.catalogError!,
              style: const TextStyle(color: AppColors.error, height: 1.4),
            ),
            const SizedBox(height: 12),
            AppButton(
              label: 'Retry',
              variant: AppButtonVariant.secondary,
              onPressed: () async {
                await store.refreshEligibleCatalog();
                if (mounted) setState(() {});
              },
            ),
            const SizedBox(height: 16),
          ],
          if (contests.isEmpty)
            SizedBox(
              height: 220,
              child: EmptyView(
                title: 'No eligible contests',
                message: store.catalogError ??
                    'No open contest covers your assigned polling unit for this election.',
              ),
            )
          else
            ...contests.map((contest) {
              final selected = _contest?.id == contest.id;
              return InkWell(
                onTap: contest.alreadySubmitted
                    ? null
                    : () => setState(() => _contest = contest),
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    border: Border.all(
                      color: selected ? AppColors.primary : AppColors.border,
                      width: selected ? 1.5 : 1,
                    ),
                    borderRadius: BorderRadius.circular(12),
                    color:
                        selected ? AppColors.primarySoft : AppColors.background,
                  ),
                  child: Row(
                    children: [
                      Icon(
                        selected
                            ? Icons.radio_button_checked
                            : Icons.radio_button_off,
                        color: contest.alreadySubmitted
                            ? AppColors.textMuted
                            : AppColors.primary,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              contest.name,
                              style: const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              contest.alreadySubmitted
                                  ? 'Already submitted for this polling unit'
                                  : 'Participating parties: ${contest.parties.length}',
                              style: TextStyle(
                                color: contest.alreadySubmitted
                                    ? AppColors.warning
                                    : AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }),
          const SizedBox(height: 20),
          AppButton(
            label: 'Continue',
            onPressed: _contest == null
                ? null
                : () => Navigator.of(context).pop(<String, String>{
                      'contestId': _contest!.id,
                      'contestName': _contest!.name,
                      'electionName': election.name,
                    }),
          ),
        ],
      ),
    );
  }
}
