import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/network/api_client.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/app_button.dart';
import '../../../../core/widgets/app_text_field.dart';
import '../../../../core/widgets/app_toast.dart';
import '../../../../core/widgets/confirmation_dialog.dart';
import '../../../../core/widgets/error_view.dart';
import '../../../../core/widgets/loading_view.dart';
import '../../../../core/widgets/status_indicator.dart';
import '../../../../shared/models/auth_session.dart';
import '../../../admin_shared/admin_users_repository.dart';
import '../../models/state_admin_models.dart';
import '../../widgets/state_admin_widgets.dart';

class UserProfilePage extends StatefulWidget {
  const UserProfilePage({
    super.key,
    required this.userId,
    required this.api,
    required this.authUser,
  });

  final String userId;
  final ApiClient api;
  final AuthUser authUser;

  @override
  State<UserProfilePage> createState() => _UserProfilePageState();
}

class _UserProfilePageState extends State<UserProfilePage> {
  late final AdminUsersRepository _repo = AdminUsersRepository(widget.api);

  bool _loading = true;
  String? _error;
  ManagedUser? _user;
  bool _busy = false;

  List<GeoLga> _lgas = const [];
  List<GeoWard> _wards = const [];
  List<GeoPollingUnit> _pus = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final user = await _repo.getUser(widget.userId);
      if (!mounted) return;
      setState(() {
        _user = user;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = errorMessage(error);
        _loading = false;
      });
    }
  }

  Future<void> _ensureGeoForModal(ManagedUser user) async {
    final stateId = widget.authUser.assignedStateId;
    if (stateId == null) return;
    if (_lgas.isEmpty) {
      _lgas = await _repo.fetchLgas(stateId);
    }
    if (user.lgaId.isNotEmpty) {
      _wards = await _repo.fetchWards(user.lgaId);
    }
    if (user.wardId != null) {
      _pus = await _repo.fetchPollingUnits(user.wardId!);
    }
  }

  Future<void> _editDetails() async {
    final user = _user;
    if (user == null || _busy) return;
    final name = TextEditingController(text: user.fullName);
    final phone = TextEditingController(text: user.phone);
    final email = TextEditingController(text: user.email ?? '');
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
                'Edit details',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 16),
              AppTextField(label: 'Full name', controller: name),
              const SizedBox(height: 12),
              AppTextField(
                label: 'Phone number',
                controller: phone,
                keyboardType: TextInputType.phone,
              ),
              const SizedBox(height: 12),
              AppTextField(
                label: 'Email address',
                controller: email,
                keyboardType: TextInputType.emailAddress,
              ),
              const SizedBox(height: 16),
              AppButton(
                label: 'Save changes',
                onPressed: () {
                  if (name.text.trim().isEmpty ||
                      phone.text.trim().isEmpty ||
                      email.text.trim().isEmpty) {
                    return;
                  }
                  Navigator.pop(context, true);
                },
              ),
            ],
          ),
        );
      },
    );
    if (saved != true) {
      name.dispose();
      phone.dispose();
      email.dispose();
      return;
    }
    setState(() => _busy = true);
    try {
      final updated = await _repo.updateUser(
        user.id,
        fullName: name.text.trim(),
        phone: phone.text.trim(),
        email: email.text.trim(),
      );
      name.dispose();
      phone.dispose();
      email.dispose();
      if (!mounted) return;
      setState(() {
        _user = updated;
        _busy = false;
      });
      showAppToast(context, message: 'User details updated.');
    } catch (error) {
      name.dispose();
      phone.dispose();
      email.dispose();
      if (!mounted) return;
      setState(() => _busy = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  Future<void> _changeJurisdiction() async {
    final user = _user;
    if (user == null || _busy) return;
  await _ensureGeoForModal(user);
    if (!mounted) return;
    var lgaId = user.lgaId;
    var wardId = user.wardId;
    var puId = user.pollingUnitId;
    final stateLabel =
        widget.authUser.assignedStateName ?? 'Assigned state';
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.background,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModal) {
            return Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                20,
                20,
                MediaQuery.viewInsetsOf(context).bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Change jurisdiction',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  LockedField(label: 'State', value: stateLabel),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: lgaId.isEmpty ? null : lgaId,
                    items: _lgas
                        .map((lga) =>
                            DropdownMenuItem(value: lga.id, child: Text(lga.name)))
                        .toList(),
                    onChanged: (value) async {
                      if (value == null) return;
                      final wards = await _repo.fetchWards(value);
                      setModal(() {
                        lgaId = value;
                        wardId = null;
                        puId = null;
                        _wards = wards;
                        _pus = const [];
                      });
                    },
                    decoration: const InputDecoration(labelText: 'LGA'),
                  ),
                  if (user.role != SubordinateRole.lgaAdmin) ...[
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: wardId,
                      items: _wards
                          .map((ward) => DropdownMenuItem(
                                value: ward.id,
                                child: Text(ward.name),
                              ))
                          .toList(),
                      onChanged: (value) async {
                        if (value == null) return;
                        final pus = await _repo.fetchPollingUnits(value);
                        setModal(() {
                          wardId = value;
                          puId = null;
                          _pus = pus;
                        });
                      },
                      decoration: const InputDecoration(labelText: 'Ward'),
                    ),
                  ],
                  if (user.role == SubordinateRole.pollingUnitOfficer) ...[
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: puId,
                      items: _pus
                          .map((pu) =>
                              DropdownMenuItem(value: pu.id, child: Text(pu.name)))
                          .toList(),
                      onChanged: (value) => setModal(() => puId = value),
                      decoration: const InputDecoration(labelText: 'Polling unit'),
                    ),
                  ],
                  const SizedBox(height: 16),
                  AppButton(
                    label: 'Save jurisdiction',
                    onPressed: () => Navigator.pop(context, true),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    if (saved != true) return;
    setState(() => _busy = true);
    try {
      final updated = await _repo.updateUser(
        user.id,
        lgaId: lgaId,
        wardId: wardId,
        pollingUnitId: puId,
      );
      if (!mounted) return;
      setState(() {
        _user = updated;
        _busy = false;
      });
      showAppToast(context, message: 'Jurisdiction updated.');
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  Future<void> _resetPassword() async {
    final user = _user;
    if (user == null || _busy) return;
    final confirmed = await showAppConfirmDialog(
      context: context,
      title: 'Reset password',
      message:
          'Generate a new temporary password for ${user.fullName}? It will be shown only once.',
      confirmLabel: 'Reset',
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final result = await _repo.resetPassword(user.id);
      final displayId = AdminUsersRepository.displayUserId(result.user);
      await Clipboard.setData(
        ClipboardData(
          text: 'User ID: $displayId\nTemporary password: ${result.temporaryPassword}',
        ),
      );
      if (!mounted) return;
      setState(() => _busy = false);
      await showDialog<void>(
        context: context,
        builder: (context) {
          return AlertDialog(
            title: const Text('Temporary password'),
            content: Text(
              'User ID: $displayId\nTemporary password: ${result.temporaryPassword}\n\nCopied to clipboard. Share securely. The user must change it at next login.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Close'),
              ),
            ],
          );
        },
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  Future<void> _setStatus(AccountStatus status) async {
    final user = _user;
    if (user == null || _busy) return;
    setState(() => _busy = true);
    try {
      final updated = await _repo.setStatus(user.id, status);
      if (!mounted) return;
      setState(() {
        _user = updated;
        _busy = false;
      });
      showAppToast(
        context,
        message: 'Account marked as ${status.label.toLowerCase()}.',
      );
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  Future<void> _delete() async {
    final user = _user;
    if (user == null || _busy) return;
    final confirmed = await showAppConfirmDialog(
      context: context,
      title: 'Delete this user?',
      message:
          'This account will be removed from active user management. Historical submissions and associated records will be preserved.',
      confirmLabel: 'Delete user',
      destructive: true,
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await _repo.deleteUser(user.id);
      if (!mounted) return;
      showAppToast(
        context,
        message: 'Account deleted. Historical records were preserved.',
      );
      Navigator.pop(context, true);
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = false);
      showAppToast(context, message: errorMessage(error), success: false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final stateLabel =
        widget.authUser.assignedStateName ?? 'Assigned state';

    if (_loading) {
      return Scaffold(
        appBar: AppBar(title: const Text('User profile')),
        body: const LoadingView(
          title: 'Loading profile',
          message: 'Fetching account details…',
          showLogo: false,
        ),
      );
    }

    if (_error != null) {
      return Scaffold(
        appBar: AppBar(title: const Text('User profile')),
        body: ErrorView(
          title: 'Unable to load user',
          message: _error!,
          onRetry: _load,
          onBack: () => Navigator.pop(context),
        ),
      );
    }

    final user = _user;
    if (user == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('User profile')),
        body: const Center(child: Text('User not found.')),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('User profile')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  user.fullName,
                  style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
                ),
              ),
              StatusIndicator(label: user.status.label, tone: statusTone(user.status)),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '${user.role.label} · ${AdminUsersRepository.jurisdictionLabel(user)}',
            style: const TextStyle(color: AppColors.textMuted),
          ),
          const SizedBox(height: 20),
          const SectionLabel('ACCOUNT INFORMATION'),
          const SizedBox(height: 12),
          _info('User ID', AdminUsersRepository.displayUserId(user)),
          _info('Phone number', user.phone),
          _info('Email address', user.email ?? 'Not provided'),
          _info('Account category', user.role.label),
          _info('Assigned jurisdiction', AdminUsersRepository.jurisdictionLabel(user)),
          _info('State', stateLabel),
          _info('Account created', formatWhen(user.createdAt)),
          _info(
            'Last login',
            user.lastLoginAt == null
                ? 'Not available'
                : formatWhen(user.lastLoginAt!),
          ),
          const SizedBox(height: 20),
          const SectionLabel('AVAILABLE ACTIONS'),
          const SizedBox(height: 12),
          AppButton(label: 'Edit details', onPressed: _busy ? null : _editDetails),
          const SizedBox(height: 10),
          AppButton(
            label: 'Change jurisdiction',
            variant: AppButtonVariant.secondary,
            onPressed: _busy ? null : _changeJurisdiction,
          ),
          const SizedBox(height: 10),
          AppButton(
            label: 'Reset password',
            variant: AppButtonVariant.secondary,
            onPressed: _busy ? null : _resetPassword,
          ),
          const SizedBox(height: 10),
          if (user.status == AccountStatus.active)
            AppButton(
              label: 'Deactivate account',
              variant: AppButtonVariant.secondary,
              onPressed: _busy ? null : () => _setStatus(AccountStatus.inactive),
            )
          else
            AppButton(
              label: 'Activate account',
              variant: AppButtonVariant.secondary,
              onPressed: _busy ? null : () => _setStatus(AccountStatus.active),
            ),
          const SizedBox(height: 10),
          if (user.status == AccountStatus.suspended)
            AppButton(
              label: 'Restore account',
              variant: AppButtonVariant.secondary,
              onPressed: _busy ? null : () => _setStatus(AccountStatus.active),
            )
          else
            AppButton(
              label: 'Suspend account',
              variant: AppButtonVariant.secondary,
              onPressed: _busy ? null : () => _setStatus(AccountStatus.suspended),
            ),
          const SizedBox(height: 10),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: _busy ? null : _delete,
            child: const Text('Delete account'),
          ),
        ],
      ),
    );
  }

  Widget _info(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
          const SizedBox(height: 2),
          Text(value, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}