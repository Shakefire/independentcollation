import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/app_toast.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';
import '../models/polling_unit_officer_models.dart';
import 'officer_system_dialogs.dart';

class ResultsEntryPage extends StatefulWidget {
  const ResultsEntryPage({super.key, required this.draftId});

  final String draftId;

  @override
  State<ResultsEntryPage> createState() => _ResultsEntryPageState();
}

class _ResultsEntryPageState extends State<ResultsEntryPage> {
  late final TextEditingController _registered;
  late final TextEditingController _accredited;
  late final TextEditingController _issued;
  late final TextEditingController _unused;
  late final TextEditingController _spoilt;
  late final TextEditingController _rejected;
  final Map<String, TextEditingController> _partyControllers = {};

  String? _error;
  String? _partiesError;
  bool _saving = false;
  bool _dirty = false;
  bool _loadingParties = false;
  ResultDraft? _draft;

  @override
  void initState() {
    super.initState();
    final draft = PollingUnitOfficerStore.instance.draftById(widget.draftId);
    _draft = draft;
    _registered = TextEditingController(
      text: _textOrEmpty(draft?.registeredVoters),
    );
    _accredited = TextEditingController(
      text: _textOrEmpty(draft?.accreditedVoters),
    );
    _issued = TextEditingController(
      text: _textOrEmpty(draft?.ballotPapersIssued),
    );
    _unused = TextEditingController(
      text: _textOrEmpty(draft?.unusedBallotPapers),
    );
    _spoilt = TextEditingController(
      text: _textOrEmpty(draft?.spoiltBallotPapers),
    );
    _rejected = TextEditingController(
      text: _textOrEmpty(draft?.rejectedBallots),
    );
    _syncPartyControllers();
    _ensurePartiesLoaded();
  }

  String _textOrEmpty(int? value) => value == null ? '' : '$value';

  List<ContestParty> get _parties {
    final draft = _draft;
    if (draft == null) return const [];
    return PollingUnitOfficerStore.instance.partiesForContest(
      draft.contest,
      contestId: draft.contestId,
    );
  }

  void _syncPartyControllers() {
    final draft = _draft;
    final parties = _parties;
    final keep = <String>{};
    for (final party in parties) {
      keep.add(party.id);
      if (_partyControllers.containsKey(party.id)) continue;
      final existing = draft?.partyVotes[party.id];
      _partyControllers[party.id] = TextEditingController(
        text: existing == null ? '' : '$existing',
      );
    }
    final orphaned = _partyControllers.keys
        .where((id) => !keep.contains(id))
        .toList();
    for (final id in orphaned) {
      _partyControllers.remove(id)?.dispose();
    }
  }

  Future<void> _ensurePartiesLoaded() async {
    final draft = _draft;
    final store = PollingUnitOfficerStore.instance;
    if (draft == null) return;
    if (_parties.isNotEmpty) {
      setState(() {
        _partiesError = null;
        _syncPartyControllers();
      });
      return;
    }
    setState(() {
      _loadingParties = true;
      _partiesError = null;
    });
    try {
      await store.refreshEligibleCatalog();
      if (!mounted) return;
      _syncPartyControllers();
      setState(() {
        _loadingParties = false;
        if (_parties.isEmpty) {
          _partiesError = store.catalogError ??
              'No participating parties were returned for this contest. Contact an administrator or retry.';
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loadingParties = false;
        _partiesError =
            'Could not load participating parties. Check your connection and retry.';
      });
    }
  }

  @override
  void dispose() {
    _registered.dispose();
    _accredited.dispose();
    _issued.dispose();
    _unused.dispose();
    _spoilt.dispose();
    _rejected.dispose();
    for (final controller in _partyControllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  /// Soft parse for drafts: empty stays null; malformed non-empty is rejected.
  int? _parseOptionalNonNegative(String raw, String label) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return null;
    final value = int.tryParse(trimmed);
    if (value == null || value < 0) {
      _error = '$label must be a whole number of zero or more.';
      return null;
    }
    return value;
  }

  bool _parseRequiredNonNegative(String raw, String label, void Function(int) assign) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) {
      _error = 'Enter $label.';
      return false;
    }
    final value = int.tryParse(trimmed);
    if (value == null || value < 0) {
      _error = '$label must be a whole number of zero or more.';
      return false;
    }
    assign(value);
    return true;
  }

