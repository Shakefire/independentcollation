import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'app_logo.dart';

class LoadingView extends StatelessWidget {
  const LoadingView({
    super.key,
    this.title = 'Signing in',
    this.message = 'Please wait a moment',
    this.showLogo = true,
  });

  final String title;
  final String message;
  final bool showLogo;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (showLogo) ...[
                const AppLogo(size: 56),
                const SizedBox(height: 28),
              ],
              Text(
                title,
                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 20),
              const SizedBox(
                width: 28,
                height: 28,
                child: CircularProgressIndicator(strokeWidth: 2.6),
              ),
              const SizedBox(height: 18),
              Text(
                message,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 15, color: AppColors.textMuted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
