import 'package:flutter/material.dart';

import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../core/widgets/empty_view.dart';
import '../../core/widgets/error_view.dart';
import '../../core/widgets/loading_view.dart';
import '../state_admin/models/state_admin_models.dart';
import '../state_admin/widgets/state_admin_widgets.dart';
import 'admin_notifications_repository.dart';
import 'admin_users_repository.dart';

class AdminNotificationsPage extends StatefulWidget {
  const AdminNotificationsPage({
    super.key,
    required this.api,
    required this.onOpenRouteHint,
    this.emptyMessage = 'Operational alerts will appear here.',
  });

  final ApiClient api;
  final ValueChanged<String?> onOpenRouteHint;
  final String emptyMessage;

  @override
  State<AdminNotificationsPage> createState() => _AdminNotificationsPageState();
}

class _AdminNotificationsPageState extends State<AdminNotificationsPage> {
  late final AdminNotificationsRepository _repo =
      AdminNotificationsRepository(widget.api);

  bool _loading = true;
  String? _error;
  List<AppNotification> _items = const [];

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
    try {
      final items = await _repo.listNotifications();
      if (!mounted) return;
      setState(() {
        _items = items;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = errorMessage(error);
        _loading = false;
      });
    }
  }

  Future<void> _markAllRead() async {
    try {
      await _repo.markAllRead();
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = errorMessage(error));
    }
  }

  Future<void> _openItem(AppNotification item) async {
    try {
      if (!item.read) {
        await _repo.markRead(item.id);
        item.read = true;
      }
    } catch (_) {
      // Navigation still proceeds when mark-read fails.
    }
    if (!mounted) return;
    Navigator.pop(context);
    widget.onOpenRouteHint(item.routeHint);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (!_loading && _error == null && _items.isNotEmpty)
            TextButton(
              onPressed: _markAllRead,
              child: const Text('Mark all read'),
            ),
        ],
      ),
      body: _loading
          ? const LoadingView(
              title: 'Loading notifications',
              message: 'Fetching your alerts…',
              showLogo: false,
            )
          : _error != null
              ? ErrorView(
                  title: 'Unable to load notifications',
                  message: _error!,
                  onRetry: _load,
                  onBack: () => Navigator.pop(context),
                )
              : _items.isEmpty
                  ? EmptyView(
                      title: 'No notifications',
                      message: widget.emptyMessage,
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                      itemCount: _items.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (context, index) {
                        final item = _items[index];
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(
                            item.read
                                ? Icons.notifications_none
                                : Icons.notifications_active,
                            color: item.read
                                ? AppColors.textMuted
                                : AppColors.primary,
                          ),
                          title: Text(
                            item.title,
                            style: TextStyle(
                              fontWeight:
                                  item.read ? FontWeight.w500 : FontWeight.w700,
                            ),
                          ),
                          subtitle: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const SizedBox(height: 4),
                              Text(item.body),
                              const SizedBox(height: 4),
                              Text(
                                formatWhen(item.timestamp),
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.textMuted,
                                ),
                              ),
                            ],
                          ),
                          onTap: () => _openItem(item),
                        );
                      },
                    ),
    );
  }
}