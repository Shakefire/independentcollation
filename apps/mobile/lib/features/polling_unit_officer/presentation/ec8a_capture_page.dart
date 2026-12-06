import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/evidence_picker.dart';
import '../models/polling_unit_officer_models.dart';
import 'ec8a_image_preview_page.dart';
import 'officer_system_dialogs.dart';

/// Screen 08 — capture guidance and camera launch for the completed EC8A form.
class Ec8aCapturePage extends StatefulWidget {
  const Ec8aCapturePage({super.key});

  @override
  State<Ec8aCapturePage> createState() => _Ec8aCapturePageState();
}

class _Ec8aCapturePageState extends State<Ec8aCapturePage> {
  final _picker = EvidencePicker();
  bool _busy = false;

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
          await OfficerSystemDialogs.showPermissionRequired(
            context,
            kind: OfficerPermissionKind.camera,
          );
        case EvidencePickFailureKind.microphonePermission:
          await OfficerSystemDialogs.showPermissionRequired(
            context,
            kind: OfficerPermissionKind.microphone,
          );
        case EvidencePickFailureKind.cancelled:
          break;
      }
      return;
    }
    await OfficerSystemDialogs.showStorageUnavailable(context);
  }

  Future<void> _capture() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final file = await _picker.takeEc8aPhoto();
      if (file == null || !mounted) return;
      final accepted = await Navigator.of(context).push<EvidenceFile>(
        MaterialPageRoute(builder: (_) => Ec8aImagePreviewPage(file: file)),
      );
      if (accepted != null && mounted) {
        Navigator.of(context).pop(accepted);
      }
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
      appBar: AppBar(title: const Text('Capture EC8A')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          const Text(
            'COMPLETED EC8A FORM',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: AppColors.primary,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Take a clear photograph of the completed physical EC8A form.',
            style: TextStyle(fontSize: 16, height: 1.45),
          ),
          const SizedBox(height: 20),
          Container(
            height: 220,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: AppColors.primarySoft,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.border),
            ),
            child: const Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.photo_camera_outlined, size: 40, color: AppColors.primary),
                SizedBox(height: 12),
                Text(
                  'Camera opens when you capture',
                  style: TextStyle(color: AppColors.textMuted),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const Text(
            'Ensure that:',
            style: TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          const Text('• The entire form is visible.'),
          const Text('• Text and figures are readable.'),
          const Text('• The photograph is not blurred.'),
          const SizedBox(height: 28),
          AppButton(
            label: 'Capture Photo',
            loading: _busy,
            onPressed: _busy ? null : _capture,
          ),
        ],
      ),
    );
  }
}
