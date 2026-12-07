import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/app_button.dart';
import '../../core/widgets/app_toast.dart';
import '../../shared/models/auth_session.dart';
import '../state_admin/widgets/state_admin_widgets.dart';
import 'admin_monitoring_repository.dart';

class LiveReportsPage extends StatefulWidget {
  const LiveReportsPage({
    super.key,
    required this.api,
    required this.user,
  });

  final ApiClient api;
  final AuthUser user;

  @override
  State<LiveReportsPage> createState() => _LiveReportsPageState();
}

class _LiveReportsPageState extends State<LiveReportsPage> {
  late final AdminMonitoringRepository _repo =
      AdminMonitoringRepository(widget.api);

  bool _loadingElections = true;
  bool _exporting = false;
  List<AdminElectionOption> _elections = const [];
  String? _electionId;
  String? _contestId;
  String _format = 'PDF';
  String? _lastSavedPath;

  @override
  void initState() {
    super.initState();
    _loadElections();
  }

  Future<void> _loadElections() async {
    try {
      final elections = await _repo.listElectionsWithContests();
      if (!mounted) return;
      setState(() {
        _loadingElections = false;
        _elections = elections;
        if (elections.isNotEmpty) {
          _electionId = elections.first.id;
          _contestId = elections.first.contests.isNotEmpty
              ? elections.first.contests.first.id
              : null;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingElections = false);
    }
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

  String _apiFormat(String label) {
    return switch (label) {
      'PDF' => 'pdf',
      'Excel' => 'xlsx',
      'CSV' => 'csv',
      _ => label.toLowerCase(),
    };
  }

  Future<void> _export() async {
    final electionId = _electionId;
    if (electionId == null) return;
    setState(() => _exporting = true);
    try {
      final file = await _repo.exportResults(
        actor: widget.user,
        electionId: electionId,
        contestId: _contestId,
        format: _apiFormat(_format),
      );
      if (file.bytes.isEmpty) {
        if (!mounted) return;
        setState(() => _exporting = false);
        showAppToast(
          context,
          message: 'Export failed: the server returned an empty file.',
          success: false,
        );
        return;
      }
      final dir = await getTemporaryDirectory();
      final safeName = file.fileName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
      final path = '${dir.path}${Platform.pathSeparator}$safeName';
      final out = File(path);
      await out.writeAsBytes(file.bytes, flush: true);
      if (!mounted) return;
      setState(() {
        _exporting = false;
        _lastSavedPath = path;
      });
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(path)],
          subject: 'Results export',
        ),
      );
      if (!mounted) return;
      showAppToast(
        context,
        message: 'Export ready to share.',
        success: true,
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _exporting = false);
      showAppToast(
        context,
        message: 'Export failed: $e',
        success: false,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
      children: [
        const Text(
          'Reports',
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          'Operational reports for $_jurisdictionLabel.',
          style: const TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 20),
        const SectionLabel('RESULTS EXPORT'),
        const SizedBox(height: 12),
        const Text(
          'Download submitted results for your jurisdiction as PDF, Excel, or CSV.',
          style: TextStyle(color: AppColors.textMuted),
        ),
        const SizedBox(height: 16),
        LockedField(
          label: widget.user.isStateAdmin ? 'State' : 'Jurisdiction',
          value: _jurisdictionLabel,
        ),
        const SizedBox(height: 12),
        if (_loadingElections)
          const Center(child: CircularProgressIndicator())
        else if (_elections.isEmpty)
          const Text(
            'No elections available for export.',
            style: TextStyle(color: AppColors.textMuted),
          )
        else ...[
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
            onChanged: (value) {
              if (value == null) return;
              final election = _elections.firstWhere((e) => e.id == value);
              setState(() {
                _electionId = value;
                _contestId = election.contests.isNotEmpty
                    ? election.contests.first.id
                    : null;
              });
            },
          ),
          if (_elections
              .firstWhere((e) => e.id == _electionId)
              .contests
              .isNotEmpty) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String?>(
              value: _contestId,
              decoration: const InputDecoration(labelText: 'Contest (optional)'),
              items: [
                const DropdownMenuItem<String?>(
                  value: null,
                  child: Text('All contests'),
                ),
                ..._elections
                    .firstWhere((e) => e.id == _electionId)
                    .contests
                    .map(
                      (c) => DropdownMenuItem(
                        value: c.id,
                        child: Text(c.name),
                      ),
                    ),
              ],
              onChanged: (value) => setState(() => _contestId = value),
            ),
          ],
        ],
        const SizedBox(height: 20),
        const SectionLabel('EXPORT FORMAT'),
        const SizedBox(height: 12),
        FilterChipBar(
          options: const ['PDF', 'Excel', 'CSV'],
          selected: _format,
          onSelected: (value) => setState(() => _format = value),
        ),
        const SizedBox(height: 20),
        AppButton(
          label: _exporting ? 'Exporting…' : 'Download export',
          onPressed: _electionId == null || _exporting ? null : _export,
        ),
        if (_lastSavedPath != null) ...[
          const SizedBox(height: 12),
          Text(
            'Last saved file:\n$_lastSavedPath',
            style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
          ),
        ],
      ],
    );
  }
}