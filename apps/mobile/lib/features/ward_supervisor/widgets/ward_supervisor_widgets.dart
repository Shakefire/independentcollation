import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../data/ward_supervisor_store.dart';

export '../../state_admin/widgets/state_admin_widgets.dart'
    show
        SectionLabel,
        MetricTile,
        ProgressRing,
        SearchField,
        FilterChipBar,
        LockedField,
        statusTone,
        formatWhen;

class WardJurisdictionBanner extends StatelessWidget {
  const WardJurisdictionBanner({super.key, this.compact = false});

  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(compact ? 12 : 16),
      decoration: BoxDecoration(
        color: AppColors.primarySoft,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'YOUR ASSIGNED WARD',
            style: TextStyle(
              fontSize: compact ? 11 : 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: AppColors.primary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            '${WardSupervisorStore.assignedWardName} Ward',
            style: TextStyle(
              fontSize: compact ? 18 : 22,
              fontWeight: FontWeight.w700,
              color: AppColors.text,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            '${WardSupervisorStore.assignedLgaName} LGA · ${WardSupervisorStore.assignedStateName}',
            style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
          ),
          if (!compact) ...[
            const SizedBox(height: 4),
            const Text(
              'Your access is limited to this ward.',
              style: TextStyle(fontSize: 13, color: AppColors.textMuted),
            ),
          ],
        ],
      ),
    );
  }
}
