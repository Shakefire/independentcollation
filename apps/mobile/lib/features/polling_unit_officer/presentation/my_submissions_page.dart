import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/empty_view.dart';
import '../../../core/widgets/status_indicator.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'submission_detail_page.dart';

class MySubmissionsPage extends StatefulWidget {
  const MySubmissionsPage({
    super.key,
    required this.onContinueDraft,
    required this.onEnterResults,
  });

  final Future<void> Function(String draftId) onContinueDraft;
  final VoidCallback onEnterResults;

  @override
  State<MySubmissionsPage> createState() => _MySubmissionsPageState();
}

class _MySubmissionsPageState extends State<MySubmissionsPage> {
  bool _loading = true;
  String _filter = 'All';
  String _query = '';
  bool _newestFirst = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    await PollingUnitOfficerStore.instance.ensureLoaded();
    if (mounted) setState(() => _loading = false);
  }

  StatusTone _tone(OfficerSubmissionStatus status) => switch (status) {
    OfficerSubmissionStatus.submitted ||
    OfficerSubmissionStatus.complete =>
      StatusTone.success,
    OfficerSubmissionStatus.resultAcceptedPendingEvidence => StatusTone.neutral,
    OfficerSubmissionStatus.failed ||
    OfficerSubmissionStatus.needsAttention ||
    OfficerSubmissionStatus.blocked ||
    OfficerSubmissionStatus.pendingSync =>
      StatusTone.warning,
    OfficerSubmissionStatus.submitting ||
    OfficerSubmissionStatus.draft =>
      StatusTone.neutral,
  };

  List<ResultDraft> _filtered() {
    var items = [...PollingUnitOfficerStore.instance.drafts];
    items = switch (_filter) {
      'Drafts' => items
          .where((item) => item.status == OfficerSubmissionStatus.draft)
          .toList(),
      'Pending' => items
          .where((item) => item.status == OfficerSubmissionStatus.pendingSync)
          .toList(),
      'Submitted' => items
          .where(
            (item) =>
                item.status == OfficerSubmissionStatus.submitted ||
                item.status ==
                    OfficerSubmissionStatus.resultAcceptedPendingEvidence ||
                item.status == OfficerSubmissionStatus.complete,
          )
          .toList(),
      'Failed' => items
          .where(
            (item) =>
                item.status == OfficerSubmissionStatus.failed ||
                item.status == OfficerSubmissionStatus.needsAttention ||
                item.status == OfficerSubmissionStatus.blocked,
          )
          .toList(),
      _ => items,
    };
    if (_query.trim().isNotEmpty) {
      final q = _query.trim().toLowerCase();
      items = items.where((item) {
        final election =
            PollingUnitOfficerStore.instance.electionById(item.electionId)?.name ??
            '';
        return item.contest.toLowerCase().contains(q) ||
            election.toLowerCase().contains(q) ||
            (item.submissionReference?.toLowerCase().contains(q) ?? false) ||
            item.id.toLowerCase().contains(q);
      }).toList();
    }
    items.sort(
      (a, b) => _newestFirst
          ? b.updatedAt.compareTo(a.updatedAt)
          : a.updatedAt.compareTo(b.updatedAt),
    );
    return items;
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    final drafts = _filtered();

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        TextField(
          decoration: const InputDecoration(
            hintText: 'Search submissions',
            prefixIcon: Icon(Icons.search),
          ),
          onChanged: (value) => setState(() => _query = value),
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final filter in [
              'All',
              'Drafts',
              'Pending',
              'Submitted',
              'Failed',
            ])
              ChoiceChip(
                label: Text(filter),
                selected: _filter == filter,
                onSelected: (_) => setState(() => _filter = filter),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            TextButton(
              onPressed: () => setState(() {
                _filter = 'All';
                _query = '';
              }),
              child: const Text('Clear filters'),
            ),
            const Spacer(),
            TextButton(
              onPressed: () => setState(() => _newestFirst = !_newestFirst),
              child: Text(_newestFirst ? 'Newest first' : 'Oldest first'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (PollingUnitOfficerStore.instance.drafts.isEmpty)
          EmptyView(
            title: 'No submissions yet',
            message:
                'Your submitted results and saved drafts will appear here.',
            actionLabel: 'Enter Election Results',
            onAction: widget.onEnterResults,
          )
        else if (drafts.isEmpty)
          EmptyView(
            title: 'No matching submissions',
            message: 'Try a different search term or clear your filters.',
            actionLabel: 'Clear Filters',
            onAction: () => setState(() {
              _filter = 'All';
              _query = '';
            }),
          )
        else
          ...drafts.map((draft) {
            final election = PollingUnitOfficerStore.instance.electionById(
              draft.electionId,
            );
            final actionLabel = switch (draft.status) {
              OfficerSubmissionStatus.draft => 'Continue Editing',
              OfficerSubmissionStatus.pendingSync ||
              OfficerSubmissionStatus.failed ||
              OfficerSubmissionStatus.submitting ||
              OfficerSubmissionStatus.resultAcceptedPendingEvidence ||
              OfficerSubmissionStatus.needsAttention ||
              OfficerSubmissionStatus.blocked =>
                'View Progress',
              OfficerSubmissionStatus.submitted ||
              OfficerSubmissionStatus.complete =>
                'View Details',
            };
            return Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                border: Border.all(color: AppColors.border),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          election?.name ?? draft.electionId,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 16,
                          ),
                        ),
                      ),
                      StatusIndicator(
                        label: draft.status.label,
                        tone: _tone(draft.status),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    draft.contest,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  Text(
                    '${PollingUnitOfficerStore.assignedPollingUnitCode} — ${PollingUnitOfficerStore.assignedPollingUnitName}',
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    draft.submissionReference ??
                        'Updated ${formatWhen(draft.updatedAt)}',
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.textMuted,
                    ),
                  ),
                  const SizedBox(height: 12),
                  AppButton(
                    label: actionLabel,
                    variant: AppButtonVariant.secondary,
                    onPressed: () async {
                      if (draft.status == OfficerSubmissionStatus.submitted) {
                        await Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) =>
                                SubmissionDetailPage(draftId: draft.id),
                          ),
                        );
                      } else {
                        await widget.onContinueDraft(draft.id);
                      }
                      if (mounted) setState(() {});
                    },
                  ),
                ],
              ),
            );
          }),
      ],
    );
  }
}
