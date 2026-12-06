import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class ContestSelectionPage extends StatefulWidget {
  const ContestSelectionPage({super.key, required this.electionId});

  final String electionId;

  @override
  State<ContestSelectionPage> createState() => _ContestSelectionPageState();
}

class _ContestSelectionPageState extends State<ContestSelectionPage> {
  String? _contest;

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
            '${PollingUnitOfficerStore.assignedPollingUnitCode} — ${PollingUnitOfficerStore.assignedPollingUnitName}',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 24),
          const SectionLabel('AVAILABLE CONTESTS'),
          const SizedBox(height: 12),
          ...election.contests.map((contest) {
            final parties = store.partiesForContest(contest);
            final selected = _contest == contest;
            return InkWell(
              onTap: () => setState(() => _contest = contest),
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
                  color: selected ? AppColors.primarySoft : AppColors.background,
                ),
                child: Row(
                  children: [
                    Icon(
                      selected
                          ? Icons.radio_button_checked
                          : Icons.radio_button_off,
                      color: AppColors.primary,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            contest,
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Participating parties: ${parties.length}',
                            style: const TextStyle(color: AppColors.textMuted),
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
                : () => Navigator.of(context).pop(_contest),
          ),
        ],
      ),
    );
  }
}
