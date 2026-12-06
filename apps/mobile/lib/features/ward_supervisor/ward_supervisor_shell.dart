import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/models/auth_session.dart';
import '../admin_shared/admin_notifications_repository.dart';
import 'presentation/account_page.dart';
import 'presentation/dashboard_page.dart';
import 'presentation/monitoring/monitoring_pages.dart';
import 'presentation/notifications_page.dart';
import 'presentation/reports_page.dart';
import 'presentation/results/results_pages.dart';
import 'presentation/users/create_user_page.dart';
import 'presentation/users/user_profile_page.dart';
import 'presentation/users/users_page.dart';

class WardSupervisorShell extends StatefulWidget {
  const WardSupervisorShell({
    super.key,
    required this.user,
    required this.onSignOut,
    required this.api,
  });

  final AuthUser user;
  final Future<void> Function() onSignOut;
  final ApiClient api;

  @override
  State<WardSupervisorShell> createState() => _WardSupervisorShellState();
}

class _WardSupervisorShellState extends State<WardSupervisorShell> {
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
        builder: (_) => WardNotificationsPage(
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
        builder: (_) => WardAccountPage(onSignOut: widget.onSignOut),
      ),
    );
  }

  Future<void> _openResult(String resultId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => WardResultDetailPage(resultId: resultId),
      ),
    );
  }

  Future<void> _openPu(String puId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => WardPollingUnitMonitoringPage(
          pollingUnitId: puId,
          onOpenResult: _openResult,
        ),
      ),
    );
  }

  Future<void> _openCreateUser() async {
    final created = await Navigator.of(
      context,
    ).push<bool>(
      MaterialPageRoute(
        builder: (_) =>
            WardCreateUserPage(api: widget.api, authUser: widget.user),
      ),
    );
    if (created == true && mounted) {
      setState(() => _usersEpoch++);
    }
  }

  Future<void> _openUser(String userId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => WardUserProfilePage(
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
      WardDashboardPage(
        onOpenUsers: () => _go(1),
        onOpenMonitoring: () => _go(2),
        onOpenResults: () => _go(3),
        onOpenReports: () => _go(4),
        onOpenPu: _openPu,
      ),
      WardUsersPage(
        key: ValueKey(_usersEpoch),
        api: widget.api,
        authUser: widget.user,
        onCreateUser: _openCreateUser,
        onOpenUser: _openUser,
      ),
      WardMonitoringPage(onOpenPu: _openPu),
      WardResultsPage(onOpenResult: _openResult),
      const WardReportsPage(),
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
