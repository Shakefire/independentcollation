import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/evidence_picker.dart';
import '../models/polling_unit_officer_models.dart';

/// Screen 09 — review a captured or selected EC8A image before attaching it.
class Ec8aImagePreviewPage extends StatelessWidget {
  const Ec8aImagePreviewPage({super.key, required this.file});

  final EvidenceFile file;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Review Image')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          _preview(),
          const SizedBox(height: 16),
          Text(
            'File: ${file.fileName}',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            'Status: Attached · ${formatFileSize(file.byteSize)}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 24),
          AppButton(
            label: 'Use This Image',
            onPressed: () => Navigator.of(context).pop(file),
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Retake Photo',
            variant: AppButtonVariant.secondary,
            onPressed: () => Navigator.of(context).pop(),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Remove Image'),
          ),
        ],
      ),
    );
  }

  Widget _preview() {
    if (kIsWeb || file.localPath.startsWith('web-memory://')) {
      return Container(
        height: 240,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.border),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(file.fileName, textAlign: TextAlign.center),
      );
    }
    final imageFile = File(file.localPath);
    if (!imageFile.existsSync()) {
      return const Text(
        'Image file is no longer available on this device.',
        style: TextStyle(color: AppColors.error),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Image.file(
        imageFile,
        height: 280,
        width: double.infinity,
        fit: BoxFit.cover,
      ),
    );
  }
}
