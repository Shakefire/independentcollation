import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

void showAppToast(
  BuildContext context, {
  required String message,
  bool success = true,
}) {
  final messenger = ScaffoldMessenger.of(context);
  messenger.hideCurrentSnackBar();
  messenger.showSnackBar(
    SnackBar(
      behavior: SnackBarBehavior.floating,
      backgroundColor: AppColors.background,
      elevation: 1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: AppColors.border),
      ),
      content: Text(
        message,
        style: TextStyle(
          color: success ? AppColors.success : AppColors.text,
          fontWeight: FontWeight.w600,
        ),
      ),
      duration: const Duration(seconds: 3),
    ),
  );
}
