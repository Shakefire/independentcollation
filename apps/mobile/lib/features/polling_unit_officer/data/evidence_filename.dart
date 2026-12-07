import '../../../shared/models/auth_session.dart';
import '../models/polling_unit_officer_models.dart';

/// Builds a safe, human-readable evidence filename from authoritative context.
String buildEvidenceFileName({
  required AuthUser user,
  required ResultDraft draft,
  required String category,
  required String originalFileName,
  DateTime? capturedAt,
}) {
  final stamp = (capturedAt ?? DateTime.now().toUtc());
  final ts =
      '${stamp.year.toString().padLeft(4, '0')}'
      '${stamp.month.toString().padLeft(2, '0')}'
      '${stamp.day.toString().padLeft(2, '0')}_'
      '${stamp.hour.toString().padLeft(2, '0')}'
      '${stamp.minute.toString().padLeft(2, '0')}'
      '${stamp.second.toString().padLeft(2, '0')}';

  final ext = _extensionOf(originalFileName);
  final categoryToken = switch (category.toUpperCase()) {
    'EC8A_IMAGE' || 'EC8A' => 'EC8A',
    'DECLARATION_VIDEO' || 'DECLARATION' => 'DECLARATION',
    'SUPPORTING_DOCUMENT' || 'SUPPORTING' => 'SUPPORTING',
    _ => _sanitize(category).toUpperCase(),
  };

  final parts = <String>[
    _sanitize(user.assignedStateName ?? 'STATE'),
    _sanitize(user.assignedLgaName ?? 'LGA'),
    _sanitize(user.assignedWardName ?? 'WARD'),
    _sanitize(user.assignedPollingUnitName ?? user.assignedPollingUnitId ?? 'PU'),
    _sanitize(draft.electionName ?? draft.electionId),
    _sanitize(draft.contest),
    categoryToken,
    ts,
  ];

  final base = parts.where((p) => p.isNotEmpty).join('_');
  return ext.isEmpty ? base : '$base.$ext';
}

String _extensionOf(String name) {
  final i = name.lastIndexOf('.');
  if (i < 0 || i == name.length - 1) return '';
  final ext = name.substring(i + 1).toLowerCase();
  return RegExp(r'^[a-z0-9]{1,8}$').hasMatch(ext) ? ext : '';
}

String _sanitize(String input) {
  final cleaned = input
      .trim()
      .toUpperCase()
      .replaceAll(RegExp(r'[^A-Z0-9]+'), '-')
      .replaceAll(RegExp(r'-+'), '-')
      .replaceAll(RegExp(r'^-|-$'), '');
  if (cleaned.isEmpty) return 'X';
  return cleaned.length > 40 ? cleaned.substring(0, 40) : cleaned;
}
