import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_logo.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, required this.onReady});

  final VoidCallback onReady;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    Future<void>.delayed(const Duration(milliseconds: 900), _finish);
  }

  void _finish() {
    if (!mounted) return;
    widget.onReady();
  }

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Center(
          child: Column(
            children: [
              Spacer(flex: 3),
              AppLogo(size: 72),
              SizedBox(height: 24),
              Text(
                'Election Management',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
              ),
              SizedBox(height: 4),
              Text(
                'System',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
              ),
              Spacer(flex: 3),
              SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(strokeWidth: 2.4),
              ),
              SizedBox(height: 12),
              Text(
                'Loading',
                style: TextStyle(fontSize: 13, color: AppColors.textMuted),
              ),
              SizedBox(height: 36),
            ],
          ),
        ),
      ),
    );
  }
}