  /// Persist whatever is entered without requiring a complete EC8A.
  bool _applyPartialToDraft(ResultDraft draft) {
    _error = null;
    final registered = _parseOptionalNonNegative(
      _registered.text,
      'Registered Voters',
    );
    if (_error != null) return false;
    final accredited = _parseOptionalNonNegative(
      _accredited.text,
      'Accredited Voters',
    );
    if (_error != null) return false;
    final issued = _parseOptionalNonNegative(
      _issued.text,
      'Ballot Papers Issued',
    );
    if (_error != null) return false;
    final unused = _parseOptionalNonNegative(
      _unused.text,
      'Unused Ballot Papers',
    );
    if (_error != null) return false;
    final spoilt = _parseOptionalNonNegative(
      _spoilt.text,
      'Spoilt Ballot Papers',
    );
    if (_error != null) return false;
    final rejected = _parseOptionalNonNegative(
      _rejected.text,
      'Rejected Ballots',
    );
    if (_error != null) return false;

    final votes = <String, int>{};
    for (final entry in _partyControllers.entries) {
      final partyName = _parties
              .where((p) => p.id == entry.key)
              .map((p) => p.name)
              .firstOrNull ??
          'party';
      final value = _parseOptionalNonNegative(
        entry.value.text,
        'Votes for $partyName',
      );
      if (_error != null) return false;
      if (value != null) votes[entry.key] = value;
    }

    draft.registeredVoters = registered;
    draft.accreditedVoters = accredited;
    draft.ballotPapersIssued = issued;
    draft.unusedBallotPapers = unused;
    draft.spoiltBallotPapers = spoilt;
    draft.rejectedBallots = rejected;
    draft.partyVotes = votes;
    return true;
  }

  /// Full field presence required before continuing to evidence / submit-time checks.
  bool _applyCompleteToDraft(ResultDraft draft) {
    _error = null;
    if (!_parseRequiredNonNegative(
      _registered.text,
      'Registered Voters',
      (v) => draft.registeredVoters = v,
    )) {
      return false;
    }
    if (!_parseRequiredNonNegative(
      _accredited.text,
      'Accredited Voters',
      (v) => draft.accreditedVoters = v,
    )) {
      return false;
    }
    if (!_parseRequiredNonNegative(
      _issued.text,
      'Ballot Papers Issued',
      (v) => draft.ballotPapersIssued = v,
    )) {
      return false;
    }
    if (!_parseRequiredNonNegative(
      _unused.text,
      'Unused Ballot Papers',
      (v) => draft.unusedBallotPapers = v,
    )) {
      return false;
    }
    if (!_parseRequiredNonNegative(
      _spoilt.text,
      'Spoilt Ballot Papers',
      (v) => draft.spoiltBallotPapers = v,
    )) {
      return false;
    }
    if (!_parseRequiredNonNegative(
      _rejected.text,
      'Rejected Ballots',
      (v) => draft.rejectedBallots = v,
    )) {
      return false;
    }

    if (_parties.isEmpty) {
      _error =
          'No participating parties are configured for this contest. Contact an administrator.';
      return false;
    }

    final votes = <String, int>{};
    for (final party in _parties) {
      final controller = _partyControllers[party.id];
      if (controller == null) {
        _error = 'Votes for ${party.name} are missing.';
        return false;
      }
      if (!_parseRequiredNonNegative(
        controller.text,
        'Votes for ${party.name}',
        (v) => votes[party.id] = v,
      )) {
        return false;
      }
    }
    draft.partyVotes = votes;
    return true;
  }

  /// Hard validation aligned with backend assertVoterStatisticRelationships.
  List<String> _blockingErrors(ResultDraft draft) {
    final errors = <String>[];
    final registered = draft.registeredVoters;
    final accredited = draft.accreditedVoters;
    final issued = draft.ballotPapersIssued;
    final unused = draft.unusedBallotPapers;
    final spoilt = draft.spoiltBallotPapers;
    final rejected = draft.rejectedBallots;

    if (registered != null && accredited != null && accredited > registered) {
      errors.add('Accredited voters cannot exceed registered voters.');
    }
    if (issued != null && unused != null && unused > issued) {
      errors.add('Unused ballot papers cannot exceed ballot papers issued.');
    }
    if (issued != null && spoilt != null && spoilt > issued) {
      errors.add('Spoilt ballot papers cannot exceed ballot papers issued.');
    }
    if (issued != null && rejected != null && rejected > issued) {
      errors.add('Rejected ballots cannot exceed ballot papers issued.');
    }
    if (registered != null && issued != null && issued > registered) {
      errors.add('Ballot papers issued cannot exceed registered voters.');
    }
    if (accredited != null && draft.totalValidVotes > accredited) {
      errors.add('Total party votes cannot exceed accredited voters.');
    }
    if (issued != null && unused != null && spoilt != null && rejected != null) {
      final accounted = unused + spoilt + draft.totalValidVotes + rejected;
      if (accounted != issued) {
        errors.add(
          'Your ballot figures do not balance. Check ballot papers issued ($issued), '
          'unused ($unused), spoilt ($spoilt), rejected ($rejected) and party votes '
          '(${draft.totalValidVotes}). These must add up to the papers issued.',
        );
      }
    }
    if (_parties.isEmpty) {
      errors.add(
        'No participating parties are configured for this contest. Contact an administrator.',
      );
    }
    return errors;
  }

