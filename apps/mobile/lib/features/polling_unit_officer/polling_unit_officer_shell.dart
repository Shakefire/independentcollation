import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/models/auth_session.dart';
import '../admin_shared/admin_notifications_repository.dart';
import 'data/polling_unit_officer_store.dart';
import 'models/polling_unit_officer_models.dart';
import 'presentation/account_page.dart';
import 'presentation/confirm_submission_page.dart';
import 'presentation/contest_selection_page.dart';
import 'presentation/dashboard_page.dart';
import 'presentation/evidence_submission_page.dart';
import 'presentation/existing_submission_page.dart';
import 'presentation/my_submissions_page.dart';
import 'presentation/notifications_page.dart';
import 'presentation/results_entry_page.dart';
import 'presentation/review_submission_page.dart';
import 'presentation/officer_system_dialogs.dart';
import 'presentation/select_election_page.dart';
import 'presentation/submission_detail_page.dart';
import 'presentation/submission_progress_page.dart';
import 'presentation/sync_page.dart';

class PollingUnitOfficerShell extends StatefulWidget {
  const PollingUnitOfficerShell({
    super.key,
    required this.user,
    required this.onSignOut,
    required this.api,
  });

  final AuthUser user;
  final Future<void> Function() onSignOut;
  final ApiClient api;

  @override
  State<PollingUnitOfficerShell> createState() =>
      _PollingUnitOfficerShellState();
}

class _PollingUnitOfficerShellState extends State<PollingUnitOfficerShell> {
  int _index = 0;
  int _refresh = 0;
  int _unread = 0;

  late final AdminNotificationsRepository _notificationsRepo =
      AdminNotificationsRepository(widget.api);

  @override
  void initState() {
    super.initState();
    PollingUnitOfficerStore.instance.bindSession(
      user: widget.user,
      api: widget.api,
    );
    _refreshUnread();
    // Best-effort catalog refresh; failures leave empty eligible lists (no fixtures).
    unawaited(PollingUnitOfficerStore.instance.refreshEligibleCatalog());
  }

