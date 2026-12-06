import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/app_button.dart';
import '../../../../core/widgets/app_text_field.dart';
import '../../../../core/widgets/app_toast.dart';
import '../../../../shared/models/auth_session.dart';
import '../../../admin_shared/admin_users_repository.dart';
import '../../../state_admin/models/state_admin_models.dart';
import '../../widgets/ward_supervisor_widgets.dart';

class WardCreateUserPage extends StatefulWidget {
  const WardCreateUserPage({
    super.key,
    required this.api,
    required this.authUser,
  });

  final ApiClient api;
  final AuthUser authUser;

  @override
  State<WardCreateUserPage> createState() => _WardCreateUserPageState();
}

class _WardCreateUserPageState extends State<WardCreateUserPage> {
  int _step = 0;
  bool _submitting = false;

  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();

  String? _nameError;
  String? _phoneError;
  String? _emailError;
  String? _puId;

  late final AdminUsersRepository _repo = AdminUsersRepository(widget.api);
  List<GeoPollingUnit> _pus = const [];
  bool _geoLoading = false;

  String? _createdUserId;
  String? _tempPassword;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _email.dispose();
    super.dispose();
  }

  bool _validatePersonal() {
    final email = _email.text.trim();
    setState(() {
      _nameError = _name.text.trim().isEmpty
          ? "Enter the officer's full name."
          : null;
      _phoneError = _phone.text.trim().isEmpty ? 'Enter a phone number.' : null;
      _emailError = email.isEmpty
          ? 'Enter an email address.'
          : (!email.contains('@') ? 'Enter a valid email address.' : null);
    });
    return _nameError == null && _phoneError == null && _emailError == null;
  }

  Future<void> _loadPus() async {
    final wardId = widget.authUser.assignedWardId;
    if (wardId == null || _pus.isNotEmpty) return;
    setState(() => _geoLoading = true);
    try {
      final pus = await _repo.fetchPollingUnits(wardId);
      if (!mounted) return;
      setState(() {
        _pus = pus;
        _geoLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _geoLoading = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  Future<void> _create() async {
    if (_submitting || _puId == null) return;

    setState(() => _submitting = true);
    try {
      final result = await _repo.createUser(
        actor: widget.authUser,
        fullName: _name.text,
        email: _email.text,
        phone: _phone.text,
        role: SubordinateRole.pollingUnitOfficer,
        lgaId: widget.authUser.assignedLgaId,
        wardId: widget.authUser.assignedWardId,
        pollingUnitId: _puId,
      );
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _createdUserId = AdminUsersRepository.displayUserId(result.user);
        _tempPassword = result.temporaryPassword;
        _step = 3;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _submitting = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  Future<void> _copyCredentials() async {
    final text = 'User ID: $_createdUserId\nTemporary password: $_tempPassword';
    try {
      await Clipboard.setData(ClipboardData(text: text));
      if (!mounted) return;
      showAppToast(
        context,
        message: 'Credentials copied. Share them securely.',
      );
    } catch (_) {
      if (!mounted) return;
      showAppToast(
        context,
        message: 'Unable to copy credentials.',
        success: false,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Create Polling Unit Officer')),
      body: _step == 3 ? _success() : _form(),
    );
  }

  Widget _form() {
    final stateName = widget.authUser.assignedStateName ?? 'Assigned state';
    final lgaName = widget.authUser.assignedLgaName ?? 'Assigned LGA';
    final wardName = widget.authUser.assignedWardName ?? 'Assigned ward';
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
      children: [
        const Text(
          'Create an account within your assigned ward.',
          style: TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 8),
        Text(
          'Step ${_step + 1} of 3',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        if (_geoLoading) ...[
          const SizedBox(height: 12),
          const LinearProgressIndicator(minHeight: 2),
        ],
        const SizedBox(height: 20),
        if (_step == 0) ...[
          const SectionLabel('PERSONAL INFORMATION'),
          const SizedBox(height: 12),
          AppTextField(
            label: 'Full name',
            controller: _name,
            hint: 'Enter full name',
            errorText: _nameError,
            textInputAction: TextInputAction.next,
          ),
          const SizedBox(height: 16),
          AppTextField(
            label: 'Phone number',
            controller: _phone,
            hint: 'Enter phone number',
            keyboardType: TextInputType.phone,
            errorText: _phoneError,
            textInputAction: TextInputAction.next,
          ),
          const SizedBox(height: 16),
          AppTextField(
            label: 'Email address',
            controller: _email,
            hint: 'Enter email address',
            keyboardType: TextInputType.emailAddress,
            errorText: _emailError,
            textInputAction: TextInputAction.done,
          ),
        ],
        if (_step == 1) ...[
          const SectionLabel('POLLING-UNIT ASSIGNMENT'),
          const SizedBox(height: 12),
          LockedField(label: 'State', value: '$stateName · Locked'),
          const SizedBox(height: 16),
          LockedField(label: 'LGA', value: '$lgaName · Locked'),
          const SizedBox(height: 16),
          LockedField(label: 'Ward', value: '$wardName Ward · Locked'),
          const SizedBox(height: 16),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Polling Unit',
                style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                value: _pus.any((pu) => pu.id == _puId) ? _puId : null,
                items: _pus
                    .map(
                      (pu) => DropdownMenuItem(
                        value: pu.id,
                        child: Text(
                          pu.code.isEmpty ? pu.name : '${pu.code} — ${pu.name}',
                        ),
                      ),
                    )
                    .toList(),
                onChanged: (value) => setState(() => _puId = value),
                decoration: const InputDecoration(
                  hintText: 'Select polling unit',
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            'Only polling units within $wardName Ward are available.',
            style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
          ),
        ],
        if (_step == 2) ...[
          const SectionLabel('REVIEW ACCOUNT'),
          const SizedBox(height: 12),
          _reviewRow('Full name', _name.text.trim()),
          _reviewRow('Phone', _phone.text.trim()),
          _reviewRow('Email', _email.text.trim()),
          _reviewRow('Role', 'Polling Unit Officer'),
          _reviewRow('State', stateName),
          _reviewRow('LGA', lgaName),
          _reviewRow('Ward', '$wardName Ward'),
          _reviewRow(
            'Polling unit',
            _pus.where((p) => p.id == _puId).map((p) => p.name).firstOrNull ??
                '—',
          ),
          const SizedBox(height: 8),
          const Text(
            'A user ID and temporary password will be generated. The temporary password is shown only once.',
            style: TextStyle(fontSize: 13, color: AppColors.textMuted),
          ),
        ],
        const SizedBox(height: 24),
        Row(
          children: [
            if (_step > 0)
              Expanded(
                child: AppButton(
                  label: 'Back',
                  variant: AppButtonVariant.secondary,
                  onPressed: _submitting
                      ? null
                      : () => setState(() => _step -= 1),
                ),
              ),
            if (_step > 0) const SizedBox(width: 12),
            Expanded(
              child: AppButton(
                label: _step == 2 ? 'Create account' : 'Continue',
                loading: _submitting,
                onPressed: _submitting ? null : _onContinue,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _success() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
      children: [
        const Icon(
          Icons.check_circle_outline,
          size: 48,
          color: AppColors.success,
        ),
        const SizedBox(height: 16),
        const Text(
          'Account created successfully',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        const Text(
          'The officer must change this password at first login. Share credentials securely.',
          style: TextStyle(
            fontSize: 15,
            height: 1.45,
            color: AppColors.textMuted,
          ),
        ),
        const SizedBox(height: 20),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            border: Border.all(color: AppColors.border),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Generated user ID',
                style: TextStyle(color: AppColors.textMuted),
              ),
              const SizedBox(height: 4),
              Text(
                _createdUserId ?? '',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 14),
              const Text(
                'Temporary password',
                style: TextStyle(color: AppColors.textMuted),
              ),
              const SizedBox(height: 4),
              Text(
                _tempPassword ?? '',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Credentials are displayed once. The temporary password will not appear in user lists or notifications.',
                style: TextStyle(fontSize: 13, color: AppColors.textMuted),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        AppButton(label: 'Copy credentials', onPressed: _copyCredentials),
        const SizedBox(height: 10),
        AppButton(
          label: 'Close',
          variant: AppButtonVariant.secondary,
          onPressed: () => Navigator.of(context).pop(true),
        ),
      ],
    );
  }

  Future<void> _onContinue() async {
    if (_step == 0) {
      if (!_validatePersonal()) return;
      await _loadPus();
      setState(() => _step = 1);
      return;
    }
    if (_step == 1) {
      if (_puId == null) {
        showAppToast(
          context,
          message: 'Select a Polling Unit.',
          success: false,
        );
        return;
      }
      setState(() => _step = 2);
      return;
    }
    _create();
  }

  Widget _reviewRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 120,
            child: Text(
              label,
              style: const TextStyle(color: AppColors.textMuted),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
