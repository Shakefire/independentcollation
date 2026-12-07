import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import '../../shared/models/auth_session.dart';

class AdminJurisdictionBanner extends StatelessWidget {
  const AdminJurisdictionBanner({
    super.key,
    required this.user,
    this.compact = false,
  });

  final AuthUser user;
  final bool compact;

  String get _heading {
    if (user.isWardSupervisor) return 'ASSIGNED WARD';
    if (user.isLgaAdmin) return 'ASSIGNED LGA';
    if (user.isStateAdmin) return 'ASSIGNED STATE';
    return 'ASSIGNED JURISDICTION';
  }

  String get _title {
    if (user.isWardSupervisor) {
      return user.assignedWardName ?? 'Ward not assigned';
    }
    if (user.isLgaAdmin) {
      final name = user.assignedLgaName ?? 'LGA not assigned';
      return name.endsWith(' LGA') ? name : '$name LGA';
    }
    return user.assignedStateName ?? 'State not assigned';
  }

  String get _subtitle {
    final parts = <String>[
      user.primaryRoleLabel,
      if (user.isWardSupervisor &&
          user.assignedLgaName != null &&
          user.assignedLgaName!.isNotEmpty)
        '${user.assignedLgaName} LGA',
      if ((user.isLgaAdmin || user.isWardSupervisor) &&
          user.assignedStateName != null &&
          user.assignedStateName!.isNotEmpty)
        user.assignedStateName!,
    ];
    return parts.join(' · ');
  }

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
            _heading,
            style: TextStyle(
              fontSize: compact ? 11 : 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: AppColors.primary,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            _title,
            style: TextStyle(
              fontSize: compact ? 18 : 22,
              fontWeight: FontWeight.w700,
              color: AppColors.text,
            ),
          ),
          if (!compact) ...[
            const SizedBox(height: 4),
            Text(
              _subtitle,
              style: const TextStyle(fontSize: 13, color: AppColors.textMuted),
            ),
          ],
        ],
      ),
    );
  }
}