import 'package:flutter/material.dart';

/// Notification control whose accessible name stays "Notifications"
/// even when the unread badge is showing a count.
class NotificationMenuButton extends StatelessWidget {
  const NotificationMenuButton({
    super.key,
    required this.unread,
    required this.onPressed,
  });

  final int unread;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final tooltip = unread > 0 ? 'Notifications, $unread unread' : 'Notifications';
    return Semantics(
      button: true,
      label: tooltip,
      excludeSemantics: true,
      child: IconButton(
        tooltip: tooltip,
        onPressed: onPressed,
        icon: Badge(
          isLabelVisible: unread > 0,
          label: Text('$unread'),
          child: const Icon(Icons.notifications_none),
        ),
      ),
    );
  }
}
