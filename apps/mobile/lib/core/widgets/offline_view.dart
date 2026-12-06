import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'status_view.dart';

class OfflineView extends StatelessWidget {
  const OfflineView({
    super.key,
    this.onRetry,
    this.savedWorkIsSafe = false,
  });

  final VoidCallback? onRetry;
  final bool savedWorkIsSafe;

  @override
  Widget build(BuildContext context) {
    return StatusView(
      icon: Icons.wifi_off_outlined,
      iconColor: AppColors.textMuted,
      title: "You're offline.",
      message: 'Check your connection and try again.',
      primaryLabel: onRetry == null ? null : 'Try again',
      onPrimary: onRetry,
      footer: savedWorkIsSafe ? 'Your saved work is safe.' : null,
    );
  }
}
