import 'package:flutter/material.dart';

import '../../../core/errors/app_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_logo.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/error_view.dart';
import '../../../core/widgets/loading_view.dart';
import '../../../core/widgets/offline_view.dart';
import '../auth_repository.dart';

enum _LoginPhase { form, loading, authError, offline }

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.auth,
    required this.onSignedIn,
    this.publicPortalUrl,
  });

  final AuthRepository auth;
  final VoidCallback onSignedIn;
  final String? publicPortalUrl;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _userId = TextEditingController();
  final _password = TextEditingController();
  final _formKey = GlobalKey<FormState>();

  _LoginPhase _phase = _LoginPhase.form;
  bool _obscure = true;
  String? _userIdError;
  String? _passwordError;
  String? _formError;

  @override
  void dispose() {
    _userId.dispose();
    _password.dispose();
    super.dispose();
  }

  bool _validate() {
    final userId = _userId.text.trim();
    final password = _password.text;
    setState(() {
      _userIdError = userId.isEmpty ? 'Enter your User ID.' : null;
      _passwordError = password.isEmpty ? 'Enter your password.' : null;
      _formError = null;
    });
    return _userIdError == null && _passwordError == null;
  }

  Future<void> _submit() async {
    if (_phase == _LoginPhase.loading) return;
    if (!_validate()) return;

    setState(() => _phase = _LoginPhase.loading);
    try {
      await widget.auth.login(_userId.text, _password.text);
      if (!mounted) return;
      widget.onSignedIn();
    } on AppException catch (error) {
      if (!mounted) return;
      if (error.code == 'NETWORK') {
        setState(() => _phase = _LoginPhase.offline);
        return;
      }
      setState(() {
        _phase = _LoginPhase.authError;
        _formError =
            'Unable to sign in. Check your User ID and password and try again.';
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _phase = _LoginPhase.authError;
        _formError =
            'Unable to sign in. Check your User ID and password and try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return switch (_phase) {
      _LoginPhase.loading => const Scaffold(body: LoadingView()),
      _LoginPhase.offline => Scaffold(
        body: OfflineView(
          onRetry: () => setState(() => _phase = _LoginPhase.form),
        ),
      ),
      _LoginPhase.authError => Scaffold(
        body: ErrorView(
          title: 'Unable to sign in',
          message:
              _formError ??
              'Unable to sign in. Check your User ID and password and try again.',
          onRetry: () => setState(() => _phase = _LoginPhase.form),
        ),
      ),
      _LoginPhase.form => _buildForm(context),
    };
  }

  Widget _buildForm(BuildContext context) {
    final bottom = MediaQuery.viewInsetsOf(context).bottom;
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: AnimatedPadding(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
          padding: EdgeInsets.only(bottom: bottom),
          child: Form(
            key: _formKey,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
              children: [
                const AppLogo(size: 56),
                const SizedBox(height: 28),
                const Text(
                  'Welcome to Independent Collation',
                  style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Sign in with your assigned User ID and password.',
                  style: TextStyle(fontSize: 16, color: AppColors.textMuted),
                ),
                const SizedBox(height: 32),
                AppTextField(
                  label: 'User ID',
                  controller: _userId,
                  hint: 'Enter your User ID',
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.username],
                  errorText: _userIdError,
                  onChanged: (_) {
                    if (_userIdError != null)
                      setState(() => _userIdError = null);
                  },
                ),
                const SizedBox(height: 18),
                AppTextField(
                  label: 'Password',
                  controller: _password,
                  hint: 'Enter your password',
                  obscureText: _obscure,
                  textInputAction: TextInputAction.done,
                  autofillHints: const [AutofillHints.password],
                  errorText: _passwordError,
                  onToggleObscure: () => setState(() => _obscure = !_obscure),
                  onChanged: (_) {
                    if (_passwordError != null)
                      setState(() => _passwordError = null);
                  },
                ),
                const SizedBox(height: 28),
                AppButton(label: 'Sign in', onPressed: _submit),
                const SizedBox(height: 28),
                const Text(
                  'If you cannot sign in, contact an authorised administrator to reset your password.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, color: AppColors.textMuted),
                ),
                if (widget.publicPortalUrl != null) ...[
                  const SizedBox(height: 18),
                  TextButton(
                    onPressed: () {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text(
                            'Open the public portal from your browser.',
                          ),
                        ),
                      );
                    },
                    child: const Text('PUBLIC PORTAL'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

}
