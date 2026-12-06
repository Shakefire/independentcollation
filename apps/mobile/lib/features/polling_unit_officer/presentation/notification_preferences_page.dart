import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_toast.dart';
import '../data/polling_unit_officer_store.dart';

class NotificationPreferencesPage extends StatefulWidget {
  const NotificationPreferencesPage({super.key});

  @override
  State<NotificationPreferencesPage> createState() =>
      _NotificationPreferencesPageState();
}

class _NotificationPreferencesPageState
    extends State<NotificationPreferencesPage> {
  late final prefs = PollingUnitOfficerStore.instance.notificationPreferences;

  Future<void> _save() async {
    await PollingUnitOfficerStore.instance.saveNotificationPreferences();
    if (!mounted) return;
    showAppToast(context, message: 'Notification preferences saved on this device.');
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Notification Settings')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Push notifications'),
            value: prefs.pushEnabled,
            onChanged: (value) => setState(() => prefs.pushEnabled = value),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Submission updates'),
            value: prefs.submissionUpdates,
            onChanged: (value) => setState(() => prefs.submissionUpdates = value),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Election updates'),
            value: prefs.electionUpdates,
            onChanged: (value) => setState(() => prefs.electionUpdates = value),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Sync and upload issues'),
            value: prefs.syncIssues,
            onChanged: (value) => setState(() => prefs.syncIssues = value),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Account security'),
            value: prefs.accountSecurity,
            onChanged: (value) => setState(() => prefs.accountSecurity = value),
          ),
          const SizedBox(height: 20),
          AppButton(label: 'Save Preferences', onPressed: _save),
        ],
      ),
    );
  }
}
