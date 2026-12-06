import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../data/evidence_picker.dart';
import '../models/polling_unit_officer_models.dart';
import 'officer_system_dialogs.dart';

/// Screen 10 — record or select the declaration video.
class DeclarationVideoPage extends StatefulWidget {
  const DeclarationVideoPage({super.key, this.existing});

  final EvidenceFile? existing;

  @override
  State<DeclarationVideoPage> createState() => _DeclarationVideoPageState();
}

class _DeclarationVideoPageState extends State<DeclarationVideoPage> {
  final _picker = EvidencePicker();
  EvidenceFile? _file;
  VideoPlayerController? _controller;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _file = widget.existing;
    _initVideo();
  }

  Future<void> _initVideo() async {
    final path = _file?.localPath;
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
    setState(() => _controller = controller);
  }

  Future<void> _disposeVideo() async {
    final controller = _controller;
    _controller = null;
    await controller?.dispose();
  }

  @override
  void dispose() {
    _disposeVideo();
    super.dispose();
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

  Future<void> _run(Future<EvidenceFile?> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final file = await action();
      if (file == null) return;
      setState(() => _file = file);
      await _initVideo();
    } catch (error) {
      await _handlePickError(error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final file = _file;
    final controller = _controller;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Declaration Video')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          const Text(
            'RESULT DECLARATION RECORDING',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: AppColors.primary,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Record or select the video showing the result declaration.',
            style: TextStyle(height: 1.45),
          ),
          const SizedBox(height: 20),
          Row(
            children: [
              Expanded(
                child: AppButton(
                  label: 'Record Video',
                  loading: _busy,
                  onPressed: _busy
                      ? null
                      : () => _run(_picker.recordDeclarationVideo),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: AppButton(
                  label: 'Choose Existing Video',
                  variant: AppButtonVariant.secondary,
                  onPressed: _busy
                      ? null
                      : () => _run(_picker.chooseDeclarationVideo),
                ),
              ),
            ],
          ),
          if (file != null) ...[
            const SizedBox(height: 24),
            const Text(
              'VIDEO PREVIEW',
              style: TextStyle(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            if (controller != null && controller.value.isInitialized)
              Column(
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
                          controller.value.isPlaying
                              ? Icons.pause
                              : Icons.play_arrow,
                        ),
                      ),
                      Text(
                        'Duration: ${controller.value.duration.inSeconds}s',
                      ),
                    ],
                  ),
                ],
              )
            else
              Container(
                height: 140,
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
              ),
            const SizedBox(height: 8),
            Text(
              'File: ${file.fileName} · ${formatFileSize(file.byteSize)}',
              style: const TextStyle(color: AppColors.textMuted),
            ),
            const SizedBox(height: 16),
            AppButton(
              label: 'Use This Video',
              onPressed: () => Navigator.of(context).pop(file),
            ),
            TextButton(
              onPressed: () async {
                await _disposeVideo();
                setState(() => _file = null);
              },
              child: const Text('Remove Video'),
            ),
          ],
        ],
      ),
    );
  }
}
