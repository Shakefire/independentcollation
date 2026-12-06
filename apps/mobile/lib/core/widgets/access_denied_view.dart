import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'status_view.dart';

class AccessDeniedView extends StatelessWidget {
  const AccessDeniedView({super.key, required this.onBack});

  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return StatusView(
      icon: Icons.lock_outline,
      iconColor: AppColors.warning,
      title: 'Access restricted',
      message: "You don't have permission to access this page.",
      primaryLabel: 'Go back',
      onPrimary: onBack,
    );
  }
}
