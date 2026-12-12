import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/status_tokens.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/confirmation_dialog.dart';
import '../../../core/widgets/status_indicator.dart';
import '../../../shared/models/auth_session.dart';
import '../data/polling_unit_officer_store.dart';
import 'assigned_polling_unit_page.dart';
import 'change_password_page.dart';
import 'help_centre_page.dart';
import 'notification_preferences_page.dart';
import 'personal_information_page.dart';

class OfficerAccountPage extends StatelessWidget {
  const OfficerAccountPage({
    super.key,
    required this.user,
    required this.onSignOut,
  });

  final AuthUser user;
  final Future<void> Function() onSignOut;

  @override
  Widget build(BuildContext context) {
    final status = StatusTokens.fromAccountStatus(user.accountStatus);
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
      children: [
        const CircleAvatar(
          radius: 36,
          backgroundColor: AppColors.primarySoft,
          child: Icon(Icons.person, size: 36, color: AppColors.primary),
        ),
        const SizedBox(height: 12),
        Text(
          user.primaryRoleLabel,
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 4),
        Text(
          user.fullName,
          style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          'User ID:\n${user.displayLoginId}',
          style: const TextStyle(color: AppColors.textMuted, height: 1.4),
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StatusIndicator(
            label: status.label,
            tone: switch (status.kind) {
              AppStatusKind.active ||
              AppStatusKind.confirmed ||
              AppStatusKind.published => StatusTone.success,
              AppStatusKind.suspended ||
              AppStatusKind.failed ||
              AppStatusKind.rejected => StatusTone.error,
              AppStatusKind.pending || AppStatusKind.waitingToSync =>
                StatusTone.warning,
              _ => StatusTone.neutral,
            },
          ),
        ),
        const SizedBox(height: 24),
        const Text(
          'MY DETAILS',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.5,
            color: AppColors.textMuted,
          ),
        ),
        const SizedBox(height: 8),
        _tile(
          context,
          icon: Icons.badge_outlined,
          title: 'Personal Information',
          page: PersonalInformationPage(user: user),
        ),
        _tile(
          context,
          icon: Icons.location_on_outlined,
          title: 'Assigned Polling Unit',
          page: AssignedPollingUnitPage(user: user),
        ),
        _tile(
          context,
          icon: Icons.lock_outline,
          title: 'Security and Password',
          page: ChangePasswordPage(
            user: user,
            onPasswordChanged: onSignOut,
          ),
        ),
        _tile(
          context,
          icon: Icons.notifications_outlined,
          title: 'Notification Preferences',
          page: const NotificationPreferencesPage(),
        ),
        _tile(
          context,
          icon: Icons.help_outline,
          title: 'Help and Support',
          page: const HelpCentrePage(),
        ),
        const SizedBox(height: 24),
        const Text(
          'APP INFORMATION',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.5,
            color: AppColors.textMuted,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          'App Version: ${PollingUnitOfficerStore.appVersion}',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 28),
        AppButton(
          label: 'Sign Out',
          variant: AppButtonVariant.secondary,
          onPressed: () async {
            final confirmed = await showAppConfirmDialog(
              context: context,
              title: 'Sign out',
              message: 'Sign out of Independent Collation?',
              confirmLabel: 'Sign out',
            );
            if (confirmed == true && context.mounted) await onSignOut();
          },
        ),
      ],
    );
  }

  Widget _tile(
    BuildContext context, {
    required IconData icon,
    required String title,
    required Widget page,
  }) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(icon, color: AppColors.primary),
      title: Text(title),
      trailing: const Icon(Icons.chevron_right),
      onTap: () async {
        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
      },
    );
  }
}

void showAccountToast(BuildContext context, String message) {
  showAppToast(context, message: message);
}
