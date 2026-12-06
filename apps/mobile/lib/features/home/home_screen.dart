import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/app_button.dart';
import '../../core/widgets/empty_view.dart';
import '../../core/widgets/status_indicator.dart';
import '../../shared/models/auth_session.dart';
import '../polling_unit_officer/polling_unit_officer_shell.dart';
import '../lga_admin/lga_admin_shell.dart';
import '../state_admin/state_admin_shell.dart';
import '../ward_supervisor/ward_supervisor_shell.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.user,
    required this.onSignOut,
    required this.api,
  });

  final AuthUser user;
  final Future<void> Function() onSignOut;
  final ApiClient api;

  @override
  Widget build(BuildContext context) {
    if (user.isStateAdmin) {
      return StateAdminShell(user: user, onSignOut: onSignOut, api: api);
    }
    if (user.isLgaAdmin) {
      return LgaAdminShell(user: user, onSignOut: onSignOut, api: api);
    }
    if (user.isWardSupervisor) {
      return WardSupervisorShell(user: user, onSignOut: onSignOut, api: api);
    }
    if (user.isPollingUnitOfficer) {
      return PollingUnitOfficerShell(user: user, onSignOut: onSignOut, api: api);
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Independent Collation'),
        actions: [
          TextButton(
            onPressed: () async => onSignOut(),
            child: const Text('Sign out'),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(24, 12, 24, 32),
        children: [
          Text(
            user.fullName,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: user.roles
                .map(
                  (role) => StatusIndicator(label: role.replaceAll('_', ' ')),
                )
                .toList(),
          ),
          const SizedBox(height: 28),
          const Text(
            'Field tools for results and evidence will appear here in later phases.',
            style: TextStyle(
              fontSize: 15,
              height: 1.5,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 28),
          const SizedBox(
            height: 280,
            child: EmptyView(
              title: 'No assignments yet',
              message: 'Assigned work will appear here when it is available.',
            ),
          ),
          AppButton(
            label: 'Sign out',
            variant: AppButtonVariant.secondary,
            onPressed: () async => onSignOut(),
          ),
        ],
      ),
    );
  }
}
