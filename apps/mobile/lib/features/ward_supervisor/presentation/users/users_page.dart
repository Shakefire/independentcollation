import 'package:flutter/material.dart';

import '../../../../core/copy/counts.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/empty_view.dart';
import '../../../../core/widgets/error_view.dart';
import '../../../../core/widgets/loading_view.dart';
import '../../../../core/widgets/status_indicator.dart';
import '../../../../shared/models/auth_session.dart';
import '../../../admin_shared/admin_users_repository.dart';
import '../../../state_admin/models/state_admin_models.dart';
import '../../widgets/ward_supervisor_widgets.dart';

class WardUsersPage extends StatefulWidget {
  const WardUsersPage({
    super.key,
    required this.api,
    required this.authUser,
    required this.onCreateUser,
    required this.onOpenUser,
  });

  final ApiClient api;
  final AuthUser authUser;
  final VoidCallback onCreateUser;
  final ValueChanged<String> onOpenUser;

  @override
  State<WardUsersPage> createState() => _WardUsersPageState();
}

class _WardUsersPageState extends State<WardUsersPage> {
  final _search = TextEditingController();
  String _status = 'All officers';

  late final AdminUsersRepository _repo = AdminUsersRepository(widget.api);

  bool _loading = true;
  String? _error;
  List<ManagedUser> _users = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final users = await _repo.listUsers(widget.authUser);
      if (!mounted) return;
      setState(() {
        _users = users
            .where((u) => u.role == SubordinateRole.pollingUnitOfficer)
            .toList();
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

  List<ManagedUser> get _filtered {
    final needle = _search.text.trim().toLowerCase();
    return _users.where((user) {
      final statusOk = switch (_status) {
        'Active' => user.status == AccountStatus.active,
        'Inactive' => user.status == AccountStatus.inactive,
        'Suspended' => user.status == AccountStatus.suspended,
        _ => true,
      };
      final displayId = AdminUsersRepository.displayUserId(user).toLowerCase();
      final searchOk = needle.isEmpty ||
          user.fullName.toLowerCase().contains(needle) ||
          displayId.contains(needle) ||
          user.phone.toLowerCase().contains(needle);
      return statusOk && searchOk;
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final wardName = widget.authUser.assignedWardName ?? 'your ward';
    final users = _filtered;

    return Scaffold(
      backgroundColor: AppColors.background,
      floatingActionButton: _error == null
          ? FloatingActionButton.extended(
              onPressed: widget.onCreateUser,
              backgroundColor: AppColors.primary,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.person_add_alt_1_outlined),
              label: const Text('Create Polling Unit Officer'),
            )
          : null,
      body: _loading
          ? const LoadingView(
              title: 'Loading officers',
              message: 'Fetching officers in your ward…',
              showLogo: false,
            )
          : _error != null
              ? ErrorView(
                  title: 'Unable to load users',
                  message: _error!,
                  onRetry: _load,
                )
              : ListView(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 100),
                  children: [
                    const Text(
                      'Users',
                      style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${countLabel(_users.length, 'account', 'accounts')} · Manage Polling Unit Officers in $wardName Ward.',
                      style: const TextStyle(color: AppColors.textMuted),
                    ),
                    const SizedBox(height: 16),
                    SearchField(
                      controller: _search,
                      hint: 'Search by name or user ID',
                      onChanged: (_) => setState(() {}),
                    ),
                    const SizedBox(height: 12),
                    FilterChipBar(
                      options: const [
                        'All officers',
                        'Active',
                        'Inactive',
                        'Suspended',
                      ],
                      selected: _status,
                      onSelected: (value) => setState(() => _status = value),
                    ),
                    const SizedBox(height: 16),
                    const SectionLabel('ELECTION OFFICERS'),
                    const SizedBox(height: 12),
                    if (users.isEmpty)
                      EmptyView(
                        title: _users.isEmpty
                            ? 'No officers yet'
                            : 'No matching officers',
                        message: _users.isEmpty
                            ? 'Create the first polling unit officer for your ward.'
                            : 'Try another search term or clear the filters.',
                      )
                    else
                      ...users.map((user) {
                        return InkWell(
                          onTap: () => widget.onOpenUser(user.id),
                          borderRadius: BorderRadius.circular(12),
                          child: Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              border: Border.all(color: AppColors.border),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        user.fullName,
                                        style: const TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                    StatusIndicator(
                                      label: user.status.label,
                                      tone: statusTone(user.status),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  user.pollingUnitName ??
                                      'Polling unit not assigned',
                                  style: const TextStyle(
                                    color: AppColors.textMuted,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  AdminUsersRepository.displayUserId(user),
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: AppColors.textMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      }),
                  ],
                ),
    );
  }
}