import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'status_view.dart';

class SuccessView extends StatelessWidget {
  const SuccessView({
    super.key,
    required this.title,
    required this.message,
    required this.actionLabel,
    required this.onAction,
  });

  final String title;
  final String message;
  final String actionLabel;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    return StatusView(
      icon: Icons.check_circle_outline,
      iconColor: AppColors.success,
      title: title,
      message: message,
      primaryLabel: actionLabel,
      onPrimary: onAction,
    );
  }
}
