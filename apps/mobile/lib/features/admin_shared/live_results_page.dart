import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/verified_evidence_section.dart';
import '../../core/widgets/empty_view.dart';
import '../../shared/models/auth_session.dart';
import '../state_admin/widgets/state_admin_widgets.dart';
import 'admin_monitoring_repository.dart';
import 'admin_status_chip.dart';

class LiveResultsPage extends StatefulWidget {
  const LiveResultsPage({
    super.key,
    required this.api,
    required this.user,
    required this.onOpenResult,
    this.allowLgaFilter = false,
  });

  final ApiClient api;
  final AuthUser user;
  final ValueChanged<String> onOpenResult;
  final bool allowLgaFilter;

  @override
  State<LiveResultsPage> createState() => _LiveResultsPageState();
}

class _LiveResultsPageState extends State<LiveResultsPage> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  final _search = TextEditingController();
  final _scroll = ScrollController();

  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  List<AdminElectionOption> _elections = const [];
  String? _electionId;
  String? _contestId;
  final List<AdminSubmissionRow> _items = [];
  int _total = 0;
  int _page = 1;
  static const _pageSize = 30;
  String? _lgaFilter;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
    _bootstrap();
  }

  @override
  void dispose() {
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scroll.hasClients || _loadingMore || _loading) return;
    if (_items.length >= _total) return;
    if (_scroll.position.pixels < _scroll.position.maxScrollExtent - 240) {
      return;
    }
    _loadPage(_page + 1);
  }

  Future<void> _bootstrap() async {
    setState(() {
      _loading = true;
      _error = null;
      _items.clear();
      _page = 1;
    });
    try {
      final elections = await _repo.listElectionsWithContests();
      if (!mounted) return;
      if (elections.isEmpty) {
        setState(() => _loading = false);
        return;
      }
      final election = elections.first;
      setState(() {
        _elections = elections;
        _electionId = election.id;
        _contestId =
            election.contests.isNotEmpty ? election.contests.first.id : null;
      });
      await _loadPage(1, replace: true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  Future<void> _loadPage(int page, {bool replace = false}) async {
    final electionId = _electionId;
    final contestId = _contestId;
    if (electionId == null) return;
    if (page > 1) {
      setState(() => _loadingMore = true);
    } else if (!replace) {
      setState(() => _loading = true);
    }
    try {
      final data = await _repo.listResults(
        actor: widget.user,
        electionId: electionId,
        contestId: contestId,
        lgaId: _lgaFilter,
        search: _search.text.trim().isEmpty ? null : _search.text.trim(),
        page: page,
        pageSize: _pageSize,
      );
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        _error = null;
        _total = data.total;
        _page = page;
        if (replace || page == 1) {
          _items
            ..clear()
            ..addAll(data.items);
        } else {
          _items.addAll(data.items);
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        _error = e.toString();
      });
    }
  }

  Future<void> _reloadFilters() async {
    setState(() {
      _items.clear();
      _page = 1;
    });
    await _loadPage(1, replace: true);
  }

  String get _jurisdictionLabel {
    final user = widget.user;
    if (user.isWardSupervisor) {
      return user.assignedWardName ?? 'Assigned ward';
    }
    if (user.isLgaAdmin) {
      return '${user.assignedLgaName ?? 'LGA'} LGA';
    }
    return user.assignedStateName ?? 'Assigned state';
  }

  @override
  Widget build(BuildContext context) {
    AdminElectionOption? election;
    for (final e in _elections) {
      if (e.id == _electionId) {
        election = e;
        break;
      }
    }

    return ListView(
      controller: _scroll,
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text(
          'Results',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          'View submissions within $_jurisdictionLabel. Read-only access.',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        if (_error != null) ...[
          Text(_error!, style: const TextStyle(color: AppColors.error)),
          const SizedBox(height: 12),
        ],
        SearchField(
          controller: _search,
          hint: 'Search by reference or polling unit',
          onChanged: (_) => _reloadFilters(),
        ),
        const SizedBox(height: 12),
        LockedField(
          label: widget.user.isStateAdmin ? 'State' : 'Jurisdiction',
          value: _jurisdictionLabel,
        ),
        if (_elections.isNotEmpty) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _electionId,
            decoration: const InputDecoration(labelText: 'Election'),
            items: _elections
                .map(
                  (item) => DropdownMenuItem(
                    value: item.id,
                    child: Text(item.name),
                  ),
                )
                .toList(),
            onChanged: (value) async {
              if (value == null) return;
              final picked = _elections.firstWhere((e) => e.id == value);
              setState(() {
                _electionId = value;
                _contestId = picked.contests.isNotEmpty
                    ? picked.contests.first.id
                    : null;
              });
              await _reloadFilters();
            },
          ),
        ],
        if (election != null && election.contests.isNotEmpty) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _contestId,
            decoration: const InputDecoration(labelText: 'Contest'),
            items: election.contests
                .map(
                  (c) => DropdownMenuItem(value: c.id, child: Text(c.name)),
                )
                .toList(),
            onChanged: (value) async {
              setState(() => _contestId = value);
              await _reloadFilters();
            },
          ),
        ],
        const SizedBox(height: 20),
        if (_loading && _items.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 32),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_elections.isEmpty)
          const EmptyView(
            title: 'No elections',
            message: 'Results will appear when elections are available.',
          )
        else if (_items.isEmpty)
          const EmptyView(
            title: 'No matching results',
            message: 'No submitted results match the current filters.',
          )
        else ...[
          Text(
            'Showing ${_items.length} of $_total',
            style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
          ),
          const SizedBox(height: 12),
          ..._items.map((item) {
            return InkWell(
              onTap: () => widget.onOpenResult(item.id),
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
                            '${item.pollingUnitName} — ${item.wardName}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 16,
                            ),
                          ),
                        ),
                        AdminStatusChip(rawStatus: item.status),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${item.lgaName} LGA',
                      style: const TextStyle(color: AppColors.textMuted),
                    ),
                    Text(
                      item.reference,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'View details →',
                      style: TextStyle(
                        color: AppColors.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
          if (_loadingMore)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 16),
              child: Center(child: CircularProgressIndicator()),
            ),
        ],
      ],
    );
  }
}

