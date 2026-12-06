import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'status_view.dart';

class SessionExpiredView extends StatelessWidget {
  const SessionExpiredView({super.key, required this.onSignIn});

  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    return StatusView(
      icon: Icons.lock_outline,
      iconColor: AppColors.primary,
      title: 'Your session has expired. Sign in again.',
      message: 'Sign in again to continue.',
      primaryLabel: 'Sign in',
      onPrimary: onSignIn,
    );
  }
}