  Future<bool> _saveDraft({
    required bool continueToSubmission,
    bool exitAfterSave = false,
    bool silent = false,
  }) async {
    final draft = _draft;
    if (draft == null || _saving) return false;
    if (draft.status == OfficerSubmissionStatus.submitted) {
      showAppToast(
        context,
        message: 'Submitted results cannot be edited.',
        success: false,
      );
      return false;
    }

    final applied = continueToSubmission
        ? _applyCompleteToDraft(draft)
        : _applyPartialToDraft(draft);
    if (!applied) {
      setState(() {});
      showAppToast(
        context,
        message: _error ?? 'Check the form.',
        success: false,
      );
      return false;
    }

    if (continueToSubmission) {
      final blocking = _blockingErrors(draft);
      if (blocking.isNotEmpty) {
        setState(() => _error = blocking.first);
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Check your ballot figures'),
            content: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final message in blocking)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(message),
                    ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Review figures'),
              ),
            ],
          ),
        );
        return false;
      }
    }

    setState(() => _saving = true);
    try {
      await PollingUnitOfficerStore.instance.saveDraft(draft);
    } catch (error) {
      if (!mounted) return false;
      setState(() {
        _saving = false;
        _error = error.toString();
      });
      showAppToast(
        context,
        message: 'Could not save this draft. Your entries are still on screen.',
        success: false,
      );
      return false;
    }
    if (!mounted) return false;
    setState(() {
      _saving = false;
      _dirty = false;
      _error = null;
    });

    if (continueToSubmission) {
      Navigator.of(context).pop({'action': 'evidence', 'draftId': draft.id});
      return true;
    }

    if (exitAfterSave) {
      if (!silent) {
        showAppToast(
          context,
          message: 'Draft saved on this device.',
          success: true,
        );
      }
      Navigator.of(context).pop({'action': 'saved', 'draftId': draft.id});
      return true;
    }

    if (silent || !mounted) return true;
    showAppToast(
      context,
      message: 'Draft saved on this device. You can continue editing.',
      success: true,
    );
    return true;
  }

  Future<bool> _onWillPop() async {
    if (!_dirty || _saving) return true;
    final save = await OfficerSystemDialogs.showUnsavedChanges(context);
    if (!save) return false;
    return _saveDraft(
      continueToSubmission: false,
      exitAfterSave: true,
      silent: true,
    );
  }

  void _markDirty() {
    if (!_dirty) setState(() => _dirty = true);
  }

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final draft = _draft;
    if (draft == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('EC8A Results Entry')),
        body: const Center(child: Text('Draft not found.')),
      );
    }
    final election = store.electionById(draft.electionId);
    final parties = _parties;
    final total = _partyControllers.values.fold<int>(0, (sum, controller) {
      return sum + (int.tryParse(controller.text.trim()) ?? 0);
    });

    return PopScope(
      canPop: !_dirty || _saving,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final allow = await _onWillPop();
        if (!allow || !mounted) return;
        if (!context.mounted) return;
        final navigator = Navigator.of(context);
        if (navigator.canPop()) navigator.pop();
      },
      child: Scaffold(
        backgroundColor: AppColors.background,
        appBar: AppBar(title: const Text('Enter Results')),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
          children: [
            Text(
              draft.status.displayLabel(
                online: PollingUnitOfficerStore.instance.isOnline,
              ),
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                color: AppColors.primary,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              '${election?.name ?? draft.electionId} · ${draft.contest}',
              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
            ),
            const SizedBox(height: 16),
            _sectionCard(
              title: 'Election and polling unit',
              subtitle: 'Authoritative assignment for this submission',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    election?.name ?? draft.electionName ?? draft.electionId,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Text(draft.contest),
                  const SizedBox(height: 8),
                  Text(
                    store.assignedPollingUnitName,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Text(
                    '${store.assignedWardName} · ${store.assignedLgaName} · ${store.assignedStateName}',
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            _sectionCard(
              title: 'Voter information',
              subtitle: 'Enter registered and accredited voters',
              child: _twoCol(
                _numberField('Registered Voters', _registered),
                _numberField('Accredited Voters', _accredited),
              ),
            ),
            const SizedBox(height: 16),
            _sectionCard(
              title: 'Ballot-paper information',
              subtitle: 'Issued, unused, spoilt and rejected ballots',
              child: Column(
                children: [
                  _twoCol(
                    _numberField('Ballot Papers Issued', _issued),
                    _numberField('Unused Ballot Papers', _unused),
                  ),
                  const SizedBox(height: 12),
                  _twoCol(
                    _numberField('Spoilt Ballot Papers', _spoilt),
                    _numberField('Rejected Ballots', _rejected),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            const SectionLabel('PARTY RESULTS'),
            const SizedBox(height: 12),
            if (_loadingParties)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_partiesError != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  border: Border.all(color: AppColors.border),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _partiesError!,
                      style: const TextStyle(color: AppColors.error, height: 1.4),
                    ),
                    const SizedBox(height: 12),
                    AppButton(
                      label: 'Retry loading parties',
                      variant: AppButtonVariant.secondary,
                      onPressed: _loadingParties ? null : _ensurePartiesLoaded,
                    ),
                  ],
                ),
              )
            else if (parties.isEmpty)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  border: Border.all(color: AppColors.border),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Text(
                  'No participating parties are available for this contest yet.',
                  style: TextStyle(color: AppColors.textMuted, height: 1.4),
                ),
              )
            else
              Container(
                decoration: BoxDecoration(
                  border: Border.all(color: AppColors.border),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  children: [
                    const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      child: Row(
                        children: [
                          SizedBox(
                            width: 36,
                            child: Text(
                              'S/N',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                          Expanded(
                            child: Text(
                              'Political Party',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                          SizedBox(
                            width: 96,
                            child: Text(
                              'Votes',
                              style: TextStyle(fontWeight: FontWeight.w700),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Divider(height: 1),
                    ...parties.asMap().entries.map((entry) {
                      final index = entry.key + 1;
                      final party = entry.value;
                      final controller = _partyControllers.putIfAbsent(
                        party.id,
                        () => TextEditingController(
                          text: draft.partyVotes[party.id] == null
                              ? ''
                              : '${draft.partyVotes[party.id]}',
                        ),
                      );
                      return Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        child: Row(
                          children: [
                            SizedBox(width: 36, child: Text('$index')),
                            Expanded(
                              child: Text(
                                '${party.name} (${party.abbreviation})',
                              ),
                            ),
                            SizedBox(
                              width: 96,
                              child: TextField(
                                controller: controller,
                                keyboardType: TextInputType.number,
                                inputFormatters: [
                                  FilteringTextInputFormatter.digitsOnly,
                                ],
                                onChanged: (_) {
                                  _markDirty();
                                  setState(() {});
                                },
                                decoration: const InputDecoration(
                                  isDense: true,
                                  contentPadding: EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 10,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                  ],
                ),
              ),
            const SizedBox(height: 16),
            const SectionLabel('TOTAL VALID VOTES'),
            const SizedBox(height: 6),
            Text(
              '$total',
              style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700),
            ),
            const Text(
              'Automatically calculated from party vote entries.',
              style: TextStyle(color: AppColors.textMuted),
            ),
            const SizedBox(height: 12),
            Text(
              _dirty
                  ? 'Draft status: Unsaved changes on this device'
                  : 'Draft status: Saved locally when you save.',
              style: const TextStyle(color: AppColors.textMuted),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: const TextStyle(color: AppColors.error)),
            ],
            const SizedBox(height: 24),
            AppButton(
              label: 'Continue to Result Submission',
              loading: _saving,
              onPressed: _saving
                  ? null
                  : () => _saveDraft(continueToSubmission: true),
            ),
            const SizedBox(height: 12),
            AppButton(
              label: 'Save and Exit',
              variant: AppButtonVariant.secondary,
              loading: _saving,
              onPressed: _saving
                  ? null
                  : () => _saveDraft(
                        continueToSubmission: false,
                        exitAfterSave: true,
                      ),
            ),
            const SizedBox(height: 12),
            AppButton(
              label: 'Save Draft',
              variant: AppButtonVariant.secondary,
              loading: _saving,
              onPressed: _saving
                  ? null
                  : () => _saveDraft(continueToSubmission: false),
            ),
          ],
        ),
      ),
    );
  }

  Widget _sectionCard({
    required String title,
    required String subtitle,
    required Widget child,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(12),
        color: AppColors.background,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          const SizedBox(height: 4),
          Text(subtitle, style: const TextStyle(color: AppColors.textMuted)),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }

  Widget _twoCol(Widget left, Widget right) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(child: left),
        const SizedBox(width: 12),
        Expanded(child: right),
      ],
    );
  }

  Widget _numberField(String label, TextEditingController controller) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        TextField(
          controller: controller,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          onChanged: (_) => _markDirty(),
          decoration: const InputDecoration(
            isDense: true,
            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 12),
          ),
        ),
      ],
    );
  }
}
