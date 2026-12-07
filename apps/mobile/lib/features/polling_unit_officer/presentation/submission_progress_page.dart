import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'submission_detail_page.dart';

bool isServerAcceptedSubmission(ResultDraft? draft) {
  if (draft == null) return false;
  if (draft.status == OfficerSubmissionStatus.submitted ||
      draft.status == OfficerSubmissionStatus.resultAcceptedPendingEvidence ||
      draft.status == OfficerSubmissionStatus.complete) {
    return true;
  }
  return draft.serverSubmissionId != null && draft.submissionReference != null;
}

bool isSubmissionPendingSync(ResultDraft? draft, SubmitOutcome? outcome) {
  if (outcome == SubmitOutcome.pendingSync) return true;
  return draft?.status == OfficerSubmissionStatus.pendingSync ||
      draft?.status == OfficerSubmissionStatus.submitting;
}

class SubmissionProgressPage extends StatefulWidget {
  const SubmissionProgressPage({super.key, required this.draftId});

  final String draftId;

  @override
  State<SubmissionProgressPage> createState() => _SubmissionProgressPageState();
}

class _SubmissionProgressPageState extends State<SubmissionProgressPage> {
  bool _working = true;
  String? _message;
  SubmitOutcome? _outcome;

  @override
  void initState() {
    super.initState();
    _submit();
  }

  Future<void> _submit() async {
    final draft = PollingUnitOfficerStore.instance.draftById(widget.draftId);
    if (draft == null) {
      setState(() {
        _working = false;
        _message = 'Draft not found.';
      });
      return;
    }
    if (draft.status == OfficerSubmissionStatus.submitting) {
      setState(() {
        _working = false;
        _outcome = SubmitOutcome.inProgress;
        _message = 'This result is already being submitted.';
      });
      return;
    }
    final result = await PollingUnitOfficerStore.instance.attemptSubmit(draft);
    if (!mounted) return;
    setState(() {
      _working = false;
      _outcome = result.outcome;
      _message = result.message;
    });
  }

