import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/status_indicator.dart';
import '../../../core/widgets/verified_evidence_section.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../data/evidence_picker.dart';
import '../models/polling_unit_officer_models.dart';

class SubmissionDetailPage extends StatefulWidget {
  const SubmissionDetailPage({
    super.key,
    this.draftId,
    this.serverSubmissionId,
  });

  final String? draftId;
  final String? serverSubmissionId;

  @override
  State<SubmissionDetailPage> createState() => _SubmissionDetailPageState();
}

class _SubmissionDetailPageState extends State<SubmissionDetailPage> {
  bool _loadingServer = false;
  String? _serverError;
  Map<String, Object?>? _server;

  @override
  void initState() {
    super.initState();
    _loadServer();
  }

  String? get _serverId {
    if (widget.serverSubmissionId != null &&
        widget.serverSubmissionId!.isNotEmpty) {
      return widget.serverSubmissionId;
    }
    final draftId = widget.draftId;
    if (draftId == null) return null;
    return PollingUnitOfficerStore.instance
        .draftById(draftId)
        ?.serverSubmissionId;
  }

  Future<void> _loadServer() async {
    final id = _serverId;
    final api = PollingUnitOfficerStore.instance.api;
    if (id == null || id.isEmpty || api == null) return;
    setState(() {
      _loadingServer = true;
      _serverError = null;
    });
    try {
      final row = await api.getSubmission(id);
      if (!mounted) return;
      setState(() {
        _server = row;
        _loadingServer = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loadingServer = false;
        _serverError = 'The stored submission could not be loaded. $error';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final draft = widget.draftId == null ? null : store.draftById(widget.draftId!);
    final server = _server;
    if (draft == null && server == null && widget.serverSubmissionId == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Submission details')),
        body: const Center(child: Text('Not found.')),
      );
    }
    if (draft == null && server == null && _loadingServer) {
      return Scaffold(
        appBar: AppBar(title: const Text('Submission details')),
        body: const Center(child: CircularProgressIndicator()),
      );
    }
    if (draft == null && server == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Submission details')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(_serverError ?? 'Not found.'),
          ),
        ),
      );
    }

