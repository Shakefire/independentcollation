import 'package:flutter/material.dart';

import '../../core/theme/status_tokens.dart';

class AdminStatusChip extends StatelessWidget {
  const AdminStatusChip({
    super.key,
    required this.rawStatus,
    this.labelOverride,
  });

  final String rawStatus;
  final String? labelOverride;

  @override
  Widget build(BuildContext context) {
    final visual = StatusTokens.fromRawStatus(
      rawStatus,
      labelOverride: labelOverride,
    );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: visual.background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        visual.label,
        style: TextStyle(
          color: visual.foreground,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}