class LiveResultDetailPage extends StatefulWidget {
  const LiveResultDetailPage({
    super.key,
    required this.api,
    required this.submissionId,
    required this.user,
  });

  final ApiClient api;
  final String submissionId;
  final AuthUser user;

  @override
  State<LiveResultDetailPage> createState() => _LiveResultDetailPageState();
}

class _LiveResultDetailPageState extends State<LiveResultDetailPage> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  bool _loading = true;
  AdminSubmissionRow? _row;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final row = await _repo.getResult(widget.submissionId);
      if (!mounted) return;
      setState(() {
        _loading = false;
        _row = row;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final row = _row;
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Submission details')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : row == null
          ? const Center(child: Text('Result not found.'))
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
              children: [
                const SectionLabel('SUBMISSION'),
                const SizedBox(height: 4),
                Text(
                  row.reference,
                  style: const TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                AdminStatusChip(rawStatus: row.status),
                const SizedBox(height: 20),
                const SectionLabel('ELECTION INFORMATION'),
                const SizedBox(height: 8),
                _detailRow('Contest', row.contestName),
                _detailRow(
                  'Submitted at',
                  row.submittedAt == null
                      ? '—'
                      : formatWhen(row.submittedAt!),
                ),
                const SizedBox(height: 16),
                const SectionLabel('LOCATION'),
                const SizedBox(height: 8),
                _detailRow('State', widget.user.assignedStateName ?? '—'),
                _detailRow('LGA', row.lgaName),
                _detailRow('Ward', row.wardName),
                _detailRow(
                  'Polling unit',
                  '${row.pollingUnitName} (${row.pollingUnitCode})',
                ),
                const SizedBox(height: 16),
                const SectionLabel('PARTY RESULTS'),
                const SizedBox(height: 8),
                if (row.partyVotes.isEmpty)
                  const Text(
                    'No party breakdown returned.',
                    style: TextStyle(color: AppColors.textMuted),
                  )
                else
                  ...row.partyVotes.map(
                    (vote) => Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        border: Border.all(color: AppColors.border),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              vote.acronym.isNotEmpty
                                  ? '${vote.name} (${vote.acronym})'
                                  : vote.name,
                              style: const TextStyle(fontWeight: FontWeight.w600),
                            ),
                          ),
                          Text(
                            '${vote.votes}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ),
                  ),
                const SizedBox(height: 16),
                const SectionLabel('VOTER STATISTICS'),
                const SizedBox(height: 8),
                _detailRow('Registered voters', '${row.registeredVoters}'),
                _detailRow('Accredited voters', '${row.accreditedVoters}'),
                _detailRow('Valid votes', '${row.validVotes}'),
                _detailRow('Rejected votes', '${row.rejectedVotes}'),
                _detailRow('Total votes cast', '${row.totalVotesCast}'),
                const SizedBox(height: 16),
                const SectionLabel('SUBMITTED BY'),
                const SizedBox(height: 8),
                _detailRow('Officer name', row.officerName),
                const SizedBox(height: 16),
                const SectionLabel('EVIDENCE'),
                const SizedBox(height: 8),
                VerifiedEvidenceSection(
                  api: widget.api,
                  submissionId: widget.submissionId,
                ),
              ],
            ),
    );
  }

  Widget _detailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(label, style: const TextStyle(color: AppColors.textMuted)),
          ),
          Expanded(
            child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}