import 'package:flutter/material.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/empty_view.dart';
import '../../admin_shared/admin_status_chip.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'submission_detail_page.dart';

class _ServerSubmissionListItem {
  const _ServerSubmissionListItem({
    required this.id,
    required this.reference,
    required this.status,
    required this.electionId,
    required this.contestId,
    required this.electionName,
    required this.contestName,
    required this.submittedAt,
  });

  final String id;
  final String reference;
  final String status;
  final String electionId;
  final String contestId;
  final String electionName;
  final String contestName;
  final DateTime? submittedAt;
}

class MySubmissionsPage extends StatefulWidget {
  const MySubmissionsPage({
    super.key,
    required this.onContinueDraft,
    required this.onEnterResults,
    this.api,
  });

  final Future<void> Function(String draftId) onContinueDraft;
  final VoidCallback onEnterResults;
  final ApiClient? api;

  @override
  State<MySubmissionsPage> createState() => _MySubmissionsPageState();
}

class _MySubmissionsPageState extends State<MySubmissionsPage> {
  bool _loading = true;
  List<_ServerSubmissionListItem> _serverOnly = const [];
  String _filter = 'All';
  String _query = '';
  bool _newestFirst = true;

  @override
  void initState() {
    super.initState();
    PollingUnitOfficerStore.instance.addListener(_onStoreChanged);
    _load();
  }

  @override
  void dispose() {
    PollingUnitOfficerStore.instance.removeListener(_onStoreChanged);
    super.dispose();
  }

  void _onStoreChanged() {
    if (!mounted) return;
    _mergeServerSubmissions();
  }

