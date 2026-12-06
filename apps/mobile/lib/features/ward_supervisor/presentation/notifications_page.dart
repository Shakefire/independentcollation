import '../../../core/network/api_client.dart';
import '../../admin_shared/admin_notifications_page.dart';

class WardNotificationsPage extends AdminNotificationsPage {
  WardNotificationsPage({
    super.key,
    required ApiClient api,
    required super.onOpenRouteHint,
  }) : super(
          api: api,
          emptyMessage: 'Operational alerts for your ward will appear here.',
        );
}