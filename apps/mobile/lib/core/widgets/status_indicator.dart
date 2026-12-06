import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

enum StatusTone { neutral, success, warning, error }

class StatusIndicator extends StatelessWidget {
  const StatusIndicator({
    super.key,
    required this.label,
    this.tone = StatusTone.neutral,
  });

  final String label;
  final StatusTone tone;

  @override
  Widget build(BuildContext context) {
    final colors = switch (tone) {
      StatusTone.success => (AppColors.success, const Color(0xFFE8F6EE)),
      StatusTone.warning => (AppColors.warning, const Color(0xFFFFF4E5)),
      StatusTone.error => (AppColors.error, const Color(0xFFFEECEC)),
      StatusTone.neutral => (AppColors.textMuted, AppColors.primarySoft),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: colors.$2,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: colors.$1,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
