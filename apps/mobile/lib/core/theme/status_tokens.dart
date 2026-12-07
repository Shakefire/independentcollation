import 'package:flutter/material.dart';

import 'app_colors.dart';

/// Central semantic status → colour mapping for Independent Collation.
/// Always pair with a text label; never rely on colour alone.
enum AppStatusKind {
  draft,
  pending,
  waitingToSync,
  syncing,
  processing,
  confirmed,
  published,
  active,
  inactive,
  failed,
  rejected,
  suspended,
  closed,
  withdrawn,
  expired,
  neutral,
}

class StatusVisual {
  const StatusVisual({
    required this.kind,
    required this.label,
    required this.foreground,
    required this.background,
  });

  final AppStatusKind kind;
  final String label;
  final Color foreground;
  final Color background;
}

class StatusTokens {
  StatusTokens._();

  static const Color _greenFg = AppColors.success;
  static const Color _greenBg = Color(0xFFE8F6EE);
  static const Color _amberFg = AppColors.warning;
  static const Color _amberBg = Color(0xFFFFF4E5);
  static const Color _redFg = AppColors.error;
  static const Color _redBg = Color(0xFFFEECEC);
  static const Color _blueFg = Color(0xFF1D4ED8);
  static const Color _blueBg = Color(0xFFE8EEF9);
  static const Color _greyFg = AppColors.textMuted;
  static const Color _greyBg = AppColors.primarySoft;

  static StatusVisual of(AppStatusKind kind, {String? labelOverride}) {
    final base = switch (kind) {
      AppStatusKind.draft => (
        label: 'Draft',
        fg: _greyFg,
        bg: _greyBg,
      ),
      AppStatusKind.pending => (
        label: 'Pending',
        fg: _amberFg,
        bg: _amberBg,
      ),
      AppStatusKind.waitingToSync => (
        label: 'Waiting to sync',
        fg: _blueFg,
        bg: _blueBg,
      ),
      AppStatusKind.syncing => (
        label: 'Syncing',
        fg: _blueFg,
        bg: _blueBg,
      ),
      AppStatusKind.processing => (
        label: 'Processing',
        fg: _blueFg,
        bg: _blueBg,
      ),
      AppStatusKind.confirmed => (
        label: 'Confirmed',
        fg: _greenFg,
        bg: _greenBg,
      ),
      AppStatusKind.published => (
        label: 'Published',
        fg: _greenFg,
        bg: _greenBg,
      ),
      AppStatusKind.active => (
        label: 'Active',
        fg: _greenFg,
        bg: _greenBg,
      ),
      AppStatusKind.inactive => (
        label: 'Inactive',
        fg: _greyFg,
        bg: _greyBg,
      ),
      AppStatusKind.failed => (
        label: 'Failed',
        fg: _redFg,
        bg: _redBg,
      ),
      AppStatusKind.rejected => (
        label: 'Rejected',
        fg: _redFg,
        bg: _redBg,
      ),
      AppStatusKind.suspended => (
        label: 'Suspended',
        fg: _redFg,
        bg: _redBg,
      ),
      AppStatusKind.closed => (
        label: 'Closed',
        fg: _greyFg,
        bg: _greyBg,
      ),
      AppStatusKind.withdrawn => (
        label: 'Withdrawn',
        fg: _redFg,
        bg: _redBg,
      ),
      AppStatusKind.expired => (
        label: 'Expired',
        fg: _greyFg,
        bg: _greyBg,
      ),
      AppStatusKind.neutral => (
        label: 'Status',
        fg: _greyFg,
        bg: _greyBg,
      ),
    };
    return StatusVisual(
      kind: kind,
      label: labelOverride ?? base.label,
      foreground: base.fg,
      background: base.bg,
    );
  }

  /// Map backend / local submission statuses onto semantic tokens.
  static StatusVisual fromRawStatus(String raw, {String? labelOverride}) {
    final key = raw.trim().toLowerCase().replaceAll(' ', '_');
    final kind = switch (key) {
      'draft' || 'saved' => AppStatusKind.draft,
      'pending' || 'awaiting' => AppStatusKind.pending,
      'pending_sync' || 'waitingtosync' || 'waiting_to_sync' || 'pendingsync' =>
        AppStatusKind.waitingToSync,
      'syncing' || 'submitting' || 'uploading' => AppStatusKind.syncing,
      'processing' || 'verifying' => AppStatusKind.processing,
      'confirmed' || 'submitted' || 'complete' || 'accepted' || 'result_accepted' =>
        AppStatusKind.confirmed,
      'published' => AppStatusKind.published,
      'active' || 'open' => AppStatusKind.active,
      'inactive' || 'not_available' => AppStatusKind.inactive,
      'failed' || 'error' || 'needs_attention' => AppStatusKind.failed,
      'rejected' || 'blocked' => AppStatusKind.rejected,
      'suspended' => AppStatusKind.suspended,
      'closed' => AppStatusKind.closed,
      'withdrawn' => AppStatusKind.withdrawn,
      'expired' => AppStatusKind.expired,
      _ => AppStatusKind.neutral,
    };
    return of(kind, labelOverride: labelOverride);
  }

  static StatusVisual fromAccountStatus(String status) {
    return switch (status.toLowerCase()) {
      'active' => of(AppStatusKind.active),
      'inactive' => of(AppStatusKind.inactive),
      'suspended' => of(AppStatusKind.suspended),
      'deleted' => of(AppStatusKind.closed, labelOverride: 'Deleted'),
      _ => of(AppStatusKind.neutral, labelOverride: status),
    };
  }
}