    final election = draft == null ? null : store.electionById(draft.electionId);
    final parties = draft == null ? const <ContestParty>[] : store.partiesForContest(draft.contest);
    final stats = server?['voterStatistics'];
    final statMap = stats is Map ? Map<String, Object?>.from(stats) : null;
    final serverVotes = server?['partyVotes'];
    final reference = server?['submissionReference']?.toString() ??
        draft?.submissionReference ??
        'Not available until server confirms';
    final electionName = server?['electionName']?.toString() ??
        election?.name ??
        draft?.electionName ??
        draft?.electionId ??
        '—';
    final contestName =
        server?['contestName']?.toString() ?? draft?.contest ?? '—';
    final pollingUnit = server == null
        ? '${store.assignedPollingUnitCode} — ${store.assignedPollingUnitName}'
        : '${server['pollingUnitId'] ?? ''} — ${server['pollingUnitName'] ?? ''}';
    final ward = server?['wardName']?.toString() ?? store.assignedWardName;
    final lga = server?['lgaName']?.toString() ?? store.assignedLgaName;
    final state = server?['stateName']?.toString() ?? store.assignedStateName;
    final registered = statMap?['registeredVoters'] ?? draft?.registeredVoters;
    final accredited = statMap?['accreditedVoters'] ?? draft?.accreditedVoters;
    final rejected = statMap?['rejectedBallots'] ?? draft?.rejectedBallots;
    final valid = server?['totalValidVotes'] ?? draft?.totalValidVotes;
    final cast = server?['totalVotesCast'];
    final submittedAt = server?['submittedAt']?.toString() ??
        (draft?.serverSubmittedAt == null
            ? null
            : draft!.serverSubmittedAt!.toIso8601String());
    final statusLabel = server?['status']?.toString() ??
        draft?.status.displayLabel(online: store.isOnline) ??
        '—';
    final serverId = _serverId;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('Submission details')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          StatusIndicator(label: statusLabel),
          if (_loadingServer) ...[
            const SizedBox(height: 12),
            const LinearProgressIndicator(),
          ],
          if (_serverError != null) ...[
            const SizedBox(height: 12),
            Text(
              _serverError!,
              style: const TextStyle(color: AppColors.warning, height: 1.4),
            ),
          ],
          const SizedBox(height: 16),
          const SectionLabel('REFERENCE'),
          const SizedBox(height: 8),
          _row('Reference', reference),
          const SizedBox(height: 16),
          const SectionLabel('ELECTION INFORMATION'),
          const SizedBox(height: 8),
          _row('Election', electionName),
          _row('Contest', contestName),
          const SizedBox(height: 16),
          const SectionLabel('POLLING UNIT'),
          const SizedBox(height: 8),
          _row('Polling Unit', pollingUnit),
          _row('Ward', ward),
          _row('LGA', lga),
          _row('State', state),
          const SizedBox(height: 16),
          const SectionLabel('SUBMISSION INFORMATION'),
          const SizedBox(height: 8),
          _row(
            'Submitted',
            submittedAt == null ? 'Not confirmed by server' : submittedAt,
          ),
          const SizedBox(height: 16),
          const SectionLabel('RESULT SUMMARY'),
          const SizedBox(height: 8),
          _row('Registered Voters', '${registered ?? '—'}'),
          _row('Accredited Voters', '${accredited ?? '—'}'),
          _row('Total Valid Votes', '${valid ?? '—'}'),
          _row('Rejected Ballots', '${rejected ?? '—'}'),
          if (cast != null) _row('Total Votes Cast', '$cast'),
          const SizedBox(height: 16),
          const SectionLabel('PARTY RESULTS'),
          const SizedBox(height: 8),
          if (serverVotes is List && serverVotes.isNotEmpty)
            ...serverVotes.whereType<Map>().map((raw) {
              final row = Map<String, Object?>.from(raw);
              final name = row['partyName']?.toString() ??
                  row['partyAcronym']?.toString() ??
                  row['partyId']?.toString() ??
                  'Party';
              final acronym = row['partyAcronym']?.toString() ?? '';
              final label = acronym.isEmpty ? name : '$name ($acronym)';
              return _row(label, '${row['votes'] ?? '—'}');
            })
          else if (parties.isNotEmpty && draft != null)
            ...parties.map(
              (party) => _row(
                party.name,
                draft.partyVotes.containsKey(party.id)
                    ? '${draft.partyVotes[party.id]}'
                    : '—',
              ),
            )
          else
            const Text(
              'No party breakdown is stored on this device.',
              style: TextStyle(color: AppColors.textMuted),
            ),
          const SizedBox(height: 16),
          const SectionLabel('EVIDENCE'),
          const SizedBox(height: 8),
          if (serverId != null && store.api != null)
            VerifiedEvidenceSection(api: store.api!, submissionId: serverId)
          else if (draft != null) ...[
            _evidenceLine('EC8A Image', draft.ec8aImage),
            _evidenceLine('Declaration Video', draft.declarationVideo),
          ] else
            const Text(
              'Sign in again to load stored evidence.',
              style: TextStyle(color: AppColors.textMuted),
            ),
          if (draft != null && draft.status.opensStoredSubmissionDetail) ...[
            const SizedBox(height: 16),
            const Text(
              'This confirmed submission cannot be edited or deleted from this account.',
              style: TextStyle(color: AppColors.textMuted, height: 1.45),
            ),
          ],
          if (draft?.lastError != null) ...[
            const SizedBox(height: 16),
            Text(
              draft!.lastError!,
              style: const TextStyle(color: AppColors.textMuted),
            ),
          ],
        ],
      ),
    );
  }

  Widget _evidenceLine(String label, EvidenceFile? file) {
    if (file == null) {
      return _row(label, 'Not attached on this device');
    }
    return _row(
      label,
      '${file.fileName} · ${formatFileSize(file.byteSize)} · ${file.uploadState.label}',
    );
  }

  Widget _row(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
          ),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
