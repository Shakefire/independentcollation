import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/app_toast.dart';
import '../../../core/widgets/confirmation_dialog.dart';
import '../data/ward_supervisor_store.dart';
import '../widgets/ward_supervisor_widgets.dart';

class WardAccountPage extends StatelessWidget {
  const WardAccountPage({super.key, required this.onSignOut});

  final Future<void> Function() onSignOut;

  Future<void> _changePassword(BuildContext context) async {
    final current = TextEditingController();
    final next = TextEditingController();
    final confirm = TextEditingController();
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.background,
      builder: (context) {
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
              const SizedBox(height: 16),
              AppButton(
                label: 'Update password',
                onPressed: () {
                  if (next.text.length < 8 || next.text != confirm.text) return;
                  Navigator.pop(context, true);
                },
              ),
            ],
          ),
        );
      },
    );
    current.dispose();
    next.dispose();
    confirm.dispose();
    if (saved == true && context.mounted) {
      showAppToast(
        context,
        message: 'Password change will sync when the account API is available.',
      );
    }
  }

  Future<void> _signOut(BuildContext context) async {
    final confirmed = await showAppConfirmDialog(
      context: context,
      title: 'Sign out',
      message: 'Sign out of the Election Management System?',
      confirmLabel: 'Sign out',
    );
    if (confirmed != true || !context.mounted) return;
    await onSignOut();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('My Account')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          Text(
            WardSupervisorStore.supervisorName,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            'Ward Supervisor · ${WardSupervisorStore.assignedWardName} Ward · ${WardSupervisorStore.assignedLgaName} LGA',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 20),
          const SectionLabel('PERSONAL INFORMATION'),
          const SizedBox(height: 12),
          _row('User ID', WardSupervisorStore.supervisorUserId),
          _row('Phone', WardSupervisorStore.supervisorPhone),
          _row('Email', WardSupervisorStore.supervisorEmail),
          _row('Role', 'Ward Supervisor'),
          const SizedBox(height: 12),
          LockedField(
            label: 'Assigned jurisdiction',
            value:
                '${WardSupervisorStore.assignedWardName} Ward · ${WardSupervisorStore.assignedLgaName} LGA · ${WardSupervisorStore.assignedStateName}',
          ),
          const SizedBox(height: 24),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.lock_outline, color: AppColors.primary),
            title: const Text('Change password'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => _changePassword(context),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.help_outline, color: AppColors.primary),
            title: const Text('Help and support'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => showAppToast(
              context,
              message: 'Contact your LGA Admin for operational support.',
            ),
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
          ),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
