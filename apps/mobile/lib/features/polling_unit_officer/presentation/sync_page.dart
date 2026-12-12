import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/empty_view.dart';
import '../../admin_shared/admin_status_chip.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'offline_mode_page.dart';
import 'officer_system_dialogs.dart';
import 'sync_detail_page.dart';

class OfficerSyncPage extends StatefulWidget {
  const OfficerSyncPage({
    super.key,
    required this.onOpenDraft,
    this.onReturnHome,
  });

  final Future<void> Function(String draftId) onOpenDraft;
  final VoidCallback? onReturnHome;

  @override
  State<OfficerSyncPage> createState() => _OfficerSyncPageState();
}

class _OfficerSyncPageState extends State<OfficerSyncPage> {
  bool _loading = true;
  bool _syncing = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    await PollingUnitOfficerStore.instance.ensureLoaded();
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _retryAll(List<ResultDraft> items) async {
    setState(() => _syncing = true);
    for (final draft in items) {
      await PollingUnitOfficerStore.instance.retrySync(draft);
    }
    if (!mounted) return;
    setState(() => _syncing = false);
    showAppToast(
      context,
      message:
          'Sync attempted. Items stay pending until the server confirms the result and required evidence.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    if (_loading) {
      return const OfficerLoadingBody();
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text(
          'Sync and Offline Work',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 16),
        const SectionLabel('CONNECTION'),
        const SizedBox(height: 8),
        Text(
          'Status: ${store.isOnline ? 'ONLINE' : 'OFFLINE'}',
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          store.lastSuccessfulSyncAt == null
              ? 'Last successful sync: Not yet confirmed'
              : 'Last successful sync: ${formatWhen(store.lastSuccessfulSyncAt!)}',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        if (!store.isOnline) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              border: Border.all(color: AppColors.border),
              borderRadius: BorderRadius.circular(12),
              color: AppColors.primarySoft,
            ),
            child: const Text(
              'You are currently offline. You can continue working with saved drafts. Work will synchronize when a connection is available.',
              style: TextStyle(height: 1.45),
            ),
          ),
        ],
        const SizedBox(height: 12),
        AppButton(
          label: store.isOnline ? 'Local Offline Summary' : 'Open Offline Mode',
          variant: AppButtonVariant.secondary,
          onPressed: () {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => OfflineModePage(
                  onViewPendingWork: () {},
                  onReturnDashboard: () {
                    widget.onReturnHome?.call();
                  },
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 24),
        const SectionLabel('SYNC SUMMARY'),
        const SizedBox(height: 12),
        _summaryRow('Drafts', store.draftCount),
        _summaryRow('Pending Sync', store.pendingSyncCount),
        _summaryRow('Uploading', store.submittingCount),
        _summaryRow('Submitted', store.submittedCount),
        _summaryRow('Failed', store.failedCount),
        const SizedBox(height: 24),
        const SectionLabel('PENDING WORK'),
        const SizedBox(height: 12),
        if (store.pendingSyncItems.isEmpty)
          const EmptyView(
            title: 'No pending sync items',
            message: 'Completed local submissions awaiting sync will appear here.',
          )
        else
          ...store.pendingSyncItems.map((draft) {
            final election = store.electionById(draft.electionId);
            return _itemCard(
              title: election?.name ?? draft.electionId,
              subtitle: draft.contest,
              rawStatus: draft.status.rawStatusKey,
              statusLabel: draft.status.displayLabel(online: store.isOnline),
              onSync: _syncing
                  ? null
                  : () async {
                      setState(() => _syncing = true);
                      await store.retrySync(draft);
                      if (mounted) setState(() => _syncing = false);
                    },
              onDetails: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => SyncDetailPage(draftId: draft.id),
                  ),
                );
                if (mounted) setState(() {});
              },
              onOpen: () => widget.onOpenDraft(draft.id),
            );
          }),
        const SizedBox(height: 20),
        const SectionLabel('FAILED ITEMS'),
        const SizedBox(height: 12),
        if (store.failedItems.isEmpty)
          const Text(
            'No failed items.',
            style: TextStyle(color: AppColors.textMuted),
          )
        else ...[
          ...store.failedItems.map((draft) {
            final election = store.electionById(draft.electionId);
            return _itemCard(
              title: election?.name ?? draft.electionId,
              subtitle: draft.contest,
              rawStatus: draft.status.rawStatusKey,
              statusLabel: draft.status.displayLabel(online: store.isOnline),
              error: draft.lastError,
              onSync: _syncing
                  ? null
                  : () async {
                      setState(() => _syncing = true);
                      await store.retrySync(draft);
                      if (mounted) setState(() => _syncing = false);
                    },
              onDetails: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => SyncDetailPage(draftId: draft.id),
                  ),
                );
                if (mounted) setState(() {});
              },
              onOpen: () => widget.onOpenDraft(draft.id),
            );
          }),
          const SizedBox(height: 12),
          AppButton(
            label: 'Retry Failed Items',
            onPressed: _syncing
                ? null
                : () => _retryAll(store.failedItems),
          ),
        ],
      ],
    );
  }

  Widget _summaryRow(String label, int value) {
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

  Widget _itemCard({
    required String title,
    required String subtitle,
    required String rawStatus,
    required String statusLabel,
    String? error,
    VoidCallback? onSync,
    required VoidCallback onDetails,
    required VoidCallback onOpen,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(subtitle, style: const TextStyle(color: AppColors.textMuted)),
          const SizedBox(height: 6),
          Row(
            children: [
              const Text('Status: ', style: TextStyle(color: AppColors.textMuted)),
              AdminStatusChip(
                rawStatus: rawStatus,
                labelOverride: statusLabel,
              ),
            ],
          ),
          if (error != null) ...[
            const SizedBox(height: 6),
            Text(error, style: const TextStyle(color: AppColors.textMuted, height: 1.4)),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              AppButton(label: 'Sync Now', onPressed: onSync),
              AppButton(
                label: 'Details',
                variant: AppButtonVariant.secondary,
                onPressed: onDetails,
              ),
              AppButton(
                label: 'Open',
                variant: AppButtonVariant.secondary,
                onPressed: onOpen,
              ),
            ],
          ),
        ],
      ),
    );
  }
}
