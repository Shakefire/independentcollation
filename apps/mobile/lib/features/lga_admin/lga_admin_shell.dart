import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/models/auth_session.dart';
import '../admin_shared/admin_notifications_repository.dart';
import 'data/lga_admin_store.dart';
import 'presentation/account_page.dart';
import 'presentation/dashboard_page.dart';
import 'presentation/monitoring/monitoring_pages.dart';
import 'presentation/notifications_page.dart';
import 'presentation/reports_page.dart';
import 'presentation/results/results_pages.dart';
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
  late String _electionId = LgaAdminStore.instance.elections.first.id;
  late String _contest = LgaAdminStore.instance.elections.first.contests.first;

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
        builder: (_) => LgaAccountPage(onSignOut: widget.onSignOut),
      ),
    );
  }

  Future<void> _openResult(String resultId) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LgaResultDetailPage(resultId: resultId),
      ),
    );
  }

  Future<void> _openWard(
    String wardId, {
    String? electionId,
    String? contest,
  }) async {
    final resolvedElection = electionId ?? _electionId;
    final resolvedContest = contest ?? _contest;
    setState(() {
      _electionId = resolvedElection;
      _contest = resolvedContest;
    });
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => LgaWardMonitoringPage(
          wardId: wardId,
          electionId: resolvedElection,
          contest: resolvedContest,
          onOpenPu: (puId) {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => LgaPollingUnitMonitoringPage(
                  pollingUnitId: puId,
                  onOpenResult: _openResult,
                ),
              ),
            );
          },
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
        onOpenUsers: () => _go(1),
        onOpenMonitoring: () => _go(2),
        onOpenResults: () => _go(3),
        onOpenReports: () => _go(4),
        onOpenWard: (wardId) => _openWard(wardId),
      ),
      LgaUsersPage(
        key: ValueKey(_usersEpoch),
        api: widget.api,
        authUser: widget.user,
        onCreateUser: _openCreateUser,
        onOpenUser: _openUser,
      ),
      LgaMonitoringPage(
        electionId: _electionId,
        contest: _contest,
        onSelectionChanged: (electionId, contest) {
          _electionId = electionId;
          _contest = contest;
        },
        onOpenWard: (wardId, electionId, contest) {
          _openWard(wardId, electionId: electionId, contest: contest);
        },
      ),
      LgaResultsPage(onOpenResult: _openResult),
      const LgaReportsPage(),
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