  Future<void> _load() async {
    await PollingUnitOfficerStore.instance.ensureLoaded();
    await _mergeServerSubmissions();
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _mergeServerSubmissions() async {
    final api = widget.api;
    if (api == null) return;
    try {
      final data = await api.listMySubmissions(page: 1, pageSize: 100);
      final items = data['items'];
      if (items is! List) return;
      final store = PollingUnitOfficerStore.instance;
      final merged = <_ServerSubmissionListItem>[];
      for (final raw in items) {
        if (raw is! Map) continue;
        final row = Map<String, Object?>.from(raw);
        final id = row['id']?.toString() ?? '';
        if (id.isEmpty) continue;
        final reference =
            row['submissionReference']?.toString() ?? row['reference']?.toString() ?? id;
        final status = row['status']?.toString() ?? '';
        final statusKey = status.toLowerCase();
        if (statusKey == 'draft' || statusKey == 'saved' || statusKey == 'deleted') {
          continue;
        }
        final election = row['election'];
        final contest = row['contest'];
        final electionId = row['electionId']?.toString() ??
            (election is Map ? election['id']?.toString() ?? '' : '');
        final contestId = row['contestId']?.toString() ??
            (contest is Map ? contest['id']?.toString() ?? '' : '');
        final electionName = election is Map
            ? election['name']?.toString() ?? ''
            : row['electionName']?.toString() ?? '';
        final contestName = contest is Map
            ? contest['name']?.toString() ?? ''
            : row['contestName']?.toString() ?? '';
        final linkedLocally = store.ownedDrafts.any((draft) {
          if (draft.serverSubmissionId == id) return true;
          if (draft.submissionReference != null &&
              draft.submissionReference == reference) {
            return true;
          }
          if (electionId.isNotEmpty &&
              contestId.isNotEmpty &&
              draft.electionId == electionId &&
              draft.contestId == contestId &&
              draft.isServerConfirmed) {
            return true;
          }
          if (draft.status == OfficerSubmissionStatus.draft) return false;
          return draft.id == id;
        });
        if (linkedLocally) continue;
        final submittedAtRaw = row['submittedAt']?.toString();
        merged.add(
          _ServerSubmissionListItem(
            id: id,
            reference: reference,
            status: status,
            electionId: electionId,
            contestId: contestId,
            electionName: electionName.isNotEmpty ? electionName : 'Election',
            contestName: contestName.isNotEmpty ? contestName : 'Contest',
            submittedAt:
                submittedAtRaw == null ? null : DateTime.tryParse(submittedAtRaw),
          ),
        );
      }
      if (mounted) setState(() => _serverOnly = merged);
    } catch (_) {}
  }

  OfficerSubmissionStatus? _serverStatusLabel(String raw) {
    final key = raw.toLowerCase();
    return switch (key) {
      'submitted' || 'confirmed' || 'complete' || 'accepted' =>
        OfficerSubmissionStatus.submitted,
      'processing' || 'verifying' => OfficerSubmissionStatus.submitting,
      'failed' || 'error' => OfficerSubmissionStatus.failed,
      'rejected' || 'blocked' => OfficerSubmissionStatus.blocked,
      _ => null,
    };
  }

  List<ResultDraft> _filtered() {
    var items = [...PollingUnitOfficerStore.instance.ownedDrafts];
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
    final serverItems = _filteredServer();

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
        if (PollingUnitOfficerStore.instance.ownedDrafts.isEmpty &&
            _serverOnly.isEmpty)
          EmptyView(
            title: 'No submissions yet',
            message:
                'Your submitted results and saved drafts will appear here.',
            actionLabel: 'Enter Election Results',
            onAction: widget.onEnterResults,
          )
        else if (drafts.isEmpty && serverItems.isEmpty)
          EmptyView(
            title: 'No matching submissions',
            message: 'Try a different search term or clear your filters.',
            actionLabel: 'Clear Filters',
            onAction: () => setState(() {
              _filter = 'All';
              _query = '';
            }),
          )
        else ...[
          ...serverItems.map((item) {
            final mapped = _serverStatusLabel(item.status);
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
                          item.electionName,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 16,
                          ),
                        ),
                      ),
                      AdminStatusChip(
                        rawStatus: item.status,
                        labelOverride: mapped?.label ?? item.status,
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    item.contestName,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  Text(
                    item.reference,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.textMuted,
                    ),
                  ),
                  if (item.submittedAt != null)
                    Text(
                      'Submitted ${formatWhen(item.submittedAt!)}',
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                      ),
                    ),
                  const SizedBox(height: 12),
                  AppButton(
                    label: 'View Details',
                    variant: AppButtonVariant.secondary,
                    onPressed: () async {
                      await Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => SubmissionDetailPage(
                            serverSubmissionId: item.id,
                          ),
                        ),
                      );
                      if (mounted) setState(() {});
                    },
                  ),
                ],
              ),
            );
          }),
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
                      AdminStatusChip(
                        rawStatus: draft.status.rawStatusKey,
                        labelOverride: draft.status.displayLabel(
                          online: PollingUnitOfficerStore.instance.isOnline,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    draft.contest,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  Text(
                    '${PollingUnitOfficerStore.instance.assignedPollingUnitCode} — ${PollingUnitOfficerStore.instance.assignedPollingUnitName}',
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
                      if (draft.status.opensStoredSubmissionDetail) {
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
      ],
    );
  }

  List<_ServerSubmissionListItem> _filteredServer() {
    var items = [..._serverOnly];
    items = switch (_filter) {
      'Drafts' => <_ServerSubmissionListItem>[],
      'Pending' => <_ServerSubmissionListItem>[],
      'Submitted' => items
          .where((item) {
            final mapped = _serverStatusLabel(item.status);
            return mapped == OfficerSubmissionStatus.submitted;
          })
          .toList(),
      'Failed' => items
          .where((item) {
            final key = item.status.toLowerCase();
            return key == 'failed' || key == 'blocked' || key == 'rejected';
          })
          .toList(),
      _ => items,
    };
    if (_query.trim().isNotEmpty) {
      final q = _query.trim().toLowerCase();
      items = items
          .where(
            (item) =>
                item.contestName.toLowerCase().contains(q) ||
                item.electionName.toLowerCase().contains(q) ||
                item.reference.toLowerCase().contains(q),
          )
          .toList();
    }
    items.sort(
      (a, b) => _newestFirst
          ? (b.submittedAt ?? DateTime.fromMillisecondsSinceEpoch(0))
              .compareTo(a.submittedAt ?? DateTime.fromMillisecondsSinceEpoch(0))
          : (a.submittedAt ?? DateTime.fromMillisecondsSinceEpoch(0))
              .compareTo(b.submittedAt ?? DateTime.fromMillisecondsSinceEpoch(0)),
    );
    return items;
  }
}