  @override
  void didUpdateWidget(covariant PollingUnitOfficerShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.user.id != widget.user.id || oldWidget.api != widget.api) {
      PollingUnitOfficerStore.instance.bindSession(
        user: widget.user,
        api: widget.api,
      );
      unawaited(PollingUnitOfficerStore.instance.refreshEligibleCatalog());
    }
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
        builder: (_) => OfficerNotificationsPage(
          api: widget.api,
          onOpenRouteHint: (hint) {
            if (hint == 'sync') _go(2);
            if (hint == 'submissions') _go(1);
          },
        ),
      ),
    );
    await _refreshUnread();
  }

  Future<void> _startResultsFlow() async {
    final store = PollingUnitOfficerStore.instance;
    store.bindSession(user: widget.user, api: widget.api);

    final electionId = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const SelectElectionPage()),
    );
    if (electionId == null || !mounted) return;

    final contestSelection = await Navigator.of(context)
        .push<Map<String, String>>(
      MaterialPageRoute(
        builder: (_) => ContestSelectionPage(electionId: electionId),
      ),
    );
    if (contestSelection == null || !mounted) return;
    final contestId = contestSelection['contestId'];
    final contestName = contestSelection['contestName'];
    final electionName = contestSelection['electionName'];
    if (contestId == null || contestName == null) return;

    final confirmed = store.confirmedSubmissionFor(
      electionId: electionId,
      contest: contestName,
      contestId: contestId,
    );
    if (confirmed != null) {
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => ExistingSubmissionPage(draftId: confirmed.id),
        ),
      );
      if (mounted) setState(() => _refresh++);
      return;
    }

    final draft = await store.startOrResumeDraft(
      electionId: electionId,
      contest: contestName,
      contestId: contestId,
      electionName: electionName,
    );
    if (!mounted) return;
    await _openResultsEntry(draft.id);
  }

  Future<void> _openResultsEntry(String draftId) async {
    final result = await Navigator.of(context).push<Map<String, String>>(
      MaterialPageRoute(builder: (_) => ResultsEntryPage(draftId: draftId)),
    );
    if (!mounted) return;
    if (result?['action'] == 'evidence') {
      await _openEvidence(result!['draftId']!);
    }
    setState(() => _refresh++);
  }

  Future<void> _openEvidence(String draftId) async {
    final result = await Navigator.of(context).push<Map<String, String>>(
      MaterialPageRoute(
        builder: (_) => EvidenceSubmissionPage(draftId: draftId),
      ),
    );
    if (!mounted) return;
    if (result?['action'] == 'review') {
      await _openReview(result!['draftId']!);
    }
    setState(() => _refresh++);
  }

  Future<void> _openReview(String draftId) async {
    final result = await Navigator.of(context).push<Map<String, String>>(
      MaterialPageRoute(builder: (_) => ReviewSubmissionPage(draftId: draftId)),
    );
    if (!mounted || result == null) return;
    final action = result['action'];
    final id = result['draftId']!;
    if (action == 'editResults') {
      await _openResultsEntry(id);
      return;
    }
    if (action == 'editEvidence') {
      await _openEvidence(id);
      return;
    }
    if (action == 'confirm') {
      final confirmed = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => ConfirmSubmissionPage(draftId: id)),
      );
      if (confirmed == true && mounted) {
        await Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => SubmissionProgressPage(draftId: id)),
        );
        if (mounted) {
          setState(() {
            _index = 1;
            _refresh++;
          });
        }
      }
    }
  }

  Future<void> continueDraft(String draftId) async {
    final draft = PollingUnitOfficerStore.instance.draftById(draftId);
    if (draft == null) return;
    if (draft.status == OfficerSubmissionStatus.submitted) {
      await OfficerSystemDialogs.showSubmissionLocked(
        context,
        reference: draft.submissionReference ?? draftId,
        onViewSubmission: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => SubmissionDetailPage(draftId: draftId),
            ),
          );
        },
      );
      return;
    }
    if (draft.status == OfficerSubmissionStatus.submitting) {
      await OfficerSystemDialogs.showSubmissionInProgress(
        context,
        onViewProgress: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => SubmissionProgressPage(draftId: draftId),
            ),
          );
        },
      );
      return;
    }
    if (draft.hasResultsEntered && draft.hasRequiredEvidence) {
      await _openReview(draftId);
      return;
    }
    if (draft.hasResultsEntered) {
      await _openEvidence(draftId);
      return;
    }
    await _openResultsEntry(draftId);
  }

  @override
  Widget build(BuildContext context) {
    final pages = [
      OfficerDashboardPage(
        key: ValueKey('dash-$_refresh'),
        onEnterResults: _startResultsFlow,
        onOpenSubmissions: () => _go(1),
        onOpenSync: () => _go(2),
      ),
      MySubmissionsPage(
        key: ValueKey('subs-$_refresh'),
        api: widget.api,
        onContinueDraft: continueDraft,
        onEnterResults: _startResultsFlow,
      ),
      OfficerSyncPage(
        key: ValueKey('sync-$_refresh'),
        onOpenDraft: continueDraft,
        onReturnHome: () => _go(0),
      ),
      OfficerAccountPage(
        key: ValueKey('acct-$_refresh'),
        user: widget.user,
        onSignOut: widget.onSignOut,
      ),
    ];

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(switch (_index) {
          0 => 'Home',
          1 => 'My Submissions',
          2 => 'Sync',
          _ => 'Account',
        }),
        actions: [
          IconButton(
            tooltip: 'Notifications',
            onPressed: _openNotifications,
            icon: Badge(
              isLabelVisible: _unread > 0,
              label: Text('$_unread'),
              child: const Icon(Icons.notifications_outlined),
            ),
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
            icon: Icon(Icons.folder_outlined),
            selectedIcon: Icon(Icons.folder),
            label: 'Submissions',
          ),
          NavigationDestination(
            icon: Icon(Icons.sync_outlined),
            selectedIcon: Icon(Icons.sync),
            label: 'Sync',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Account',
          ),
        ],
      ),
    );
  }
}
