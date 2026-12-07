import '../../core/network/api_client.dart';
import '../../shared/models/auth_session.dart';

Future<int?> fetchScopedUserTotal(ApiClient api, AuthUser user) async {
  try {
    final data = await api.listUsers(
      stateId: user.assignedStateId,
      lgaId: user.assignedLgaId,
      wardId: user.assignedWardId,
      page: 1,
      pageSize: 1,
    );
    final total = data['total'];
    if (total is int) return total;
    if (total is num) return total.toInt();
    final items = data['items'];
    if (items is List) return items.length;
    return null;
  } catch (_) {
    return null;
  }
}