  @override
  Widget build(BuildContext context) {
    final draft = PollingUnitOfficerStore.instance.draftById(widget.draftId);
    final success =
        _outcome == SubmitOutcome.success && isServerAcceptedSubmission(draft);
    final pending = !success && isSubmissionPendingSync(draft, _outcome);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          _working
              ? 'Submitting Results'
              : success
              ? 'Submission Confirmed'
              : pending
              ? 'Submission In Progress'
              : 'Submission Not Completed',
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
        children: [
          if (_working) ...[
            const Center(child: CircularProgressIndicator()),
            const SizedBox(height: 20),
            const Text(
              'Please keep the application open while your submission is processed.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 16, height: 1.45),
            ),
          ] else if (success) ...[
            const Icon(
              Icons.check_circle_outline,
              size: 48,
              color: AppColors.success,
            ),
            const SizedBox(height: 16),
            Text(
              draft?.status ==
                      OfficerSubmissionStatus.resultAcceptedPendingEvidence
                  ? 'Your result was received by the server. Evidence upload or verification may still be finishing.'
                  : 'Your results have been submitted successfully.',
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            const SectionLabel('REFERENCE NUMBER'),
            const SizedBox(height: 6),
            Text(
              draft?.submissionReference ?? '—',
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 16),
            _row('Submitted', draft?.serverSubmittedAt == null
                ? '—'
                : formatWhen(draft!.serverSubmittedAt!)),
          ] else if (pending) ...[
            const Icon(
              Icons.cloud_upload_outlined,
              size: 48,
              color: AppColors.primary,
            ),
            const SizedBox(height: 16),
            const Text(
              'Your submission is saved and waiting to finish synchronizing.',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              _message ??
                  'Keep the app online so the result and evidence can finish sending. This is not a failed submission.',
              style: const TextStyle(color: AppColors.textMuted, height: 1.45),
            ),
          ] else ...[
            const Icon(
              Icons.cloud_off_outlined,
              size: 48,
              color: AppColors.primary,
            ),
            const SizedBox(height: 16),
            const Text(
              'We could not complete your submission.',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              'Your entered figures and attached files have been preserved.',
              style: const TextStyle(color: AppColors.textMuted, height: 1.45),
            ),
            if (_message != null) ...[
              const SizedBox(height: 12),
              Text(_message!, style: const TextStyle(height: 1.45)),
            ],
          ],
          const SizedBox(height: 24),
          const SectionLabel('PROCESSING STATUS'),
          const SizedBox(height: 12),
          _statusRow('Result data', draft),
          _statusRow('EC8A image', draft, evidence: draft?.ec8aImage),
          _statusRow(
            'Declaration video',
            draft,
            evidence: draft?.declarationVideo,
          ),
          _statusRow(
            'Supporting documents',
            draft,
            documents: draft?.supportingDocuments,
          ),
          const SizedBox(height: 24),
          if (_working)
            const Text(
              'Do not close the application until processing is complete.',
              style: TextStyle(color: AppColors.textMuted),
            )
          else if (success) ...[
            AppButton(
              label: 'View Submission Receipt',
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        SubmissionDetailPage(draftId: widget.draftId),
                  ),
                );
              },
            ),
            const SizedBox(height: 10),
            AppButton(
              label: 'Return to Dashboard',
              variant: AppButtonVariant.secondary,
              onPressed: () => Navigator.of(context).pop(true),
            ),
          ] else if (pending) ...[
            AppButton(
              label: 'Open Sync',
              onPressed: () => Navigator.of(context).pop(true),
            ),
            const SizedBox(height: 10),
            AppButton(
              label: 'Return to Dashboard',
              variant: AppButtonVariant.secondary,
              onPressed: () => Navigator.of(context).pop(true),
            ),
          ] else ...[
            if (_outcome != SubmitOutcome.inProgress)
              AppButton(
                label: 'Retry Submission',
                onPressed: () {
                  setState(() {
                    _working = true;
                    _message = null;
                  });
                  _submit();
                },
              ),
            if (_outcome != SubmitOutcome.inProgress) const SizedBox(height: 10),
            AppButton(
              label: 'Save as Pending Sync',
              variant: AppButtonVariant.secondary,
              onPressed: draft == null
                  ? null
                  : () async {
                      await PollingUnitOfficerStore.instance
                          .markPendingSync(draft);
                      if (context.mounted) Navigator.of(context).pop(true);
                    },
            ),
            const SizedBox(height: 10),
            AppButton(
              label: 'Return to Dashboard',
              variant: AppButtonVariant.secondary,
              onPressed: () => Navigator.of(context).pop(true),
            ),
          ],
        ],
      ),
    );
  }

  Widget _statusRow(
    String label,
    ResultDraft? draft, {
    EvidenceFile? evidence,
    List<EvidenceFile>? documents,
  }) {
    String value;
    if (_working) {
      value = label == 'Result data' ? 'Processing' : 'Waiting';
    } else if (draft == null) {
      value = 'Unavailable';
    } else if (label == 'Result data') {
      value = switch (draft.status) {
        OfficerSubmissionStatus.submitted ||
        OfficerSubmissionStatus.resultAcceptedPendingEvidence ||
        OfficerSubmissionStatus.complete =>
          'Accepted by server',
        OfficerSubmissionStatus.submitting => 'Processing',
        OfficerSubmissionStatus.pendingSync ||
        OfficerSubmissionStatus.draft =>
          'Saved on this device',
        OfficerSubmissionStatus.failed ||
        OfficerSubmissionStatus.needsAttention =>
          'Needs attention',
        OfficerSubmissionStatus.blocked => 'Blocked',
      };
    } else if (documents != null) {
      if (documents.isEmpty) {
        value = 'None attached';
      } else if (documents.every(
        (item) => item.uploadState == EvidenceUploadState.uploaded,
      )) {
        value = 'Uploaded';
      } else {
        value = 'Saved locally';
      }
    } else if (evidence == null) {
      value = 'Missing';
    } else {
      value = evidence.uploadState.label;
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        children: [
          Expanded(child: Text(label)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: AppColors.textMuted)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
