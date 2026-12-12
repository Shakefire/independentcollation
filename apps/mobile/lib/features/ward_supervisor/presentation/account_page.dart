import 'package:flutter/material.dart';

import '../../../core/copy/branding.dart';
import '../../../core/errors/app_exception.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/status_tokens.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/confirmation_dialog.dart';
import '../../../core/widgets/status_indicator.dart';
import '../../../shared/models/auth_session.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';

class WardAccountPage extends StatelessWidget {
  const WardAccountPage({
    super.key,
    required this.user,
    required this.api,
    required this.onSignOut,
  });

  final AuthUser user;
  final ApiClient api;
  final Future<void> Function() onSignOut;

  Future<void> _changePassword(BuildContext context) async {
    final current = TextEditingController();
    final next = TextEditingController();
    final confirm = TextEditingController();
    String? error;
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.background,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                20,
                20,
                MediaQuery.viewInsetsOf(context).bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'Change password',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    PasswordCopy.guidance,
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 16),
                  AppTextField(
                    label: 'Current password',
                    controller: current,
                    obscureText: true,
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    label: 'New password',
                    controller: next,
                    obscureText: true,
                  ),
                  const SizedBox(height: 12),
                  AppTextField(
                    label: 'Confirm new password',
                    controller: confirm,
                    obscureText: true,
                  ),
                  if (error != null) ...[
                    const SizedBox(height: 8),
                    Text(error!, style: const TextStyle(color: AppColors.error)),
                  ],
                  const SizedBox(height: 16),
                  AppButton(
                    label: 'Update password',
                    onPressed: () async {
                      final policy = PasswordCopy.validateNewPassword(next.text);
                      if (policy != null) {
                        setModalState(() => error = policy);
                        return;
                      }
                      if (next.text != confirm.text) {
                        setModalState(() => error = PasswordCopy.confirmMismatch);
                        return;
                      }
                      try {
                        await api.changePassword(
                          currentPassword: current.text,
                          newPassword: next.text,
                        );
                        if (context.mounted) Navigator.pop(context, true);
                      } catch (e) {
                        setModalState(() {
                          error = e is AppException
                              ? e.message
                              : 'Could not update password.';
                        });
                      }
                    },
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    current.dispose();
    next.dispose();
    confirm.dispose();
    if (saved == true && context.mounted) {
      showAppToast(context, message: 'Password updated successfully.');
      await onSignOut();
    }
  }

  Future<void> _signOut(BuildContext context) async {
    final confirmed = await showAppConfirmDialog(
      context: context,
      title: 'Sign out',
      message: 'Sign out of Independent Collation?',
      confirmLabel: 'Sign out',
    );
    if (confirmed != true || !context.mounted) return;
    await onSignOut();
  }

  @override
  Widget build(BuildContext context) {
    final status = StatusTokens.fromAccountStatus(user.accountStatus);
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('My Account')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          Text(
            user.fullName,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            '${user.primaryRoleLabel} · ${user.assignedWardName ?? user.assignedLgaName ?? 'No ward assignment'}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: StatusIndicator(
              label: status.label,
              tone: status.kind == AppStatusKind.active
                  ? StatusTone.success
                  : status.kind == AppStatusKind.suspended
                      ? StatusTone.error
                      : StatusTone.neutral,
            ),
          ),
          const SizedBox(height: 20),
          const SectionLabel('PERSONAL INFORMATION'),
          const SizedBox(height: 12),
          _row('User ID', user.displayLoginId),
          _row('Email', user.email),
          _row('Role', user.primaryRoleLabel),
          _row('Account status', user.accountStatus),
          const SizedBox(height: 12),
          LockedField(
            label: 'Assigned jurisdiction',
            value: user.assignedWardName ?? user.assignedLgaName ?? 'No ward assignment',
          ),
          const SizedBox(height: 24),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.lock_outline, color: AppColors.primary),
            title: const Text('Change password'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _changePassword(context),
          ),
          const SizedBox(height: 24),
          AppButton(
            label: 'Sign out',
            variant: AppButtonVariant.secondary,
            onPressed: () => _signOut(context),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 120,
            child: Text(label, style: const TextStyle(color: AppColors.textMuted)),
          ),
          Expanded(
            child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}
