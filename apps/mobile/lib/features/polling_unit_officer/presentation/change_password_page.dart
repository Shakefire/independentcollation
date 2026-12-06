import 'package:flutter/material.dart';

import '../../../core/copy/branding.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/app_toast.dart';

class ChangePasswordPage extends StatefulWidget {
  const ChangePasswordPage({super.key});

  @override
  State<ChangePasswordPage> createState() => _ChangePasswordPageState();
}

class _ChangePasswordPageState extends State<ChangePasswordPage> {
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _obscure = true;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  void _submit() {
    setState(() => _error = null);
    if (_current.text.isEmpty) {
      setState(() => _error = 'Enter your current password.');
      return;
    }
    final policyError = PasswordCopy.validateNewPassword(_next.text);
    if (policyError != null) {
      setState(() => _error = policyError);
      return;
    }
    if (_next.text != _confirm.text) {
      setState(() => _error = PasswordCopy.confirmMismatch);
      return;
    }
    if (_current.text == _next.text) {
      setState(() => _error = PasswordCopy.mustDiffer);
      return;
    }
    showAppToast(
      context,
      message: 'Password change will sync when the account API is available.',
    );
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Change Password')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
        children: [
          Text(
            PasswordCopy.guidance,
            style: const TextStyle(fontSize: 14, color: AppColors.textMuted),
          ),
          const SizedBox(height: 16),
          AppTextField(
            label: 'Current password',
            controller: _current,
            obscureText: _obscure,
          ),
          const SizedBox(height: 12),
          AppTextField(
            label: 'New password',
            controller: _next,
            obscureText: _obscure,
          ),
          const SizedBox(height: 12),
          AppTextField(
            label: 'Confirm password',
            controller: _confirm,
            obscureText: _obscure,
          ),
          const SizedBox(height: 8),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Show passwords'),
            value: !_obscure,
            onChanged: (value) => setState(() => _obscure = !value),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(
              _error!,
              style: const TextStyle(color: AppColors.danger, fontSize: 14),
            ),
          ],
          const SizedBox(height: 16),
          AppButton(label: 'Update password', onPressed: _submit),
        ],
      ),
    );
  }
}
