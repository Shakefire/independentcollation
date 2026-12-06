import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';

enum OfficerPermissionKind { camera, microphone }

/// Shared system-state dialogs for the Polling Unit Officer experience.
class OfficerSystemDialogs {
  OfficerSystemDialogs._();

  static Future<void> showFileTooLarge(
    BuildContext context, {
    required String maxSizeLabel,
  }) {
    return _show(
      context,
      title: 'File Cannot Be Attached',
      message:
          'The selected file exceeds the maximum allowed file size ($maxSizeLabel). Choose a smaller file.',
      primaryLabel: 'Choose Another File',
    );
  }

  static Future<void> showUnsupportedFile(BuildContext context) {
    return _show(
      context,
      title: 'File Type Not Supported',
      message:
          'Choose an image, video or document format supported by the application.',
      primaryLabel: 'Choose Another File',
    );
  }

  static Future<void> showStorageUnavailable(BuildContext context) {
    return _show(
      context,
      title: 'Unable to Save File',
      message:
          'Your device could not save this file. Check available storage and try again.',
      primaryLabel: 'Retry',
    );
  }

  static Future<void> showPermissionRequired(
    BuildContext context, {
    required OfficerPermissionKind kind,
  }) {
    final isCamera = kind == OfficerPermissionKind.camera;
    return _show(
      context,
      title: isCamera
          ? 'Camera Access Required'
          : 'Microphone Access Required',
      message: isCamera
          ? 'Allow camera access in your device settings to capture the completed EC8A form.'
          : 'Allow microphone access in your device settings to record the declaration video.',
      primaryLabel: 'Cancel',
    );
  }

  static Future<bool> showUnsavedChanges(BuildContext context) async {
    final result = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Unsaved Changes'),
        content: const Text(
          'You have changes that have not been saved. Would you like to save them before leaving?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, 'continue'),
            child: const Text('Continue Editing'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, 'save'),
            child: const Text('Save Draft and Exit'),
          ),
        ],
      ),
    );
    return result == 'save';
  }

  static Future<void> showSubmissionInProgress(
    BuildContext context, {
    VoidCallback? onViewProgress,
  }) {
    return _show(
      context,
      title: 'Submission in Progress',
      message:
          'This result is already being submitted. Wait for the current process to finish before retrying.',
      primaryLabel: onViewProgress == null ? 'OK' : 'View Progress',
      onPrimary: onViewProgress,
    );
  }

  static Future<void> showSubmissionLocked(
    BuildContext context, {
    required String reference,
    VoidCallback? onViewSubmission,
  }) {
    return _show(
      context,
      title: 'Submission Already Confirmed',
      message:
          'This result has been received successfully and can no longer be edited from this account.\n\nReference: $reference',
      primaryLabel: onViewSubmission == null ? 'OK' : 'View Submission',
      onPrimary: onViewSubmission,
    );
  }

  static Future<void> _show(
    BuildContext context, {
    required String title,
    required String message,
    required String primaryLabel,
    VoidCallback? onPrimary,
  }) {
    return showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(message, style: const TextStyle(height: 1.45)),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(context);
              onPrimary?.call();
            },
            child: Text(primaryLabel),
          ),
        ],
      ),
    );
  }
}

class OfficerLoadingBody extends StatelessWidget {
  const OfficerLoadingBody({super.key});

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 28),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 16),
            Text(
              'Loading',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
            ),
            SizedBox(height: 8),
            Text(
              'Please wait while your information is being retrieved.',
              textAlign: TextAlign.center,
              style: TextStyle(color: AppColors.textMuted, height: 1.45),
            ),
          ],
        ),
      ),
    );
  }
}

class OfficerSessionExpiredPage extends StatelessWidget {
  const OfficerSessionExpiredPage({super.key, required this.onSignIn});

  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28),
          child: Column(
            children: [
              const Spacer(flex: 2),
              const Icon(Icons.lock_outline, size: 48, color: AppColors.primary),
              const SizedBox(height: 20),
              const Text(
                'Your Session Has Expired',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              const Text(
                'Please sign in again to continue. Your locally saved drafts remain available on this device.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: AppColors.textMuted,
                  height: 1.45,
                  fontSize: 16,
                ),
              ),
              const SizedBox(height: 28),
              AppButton(label: 'Sign In', onPressed: onSignIn),
              const Spacer(flex: 3),
            ],
          ),
        ),
      ),
    );
  }
}

class OfficerAccessDeniedPage extends StatelessWidget {
  const OfficerAccessDeniedPage({super.key, required this.onReturnHome});

  final VoidCallback onReturnHome;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28),
          child: Column(
            children: [
              const Spacer(flex: 2),
              const Icon(
                Icons.lock_outline,
                size: 48,
                color: AppColors.warning,
              ),
              const SizedBox(height: 20),
              const Text(
                'Access Not Available',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              const Text(
                'You do not have permission to access this information. You can only work with your assigned polling unit.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: AppColors.textMuted,
                  height: 1.45,
                  fontSize: 16,
                ),
              ),
              const SizedBox(height: 28),
              AppButton(label: 'Return Home', onPressed: onReturnHome),
              const Spacer(flex: 3),
            ],
          ),
        ),
      ),
    );
  }
}
