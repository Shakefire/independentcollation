import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'status_view.dart';

class ErrorView extends StatelessWidget {
  const ErrorView({
    super.key,
    this.title = 'Something went wrong',
    this.message = "We couldn't complete your request.",
    this.onRetry,
    this.onBack,
  });

  final String title;
  final String message;
  final VoidCallback? onRetry;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return StatusView(
      icon: Icons.error_outline,
      iconColor: AppColors.error,
      title: title,
      message: message,
      primaryLabel: onRetry == null ? null : 'Try again',
      onPrimary: onRetry,
      secondaryLabel: onBack == null ? null : 'Go back',
      onSecondary: onBack,
    );
  }
}
