import '../../core/network/api_client.dart';
import '../state_admin/models/state_admin_models.dart';

class AdminNotificationsRepository {
  AdminNotificationsRepository(this._api);

  final ApiClient _api;

  Future<int> unreadCount() async {
    final data = await _api.notificationUnreadCount();
    final unread = data['unread'];
    return unread is int ? unread : int.tryParse('$unread') ?? 0;
  }

  Future<List<AppNotification>> listNotifications() async {
    final data = await _api.listNotifications(pageSize: 50);
    final items = data['items'];
    if (items is! List) return const [];
    return items.map((raw) {
      final json = Map<String, Object?>.from(raw as Map);
      final readAt = json['readAt'];
      return AppNotification(
        id: json['id']! as String,
        title: json['title']! as String,
        body: json['body']! as String,
        timestamp: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
            DateTime.now(),
        read: readAt != null,
        routeHint: _routeHint(json),
      );
    }).toList();
  }

  Future<void> markRead(String id) async {
    await _api.markNotificationRead(id);
  }

  Future<void> markAllRead() async {
    await _api.markAllNotificationsRead();
  }

  String? _routeHint(Map<String, Object?> json) {
    final entityType = json['entityType'] as String?;
    return switch (entityType) {
      'user' => 'users',
      'submission' || 'result' => 'results',
      'monitoring' => 'monitoring',
      'sync' => 'sync',
      _ => null,
    };
  }
}