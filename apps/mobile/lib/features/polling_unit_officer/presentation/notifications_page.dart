import '../../../core/network/api_client.dart';
import '../../admin_shared/admin_notifications_page.dart';

class OfficerNotificationsPage extends AdminNotificationsPage {
  OfficerNotificationsPage({
    super.key,
    required ApiClient api,
    required super.onOpenRouteHint,
  }) : super(
          api: api,
          emptyMessage:
              'Submission, sync and election notices for your polling unit will appear here.',
        );
}