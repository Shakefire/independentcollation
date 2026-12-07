import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import 'admin_monitoring_repository.dart';

/// Loading / error / empty / retry list for collation breakdown rows.
class AdminBreakdownList extends StatelessWidget {
  const AdminBreakdownList({
    super.key,
    required this.loading,
    required this.error,
    required this.items,
    required this.onRetry,
    required this.onTap,
    this.titleBuilder,
    this.subtitleBuilder,
    this.trailingBuilder,
  });

  final bool loading;
  final String? error;
  final List<CollationBreakdownItem> items;
  final VoidCallback onRetry;
  final ValueChanged<CollationBreakdownItem> onTap;
  final String Function(CollationBreakdownItem item)? titleBuilder;
  final String Function(CollationBreakdownItem item)? subtitleBuilder;
  final Widget Function(CollationBreakdownItem item)? trailingBuilder;

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (error != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(error!, style: const TextStyle(color: AppColors.error)),
          const SizedBox(height: 8),
          TextButton(onPressed: onRetry, child: const Text('Retry')),
        ],
      );
    }
    if (items.isEmpty) {
      return const Text(
        'No reporting data is available for the current election.',
        style: TextStyle(color: AppColors.textMuted),
      );
    }
    return Column(
      children: items.map((item) {
        final title = titleBuilder?.call(item) ?? item.name;
        final subtitle = subtitleBuilder?.call(item) ??
            '${item.submittedPollingUnits}/${item.expectedPollingUnits} submitted · '
                '${item.outstandingPollingUnits} outstanding';
        return InkWell(
          onTap: () => onTap(item),
          borderRadius: BorderRadius.circular(12),
          child: Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              border: Border.all(color: AppColors.border),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        subtitle,
                        style: const TextStyle(
                          fontSize: 13,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                trailingBuilder?.call(item) ??
                    Text(
                      '${item.coveragePercent.round()}%',
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.primary,
                      ),
                    ),
                const Icon(Icons.chevron_right, color: AppColors.textMuted),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }
}

String formatMetricCount(int? value) {
  if (value == null) return '—';
  return '$value';
}