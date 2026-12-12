import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../network/api_client.dart';
import '../theme/app_colors.dart';

/// Loads verified evidence for a stored submission and shows the EC8A image
/// and declaration video when the server provides a download URL.
class VerifiedEvidenceSection extends StatefulWidget {
  const VerifiedEvidenceSection({
    super.key,
    required this.api,
    required this.submissionId,
  });

  final ApiClient api;
  final String submissionId;

  @override
  State<VerifiedEvidenceSection> createState() => _VerifiedEvidenceSectionState();
}

class _EvidencePreview {
  _EvidencePreview({
    required this.id,
    required this.type,
    required this.fileName,
    required this.status,
    this.downloadUrl,
    this.byteSize,
  });

  final String id;
  final String type;
  final String fileName;
  final String status;
  final String? downloadUrl;
  final int? byteSize;
}

class _VerifiedEvidenceSectionState extends State<VerifiedEvidenceSection> {
  bool _loading = true;
  String? _error;
  List<_EvidencePreview> _items = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(covariant VerifiedEvidenceSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.submissionId != widget.submissionId) {
      _load();
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final listed = await widget.api.listSubmissionEvidence(widget.submissionId);
      final rawItems = listed['items'];
      final previews = <_EvidencePreview>[];
      if (rawItems is List) {
        for (final raw in rawItems) {
          if (raw is! Map) continue;
          final row = Map<String, Object?>.from(raw);
          final id = row['id']?.toString() ?? '';
          if (id.isEmpty) continue;
          final downloadPath = row['downloadPath']?.toString();
          String? downloadUrl;
          if (downloadPath != null && downloadPath.isNotEmpty) {
            try {
              final auth = await widget.api.authorizeEvidenceDownload(id);
              downloadUrl = auth['downloadUrl']?.toString();
            } catch (error) {
              downloadUrl = null;
              _error ??= 'Evidence file could not be opened. $error';
            }
          }
          previews.add(
            _EvidencePreview(
              id: id,
              type: row['evidenceType']?.toString() ?? '',
              fileName: row['originalFilename']?.toString() ?? 'Evidence',
              status: row['uploadStatus']?.toString() ?? '',
              downloadUrl: downloadUrl,
              byteSize: row['fileSizeBytes'] is num
                  ? (row['fileSizeBytes'] as num).toInt()
                  : null,
            ),
          );
        }
      }
      if (!mounted) return;
      setState(() {
        _items = previews;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Stored evidence could not be loaded. $error';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 12),
        child: Row(
          children: [
            SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
            SizedBox(width: 12),
            Expanded(child: Text('Loading stored evidence…')),
          ],
        ),
      );
    }
    if (_items.isEmpty) {
      return Text(
        _error ?? 'No evidence is stored for this submission.',
        style: const TextStyle(color: AppColors.textMuted, height: 1.4),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_error != null) ...[
          Text(_error!, style: const TextStyle(color: AppColors.warning, height: 1.4)),
          const SizedBox(height: 8),
        ],
        ..._items.map(_tile),
      ],
    );
  }

  Widget _tile(_EvidencePreview item) {
    final label = switch (item.type) {
      'EC8A_IMAGE' => 'EC8A image',
      'DECLARATION_VIDEO' => 'Declaration video',
      _ => item.type.isEmpty ? 'Evidence' : item.type,
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(
            '${item.fileName} · ${item.status}',
            style: const TextStyle(color: AppColors.textMuted, fontSize: 13),
          ),
          const SizedBox(height: 8),
          if (item.downloadUrl == null)
            const Text(
              'This file is not available to view yet.',
              style: TextStyle(color: AppColors.textMuted),
            )
          else if (item.type == 'EC8A_IMAGE')
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.network(
                item.downloadUrl!,
                height: 220,
                width: double.infinity,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const Text(
                  'The stored EC8A image could not be displayed.',
                  style: TextStyle(color: AppColors.warning),
                ),
              ),
            )
          else if (item.type == 'DECLARATION_VIDEO')
            _VideoPreview(url: item.downloadUrl!)
          else
            Text(
              'Stored file ready (${item.byteSize ?? 0} bytes).',
              style: const TextStyle(color: AppColors.textMuted),
            ),
        ],
      ),
    );
  }
}

class _VideoPreview extends StatefulWidget {
  const _VideoPreview({required this.url});

  final String url;

  @override
  State<_VideoPreview> createState() => _VideoPreviewState();
}

class _VideoPreviewState extends State<_VideoPreview> {
  VideoPlayerController? _controller;
  String? _error;

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  Future<void> _play() async {
    final controller = VideoPlayerController.networkUrl(Uri.parse(widget.url));
    setState(() {
      _controller = controller;
      _error = null;
    });
    try {
      await controller.initialize();
      await controller.play();
      if (mounted) setState(() {});
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = 'The declaration video could not be played. $error');
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    if (controller != null && controller.value.isInitialized) {
      return AspectRatio(
        aspectRatio: controller.value.aspectRatio == 0
            ? 16 / 9
            : controller.value.aspectRatio,
        child: VideoPlayer(controller),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        OutlinedButton(onPressed: _play, child: const Text('Play declaration video')),
        if (_error != null) ...[
          const SizedBox(height: 8),
          Text(_error!, style: const TextStyle(color: AppColors.warning)),
        ],
      ],
    );
  }
}
