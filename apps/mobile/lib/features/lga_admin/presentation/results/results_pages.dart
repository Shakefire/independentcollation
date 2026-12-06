import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/app_toast.dart';
import '../../../../core/widgets/empty_view.dart';
import '../../../../core/widgets/status_indicator.dart';
import '../../data/lga_admin_store.dart';
import '../../widgets/lga_admin_widgets.dart';

class LgaResultsPage extends StatefulWidget {
  const LgaResultsPage({super.key, required this.onOpenResult});

  final ValueChanged<String> onOpenResult;

  @override
  State<LgaResultsPage> createState() => _LgaResultsPageState();
}

class _LgaResultsPageState extends State<LgaResultsPage> {
  final _search = TextEditingController();
  late String _electionId = LgaAdminStore.instance.elections.first.id;
  late String _contest = LgaAdminStore.instance.elections.first.contests.first;
  String? _wardId;
  String? _puId;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final store = LgaAdminStore.instance;
    final election = store.elections.firstWhere((item) => item.id == _electionId);
    final needle = _search.text.trim().toLowerCase();
    final rows = store.results.where((item) {
      if (item.electionId != _electionId) return false;
      if (item.contest != _contest) return false;
      final pu = store.puById(item.pollingUnitId);
      final ward = pu == null ? null : store.wardById(pu.wardId);
      if (ward == null || ward.lgaId != LgaAdminStore.assignedLgaId) return false;
      if (_wardId != null && ward.id != _wardId) return false;
      if (_puId != null && item.pollingUnitId != _puId) return false;
      if (needle.isEmpty) return true;
      return item.id.toLowerCase().contains(needle) ||
          (pu?.name.toLowerCase().contains(needle) ?? false) ||
          (pu?.code.toLowerCase().contains(needle) ?? false) ||
          item.officerName.toLowerCase().contains(needle);
    }).toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text('Results', style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        Text(
          'View submitted results from polling units within ${LgaAdminStore.assignedLgaName} LGA.',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        SearchField(
          controller: _search,
          hint: 'Search by submission ID or polling unit',
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 12),
        const LockedField(label: 'Region', value: LgaAdminStore.assignedRegionName),
        const SizedBox(height: 12),
        const LockedField(label: 'State', value: LgaAdminStore.assignedStateName),
        const SizedBox(height: 12),
        const LockedField(label: 'LGA', value: LgaAdminStore.assignedLgaName),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _electionId,
          decoration: const InputDecoration(labelText: 'Election'),
          items: store.elections
              .map((item) => DropdownMenuItem(value: item.id, child: Text(item.name)))
              .toList(),
          onChanged: (value) => setState(() {
            _electionId = value!;
            _contest = store.elections.firstWhere((item) => item.id == value).contests.first;
          }),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: _contest,
          decoration: const InputDecoration(labelText: 'Contest'),
          items: election.contests
              .map((item) => DropdownMenuItem(value: item, child: Text(item)))
              .toList(),
          onChanged: (value) => setState(() => _contest = value!),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String?>(
          value: _wardId,
          decoration: const InputDecoration(labelText: 'Ward'),
          items: [
            const DropdownMenuItem<String?>(value: null, child: Text('All wards')),
            ...store.wards.map(
              (ward) => DropdownMenuItem(value: ward.id, child: Text(ward.name)),
            ),
          ],
          onChanged: (value) => setState(() {
            _wardId = value;
            _puId = null;
          }),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String?>(
          value: _puId,
          decoration: const InputDecoration(labelText: 'Polling Unit'),
          items: [
            const DropdownMenuItem<String?>(value: null, child: Text('All polling units')),
            ...(_wardId == null ? store.pollingUnits : store.pusForWard(_wardId!)).map(
              (pu) => DropdownMenuItem(value: pu.id, child: Text(pu.name)),
            ),
          ],
          onChanged: (value) => setState(() => _puId = value),
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: () => setState(() {
              _search.clear();
              _wardId = null;
              _puId = null;
              _electionId = store.elections.first.id;
              _contest = store.elections.first.contests.first;
            }),
            child: const Text('Clear filters'),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          '${rows.length} result${rows.length == 1 ? '' : 's'}',
          style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
        ),
        const SizedBox(height: 12),
        if (rows.isEmpty)
          const EmptyView(
            title: 'No matching results',
            message: 'No submitted results match the current filters.',
          )
        else
          ...rows.map((item) {
            final pu = store.puById(item.pollingUnitId);
            final ward = pu == null ? null : store.wardById(pu.wardId);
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
                            '${pu?.name ?? 'Polling unit'} — ${ward?.name ?? ''}',
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                          ),
                        ),
                        const StatusIndicator(label: 'Submitted', tone: StatusTone.success),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(item.id, style: const TextStyle(fontSize: 13, color: AppColors.textMuted)),
                    Text(
                      '${item.officerName} · ${formatWhen(item.submittedAt)}',
                      style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'View details →',
                      style: TextStyle(color: AppColors.primary, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }
}

class LgaResultDetailPage extends StatelessWidget {
  const LgaResultDetailPage({super.key, required this.resultId});

  final String resultId;

  @override
  Widget build(BuildContext context) {
    final store = LgaAdminStore.instance;
    final result = store.resultById(resultId);
    if (result == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Submission details')),
        body: const Center(child: Text('Result not found.')),
      );
    }
    final pu = store.puById(result.pollingUnitId);
    final ward = pu == null ? null : store.wardById(pu.wardId);
    final election = store.elections.where((item) => item.id == result.electionId).firstOrNull;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Submission details')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          const SectionLabel('SUBMISSION OVERVIEW'),
          const SizedBox(height: 4),
          Text(result.id, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          const StatusIndicator(label: 'Submitted', tone: StatusTone.success),
          const SizedBox(height: 20),
          const SectionLabel('ELECTION AND CONTEST'),
          const SizedBox(height: 8),
          _row('Election', election?.name ?? result.electionId),
          _row('Contest', result.contest),
          _row('Submission status', 'Submitted'),
          _row('Submitted at', formatWhen(result.submittedAt)),
          const SizedBox(height: 16),
          const SectionLabel('GEOGRAPHICAL INFORMATION'),
          const SizedBox(height: 8),
          _row('Region', LgaAdminStore.assignedRegionName),
          _row('State', LgaAdminStore.assignedStateName),
          _row('LGA', LgaAdminStore.assignedLgaName),
          _row('Ward', ward?.name ?? '—'),
          _row('Polling unit', pu?.name ?? '—'),
          const SizedBox(height: 16),
          const SectionLabel('PARTY RESULTS'),
          const SizedBox(height: 8),
          ...result.partyVotes.map(
            (vote) => Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              decoration: BoxDecoration(
                border: Border.all(color: AppColors.border),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${vote.partyName} (${vote.abbreviation})',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ),
                  Text('${vote.votes}', style: const TextStyle(fontWeight: FontWeight.w700)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          const SectionLabel('VOTER STATISTICS'),
          const SizedBox(height: 8),
          _row('Registered voters', '${result.registeredVoters}'),
          _row('Accredited voters', '${result.accreditedVoters}'),
          _row('Valid votes', '${result.validVotes}'),
          _row('Rejected votes', '${result.rejectedVotes}'),
          _row('Total votes cast', '${result.totalVotesCast}'),
          const SizedBox(height: 16),
          const SectionLabel('SUBMISSION EVIDENCE'),
          const SizedBox(height: 8),
          ...result.evidenceLabels.map(
            (label) => ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.attach_file, color: AppColors.primary),
              title: Text(label),
              subtitle: const Text('Preview depends on uploaded media from the API.'),
              trailing: const Text(
                'Open',
                style: TextStyle(color: AppColors.primary, fontWeight: FontWeight.w600),
              ),
              onTap: () => showAppToast(
                context,
                message: 'Evidence preview depends on uploaded media from the API.',
                success: false,
              ),
            ),
          ),
          const SizedBox(height: 16),
          const SectionLabel('OFFICER AND SUBMISSION INFORMATION'),
          const SizedBox(height: 8),
          _row('Officer name', result.officerName),
          _row('Officer ID', result.officerId),
          _row('Submission date and time', formatWhen(result.submittedAt)),
          const SizedBox(height: 20),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: AppColors.primarySoft,
              borderRadius: BorderRadius.circular(12),
            ),
            child: const Text(
              'Read-only access. Submitted results cannot be edited, deleted or published by LGA Admins.',
              style: TextStyle(fontWeight: FontWeight.w600, color: AppColors.primary),
            ),
          ),
        ],
      ),
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(label, style: const TextStyle(color: AppColors.textMuted)),
          ),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600))),
        ],
      ),
    );
  }
}
