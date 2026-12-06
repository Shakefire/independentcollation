import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/evidence_picker.dart';
import '../models/polling_unit_officer_models.dart';
import 'officer_system_dialogs.dart';

/// Screen 11 — attach optional supporting documents.
class SupportingDocumentsPage extends StatefulWidget {
  const SupportingDocumentsPage({super.key, required this.documents});

  final List<EvidenceFile> documents;

  @override
  State<SupportingDocumentsPage> createState() =>
      _SupportingDocumentsPageState();
}

class _SupportingDocumentsPageState extends State<SupportingDocumentsPage> {
  final _picker = EvidencePicker();
  late final List<EvidenceFile> _documents;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _documents = [...widget.documents];
  }

  Future<void> _handlePickError(Object error) async {
    if (!mounted) return;
    if (error is EvidencePickException) {
      switch (error.kind) {
        case EvidencePickFailureKind.tooLarge:
          await OfficerSystemDialogs.showFileTooLarge(
            context,
            maxSizeLabel: formatMaxSizeLabel(error.maxBytes ?? 0),
          );
        case EvidencePickFailureKind.unsupported:
          await OfficerSystemDialogs.showUnsupportedFile(context);
        case EvidencePickFailureKind.storageUnavailable:
          await OfficerSystemDialogs.showStorageUnavailable(context);
        case EvidencePickFailureKind.cameraPermission:
        case EvidencePickFailureKind.microphonePermission:
        case EvidencePickFailureKind.cancelled:
          break;
      }
      return;
    }
    await OfficerSystemDialogs.showStorageUnavailable(context);
  }

  Future<void> _browse() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final files = await _picker.pickSupportingDocuments();
      if (files.isEmpty) return;
      setState(() => _documents.addAll(files));
    } catch (error) {
      await _handlePickError(error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Supporting Documents')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          const Text(
            'SUPPORTING DOCUMENTS',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: AppColors.primary,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Attach any additional documents required for this submission.',
            style: TextStyle(height: 1.45),
          ),
          const SizedBox(height: 16),
          AppButton(
            label: 'Browse Files',
            loading: _busy,
            onPressed: _busy ? null : _browse,
          ),
          const SizedBox(height: 24),
          const Text(
            'ATTACHED DOCUMENTS',
            style: TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          if (_documents.isEmpty)
            const Text(
              'No supporting documents attached.',
              style: TextStyle(color: AppColors.textMuted),
            )
          else
            ..._documents.asMap().entries.map((entry) {
              final index = entry.key + 1;
              final doc = entry.value;
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  border: Border.all(color: AppColors.border),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '$index. ${doc.fileName}',
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${doc.mimeType} · ${formatFileSize(doc.byteSize)}',
                            style: const TextStyle(
                              color: AppColors.textMuted,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close),
                      onPressed: () => setState(() => _documents.remove(doc)),
                    ),
                  ],
                ),
              );
            }),
          if (_documents.isNotEmpty) ...[
            const SizedBox(height: 8),
            AppButton(
              label: 'Add Another Document',
              variant: AppButtonVariant.secondary,
              onPressed: _busy ? null : _browse,
            ),
          ],
          const SizedBox(height: 24),
          AppButton(
            label: 'Continue',
            onPressed: () => Navigator.of(context).pop(_documents),
          ),
        ],
      ),
    );
  }
}
