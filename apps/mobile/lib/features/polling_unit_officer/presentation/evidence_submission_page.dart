import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_toast.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/evidence_filename.dart';
import '../data/evidence_picker.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'declaration_video_page.dart';
import 'ec8a_capture_page.dart';
import 'ec8a_image_preview_page.dart';
import 'officer_system_dialogs.dart';
import 'supporting_documents_page.dart';

class EvidenceSubmissionPage extends StatefulWidget {
  const EvidenceSubmissionPage({super.key, required this.draftId});

  final String draftId;

  @override
  State<EvidenceSubmissionPage> createState() => _EvidenceSubmissionPageState();
}

class _EvidenceSubmissionPageState extends State<EvidenceSubmissionPage> {
  final _picker = EvidencePicker();
  ResultDraft? _draft;
  VideoPlayerController? _videoController;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _draft = PollingUnitOfficerStore.instance.draftById(widget.draftId);
    _initVideo();
  }

  Future<void> _initVideo() async {
    final path = _draft?.declarationVideo?.localPath;
    await _disposeVideo();
    if (path == null || kIsWeb || path.startsWith('web-memory://')) return;
    final file = File(path);
    if (!await file.exists()) return;
    final controller = VideoPlayerController.file(file);
    await controller.initialize();
    if (!mounted) {
      await controller.dispose();
      return;
    }
    setState(() => _videoController = controller);
  }

  Future<void> _disposeVideo() async {
    final controller = _videoController;
    _videoController = null;
    await controller?.dispose();
  }

  @override
  void dispose() {
    _disposeVideo();
    super.dispose();
  }

  Future<void> _persist() async {
    final draft = _draft;
    if (draft == null) return;
    await PollingUnitOfficerStore.instance.saveDraft(draft);
    if (mounted) setState(() {});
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

  Future<void> _runBusy(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } catch (error) {
      await _handlePickError(error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  EvidenceFile _named(EvidenceFile file, String category) {
    final draft = _draft;
    final user = PollingUnitOfficerStore.instance.user;
    if (draft == null || user == null) return file;
    file.fileName = buildEvidenceFileName(
      user: user,
      draft: draft,
      category: category,
      originalFileName: file.fileName,
    );
    return file;
  }

  Future<void> _openEc8aCapture() async {
    final file = await Navigator.of(context).push<EvidenceFile>(
      MaterialPageRoute(builder: (_) => const Ec8aCapturePage()),
    );
    if (file == null || _draft == null) return;
    _draft!.ec8aImage = _named(file, 'EC8A_IMAGE');
    await _persist();
  }

  Future<void> _chooseEc8aImage() async {
    await _runBusy(() async {
      final file = await _picker.chooseEc8aImage();
      if (file == null || _draft == null || !mounted) return;
      final accepted = await Navigator.of(context).push<EvidenceFile>(
        MaterialPageRoute(builder: (_) => Ec8aImagePreviewPage(file: file)),
      );
      if (accepted == null || !mounted) return;
      _draft!.ec8aImage = _named(accepted, 'EC8A_IMAGE');
      await _persist();
    });
  }

  Future<void> _openDeclarationVideo() async {
    final file = await Navigator.of(context).push<EvidenceFile>(
      MaterialPageRoute(
        builder: (_) =>
            DeclarationVideoPage(existing: _draft?.declarationVideo),
      ),
    );
    if (file == null || _draft == null) return;
    _draft!.declarationVideo = _named(file, 'DECLARATION_VIDEO');
    await _persist();
    await _initVideo();
  }

  Future<void> _openSupportingDocuments() async {
    final docs = await Navigator.of(context).push<List<EvidenceFile>>(
      MaterialPageRoute(
        builder: (_) => SupportingDocumentsPage(
          documents: [...?_draft?.supportingDocuments],
        ),
      ),
    );
    if (docs == null || _draft == null) return;
    _draft!.supportingDocuments
      ..clear()
      ..addAll(docs.map((d) => _named(d, 'SUPPORTING_DOCUMENT')));
    await _persist();
  }

  @override
  Widget build(BuildContext context) {
    final draft = _draft;
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Result Submission')),
        body: const Center(child: Text('Draft not found.')),
      );
    }
    final election = PollingUnitOfficerStore.instance.electionById(
      draft.electionId,
    );

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Result Submission')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          const Text(
            'Attach the completed result form and required supporting evidence.',
            style: TextStyle(height: 1.45),
          ),
          const SizedBox(height: 8),
          Text(
            election?.name ?? draft.electionId,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          Text(
            'Contest: ${draft.contest}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          Text(
            'Polling Unit: ${PollingUnitOfficerStore.instance.assignedPollingUnitName}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 20),
          const SectionLabel('01 — COMPLETED EC8A FORM'),
          const SizedBox(height: 4),
          const Text(
            'Required',
            style: TextStyle(
              color: AppColors.warning,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Capture or select the completed physical form.',
            style: TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: AppButton(
                  label: 'Take Photo',
                  onPressed: _busy ? null : _openEc8aCapture,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppButton(
                  label: 'Choose Image',
                  variant: AppButtonVariant.secondary,
                  onPressed: _busy ? null : _chooseEc8aImage,
                ),
              ),
            ],
          ),
          if (draft.ec8aImage != null) ...[
            const SizedBox(height: 12),
            _imagePreview(draft.ec8aImage!),
            const SizedBox(height: 8),
            Text(
              '${draft.ec8aImage!.fileName} · ${formatFileSize(draft.ec8aImage!.byteSize)} · ${draft.ec8aImage!.uploadState.label}',
              style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
            ),
            Row(
              children: [
                TextButton(
                  onPressed: _busy ? null : _openEc8aCapture,
                  child: const Text('Replace'),
                ),
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => _runBusy(() async {
                          draft.ec8aImage = null;
                          await _persist();
                        }),
                  child: const Text('Remove'),
                ),
              ],
            ),
          ] else
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'No image attached.',
                style: TextStyle(color: AppColors.textMuted),
              ),
            ),
          const SizedBox(height: 24),
          const SectionLabel('02 — DECLARATION VIDEO'),
          const SizedBox(height: 4),
          const Text(
            'Required',
            style: TextStyle(
              color: AppColors.warning,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Record or select the declaration video.',
            style: TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          AppButton(
            label: draft.declarationVideo == null
                ? 'Add Declaration Video'
                : 'Manage Declaration Video',
            onPressed: _busy ? null : _openDeclarationVideo,
          ),
          if (draft.declarationVideo != null) ...[
            const SizedBox(height: 12),
            _videoPreview(draft.declarationVideo!),
            const SizedBox(height: 8),
            Text(
              '${draft.declarationVideo!.fileName} · ${formatFileSize(draft.declarationVideo!.byteSize)} · ${draft.declarationVideo!.uploadState.label}',
              style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
            ),
            TextButton(
              onPressed: _busy
                  ? null
                  : () => _runBusy(() async {
                      draft.declarationVideo = null;
                      await _disposeVideo();
                      await _persist();
                    }),
              child: const Text('Remove'),
            ),
          ] else
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'No video attached.',
                style: TextStyle(color: AppColors.textMuted),
              ),
            ),
          const SizedBox(height: 24),
          const SectionLabel('03 — SUPPORTING DOCUMENTS'),
          const SizedBox(height: 8),
          const Text(
            'Attach applicable supporting documents.',
            style: TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          AppButton(
            label: draft.supportingDocuments.isEmpty
                ? 'Browse Documents'
                : 'Manage Documents (${draft.supportingDocuments.length})',
            variant: AppButtonVariant.secondary,
            onPressed: _busy ? null : _openSupportingDocuments,
          ),
          if (draft.supportingDocuments.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'No supporting documents attached.',
                style: TextStyle(color: AppColors.textMuted),
              ),
            )
          else
            ...draft.supportingDocuments.map(
              (doc) => ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(
                  Icons.insert_drive_file_outlined,
                  color: AppColors.primary,
                ),
                title: Text(doc.fileName),
                subtitle: Text(
                  '${formatFileSize(doc.byteSize)} · ${doc.uploadState.label}',
                ),
              ),
            ),
          const SizedBox(height: 28),
          AppButton(
            label: 'Continue to Review',
            onPressed: () {
              if (draft.ec8aImage == null || draft.declarationVideo == null) {
                showAppToast(
                  context,
                  message:
                      'Attach the EC8A image and declaration video before continuing.',
                  success: false,
                );
                return;
              }
              Navigator.of(
                context,
              ).pop({'action': 'review', 'draftId': draft.id});
            },
          ),
        ],
      ),
    );
  }

  Widget _imagePreview(EvidenceFile file) {
    if (kIsWeb || file.localPath.startsWith('web-memory://')) {
      return Container(
        height: 180,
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
        height: 200,
        width: double.infinity,
        fit: BoxFit.cover,
      ),
    );
  }

  Widget _videoPreview(EvidenceFile file) {
    final controller = _videoController;
    if (controller == null || !controller.value.isInitialized) {
      return Container(
        height: 160,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.border),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Text(
          'Video file ready: ${file.fileName}',
          textAlign: TextAlign.center,
          style: const TextStyle(color: AppColors.textMuted),
        ),
      );
    }
    return Column(
      children: [
        AspectRatio(
          aspectRatio: controller.value.aspectRatio == 0
              ? 16 / 9
              : controller.value.aspectRatio,
          child: VideoPlayer(controller),
        ),
        Row(
          children: [
            IconButton(
              onPressed: () {
                setState(() {
                  if (controller.value.isPlaying) {
                    controller.pause();
                  } else {
                    controller.play();
                  }
                });
              },
              icon: Icon(
                controller.value.isPlaying ? Icons.pause : Icons.play_arrow,
              ),
            ),
            Text(
              '${controller.value.position.inSeconds}s / ${controller.value.duration.inSeconds}s',
            ),
          ],
        ),
      ],
    );
  }
}
