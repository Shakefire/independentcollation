import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/empty_view.dart';
import '../../../core/widgets/error_view.dart';
import '../../../core/widgets/loading_view.dart';
import '../../state_admin/widgets/state_admin_widgets.dart';
import '../data/polling_unit_officer_store.dart';

class SelectElectionPage extends StatefulWidget {
  const SelectElectionPage({super.key, this.loadCatalog});

  /// When set, tests can skip the network catalog refresh.
  final Future<void> Function()? loadCatalog;

  @override
  State<SelectElectionPage> createState() => _SelectElectionPageState();
}

class _SelectElectionPageState extends State<SelectElectionPage> {
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final load = widget.loadCatalog;
    if (load != null) {
      await load();
    } else {
      await PollingUnitOfficerStore.instance.refreshEligibleCatalog();
    }
    if (!mounted) return;
    setState(() {
      _loading = false;
      _error = PollingUnitOfficerStore.instance.catalogError;
    });
  }

  @override
  Widget build(BuildContext context) {
    final store = PollingUnitOfficerStore.instance;
    final elections = store.elections;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(title: const Text('New Submission')),
      body: _loading
          ? const LoadingView(
              title: 'Loading elections',
              message: 'Fetching open elections for your polling unit.',
              showLogo: false,
            )
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
                children: [
                  const SectionLabel('SELECT ELECTION'),
                  const SizedBox(height: 8),
                  const Text(
                    'Only open elections that cover your assigned polling unit are shown.',
                    style: TextStyle(color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 16),
                  if (elections.isEmpty)
                    SizedBox(
                      height: 280,
                      child: _error != null
                          ? ErrorView(
                              title: 'Could not load elections',
                              message: _error!,
                              onRetry: _load,
                            )
                          : const EmptyView(
                              title: 'No open election available',
                              message:
                                  'No open election is available for your assigned polling unit.',
                            ),
                    )
                  else ...[
                    if (_error != null) ...[
                      Text(
                        _error!,
                        style: const TextStyle(color: AppColors.warning),
                      ),
                      const SizedBox(height: 12),
                    ],
                    ...elections.map((election) {
                      final available = election.isAvailable;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          border: Border.all(color: AppColors.border),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              election.name,
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              election.contestDetails.isNotEmpty
                                  ? election.contestDetails
                                      .map((c) => c.name)
                                      .join(', ')
                                  : '${election.eligibleContestCount} eligible contest(s)',
                              style: const TextStyle(color: AppColors.textMuted),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'Status: ${election.status.toUpperCase()}',
                              style: TextStyle(
                                fontWeight: FontWeight.w600,
                                color: available
                                    ? AppColors.success
                                    : AppColors.textMuted,
                              ),
                            ),
                            const SizedBox(height: 14),
                            Semantics(
                              button: true,
                              label: available
                                  ? 'Select Election ${election.name}'
                                  : 'Unavailable ${election.name}',
                              child: AppButton(
                                label: available ? 'Select Election' : 'Unavailable',
                                variant: available
                                    ? AppButtonVariant.primary
                                    : AppButtonVariant.secondary,
                                onPressed: available
                                    ? () => Navigator.of(context).pop(election.id)
                                    : null,
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                  ],
                ],
              ),
            ),
    );
  }
}
