import '../../../core/network/api_client.dart';
import '../../admin_shared/admin_notifications_page.dart';

class LgaNotificationsPage extends AdminNotificationsPage {
  LgaNotificationsPage({
    super.key,
    required ApiClient api,
    required super.onOpenRouteHint,
  }) : super(
          api: api,
          emptyMessage: 'Operational alerts for your LGA will appear here.',
        );
}