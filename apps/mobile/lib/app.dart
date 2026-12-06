import 'package:flutter/material.dart';

import 'core/config/app_config.dart';
import 'core/network/api_client.dart';
import 'core/storage/session_repository.dart';
import 'core/sync/sync_service.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/auth_repository.dart';
import 'features/auth/presentation/login_screen.dart';
import 'features/auth/presentation/splash_screen.dart';
import 'features/home/home_screen.dart';
import 'shared/models/auth_session.dart';

class FieldApp extends StatefulWidget {
  const FieldApp({
    super.key,
    required this.config,
    required this.auth,
    required this.sessions,
    required this.api,
  });

  final AppConfig config;
  final AuthRepository auth;
  final SessionRepository sessions;
  final ApiClient api;

  @override
  State<FieldApp> createState() => _FieldAppState();
}

class _FieldAppState extends State<FieldApp> with WidgetsBindingObserver {
  bool _showSplash = true;
  AuthUser? _user;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _restoreSession();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      SyncService.instance.triggerSync();
    }
  }

  Future<void> _restoreSession() async {
    final session = await widget.sessions.read();
    if (!mounted) return;
    setState(() => _user = session?.user);
  }

  Future<void> _afterLogin() async {
    final session = await widget.sessions.read();
    if (!mounted) return;
    setState(() => _user = session?.user);
  }

  Future<void> _signOut() async {
    await widget.auth.logout();
    if (!mounted) return;
    setState(() => _user = null);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Election Management System',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      home: _showSplash
          ? SplashScreen(
              onReady: () => setState(() => _showSplash = false),
            )
          : _user == null
              ? LoginScreen(
                  auth: widget.auth,
                  onSignedIn: () {
                    _afterLogin();
                  },
                  publicPortalUrl: 'public',
                )
              : HomeScreen(user: _user!, onSignOut: _signOut, api: widget.api),
    );
  }
}
