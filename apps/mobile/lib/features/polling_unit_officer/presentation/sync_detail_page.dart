import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';

class SyncDetailPage extends StatefulWidget {
  const SyncDetailPage({super.key, required this.draftId});

  final String draftId;

  @override
  State<SyncDetailPage> createState() => _SyncDetailPageState();
}

class _SyncDetailPageState extends State<SyncDetailPage> {
  bool _working = false;

  Future<void> _retry() async {
    final draft = PollingUnitOfficerStore.instance.draftById(widget.draftId);
    if (draft == null) return;
    setState(() => _working = true);
    await PollingUnitOfficerStore.instance.retrySync(draft);
    if (mounted) setState(() => _working = false);
  }

  @override
  Widget build(BuildContext context) {
    final draft = PollingUnitOfficerStore.instance.draftById(widget.draftId);
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Sync Details')),
        body: const Center(child: Text('Item not found.')),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Sync Details')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          Text(
            'Submission: ${draft.submissionReference ?? draft.id}',
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 20),
          _status(
            'Result data',
            draft.status.displayLabel(
              online: PollingUnitOfficerStore.instance.isOnline,
            ),
          ),
          _status(
            'EC8A image',
            draft.ec8aImage?.uploadState.label ?? 'Not attached',
          ),
          _status(
            'Declaration video',
            draft.declarationVideo?.uploadState.label ?? 'Not attached',
          ),
          _status(
            'Supporting documents',
            draft.supportingDocuments.isEmpty
                ? 'None attached'
                : '${draft.supportingDocuments.length} · ${draft.supportingDocuments.every((d) => d.uploadState == EvidenceUploadState.uploaded) ? 'Uploaded' : 'Saved locally'}',
          ),
          const SizedBox(height: 16),
          _status(
            'Last attempt',
            draft.lastSyncAttemptAt == null
                ? '—'
                : formatWhen(draft.lastSyncAttemptAt!),
          ),
          if (draft.lastError != null) ...[
            const SizedBox(height: 12),
            const SectionLabel('ERROR'),
            const SizedBox(height: 8),
            Text(draft.lastError!, style: const TextStyle(height: 1.45)),
          ],
          const SizedBox(height: 24),
          AppButton(
            label: _working ? 'Retrying…' : 'Retry',
            onPressed: _working ? null : _retry,
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Back',
            variant: AppButtonVariant.secondary,
            onPressed: () => Navigator.pop(context),
          ),
        ],
      ),
    );
  }

  Widget _status(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.toUpperCase(), style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: AppColors.textMuted,
          )),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
