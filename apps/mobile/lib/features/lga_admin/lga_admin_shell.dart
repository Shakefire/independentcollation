import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/models/auth_session.dart';
import '../admin_shared/admin_notifications_repository.dart';
import '../admin_shared/live_monitoring_page.dart';
import '../admin_shared/live_reports_page.dart';
import '../admin_shared/live_results_page.dart';
import 'presentation/account_page.dart';
import 'presentation/dashboard_page.dart';
import 'presentation/notifications_page.dart';
import 'presentation/users/create_user_page.dart';
import 'presentation/users/user_profile_page.dart';
import 'presentation/users/users_page.dart';

class LgaAdminShell extends StatefulWidget {
  const LgaAdminShell({
    super.key,
    required this.user,
    required this.onSignOut,
    required this.api,
  });

  final AuthUser user;
  final Future<void> Function() onSignOut;
  final ApiClient api;

  @override
  State<LgaAdminShell> createState() => _LgaAdminShellState();
}

class _LgaAdminShellState extends State<LgaAdminShell> {
  int _index = 0;
  int _usersEpoch = 0;
  int _unread = 0;

  late final AdminNotificationsRepository _notificationsRepo =
      AdminNotificationsRepository(widget.api);

  @override
  void initState() {
    super.initState();
    _refreshUnread();
  }

  void _go(int index) => setState(() => _index = index);

  Future<void> _refreshUnread() async {
    try {
      final count = await _notificationsRepo.unreadCount();
      if (mounted) setState(() => _unread = count);
    } catch (_) {}
  }

  Future<void> _openNotifications() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LgaNotificationsPage(
          api: widget.api,
          onOpenRouteHint: (hint) {
            if (hint == 'users') _go(1);
            if (hint == 'monitoring') _go(2);
            if (hint == 'results') _go(3);
            if (hint == 'reports') _go(4);
          },
        ),
      ),
    );
    await _refreshUnread();
  }

  Future<void> _openAccount() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LgaAccountPage(
          user: widget.user,
          api: widget.api,
          onSignOut: widget.onSignOut,
        ),
      ),
    );
  }

  Future<void> _openResult(String resultId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LiveResultDetailPage(
          api: widget.api,
          submissionId: resultId,
          user: widget.user,
        ),
      ),
    );
  }

  void _pushWardMonitoring(String wardId) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LiveMonitoringPage(
          api: widget.api,
          user: widget.user,
          initialWardId: wardId,
          useScaffold: true,
          title: 'Ward monitoring',
          onOpenResult: _openResult,
        ),
      ),
    );
  }

  Future<void> _openCreateUser() async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) =>
            LgaCreateUserPage(api: widget.api, authUser: widget.user),
      ),
    );
    if (created == true && mounted) {
      setState(() => _usersEpoch++);
    }
  }

  Future<void> _openUser(String userId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LgaUserProfilePage(
          userId: userId,
          api: widget.api,
          authUser: widget.user,
        ),
      ),
    );
    if (mounted) setState(() => _usersEpoch++);
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      LgaDashboardPage(
        user: widget.user,
        api: widget.api,
        onOpenUsers: () => _go(1),
        onOpenMonitoring: () => _go(2),
        onOpenResults: () => _go(3),
        onOpenReports: () => _go(4),
        onOpenWard: _pushWardMonitoring,
      ),
      LgaUsersPage(
        key: ValueKey(_usersEpoch),
        api: widget.api,
        authUser: widget.user,
        onCreateUser: _openCreateUser,
        onOpenUser: _openUser,
      ),
      LiveMonitoringPage(
        api: widget.api,
        user: widget.user,
        onDrillWard: (wardId, {String? lgaId}) =>
            _pushWardMonitoring(wardId),
        onOpenResult: _openResult,
      ),
      LiveResultsPage(
        api: widget.api,
        user: widget.user,
        onOpenResult: _openResult,
      ),
      LiveReportsPage(api: widget.api, user: widget.user),
    ];

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Independent Collation'),
        actions: [
          IconButton(
            tooltip: 'Notifications',
            onPressed: _openNotifications,
            icon: Badge(
              isLabelVisible: _unread > 0,
              label: Text('$_unread'),
              child: const Icon(Icons.notifications_none),
            ),
          ),
          IconButton(
            tooltip: 'My Account',
            onPressed: _openAccount,
            icon: const Icon(Icons.account_circle_outlined),
          ),
        ],
      ),
      body: IndexedStack(index: _index, children: pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: _go,
        backgroundColor: AppColors.background,
        indicatorColor: AppColors.primarySoft,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.group_outlined),
            selectedIcon: Icon(Icons.group),
            label: 'Users',
          ),
          NavigationDestination(
            icon: Icon(Icons.insights_outlined),
            selectedIcon: Icon(Icons.insights),
            label: 'Monitoring',
          ),
          NavigationDestination(
            icon: Icon(Icons.description_outlined),
            selectedIcon: Icon(Icons.description),
            label: 'Results',
          ),
          NavigationDestination(
            icon: Icon(Icons.assessment_outlined),
            selectedIcon: Icon(Icons.assessment),
            label: 'Reports',
          ),
        ],
      ),
    );
  }
}