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

class StateAdminShell extends StatefulWidget {
  const StateAdminShell({
    super.key,
    required this.user,
    required this.onSignOut,
    required this.api,
  });

  final AuthUser user;
  final Future<void> Function() onSignOut;
  final ApiClient api;

  @override
  State<StateAdminShell> createState() => _StateAdminShellState();
}

class _StateAdminShellState extends State<StateAdminShell> {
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
        builder: (_) => NotificationsPage(
          api: widget.api,
          onOpenRouteHint: (hint) {
            if (hint == 'users') _go(1);
            if (hint == 'monitoring') _go(2);
            if (hint == 'results') _go(3);
          },
        ),
      ),
    );
    await _refreshUnread();
  }

  Future<void> _openAccount() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => AccountPage(onSignOut: widget.onSignOut),
      ),
    );
  }

  Future<void> _openLga(String lgaId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LgaMonitoringPage(
          lgaId: lgaId,
          onOpenWard: (wardId) {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => WardMonitoringPage(
                  wardId: wardId,
                  onOpenPu: (puId) {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => PollingUnitMonitoringPage(
                          pollingUnitId: puId,
                          onOpenResult: _openResult,
                        ),
                      ),
                    );
                  },
                ),
              ),
            );
          },
          onOpenResult: _openResult,
        ),
      ),
    );
  }

  Future<void> _openResult(String resultId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ResultDetailPage(resultId: resultId),
      ),
    );
  }

  Future<void> _openCreateUser() async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => CreateUserPage(api: widget.api, authUser: widget.user),
      ),
    );
    if (created == true && mounted) {
      setState(() => _usersEpoch++);
    }
  }

  Future<void> _openUser(String userId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => UserProfilePage(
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
      DashboardPage(
        onOpenUsers: () => _go(1),
        onOpenMonitoring: () => _go(2),
        onOpenResults: () => _go(3),
        onOpenReports: () => _go(4),
        onOpenLga: _openLga,
      ),
      UsersPage(
        key: ValueKey(_usersEpoch),
        api: widget.api,
        authUser: widget.user,
        onCreateUser: _openCreateUser,
        onOpenUser: _openUser,
      ),
      MonitoringPage(onOpenLga: _openLga),
      ResultsPage(onOpenResult: _openResult),
      const ReportsPage(),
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
